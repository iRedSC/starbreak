import { CatmullRomCurve3, MathUtils, Matrix4, type Object3D, Quaternion, Vector3 } from 'three'
import type { Course, Track } from './choreography'
import { flyEmitter, glow, lanternEmitter, swarm, warpTrail, weaverEmitter } from './models'
import type { Kind } from './lives'
import { Detour } from './detour'
import type { Obstacles } from './orbit'
import { drillSpeed, type Flight } from './flight'

export type Species = keyof typeof swarm
const size: Record<Species, number> = { wasp: 3.15, moth: 3.38, beetle: 3.8, fly: 5.4, weaver: 4.6, mantis: 4.3, lantern: 5, hornet: 3.6, dragonfly: 3.4, queen: 20, midge: 2.4, spitter: 3.4, jumper: 3.7, widow: 4.5, tarantula: 5.4, matriarch: 38, spiderling: 4.6 }
/** Hits each bug takes. The queen is the boss; the matriarch's number is only her core, which only takes hits while her shutters are open. */
const durability: Record<Species, number> = { wasp: 1, moth: 2, beetle: 3, fly: 5, weaver: 4, mantis: 3, lantern: 5, hornet: 2, dragonfly: 2, queen: 210, midge: 1, spitter: 2, jumper: 2, widow: 4, tarantula: 7, matriarch: 40, spiderling: 2 }
/** Body radius in model units, before scaling. */
const girth: Record<Species, number> = { wasp: 5.1, moth: 5.1, beetle: 4.2, fly: 4.6, weaver: 4.3, mantis: 4.2, lantern: 4.4, hornet: 5, dragonfly: 4.6, queen: 4.6, midge: 4.4, spitter: 4.4, jumper: 4.4, widow: 4.4, tarantula: 4.6, matriarch: 4.6, spiderling: 4.4 }
/** Bugs that steal your ship with a tractor beam instead of shooting it, and the upgrade their rescued ship gives. */
export const captorKind: Partial<Record<Species, Kind>> = { fly: 'A', weaver: 'B', lantern: 'C' }
/** Where a captor's attack leaves its body, in model space. */
const emitters: Partial<Record<Species, [number, number, number]>> = { fly: flyEmitter, weaver: weaverEmitter, lantern: lanternEmitter }
/** Bugs that hold a distance from you instead of flying a route. `range` is that distance; speeds are in m/s. */
const hover = {
  beetle: { range: 184, sway: 18, close: 95, retreat: 52, drift: 1, turn: 2.4, pace: 95 },
  fly: { range: 235, sway: 20, close: 46, retreat: 30, drift: .45, turn: 1.4, pace: 46 },
  weaver: { range: 215, sway: 22, close: 60, retreat: 40, drift: .7, turn: 1.8, pace: 60 },
  mantis: { range: 150, sway: 30, close: 90, retreat: 55, drift: 1.6, turn: 2.6, pace: 90 },
  lantern: { range: 205, sway: 34, close: 55, retreat: 36, drift: .9, turn: 1.6, pace: 55 },
  // The widow hangs far back and barely moves: it creeps after you, never darts.
  widow: { range: 275, sway: 8, close: 40, retreat: 24, drift: .15, turn: .9, pace: 40 },
  // The tarantula sits close and lumbers after you; it is slow to turn and slow to back off.
  tarantula: { range: 165, sway: 14, close: 68, retreat: 34, drift: .45, turn: 1.3, pace: 68 },
} as const
type Hoverer = keyof typeof hover
export const hovers = (species: Species): species is Hoverer => species in hover
/** The dragonfly dashes to a new spot near you this often, at this speed, and hangs there in between. */
const dartEvery = 1.5
const dartPace = 215
const dartRange = 165
const transitTime = .94
/** How quickly each bug turns to face you, as a rate per second: higher snaps around faster. */
const agility: Record<Species, number> = { wasp: 7, moth: 4.5, beetle: 3.5, fly: 2.6, weaver: 2.6, mantis: 5.5, lantern: 2.6, hornet: 6.5, dragonfly: 9, queen: 1.3, midge: 8, spitter: 6, jumper: 8, widow: 2.4, tarantula: 2, matriarch: 1.3, spiderling: 3.5 }
const gaze = new Vector3(), origin = new Vector3(), upright = new Vector3(0, 1, 0)
const look = new Matrix4(), wanted = new Quaternion()
type Transit = { trail: typeof warpTrail, axis: Quaternion, offset: Vector3, landing: number }
const tau = Math.PI * 2
const phrase = 8.4
/** How each route-flying species moves, in m/s: along an entry path, back to its slot, and down a dive. */
const flight = {
  wasp: { enter: 150, hold: 150, dive: 178 },
  hornet: { enter: 165, hold: 160, dive: 188 },
  moth: { enter: 118, hold: 120, dive: 128 },
  // The queen's drones are quick, so they can keep up with formations that change shape on the beat.
  midge: { enter: 175, hold: 235, dive: 185 },
  spitter: { enter: 150, hold: 148, dive: 172 },
  // The matriarch's drones are heavy: they `glide`, leaning into and out of every move instead of snapping to it.
  spiderling: { enter: 130, hold: 190, dive: 195 },
} as const
type Flier = keyof typeof flight
const flies = (species: Species): species is Flier => species in flight
/**
 * Route-flying bugs with weight. `pull` is how strongly one closes on where it should be, and `settle` how quickly its
 * velocity comes round, both as rates per second. One not listed goes straight to its place every frame.
 */
const glide: Partial<Record<Flier, { pull: number, settle: number }>> = { spiderling: { pull: 2.6, settle: 5.5 } }

/**
 * Who decides when each bug attacks. A 'line' bug attacks on its own (bolts from the barrage, or a beam if
 * it is a captor). A 'boss' is flown by its own controller through `station`, fires only when that controller
 * says, and is tough. A 'drone' is a boss's escort: it flies a route but only fires when its boss says.
 */
const standing: Record<Species, 'line' | 'boss' | 'drone'> = {
  wasp: 'line', moth: 'line', beetle: 'line', fly: 'line', weaver: 'line', mantis: 'line', lantern: 'line', hornet: 'line', dragonfly: 'line',
  queen: 'boss', midge: 'drone',
  spitter: 'line', jumper: 'line', widow: 'line', tarantula: 'line',
  matriarch: 'boss', spiderling: 'drone',
}
/** Bugs the barrage winds up and fires on its own: not captors, bosses or drones. */
export const firesBolts = (species: Species) => standing[species] === 'line' && !captorKind[species]

