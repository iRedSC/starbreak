import * as THREE from 'three'
import type { Flight } from './flight'
import type { Obstacles } from './orbit'
import type { Raider } from './swarm'
import type { Sound } from './sound'
import { captive, glow } from './models'

const { Vector3 } = THREE

/** The aim point chases you slower than your slowest strafe (66 m/s), so sidestepping always beats it. */
export const sweepSpeed = 56
/** The open beam keeps sweeping after you, slower than the sighting laser because it is so much wider. */
const pullSweep = 34
const aimLimit = 4.5
const lockTime = .8
const pullTime = 4.2
const closeTime = .7
const restTime = 3.4
const lostSightRest = 1.2
const firstAim = 1.5
const humEvery = 1
/** The beam is a cone: this wide at the fly, growing by `coneSpread` for every unit of distance. */
const coneNeck = 5
const coneSpread = .17
const coneWidth = (distance: number) => coneNeck + coneSpread * distance
const reach = 560
const touch = 7
const sweepStart = 62
const orbitGap = 14
const orbitRate = 1.4
const orbitAcross = new THREE.Vector3(1, 0, 0)
const orbitOver = new THREE.Vector3(0, .35, 1).normalize()

/** Everything a fly's beam can be doing. Each stage carries only what is true during it. */
export type Beam =
  | { stage: 'resting', until: number }
  | { stage: 'aiming', spot: THREE.Vector3, until: number }
  | { stage: 'locking', spot: THREE.Vector3, until: number }
  | { stage: 'pulling', spot: THREE.Vector3, until: number }
  /** The beam is shutting: still visible, shrinking, and harmless. */
  | { stage: 'closing', spot: THREE.Vector3, until: number }
  | { stage: 'holding', captive: THREE.Object3D }

export type Signal =
  /** `sight` is where a new sweep would start, or null when the fly cannot see you. */
  | { type: 'tick', time: number, sight: THREE.Vector3 | null, onTarget: boolean }
  | { type: 'caught', captive: THREE.Object3D }

/** The only place a beam changes stage. Catching a ship outside a pull is a bug and throws. */
export function step(beam: Beam, signal: Signal): Beam {
  if (signal.type === 'caught') {
    if (beam.stage !== 'pulling') throw new Error(`Tractor beam caught a ship while ${beam.stage}`)
    return { stage: 'holding', captive: signal.captive }
  }
  const { time, sight, onTarget } = signal
  switch (beam.stage) {
    case 'resting':
      return time >= beam.until && sight ? { stage: 'aiming', spot: sight.clone(), until: time + aimLimit } : beam
    case 'aiming':
      if (!sight) return { stage: 'resting', until: time + lostSightRest }
      return onTarget || time >= beam.until ? { stage: 'locking', spot: beam.spot, until: time + lockTime } : beam
    case 'locking':
      return time >= beam.until ? { stage: 'pulling', spot: beam.spot, until: time + pullTime } : beam
    case 'pulling':
      return time >= beam.until ? { stage: 'closing', spot: beam.spot, until: time + closeTime } : beam
    case 'closing':
      return time >= beam.until ? { stage: 'resting', until: time + restTime } : beam
    case 'holding':
      return beam
    default:
      return beam satisfies never
  }
}

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const
const shaft = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, .5)
/** A unit cone: its far end has radius 1 at z = 1, and it narrows to the neck at the fly. */
const sleeve = new THREE.CylinderGeometry(1, .05, 1, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, .5)

type Rig = {
  beam: Beam
  ray: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>
  tube: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>
  mark: THREE.Sprite
  /** When the open beam's hum should next sound. */
  hum: number
}

/** Runs every fly's laser sweep, warning, tractor pull, and the ship it carries off. */
export class Tractor {
  private rigs = new Map<Raider, Rig>()
  private origin = new Vector3()
  private aim = new Vector3()
  private offset = new Vector3()

  constructor(private group: THREE.Group) {}

