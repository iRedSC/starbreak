import { MathUtils } from 'three'
import { apart, mix, straight, type Bearing, type Bend } from './limbs'

/**
 * What one leg of the clockwork spider is doing. A stage carries only what is true during it.
 *
 * The swing: it lifts off the rock and unfolds, tall and straight, turning to follow you. Then it holds still over the
 * slice of space it is about to cut, and brings the whole leg down through it. The slice never moves once it is shown,
 * so the answer is to leave it sideways. Afterwards the leg is jammed, straight out with its knee straining.
 */

/** Seconds a leg takes to unfold, to hang over the slice it will cut, and to come down through it. */
export const raiseTime = 1.35
export const poiseTime = .95
export const swingTime = .75
/** Seconds from the slice being fixed to the leg reaching the middle of it. */
export const warning = poiseTime + swingTime * .55
/** Seconds a leg stays jammed after a swing; longer if it buried itself in the rock. */
const jamTime = 3.2, buriedTime = 4.4
/** Seconds to fold back onto the rock, and to take a step along it. */
const returnTime = 1.5, stepTime = .85
/** Seconds a leg caught in a blast hangs limp. */
export const stunTime = 4
/** How far before you a swing starts and how far past you it ends, in radians. */
const windup = 1, follow = .26
/** A leg comes over and in at you when you are more than this far off the rock, and otherwise slaps down onto it. */
const overhead = .8
/** How far round a leg may swing, in radians: past her axis if the far side is empty, and just short of it if not. */
const inmost = { crossing: 1.95, own: 1.52 }
/** How fast a raised leg can turn to follow you, in radians a second. Fly round her faster than this and it lags. */
const followSpeed = .55

/** Somewhere to stand: a slice and the bend that puts the foot on the rock there. */
export type Foothold = { theta: number, bend: Bend }
type Cut = { theta: number, from: number, to: number, buried: boolean }

export type Stance =
  | { stage: 'gripping', on: Foothold, since: number }
  /** Moving to a new foothold: a step along the rock, or folding back down after a swing. */
  | { stage: 'stepping', from: Foothold, to: Foothold, began: number, ends: number }
  /** Unfolding, up to straight at the angle `held`. `down` is whether it will slap down onto the rock rather than come over at you. */
  | { stage: 'raising', from: Bend, theta: number, speed: number, held: number, down: boolean, began: number, ends: number }
  /** Still, over the slice it is about to cut. */
  | { stage: 'poised', cut: Cut, ends: number }
  /** `skimmed` once you have been paid for a near miss. */
  | { stage: 'swinging', cut: Cut, began: number, ends: number, skimmed: boolean }
  | { stage: 'jammed', cut: Cut, began: number, ends: number }
  /** Caught in an orb's blast: it hangs limp, and a drill goes straight through it. */
  | { stage: 'stunned', theta: number, bend: Bend, began: number, ends: number }
  | { stage: 'gone' }
export type Standing = Exclude<Stance, { stage: 'gone' }>

/** What a leg knows about the world each frame. */
export type Senses = {
  time: number
  delta: number
  /** Where you will be, as the legs see it, when a swing fixed now comes through. */
  mark: Bearing
  /** The slices it may turn to without closing on a neighbour, as turns from where it is now: at most 0, at least 0. */
  room: readonly [number, number]
  /** Whether this leg may swing across her axis: nothing else of hers is in the way there. */
  clear: boolean
  /** How low a straight leg can lie in a slice before it touches the rock. */
  floor: (theta: number) => number
  /** Where it would set its foot down if it folded up now. */
  rest: () => Foothold
}
export type LegEvent =
  | { type: 'tick', senses: Senses }
  | { type: 'swing', time: number, mark: Bearing }
  | { type: 'step', time: number, to: Foothold }
  /** Whatever it was doing, it gives up and folds back down. */
  | { type: 'flinch', time: number, to: Foothold }
  | { type: 'skim' }
  | { type: 'stun', time: number }
  | { type: 'tear' }

