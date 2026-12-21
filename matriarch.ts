import * as THREE from 'three'
import type { Conductor, Kit, Part, Shock } from './boss'
import type { Flight } from './flight'
import { clockworkLeg, glow } from './models'
import { hauler } from './orbit'
import type { Raider } from './swarm'
import { followAim, hipRing, joints as jointKinds, legCount, legPose, legWindup, newPose, nextStrike, resetLimbs, ringTurn, segments, settles, state, type Pose, type Strike } from './limbs'

const { Vector3, Color } = THREE

/**
 * The clockwork matriarch: a huge spider sunk in her asteroid, eight long legs dancing to the music.
 * Her legs hurt to touch. You break them at the joints from the outside in, ankle, knee, then hip, and
 * only once every leg is off at the hip do her shutters open on the core, the one place she can be hurt.
 */

/** Hits each joint takes, hip, knee, ankle. Outer joints are easy to reach and weak; hips sit deep in her reach. */
const jointHealth = [12, 9, 7] as const
/** Score for breaking each joint, hip, knee, ankle, before the chain multiplier. */
const jointWorth = [1500, 600, 300] as const
/** How big the burst is when each joint breaks, hip, knee, ankle. */
const breakBurst = [170, 120, 85] as const
/** How long a joint takes to settle after it lights up as the next one to break, in seconds. */
const wakeTime = .8
/** Lifetime of a torn-off piece tumbling away before it bursts, in seconds: at least this, plus up to `debrisSpread`. */
const debrisLife = 1.5
const debrisSpread = .9
/** How hard a torn-off piece is flung out from her body, in m/s, on top of how fast it was already moving. */
const debrisFling = 110
/** Seconds between the sparks a tumbling piece trails. */
const debrisSparks = .05

/** A torn-off piece bursts this far short of a wall, so its long ends never poke through. */
const debrisMargin = 40
/** After a leg throws you, this long you cannot be hurt again, so the wall it throws you at cannot cost a second life. */
const knockGrace = .6
/** If a wall is this close the way a leg would throw you, you are thrown toward the middle of the chamber instead. */
const knockRoom = 90
/** The middle of the chamber, in the landmark's space: where a leg throws you when the wall is behind you. */
const chamberMiddle = [450, 0, 0] as const

/**
 * PARKING. A ship that stays within `parkRadius` of one spot for `parkAfter` seconds (sooner beside an orb:
 * an orb is a place to pass through at speed) is parked: every `parkRakeEvery` beats a rake is laid with its
 * crossing dead on the ship, and her spiderlings dive at it as fast as they can come round.
 */
const parkRadius = 110
const parkAfter = 2.5
const orbLinger = { radius: 170, after: 1.2 }
const parkRakeEvery = 2

/**
 * When a joint breaks, the dance may reposition what is left of the leg at once (a thigh alone jabs along its
 * own line). The drawn leg, which is also the solid one, swings into its new pose over this many seconds instead.
 */
const reposeTime = .5

/** The ship's own radius, for touching legs. */
const shipRadius = 2.3
/** A leg that touches you throws you clear at least this fast, in m/s, away from it. */
const knock = 150
/** After drilling off a leg, this long before the same can happen again, in seconds, so one touch is one bounce. */
const legGuard = .35
/** The most sub-steps a fast leg is checked in, between two frames, so it cannot pass through the ship unseen. */
const sweepSteps = 10

/**
 * Her one attack with bullets: the RAKE. The spiderlings riding her lead leg (the next to strike) all fire at
 * once, so their bolts land together on the very beat that leg's strike lands, as straight rows through where
 * you will be, the first row lying along the line the leg strikes down. A faint line shows each row for the whole wind-up and the firing
 * spiderlings light up just before they fire; slip off the line, or break for an orb.
 * `every` is beats between rakes, `rows` how many rows cross at your position, `half` bolts each side of the
 * crossing, `tell` the fewest beats from the faint line to landing. By act, then once her core is bare.
 */
const rakes = {
  0: { every: 4, rows: 1, half: 7, tell: 2 },
  1: { every: 4, rows: 2, half: 7, tell: 2 },
  2: { every: 3, rows: 2, half: 8, tell: 2 },
  bare: { every: 3, rows: 3, half: 8, tell: 2 },
} as const
/** The first rake is called this many beats in: barely time to see her. */
const openingGrace = 2
/**
 * How hard her spiderlings press in on you and how often they dive, 0 to 1, rising with the joints broken.
 * They press only part way, so the dance still mostly rides her legs; dives come every 4.6 s at the start, 3.6 s at the end.
 */
const pressFrom = .2, pressTo = .55
const divesFrom = .6, divesTo = 1
/** The act rises as this many joints of the 24 are broken. */
const actAt = [8, 16] as const
/** How far apart bolts land along a row. A ship needs 11 between two, so a row is a wall unless you are exact. */
const rakeStep = 18
/** How far ahead of you a rake is laid: this share of where you will be when it lands if you hold course. */
const rakeLead = .5
/** If no leg strikes within this many beats of the soonest a rake could land, it lands on its own beat instead. */
const rakeWait = 6
/** The fewest spiderlings in formation that can make a rake, and the most that join one. */
const rakeCrew = 4
const rakeCrewMost = 10
/** How fast her spiderlings' bolts fly (the same as every bug's), to time each so a whole rake lands at once. */
const boltSpeed = 205
/** How long before its first bolt a spiderling lights up, in seconds. */
const warning = .45
/** Seconds after landing that a rake's bolts carry on before they snap; by then they are well past you. */
const rakeAfter = 1
/** Seconds the faint line takes to fade once its rake has landed. */
const ghostFade = .4

/** When her last hip breaks: this many beats of stillness, then her shutters grind open over this many. */
const hushBeats = 1
const grindBeats = 2
/** How far each shutter swings open, in radians around its hinge. */
const shutterSwing = 1.83

