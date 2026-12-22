import {
  AdditiveBlending, BufferGeometry, Euler, Float32BufferAttribute, Line, LineBasicMaterial,
  Group, IcosahedronGeometry, MathUtils, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Scene, Sprite, Vector3,
} from 'three'
import { fighter } from './models'
import { apply, canRepair, fresh, slots, upgradeOf, type Kind, type LifeEvent, type LifeState } from './lives'
import { upgradeKit, type Upgrade } from './upgrades'
import { arena, Obstacles, stationBearing } from './orbit'
import { Sound } from './sound'
import { Rebounds } from './rebounds'
import { view } from './view'

const { clamp, damp } = MathUtils
/** Boost speed, and the fastest the ship goes without drilling or slamming, before a level's `pace`. */
const maxSpeed = 165
/** Top speed under forward thrust alone, before a level's `pace`. */
const forwardCruise = 135
/** Top speed backing up under thrust, and sideways or up and down. */
const reverseCruise = 110
const strafeCruise = 66
/** How many times harder the engines push when you thrust forward than when you strafe. */
const forwardPush = 1.6
export const drillSpeed = 220
const drillDuration = .62
const slamSpeed = 280
const slamThrow = .55
/** How fast surplus speed from a drill or slam bleeds back down to boost speed. */
const overdriveBleed = 120
/** Top speed rolling by hand, in radians a second, how quickly it gets there and stops, and how far the ship leans ahead of the roll. */
const twistRate = 2.6, twistGrip = 9, twistLean = .4
/** The drill's spin. */
const rollRate = Math.PI * 2 * 4
const rollBrake = 140
/** Seconds for one boost cell to come back. */
const refillTime = 2.4
const limberRefill = .5
/** A boost while `limber` is a snap to one side: seconds it lasts, and how fast sideways drift dies afterwards, as a rate a second. */
const limberSurge = .36, limberGrip = 5
export const drillReach = drillSpeed * drillDuration
const invulnerableTime = 2
/** Seconds a web keeps you from boosting or drilling. */
const snareTime = 5
const jumpSpeed = 1500
const origin = new Vector3(), up = new Vector3(0, 1, 0)
const jumpHeading = stationBearing.clone().add(new Vector3(0, .5, 0)).normalize()
const jumpLook = new Matrix4(), jumpTurn = new Quaternion()
const upgrades = ['A', 'B', 'C', 'AA', 'AB', 'AC', 'BB', 'BC', 'CC'] as const satisfies readonly Upgrade[]
const cannons = [new Vector3(-4.4, 0, -.2), new Vector3(4.4, 0, -.2)]

class Wake {
  private positions = new Float32BufferAttribute(new Float32Array(60), 3)
  private points = Array.from({ length: this.positions.count }, () => new Vector3())
  private tip = new Vector3()
  private elapsed = 0
  private line: Line<BufferGeometry, LineBasicMaterial>

  constructor(scene: Scene, private side: number) {
    const shape = new BufferGeometry()
    shape.setAttribute('position', this.positions)
    shape.setAttribute('color', new Float32BufferAttribute(this.points.flatMap((_, index) => {
      const light = (1 - index / this.points.length) ** 2
      return [light * .04, light * .8, light]
    }), 3))
    this.line = new Line(shape, new LineBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }))
    this.line.frustumCulled = false
    this.line.visible = false
    scene.add(this.line)
  }

  update(flight: Flight, delta: number) {
    const ship = flight.model.ship
    this.tip.set(this.side * 4.4, .18, 2).applyQuaternion(ship.quaternion).add(ship.position)
    this.elapsed += delta
    if (!this.line.visible) this.points.forEach(point => point.copy(this.tip))
    if (this.elapsed > .012) {
      this.elapsed -= .012
      this.points.unshift(this.points.pop()!.copy(this.tip))
    }
    this.line.material.opacity = MathUtils.clamp((flight.velocity.length() - 35) / 60, 0, .85)
    this.line.visible = ship.visible && this.line.material.opacity > 0
    if (!this.line.visible) return
    this.points[0].copy(this.tip)
    this.points.forEach((point, index) => this.positions.setXYZ(index, point.x, point.y, point.z))
    this.positions.needsUpdate = true
  }

  dispose() {
    this.line.removeFromParent()
    this.line.geometry.dispose()
    this.line.material.dispose()
  }
}

