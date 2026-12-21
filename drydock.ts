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
    for (const level of [-78, 78]) {
      solid(coal, [72 * side, level, 0], [12, 12, 268])
      for (const offset of [-2, 2]) {
        hull.cylinder(offset < 0 ? oxide : iron, [78 * side, level + offset, 0], 1.2, 266)
      }
      for (let station = -120; station <= 120; station += 12) {
        hull.box(iron, [72 * side, level, station], [13, 11, 2])
        hull.box(arc, [66 * side, level, station], [1, 1, 1.5], true)
      }
    }
  }

  for (const station of [-126, -42, 42, 126]) {
    for (const level of [-78, 78]) {
      solid(iron, [0, level, station], [142, 11, 14])
      hull.box(coal, [0, level, station], [130, 6, 14.6])
      for (let across = -60; across <= 60; across += 12) {
        hull.box(iron, [across, level, station], [2, 10, 15])
      }
    }
    for (const side of [-1, 1]) {
      solid(oxide, [72 * side, 0, station], [12, 148, 14])
      hull.box(coal, [78 * side, 0, station], [1, 132, 10])
      for (const edge of [-1, 1]) {
        hull.box(iron, [72 * side, 0, station + edge * 6], [13, 146, 2])
        const height = edge * 64
        hull.box(brass, [72 * side, height, station], [14, 14, 15])
        for (const stripe of [-4, 0, 4]) {
          hull.box(coal, [79.2 * side, height, station + stripe], [.4, 11, 2], false, [.27, 0, 0])
        }
      }
      for (let height = -54; height <= 54; height += 9) {
        hull.box(oxide, [78.6 * side, height, station], [1, 2, 9])
      }
      lamp([66 * side, 64, station])
    }
  }

  solid(coal, [-4, -21, -4], [16, 10, 202])
  for (const side of [-1, 1]) {
    hull.cylinder(oxide, [-4 + side * 8, -20, -4], 1.4, 200)
  }
  for (const station of [-96, -69, -42]) {
    solid(iron, [-4, -16, station], [40, 5, 5])
    for (const side of [-1, 1]) {
      solid(iron, [-4 + side * 18, -4, station], [4, 25, 5])
      hull.box(brass, [-4 + side * 18, 8, station], [5, 2, 6])
    }
  }
  for (const [station, width, length] of [[-14, 38, 46], [32, 44, 46], [76, 48, 42]]) {
    solid(coal, [-4, -8, station], [width, 32, length])
    for (const side of [-1, 1]) {
      const flank = -4 + side * width / 2
      for (let panel = 0; panel < 4; panel++) {
        const depth = station + (panel - 1.5) * length / 4
        const paint = panel === 2 ? teal : station < 0 ? iron : bone
        hull.box(paint, [flank, -6, depth], [2, 25, length / 4 - .8])
        hull.box(paint, [-4 + side * width / 4, 8, depth], [width / 2 - 1, 2, length / 4 - .6])
        hull.box(iron, [flank + side, -15, depth], [1, 4, length / 4 - 2])
        hull.box(coal, [flank + side, 2, depth], [1, 2, 7])
      }
      hull.box(oxide, [flank, -8, station - length / 2 + 3], [3.5, 33, 5])
    }
  }
  for (const across of [-19, -4, 11]) {
    solid(iron, [across, -8, 105], [14, 14, 16])
    hull.cylinder(coal, [across, -8, 110], 7.4, 8, false, 12)
    hull.cylinder(iron, [across, -8, 114], 6.6, 1, false, 12)
    hull.cylinder(coal, [across, -8, 114.5], 5.5, .6, false, 12)
  }

  for (const station of [-42, 42]) {
    solid(brass, [-4, 68, station], [54, 10, 12])
    for (const side of [-1, 1]) {
      const reach = -4 + side * (station < 0 ? 18 : 21)
      solid(coal, [reach, 40, station], [6, 50, 7])
      for (const offset of [-2, 2]) hull.box(iron, [reach + offset, 41, station], [1.5, 42, 8])
      solid(oxide, [reach, 13, station], [8, 12, 9])
      hull.cylinder(brass, [reach, 16, station], 4, 10)
      lamp([reach, 9, station - 5], true)
    }
  }

  for (const [side, level, station] of [[1, -30, 84], [-1, -30, -84], [1, 23, -84]]) {
    solid(iron, [54 * side, level, station], [36, 6, 82])
    hull.box(brass, [37 * side, level + 3, station], [2, 1, 80])
    for (let offset = -35; offset <= 35; offset += 10) {
      hull.box(coal, [54 * side, level - 3, station + offset], [34, 2, 3])
    }
  }
  solid(coal, [55, -20, 66], [26, 14, 32])
  for (let layer = 0; layer < 5; layer++) {
    hull.box(layer === 2 ? oxide : iron, [55, -26 + layer * 3, 66], [27, 2, 33])
  }
  for (const across of [48, 62]) {
    hull.cylinder(bone, [across, -21, 101], 6, 26, false, 10)
    colliders.push({ center: [across, -21, 101], size: [12, 12, 26] })
    for (const depth of [93, 109]) hull.cylinder(oxide, [across, -21, depth], 6.4, 3, false, 10)
  }
  solid(bone, [58, 37, -96], [26, 22, 42])
  hull.box(teal, [58, 48, -96], [28, 3, 44])
  hull.box(coal, [71, 41, -96], [1, 8, 40])
  for (let pane = -113; pane <= -79; pane += 4) {
    hull.box(arc, [71.6, 41, pane], [.6, 5, 3], true)
  }
  for (const depth of [-116, -76]) lamp([70, 49, depth])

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