/** Her death: blasts ripple across her face, one this often, this many, then the last and biggest. */
const deathEvery = .13
const deathBlasts = 9
const deathFinal = 1.35
const deathFinalBurst = 560

const turn = Math.PI * 2
/** How hard something swells on each beat: 1 on the beat, fading before the next. */
const pulse = (beat: number) => Math.exp(-5 * (beat - Math.floor(beat)))
const ease = (x: number) => x * x * (3 - 2 * x)

/** Where the fight against her stands. It only moves forward, through `advance`. */
type Fight =
  /** Legs on, shutters shut: her body takes nothing. */
  | { stage: 'armoured' }
  /** The last hip just broke: a beat where nothing fires. */
  | { stage: 'hushed', until: number }
  /** Her shutters are grinding open. */
  | { stage: 'opening', from: number, until: number }
  /** Her core is bare and takes damage until she falls. */
  | { stage: 'bare' }

function advance(fight: Fight, time: number, hipsLeft: number, beatLength: number): Fight {
  switch (fight.stage) {
    case 'armoured':
      return hipsLeft ? fight : { stage: 'hushed', until: time + hushBeats * beatLength }
    case 'hushed':
      return time < fight.until ? fight : { stage: 'opening', from: time, until: time + grindBeats * beatLength }
    case 'opening':
      return time < fight.until ? fight : { stage: 'bare' }
    case 'bare':
      return fight
  }
}

/** Her death, once it starts. */
type Death =
  | { stage: 'alive' }
  | { stage: 'dying', from: number, blasts: number }
  | { stage: 'done' }

/** One bolt of a rake. Each point of a row is fired by one spiderling, timed to land with all the others. */
type Thread =
  | { stage: 'waiting', drone: Raider }
  | { stage: 'flying', bolt: THREE.Object3D }
  /** Its spiderling died, a slam tore it out, or it snapped after landing. */
  | { stage: 'gone' }

type Rake = {
  called: number
  lands: number
  points: THREE.Vector3[]
  threads: Thread[]
  /** Pairs of point indices joined by the faint line. */
  strands: [number, number][]
  ghost: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
}

/** A torn-off piece of leg, tumbling away trailing sparks until it bursts. */
type Debris = { body: THREE.Object3D, velocity: THREE.Vector3, axis: THREE.Vector3, spin: number, life: number, spark: number }

const rakeLine = new THREE.LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
/** A joint's core, full of fight, and nearly broken. */
const coreFull = new Color(0xffb347), coreWeak = new Color(0xc0140a), white = new Color(0xffffff)
/** A sealed joint's core: barely lit. */
const sealedColor = new Color(0x2a1c18)
/** The heat that builds on a leg about to strike. */
const heatColor = new Color(0xff3a10)

/** One leg at one moment, as its three joints and tip in order. */
const points = (pose: Pose) => [pose.hip, pose.knee, pose.ankle, pose.tip] as const

/** The tinted parts of a cloned core: its luminous mesh and its glow. */
type Core = { mesh: THREE.MeshBasicMaterial, glow: THREE.SpriteMaterial, sprite: THREE.Sprite, size: number }
function takeCore(model: THREE.Object3D): Core | null {
  const core = model.getObjectByName('core')
  if (!core) return null
  let mesh: THREE.MeshBasicMaterial | null = null, sprite: THREE.Sprite | null = null
  core.traverse(part => {
    if (part instanceof THREE.Sprite) {
      part.material = part.material.clone()
      sprite = part
    } else if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshBasicMaterial) {
      part.material = mesh = part.material.clone()
    }
  })
  if (!mesh || !sprite) return null
  const glowSprite: THREE.Sprite = sprite
  return { mesh, glow: glowSprite.material, sprite: glowSprite, size: glowSprite.scale.x }
}

/**
 * Where a joint stands, read from how many segments its leg has left, so a leg always has exactly one live
 * joint: its outermost. The ones further in are sealed until it breaks.
 */
type JointStage = 'live' | 'sealed' | 'gone'
const stageOf = (leg: number, place: number): JointStage => {
  const outermost = state.attached[leg] - 1
  return place === outermost ? 'live' : place < outermost ? 'sealed' : 'gone'
}

class Joint implements Part {
  readonly position = new Vector3()
  readonly radius: number
  readonly worth: number
  readonly max: number
  private left: number
  flash = 0
  /** 1 the moment it becomes the live joint, settling to 0. */
  wake = 0
  readonly core: Core | null

  constructor(readonly leg: number, readonly place: 0 | 1 | 2, readonly model: THREE.Object3D, private react: (joint: Joint, at: THREE.Vector3, damage: number) => void) {
    this.radius = jointKinds[place].radius
    this.worth = jointWorth[place]
    this.max = this.left = jointHealth[place]
    this.core = takeCore(model)
  }

  get health() { return this.left }
  get stage() { return stageOf(this.leg, this.place) }
  /** Sealed behind the joint further out: hits clink off it. */
  get armoured() { return this.stage === 'sealed' }

  strike(damage: number, at: THREE.Vector3) {
    if (this.stage !== 'live' || !this.left) return false
    this.left = Math.max(0, this.left - damage)
    this.flash = 1
    this.react(this, at, damage)
    return this.left === 0
  }

}

type Leg = {
  /** Where it is this frame and last frame, in the world. */
  pose: Pose
  before: Pose
  /** Which way is out from her body at its hip, in the world: the leg's segments keep their tops this way. */
  out: THREE.Vector3
  segments: THREE.Object3D[]
  joints: Joint[]
  heat: THREE.MeshLambertMaterial
  tell: THREE.Sprite
  /** How far the drawn leg still is from the dance's pose after a break, and how much of that is left, 1 to 0. */
  offset: Pose
  repose: number
}