const bursts = {
  KeyW: new Vector3(0, 1, 0), KeyS: new Vector3(0, -1, 0),
  KeyA: new Vector3(-1, 0, 0), KeyD: new Vector3(1, 0, 0),
  forward: new Vector3(0, 0, -1),
}
type Burst = keyof typeof bursts

export class Input {
  keys = new Set<string>()
  mouseX = 0
  mouseY = 0
  strafe = 0
  thrust = 0
  fire = false
  private drillTaps = 0
  private lastTap: { direction: Burst, time: number } | null = null
  private redirect: { direction: Vector3, remaining: number } | null = null

  movement() {
    return new Vector3(
      clamp(this.strafe + +this.held('KeyD') - +this.held('KeyA'), -1, 1),
      clamp(this.thrust + +this.held('KeyW') - +this.held('KeyS'), -1, 1),
      -Number(this.held('ShiftLeft', 'ShiftRight')),
    )
  }

  tap(direction: Burst, time = performance.now()) {
    if (this.lastTap?.direction === direction && time - this.lastTap.time <= 235) {
      this.redirect = { direction: bursts[direction], remaining: .12 }
      this.lastTap = null
    } else this.lastTap = { direction, time }
  }

  press(key: string, time = performance.now()) {
    if (this.keys.has(key)) return
    this.keys.add(key)
    if (key === 'KeyC') this.tapDrill()
    if (key === 'Space') {
      const direction = this.movement()
      this.redirect = { direction: direction.lengthSq() > .01 ? direction : bursts.forward, remaining: .12 }
      this.lastTap = null
    }
    if (key === 'ShiftLeft' || key === 'ShiftRight') this.tap('forward', time)
    if (key === 'KeyW' || key === 'KeyS' || key === 'KeyA' || key === 'KeyD') this.tap(key, time)
  }

  tapDrill() {
    this.drillTaps++
  }

  takeDrills() {
    const taps = this.drillTaps
    this.drillTaps = 0
    return taps
  }

  takeBoost(delta: number, drilling: boolean) {
    const request = this.redirect
    if (!request) return null
    request.remaining -= delta
    if (request.remaining > 0 && drilling) return null
    this.redirect = null
    return drilling ? null : request.direction
  }

  held(...keys: string[]) {
    return keys.some(key => this.keys.has(key))
  }

  clear() {
    Object.assign(this, new Input())
  }
}

