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

  solid(coal, [0, 0, 0], [10, 10, 418])
  for (const side of [-1, 1]) {
    hull.cylinder(oxide, [side * 5, 0, 0], 1.3, 416)
    for (const level of [-4, 4]) hull.box(iron, [side * 5, level, 0], [2, 2, 417])
    for (let bay = -200; bay <= 200; bay += 16) {
      hull.box(iron, [side * 5.6, 0, bay], [1.4, 1.5, 18], false, [(bay + 200) % 32 ? .46 : -.46, 0, 0])
      hull.box(bay % 48 === 8 ? brass : iron, [side * 5.5, 0, bay - 8], [2, 11, 2])
    }
  }

  const dish = (center: Point, facing: 'up' | 'side', damaged = false) => {
    const up = facing === 'up', radius = 34
    if (up) hull.frame.makeRotationX(-Math.PI / 2)
    else hull.frame.makeRotationY(Math.PI / 2)
    hull.frame.setPosition(...center)
    const world = (point: Point): Point => new THREE.Vector3(...point).applyMatrix4(hull.frame).toArray()
    const bounds = (point: Point, width: number, height: number, depth: number) => {
      colliders.push({ center: world(point), size: up ? [width, depth, height] : [depth, height, width] })
    }
    for (let step = 0; step < 12; step++) {
      const angle = (step + .5) * Math.PI / 24
      const span = radius * Math.sin(angle)
      bounds([0, damaged ? span / 2 : 0, 0], 2 * radius * Math.cos(angle), damaged ? span : span * 2, 6)
    }
    const polar = (angle: number, distance: number, depth: number): Point =>
      [Math.cos(angle) * distance, Math.sin(angle) * distance, depth]
    for (let sector = 0; sector < 32; sector++) {
      const start = sector * Math.PI / 16, end = (sector + 1) * Math.PI / 16
      const stripped = damaged && sector >= 16
      if (!stripped) {
        const paint = sector % 11 === 3 ? iron : sector % 4 === 0 ? 0xb7b5a4 : bone
        hull.face(paint, [[0, 0, 1.65], polar(start, 20, 2.6), polar(end, 20, 2.6)], 6)
        hull.face(sector === 7 ? teal : paint, [polar(start, 20, 2.6), polar(start, radius, 4.35),
          polar(end, radius, 4.35), polar(end, 20, 2.6)], 6)
        hull.box(sector % 8 < 2 ? oxide : coal, polar((start + end) / 2, 33.65, 1.35),
          [1, 6.62, 6.25], false, [0, 0, (start + end) / 2])
      }
      if (sector % 2 === 0) {
        const length = stripped && sector % 6 === 0 ? 21 : 33
        const frame = hull.frame.clone()
        hull.frame.multiply(new THREE.Matrix4().makeRotationZ(start))
        hull.box(stripped ? oxide : iron, [length / 2, 0, stripped ? 0 : -2.85],
          [length, 1.15, 1.5], false, [0, -.08, 0])
        hull.frame.copy(frame)
      }
    }
    hull.cylinder(coal, [0, 0, 0], 6, 10, false, 12)
    bounds([0, 0, 0], 10, 10, 10)
    for (const angle of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
      if (damaged && angle > Math.PI) continue
      const frame = hull.frame.clone()
      hull.frame.multiply(new THREE.Matrix4().makeRotationZ(angle))
      hull.box(coal, [12, 0, 10.5], [27, 1.1, 1.1], false, [0, .56, 0])
      hull.frame.copy(frame)
    }
    hull.cylinder(brass, [0, 0, 18], 2.2, 8, false, 8, 3.6)
    bounds([0, 0, 18], 5, 5, 8)
    hull.cylinder(cyan, [0, 0, 22.2], 1.6, .6, true)
    signals.push(world([0, 0, 22.6]))
    hull.frame.identity()
  }

  for (const station of [-169, 169]) {
    solid(iron, [19, 0, station], [38, 10, 12])
    solid(oxide, [38, 6, station], [10, 22, 10])
    dish([42, 13, station], 'side', station > 0)
  }
  solid(iron, [-13, 0, 56], [26, 10, 12])
  solid(teal, [-26, 12, 56], [12, 26, 12])
  dish([-26, 28, 56], 'up')

  const panel = (across: number, height: number, station: number, endOn: boolean) => {
    solid(oxide, [across, height, station], endOn ? [44, 54, 7] : [7, 54, 44])
    if (!endOn) hull.frame.makeRotationY(Math.PI / 2)
    hull.frame.setPosition(across, height, station)
    for (const side of [-1, 1]) {
      hull.box(coal, [0, 0, side * 3.5], [41, 51, 1])
      for (let row = -3; row <= 3; row++) {
        for (let column = -2; column <= 2; column++) {
          const patch = row === 1 && column === -2
          hull.box(patch ? bone : (row + column) % 3 ? teal : iron, [column * 8, row * 7, side * 4.2], [7.4, 6.4, .8])
          hull.box(coal, [column * 8, row * 7, side * 4.6], [5, 1, .5])
        }
      }
    }
    hull.frame.identity()
    beacon([across, height + 27, station])
  }
  solid(iron, [-6, 0, -61], [86, 9, 10])
  panel(37, 19, -61, false)
  panel(-49, -9, -61, false)
  solid(iron, [-10, 0, 169], [20, 8, 8])
  panel(-42, 8, 169, true)

  solid(bone, [13, 5, 56], [26, 22, 38])
  hull.box(teal, [13, 16, 56], [28, 2, 40])
  hull.box(coal, [26, 9, 56], [1, 7, 36])
  for (let pane = 40; pane <= 72; pane += 4) {
    hull.box(pane === 48 ? cyan : 0xffdc92, [26.6, 9, pane], [.6, 4, 3], true)
  }
  for (const station of [-169, -61, 169]) {
    solid(teal, [-5, -8, station], [22, 14, 26])
    for (let vent = -10; vent <= 10; vent += 4) hull.box(iron, [6, -9, station + vent], [2, 9, 2])
  }
  for (const [station, top] of [[45, 40], [56, 51], [68, 34]]) {
    for (const side of [-1, 1]) hull.box(iron, [12 + side * 2, (top + 16) / 2, station], [1, top - 16, 1])
    for (let level = 19; level < top - 1; level += 4) {
      hull.box(oxide, [12, level, station], [5.6, .8, .8], false, [0, 0, level % 8 === 3 ? .78 : -.78])
    }
    hull.box(brass, [12, top, station], [5, 1, 1.2])
    hull.box(iron, [17, (top + 17) / 2, station], [.6, top - 13, .6])
    beacon([12, top + .7, station])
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
