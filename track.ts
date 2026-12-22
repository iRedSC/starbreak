import { Euler, MathUtils, Quaternion, Vector3 } from 'three'

/**
 * The track inside her, laid just ahead of you for as long as you need it. Nothing here draws anything.
 *
 * Everything on it is spaced in seconds, not metres: each thing goes down where you will be that many seconds after the
 * one before, worked out from how fast you are really going and how fast you are speeding up. So however fast you fly
 * there is the same time to see a thing and the same time to move.
 */

/**
 * SPEED. One rule: the current sweeps you in at `towStart` m/s and gathers `gather` more every second, up to `towMost`,
 * about four times as fast as you fly in the first moments. A drill or a boost ring only brings that on a little sooner.
 */
export const towStart = 260, gather = 16, towMost = 1850
export const ringRadius = 44, valveRadius = 34
/** How far outside a boost ring still counts as through it: more than it looks, because a near miss of a treat is only annoying. */
export const ringPity = 20
/** How big the latch in the middle of a sealed door is. */
export const latchRadius = 26
/** How wide the bore is where it squeezes down and twists, and how thick a feed pipe is. */
export const squeezed = 64, pipeHalf = 13
/** How far one snap of a twist throws the bore, whatever kind it is. It is the same everywhere, so a dash across one always is too. */
export const throwFar = 216
/** How much room the ship needs: a little less than it looks, so a near thing goes your way. */
const berth = 5

/** What a valve does about being hunted. */
export type Habit =
  | { does: 'nothing' }
  /** Runs up and down its pipe, `far` each way. */
  | { does: 'slide', far: number, rate: number }
  /** Waits `back` metres short of where it ends up, pipe and all, and bolts away down the bore as you close in. */
  | { does: 'bolt', back: number }
  /** Darts along its pipe, away from you, as you close in. */
  | { does: 'dodge' }

/** One thing on the track. `x` and `y` are across and up from the middle of the bore there. */
export type Thing =
  /**
   * Iron bars right across: each at angle `lie`, `off` to its left, `half` as thick, all turning `spin` radians a second.
   * With a `slide` they all drive back and forth too, `far` each way, square to the first of them.
   */
  | { kind: 'bars', bars: readonly { lie: number, off: number, half: number }[], spin: number, slide?: { far: number, rate: number } }
  /** One rank of a formation of her spiders, turned by `lie`, `phase` further through its dance than the clock, for a bore `wide` across. */
  | { kind: 'flock', dance: Dance, lie: number, phase: number, hand: 1 | -1, wide: number }
  /** One of her feed pipes, crossing at angle `lie` through a gold valve: drill the valve or shoot it enough and it bursts, and that hurts her. */
  | { kind: 'pipe', x: number, y: number, lie: number, habit: Habit }
  /** A boost ring: fly through it for more speed and every boost cell back. One that `heals` gives a life back too. */
  | { kind: 'ring', x: number, y: number, heals: boolean }
  /** A sealed door, held by one latch in the middle: shoot it off and the door opens, or drill straight through anywhere. */
  | { kind: 'iris' }
export type Gate = Thing & { at: number }
type Kind = Thing['kind'] | 'twist'
/** Where the bore has been bent to: its middle pushed to `x`, `y`, squeezed in by `tight` from 0 to 1. It eases from each of these to the next. */
type Kink = { at: number, x: number, y: number, tight: number }
/** A snap of a twist: where it starts and ends, where it takes the middle of the bore from and to, and which way to dash, in radians round from the right. */
export type Snap = { from: number, to: number, way: number, was: { x: number, y: number }, x: number, y: number }

/**
 * How her spiders dance across the bore. Every place is worked out from the time alone, so what you see coming is what
 * is there when you arrive.
 */
