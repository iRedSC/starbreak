import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  RingGeometry,
  Vector3,
} from 'three'
import type { Flight } from './flight'
import type { Kind } from './lives'
import type { Obstacles } from './orbit'
import { captive, repairPod } from './models'

export type PickupKind = 'repair' | 'rescueA' | 'rescueB' | 'rescueC'

type PickupSpec = {
  model: Object3D
  color: Color
  available: (pilot: Flight) => boolean
  collect: (pilot: Flight) => boolean
  /** How close you must pass before it starts flying to you. */
  magnetRange: number
  /** Seconds before it blinks out if left alone. */
  lifetime: number
  /** Billboards face the camera; ships keep the camera's heading so you see them from behind, like your own. */
  size: number
}

/** A stolen ship set free: it never expires and comes to you from anywhere it can see you. */
function rescue(kind: Kind, color: number): PickupSpec {
  return {
    model: captive,
    color: new Color(color),
    available: (pilot) => pilot.lives > 0,
    collect: (pilot) => pilot.rescue(kind),
    magnetRange: Infinity,
    lifetime: Infinity,
    size: 1,
  }
}

const specs: Record<PickupKind, PickupSpec> = {
  repair: {
    model: repairPod,
    color: new Color(0x9aff56),
    available: (pilot) => pilot.canRepair,
    collect: (pilot) => pilot.repair(),
    magnetRange: 54,
    lifetime: 15,
    size: 1,
  },
  rescueA: rescue('A', 0xffa733),
  rescueB: rescue('B', 0xb8ff5a),
  rescueC: rescue('C', 0xff6fb1),
}

const blinkWarning = 2.5
const magnetSmoothing = 8
const collectRadius = 6
const pickupDrag = 2.2
const scatterSpeed = 7

const burstCount = 22
const burstDuration = 0.6
const burstSpeed = 46
const burstDrag = 4
const ringDuration = 0.34
const ringGrowth = 7
const ringOpacity = 0.9

type Pickup = {
  kind: PickupKind
  body: Object3D
  anchor: Vector3
  velocity: Vector3
  age: number
  pull: number
}

const span = new Vector3()
const closest = new Vector3()

function distanceToSegment(start: Vector3, end: Vector3): number {
  span.subVectors(end, start)
  const lengthSquared = span.lengthSq()
  const fraction = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, -start.dot(span) / lengthSquared))
  return closest.copy(start).addScaledVector(span, fraction).length()
}

class Burst {
  readonly points: Points<BufferGeometry, PointsMaterial>
  readonly ring: Mesh<RingGeometry, MeshBasicMaterial>
  private age = 0

  constructor(origin: Vector3, color: Color, ring: RingGeometry) {
    const directions = Array.from({ length: burstCount }, () => new Vector3().randomDirection().multiplyScalar(.35 + Math.random() * .65))
    const sparkle = { color, transparent: true, depthWrite: false, blending: AdditiveBlending } as const
    this.points = new Points(new BufferGeometry().setFromPoints(directions), new PointsMaterial({ ...sparkle, size: .52 }))
    this.points.position.copy(origin)
    this.ring = new Mesh(ring, new MeshBasicMaterial(sparkle))
    this.ring.position.copy(origin)
  }

  update(delta: number, camera: PerspectiveCamera) {
    this.age += delta
    const life = Math.min(1, this.age / burstDuration)
    this.points.scale.setScalar(burstSpeed * (1 - Math.exp(-burstDrag * this.age)) / burstDrag)
    this.points.material.opacity = (1 - life) ** 2
    const ring = Math.min(1, this.age / ringDuration)
    this.ring.scale.setScalar(.5 + ring * ringGrowth)
    this.ring.material.opacity = (1 - ring) * ringOpacity
    this.ring.quaternion.copy(camera.quaternion)
    return this.age < burstDuration
  }

  dispose() {
    this.points.geometry.dispose()
    this.points.material.dispose()
    this.ring.material.dispose()
  }
}

