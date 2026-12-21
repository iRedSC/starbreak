import * as THREE from 'three'
import type { Freighter } from './freighter'
import { glow, Hull } from './models'
import { plateMetal } from './orbit'

type Point = [number, number, number]

export function fuelDepot(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const iron = 0x727e80, coal = 0x28333a, bone = 0xcac3a9, oxide = 0xa44125
  const teal = 0x527b79, yellow = 0xedaa37, amber = 0xff7026, cream = 0xffe3a0
  const lights: Point[] = [], vents: Point[] = []
  const solid = (color: number, center: Point, size: Point) => {
    hull.box(color, center, size)
    colliders.push({ center, size })
  }
  const beacon = (center: Point) => {
    hull.box(amber, center, [1.4, 1.4, 1.4], true)
    lights.push(center)
  }

  const drum = (center: Point, axis: 'up' | number, radius: number, length: number, paint: number, mark = 0) => {
    if (axis === 'up') hull.frame.makeRotationX(-Math.PI / 2)
    else hull.frame.makeRotationY(axis * Math.PI / 2)
    hull.frame.setPosition(...center)
    const cut = radius > 16 ? 8 : 5
    const bounds = (across: number, rise: number) => {
      const size: Point = axis === 'up' ? [2 * across, length + 1.5, 2 * rise]
        : axis % 2 ? [length + 1.5, 2 * rise, 2 * across] : [2 * across, 2 * rise, length + 1.5]
      const offset = new THREE.Vector3(0, 0, .25).applyMatrix4(hull.frame)
      colliders.push({ center: [offset.x, offset.y, offset.z], size })
    }
    const narrow = radius - cut + 1.25
    bounds(radius + .25, narrow)
    bounds(narrow, radius + .5)
    if (cut === 8) bounds(radius - 3.4, radius - 3.4)
    const shell = (color: number, end: number, width: number, extent: number) => {
      const flat = extent - cut
      hull.face(color, [
        [-flat, -extent, end], [flat, -extent, end], [extent, -flat, end], [extent, flat, end],
        [flat, extent, end], [-flat, extent, end], [-extent, flat, end], [-extent, -flat, end],
      ], width)
    }
    const end = length / 2
    shell(paint, end, length, radius)
    for (const strap of [-1, 1]) {
      shell(coal, strap * (end - 5) + 1.6, 3.2, radius + .35)
      shell(iron, strap * (end - 5) + .82, 1.64, radius + .5)
      hull.cylinder(iron, [0, 0, strap * (end + .2)], radius * .87, .6, false, 16)
      hull.cylinder(paint, [0, 0, strap * (end + .55)], radius * .77, .45, false, 16)
    }
    shell(paint === oxide ? bone : oxide, 3, 6, radius + .18)
    hull.cylinder(coal, [0, 0, end + .85], radius * .41, .65, false, 12)
    hull.cylinder(oxide, [0, 0, end + 1.2], radius * .31, .4)
    hull.cylinder(yellow, [0, 0, end + 1.6], radius * .15, .8)
    for (let bolt = 0; bolt < 12; bolt++) {
      const angle = bolt * Math.PI / 6, ring = radius * .82
      hull.box(coal, [ring * Math.cos(angle), ring * Math.sin(angle), end + .62], [.85, .85, .5])
    }
    if (mark) {
      hull.box(coal, [0, 15, end + .9], [13, 4, .55])
      for (let tick = 0; tick < mark; tick++) hull.box(cream, [-4.5 + tick * 3, 15, end + 1.3], [1.8, 2.8, .4])
      hull.box(iron, [-14, -6, end + .88], [5, 8, .45])
    }
    hull.frame.identity()
  }

  solid(coal, [0, -1, 0], [20, 204, 20])
  for (let face = 0; face < 4; face++) {
    hull.frame.makeRotationY(face * Math.PI / 2)
    for (const depth of [-6, 0, 6]) {
      hull.box(depth === 0 ? oxide : iron, [10.4, -1, depth], [1.6, 201, 3.7])
      for (let height = -83; height <= 87; height += 9) {
        hull.box(depth === 0 ? yellow : coal, [11, height, depth], [1.4, 1.2, 4.6])
      }
    }
  }
  hull.frame.identity()
  solid(iron, [0, -93.5, 0], [47, 40, 47])
  drum([46.75, -93.5, 0], 1, 21, 46.5, bone, 3)
  drum([-46.75, -93.5, 0], -1, 21, 46.5, teal, 4)
  drum([0, -93.5, 46.75], 0, 21, 46.5, 0xbca27e, 1)
  drum([0, -93.5, -46.75], 2, 21, 46.5, bone, 2)

  const deck = (height: number, radius: number) => {
    solid(iron, [0, height, 0], [radius * 2, 3, radius * 2])
    for (let face = 0; face < 4; face++) {
      hull.frame.makeRotationY(face * Math.PI / 2)
      hull.box(coal, [radius, height, 0], [1.2, 3.6, radius * 2 - 1])
      hull.box(oxide, [radius + .6, height, 0], [.5, 1, radius * 2 - 2])
      for (let depth = 4 - radius; depth < radius; depth += 6) {
        hull.box(yellow, [radius + .9, height, depth], [.4, 2.8, 2], false, [.4, 0, 0])
        hull.box(coal, [radius - 1.5, height + 1.55, depth], [2.4, .2, 4])
      }
    }
    hull.frame.identity()
    for (const across of [-radius, radius]) for (const depth of [-radius, radius]) beacon([across, height + 1, depth])
  }
  deck(-38, 48)
  for (const across of [-31, 0, 31]) {
    for (const depth of [-31, 0, 31]) {
      if (!across && !depth) continue
      const paint = !depth ? teal : !across ? oxide : across === depth ? bone : 0xbca27e
      drum([across, -21.5, depth], 'up', 14, 29, paint)
    }
  }

  solid(oxide, [0, 37, 0], [26, 21, 27])
  drum([0, 37, -30], 2, 11, 33, teal)
  for (const side of [-1, 1]) {
    drum([side * 29, 37, -1], side, 11, 32, side > 0 ? bone : teal)
    solid(iron, [side * 6, 36, 38], [5, 6, 50])
    hull.box(yellow, [side * 8.5, 37, 38], [1, 1.6, 48])
    for (let depth = 16; depth < 62; depth += 6) hull.box(coal, [side * 6, 36, depth], [6, 7, 1.5])
  }
  solid(coal, [0, 36, 66], [24, 15, 10])
  hull.cylinder(iron, [0, 36, 71], 7, 1, false, 12)
  hull.cylinder(amber, [0, 36, 71.5], 5.8, .5, true, 12)
  hull.cylinder(coal, [0, 36, 71.75], 4.8, .5, false, 12)
  for (const side of [-1, 1]) beacon([side * 11, 43, 69])

  deck(82, 32)
  for (const across of [-20, 20]) for (const depth of [-20, 20]) {
    drum([across, depth > 0 ? 94 : 96, depth], 'up', 10, depth > 0 ? 20 : 24, depth > 0 ? teal : bone)
  }
  solid(oxide, [21, 89, 0], [21, 11, 17])
  for (let height = 86; height <= 92; height += 2) hull.box(coal, [31.6, height, 0], [.8, 1, 14])
  solid(coal, [23, 99, 0], [25, 9, 19])
  hull.box(bone, [23, 103.6, 0], [26, 1.2, 20])
  for (let depth = -8; depth <= 8; depth += 4) hull.box(cream, [35.6, 100, depth], [.8, 3, 3], true)
  for (const depth of [-6, 0, 6]) {
    const top = depth === 0 ? 115 : 110
    solid(iron, [0, (top + 100) / 2, depth], [5, top - 100, 5])
    hull.box(coal, [0, top - 2, depth], [6, 3, 5.6])
    hull.box(amber, [0, top - .5, depth], [5.5, .8, 5.4], true)
    vents.push([0, top - 4, depth])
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
  for (const center of lights) glow(model, amber, 5, center)
  for (const center of vents) glow(model, amber, 6, center)
  return { model, colliders }
}
