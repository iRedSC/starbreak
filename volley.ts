import * as THREE from 'three'
import { glow } from './models'
import type { Flight } from './flight'
import type { Obstacles } from './orbit'
import { firesBolts, type Raider, type Species } from './swarm'
import type { Sound } from './sound'

const { Vector3, Mesh, MeshBasicMaterial } = THREE
const UP = new Vector3(0, 1, 0)
const tau = Math.PI * 2

const plasma = new Mesh(new THREE.IcosahedronGeometry(1.65, 1), new MeshBasicMaterial({ color: 0xfff5b0 }))
plasma.add(new Mesh(new THREE.IcosahedronGeometry(2.32, 1), new MeshBasicMaterial({ color: 0xff230b, side: THREE.BackSide })))
const tail = new Mesh(new THREE.ConeGeometry(2.15, 14, 8), new MeshBasicMaterial({ color: 0xff4019, transparent: true, opacity: .72, depthWrite: false, blending: THREE.AdditiveBlending }))
tail.position.z = -7
tail.rotation.x = -Math.PI / 2
plasma.add(tail)
glow(plasma, 0xff2008, 17, [0, 0, 1.9])
glow(plasma, 0xffad22, 6, [0, 0, 2.3])

type Bolt = { mesh: THREE.Mesh, velocity: THREE.Vector3, remaining: number }
const windup = .48
const speed = 205
const impactRadius = 5.5
/** Half the gap between a hornet's two shots. Wide enough to sit between them, narrow enough that a small sidestep is hit. */
const bracket = 13
/** Distance between the three shots of a dragonfly's stream. */
const streamGap = 30
/** The spitter's ring: this many bolts, framing where you will be this far out, around one more aimed dead at it. The ring shows the safe space. */
const ringBolts = 8
const ringRadius = 28
/** The jumper's fan: five bolts, this far apart where they reach you (wider the further off it is). */
const fanBolts = 5
const fanGap = 16
const fanShare = .1
/** The widow's thread: seven bolts leaving this many seconds apart, each landing this much further along the cut. */
const threadBolts = 7
const threadGap = .07
const threadStep = 9
/** The tarantula's pinwheel: three arms of four bolts. The eye around you is this wide; each bolt out along an arm is this much further out, turned this much further round, and leaves this much later. */
const pinArms = 3
const pinLength = 4
const pinEye = 12
const pinStep = 9
const pinTwist = .5
const pinGap = .08

function leadTime(offset: THREE.Vector3, velocity: THREE.Vector3, speed: number) {
  const closing = speed * speed - velocity.lengthSq()
  const radial = offset.dot(velocity)
  const distanceSquared = offset.lengthSq()
  const root = radial * radial + closing * distanceSquared
  if (root <= 0) return 0
  const approach = Math.sqrt(root) - radial
  return approach > 0 ? Math.min(3.5, distanceSquared / approach) : 0
}

const memoryRate = 5

function leadTurn(offset: THREE.Vector3, previous: THREE.Vector3, velocity: THREE.Vector3, speed: number) {
  const axis = new Vector3().crossVectors(previous, velocity)
  const rate = Math.min(2.4, axis.length() * memoryRate / Math.max(400, previous.lengthSq()))
  if (rate < .16 || previous.dot(velocity) < 0) return null
  const inward = axis.normalize().cross(velocity)
  const aim = offset.clone()
  for (let step = 0; step < 4; step++) {
    const angle = rate * Math.min(2.6, aim.length() / speed)
    aim.copy(offset).addScaledVector(velocity, Math.sin(angle) / rate).addScaledVector(inward, (1 - Math.cos(angle)) / rate)
  }
  return aim
}

/** One bolt of a pattern: where it starts relative to the bug's mouth, where it is aimed relative to that start, and how many seconds after the first it leaves. */
type Shot = { from: THREE.Vector3, aim: THREE.Vector3, delay: number }
/** What a pattern is built from, at the moment it fires. */
type Sight = {
  /** From the bug's mouth to you, now. */
  direction: THREE.Vector3
  /** Level and square to `direction`. Not a unit vector: as long as `direction` is, less when you are above or below. */
  side: THREE.Vector3
  pilot: Flight
  /** Your velocity, smoothed over the last moments, so a beetle can tell you are turning. */
  recent: THREE.Vector3
}
/** A bolt that leaves after the rest of its pattern, at a point fixed when the pattern fired. */
type Pending = { enemy: Raider, at: number, from: THREE.Vector3, target: THREE.Vector3 }

