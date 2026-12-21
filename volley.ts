import * as THREE from 'three'
import { glow } from './models'
import type { Flight } from './flight'
import type { Obstacles } from './orbit'
import { captorKind, type Raider } from './swarm'
import type { Sound } from './sound'

const { Vector3, Mesh, MeshBasicMaterial } = THREE
const UP = new Vector3(0, 1, 0)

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

export class Barrage {
  private bolts: Bolt[] = []
  private charging = new Map<Raider, number>()
  private recentVelocity = new Vector3()
  private ready = .24

  constructor(private group: THREE.Group) {}

  /**
   * Every bug fires the same bolt at the same speed; what differs is how many and where.
   * Wasp: one, straight at you. Beetle: one, at where you will be. Moth: three in a fan.
   * Hornet: two side by side, passing either side of you. Dragonfly: three in a row, one after another.
   */
  private fire(enemy: Raider, pilot: Flight, obstacles: Obstacles) {
    const direction = pilot.position.clone().sub(enemy.position)
    const side = new Vector3().crossVectors(direction, UP)
    if (side.lengthSq() < .01) side.set(1, 0, 0)
    // Each shot: where it starts relative to the bug, and where it is aimed relative to that start.
    const shots: { from: THREE.Vector3, aim: THREE.Vector3 }[] = []
    const centre = new Vector3()
    if (enemy.species === 'beetle') {
      const turn = leadTurn(direction, this.recentVelocity, pilot.velocity, speed)
      if (turn) direction.copy(turn)
      else direction.addScaledVector(pilot.velocity, leadTime(direction, pilot.velocity, speed))
      shots.push({ from: centre, aim: direction })
    } else if (enemy.species === 'moth') {
      side.setLength(Math.max(14, direction.length() * .15))
      shots.push({ from: centre, aim: direction }, { from: centre, aim: direction.clone().add(side) }, { from: centre, aim: direction.clone().sub(side) })
    } else if (enemy.species === 'hornet') {
      // Parallel, so the gap between them stays the same all the way: holding still is safe, a small sidestep is not.
      side.setLength(bracket)
      shots.push({ from: side.clone(), aim: direction }, { from: side.clone().negate(), aim: direction.clone() })
    } else if (enemy.species === 'dragonfly') {
      const back = direction.clone().setLength(-streamGap)
      for (let shot = 0; shot < 3; shot++) shots.push({ from: back.clone().multiplyScalar(shot), aim: direction.clone() })
    } else shots.push({ from: centre, aim: direction })
    for (const { from, aim } of shots) {
      const start = from.add(enemy.position)
      const reach = aim.length() + 120
      const remaining = obstacles.distance(start, aim.normalize(), reach)
      const mesh = plasma.clone()
      mesh.position.copy(start)
      mesh.lookAt(start.clone().add(aim))
      this.group.add(mesh)
      this.bolts.push({ mesh, velocity: aim.multiplyScalar(speed), remaining })
    }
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
    const offset = new Vector3()
    const eligible = (enemy: Raider) => {
      // Captors use beams, and the boss conducts her own fire and her drones'.
      if (captorKind[enemy.species] || enemy.species === 'queen' || enemy.species === 'midge') return false
      offset.subVectors(enemy.position, pilot.position)
      if (frontIncoming && offset.dot(pilot.forward) <= 0) return false
      const distance = offset.length()
      return distance > 42 && distance < 720 && obstacles.distance(pilot.position, offset.normalize(), distance) >= distance - 2
    }
    for (const [enemy, launch] of this.charging) {
      if (!enemy.health || !eligible(enemy)) this.charging.delete(enemy)
      else if (time >= launch) {
        if (offset.dot(pilot.forward) > 0) frontIncoming = true
        this.fire(enemy, pilot, obstacles)
        sound.play('volley')
        enemy.readyAt = time + 1.24 - pressure * .34
        this.charging.delete(enemy)
      }
    }
    if (time >= this.ready) {
      let shooter: Raider | undefined
      let priority = Infinity
      for (const enemy of enemies) {
        if (this.charging.has(enemy) || enemy.readyAt > time || !eligible(enemy)) continue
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
