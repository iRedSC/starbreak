// Eight stones cup a spiral silk funnel behind the boss. The +X approach stays open.
import { CylinderGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three'
import type { Freighter } from './freighter'
import { glow, Hull } from './models'

type Point = [number, number, number]

export function nest(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const orbs: NonNullable<Freighter['orbs']> = []
  const rocks: NonNullable<Freighter['rocks']> = []
  const lights: [Point, number][] = []
  const silk = 0xdcebd0, shadow = 0x849e92, blood = 0x952236
  const tau = Math.PI * 2
  const polar = (depth: number, radius: number, angle: number) =>
    new Vector3(depth, radius * Math.cos(angle), radius * Math.sin(angle))
  const strand = new CylinderGeometry(1, 1, 1, 5, 1, true).toNonIndexed()
  const up = new Vector3(0, 1, 0)
  function thread(start: Vector3, end: Vector3, width: number, color = silk, luminous = true) {
    const direction = end.clone().sub(start)
    const scale = new Vector3(width, direction.length() + width, width)
    const rotation = new Quaternion().setFromUnitVectors(up, direction.normalize())
    hull.geometry(strand, color, new Matrix4().compose(start.clone().lerp(end, .5), rotation, scale), luminous)
  }

  const bead = new IcosahedronGeometry(1, 1)
  function orb(center: Vector3, radius: number, color: number, luminous = false) {
    hull.geometry(bead, color, new Matrix4().makeScale(radius, radius, radius).setPosition(center), luminous)
  }
  function egg(center: Vector3, radius: number) {
    rocks.push({ center: center.toArray(), radius: radius * .97 })
    orb(center, radius, 0x96a83e, true)
    const crown = center.clone().add(new Vector3(radius * .81, 0, 0))
    orb(crown, radius * .39, 0xeaff85, true)
    lights.push([crown.clone().setX(center.x + radius * 1.22).toArray(), radius * 5])
    for (let rib = 0; rib < 7; rib++) {
      const angle = rib * tau / 7
      let previous = center.clone().add(polar(-radius * .9, radius * .45, angle))
      for (let step = 1; step <= 6; step++) {
        const arc = 2.68 - step * .39
        const next = center.clone().add(polar(radius * Math.cos(arc), radius * Math.sin(arc), angle + step * .12))
        thread(previous, next, radius * .061, rib % 3 ? 0xe1db93 : blood, false)
        previous = next
      }
    }
  }
  egg(new Vector3(-316, 0, 0), 79)
  for (let index = 0; index < 7; index++) {
    egg(polar(-393 + 29 * Math.sin(index * 4), 108, index * tau / 7), 54 + index % 3 * 6)
  }

  const spokes = 24
  function knot(index: number, radius: number) {
    const angle = index * tau / spokes
    const depth = -149 - 204 * ((420 - radius) / 340) ** 3 + 7 * Math.sin(angle * 5)
    return polar(depth, radius * (1 + .024 * Math.sin(angle * 7)), angle)
  }
  for (let index = 0; index < spokes; index++) {
    let previous = knot(index, 80)
    for (let turn = 0; turn <= 9; turn++) {
      const radius = turn === 9 ? 420 : 89 + (turn + index / spokes) * 36
      const start = knot(index, radius)
      const end = knot(index + 1, radius + (turn === 9 ? 0 : 36 / spokes))
      const sag = start.clone().lerp(end, .5).multiplyScalar(.964)
      const width = turn === 9 ? 3 : 1.25
      thread(previous, start, index % 3 === 1 ? 2.8 : 1.7)
      thread(start, sag, width, shadow)
      thread(sag, end, width, shadow)
      previous = start
    }
  }

  function stone(center: Vector3, radius: number, color: number) {
    rocks.push({ center: center.toArray(), radius: radius * .9 })
    const shape = new IcosahedronGeometry(radius, 1)
    const vertices = shape.getAttribute('position')
    const point = new Vector3()
    for (let index = 0; index < vertices.count; index++) {
      point.fromBufferAttribute(vertices, index)
      point.multiplyScalar(1 + .106 * Math.sin(point.x + point.y * 3 + point.z * 1.7))
      vertices.setXYZ(index, point.x, point.y, point.z)
    }
    hull.geometry(shape, color, new Matrix4().makeRotationZ(radius).setPosition(center))
  }
  const anchors = [166, -312, 75, -226, 203, -360, 118, -250].map((depth, index) =>
    polar(depth, 640, (index + .5) * tau / 8))
  anchors.forEach((center, index) => {
    const radius = [148, 165, 131, 159, 142, 170, 153, 136][index]
    const angle = (index + .5) * tau / 8
    stone(center, radius, index % 2 ? 0x51445e : 0x40374f)
    stone(center.clone().add(polar(73, 86, angle + 1.84)), radius * .59, 0x675671)
    if (index % 2 === 0) {
      const at = polar(center.x + 6, 400, angle)
      const tip = polar(center.x, 425, angle)
      orbs.push({ at: at.toArray(), facing: at.clone().sub(tip).normalize().toArray() })
      hull.frame.makeRotationX(angle).setPosition(tip)
      const size: Point = [32, 126, 34]
      hull.box(0x836578, [0, 63, 0], size)
      colliders.push({ center: polar(center.x, 488, angle).toArray(), size, spin: angle })
      hull.box(blood, [0, 9, 0], [36, 16, 38])
      for (const side of [-1, 1]) {
        thread(new Vector3(13, 119, side * 15), new Vector3(15, 8, side * 16), 4, 0xe5cfac, false)
        const elbow = new Vector3(2, -9, side * 24)
        thread(new Vector3(0, 12, side * 13), elbow, 4)
        thread(elbow, new Vector3(6, -25, side * 15), 2.5)
        thread(elbow, new Vector3(16, 89, side * 39), 1.5, shadow)
      }
      for (let band = 0; band < 6; band++) {
        const height = 19 + band * 10
        thread(new Vector3(18, height, -18), new Vector3(18, height + 13, 18), 2)
        thread(new Vector3(-17, height, 18), new Vector3(-17, height + 13, -18), 2)
      }
      hull.frame.identity()
    }
    if ([1, 3, 6].includes(index)) {
      egg(center.clone().add(polar(115, -104, angle)), 43)
      egg(center.clone().add(polar(96, -129, angle + .41)), 32)
    }
    const next = anchors[(index + 1) % anchors.length]
    for (const offset of [-1, 0, 1]) {
      const root = center.clone().add(polar(48, offset * 87, angle + Math.PI / 2))
      const rim = knot(index * 3 + 1 + offset, 420)
      thread(root, rim, offset ? 2.4 : 5)
      thread(root, next.clone().add(polar(30, offset * 73, angle)), offset ? 3 : 6, offset ? shadow : silk)
      thread(root.clone().addScalar(9), rim, 1.3, shadow)
    }
  })

  for (const index of [0, 5]) {
    const spin = (index + 1) * tau / 8
    const center = anchors[index].clone().lerp(anchors[index + 1], .5)
    center.x += 39
    hull.frame.makeRotationX(spin).setPosition(center)
    function wreck(color: number, local: Point, size: Point) {
      hull.box(color, local, size)
      colliders.push({ center: new Vector3(...local).applyMatrix4(hull.frame).toArray(), size, spin })
    }
    wreck(0x524757, [0, 0, 0], [38, 39, 138])
    wreck(0xbbab86, [4, 0, 54], [44, 46, 42])
    hull.box(0x181426, [27, 0, 60], [4, 36, 13])
    for (const side of [-1, 1]) {
      wreck(blood, [0, side * 33, -38], [32, 29, 82])
      hull.box(0x211827, [0, side * 33, -80], [26, 24, 6])
      hull.box(0xf54b34, [17, side * 33, -62], [3, 17, 5], true)
    }
    for (let wrap = 0; wrap < 15; wrap++) {
      const along = -55 + wrap * 7
      const span = along < 9 ? 49 : 25
      const tilt = 15 * Math.sin(wrap * 4)
      for (const side of [-1, 1]) {
        const corner = new Vector3(side * 26, span, along + tilt)
        thread(corner, new Vector3(side * 26, -span, along - tilt), 2.5)
        const edge = new Vector3(26, side * span, along + side * tilt)
        thread(edge, new Vector3(-26, edge.y, edge.z), 2, shadow)
      }
    }
    hull.frame.identity()
  }

  for (const index of [2, 7, 13, 17, 21]) {
    const center = knot(index, 270 + index % 3 * 36)
    hull.frame.makeRotationX(index * 2).setPosition(center)
    colliders.push({ center: center.toArray(), size: [16, 19, 16], spin: index * 2 })
    orb(new Vector3(), 10, 0x532536)
    orb(new Vector3(2, 12, 0), 7, 0x9b735c)
    for (const side of [-1, 1]) {
      for (let leg = 0; leg < 4; leg++) {
        const knee = new Vector3(9, leg * 11 - 19, side * (22 + leg * 2))
        thread(new Vector3(0, leg * 3, 0), knee, 2.3, blood, false)
        thread(knee, new Vector3(15, leg * 15 - 27, side * 14), 1.6, 0xd4aa86, false)
      }
    }
    hull.frame.identity()
  }
  const model = hull.build()
  for (const [center, size] of lights) glow(model, 0xdfff51, size, center, .65)
  return { model, colliders, rocks, orbs }
}
