import * as THREE from 'three'
import { drillReach, Flight, Input } from './flight'
import { captorKind, createSwarm, Flock, Raider, Reinforcements, Routine, type Species } from './swarm'
import { Course } from './choreography'
import type { Solids } from './freighter'
import { Obstacles } from './orbit'
import { Sound } from './sound'
import { Barrage } from './volley'
import { glow } from './models'
import { Wreckage } from './wreckage'
import { Pickups } from './pickups'
import { Tractor } from './tractor'
import { Captives } from './captives'
import { Lunges } from './lunge'
import { blastAt, Boss, type Conductor, type Kit } from './boss'
import { Matriarch } from './matriarch'
import { Rockets } from './rockets'
import { hauler } from './orbit'
import { Snares } from './snare'
import type { Upgrade } from './upgrades'
import { fanStep, splay, type Spread } from './spread'
import type { Level } from './levels'

const { Vector3 } = THREE

type BossKind = NonNullable<Level['boss']>['kind']
/** A species that flies a formation slot, which is what a boss's drones must be. */
type Flier = ConstructorParameters<typeof Routine>[2]
/**
 * Every boss, by the kind a level names: what her health bar calls her, the bug she is, the drones she hatches, and who conducts her
 * fight. Naming a new kind in `Level` will not compile until it has a row here.
 */
const bosses: Record<BossKind, { title: string, species: Species, drone: Flier, conduct: (raider: Raider, kit: Kit) => Conductor }> = {
  queen: { title: 'Queen', species: 'queen', drone: 'midge', conduct: (raider, kit) => new Boss(raider, kit) },
  matriarch: { title: 'Matriarch', species: 'matriarch', drone: 'spiderling', conduct: (raider, kit) => new Matriarch(raider, kit) },
}
/**
 * Where a boss fight stands. A level without one stays `none`; a fight only ever moves on to `fallen`.
 * A fallen boss is `dying` until the rest of her death has played out; what is left of her stays until the level goes.
 */
type Reign =
  | { stage: 'none' }
  | { stage: 'fighting', conductor: Conductor }
  | { stage: 'fallen', conductor: Conductor | null, dying: boolean }
/** The most bugs alive at once when a level does not say. */
const usualCrowd = 16

/** Seconds every bug is stunned by a slam, wherever it is. */
const slamStun = 2
/**
 * Share of a repair drop each kill earns, by lives left. Full health earns nothing;
 * the last life earns one drop per five kills. Shares add up, so drops never depend on luck.
 */
const repairShare = [0, .2, .1, .05, .02, 0] as const
const boltRange = 620
/**
 * What the cannons fire. Upgrades are meant to be only a little stronger than the plain gun
 * (about 1.1x for one rescued ship, 1.2x for two, against the target each suits best) and
 * mostly a different way of fighting, so every gain here is paid for somewhere else.
 *
 * `rate` multiplies fire rate, `fan` is how many shots leave at once and `spread` how they part, `size` scales the shot and
 * how easily it connects, `damage` is hits per shot, a piercing shot carries on through anything
 * it kills, `speed` is how fast shots fly, `range` how far, `jitter` is random scatter in radians,
 * and `seek` is how fast a shot bends toward a bug near its line, in radians per second.
 */
