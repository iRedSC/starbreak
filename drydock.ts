import * as THREE from 'three'
import type { Freighter } from './freighter'
import { glow, Hull } from './models'
import { plateMetal } from './orbit'

type Point = [number, number, number]

export function drydock(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const iron = 0x778185, coal = 0x303943, bone = 0xd2cbb5, oxide = 0xb44e2b
  const brass = 0xe49b30, teal = 0x50797c, amber = 0xff8734, arc = 0xffdf97
  const lights: Point[] = [], welds: Point[] = []
  const solid = (color: number, center: Point, size: Point) => {
    hull.box(color, center, size)
    colliders.push({ center, size })
  }
  const lamp = (center: Point, welding = false) => {
    hull.box(welding ? arc : amber, center, [1.6, 1.6, 1.6], true)
    if (welding) welds.push(center)
    else lights.push(center)
  }

  for (const side of [-1, 1]) {
    for (const level of [-31, 51]) {
      solid(coal, [60 * side, level, 0], [10, 8, 418])
      for (const offset of [-2, 2]) {
        hull.cylinder(offset < 0 ? oxide : iron, [65 * side, level + offset, 0], 1.2, 416)
      }
      for (let station = -192; station <= 192; station += 24) {
        hull.box(iron, [60 * side, level, station], [12.6, 9, 2])
        hull.box(arc, [54 * side, level, station], [1, 1, 1.5], true)
      }
    }
  }

  for (const station of [-196, -98, 0, 98, 196]) {
    for (const level of [-31, 51]) {
      solid(iron, [0, level, station], [124, 9, 12])
      hull.box(coal, [0, level, station], [106, 5, 12.6])
      for (let across = -48; across <= 48; across += 12) {
        hull.box(iron, [across, level, station], [2, 8, 13])
      }
    }
    for (const side of [-1, 1]) {
      solid(oxide, [60 * side, 10, station], [10, 82, 12])
      hull.box(coal, [65 * side, 10, station], [1, 62, 8])
      for (const edge of [-1, 1]) {
        hull.box(iron, [60 * side, 10, station + edge * 5.5], [12, 76, 2])
        const height = 10 + edge * 34
        hull.box(brass, [60 * side, height, station], [12.4, 12, 13])
        for (const stripe of [-4, 0, 4]) {
          hull.box(coal, [66.3 * side, height, station + stripe], [.4, 11, 2], false, [.27, 0, 0])
        }
      }
      for (let height = -14; height <= 34; height += 8) {
        hull.box(oxide, [65.6 * side, height, station], [1, 2, 9])
      }
      lamp([55 * side, 42, station])
    }
  }

  solid(coal, [-4, -21, 32], [16, 10, 270])
  for (const side of [-1, 1]) {
    hull.cylinder(oxide, [-4 + side * 8, -20, 32], 1.4, 268)
  }
  for (const station of [-95, -61, -27]) {
    solid(iron, [-4, -16, station], [40, 5, 5])
    for (const side of [-1, 1]) {
      solid(iron, [-4 + side * 18, -4, station], [4, 25, 5])
      hull.box(brass, [-4 + side * 18, 8, station], [5, 2, 6])
    }
  }
  for (const [station, width, length] of [[17, 38, 54], [79, 44, 70], [142, 48, 56]]) {
    solid(coal, [-4, -8, station], [width, 32, length])
    for (const side of [-1, 1]) {
      const flank = -4 + side * width / 2
      for (let panel = 0; panel < 4; panel++) {
        const depth = station + (panel - 1.5) * length / 4
        const paint = panel === 2 ? teal : station === 17 ? iron : bone
        hull.box(paint, [flank, -6, depth], [2, 25, length / 4 - .8])
        hull.box(paint, [-4 + side * width / 4, 8, depth], [width / 2 - 1, 2, length / 4 - .6])
        hull.box(iron, [flank + side, -15, depth], [1, 4, length / 4 - 2])
        hull.box(coal, [flank + side, 2, depth], [1, 2, 7])
      }
      hull.box(oxide, [flank, -8, station - length / 2 + 3], [3.5, 33, 5])
    }
  }
  for (const across of [-19, -4, 11]) {
    solid(iron, [across, -8, 178], [14, 14, 16])
    hull.cylinder(coal, [across, -8, 183], 7.4, 8, false, 12)
    hull.cylinder(iron, [across, -8, 187], 6.6, 1, false, 12)
    hull.cylinder(coal, [across, -8, 187.5], 5.5, .6, false, 12)
  }

  solid(teal, [1, -4, -158], [38, 26, 34])
  solid(bone, [1, -6, -185], [24, 19, 20])
  hull.box(oxide, [1, -4, -145], [39, 27, 5])
  for (const side of [-1, 1]) {
    hull.box(bone, [1 + side * 19, -7, -159], [2, 18, 24])
    hull.box(coal, [1 + side * 19, 5, -163], [1, 4, 18])
    for (let pane = -170; pane <= -156; pane += 4) {
      hull.box(arc, [1 + side * 19.6, 5, pane], [.5, 2, 3], true)
    }
  }

  for (const [station, reach] of [[-98, 14], [0, -17], [98, 12]]) {
    solid(brass, [reach, 44, station], [19, 9, 16])
    solid(coal, [reach, 30, station], [7, 22, 8])
    solid(oxide, [reach, 15, station], [5, 10, 6])
    hull.cylinder(iron, [reach, 21, station], 4.6, 9)
    hull.cylinder(brass, [reach, 21, station], 2.5, 10)
    for (const offset of [-3, 3]) {
      hull.box(iron, [reach + offset, 32, station], [2, 15, 9])
    }
    lamp([reach, 10, station], true)
  }

  for (const station of [-54, 144]) {
    solid(iron, [44, -28, station], [36, 6, 72])
    hull.box(brass, [27, -25, station], [2, 1, 70])
    for (let offset = -30; offset <= 30; offset += 10) {
      hull.box(coal, [44, -31, station + offset], [34, 2, 3])
    }
  }
  solid(coal, [45, -18, -69], [26, 14, 32])
  for (let layer = 0; layer < 5; layer++) {
    hull.box(layer === 2 ? oxide : iron, [45, -24 + layer * 3, -69], [27, 2, 33])
  }
  for (const across of [36, 50]) {
    hull.cylinder(bone, [across, -19, -35], 6, 26, false, 10)
    colliders.push({ center: [across, -19, -35], size: [12, 12, 26] })
    for (const depth of [-43, -27]) hull.cylinder(oxide, [across, -19, depth], 6.4, 3, false, 10)
  }
  solid(bone, [47, -14, 142], [26, 22, 42])
  hull.box(teal, [47, -4, 142], [28, 3, 44])
  hull.box(coal, [60, -10, 142], [1, 8, 40])
  for (let pane = 125; pane <= 159; pane += 4) {
    hull.box(arc, [60.6, -10, pane], [.6, 5, 3], true)
  }
  for (const depth of [122, 162]) lamp([57, -2, depth])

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
  for (const center of lights) glow(model, amber, 10, center)
  for (const center of welds) glow(model, arc, 20, center)
  return { model, colliders }
}
