// A lone asteroid with a cave in the face that looks at you (+X). A spider that was once a factory fills the
// cave's mouth, and her legs grip the rock around it. The rock is one list of boulders: they are what you collide with, and the skin you see is
// shrink-wrapped over the same boulders, so what looks solid is solid.
import { BufferGeometry, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import type { Freighter } from './freighter'
import { along, gapAngle, legCount, reach, segments } from './limbs'
import { glow, Hull } from './models'

type Point = [number, number, number]
const tau = 2 * Math.PI
const polar = (depth: number, radius: number, angle: number) => new Vector3(depth, radius * Math.cos(angle), radius * Math.sin(angle))
/** A repeatable random number from 0 to 1 for a whole number. */
const chance = (seed: number) => MathUtils.euclideanModulo(Math.sin(seed * 127.1 + 11.7) * 43758.5453, 1)

/** Old iron, from least to most eaten. */
const rust = [0x6b4a35, 0x7d3f22, 0x3b2f2b]
type Boulder = { center: Vector3, radius: number }
/** The asteroid, from the boulders around the cave's mouth back to its far end. */
const boulders: Boulder[] = (() => {
  const all: Boulder[] = []
  /** A ring of `count` boulders round the cave's axis, each a little out of line and out of size. */
  const ring = (count: number, depth: number, distance: number, radius: number, rough: number, offset = 0) => {
    for (let index = 0; index < count; index++) {
      const seed = all.length * 3
      all.push({
        center: polar(depth + rough * (chance(seed) - .5), distance + rough * .5 * chance(seed + 1), (index + offset) * tau / count),
        radius: radius * (.94 + .12 * chance(seed + 2)),
      })
    }
  }
  // The lip of the mouth, the face around it, the asteroid's shoulders, and its bulk behind the cave.
  ring(16, -78, 442, 138, 34)
  ring(13, -230, 640, 250, 90, .4)
  ring(10, -500, 640, 330, 130)
  all.push({ center: new Vector3(-800, 40, -60), radius: 500 }, { center: new Vector3(-1010, -120, 140), radius: 400 }, { center: new Vector3(-930, 210, 150), radius: 360 })
  // Crags jutting from the lip between her legs.
  for (const [gap, distance, radius] of [[1, 505, 78], [3, 540, 92], [4, 500, 70], [6, 530, 88], [7, 545, 74]] as const) {
    all.push({ center: polar(18, distance, gapAngle(gap)), radius })
  }
  return all
})()

/** How softly neighbouring boulders melt into each other. */
const melt = 22
/** Melting swells the rock; the skin is drawn in this far to sit back on the boulders you actually hit. */
const swell = 5
const offset = new Vector3()
/** Distance from `point` to the rock's surface, below zero inside. */
function gapTo(point: Vector3) {
  let sum = 0
  for (const { center, radius } of boulders) sum += Math.exp(-(offset.subVectors(point, center).length() - radius) / melt)
  return -melt * Math.log(sum) + swell
}
/** Follows a line from `from` along `heading` until it meets the rock. Returns the last point if it never does. */
function meet(from: Vector3, heading: Vector3, reach = 2600) {
  const point = from.clone()
  for (let step = 0, gone = 0; step < 160 && gone < reach; step++) {
    const gap = gapTo(point)
    if (gap < .5) break
    point.addScaledVector(heading, gap * .8)
    gone += gap * .8
  }
  return point
}
/** The rock's surface in front of her at `distance` from the cave's axis: what a leg grips and an orb sits on. */
export const faceAt = (distance: number, angle: number) => meet(polar(620, distance, angle), new Vector3(-1, 0, 0))
/** How low a straight leg can lie in slice `theta` before it meets the rock, as an angle from the hip. */
export function floorAt(theta: number) {
  const point = new Vector3()
  let angle = .9
  for (; angle > -.4; angle -= .02) {
    for (let range = 240; range <= reach; range += 60) if (gapTo(along(theta, angle, range, point)) < segments[0].girth) return angle + .02
  }
  return angle
}

/** The orbs hang in front of the cave, out past where her legs rest: only a leg coming down gets near one. */
const orbCount = 6
const orbRing = { x: 660, radius: 360 }

/** Which way the rock faces at `point`. */
function normalAt(point: Vector3) {
  const probe = new Vector3(), step = 6
  const slope = (x: number, y: number, z: number) =>
    gapTo(probe.copy(point).add(offset.set(x, y, z))) - gapTo(probe.copy(point).sub(offset.set(x, y, z)))
  return new Vector3(slope(step, 0, 0), slope(0, step, 0), slope(0, 0, step)).normalize()
}

/**
 * Where the skin is looked for: lines cast at the rock from the back of the cave, out round the lip, over the face and
 * round to the far end, each as [from depth, from radius, heading depth, heading radius].
 */
const casts: [number, number, number, number][] = [
  [-120, 0, -1, 0], [-120, 0, -1, .5], [-120, 0, -.5, 1], [-120, 0, 0, 1], [-60, 60, 0, 1], [40, 130, -.25, 1],
  [230, 230, -.8, .6], [420, 400, -1, 0], [500, 620, -1, 0], [440, 900, -1, -.25], [150, 1300, -.6, -1], [-300, 1500, -.1, -1],
  [-700, 1500, 0, -1], [-1150, 1400, .2, -1], [-1900, 900, 1, -.7], [-2000, 0, 1, 0],
]
const around = 60, between = 4

const tube = new CylinderGeometry(1, 1, 1, 8).toNonIndexed(), up = new Vector3(0, 1, 0)
/** A round iron bar from one point to another. */
function bar(hull: Hull, from: Vector3, to: Vector3, width: number, color: number, flare = false) {
  const axis = to.clone().sub(from), length = axis.length()
  if (length < .5) return
  hull.geometry(tube, color, new Matrix4().compose(from.clone().lerp(to, .5), new Quaternion().setFromUnitVectors(up, axis.divideScalar(length)), new Vector3(width, length, width)), flare)
}

/** The broken crane claw an orb hangs in, trailing its chain back toward the cave. Built around the orb's centre. */
export const claw = (() => {
  const hull = new Hull()
  for (let prong = 0; prong < 4; prong++) {
    const turn = prong * tau / 4 + .4, bend = polar(-15, 19, turn)
    bar(hull, polar(-26, 3, turn), bend, 2.6, rust[prong % 3])
    bar(hull, bend, polar(3, 17, turn), 1.9, rust[(prong + 1) % 3])
  }
  for (let link = 0; link < 7; link++) {
    const back = new Vector3(-28 - link * 9, 5 * Math.sin(link * .9), 5 * Math.cos(link * .7))
    bar(hull, back, back.clone().add(new Vector3(-8, link % 2 ? 3 : -3, link % 2 ? -2 : 2)), link % 2 ? 1.6 : 2.6, rust[link % 3])
  }
  return hull.build()
})()

export function nest(): Freighter {
  const hull = new Hull()
  const rocks = boulders.map(({ center, radius }) => ({ center: center.toArray() as Point, radius }))

  // The skin.
  const rows: Vector3[][] = []
  for (let row = 0; row <= (casts.length - 1) * between; row++) {
    const index = Math.min(casts.length - 2, Math.floor(row / between)), share = row / between - index
    const [depth, radius, deep, wide] = casts[index].map((value, axis) => MathUtils.lerp(value, casts[index + 1][axis], share))
    rows.push(Array.from({ length: around }, (_, column) => {
      const angle = (column + (row % 2) / 2) * tau / around
      const point = meet(polar(depth, radius, angle), polar(deep, wide, angle).normalize())
      // Chipped a little either way, so it reads as broken rock.
      const end = row === 0 || row === (casts.length - 1) * between
      return end ? point : point.addScaledVector(normalAt(point), 13 * (chance(row * around + column) - .55))
    }))
  }
  const stone = [0x9a8ba0, 0x85778c, 0xa898aa, 0x8f8196, 0x786b80]
  const facets = new Map<number, number[]>()
  const middle = new Vector3()
  const facet = (a: Vector3, b: Vector3, c: Vector3, seed: number) => {
    middle.copy(a).add(b).add(c).divideScalar(3)
    const out = Math.hypot(middle.y, middle.z)
    // Black at the back of the cave, lit like coals where her furnace shines on its walls, bare stone outside.
    const inside = out < 400 ? MathUtils.smoothstep(-middle.x, -30, 210) : 0
    const base = stone[Math.floor(chance(seed) * stone.length)]
    const shade = [16, 8, 0].map((shift, channel) => {
      const lit = (base >> shift & 255) * [1.02, .94, .98][channel]
      const ember = [150, 58, 34][channel]
      return Math.round(inside < .5 ? MathUtils.lerp(lit, ember, inside * 2) : MathUtils.lerp(ember, [34, 10, 10][channel], inside * 2 - 1))
    })
    // A handful of steps of shade is plenty, and keeps the facets in a few batches.
    const color = shade.reduce((sum, value) => sum << 8 | (value & 0xf8), 0)
    const batch = facets.get(color) ?? facets.set(color, []).get(color)!
    batch.push(...a.toArray(), ...b.toArray(), ...c.toArray())
  }
  for (let row = 0; row < rows.length - 1; row++) for (let column = 0; column < around; column++) {
    const next = (column + 1) % around, seed = (row * around + column) * 2
    const [a, b, c, d] = [rows[row][column], rows[row][next], rows[row + 1][column], rows[row + 1][next]]
    if (row % 2) { facet(a, d, b, seed); facet(a, c, d, seed + 1) }
    else { facet(a, c, b, seed); facet(b, c, d, seed + 1) }
  }
  for (const [color, vertices] of facets) {
    hull.geometry(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices, 3)), color, new Matrix4())
  }

  // What is left of the factory she grew out of: pipes sunk in the rock, dead chimneys round the rim, slag vents still
  // glowing, and the spiders that came out wrong.
  const thread = (from: Vector3, to: Vector3, width: number, color: number, flare = false) => bar(hull, from, to, width, color, flare)
  /** A pipe following the rock from one distance out to another, half sunk in it. */
  const pipe = (angle: number, from: number, to: number, width: number, seed: number) => {
    let last: Vector3 | null = null
    for (let distance = from; distance <= to; distance += 45) {
      const point = faceAt(distance, angle + .05 * Math.sin(distance * .02 + seed))
      point.addScaledVector(normalAt(point), width * .35)
      if (last) {
        thread(last, point, width, rust[seed % 3])
        const collar = last.clone().lerp(point, .5), axis = point.clone().sub(last).normalize().multiplyScalar(4)
        thread(collar.clone().sub(axis), collar.clone().add(axis), width * 1.3, rust[(seed + 1) % 3])
      }
      last = point
    }
  }
  for (let gap = 0; gap < legCount; gap++) {
    const angle = gapAngle(gap)
    pipe(angle - .13, 335, 560, 9, gap)
    pipe(angle + .1, 350, 515, 6, gap + 1)
    // A slag vent.
    const vent = faceAt(455, angle), out = normalAt(vent)
    thread(vent.clone().addScaledVector(out, -8), vent.clone().addScaledVector(out, 9), 24, rust[2])
    thread(vent.clone().addScaledVector(out, 8), vent.clone().addScaledVector(out, 10.5), 17, gap % 3 ? 0x3a1206 : 0xb8380c, gap % 3 === 0)
    // Chimneys on the rim, leaning every way.
    for (const side of [-1, 1]) {
      const root = meet(polar(-330, 1500, angle + side * .13), polar(0, -1, angle + side * .13).normalize())
      const lean = polar(.5 * chance(gap * 7 + side), 1, angle + side * .13 + .35 * (chance(gap * 3 + side) - .5)).normalize()
      const tall = 110 + 90 * chance(gap * 5 + side), wide = 15 + 9 * chance(gap + side * 3)
      const top = root.clone().addScaledVector(lean, tall)
      thread(root.clone().addScaledVector(lean, -40), top, wide, rust[(gap + side + 3) % 3])
      for (const share of [.35, .7, .97]) {
        const band = root.clone().lerp(top, share)
        thread(band.clone().addScaledVector(lean, -5), band.clone().addScaledVector(lean, 5), wide * 1.22, rust[(gap + 1) % 3])
      }
      thread(top, top.clone().addScaledVector(lean, 1), wide * .75, 0x120c0a)
    }
    // The ones that came out wrong.
    for (let reject = 0; reject < 2; reject++) {
      const seed = gap * 13 + reject * 5, spot = faceAt(385 + 150 * chance(seed), angle + .22 * (chance(seed + 1) - .5)), size = 10 + 6 * chance(seed + 2)
      spot.addScaledVector(normalAt(spot), size * .4)
      hull.geometry(new IcosahedronGeometry(size, 1), rust[reject], new Matrix4().setPosition(spot))
      for (let limb = 0; limb < 5; limb++) {
        const turn = limb * 1.3 + seed, elbow = spot.clone().add(polar(size * 1.3, size * 1.1, turn))
        thread(spot, elbow, 1.8, rust[2])
        thread(elbow, spot.clone().add(polar(size * .3, size * 2.1, turn + .3)), 1.3, rust[1])
      }
    }
  }

  const orbs = Array.from({ length: orbCount }, (_, index) => ({ at: polar(orbRing.x, orbRing.radius, index * tau / orbCount).toArray() as Point, facing: [1, 0, 0] as Point, loose: true as const }))
  const model = hull.build()
  // Her furnace lights the cave from behind her, so its mouth reads as a mouth and she stands out against it.
  glow(model, 0xff5a1c, 1150, [-150, 0, 0], .5)
  return { model, colliders: [], rocks, orbs }
}