type Gun = { rate: number, fan: number, spread: Spread, size: number, damage: number, pierce: boolean, speed: number, range: number, jitter: number, seek: number }
const plain: Gun = { rate: 1, fan: 1, spread: { shape: 'fan', step: fanStep }, size: 1, damage: 1, pierce: false, speed: 355, range: boltRange, jitter: 0, seek: 0 }
/** Every upgrade but AA is a cannon; mixes combine what their two halves do. AA is the laser. */
const guns: Record<Exclude<Upgrade, 'AA'>, Gun> = {
  // A stream: fires a quarter faster and its shots fly half as fast again, but it scatters and falls short, so it wants you close.
  A: { ...plain, rate: 1.25, speed: 530, jitter: .02, range: 430 },
  // A wide fan: covers a crowd, but only one shot in three lands on a single bug and it fires slower.
  B: { ...plain, rate: .65, fan: 3 },
  // Slugs: two hits each and forgiving to aim, but slow to fire, slow to arrive, and wasted on one-hit bugs.
  C: { ...plain, rate: .55, size: 2.2, damage: 2, speed: 250 },
  AB: { ...plain, rate: .85, fan: 3, speed: 530, jitter: .02, range: 430 },
  AC: { ...plain, rate: .62, size: 2.2, damage: 2, speed: 375, jitter: .012, range: 430 },
  BB: { ...plain, rate: .65, fan: 5 },
  // A shotgun: every pellet lands up close, few do far off, and none carry past its short range.
  BC: { ...plain, rate: .35, fan: 7, spread: { shape: 'cone', angle: .085 }, size: 1.3, speed: 430, range: 300 },
  // A siege shell: slow, but it goes on through what it kills and leans toward whatever it would just miss.
  CC: { ...plain, rate: .4, size: 3.4, damage: 3, pierce: true, speed: 220, seek: .22 },
}
/** A seeking shot only bends toward bugs within this many radians of where it is already going. */
const seekCone = .25
const rescues = { A: 'rescueA', B: 'rescueB', C: 'rescueC' } as const
/** Hits a drill does to a boss, which it cannot kill outright. */
const drillOnBoss = 4
/** Score for tearing a piece off a boss, such as a spider's leg, before the chain multiplier. */
const pieceWorth = 1500
/** Seconds between the laser's pulses. Each one hits whatever the beam is on at that moment, with no warming up. */
const laserGap = .16
const laserRange = 520
const lance = new THREE.Group()
const tracer = new THREE.Group()
const streak = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -.5)
for (const [color, width, opacity] of [[0xecffff, .27, 1], [0x00cfff, .82, .44]]) {
  const beam = new THREE.Mesh(streak, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }))
  beam.scale.set(width, width, 12)
  tracer.add(beam)
}
glow(tracer, 0x12cfff, 5, [0, 0, 0])
for (const [color, width, opacity] of [[0xffffff, .5, 1], [0x6ff3ff, 1.5, .5], [0x1c8cff, 3.4, .16]]) {
  const beam = new THREE.Mesh(streak, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }))
  beam.scale.set(width, width, 1)
  lance.add(beam)
}
type Shot = { mesh: THREE.Group, path: THREE.Ray, limit: number, traveled: number, gun: Gun, spent: Set<Raider> }

export class Combat {
  enemies: Raider[]
  private reinforcements: Reinforcements
  private flock: Flock
  private course: Course
  private rockets: Rockets
  private reign: Reign = { stage: 'none' }
  private crowd: number
  /** A solid boss can only be drilled once per pass; this is when she can be drilled again. */
  private bossGuard = 0
  /** After the boss falls, her swarm dies with her, one bug at a time. */
  private purge: Raider[] = []
  private purgeDelay = 0
  /** How many beats into the level's music we are, with a fraction. Set every frame by the game loop. */
  beat = 0
  /** What the boss's health bar calls her, or null on a level without one. */
  bossTitle: string | null = null
  /** The boss's health from 1 to 0, or null on a level without one. */
  get bossVigor() {
    const { reign } = this
    return reign.stage === 'fighting' ? reign.conductor.vigor : reign.stage === 'fallen' ? 0 : null
  }
  private get boss() { return this.reign.stage === 'fighting' ? this.reign.conductor : null }
  readonly totalEnemies: number
  get defeated() { return this.totalEnemies - this.reinforcements.pending - this.enemies.length }
  get waveNumber() { return this.reinforcements.waveNumber }
  get waveCount() { return this.reinforcements.waveCount }
  private finale = 0
  /** The level ends once the last kill has played out and any freed ship has made it back to you. */
  get cleared() {
    const dying = this.reign.stage === 'fallen' && this.reign.dying
    return this.finale >= .68 && !dying && !Object.values(rescues).some(kind => this.pickups.has(kind))
  }
  get time() { return this.elapsed }
  bestChain = 0
  /** 1 when the screen should go white this frame. Whoever draws the screen takes it back to 0. */
  flash = 0
  private effects = new Wreckage()
  private pickups = new Pickups()
  private shots: Shot[] = []
  private hitbox = new THREE.Sphere()
  private contact = new Vector3()
  private group = new THREE.Group()
  private barrage = new Barrage(this.group)
  private captives = new Captives(this.group)
  private tractor = new Tractor(this.group, this.captives)
  private snares = new Snares(this.group)
  private lunges = new Lunges(this.group)
  private repairMeter = 0
  private lance = lance.clone()
  private scorch = glow(this.group, 0x9ff6ff, 15, [0, 0, 0])
  /** Seconds until the laser may pulse again. It runs on with the trigger up, so tapping never beats holding. */
  private laserWait = 0
  private shotDelay = 0
  private trackingHeld = false
  private chainTime = 0
  private elapsed = 0
  private cannon = 0
  locked: Raider | null = null
  drillTarget: Raider | null = null
  combo = 0
  hit = 0
  kill = 0
  pauseFrame = 0