/** The jumper's hop: it perches near you, crouches as its tell, springs in an arc to a new perch beside your path, and fires the moment it lands. */
const leaper = {
  jumper: {
    /** Seconds sitting dead still on a perch before it crouches; the first perch after arriving is shorter. */
    perch: 1.45, firstPerch: .8,
    /** Seconds crouched low before the spring: the warning that it is about to jump. */
    crouch: .42,
    /** Each new perch is this far from where you will be, off to one side. */
    range: 185,
    /** Seconds ahead along your motion that "where you will be" is taken. */
    lead: .75,
    /** Its speed through the air, and the shortest and longest a leap may take. */
    speed: 430, shortest: .35, longest: 1,
    /** How high the arc rises above the straight line, as a share of the leap's length, and at most. */
    arc: .2, crest: 55,
  },
} as const
type Leaper = keyof typeof leaper
const leaps = (species: Species): species is Leaper => species in leaper

/** What a leaping bug is doing. Each stage carries only what is true during it. */
export type Leap =
  /** Sitting dead still on its perch. */
  | { stage: 'perched', until: number }
  /** Crouched low, about to spring: the tell. */
  | { stage: 'crouching', until: number }
  /** In the air on a fixed arc from `from` to `to`, rising `height` above the straight line between them. It lands at `until`. */
  | { stage: 'leaping', from: Vector3, to: Vector3, height: number, began: number, until: number }

export type LeapSignal = {
  time: number
  position: Vector3
  /** Where it would leap to right now, or null when it has nowhere to go (you are dead, or both sides are walled off). */
  perch: Vector3 | null
  /** It ran into something solid. */
  stopped: boolean
}

/** The only place a leaping bug changes stage. */
export function spring(state: Leap, { time, position, perch, stopped }: LeapSignal, rules: typeof leaper[Leaper]): Leap {
  switch (state.stage) {
    case 'perched':
      return time >= state.until && perch ? { stage: 'crouching', until: time + rules.crouch } : state
    case 'crouching': {
      if (time < state.until) return state
      if (!perch) return { stage: 'perched', until: time + rules.perch }
      const span = position.distanceTo(perch)
      const flight = MathUtils.clamp(span / rules.speed, rules.shortest, rules.longest)
      return { stage: 'leaping', from: position.clone(), to: perch.clone(), height: Math.min(rules.crest, span * rules.arc), began: time, until: time + flight }
    }
    case 'leaping':
      return time >= state.until || stopped ? { stage: 'perched', until: time + rules.perch } : state
    default:
      return state satisfies never
  }
}

/** Who picks the moment a bug's bolts leave: the barrage's own rhythm, or the bug itself (a jumper fires as it lands, at `at`; null while it is not about to). */
export type Cue = { by: 'barrage' } | { by: 'self', at: number | null }

/**
 * How each spider's eight legs float. `rate` is how fast they drift at rest and `hurry` how much faster per
 * 100 m/s of speed; `swing` is how far each leg drifts; `heave` how much the abdomen swells with each breath
 * and `breath` breaths per second; `roll` how much it leans into a turn.
 */
const gait = {
  spitter: { rate: .26, hurry: .3, swing: 1, heave: .05, breath: .9, roll: .3 },
  jumper: { rate: .22, hurry: .3, swing: .9, heave: .05, breath: 1.1, roll: .4 },
  widow: { rate: .14, hurry: .2, swing: 1.1, heave: .07, breath: .45, roll: .15 },
  tarantula: { rate: .18, hurry: .25, swing: 1, heave: .07, breath: .6, roll: .2 },
  matriarch: { rate: .35, hurry: .6, swing: .18, heave: .05, breath: .3, roll: .12 },
  spiderling: { rate: .24, hurry: .22, swing: .9, heave: .05, breath: .7, roll: .6 },
} as const
type Spider = keyof typeof gait
const isSpider = (species: Species): species is Spider => species in gait
/** Where each spider's bolts leave its body, between the fangs, in model space. */
const mouths: Record<Spider, [number, number, number]> = {
  spitter: [0, -.24, 3.58], jumper: [0, -.71, 3.06], widow: [0, -.72, 3.14],
  tarantula: [0, -.88, 3.83], matriarch: [0, -.91, 4.14], spiderling: [0, -.72, 3.11],
}

/** What a route-flying bug is doing. Each stage carries only what is true during it. */
type Step =
  /** Following its wave's entry path, single file. */
  | { stage: 'entering', track: Track, travelled: number }
  /** Flying to its formation slot, or keeping it. */
  | { stage: 'holding' }
  /** Committed to an attack run with its squad. It waits out `delay` in formation first, so the squad peels off in order. */
  | { stage: 'diving', path: CatmullRomCurve3, length: number, travelled: number, delay: number }

/** One route-flying bug's place in the dance: its formation slot and what it is doing right now. */
export class Routine {
  private step: Step
  private target = new Vector3()
  /** Where it was meant to be last frame, and how it was moving: what a gliding bug eases from. */
  private goalBefore: Vector3 | null = null
  private carried = new Vector3()

  /** With `entry` it flies in along that path first; without, it starts in formation. A `spiral` bug corkscrews along its entry. */
  constructor(private course: Course, readonly slot: number, private species: Flier, entry: Track | null, private spiral: boolean) {
    this.step = entry ? { stage: 'entering', track: entry, travelled: 0 } : { stage: 'holding' }
  }

  /** In a dive and past its wait, so it is actually on its attack run. */
  get diving() { return this.step.stage === 'diving' && this.step.delay <= 0 }
  get holding() { return this.step.stage === 'holding' }
  /** Committed to a dive, whether already flying it or waiting its turn to peel off. */
  get attacking() { return this.step.stage === 'diving' }
  /** The fastest it will move to keep up with where it is meant to be. */
  get pace() {
    const speeds = flight[this.species]
    return 1.3 * (this.step.stage === 'entering' ? speeds.enter : this.step.stage === 'diving' ? speeds.dive : speeds.hold)
  }