export class Flight {
  readonly model = fighter()
  private wakes: Wake[]
  private rebounds: Rebounds
  readonly position = new Vector3()
  readonly velocity = new Vector3()
  readonly rotation = new Quaternion()
  readonly forward = new Vector3(0, 0, -1)
  readonly camera = new PerspectiveCamera(64, 1, .16, 60000)
  readonly cameraArm = new Vector3()
  private bank = 0
  private pitch = 0
  private yaw = 0
  private pendingX = 0
  private pendingY = 0
  private surge = 0
  private cameraLead = new Vector3()
  private spin = 0
  private drillDirection = new Vector3()
  private ceiling = maxSpeed
  /** Boost speed and forward cruising speed in this level. */
  private readonly top: number
  private readonly cruise: number
  /** How fast you are rolling by hand, clockwise, in radians a second. */
  private twist = 0
  /** How far round the drill has spun the ship. The view does not turn with it. */
  private roll = 0
  private rolling = 0
  private rollStop = 0
  private drillGlow = 0
  private punch = 0
  private slamAt: Vector3 | null = null
  private life: LifeState
  private kits: Record<Upgrade, { model: Group, muzzles: Vector3[] }>
  private wreckAt: Vector3 | null = null
  /** Seconds left webbed by a snare: you fly as fast as ever, but can neither boost nor drill. */
  private snared = 0
  private web: Mesh<IcosahedronGeometry, MeshBasicMaterial>
  denied = 0
  private skimDelay = 0
  private speedEffect = 0
  private drive = 0
  private armLength = 13
  private followed = 0
  private shake = 0
  private cells: 0 | 1 | 2 | 3 = 3
  private recharge = 0
  immune = 0
  /** Set from outside: free to go any distance from the level's centre. */
  unbound = false
  /**
   * Set from outside, where everything comes at you fast: a boost cuts a drill short instead of waiting for it, and is a
   * snap from one side to the other. Cells come back at only `limberRefill` of the usual rate: there are rings for that.
   */
  limber = false
  private dashed: Vector3 | null = null
  /** Set from outside, somewhere tight: how far back from `from` along `way` the camera may sit, up to `most`, and still be in the clear. */
  room: ((from: Vector3, way: Vector3, most: number) => number) | null = null
  /** Drills started while `limber` since this was last asked. */
  private bored = 0
  /** Set from outside: how fast it is being swept along on top of its own flying, in m/s, for showing its real speed. */
  tow = 0
  /** Set from outside: how much faster than its own flying it is being swept along, 0 to about 1.5, for how fast it looks and feels. */
  rush = 0
  drifting = false
  braking = false
  returning = false
  hurt = 0
  skim = 0
  rebound = 0

  /**
   * `life` carries lives and upgrades over from the previous level. `start` is where the ship begins and
   * which way it points, in world space; left out, it starts at the origin looking down -Z. `range` is how
   * far from the level's centre it may stray before it is turned back. `pace` is how many times faster the
   * ship cruises and boosts here than in zone 1.
   */
  constructor(scene: Scene, private obstacles: Obstacles, private sound: Sound, life: LifeState = fresh, start?: { at: Vector3, facing: Vector3 }, private range = 780, pace = 1) {
    this.life = life
    this.top = maxSpeed * pace
    this.cruise = forwardCruise * pace
    this.ceiling = this.top
    if (start) {
      this.position.copy(start.at)
      this.rotation.setFromRotationMatrix(jumpLook.lookAt(origin, start.facing, up))
      this.forward.copy(start.facing).normalize()
    }
    this.rebounds = new Rebounds(obstacles.relays)
    const kit = (name: Upgrade) => {
      const { model, muzzles } = upgradeKit(name)
      this.model.ship.add(model)
      return { model, muzzles: muzzles.map(point => new Vector3(...point)) }
    }
    this.web = new Mesh(new IcosahedronGeometry(1, 1), new MeshBasicMaterial({ color: 0xcfff8a, wireframe: true, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }))
    this.web.visible = false
    this.model.ship.add(this.web)
    this.kits = Object.fromEntries(upgrades.map(name => [name, kit(name)])) as Flight['kits']
    this.wakes = [-1, 1].map(side => new Wake(scene, side))
    scene.add(this.model.ship, this.rebounds)
    this.follow(0, 0)
  }

  dispose() {
    this.wakes.forEach(wake => wake.dispose())
    this.rebounds.removeFromParent()
    this.model.ship.removeFromParent()
    this.model.ship.traverse(child => {
      if (child instanceof Sprite) child.material.dispose()
      if (child instanceof Mesh) {
        child.geometry.dispose()
        if (child.material.transparent) child.material.dispose()
      }
    })
  }

  /** Every change to lives goes through here, so upgrade gains and losses are always noticed. */
  private live(event: LifeEvent) {
    const before = upgradeOf(this.life)
    this.life = apply(this.life, event)
    const after = upgradeOf(this.life)
    if (before && after !== before && event.type !== 'rescue') this.wreckAt = this.position.clone()
  }

  damage() {
    if (this.immune > 0 || this.drilling || !this.lives) return
    this.hurt = 1
    this.immune = invulnerableTime
    this.shake = .29
    this.sound.play('hurt')
    this.live({ type: 'hit' })
  }