const dances = {
  /** A row right across, riding up and down like a swell. */
  tide: { spiders: 6, ranks: 3, stagger: .55, at: (index: number, t: number): [number, number] => [(index - 2.5) * .37, .56 * Math.sin(t * 1.5)] },
  /** Three files side by side, climbing and falling past each other. */
  lift: { spiders: 9, ranks: 3, stagger: .5, at: (index: number, t: number): [number, number] => {
    const file = index % 3 - 1
    return [file * .66, MathUtils.euclideanModulo((index / 3 | 0) * .7 + (file ? 1 : -1) * t * .42 + 1.05, 2.1) - 1.05]
  } },
  /** A ring that closes to a knot and bursts open again, turning as it goes. */
  bloom: { spiders: 8, ranks: 3, stagger: .35, at: (index: number, t: number): [number, number] => {
    const out = .52 + .3 * Math.sin(t * 1.7), way = index * Math.PI / 4 + t * .5
    return [out * Math.cos(way), out * Math.sin(way)]
  } },
  /** A spoke from wall to wall, turning, each rank a step further round than the last: a winding stair. */
  stair: { spiders: 5, ranks: 6, stagger: .5, at: (index: number, t: number): [number, number] => {
    const out = (index - 2) * .42, way = t * .55
    return [out * Math.cos(way), out * Math.sin(way)]
  } },
} as const
export type Dance = keyof typeof dances
type Flock = Extract<Thing, { kind: 'flock' }>
/** How many spiders dance in one rank, and how big each is to fly into. */
export const flockOf = (dance: Dance) => dances[dance].spiders
export const spiderHalf = 17
/** Where spider `index` of a rank is at `time`, across and up from the middle. */
export function perch({ dance, lie, phase, hand, wide }: Flock, index: number, time: number): [number, number] {
  const [x, y] = dances[dance].at(index, time + phase), cos = Math.cos(lie), sin = Math.sin(lie)
  return [wide * (x * hand * cos - y * sin), wide * (x * hand * sin + y * cos)]
}
/** Which spider of a rank a ship at `x`, `y` runs into, or null. */
export function struck(flock: Flock, time: number, x: number, y: number, alive = (_index: number) => true) {
  for (let index = 0; index < flockOf(flock.dance); index++) {
    if (!alive(index)) continue
    const [atX, atY] = perch(flock, index, time)
    if (Math.hypot(x - atX, y - atY) < spiderHalf + berth) return index
  }
  return null
}
/** How far sliding bars have driven from their middle, across and up. */
export function slidden({ bars, spin, slide }: Extract<Thing, { kind: 'bars' }>, time: number): [number, number] {
  if (!slide) return [0, 0]
  const far = slide.far * Math.sin(slide.rate * time), lie = bars[0].lie + spin * time
  return [-far * Math.sin(lie), far * Math.cos(lie)]
}

/** Where a pipe's valve is at `time`, having darted `dart` metres along it. */
export function valveAt({ x, y, lie, habit }: Extract<Thing, { kind: 'pipe' }>, time: number, dart = 0): [number, number] {
  const far = habit.does === 'slide' ? habit.far * Math.sin(habit.rate * time) : dart
  return [x + far * Math.cos(lie), y + far * Math.sin(lie)]
}

/**
 * Seconds from where a bolting pipe ends up: it sets off when you are the first of these away and is there by the
 * second. Where it waits is `boltTime` seconds short of that, so it goes with you less than half a second from it.
 */
const boltFrom = 1.15, boltTo = .5
export const boltTime = .7
/** How far short of where it ends up a pipe is, in metres, when you are `wait` seconds from there. */
export const boltedBack = (habit: Habit, wait: number) => habit.does === 'bolt' ? habit.back * MathUtils.smoothstep(wait, boltTo, boltFrom) : 0

/** What a ship crossing `thing` at `x`, `y` meets: its iron, its gold, a spider, or nothing. */
export function meets(thing: Thing, time: number, x: number, y: number, dart = 0): 'iron' | 'gold' | 'spider' | null {
  switch (thing.kind) {
    case 'bars': {
      const [overX, overY] = slidden(thing, time)
      return thing.bars.some(({ lie, off, half }) => Math.abs((y - overY) * Math.cos(lie + thing.spin * time) - (x - overX) * Math.sin(lie + thing.spin * time) - off) < half + berth) ? 'iron' : null
    }
    case 'flock': return struck(thing, time, x, y) === null ? null : 'spider'
    case 'ring': return Math.hypot(x - thing.x, y - thing.y) < ringRadius + ringPity ? 'gold' : null
    case 'iris': return 'iron'
    case 'pipe': {
      const [atX, atY] = valveAt(thing, time, dart)
      if (Math.hypot(x - atX, y - atY) < valveRadius + berth + 3) return 'gold'
      return Math.abs((y - thing.y) * Math.cos(thing.lie) - (x - thing.x) * Math.sin(thing.lie)) < pipeHalf + berth ? 'iron' : null
    }
  }
}

