import * as THREE from 'three'
import type { Conductor, Kit, Shock, Volley } from './boss'
import { SoftBeam } from './beam'
import type { Flight } from './flight'
import { Gullet } from './gullet'
import { clockworkLeg, glow, matriarchCore, mawLip } from './models'
import { claw, faceAt, floorAt } from './nest'
import { orbRadius } from './rebounds'
import { hauler } from './orbit'
import { Smoke } from './smoke'
import type { Raider } from './swarm'
import { along, apart, bearingOf, gripBend, hip, kneeRadius, legAngle, legCount, newPose, poseOf, reach, segments, spacing, type Pose } from './limbs'
import { bendOf, crosses, deadly, heatOf, isOut, swingTime, thetaOf, turn as turnLeg, warning as swingWarning, type Foothold, type Stance } from './swing'

const { Vector3, Color, MathUtils } = THREE
const hipX = hip.x, hipOut = hip.radius

/**
 * The matriarch: a rusted factory in the shape of a spider, wedged in the mouth of her cave, stamping out spiders she
 * never asked to make. Something has hold of her. It walks her round to face you and brings her legs down on you, each
 * leaving a web hanging where it cut.
 *
 * No gun can mark her legs. Slam an orb and every leg in its blast hangs limp for a few seconds, the balls of its
 * joints lit up: drill one of those and the leg flies apart, and you bounce off it toward the next. Each link of the chain makes the next blast wider. Her
 * spiders weld scrap legs back on for as long as you let them.
 *
 * With too few legs to hold on, the thing loses its grip. Her eyes go from red to blue and she holds her own shutters
 * open, and you fly in to put out the furnace that keeps her alive.
 */

/** Lifetime of a torn-off piece tumbling away before it bursts, in seconds: at least this, plus up to `debrisSpread`. */
const debrisLife = 1.5
const debrisSpread = .9
/** How hard a torn-off piece is flung out from her body, in m/s, on top of how fast it was already moving. */
const debrisFling = 110
/** Seconds between the sparks a tumbling piece trails. */
const debrisSparks = .05
/** A torn-off piece bursts this far short of rock, so its long ends never poke through. */
const debrisMargin = 40

/** After a leg throws you, this long you cannot be hurt again, so the rock it throws you at cannot cost a second life. */
const knockGrace = .6
/** If rock is this close the way a leg would throw you, you are thrown out toward open space instead. */
const knockRoom = 90
const openSpace = [650, 0, 0] as const
/** The ship's own radius, for touching legs. */
const shipRadius = 2.3
/** A leg that strikes you throws you clear at least this fast, in m/s, away from it. */
const knock = 150
/** After drilling off a leg, this long before the same can happen again, in seconds, so one touch is one bounce. */
const legGuard = .35
/** The most sub-steps a moving leg is checked in, between two frames, so it cannot pass through the ship unseen. */
const sweepSteps = 16
/** A swing that passes this close to your hull and misses is a near miss, and gives a boost back. */
const skimRoom = 34

/**
 * Her swings, by act: a volley starts every `every` beats, of `legs` legs `apart` beats after one another, each by the
 * leg nearest you that is free.
 */
const volleys = {
  0: { every: 6, legs: 2, apart: 2 },
  1: { every: 6, legs: 3, apart: 2 },
  2: { every: 5, legs: 3, apart: 1 },
} as const
/** The act rises once this many legs have ever come off. It never falls, however many she grows back. */
const actAt = [2, 5] as const
/** Down to this many legs she cannot hold on, and lets you in. */
const lastLegs = 4
/** How much wider than it looks a limp leg's ball is to a drill, how much it swells while it is one, and how far a drill bends toward the next thing in the chain, in radians, from how far off and how far away. */
const limpRoom = 14, limpSwell = 1.3, chainBend = .7, chainCone = 1, chainRange = 520
/** A socket takes one new leg and no more: lose the scrap one too and it is gone for good. Seconds after losing a leg before a spider starts to weld on another, how much longer when you shot the last one that tried, how long the work takes, how many are welded at once by act, and how fast a welder flies there. */
const mendAfter = 9, mendAgain = 14, mendTime = 14, mendersAt = [1, 1, 2] as const, mendPace = 200
/**
 * WEBS. Every swing leaves one in the slice it cut, `webFrom` out from the hip to the end of the leg, for `webLife`
 * seconds. Flying into one snares you, so you can neither boost nor drill, and it stops a drill dead: go round.
 */
const webFrom = 380, webLife = 8, webFade = 1.6
/** Everything holds off this many beats at the start: barely time to see her. */
const openingGrace = 4
/** How far round a leg will turn from where it stands to come at you, in radians. Beyond that is her blind side. */
const swingArc = .75
/** Two legs further round from each other than this could meet beyond her axis, in radians. */
const farSide = 1.7
/**
 * How much of your course she allows for: enough to catch you coasting or weaving on the spot, not enough to catch
 * you at full speed across her.
 */
const lead = .75
/** Beats she is herself, and starts nothing, after losing a leg. */
const reelBeats = 5
/** How fast her shutters fly open and grind shut, in full swings a second, and how far they part to let a spider out. */
const shutterSpeed = { open: 4, shut: 1.1 } as const
const birthGap = .26

/** How far an orb swings clear of the middle of a leg's slice: past the leg, and well inside its own blast. */
const orbBerth = orbRadius + segments[1].girth + 12

/** How fast she can walk round the cave's mouth to bring a leg to bear on you, in radians a second, and how gently she gets going. */
const walkSpeed = .34, walkEase = 1.4
/** She walks when no leg stands within this of you, in radians. */
const walkSlack = .3
/** A foot steps once her body has turned this far from it, and lands this far ahead. */
const stride = .13, strideLead = .08
/** The furthest round a leg folds down from where it was, in radians. */
const longStep = .8
/** How far from her axis her feet stand. */
const standAt = 715

/**
 * PARKING. A ship that stays within `parkRadius` of one spot for `parkAfter` seconds (sooner beside an orb: an orb is a
 * place to pass through at speed) is parked: every `parkRakeEvery` beats a rake is laid dead on it, and her
 * spiderlings dive at it as fast as they can come round.
 */
const parkRadius = 110
const parkAfter = 2.5
const orbLinger = { radius: 170, after: 1.2 }
const parkRakeEvery = 2

/**
 * Her spiderlings' fire: the RAKE. The nearest few fire together so their bolts land at one moment as straight rows
 * through where you will be. A faint line shows each row until it lands and the firing spiderlings light up just before
 * they fire. `every` is beats between rakes, `rows` how many rows cross at your position, `half` bolts each side of the
 * crossing, `tell` the fewest beats from the faint line to landing. By act.
 */
const rakes = {
  0: { every: 6, rows: 1, half: 6, tell: 2 },
  1: { every: 6, rows: 2, half: 6, tell: 2 },
  2: { every: 5, rows: 2, half: 7, tell: 2 },
} as const
/** Rakes are called this many beats out of step with the stabs, so the two take turns. */
const rakeOffset = 3
/** How hard her spiderlings press in on you and how often they dive, 0 to 1, from her first leg to her last. */
const pressFrom = .7, pressTo = .95
const divesFrom = .5, divesTo = 1
/** How far apart bolts land along a row: a ship fits between two only if it is exact. */
const rakeStep = 14
/** The fewest spiderlings in formation that can make a rake, and the most that join one. */
const rakeCrew = 2
const rakeCrewMost = 6
/** How fast her spiderlings' bolts fly (the same as every bug's), to time each so a whole rake lands at once. */
const boltSpeed = 205
/** How long before its first bolt a spiderling lights up, in seconds. */
const warning = .45
/** Seconds after landing that a rake's bolts carry on before they snap; by then they are well past you. */
const rakeAfter = 1
/** Seconds the faint line takes to fade once its rake has landed. */
const ghostFade = .4

/**
 * THE WAY IN. Once she lets you in, her mouth is thrown open and a runway of blue hoops streams into it from this far
 * out, in her own units. Fly in anywhere within `mouthRoom` of the middle of it, and you are inside.
 */
const runway = { hoops: 7, far: 27, wide: 3.6, rate: .55 }
const mouthRoom = 3.1

/** How far each shutter swings open, in radians around its hinge: right back, flat out of the way. */
const shutterSwing = 2.95

/** Seconds of her end, after the furnace is out: she is herself, and then she is still. */
const lastBreath = 5

/** How hard something swells on each beat: 1 on the beat, fading before the next. */
const pulse = (beat: number) => Math.exp(-5 * (beat - Math.floor(beat)))

/** Where the fight against her stands. */
type Fight =
  /** It has her. */
  | { stage: 'cursed' }
  /** She just lost a leg, and is herself until `until`: she starts nothing. */
  | { stage: 'loose', until: number }
  /** Too few legs to hold on: she is herself, and holds her shutters open for you. */
  | { stage: 'open' }
  /** You are inside her. */
  | { stage: 'within' }
type FightEvent = { type: 'tick', time: number } | { type: 'lost leg', time: number, left: number, reel: number } | { type: 'enter' }