  /** A tractor beam carries off your top life, and the upgrade riding on it. Drilling and the post-hit shield both break its grip. */
  steal() {
    if (this.immune > 0 || this.drilling || !this.lives) return false
    this.hurt = 1
    this.immune = invulnerableTime
    this.shake = .45
    this.live({ type: 'capture' })
    return true
  }

  /** The stolen ship comes home: its life returns, you are healed fully, and its upgrade stacks on any you hold. */
  rescue(kind: Kind) {
    if (!this.lives) return false
    this.live({ type: 'rescue', kind })
    this.rebound = .6
    this.shake = .2
    this.punch = .8
    this.sound.play('rescue')
    return true
  }

  /**
   * A snare webs the ship: no damage and no slower, but it can neither boost nor drill until the web wears off. A drill
   * is no way through: it stops dead in the web. Returns whether it caught you.
   */
  snare() {
    if (this.immune > 0 || !this.lives) return false
    this.stall()
    this.snared = snareTime
    this.shake = .3
    this.sound.play('snared')
    return true
  }

  get webbed() { return this.snared > 0 }

  /**
   * Drilling into a boss knocks you back the way a slam off an orb does: you ricochet away at slam
   * speed, still drilling. Unlike an orb, she gives no boost back. `normal` points from her to you.
   */
  ricochet(normal: Vector3) {
    this.velocity.normalize().reflect(normal)
    // Never skim along her: always leave with some speed straight off the surface.
    this.velocity.addScaledVector(normal, Math.max(0, .35 - this.velocity.dot(normal))).normalize()
    this.drillDirection.copy(this.velocity)
    this.ceiling = slamSpeed
    this.spin = slamThrow
    this.velocity.multiplyScalar(slamSpeed)
    this.rebound = 1
    this.shake = .5
    this.punch = 1.6
    this.sound.play('slam')
  }

  /** Flying into a boss without drilling: a plain bounce that keeps your speed. */
  glance(normal: Vector3) {
    const inward = this.velocity.dot(normal)
    if (inward >= 0) return
    this.velocity.addScaledVector(normal, -2 * inward)
    this.shake = Math.max(this.shake, .14)
    this.rebound = Math.max(this.rebound, .4)
    this.sound.play('rebound')
  }

  /** Where the ship was when an upgrade just broke off it, handed over exactly once. */
  takeWreck() {
    const at = this.wreckAt
    this.wreckAt = null
    return at
  }

  graze() {
    if (this.skimDelay > 0 || !this.lives) return
    this.skimDelay = .95
    this.skim = 1
    this.sound.play('skim')
  }

  repair() {
    if (!this.canRepair) return false
    this.live({ type: 'repair' })
    this.sound.play('repair')
    return true
  }

  /** Lives and upgrades as they stand, to carry into the next level. */
  get lifeState() { return this.life }
  get lives() { return this.life.lives }
  get canRepair() { return canRepair(this.life) }
  /** The life meter, first life to last. */
  get lifeSlots() { return slots(this.life) }
  get upgrade() { return upgradeOf(this.life) }
  /** Gun positions for the current ship, in its own space. */
  get muzzles(): readonly Vector3[] { return this.upgrade ? this.kits[this.upgrade].muzzles : cannons }
  get drilling() { return this.spin > 0 }
  get charges() { return this.cells }
  /** Whether orb `index` (as `obstacles.relays` lists them) is lit and would slam. */
  orbReady(index: number) { return this.rebounds.ready(index) }
  get boosting() { return this.surge > 0 }
  get speedFraction() { return Math.min(1, this.velocity.length() / this.top) }

  /** Where a slam happened this frame, handed over exactly once. */
  takeSlam() {
    const at = this.slamAt
    this.slamAt = null
    return at
  }

  /** Kick the camera for a drill kill. */
  impact(strength: number) {
    this.shake = Math.max(this.shake, .18 * strength)
    this.punch = Math.max(this.punch, strength)
  }