const right = 0, up = Math.PI / 2, left = Math.PI, down = -Math.PI / 2
const pick = <T>(from: readonly T[]) => from[Math.floor(Math.random() * from.length)]

/**
 * The kinds of twist. Whichever it is, an arrow says which way to dash, every dash is as long as every other, and there
 * is a boost ring in the middle of where it takes you.
 */
export type Twist =
  /** From one side to the other and back. */
  | 'switchback'
  /** Round the four corners of a square: right, up, left, down. */
  | 'corkscrew'
  /** Two the same way, then two back. */
  | 'stairs'
  /** From side to side with one of her pipes across each landing: dash, drill, dash. */
  | 'plugged'
  /** A switchback that keeps breaking its own rhythm. */
  | 'stutter'

/** Four areas on the way down, each more crowded and less forgiving. The last asks about twice what the second does. */
export type Area = {
  /** How many pipes have to burst before she lets you on. */
  pipes: number
  /** How wide the bore is, and how fast it turns, on average through a bend, in radians a second. */
  wide: number
  bends: number
  /** The share of the usual breath you get between one thing and the next. */
  breath: number
  /** Seconds from one snap of a twist to the next, how many snaps it may have, what kinds there are, and how many pipes follow one another. */
  beat: number
  snaps: readonly number[]
  twists: readonly Twist[]
  run: number
  /** How far and how fast a valve may run along its pipe, or null if they keep still here; and the share of pipes that bolt or dodge instead. */
  sway: { far: number, rate: number } | null
  shy: number
  /** How many obstacles come in a row, and what they and her formations may be. */
  thick: number
  hazards: readonly ((wide: number) => Thing)[]
  dances: readonly Dance[]
}
const post = (wide: number): Thing => ({ kind: 'bars', spin: 0, bars: [{ lie: pick([0, up]), off: pick([-1, 1]) * wide * .12, half: 36 }] })
const pair = (wide: number): Thing => ({ kind: 'bars', spin: 0, bars: [-1, 1].map(side => ({ lie: pick([0, up, .8]), off: side * wide * .5, half: 26 })) })
const blade = (rate: number) => (): Thing => ({ kind: 'bars', spin: rate * pick([-1, 1]), bars: [{ lie: Math.random() * 3, off: 0, half: 16 }] })
const cross = (rate: number) => (): Thing => ({ kind: 'bars', spin: rate * pick([-1, 1]), bars: [0, up].map(lie => ({ lie, off: 0, half: 13 })) })
/** One great ram driving from side to side, or two driving together. */
const ram = (rate: number) => (wide: number): Thing => ({ kind: 'bars', spin: 0, slide: { far: wide * .5, rate }, bars: [{ lie: Math.random() * 3, off: 0, half: 30 }] })
const rams = (rate: number) => (wide: number): Thing => {
  const lie = Math.random() * 3
  return { kind: 'bars', spin: .25 * pick([-1, 1]), slide: { far: wide * .3, rate }, bars: [-1, 1].map(side => ({ lie, off: side * wide * .46, half: 20 })) }
}
export const areas: readonly Area[] = [
  { pipes: 3, wide: 186, bends: .34, breath: 1, beat: .95, snaps: [2, 3], twists: ['switchback', 'corkscrew'], run: 3, sway: null, shy: .34, thick: 1,
    hazards: [post, blade(.6), ram(1)], dances: ['tide', 'lift'] },
  { pipes: 4, wide: 178, bends: .4, breath: .84, beat: .78, snaps: [3, 4], twists: ['stairs', 'corkscrew', 'switchback', 'plugged'], run: 3, sway: { far: 40, rate: 1.2 }, shy: .45, thick: 2,
    hazards: [post, pair, blade(1), cross(.7), ram(1.5)], dances: ['bloom', 'lift', 'stair'] },
  { pipes: 5, wide: 164, bends: .47, breath: .56, beat: .62, snaps: [4, 5, 6], twists: ['plugged', 'corkscrew', 'stairs', 'stutter'], run: 4, sway: { far: 60, rate: 1.7 }, shy: .6, thick: 4,
    hazards: [pair, blade(1.9), cross(1.5), ram(2.5), rams(1.7)], dances: ['stair', 'tide', 'bloom'] },
  { pipes: 5, wide: 152, bends: .54, breath: .42, beat: .52, snaps: [6, 7, 8], twists: ['stutter', 'plugged', 'corkscrew', 'stairs'], run: 4, sway: { far: 72, rate: 2.3 }, shy: .75, thick: 5,
    hazards: [cross(2.2), blade(2.9), ram(3.3), rams(2.4)], dances: ['stair', 'bloom', 'lift', 'tide'] },
]