const shot = (from: THREE.Vector3, aim: THREE.Vector3, delay = 0): Shot => ({ from, aim, delay })
const centre = () => new Vector3()

/** Where you will be when a bolt fired now reaches you, if you hold your course, relative to the bug. */
function ahead(direction: THREE.Vector3, velocity: THREE.Vector3) {
  return direction.clone().addScaledVector(velocity, leadTime(direction, velocity, speed))
}

/** Two unit directions square to `line` and to each other: level (`across`) and upward (`over`). */
function frame(line: THREE.Vector3) {
  const across = new Vector3().crossVectors(line, UP)
  if (across.lengthSq() < .01) across.set(1, 0, 0)
  across.normalize()
  return { across, over: new Vector3().crossVectors(across, line).normalize() }
}

/** The way you are sliding across `line`, as a unit direction; level and square to it when you are nearly still along it. */
function sliding(line: THREE.Vector3, velocity: THREE.Vector3) {
  const unit = line.clone().normalize()
  const slide = velocity.clone().addScaledVector(unit, -velocity.dot(unit))
  return slide.lengthSq() > 400 ? slide.normalize() : frame(line).across
}

/**
 * Every bug fires the same bolt at the same speed; what differs is how many and where. Every species is
 * listed, so a new one cannot be forgotten; those that never fire bolts (captors, bosses, drones) are given one.
 */
const patterns: Record<Species, (sight: Sight) => Shot[]> = {
  /** One, straight at you. */
  wasp: single,
  /** One, at where you will be, allowing for a turn. */
  beetle: ({ direction, pilot, recent }) => {
    const turn = leadTurn(direction, recent, pilot.velocity, speed)
    if (turn) direction.copy(turn)
    else direction.addScaledVector(pilot.velocity, leadTime(direction, pilot.velocity, speed))
    return [shot(centre(), direction)]
  },
  /** Three in a flat fan. */
  moth: ({ direction, side }) => {
    side.setLength(Math.max(14, direction.length() * .15))
    return [shot(centre(), direction), shot(centre(), direction.clone().add(side)), shot(centre(), direction.clone().sub(side))]
  },
  /** Two side by side, parallel, so the gap stays the same all the way. The answer: hold still; a small sidestep is hit. */
  hornet: ({ direction, side }) => {
    side.setLength(bracket)
    return [shot(side.clone(), direction), shot(side.clone().negate(), direction.clone())]
  },
  /** Three in a row, one after another, at where you are. The answer: keep moving. */
  dragonfly: ({ direction }) => {
    const back = direction.clone().setLength(-streamGap)
    return Array.from({ length: 3 }, (_, place) => shot(back.clone().multiplyScalar(place), direction.clone()))
  },
  fly: single, weaver: single, mantis: single, lantern: single, queen: single, midge: single, matriarch: single, spiderling: single,
  /**
   * A ring of eight with one more down its middle, all leaving together, opening out around where you will
   * be. The answer: nudge off your line and stay inside the ring. Holding your course takes the middle bolt;
   * drifting out onto the rim risks a bolt there; a hard turn clears the lot.
   */
  spitter: ({ direction, pilot }) => {
    const target = ahead(direction, pilot.velocity)
    const { across, over } = frame(target)
    const spin = Math.random() * tau
    return [shot(centre(), target.clone()), ...Array.from({ length: ringBolts }, (_, place) => {
      const angle = spin + place * tau / ringBolts
      return shot(centre(), target.clone().addScaledVector(across, ringRadius * Math.cos(angle)).addScaledVector(over, ringRadius * Math.sin(angle)))
    })]
  },
  /**
   * A wide flat fan of five, centred on where you will be and laid along the way you are sliding (level, if
   * you are still). The answer: leave its flat; climb or dive (or, more generally, change direction). Holding
   * your course flies you into the middle bolt.
   */
  jumper: ({ direction, pilot }) => {
    const target = ahead(direction, pilot.velocity)
    const slide = sliding(target, pilot.velocity).multiplyScalar(Math.max(fanGap, target.length() * fanShare))
    return Array.from({ length: fanBolts }, (_, place) => shot(centre(), target.clone().addScaledVector(slide, place - (fanBolts - 1) / 2)))
  },
  /**
   * A thread: seven bolts leaving one after another, each aimed a little further along a straight cut
   * across your path, drawn from top to bottom through where you will be. The cut is fixed in space. The answer:
   * change speed. Climbing or diving runs you along the cut, so it only works if you clear its end.
   */
  widow: ({ direction, pilot }) => {
    const middle = (threadBolts - 1) / 2
    // Where you will be when the middle bolt, which leaves last but three, gets there.
    const later = direction.clone().addScaledVector(pilot.velocity, middle * threadGap)
    const target = ahead(later, pilot.velocity)
    const cut = new Vector3().crossVectors(sliding(target, pilot.velocity), target).normalize()
    if (cut.y < 0) cut.negate()
    return Array.from({ length: threadBolts }, (_, place) => shot(centre(), target.clone().addScaledVector(cut, threadStep * (middle - place)), place * threadGap))
  },
  /**
   * A pinwheel: three curved arms of four, spiralling out around where you are now, the inner bolts first.
   * The answer: freeze in its eye, or be long gone; a small drift puts you on an arm.
   */
  tarantula: ({ direction }) => {
    const { across, over } = frame(direction)
    const spin = Math.random() * tau
    const shots: Shot[] = []
    for (let arm = 0; arm < pinArms; arm++) for (let place = 0; place < pinLength; place++) {
      const angle = spin + arm * tau / pinArms + place * pinTwist
      const radius = pinEye + place * pinStep
      shots.push(shot(centre(), direction.clone().addScaledVector(across, radius * Math.cos(angle)).addScaledVector(over, radius * Math.sin(angle)), place * pinGap))
    }
    return shots
  },
}
function single({ direction }: Sight) { return [shot(centre(), direction)] }