  /** A drill that destroys something pays for itself: one boost cell back at once, and the drill starts over at full length. */
  refund() {
    this.cells = ([1, 2, 3, 3] as const)[this.cells]
    if (this.drilling) this.spin = Math.max(this.spin, drillDuration)
  }

  private spendBoost() {
    if (!this.cells) return false
    this.cells = ([0, 0, 1, 2] as const)[this.cells]
    return true
  }

  drill(taps = 1) {
    for (let tap = 0; tap < taps; tap++) {
      if (this.snared > 0 || !this.spendBoost()) {
        this.denied = .28
        return
      }
      if (this.limber) this.bored++
      // Always off the way you face, even mid-drill: after a bounce, this is how you turn it round. Speed from the bounce is kept.
      this.drillDirection.copy(this.forward)
      this.ceiling = Math.max(this.ceiling, drillSpeed)
      this.shake = Math.max(this.shake, .12)
      this.punch = Math.max(this.punch, .6)
      this.spin += drillDuration
      if (tap === 0) this.sound.play('drill')
    }
  }

  update(input: Input, target: Vector3 | null, delta: number) {
    this.immune = Math.max(0, this.immune - delta)
    this.skimDelay -= delta
    this.surge = Math.max(0, this.surge - delta)
    this.hurt = Math.max(0, this.hurt - delta * 2.3)
    this.skim = Math.max(0, this.skim - delta * 1.6)
    this.rebound = Math.max(0, this.rebound - delta * 2.5)
    this.spin = Math.max(0, this.spin - delta)
    this.punch = Math.max(0, this.punch - delta * 3.2)
    if (!this.drilling) this.ceiling = Math.max(this.top, this.ceiling - overdriveBleed * delta)
    if (this.cells < 3) {
      this.recharge += delta * (this.limber ? limberRefill : 1)
      if (this.recharge >= refillTime) {
        this.cells = ([1, 2, 3, 3] as const)[this.cells]
        this.recharge = 0
      }
    }
    this.denied = Math.max(0, this.denied - delta)
    this.snared = Math.max(0, this.snared - delta)
    const wanted = input.movement()
    const { x: horizontal, y: vertical } = wanted
    const thrust = -wanted.z
    const reverse = !thrust && input.held('KeyX')
    this.pendingX += input.mouseX * .0027
    this.pendingY += input.mouseY * .0027
    input.mouseX = input.mouseY = 0
    const smooth = 1 - Math.exp(-42 * delta)
    let yaw = this.pendingX * smooth, pitch = this.pendingY * smooth
    this.pendingX -= yaw
    this.pendingY -= pitch
    yaw += (+input.held('ArrowRight') - +input.held('ArrowLeft')) * delta * 2.08
    pitch += (+input.held('ArrowDown') - +input.held('ArrowUp')) * delta * 1.85
    if (target && !this.drilling) {
      const aim = target.clone().sub(this.camera.position).normalize().applyQuaternion(this.rotation.clone().invert())
      const turn = Math.min(1, delta * 8)
      yaw += clamp(Math.atan2(aim.x, -aim.z) * turn, -4.6 * delta, 4.6 * delta)
      pitch -= Math.asin(clamp(aim.y, -1, 1)) * turn
    }
    this.twist = damp(this.twist, (+input.held('KeyE') - +input.held('KeyQ')) * twistRate, twistGrip, delta)
    this.rotation.multiply(new Quaternion().setFromEuler(new Euler(-pitch, -yaw, -this.twist * delta, 'YXZ'))).normalize()
    this.forward.set(0, 0, -1).applyQuaternion(this.rotation)
    this.bank = damp(this.bank, clamp(-horizontal * .67 - yaw / delta * .19 - this.twist / twistRate * twistLean, -1, 1), 7.8, delta)
    this.yaw = damp(this.yaw, clamp(-yaw / delta * .093, -.32, .32), 12, delta)
    this.pitch = damp(this.pitch, clamp(-pitch / delta * .09 + vertical * .21, -.35, .35), 10, delta)

    const boost = input.takeBoost(delta, this.drilling && !this.limber)
    if (boost && this.drilling && this.cells) this.spin = 0
    wanted.clampLength(0, 1).applyQuaternion(this.rotation)
    const steering = wanted.lengthSq() > .01
    this.braking = !this.drilling && input.held('KeyF')
    if (this.drilling) {
      this.velocity.copy(this.drillDirection).multiplyScalar(this.ceiling)
    } else if (this.braking) {
      this.velocity.setLength(Math.max(0, this.velocity.length() - 255 * delta))
    } else if (boost && !this.snared && this.spendBoost()) {
      // A snap to the side is all to the side.
      if (this.limber && Math.hypot(boost.x, boost.y) > .1) boost.setZ(0)
      this.velocity.copy(boost).applyQuaternion(this.rotation).setLength(Math.max(this.top, this.velocity.length()))
      this.surge = this.limber ? limberSurge : .24
      if (this.limber) this.dashed = this.velocity.clone().normalize()
      this.sound.play('boost')
    } else {
      if (boost) this.denied = .28
      const speed = Math.min(this.ceiling, this.velocity.length())
      const cruise = thrust > 0 ? this.cruise : thrust < 0 ? reverseCruise : strafeCruise
      const carry = speed > this.cruise && !this.boosting ? Math.max(this.cruise, speed - delta * 24) : speed
      const acceleration = MathUtils.lerp(132, 105, Math.min(1, speed / strafeCruise)) * (thrust > 0 ? forwardPush : 1)
      if (steering) this.velocity.addScaledVector(wanted, delta * acceleration)
      if (reverse) {
        const available = Math.max(0, this.velocity.dot(this.forward) + 17)
        this.velocity.addScaledVector(this.forward, -Math.min(available, delta * 68))
      }
      this.velocity.clampLength(0, Math.max(cruise, carry))
      if (this.limber && !this.boosting && Math.abs(horizontal) + Math.abs(vertical) < .1) {
        // It holds its line: let go, and it stops sliding.
        const ahead = this.velocity.dot(this.forward)
        this.velocity.addScaledVector(this.forward, -ahead).multiplyScalar(Math.exp(-limberGrip * delta)).addScaledVector(this.forward, ahead)
      }
    }
    const home = arena.clone().sub(this.position)
    this.returning = !this.unbound && home.length() > this.range
    if (this.returning) this.velocity.lerp(home.normalize().multiplyScalar(this.top), 1 - Math.exp(-delta * 9))
    this.velocity.clampLength(0, this.ceiling)
    if (this.velocity.lengthSq() < .01) this.velocity.setScalar(0)
    const speed = this.velocity.length()
    this.position.addScaledVector(this.velocity, delta)
    const gap = this.obstacles.repel(this.position, this.velocity, 2.3)
    if (gap < 2.3 && speed - this.velocity.length() > 25) this.damage()
    else if (gap > 2.3 && gap < 10 && speed > 57) this.graze()
    const contact = this.rebounds.update(this.position, this.velocity, wanted, this.drilling, delta)
    if (contact?.kind === 'slam') {
      this.drillDirection.copy(this.velocity)
      this.ceiling = slamSpeed
      this.spin = slamThrow
      this.velocity.multiplyScalar(slamSpeed)
      this.cells = 3
      this.recharge = 0
      this.rebound = 1
      this.shake = .5
      this.punch = 1.6
      this.slamAt = contact.center.clone()
      this.sound.play('slam')
    } else if (contact) {
      this.spin = 0
      this.velocity.multiplyScalar(Math.max(this.cruise, speed))
      this.rebound = .5
      this.shake = .14
      this.sound.play('rebound')
    }
    this.drifting = !this.drilling && !this.braking && !this.boosting && !steering && !reverse && speed > 20
    this.speedEffect = damp(this.speedEffect, this.speedFraction, 5, delta)
    this.drive = damp(this.drive, this.boosting || this.drilling ? 1 : this.braking ? 0 : thrust * .55, 9, delta)
    this.cameraLead.lerp(this.velocity, 1 - Math.exp(-delta * 5))
    this.sound.engine(this.speedFraction, this.boosting, this.drifting)
  }

