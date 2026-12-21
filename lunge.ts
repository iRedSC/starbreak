import { Group, Vector3 } from 'three'
import { SoftBeam } from './beam'
import type { Flight } from './flight'
import type { Obstacles } from './orbit'
import type { Raider } from './swarm'
import type { Sound } from './sound'

const firstLunge = 2
/** How long it holds its lock before dashing. The line does not move in that time, which is your chance to get off it. */
const coilTime = .75
const spentTime = 2.4
const restTime = 2.2
/** Far faster than anything you can do: you cannot outrun the dash, only be off its line when it comes. */
export const lungeSpeed = 640
/** It only locks from inside this range, and dashes this far past where you were. */
const reach = 330
const overshoot = 120
/** How far ahead of you it aims when it locks, in seconds of your current motion. */
const lead = .3
const strike = 3
/** A dash leaves a trail of light along its line. It lingers this long, fading, and costs a life to touch. */
const trailLife = 3.5
const trailRadius = 2.4
/** How close to the trail's line counts as touching it. */
const trailReach = 4.5

/** The light a dash leaves behind. `released` is when the dash that drew it ended; until then it is still being drawn. */
type Trail = { beam: SoftBeam, from: Vector3, to: Vector3, owner: Raider | null, released: number }

/** Everything a mantis can be doing. Each stage carries only what is true during it. */
export type Hunt =
  | { stage: 'stalking', until: number }
  /** Locked: it has picked its line and holds still facing along it, arms flung wide. `charge` is the dash's velocity and `span` its length; neither changes again. */
  | { stage: 'coiling', charge: Vector3, span: number, until: number }
  /** Dashing along the line it locked. */
  | { stage: 'lunging', charge: Vector3, until: number }
  /** The lunge is over, hit or miss, and it is slow to recover: your opening. */
  | { stage: 'spent', until: number }

export type HuntSignal = {
  time: number
  /** The dash it would lock right now, or null when it cannot see you or you are out of range. */
  line: Vector3 | null
  range: number
  /** It ran into something solid, or into you. */
  stopped: boolean
}

/** The only place a mantis changes stage. */
export function hunt(state: Hunt, { time, line, range, stopped }: HuntSignal): Hunt {
  switch (state.stage) {
    case 'stalking':
      return time >= state.until && line ? { stage: 'coiling', charge: line.clone(), span: range + overshoot, until: time + coilTime } : state
    case 'coiling':
      // Once locked it is committed: it dashes down that line whether or not you are still on it.
      return time >= state.until ? { stage: 'lunging', charge: state.charge, until: time + state.span / lungeSpeed } : state
    case 'lunging':
      return time >= state.until || stopped ? { stage: 'spent', until: time + spentTime } : state
    case 'spent':
      return time >= state.until ? { stage: 'stalking', until: time + restTime } : state
    default:
      return state satisfies never
  }
}

/**
 * Runs every mantis's stalk, lock, and dash. While it coils, a line of light shows exactly where it will
 * dash. The dash costs you a life if it connects, and leaves a burning trail that does the same.
 */
export class Lunges {
  private hunts = new Map<Raider, Hunt>()
  private locks = new Map<Raider, SoftBeam>()
  private trails: Trail[] = []
  private line = new Vector3()
  private end = new Vector3()
  private nearest = new Vector3()

  constructor(private group: Group) {}

  /** Call when a mantis dies. Its lock line goes; any trail it was drawing stops growing and lingers. */
  release(enemy: Raider) {
    this.hunts.delete(enemy)
    const lock = this.locks.get(enemy)
    if (lock) {
      this.group.remove(lock)
      lock.material.dispose()
      this.locks.delete(enemy)
    }
  }

  dispose() {
    for (const enemy of [...this.locks.keys()]) this.release(enemy)
    for (const { beam } of this.trails) {
      this.group.remove(beam)
      beam.material.dispose()
    }
    this.trails = []
    this.hunts.clear()
  }

