import * as THREE from 'three'
import { kindColor } from './lives'
import { captive } from './models'
import { captorKind, type Raider } from './swarm'

const orbitGap = 14
const orbitRate = 1.4
const orbitAcross = new THREE.Vector3(1, 0, 0)
const orbitOver = new THREE.Vector3(0, .35, 1).normalize()
const strand = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, .5)

type Held = { ship: THREE.Object3D, tether: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> }

/**
 * The ships captors are carrying. A ship caught in a tractor beam ends up here:
 * full size, swinging around its captor on a tether, until the captor dies and it is set free.
 * A captor can carry only one.
 */
export class Captives {
  private held = new Map<Raider, Held>()
  private place = new THREE.Vector3()
  private ahead = new THREE.Vector3()

  constructor(private group: THREE.Group) {}

  holds(enemy: Raider) { return this.held.has(enemy) }

  /** Hands a ship, torn away at `from`, to `enemy`. Returns false if it already carries one. */
  hold(enemy: Raider, from: THREE.Vector3) {
    if (this.held.has(enemy)) return false
    const ship = captive.clone()
    ship.position.copy(from)
    const tether = new THREE.Mesh(strand, new THREE.MeshBasicMaterial({ color: kindColor[captorKind[enemy.species] ?? 'A'], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
    this.group.add(ship, tether)
    this.held.set(enemy, { ship, tether })
    return true
  }

  /** Call when a captor dies. Returns where its ship was set free, or null if it carried none. */
  release(enemy: Raider) {
    const held = this.held.get(enemy)
    if (!held) return null
    this.held.delete(enemy)
    this.group.remove(held.ship, held.tether)
    held.tether.material.dispose()
    return held.ship.position.clone()
  }

  /** Swings each ship around its captor on a tilted orbit, nose along its path. */
  update(time: number) {
    for (const [enemy, { ship, tether }] of this.held) {
      const angle = time * orbitRate
      const radius = enemy.radius + orbitGap
      this.place.copy(enemy.position)
        .addScaledVector(orbitAcross, radius * Math.cos(angle))
        .addScaledVector(orbitOver, radius * Math.sin(angle))
      // It is hauled in from where it was caught rather than snapping onto the orbit.
      ship.position.lerp(this.place, .12)
      this.ahead.copy(orbitAcross).multiplyScalar(-Math.sin(angle)).addScaledVector(orbitOver, Math.cos(angle))
      ship.lookAt(this.ahead.negate().add(ship.position))
      ship.rotateZ(-.5)
      tether.material.opacity = .45 + .15 * Math.sin(time * 11)
      tether.position.copy(enemy.position)
      tether.lookAt(ship.position)
      tether.scale.set(.3, .3, enemy.position.distanceTo(ship.position))
    }
  }

  dispose() {
    for (const enemy of [...this.held.keys()]) this.release(enemy)
  }
}
