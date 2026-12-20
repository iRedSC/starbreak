import { Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, TorusGeometry, Vector3 } from 'three'
import { glow } from './models'
import { relayNormal, relayRadius } from './orbit'

const core = new Mesh(new IcosahedronGeometry(relayRadius, 1), new MeshLambertMaterial({ color: 0x14f4c5, emissive: 0x007970, flatShading: true }))
const band = new Mesh(new TorusGeometry(relayRadius * .8, .62, 5, 20), new MeshBasicMaterial({ color: 0xbbffef }))
band.position.z = relayRadius * .61
core.add(band)
glow(core, 0x00ffa5, relayRadius * 4.2, [0, 0, relayRadius], .74)
glow(core, 0xb4ffee, relayRadius * 1.6, [0, 0, relayRadius], .9)

export class Rebounds extends Group {
  private normal = new Vector3()
  private orbs: { body: typeof core, pulse: number }[]

  constructor(centers: readonly Vector3[]) {
    super()
    this.orbs = centers.map(center => {
      const body = core.clone()
      body.position.copy(center)
      body.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), relayNormal)
      this.add(body)
      return { body, pulse: 0 }
    })
  }

  update(position: Vector3, velocity: Vector3, steering: Vector3, delta: number) {
    let bounced = false
    for (const orb of this.orbs) {
      const { body } = orb
      body.rotateZ(delta * .46)
      orb.pulse = Math.max(0, orb.pulse - delta * 3)
      body.scale.setScalar(1 - orb.pulse * .36)
      if (orb.pulse) continue
      const distance = this.normal.subVectors(position, body.position).length()
      const contact = relayRadius + 4.4
      if (distance >= contact || this.normal.dot(velocity) >= 0) continue
      this.normal.normalize()
      position.addScaledVector(this.normal, contact - distance)
      velocity.normalize().reflect(this.normal).addScaledVector(steering, .76)
      velocity.addScaledVector(relayNormal, Math.max(0, .52 - velocity.dot(relayNormal)))
      velocity.addScaledVector(this.normal, Math.max(0, .3 - velocity.dot(this.normal)))
      orb.pulse = 1
      bounced = true
    }
    return bounced
  }
}
