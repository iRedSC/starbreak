import { AdditiveBlending, CanvasTexture, Color, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, Sprite, SpriteMaterial, TorusGeometry, Vector3 } from 'three'

/** How big an orb is. You bounce off a shell a little wider than this. */
export const orbRadius = 13.65
/** How much wider than the orb the bounce shell is, so the ship's nose never sinks into it. */
const shell = 4.4
/** Seconds a slammed orb stays dark before it lights up again. */
const relight = 8
/** In the last this-many seconds before relighting, a dark orb's beacon blinks faster and faster. */
const countdown = 2.5
/**
 * The beacon never looks smaller on screen than this fraction of its distance, so an orb 700 away
 * still shows as a clear dot of light. Up close the orb's own glow takes over.
 */
const beaconSpread = .075
/** The beacon's size near the orb. */
const beaconNear = orbRadius * 4.6
/** A lit orb's beacon breathes in and out this many times a second, to draw you in. */
const breathe = .9

/** A soft dot with a hard centre, so it still reads as a point of light far away. */
const beaconTexture = (() => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [stop, opacity] of [[0, 1], [.1, 1], [.2, .62], [.38, .2], [.7, .05], [1, 0]]) {
    gradient.addColorStop(stop, `rgba(255,255,255,${opacity})`)
  }
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return new CanvasTexture(canvas)
})()

const coreGeometry = new IcosahedronGeometry(orbRadius, 1)
/**
 * Three rings nested on the face that points out from the mount, like a target: the side to drill into.
 * Each is [ring radius, how far out along the facing it sits], set so it hugs the orb's surface.
 */
const targetRings = [.93, .72, .46].map(fraction => {
  const radius = orbRadius * fraction
  return { geometry: new TorusGeometry(radius, .62, 5, 28), out: Math.sqrt(orbRadius ** 2 - radius ** 2) + .5 }
})

/** Mint means ready to slam; a dim ember means recharging. */
const lit = { color: new Color(0x14f4c5), emissive: new Color(0x00a08f), band: new Color(0xc8fff2), beacon: new Color(0x3dffc8) }
const dark = { color: new Color(0x2a2522), emissive: new Color(0x1a0600), band: new Color(0x5a3626), beacon: new Color(0xff5a24) }

/** Where an orb sits, and the unit direction pointing straight out from whatever it is mounted on. */
export type Mount = { readonly center: Vector3, readonly facing: Vector3, readonly loose: boolean }

type Orb = {
  /** Where it is. Whoever placed it may move this, and the orb goes with it. */
  center: Vector3
  /** Hanging free, with nothing behind it to be thrown into. */
  loose: boolean
  facing: Vector3
  core: Mesh<IcosahedronGeometry, MeshLambertMaterial>
  /** The target rings on the outward face, outermost first. */
  bands: Mesh<TorusGeometry, MeshBasicMaterial>[]
  beacon: Sprite
  /** 0 = just slammed, 1 = lit and ready to slam. */
  charge: number
  /** 1 the moment you touch it, falling to 0: the orb squashes, and ignores you while it recovers. */
  knock: number
  /** 1 the moment it relights, falling to 0: a bright flare outward. */
  pop: number
}

/** A slam only happens when you drill into a lit orb; anything else is a plain bounce. */
export type Contact = { kind: 'slam' | 'bounce', center: Vector3 }

export class Rebounds extends Group {
  private normal = new Vector3()
  private orbs: Orb[]
  private clock = 0

