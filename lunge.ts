import { Vector3 } from 'three'
import type { Captives } from './captives'
import type { Flight } from './flight'
import type { Obstacles } from './orbit'
import type { Raider } from './swarm'
import type { Sound } from './sound'

const firstLunge = 2
const coilTime = .95
const spentTime = 2.4
const restTime = 2.2
const lostSightRest = 1
/** Faster than even your drill (220 m/s): you cannot outrun a lunge, only step out of its line. */
export const lungeSpeed = 255
/** It only lunges from inside this range, and overshoots your position by `overshoot`. */
const reach = 330
const overshoot = 90
/** How much of your current motion the lunge anticipates. Under 1, so a change of course always beats it. */
const lead = .6
const grab = 3

/** Everything a mantis can be doing. Each stage carries only what is true during it. */
export type Hunt =
  | { stage: 'stalking', until: number }
  /** The warning: it holds still with its arms flung wide. */
  | { stage: 'coiling', until: number }
  /** Committed to a straight line; `charge` is its velocity. */
  | { stage: 'lunging', charge: Vector3, until: number }
  /** It missed and is slow to recover: your opening. */
  | { stage: 'spent', until: number }
  /** It has your ship (see Captives) and will not lunge again. */
  | { stage: 'holding' }

export type HuntSignal =
  /** `line` is the charge it would launch right now, or null when it cannot see you or you are out of range. */
  | { type: 'tick', time: number, line: Vector3 | null, range: number, blocked: boolean }
  | { type: 'caught' }

/** The only place a mantis changes stage. Grabbing a ship outside a lunge is a bug and throws. */
export function hunt(state: Hunt, signal: HuntSignal): Hunt {
  if (signal.type === 'caught') {
    if (state.stage !== 'lunging') throw new Error(`A mantis grabbed a ship while ${state.stage}`)
    return { stage: 'holding' }
  }
  const { time, line, range, blocked } = signal
  switch (state.stage) {
    case 'stalking':
      return time >= state.until && line ? { stage: 'coiling', until: time + coilTime } : state
    case 'coiling':
      if (!line) return { stage: 'stalking', until: time + lostSightRest }
      return time >= state.until ? { stage: 'lunging', charge: line.clone(), until: time + (range + overshoot) / lungeSpeed } : state
    case 'lunging':
      return time >= state.until || blocked ? { stage: 'spent', until: time + spentTime } : state
    case 'spent':
      return time >= state.until ? { stage: 'stalking', until: time + restTime } : state
    case 'holding':
      return state
    default:
      return state satisfies never
  }
}

/** Runs every mantis's stalk, warning, and lunge. A ship one grabs is handed to Captives. */
export class Lunges {
  private hunts = new Map<Raider, Hunt>()
  private line = new Vector3()

  constructor(private captives: Captives) {}

  /** Call when a mantis dies. */
  release(enemy: Raider) {
    this.hunts.delete(enemy)
  }

  dispose() {
    this.hunts.clear()
  }

  update(time: number, enemies: readonly Raider[], pilot: Flight, obstacles: Obstacles, sound: Sound) {
    for (const enemy of enemies) {
      if (enemy.species !== 'mantis' || enemy.arriving) continue
      const before = this.hunts.get(enemy) ?? { stage: 'stalking', until: time + firstLunge }
      const toPilot = this.line.subVectors(pilot.position, enemy.position)
      const range = toPilot.length()
      const visible = pilot.lives > 0 && range < reach && obstacles.distance(enemy.position, toPilot.normalize(), range) >= range - 2
      // The line it would charge along: at where you will be if you keep going, most of the way.
      const line = visible
        ? toPilot.multiplyScalar(range).addScaledVector(pilot.velocity, lead * range / lungeSpeed).setLength(lungeSpeed)
        : null
      let state = hunt(before, { type: 'tick', time, line, range, blocked: enemy.bumped })
      if (state.stage !== before.stage) {
        if (state.stage === 'coiling') sound.play('coil')
        if (state.stage === 'lunging') sound.play('lunge')
      }
      if (state.stage === 'lunging' && enemy.position.distanceTo(pilot.position) < enemy.radius * .6 + grab && pilot.steal()) {
        sound.play('capture')
        this.captives.hold(enemy, pilot.position)
        state = hunt(state, { type: 'caught' })
      }
      this.hunts.set(enemy, state)
      enemy.dash = state.stage === 'lunging' ? state.charge : null
      enemy.focus = state.stage === 'coiling' ? 1 - (state.until - time) / coilTime : state.stage === 'lunging' ? 1 : 0
    }
  }
}