  /** Where it first appears. */
  start() {
    return this.step.stage === 'entering' ? this.step.track.at(0, new Vector3(), this.spiral) : this.course.slot(this.slot, 0, new Vector3())
  }

  /** Its formation slot at `time`. */
  rest(time: number, out: Vector3) { return this.course.slot(this.slot, time, out) }

  /** Send it down an attack run. Only a bug in formation can go; returns whether it did. */
  dive(path: CatmullRomCurve3, delay: number) {
    if (this.step.stage !== 'holding') return false
    this.step = { stage: 'diving', path, length: path.getLength(), travelled: 0, delay }
    return true
  }

  /** Break off a dive, for example after clipping the landmark, and head back to formation. */
  abort() {
    if (this.step.stage === 'diving') this.step = { stage: 'holding' }
  }

  /**
   * Sets `velocity` toward where it should be now. Returns that point, or null while it is committed
   * to a dive and will not steer around anything.
   */
  steer(time: number, position: Vector3, velocity: Vector3, delta: number, goal: Vector3) {
    const { step } = this
    const speeds = flight[this.species]
    let committed = false
    if (step.stage === 'entering') {
      step.travelled += speeds.enter * delta
      step.track.at(step.travelled, goal, this.spiral)
      if (step.travelled >= step.track.length) this.step = { stage: 'holding' }
    } else if (step.stage === 'diving' && step.delay <= 0) {
      step.travelled += speeds.dive * delta
      step.path.getPointAt(Math.min(1, step.travelled / step.length), goal)
      committed = true
      if (step.travelled >= step.length) this.step = { stage: 'holding' }
    } else {
      if (step.stage === 'diving') step.delay -= delta
      this.course.slot(this.slot, time, goal)
    }
    const weight = glide[this.species]
    if (weight) {
      // Keep pace with the point it follows, plus a pull toward it, and come round to that smoothly.
      this.carried.copy(velocity)
      const drift = this.goalBefore ? velocity.subVectors(goal, this.goalBefore).multiplyScalar(1 / delta).clampLength(0, this.pace) : velocity.setScalar(0)
      this.goalBefore = (this.goalBefore ?? new Vector3()).copy(goal)
      drift.addScaledVector(this.target.subVectors(goal, position), weight.pull).clampLength(0, this.pace)
      velocity.copy(this.carried.lerp(drift, 1 - Math.exp(-weight.settle * delta)))
    } else velocity.copy(goal).sub(position).multiplyScalar(1 / delta).clampLength(0, this.pace)
    return committed ? null : goal
  }
}

const upward = new Vector3(0, 1, 0)

/**
 * The formation and its attack runs. Bugs hold numbered slots, and every few seconds a squad of up to
 * three neighbours peels off together and dives at you: the leader straight down your throat, a wingman
 * either side, then all three loop back to their slots.
 */
export class Flock {
  private seats: (Raider | 'reserved' | null)[]
  private nextDive = 7
  private turn = 0
  private aim = new Vector3()
  private side = new Vector3()

  constructor(private course: Course) {
    this.seats = Array.from({ length: course.slots }, () => null)
  }

  /** Holds the lowest free slot for a bug that is about to be created. */
  reserve() {
    // A bug killed since the last update still sits in its seat, but the seat is free.
    const slot = this.seats.findIndex(seat => seat === null || (seat instanceof Raider && !seat.health))
    if (slot < 0) throw new Error('The formation has no free slot; the level needs more than ' + this.seats.length)
    this.seats[slot] = 'reserved'
    return slot
  }

  seat(slot: number, raider: Raider) { this.seats[slot] = raider }

  /** The next squad goes at the first chance from `time`, not when its turn comes. */
  hasten(time: number) { this.nextDive = Math.min(this.nextDive, time) }

  /** `pressure` runs from 0 at the start of a level to 1 at its last wave; dives come faster as it rises. */
  update(time: number, pilot: Flight, obstacles: Obstacles, pressure: number) {
    this.seats.forEach((seat, slot) => {
      if (seat instanceof Raider && !seat.health) this.seats[slot] = null
    })
    if (time < this.nextDive || !pilot.lives) return
    this.nextDive = time + 1
    // One squad at a time: the next waits until the last is nearly all home.
    if (this.seats.filter(seat => seat instanceof Raider && seat.away).length > 1) return
    const ready = this.seats.filter((seat): seat is Raider => seat instanceof Raider && seat.settled)
    if (!ready.length) return
    const leader = ready[this.turn++ % ready.length]
    // Wingmen are the nearest settled bugs of the leader's kind, so the squad leaves from one part of the formation.
    const wingmen = ready
      .filter(raider => raider !== leader && raider.species === leader.species)
      .sort((a, b) => a.position.distanceToSquared(leader.position) - b.position.distanceToSquared(leader.position))
      .slice(0, 2)
    const speed = flight[leader.species as Flier].dive
    const toPilot = this.aim.subVectors(pilot.position, leader.position)
    const range = toPilot.length()
    // Aim at where you will be if you hold your course, most of the way: turning still beats it.
    const target = pilot.position.clone().addScaledVector(pilot.velocity, .6 * range / speed)
    const run = this.aim.subVectors(target, leader.position)
    const reach = run.length()
    if (reach < 90 || reach > 760 || obstacles.distance(leader.position, run.normalize(), reach) < reach - 2) return
    const side = this.side.crossVectors(run, upward)
    if (side.lengthSq() < .01) side.set(1, 0, 0)
    side.normalize()
    const hand = this.turn % 2 ? 1 : -1
    ;[leader, ...wingmen].forEach((raider, place) => {
      // The leader flies the centre line; wingmen fly 26 either side of it.
      const wing = side.clone().multiplyScalar(place === 0 ? 0 : place === 1 ? 26 : -26)
      const from = raider.position
      const path = new CatmullRomCurve3([
        from.clone(),
        // Peel out and up away from the formation before turning in.
        from.clone().addScaledVector(side, 55 * hand).addScaledVector(upward, 28).addScaledVector(run, -18),
        from.clone().lerp(target, .5).addScaledVector(side, 42 * hand).add(wing),
        target.clone().add(wing),
        target.clone().addScaledVector(run, 125).addScaledVector(upward, -24).add(wing),
        // Pull up and around, then home.
        target.clone().addScaledVector(run, 200).addScaledVector(side, 130 * hand).addScaledVector(upward, 75),
        raider.home(time, new Vector3()),
      ], false, 'centripetal')
      if (raider.launch(path, place * .28)) raider.readyAt = time + .55 + place * .4
    })
    this.nextDive = time + MathUtils.lerp(6.2, 3.6, pressure)
  }
}