  /** How many drills it has started since this was last asked. */
  takeBores() {
    const bored = this.bored
    this.bored = 0
    return bored
  }

  /** The way of a boost since this was last asked, in the world: handed over exactly once. */
  takeDash() {
    const way = this.dashed
    this.dashed = null
    return way
  }

  /** Every boost cell back at once, with a kick. */
  refuel(sound: 'boost' | 'surge' = 'boost') {
    this.cells = 3
    this.recharge = 0
    this.surge = .24
    this.punch = Math.max(this.punch, 1.8)
    this.sound.play(sound)
  }

  /** Mid-drill, glances off something it only caught the edge of: on it goes, still drilling, turned aside. `normal` points off it. */
  skip(normal: Vector3) {
    const into = this.drillDirection.dot(normal)
    if (!this.drilling || into >= 0) return
    // It always comes away at a good angle, however shallow it went in.
    this.drillDirection.addScaledVector(normal, Math.max(.3, -into) - into).normalize()
    this.velocity.copy(this.drillDirection).multiplyScalar(this.velocity.length())
    this.shake = Math.max(this.shake, .16)
    this.rebound = Math.max(this.rebound, .5)
    this.sound.play('rebound')
  }

  /** Stops a drill dead: it met something it cannot go through. */
  stall() { this.spin = 0 }