  private adopt(enemy: Raider, time: number) {
    const ray = new THREE.Mesh(shaft, new THREE.MeshBasicMaterial({ color: 0xff3b6b, ...additive }))
    const tube = new THREE.Mesh(sleeve, new THREE.MeshBasicMaterial({ color: 0xa855ff, side: THREE.DoubleSide, ...additive }))
    const mark = glow(this.group, 0xff3b6b, 12, [0, 0, 0])
    this.group.add(ray, tube)
    const rig: Rig = { beam: { stage: 'resting', until: time + firstAim }, ray, tube, mark, hum: 0 }
    this.rigs.set(enemy, rig)
    return rig
  }

  /** Call when a fly dies. If it was carrying your ship, the ship is set free and its position returned. */
  release(enemy: Raider) {
    const rig = this.rigs.get(enemy)
    if (!rig) return null
    this.rigs.delete(enemy)
    this.group.remove(rig.ray, rig.tube, rig.mark)
    rig.ray.material.dispose()
    rig.tube.material.dispose()
    rig.mark.material.dispose()
    if (rig.beam.stage !== 'holding') return null
    this.group.remove(rig.beam.captive)
    return rig.beam.captive.position.clone()
  }

  dispose() {
    for (const enemy of [...this.rigs.keys()]) this.release(enemy)
  }

  update(time: number, delta: number, enemies: readonly Raider[], pilot: Flight, obstacles: Obstacles, sound: Sound) {
    for (const enemy of enemies) {
      if (enemy.species !== 'fly' || enemy.arriving) continue
      const rig = this.rigs.get(enemy) ?? this.adopt(enemy, time)
      const origin = enemy.emitter(this.origin)
      const before = rig.beam
      if (before.stage === 'holding') {
        this.carry(rig, before.captive, enemy, origin, time)
        continue
      }
      const toPilot = this.offset.subVectors(pilot.position, origin)
      const range = toPilot.length()
      toPilot.normalize()
      const visible = pilot.lives > 0 && range < reach && obstacles.distance(origin, toPilot, range) >= range - 2
      let sight: THREE.Vector3 | null = null
      if (visible) {
        // A new sweep starts off to one side of you, so you always see it coming.
        sight = this.aim.crossVectors(toPilot, THREE.Object3D.DEFAULT_UP)
        if (sight.lengthSq() < .01) sight.set(1, 0, 0)
        sight.setLength(Math.random() < .5 ? sweepStart : -sweepStart).add(pilot.position)
      }
      // The sighting laser and the open beam both chase you; the warning and the shutdown hold still.
      const chase = before.stage === 'aiming' ? sweepSpeed : before.stage === 'pulling' ? pullSweep : 0
      if (chase && (before.stage === 'aiming' || before.stage === 'pulling')) {
        const gap = this.offset.subVectors(pilot.position, before.spot)
        before.spot.addScaledVector(gap, Math.min(1, chase * delta / Math.max(gap.length(), 1e-6)))
      }
      const onTarget = before.stage === 'aiming' && before.spot.distanceTo(pilot.position) < touch
      const beam = step(before, { type: 'tick', time, sight, onTarget })
      if (beam.stage !== before.stage && beam.stage === 'locking') sound.play('lock')
      if (beam.stage === 'pulling' && time >= rig.hum) {
        rig.hum = time + humEvery
        sound.play('tractor')
      }
      // A tick never starts a hold, so only resting is reachable here; naming both keeps the types honest.
      if (beam.stage === 'resting' || beam.stage === 'holding') {
        rig.ray.visible = rig.tube.visible = rig.mark.visible = false
        enemy.focus = 0
        rig.beam = beam
        continue
      }
      const direction = this.aim.subVectors(beam.spot, origin).normalize()
      const length = obstacles.distance(origin, direction, reach)
      if (beam.stage === 'pulling') {
        const along = this.offset.subVectors(pilot.position, origin).dot(direction)
        const aside = this.offset.addScaledVector(direction, -along).length()
        if (along > 0 && along < length && aside < coneWidth(along) && pilot.steal()) {
          // Your ship is torn away at full size, from where you were, and swings into orbit around the fly.
          const ship = captive.clone()
          ship.position.copy(pilot.position)
          this.group.add(ship)
          sound.play('capture')
          rig.beam = step(beam, { type: 'caught', captive: ship })
          rig.tube.visible = rig.mark.visible = false
          enemy.focus = 0
          continue
        }
      }
      rig.beam = beam
      this.draw(rig, beam, origin, direction, length, time)
      enemy.focus = beam.stage === 'aiming' || beam.stage === 'closing' ? .4 : 1
    }
  }