/** Seconds of clear run before the next thing: `into` it, from what came before. A twist is never sprung on you. */
const breath: Record<Kind | 'start', Record<Kind, number>> = {
  start: { twist: 3.2, bars: 3, flock: 3, pipe: 2.6, ring: 1.6, iris: 3.4 },
  twist: { twist: 0, bars: 1.3, flock: 1.4, pipe: 1.25, ring: 1, iris: 2.6 },
  bars: { twist: 1.5, bars: .95, flock: 1.2, pipe: 1.05, ring: .9, iris: 2.3 },
  flock: { twist: 1.6, bars: 1.15, flock: 1.2, pipe: 1.1, ring: .9, iris: 2.3 },
  // After a drill or a ring you need to look up, find the way and get set.
  pipe: { twist: 1.8, bars: 1.25, flock: 1.4, pipe: .8, ring: .9, iris: 2.4 },
  ring: { twist: 1.8, bars: 1.3, flock: 1.4, pipe: 1.2, ring: .9, iris: 2.3 },
  iris: { twist: 1.7, bars: 1.2, flock: 1.3, pipe: 1.2, ring: .8, iris: 2.4 },
}
/** However deep you are there are never fewer seconds than this before a twist, or before a door you have to shoot open. */
const leastWarning = { twist: 1.35, iris: 1.9 }
/** Seconds between the ranks of a formation. */
const rankGap = .24
/** Seconds a snap takes from one side to the other, and how long the bore takes to squeeze down into a twist, and to open out of one. */
export const snapTime = .34
const squeezeTime = .75, openTime = .85
/** Seconds of track kept laid out ahead of you. */
const horizon = 3.6
const step = 20
/** How far off its first heading the track ever turns, in radians. It never comes near turning back, so it can never meet itself. */
const cone = 1.05
/** The furnace chamber's radius. */
export const chamber = 430
type Spot = { at: Vector3, turn: Quaternion, wide: number, yaw: number, pitch: number }
/**
 * What to lay next, `gap` seconds on: a thing, or a bend in the bore that takes `ease` seconds of that gap. A bend that
 * begins a twist asks for `straight` seconds of straight track. Everything in a twist is planned as if you were level;
 * it is turned to suit how you are really flying as the twist is laid.
 */
type Plan = { gap: number } & ({ make: (wide: number, tilt: number, pace: number) => Thing } | { kink: Omit<Kink, 'at'>, ease: number, snap?: true, straight?: number })
/** Where the track is going: on and on through an area, out through a hall between two, or straight down into the chamber. */
export type Leg = { kind: 'area', area: number } | { kind: 'hall', next: number, until: number } | { kind: 'last', mouth: number }

export class Track {
  private spots: Spot[] = []
  /** How far along the first of `spots` is: what you have left behind is dropped. */
  private first = 0
  private bend = { from: 0, long: 900, yaw: 0, pitch: 0 }
  private yaw = 0
  private pitch = 0
  private wide: number
  readonly gates: Gate[] = []
  private lastKind: Kind | 'start' = 'start'
  /** Things decided on but not laid yet, with the seconds each wants before it. */
  private queue: Plan[] = []
  private kinks: Kink[] = [{ at: -1e9, x: 0, y: 0, tight: 0 }]
  readonly snaps: Snap[] = []
  private phrase = 0
  /** How many rings that heal the ship could do with here, and how many this area has given it. */
  private heals = 0
  private healed = 0
  /** Builds up by an area's `shy` with every pipe: each time it passes 1, that pipe is a shy one, bolting and dodging by turns. */
  private nerve = .5
  private bolts = false
  private laid = 0
  /** How far the ship was rolled against the track when the last twist was laid, in radians: that twist is turned by as much, so its dashes are straight ones to you. */
  private tilt = 0
  /** How fast you are going, for how long bends should be. */
  private pace = 600
  private axis: 0 | 1 = 0

