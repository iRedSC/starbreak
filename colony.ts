// Twin inhabited peaks flank a high saddle. The keel arch and detached eastern ring face +X.
import * as THREE from 'three'
import type { Freighter } from './freighter'
import { glow, Hull } from './models'

type Point = [number, number, number]

export function asteroidColony(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const rocks: NonNullable<Freighter['rocks']> = []
  const orbs: NonNullable<Freighter['orbs']> = []
  const lights: Point[] = []
  const coal = 0x202332, iron = 0x566171, ivory = 0xd7c6a4, copper = 0xbf542e
  const jade = 0x387778, gold = 0xe99b38, bile = 0xc3f677, silk = 0xb5c6cb
  const solid = (color: number, center: Point, size: Point, spin = 0) => {
    hull.box(color, center, size, false, [spin, 0, 0])
    colliders.push({ center, size, spin })
  }
  const rod = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).toNonIndexed()
  const strand = (start: Point, end: Point, width = .51, color = silk) => {
    const delta = new THREE.Vector3(...end).sub(new THREE.Vector3(...start))
    const middle = new THREE.Vector3(...start).addScaledVector(delta, .5)
    const scale = new THREE.Vector3(width, delta.length(), width)
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize())
    hull.geometry(rod, color, new THREE.Matrix4().compose(middle, rotation, scale))
  }
  const stone = (center: Point, radius: number, color: number) => {
    const shape = new THREE.IcosahedronGeometry(radius, 2)
    const vertices = shape.getAttribute('position')
    const point = new THREE.Vector3()
    for (let index = 0; index < vertices.count; index++) {
      point.fromBufferAttribute(vertices, index)
      point.multiplyScalar(1 + .095 * Math.sin(point.x * 1.7 + point.y * 3 + point.z + center[2]))
      vertices.setXYZ(index, point.x, point.y, point.z)
    }
    hull.geometry(shape, color, new THREE.Matrix4().setPosition(...center))
    rocks.push({ center, radius: radius * .91 })
  }
  const orb = (center: Point, scale: Point, color: number, lit = false) => {
    hull.geometry(new THREE.IcosahedronGeometry(1, 1), color, new THREE.Matrix4().makeScale(...scale).setPosition(...center), lit)
  }
  const dome = (center: Point, radius: number) => {
    const shape = new THREE.IcosahedronGeometry(radius, 1)
    const positions = shape.getAttribute('position')
    const vertex = (index: number): Point => new THREE.Vector3(...center).add(new THREE.Vector3().fromBufferAttribute(positions, index)).toArray()
    orb(center, [radius * .83, radius * .83, radius * .83], coal)
    rocks.push({ center, radius: radius * .95 })
    const edges = new Set<string>()
    for (let index = 0; index < positions.count; index += 3) {
      const corners = [vertex(index), vertex(index + 1), vertex(index + 2)]
      const broken = corners[0][0] > center[0] && index % 7 < 2
      if (!broken) {
        const pane = new THREE.BufferGeometry().setFromPoints(corners.map(point => new THREE.Vector3(...point)))
        hull.geometry(pane, [jade, 0x365967, 0x548786, 0x23404e, 0x709396][index % 5], new THREE.Matrix4())
      }
      corners.forEach((point, corner) => {
        const other = corners[(corner + 1) % 3]
        const key = [point.join(), other.join()].sort().join(':')
        if (!edges.has(key)) strand(point, other, radius * .027, ivory)
        edges.add(key)
      })
    }
  }
  const hab = ([east, up, depth]: Point, paint: number) => {
    solid(paint, [east, up, depth], [46, 26, 62])
    hull.box(iron, [east, up - 10, depth], [49, 5, 64])
    for (const side of [-1, 1]) {
      hull.box(coal, [east + side * 23, up + 4, depth], [2, 9, 59])
      for (let bay = -3; bay <= 3; bay++) {
        const live = bay === 2 && paint === copper && side === 1
        hull.box(live ? bile : 0x111a24, [east + side * 24, up + 4, depth + bay * 8], [1, 5, 6], live)
      }
      hull.box(gold, [east, up, depth + side * 29], [47, 27, 3])
    }
    for (let vent = -2; vent <= 2; vent++) hull.box(coal, [east - 6, up + 13, depth + vent * 5], [20, 2, 3])
  }
  const tower = ([east, base, depth]: Point, height: number) => {
    solid(iron, [east, base + height / 2, depth], [19, height, 21])
    for (const side of [-1, 1]) {
      hull.box(copper, [east, base + height / 2, depth + side * 10], [21, height + 1, 4])
      for (let step = 10; step < height; step += 19) {
        hull.box(ivory, [east + side * 10, base + step, depth], [2, 3, 26], false, [step % 2 ? .75 : -.75, 0, 0])
      }
    }
    const top = base + height
    solid(ivory, [east, top, depth], [32, 17, 44])
    hull.box(coal, [east, top + 2, depth], [34, 7, 45])
    for (const offset of [-13, 0, 13]) {
      const length = offset ? 19 : 41
      hull.box(iron, [east, top + 8 + length / 2, depth + offset], [3, length, 3])
    }
    const beacon: Point = [east, top + 49, depth]
    hull.box(bile, beacon, [4, 4, 4], true)
    lights.push(beacon)
  }

  stone([-22, -72, 0], 110, 0x443e50)
  stone([9, 0, -117], 113, 0x635464)
  stone([-10, -4, 117], 117, 0x514b60)
  dome([25, 99, -131], 52)
  dome([53, 72, 159], 36)
  tower([-36, 82, 118], 147)
  for (let floor = 0; floor < 3; floor++) {
    hab([68 - floor * 6, 69 + floor * 26, 88], [iron, copper, ivory][floor])
    hab([-35, 80 + floor * 26, -103], [jade, ivory, copper][floor])
  }
  for (const side of [-1, 1]) {
    const depth = side * 126
    solid(iron, [136, 13, depth], [100, 10, 84])
    hull.box(coal, [145, 18, depth], [77, 2, 76])
    for (const edge of [-1, 1]) {
      hull.box(gold, [145, 19, depth + edge * 33], [75, 1, 3])
      hull.box(ivory, [145, 19, depth + edge * 13], [37, 1, 5])
      strand([90, -48, depth + edge * 26], [170, 10, depth + edge * 26], 2.4, copper)
    }
    hull.box(ivory, [145, 19, depth], [5, 1, 24])
    hull.box(iron, [side * 6, 102, 0], [1, 5, 203])
  }
  hull.box(copper, [0, 100, 0], [14, 3, 202])
  for (let depth = -90; depth <= 90; depth += 10) hull.box(ivory, [0, 102, depth], [13, 1, 2])

  for (const side of [-1, 1]) {
    solid(copper, [-22, -248, side * 78], [52, 154, 24])
    solid(iron, [-22, -248 + side * 72, 0], [48, 20, 136])
    for (const end of [-1, 1]) {
      hull.box(ivory, [-22, -248 + end * 52, side * 78], [55, 23, 26])
      hull.box(bile, [6, -248 + end * 52, side * 78], [2, 11, 4], true)
    }
    for (let slot = -3; slot <= 3; slot++) hull.box(coal, [4, -248 + slot * 9, side * 78], [2, 5, 17])
  }

  stone([130, 10, -519], 83, 0x58495b)
  dome([130, 85, -519], 41)
  hab([181, 60, -501], copper)
  stone([-370, 55, 358], 61, 0x675968)
  tower([-370, 100, 358], 76)
  hab([-326, 88, 358], jade)
  stone([-482, -132, -162], 78, 0x494357)
  solid(iron, [-482, -72, -162], [99, 12, 99])
  for (const across of [-24, 24]) for (const offset of [-24, 24]) {
    const center: Point = [-482 + across, -48, -162 + offset]
    orb(center, [23, 23, 23], offset === across ? copper : ivory)
    rocks.push({ center, radius: 22 })
    hull.box(iron, [center[0], -25, center[2]], [12, 5, 12])
  }

  for (let sector = 0; sector < 12; sector++) {
    const spin = sector * Math.PI / 6
    const radial = (distance: number, east: number): Point => [east, -35 + distance * Math.cos(spin), 500 + distance * Math.sin(spin)]
    solid(sector % 3 ? iron : copper, radial(83, 295), [sector % 2 ? 43 : 42, 32, 46], spin)
    hull.box(sector % 4 ? ivory : jade, radial(89, 317), [4, 15, 38], false, [spin, 0, 0])
    hull.box(coal, radial(75, 317), [5, 9, 33], false, [spin, 0, 0])
    if (sector % 3 === 0) {
      hull.box(bile, radial(75, 320), [2, 4, 24], true, [spin, 0, 0])
      lights.push(radial(75, 322))
    }
  }

  solid(copper, [-245, 202, -495], [20, 19, 205])
  for (const side of [-1, 1]) for (let bank = -2; bank <= 2; bank++) {
    if (side === 1 && bank === -1) continue
    const depth = -495 + bank * 41
    hull.box(iron, [-245, 202 + side * 49, depth], [3, 82, 38])
    for (let row = 0; row < 7; row++) for (const column of [-1, 1]) {
      if (bank === 2 && row + column > 4) continue
      hull.box(row % 3 ? 0x243557 : 0x415075, [-243, 202 + side * (16 + row * 11), depth + column * 9], [2, 10, 16])
    }
  }
  for (const offset of [-1, 0, 1]) hab([-226, -232, 426 + offset * 64], offset ? ivory : copper)

  const web = (root: Point, left: Point, right: Point) => {
    const origin = new THREE.Vector3(...root)
    const at = (ray: number, reach: number): Point => {
      const rim = new THREE.Vector3(...left).lerp(new THREE.Vector3(...right), ray / 7)
      const point = origin.clone().lerp(rim, reach)
      point.y -= 19 * Math.sin(reach * Math.PI) * (1 + .18 * Math.cos(ray * 3))
      return point.toArray()
    }
    for (let ray = 0; ray <= 7; ray++) for (let step = 1; step <= 8; step++) {
      const knot = at(ray, step / 8)
      strand(at(ray, (step - 1) / 8), knot, ray % 7 ? .45 : .9)
      if (ray && step > 1 && (ray + step) % 5) strand(at(ray - 1, step / 8), knot, .36)
    }
    const [east, up, depth] = at(4, .625)
    orb([east, up, depth], [8, 21, 10], silk)
    for (let egg = 0; egg < 9; egg++) {
      orb([east + 7, up + egg * 3 - 13, depth + Math.sin(egg * 4) * 6], [3, 4, 3], egg % 3 ? 0x87aa68 : bile, true)
    }
    lights.push([east + 10, up, depth])
  }
  const ruin = (start: Point, end: Point) => {
    const from = new THREE.Vector3(...start), to = new THREE.Vector3(...end)
    const at = (reach: number, offset: number, drop = 0): Point => {
      const point = from.clone().lerp(to, reach)
      return [point.x + offset, point.y - drop, point.z - offset]
    }
    for (const side of [-1, 1]) {
      strand(start, at(.31, side * 8), 2, iron)
      strand(end, at(.77, side * 8), 2, iron)
      strand(at(.31, side * 8), at(.42, side * 11, 34), .9, copper)
      strand(at(.77, side * 8), at(.64, side * 9, 58), .8, copper)
    }
    for (const reach of [.12, .16, .2, .24, .28, .78, .82, .86]) strand(at(reach, -8), at(reach, 8), 1.7, gold)
  }
  ruin([22, 11, -180], [130, 10, -498])
  ruin([-54, 0, 156], [-370, 55, 358])
  ruin([-67, -56, -91], [-482, -132, -162])
  web([133, 54, -490], [18, 110, -132], [8, -66, -158])
  web([-325, 88, 358], [-36, 220, 118], [-44, -54, 162])
  web([-455, -50, -175], [-22, -318, -72], [-52, -31, -88])
  web([295, 7, 428], [125, 13, 161], [45, 96, 165])
  web([-245, 202, -582], [-245, 290, -418], [-245, 118, -418])
  web([-226, -226, 426], [-370, 102, 358], [-345, 30, 335])

  const socket = (surface: Point, facing: Point) => {
    const axis = new THREE.Vector3(...facing).normalize()
    const along = (distance: number): Point => new THREE.Vector3(...surface).addScaledVector(axis, distance).toArray()
    orbs.push({ at: along(29), facing: axis.toArray() })
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)
    const collar = (color: number, back: number, front: number, base: number, lip: number) => {
      const shape = new THREE.CylinderGeometry(lip, base, front - back, 8).toNonIndexed()
      hull.geometry(shape, color, new THREE.Matrix4().makeRotationFromQuaternion(rotation).setPosition(...along((front + back) / 2)))
    }
    collar(copper, -2, 4, 16, 13)
    collar(coal, 3, 7, 12, 10)
    collar(gold, 6, 9, 9, 11)
    for (let index = 0; index < 4; index++) {
      const angle = index * Math.PI / 2 + Math.PI / 4
      const finger = (radius: number, depth: number): Point => new THREE.Vector3(radius * Math.cos(angle), depth, radius * Math.sin(angle))
        .applyQuaternion(rotation).add(new THREE.Vector3(...surface)).toArray()
      strand(finger(11, 2), finger(15, 14), 2.5, ivory)
      strand(finger(15, 14), finger(12, 20), 2, gold)
      hull.box(bile, finger(12, 20), [3, 3, 3], true)
    }
  }
  socket([186, 13, 126], [1, 0, 0])
  socket([185, 60, -470], [7, 0, 24])
  socket([295, -35, 401], [0, 0, -1])

  const model = hull.build()
  for (const center of lights) glow(model, bile, 56, center, .52)
  return { model, colliders, rocks, orbs }
}
