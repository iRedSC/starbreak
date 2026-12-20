import { MathUtils, Quaternion, Vector3 } from 'three'
import { flyEmitter, glow, lanternEmitter, swarm, warpTrail, weaverEmitter } from './models'
import type { Kind } from './lives'
import { Detour } from './detour'
import { hauler, type Obstacles } from './orbit'
import { drillSpeed, type Flight } from './flight'

export type Species = keyof typeof swarm
const size: Record<Species, number> = { wasp: 3.15, moth: 3.38, beetle: 3.8, fly: 5.4, weaver: 4.6, mantis: 4.3, lantern: 5 }
const durability: Record<Species, Integrity> = { wasp: 1, moth: 2, beetle: 3, fly: 5, weaver: 4, mantis: 3, lantern: 5 }
/** Body radius in model units, before scaling. */
const girth: Record<Species, number> = { wasp: 5.1, moth: 5.1, beetle: 4.2, fly: 4.6, weaver: 4.3, mantis: 4.2, lantern: 4.4 }
/** Bugs that steal your ship with a tractor beam instead of shooting it, and the upgrade their rescued ship gives. */
export const captorKind: Partial<Record<Species, Kind>> = { fly: 'A', weaver: 'B', lantern: 'C' }
/** Where a captor's attack leaves its body, in model space. */
const emitters: Partial<Record<Species, [number, number, number]>> = { fly: flyEmitter, weaver: weaverEmitter, lantern: lanternEmitter }
type Integrity = 0 | 1 | 2 | 3 | 4 | 5
/** Bugs that hold a distance from you instead of flying a route. `range` is that distance; speeds are in m/s. */
const hover = {
  beetle: { range: 184, sway: 18, close: 95, retreat: 52, drift: 1, turn: 2.4, pace: 95 },
  fly: { range: 235, sway: 20, close: 46, retreat: 30, drift: .45, turn: 1.4, pace: 46 },
  weaver: { range: 215, sway: 22, close: 60, retreat: 40, drift: .7, turn: 1.8, pace: 60 },
  mantis: { range: 150, sway: 30, close: 90, retreat: 55, drift: 1.6, turn: 2.6, pace: 90 },
  lantern: { range: 205, sway: 34, close: 55, retreat: 36, drift: .9, turn: 1.6, pace: 55 },
} as const
type Hoverer = keyof typeof hover
export const hovers = (species: Species): species is Hoverer => species in hover
const transitTime = .94
type Transit = { trail: typeof warpTrail, axis: Quaternion, offset: Vector3, landing: number }
const tau = Math.PI * 2
const phrase = 8.4
/**
 * Everything below is laid out in the freighter's own space: +X is the hangar side facing the
 * spawn, +Y is up out of the spine, the bow is toward -Z. The hull spans about ±67 X, -37..57 Y, ±210 Z.
 */
const haulerTurn = new Quaternion().setFromRotationMatrix(hauler)
const onHauler = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(hauler)

/** Opening formation perched in a line above the spine, silhouetted against the sky. */
const formation: [Species, number, number, number, -1 | 1][] = [
  ['wasp', 34, 128, -60, 1], ['beetle', 40, 112, 95, 1],
  ['moth', 14, 148, -150, -1], ['wasp', 34, 138, 25, -1],
  ['moth', 14, 152, 150, 1], ['beetle', 44, 108, -155, -1],
]

/**
 * One lap around the hull: a low pass along the near (hangar) face, up around the bow,
 * back over the top of the spine, and down around the stern. Never hides behind the ship.
 */
function hullLap(angle: number, out: Vector3) {
  return out.set(49 + 69 * Math.cos(angle), 47.5 - 57.5 * Math.cos(angle), -265 * Math.sin(angle))
}
const lapAhead = new Vector3(), lapOut = new Vector3()

function formationOffset(time: number, species: 'wasp' | 'moth', side: number, out: Vector3) {
  const beat = time * tau / phrase
  const wasp = species === 'wasp'
  const progress = MathUtils.smoothstep(time % phrase, wasp ? .28 : 1.36, wasp ? 5.86 : 7.46)
  const angle = tau * progress
  const open = 1 - Math.cos(angle)
  const lift = Math.sin(angle)
  const swing = Math.sin(beat * 2)
  out.set(19 * swing, 6 * Math.sin(beat * 4), 5 * swing)
  out.x += (wasp ? 33 : 30) * open + side * ((wasp ? 26 : 9) * Math.sin(angle * 2) - 30 * open)
  out.y += side * (wasp ? 32 : 39) * lift - (wasp ? 19 : 27) * open
  out.z += (wasp ? 14 : 19) * open + side * 23 * lift
  // Authored as (lateral, vertical, toward-viewer); on the hull that is (toward-viewer, vertical, along-spine).
  return out.set(out.z, out.y, out.x).applyQuaternion(haulerTurn)
}

class StationRun {
  private clock = 0
  private nextDive = 4.2
  private pass: { heading: Vector3, remaining: number } | null = null