  private lockFor(enemy: Raider) {
    let lock = this.locks.get(enemy)
    if (!lock) {
      lock = new SoftBeam('shaft', 0xff4b3a)
      this.group.add(lock)
      this.locks.set(enemy, lock)
    }
    return lock
  }

  /** Draws, ages and fades the trails, and hurts you if you touch one. */
  private burn(time: number, pilot: Flight) {
    this.trails = this.trails.filter(trail => {
      const { beam, from, to, owner } = trail
      if (owner) {
        to.copy(owner.position)
        trail.released = time
      }
      const left = 1 - (time - trail.released) / trailLife
      if (left <= 0) {
        this.group.remove(beam)
        beam.material.dispose()
        return false
      }
      beam.shine(from, to, trailRadius * (.5 + .5 * left), .35 + .85 * left, .5, time)
      // Closest point on the trail's line to you.
      const along = this.end.subVectors(to, from)
      const length = along.length()
      const reach = length > 0 ? Math.min(length, Math.max(0, this.nearest.subVectors(pilot.position, from).dot(along) / length)) : 0
      this.nearest.copy(from).addScaledVector(along, length > 0 ? reach / length : 0)
      if (this.nearest.distanceTo(pilot.position) < trailReach) pilot.damage()
      return true
    })
  }

  update(time: number, enemies: readonly Raider[], pilot: Flight, obstacles: Obstacles, sound: Sound) {
    for (const enemy of enemies) {
      if (enemy.species !== 'mantis' || enemy.arriving) continue
      const before = this.hunts.get(enemy) ?? { stage: 'stalking', until: time + firstLunge }
      const toPilot = this.line.subVectors(pilot.position, enemy.position)
      const range = toPilot.length()
      const visible = pilot.lives > 0 && range < reach && obstacles.distance(enemy.position, toPilot.normalize(), range) >= range - 2
      // The line it would lock: through a point a little ahead of you.
      const line = visible
        ? toPilot.multiplyScalar(range).addScaledVector(pilot.velocity, lead).setLength(lungeSpeed)
        : null
      const touching = before.stage === 'lunging' && range < enemy.radius * .6 + strike
      if (touching) pilot.damage()
      const state = hunt(before, { time, line, range, stopped: enemy.bumped || touching })
      if (state.stage !== before.stage) {
        if (state.stage === 'coiling') sound.play('coil')
        if (state.stage === 'lunging') {
          sound.play('lunge')
          const beam = new SoftBeam('shaft', 0xfff1c4)
          this.group.add(beam)
          this.trails.push({ beam, from: enemy.position.clone(), to: enemy.position.clone(), owner: enemy, released: time })
        }
        // The dash is over: its trail stops growing and starts to fade.
        if (before.stage === 'lunging') for (const trail of this.trails) if (trail.owner === enemy) trail.owner = null
      }
      // The lock: a fixed line shows where the dash will go, sharpening as the moment nears.
      const lock = this.lockFor(enemy)
      lock.visible = state.stage === 'coiling'
      if (state.stage === 'coiling') {
        const charge = 1 - (state.until - time) / coilTime
        this.end.copy(enemy.position).addScaledVector(state.charge, state.span / lungeSpeed)
        lock.shine(enemy.position, this.end, .5 + charge, .25 + charge, 0, time)
      }
      // From the lock until the dash ends it faces down its line, not at you.
      enemy.heading = state.stage === 'coiling' || state.stage === 'lunging' ? state.charge : null
      this.hunts.set(enemy, state)
      enemy.dash = state.stage === 'lunging' ? state.charge : null
      enemy.focus = state.stage === 'coiling' ? 1 - (state.until - time) / coilTime : state.stage === 'lunging' ? 1 : 0
    }
    // A mantis that died mid-dash leaves its trail behind too.
    for (const trail of this.trails) if (trail.owner && !trail.owner.health) trail.owner = null
    this.burn(time, pilot)
  }
}