  constructor(public leg: Leg) {
    this.wide = areas[leg.kind === 'area' ? leg.area : 0].wide
    this.spots.push({ at: new Vector3(), turn: new Quaternion(), wide: this.wide, yaw: 0, pitch: 0 })
    this.pave(3000)
  }

  /** How far along it is paved. */
  get end() { return this.first + (this.spots.length - 1) * step }
  /** Where the middle of the chamber is, once the track leads to it. */
  get heart() { return this.leg.kind === 'last' ? this.leg.mouth + Math.sqrt(chamber ** 2 - areas[3].wide ** 2) : null }

  /** Paves on to `to`, choosing bends as it goes. */
  private pave(to: number) {
    const turn = new Quaternion(), face = new Euler(), was = new Vector3(), ahead = new Vector3()
    while (this.end < to) {
      const along = this.end, { bend } = this
      if (along >= bend.from + bend.long) {
        const settled = this.leg.kind === 'last'
        // You steer it yourself, so it never turns faster than you can follow, however fast you are going.
        const { leg } = this, { bends } = areas[leg.kind === 'area' ? leg.area : leg.kind === 'hall' ? leg.next : 3]
        const seconds = 1.7 + Math.random() * 1.5, long = seconds * this.pace, sharp = settled ? 0 : seconds * bends
        // Always a real turn: off toward wherever there is more room, across and up or down together.
        const split = Math.random() * Math.PI / 2, most = cone * .75
        const lean = (now: number, by: number) => MathUtils.clamp(now + by * (Math.random() * most > Math.abs(now) ? pick([-1, 1]) : -Math.sign(now)), -most, most) - now
        this.bend = { from: along, long, yaw: lean(this.yaw, sharp * Math.cos(split)), pitch: lean(this.pitch, sharp * Math.sin(split)) }
      }
      const ease = this.bend.long ? (1 - Math.cos((along - this.bend.from) / this.bend.long * 2 * Math.PI)) * step / this.bend.long : 0
      this.yaw += this.bend.yaw * ease
      this.pitch += this.bend.pitch * ease
      const { leg } = this, last = this.spots[this.spots.length - 1]
      // It bends the shortest way to its new heading and never rolls, just as a ship does that is steered round after it.
      ahead.set(0, 0, -1).applyEuler(face.set(this.pitch, -this.yaw, 0, 'YXZ'))
      turn.setFromUnitVectors(was.set(0, 0, -1).applyQuaternion(last.turn), ahead).multiply(last.turn).normalize()
      // It swells into a hall between areas.
      const goal = leg.kind === 'hall' ? along < leg.until - this.pace * .8 ? 420 : areas[leg.next].wide : leg.kind === 'area' ? areas[leg.area].wide : areas[3].wide
      this.wide = MathUtils.damp(this.wide, goal, .011, step)
      this.spots.push({ at: last.at.clone().add(new Vector3(0, 0, -step).applyQuaternion(last.turn)), turn: turn.clone(), wide: this.wide, yaw: this.yaw, pitch: this.pitch })
    }
  }