  /** `solids` are the landmark's solid boxes and balls, in its own space, as built for this level. */
  constructor(private scene: THREE.Scene, private pilot: Flight, private obstacles: Obstacles, private sound: Sound, level: Level, solids: Solids, public score = 0) {
    this.rockets = new Rockets(this.group, this.effects, sound)
    const course = this.course = new Course(level.dance, solids.colliders, solids.rocks)
    this.flock = new Flock(course)
    this.enemies = createSwarm(course, this.flock, level.opening)
    this.crowd = level.crowd ?? usualCrowd
    if (level.boss) {
      const { title, species, drone, conduct } = bosses[level.boss.kind]
      this.bossTitle = title
      const raider = new Raider(species, this.enemies.length, new Vector3(...level.boss.anchor).applyMatrix4(hauler), 1)
      this.enemies.push(raider)
      let hatched = 0
      const thickness = this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.density : 0
      const kit: Kit = {
        group: this.group, anchor: level.boss.anchor, beatLength: 60 / (level.tempo?.bpm ?? 120),
        obstacles, sound, barrage: this.barrage, rockets: this.rockets, snares: this.snares, effects: this.effects,
        // Room for one more only while the crowd and the formation both have it, so waves still fit.
        hatch: at => {
          const fliers = this.enemies.filter(enemy => enemy.slot >= 0).length
          if (this.enemies.length >= this.crowd || fliers >= course.slots) return false
          const slot = this.flock.reserve()
          const young = new Raider(drone, 1000 + hatched++, at.clone(), hatched % 2 ? 1 : -1, new Routine(course, slot, drone, null, false))
          this.flock.seat(slot, young)
          this.enemies.push(young)
          this.group.add(young.body)
          return true
        },
        downed: () => {
          this.hit = this.kill = 1
          this.combo = this.chainTime > 0 ? Math.min(8, this.combo + 1) : 1
          this.bestChain = Math.max(this.bestChain, this.combo)
          this.chainTime = 3.2
          this.score += 100 * this.combo
        },
        tore: () => this.tore(),
        blast: () => blastAt(this.chain),
        disband: () => {
          this.reinforcements.stop()
          this.purge = this.enemies.filter(enemy => !enemy.tough)
          this.rockets.clear(raider.position, Infinity)
          this.barrage.clear(raider.position, Infinity)
        },
        haze: share => { if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = thickness * share },
        whiteout: () => { this.flash = 1 },
        finish: () => this.fell(raider),
        crush: drone => { if (drone.health && !drone.tough) this.destroy(drone, 'laser') },
      }
      this.reign = { stage: 'fighting', conductor: conduct(raider, kit) }
    }
    // A boss keeps calling drones until she falls.
    this.reinforcements = new Reinforcements(this.enemies.length, level.wings, course, this.flock, this.crowd, level.boss !== undefined)
    this.totalEnemies = this.enemies.length + this.reinforcements.total
    this.scene.add(this.group)
    this.group.add(this.effects, this.pickups, this.lance)
    this.lance.visible = this.scorch.visible = false
    for (const enemy of this.enemies) this.group.add(enemy.body)
  }