/** The only place a leg changes stage. */
export function turn(state: Stance, event: LegEvent): Stance {
  if (state.stage === 'gone') return state
  switch (event.type) {
    case 'tear': return { stage: 'gone' }
    case 'skim': return state.stage === 'swinging' ? { ...state, skimmed: true } : state
    case 'stun':
      return state.stage === 'stunned' ? { ...state, ends: event.time + stunTime } : { stage: 'stunned', theta: thetaOf(state, event.time), bend: bendOf(state, event.time), began: event.time, ends: event.time + stunTime }
    case 'flinch': {
      if (state.stage === 'stunned' || state.stage === 'gripping' || state.stage === 'stepping') return state
      return { stage: 'stepping', from: { theta: thetaOf(state, event.time), bend: bendOf(state, event.time) }, to: event.to, began: event.time, ends: event.time + returnTime }
    }
    case 'step':
      if (state.stage !== 'gripping') throw new Error(`A leg that is ${state.stage} cannot take a step`)
      return { stage: 'stepping', from: { theta: state.on.theta, bend: bendOf(state, event.time) }, to: event.to, began: event.time, ends: event.time + stepTime }
    case 'swing':
      if (state.stage !== 'gripping') throw new Error(`A leg that is ${state.stage} cannot start a swing`)
      return { stage: 'raising', from: bendOf(state, event.time), theta: state.on.theta, speed: 0, held: height(event.mark, event.mark.angle < overhead), down: event.mark.angle < overhead, began: event.time, ends: event.time + raiseTime }
    case 'tick': return pass(state, event.senses)
  }
}

/** How high a leg is held before it swings at `mark`. */
const height = (mark: Bearing, down: boolean) => down ? MathUtils.clamp(mark.angle + windup, .7, .95) : MathUtils.clamp(mark.angle - windup, .45, .95)

function pass(state: Standing, { time, delta, mark, room, clear, floor, rest }: Senses): Standing {
  switch (state.stage) {
    case 'gripping': return state
    case 'stepping': return time < state.ends ? state : { stage: 'gripping', on: state.to, since: state.ends }
    case 'raising': {
      const speed = MathUtils.damp(state.speed, MathUtils.clamp(apart(state.theta, mark.theta) * 3, -followSpeed, followSpeed), 5, delta)
      const theta = state.theta + MathUtils.clamp(speed * delta, room[0], room[1])
      // Its height follows you as gently as its turning does.
      const held = MathUtils.damp(state.held, height(mark, state.down), 4, delta)
      if (time < state.ends) return { ...state, theta, speed, held }
      const lowest = floor(theta)
      const to = state.down ? Math.min(held - .3, Math.max(lowest, mark.angle - follow)) : MathUtils.clamp(mark.angle + follow, held + .5, clear ? inmost.crossing : inmost.own)
      return { stage: 'poised', cut: { theta, from: held, to: Math.max(to, lowest), buried: to <= lowest }, ends: time + poiseTime }
    }
    case 'poised': return time < state.ends ? state : { stage: 'swinging', cut: state.cut, began: state.ends, ends: state.ends + swingTime, skimmed: false }
    case 'swinging': return time < state.ends ? state : { stage: 'jammed', cut: state.cut, began: state.ends, ends: state.ends + (state.cut.buried ? buriedTime : jamTime) }
    case 'jammed': case 'stunned': return time < state.ends ? state : { stage: 'stepping', from: { theta: thetaOf(state, time), bend: bendOf(state, time) }, to: rest(), began: time, ends: time + returnTime }
  }
}

const ease = (share: number) => MathUtils.smootherstep(share, 0, 1)
/**
 * Moves a leg from one bend to another over `share` 0 to 1. The knee follows the hip and the foot follows the knee, so
 * every movement ripples out along the leg and settles, instead of the whole leg starting and stopping as one.
 */
const ripple = .16
const flow = (from: Bend, to: Bend, share: number) => {
  const run = 1 - 2 * ripple
  return mix(from, to, ease(share / run), ease((share - ripple) / run), ease((share - 2 * ripple) / run))
}
const through = (time: number, { began, ends }: { began: number, ends: number }) => MathUtils.clamp((time - began) / (ends - began), 0, 1)