export class Matriarch implements Conductor {
  private fight: Fight = { stage: 'armoured' }
  private death: Death = { stage: 'alive' }
  private legs: Leg[] = []
  private live: Joint[] = []
  private rakes: Rake[] = []
  private rakesCalled = 0
  private debris: Debris[] = []
  private lastBeat = -1
  private lastTime: number | null = null
  private legGuardUntil = 0
  /** The act the fight has earned, and the beat it takes over: the next seam in the dance, so no leg jolts. */
  private earned: 0 | 1 | 2 = 0
  private actAt: number | null = null
  private shipBefore: THREE.Vector3 | null = null
  /** Where the ship has been hanging about, and since when (see PARKING). */
  private parkedAt: THREE.Vector3 | null = null
  private parkedSince = 0
  private parked = false
  private lastRakeBeat = -Infinity
  /** The geared ring her hips ride, and the fixed part of its placing: it lies in its own XY plane, axis along +Z. */
  private carrier: THREE.Object3D
  private carrierFrame: THREE.Matrix4
  private spin = new THREE.Matrix4()
  private fromWorld = hauler.clone().invert()
  private ship = new Vector3()
  private beat = 0
  private fresh = newPose()
  private center: THREE.Vector3
  private facing = new THREE.Quaternion()
  private shutters: THREE.Object3D[]
  private core: Core | null
  private local = newPose()
  private scratch = new Vector3()
  private aim = new Vector3()
  private near = new Vector3()
  private grip = new Vector3()
  private gripBefore = new Vector3()
  private push = new Vector3()

  /** Her core's full health, for the boss bar. */
  private coreMax: number