  dispose() {
    this.scene.remove(this.group)
    this.effects.dispose()
    this.pickups.dispose()
    this.tractor.dispose()
    this.snares.dispose()
    this.lunges.dispose()
    this.boss?.dispose()
    if (this.reign.stage === 'fallen') this.reign.conductor?.dispose()
    this.rockets.dispose()
    this.captives.dispose()
    for (const enemy of this.enemies) enemy.dispose()
    this.pilot.dispose()
  }

  idle(time: number) {
    for (const enemy of this.enemies) enemy.idle(time, this.pilot.position)
  }

  private visible(enemy: Raider) {
    const offset = enemy.position.clone().sub(this.pilot.position)
    const distance = offset.length()
    return this.obstacles.distance(this.pilot.position, offset.normalize(), distance) >= distance - 2
  }

  private selectTrack() {
    const { forward, camera } = this.pilot
    let best = Infinity, chosen: Raider | null = null
    for (const enemy of this.enemies) {
      // Nothing to lock onto behind armour.
      if (enemy.shielded) continue
      const direction = enemy.position.clone().sub(camera.position)
      const range = direction.length()
      const angle = direction.angleTo(forward)
      const cost = angle + range * .0014
      if (cost < best && this.visible(enemy)) {
        best = cost
        chosen = enemy
      }
    }
    return chosen
  }

  private shoot(gun: Gun) {
    const { camera, forward, model, muzzles, rotation } = this.pilot
    this.shotDelay = (.255 - this.pilot.speedFraction * .063) / gun.rate
    if (gun.spread.shape === 'cone') {
      this.sound.play('shotgun')
      this.pilot.impact(.4)
    } else this.sound.play(gun.size > 1 ? 'heavy' : 'shoot')
    if (this.boss?.gunnery) return this.boss.fire(gun, this.pilot)
    const aim = camera.position.clone().addScaledVector(forward, this.obstacles.distance(camera.position, forward, 240))
    const up = new Vector3(0, 1, 0).applyQuaternion(rotation)
    // Each volley takes the next `fan` muzzles in the order the ship lists them, left to right: with as many
    // barrels as shots in a fan, every shot leaves the barrel that points its way.
    const first = this.cannon++ * gun.fan
    const part = splay(gun.spread, gun.fan, up)
    for (let shot = 0; shot < gun.fan; shot++) {
      const source = model.ship.localToWorld(muzzles[(first + shot) % muzzles.length].clone())
      const heading = part(aim.clone().sub(source).normalize(), shot)
      if (gun.jitter) heading.add(new Vector3().randomDirection().multiplyScalar(gun.jitter * Math.random())).normalize()
      const mesh = tracer.clone()
      mesh.position.copy(source)
      mesh.lookAt(source.clone().add(heading))
      mesh.scale.set(gun.size, gun.size, .05)
      const path = new THREE.Ray(source, heading)
      const limit = this.obstacles.distance(source, path.direction, gun.range)
      this.group.add(mesh)
      this.shots.push({ mesh, path, limit, traveled: 0, gun, spent: new Set() })
    }
  }

  /** The nearest target a ray touches within `reach`, and how far along the ray that is. */
  private firstHit(path: THREE.Ray, reach: number, pad = 0, skip?: ReadonlySet<Raider>) {
    let target: Raider | undefined
    for (const enemy of this.enemies) {
      if (skip?.has(enemy) || enemy.intangible) continue
      this.hitbox.set(enemy.position, enemy.radius * .83 + pad)
      const inside = this.hitbox.containsPoint(path.origin)
      if (!inside && !path.intersectSphere(this.hitbox, this.contact)) continue
      const entry = inside ? 0 : path.origin.distanceTo(this.contact)
      if (entry > reach) continue
      reach = entry
      target = enemy
    }
    return { target, reach }
  }

  /** `damage` hits on a target at `at`, with everything that should happen when they land. Returns whether it died or broke. */
  private strike(target: Raider, at: THREE.Vector3, damage = 1) {
    if (target.shielded) return this.clink(at)
    this.hit = 1
    for (let hit = 0; hit < damage; hit++) {
      if (target.strike()) {
        this.destroy(target, 'laser')
        return true
      }
      if (!target.tough) this.effects.breakWing(target)
    }
    this.sound.play('hit')
    this.effects.spray(at, 12 * damage, .65)
    return false
  }