/** Which slice a leg is in. */
export function thetaOf(state: Standing, time: number): number {
  switch (state.stage) {
    case 'gripping': return state.on.theta
    // It folds in first and only then turns, so it never drags through anything hanging beside it.
    case 'stepping': return state.from.theta + apart(state.from.theta, state.to.theta) * ease(through(time, state) * 1.8 - .8)
    case 'raising': case 'stunned': return state.theta
    case 'poised': case 'swinging': case 'jammed': return state.cut.theta
  }
}

/** How a leg is bent. */
export function bendOf(state: Standing, time: number): Bend {
  switch (state.stage) {
    case 'gripping': {
      // Restless: each foot in turn lifts and kneads the rock.
      const { bend, theta } = state.on
      const knead = Math.max(0, Math.sin(time * 1.5 + theta * 5)) ** 3 * Math.min(1, (time - state.since) / 1.5)
      return { thigh: bend.thigh + .05 * knead, shin: bend.shin + .16 * knead, foot: bend.foot + .24 * knead }
    }
    case 'stunned': {
      // Everything goes slack and curls away from the rock, twitching.
      const slack = ease((time - state.began) / .7), twitch = .03 * Math.max(0, Math.sin(time * 9)) * Math.sin(time * 47)
      return { thigh: state.bend.thigh, shin: state.bend.shin + .12 * slack + twitch, foot: state.bend.foot + .26 * slack - twitch }
    }
    case 'stepping': {
      const share = through(time, state), bend = flow(state.from.bend, state.to.bend, share)
      // Lifted clear of the rock on the way.
      const lift = Math.sin(Math.PI * share) ** 2
      return { thigh: bend.thigh + .1 * lift, shin: bend.shin + .26 * lift, foot: bend.foot + .34 * lift }
    }
    case 'raising': {
      // Up off the rock before anything else.
      const share = through(time, state), bend = flow(state.from, straight(state.held), share), lift = Math.sin(Math.PI * share) ** 2
      return { thigh: bend.thigh, shin: bend.shin + .18 * lift, foot: bend.foot + .3 * lift }
    }
    case 'poised': {
      // Leans back a touch before it comes down.
      const { from, to } = state.cut
      const share = 1 - MathUtils.clamp((state.ends - time) / poiseTime, 0, 1)
      return straight(from - Math.sign(to - from) * .1 * ease(share))
    }
    case 'swinging': {
      const { from, to } = state.cut
      return flow(straight(from - Math.sign(to - from) * .1), straight(to), through(time, state))
    }
    case 'jammed': {
      // It rings from the blow, then wrenches at itself to get free, harder and harder.
      const since = time - state.began, heave = since / (state.ends - state.began)
      const shake = .02 * Math.exp(-3 * since) * Math.sin(since * 38) + .05 * heave * heave * Math.sin(since * 11)
      return { thigh: state.cut.to, shin: state.cut.to + shake, foot: state.cut.to + 2 * shake }
    }
  }
}

/** A leg that costs a life to touch: the one that is coming down. */
export const deadly = (state: Stance) => state.stage === 'swinging'
/** How red it glows, 0 to 1: warming as it lifts, full once its slice is fixed. */
export function heatOf(state: Stance, time: number) {
  switch (state.stage) {
    case 'raising': return .5 * through(time, state)
    case 'poised': return .5 + .5 * (1 - MathUtils.clamp((state.ends - time) / poiseTime, 0, 1))
    case 'swinging': return 1
    case 'jammed': return Math.max(0, 1 - 2.5 * (time - state.began))
    case 'gripping': case 'stepping': case 'stunned': case 'gone': return 0
  }
}

/** Whether a leg is out in the open rather than on the rock or stepping along it. */
export const isOut = (state: Stance) =>
  state.stage === 'raising' || state.stage === 'poised' || state.stage === 'swinging' || state.stage === 'jammed' || (state.stage === 'stunned' && state.bend.foot > 0) || (state.stage === 'stepping' && state.from.bend.foot > 0)
/** Whether a leg is reaching, or has reached, across her axis. */
export const crosses = (state: Stance) =>
  state.stage === 'stepping' ? state.from.bend.foot > inmost.own : state.stage === 'stunned' ? state.bend.foot > inmost.own : 'cut' in state && state.cut.to > inmost.own