  /** Put down at `at`, facing `facing` with its top toward `over`, going that way at `speed`. */
  alight(at: Vector3, facing: Vector3, speed: number, over = up) {
    this.spin = this.snared = this.twist = 0
    this.ceiling = this.top
    this.position.copy(at)
    this.velocity.copy(facing).multiplyScalar(speed)
    this.rotation.setFromRotationMatrix(jumpLook.lookAt(origin, facing, over))
    this.forward.copy(facing)
    this.cameraLead.copy(this.velocity)
  }

  /** Mid-drill, turns the way it is flying toward the unit vector `toward`, by at most `most` radians. */
  bend(toward: Vector3, most: number) {
    if (!this.drilling) return
    const off = this.drillDirection.angleTo(toward)
    if (off < 1e-3) return
    this.drillDirection.lerp(toward, Math.min(1, most / off)).normalize()
    this.velocity.copy(this.drillDirection).multiplyScalar(this.velocity.length())
  }

  /** Autopilot for leaving a cleared level: swing toward the station, climbing clear of the landmark, and pile on speed. */
  jump(delta: number) {
    const heading = jumpHeading
    this.rotation.slerp(jumpTurn.setFromRotationMatrix(jumpLook.lookAt(origin, heading, up)), 1 - Math.exp(-delta * 3))
    this.forward.set(0, 0, -1).applyQuaternion(this.rotation)
    this.ceiling = jumpSpeed
    this.velocity.copy(this.forward).multiplyScalar(Math.min(jumpSpeed, this.velocity.length() + 620 * delta))
    this.position.addScaledVector(this.velocity, delta)
    this.obstacles.repel(this.position, this.velocity, 2.3)
    this.bank = damp(this.bank, 0, 6, delta)
    this.speedEffect = damp(this.speedEffect, 1, 5, delta)
    this.drive = 1
    this.punch = Math.min(4, this.punch + delta * 3)
    this.cameraLead.lerp(this.velocity, 1 - Math.exp(-delta * 5))
    this.sound.engine(1, true, false)
  }

  /** Drop out of a jump still carrying some of its speed, which bleeds off over the first second. */
  arrive() {
    this.ceiling = 240
    this.velocity.copy(this.forward).multiplyScalar(240)
    this.speedEffect = 1
    this.punch = 2.5
  }