function advance(fight: Fight, event: FightEvent): Fight {
  switch (event.type) {
    case 'enter':
      if (fight.stage !== 'open') throw new Error(`There is no way in while she is ${fight.stage}`)
      return { stage: 'within' }
    case 'lost leg':
      if (fight.stage === 'open' || fight.stage === 'within') return fight
      return event.left <= lastLegs ? { stage: 'open' } : { stage: 'loose', until: event.time + event.reel }
    case 'tick': return fight.stage === 'loose' && event.time >= fight.until ? { stage: 'cursed' } : fight
  }
}

/** Her death, once it starts. */
type Death = { stage: 'alive' } | { stage: 'dying', from: number } | { stage: 'done' }

/** One bolt of a rake. Each point of a row is fired by one spiderling, timed to land with all the others. */
type Thread =
  | { stage: 'waiting', drone: Raider }
  | { stage: 'flying', bolt: THREE.Object3D }
  /** Its spiderling died, a slam tore it out, or it snapped after landing. */
  | { stage: 'gone' }

type Rake = {
  called: number
  lands: number
  points: THREE.Vector3[]
  threads: Thread[]
  /** Pairs of point indices joined by the faint line. */
  strands: [number, number][]
  ghost: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
}

/** A torn-off piece of leg, tumbling away trailing sparks until it bursts. */
type Debris = { body: THREE.Object3D, velocity: THREE.Vector3, axis: THREE.Vector3, spin: number, life: number, spark: number }

const rakeLine = new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
/** Her furnace. */
const coreFull = new Color(0xffa03a), white = new Color(0xffffff)
/** The heat that builds on a leg about to come down. */
const heatColor = new Color(0xff3a10)
/** A leg an orb has knocked limp. */
const limpColor = new Color(0x1fe0b0)
/** What has hold of her, and her. */
const cursed = new Color(0xff2a0c), herself = new Color(0x9fdcff)

/** One leg at one moment, as its three joints and tip in order. */
const points = (pose: Pose) => [pose.hip, pose.knee, pose.ankle, pose.tip] as const

/** The tinted parts of a cloned core: its luminous mesh and its glow. */
type Core = { mesh: THREE.MeshBasicMaterial, glow: THREE.SpriteMaterial, sprite: THREE.Sprite, size: number }
function takeCore(model: THREE.Object3D): Core | null {
  const core = model.getObjectByName('core')
  if (!core) return null
  let mesh: THREE.MeshBasicMaterial | null = null, sprite: THREE.Sprite | null = null
  core.traverse(part => {
    if (part instanceof THREE.Sprite) {
      part.material = part.material.clone()
      sprite = part
    } else if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshBasicMaterial) {
      part.material = mesh = part.material.clone()
    }
  })
  if (!mesh || !sprite) return null
  const glowSprite: THREE.Sprite = sprite
  return { mesh, glow: glowSprite.material, sprite: glowSprite, size: glowSprite.scale.x }
}

/**
 * The slice of space a leg is about to cut: two faint red walls as far apart as the leg is thick, from its hip out to
 * the end of its reach. Inside it you are about to be hit; outside it you are safe.
 */
class Slice extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  private static steps = 16
  private spots = new THREE.BufferAttribute(new Float32Array(Slice.steps * 2 * 9), 3)
  constructor() {
    super(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xff3018, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }))
    this.geometry.setAttribute('position', this.spots)
    this.frustumCulled = false
    this.visible = false
  }

  /** Lays it over the slice `theta` between two angles. */
  lay(theta: number, from: number, to: number) {
    const half = segments[0].girth + shipRadius
    const side = new Vector3(0, -Math.sin(theta), Math.cos(theta)).multiplyScalar(half)
    const corner = (step: number, range: number, hand: number) =>
      along(theta, MathUtils.lerp(from, to, step / Slice.steps), range, new Vector3()).addScaledVector(side, hand).applyMatrix4(hauler)
    let next = 0
    const put = (...corners: THREE.Vector3[]) => corners.forEach(point => this.spots.setXYZ(next++, point.x, point.y, point.z))
    for (let step = 0; step < Slice.steps; step++) {
      for (const hand of [-1, 1]) put(corner(step, 60, hand), corner(step, reach, hand), corner(step + 1, reach, hand))
    }
    this.spots.needsUpdate = true
    this.geometry.setDrawRange(0, next)
  }
}

/** The balls a leg is jointed on, hip, knee and ankle. */
const ballSizes = [46, kneeRadius, 30] as const

/** An orb hanging loose in its claw: where it hangs, in the landmark's space, and how far it has swung aside and how fast. */
type Orb = { center: THREE.Vector3, home: THREE.Vector3, aside: THREE.Vector3, speed: THREE.Vector3, claw: THREE.Object3D }

