import * as THREE from 'three'
import { glow, Hull } from './models'
import { plateMetal } from './orbit'

type Point = [number, number, number]

export type Freighter = {
  model: THREE.Group
  /**
   * Solid boxes in model space. A box may also have a `tilt`: a further rotation in radians about its own
   * Z axis, applied after `spin` (so its frame is translate, then turn about X by `spin`, then about Z by
   * `tilt`), for walls that also lean toward or away from that axis: a dome, a funnel.
   * A box is axis-aligned unless it has a `spin`: a rotation in radians
   * about the X axis through its own centre, for the walls of something round whose axis is X.
   */
  colliders: { center: Point, size: Point, spin?: number, tilt?: number }[]
  /** Solid balls in model space, for anything round: asteroids, domes, tanks. */
  rocks?: { center: Point, radius: number }[]
  /**
   * Orbs mounted on the landmark, in model space. `at` is the orb's centre, held clear of the surface by
   * its mount; `facing` is a unit vector pointing straight away from the surface it is mounted on, which
   * is the side you fly in from and the way a slam throws you. A `loose` orb hangs free: a slam throws you wherever you steer.
   */
  orbs?: { at: Point, facing: Point, loose?: true }[]
}

/** Everything solid about a landmark, in its own space. */
export type Solids = Pick<Freighter, 'colliders' | 'rocks'>

export function freighter(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const iron = 0x687477, coal = 0x262e38, bone = 0xd2cbb5, oxide = 0xb44e2b
  const yellow = 0xf3ab32, cyan = 0x75eeff, amber = 0xff963b
  const solid = (color: number, center: Point, size: Point) => {
    hull.box(color, center, size)
    colliders.push({ center, size })
  }
  const lights: Point[] = []
  const beacon = (center: Point) => {
    hull.box(amber, center, [1.6, 1.6, 1.6], true)
    lights.push(center)
  }

  solid(iron, [0, -3, -12], [44, 38, 302])
  solid(bone, [0, -7, -177], [76, 52, 44])
  solid(coal, [0, -10, -204], [56, 34, 10])
  for (const side of [-1, 1]) {
    hull.box(oxide, [side * 27, -7, -177], [9, 53, 45])
    hull.box(iron, [side * 18, -10, -209], [15, 30, 2])
    hull.box(cyan, [side * 18, -3, -210], [12, 1, .5], true)
    beacon([side * 38, 18, -197])
    hull.cylinder(coal, [side * 14, 15, -14], 3, 270)
    hull.cylinder(oxide, [side * 14, 16, -14], 2, 272)
    for (let deck = -140; deck < 120; deck += 20) {
      hull.box(deck === -80 ? oxide : bone, [side * 5, 16, deck], [9.6, 3, 19])
      hull.box(coal, [side * 12, -22, deck], [12, 3, 17])
    }

    for (const [index, depth] of [-106, -20, 66].entries()) {
      if (side === 1 && index === 1) continue
      hull.box(coal, [side * 42, -17, depth], [40, 54, 64])
      colliders.push({ center: [side * 43, -17, depth], size: [42, 56, 64] })
      for (const row of [-1, 1]) {
        for (const column of [-1, 1]) {
          const height = -17 + row * 14, station = depth + column * 16
          const paint = [oxide, 0x547b80, bone, 0x985334, 0x86918a][index + (row + column + 2) / 2]
          hull.box(paint, [side * 43, height, station], [41, 26, 30])
          for (let rib = -12; rib <= 12; rib += 4) {
            hull.box(paint, [side * 63.6, height, station + rib], [1, 23, 1.2])
          }
          hull.box(coal, [side * 64, height + 6, station - 7], [1, 5, 10])
          hull.box(bone, [side * 64.6, height + 6, station - 7], [.4, 2, 8])
        }
        hull.box(iron, [side * 43, -17, depth + row * 30], [43, 57, 4])
        hull.box(yellow, [side * 43, 11, depth + row * 30], [44, 2, 4.2])
        hull.box(cyan, [side * 64.5, -17, depth + row * 30], [1, 3, 2], true)
      }
    }
  }

  solid(iron, [45, -32, -20], [46, 6, 66])
  solid(bone, [42, 8, -20], [40, 6, 66])
  hull.box(coal, [22, -12, -20], [2, 34, 54])
  for (const side of [-1, 1]) {
    solid(oxide, [42, -12, -20 + side * 30], [40, 34, 6])
    hull.box(cyan, [62, -12, -20 + side * 28], [1, 29, 1], true)
    for (let across = 26; across < 68; across += 6) {
      hull.box(amber, [across, -29, -20 + side * 19], [3, .5, 1], true)
    }
    beacon([68, -29, -20 + side * 31])
  }
  for (let stripe = -44; stripe <= 4; stripe += 6) {
    hull.box(yellow, [62.2, 8, stripe], [1, 5, 3], false, [.42, 0, 0])
  }

  solid(iron, [0, -9, 151], [122, 56, 70])
  solid(bone, [-9, 33, 139], [32, 28, 32])
  solid(coal, [-9, 50, 135], [64, 12, 30])
  hull.box(bone, [-9, 55, 135], [66, 4, 32])
  hull.box(oxide, [-17, 33, 122.8], [7, 28, 1])
  for (let pane = -38; pane <= 20; pane += 4) {
    hull.box(pane % 3 ? cyan : amber, [pane, 50, 120], [3, 2, 1], true)
  }
  solid(iron, [-29, 60, 141], [4, 6, 4])
  beacon([-29, 63, 141])
  for (const side of [-1, 1]) {
    hull.box(cyan, [-9 + side * 32, 50, 134], [1, 2, 23], true)
    hull.box(oxide, [0, -9, 151 + side * 24], [123, 57, 8])
    for (let slot = 134; slot <= 168; slot += 4) {
      hull.box(coal, [side * 61, -9, slot], [2, 36, 2.5])
      hull.box(coal, [side * 44, 19, slot], [23, 2, 2.5])
    }
    beacon([side * 61, 18, 185])
  }
  for (const across of [-40, 0, 40]) {
    hull.box(coal, [across, -9, 196], [34, 34, 20])
    colliders.push({ center: [across, -9, 198], size: [34, 34, 24] })
    hull.cylinder(iron, [across, -9, 197], 19, 21, false, 12, 20)
    hull.cylinder(coal, [across, -9, 208], 17, 2, false, 12)
    hull.cylinder(cyan, [across, -9, 209], 14, 1, true, 12)
    hull.cylinder(iron, [across, -9, 209.5], 11, 1, false, 12)
    hull.cylinder(cyan, [across, -9, 210], 6, .5, true)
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
  for (const center of lights) glow(model, amber, 14, center)
  for (const across of [-40, 0, 40]) glow(model, cyan, 48, [across, -9, 211], .55)
  return { model, colliders }
}
