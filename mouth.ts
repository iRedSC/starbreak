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
  const profile = [
    [24, 186, 258], [48, 185, 255], [68, 180, 250], [86, 174, 245],
    [102, 165, 239], [116, 156, 232], [134, 164, 222], [158, 188, 207],
  ]

  for (let quarter = 0; quarter < 4; quarter++) {
    hull.frame.makeRotationX(quarter * Math.PI / 2)
    const world = (point: Point): Point => new THREE.Vector3(...point).applyMatrix4(hull.frame).toArray()
    for (let step = -7; step <= 7; step++) {
      const index = Math.abs(step), sign = Math.sign(step)
      const [end, inner, outer] = profile[index]
      const start = index ? profile[index - 1][0] : -end
      const span = end - start, station = sign * (start + end) / 2, height = outer - inner
      const center: Point = [0, inner + height / 2, station]
      colliders.push({ center: world(center), size: quarter % 2 ? [62, span, height] : [62, height, span] })
      hull.box(coal, [-1.5, center[1], station], [59, height, span])
      const plate = (paint: number, front: number, rise: number, tall: number, width: number, offset = 0, lit = false) => {
        hull.box(paint, [(front + 27) / 2, inner + rise, station + offset], [front - 27, tall, width], lit)
      }
      const paint = paints[(quarter * 3 + step + 7) % paints.length]
      hull.box(iron, [-31, center[1], station], [2, height - 4, span - 2])
      if (index === 7) {
        plate(oxide, 31, 9.5, 17, 22)
        for (const row of [5, 14]) {
          hull.cylinder(steel, [31, inner + row, station], 2, 23)
          hull.cylinder(coal, [31, inner + row, station - sign * 5], 3, 12)
        }
        plate(brass, 34.5, 9.5, 18, 5, sign * 9)
        plate(amber, 34.9, 9.5, 10, 1.6, sign * 9, true)
        continue
      }

      plate(index === 6 ? brass : steel, 30, 7, 13, span - 1)
      plate(coal, 31, 6, 8, span - 2)
      const lanes = Math.ceil(span / 12)
      for (let lane = 0; lane < lanes; lane++) {
        const offset = span * ((lane + .5) / lanes - .5)
        plate(cyan, 31.8, 6, 2.8, span / lanes - 2.6, offset, true)
        for (const depth of [-22, 0, 22]) {
          hull.box(cyan, [depth, inner, station + offset], [2.4, .6, span / lanes - 3], true)
        }
      }
      if (index % 2 === 0) lights.push(world([32, inner + 6, station]))
      for (const depth of [-13, 12]) {
        hull.box(iron, [depth, inner, station], [12, 1.6, span - 1.5])
      }

      plate(index === 6 ? oxide : paint, 30.5, height / 2 - 1, height - 31, span - 1.4)
      plate(iron, 30, height - 8, 14, span - 1)
      for (const side of [-1, 1]) {
        for (const rise of [17, height - 20]) {
          plate(coal, 31.2, rise, 1.4, 1.4, side * (span / 2 - 2.6))
        }
        hull.cylinder(side === 1 ? oxide : coal, [30, outer - 8 + side * 2, station], 1.55, span - .4)
      }
      plate(steel, 32, height - 8, 10, 2, span / 2 - 3)
      if (index === 0) {
        plate(oxide, 31, 35, 37, 44)
        const digits = ['bc', 'abdeg', 'abcdg', 'bcfg']
        const bars = [[10, 0, 3, 12], [5, -5, 8, 3], [-5, -5, 8, 3], [-10, 0, 3, 12],
          [-5, 5, 8, 3], [5, 5, 8, 3], [0, 0, 3, 12]]
        for (const [place, code] of ['abcdef', digits[quarter]].entries()) {
          for (const letter of code) {
            const [rise, offset, tall, width] = bars[letter.charCodeAt(0) - 97]
            plate(bone, 31.6, 35 + rise, tall, width, offset + 9 - place * 18)
          }
        }
      } else if (index === 1) {
        plate(coal, 31.5, 35, 27, 19)
        for (let row = 24; row <= 46; row += 4) {
          plate(amber, 32, row, 1.3, 15, 0, true)
          plate(iron, 33, row + 1.6, 1.6, 17)
        }
      } else if (index === 2) {
        plate(bone, 33, 36, 22, 18)
        plate(coal, 33.6, 35, 9, 17)
        for (let pane = -6; pane <= 6; pane += 3) plate(pane === 3 ? cyan : 0xffdb91, 34, 35, 5, 2, pane, true)
        plate(teal, 34.5, 42, 3, 19)
      } else if (index === 3 || index === 4) {
        plate(coal, 31, 35, 34, 11)
        for (const side of [-1, 1]) {
          hull.box(brass, [32, inner + 35, station + side * 5], [3, 36, 2])
        }
        for (let rib = 0; rib < 4; rib++) {
          hull.box(brass, [32 + (rib % 2) * .3, inner + 23 + rib * 8, station], [2, 1.8, 12], false, [rib % 2 ? .68 : -.68, 0, 0])
        }
        plate(oxide, 34, 50, 7, 13)
      } else {
        plate(coal, 31, 29, 22, 11)
        for (let row = 22; row <= 36; row += 7) {
          for (const side of [-1, 1]) {
            hull.box(brass, [31.6 + side * .15, inner + row, station + side * 2.5], [1, 2.5, 5.5], false, [side * .52, 0, 0])
          }
        }
      }
    }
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
  for (const center of lights) glow(model, cyan, 10, center)
  return { model, colliders }
}