  /** A hit on shut armour: a dull clink and a few pale sparks, and no hit marker, so it never reads as damage. */
  private clink(at: THREE.Vector3) {
    this.sound.play('tally')
    this.effects.spray(at, 4, .3)
    return false
  }

  /** Tearing a piece off a boss scores like a very big kill, and chains. */
  private tore() {
    this.hit = this.kill = 1
    this.pilot.impact(1.4)
    this.combo = this.chainTime > 0 ? Math.min(8, this.combo + 1) : 1
    this.bestChain = Math.max(this.bestChain, this.combo)
    this.chainTime = 5
    this.score += pieceWorth * this.combo
  }

  /**
   * The AA weapon: a beam that hits where you point with no travel time, in rapid pulses. It swells and
   * sounds with each pulse, which is exactly when it hurts what it is on.
   */
  private beam(firing: boolean, delta: number) {
    this.lance.visible = this.scorch.visible = firing
    // Never further behind than this frame, so time spent not firing is not saved up as extra pulses.
    this.laserWait = Math.max(-delta, this.laserWait - delta)
    if (!firing) return
    const pulsing = this.laserWait <= 0
    if (pulsing) {
      this.laserWait += laserGap
      this.sound.play('laser')
    }
    const { camera, forward, model, muzzles } = this.pilot
    const source = model.ship.localToWorld(muzzles[0].clone())
    const aim = camera.position.clone().addScaledVector(forward, this.obstacles.distance(camera.position, forward, 240))
    const path = new THREE.Ray(source, aim.sub(source).normalize())
    const clear = this.obstacles.distance(source, path.direction, laserRange)
    const open = this.boss?.deflect(path, clear) ?? clear
    const { target = null, reach } = this.firstHit(path, open)
    // The beam bursts any seeker pod it crosses and carries on.
    while (this.shootDown(path, reach, 2) !== null) this.hit = 1
    // The beam mesh trails back from its far end to the emitter.
    const end = path.at(reach, this.contact)
    this.lance.position.copy(end)
    this.lance.lookAt(end.clone().add(path.direction))
    // Full at the pulse, then thinning to a thread before the next.
    const swell = THREE.MathUtils.clamp(this.laserWait / laserGap, 0, 1) ** 2
    this.lance.scale.set(.35 + swell * 1.5, .35 + swell * 1.5, reach)
    this.scorch.position.copy(end)
    this.scorch.scale.setScalar(target ? 7 + 16 * swell : reach < laserRange ? 7 : 0)
    if (!target) {
      if (reach < laserRange && Math.random() < delta * 40) this.effects.spray(end, 2, .4)
      return
    }
    if (pulsing) this.strike(target, end.clone())
  }

  /**
   * Bends a seeking shot a little toward the bug nearest its line. A shot already on course for something is left alone, so
   * it never leaves what you aimed at for something else.
   */
  private seek(shot: Shot, delta: number) {
    const { path, gun, mesh } = shot
    const left = gun.range - shot.traveled
    if (!gun.seek || this.firstHit(path, shot.limit - shot.traveled, (gun.size - 1) * 2.5, shot.spent).target) return
    let nearest = seekCone, chosen: THREE.Vector3 | null = null
    for (const enemy of this.enemies) {
      if (enemy.shielded || enemy.intangible || shot.spent.has(enemy)) continue
      const toward = enemy.position.clone().sub(path.origin)
      const distance = toward.length()
      const angle = toward.normalize().angleTo(path.direction)
      if (distance > left || angle >= nearest || this.obstacles.distance(path.origin, toward, distance) < distance - 2) continue
      nearest = angle
      chosen = toward
    }
    if (!chosen || nearest < .0001) return
    const axis = new Vector3().crossVectors(path.direction, chosen).normalize()
    path.direction.applyAxisAngle(axis, Math.min(nearest, gun.seek * delta)).normalize()
    mesh.lookAt(path.origin.clone().add(path.direction))
    // It flies a new line now, so what it will run into has changed too.
    const open = this.obstacles.distance(path.origin, path.direction, left)
    shot.limit = open < left ? shot.traveled + open : gun.range
  }