/** The web a swing leaves behind: a sheet of strands in the slice it cut, spun out behind the leg and coming apart later. */
class Trail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private static rings = [webFrom, 460, 540, 615, 690, 760, reach - 6]
  private static step = .085
  /** Which side of it you were on last. */
  private side = 0
  /** How far round from `from` it has been spun. */
  private spun = 0
  ends = Infinity

  constructor(private theta: number, private from: number, private to: number) {
    const corners: number[] = [], a = new Vector3(), b = new Vector3(), wide = new Vector3(), axis = new Vector3(), side = new Vector3(0, -Math.sin(theta), Math.cos(theta))
    const strand = (angleA: number, rangeA: number, angleB: number, rangeB: number, width: number) => {
      along(theta, angleA, rangeA, a)
      along(theta, angleB, rangeB, b)
      // Two crossed ribbons, so it shows from edge on too.
      axis.subVectors(b, a).normalize()
      for (const across of [side, wide.crossVectors(axis, side)]) {
        const quad = [[a, 1], [a, -1], [b, -1], [a, 1], [b, -1], [b, 1]] as const
        for (const [end, hand] of quad) corners.push(end.x + across.x * width * hand, end.y + across.y * width * hand, end.z + across.z * width * hand)
      }
    }
    const steps = Math.max(1, Math.round(Math.abs(to - from) / Trail.step)), turn = (to - from) / steps
    for (let step = 0; step < steps; step++) {
      const angle = from + step * turn
      Trail.rings.forEach((range, ring) => {
        // Each strand hangs in a little toward the hip between its ribs.
        strand(angle, range, angle + turn / 2, range - 9, 1.1)
        strand(angle + turn / 2, range - 9, angle + turn, range, 1.1)
        if (ring) strand(angle, Trail.rings[ring - 1], angle, range, 1.5)
      })
    }
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)).applyMatrix4(hauler)
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity: .75, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    this.mesh.frustumCulled = false
  }

  /** Spins it out as far as the leg has come. */
  spin(angle: number) { this.spun = Math.max(this.spun, MathUtils.clamp((angle - this.from) / (this.to - this.from), 0, 1)) }

  /** Shows it, and says whether a ship now at `ship`, in the landmark's space, has just gone into it. */
  update(time: number, ship: THREE.Vector3) {
    const { geometry, material } = this.mesh
    const count = geometry.getAttribute('position').count
    geometry.setDrawRange(0, Math.floor(count / 6 * this.spun) * 6)
    material.opacity = .75 * MathUtils.clamp((this.ends - time) / webFade, 0, 1)
    const out = ship.y * Math.cos(this.theta) + ship.z * Math.sin(this.theta), off = ship.z * Math.cos(this.theta) - ship.y * Math.sin(this.theta)
    const range = Math.hypot(ship.x - hipX, out - hipOut), share = (Math.atan2(ship.x - hipX, out - hipOut) - this.from) / (this.to - this.from)
    const side = Math.sign(off), crossed = Math.abs(off) < 4 || (this.side !== 0 && side !== this.side && Math.abs(off) < 40)
    this.side = side
    return crossed && share > 0 && share < this.spun && range > webFrom - 4 && range < reach && time < this.ends - webFade
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

/** A new leg going on where one was lost: by which spider, how far along it is, 0 to 1, and where it will stand. */
type Mend = { welder: Raider, done: number, hold: Foothold, spark: number }

type Leg = {
  readonly index: number
  stance: Stance
  /** Where it is this frame and last frame, in the world. */
  pose: Pose
  before: Pose
  segments: THREE.Object3D[]
  hinges: THREE.Object3D[]
  heat: THREE.MeshLambertMaterial
  /** Its joints, which light up when it is limp: the only places a drill bites. */
  balls: THREE.MeshLambertMaterial
  halos: THREE.Sprite[]
  slice: Slice
  /** A crackle from a lit orb to this leg: it is inside the blast, now. */
  arc: SoftBeam
  /** The web it is spinning as it swings. */
  trail: Trail | null
  /** Welded on from scrap: a blast alone breaks it. */
  scrap: boolean
  /** Its scrap leg is gone too: nothing more goes on here. */
  spent: boolean
  /** When it came off, and the one going on in its place. */
  lostAt: number
  mend: Mend | null
}

export class Matriarch implements Conductor {
  private fight: Fight = { stage: 'cursed' }
  private death: Death = { stage: 'alive' }
  private legs: Leg[]
  private metal: THREE.MeshLambertMaterial
  private orbs: Orb[]
  private rakes: Rake[] = []
  private rakesCalled = 0
  private debris: Debris[] = []
  private lastBeat = -1
  private lastTime: number | null = null
  private legGuardUntil = 0
  private act: 0 | 1 | 2 = 0
  private volleyAt = openingGrace
  /** Swings still to start in this volley. */
  private coming: number[] = []
  private webs: Trail[] = []
  /** Legs that have ever come off. */
  private lost = 0
  /** An orb has just thrown you: your flight bends toward the next thing in the chain. */
  private thrown = false
  private pilot: Flight | null = null
  private gullet: Gullet
  readonly quiet = true
  /** Inside her your own shots would never catch up with you. */
  get gunnery() { return this.fight.stage === 'within' && !this.gullet.inChamber }
  fire(volley: Volley, pilot: Flight) { this.gullet.fire(volley, pilot) }
  /** How far round the cave's mouth she has walked, in radians, and how fast she is going. */
  private round = 0
  private walking = 0
  /** How far open her shutters are, 0 to 1. */
  private open = 0
  /** How much of her is herself, 0 to 1. */
  private free = 0
  private smoke = new Smoke()
  private nextPuff = 0
  private shipBefore: THREE.Vector3 | null = null
  /** Where the ship has been hanging about, and since when (see PARKING). */
  private parkedAt: THREE.Vector3 | null = null
  private parkedSince = 0
  private parked = false
  private lastRakeBeat = -Infinity
  private fromWorld = hauler.clone().invert()
  private toShip = new THREE.Matrix3().setFromMatrix4(this.fromWorld)
  private mark = new Vector3()
  private local = newPose()
  private center: THREE.Vector3
  private facing = new THREE.Quaternion()
  private shutters: THREE.Object3D[]
  private eyes: THREE.MeshBasicMaterial | null = null
  private core: Core | null
  /** Her open mouth, the hoops of light down her throat, and the runway of them leading in. */
  private maw: THREE.Object3D | null
  private throat: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []
  private leading: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]
  /** How far open her mouth is, 0 to 1. */
  private gape = 0
  private scratch = new Vector3()
  private aim = new Vector3()
  private near = new Vector3()
  private start = new Vector3()
  private end = new Vector3()
  private push = new Vector3()
  private ray = new THREE.Ray()

  constructor(readonly raider: Raider, private kit: Kit) {
    this.center = new Vector3(...kit.anchor).applyMatrix4(hauler)
    // Wedged in the mouth of her cave and facing straight out of it, whatever you do.
    raider.pinned = true
    raider.shielded = true
    raider.station = null
    raider.position.copy(this.center)
    raider.heading = new Vector3(1, 0, 0).transformDirection(hauler)
    this.shutters = raider.body.children.filter(part => part.name === 'shutter')
    this.core = takeCore(raider.body)
    raider.body.getObjectByName('eyes')?.traverse(part => {
      if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshBasicMaterial) part.material = this.eyes = part.material.clone()
    })
    kit.group.add(this.smoke)
    this.maw = raider.body.getObjectByName('maw') ?? null
    this.maw?.traverse(part => {
      if (part.name !== 'hoop' || !(part instanceof THREE.Mesh)) return
      part.material = part.material.clone()
      this.throat.push(part)
    })
    const hoop = new THREE.TorusGeometry(1, .022, 6, 48)
    this.leading = Array.from({ length: runway.hoops }, () => {
      const ring = new THREE.Mesh(hoop, new THREE.MeshBasicMaterial({ color: herself, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
      ring.visible = false
      raider.body.add(ring)
      return ring
    })
    // Built now, so there is no hitch on the way in.
    this.gullet = new Gullet(kit)
    const metal = clockworkLeg.thigh.getObjectByProperty('type', 'Mesh') as THREE.Mesh | undefined
    const base = metal?.material instanceof THREE.MeshLambertMaterial ? metal.material : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    this.metal = base
    this.legs = Array.from({ length: legCount }, (_, index) => this.forge(index, false, { stage: 'gripping', on: this.foothold(index, legAngle(index)), since: 0 }))
    this.orbs = kit.obstacles.relays.map(({ center }) => {
      const holder = claw.clone()
      holder.quaternion.setFromRotationMatrix(hauler)
      holder.position.copy(center)
      kit.group.add(holder)
      return { center, home: center.clone().applyMatrix4(this.fromWorld), aside: new Vector3(), speed: new Vector3(), claw: holder }
    })
    this.draw(0, 0, null)
  }

  /** Makes leg `index`, whole or from scrap. */
  private forge(index: number, scrap: boolean, stance: Stance): Leg {
    const { group } = this.kit
    const heat = this.metal.clone()
    // Scrap is pale and thin beside the old iron.
    if (scrap) heat.color.setRGB(1.5, 1.6, 1.75)
    const balls = heat.clone()
    const add = (kind: THREE.Object3D, size = 1, metal = heat) => {
      const part = kind.clone()
      part.scale.set(size * (scrap ? .8 : 1), size * (scrap ? .8 : 1), size)
      part.traverse(mesh => { if (mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshLambertMaterial) mesh.material = metal })
      group.add(part)
      return part
    }
    const slice = new Slice(), arc = new SoftBeam('shaft', 0x3dffc8)
    arc.visible = false
    group.add(slice, arc)
    return {
      index, stance, pose: newPose(), before: newPose(),
      segments: [add(clockworkLeg.thigh), add(clockworkLeg.shin), add(clockworkLeg.foot)],
      hinges: ballSizes.map(size => add(clockworkLeg.hinge, size, balls)),
      halos: ballSizes.map(size => glow(group, 0x3dffc8, size * 5, [0, 0, 0], 0)),
      heat, balls, slice, arc, trail: null, scrap, spent: false, lostAt: 0, mend: null,
    }
  }

  /** Where leg `leg` puts its foot in slice `theta`: each stands a little nearer or further than the next. */
  private foothold(leg: number, theta: number): Foothold {
    const radius = standAt + 26 * Math.sin(leg * 2.7)
    return { theta, bend: gripBend(faceAt(radius, theta).x + 6, radius) }
  }

  /** The bar is the legs she has to lose before she lets you in, then the way to her furnace. */
  get vigor() {
    if (this.fight.stage === 'within') return Math.max(.01, .5 * this.gullet.left)
    return .5 + .5 * Math.max(0, this.standing.length - lastLegs) / (legCount - lastLegs)
  }

  private get standing() { return this.legs.filter(leg => leg.stance.stage !== 'gone') }
  /** How far through her legs you are, 0 to 1. */
  private get broken() { return 1 - this.standing.length / legCount }
  get press() { return pressFrom + (pressTo - pressFrom) * this.broken }
  get dives() { return this.fight.stage !== 'cursed' ? 0 : divesFrom + (divesTo - divesFrom) * this.broken }
  /** You have parked: her spiderlings dive at you now, not when their turn comes. */
  get hunting() { return this.parked && this.fight.stage === 'cursed' }

  update(time: number, beat: number, enemies: readonly Raider[], pilot: Flight) {
    const delta = this.lastTime === null ? 0 : Math.min(.1, time - this.lastTime)
    this.lastTime = time
    this.pilot = pilot
    this.facing.copy(pilot.camera.quaternion)
    if (this.fight.stage === 'within') return this.within(time, delta, pilot)
    this.change(advance(this.fight, { type: 'tick', time }))
    if (this.fight.stage === 'open' && this.enter(pilot)) return
    // About where you will be, if you hold your course, when a slice fixed now is cut.
    this.mark.copy(pilot.velocity).applyMatrix3(this.toShip).multiplyScalar(swingWarning * lead)
      .add(this.scratch.copy(pilot.position).applyMatrix4(this.fromWorld))
    this.park(time, pilot)
    const whole = Math.floor(beat)
    if (whole !== this.lastBeat) {
      // The song came round again: her schedule starts over with it.
      if (whole < this.lastBeat) {
        this.volleyAt = whole
        this.lastRakeBeat = -Infinity
      }
      this.lastBeat = whole
      if (pilot.lives > 0 && whole >= openingGrace) this.attack(time, beat, whole, enemies, pilot)
    }
    this.coming = this.coming.filter(at => {
      if (time < at) return true
      this.swing(time)
      return false
    })
    for (const enemy of enemies) if (enemy.species === 'spiderling') enemy.focus = 0
    this.walk(time, beat, delta)
    this.repair(time, delta, enemies)
    this.draw(time, delta, pilot)
    this.hang(delta)
    if (this.thrown) this.lead(pilot)
    this.thrown = false
    if (pilot.lives > 0) this.touch(pilot, delta)
    this.tangle(time, pilot)
    this.shipBefore = (this.shipBefore ?? new Vector3()).copy(pilot.position)
    this.shoulder(enemies, delta)
    this.flyRakes(time, beat)
    this.tumble(delta)
    this.shine(time, beat, delta, enemies)
  }

  /** Everything she starts, on the beat. She starts nothing while she is herself. */
  private attack(time: number, beat: number, whole: number, enemies: readonly Raider[], pilot: Flight) {
    if (this.fight.stage !== 'cursed') return
    const rake = rakes[this.act]
    // Rakes fall between swings, not on top of them.
    const due = (whole + rakeOffset) % rake.every === 0 || (this.parked && whole - this.lastRakeBeat >= parkRakeEvery)
    if (due) this.callRake(rake, time, beat, whole, enemies, pilot)
    if (whole < this.volleyAt) return
    const volley = volleys[this.act]
    this.volleyAt = whole + volley.every
    for (let place = 0; place < volley.legs; place++) this.coming.push(time + place * volley.apart * this.kit.beatLength)
  }

  /** Raises the leg nearest where you will be, if any is near enough. */
  private swing(time: number) {
    const mark = bearingOf(this.mark)
    if (mark.range > reach + 40) return
    const [leg] = this.standing.filter(leg => leg.stance.stage === 'gripping')
      .map(leg => ({ leg, off: Math.abs(apart(this.thetaOf(leg), mark.theta)) }))
      .filter(({ leg, off }) => off < swingArc && !this.across(leg, crosses))
      .sort((a, b) => a.off - b.off)
    if (!leg) return
    leg.leg.stance = turnLeg(leg.leg.stance, { type: 'swing', time, mark })
    this.kit.sound.play('coil')
  }

  /** Whether any leg on the far side of her axis from `leg` is doing what `what` asks. */
  private across(leg: Leg, what: (stance: Stance) => boolean) {
    const here = this.thetaOf(leg)
    return this.standing.some(other => other !== leg && what(other.stance) && Math.abs(apart(here, this.thetaOf(other))) > farSide)
  }

  /** Slices meet on her axis and nowhere else, so only one leg is ever across it, and only with nothing out beyond. */
  private mayCross(leg: Leg) {
    return !this.across(leg, isOut) && !this.standing.some(other => other !== leg && crosses(other.stance))
  }

  private thetaOf({ stance }: Leg) { return stance.stage === 'gone' ? 0 : thetaOf(stance, this.lastTime ?? 0) }
  /** Where leg `leg` stands when she is not stretched. */
  private home(leg: number) { return legAngle(leg) + this.round }

  /** How far leg `leg` may turn either way before its slice comes too close to a neighbour's, now or where that neighbour is stepping to. */
  private room(index: number): readonly [number, number] {
    const here = this.thetaOf(this.legs[index])
    const gap = (step: -1 | 1) => {
      for (let away = 1; away < legCount; away++) {
        const other = this.legs[(index + step * away + legCount * 2) % legCount]
        if (other.stance.stage === 'gone' && !other.mend) continue
        const spots = other.mend ? [other.mend.hold.theta] : [this.thetaOf(other), ...other.stance.stage === 'stepping' ? [other.stance.to.theta] : []]
        return Math.min(...spots.map(spot => MathUtils.euclideanModulo(step * (spot - here), Math.PI * 2))) - spacing
      }
      return Math.PI
    }
    return [-Math.max(0, gap(-1)), Math.max(0, gap(1))]
  }

  /** She walks round the cave's mouth on her feet, one here and one there, to bring a leg to bear on you. */
  private walk(time: number, beat: number, delta: number) {
    const mark = bearingOf(this.scratch.copy(this.shipBefore ?? this.center).applyMatrix4(this.fromWorld))
    let off = Infinity
    for (const leg of this.standing) {
      const away = apart(this.home(leg.index), mark.theta)
      if (Math.abs(away) < Math.abs(off)) off = away
    }
    const still = this.fight.stage !== 'cursed' || !Number.isFinite(off)
    // Nothing to chase: she paces from side to side.
    const wanted = still ? 0 : Math.abs(off) > walkSlack ? Math.sign(off) * walkSpeed : .17 * Math.sin(beat * Math.PI / 16)
    // She holds still while a leg is being welded on, so it goes on where it belongs.
    const held = this.legs.some(({ mend, index }) => mend && Math.abs(apart(mend.hold.theta, this.home(index) + wanted * .6)) > .22)
    this.walking = MathUtils.damp(this.walking, held ? 0 : wanted, walkEase, delta)
    this.round += this.walking * delta
    this.raider.roll = this.round
    for (const leg of this.standing) {
      if (leg.stance.stage !== 'gripping') continue
      const off = apart(leg.stance.on.theta, this.home(leg.index))
      if (Math.abs(off) < stride) continue
      // Never two neighbours at once: something always holds her up.
      const beside = [1, legCount - 1].map(step => this.legs[(leg.index + step) % legCount].stance.stage)
      if (beside.includes('stepping')) continue
      const [back, on] = this.room(leg.index)
      const step = MathUtils.clamp(off + Math.sign(off) * strideLead, back, on)
      if (Math.abs(step) < stride / 2) continue
      leg.stance = turnLeg(leg.stance, { type: 'step', time, to: this.foothold(leg.index, leg.stance.on.theta + step) })
    }
  }

  /** Where leg `leg` folds down to from wherever it is. */
  private rest(leg: Leg): Foothold {
    const here = this.thetaOf(leg), [back, on] = this.room(leg.index)
    return this.foothold(leg.index, here + MathUtils.clamp(apart(here, this.home(leg.index)), Math.max(back, -longStep), Math.min(on, longStep)))
  }

  /** Spiders weld new legs on where old ones came off. Shoot the welder and what it had made falls away. */
  private repair(time: number, delta: number, enemies: readonly Raider[]) {
    const { effects, sound } = this.kit
    const free = this.fight.stage === 'open'
    for (const leg of this.legs) {
      if (leg.stance.stage !== 'gone') continue
      if (leg.mend && (free || !leg.mend.welder.health)) this.abandon(leg, leg.mend, time)
      if (free || leg.spent || time < leg.lostAt + mendAfter) continue
      const welders = this.legs.flatMap(({ mend }) => mend?.welder ?? [])
      if (!leg.mend && welders.length < mendersAt[this.act]) {
        const [welder] = enemies.filter(enemy => enemy.species === 'spiderling' && enemy.settled && !welders.includes(enemy))
          .sort((a, b) => a.position.distanceToSquared(this.center) - b.position.distanceToSquared(this.center))
        if (welder) leg.mend = this.begin(leg, welder)
      }
      const { mend } = leg
      if (!mend) continue
      this.showMend(leg, mend)
      const { welder } = mend
      // It sits out in the open at the end of its work, where you can see it and shoot it.
      const spot = along(mend.hold.theta, mend.hold.bend.thigh, 90 + 230 * mend.done, new Vector3())
      spot.x += 46
      welder.station = spot.applyMatrix4(hauler)
      welder.stationPace = mendPace
      if (welder.position.distanceTo(spot) > 50) continue
      welder.focus = .7 + .3 * Math.sin(time * 41)
      mend.done = Math.min(1, mend.done + delta / mendTime)
      if ((mend.spark -= delta) <= 0) {
        mend.spark = .07
        effects.spray(this.scratch.copy(leg.pose.knee).lerp(welder.position, .6), 3, .5)
      }
      if (mend.done < 1) continue
      welder.station = null
      welder.focus = 0
      sound.play('bank')
      effects.spray(leg.pose.knee, 40, 1.1)
      leg.mend = null
      leg.stance = { stage: 'gripping', on: mend.hold, since: time }
    }
  }

  /** The work stops, and what there was of it tumbles away. */
  private abandon(leg: Leg, { welder, done }: Mend, time: number) {
    welder.station = null
    welder.focus = 0
    leg.segments.forEach((piece, place) => {
      if (done * 3 > place) this.throwAway(piece, leg, place)
      else piece.removeFromParent()
    })
    for (const part of [...leg.hinges, ...leg.halos, leg.slice, leg.arc]) part.removeFromParent()
    leg.mend = null
    leg.lostAt = time + mendAgain
  }

  /** The slice nearest `theta` with room for leg `index` between its neighbours, or null when they have closed the gap. */
  private vacancy(index: number, theta: number) {
    const edge = (step: -1 | 1) => {
      for (let away = 1; away < legCount; away++) {
        const other = this.legs[(index + step * away + legCount * 2) % legCount]
        if (other.stance.stage === 'gone' && !other.mend) continue
        const spots = other.mend ? [other.mend.hold.theta] : [this.thetaOf(other), ...other.stance.stage === 'stepping' ? [other.stance.to.theta] : []]
        return Math.min(...spots.map(spot => step * apart(theta, spot))) - spacing
      }
      return Math.PI
    }
    const back = -edge(-1), on = edge(1)
    return back > on ? null : theta + MathUtils.clamp(0, back, on)
  }

  /** Scrap goes up where leg `leg` was, if there is still room for it. */
  private begin(leg: Leg, welder: Raider): Mend | null {
    const theta = this.vacancy(leg.index, this.home(leg.index))
    if (theta === null) return null
    Object.assign(leg, { ...this.forge(leg.index, true, { stage: 'gone' }), lostAt: leg.lostAt })
    return { welder, done: 0, hold: this.foothold(leg.index, theta), spark: 0 }
  }

  /** A half-made leg: as much of it as has been welded, from the hip out. */
  private showMend(leg: Leg, { done, hold }: Mend) {
    poseOf(hold.theta, hold.bend, this.local)
    for (const key of ['hip', 'knee', 'ankle', 'tip'] as const) leg.before[key].copy(leg.pose[key].copy(this.local[key]).applyMatrix4(hauler))
    this.place(leg, hold.theta)
    leg.segments.forEach((part, place) => {
      const made = MathUtils.clamp(done * 3 - place, 0, 1)
      part.visible = made > .02
      part.scale.z = Math.max(.02, made)
      leg.hinges[place].visible = made > 0
    })
  }

  /** Whether you have stayed near one spot too long (see PARKING). */
  private park(time: number, pilot: Flight) {
    if (!this.parkedAt || pilot.position.distanceTo(this.parkedAt) > parkRadius) {
      this.parkedAt = (this.parkedAt ?? new Vector3()).copy(pilot.position)
      this.parkedSince = time
    }
    const byOrb = this.kit.obstacles.relays.some(({ center }) => center.distanceTo(pilot.position) < orbLinger.radius)
    this.parked = pilot.lives > 0 && time - this.parkedSince > (byOrb ? orbLinger.after : parkAfter)
  }

  private change(fight: Fight) {
    const { sound, barrage, effects } = this.kit
    const before = this.fight
    this.fight = fight
    if (fight === before) return
    if (fight.stage === 'cursed') {
      // It takes her back.
      sound.play('bank')
      sound.play('roar')
      return
    }
    if (fight.stage === 'within') return
    // She gets loose: she starts nothing more, every leg that is not limp folds down, and what is in the air falls apart.
    const time = this.lastTime ?? 0
    this.coming = []
    for (const leg of this.standing) {
      leg.stance = turnLeg(leg.stance, { type: 'flinch', time, to: this.rest(leg) })
      if (leg.stance.stage !== 'swinging') leg.trail = null
    }
    for (const at of barrage.clear(this.center, Infinity)) effects.spray(at, 3, .5)
    for (const rake of this.rakes) this.dropRake(rake)
    this.rakes = []
    sound.play('plead')
    if (fight.stage !== 'open') return
    for (const leg of this.legs) leg.arc.visible = leg.slice.visible = false
    // She has no grip left to fight with. The brood goes, the webs fall, and the way in stands open.
    this.kit.disband()
    for (const web of this.webs) web.ends = Math.min(web.ends, time + webFade)
    effects.burst(this.coreAt(this.scratch), this.facing, 260)
    sound.play('repair')
  }

  /** Flying into her open shutters takes you inside. Returns whether you just went in. */
  private enter(pilot: Flight) {
    if (!pilot.lives) return false
    // Where you are as her mouth sees it, however she is turned.
    this.raider.body.updateWorldMatrix(true, false)
    const at = this.raider.body.worldToLocal(this.scratch.copy(pilot.position))
    if (at.z > mawLip.depth || at.z < 1 || Math.hypot(at.x - matriarchCore[0], at.y - matriarchCore[1]) > mouthRoom) return false
    this.goIn(pilot)
    return true
  }

  private goIn(pilot: Flight) {
    this.change(advance(this.fight, { type: 'enter' }))
    this.kit.whiteout()
    this.kit.sound.play('jump')
    this.gullet.enter(pilot)
    pilot.immune = Math.max(pilot.immune, 1.5)
    for (const web of this.webs) web.dispose()
    this.webs = []
    // Your sights follow her furnace now.
    this.raider.body.visible = false
    this.gullet.sights(this.raider.position)
  }

  /** The run down to her furnace. */
  private within(time: number, delta: number, pilot: Flight) {
    this.gullet.update(time, delta, pilot)
    // Your sights go to the next pipe to burst. Only her furnace itself is really there.
    this.gullet.sights(this.raider.position)
    this.raider.intangible = !this.gullet.inChamber
    this.smoke.update(delta)
    if (this.gullet.over) this.kit.finish()
  }

  private coreAt(out: THREE.Vector3) {
    const core = this.raider.body.getObjectByName('core')
    if (!core) return out.copy(this.center)
    core.updateWorldMatrix(true, false)
    return core.getWorldPosition(out)
  }

  /** Moves every leg, places it, and shows how close each is to coming down. */
  private draw(time: number, delta: number, pilot: Flight | null) {
    const mark = bearingOf(this.mark)
    for (const leg of this.legs) {
      if (leg.stance.stage === 'gone') continue
      const was = leg.stance.stage
      leg.stance = turnLeg(leg.stance, { type: 'tick', senses: { time, delta, mark, room: this.room(leg.index), clear: this.mayCross(leg), floor: floorAt, rest: () => this.rest(leg) } })
      const { stance, pose, before, slice } = leg
      if (stance.stage === 'gone') continue
      if (stance.stage !== was) this.announce(leg, stance)
      if (leg.trail) {
        // Spun from the ankle: the foot whips on ahead of it.
        leg.trail.spin(bendOf(stance, time).shin)
        if (stance.stage !== 'swinging') {
          leg.trail.spin(stance.stage === 'jammed' ? Infinity : -Infinity)
          leg.trail = null
        }
      }
      poseOf(thetaOf(stance, time), bendOf(stance, time), this.local)
      for (const key of ['hip', 'knee', 'ankle', 'tip'] as const) {
        before[key].copy(pose[key])
        pose[key].copy(this.local[key]).applyMatrix4(hauler)
        if (!delta) before[key].copy(pose[key])
      }
      this.place(leg, thetaOf(stance, time))
      const heat = heatOf(stance, time)
      if (stance.stage === 'stunned') {
        // Limp: the leg goes dim and its balls blaze mint like the orb that did it. They gutter as it comes round.
        const left = stance.ends - time, lit = left < 1.2 ? .35 + .5 * Math.abs(Math.sin(time * 16)) : .85 + .15 * Math.sin(time * 9)
        leg.heat.emissive.copy(limpColor).multiplyScalar(.07)
        leg.balls.emissive.copy(limpColor).multiplyScalar(lit)
        leg.hinges.forEach((hinge, place) => hinge.scale.setScalar(ballSizes[place] * limpSwell * (1 + .06 * Math.sin(time * 9 + place))))
        leg.halos.forEach((halo, place) => {
          halo.position.copy(points(pose)[place])
          halo.material.opacity = .75 * lit
        })
        continue
      }
      leg.heat.emissive.copy(heatColor).multiplyScalar(heat * .9)
      leg.balls.emissive.copy(leg.heat.emissive)
      if (was === 'stunned') {
        leg.hinges.forEach((hinge, place) => hinge.scale.setScalar(ballSizes[place]))
        for (const halo of leg.halos) halo.material.opacity = 0
      }
      slice.visible = stance.stage === 'poised' || stance.stage === 'swinging'
      if (stance.stage === 'poised') slice.material.opacity = .04 + .1 * heat + .025 * Math.sin(time * 26) * heat
      else if (stance.stage === 'swinging') slice.material.opacity = .16 * Math.max(0, 1 - (time - stance.began) / swingTime)
      this.crackle(leg, time, pilot)
    }
  }

  /** Puts a leg's pieces where its pose says. */
  private place(leg: Leg, theta: number) {
    const at = points(leg.pose)
    // Every piece keeps the same side to its slice, so none ever twists.
    this.aim.set(0, -Math.sin(theta), Math.cos(theta)).transformDirection(hauler)
    leg.segments.forEach((part, place) => {
      part.position.copy(at[place])
      part.up.crossVectors(this.push.subVectors(at[place + 1], at[place]), this.aim).normalize()
      part.lookAt(at[place + 1])
    })
    leg.hinges.forEach((hinge, place) => {
      hinge.position.copy(at[place])
      hinge.quaternion.copy(leg.segments[place].quaternion)
    })
  }

  /** Her webs: spun, hung, and torn or flown into. */
  private tangle(time: number, pilot: Flight) {
    const ship = this.start.copy(pilot.position).applyMatrix4(this.fromWorld)
    this.webs = this.webs.filter(web => {
      if (web.update(time, ship)) {
        // It catches you, drilling or not, and comes apart round you.
        this.kit.effects.spray(pilot.position, 26, .9)
        if (pilot.snare()) web.ends = Math.min(web.ends, time + webFade * .6)
      }
      if (time < web.ends) return true
      web.dispose()
      return false
    })
  }

  /** Bends your throw toward the next link: a ball of a limp leg if there is one, or else a lit orb. */
  private lead(pilot: Flight) {
    const heading = this.aim.copy(pilot.velocity).normalize()
    const limp = this.legs.filter(leg => leg.stance.stage === 'stunned').flatMap(leg => points(leg.pose).slice(0, 3))
    const lit = this.kit.obstacles.relays.filter((_, index) => pilot.orbReady(index)).map(({ center }) => center)
    for (const spots of [limp, lit]) {
      const [next] = spots.map(spot => ({ to: spot.clone().sub(pilot.position), off: 0 }))
        .map(({ to }) => ({ away: to.length(), off: heading.angleTo(to), to }))
        .filter(({ away, off }) => away > 20 && away < chainRange && off < chainCone)
        .sort((a, b) => a.off - b.off)
      if (next) return pilot.bend(next.to.normalize(), chainBend)
    }
  }

  /**
   * The orbs shy away from her metal: one in the way of a raised leg swings aside in its claw before the leg comes, and
   * drifts back after. So she can come down exactly where you are, orb or no orb, and nothing passes through anything.
   */
  private hang(delta: number) {
    const time = this.lastTime ?? 0
    for (const orb of this.orbs) {
      const wanted = this.aim.setScalar(0)
      for (const { stance, pose } of this.standing) {
        if (stance.stage === 'gone' || stance.stage === 'gripping') continue
        if (this.scratch.copy(pose.tip).applyMatrix4(this.fromWorld).x < 300) continue
        const theta = thetaOf(stance, time), side = this.push.set(0, -Math.sin(theta), Math.cos(theta))
        const off = this.scratch.copy(orb.home).add(wanted).dot(side)
        // Behind her axis the slice is a leg's far side: nothing there to dodge.
        if (Math.abs(off) >= orbBerth || orb.home.y * Math.cos(theta) + orb.home.z * Math.sin(theta) < 0) continue
        wanted.addScaledVector(side, (off < 0 ? -orbBerth : orbBerth) - off)
      }
      // A soft spring, so it swings rather than jumps.
      orb.speed.addScaledVector(this.scratch.subVectors(wanted, orb.aside), 34 * delta).multiplyScalar(Math.exp(-8.5 * delta))
      orb.aside.addScaledVector(orb.speed, delta)
      orb.center.copy(orb.home).add(orb.aside).applyMatrix4(hauler)
      orb.claw.position.copy(orb.center)
    }
  }

  /** Sound and sparks as a leg changes what it is doing. */
  private announce(leg: Leg, stance: Stance) {
    const { sound, effects } = this.kit
    if (stance.stage === 'poised') {
      const { theta, from, to } = stance.cut
      leg.slice.lay(theta, from, to)
      sound.play('lock')
    } else if (stance.stage === 'swinging') {
      leg.trail = new Trail(stance.cut.theta, stance.cut.from, stance.cut.to)
      leg.trail.ends = stance.ends + webLife
      this.webs.push(leg.trail)
      this.kit.group.add(leg.trail.mesh)
      sound.play('drill')
    }
    else if (stance.stage === 'jammed') {
      effects.spray(leg.pose.tip, stance.cut.buried ? 60 : 14, stance.cut.buried ? 1.6 : .8)
      if (stance.cut.buried) sound.play('heavy')
    }
  }

  /** While a leg is inside a lit orb's blast, a crackle jumps between them: slam it now. */
  private crackle(leg: Leg, time: number, pilot: Flight | null) {
    leg.arc.visible = false
    if (!pilot || this.fight.stage === 'open') return
    this.kit.obstacles.relays.forEach(({ center }, index) => {
      if (leg.arc.visible || !pilot.orbReady(index) || leg.stance.stage === 'stunned' || this.gapTo(leg, center) > this.kit.blast()) return
      leg.arc.visible = true
      leg.arc.shine(center, this.end.copy(this.near).add(this.scratch.randomDirection().multiplyScalar(5)), 2 + 2.5 * Math.random(), .8 + .7 * Math.random(), 1, time)
    })
  }

  /** How far `point` is from a leg's surface. Leaves the nearest point of the leg in `near`. */
  private gapTo({ pose }: Leg, point: THREE.Vector3) {
    const at = points(pose)
    let least = Infinity
    segments.forEach(({ girth }, place) => {
      this.closest(at[place], at[place + 1], point, this.start)
      const gap = this.start.distanceTo(point) - girth
      if (gap >= least) return
      least = gap
      this.near.copy(this.start)
    })
    return least
  }

  /** The ball of a limp leg nearest `point`, and how far off its surface is. */
  private ballOf({ pose }: Leg, point: THREE.Vector3) {
    return points(pose).slice(0, 3).map((at, place) => ({ at, gap: at.distanceTo(point) - ballSizes[place] * limpSwell }))
      .reduce((a, b) => b.gap < a.gap ? b : a)
  }

  /**
   * The legs are solid. One coming down costs a life and throws you clear, and gives a boost back if it only just
   * misses. Otherwise a leg is something to bounce off: drilling into one kicks you away at slam speed and pays for the drill.
   */
  private touch(pilot: Flight, delta: number) {
    const from = this.shipBefore ?? pilot.position
    for (const leg of this.legs) {
      const { stance, pose, before } = leg
      if (stance.stage === 'gone') continue
      const hot = deadly(stance)
      // Only the balls give. The iron between them throws you off like any other leg.
      if (stance.stage === 'stunned' && pilot.drilling && this.ballOf(leg, pilot.position).gap < limpRoom) {
        this.shatter(leg, pilot)
        return
      }
      const now = points(pose), then = points(before)
      for (let place = 0; place < segments.length; place++) {
        if (this.sweep(pilot, from, now[place], now[place + 1], then[place], then[place + 1], segments[place].girth + shipRadius, delta, hot)) return
      }
      if (this.sweep(pilot, from, pose.knee, pose.knee, before.knee, before.knee, kneeRadius + shipRadius, delta, hot)) return
      if (stance.stage === 'swinging' && !stance.skimmed && pilot.immune <= 0 && this.gapTo(leg, pilot.position) < skimRoom) {
        leg.stance = turnLeg(stance, { type: 'skim' })
        pilot.graze()
        pilot.refund()
      }
    }
  }

  /** Whether the capsule from `a` to `b` (from `a0` to `b0` last frame) touched the ship on the way, and if so, throws the ship off it. */
  private sweep(pilot: Flight, from: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, a0: THREE.Vector3, b0: THREE.Vector3, reach: number, delta: number, hot: boolean) {
    const moved = Math.max(a.distanceTo(a0), b.distanceTo(b0), pilot.position.distanceTo(from))
    const steps = Math.min(sweepSteps, Math.max(1, Math.ceil(moved / (reach * .8))))
    for (let step = 1; step <= steps; step++) {
      const share = step / steps
      const start = this.start.lerpVectors(a0, a, share)
      const end = this.end.lerpVectors(b0, b, share)
      const ship = this.aim.lerpVectors(from, pilot.position, share)
      this.closest(start, end, ship, this.near)
      if (ship.distanceTo(this.near) >= reach) continue
      this.shove(pilot, a, b, a0, b0, delta, reach, hot)
      return true
    }
    return false
  }

  /** The nearest point to `point` on the segment from `a` to `b`, written to `out`. Returns how far along it is, 0 to 1. */
  private closest(a: THREE.Vector3, b: THREE.Vector3, point: THREE.Vector3, out: THREE.Vector3) {
    const span = this.push.subVectors(b, a), length = span.lengthSq()
    const share = length > 0 ? MathUtils.clamp(this.scratch.subVectors(point, a).dot(span) / length, 0, 1) : 0
    out.copy(a).addScaledVector(span, share)
    return share
  }

  private shove(pilot: Flight, a: THREE.Vector3, b: THREE.Vector3, a0: THREE.Vector3, b0: THREE.Vector3, delta: number, girth: number, hot: boolean) {
    const share = this.closest(a, b, pilot.position, this.near)
    const was = this.end.lerpVectors(a0, b0, share)
    const legVelocity = this.start.subVectors(this.near, was).multiplyScalar(delta > 0 ? 1 / delta : 0)
    const normal = this.aim.subVectors(pilot.position, this.near)
    // Still clear of it means it swept right through you: you go the way it was swinging.
    if (normal.length() >= girth || normal.lengthSq() < 1e-6) normal.copy(legVelocity.lengthSq() > 1e-6 ? legVelocity : this.push.subVectors(this.near, this.center))
    normal.normalize()
    pilot.position.copy(this.near).addScaledVector(normal, girth + .5)
    // Never thrown straight into the rock: out toward open space instead.
    if (this.kit.obstacles.distance(pilot.position, normal, knockRoom) < knockRoom) {
      normal.add(this.push.set(...openSpace).applyMatrix4(hauler).sub(pilot.position).normalize().multiplyScalar(2)).normalize()
    }
    if (pilot.drilling) {
      if (this.lastTime! >= this.legGuardUntil && pilot.velocity.dot(normal) < 0) {
        this.legGuardUntil = this.lastTime! + legGuard
        pilot.ricochet(normal.clone())
        pilot.refund()
        this.lead(pilot)
        this.kit.effects.spray(pilot.position, 24, 1)
      }
      return
    }
    // Leaning on a resting leg just turns you aside.
    pilot.glance(normal.clone())
    if (!hot) return
    pilot.damage()
    pilot.immune = Math.max(pilot.immune, knockGrace)
    const away = pilot.velocity.dot(normal) - legVelocity.dot(normal)
    if (away < knock) pilot.velocity.addScaledVector(normal, Math.min(260, knock - away))
    this.kit.effects.spray(this.near, 10, .7)
  }

  /** Her spiderlings give way to her legs, and any that a leg comes down on are crushed. */
  private shoulder(enemies: readonly Raider[], delta: number) {
    for (const enemy of [...enemies]) {
      if (enemy.species !== 'spiderling' || !enemy.health) continue
      for (const leg of this.standing) {
        const short = enemy.radius * .8 - this.gapTo(leg, enemy.position)
        if (short <= 0) continue
        if (deadly(leg.stance)) {
          this.kit.crush(enemy)
          break
        }
        enemy.position.addScaledVector(this.aim.subVectors(enemy.position, this.near).normalize(), Math.min(short, 420 * delta))
      }
    }
  }

  /** Every gun she faces rings off her legs. */
  deflect(path: THREE.Ray, reach: number) {
    if (this.fight.stage === 'within') return null
    let nearest: number | null = null
    this.ray.copy(path)
    for (const { stance, pose } of this.legs) {
      if (stance.stage === 'gone') continue
      const at = points(pose)
      segments.forEach(({ girth }, place) => {
        const gap = Math.sqrt(this.ray.distanceSqToSegment(at[place], at[place + 1], this.start))
        const distance = Math.max(0, this.start.distanceTo(path.origin) - girth)
        if (gap < girth && distance <= (nearest ?? reach)) nearest = distance
      })
    }
    return nearest
  }

  /** You have drilled a ball of a limp leg: the leg flies apart and you bounce off it, on toward the next thing in the chain. */
  private shatter(leg: Leg, pilot: Flight) {
    const normal = pilot.position.clone().sub(this.ballOf(leg, pilot.position).at)
    if (normal.lengthSq() < 1e-6) normal.copy(pilot.velocity).negate()
    this.gapTo(leg, pilot.position)
    this.lose(leg)
    pilot.ricochet(normal.normalize())
    pilot.refund()
    pilot.impact(1.6)
    // The bounce sets which way you go; this only leans it toward the next link, if there is one that way.
    this.lead(pilot)
  }

  /** A leg comes off for good, or until her spiders weld another on. */
  private lose(leg: Leg) {
    const { effects, sound, beatLength } = this.kit
    effects.burst(this.near, this.facing, 170)
    for (const joint of points(leg.pose)) effects.spray(joint, 34, 1.4)
    this.tearOff(leg)
    sound.play('kill')
    sound.play('heavy')
    this.lost++
    this.act = this.lost >= actAt[1] ? 2 : this.lost >= actAt[0] ? 1 : 0
    this.kit.tore()
    this.change(advance(this.fight, { type: 'lost leg', time: this.lastTime ?? 0, left: this.standing.length, reel: reelBeats * beatLength }))
  }

  private tearOff(leg: Leg) {
    if (leg.stance.stage === 'gone') return
    leg.stance = turnLeg(leg.stance, { type: 'tear' })
    leg.lostAt = this.lastTime ?? 0
    leg.spent = leg.scrap
    leg.trail = null
    leg.heat.emissive.setScalar(0)
    leg.segments.forEach((piece, place) => this.throwAway(piece, leg, place))
    for (const part of [...leg.hinges, ...leg.halos, leg.slice, leg.arc]) part.removeFromParent()
  }

  /** Sends one piece of a leg tumbling off into space. Segments spin about their middle, not their end. */
  private throwAway(piece: THREE.Object3D, leg: Leg, place: number) {
    const now = points(leg.pose), then = points(leg.before)
    const middle = new Vector3().lerpVectors(now[place], now[place + 1], .5)
    const was = new Vector3().lerpVectors(then[place], then[place + 1], .5)
    const pivot = new THREE.Group()
    pivot.position.copy(middle)
    this.kit.group.add(pivot)
    pivot.attach(piece)
    const swing = middle.clone().sub(was).multiplyScalar(60).clampLength(0, 260)
    const velocity = middle.clone().sub(this.center).setLength(debrisFling + Math.random() * 60).add(swing).add(new Vector3().randomDirection().multiplyScalar(40))
    this.debris.push({ body: pivot, velocity, axis: new Vector3().randomDirection(), spin: 1.5 + Math.random() * 3, life: debrisLife + Math.random() * debrisSpread, spark: 0 })
  }

  private tumble(delta: number) {
    const { effects, sound, obstacles } = this.kit
    this.debris = this.debris.filter(piece => {
      piece.life -= delta
      // A piece about to reach a wall bursts against it there and then.
      const step = piece.velocity.length() * delta
      if (step > 0 && obstacles.distance(piece.body.position, this.scratch.copy(piece.velocity).normalize(), step + debrisMargin) < step + debrisMargin) piece.life = 0
      else piece.body.position.addScaledVector(piece.velocity, delta)
      piece.velocity.multiplyScalar(Math.exp(-.35 * delta))
      piece.body.rotateOnAxis(piece.axis, piece.spin * delta)
      if ((piece.spark -= delta) <= 0) {
        piece.spark = debrisSparks
        effects.spray(piece.body.position, 2, .45)
      }
      if (piece.life > 0) return true
      effects.spray(piece.body.position, 30, 1.1)
      effects.burst(piece.body.position, this.facing, 55)
      sound.play('kill')
      piece.body.removeFromParent()
      return false
    })
  }

  /** One puff from each of her stacks. */
  private steam(color: number) {
    for (const stack of this.raider.body.children) if (stack.name === 'stack') {
      stack.getWorldPosition(this.scratch)
      this.aim.subVectors(this.scratch, this.center).normalize().multiplyScalar(46).addScaledVector(new Vector3(1, 0, 0).transformDirection(hauler), 34)
      this.smoke.puff(this.scratch, this.aim, 130 + 60 * Math.random(), color)
    }
  }

  /** Her eyes, her furnace, her shutters and her smoke. */
  private shine(time: number, beat: number, delta: number, enemies: readonly Raider[]) {
    const herOwn = this.fight.stage !== 'cursed', bare = this.fight.stage === 'open'
    this.free = MathUtils.damp(this.free, herOwn ? 1 : 0, herOwn ? 3 : 7, delta)
    if (this.eyes) {
      // Red and steady while it has her; blue and unsteady, close to going out, while she is herself.
      this.eyes.color.lerpColors(cursed, herself, this.free)
        .multiplyScalar(MathUtils.lerp(1 + .25 * pulse(beat), .62 + .3 * Math.sin(time * 2.6) + (Math.sin(time * 37) > .8 ? -.25 : 0), this.free))
    }
    // The shutters part to let each new spider out.
    const birth = enemies.some(enemy => enemy.species === 'spiderling' && enemy.position.distanceToSquared(this.center) < 250 ** 2)
    const wanted = bare ? 1 : birth || herOwn ? birthGap : 0
    this.open = wanted > this.open ? Math.min(wanted, this.open + delta * shutterSpeed.open) : Math.max(wanted, this.open - delta * shutterSpeed.shut)
    const { open } = this
    const grinding = !bare && open > 0 ? .03 * Math.sin(time * 70) : 0
    for (const shutter of this.shutters) shutter.rotation.y = Math.sign(shutter.position.x) * (shutterSwing * open + grinding)
    if (time >= this.nextPuff) {
      // Her stacks smoke on the beat, thick black while it works her and thin pale steam while she is herself.
      this.nextPuff = time + this.kit.beatLength * (herOwn ? 1.5 : .75)
      this.steam(herOwn ? 0x8b98a4 : 0x2b2422)
    }
    this.smoke.update(delta)
    this.beckon(time, delta, bare)
    if (!this.core) return
    const { mesh, glow: halo, sprite, size } = this.core
    const blaze = .3 + .7 * open
    mesh.color.copy(coreFull).multiplyScalar(blaze * (1 + .25 * pulse(beat) * open)).lerp(white, this.raider.flash)
    halo.color.copy(mesh.color)
    halo.opacity = Math.min(1, .25 + .75 * open)
    sprite.scale.setScalar(size * (1 + open * (1.4 + .9 * pulse(beat)) + .4 * this.raider.flash))
    // Once she lets you in there is no fire in the way, only the way in.
    mesh.color.multiplyScalar(1 - this.gape)
    halo.opacity *= 1 - this.gape
    this.shrinkCore(1 - this.gape)
  }

  /** Her fire drops back out of sight down her throat. */
  private shrinkCore(share: number) {
    this.raider.body.getObjectByName('core')?.scale.setScalar(Math.max(.01, share))
  }

  /** Throws her mouth open and streams light into it, or shuts it. */
  private beckon(time: number, delta: number, wanted: boolean) {
    // The shutters first, then the mouth behind them.
    this.gape = MathUtils.clamp(this.gape + (wanted && this.open > .7 ? delta : -delta) * 2.2, 0, 1)
    const spread = MathUtils.smootherstep(this.gape, 0, 1)
    if (this.maw) {
      this.maw.visible = spread > 0
      this.maw.scale.set(.75 + .25 * spread, .75 + .25 * spread, Math.max(.01, .5 + .5 * spread))
    }
    // Light runs down her throat, lip to dark, over and over.
    this.throat.forEach((hoop, index) => hoop.material.color.copy(herself).multiplyScalar(.3 + .9 * Math.max(0, Math.sin(time * 7 - index * .95)) ** 3))
    this.leading.forEach((hoop, index) => {
      const share = MathUtils.euclideanModulo(index / runway.hoops - time * runway.rate / 2, 1)
      hoop.visible = spread > 0
      hoop.position.set(matriarchCore[0], matriarchCore[1], MathUtils.lerp(mawLip.depth, runway.far, share))
      hoop.scale.setScalar(MathUtils.lerp(mawLip.radius, runway.wide, share))
      hoop.material.opacity = spread * .95 * Math.min(1, (1 - share) * 4)
    })
  }

  /**
   * Calls a rake: rows through where you will be, fired by the spiderlings nearest you. It lands on a beat at least
   * `tell` beats away, later if the furthest spiderling needs longer.
   */
  private callRake(rake: typeof rakes[keyof typeof rakes], time: number, beat: number, whole: number, enemies: readonly Raider[], pilot: Flight) {
    const { beatLength } = this.kit
    const crew = enemies.filter(enemy => enemy.species === 'spiderling' && enemy.settled)
      .sort((a, b) => a.position.distanceToSquared(pilot.position) - b.position.distanceToSquared(pilot.position))
      .slice(0, rakeCrewMost)
    if (crew.length < rakeCrew) return
    // The soonest the furthest of them could land a bolt on you, give or take a row's length.
    let flight = 0
    for (const drone of crew) flight = Math.max(flight, (drone.position.distanceTo(pilot.position) + rakeStep * rake.half) / boltSpeed)
    let landBeat = Math.ceil(Math.max(whole + rake.tell, beat + (flight + warning) / beatLength))
    // Laid where you will be if you hold course.
    const center = pilot.position.clone().addScaledVector(pilot.velocity, (landBeat - beat) * beatLength)
    this.lastRakeBeat = whole
    const facing = new Vector3().subVectors(center, crew[0].position).normalize()
    // Rows turn from one rake to the next, so no one dodge answers them all.
    const along = new Vector3().crossVectors(facing, THREE.Object3D.DEFAULT_UP)
    if (along.lengthSq() < 1e-4) along.set(1, 0, 0)
    along.normalize().applyAxisAngle(facing, this.rakesCalled * 1.9)
    const marks: THREE.Vector3[] = [center]
    const strands: [number, number][] = []
    for (let row = 0; row < rake.rows; row++) {
      const line = along.clone().applyAxisAngle(facing, row * Math.PI / rake.rows)
      for (const side of [-1, 1]) {
        let previous = 0
        for (let step = 1; step <= rake.half; step++) {
          marks.push(center.clone().addScaledVector(line, side * step * rakeStep))
          strands.push([previous, marks.length - 1])
          previous = marks.length - 1
        }
      }
    }
    // Each spiderling fires one unbroken stretch of the rows.
    const share = Math.ceil(marks.length / crew.length)
    const threads: Thread[] = marks.map((_, index) => ({ stage: 'waiting', drone: crew[Math.floor(index / share)] }))
    let longest = 0
    marks.forEach((point, index) => {
      const thread = threads[index]
      if (thread.stage === 'waiting') longest = Math.max(longest, point.distanceTo(thread.drone.position) / boltSpeed)
    })
    // A rake never lands before its furthest bolt can.
    if (beat + (longest + warning) / beatLength > landBeat) landBeat = Math.ceil(beat + (longest + warning) / beatLength)
    const geometry = new THREE.BufferGeometry().setFromPoints(marks)
    const ghost = new THREE.LineSegments(geometry, rakeLine.clone())
    ghost.frustumCulled = false
    this.kit.group.add(ghost)
    const called: Rake = { called: time, lands: time + (landBeat - beat) * beatLength, points: marks, threads, strands, ghost }
    this.rewire(called)
    this.rakes.push(called)
    this.rakesCalled++
    this.kit.sound.play('lock')
  }

  /** Redraws the faint line with only the stretches whose both ends will still land. */
  private rewire(rake: Rake) {
    const index: number[] = []
    for (const [from, to] of rake.strands) {
      if (rake.threads[from].stage !== 'gone' && rake.threads[to].stage !== 'gone') index.push(from, to)
    }
    rake.ghost.geometry.setIndex(index)
  }

  private dropRake(rake: Rake) {
    rake.ghost.removeFromParent()
    rake.ghost.geometry.dispose()
    rake.ghost.material.dispose()
  }

  private flyRakes(time: number, beat: number) {
    const { barrage, obstacles, sound, effects, beatLength } = this.kit
    let fired = false
    this.rakes = this.rakes.filter(rake => {
      let torn = false
      rake.threads.forEach((thread, index) => {
        if (thread.stage !== 'waiting') return
        const { drone } = thread
        // A dead or stunned spiderling's stretch never comes.
        if (!drone.health || drone.stunned) {
          rake.threads[index] = { stage: 'gone' }
          torn = true
          return
        }
        const fireAt = rake.lands - rake.points[index].distanceTo(drone.position) / boltSpeed
        if (time >= fireAt && !drone.arriving) {
          rake.threads[index] = { stage: 'flying', bolt: barrage.shoot(drone, rake.points[index], obstacles) }
          fired = true
        } else if (fireAt - time < warning) drone.focus = Math.max(drone.focus, 1 - Math.max(0, fireAt - time) / warning)
      })
      if (torn) this.rewire(rake)
      // The faint line firms up as the rake nears, throbbing on the beat, and flashes as it lands.
      const { material } = rake.ghost
      if (time < rake.lands) {
        const ripe = (time - rake.called) / (rake.lands - rake.called)
        const last = rake.lands - time < beatLength ? .25 * Math.sin(time * 40) : 0
        material.opacity = Math.min(1, .12 + .45 * ripe * ripe + .15 * pulse(beat) * ripe + last)
        return true
      }
      material.opacity = .9 * Math.max(0, 1 - (time - rake.lands) / ghostFade)
      if (time < rake.lands + rakeAfter) return true
      // Well past you now: the rows snap.
      const snapping = new Set<THREE.Object3D>()
      for (const thread of rake.threads) if (thread.stage === 'flying') snapping.add(thread.bolt)
      for (const at of barrage.erase(snapping)) effects.spray(at, 2, .35)
      this.dropRake(rake)
      return false
    })
    if (fired) sound.play('volley')
  }

  /** Her spiderlings' bolts are shot down by the fight itself; she has nothing else to burst. */
  shootDown() { return null }

  /** An orb's blast knocks every leg inside it limp, and breaks one that was only scrap. */
  shock({ center, hurt }: Shock) {
    if (this.fight.stage === 'within') return
    const { effects, sound } = this.kit, time = this.lastTime ?? 0
    for (const rake of this.rakes) this.dropRake(rake)
    this.rakes = []
    for (const leg of this.standing) {
      if (this.gapTo(leg, center) > hurt) continue
      effects.burst(this.near, this.facing, 70)
      if (leg.scrap) {
        this.lose(leg)
        continue
      }
      leg.stance = turnLeg(leg.stance, { type: 'stun', time })
      leg.slice.visible = leg.arc.visible = false
      leg.trail = null
      sound.play('snared')
    }
    this.thrown = true
  }

  /** Her furnace is out. You drift outside, and she is only herself. */
  fall() {
    const pilot = this.pilot
    if (pilot) this.gullet.leave(pilot)
    this.coming = []
    this.kit.whiteout()
    pilot?.alight(new Vector3(620, 40, 0).applyMatrix4(hauler), new Vector3(-1, 0, 0).transformDirection(hauler), -30)
    // The fight has already taken her out of the swarm; her body goes back up for its last moments.
    this.raider.position.copy(this.center)
    this.raider.body.visible = true
    // Her mouth hangs shut again, on what is left of her fire.
    this.gape = 0
    this.beckon(0, 0, false)
    this.shrinkCore(1)
    this.kit.group.add(this.raider.body)
    this.kit.sound.play('plead')
    this.death = { stage: 'dying', from: this.lastTime ?? 0 }
  }

  /** Her eyes stay blue. Her stacks give one last breath of steam, her fire goes down, and then her eyes go out. */
  aftermath(time: number) {
    const delta = this.lastTime === null ? 0 : Math.min(.1, Math.max(0, time - this.lastTime))
    this.lastTime = time
    this.tumble(delta)
    this.smoke.update(delta)
    if (this.death.stage !== 'dying') return this.debris.length > 0
    const share = (time - this.death.from) / lastBreath
    const eyes = 1 - MathUtils.smoothstep(share, .55, .92), fire = 1 - MathUtils.smoothstep(share, .1, .6)
    this.eyes?.color.copy(herself).multiplyScalar(eyes * (1 + .12 * Math.sin(time * 2)))
    for (const shutter of this.shutters) shutter.rotation.y = Math.sign(shutter.position.x) * shutterSwing * (.25 + .75 * fire)
    if (this.core) {
      this.core.mesh.color.copy(coreFull).multiplyScalar(.04 + .5 * fire)
      this.core.glow.opacity = .6 * fire
    }
    if (time >= this.nextPuff && share < .5) {
      this.nextPuff = time + .5
      this.steam(0x9fb0bd)
    }
    if (share >= 1) this.death = { stage: 'done' }
    return true
  }

  dispose() {
    for (const rake of this.rakes) this.dropRake(rake)
    this.rakes = []
    this.gullet.dispose()
    for (const web of this.webs) web.dispose()
    this.webs = []
    for (const piece of this.debris) piece.body.removeFromParent()
    this.debris = []
    for (const leg of this.legs) {
      for (const part of [...leg.segments, ...leg.hinges, ...leg.halos, leg.slice, leg.arc]) part.removeFromParent()
      leg.slice.geometry.dispose()
      leg.slice.material.dispose()
      leg.arc.material.dispose()
      leg.heat.dispose()
    }
    for (const { claw } of this.orbs) claw.removeFromParent()
    this.leading[0]?.geometry.dispose()
    for (const { material } of [...this.leading, ...this.throat]) material.dispose()
    this.smoke.dispose()
    this.eyes?.dispose()
    this.raider.body.removeFromParent()
    this.raider.station = null
  }
}
