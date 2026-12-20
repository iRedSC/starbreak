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

  solid(coal, [0, -31, 0], [16, 10, 416])
  for (const side of [-1, 1]) {
    const across = side * 11
    hull.cylinder(side > 0 ? oxide : teal, [across, -30, 0], 3.6, 415, false, 12)
    colliders.push({ center: [across, -30, 0], size: [6.6, 6.6, 415] })
    for (let depth = -200; depth <= 200; depth += 20) {
      hull.cylinder(iron, [across, -30, depth], 4.1, 2.4, false, 12)
      hull.box(iron, [side * 7, -35, depth], [3, 3, 19.6])
      hull.box(yellow, [side * 7, -25.8, depth], [2, 1, 8])
      hull.box(iron, [side * 8.4, -31, depth], [1.6, 2, 20], false, [side * .42, 0, 0])
    }
  }

  const drum = (side: number, depth: number, large: boolean, paint: number, mark: number) => {
    const radius = large ? 26 : 12, cut = large ? 9 : 6
    const height = large ? 6 : -8, length = large ? 46 : 37
    const across = side * (18 + length / 2)
    const narrow = radius - cut + 2, middle = radius - cut / 2 + .6
    for (const [rise, span] of [[radius, narrow], [middle, middle], [narrow, radius]]) {
      colliders.push({ center: [across, height, depth], size: [length + 1, 2 * rise, 2 * span] })
    }
    hull.frame.makeRotationY(side * Math.PI / 2).setPosition(across, height, depth)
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
      shell(iron, strap * (end - 5) + .9, 1.8, radius + .6)
      hull.cylinder(iron, [0, 0, strap * (end + .2)], radius * .87, .6, false, 16)
      hull.cylinder(paint, [0, 0, strap * (end + .55)], radius * .77, .45, false, 16)
    }
    shell(large ? oxide : yellow, 3, 6, radius + .18)
    hull.cylinder(coal, [0, 0, end + .85], radius * .41, .65, false, 12)
    hull.cylinder(oxide, [0, 0, end + 1.25], radius * .31, .5)
    hull.cylinder(yellow, [0, 0, end + 1.6], radius * .15, .45)
    for (let bolt = 0; bolt < 12; bolt++) {
      const angle = bolt * Math.PI / 6, ring = radius * .82
      hull.box(coal, [ring * Math.cos(angle), ring * Math.sin(angle), end + .62], [.85, .85, .5])
    }
    if (large) {
      hull.box(coal, [0, 15, end + .9], [13, 4, .55])
      for (let tick = 0; tick < mark; tick++) hull.box(cream, [-4.5 + tick * 3, 15, end + 1.3], [1.8, 2.8, .4])
      hull.box(iron, [-14, -6, end + .88], [5, 8, .45])
    }
    hull.frame.identity()
  }

  for (const [index, depth] of [-162, -54, 54, 162].entries()) {
    const side = index === 0 || index === 2 ? 1 : -1
    solid(iron, [0, -23, depth], [122, 7, 44])
    drum(side, depth, true, [bone, teal, 0xbca27e, bone][index], index + 1)
    for (const offset of [-14, 14]) drum(-side, depth + offset, false, offset < 0 ? teal : bone, 0)
    for (const edge of [-1, 1]) {
      hull.box(coal, [0, -23, depth + edge * 21], [123, 8, 3])
      for (let stripe = -57; stripe <= 57; stripe += 6) {
        hull.box(yellow, [stripe, -23, depth + edge * 22.6], [3, 6, .5], false, [0, 0, -.4])
      }
      hull.box(oxide, [edge * 61, -23, depth], [2, 7, 39])
      beacon([edge * 61, -19, depth])
    }
    const pump = -side * 45
    solid(oxide, [pump, 8, depth], [18, 9, 36])
    hull.box(iron, [pump, 12.6, depth], [20, 1.2, 38])
    for (const offset of [-12, 0, 12]) {
      hull.box(coal, [pump - side * 9, 8, depth + offset], [1, 7, 8])
      for (const slat of [-2, 0, 2]) hull.box(iron, [pump - side * 9.6, 8 + slat, depth + offset], [.7, 1, 7])
    }
    hull.cylinder(yellow, [pump + side * 9, 8, depth], 1.6, 35)
    for (const offset of [-10, 10]) hull.cylinder(coal, [pump + side * 9, 8, depth + offset], 2, 2)
    if (index === 1) {
      solid(bone, [44, 22, depth], [27, 18, 32])
      solid(coal, [44, 36, depth], [38, 10, 42])
      hull.box(teal, [44, 41, depth], [40, 2, 44])
      for (let pane = -18; pane <= 18; pane += 4) hull.box(cream, [63, 36, depth + pane], [1, 3, 3], true)
      for (const edge of [-1, 1]) {
        hull.box(cream, [44, 36, depth + edge * 21], [31, 3, 1], true)
        beacon([61, 42, depth + edge * 18])
      }
    } else {
      const top = index === 3 ? 50 : 41
      solid(coal, [pump, (13 + top) / 2, depth], [6, top - 13, 6])
      for (let level = 16; level < top - 3; level += 8) hull.box(oxide, [pump, level, depth], [7, 4, 7])
      hull.box(yellow, [pump, top - 2, depth], [8, 3, 8])
      hull.box(cream, [pump, top, depth], [5, 2, 5], true)
      vents.push([pump, top + 1, depth])
    }
  }

  solid(iron, [0, -19, 199], [12, 15, 12])
  solid(oxide, [28, -12, 199], [64, 7, 8])
  hull.box(coal, [28, -8, 199], [64, 1.5, 10])
  for (const across of [33, 57]) {
    solid(yellow, [across, 0, 199], [6, 22, 6])
    solid(iron, [across, 11, 199], [9, 9, 16])
    hull.cylinder(coal, [across, 11, 207], 5, 2, false, 12)
    hull.cylinder(amber, [across, 11, 208], 3.6, .5, true, 12)
    hull.cylinder(iron, [across, 11, 208.5], 2.8, .7)
    beacon([across, 16, 199])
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
  for (const center of vents) glow(model, amber, 11, center)
  return { model, colliders }
}