  private advanceShots(delta: number) {
    for (let index = this.shots.length - 1; index >= 0; index--) {
      const shot = this.shots[index]
      this.seek(shot, delta)
      const { mesh, path, limit, gun } = shot
      const struck = this.firstHit(path, Math.min(gun.speed * delta, limit - shot.traveled), (gun.size - 1) * 2.5, shot.spent)
      // A seeker pod in the way is shot down, and stops the shot unless it pierces.
      const pod = this.shootDown(path, struck.reach, gun.size)
      // Armour in the way turns the shot aside.
      const armour = this.boss?.deflect(path, pod ?? struck.reach) ?? null
      if (armour !== null) {
        this.clink(path.at(armour, mesh.position))
        mesh.removeFromParent()
        this.shots.splice(index, 1)
        continue
      }
      const distance = pod ?? struck.reach
      const target = pod === null ? struck.target : undefined
      shot.traveled += distance
      path.origin.addScaledVector(path.direction, distance)
      mesh.position.copy(path.origin)
      // Faster shots draw longer streaks.
      mesh.scale.z = Math.min(Math.max(1, gun.speed / plain.speed), shot.traveled / 12)
      if (pod !== null) {
        this.hit = 1
        if (gun.pierce) continue
      } else if (!target && shot.traveled < limit) continue
      if (target) {
        shot.spent.add(target)
        // A piercing shot keeps flying through anything it kills, and stops in anything it does not.
        if (this.strike(target, mesh.position, gun.damage) && gun.pierce && shot.traveled < limit) continue
      } else if (limit < gun.range) this.effects.spray(mesh.position, 5 * gun.size, .5)
      mesh.removeFromParent()
      this.shots.splice(index, 1)
    }
  }

  /** Bursts the nearest seeker pod or boss's egg sac a shot along `path` passes within `reach`. Returns how far along it was, or null. */
  private shootDown(path: THREE.Ray, reach: number, pad: number) {
    const pod = this.rockets.shootDown(path, reach, pad)
    return this.boss?.shootDown(path, pod ?? reach, pad) ?? pod
  }

  /** The boss dies: everything of hers dies with her. */
  private fell(queen: Raider) {
    const conductor = this.boss
    this.score += 5000
    if (!conductor?.quiet) {
      this.hit = this.kill = 1
      // A short hitch for weight. Longer ones read as the game hanging.
      this.pauseFrame = Math.max(this.pauseFrame, .1)
      this.pilot.impact(2.4)
      this.sound.play('roar')
      this.sound.play('slam')
      const facing = this.pilot.camera.quaternion
      this.effects.explode(queen, facing, true)
      this.effects.burst(queen.position, facing, 300)
    }
    queen.dispose()
    this.enemies.splice(this.enemies.indexOf(queen), 1)
    conductor?.fall()
    this.reign = { stage: 'fallen', conductor, dying: conductor !== null }
    this.snares.release(queen)
    this.reinforcements.stop()
    this.rockets.clear(queen.position, Infinity)
    for (const bolt of this.barrage.clear(queen.position, Infinity)) this.effects.spray(bolt, 6, .6)
    this.purge = [...this.enemies]
    if (this.locked === queen) this.locked = null
    if (this.drillTarget === queen) this.drillTarget = null
  }

  /**
   * `swept` is a bug dying because its boss did, not because you shot it: no hitch, no score, and a
   * lighter burst, since two dozen go off in a row.
   */
  private destroy(target: Raider, method: 'laser' | 'drill', swept = false) {
    if (target.tough) return this.fell(target)
    const drilled = method === 'drill'
    if (swept) {
      if (this.purge.length % 3 === 0) this.sound.play('kill')
      this.effects.spray(target.position, 16, .9)
    } else {
      this.hit = this.kill = 1
      this.pauseFrame = Math.max(this.pauseFrame, drilled ? .095 : .042)
      if (drilled) {
        this.pilot.impact(1)
        this.pilot.refund()
      }
      this.sound.play('kill')
      this.combo = this.chainTime > 0 ? Math.min(8, this.combo + 1) : 1
      this.bestChain = Math.max(this.bestChain, this.combo)
      this.chainTime = 3.2
      this.score += (drilled ? 250 : this.pilot.drifting ? 150 : 100) * this.combo
      this.effects.explode(target, this.pilot.camera.quaternion, drilled)
    }
    target.dispose()
    this.enemies.splice(this.enemies.indexOf(target), 1)
    this.tractor.release(target)
    this.snares.release(target)
    this.lunges.release(target)
    const freed = this.captives.release(target)
    const kind = captorKind[target.species]
    if (freed && kind) this.pickups.drop(rescues[kind], freed)
    if (!swept) this.repairMeter += repairShare[this.pilot.lives]
    if (this.repairMeter >= 1) {
      this.repairMeter -= 1
      this.pickups.drop('repair', target.position)
    }
    if (this.locked === target) this.locked = null
    if (this.drillTarget === target) this.drillTarget = null
  }