  constructor(private phase: number, private direction: number, private path: 'patrol' | 'dive' | 'glide') {}

  get diving() { return this.pass !== null }
  get pace() { return this.path === 'glide' ? 118 : 154 }

  /** Break off a dive, for example after clipping the hull. */
  abort() {
    if (!this.pass) return
    this.pass = null
    this.nextDive = this.clock + 3.85
  }

  private route(out: Vector3) {
    const glide = this.path === 'glide'
    const duration = glide ? 4.85 : 3.7
    const curling = MathUtils.clamp(this.clock - .48, 0, duration)
    const curl = tau * curling / duration
    const sweep = (this.clock - curling * .88) * (glide ? .74 : .46)
    const arc = glide ? .51 * Math.sin(sweep) : sweep * (this.path === 'patrol' ? .72 : 1)
    const angle = this.phase + this.direction * (arc + .23 * Math.sin(curl))
    hullLap(angle, out)
    const ahead = hullLap(angle + .01 * this.direction, lapAhead).sub(out).normalize()
    const outward = lapOut.set(out.x, out.y - 15, 0).normalize()
    // Entry loop-the-loop, rolling outward away from the hull so it never clips the ship.
    const loop = 34
    out.addScaledVector(ahead, loop * Math.sin(curl)).addScaledVector(outward, loop * (1 - Math.cos(curl)))
    const swell = 9 * Math.sin(angle * 3) + (glide ? 26 * Math.sin(2 * sweep) + 16 * (1 - Math.cos(sweep)) : 0)
    return out.addScaledVector(outward, swell).applyMatrix4(hauler)
  }

  start() { return this.route(new Vector3()) }

  /** Sets `velocity`, and returns the point it is flying to, or null while committed to a dive. */
  steer(position: Vector3, pilot: Flight, velocity: Vector3, obstacles: Obstacles, delta: number, goal: Vector3) {
    this.clock += delta
    if (this.path === 'dive' && !this.pass && this.clock > this.nextDive) {
      const approach = pilot.position.clone().sub(position)
      const range = approach.length()
      const behind = range > 95 && range < 710 && approach.dot(pilot.forward) < -range * .32
      if (behind && obstacles.distance(position, goal.copy(approach).normalize(), range) >= range - 2) {
        approach.addScaledVector(pilot.velocity, Math.min(1.1, range / 170))
        this.pass = { remaining: (approach.length() + 75) / 170, heading: approach.setLength(170) }
      }
    }
    if (this.pass) {
      velocity.copy(this.pass.heading)
      this.pass.remaining -= delta
      if (this.pass.remaining <= 0) this.abort()
      return null
    }
    velocity.copy(this.route(goal)).sub(position).multiplyScalar(1 / delta).clampLength(0, this.pace)
    return goal
  }
}

export class Raider {
  readonly body
  readonly position
  private readonly start
  readonly radius
  readonly fins
  private readonly jaws
  private readonly velocity = new Vector3()
  private readonly offset = new Vector3()
  private readonly velocityTarget = new Vector3()
  private readonly charge
  private readonly scale
  private integrity: Integrity
  private readonly detour = new Detour()
  private readonly goal = new Vector3()
  /** How committed an attack that isn't a shot is, 0 to 1. Set from outside, for example by a tractor beam. */
  focus = 0
  /** A committed straight-line charge, set from outside (a mantis lunge). While set, it overrides all steering. */
  dash: Vector3 | null = null
  /** Whether it ran into something solid on its last move. */
  bumped = false
  private shedDelay = 0
  private transit: Transit | null = null
  private braced = false
  private bank = 0
  private pitch = 0
  flash = 0
  readyAt: number

  constructor(readonly species: Species, private index: number, start: Vector3, private side: -1 | 1, private run?: StationRun) {
    this.body = swarm[species].clone()
    this.integrity = durability[species]
    this.fins = this.body.children.filter(part => part.name === 'fin')
    this.jaws = this.body.children.filter(part => part.name === 'jaw')
    this.charge = glow(this.body, 0xff7624, 12, [0, -.63, 3.94], 0)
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
  }

  get arriving() { return this.transit !== null }

  /** World position its attack leaves from: a captor's emitter, or its center. */
  emitter(out: Vector3) {
    const point = emitters[this.species]
    if (!point) return out.copy(this.position)
    this.body.updateWorldMatrix(true, false)
    return this.body.localToWorld(out.set(...point))
  }

