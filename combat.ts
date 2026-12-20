import * as THREE from 'three'
import { drillReach, Flight, Input } from './flight'
import { createSwarm, Raider, Reinforcements } from './swarm'
import { Obstacles } from './orbit'
import { Sound } from './sound'
import { Barrage } from './volley'
import { glow } from './models'
import { Wreckage } from './wreckage'
import { Pickups } from './pickups'
import { Tractor } from './tractor'

const { Vector3 } = THREE

const boltSpeed = 355
/** Bugs inside this take a hit from a slam; bolts are erased only inside the smaller radius. */
const slamReach = 95
const slamClear = 70
/**
 * Share of a repair drop each kill earns, by lives left. Full health earns nothing;
 * the last life earns one drop per five kills. Shares add up, so drops never depend on luck.
 */
const repairShare = [0, .2, .1, .05, .02, 0] as const
const boltRange = 620
const tracer = new THREE.Group()
const streak = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -.5)
for (const [color, width, opacity] of [[0xecffff, .27, 1], [0x00cfff, .82, .44]]) {
  const beam = new THREE.Mesh(streak, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }))
  beam.scale.set(width, width, 12)
  tracer.add(beam)
}
glow(tracer, 0x12cfff, 5, [0, 0, 0])
type Shot = { mesh: THREE.Group, path: THREE.Ray, limit: number, traveled: number }

export class Combat {
  enemies = createSwarm()
  private reinforcements = new Reinforcements(this.enemies.length)
  readonly totalEnemies = this.enemies.length + this.reinforcements.total
  get defeated() { return this.totalEnemies - this.reinforcements.pending - this.enemies.length }
  get waveNumber() { return this.reinforcements.waveNumber }
  get waveCount() { return this.reinforcements.waveCount }
  private finale = 0
  get cleared() { return this.finale >= .68 }
  private effects = new Wreckage()
  private pickups = new Pickups()
  private shots: Shot[] = []
  private hitbox = new THREE.Sphere()
  private contact = new Vector3()
  private group = new THREE.Group()
  private barrage = new Barrage(this.group)
  private tractor = new Tractor(this.group)
  private repairMeter = 0
  private shotDelay = 0
  private trackingHeld = false
  private chainTime = 0
  private elapsed = 0
  private cannon = 1
  locked: Raider | null = null
  drillTarget: Raider | null = null
  score = 0
  combo = 0
  hit = 0
  kill = 0
  pauseFrame = 0

  constructor(private scene: THREE.Scene, private pilot: Flight, private obstacles: Obstacles, private sound: Sound) {
    this.scene.add(this.group)
    this.group.add(this.effects, this.pickups)
    for (const enemy of this.enemies) this.group.add(enemy.body)
  }

