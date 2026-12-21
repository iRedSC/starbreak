// The spider sits in the X=0 quarry face. Five sloped benches follow her leg
// reach into a narrow throat, sealed by a glazed brass rose at X=940.
import { BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three'
import type { Freighter } from './freighter'
import { legCount } from './limbs'
import { glow, Hull } from './models'

type Point = [number, number, number]
const brass = 0xc58a40, gold = 0xf0c274, copper = 0x9c4934, steel = 0x252031, iron = 0x484051
const fire = 0xff741e, bone = 0xe3d8bc, red = 0x801e32, turn = 2 * Math.PI
const polar = (depth: number, radius: number, angle: number) =>
  new Vector3(depth, radius * Math.cos(angle), radius * Math.sin(angle))

export function nest(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const rocks: NonNullable<Freighter['rocks']> = []
  const orbs: NonNullable<Freighter['orbs']> = []
  const lights: Point[] = []
  const shaft = new CylinderGeometry(1, 1, 1, 6).toNonIndexed()
  const up = new Vector3(0, 1, 0)
  function rod(start: Vector3, end: Vector3, radius: number, color: number) {
    const axis = end.clone().sub(start)
    const scale = new Vector3(radius, axis.length(), radius)
    const rotation = new Quaternion().setFromUnitVectors(up, axis.normalize())
    hull.geometry(shaft, color, new Matrix4().compose(start.clone().lerp(end, .5), rotation, scale), color === fire)
  }

  const glass: number[] = []
  const glint = 0x9bcddd
  function band(inner: Vector3[], outer: Vector3[], colors: number[], windows?: Set<number>) {
    const batches = colors.map(() => [] as number[])
    inner.forEach((point, index) => {
      const next = (index + 1) % inner.length
      const batch = windows?.has(index) ? glass : batches[Math.floor(index * 1.618) % colors.length]
      for (const vertex of [point, outer[index], outer[next], point, outer[next], inner[next]]) {
        batch.push(vertex.x, vertex.y, vertex.z)
      }
    })
    batches.forEach((vertices, index) => {
      const shape = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices, 3))
      hull.geometry(shape, colors[index], new Matrix4(), colors[index] === fire)
    })
  }
  function circle(depth: number, radius: number, count: number, center = new Vector3()) {
    return Array.from({ length: count }, (_, index) => polar(depth, radius, index * turn / count).add(center))
  }
  function ring(center: Vector3, inside: number, outside: number, thickness: number, color: number, count = 24) {
    const edge = (sign: number, radius: number) => circle(sign * thickness / 2, radius, count, center)
    const loops = [edge(-1, inside), edge(1, inside), edge(1, outside), edge(-1, outside)]
    loops.forEach((loop, index) => band(loop, loops[(index + 1) % 4], [color]))
  }

  const lip = circle(0, 215, 48)
  const pit = circle(-150, 215, 48)
  band(circle(-150, 0, 48), pit, [steel])
  band(pit, lip, [iron, steel])
  function crags(depth: number, radius: number, relief: number, jitter: number) {
    return circle(depth, radius, 48).map((point, index) => {
      const scale = 1 + relief * (Math.sin(index * 2.7 + depth) + .6 * Math.cos(index * .65))
      return point.multiplyScalar(scale).setX(depth + jitter * Math.cos(index * 7.4 + depth))
    })
  }
  const cut = crags(0, 705, .032, 0)
  band(lip, cut, [0x756981, 0x71677e, 0x786f85, 0x706479])
  let previous = crags(0, 1170, .02, 0)
  band(cut, previous, [0x564960, 0x493e55, 0x584c66])
  for (const layer of [crags(-125, 1100, .08, 63), crags(-350, 870, .11, 80),
    crags(-554, 455, .14, 62), crags(-672, 214, .15, 46), circle(-710, 0, 48)]) {
    band(previous, layer, [0x443951, 0x504660, 0x382e48, 0x54495d, 0x392f44])
    previous = layer
  }
  colliders.push({ center: [-117, 0, 0], size: [234, 2280, 2280] })

  function gear(center: Vector3, radius: number, teeth: number, depth: number, color: number) {
    const at = (offset: number) => center.clone().setX(center.x + offset)
    ring(center, radius * .65, radius * .89, depth, color, teeth * 2)
    ring(at(1), radius * .12, radius * .31, depth + 2, brass, 12)
    for (let index = 0; index < teeth; index++) {
      const angle = index * turn / teeth
      hull.frame.makeRotationX(angle).setPosition(center)
      hull.box(color, [0, radius * .925, 0], [depth - 1, radius * .16, radius * 2.65 / teeth])
      if (index % (teeth / 6) === 0) hull.box(color, [0, radius * .46, 0], [depth - 2, radius * .49, radius * .13])
    }
    hull.frame.identity()
  }

  ring(new Vector3(-6, 0, 0), 150, 238, 16, brass, 96)
  ring(new Vector3(5, 0, 0), 151, 162, 8, gold, 96)
  ring(new Vector3(4, 0, 0), 172, 208, 6, steel, 96)
  ring(new Vector3(7, 0, 0), 186, 194, 4, copper, 96)
  ring(new Vector3(5, 0, 0), 211, 222, 7, gold, 96)
  for (let tooth = 0; tooth < 96; tooth++) {
    hull.frame.makeRotationX(tooth * turn / 96)
    hull.box(brass, [5, 233, 0], [10, 21, 8])
  }
  hull.frame.identity()
  ring(new Vector3(3, 0, 0), 236, 283, 10, steel, 64)
  ring(new Vector3(10, 0, 0), 248, 270, 9, brass, 64)
  ring(new Vector3(11, 0, 0), 274, 279, 4, fire, 64)
  ring(new Vector3(-44, 0, 0), 206, 218, 19, copper, 48)
  ring(new Vector3(-82, 0, 0), 208, 217, 8, fire, 48)
  for (let index = 0; index < legCount; index++) {
    const angle = (index + .5) * turn / legCount
    gear(polar(19, 271, angle), 25, 12, 7, copper)
    const along = (depth: number, radius: number, side = 0) =>
      polar(depth, radius, angle).add(polar(0, side, angle + Math.PI / 2))
    hull.frame.makeRotationX(angle)
    hull.box(steel, [1, 445, 0], [6, 338, 110])
    hull.box(iron, [4, 569, 0], [5, 123, 139])
    hull.box(red, [7, 598, 0], [4, 47, 112])
    for (const side of [-1, 1]) {
      hull.box(copper, [6, 397, side * 47], [7, 215, 10])
      hull.box(fire, [10, 597, side * 30], [4, 27, 9], true)
    }
    hull.frame.identity()
    for (const side of [-1, 1]) {
      for (const distance of [311, 486, 613]) {
        rod(along(3, distance, side * 46), along(15, distance, side * 46), 7, gold)
      }
      const elbow = along(9, 482, side * 130)
      rod(along(9, 541, side * 42), elbow, 8, copper)
      rod(elbow, along(9, 340, side * 88), 8, copper)
      rod(along(10, 339, side * 88), along(10, 288, side * 30), 6, brass)
    }
    rod(along(10, 280), along(10, 583), 12, brass)
    for (const distance of [304, 451, 480, 559]) rod(along(9, distance), along(9, distance + 13), 16, iron)
    gear(along(15, 375), 72, 24, 10, brass)
    gear(along(14, 413, 96), 39, 12, 9, copper)
    gear(along(15, 526), 43, 12, 10, gold)
    lights.push(along(21, 597).toArray())
    const crossing = polar(6, 462, angle + turn / 16)
    rod(along(6, 526, 41), crossing, 5, steel)
    rod(crossing, polar(6, 526, angle + turn / 8 - .078), 5, steel)
    rod(crossing, polar(6, 285, angle + turn / 16), 4, brass)
  }

  for (let index = 0; index < 4; index++) {
    const angle = index * turn / 4
    const at = polar(50, 600, angle)
    const facing = polar(1, -.35, angle).normalize()
    orbs.push({ at: at.toArray(), facing: facing.toArray() })
    const seat = (depth: number) => at.clone().setX(depth)
    ring(seat(5), 12, 67, 14, steel)
    ring(seat(14), 49, 61, 8, gold)
    for (let step = 0; step < 4; step++) ring(seat(15 + step * 5), 14, 33 - step * 2, 3, step % 2 ? brass : copper)
    ring(seat(33), 15, 23, 4, fire)
    for (let claw = 0; claw < 4; claw++) {
      const slope = angle + (claw + .5) * turn / 4
      const knuckle = seat(31).add(polar(0, 43, slope))
      rod(seat(11).add(polar(0, 53, slope)), knuckle, 10, copper)
      rod(knuckle, seat(43).add(polar(0, 23, slope)), 6, gold)
    }
  }

  const shell = new IcosahedronGeometry(1, 0)
  for (const index of [0, 3, 5]) {
    const angle = (index + 1) * turn / 8
    const anchor = polar(18, 310, angle - .21)
    const far = polar(17, 561, angle + .23)
    const near = polar(15, 525, angle - .24)
    for (let rib = 0; rib <= 5; rib++) {
      const end = near.clone().lerp(far, rib / 5)
      rod(anchor, end, 1.6, bone)
      if (rib === 0) continue
      const last = near.clone().lerp(far, (rib - 1) / 5)
      for (const length of [.42, .68, .91]) rod(anchor.clone().lerp(last, length), anchor.clone().lerp(end, length), 1, bone)
    }
    const husk = anchor.clone().lerp(far, .64).setX(16)
    hull.frame.makeRotationX(angle + .7).setPosition(husk)
    hull.geometry(shell, 0xb7a790, new Matrix4().makeScale(8, 27, 13))
    hull.geometry(shell, red, new Matrix4().makeScale(7, 11, 10).setPosition(0, 23, 0))
    for (const side of [-1, 1]) {
      for (let leg = 0; leg < 4; leg++) {
        const knee = new Vector3(1, 26 - leg * 10, side * (19 + leg * 3))
        rod(new Vector3(0, 15 - leg * 4, 0), knee, 2, bone)
        rod(knee, new Vector3(4, knee.y - 16, side * 14), 1.5, bone)
      }
    }
    hull.frame.identity()
  }

  for (const index of [0, 1, 3, 4, 5, 7]) {
    const mouth = polar(14, 430, index * turn / 8)
    ring(mouth, 44, 56, 13, steel)
    ring(mouth.clone().setX(21), 45, 50, 5, copper)
    band(circle(2, 0, 24, mouth), circle(2, 45, 24, mouth), [0x070510])
  }

  const sides = 13
  const half = Math.PI / sides
  const slopes = [.12, .5, .87, 1.2, 1.455]
  const radiusAt = (depth: number, slope: number) => 220 + (860 - (depth - 40) * Math.sin(slope)) / Math.cos(slope)
  const throat = radiusAt(900, slopes[slopes.length - 1])
  const benches = slopes.map((slope, index) => {
    const next = slopes[index + 1]
    const depth = next === undefined ? 900 : 40 + 860 * (Math.cos(slope) - Math.cos(next)) / Math.sin(next - slope)
    return { depth, radius: radiusAt(depth, slope), slope }
  })
  benches.push({ depth: 940, radius: throat, slope: 0 })
  const polygon = (depth: number, radius: number) => Array.from({ length: sides }, (_, panel) =>
    polar(depth, radius / Math.cos(half), (2 * panel - 1) * half))
  let start = 0, wide = radiusAt(0, slopes[0])
  const quarry = [0x41364f, 0x54455d, 0x4b405a, 0x372f47, 0x62516b]
  for (const [tier, { depth, radius, slope }] of benches.entries()) {
    const length = Math.hypot(depth - start, radius - wide)
    const front = polygon(depth, radius)
    const back = polygon(start, wide)
    const windows = new Set(tier === 1 || tier === 2 ? [2, 3, 4, 9, 10] : [])
    band(back, front, quarry, windows)
    const seam = polygon(depth - 5 * Math.cos(slope), radius + 5 * Math.sin(slope) - 2)
    const stripe = polygon(depth - 16 * Math.cos(slope), radius + 16 * Math.sin(slope) - 2)
    band(stripe, seam, tier % 2 ? [copper] : [0x89778d, 0x7a687f])
    for (let panel = 0; panel < sides; panel++) {
      const spin = panel * half * 2
      const center = polar((start + depth) / 2 + 22 * Math.sin(slope), (wide + radius) / 2 + 22 * Math.cos(slope), spin)
      const size: Point = [slope ? length + 4 : length, 44, 2 * wide * Math.tan(half) + 6]
      colliders.push({ center: center.toArray(), size, spin, tilt: -slope })
      hull.frame.makeRotationX(spin).multiply(new Matrix4().makeRotationZ(-slope)).setPosition(center)
      if (windows.has(panel)) {
        const edge = (fraction: number, side: number) => new Vector3(length * (fraction - .5), -22,
          side * (wide + fraction * (radius - wide)) * Math.tan(half))
        for (const side of [-1, 1]) {
          const inset = new Vector3(0, -3, -side * 9)
          rod(edge(0, side).add(inset), edge(1, side).add(inset), 1.5, glint)
          if (side === 1 || !windows.has(panel - 1)) rod(edge(0, side), edge(1, side), 9, brass)
        }
        for (const fraction of [0, .5, 1]) {
          const girth = fraction === .5 ? 3 : 8
          if (fraction !== 0 || tier === 1) rod(edge(fraction, -1), edge(fraction, 1), girth, brass)
          const inset = new Vector3((fraction === 1 ? -1 : 1) * (girth + 1), -2, 0)
          rod(edge(fraction, -1).add(inset), edge(fraction, 1).add(inset), 1.3, glint)
        }
        hull.frame.multiply(new Matrix4().makeTranslation(0, 0, edge(.5, 1).z))
      } else if (tier < 4) {
        const paint = (panel + tier) % 3 === 0 ? copper : iron
        hull.box(steel, [0, -22, 0], [length, 5, 54])
        for (const side of [-1, 1]) {
          rod(new Vector3(-length / 2, -25, side * 16), new Vector3(length / 2, -25, side * 16), 5, paint)
        }
        for (const offset of [-.33, .33]) hull.box(brass, [length * offset, -26, 0], [9, 11, 51])
      }
      if (tier < 4 && (panel + tier * 2) % 4 === 0) {
        hull.box(steel, [0, -24, 0], [74, 18, 66])
        for (let slot = -2; slot <= 2; slot++) hull.box(fire, [slot * 12, -34, 0], [6, 3, 44], true)
        if (tier < 3) lights.push(new Vector3(0, -40, 0).applyMatrix4(hull.frame).toArray())
      }
      hull.frame.identity()
      if (tier < 2) {
        const angle = spin - half
        const normal = (slope + slopes[tier + 1]) / 2
        const boulder = front[panel].clone().add(polar(43 * Math.sin(normal), 43 * Math.cos(normal), angle))
        const extent = 56 + panel % 4
        rocks.push({ center: boulder.toArray(), radius: extent })
        hull.geometry(new IcosahedronGeometry(extent, 1), quarry[panel % quarry.length], new Matrix4().setPosition(boulder))
      }
    }
    start = depth
    wide = radius
  }

  for (let index = 0; index < 8; index++) {
    const angle = (index + .5) * turn / 8
    const hub = polar(10, 875, angle)
    for (const side of [-1, 1]) {
      const offset = polar(0, side * 35, angle + Math.PI / 2)
      rod(polar(10, 630, angle).add(offset), polar(10, 1080, angle).add(offset), 11, side === 1 ? copper : steel)
    }
    gear(hub, index % 2 ? 102 : 148, 24, 20, index % 2 ? copper : brass)
    if (index % 2) continue
    const tip = polar(262, 1040, angle + .15)
    const hanging = polar(114, 1000, angle - .16)
    for (let rib = 0; rib <= 6; rib++) {
      const end = hanging.clone().lerp(tip, rib / 6)
      rod(hub, end, 1.8, bone)
      if (rib === 0) continue
      const last = hanging.clone().lerp(tip, (rib - 1) / 6)
      for (const fraction of [.52, .73, .94]) rod(hub.clone().lerp(last, fraction), hub.clone().lerp(end, fraction), 1.2, bone)
    }
    const husk = hub.clone().lerp(hanging, .76)
    hull.geometry(shell, 0xd3c6a7, new Matrix4().makeScale(22, 37, 18).setPosition(husk))
    for (let link = 0; link < 9; link++) {
      const point = polar(27 + link * 25, 1040 - 38 * Math.sin(link * Math.PI / 8), angle - .16)
      if (link % 2) ring(point, 9, 15, 6, brass, 8)
      else rod(point.clone().setX(point.x - 24), point.clone().setX(point.x + 24), 6, iron)
    }
  }

  const gate = new Vector3(952, 0, 0)
  colliders.push({ center: gate.toArray(), size: [24, 606, 606] })
  ring(gate, 269, 304, 24, steel, 64)
  ring(new Vector3(940, 0, 0), 267, 276, 8, brass, 64)
  const rim = circle(940, 269, 64)
  rim.forEach((point, index) => glass.push(940, 0, 0, ...point.toArray(), ...rim[(index + 1) % rim.length].toArray()))
  for (const radius of [107, 215, 267]) {
    if (radius !== 267) ring(new Vector3(939, 0, 0), radius, radius + 3, 5, brass, 64)
    ring(new Vector3(939, 0, 0), radius - 1, radius, 2, glint, 64)
  }
  for (let index = 0; index < 32; index++) {
    hull.frame.makeRotationX((index + 2) * turn / 32)
    hull.box(gold, [936, 266, 0], [7, 15, 9])
    if (index % 4 !== 0) continue
    hull.box(brass, [938, 147, 0], [9, 244, 9])
    hull.box(glint, [939, 147, 5], [2, 240, 1], true)
    for (const radius of [108, 216]) hull.box(gold, [933, radius, 0], [5, 15, 15], false, [Math.PI / 4, 0, 0])
  }
  hull.frame.identity()
  ring(new Vector3(941, 0, 0), 0, 28, 12, steel)
  gear(new Vector3(932, 0, 0), 34, 18, 8, brass)
  const model = hull.build()
  const glazing = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(glass, 3))
  model.add(new Mesh(glazing, new MeshBasicMaterial({ color: 0x8dc8ed, transparent: true, opacity: .13, depthWrite: false, side: DoubleSide })))
  for (const center of lights) glow(model, fire, 104, center, .55)
  return { model, colliders, rocks, orbs }
}