  /** Swings the captured ship around its captor on a tilted orbit, nose along its path, on a thin violet tether. */
  private carry(rig: Rig, ship: THREE.Object3D, enemy: Raider, origin: THREE.Vector3, time: number) {
    const angle = time * orbitRate
    const radius = enemy.radius + orbitGap
    const place = this.offset.copy(enemy.position)
      .addScaledVector(orbitAcross, radius * Math.cos(angle))
      .addScaledVector(orbitOver, radius * Math.sin(angle))
    // It is hauled in from where it was caught rather than snapping onto the orbit.
    ship.position.lerp(place, .12)
    const ahead = this.aim.copy(orbitAcross).multiplyScalar(-Math.sin(angle)).addScaledVector(orbitOver, Math.cos(angle))
    ship.lookAt(this.aim.copy(ship.position).sub(ahead))
    ship.rotateZ(-.5)
    const { ray } = rig
    ray.visible = true
    ray.material.color.set(0xb56bff)
    ray.material.opacity = .45 + .15 * Math.sin(time * 11)
    ray.position.copy(origin)
    ray.lookAt(ship.position)
    ray.scale.set(.3, .3, origin.distanceTo(ship.position))
  }

  private draw(rig: Rig, beam: Exclude<Beam, { stage: 'resting' | 'holding' }>, origin: THREE.Vector3, direction: THREE.Vector3, length: number, time: number) {
    const { ray, tube, mark } = rig
    const end = this.offset.copy(origin).addScaledVector(direction, length)
    const width = coneWidth(length)
    ray.visible = true
    ray.position.copy(origin)
    ray.lookAt(end)
    tube.position.copy(origin)
    tube.quaternion.copy(ray.quaternion)
    mark.position.copy(beam.spot)
    switch (beam.stage) {
      case 'aiming':
        // A thin red sighting laser with a bright dot where it is pointing.
        ray.material.color.set(0xff3b6b)
        ray.material.opacity = .75
        ray.scale.set(.4, .4, length)
        tube.visible = false
        mark.visible = true
        mark.scale.setScalar(12 + Math.sin(time * 9) * 2)
        break
      case 'locking': {
        // The warning: the laser stops moving, strobes white, and the cone's full width swells into view.
        const charge = 1 - (beam.until - time) / lockTime
        const strobe = Math.floor(time * 14) % 2
        ray.material.color.set(strobe ? 0xffffff : 0xc77dff)
        ray.material.opacity = 1
        ray.scale.set(1.4, 1.4, length)
        tube.visible = true
        tube.material.opacity = .05 + .12 * strobe
        tube.scale.set(width * charge, width * charge, length)
        mark.visible = true
        mark.scale.setScalar(26)
        break
      }
      case 'pulling':
        ray.material.color.set(0xe9d5ff)
        ray.material.opacity = .9
        ray.scale.set(3.4, 3.4, length)
        tube.visible = true
        tube.material.opacity = .3 + .1 * Math.sin(time * 40)
        tube.scale.set(width, width, length)
        mark.visible = false
        break
      case 'closing': {
        // The beam winds down: the cone pinches shut and fades instead of blinking out.
        const left = Math.max(0, (beam.until - time) / closeTime)
        ray.material.color.set(0xc77dff)
        ray.material.opacity = .9 * left
        ray.scale.set(3.4 * left, 3.4 * left, length)
        tube.visible = true
        tube.material.opacity = .3 * left * left
        tube.scale.set(width * left, width * left, length)
        mark.visible = false
        break
      }
      default:
        beam satisfies never
    }
  }
}