  dispose() {
    this.scene.remove(this.group)
    this.effects.dispose()
    this.pickups.dispose()
    this.tractor.dispose()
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

  private shoot() {
    const { camera, forward, model } = this.pilot
    this.shotDelay = .255 - this.pilot.speedFraction * .063
    this.sound.play('shoot')
    this.cannon *= -1
    const source = model.ship.localToWorld(new Vector3(this.cannon * 4.4, 0, -.2))
    const aim = camera.position.clone().addScaledVector(forward, this.obstacles.distance(camera.position, forward, 240))
    const heading = aim.sub(source).normalize()
    this.launch(source, heading)
    // Each wingman fires alongside you, parallel to your shot.
    for (const mount of this.pilot.escorts) this.launch(model.ship.localToWorld(mount.clone().setZ(-.2)), heading)
  }

  private launch(source: THREE.Vector3, heading: THREE.Vector3) {
    const mesh = tracer.clone()
    mesh.position.copy(source)
    mesh.lookAt(source.clone().add(heading))
    mesh.scale.z = .05
    const path = new THREE.Ray(source, heading.clone())
    const limit = this.obstacles.distance(source, path.direction, boltRange)
    this.group.add(mesh)
    this.shots.push({ mesh, path, limit, traveled: 0 })
  }

  private advanceShots(delta: number) {
    for (let index = this.shots.length - 1; index >= 0; index--) {
      const shot = this.shots[index]
      const { mesh, path, limit } = shot
      let distance = Math.min(boltSpeed * delta, limit - shot.traveled)
      let target: Raider | undefined
      for (const enemy of this.enemies) {
        this.hitbox.set(enemy.position, enemy.radius * .83)
        const inside = this.hitbox.containsPoint(path.origin)
        if (!inside && !path.intersectSphere(this.hitbox, this.contact)) continue
        const entry = inside ? 0 : path.origin.distanceTo(this.contact)
        if (entry > distance) continue
        distance = entry
        target = enemy
      }
      shot.traveled += distance
      path.origin.addScaledVector(path.direction, distance)
      mesh.position.copy(path.origin)
      mesh.scale.z = Math.min(1, shot.traveled / 12)
      if (!target && shot.traveled < limit) continue
      mesh.removeFromParent()
      this.shots.splice(index, 1)
      if (target) {
        this.hit = 1
        if (target.strike()) this.destroy(target, 'laser')
        else {
          this.sound.play('hit')
          this.effects.breakWing(target)
          this.effects.spray(mesh.position, 12, .65)
        }
      } else if (limit < boltRange) this.effects.spray(mesh.position, 5, .5)
    }
  }

  private destroy(target: Raider, method: 'laser' | 'drill') {
    const drilled = method === 'drill'
    this.hit = this.kill = 1
    this.pauseFrame = Math.max(this.pauseFrame, drilled ? .095 : .042)
    if (drilled) this.pilot.impact(1)
    this.sound.play('kill')
    this.combo = this.chainTime > 0 ? Math.min(8, this.combo + 1) : 1
    this.chainTime = 3.2
    this.score += (drilled ? 250 : this.pilot.drifting ? 150 : 100) * this.combo
    this.effects.explode(target, this.pilot.camera.quaternion, drilled)
    target.dispose()
    this.enemies.splice(this.enemies.indexOf(target), 1)
    if (this.tractor.release(target)) this.pickups.drop('rescue', target.position)
    this.repairMeter += repairShare[this.pilot.lives]
    if (this.repairMeter >= 1) {
      this.repairMeter -= 1
      this.pickups.drop('repair', target.position)
    }
    if (this.locked === target) this.locked = null
    if (this.drillTarget === target) this.drillTarget = null
  }

  private slam(center: THREE.Vector3) {
    this.pauseFrame = Math.max(this.pauseFrame, .14)
    this.effects.burst(center, this.pilot.camera.quaternion, slamReach)
    for (const bolt of this.barrage.clear(center, slamClear)) this.effects.spray(bolt, 8, .7)
    for (const enemy of [...this.enemies]) {
      if (enemy.position.distanceTo(center) > slamReach) continue
      this.hit = 1
      if (enemy.strike()) this.destroy(enemy, 'drill')
      else {
        this.effects.breakWing(enemy)
        this.effects.spray(enemy.position, 14, .8)
      }
    }
  }

  private checkDrill() {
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
      if (this.pilot.drilling && enemy.position.distanceTo(this.pilot.position) < enemy.drillRadius && this.visible(enemy)) {
        this.destroy(enemy, 'drill')
      } else if (enemy.diving && enemy.position.distanceTo(this.pilot.position) < enemy.drillRadius * .87) this.pilot.damage()
    }
    this.advanceShots(delta)
    if (!this.enemies.length && this.reinforcements.exhausted) {
      this.finale += delta
      this.pilot.immune = Math.max(this.pilot.immune, 1)
    }
    this.barrage.update(this.elapsed, delta, this.enemies, this.pilot, this.obstacles, this.sound, this.reinforcements.pressure)
    this.tractor.update(this.elapsed, delta, this.enemies, this.pilot, this.obstacles, this.sound)
    this.drillTarget = this.checkDrill()
    this.shotDelay -= delta
    if (this.pilot.lives && !this.pilot.drilling && (input.fire || input.held('KeyJ')) && this.shotDelay <= 0) this.shoot()
    this.pickups.update(this.pilot, this.obstacles, delta)
    this.effects.update(delta)
  }
}