export class Raider {
  readonly body
  readonly position
  private readonly start
  readonly radius
  readonly fins
  private readonly jaws
  /** Parts every bug may have, moved the same way on all of them. */
  private readonly legs
  private readonly feelers
  private readonly tail
  /** The lower half of each two-piece leg, by the limb it hangs from. */
  private readonly knees = new Map<Object3D, Object3D>()
  /** Which way it is facing. It turns toward you at its own pace rather than snapping to you. */
  private readonly facing = new Quaternion()
  private posedAt: number | null = null
  private readonly velocity = new Vector3()
  private readonly offset = new Vector3()
  private readonly velocityTarget = new Vector3()
  private readonly charge
  /** Crackles while it is stunned. */
  private readonly daze
  /** Seconds left knocked senseless by an orb slam: it drifts and tumbles, and can start no attack. */
  private stunLeft = 0
  private readonly scale
  private integrity: number
  /** A point it must hold, set from outside (the boss is flown by its own controller). While set, it overrides all steering. */
  station: Vector3 | null = null
  private readonly detour = new Detour()
  private readonly goal = new Vector3()
  /** How committed an attack that isn't a shot is, 0 to 1. Set from outside, for example by a tractor beam. */
  focus = 0
  /** A committed straight-line charge, set from outside (a mantis lunge). While set, it overrides all steering. */
  dash: Vector3 | null = null
  /** A direction it must face, set from outside, in place of facing you: a mantis down its dash line, a captor down its beam. */
  heading: Vector3 | null = null
  /** Whether it ran into something solid on its last move. */
  bumped = false
  /** Set from outside: its armour is shut, so hits spark off it and do nothing (a boss before her core is bared). */
  shielded = false
  /** Set from outside: how far it is rolled over about the way it faces, in radians (a boss walking round her cave's mouth). */
  roll = 0
  /** Set from outside: only somewhere to aim, with nothing there to hit or fly into. */
  intangible = false
  /** Set from outside: it does not move at all, not even out of rock (a boss sunk in her asteroid). */
  pinned = false
  /** Set from outside, with `station`: how fast it may fly there. */
  stationPace = 70
  private shedDelay = 0
  private transit: Transit | null = null
  private braced = false
  private dartAt = 0
  private readonly perch = new Vector3()
  private bank = 0
  private pitch = 0
  /** A leaping bug's hop, or null for every bug that does not leap. */
  private leap: Leap | null
  /** How many leaps it has made: it alternates which side of your path it lands on. */
  private hops = 0
  private readonly ahead = new Vector3()
  private readonly across = new Vector3()
  /** How far through its leg drift and its breathing a spider is, in radians: they speed up and slow down smoothly. */
  private stride = 0
  private breath = 0
  flash = 0
  readyAt: number

  /** Route-flying bugs (wasp, moth, hornet) are given a `run`; bugs that pick their own position are not. */
  constructor(readonly species: Species, private index: number, start: Vector3, private side: -1 | 1, private run?: Routine) {
    this.body = swarm[species].clone()
    this.integrity = durability[species]
    this.fins = this.body.children.filter(part => part.name === 'fin')
    this.jaws = this.body.children.filter(part => part.name === 'jaw')
    this.legs = this.body.children.filter(part => part.name === 'leg')
    this.feelers = this.body.children.filter(part => part.name === 'feeler')
    this.tail = this.body.children.find(part => part.name === 'tail')
    for (const limb of [...this.legs, ...this.fins]) {
      const knee = limb.getObjectByName('knee')
      if (knee) this.knees.set(limb, knee)
    }
    this.charge = glow(this.body, 0xff7624, standing[species] === 'boss' ? 2.5 : 12, [0, -.63, 3.94], 0)
    this.daze = glow(this.body, 0x9fe6ff, 11, [0, 0, 0], 0)
    this.leap = leaps(species) ? { stage: 'perched', until: leaper[species].firstPerch } : null
    this.scale = size[species] * (run ? 1.08 : 1)
    this.radius = this.scale * girth[species]
    this.position = this.body.position.copy(start)
    this.start = start
    this.readyAt = index * .01
  }