export class Barrage {
  private bolts: Bolt[] = []
  private pending: Pending[] = []
  private charging = new Map<Raider, number>()
  private recentVelocity = new Vector3()
  private ready = .24

  constructor(private group: THREE.Group) {}

  /** Builds `enemy`'s pattern, aimed at you now. Bolts with no delay leave at once; the rest wait their turn. */
  private fire(time: number, enemy: Raider, pilot: Flight, obstacles: Obstacles) {
    const mouth = enemy.mouth(new Vector3())
    const direction = pilot.position.clone().sub(mouth)
    const side = new Vector3().crossVectors(direction, UP)
    if (side.lengthSq() < .01) side.set(1, 0, 0)
    for (const { from, aim, delay } of patterns[enemy.species]({ direction, side, pilot, recent: this.recentVelocity })) {
      // A late bolt keeps its target in space, so the pattern lands where it was aimed even if the bug drifts.
      if (delay > 0) this.pending.push({ enemy, at: time + delay, from, target: aim.add(from).add(mouth) })
      else this.launch(from.add(mouth), aim, obstacles)
    }
  }

  /** A bolt leaves `start` along `aim`, which it consumes. */
  private launch(start: THREE.Vector3, aim: THREE.Vector3, obstacles: Obstacles) {
    const reach = aim.length() + 120
    const remaining = obstacles.distance(start, aim.normalize(), reach)
    const mesh = plasma.clone()
    mesh.position.copy(start)
    mesh.lookAt(start.clone().add(aim))
    this.group.add(mesh)
    this.bolts.push({ mesh, velocity: aim.multiplyScalar(speed), remaining })
  }

  /** Lets go the bolts whose turn has come. A bug killed mid-pattern takes the rest of it with it. */
  private release(time: number, obstacles: Obstacles) {
    this.pending = this.pending.filter(({ enemy, at, from, target }) => {
      if (!enemy.health) return false
      if (time < at) return true
      const start = enemy.mouth(new Vector3()).add(from)
      this.launch(start, target.sub(start), obstacles)
      return false
    })
  }

  /** Fires one bolt from `enemy` at a point, with no wind-up: for attacks conducted from outside, like a boss's sweeps. */
  shoot(enemy: Raider, target: THREE.Vector3, obstacles: Obstacles) {
    const aim = target.clone().sub(enemy.position)
    const remaining = obstacles.distance(enemy.position, aim.normalize(), aim.length() + 900)
    const mesh = plasma.clone()
    mesh.position.copy(enemy.position)
    mesh.lookAt(target)
    this.group.add(mesh)
    this.bolts.push({ mesh, velocity: aim.multiplyScalar(speed), remaining })
    return mesh as THREE.Object3D
  }

