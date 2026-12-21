import * as THREE from 'three'
import type { Freighter } from './freighter'
import { glow, Hull } from './models'
import { plateMetal } from './orbit'

type Point = [number, number, number]

export function relayArray(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const iron = 0x778185, coal = 0x293440, bone = 0xd6cdb4, oxide = 0xb44e2b
  const brass = 0xe4a132, teal = 0x497579, amber = 0xff8534, cyan = 0x78eeff
  const lights: Point[] = [], signals: Point[] = []
  const solid = (color: number, center: Point, size: Point) => {
    hull.box(color, center, size)
    colliders.push({ center, size })
  }
  const beacon = (center: Point) => {
    hull.box(amber, center, [1.5, 1.5, 1.5], true)
    lights.push(center)
  }

  solid(coal, [0, 0, 0], [74, 15, 74])
  solid(teal, [0, -19, 0], [46, 24, 48])
  solid(bone, [6, 15, 0], [44, 17, 54])
  hull.box(iron, [6, 23.5, 0], [46, 2, 56])
  hull.box(coal, [28, 17, 0], [1, 7, 52])
  for (let pane = -24; pane <= 24; pane += 4) {
    hull.box(pane === 12 ? cyan : 0xffdc92, [28.6, 17, pane], [.6, 4, 3], true)
  }
  for (const [station, top] of [[-19, 36], [0, 42], [19, 32]]) {
    solid(oxide, [0, (24 + top) / 2, station], [4, top - 24, 4])
    for (let level = 26; level < top; level += 4) {
      hull.box(iron, [0, level, station], [5, 1, 5])
    }
    beacon([0, top + .6, station])
  }

  solid(coal, [0, 0, 0], [252, 10, 12])
  solid(coal, [0, 0, 0], [12, 10, 252])
  const arm = (alongX: boolean, sign: number) => {
    const point = (distance: number, height: number, offset = 0): Point =>
      alongX ? [sign * distance, height, offset] : [offset, height, sign * distance]
    const size = (length: number, height: number, width: number): Point =>
      alongX ? [length, height, width] : [width, height, length]
    for (const side of [-1, 1]) {
      for (const level of [-4, 4]) hull.box(iron, point(81, level, side * 6), size(90, 2, 2))
      for (let bay = 42; bay < 126; bay += 12) {
        const slope = bay % 24 === 6 ? .58 : -.58
        hull.box(iron, point(bay, 0, side * 6.3), size(14, 1.4, 1.5), false,
          alongX ? [0, 0, slope] : [slope, 0, 0])
        hull.box(bay === 90 ? brass : oxide, point(bay + 5, 0, side * 6), size(2, 11, 2))
      }
    }
    solid(teal, point(75, -10), size(22, 13, 16))
    for (let vent = 67; vent <= 83; vent += 4) {
      hull.box(iron, point(vent, -10, 8), size(2, 9, 2))
    }
    const height = alongX ? (sign > 0 ? 36 : 24) : (sign > 0 ? 42 : 30)
    solid(oxide, point(75, height / 2), size(30, height, 6))
    for (const side of [-1, 1]) {
      hull.box(coal, point(75, height / 2, side * 3), size(28, height - 2, 1))
      for (let row = 9; row < height; row += 6) {
        for (let column = 64; column <= 86; column += 5.5) {
          const paint = column === 75 && row === 15 ? bone : row % 18 === 3 ? iron : teal
          hull.box(paint, point(column, row, side * 3.7), size(5, 5.4, .8))
          hull.box(coal, point(column, row, side * 4.1), size(3, .8, .4))
        }
      }
    }
    beacon(point(75, height + .5))
  }

  const dish = (center: Point, facing: 'up' | 'side', damaged = false) => {
    const up = facing === 'up', radius = 30
    if (up) hull.frame.makeRotationX(-Math.PI / 2)
    else hull.frame.makeRotationY(Math.PI / 2)
    hull.frame.setPosition(...center)
    const world = (point: Point): Point => new THREE.Vector3(...point).applyMatrix4(hull.frame).toArray()
    const bounds = (point: Point, width: number, height: number, depth: number) => {
      colliders.push({ center: world(point), size: up ? [width, depth, height] : [depth, height, width] })
    }
    for (let step = 1; step <= 9; step++) {
      const angle = step * Math.PI / 20
      const span = radius * Math.sin(angle)
      bounds([0, damaged ? span / 2 : 0, 0], 2 * radius * Math.cos(angle), damaged ? span : span * 2, 6)
    }
    const polar = (angle: number, distance: number, depth: number): Point =>
      [Math.cos(angle) * distance, Math.sin(angle) * distance, depth]
    const frame = hull.frame.clone()
    for (let sector = 0; sector < 32; sector++) {
      const start = sector * Math.PI / 16, end = (sector + 1) * Math.PI / 16
      const stripped = damaged && sector >= 16
      if (!stripped) {
        const paint = sector % 11 === 3 ? iron : sector % 4 === 0 ? 0xb7b5a4 : bone
        hull.face(paint, [[0, 0, 2], polar(start, 17, 2.6), polar(end, 17, 2.6)], 6)
        hull.face(sector === 7 ? teal : paint, [polar(start, 17, 2.6), polar(start, radius, 4),
          polar(end, radius, 4), polar(end, 17, 2.6)], 6)
        hull.box(sector % 8 < 2 ? oxide : coal, polar((start + end) / 2, 29.7, 1),
          [1, 5.83, 6.25], false, [0, 0, (start + end) / 2])
      }
      if (sector % 2 === 0) {
        const length = stripped && sector % 6 === 0 ? 18 : 29
        hull.frame.multiply(new THREE.Matrix4().makeRotationZ(start))
        hull.box(stripped ? oxide : iron, [length / 2, 0, stripped ? 0 : -3.2],
          [length, 1.15, 1.4], false, [0, -.07, 0])
        hull.frame.copy(frame)
      }
    }
    for (const angle of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
      if (damaged && angle > Math.PI) continue
      hull.frame.multiply(new THREE.Matrix4().makeRotationZ(angle))
      hull.box(coal, [11, 0, 10], [26, 1.1, 1.1], false, [0, .56, 0])
      hull.frame.copy(frame)
    }
    hull.cylinder(brass, [0, 0, 18], 2.2, 8, false, 8, 3.2)
    bounds([0, 0, 18], 5, 5, 8)
    hull.cylinder(cyan, [0, 0, 22.2], 1.6, .6, true)
    signals.push(world([0, 0, 22.6]))
    hull.frame.identity()
  }

  for (const sign of [-1, 1]) {
    arm(true, sign)
    arm(false, sign)
    const height = sign > 0 ? 21 : 12
    solid(oxide, [118 * sign, height / 2, 0], [12, height, 12])
    dish([118 * sign, height, 0], 'up')
    solid(iron, [6, 4, 118 * sign], [14, 14, 12])
    dish([13, sign > 0 ? 0 : 13, 118 * sign], 'side', sign > 0)
  }

  const model = hull.build(plateMetal())
  const skin = model.children[0] as THREE.Mesh
  const positions = skin.geometry.getAttribute('position'), normals = skin.geometry.getAttribute('normal')
  const coords = new Float32Array(positions.count * 2)
  for (let index = 0; index < positions.count; index++) {
    const lateral = Math.abs(normals.getX(index)) > .7
    const horizontal = Math.abs(normals.getY(index)) > .7
    coords[index * 2] = (lateral ? positions.getZ(index) : positions.getX(index)) / 32
    coords[index * 2 + 1] = (horizontal ? positions.getZ(index) : positions.getY(index)) / 32
  }
  skin.geometry.setAttribute('uv', new THREE.BufferAttribute(coords, 2))
  for (const center of lights) glow(model, amber, 9, center)
  for (const center of signals) glow(model, cyan, 4, center)
  return { model, colliders }
}