  beamIn(time: number, direction: Vector3) {
    const trail = warpTrail.clone()
    const axis = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), direction)
    const offset = direction.clone().multiplyScalar(1180)
    this.position.copy(this.start).add(offset)
    this.body.add(trail)
    this.transit = { trail, axis, offset, landing: time + transitTime }
    this.readyAt = this.transit.landing + .18
    if (this.leap && leaps(this.species)) this.leap = { stage: 'perched', until: this.transit.landing + leaper[this.species].firstPerch }
  }

  get arriving() { return this.transit !== null }

  /** Who picks when its bolts leave. A jumper fires the moment it lands, so it names that moment while it is in the air. */
  get cue(): Cue {
    if (!this.leap) return { by: 'barrage' }
    return { by: 'self', at: this.leap.stage === 'leaping' ? this.leap.until : null }
  }

  /** World position its bolts leave from: a spider's mouth, or its center. */
  mouth(out: Vector3) {
    if (!isSpider(this.species)) return out.copy(this.position)
    this.body.updateWorldMatrix(true, false)
    return this.body.localToWorld(out.set(...mouths[this.species]))
  }

  /** World position its attack leaves from: a captor's emitter, or its center. */
  emitter(out: Vector3) {
    const point = emitters[this.species]
    if (!point) return out.copy(this.position)
    this.body.updateWorldMatrix(true, false)
    return this.body.localToWorld(out.set(...point))
  }

  /**
   * Floats a leg as if weightless: a slow sweep out of step with the other legs, the shin trailing the thigh
   * so each swing ripples down to the claw. `cycle` is how far through its drift it is, in radians.
   * `curl` (0 to 1) draws it in toward the body for an attack and stills it; `reach` scales the drift.
   * `lift` swings the whole leg forward (-) or back (+), `splay` out (-) or in (+), on top of the drift.
   */
  private drift(limb: Object3D, cycle: number, place: number, curl: number, reach = 1, lift = 0, splay = 0) {
    const phase = cycle + this.index * 1.7 + place * 2.4
    const loose = reach * (1 - .7 * curl)
    limb.rotation.x = .26 * loose * Math.sin(phase) + lift
    limb.rotation.y = .2 * loose * Math.sin(phase * .73 + 1.1) * limb.scale.x
    limb.rotation.z = (.16 * loose * Math.sin(phase + .6) + .5 * curl + splay) * limb.scale.x
    const knee = this.knees.get(limb)
    if (knee) {
      knee.rotation.z = .42 * loose * Math.sin(phase - 1.2) - .55 * curl
      knee.rotation.y = .22 * loose * Math.sin(phase * .73 - .3)
    }
  }

  pose(time: number, eye: Vector3, charging = 0) {
    charging = Math.max(charging, this.focus)
    // It always tries to face you, but has to turn to do it: small bugs whip around, big ones swing slowly.
    // While moving fast it also leans a little into where it is going.
    const speed = this.velocity.length()
    if (this.heading) gaze.copy(this.heading).normalize()
    else {
      gaze.subVectors(eye, this.position).normalize()
      if (speed > 40) gaze.addScaledVector(this.velocity, Math.min(.35, speed / 500) / speed).normalize()
    }
    wanted.setFromRotationMatrix(look.lookAt(gaze, origin, upright))
    const elapsed = this.posedAt === null ? Infinity : MathUtils.clamp(time - this.posedAt, 0, .1)
    this.posedAt = time
    // Turning onto a locked line is done with purpose: twice as fast.
    this.facing.slerp(wanted, 1 - Math.exp(-agility[this.species] * (this.heading ? 2 : 1) * elapsed))
    this.body.quaternion.copy(this.facing)
    if (this.roll) this.body.rotateZ(this.roll)
    const bank = this.bank * (1 - .5 * charging)
    this.body.rotateX(this.pitch)
    // Legs swing loosely out of step with each other and clutch in for an attack; antennae twitch; the abdomen breathes and curls under.
    const attack = Math.max(charging, this.diving ? 1 : 0)
    if (!isSpider(this.species)) this.legs.forEach((leg, place) => this.drift(leg, time * 1.3, place, attack))
    this.feelers.forEach((feeler, place) => {
      feeler.rotation.x = .22 * Math.sin(time * 7.3 + this.index + place * 2.1) * Math.max(0, Math.sin(time * 1.1 + this.index + place))
      feeler.rotation.z = .1 * Math.sin(time * 1.9 + this.index) * feeler.scale.x
    })
    if (this.tail) this.tail.rotation.x = .07 * Math.sin(time * 2.2 + this.index) + .25 * attack
    if (isSpider(this.species)) this.scuttle(this.species, time, Number.isFinite(elapsed) ? elapsed : 0, speed, charging, attack, bank)
    else if (this.species === 'wasp' || this.species === 'hornet') {
      this.body.rotateZ(bank + Math.sin(time * 4.5 + this.index) * .09)
      const beat = Math.sin(time * 32 + this.index)
      const flap = this.species === 'hornet' ? .55 + beat * .25 : .29 + beat * .53
      for (const fin of this.fins) {
        fin.rotation.z = beat * .18 * fin.scale.x
        fin.rotation.y = (this.diving ? 1.04 : flap) * fin.scale.x
      }
      const twitch = Math.max(0, Math.sin(time * 5 + this.index)) ** 6
      for (const jaw of this.jaws) jaw.rotation.z = (.09 + twitch * .24 + charging * .6 + (this.diving ? .45 : 0)) * jaw.scale.x
    } else if (this.species === 'queen') {
      // Vast wings beating slowly; the body barely sways.
      this.body.rotateZ(bank * .15 + Math.sin(time * .7) * .04)
      const beat = Math.sin(time * 9)
      for (const fin of this.fins) {
        fin.rotation.z = (.1 + beat * .14) * fin.scale.x
        fin.rotation.y = .45 * fin.scale.x
      }
    } else if (this.species === 'midge') {
      this.body.rotateZ(bank * .5)
      const beat = Math.sin(time * 64 + this.index)
      for (const fin of this.fins) {
        fin.rotation.z = (.1 + beat * .3) * fin.scale.x
        fin.rotation.y = .45 * fin.scale.x
      }
    } else if (this.species === 'dragonfly') {
      // Four wings shimmering flat out to the sides; the body barely rolls, even mid-dash.
      this.body.rotateZ(bank * .4)
      this.fins.forEach((fin, wing) => {
        fin.rotation.z = Math.sin(time * 58 + this.index + wing * 1.7) * .25 * fin.scale.x
        fin.rotation.y = .15 * fin.scale.x
      })
    } else if (this.species === 'moth') {
      this.body.rotateZ(bank * .67 + Math.sin(time * 1.4 + this.index) * .18)
      const stroke = Math.sin(time * 5.3 - this.index * .38)
      const fold = (.44 + .55 * stroke) * (1 - charging)
      for (const fin of this.fins) {
        fin.rotation.y = fold * fin.scale.x
        fin.rotation.z = (.12 * stroke + .16 * charging) * fin.scale.x
      }
    } else if (this.species === 'weaver') {
      // Rears back and curls its legs in as its beam charges.
      this.braced = charging >= 1
      this.body.rotateZ(bank * .25)
      this.body.rotateX(-charging * .35)
      this.fins.forEach((fin, leg) => this.drift(fin, time * 1.3, leg, charging, 1.6))
      for (const jaw of this.jaws) jaw.rotation.z = (.1 + charging * .6) * jaw.scale.x
    } else if (this.species === 'mantis') {
      // Holds still with arms flung wide as the warning, then keeps them wide and flares its wings through the lunge.
      const lunging = this.dash ? 1 : 0
      this.braced = charging > 0 && !lunging
      this.body.rotateZ(bank * .3)
      for (const fin of this.fins) {
        fin.rotation.y = (.25 + .75 * lunging) * fin.scale.x
        fin.rotation.z = Math.sin(time * 38 + this.index) * .12 * fin.scale.x
      }
      for (const jaw of this.jaws) jaw.rotation.z = (.1 + .8 * Math.max(charging, lunging)) * jaw.scale.x
    } else if (this.species === 'lantern') {
      // A slow drunken bob, wings fluttering, lamp brightening as its beam charges.
      this.braced = charging >= 1
      this.body.rotateZ(bank * .3 + Math.sin(time * 1.3 + this.index) * .1)
      const beat = Math.sin(time * 46 + this.index)
      for (const fin of this.fins) {
        fin.rotation.z = (.25 + beat * .22) * fin.scale.x
        fin.rotation.y = (.6 + charging * .25) * fin.scale.x
      }
    } else if (this.species === 'fly') {
      this.braced = charging >= 1
      this.body.rotateZ(bank * .3 + Math.sin(time * 2.1 + this.index) * .07)
      const buzz = Math.sin(time * 71 + this.index)
      for (const fin of this.fins) {
        fin.rotation.z = (.1 + buzz * .3) * fin.scale.x
        fin.rotation.y = (.42 + charging * .3) * fin.scale.x
      }
    } else {
      this.braced = charging > 0
      this.body.rotateZ(bank * .28)
      for (const fin of this.fins) fin.rotation.z = charging * .23 * fin.scale.x
      for (const jaw of this.jaws) jaw.rotation.z = (.15 - charging * .71) * jaw.scale.x
    }
    this.body.scale.setScalar(this.scale * (1 + this.flash * (this.tough ? .012 : .12)))
    if (this.transit) {
      const { trail, axis, landing } = this.transit
      const remaining = landing - time
      const strength = MathUtils.smoothstep(remaining, 0, .28) * MathUtils.smoothstep(transitTime - remaining, 0, .12)
      trail.quaternion.copy(this.body.quaternion).invert().multiply(axis)
      trail.scale.set(strength, strength, strength * remaining / transitTime).divideScalar(this.body.scale.x)
    }
    this.charge.material.opacity = Math.max(this.flash, charging, this.diving ? .7 : 0)
    if (this.stunned) {
      // Tumbles loosely, crackling, steadying as it comes round.
      const fading = Math.min(1, this.stunLeft * 1.5)
      this.body.rotateZ(Math.sin(time * 6.5 + this.index) * .55 * fading)
      this.body.rotateX(Math.sin(time * 4.1 + this.index * 2) * .3 * fading)
      this.daze.material.opacity = (Math.sin(time * 53 + this.index * 7) > -.2 ? .75 : .2) * fading
    } else this.daze.material.opacity = 0
  }

  /**
   * A spider's body language. Its eight legs float loose, out of step, drifting quicker the faster it moves. The fangs flex open with the
   * wind-up and the abdomen swells and settles as it breathes, faster while it charges. On top of that, each
   * one's own tell. Any part a model lacks is simply not moved.
   */
  private scuttle(species: Spider, time: number, elapsed: number, speed: number, charging: number, attack: number, bank: number) {
    const { rate, hurry, swing, heave, breath, roll } = gait[species]
    /** How much it walks at all, 0 (legs still) to 1. */
    let walk = 1
    /** Legs drawn in under the body (+) or splayed wide (-), and every leg swept back (+) or reaching forward (-). */
    let clutch = .35 * attack, sweep = 0
    /** The front pair and the pair behind raised up and forward (-), for a rear. */
    let front = 0, second = 0
    /** Body pitch: nose up (-) or down (+). Body roll beyond banking into turns. */
    let rear = 0, wobble = 0
    switch (species) {
      case 'spitter':
        // Tips its head up and opens wide to spit; tucks its legs in on a dive.
        rear = -.22 * charging
        break
      case 'jumper': {
        // Legs float loose on its perch; it sinks low on bent legs as it gathers to jump, then springs with its legs
        // flung back and reaches them forward again to land.
        const leap = this.leap
        if (leap?.stage === 'crouching') {
          const gather = MathUtils.clamp(1 - (leap.until - time) / leaper.jumper.crouch, 0, 1)
          clutch = .7 * gather
          rear = .3 * gather
          walk = 0
        } else if (leap?.stage === 'leaping') {
          const flown = MathUtils.clamp((time - leap.began) / (leap.until - leap.began), 0, 1)
          sweep = 1.1 * (1 - 2 * flown)
          clutch = -.25
          rear = -.3 * (1 - flown)
          walk = 0
        }
        break
      }
      case 'widow':
        // Utterly still while it spins its thread, legs spread wide.
        this.braced = charging > 0
        walk = 1 - charging
        clutch = -.35 * charging
        break
      case 'tarantula':
        // Rears up on its back legs, front legs raised high: the warning that the pinwheel is coming.
        this.braced = charging > 0
        rear = -.6 * charging
        front = -1.35 * charging
        second = -.55 * charging
        walk = 1 - .6 * charging
        break
      case 'matriarch':
        // Slow and heavy: a deep sway, and a ponderous lift as she gathers.
        wobble = Math.sin(time * .5) * .05
        rear = -.15 * charging
        break
      case 'spiderling':
        // A slow easy sway, and the wind-up key on its back turning steadily, as if it were running down.
        wobble = Math.sin(time * 1.1 + this.index * 3.1) * .08
        for (const key of this.fins) key.rotation.y += elapsed * 1.6
        break
      default:
        species satisfies never
    }
    this.body.rotateZ(bank * roll + wobble)
    this.body.rotateX(rear)
    this.stride += elapsed * tau * (rate + hurry * speed / 100) * walk
    this.legs.forEach((leg, place) => {
      const pair = place >> 1
      const raise = pair === 0 ? front : pair === 1 ? second : 0
      // Drawn in, the drift stills; splayed wide or raised, the leg spreads out instead. A raised leg splays.
      this.drift(leg, this.stride, place, MathUtils.clamp(clutch / .7, 0, 1), swing * walk, sweep + raise, Math.min(0, clutch) + .3 * raise)
    })
    const twitch = Math.max(0, Math.sin(time * 4.3 + this.index)) ** 6
    for (const jaw of this.jaws) jaw.rotation.z = (.08 + twitch * .15 + charging * .55) * jaw.scale.x
    this.breath += elapsed * tau * breath * (1 + 2 * charging)
    this.tail?.scale.setScalar(1 + heave * (.5 + .5 * Math.sin(this.breath)) + .05 * charging)
  }

  idle(time: number, eye: Vector3) {
    if (this.run) this.run.rest(time, this.position)
    else this.position.y = this.start.y + 1.45 * Math.sin(time * .83 + this.index)
    this.pose(time, eye)
  }

  /** Out on an attack run with its squad, including the moment it waits its turn to peel off. */
  get away() { return this.run !== undefined && !this.run.holding && !this.arriving && this.run.attacking }
  /** In formation and close to its slot, so it can be picked for a dive. */
  get settled() { return this.run !== undefined && this.run.holding && this.near }
  private near = false
  /** Its formation slot at `time`; only route-flying bugs have one. */
  home(time: number, out: Vector3) { return this.run ? this.run.rest(time, out) : out.copy(this.position) }
  /** Send it down an attack run; returns whether it went. */
  launch(path: CatmullRomCurve3, delay: number) { return this.run?.dive(path, delay) ?? false }

  get drillRadius() { return this.radius * .67 + 2.3 }
  get diving() { return this.run?.diving ?? false }
  get health() { return this.integrity }
  /** Health left, from 1 (unhurt) to 0. */
  get vigor() { return this.integrity / durability[this.species] }
  /** A boss: it does not lose wings to hits, cannot be killed outright by a drill, and is solid to fly into. */
  get tough() { return standing[this.species] === 'boss' }
  /** Its formation slot number, for bugs that have one. */
  get slot() { return this.run?.slot ?? -1 }

  strike() {
    if (this.shielded) return false
    this.flash = 1
    this.integrity = Math.max(0, this.integrity - 1)
    this.shedDelay = 0
    return this.integrity === 0
  }

  shedding(delta: number) {
    if (this.health === durability[this.species]) return false
    this.shedDelay -= delta
    if (this.shedDelay > 0) return false
    this.shedDelay = this.health === 1 ? .045 : .095
    return true
  }

  inDrillPath(origin: Vector3, forward: Vector3, reach: number) {
    const offset = this.offset.subVectors(this.position, origin)
    if (offset.dot(forward) < 0 || offset.length() > reach + this.drillRadius) return false
    const relative = forward.clone().multiplyScalar(drillSpeed).sub(this.velocity)
    const time = MathUtils.clamp(offset.dot(relative) / relative.lengthSq(), 0, reach / drillSpeed)
    return offset.addScaledVector(relative, -time).length() < this.drillRadius
  }

  get stunned() { return this.stunLeft > 0 }

  /**
   * Knocks it senseless for `seconds`: whatever attack it was making is dropped, and it drifts without steering.
   * Bosses shrug it off, and a bug still warping in is not there to be hit.
   */
  stun(time: number, seconds: number) {
    if (this.tough || this.transit) return
    this.stunLeft = Math.max(this.stunLeft, seconds)
    this.run?.abort()
    this.heading = this.dash = null
    this.focus = 0
    if (this.leap) this.leap = { stage: 'perched', until: time + seconds }
  }

  advance(time: number, delta: number, pilot: Flight, obstacles: Obstacles) {
    const { position, velocity, offset } = this
    this.flash = Math.max(0, this.flash - delta * 8)
    this.stunLeft = Math.max(0, this.stunLeft - delta)
    if (this.transit) {
      const remaining = Math.max(0, this.transit.landing - time) / transitTime
      position.copy(this.start).addScaledVector(this.transit.offset, remaining ** 2)
      velocity.copy(this.transit.offset).multiplyScalar(-2 * remaining / transitTime)
      if (remaining > 0) return
      this.transit.trail.removeFromParent()
      this.transit = null
    }
    if (this.pinned) {
      velocity.setScalar(0)
      return
    }
    if (this.stunned) {
      velocity.multiplyScalar(Math.exp(-delta * 2))
      position.addScaledVector(velocity, delta)
      obstacles.repel(position, velocity, this.radius * .72)
      return
    }
    // `goal` is where this bug is trying to get to; null means it is committed to a straight line.
    let goal: Vector3 | null, pace: number
    if (this.station) {
      velocity.copy(this.station).sub(position).multiplyScalar(2.2).clampLength(0, this.stationPace)
      this.near = false
      goal = null
      pace = 0
    } else if (this.run) {
      goal = this.run.steer(time, position, velocity, delta, this.goal)
      pace = this.run.pace
      this.near = goal !== null && goal.distanceToSquared(position) < 900
    } else if (this.leap && leaps(this.species)) {
      // Sits dead still, crouches, springs in an arc to a new perch beside your path, and sits again.
      const rules = leaper[this.species]
      const before = this.leap
      const choosing = before.stage !== 'leaping' && time >= before.until
      const perch = choosing ? this.choosePerch(pilot, obstacles, rules) : null
      const state = this.leap = spring(before, { time, position, perch, stopped: this.bumped }, rules)
      if (state.stage === 'leaping') {
        if (before.stage !== 'leaping') this.hops++
        // Off the ground fast, settling into the landing.
        const flown = MathUtils.clamp((time - state.began) / (state.until - state.began), 0, 1)
        const eased = 1 - (1 - flown) ** 2
        this.goal.lerpVectors(state.from, state.to, eased).addScaledVector(upright, state.height * 4 * eased * (1 - eased))
        velocity.subVectors(this.goal, position).multiplyScalar(1 / delta)
      } else velocity.multiplyScalar(Math.exp(-delta * 10))
      goal = null
      pace = 0
    } else if (this.species === 'dragonfly') {
      // Dashes to a spot near where you are heading, hangs there dead still, then dashes again.
      if (time >= this.dartAt) {
        this.dartAt = time + dartEvery
        this.perch.randomDirection()
        this.perch.y *= .5
        this.perch.setLength(dartRange).add(pilot.position).addScaledVector(pilot.velocity, .7)
      }
      goal = this.perch
      pace = dartPace
      velocity.copy(goal).sub(position).multiplyScalar(1 / delta).clampLength(0, pace)
    } else if (hovers(this.species)) {
      const { range, sway, close, retreat, drift, turn } = hover[this.species]
      const phase = time * tau / phrase + (this.side < 0 ? Math.PI : 0)
      const radius = range + sway * Math.sin(phase)
      offset.subVectors(pilot.position, position)
      const distance = offset.length()
      const radial = MathUtils.clamp((distance - radius) * 1.45, -retreat, close)
      const lateral = this.velocityTarget.set(Math.sin(phase) * 36, Math.cos(phase) * 25, Math.cos(phase) * 32).multiplyScalar(drift)
      offset.normalize()
      lateral.addScaledVector(offset, -lateral.dot(offset))
      offset.multiplyScalar(radial).add(lateral)
      if (this.braced) velocity.multiplyScalar(Math.exp(-delta * 7))
      else velocity.lerp(offset, 1 - Math.exp(-delta * turn))
      // These hunt for a line of sight, so hiding behind the hull makes them come around it.
      goal = this.braced ? null : this.goal.copy(pilot.position)
      pace = hover[this.species].pace
      if (this.dash) {
        velocity.copy(this.dash)
        goal = null
      }
    } else {
      // A route-flying bug with no routine has nowhere to be; it holds still rather than guessing.
      velocity.setScalar(0)
      goal = null
      pace = 0
    }
    const contact = this.radius * .72
    if (goal) this.detour.steer(position, goal, velocity, pace, contact, obstacles, delta)
    position.addScaledVector(velocity, delta)
    this.bumped = obstacles.repel(position, velocity, contact) < contact
    if (this.bumped) this.run?.abort()
    const right = offset.subVectors(pilot.position, position)
    right.set(right.z, 0, -right.x).normalize()
    this.bank = MathUtils.damp(this.bank, MathUtils.clamp(-velocity.dot(right) * .008, -.83, .83), 6, delta)
    this.pitch = MathUtils.damp(this.pitch, MathUtils.clamp(-velocity.y * .003, -.29, .29), 5, delta)
  }

  /**
   * Where a leaper would land if it sprang now: `range` from where you will be shortly, square off to one side
   * of the way you are heading, a little above or below. It alternates sides and takes the other one when the
   * first is walled off. Null when you are dead or both sides are blocked.
   */
  private choosePerch(pilot: Flight, obstacles: Obstacles, rules: typeof leaper[Leaper]) {
    if (!pilot.lives) return null
    const ahead = this.ahead.copy(pilot.position).addScaledVector(pilot.velocity, rules.lead)
    const heading = pilot.velocity.lengthSq() > 900 ? pilot.velocity : pilot.forward
    const across = this.across.crossVectors(heading, upright)
    if (across.lengthSq() < .01) across.set(1, 0, 0)
    across.normalize()
    const tilt = .35 * Math.sin(this.hops * 2.3 + this.index)
    const first = this.hops % 2 ? 1 : -1
    for (const hand of [first, -first]) {
      const out = new Vector3().copy(across).multiplyScalar(hand * Math.cos(tilt)).addScaledVector(upright, Math.sin(tilt))
      if (obstacles.distance(ahead, out, rules.range) >= rules.range - 2) return out.multiplyScalar(rules.range).add(ahead)
    }
    return null
  }

  dispose() {
    this.integrity = 0
    this.body.removeFromParent()
    this.charge.material.dispose()
  }
}

