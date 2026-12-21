import * as THREE from 'three'
import type { Freighter } from './freighter'
import { glow, Hull } from './models'
import { plateMetal } from './orbit'

type Point = [number, number, number]

export function stationMouth(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const coal = 0x242c35, iron = 0x626e73, steel = 0x9caaa6, bone = 0xd6cbb1
  const oxide = 0xb34c2c, brass = 0xe7a039, teal = 0x467374, cyan = 0x71efff, amber = 0xff8937
  const paints = [bone, iron, teal, 0x928f80, oxide, 0x788684, 0xb6b19e]
  const lights: Point[] = []
  const amberLights: Point[] = []
  const digits = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg']
  const world = (point: Point): Point => new THREE.Vector3(...point).applyMatrix4(hull.frame).toArray()
  const disc = (radius: number, back: number, front: number, paint: number, lit = false) => {
    const shape = new THREE.CylinderGeometry(radius, radius, front - back, 12, 1, false, Math.PI / 12)
    hull.geometry(shape.toNonIndexed(), paint, new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition((front + back) / 2, 0, 0), lit)
  }
  disc(624, -690, -658, coal)
  disc(126, -660, -655, amber, true)
  disc(110, -656, -654, iron)
  disc(77, -655, -653, coal)
  disc(58, -654, -652, 0xffd582, true)
  disc(34, -653, -651, oxide)
  for (let panel = 0; panel < 12; panel++) {
    const spin = panel * Math.PI / 6
    hull.frame.makeRotationX(spin)
    const obstacle = (center: Point, size: Point) => colliders.push({ center: world(center), size, spin })
    const stagger = panel % 2 * .6
    const paint = paints[(panel * 3) % paints.length]
    if (panel < 6) obstacle([-672, 0, 0], [36, 1206, 1206 * Math.tan(Math.PI / 12)])
    obstacle([-215, 625, 0], [810, 70, 352])
    obstacle([229, 635.5, 0], [78, 119, 372])
    obstacle([-670, 641.5, 0], [100, 107, 372])
    hull.box(panel % 2 ? 0x475561 : iron, [-215, 626, 0], [810, 64, 352])
    hull.box(coal, [-670 + stagger / 2, 642, 0], [100 - stagger, 104, 372])
    hull.box(iron, [227 + stagger / 2, 636, 0], [74 + stagger, 116, 372])
    for (const side of [-1, 1]) {
      hull.box(paint, [-669, 694, side * 92], [86, 6, 155])
      hull.box(steel, [-668, 696, side * 92], [69, 5, 24])
      hull.box(amber, [-637, 698, side * 92], [6, 3, 16], true)
      hull.box(steel, [264, 634, side * 89], [4, 104, 171])
      hull.box(paint, [266, 649, side * 89], [3, 67, 163])
      hull.box(coal, [266, 597, side * 89], [4, 22, 164])
      hull.box(cyan, [268, 596, side * 89], [2, 7, 139], true)
      lights.push(world([269, 596, side * 89]))
      hull.box(coal, [267, 650, side * 109], [3, 45, 97])
      for (let stripe = -2; stripe <= 2; stripe++) {
        hull.box(brass, [268.6, 650, side * 109 + stripe * 17], [1.4, 43, 9], false, [side * .32, 0, 0])
      }
      for (const bolt of [26, 165]) hull.box(bone, [267.5, 671, side * bolt], [3, 8, 8])
      hull.box(oxide, [226, 694, side * 78], [63, 7, 53])
    }
    hull.box(coal, [265, 638, 0], [6, 91, 30])
    hull.box(steel, [268, 640, 0], [3, 64, 15])
    hull.box(amber, [269, 616, 0], [2, 9, 17], true)

    for (let bay = 0; bay < 6; bay++) {
      const depth = 122 - bay * 135
      const patch = paints[(panel + bay * 3) % paints.length]
      hull.box(iron, [depth, 658, 0], [130, 3, 344])
      hull.box(patch, [depth + 56, 659, 0], [14, 6, 343])
      hull.box(steel, [depth, 660, 90], [119, 5, 19])
      hull.box(coal, [depth, 594, 0], [116, 2, 302])
      hull.box(patch, [depth, 593, -87], [109, 3, 77])
      hull.box(iron, [depth, 593, 40], [110, 3, 165])
      hull.box(steel, [depth - 58, 590, 0], [14, 10, 311])
      hull.box(oxide, [depth - 57, 587, 0], [9, 4.8, 207])
      for (const side of [-1, 1]) {
        hull.box(coal, [depth, 591, side * 140], [118, 6, 16])
        hull.box(bay === 5 ? amber : cyan, [depth, 588, side * 140], [114, 3, 5], true)
        hull.box(brass, [depth - 58, 586, side * 119], [12, 3, 19])
        hull.box(coal, [depth - 58, 585.5, side * 119], [13, 2, 6], false, [.0, .42, 0])
      }
      for (let tick = 0; tick <= bay; tick++) hull.box(bone, [depth + 41 - tick * 8, 591, -115], [4, 2, 11])
      const number = bay % 2 ? bay + 1 : panel + 1
      for (const [place, digit] of [...String(number).padStart(2, '0')].entries()) {
        const offset = -92 + place * 26
        for (const segment of digits[Number(digit)]) {
          const index = 'abcdefg'.indexOf(segment)
          const across = [0, 3, 6].includes(index)
          hull.box(bone, [depth + [30, 15, -15, -30, -15, 15, 0][index], 590, offset + [0, 10, 10, 0, -10, -10, 0][index]],
            across ? [5, 2, 24] : [25, 2, 5])
        }
      }
      const equipment = (panel + bay) % 4
      if (equipment === 0) {
        hull.box(coal, [depth, 590, 38], [94, 5, 145])
        for (let row = -1; row <= 1; row++) {
          for (const side of [-1, 1]) {
            const lane = 38 + row * 45
            hull.box(paints[(panel + row + side + 7) % 7], [depth + side * 22, 588, lane], [39, 6, 40])
            hull.box(steel, [depth + side * 33, 586, lane], [4, 3, 38])
          }
        }
      } else if (equipment === 1) {
        for (let pipe = 0; pipe < 5; pipe++) {
          hull.box(pipe % 2 ? oxide : steel, [depth, 590, pipe * 15], [112, 7, 10])
        }
        for (const side of [-1, 1]) hull.box(coal, [depth + side * 34, 588, 31], [8, 6, 83])
        for (let vent = -3; vent <= 3; vent++) hull.box(amber, [depth + vent * 11, 590, 95], [4, 4, 28], true)
      } else if (equipment === 2) {
        hull.box(coal, [depth, 590, 43], [72, 8, 137])
        hull.box(bone, [depth - 14, 587, 43], [36, 5, 131])
        for (let pane = -4; pane <= 4; pane++) hull.box(pane % 3 ? 0xffcd86 : cyan, [depth + 13, 586, 43 + pane * 14], [19, 3, 11], true)
        hull.box(oxide, [depth + 30, 587, 43], [8, 5, 132])
      } else {
        for (const side of [-1, 1]) {
          hull.box(brass, [depth + side * 17, 589, 34], [6, 7, 136])
          hull.box(steel, [depth + side * 36, 590, 34], [6, 7, 112])
        }
        for (let cell = 0; cell < 4; cell++) hull.box(brass, [depth, 589, -11 + cell * 30], [5, 6, 44], false, [0, cell % 2 ? .81 : -.81, 0])
        hull.box(oxide, [depth, 588, 93], [48, 7, 17])
      }
    }

    const arc = (color: number, inner: number, outer: number, front: number, gap: number, lit = false) => {
      const sweep = Math.PI / 6 - gap
      const shape = new THREE.RingGeometry(inner, outer, 6, 1, Math.PI / 2 - sweep / 2, sweep)
      hull.geometry(shape.toNonIndexed(), color, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(front, 0, 0), lit)
    }
    arc(amber, 119, 600, -657.5, .001, true)
    arc(panel % 2 ? oxide : 0x885038, 134, 329, -657, .039)
    arc(panel % 3 ? iron : teal, 343, 587, -656.5, .022)
    arc(brass, 363, 392, -656, .05)
    arc(coal, 422, 509, -655.5, .072)
    arc(0xffbd60, 533, 541, -655, .09, true)
    for (let pane = -4; pane <= 4; pane++) {
      hull.box(pane % 3 ? 0xffc269 : 0xff5422, [-654, 465, pane * 22], [2, 38, 15], true)
    }
    amberLights.push(world([-652, 465, 0]))
    hull.box(coal, [-656, 229, 0], [5, 153, 53])
    hull.box(steel, [-654, 243, 0], [4, 105, 28])
    hull.box(brass, [-653, 188, 0], [4, 24, 48])
    hull.box(amber, [-652, 188, 0], [2.5, 10, 39], true)
    amberLights.push(world([-651, 188, 0]))

    if (panel % 3) continue
    obstacle([210, 430, 0], [40, 300, 44])
    for (const side of [-1, 1]) {
      for (const edge of [-1, 1]) hull.box(steel, [210 + side * 17, 440, edge * 19], [5.8, 284, 6])
      for (let cell = 0; cell < 7; cell++) {
        const slope = cell % 2 ? -.76 : .76
        const radius = 322 + cell * 38
        hull.box(brass, [210 + side * 16, radius, 0], [5, 52, 5], false, [slope, 0, 0])
        hull.box(iron, [210, radius, side * 18], [5, 50, 5], false, [0, 0, slope * .94])
      }
      hull.box(oxide, [210, 297, side * 16], [39, 34, 11])
      hull.box(amber, [229, 294, side * 16], [1.8, 16, 5], true)
    }
    hull.box(coal, [210, 295, 0], [35, 30, 20])
    hull.box(cyan, [228, 294, 0], [3, 9, 21], true)
    hull.box(brass, [210, 566, 0], [39, 28, 43])
    lights.push(world([230, 294, 0]))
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
  for (const center of lights) glow(model, cyan, 60, center)
  for (const center of amberLights) glow(model, amber, 235, center, .78)
  glow(model, amber, 660, [-650.5, 0, 0], .93)
  return { model, colliders }
}