  constructor(readonly raider: Raider, private kit: Kit) {
    resetLimbs()
    this.coreMax = raider.health
    this.center = new Vector3(...kit.anchor).applyMatrix4(hauler)
    // Sunk in her socket and facing straight out of the rock, whatever you do.
    raider.pinned = true
    raider.shielded = true
    raider.station = null
    raider.position.copy(this.center)
    raider.heading = new Vector3(1, 0, 0).transformDirection(hauler)
    this.shutters = raider.body.children.filter(part => part.name === 'shutter')
    this.core = takeCore(raider.body)
    const metal = clockworkLeg.thigh.getObjectByProperty('type', 'Mesh') as THREE.Mesh | undefined
    const base = metal?.material instanceof THREE.MeshLambertMaterial ? metal.material : new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    const kinds = [clockworkLeg.thigh, clockworkLeg.shin, clockworkLeg.foot]
    for (let leg = 0; leg < legCount; leg++) {
      const heat = base.clone()
      const parts = kinds.map(kind => {
        const part = kind.clone()
        part.traverse(mesh => { if (mesh instanceof THREE.Mesh && mesh.material instanceof THREE.MeshLambertMaterial) mesh.material = heat })
        kit.group.add(part)
        return part
      })
      const joints = jointKinds.map(({ radius }, place) => {
        const model = clockworkLeg.joint.clone()
        model.scale.setScalar(radius / .96)
        kit.group.add(model)
        return new Joint(leg, place as 0 | 1 | 2, model, (joint, at, damage) => this.struck(joint, at, damage))
      })
      const pose = this.worldPose(leg, 0, newPose())
      this.legs.push({ pose, before: this.copyPose(pose, newPose()), out: new Vector3(), segments: parts, joints, heat, tell: glow(kit.group, 0xff4a18, 1, [0, 0, 0], 0), offset: newPose(), repose: 0 })
    }
    // The carrier's own axes become the landmark's Y, Z and X, so its yokes, which it draws at the hips' rest
    // angles in its XY plane, sit under the hips; then it only has to turn about its axis with the ring.
    this.carrier = clockworkLeg.carrier.clone()
    this.carrier.matrixAutoUpdate = false
    this.carrierFrame = hauler.clone()
      .multiply(new THREE.Matrix4().makeTranslation(hipRing.x, 0, 0))
      .multiply(new THREE.Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0)))
    kit.group.add(this.carrier)
    this.refresh()
    this.draw(0, 0)
  }

  get parts(): readonly Part[] { return this.live }

  /** The bar is every hit she has left, legs first, then her core, so it drains at the pace you land hits. */
  get vigor() {
    let left = this.raider.health, whole = this.coreMax
    for (const leg of this.legs) for (const joint of leg.joints) {
      whole += joint.max
      left += joint.health
    }
    return left / whole
  }

  /** How far through her legs you are, 0 to 1. */
  private get broken() {
    return this.legs.reduce((sum, leg) => sum + leg.joints.filter(joint => !joint.health).length, 0) / (legCount * jointKinds.length)
  }
  get press() { return this.fight.stage === 'armoured' ? pressFrom + (pressTo - pressFrom) * this.broken : pressTo }
  get dives() { return this.fight.stage === 'armoured' ? divesFrom + (divesTo - divesFrom) * this.broken : divesTo }
  /** You have parked: her spiderlings dive at you now, not when their turn comes. */
  get hunting() { return this.parked }

  private get hipsLeft() { return state.attached.filter(attached => attached > 0).length }

  private worldPose(leg: number, beat: number, out: Pose) {
    legPose(leg, beat, this.local)
    for (const key of ['hip', 'knee', 'ankle', 'tip'] as const) out[key].copy(this.local[key]).applyMatrix4(hauler)
    return out
  }

  private copyPose(from: Pose, to: Pose) {
    for (const key of ['hip', 'knee', 'ankle', 'tip'] as const) to[key].copy(from[key])
    return to
  }

  /** The joints still on her legs: the live ones to break, and the sealed ones a shot clinks off. */
  private refresh() {
    this.live = []
    for (const leg of this.legs) for (const joint of leg.joints) if (joint.stage !== 'gone') this.live.push(joint)
    const broken = this.broken * legCount * jointKinds.length
    this.earned = this.fight.stage !== 'armoured' || broken >= actAt[1] ? 2 : broken >= actAt[0] ? 1 : 0
  }

  private escalate(beat: number) {
    if (this.earned === state.act) {
      this.actAt = null
      return
    }
    this.actAt ??= settles(beat)
    if (beat < this.actAt) return
    state.act = this.earned
    this.actAt = null
    this.kit.sound.play('roar')
  }

  update(time: number, beat: number, enemies: readonly Raider[], pilot: Flight) {
    this.beat = beat
    const delta = this.lastTime === null ? 0 : Math.min(.1, time - this.lastTime)
    this.lastTime = time
    this.facing.copy(pilot.camera.quaternion)
    const next = advance(this.fight, time, this.hipsLeft, this.kit.beatLength)
    if (next.stage !== this.fight.stage) this.enter(next)
    this.fight = next
    this.raider.shielded = next.stage !== 'bare'
    this.escalate(beat)
    // Her hunting legs strike toward where you are, eased so they pass through where you were a moment ago.
    followAim(pilot.lives > 0 ? this.ship.copy(pilot.position).applyMatrix4(this.fromWorld) : null, delta)
    this.park(time, pilot)
    const whole = Math.floor(beat)
    if (whole !== this.lastBeat) {
      this.lastBeat = whole
      const rake = this.rake
      const due = whole % (rake?.every ?? 1) === 0 || (this.parked && whole - this.lastRakeBeat >= parkRakeEvery)
      if (rake && due && !this.raider.arriving && pilot.lives > 0 && whole >= openingGrace) this.callRake(time, beat, whole, enemies, pilot)
    }
    for (const enemy of enemies) if (enemy.species === 'spiderling') enemy.focus = 0
    this.draw(beat, delta)
    this.carrier.matrix.multiplyMatrices(this.carrierFrame, this.spin.makeRotationZ(ringTurn(beat)))
    if (pilot.lives > 0) this.touch(pilot, delta)
    this.shipBefore = (this.shipBefore ?? new Vector3()).copy(pilot.position)
    this.flyRakes(time, beat)
    this.tumble(delta)
    this.shine(time, beat, delta)
  }

  /** Whether you have stayed near one spot too long (see PARKING). */
  private park(time: number, pilot: Flight) {
    if (!this.parkedAt || pilot.position.distanceTo(this.parkedAt) > parkRadius) {
      this.parkedAt = (this.parkedAt ?? new Vector3()).copy(pilot.position)
      this.parkedSince = time
    }
    const byOrb = this.kit.obstacles.relays.some(({ center }) => center.distanceTo(pilot.position) < orbLinger.radius)
    this.parked = pilot.lives > 0 && time - this.parkedSince > (byOrb ? orbLinger.after : parkAfter)
  }

  /** What she throws right now, or nothing while her shutters open. */
  private get rake() {
    switch (this.fight.stage) {
      case 'armoured': return rakes[state.act]
      case 'bare': return rakes.bare
      default: return null
    }
  }

  private enter(fight: Fight) {
    const { sound, barrage, effects } = this.kit
    if (fight.stage === 'hushed') {
      // A beat of stillness: everything she has in the air comes apart, and nothing new comes.
      for (const at of barrage.clear(this.center, Infinity)) effects.spray(at, 3, .5)
      for (const rake of this.rakes) this.dropRake(rake)
      this.rakes = []
    } else if (fight.stage === 'opening') sound.play('bank')
    else if (fight.stage === 'bare') {
      sound.play('roar')
      effects.burst(this.coreAt(this.scratch), this.facing, 140)
    }
    this.refresh()
  }

  private coreAt(out: THREE.Vector3) {
    const core = this.raider.body.getObjectByName('core')
    if (!core) return out.copy(this.center)
    core.updateWorldMatrix(true, false)
    return core.getWorldPosition(out)
  }

  /** Places every leg where the dance has it at `beat`, and shows how close each is to striking. */
  private draw(beat: number, delta: number) {
    this.legs.forEach((leg, index) => {
      this.copyPose(leg.pose, leg.before)
      this.worldPose(index, beat, leg.pose)
      // Still swinging into a new pose after a break: carry what is left of the old one, fading out.
      if (leg.repose > 0) {
        leg.repose = Math.max(0, leg.repose - delta / reposeTime)
        const left = ease(leg.repose)
        for (const key of ['knee', 'ankle', 'tip'] as const) leg.pose[key].addScaledVector(leg.offset[key], left)
      }
      if (!delta) this.copyPose(leg.pose, leg.before)
      // Out from her axis at the hip, which turns with the ring: the segments keep their tops this way.
      leg.out.set(0, this.local.hip.y, this.local.hip.z).normalize().transformDirection(hauler)
      const attached = state.attached[index]
      const at = points(leg.pose)
      leg.segments.forEach((part, place) => {
        if (place >= attached) return
        part.position.copy(at[place])
        part.up.copy(leg.out)
        part.lookAt(at[place + 1])
        part.scale.z = at[place].distanceTo(at[place + 1]) / segments[place].length
      })
      for (const joint of leg.joints) {
        if (joint.place >= attached) continue
        joint.position.copy(at[joint.place])
        joint.model.position.copy(joint.position)
        joint.model.quaternion.copy(leg.segments[joint.place].quaternion)
      }
      // The threat: as a leg's outer half comes round through where you are, heat floods it and its end blazes.
      const windup = attached ? THREE.MathUtils.clamp(legWindup(index, beat), 0, 1) : 0
      const heat = windup * windup
      leg.heat.emissive.copy(heatColor).multiplyScalar(heat * .9)
      leg.tell.position.copy(at[attached])
      leg.tell.material.opacity = Math.min(1, heat * 1.3)
      leg.tell.scale.setScalar((40 + 170 * heat) * (1 + (windup > .85 ? .15 * Math.sin(beat * 60) : 0)))
    })
  }

  /**
   * The legs are solid. Touching one costs a life (the usual immunity after a hit still applies) and throws you
   * clear; drilling into one bounces you off it unhurt. Each segment is checked as a capsule swept from where it
   * was last frame, against where you were, so a fast leg cannot pass through you between frames.
   */
  private touch(pilot: Flight, delta: number) {
    const from = this.shipBefore ?? pilot.position
    for (let index = 0; index < legCount; index++) {
      const leg = this.legs[index]
      const now = points(leg.pose), then = points(leg.before)
      for (let place = 0; place < state.attached[index]; place++) {
        // The segment, then the joint at its root, which is a ball and thicker than the segment.
        if (this.sweep(pilot, from, now[place], now[place + 1], then[place], then[place + 1], segments[place].girth + shipRadius, delta)) return
        if (this.sweep(pilot, from, now[place], now[place], then[place], then[place], jointKinds[place].radius + shipRadius, delta)) return
      }
    }
  }

  /** Whether the capsule from `a` to `b` (from `a0` to `b0` last frame) touched the ship on the way, and if so, throws the ship off it. */
  private sweep(pilot: Flight, from: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, a0: THREE.Vector3, b0: THREE.Vector3, reach: number, delta: number) {
    const moved = Math.max(a.distanceTo(a0), b.distanceTo(b0), pilot.position.distanceTo(from))
    const steps = Math.min(sweepSteps, Math.max(1, Math.ceil(moved / (reach * .8))))
    for (let step = 1; step <= steps; step++) {
      const share = step / steps
      const start = this.grip.lerpVectors(a0, a, share)
      const end = this.gripBefore.lerpVectors(b0, b, share)
      const ship = this.aim.lerpVectors(from, pilot.position, share)
      this.closest(start, end, ship, this.near)
      if (ship.distanceTo(this.near) >= reach) continue
      this.shove(pilot, a, b, a0, b0, delta, reach)
      return true
    }
    return false
  }

  /** The nearest point to `point` on the segment from `a` to `b`, written to `out`. Returns how far along it is, 0 to 1. */
  private closest(a: THREE.Vector3, b: THREE.Vector3, point: THREE.Vector3, out: THREE.Vector3) {
    const length = this.push.subVectors(b, a).lengthSq()
    const along = length > 0 ? THREE.MathUtils.clamp(this.scratch.subVectors(point, a).dot(this.push) / length, 0, 1) : 0
    out.copy(a).addScaledVector(this.push, along)
    return along
  }

  private shove(pilot: Flight, a: THREE.Vector3, b: THREE.Vector3, a0: THREE.Vector3, b0: THREE.Vector3, delta: number, girth: number) {
    const along = this.closest(a, b, pilot.position, this.near)
    const was = this.gripBefore.lerpVectors(a0, b0, along)
    const legVelocity = this.grip.subVectors(this.near, was).multiplyScalar(delta > 0 ? 1 / delta : 0)
    const normal = this.aim.subVectors(pilot.position, this.near)
    // Still clear of it means it swept right through you: you go the way it was swinging.
    if (normal.length() >= girth || normal.lengthSq() < 1e-6) normal.copy(legVelocity.lengthSq() > 1e-6 ? legVelocity : this.push.subVectors(this.near, this.center))
    normal.normalize()
    pilot.position.copy(this.near).addScaledVector(normal, girth + .5)
    // Never thrown straight into a wall: toward the middle of the chamber instead, and a moment's grace either way.
    if (this.kit.obstacles.distance(pilot.position, normal, knockRoom) < knockRoom) {
      normal.add(this.push.set(...chamberMiddle).applyMatrix4(hauler).sub(pilot.position).normalize().multiplyScalar(2)).normalize()
    }
    if (pilot.drilling) {
      if (this.lastTime! >= this.legGuardUntil && pilot.velocity.dot(normal) < 0) {
        this.legGuardUntil = this.lastTime! + legGuard
        pilot.ricochet(normal.clone())
        this.kit.effects.spray(pilot.position, 18, .8)
      }
      return
    }
    pilot.damage()
    pilot.immune = Math.max(pilot.immune, knockGrace)
    pilot.glance(normal.clone())
    const away = pilot.velocity.dot(normal) - legVelocity.dot(normal)
    if (away < knock) pilot.velocity.addScaledVector(normal, knock - away)
    this.kit.effects.spray(this.near, 10, .7)
  }

  /** A joint took a hit: it flashes and spits sparks, and if that broke it, everything beyond it on the leg tears off. */
  private struck(joint: Joint, at: THREE.Vector3, damage: number) {
    const { effects, sound } = this.kit
    if (joint.health) {
      effects.spray(at, Math.min(30, 8 + 6 * damage), .65)
      sound.play('hit')
      return
    }
    const leg = this.legs[joint.leg]
    const attached = state.attached[joint.leg]
    effects.burst(joint.position, this.facing, breakBurst[joint.place])
    effects.spray(joint.position, 60, 1.3)
    sound.play('kill')
    sound.play(joint.place === 0 ? 'slam' : 'heavy')
    joint.model.removeFromParent()
    // Everything beyond the break comes away: the segments from it outward and the joints on them.
    // Only the outermost joint is ever live, so all that comes away is the segment beyond it.
    for (let place = joint.place; place < attached; place++) this.throwAway(leg.segments[place], leg, place)
    state.attached[joint.leg] = joint.place
    // The dance may put what is left somewhere else at once; the drawn leg swings there instead.
    this.worldPose(joint.leg, this.beat, this.fresh)
    for (const key of ['knee', 'ankle', 'tip'] as const) leg.offset[key].subVectors(leg.pose[key], this.fresh[key])
    leg.repose = 1
    if (!joint.place) leg.tell.visible = false
    else {
      // The next joint in lights up with a flourish: that is where to go next.
      const next = leg.joints[joint.place - 1]
      next.wake = 1
      effects.burst(next.position, this.facing, 55)
      effects.spray(next.position, 24, .8)
      sound.play('repair')
    }
    this.refresh()
  }

  /** Sends one piece of a leg tumbling off into space. Segments spin about their middle, not their end. */
  private throwAway(piece: THREE.Object3D, leg: Leg, place: number) {
    const now = points(leg.pose), then = points(leg.before)
    const middle = new Vector3().lerpVectors(now[place], now[place + 1], .5)
    const was = new Vector3().lerpVectors(then[place], then[place + 1], .5)
    const pivot = new THREE.Group()
    pivot.position.copy(middle)
    this.kit.group.add(pivot)
    pivot.attach(piece)
    const swing = middle.clone().sub(was).multiplyScalar(60).clampLength(0, 260)
    const velocity = middle.clone().sub(this.center).setLength(debrisFling + Math.random() * 60).add(swing).add(new Vector3().randomDirection().multiplyScalar(40))
    this.debris.push({ body: pivot, velocity, axis: new Vector3().randomDirection(), spin: 1.5 + Math.random() * 3, life: debrisLife + Math.random() * debrisSpread, spark: 0 })
  }

  private tumble(delta: number) {
    const { effects, sound, obstacles } = this.kit
    this.debris = this.debris.filter(piece => {
      piece.life -= delta
      // A piece about to reach a wall bursts against it there and then.
      const step = piece.velocity.length() * delta
      if (step > 0 && obstacles.distance(piece.body.position, this.scratch.copy(piece.velocity).normalize(), step + debrisMargin) < step + debrisMargin) piece.life = 0
      else piece.body.position.addScaledVector(piece.velocity, delta)
      piece.velocity.multiplyScalar(Math.exp(-.35 * delta))
      piece.body.rotateOnAxis(piece.axis, piece.spin * delta)
      if ((piece.spark -= delta) <= 0) {
        piece.spark = debrisSparks
        effects.spray(piece.body.position, 2, .45)
      }
      if (piece.life > 0) return true
      effects.spray(piece.body.position, 30, 1.1)
      effects.burst(piece.body.position, this.facing, 55)
      sound.play('kill')
      piece.body.removeFromParent()
      return false
    })
  }

  /** Joints dim and redden as they weaken and flash on every hit; her core smoulders behind her shutters, then blazes. */
  private shine(time: number, beat: number, delta: number) {
    for (const leg of this.legs) for (const joint of leg.joints) {
      if (!joint.core || joint.stage === 'gone') continue
      joint.flash = Math.max(0, joint.flash - delta * 7)
      joint.wake = Math.max(0, joint.wake - delta / wakeTime)
      const { mesh, glow: halo, sprite, size } = joint.core
      if (joint.stage === 'sealed') {
        // Dark and cold: nothing to shoot here yet.
        mesh.color.copy(sealedColor)
        halo.opacity = 0
        sprite.scale.setScalar(size)
        joint.model.scale.setScalar(jointKinds[joint.place].radius / .96)
        continue
      }
      // Live: bright and throbbing on the beat, reddening and guttering as it weakens.
      const strength = joint.health / joint.max
      const failing = strength < .34 ? .7 + .3 * Math.sin(time * 31 + joint.leg) : 1
      mesh.color.lerpColors(coreWeak, coreFull, strength).multiplyScalar((.55 + .45 * strength) * failing).lerp(white, Math.max(joint.flash, joint.wake))
      halo.color.copy(mesh.color)
      halo.opacity = Math.min(1, .6 + .4 * strength * failing)
      sprite.scale.setScalar(size * (1.3 + .35 * pulse(beat) + .5 * joint.flash + 3 * joint.wake))
      joint.model.scale.setScalar(jointKinds[joint.place].radius / .96 * (1 + .12 * joint.flash + .25 * joint.wake))
    }
    const open = this.fight.stage === 'bare' ? 1 : this.fight.stage === 'opening' ? ease((time - this.fight.from) / (this.fight.until - this.fight.from)) : 0
    const grinding = this.fight.stage === 'opening' ? .03 * Math.sin(time * 70) : 0
    for (const shutter of this.shutters) shutter.rotation.y = Math.sign(shutter.position.x) * (shutterSwing * open + grinding)
    if (!this.core) return
    const { mesh, glow: halo, sprite, size } = this.core
    const hurt = 1 - this.raider.vigor
    const flash = this.raider.flash
    const blaze = .3 + .7 * open
    mesh.color.copy(coreFull).multiplyScalar(blaze * (1 + .25 * pulse(beat) * open)).lerp(white, flash)
    halo.color.copy(mesh.color)
    halo.opacity = Math.min(1, .25 + .75 * open)
    // Bare, it throbs on the beat, and stutters as she nears death.
    const stutter = open && hurt > .6 ? .2 * Math.sin(time * 40) : 0
    sprite.scale.setScalar(size * (1 + open * (1.2 + .5 * pulse(beat) + stutter) + .4 * flash))
  }

  /**
   * Calls a rake: rows through where you will be, lying the way her lead leg points, fired by the spiderlings
   * nearest that leg. It lands on a beat at least `tell` beats away, later if the furthest spiderling needs longer.
   */
  private callRake(time: number, beat: number, whole: number, enemies: readonly Raider[], pilot: Flight) {
    const rake = this.rake!
    const { beatLength } = this.kit
    const crew = enemies.filter(enemy => enemy.species === 'spiderling' && enemy.settled && !enemy.arriving)
    if (crew.length < rakeCrew) return
    // The soonest the furthest of them could land a bolt on you, give or take a row's length.
    let flight = 0
    for (const drone of crew) flight = Math.max(flight, (drone.position.distanceTo(pilot.position) + rakeStep * rake.half) / boltSpeed)
    const earliest = Math.max(whole + rake.tell, beat + (flight + warning) / beatLength)
    // The lead leg is the one whose strike lands soonest after that: the rake lands with it.
    let lead: { leg: number, strike: Strike } | null = null
    for (let leg = 0; leg < legCount; leg++) {
      if (!state.attached[leg]) continue
      const strike = nextStrike(leg, earliest)
      if (!strike || strike.lands > earliest + rakeWait) continue
      if (!lead || strike.lands < lead.strike.lands) lead = { leg, strike }
    }
    let landBeat = lead ? lead.strike.lands : Math.ceil(earliest)
    // Laid where you will be if you hold course; dead on you if you have parked.
    const center = pilot.position.clone().addScaledVector(pilot.velocity, this.parked ? 0 : rakeLead * (landBeat - beat) * beatLength)
    this.lastRakeBeat = whole
    const facing = new Vector3().subVectors(center, this.center).normalize()
    const along = new Vector3()
    if (lead) {
      const { leg, strike } = lead
      along.subVectors(strike.to, strike.from).transformDirection(hauler)
      // The spiderlings riding that leg, nearest first.
      crew.sort((a, b) => this.fromLeg(a.position, leg) - this.fromLeg(b.position, leg))
    } else {
      along.set(0, 1, 0).applyAxisAngle(new Vector3(1, 0, 0), this.rakesCalled * turn / 7).transformDirection(hauler)
      crew.sort((a, b) => a.position.distanceToSquared(center) - b.position.distanceToSquared(center))
    }
    along.addScaledVector(facing, -along.dot(facing))
    if (along.lengthSq() < 1e-4) along.crossVectors(facing, THREE.Object3D.DEFAULT_UP)
    along.normalize()
    const riders = crew.slice(0, rakeCrewMost)
    const marks: THREE.Vector3[] = [center]
    const strands: [number, number][] = []
    for (let row = 0; row < rake.rows; row++) {
      const line = along.clone().applyAxisAngle(facing, row * Math.PI / rake.rows)
      for (const side of [-1, 1]) {
        let previous = 0
        for (let step = 1; step <= rake.half; step++) {
          marks.push(center.clone().addScaledVector(line, side * step * rakeStep))
          strands.push([previous, marks.length - 1])
          previous = marks.length - 1
        }
      }
    }
    // Each spiderling fires one unbroken stretch of rows, the nearest to the leg first.
    const share = Math.ceil(marks.length / riders.length)
    const threads: Thread[] = marks.map((_, index) => ({ stage: 'waiting', drone: riders[Math.floor(index / share)] }))
    let longest = 0
    marks.forEach((point, index) => {
      const thread = threads[index]
      if (thread.stage === 'waiting') longest = Math.max(longest, point.distanceTo(thread.drone.position) / boltSpeed)
    })
    // A rake never lands before its furthest bolt can, whatever the leg is doing.
    if (beat + (longest + warning) / beatLength > landBeat) landBeat = Math.ceil(beat + (longest + warning) / beatLength)
    const geometry = new THREE.BufferGeometry().setFromPoints(marks)
    const ghost = new THREE.LineSegments(geometry, rakeLine.clone())
    ghost.frustumCulled = false
    this.kit.group.add(ghost)
    const called: Rake = { called: time, lands: time + (landBeat - beat) * beatLength, points: marks, threads, strands, ghost }
    this.rewire(called)
    this.rakes.push(called)
    this.rakesCalled++
    this.kit.sound.play('lock')
  }

  /** How far `point` is from leg `leg` as it stands now. */
  private fromLeg(point: THREE.Vector3, leg: number) {
    const at = points(this.legs[leg].pose)
    let nearest = Infinity
    for (let place = 0; place < Math.max(1, state.attached[leg]); place++) {
      this.closest(at[place], at[place + 1], point, this.near)
      nearest = Math.min(nearest, this.near.distanceToSquared(point))
    }
    return nearest
  }

  /** Redraws the faint line with only the stretches whose both ends will still land. */
  private rewire(rake: Rake) {
    const index: number[] = []
    for (const [from, to] of rake.strands) {
      if (rake.threads[from].stage !== 'gone' && rake.threads[to].stage !== 'gone') index.push(from, to)
    }
    rake.ghost.geometry.setIndex(index)
  }

  private dropRake(rake: Rake) {
    rake.ghost.removeFromParent()
    rake.ghost.geometry.dispose()
    rake.ghost.material.dispose()
  }

  private flyRakes(time: number, beat: number) {
    const { barrage, obstacles, sound, effects, beatLength } = this.kit
    let fired = false
    this.rakes = this.rakes.filter(rake => {
      let torn = false
      rake.threads.forEach((thread, index) => {
        if (thread.stage !== 'waiting') return
        const { drone } = thread
        // A dead or stunned spiderling's stretch never comes.
        if (!drone.health || drone.stunned) {
          rake.threads[index] = { stage: 'gone' }
          torn = true
          return
        }
        const fireAt = rake.lands - rake.points[index].distanceTo(drone.position) / boltSpeed
        if (time >= fireAt && !drone.arriving) {
          rake.threads[index] = { stage: 'flying', bolt: barrage.shoot(drone, rake.points[index], obstacles) }
          fired = true
        } else if (fireAt - time < warning) drone.focus = Math.max(drone.focus, 1 - Math.max(0, fireAt - time) / warning)
      })
      if (torn) this.rewire(rake)
      // The faint line firms up as the rake nears, throbbing on the beat, and flashes as it lands.
      const { material } = rake.ghost
      if (time < rake.lands) {
        const ripe = (time - rake.called) / (rake.lands - rake.called)
        const last = rake.lands - time < beatLength ? .25 * Math.sin(time * 40) : 0
        material.opacity = Math.min(1, .12 + .45 * ripe * ripe + .15 * pulse(beat) * ripe + last)
        return true
      }
      material.opacity = .9 * Math.max(0, 1 - (time - rake.lands) / ghostFade)
      if (time < rake.lands + rakeAfter) return true
      // Well past you now: the rows snap.
      const snapping = new Set<THREE.Object3D>()
      for (const thread of rake.threads) if (thread.stage === 'flying') snapping.add(thread.bolt)
      for (const at of barrage.erase(snapping)) effects.spray(at, 2, .35)
      this.dropRake(rake)
      return false
    })
    if (fired) sound.play('volley')
  }

  /** Her spiderlings' bolts are shot down by the fight itself; she has nothing else to burst. */
  shootDown() { return null }

  /** A slam tears out every point of a rake due to land, or flying, within its clearing radius. Her joints are rattled by the fight itself. */
  shock({ center, clear }: Shock) {
    const { barrage, effects } = this.kit
    for (const rake of this.rakes) {
      const erasing = new Set<THREE.Object3D>()
      let torn = false
      rake.threads.forEach((thread, index) => {
        if (thread.stage === 'gone') return
        const inside = rake.points[index].distanceTo(center) <= clear || (thread.stage === 'flying' && thread.bolt.position.distanceTo(center) <= clear)
        if (!inside) return
        if (thread.stage === 'flying') erasing.add(thread.bolt)
        rake.threads[index] = { stage: 'gone' }
        torn = true
      })
      for (const at of barrage.erase(erasing)) effects.spray(at, 3, .6)
      if (torn) this.rewire(rake)
    }
  }

  /** She has fallen: her body stays in its socket for the blasts that finish her. */
  fall() {
    for (const rake of this.rakes) this.dropRake(rake)
    this.rakes = []
    // The fight has already taken her out of the swarm; her body goes back up for its last moments.
    this.kit.group.add(this.raider.body)
    this.death = { stage: 'dying', from: this.lastTime ?? 0, blasts: 0 }
  }

  /** Blasts ripple across her face and her core swells white, then she goes in one burst bigger than anything before. */
  aftermath(time: number, pilot: Flight) {
    const delta = this.lastTime === null ? 0 : Math.min(.1, Math.max(0, time - this.lastTime))
    this.lastTime = time
    this.facing.copy(pilot.camera.quaternion)
    this.tumble(delta)
    const { death } = this
    if (death.stage !== 'dying') {
      if (this.debris.length) return true
      this.dispose()
      return false
    }
    const { effects, sound } = this.kit
    const since = time - death.from
    const body = this.raider.body
    const final = since >= deathFinal
    if (!final) {
      // She shudders harder and her core swells toward white.
      body.position.copy(this.center).add(this.scratch.randomDirection().multiplyScalar(8 * since / deathFinal))
      if (this.core) {
        this.core.mesh.color.copy(coreFull).lerp(white, since / deathFinal)
        this.core.sprite.scale.setScalar(this.core.size * (2.5 + 4 * since / deathFinal))
      }
      while (death.blasts < deathBlasts && since >= .1 + death.blasts * deathEvery) {
        const angle = death.blasts * 2.4
        const at = new Vector3(110, 150 * Math.cos(angle) * (.4 + .6 * Math.random()), 150 * Math.sin(angle) * (.4 + .6 * Math.random())).applyMatrix4(hauler)
        effects.burst(at, this.facing, 70 + 12 * death.blasts)
        effects.spray(at, 30, 1.2)
        if (death.blasts % 2 === 0) sound.play('kill')
        death.blasts++
      }
      return true
    }
    // The last and biggest: no hitch, all light and sound.
    const at = this.coreAt(new Vector3())
    effects.burst(at, this.facing, deathFinalBurst)
    effects.burst(at, this.facing, deathFinalBurst * .45)
    effects.spray(at, 140, 2.4)
    sound.play('slam')
    sound.play('roar')
    pilot.impact(2.4)
    for (const shutter of [...this.shutters]) {
      const pivot = new THREE.Group()
      shutter.getWorldPosition(pivot.position)
      this.kit.group.add(pivot)
      pivot.attach(shutter)
      const velocity = pivot.position.clone().sub(this.center).setLength(260).add(new Vector3(1, 0, 0).transformDirection(hauler).multiplyScalar(140))
      this.debris.push({ body: pivot, velocity, axis: new Vector3().randomDirection(), spin: 5, life: 1.6, spark: 0 })
    }
    // The carrier comes off its race and tumbles out into the chamber.
    this.carrier.matrix.decompose(this.carrier.position, this.carrier.quaternion, this.carrier.scale)
    this.carrier.matrixAutoUpdate = true
    this.debris.push({ body: this.carrier, velocity: new Vector3(1, 0, 0).transformDirection(hauler).multiplyScalar(90), axis: new Vector3().randomDirection(), spin: .8, life: 2.2, spark: 0 })
    body.removeFromParent()
    this.death = { stage: 'done' }
    return true
  }

  dispose() {
    for (const rake of this.rakes) this.dropRake(rake)
    this.rakes = []
    for (const piece of this.debris) piece.body.removeFromParent()
    this.debris = []
    for (const leg of this.legs) {
      for (const part of leg.segments) part.removeFromParent()
      for (const joint of leg.joints) joint.model.removeFromParent()
      leg.tell.removeFromParent()
      leg.tell.material.dispose()
      leg.heat.dispose()
    }
    this.live = []
    this.carrier.removeFromParent()
    this.raider.body.removeFromParent()
    this.raider.station = null
    resetLimbs()
  }
}