const usualOpening: readonly Species[] = ['wasp', 'wasp', 'moth', 'moth', 'wasp', 'wasp', 'beetle', 'beetle']

/**
 * The bugs already on station when a level starts. Route-flying ones begin in formation; the rest
 * hover off its far end.
 */
export function createSwarm(course: Course, flock: Flock, opening = usualOpening) {
  let spare = course.slots
  return opening.map((species, index) => {
    const side = index % 2 ? -1 : 1
    if (!flies(species)) return new Raider(species, index, course.slot(--spare, 0, new Vector3()), side)
    const slot = flock.reserve()
    const routine = new Routine(course, slot, species, null, false)
    const raider = new Raider(species, index, routine.start(), side, routine)
    flock.seat(slot, raider)
    return raider
  })
}

export class Reinforcements {
  readonly total: number
  readonly waveCount: number
  private wing = 0
  private member = 0
  private next = 3.6
  private launched = 0
  private stopped = false
  /**
   * `crowd` is the most bugs alive at once. `endless` waves start over when they run out, for a boss
   * who keeps calling more until `stop` is called.
   */
  constructor(private openingSize: number, private wings: readonly (readonly Species[])[], private course: Course, private flock: Flock, private crowd = 16, private endless = false) {
    this.total = wings.reduce((sum, wing) => sum + wing.length, 0)
    this.waveCount = 1 + wings.length
  }
  get pending() { return this.stopped ? 0 : Math.max(0, this.total - this.launched) }
  get waveNumber() { return 1 + this.wing + Number(this.member > 0) }
  get exhausted() { return this.stopped || this.wing === this.wings.length }
  get pressure() { return this.wing / this.wings.length }
  /** No more arrivals, ever. */
  stop() { this.stopped = true }

