// Bow toward -Z, twin lab passages above and below the keel. The cage and
// sample raft flank the near approach; three scouts and a listening mast fan out behind.
import * as THREE from 'three'
import type { Freighter } from './freighter'
import { Hull, glow } from './models'
import { plateMetal } from './orbit'

type Point = [number, number, number]

export function researchFleet(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = [], rocks: NonNullable<Freighter['rocks']> = []
  const white = 0xf4fbff, ice = 0x91c9ee, navy = 0x20364c, steel = 0x506f88
  const teal = 0x45ffdc, orange = 0xff7427, gold = 0xffb543, glass = 0x136079
  const lights: Point[] = []
  const place = (...center: Point) => hull.frame.makeTranslation(...center)
  const world = (center: Point): Point => new THREE.Vector3(...center).applyMatrix4(hull.frame).toArray()
  const solid = (paint: number, center: Point, size: Point) => {
    hull.box(paint, center, size)
    colliders.push({ center: world(center), size })
  }
  const sphere = (paint: number, center: Point, radius: number) => {
    hull.geometry(new THREE.IcosahedronGeometry(radius, 2), paint, new THREE.Matrix4().setPosition(...center))
    rocks.push({ center: world(center), radius: radius * .97 })
  }
  const lamp = (center: Point) => {
    hull.box(teal, center, [3, 3, 3], true)
    lights.push(world(center))
  }
  const engine = (across: number, height: number, depth: number, radius: number) => {
    hull.cylinder(steel, [across, height, depth - 2], radius, 7, false, 12, radius * .82)
    hull.cylinder(navy, [across, height, depth], radius * .87, 4, false, 12)
    hull.cylinder(teal, [across, height, depth + 2], radius * .68, 1, true, 12)
    hull.cylinder(glass, [across, height, depth + 2.5], radius * .43, 1, false, 12)
    lights.push(world([across, height, depth + 4]))
  }
  const crate = (across: number, height: number, depth: number, paint: number) => {
    hull.box(paint, [across, height, depth], [29, 19, 23])
    for (const side of [-1, 1]) {
      hull.box(navy, [across, height, depth + side * 8], [29.7, 19.6, 2])
      hull.box(white, [across + side * 14.5, height + 4, depth], [1, 3, 9])
      for (let rib = -4; rib <= 4; rib += 4) {
        hull.box(steel, [across + side * 14.5, height - 3, depth + rib], [.7, 7, 1.4])
      }
    }
  }

  solid(steel, [0, 0, 4], [32, 26, 404])
  for (const side of [-1, 1]) {
    hull.cylinder(ice, [side * 14, 8, 0], 4, 370)
    for (let depth = -176; depth <= 176; depth += 22) {
      hull.box(white, [side * 9, -11, depth], [18, 7, 20])
      hull.box(teal, [side * 17, -6, depth], [1, 2, 13], true)
    }
    solid(ice, [side * 65, 0, 0], [22, 278, 42])
    solid(white, [0, side * 140, 0], [134, 24, 46])
    solid(navy, [side * 35, 0, 0], [41, 12, 14])
    hull.box(ice, [side * 35, 0, 0], [40, 7, 17])
    for (const end of [-1, 1]) {
      sphere(steel, [side * 63, end * 138, 0], 17)
      hull.cylinder(glass, [side * 63, end * 138, 0], 12, 41)
      hull.cylinder(teal, [side * 63, end * 138, 0], 8, 42, true)
      hull.box(navy, [0, side * 140, end * 23], [93, 10, 2])
      for (let pane = -40; pane <= 40; pane += 8) {
        hull.box(teal, [pane, side * 140, end * 24], [5, 4, 1], true)
      }
    }
    for (let deck = -4; deck <= 4; deck++) {
      const height = deck * 28
      hull.box(deck === 0 ? orange : white, [side * 66, height, 0], [24, 25, 44])
      hull.box(navy, [side * 78, height, 0], [2, 13, 39])
      for (let pane = -15; pane <= 15; pane += 6) {
        hull.box(teal, [side * 79, height, pane], [1, 5, 4], true)
      }
      hull.box(glass, [side * 66, height, 0], [9, 18, 45])
    }
    lamp([76, side * 139, 0])
    solid(navy, [side * 31, 0, 109], [32, 42, 100])
    for (let row = 0; row < 4; row++) {
      for (const tier of [-1, 1]) crate(side * 34, tier * 10, 73 + row * 24, row === 2 ? gold : orange)
    }
    hull.box(white, [side * 31, 21, 109], [36, 4, 102])
  }
  solid(white, [0, 0, 190], [86, 44, 58])
  for (const across of [-28, 0, 28]) {
    hull.box(ice, [across, 0, 194], [24, 48, 49])
    hull.box(navy, [across, 24, 196], [18, 2, 35])
    for (let vent = 182; vent <= 210; vent += 4) hull.box(steel, [across, 25, vent], [16, 2, 2])
    engine(across, 0, 221, 13)
  }
  solid(ice, [0, 20, -117], [28, 33, 45])
  solid(glass, [0, 40, -121], [70, 16, 40])
  hull.box(white, [0, 47, -121], [74, 6, 44])
  hull.box(white, [0, 33, -121], [72, 5, 42])
  for (let pane = -30; pane <= 30; pane += 6) hull.box(teal, [pane, 40, -121], [4, 4, 41], true)
  for (const side of [-1, 1]) {
    hull.box(teal, [side * 35, 40, -121], [1, 4, 32], true)
    hull.box(steel, [side * 25, 59, -111], [2, 24, 2])
  }

  hull.cylinder(navy, [0, 0, -192], 21, 22, false, 16)
  for (let band = 0; band < 3; band++) {
    const inner = band * 20, outer = inner + 20, base = -199 - band * band * 2
    const lip = -199 - (band + 1) ** 2 * 2
    const profile = [[inner, base], [outer, lip], [outer, lip + 4], [inner, base + 4]]
    const dish = new THREE.LatheGeometry(profile.map(([radius, depth]) => new THREE.Vector2(radius, depth)), 24)
    hull.geometry(dish.toNonIndexed(), band === 1 ? ice : white, new THREE.Matrix4().makeRotationX(Math.PI / 2))
  }
  for (const [height, width, span] of [[0, 116, 44], [38, 82, 32], [-38, 82, 32]]) {
    colliders.push({ center: [0, height, -206], size: [width, span, 12] })
  }
  hull.cylinder(steel, [0, 0, -217], 3, 39)
  hull.cylinder(teal, [0, 0, -236], 5, 5, true)
  lights.push([0, 0, -239])

  place(335, 110, -472)
  const ore = new THREE.IcosahedronGeometry(70, 2), vertices = ore.getAttribute('position')
  const vertex = new THREE.Vector3()
  for (let index = 0; index < vertices.count; index++) {
    vertex.fromBufferAttribute(vertices, index)
    vertex.multiplyScalar(1 + .1 * Math.sin(vertex.x * .23 + vertex.y * .35 + vertex.z))
    vertices.setXYZ(index, vertex.x, vertex.y, vertex.z)
  }
  hull.geometry(ore, 0x76657c, new THREE.Matrix4())
  rocks.push({ center: world([0, 0, 0]), radius: 63 })
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const across = side * 75, depth = end * 75
      solid(steel, [across, 0, depth], [21, 190, 21])
      for (const tier of [-1, 1]) {
        hull.box(white, [across, tier * 63, depth], [25, 59, 25])
        hull.box(orange, [across, tier * 80, depth], [26, 9, 26])
        if (end === 1) hull.box(navy, [across, tier * 90, 0], [4, 4, 150])
        if (side === 1) hull.box(steel, [0, tier * 86, depth], [150, 4, 4])
      }
      for (const height of [-30, 0, 30]) {
        hull.box(glass, [across, height, depth], [26, 8, 26])
        hull.box(teal, [across / 2, height, depth / 2], [108, 1.2, 1.2], true, [0, -side * end * Math.PI / 4, 0])
      }
      lamp([side * 64, 0, end * 64])
    }
  }

  place(318, -156, 483)
  solid(steel, [0, -32, 0], [74, 10, 160])
  solid(navy, [0, 2, 0], [58, 57, 142])
  for (const side of [-1, 1]) {
    for (let level = -1; level <= 1; level++) {
      for (let slot = 0; slot < 6; slot++) {
        crate(side * 15, 2 + level * 20, slot * 24 - 60, (slot + level) % 4 ? orange : ice)
      }
    }
    hull.box(teal, [side * 37, -32, 0], [2, 3, 145], true)
  }

  place(-390, 174, -332)
  solid(ice, [0, 0, 0], [32, 30, 156])
  solid(white, [0, 0, 15], [136, 13, 38])
  sphere(glass, [0, 7, -69], 17)
  for (const side of [-1, 1]) {
    solid(white, [side * 62, 0, 8], [23, 25, 127])
    hull.cylinder(navy, [side * 62, 0, -72], 2, 48)
    hull.box(glass, [side * 62, 0, -31], [24, 26, 16])
    hull.box(teal, [side * 62, 0, -31], [25, 27, 4], true)
    engine(side * 62, 0, 73, 11)
  }

  place(-455, -152, 70)
  solid(white, [0, 0, 0], [44, 132, 42])
  solid(ice, [0, 55, 0], [58, 24, 86])
  hull.box(glass, [29, 55, 0], [3, 15, 78])
  for (let pane = -34; pane <= 34; pane += 8) hull.box(teal, [31, 55, pane], [2, 6, 5], true)
  for (const side of [-1, 1]) {
    for (const height of [-36, 9]) {
      sphere(ice, [0, height, side * 34], 23)
      hull.cylinder(navy, [0, height, side * 34], 23.6, 6, false, 16)
    }
    hull.box(orange, [side * 22, -14, 0], [3, 90, 9])
  }

  place(-255, 157, 462)
  solid(white, [0, 0, 0], [156, 28, 34])
  solid(steel, [-22, 0, 0], [39, 44, 96])
  sphere(glass, [76, 0, 0], 15)
  for (const side of [-1, 1]) {
    solid(ice, [16, 0, side * 43], [95, 18, 15])
    hull.box(teal, [63, 0, side * 43], [3, 12, 10], true)
    hull.box(orange, [-58, 0, side * 16], [14, 29, 4])
  }

  place(-60, -246, -484)
  solid(steel, [0, 0, 0], [18, 214, 18])
  solid(white, [0, 0, 0], [42, 38, 46])
  for (const side of [-1, 1]) {
    for (let tooth = 1; tooth <= 5; tooth++) {
      const height = side * tooth * 19, length = 148 - tooth * 18
      hull.box(ice, [0, height, 0], [5, 5, length])
      hull.box(teal, [0, height, 0], [3, 3, length + 8], true)
      hull.box(white, [0, height, 0], [20, 8, 20])
    }
    lamp([0, side * 108, 0])
  }
  for (let index = 0; index < 9; index++) {
    place(-180 - index * 29, -84 + Math.sin(index * 1.4) * 56, 364 - index * 19)
    hull.cylinder(white, [0, 0, 0], 3, 6)
    hull.box(teal, [0, 0, -3], [4, 3, 1], true)
    for (const side of [-1, 1]) hull.box(glass, [side * 6, 0, 0], [8, 1, 5])
  }

  const orbs: NonNullable<Freighter['orbs']> = []
  const socket = (base: Point, facing: [1, 0, 0] | [0, 0, 1] | [0, 0, -1]) => {
    hull.frame.makeRotationY(Math.atan2(facing[0], facing[2])).setPosition(...base)
    hull.cylinder(navy, [0, 0, 1], 13, 6, false, 12, 15)
    hull.cylinder(ice, [0, 0, 6], 10, 6, false, 12, 12)
    hull.cylinder(glass, [0, 0, 10], 12, 4, false, 12, 9)
    hull.cylinder(teal, [0, 0, 12], 9, 1, true, 12)
    for (const side of [-1, 1]) {
      hull.box(white, [side * 12, 0, 10], [5, 8, 15])
      hull.box(orange, [side * 12, 0, 16], [5.5, 9, 4])
      hull.box(teal, [side * 12, 0, 18], [3, 5, 1], true)
    }
    orbs.push({ at: world([0, 0, 26]), facing })
  }
  socket([79, 0, 0], [1, 0, 0])
  socket([410, 110, -384], [0, 0, 1])
  socket([318, -154, 411], [0, 0, -1])

  const model = hull.build(plateMetal())
  const skin = (model.children[0] as THREE.Mesh).geometry
  const positions = skin.getAttribute('position'), normals = skin.getAttribute('normal')
  const coords = new Float32Array(positions.count * 2)
  for (let index = 0; index < positions.count; index++) {
    coords[index * 2] = (Math.abs(normals.getX(index)) > .7 ? positions.getZ(index) : positions.getX(index)) / 32
    coords[index * 2 + 1] = (Math.abs(normals.getY(index)) > .7 ? positions.getZ(index) : positions.getY(index)) / 32
  }
  skin.setAttribute('uv', new THREE.BufferAttribute(coords, 2))
  for (const center of lights) glow(model, teal, 45, center, .75)
  return { model, colliders, rocks, orbs }
}
