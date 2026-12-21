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
import { Boss, type Conductor, type Kit, type Part, type Target } from './boss'
import { Matriarch } from './matriarch'
import { Rockets } from './rockets'
import { hauler } from './orbit'
import { Snares } from './snare'
import type { Upgrade } from './upgrades'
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
 * A fallen boss's `remains` play out the rest of her death, and are null once they have.
 */
type Reign =
  | { stage: 'none' }
  | { stage: 'fighting', conductor: Conductor }
  | { stage: 'fallen', remains: Conductor | null }
/** What landed a blow on a boss's part: it decides the hitch and whether a break gives a boost back. */
type Blow = 'shot' | 'drill' | 'slam'
/** The most bugs alive at once when a level does not say. */
const usualCrowd = 16

/** Bugs this close to a slammed orb take a hit: the damage stays local, so you still have to fly to the fight. The shock ring grows to exactly this. */
const slamReach = 220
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
 * `rate` multiplies fire rate, `fan` is how many shots leave at once, `size` scales the shot and
 * how easily it connects, `damage` is hits per shot, a piercing shot carries on through anything
 * it kills, `speed` is how fast shots fly, `range` how far, and `jitter` is random scatter in radians.
 */
type Gun = { rate: number, fan: number, size: number, damage: number, pierce: boolean, speed: number, range: number, jitter: number }
const plain: Gun = { rate: 1, fan: 1, size: 1, damage: 1, pierce: false, speed: 355, range: boltRange, jitter: 0 }
/** Every upgrade but AA is a cannon; mixes combine what their two halves do. AA is the laser. */
const guns: Record<Exclude<Upgrade, 'AA'>, Gun> = {
  // A stream: a quarter faster, but it scatters and falls short, so it wants you close.
  A: { ...plain, rate: 1.25, jitter: .02, range: 430 },
  // A fan: covers a crowd, but only one shot in three lands on a single bug and it fires slower.
  B: { ...plain, rate: .65, fan: 3 },
  // Slugs: two hits each and forgiving to aim, but slow to fire, slow to arrive, and wasted on one-hit bugs.
  C: { ...plain, rate: .55, size: 2.2, damage: 2, speed: 250 },
  AB: { ...plain, rate: .85, fan: 3, jitter: .02, range: 430 },
  AC: { ...plain, rate: .62, size: 2.2, damage: 2, speed: 250, jitter: .012, range: 430 },
  BB: { ...plain, rate: .65, fan: 5 },
  BC: { ...plain, rate: .45, fan: 3, size: 2.2, damage: 2, speed: 250 },
  CC: { ...plain, rate: .4, size: 3.4, damage: 3, pierce: true, speed: 220 },
}
/** Radians between neighbouring shots of a fan. */
const fanStep = .1
const rescues = { A: 'rescueA', B: 'rescueB', C: 'rescueC' } as const
/** Hits a drill does to a boss, which it cannot kill outright. */
const drillOnBoss = 4
/** Hits a drill does to a boss's part, such as a joint: enough to nearly break an ankle on its own. */
const drillOnPart = 5
/** A slam's shock runs through metal: a boss's parts this much further out than the bugs it reaches are rattled for this many hits. */
const slamOnPart = { reach: 280, damage: 4 }
/**
 * The laser has to dwell. It lands its first hit only after this long on one bug, then each further
 * hit on that same bug comes sooner, down to a floor. Sweeping it across a swarm does nothing;
 * holding it on one tough bug beats the plain gun.
 */
