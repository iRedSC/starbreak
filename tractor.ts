import * as THREE from 'three'
import type { Flight } from './flight'
import type { Obstacles } from './orbit'
import { captorKind, type Raider } from './swarm'
import { kindColor } from './lives'
import { SoftBeam } from './beam'
import type { Sound } from './sound'
import type { Captives } from './captives'
import { glow } from './models'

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

/** Everything a fly's beam can be doing. Each stage carries only what is true during it. */
export type Beam =
  | { stage: 'resting', until: number }
  | { stage: 'aiming', spot: THREE.Vector3, until: number }
  | { stage: 'locking', spot: THREE.Vector3, until: number }
  | { stage: 'pulling', spot: THREE.Vector3, until: number }
  /** The beam is shutting: still visible, shrinking, and harmless. */
  | { stage: 'closing', spot: THREE.Vector3, until: number }
  /** It has your ship (see Captives) and will not fire again. */
  | { stage: 'holding' }

export type Signal =
  /** `sight` is where a new sweep would start, or null when the fly cannot see you. */
  | { type: 'tick', time: number, sight: THREE.Vector3 | null, onTarget: boolean }
  | { type: 'caught' }

/** The only place a beam changes stage. Catching a ship outside a pull is a bug and throws. */
export function step(beam: Beam, signal: Signal): Beam {
  if (signal.type === 'caught') {
    if (beam.stage !== 'pulling') throw new Error(`Tractor beam caught a ship while ${beam.stage}`)
    return { stage: 'holding' }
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

const white = new THREE.Color(0xffffff)
const sight = new THREE.Color(0xff3b6b)

type Rig = {
  beam: Beam
  /** The color of the upgrade this captor's ship would give you; its cone is this color. */
  tone: THREE.Color
  ray: SoftBeam
  tube: SoftBeam
  mark: THREE.Sprite
  /** When the open beam's hum should next sound. */
  hum: number
  /** The way the captor faces while its beam is in use: down the beam. */
  gaze: THREE.Vector3
}

/** Runs every captor's laser sweep, warning, and tractor pull. A ship it catches is handed to Captives. */
export class Tractor {
  private rigs = new Map<Raider, Rig>()
  private origin = new Vector3()
  private aim = new Vector3()
  private offset = new Vector3()

  constructor(private group: THREE.Group, private captives: Captives) {}

  private adopt(enemy: Raider, time: number) {
    const tone = new THREE.Color(kindColor[captorKind[enemy.species] ?? 'A'])
    const ray = new SoftBeam('shaft', sight)
    const tube = new SoftBeam('cone', tone)
    ray.visible = tube.visible = false
    const mark = glow(this.group, 0xff3b6b, 12, [0, 0, 0])
    this.group.add(ray, tube)
    const rig: Rig = { beam: { stage: 'resting', until: time + firstAim }, tone, ray, tube, mark, hum: 0, gaze: new Vector3() }
    this.rigs.set(enemy, rig)
    return rig
  }

  /** Whether this captor is committed to its beam right now: warning, open, or shutting. Sighting does not count. */
  busy(enemy: Raider) {
    const stage = this.rigs.get(enemy)?.beam.stage
    return stage === 'locking' || stage === 'pulling' || stage === 'closing'
  }

  /** Call when a captor dies, to take down its beam. */
  release(enemy: Raider) {
    const rig = this.rigs.get(enemy)
    if (!rig) return
    this.rigs.delete(enemy)
    this.group.remove(rig.ray, rig.tube, rig.mark)
    rig.ray.material.dispose()
    rig.tube.material.dispose()
    rig.mark.material.dispose()
  }

  dispose() {
    for (const enemy of [...this.rigs.keys()]) this.release(enemy)
  }

  update(time: number, delta: number, enemies: readonly Raider[], pilot: Flight, obstacles: Obstacles, sound: Sound) {
    for (const enemy of enemies) {
      if (!captorKind[enemy.species] || enemy.arriving) continue
      const rig = this.rigs.get(enemy) ?? this.adopt(enemy, time)
      const origin = enemy.emitter(this.origin)
      const before = rig.beam
      if (before.stage === 'holding') continue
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
        enemy.heading = null
        rig.beam = beam
        continue
      }
      const direction = this.aim.subVectors(beam.spot, origin).normalize()
      // While its beam is in use it faces down the beam, wherever that points, not at you.
      enemy.heading = rig.gaze.copy(direction)
      const length = obstacles.distance(origin, direction, reach)
      if (beam.stage === 'pulling') {
        const along = this.offset.subVectors(pilot.position, origin).dot(direction)
        const aside = this.offset.addScaledVector(direction, -along).length()
        if (along > 0 && along < length && aside < coneWidth(along) && pilot.steal()) {
          this.captives.hold(enemy, pilot.position)
          sound.play('capture')
          rig.beam = step(beam, { type: 'caught' })
          rig.ray.visible = false
          rig.tube.visible = rig.mark.visible = false
          enemy.focus = 0
          enemy.heading = null
          continue
        }
      }
      rig.beam = beam
      this.draw(rig, beam, origin, direction, length, time)
      enemy.focus = beam.stage === 'aiming' || beam.stage === 'closing' ? .4 : 1
    }
  }

  private draw(rig: Rig, beam: Exclude<Beam, { stage: 'resting' | 'holding' }>, origin: THREE.Vector3, direction: THREE.Vector3, length: number, time: number) {
    const { ray, tube, mark, tone } = rig
    const end = this.offset.copy(origin).addScaledVector(direction, length)
    const width = coneWidth(length)
    ray.visible = true
    mark.position.copy(beam.spot)
    switch (beam.stage) {
      case 'aiming':
        // A thin red sighting laser with a bright dot where it is pointing.
        ray.tint.copy(sight)
        ray.shine(origin, end, .6, 1.1, 0, time)
        tube.visible = false
        mark.visible = true
        mark.scale.setScalar(12 + Math.sin(time * 9) * 2)
        break
      case 'locking': {
        // The warning: the laser stops moving and throbs faster and faster while the cone's full width swells into view.
        const charge = 1 - (beam.until - time) / lockTime
        const throb = .5 + .5 * Math.sin(charge * charge * 60)
        ray.tint.copy(tone).lerp(white, throb)
        ray.shine(origin, end, 1.2 + charge, 1.5, 0, time)
        tube.visible = true
        tube.shine(origin, end, width * (.15 + .85 * charge), .2 + .5 * throb * charge, .5, time)
        mark.visible = true
        mark.scale.setScalar(18 + 10 * throb)
        break
      }
      case 'pulling':
        ray.tint.copy(tone).lerp(white, .6)
        ray.shine(origin, end, 3, 1.1, .6, time)
        tube.visible = true
        tube.shine(origin, end, width, 1, 1, time)
        mark.visible = false
        break
      case 'closing': {
        // The beam winds down: the cone pinches shut and fades instead of blinking out.
        const left = Math.max(0, (beam.until - time) / closeTime)
        ray.tint.copy(tone)
        ray.shine(origin, end, 3 * left, left, .6, time)
        tube.visible = true
        tube.shine(origin, end, width * (.2 + .8 * left), left * left, 1, time)
        mark.visible = false
        break
      }
      default:
        beam satisfies never
    }
  }
}