  /** The links in your chain while it lasts. */
  private get chain() { return this.chainTime > 0 ? this.combo : 0 }

  private slam(center: THREE.Vector3) {
    const reach = blastAt(this.chain)
    // A slam keeps a chain alive long enough to use it.
    this.chainTime = Math.max(this.chainTime, this.combo ? 4 : 0)
    this.pauseFrame = Math.max(this.pauseFrame, .14)
    // The ring sweeps out to exactly the damage radius, so what you see it pass through is what was hit.
    this.effects.burst(center, this.pilot.camera.quaternion, reach)
    // Bugs first, so their sparks are never crowded out by a big barrage popping at once.
    for (const enemy of [...this.enemies]) {
      if (enemy.position.distanceTo(center) > reach) continue
      this.hit = 1
      if (enemy.strike()) this.destroy(enemy, 'drill')
      else {
        if (!enemy.tough) this.effects.breakWing(enemy)
        this.effects.spray(enemy.position, 14, .8)
      }
    }
    // Every enemy bolt, rocket and web anywhere is erased, and every bug left is stunned, its attack dropped.
    for (const bolt of this.barrage.clear(center, Infinity)) this.effects.spray(bolt, 4, .7)
    this.rockets.clear(center, Infinity)
    // Silk in the air comes apart too, in a pale puff.
    for (const web of this.snares.clear(center, Infinity)) this.effects.spray(web, 10, .5)
    this.boss?.shock({ center, hurt: reach, clear: Infinity })
    for (const enemy of this.enemies) {
      enemy.stun(this.elapsed, slamStun)
      if (!enemy.stunned) continue
      this.tractor.release(enemy)
      this.snares.release(enemy)
      this.lunges.release(enemy)
    }
  }

  /**
   * A boss is solid, and behaves like an orb. Flying into her bounces you off; drilling into her does
   * heavy damage and ricochets you away at slam speed, still drilling, with a shock ring where you hit.
   */
  private collide(boss: Raider) {
    const { pilot } = this
    const away = this.contact.subVectors(pilot.position, boss.position)
    const shell = boss.radius * .62 + 2.3
    const range = away.length()
    if (range >= shell) return
    away.normalize()
    pilot.position.copy(boss.position).addScaledVector(away, shell)
    if (pilot.drilling && this.elapsed >= this.bossGuard) {
      this.bossGuard = this.elapsed + .35
      this.pauseFrame = Math.max(this.pauseFrame, .14)
      pilot.ricochet(away.clone())
      this.effects.burst(pilot.position, pilot.camera.quaternion, 80)
      this.strike(boss, pilot.position.clone(), drillOnBoss)
    } else pilot.glance(away.clone())
  }

  private checkDrill(): Raider | null {
    const { position, forward, charges, drilling } = this.pilot
    if (!charges || drilling) return null
    const reach = this.obstacles.distance(position, forward, drillReach)
    return this.enemies.find(enemy => enemy.inDrillPath(position, forward, reach)) ?? null
  }