export class Pickups extends Group {
  private pickups: Pickup[] = []
  private bursts: Burst[] = []
  private ringGeometry = new RingGeometry(0.85, 1, 40)
  private previousPilot = new Vector3()
  private previousAnchor = new Vector3()
  private toPilot = new Vector3()
  private relativeStart = new Vector3()
  private relativeEnd = new Vector3()

  /** Whether any pickup of this kind is still waiting to be collected. */
  has(kind: PickupKind) { return this.pickups.some(pickup => pickup.kind === kind) }

  drop(kind: PickupKind, position: Vector3) {
    const body = specs[kind].model.clone()
    body.position.copy(position)
    this.add(body)
    const velocity = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(scatterSpeed)
    this.pickups.push({ kind, body, anchor: position.clone(), velocity, age: 0, pull: 0 })
  }

  update(pilot: Flight, obstacles: Obstacles, delta: number) {
    this.previousPilot.copy(pilot.position).addScaledVector(pilot.velocity, -delta)
    for (let index = this.pickups.length - 1; index >= 0; index--) {
      if (!this.step(this.pickups[index], pilot, obstacles, delta)) this.release(index)
    }
    for (let index = this.bursts.length - 1; index >= 0; index--) {
      const burst = this.bursts[index]
      if (burst.update(delta, pilot.camera)) continue
      this.remove(burst.points, burst.ring)
      burst.dispose()
      this.bursts.splice(index, 1)
    }
  }

  dispose() {
    this.clear()
    for (const burst of this.bursts) burst.dispose()
    this.bursts = []
    this.pickups = []
    this.ringGeometry.dispose()
  }

  private step(pickup: Pickup, pilot: Flight, obstacles: Obstacles, delta: number): boolean {
    pickup.age += delta
    const spec = specs[pickup.kind]
    this.previousAnchor.copy(pickup.anchor)
    const distance = this.toPilot.subVectors(pilot.position, pickup.anchor).length()
    this.toPilot.normalize()
    const attracted = spec.available(pilot) && (pickup.pull > 0 || distance <= spec.magnetRange) &&
      obstacles.distance(pickup.anchor, this.toPilot, distance) >= distance
    if (attracted) {
      pickup.pull += (1 - pickup.pull) * (1 - Math.exp(-magnetSmoothing * delta))
      const pursuit = this.toPilot.multiplyScalar(100 + 120 * pickup.pull).add(pilot.velocity)
      pickup.velocity.lerp(pursuit, 1 - Math.exp(-16 * delta))
    } else {
      if (pickup.age >= spec.lifetime) return false
      if (pickup.pull > 0) pickup.velocity.clampLength(0, scatterSpeed)
      pickup.pull = 0
      pickup.velocity.multiplyScalar(Math.exp(-pickupDrag * delta))
    }
    pickup.anchor.addScaledVector(pickup.velocity, delta)
    obstacles.repel(pickup.anchor, pickup.velocity, 1)

    if (attracted && this.passes(pickup, pilot) && spec.collect(pilot)) {
      const burst = new Burst(pickup.anchor, spec.color, this.ringGeometry)
      this.bursts.push(burst)
      this.add(burst.points, burst.ring)
      return false
    }

    this.place(pickup, pilot)
    return true
  }

  private passes(pickup: Pickup, pilot: Flight): boolean {
    this.relativeStart.subVectors(this.previousPilot, this.previousAnchor)
    this.relativeEnd.subVectors(pilot.position, pickup.anchor)
    return distanceToSegment(this.relativeStart, this.relativeEnd) < collectRadius
  }

  private place(pickup: Pickup, pilot: Flight) {
    const { body, anchor, age, pull } = pickup
    const { lifetime, size } = specs[pickup.kind]
    body.position.set(anchor.x, anchor.y + Math.sin(age * 3) * 0.6, anchor.z)
    body.scale.setScalar(size * (1 + Math.sin(age * 5) * 0.06 + pull * 0.2))
    body.quaternion.copy(pilot.camera.quaternion)
    body.visible = pull > 0 || age < lifetime - blinkWarning || Math.floor(age * 8) % 2 === 0
  }

  private release(index: number) {
    const [{ body }] = this.pickups.splice(index, 1)
    this.remove(body)
  }
}
