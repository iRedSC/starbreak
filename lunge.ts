import { Vector3 } from 'three'
import type { Flight } from './flight'
import type { Obstacles } from './orbit'
import type { Raider } from './swarm'
import type { Sound } from './sound'

const firstLunge = 2
const coilTime = 1
const spentTime = 2.4
const restTime = 2.2
const lostSightRest = 1
/** Faster than a boost (165 m/s) but just under your drill (220): you step out of its line, you do not outrun it. */
export const lungeSpeed = 215
/** It only lunges from inside this range, and overshoots your position by `overshoot`. */
const reach = 330
const overshoot = 90
/** How much of your current motion the lunge anticipates. Under 1, so a change of course always beats it. */
const lead = .6
const strike = 3

/** Everything a mantis can be doing. Each stage carries only what is true during it. */
export type Hunt =
  | { stage: 'stalking', until: number }
  /** The warning: it holds still with its arms flung wide. */
  | { stage: 'coiling', until: number }
  /** Committed to a straight line; `charge` is its velocity. */
  | { stage: 'lunging', charge: Vector3, until: number }
  /** The lunge is over, hit or miss, and it is slow to recover: your opening. */
  | { stage: 'spent', until: number }

export type HuntSignal = {
  time: number
  /** The charge it would launch right now, or null when it cannot see you or you are out of range. */
  line: Vector3 | null
  range: number
  /** It ran into something solid, or into you. */
  stopped: boolean
}

/** The only place a mantis changes stage. */
export function hunt(state: Hunt, { time, line, range, stopped }: HuntSignal): Hunt {
  switch (state.stage) {
    case 'stalking':
      return time >= state.until && line ? { stage: 'coiling', until: time + coilTime } : state
    case 'coiling':
      if (!line) return { stage: 'stalking', until: time + lostSightRest }
      return time >= state.until ? { stage: 'lunging', charge: line.clone(), until: time + (range + overshoot) / lungeSpeed } : state
    case 'lunging':
      return time >= state.until || stopped ? { stage: 'spent', until: time + spentTime } : state
    case 'spent':
      return time >= state.until ? { stage: 'stalking', until: time + restTime } : state
    default:
      return state satisfies never
  }
}

/** Runs every mantis's stalk, warning, and lunge. A lunge that connects costs you a life. */
export class Lunges {
  private hunts = new Map<Raider, Hunt>()
  private line = new Vector3()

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
      const touching = before.stage === 'lunging' && range < enemy.radius * .6 + strike
      if (touching) pilot.damage()
      const state = hunt(before, { time, line, range, stopped: enemy.bumped || touching })
      if (state.stage !== before.stage) {
        if (state.stage === 'coiling') sound.play('coil')
        if (state.stage === 'lunging') sound.play('lunge')
      }
      this.hunts.set(enemy, state)
      enemy.dash = state.stage === 'lunging' ? state.charge : null
      enemy.focus = state.stage === 'coiling' ? 1 - (state.until - time) / coilTime : state.stage === 'lunging' ? 1 : 0
    }
  }
}