  update(input: Input, delta: number) {
    this.elapsed += delta
    const previousWave = this.waveNumber
    const arrival = this.reinforcements.arrive(this.elapsed, this.enemies.length)
    if (arrival) {
      if (this.waveNumber !== previousWave) this.sound.play('wave')
      this.enemies.push(arrival)
      this.group.add(arrival.body)
    }
    this.chainTime -= delta
    if (this.chainTime <= 0) this.combo = 0
    this.hit = Math.max(0, this.hit - delta * 6.5)
    this.kill = Math.max(0, this.kill - delta * 2)
    this.pilot.drill(input.takeDrills())
    const tracking = input.held('KeyR')
    if (!tracking || this.pilot.drilling) this.locked = null
    else if (!this.trackingHeld) this.locked = this.selectTrack()
    else if (this.locked && !this.visible(this.locked)) this.locked = null
    this.trackingHeld = tracking
    this.pilot.update(input, this.locked?.position ?? null, delta)
    this.pilot.follow(delta, this.elapsed)
    const slam = this.pilot.takeSlam()
    if (slam) this.slam(slam)
    const wreck = this.pilot.takeWreck()
    if (wreck) this.effects.spray(wreck, 44, 1.15)
    for (let index = this.enemies.length - 1; index >= 0; index--) {
      const enemy = this.enemies[index]
      enemy.advance(this.elapsed, delta, this.pilot, this.obstacles)
      if (enemy.shedding(delta)) this.effects.spray(enemy.position, 3, .52)
      if (enemy.intangible) continue
      if (enemy.tough) this.collide(enemy)
      else if (this.pilot.drilling && enemy.position.distanceTo(this.pilot.position) < enemy.drillRadius && this.visible(enemy)) {
        this.destroy(enemy, 'drill')
      } else if (enemy.diving && enemy.position.distanceTo(this.pilot.position) < enemy.drillRadius * .87) this.pilot.damage()
    }
    this.advanceShots(delta)
    if (!this.enemies.length && this.reinforcements.exhausted) {
      this.finale += delta
      this.pilot.immune = Math.max(this.pilot.immune, 1)
    }
    this.course.beat = this.beat
    // Each boss says how hard her swarm presses in on you and how often it dives.
    this.course.press = this.boss?.press ?? 0
    this.course.focus.lerp(this.pilot.position, 1 - Math.exp(-delta * 1.3))
    if (this.boss?.hunting) this.flock.hasten(this.elapsed)
    this.flock.update(this.elapsed, this.pilot, this.obstacles, Math.max(this.reinforcements.pressure, this.boss?.dives ?? 0))
    // Stunned bugs are left out of every attack.
    this.boss?.update(this.elapsed, this.beat, this.enemies.filter(enemy => !enemy.stunned), this.pilot)
    const { reign } = this
    if (reign.stage === 'fallen' && reign.dying && !reign.conductor?.aftermath(this.elapsed, this.pilot)) this.reign = { ...reign, dying: false }
    this.rockets.update(delta, this.pilot, this.obstacles)
    if (this.purge.length && (this.purgeDelay -= delta) <= 0) {
      this.purgeDelay = .07
      const next = this.purge.pop()!
      if (next.health) this.destroy(next, 'laser', true)
    }
    this.barrage.update(this.elapsed, delta, this.enemies, this.pilot, this.obstacles, this.sound, this.reinforcements.pressure)
    const free = this.enemies.filter(enemy => !enemy.stunned)
    this.tractor.update(this.elapsed, delta, free, this.pilot, this.obstacles, this.sound)
    this.snares.update(this.elapsed, delta, free, this.pilot, this.obstacles, this.sound, enemy => this.tractor.busy(enemy))
    this.lunges.update(this.elapsed, free, this.pilot, this.obstacles, this.sound)
    this.captives.update(this.elapsed)
    this.drillTarget = this.checkDrill()
    this.shotDelay -= delta
    const firing = this.pilot.lives > 0 && !this.pilot.drilling && (input.fire || input.held('KeyJ'))
    const { upgrade } = this.pilot
    // A beam cannot keep up where you are swept along; there it fires as a very quick gun instead.
    const beaming = upgrade === 'AA' && !this.boss?.gunnery
    this.beam(firing && beaming, delta)
    if (firing && !beaming && this.shotDelay <= 0) this.shoot(!upgrade ? plain : upgrade === 'AA' ? { ...plain, rate: 1.7 } : guns[upgrade])
    this.pickups.update(this.pilot, this.obstacles, delta)
    this.effects.update(delta)
  }
}