  /** The middle of the track at `along`, and which way it faces there (forward is -Z). */
  at(along: number, at: Vector3, turn: Quaternion) {
    const place = MathUtils.clamp((along - this.first) / step, 0, this.spots.length - 1.001), index = Math.floor(place)
    at.lerpVectors(this.spots[index].at, this.spots[index + 1].at, place - index)
    turn.slerpQuaternions(this.spots[index].turn, this.spots[index + 1].turn, place - index)
  }
  /** The shape of the bore at `along`: how far its middle is pushed across and up, how wide it is there, and how tightly squeezed, 0 to 1. */
  shape(along: number): { x: number, y: number, wide: number, tight: number } {
    const { heart, leg } = this
    if (leg.kind === 'last' && heart !== null && along > leg.mouth) return { x: 0, y: 0, wide: Math.sqrt(Math.max(0, chamber ** 2 - (along - heart) ** 2)), tight: 0 }
    const place = MathUtils.clamp((along - this.first) / step, 0, this.spots.length - 1.001), index = Math.floor(place)
    const open = MathUtils.lerp(this.spots[index].wide, this.spots[index + 1].wide, place - index)
    let later = this.kinks.length - 1
    while (later > 0 && this.kinks[later - 1].at > along) later--
    const b = this.kinks[later], a = later && b.at > along ? this.kinks[later - 1] : b
    const share = a === b ? 1 : MathUtils.smoothstep(along, a.at, b.at), tight = MathUtils.lerp(a.tight, b.tight, share)
    return {
      x: MathUtils.lerp(a.x, b.x, share), y: MathUtils.lerp(a.y, b.y, share),
      wide: MathUtils.lerp(open, squeezed, tight), tight,
    }
  }
  /** Up to where the track is settled: nothing nearer than this will change. */
  get sure() { return this.leg.kind === 'last' ? this.end : this.laid }

  /**
   * Keeps the track laid ahead of a ship `along` it, in a current of `tow` m/s and flying at `own` on top, rolled over
   * by `roll` radians against the track. An area gives you up to `heals` rings that heal in all, so say how many you
   * could do with. Things already in sight never move.
   */
  extend(along: number, tow: number, own: number, roll: number, heals: number) {
    this.heals = heals
    /** How fast you will be going, so many seconds from now. */
    const speedIn = (time: number) => Math.max(120, Math.min(Math.max(tow, towMost), tow + gather * time) + own)
    // From where you are to the last thing laid: how long that will take.
    let place = along, seconds = 0
    this.pace = speedIn(horizon / 2)
    this.laid = Math.max(this.laid, along)
    while (place < this.laid) {
      const pace = speedIn(seconds), hop = Math.min(this.laid - place, pace * .05)
      place += hop
      seconds += hop / pace
    }
    while (seconds < horizon && this.leg.kind !== 'last') {
      if (this.leg.kind === 'hall' && this.laid > this.leg.until - this.pace * .8) {
        this.leg = { kind: 'area', area: this.leg.next }
        this.healed = 0
        this.lastKind = 'start'
        this.queue = []
      }
      if (!this.queue.length) this.compose()
      const plan = this.queue.shift()!
      // That many seconds on, at the speed you will have.
      const on = (time: number) => {
        for (let waited = 0; waited < time; waited += .02) this.laid += speedIn(seconds + waited) * .02
        seconds += time
      }
      if ('kink' in plan) {
        // A twist is always dead straight, from well before it: only the timing is ever different.
        if (plan.straight) {
          this.straighten(plan.straight * speedIn(seconds + plan.straight))
          this.tilt = roll
        }
        on(plan.gap - plan.ease)
        const before = this.kinks[this.kinks.length - 1], from = this.laid
        this.kinks.push({ ...before, at: from })
        on(plan.ease)
        const cos = Math.cos(this.tilt), sin = Math.sin(this.tilt), x = plan.kink.x * cos - plan.kink.y * sin, y = plan.kink.x * sin + plan.kink.y * cos
        this.kinks.push({ x, y, tight: plan.kink.tight, at: this.laid })
        // The way to dash is wherever the bore really goes: an arrow can never say anything else.
        if (plan.snap) this.snaps.push({ from, to: this.laid, way: Math.atan2(y - before.y, x - before.x), was: { x: before.x, y: before.y }, x, y })
        this.pave(this.laid + 800)
        continue
      }
      on(plan.gap)
      this.pave(this.laid + 800)
      this.gates.push({ ...plan.make(this.shape(this.laid).wide, this.tilt, speedIn(seconds)), at: this.laid } as Gate)
    }
    this.pave(along + Math.max(3000, speedIn(horizon) * horizon))
    this.forget(along)
  }

