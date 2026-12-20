import { Color, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, Sprite, SpriteMaterial, TorusGeometry, Vector3 } from 'three'
import { glow } from './models'
import { relayNormal, relayRadius } from './orbit'

const relight = 8
const core = new Mesh(new IcosahedronGeometry(relayRadius, 1), new MeshLambertMaterial({ color: 0x14f4c5, emissive: 0x007970, flatShading: true }))
const band = new Mesh(new TorusGeometry(relayRadius * .8, .62, 5, 20), new MeshBasicMaterial({ color: 0xbbffef }))
band.position.z = relayRadius * .61
core.add(band)
glow(core, 0x00ffa5, relayRadius * 4.2, [0, 0, relayRadius], .74)
glow(core, 0xb4ffee, relayRadius * 1.6, [0, 0, relayRadius], .9)

const live = { color: new Color(0x14f4c5), emissive: new Color(0x007970), band: new Color(0xbbffef) }
const dark = { color: new Color(0x23302d), emissive: new Color(0x000000), band: new Color(0x3c4a46) }

type Orb = {
  body: Mesh<IcosahedronGeometry, MeshLambertMaterial>
  ring: MeshBasicMaterial
  halos: { material: SpriteMaterial, opacity: number }[]
  pulse: number
  /** 0 = just slammed, 1 = ready to slam again. */
  charge: number
}

/** A slam only happens when you drill into a lit orb; anything else is a plain bounce. */
export type Contact = { kind: 'slam' | 'bounce', center: Vector3 }

export class Rebounds extends Group {
  private normal = new Vector3()
  private orbs: Orb[]

  constructor(centers: readonly Vector3[]) {
    super()
    this.orbs = centers.map(center => {
      const body = core.clone() as Orb['body']
      body.material = body.material.clone()
      const ringMesh = body.children[0] as Mesh<TorusGeometry, MeshBasicMaterial>
      ringMesh.material = ringMesh.material.clone()
      const halos = body.children.filter((child): child is Sprite => child instanceof Sprite).map(sprite => {
        sprite.material = sprite.material.clone()
        return { material: sprite.material, opacity: sprite.material.opacity }
      })
      body.position.copy(center)
      body.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), relayNormal)
      this.add(body)
      return { body, ring: ringMesh.material, halos, pulse: 0, charge: 1 }
    })
  }

  private paint(orb: Orb) {
    const lit = orb.charge >= 1 ? 1 : orb.charge * .35
    orb.body.material.color.lerpColors(dark.color, live.color, lit)
    orb.body.material.emissive.lerpColors(dark.emissive, live.emissive, lit)
    orb.ring.color.lerpColors(dark.band, live.band, lit)
    for (const halo of orb.halos) halo.material.opacity = halo.opacity * lit
  }

  update(position: Vector3, velocity: Vector3, steering: Vector3, drilling: boolean, delta: number): Contact | null {
    let contact: Contact | null = null
    for (const orb of this.orbs) {
      const { body } = orb
      const wasReady = orb.charge >= 1
      orb.charge = Math.min(1, orb.charge + delta / relight)
      if (!wasReady && orb.charge >= 1) orb.pulse = .6
      body.rotateZ(delta * (orb.charge >= 1 ? .46 : .12))
      orb.pulse = Math.max(0, orb.pulse - delta * 3)
      body.scale.setScalar(1 - orb.pulse * .36)
      this.paint(orb)
      if (orb.pulse > .4) continue
      const distance = this.normal.subVectors(position, body.position).length()
      const reach = relayRadius + 4.4
      if (distance >= reach || this.normal.dot(velocity) >= 0) continue
      this.normal.normalize()
      position.addScaledVector(this.normal, reach - distance)
      velocity.normalize().reflect(this.normal).addScaledVector(steering, .76)
      velocity.addScaledVector(relayNormal, Math.max(0, .52 - velocity.dot(relayNormal)))
      velocity.addScaledVector(this.normal, Math.max(0, .3 - velocity.dot(this.normal)))
      velocity.normalize()
      const slam = drilling && orb.charge >= 1
      orb.pulse = 1
      if (slam) orb.charge = 0
      contact = { kind: slam ? 'slam' : 'bounce', center: body.position }
    }
    return contact
  }
}