  /** Spin at full rate while drilling, then brake smoothly so the roll ends level instead of snapping. */
  private spinDown(delta: number) {
    const turn = Math.PI * 2
    if (this.drilling) {
      this.rolling = rollRate
      this.rollStop = 0
    } else if (this.rolling > 0) {
      if (!this.rollStop) this.rollStop = Math.ceil((this.roll + this.rolling ** 2 / (2 * rollBrake)) / turn) * turn
      const left = this.rollStop - this.roll
      this.rolling = left > 1e-3 ? Math.min(this.rolling, Math.sqrt(2 * rollBrake * left)) : 0
    }
    this.roll += this.rolling * delta
    if (!this.drilling && this.rollStop && (this.rolling === 0 || this.roll >= this.rollStop)) {
      this.roll = 0
      this.rolling = 0
      this.rollStop = 0
    }
  }

  /** Puts the camera where it belongs at once, with time standing still. */
  reframe() { this.follow(0, this.followed) }

  follow(delta: number, time: number) {
    this.followed = time
    const { camera, position, rotation, model } = this
    const bob = Math.sin(time * 1.82) * .054
    this.spinDown(delta)
    const roll = this.roll
    model.ship.position.copy(position)
    model.ship.position.y += bob
    model.ship.quaternion.copy(rotation).multiply(new Quaternion().setFromEuler(new Euler(this.pitch + .074, this.yaw, this.bank + roll + bob * .29, 'YXZ')))
    this.drillGlow = this.drilling ? Math.min(1, this.drillGlow + delta * 14) : Math.max(0, this.drillGlow - delta * 3.2)
    model.drill.visible = this.drillGlow > 0
    model.drill.scale.set(this.drillGlow, this.drillGlow, .4 + this.drillGlow * .6)
    for (const name of upgrades) this.kits[name].model.visible = this.upgrade === name
    const guarded = this.immune > 0 && this.lives > 0
    model.guard.visible = guarded
    // The web clings to the ship and frays as it wears off.
    this.web.visible = this.snared > 0
    // It pulls tight when you try to boost or drill against it.
    this.web.scale.setScalar(6.2 + .3 * Math.sin(time * 14) - 9 * Math.max(0, this.denied - .1))
    this.web.material.opacity = Math.min(1, this.snared / .5) * .85
    this.web.rotation.y = time * .8
    if (guarded) model.guard.material.opacity = (.16 + Math.sin(time * 6) * .03) * Math.min(1, this.immune / .3)
    const reverse = this.velocity.dot(this.forward) < -10
    model.jets.forEach((jet, index) => jet.scale.z = (reverse ? .44 : .88 + this.drive * 1.44) + .09 * Math.sin(time * 39 + index))
    camera.quaternion.copy(rotation)
    camera.rotateZ(this.bank * .106)
    const framing = Math.max(1, .85 / camera.aspect)
    this.cameraArm.copy(this.cameraLead).applyQuaternion(camera.quaternion.clone().invert())
    this.cameraArm.set(this.cameraArm.x * .013 - this.yaw * 3, this.cameraArm.y * .009 + 3.71 + this.pitch * .8 + this.speedEffect * .8, 13.1 + this.speedEffect * 2.85).multiplyScalar(framing * view.distance).applyQuaternion(camera.quaternion)
    const length = this.cameraArm.length()
    const direction = this.cameraArm.normalize()
    const safe = Math.min(this.obstacles.distance(position, direction, length + .5) - .5, this.room?.(position, direction, length) ?? Infinity)
    this.armLength = Math.min(safe, delta ? this.armLength + delta * 31 : length)
    camera.position.copy(position).addScaledVector(direction, this.armLength)
    model.ship.visible = this.armLength > 4
    for (const wake of this.wakes) wake.update(this, delta)
    if (delta && this.shake > .001) {
      camera.position.add(new Vector3().randomDirection().multiplyScalar(this.shake))
      this.shake *= Math.exp(-delta * 8)
    }
    camera.fov = 64 + this.speedEffect * 12 + this.drive * 3 + this.punch * 6 + this.rush * 13
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
}