  /** The breath before a `kind` of thing, from whatever came before it. */
  private pause(kind: Kind) {
    const gap = breath[this.lastKind][kind] * (this.leg.kind === 'area' ? areas[this.leg.area].breath : 1)
    this.lastKind = kind
    return kind === 'twist' || kind === 'iris' ? Math.max(leastWarning[kind], gap) : gap
  }
  private add(kind: Thing['kind'], make: (wide: number, tilt: number, pace: number) => Thing, gap?: number, more = 0) {
    const pause = this.pause(kind)
    this.queue.push({ gap: (gap ?? pause) + more, make })
  }
  private addPipe({ sway, shy }: Area) {
    this.nerve += shy
    const shying = this.nerve >= 1
    if (shying) {
      this.nerve--
      this.bolts = !this.bolts
    }
    const bolts = shying && this.bolts, slides = !shying && sway
    this.add('pipe', (wide, _tilt, pace) => {
      const way = Math.random() * Math.PI * 2, out = wide * (slides ? .3 : .5) * Math.sqrt(Math.random())
      const habit: Habit = slides ? { does: 'slide', far: Math.min(slides.far, wide * .4), rate: slides.rate * pick([-1, 1]) }
        : bolts ? { does: 'bolt', back: boltTime * pace } : { does: shying ? 'dodge' : 'nothing' }
      return { kind: 'pipe', x: out * Math.cos(way), y: out * Math.sin(way), lie: Math.random() * Math.PI, habit }
      // Where it waits comes the usual breath after the last thing; where it ends up is further on.
    }, undefined, bolts ? boltTime : 0)
  }

  /** A twist of `count` snaps, laid out as places for the middle of the bore and the way to dash to each. */
  private twist(kind: Twist, count: number, area: Area) {
    const half = throwFar / 2, axis = this.axis ? up : right, from = pick([0, 1]), hand = pick([-1, 1])
    this.axis = this.axis ? 0 : 1
    /** Where the bore is after `snap` snaps. From each to the next is always `throwFar`, straight across or straight up or down. */
    const place = (snap: number) => {
      if (kind === 'corkscrew') {
        const corner = (.5 + from * 2 + snap * hand) * Math.PI / 2
        return { x: half * Math.sign(Math.cos(corner)), y: half * Math.sign(Math.sin(corner)) }
      }
      // Along a line: of three landings, 0 1 2 1 0 1 2 and so on, or just from side to side.
      const far = kind === 'stairs' ? (1 - Math.abs(snap % 4 - 2)) * (from ? 1 : -1) * throwFar : ((snap + from) % 2 ? 1 : -1) * half
      return { x: far * Math.cos(axis), y: far * Math.sin(axis) }
    }
    const beats = Array.from({ length: count }, (_, index) => area.beat * (kind === 'plugged' && index ? 1.75 : kind === 'stutter' ? index % 3 === 2 ? 1.7 : .95 : 1))
    const lead = this.pause('twist')
    this.queue.push({ gap: lead, ease: squeezeTime, straight: lead + beats.reduce((sum, beat) => sum + beat, 0) + openTime + .5, kink: { ...place(0), tight: 1 } })
    /** How much of the beat has already gone, waiting to meet a pipe halfway through the hold. */
    let spent = 0
    beats.forEach((beat, index) => {
      this.queue.push({ gap: beat - spent, ease: snapTime, snap: true, kink: { ...place(index + 1), tight: 1 } })
      spent = 0
      if (kind !== 'plugged' || index === beats.length - 1) return
      spent = (beats[index + 1] - snapTime) / 2
      this.queue.push({ gap: spent, make: (_wide, tilt) => ({ kind: 'pipe', x: 0, y: 0, lie: axis + Math.PI / 2 + tilt, habit: { does: 'nothing' } }) })
    })
    this.queue.push({ gap: openTime + .3, ease: openTime, kink: { x: 0, y: 0, tight: 0 } })
  }

  /** A formation of her spiders, rank behind rank. */
  private muster(dance: Dance) {
    const { ranks, stagger } = dances[dance], lie = Math.random() * Math.PI * 2, from = Math.random() * 20, hand = pick([-1, 1] as const)
    for (let rank = 0; rank < ranks; rank++) {
      this.add('flock', wide => ({ kind: 'flock', dance, lie, phase: from + rank * stagger, hand, wide: Math.min(wide, 250) }), rank ? rankGap : undefined)
    }
  }

