import * as THREE from 'three'
import type { Flight } from './flight'
import { seeker } from './models'
import type { Obstacles } from './orbit'
import type { Sound } from './sound'
import type { Wreckage } from './wreckage'

const { Vector3 } = THREE

const life = 8
const launchSpeed = 125
/** Faster than your cruise (110 m/s), slower than a boost (165): you cannot coast away from one, but you can outrun it. */
const topSpeed = 150
const spoolUp = 1.3
/** A pod flies straight out along its launch heading for the first of these seconds, then its steering comes in by the second: that is what sends it out wide and looping back. */
const steerFrom = .5
const steerFull = 1.3
/** Radians per second it can turn. At top speed its turning circle has a radius of about 80: turn tighter than that and it overshoots. */
const turnRate = 1.9
const size = 4.4
const hitRadius = 7.5
/** How close a shot has to pass to burst one. Generous, because shooting them down is meant to be the answer. */
const burstRadius = 9

type Pod = { mesh: THREE.Object3D, heading: THREE.Vector3, age: number }

/** The queen's homing seeker pods: they chase you, can be shot or drilled out of the sky, and burst on anything solid. */
export class Rockets {
  private pods: Pod[] = []
  private toPilot = new Vector3()
  private sphere = new THREE.Sphere()
  private touch = new Vector3()

  constructor(private group: THREE.Group, private effects: Wreckage, private sound: Sound) {}

  get count() { return this.pods.length }

  /** Launches a pod from `from`, setting off along `heading` before it starts to turn toward you. */
  launch(from: THREE.Vector3, heading: THREE.Vector3) {
    const mesh = seeker.clone()
    mesh.scale.setScalar(size)
    mesh.position.copy(from)
    this.group.add(mesh)
    this.pods.push({ mesh, heading: heading.clone().normalize(), age: 0 })
    this.sound.play('pod')
  }

  private burst(index: number) {
    const [{ mesh }] = this.pods.splice(index, 1)
    this.effects.spray(mesh.position, 22, .9)
    this.group.remove(mesh)
  }

  update(delta: number, pilot: Flight, obstacles: Obstacles) {
    for (let index = this.pods.length - 1; index >= 0; index--) {
      const pod = this.pods[index]
      const { mesh, heading } = pod
      pod.age += delta
      const toPilot = this.toPilot.subVectors(pilot.position, mesh.position)
      const range = toPilot.length()
      // Turn toward you, but only so fast.
      const off = heading.angleTo(toPilot.normalize())
      const steering = turnRate * THREE.MathUtils.smoothstep(pod.age, steerFrom, steerFull)
      if (off > 1e-4 && steering > 0) heading.lerp(toPilot, Math.min(1, steering * delta / off)).normalize()
      const speed = launchSpeed + (topSpeed - launchSpeed) * Math.min(1, pod.age / spoolUp)
      const step = speed * delta
      const blocked = obstacles.distance(mesh.position, heading, step) < step
      mesh.position.addScaledVector(heading, step)
      mesh.lookAt(this.touch.copy(mesh.position).add(heading))
      mesh.rotateZ(pod.age * 5)
      if (range < hitRadius + 2.3 && pilot.lives > 0) {
        // Drilling or the post-hit shield bursts it harmlessly.
        pilot.damage()
        this.burst(index)
      } else if (blocked || pod.age > life) this.burst(index)
    }
  }

  /**
   * The nearest pod a shot or beam along `path` would pass within reach of, inside `reach`, burst on the spot.
   * Returns how far along the path it was, or null if it met none.
   */
  shootDown(path: THREE.Ray, reach: number, pad = 0) {
    let nearest = -1, distance = reach
    this.pods.forEach(({ mesh }, index) => {
      this.sphere.set(mesh.position, burstRadius + pad)
      if (!path.intersectSphere(this.sphere, this.touch)) return
      const along = path.origin.distanceTo(this.touch)
      if (along > distance) return
      distance = along
      nearest = index
    })
    if (nearest < 0) return null
    this.burst(nearest)
    return distance
  }

  /** Bursts every pod within `radius` of `center`. */
  clear(center: THREE.Vector3, radius: number) {
    for (let index = this.pods.length - 1; index >= 0; index--) {
      if (this.pods[index].mesh.position.distanceTo(center) <= radius) this.burst(index)
    }
  }

  dispose() {
    for (const { mesh } of this.pods) this.group.remove(mesh)
    this.pods = []
  }
}