  pose(time: number, eye: Vector3, charging = 0) {
    charging = Math.max(charging, this.focus)
    this.body.lookAt(eye)
    const bank = this.bank * (1 - .5 * charging)
    this.body.rotateX(this.pitch)
    if (this.species === 'wasp') {
      this.body.rotateZ(bank + Math.sin(time * 4.5 + this.index) * .09)
      const beat = Math.sin(time * 32 + this.index)
      for (const fin of this.fins) {
        fin.rotation.z = beat * .18 * fin.scale.x
        fin.rotation.y = (this.diving ? 1.04 : .29 + beat * .53) * fin.scale.x
      }
      const twitch = Math.max(0, Math.sin(time * 5 + this.index)) ** 6
      for (const jaw of this.jaws) jaw.rotation.z = (.09 + twitch * .24 + charging * .6 + (this.diving ? .45 : 0)) * jaw.scale.x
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
      this.fins.forEach((fin, leg) => fin.rotation.z = (Math.sin(time * 2.3 + this.index + leg * .8) * .15 + charging * .45) * fin.scale.x)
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
    this.body.scale.setScalar(this.scale * (1 + this.flash * .12))
    if (this.transit) {
      const { trail, axis, landing } = this.transit
      const remaining = landing - time
      const strength = MathUtils.smoothstep(remaining, 0, .28) * MathUtils.smoothstep(transitTime - remaining, 0, .12)
      trail.quaternion.copy(this.body.quaternion).invert().multiply(axis)
      trail.scale.set(strength, strength, strength * remaining / transitTime).divideScalar(this.body.scale.x)
    }
    this.charge.material.opacity = Math.max(this.flash, charging, this.diving ? .7 : 0)
  }

  idle(time: number, eye: Vector3) {
    this.position.y = this.start.y + 1.45 * Math.sin(time * .83 + this.index)
    this.pose(time, eye)
  }

  get drillRadius() { return this.radius * .67 + 2.3 }
  get diving() { return this.run?.diving ?? false }
  get health() { return this.integrity }

  strike() {
    this.flash = 1
    this.integrity = ([0, 0, 1, 2, 3, 4] as const)[this.integrity]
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

  advance(time: number, delta: number, pilot: Flight, obstacles: Obstacles) {
    const { position, velocity, offset } = this
    this.flash = Math.max(0, this.flash - delta * 8)
    if (this.transit) {
      const remaining = Math.max(0, this.transit.landing - time) / transitTime
      position.copy(this.start).addScaledVector(this.transit.offset, remaining ** 2)
      velocity.copy(this.transit.offset).multiplyScalar(-2 * remaining / transitTime)
      if (remaining > 0) return
      this.transit.trail.removeFromParent()
      this.transit = null
    }
    // `goal` is where this bug is trying to get to; null means it is committed to a straight line.
    let goal: Vector3 | null, pace: number
    if (this.run) {
      goal = this.run.steer(position, pilot, velocity, obstacles, delta, this.goal)
      pace = this.run.pace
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
      pace = this.species === 'wasp' ? 164 : 110
      formationOffset(time, this.species, this.side, offset)
      goal = this.goal.copy(offset).add(this.start)
      velocity.copy(goal).sub(position).multiplyScalar(1 / delta).clampLength(0, pace)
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

  dispose() {
    this.integrity = 0
    this.body.removeFromParent()
    this.charge.material.dispose()
  }
}

export function createSwarm() {
  const enemies = formation.map(([species, x, y, z, side], index) => new Raider(species, index, onHauler(x, y, z), side))
  for (const phase of [3.34, 3.55]) {
    const run = new StationRun(phase, 1, 'patrol')
    enemies.push(new Raider('wasp', enemies.length, run.start(), 1, run))
  }
  return enemies
}

export class Reinforcements {
  readonly total: number
  readonly waveCount: number
  private wing = 0
  private member = 0
  private next = 3.6
  private launched = 0
  constructor(private openingSize: number, private wings: readonly (readonly Species[])[]) {
    this.total = wings.reduce((sum, wing) => sum + wing.length, 0)
    this.waveCount = 1 + wings.length
  }
  get pending() { return this.total - this.launched }
  get waveNumber() { return 1 + this.wing + Number(this.member > 0) }
  get exhausted() { return this.wing === this.wings.length }
  get pressure() { return this.wing / this.wings.length }

  arrive(time: number, active: number) {
    const early = active === 0 || (active <= 2 && this.member === 0)
    if (this.exhausted || active >= 16 || (time < this.next && !early)) return
    const direction = this.wing % 2 ? -1 : 1
    const species = this.wings[this.wing][this.member]
    // Wasps lap the whole hull; moths sweep back and forth along the near face, one half each.
    const glide = species !== 'wasp'
    const run = new StationRun(glide ? direction * .45 : direction > 0 ? 2.61 : 4.28, direction, glide ? 'glide' : 'dive')
    const enemy = new Raider(species, this.openingSize + this.launched++, run.start(), this.member % 2 ? -1 : 1, hovers(species) ? undefined : run)
    // Streak in past whichever end of the freighter is nearer, rising away from it, so nothing arrives through the hull.
    const spread = (this.member % 3 - 1) * .19
    enemy.beamIn(time, new Vector3(.2 + spread * .5, .3 + spread, -direction).normalize().applyQuaternion(haulerTurn))
    this.member++
    if (this.member === this.wings[this.wing].length) {
      this.member = 0
      this.wing++
      this.next = time + 4.8 - this.pressure * 1.4
    } else this.next = time + .38
    return enemy
  }
}