  arrive(time: number, active: number) {
    const early = active === 0 || (active <= 2 && this.member === 0)
    if (this.exhausted || active >= this.crowd || (time < this.next && !early)) return
    const species = this.wings[this.wing][this.member]
    // Each wave shares one entry path and arrives a beat apart, so it flies in as a line. Waves alternate paths,
    // every other wave corkscrews along its path, and hornets always do.
    const track = this.course.entries[this.wing % this.course.entries.length]
    const index = this.openingSize + this.launched++
    const side = this.member % 2 ? -1 : 1
    let enemy: Raider
    if (flies(species)) {
      const slot = this.flock.reserve()
      const routine = new Routine(this.course, slot, species, track, species === 'hornet' || this.wing % 2 === 1)
      enemy = new Raider(species, index, routine.start(), side, routine)
      this.flock.seat(slot, enemy)
    } else enemy = new Raider(species, index, track.at(0, new Vector3()), side)
    // It streaks in from far off along the direction its path sets out in, so the streak runs straight into the line.
    // Where paths start out of sight inside the landmark, it just flies out.
    if (!this.course.hidden) enemy.beamIn(time, track.heading(new Vector3()).negate())
    this.member++
    if (this.member === this.wings[this.wing].length) {
      this.member = 0
      this.wing++
      this.next = time + 4.8 - this.pressure * 1.4
      if (this.endless && this.wing === this.wings.length) this.wing = 0
    } else this.next = time + .38
    return enemy
  }
}