  /** Decides what comes next: something to get through, then pipes to burst with more in between and a door, with a ring every so often. */
  private compose() {
    const spot = (reach: number) => { const way = Math.random() * Math.PI * 2, out = reach * Math.sqrt(Math.random()); return { x: out * Math.cos(way), y: out * Math.sin(way) } }
    if (this.leg.kind !== 'area') {
      // A hall: room to breathe, great pistons to weave and her brood on parade.
      const lie = Math.random() * 3, spin = pick([-.15, 0, .15])
      if (this.phrase % 2 === 0) this.add('ring', () => ({ kind: 'ring', ...spot(130), heals: false }))
      if (this.phrase++ % 2) this.muster(pick(['stair', 'bloom']))
      else this.add('bars', () => ({ kind: 'bars', spin, bars: [-190, 0, 190].map(off => ({ lie, off, half: 36 })) }), 1.3)
      return
    }
    const area = areas[this.leg.area], phrase = this.phrase++
    const gauntlet = (count: number) => { for (let index = 0; index < count; index++) this.add('bars', pick(area.hazards)) }
    // Each kind of twist and dance in turn, so you always meet them all.
    if (phrase % 2 === 0) this.twist(area.twists[phrase / 2 % area.twists.length], pick(area.snaps), area)
    else {
      gauntlet(area.thick + 1)
      if (this.leg.area > 1) this.muster(pick(area.dances))
    }
    // Whether it heals is settled as it is laid, by how you are doing then.
    const ring = () => this.add('ring', wide => {
      const heals = this.healed < this.heals
      if (heals) this.healed++
      return { kind: 'ring', ...spot(wide * .5), heals }
    })
    ring()
    for (let index = 0; index < area.run; index++) {
      this.addPipe(area)
      if (index === area.run - 1) break
      if ((phrase + index) % 2) gauntlet(area.thick)
      else this.muster(area.dances[phrase % area.dances.length])
      // One more on the way through, well clear of the last.
      if (index === 1) ring()
    }
    if (phrase % 2) this.add('iris', () => ({ kind: 'iris' }))
  }

  /** She gives way: past what is already laid it opens out toward area `next`, or runs straight down into the chamber. */
  open(next: number) {
    // Never stop halfway through a twist: see it out first.
    while (this.queue.length && !('kink' in this.queue[0])) this.queue.shift()
    if (this.kinks[this.kinks.length - 1].tight) {
      const from = this.laid
      this.laid += Math.max(420, this.pace * openTime)
      this.kinks.push({ ...this.kinks[this.kinks.length - 1], at: from }, { at: this.laid, x: 0, y: 0, tight: 0 })
    }
    this.queue = []
    this.lastKind = 'start'
    this.phrase = 0
    this.straighten(0)
    if (next < areas.length) {
      this.leg = { kind: 'hall', next, until: this.end + Math.max(3600, this.pace * 6.5) }
      this.pave(this.end + 1200)
      return
    }
    // Long enough to come down from any speed.
    const run = Math.max(1500, this.pace * 2.6), mouth = this.end + run
    this.leg = { kind: 'last', mouth }
    this.pave(mouth + chamber * 2 + 200)
    this.gates.push({ kind: 'ring', x: 0, y: 0, heals: false, at: this.laid + .5 * run })
    this.laid = mouth
  }

  /** Drops everything paved past what is laid, which nobody has seen, and goes on dead straight for `long` metres. */
  private straighten(long: number) {
    const cut = Math.max(2, Math.ceil((this.laid + 60 - this.first) / step))
    this.spots.length = Math.min(this.spots.length, cut)
    const last = this.spots[this.spots.length - 1]
    this.yaw = last.yaw
    this.pitch = last.pitch
    this.wide = last.wide
    this.bend = { from: this.end, long, yaw: 0, pitch: 0 }
  }

  private forget(along: number) {
    const drop = Math.floor((along - 900 - this.first) / step)
    if (drop > 40) {
      this.spots.splice(0, drop)
      this.first += drop * step
    }
    while (this.gates.length && this.gates[0].at < along - 400) this.gates.shift()
    while (this.snaps.length && this.snaps[0].to < along - 400) this.snaps.shift()
    while (this.kinks.length > 2 && this.kinks[1].at < along - 900) this.kinks.shift()
  }
}
