import * as THREE from 'three'
import type { Flight } from './flight'
import { glow } from './models'
import type { Obstacles } from './orbit'
import type { Raider } from './swarm'
import type { Sound } from './sound'

const { Vector3 } = THREE

const firstThrow = 2.4
const windTime = 1.1
const restTime = 4.2
const lostSightRest = 1
/** Faster than your cruise (110 m/s) so holding a course gets you caught, slower than a boost (165) so a boost outruns it. */
export const snareSpeed = 140
const snareLife = 4.5
/** The three snares are never closer together than this many radians. */
const fanAngle = .23
/** A snare starts small and spreads open as it flies. */
const snareStart = 5
const snareFull = 14
const spreadTime = 1.2
const reach = 520

/** Everything a weaver's throwing can be doing. Its snares fly on their own once thrown. */
export type Loom =
  | { stage: 'resting', until: number }
  | { stage: 'winding', until: number }
  /** The instant after a throw; entering this stage is what launches the snares. */
  | { stage: 'thrown', until: number }

/** `free` is whether it can see you and is not busy with its tractor beam. */
export type LoomSignal = { time: number, free: boolean }

/** The only place a weaver's throwing changes stage. */
export function weave(loom: Loom, { time, free: sight }: LoomSignal): Loom {
  switch (loom.stage) {
    case 'resting':
      return time >= loom.until && sight ? { stage: 'winding', until: time + windTime } : loom
    case 'winding':
      if (!sight) return { stage: 'resting', until: time + lostSightRest }
      return time >= loom.until ? { stage: 'thrown', until: time + restTime } : loom
    case 'thrown':
      return time >= loom.until ? { stage: 'resting', until: time } : loom
    default:
      return loom satisfies never
  }
}

