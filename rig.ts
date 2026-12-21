// Twin cut faces flank the X flight lane. The bridge sits aft of the vertical dive;
// cargo and processing equipment form a loose second ring around the claim.
import * as THREE from 'three'
import type { Freighter } from './freighter'
import { Hull, glow } from './models'
import { plateMetal } from './orbit'

type Point = [number, number, number]

export function miningRig(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const rocks: NonNullable<Freighter['rocks']> = []
  const lights: [number, number, Point][] = []
  const iron = 0x353849, black = 0x171925, steel = 0x85838a, cream = 0xe6dabc
  const yellow = 0xffbd24, orange = 0xcb5024, ember = 0xff5417, hot = 0xffdc81, ice = 0x77faff
  const sides = [-1, 1]
  const solid = (paint: number, center: Point, size: Point) => {
    hull.box(paint, center, size)
    colliders.push({ center, size })
  }
  const cable = (paint: number, start: Point, end: Point, width: number, lit = false) => {
    const delta = new THREE.Vector3(...end).sub(new THREE.Vector3(...start))
    const middle = new THREE.Vector3(...start).addScaledVector(delta, .5)
    const length = delta.length()
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize())
    hull.geometry(new THREE.CylinderGeometry(width / 2, width / 2, length + .3, 6).toNonIndexed(), paint,
      new THREE.Matrix4().makeRotationFromQuaternion(rotation).setPosition(middle), lit)
  }
  const stripes = (front: number, height: number, depth: number, count: number) => {
    for (let index = 0; index < count; index++) {
      hull.box(black, [front, height, depth + (index - (count - 1) / 2) * 10], [1, 14, 5], false, [.45, 0, 0])
    }
  }

  const stone = new Hull()
  const facet = (color: number, ...points: Point[]) => {
    stone.geometry(new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(...point))), color, new THREE.Matrix4())
  }
  const shades = [0x59536a, 0x756982, 0x474259, 0x625a72, 0x50495d]
  const rim = Array.from({ length: 18 }, (_, index) => {
    const angle = index * Math.PI / 9
    const radius = 163 + 8 * Math.sin(index * 4.1)
    return [radius * Math.cos(angle), radius * Math.sin(angle) * .94]
  })
  for (const side of sides) {
    let previous: Point[] = rim.map(([across, height]) => [across, height, side * 72])
    for (const [layer, [scale, depth]] of [[1, 132], [.82, 188], [.5, 222], [.18, 239]].entries()) {
      const ring: Point[] = rim.map(([across, height], index) => {
        const noise = Math.sin(index * 7.6 + layer * 13 + side)
        return [across * scale + noise * 8, height * scale - noise * 5, side * (depth + noise * 9)]
      })
      for (const [index, point] of ring.entries()) {
        const next = (index + 1) % ring.length
        if (!layer) facet(index % 3 ? 0x8b788e : 0x85738b, previous[index], previous[next], [0, 0, side * 72])
        facet(shades[(index + layer) % 5], previous[index], previous[next], point)
        facet(shades[(index * 3 + layer) % 5], previous[next], point, ring[next])
        if (layer === 3) facet(shades[index % 5], point, ring[next], [0, 0, side * 245])
        if (index === 0 || index === 14 || index === 6) {
          cable(ember, previous[index], point, 5, true)
          cable(hot, point, ring[next], 2, true)
        }
      }
      previous = ring
    }
    rocks.push({ center: [0, 0, side * 157], radius: 85 })
    for (let index = 0; index < 7; index++) {
      const angle = index * 2 * Math.PI / 7
      rocks.push({ center: [96 * Math.cos(angle), 89 * Math.sin(angle), side * 137], radius: 65 })
    }
    for (const [width, height] of [[218, 208], [290, 108], [104, 275]]) {
      colliders.push({ center: [0, 0, side * 107], size: [width, height, 70] })
    }
    for (const [branch, path] of [
      [[-125, -62], [-75, -54], [-42, -19], [12, -31], [48, 16], [102, 21], [163, 0]],
      [[-42, -19], [-58, 28], [-41, 56], [-78, 118]], [[48, 16], [36, 55], [65, 92]],
      [[12, -31], [42, -79], [29, -143]], [[-58, 28], [-107, 43], [-124, 74]],
    ].entries()) {
      const points: Point[] = path.map(([across, height]) => [across, height, side * 72])
      for (let index = 1; index < points.length; index++) {
        cable(branch ? ember : hot, points[index - 1], points[index], branch ? 4 : 8, true)
      }
    }

    solid(orange, [-86, 139, side * 139], [32, 90, 66])
    solid(iron, [157, 0, side * 134], [28, 116, 102])
    for (const sign of sides) {
      solid(yellow, [164, sign * 58, side * 133], [50, 27, 118])
      stripes(189, sign * 58, side * 133, 10)
      hull.box(orange, [172, sign * 26, side * 144], [9, 26, 72])
      hull.box(ice, [177, sign * 26, side * 144], [2, 4, 48], true)
      const height = sign * 58
      solid(iron, [163, height, side * 72], [24, 23, 24])
      hull.cylinder(ember, [163, height, side * 60], 9, 4, true)
      lights.push([ember, 43, [163, height, side * 56]])
    }
    hull.box(yellow, [-68, 153, side * 140], [6, 49, 44])
    hull.box(black, [-64, 153, side * 140], [3, 35, 31])
    for (const height of [144, 153, 162]) hull.box(hot, [-62, height, side * 140], [2, 3, 25], true)
  }
  for (const sign of sides) hull.cylinder(hot, [163, sign * 58, 0], 1.15, 118, true)
  solid(yellow, [-86, 183, 0], [34, 21, 352])
  for (let depth = -156; depth <= 156; depth += 24) {
    hull.box(iron, [-68, 183, depth], [4, 17, 21])
    hull.box(orange, [-65, 183, depth], [3, 18, 5], false, [.72, 0, 0])
    hull.box(hot, [-85, 172, depth], [21, 2, 4], true)
  }

  solid(orange, [28, 158, -137], [104, 35, 94])
  solid(steel, [28, 245, -137], [19, 160, 19])
  solid(yellow, [28, 326, -137], [79, 24, 76])
  stripes(68, 326, -137, 6)
  for (const sign of sides) {
    for (const side of sides) {
      const across = 28 + sign * 30, depth = -137 + side * 29
      solid(orange, [across, 245, depth], [9, 144, 9])
      for (let tier = 0; tier < 4; tier++) {
        const base = 175 + tier * 35
        const offset = tier % 2 ? 1 : -1
        if (side > 0) cable(yellow, [across, base, -137 + 29 * offset], [across, base + 35, -137 - 29 * offset], 5)
        if (sign > 0) cable(steel, [28 + 30 * offset, base, depth], [28 - 30 * offset, base + 35, depth], 4)
      }
      hull.box(ember, [across, 340, depth], [5, 5, 5], true)
    }
    lights.push([ember, 47, [58, 341, -137 + sign * 29]])
  }
  for (let height = 187; height < 315; height += 16) hull.box(iron, [28, height, -137], [26, 6, 26])
  solid(iron, [-123, 125, 133], [146, 23, 49])
  for (const side of sides) hull.box(yellow, [-123, 134, 133 + side * 23], [147, 13, 5])
  for (let across = -190; across < -52; across += 11) hull.cylinder(steel, [across, 137, 133], 4, 40)

  solid(iron, [-469, 81, 148], [196, 46, 92])
  for (const sign of sides) {
    solid(orange, [-469, 117, 148 + sign * 42], [194, 31, 10])
    solid(yellow, [-469 + sign * 93, 117, 148], [10, 31, 79])
    for (let across = -553; across <= -385; across += 28) {
      hull.box(yellow, [across, 97, 148 + sign * 46], [8, 71, 6])
      hull.box(black, [across, 77, 148 + sign * 49], [6, 21, 2])
    }
    hull.box(ice, [-370, 89, 148 + sign * 28], [3, 5, 22], true)
  }
  for (let across = -545; across < -380; across += 19) {
    for (const depth of [122, 148, 174]) stone.geometry(new THREE.IcosahedronGeometry(10, 0), shades[Math.abs(across + depth) % 5], new THREE.Matrix4().setPosition(across, 101, depth))
  }

  solid(orange, [-365, -116, -387], [126, 120, 142])
  solid(iron, [-292, -116, -387], [25, 101, 107])
  for (const [index, size] of [94, 82, 70, 58, 45].entries()) {
    hull.box([black, ember, orange, hot, 0xfffaf0][index], [-279 + index, -116, -387], [2.5, size, size], index % 2 === 1 || index === 4)
  }
  lights.push([ember, 212, [-270, -116, -387]])
  for (const side of sides) {
    const depth = -387 + side * 41
    solid(iron, [-388, -32, depth], [38, 59, 38])
    hull.box(ember, [-388, -2, depth], [30, 3, 30], true)
    for (const height of [-44, -21, -10]) hull.box(yellow, [-388, height, depth], [42, 6, 42])
    for (let across = -412; across < -304; across += 18) {
      hull.box(iron, [across, -116, -387 + side * 71], [13, 105, 8])
      hull.box(ember, [across, -116, -387 + side * 76], [4, 72, 3], true)
    }
  }

  for (const [across, height, depth, radius] of [[305, 97, 454, 66], [-154, -184, 484, 79], [231, -187, -491, 57]]) {
    rocks.push({ center: [across, height, depth], radius: radius * .9 })
    const chunk = new THREE.IcosahedronGeometry(radius, 2)
    const vertices = chunk.getAttribute('position')
    for (let index = 0; index < vertices.count; index++) {
      vertices.setX(index, Math.min(radius * .86, vertices.getX(index)))
    }
    stone.geometry(chunk, 0x756683, new THREE.Matrix4().setPosition(across, height, depth))
    for (const side of sides) {
      for (const offset of [-.55, -.18, .18, .55]) {
        const loop = (angle: number): Point => {
          const span = radius * Math.sqrt(1 - offset ** 2) * 1.016
          const front = Math.min(radius * .875, span * Math.cos(angle))
          const reach = span * Math.sin(angle)
          return [across + front, height + (side > 0 ? reach : offset * radius), depth + (side > 0 ? offset * radius : reach)]
        }
        for (let step = 0; step < 20; step++) cable(side > 0 ? yellow : orange, loop(step * Math.PI / 10), loop((step + 1) * Math.PI / 10), 3)
      }
    }
    hull.box(hot, [across + radius * .864, height, depth], [1, radius * .55, 4], true, [.48, 0, 0])
  }

  solid(yellow, [363, 147, -419], [94, 42, 76])
  solid(cream, [380, 182, -419], [52, 30, 67])
  hull.box(black, [405, 182, -419], [6, 21, 64])
  for (let depth = -444; depth <= -394; depth += 10) hull.box(ice, [408, 182, depth], [2, 14, 8], true)
  for (const side of sides) {
    solid(iron, [350, 141, -419 + side * 47], [83, 26, 23])
    hull.box(ice, [308, 141, -419 + side * 47], [3, 16, 15], true)
    hull.box(orange, [345, 141, -419 + side * 58], [52, 23, 5])
  }
  stripes(411, 147, -419, 6)
  hull.box(steel, [367, 211, -419], [2, 32, 2])
  hull.box(ember, [367, 228, -419], [4, 4, 4], true)

  for (const [index, radius] of [45, 38, 29, 19, 10].entries()) {
    const depth = 372 + index * 29
    hull.cylinder(index % 2 ? orange : steel, [-453, -120, depth], radius, 30, false, 12, radius + 2)
    hull.cylinder(black, [-453, -120, depth + 7], radius + 3, 9, false, 12)
    const teeth = radius < 15 ? 5 : radius < 25 ? 8 : 12
    for (let tooth = 0; tooth < teeth; tooth++) {
      const angle = tooth * Math.PI * 2 / teeth + index * .35
      hull.box(yellow, [-453 + radius * Math.cos(angle), -120 + radius * Math.sin(angle), depth + 8], [9, 8, 15], false, [0, 0, angle])
    }
  }
  rocks.push({ center: [-453, -120, 395], radius: 41 })
  colliders.push(
    { center: [-453, -120, 372], size: [66, 66, 30] },
    { center: [-453, -120, 430], size: [45, 45, 30] },
    { center: [-453, -120, 459], size: [32, 32, 30] },
    { center: [-453, -120, 489], size: [19, 19, 31] },
  )
  for (const [across, height, depth] of [[204, 0, 84], [204, 0, -84], [-241, 0, 84], [-241, 0, -84], [0, 256, 0], [0, -243, 0]]) {
    hull.box(yellow, [across, height, depth], [5, 13, 5])
    const tip: Point = [across, height + 8, depth]
    hull.box(ember, tip, [5, 4, 5], true)
    lights.push([ember, 50, tip])
  }
  const orbs: NonNullable<Freighter['orbs']> = []
  const socket = (base: Point, facing: Point) => {
    const normal = new THREE.Vector3(...facing)
    hull.frame.makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal))
    hull.frame.setPosition(...base)
    hull.cylinder(black, [0, 0, 2], 16, 7, false, 12)
    hull.cylinder(steel, [0, 0, 6], 13, 4, false, 12)
    hull.cylinder(ice, [0, 0, 9], 10, 3, true, 12)
    hull.cylinder(iron, [0, 0, 11], 8, 4, false, 12)
    for (const sign of sides) {
      hull.box(orange, [sign * 13, 0, 9], [5, 8, 13])
      hull.box(yellow, [sign * 13, 0, 16], [6, 9, 5])
      hull.box(ice, [sign * 13, 0, 18.6], [3, 6, 1], true)
    }
    orbs.push({ at: new THREE.Vector3(...base).addScaledVector(normal, 27).toArray(), facing })
  }
  socket([189, 58, 133], [1, 0, 0])
  socket([28, 338, -137], [0, 1, 0])
  socket([350, 141, -360.5], [0, 0, 1])
  const model = hull.build(plateMetal())
  const skin = (model.children[0] as THREE.Mesh).geometry
  const positions = skin.getAttribute('position'), normals = skin.getAttribute('normal')
  const coords = new Float32Array(positions.count * 2)
  for (let index = 0; index < positions.count; index++) {
    coords[index * 2] = (Math.abs(normals.getX(index)) > .7 ? positions.getZ(index) : positions.getX(index)) / 48
    coords[index * 2 + 1] = (Math.abs(normals.getY(index)) > .7 ? positions.getZ(index) : positions.getY(index)) / 48
  }
  skin.setAttribute('uv', new THREE.BufferAttribute(coords, 2))
  model.add(stone.build())
  for (const [color, size, center] of lights) glow(model, color, size, center)
  return { model, colliders, rocks, orbs }
}