  constructor(mounts: readonly Mount[]) {
    super()
    this.orbs = mounts.map(({ center, facing, loose }, index) => {
      const core = new Mesh(coreGeometry, new MeshLambertMaterial({ color: lit.color, emissive: lit.emissive, flatShading: true }))
      core.position.copy(center)
      const bands = targetRings.map(({ geometry, out }) => {
        const band = new Mesh(geometry, new MeshBasicMaterial({ color: lit.band }))
        band.position.z = out
        core.add(band)
        return band
      })
      // The target face looks out along the mount's facing; the orb spins about that axis.
      core.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), facing.clone().normalize())
      // Fog would swallow the beacon long before you could see it, so it ignores fog; rocks still hide it.
      const beacon = new Sprite(new SpriteMaterial({ map: beaconTexture, color: lit.beacon, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }))
      beacon.position.copy(center)
      // Each orb starts its spin at a different angle so neighbours do not turn in lockstep.
      core.rotateZ(index * 1.3)
      this.add(core, beacon)
      return { center, loose, facing: facing.clone().normalize(), core, bands, beacon, charge: 1, knock: 0, pop: 0 }
    })
  }

  /** Whether the orb at mount `index` is lit, so drilling into it slams. */
  ready(index: number) { return this.orbs[index].charge >= 1 }

  private paint(orb: Orb, distance: number) {
    const ready = orb.charge >= 1
    // Dark orbs fill back up to a third of full brightness as they recharge, then jump to full on relight.
    const light = ready ? 1 : orb.charge * .35
    orb.core.material.color.lerpColors(dark.color, lit.color, light)
    orb.core.material.emissive.lerpColors(dark.emissive, lit.emissive, light)
    // Dark: the rings relight one by one, outside in, as the charge fills. Lit: a shimmer runs inward
    // across them over and over, pointing you at the centre.
    orb.bands.forEach((band, index) => {
      const shimmer = .5 + .5 * Math.sin(this.clock * 5 - index * 1.4)
      const glow = ready ? .55 + .45 * shimmer : Math.min(1, Math.max(0, orb.charge * 3 - index)) * .5
      band.material.color.lerpColors(dark.band, lit.band, glow)
    })
    const material = orb.beacon.material
    material.color.copy(ready ? lit.beacon : dark.beacon)
    let size: number, opacity: number
    if (ready) {
      const swell = .5 + .5 * Math.sin(this.clock * breathe * Math.PI * 2)
      size = 1 + swell * .22
      opacity = .78 + swell * .22
    } else {
      // A small ember that grows as the charge fills, blinking faster in the last seconds.
      const left = (1 - orb.charge) * relight
      const blink = left < countdown ? .5 + .5 * Math.cos(this.clock * Math.PI * 2 * (1.5 + 5 * (1 - left / countdown))) : 1
      size = .4 + orb.charge * .3
      opacity = (.38 + orb.charge * .22) * (.45 + .55 * blink)
    }
    size *= 1 + orb.pop * 1.8
    opacity = Math.min(1, opacity + orb.pop)
    orb.beacon.scale.setScalar(Math.max(beaconNear, distance * beaconSpread) * size)
    material.opacity = opacity
  }

  update(position: Vector3, velocity: Vector3, steering: Vector3, drilling: boolean, delta: number): Contact | null {
    this.clock += delta
    let contact: Contact | null = null
    for (const orb of this.orbs) {
      const { core } = orb
      core.position.copy(orb.center)
      orb.beacon.position.copy(orb.center)
      const wasReady = orb.charge >= 1
      orb.charge = Math.min(1, orb.charge + delta / relight)
      if (!wasReady && orb.charge >= 1) orb.pop = 1
      orb.pop = Math.max(0, orb.pop - delta * 2.2)
      orb.knock = Math.max(0, orb.knock - delta * 3)
      core.rotateZ(delta * (orb.charge >= 1 ? .7 : .14))
      // Squashes when hit, swells briefly when it relights.
      core.scale.setScalar(1 - orb.knock * .36 + orb.pop * orb.pop * .4)
      const distance = this.normal.subVectors(position, core.position).length()
      this.paint(orb, distance)
      if (orb.knock > .4) continue
      const reach = orbRadius + shell
      if (distance >= reach || this.normal.dot(velocity) >= 0) continue
      this.normal.divideScalar(distance || 1)
      position.addScaledVector(this.normal, reach - distance)
      // Leave along the true contact normal, bent toward wherever you are steering.
      velocity.normalize().reflect(this.normal).addScaledVector(steering, .76)
      // Always leave out the way the orb faces, so you are never thrown into what it is mounted on,
      // and never skim along the orb: always leave with some speed straight off it.
      if (!orb.loose) velocity.addScaledVector(orb.facing, Math.max(0, .52 - velocity.dot(orb.facing)))
      velocity.addScaledVector(this.normal, Math.max(0, .3 - velocity.dot(this.normal)))
      velocity.normalize()
      const slam = drilling && orb.charge >= 1
      orb.knock = 1
      if (slam) orb.charge = 0
      contact = { kind: slam ? 'slam' : 'bounce', center: core.position }
    }
    return contact
  }
}