const web = new THREE.Mesh(
  new THREE.IcosahedronGeometry(1, 1),
  new THREE.MeshBasicMaterial({ color: 0xcfff8a, wireframe: true, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
)
web.add(new THREE.Mesh(new THREE.IcosahedronGeometry(.45, 0), new THREE.MeshBasicMaterial({ color: 0xf4ffd9, fog: false })))
glow(web, 0x9dff3c, 3.4, [0, 0, 0], .55)

/** `life` is how many seconds it flies before it comes apart. */
type Snare = { mesh: THREE.Object3D, velocity: THREE.Vector3, age: number, owner: Raider, life: number }

/**
 * Runs every weaver's wind-up and throw, and flies the snares. A snare does no damage: it webs your
 * ship so you can neither boost nor drill, which is what lets the weaver's tractor beam hold you.
 */
export class Snares {
  private looms = new Map<Raider, Loom>()
  private snares: Snare[] = []
  private origin = new Vector3()
  private aim = new Vector3()
  private side = new Vector3()
  private offset = new Vector3()

  constructor(private group: THREE.Group) {}

  /** Call when a bug dies: its snares in flight die with it. */
  release(enemy: Raider) {
    this.looms.delete(enemy)
    this.snares = this.snares.filter(snare => {
      if (snare.owner !== enemy) return true
      this.group.remove(snare.mesh)
      return false
    })
  }

  /** Tears apart every snare within `radius` of `center`, and returns where each one was. */
  clear(center: THREE.Vector3, radius: number) {
    const torn: THREE.Vector3[] = []
    this.snares = this.snares.filter(snare => {
      if (snare.mesh.position.distanceTo(center) > radius) return true
      this.group.remove(snare.mesh)
      torn.push(snare.mesh.position)
      return false
    })
    return torn
  }

  /**
   * Throws one snare for a thrower conducted from outside, like the matriarch spitting silk: from `origin`,
   * along `heading`, at `speed`, for at most `life` seconds.
   */
  fling(owner: Raider, origin: THREE.Vector3, heading: THREE.Vector3, speed = snareSpeed, life = snareLife) {
    const mesh = web.clone()
    mesh.position.copy(origin)
    this.group.add(mesh)
    this.snares.push({ mesh, velocity: heading.clone().setLength(speed), age: 0, owner, life })
  }

  dispose() {
    for (const snare of this.snares) this.group.remove(snare.mesh)
    this.snares = []
    this.looms.clear()
  }

  private throw(enemy: Raider, origin: THREE.Vector3, pilot: Flight) {
    const toPilot = this.aim.subVectors(pilot.position, origin)
    // How long a snare takes to meet you if you hold your course. If you are outrunning it, it never does, so aim as far ahead as a snare lives.
    const closing = snareSpeed ** 2 - pilot.velocity.lengthSq()
    const along = toPilot.dot(pilot.velocity)
    const flight = closing > 1 ? Math.min(snareLife, (along + Math.sqrt(along ** 2 + closing * toPilot.lengthSq())) / closing) : snareLife
    const aimAt = (lead: number) => toPilot.clone().addScaledVector(pilot.velocity, lead * flight).normalize()
    // One snare always goes where you are and one where you will be. The third depends on how far apart those are.
    const here = aimAt(0), there = aimAt(1)
    const apart = here.angleTo(there)
    let third: THREE.Vector3
    if (apart >= fanAngle * 2) third = aimAt(.5)
    else {
      // Close together: the third goes to the other side of you, so doubling back is covered too.
      const axis = apart > .03 ? this.side.crossVectors(there, here).normalize() : this.side.crossVectors(here, THREE.Object3D.DEFAULT_UP).cross(here).normalize()
      third = here.clone().applyAxisAngle(axis, fanAngle)
      // Barely moving at all: open the other two into a plain fan around you.
      if (apart <= .03) there.copy(here).applyAxisAngle(axis, -fanAngle)
    }
    const headings = [here, there, third]
    for (const heading of headings) {
      const mesh = web.clone()
      mesh.position.copy(origin)
      this.group.add(mesh)
      this.snares.push({ mesh, velocity: heading.multiplyScalar(snareSpeed), age: 0, owner: enemy, life: snareLife })
    }
  }

  /** `busy` says whether a weaver is committed to its tractor beam. It throws while resting or sighting, so a web sets up the beam. */
  update(time: number, delta: number, enemies: readonly Raider[], pilot: Flight, obstacles: Obstacles, sound: Sound, busy: (enemy: Raider) => boolean) {
    for (const enemy of enemies) {
      if (enemy.species !== 'weaver' || enemy.arriving) continue
      const before = this.looms.get(enemy) ?? { stage: 'resting', until: time + firstThrow }
      const origin = enemy.emitter(this.origin)
      const toPilot = this.offset.subVectors(pilot.position, origin)
      const range = toPilot.length()
      const sight = pilot.lives > 0 && range < reach && obstacles.distance(origin, toPilot.normalize(), range) >= range - 2
      const loom = weave(before, { time, free: sight && !busy(enemy) })
      this.looms.set(enemy, loom)
      if (loom.stage === 'winding' && before.stage !== 'winding') sound.play('lock')
      if (loom.stage === 'thrown' && before.stage === 'winding') {
        this.throw(enemy, origin, pilot)
        sound.play('snare')
      }
      if (loom.stage === 'winding') enemy.focus = 1 - (loom.until - time) / windTime
    }
    for (let index = this.snares.length - 1; index >= 0; index--) {
      const snare = this.snares[index]
      const { mesh, velocity } = snare
      snare.age += delta
      const speed = velocity.length()
      const blocked = obstacles.distance(mesh.position, this.aim.copy(velocity).normalize(), speed * delta) < speed * delta
      mesh.position.addScaledVector(velocity, delta)
      const radius = snareStart + (snareFull - snareStart) * Math.min(1, snare.age / spreadTime)
      mesh.scale.setScalar(radius * (1 + .06 * Math.sin(time * 9 + index)))
      mesh.rotation.x += delta * 1.3
      mesh.rotation.y += delta * 1.9
      const touching = mesh.position.distanceTo(pilot.position) < radius + 2.3
      if (!touching && !blocked && snare.age < snare.life) continue
      this.group.remove(mesh)
      this.snares.splice(index, 1)
      // It webs your ship, drilling or not. Only the shield after a hit keeps it off.
      if (touching) pilot.snare()
    }
  }
}
