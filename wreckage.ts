import {
  AdditiveBlending, Color, DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  Object3D, OctahedronGeometry, Quaternion, RingGeometry, Vector3,
} from 'three'
import { glow } from './models'
import type { Raider } from './swarm'

const sparkColors = [0xff4824, 0xffac23, 0xfff89f, 0xe9fdff].map(color => new Color(color))
const soot = new Color(0x483448)
const shards = new OctahedronGeometry()
const unlit = new MeshBasicMaterial()
const flare = new Group()
glow(flare, 0xff3b09, 108, [0, 0, 0])
glow(flare, 0xffc946, 64, [0, 0, 0])
glow(flare, 0xfffffb, 32, [0, 0, 0])
glow(flare, 0xffb768, 1, [0, 0, 0]).scale.set(145, 6, 1)
const ripple = new RingGeometry(.955, 1, 32)
const capacity = 640
type Chip = { position: Vector3, velocity: Vector3, rotation: Quaternion, color: Color, size: number, life: number }
type Fragment = { body: Object3D, velocity: Vector3, spin: number, life: number }
type Shock = { flash: Group, ring: Mesh<RingGeometry, MeshBasicMaterial>, age: number, power: number, glare: number }

export class Wreckage extends Group {
  private batch = new InstancedMesh(shards, unlit, capacity)
  private chips: Chip[] = []
  private fragments: Fragment[] = []
  private shocks: Shock[] = []
  private transform = new Object3D()

  constructor() {
    super()
    this.batch.frustumCulled = false
    this.batch.instanceMatrix.setUsage(DynamicDrawUsage)
    this.batch.count = 0
    this.add(this.batch)
  }

  spray(center: Vector3, count: number, power = 1) {
    for (let index = 0; index < count && this.chips.length < capacity; index++) {
      const velocity = new Vector3().randomDirection().multiplyScalar((28 + Math.random() * 91) * power)
      const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), velocity.clone().normalize())
      const size = (.48 + Math.random() * 1.18) * power
      const life = .28 + Math.random() * .42
      const color = index % 5 ? sparkColors[index % sparkColors.length] : soot
      this.chips.push({ position: center.clone(), velocity, rotation, color, size, life })
    }
  }

  breakWing(enemy: Raider) {
    const body = enemy.fins.pop()
    if (!body) return
    const side = Math.sign(body.scale.x)
    this.attach(body)
    const velocity = new Vector3(side * 41, Math.random() * 46 - 23, -16).applyQuaternion(enemy.body.quaternion)
    this.fragments.push({ body, velocity, spin: side * (4 + Math.random() * 6), life: .88 })
    this.spray(body.position, 9, .83)
  }

  explode(enemy: Raider, facing: Quaternion, drilled: boolean) {
    while (enemy.fins.length) this.breakWing(enemy)
    const power = drilled ? 1.55 : 1
    this.spray(enemy.position, drilled ? 64 : 34, power)
    const flash = flare.clone()
    flash.position.copy(enemy.position)
    const ring = new Mesh(ripple, new MeshBasicMaterial({ color: drilled ? 0x71fcff : 0xffbd65, transparent: true, depthWrite: false, blending: AdditiveBlending }))
    ring.position.copy(enemy.position)
    ring.quaternion.copy(facing)
    this.add(flash, ring)
    this.shocks.push({ flash, ring, power, age: 0, glare: power })
  }

  /** A big shock ring whose final radius matches `radius`. */
  burst(center: Vector3, facing: Quaternion, radius: number) {
    const power = radius / 49
    this.spray(center, 70, 1.6)
    const flash = flare.clone()
    flash.position.copy(center)
    const ring = new Mesh(ripple, new MeshBasicMaterial({ color: 0x5bffd0, transparent: true, depthWrite: false, blending: AdditiveBlending }))
    ring.position.copy(center)
    ring.quaternion.copy(facing)
    this.add(flash, ring)
    this.shocks.push({ flash, ring, power, age: 0, glare: 1.2 })
  }

  update(delta: number) {
    for (let index = this.shocks.length - 1; index >= 0; index--) {
      const shock = this.shocks[index]
      shock.age += delta
      const progress = Math.min(1, shock.age / (.38 + (shock.power - 1) * .12))
      shock.flash.scale.setScalar(shock.glare * Math.max(0, 1 - progress * 1.4) ** 2)
      shock.ring.scale.setScalar(shock.power * (6 + 43 * (1 - (1 - progress) ** 3)))
      shock.ring.material.opacity = (1 - progress) ** 2
      if (progress < 1) continue
      this.remove(shock.ring, shock.flash)
      shock.ring.material.dispose()
      this.shocks.splice(index, 1)
    }
    for (let index = this.fragments.length - 1; index >= 0; index--) {
      const fragment = this.fragments[index]
      fragment.life -= delta
      fragment.body.position.addScaledVector(fragment.velocity, delta)
      fragment.body.rotateZ(fragment.spin * delta).rotateX(5 * delta)
      fragment.body.scale.multiplyScalar(Math.exp(-delta * (fragment.life < .28 ? 11 : .95)))
      if (fragment.life > 0) continue
      this.remove(fragment.body)
      this.fragments.splice(index, 1)
    }
    const drag = Math.exp(-delta * 2.45)
    let visible = 0
    for (const chip of this.chips) {
      chip.life -= delta
      if (chip.life <= 0) continue
      chip.position.addScaledVector(chip.velocity, delta)
      chip.velocity.multiplyScalar(drag)
      const size = chip.size * Math.min(1, chip.life * 3.5)
      this.transform.position.copy(chip.position)
      this.transform.quaternion.copy(chip.rotation)
      if (chip.color === soot) this.transform.scale.setScalar(size * 2.1)
      else this.transform.scale.set(size, size, size * (1 + chip.velocity.length() * .06))
      this.transform.updateMatrix()
      this.batch.setMatrixAt(visible, this.transform.matrix)
      this.batch.setColorAt(visible, chip.color)
      this.chips[visible++] = chip
    }
    this.chips.length = this.batch.count = visible
    if (visible) {
      this.batch.instanceMatrix.needsUpdate = true
      this.batch.instanceColor!.needsUpdate = true
    }
  }

  dispose() {
    this.batch.dispose()
    for (const shock of this.shocks) shock.ring.material.dispose()
  }
}