  /** Erase these particular bolts, if they are still flying, and return where each one was. */
  erase(meshes: ReadonlySet<THREE.Object3D>) {
    const erased: THREE.Vector3[] = []
    this.bolts = this.bolts.filter(bolt => {
      if (!meshes.has(bolt.mesh)) return true
      this.group.remove(bolt.mesh)
      erased.push(bolt.mesh.position)
      return false
    })
    return erased
  }

  /** Erase every bolt within `radius` of `center` and return where each one was. */
  clear(center: THREE.Vector3, radius: number) {
    const erased: THREE.Vector3[] = []
    this.bolts = this.bolts.filter(bolt => {
      if (bolt.mesh.position.distanceTo(center) > radius) return true
      this.group.remove(bolt.mesh)
      erased.push(bolt.mesh.position)
      return false
    })
    return erased
  }

  private advance(delta: number, pilot: Flight) {
    let frontIncoming = false
    const offset = new Vector3()
    for (let index = this.bolts.length - 1; index >= 0; index--) {
      const bolt = this.bolts[index]
      const { mesh, velocity } = bolt
      mesh.position.addScaledVector(velocity, delta)
      bolt.remaining -= velocity.length() * delta
      offset.subVectors(mesh.position, pilot.position)
      const distance = offset.length()
      if (bolt.remaining <= 0 || distance < impactRadius) {
        if (bolt.remaining > 0) pilot.damage()
        this.group.remove(mesh)
        this.bolts.splice(index, 1)
        continue
      }
      const closing = offset.dot(velocity) < 0
      if (closing && offset.dot(pilot.forward) > 0) frontIncoming = true
      if (!closing && distance < 11 && pilot.velocity.length() > 20 && pilot.lives > 0) pilot.graze()
      mesh.visible = mesh.position.distanceToSquared(pilot.camera.position) > 49
    }
    return frontIncoming
  }

  update(time: number, delta: number, enemies: Raider[], pilot: Flight, obstacles: Obstacles, sound: Sound, pressure = 0) {
    this.recentVelocity.lerp(pilot.velocity, 1 - Math.exp(-delta * memoryRate))
    let frontIncoming = this.advance(delta, pilot)
    this.release(time, obstacles)
    const offset = new Vector3()
    const eligible = (enemy: Raider) => {
      // Captors use beams, and a boss conducts her own fire and her drones'.
      if (!firesBolts(enemy.species)) return false
      offset.subVectors(enemy.position, pilot.position)
      if (frontIncoming && offset.dot(pilot.forward) <= 0) return false
      const distance = offset.length()
      return distance > 42 && distance < 720 && obstacles.distance(pilot.position, offset.normalize(), distance) >= distance - 2
    }
    for (const [enemy, launch] of this.charging) {
      if (!enemy.health || !eligible(enemy)) this.charging.delete(enemy)
      else if (time >= launch) {
        if (offset.dot(pilot.forward) > 0) frontIncoming = true
        this.fire(time, enemy, pilot, obstacles)
        sound.play('volley')
        enemy.readyAt = time + 1.24 - pressure * .34
        this.charging.delete(enemy)
      }
    }
    // Bugs that pick their own moment wind up so the shot leaves exactly then: a jumper glows as it comes down and fires as it lands.
    for (const enemy of enemies) {
      const { cue } = enemy
      if (cue.by !== 'self' || cue.at === null || time < cue.at - windup) continue
      if (this.charging.has(enemy) || enemy.readyAt > time || !eligible(enemy)) continue
      this.charging.set(enemy, cue.at)
    }
    if (time >= this.ready) {
      let shooter: Raider | undefined
      let priority = Infinity
      for (const enemy of enemies) {
        if (enemy.cue.by === 'self' || this.charging.has(enemy) || enemy.readyAt > time || !eligible(enemy)) continue
        const rank = enemy.readyAt + (offset.dot(pilot.forward) > 0 ? 0 : 1000) - (enemy.diving ? .7 : 0)
        if (rank < priority) {
          priority = rank
          shooter = enemy
        }
      }
      if (shooter) {
        this.charging.set(shooter, time + windup)
        this.ready = time + .43 - pressure * .16
      }
    }
    for (const enemy of enemies) {
      const launch = this.charging.get(enemy)
      const fraction = launch === undefined ? 0 : 1 - (launch - time) / windup
      enemy.pose(time, pilot.position, THREE.MathUtils.clamp(fraction, 0, 1))
    }
  }
}