const laserFirst = .3
const laserFaster = .6
const laserFloor = .16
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
type Shot = { mesh: THREE.Group, path: THREE.Ray, limit: number, traveled: number, gun: Gun, spent: Set<Target> }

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
  /** The boss's pieces that can be hit and locked onto right now, besides her body. */
  get parts() { return this.boss?.parts ?? [] }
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
    const dying = this.reign.stage === 'fallen' && this.reign.remains !== null
    return this.finale >= .68 && !dying && !Object.values(rescues).some(kind => this.pickups.has(kind))
  }
  get time() { return this.elapsed }
  bestChain = 0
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
  /** The bug the laser is dwelling on, how long since its last hit there, and how long the next hit takes. */
  private laserTarget: Target | null = null
  private laserCharge = 0
  private laserNeed = laserFirst
  private laserHum = 0
  private shotDelay = 0
  private trackingHeld = false
  private chainTime = 0
  private elapsed = 0
  private cannon = 0
  locked: Target | null = null
  drillTarget: Target | null = null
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
    if (this.reign.stage === 'fallen') this.reign.remains?.dispose()
    this.rockets.dispose()
    this.captives.dispose()
    for (const enemy of this.enemies) enemy.dispose()
    this.pilot.dispose()
  }

  idle(time: number) {
    for (const enemy of this.enemies) enemy.idle(time, this.pilot.position)
  }

  /** Everything a weapon can hit right now: every bug, and any parts of the boss's. */
  private get targets(): readonly Target[] {
    const parts = this.boss?.parts
    return parts?.length ? [...this.enemies, ...parts] : this.enemies
  }

  private visible(enemy: Target) {
    const offset = enemy.position.clone().sub(this.pilot.position)
    const distance = offset.length()
    return this.obstacles.distance(this.pilot.position, offset.normalize(), distance) >= distance - 2
  }

  private selectTrack() {
    const { forward, camera } = this.pilot
    let best = Infinity, chosen: Target | null = null
    for (const enemy of this.targets) {
      // Nothing to lock onto behind armour.
      if (!(enemy instanceof Raider) && enemy.armoured) continue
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
    this.sound.play(gun.size > 1 ? 'heavy' : 'shoot')
    const aim = camera.position.clone().addScaledVector(forward, this.obstacles.distance(camera.position, forward, 240))
    const up = new Vector3(0, 1, 0).applyQuaternion(rotation)
    // Each volley takes the next `fan` muzzles in the order the ship lists them, left to right: with as many
    // barrels as shots in a fan, every shot leaves the barrel that points its way.
    const first = this.cannon++ * gun.fan
    for (let shot = 0; shot < gun.fan; shot++) {
      const source = model.ship.localToWorld(muzzles[(first + shot) % muzzles.length].clone())
      // A fan spreads left and right of where you are aiming; its middle shot goes straight there.
      const heading = aim.clone().sub(source).normalize().applyAxisAngle(up, (shot - (gun.fan - 1) / 2) * fanStep)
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
  private firstHit(path: THREE.Ray, reach: number, pad = 0, skip?: ReadonlySet<Target>) {
    let target: Target | undefined
    for (const enemy of this.targets) {
      if (skip?.has(enemy)) continue
      // A bug's shape is rounder than its radius; a part's radius is its true size.
      this.hitbox.set(enemy.position, (enemy instanceof Raider ? enemy.radius * .83 : enemy.radius) + pad)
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
  private strike(target: Target, at: THREE.Vector3, damage = 1, blow: Blow = 'shot') {
    if (target instanceof Raider ? target.shielded : target.armoured) return this.clink(at)
    if (!(target instanceof Raider)) return this.strikePart(target, at, damage, blow)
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

  /** Hits on a boss's part. It shows them itself; breaking one scores like a kill and chains. */
  /** A hit on shut armour: a dull clink and a few pale sparks, and no hit marker, so it never reads as damage. */
  private clink(at: THREE.Vector3) {
    this.sound.play('tally')
    this.effects.spray(at, 4, .3)
    return false
  }

  private strikePart(part: Part, at: THREE.Vector3, damage: number, blow: Blow) {
    this.hit = 1
    if (!part.strike(damage, at)) return false
    this.kill = 1
    this.pauseFrame = Math.max(this.pauseFrame, blow === 'drill' ? .095 : .06)
    this.pilot.impact(blow === 'drill' ? 1.4 : .8)
    // Breaking something with a drill gives a boost back; a slam has already refilled them all.
    if (blow === 'drill') this.pilot.refund()
    this.combo = this.chainTime > 0 ? Math.min(8, this.combo + 1) : 1
    this.bestChain = Math.max(this.bestChain, this.combo)
    this.chainTime = 3.2
    this.score += part.worth * this.combo
    if (this.locked === part) this.locked = null
    if (this.drillTarget === part) this.drillTarget = null
    if (this.laserTarget === part) this.laserTarget = null
    return true
  }

  /**
   * The AA weapon: a continuous beam. It hits where you point with no travel time, but it must
   * stay on one bug to hurt it, and hurts it faster the longer it stays.
   */
  private beam(firing: boolean, delta: number) {
    this.lance.visible = this.scorch.visible = firing
    this.laserHum -= delta
    if (!firing) {
      this.laserTarget = null
      return
    }
    const { camera, forward, model, muzzles } = this.pilot
    const source = model.ship.localToWorld(muzzles[0].clone())
    const aim = camera.position.clone().addScaledVector(forward, this.obstacles.distance(camera.position, forward, 240))
    const path = new THREE.Ray(source, aim.sub(source).normalize())
    const open = this.obstacles.distance(source, path.direction, laserRange)
    const { target = null, reach } = this.firstHit(path, open)
    // The beam bursts any seeker pod it crosses and carries on.
    while (this.shootDown(path, reach, 2) !== null) this.hit = 1
    if (target !== this.laserTarget) {
      this.laserTarget = target
      this.laserCharge = 0
      this.laserNeed = laserFirst
    }
    // The beam mesh trails back from its far end to the emitter.
    const end = path.at(reach, this.contact)
    this.lance.position.copy(end)
    this.lance.lookAt(end.clone().add(path.direction))
    // How wound-up the beam is on this bug: it thickens as its hits come faster, and the burn swells until each one lands.
    const wound = target ? (laserFirst - this.laserNeed) / (laserFirst - laserFloor) : 0
    const flicker = 1 + .12 * Math.sin(this.elapsed * 90)
    this.lance.scale.set(flicker * (.7 + wound * 1.1), flicker * (.7 + wound * 1.1), reach)
    this.scorch.position.copy(end)
    this.scorch.scale.setScalar(target ? 7 + 16 * this.laserCharge / this.laserNeed : reach < laserRange ? 7 : 0)
    if (this.laserHum <= 0) {
      this.laserHum = .16
      this.sound.play('laser')
    }
    if (!target) {
      if (reach < laserRange && Math.random() < delta * 40) this.effects.spray(end, 2, .4)
      return
    }
    this.laserCharge += delta
    if (this.laserCharge < this.laserNeed) return
    this.laserCharge = 0
    this.laserNeed = Math.max(laserFloor, this.laserNeed * laserFaster)
    if (this.strike(target, end.clone())) this.laserTarget = null
  }

  private advanceShots(delta: number) {
    for (let index = this.shots.length - 1; index >= 0; index--) {
      const shot = this.shots[index]
      const { mesh, path, limit, gun } = shot
      const struck = this.firstHit(path, Math.min(gun.speed * delta, limit - shot.traveled), (gun.size - 1) * 2.5, shot.spent)
      // A seeker pod in the way is shot down, and stops the shot unless it pierces.
      const pod = this.shootDown(path, struck.reach, gun.size)
      const distance = pod ?? struck.reach
      const target = pod === null ? struck.target : undefined
      shot.traveled += distance
      path.origin.addScaledVector(path.direction, distance)
      mesh.position.copy(path.origin)
      mesh.scale.z = Math.min(1, shot.traveled / 12)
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
    this.hit = this.kill = 1
    // A short hitch for weight. Longer ones read as the game hanging.
    this.pauseFrame = Math.max(this.pauseFrame, .1)
    this.pilot.impact(2.4)
    this.sound.play('roar')
    this.sound.play('slam')
    this.score += 5000
    const facing = this.pilot.camera.quaternion
    this.effects.explode(queen, facing, true)
    this.effects.burst(queen.position, facing, 300)
    queen.dispose()
    this.enemies.splice(this.enemies.indexOf(queen), 1)
    const conductor = this.boss
    conductor?.fall()
    this.reign = { stage: 'fallen', remains: conductor }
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

  private slam(center: THREE.Vector3) {
    this.pauseFrame = Math.max(this.pauseFrame, .14)
    // The ring sweeps out to exactly the damage radius, so what you see it pass through is what was hit.
    this.effects.burst(center, this.pilot.camera.quaternion, slamReach)
    // Bugs first, so their sparks are never crowded out by a big barrage popping at once.
    for (const enemy of [...this.enemies]) {
      if (enemy.position.distanceTo(center) > slamReach) continue
      this.hit = 1
      if (enemy.strike()) this.destroy(enemy, 'drill')
      else {
        if (!enemy.tough) this.effects.breakWing(enemy)
        this.effects.spray(enemy.position, 14, .8)
      }
    }
    // A boss's parts in reach are rattled, the shock running out to each as a line of sparks.
    for (const part of [...this.boss?.parts ?? []]) {
      if (!part.health || part.armoured || part.position.distanceTo(center) > slamOnPart.reach + part.radius) continue
      for (let step = 1; step <= 5; step++) this.effects.spray(this.contact.lerpVectors(center, part.position, step / 6), 3, .55)
      this.strike(part, part.position.clone(), slamOnPart.damage, 'slam')
    }
    // Every enemy bolt, rocket and web anywhere is erased, and every bug left is stunned, its attack dropped.
    for (const bolt of this.barrage.clear(center, Infinity)) this.effects.spray(bolt, 4, .7)
    this.rockets.clear(center, Infinity)
    // Silk in the air comes apart too, in a pale puff.
    for (const web of this.snares.clear(center, Infinity)) this.effects.spray(web, 10, .5)
    this.boss?.shock({ center, hurt: slamReach, clear: Infinity })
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

  /**
   * Drilling into a boss's part, such as a joint: like drilling her, it does heavy damage and ricochets you
   * away at slam speed, still drilling, with a shock ring where you hit.
   */
  private drillInto(part: Part) {
    const { pilot } = this
    if (!pilot.drilling || !part.health) return
    const away = this.contact.subVectors(pilot.position, part.position)
    const shell = part.radius + 2.3
    if (away.length() >= shell) return
    away.normalize()
    pilot.position.copy(part.position).addScaledVector(away, shell)
    if (this.elapsed < this.bossGuard) return
    this.bossGuard = this.elapsed + .35
    pilot.ricochet(away.clone())
    // Armour throws you off with a clink and nothing more.
    if (part.armoured) {
      this.clink(pilot.position)
      return
    }
    this.pauseFrame = Math.max(this.pauseFrame, .08)
    this.effects.burst(pilot.position, pilot.camera.quaternion, 80)
    this.strike(part, pilot.position.clone(), drillOnPart, 'drill')
  }

  private checkDrill(): Target | null {
    const { position, forward, charges, drilling } = this.pilot
    if (!charges || drilling) return null
    const reach = this.obstacles.distance(position, forward, drillReach)
    const bug = this.enemies.find(enemy => enemy.inDrillPath(position, forward, reach))
    if (bug) return bug
    // A part holds still enough to treat as fixed for the moment a drill takes.
    return this.boss?.parts.find(part => {
      const offset = this.contact.subVectors(part.position, position)
      const along = THREE.MathUtils.clamp(offset.dot(forward), 0, reach)
      return part.health > 0 && !part.armoured && offset.addScaledVector(forward, -along).length() < part.radius + 2.3
    }) ?? null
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
      if (enemy.tough) this.collide(enemy)
      else if (this.pilot.drilling && enemy.position.distanceTo(this.pilot.position) < enemy.drillRadius && this.visible(enemy)) {
        this.destroy(enemy, 'drill')
      } else if (enemy.diving && enemy.position.distanceTo(this.pilot.position) < enemy.drillRadius * .87) this.pilot.damage()
    }
    for (const part of [...this.boss?.parts ?? []]) this.drillInto(part)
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
    if (reign.stage === 'fallen' && reign.remains && !reign.remains.aftermath(this.elapsed, this.pilot)) this.reign = { stage: 'fallen', remains: null }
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
    this.beam(firing && upgrade === 'AA', delta)
    if (firing && upgrade !== 'AA' && this.shotDelay <= 0) this.shoot(upgrade ? guns[upgrade] : plain)
    this.pickups.update(this.pilot, this.obstacles, delta)
    this.effects.update(delta)
  }
}
