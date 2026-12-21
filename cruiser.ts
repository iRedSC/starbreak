// Twin transverse breaches pierce the stern. The bow pitches up toward -Z, with five outlying wrecks.
import * as THREE from 'three'
import type { Freighter } from './freighter'
import { Hull, glow } from './models'
import { plateMetal } from './orbit'

type Point = [number, number, number]

export function wreckedCruiser(): Freighter {
  const hull = new Hull()
  const colliders: Freighter['colliders'] = []
  const rocks: NonNullable<Freighter['rocks']> = []
  const ash = 0x151822, soot = 0x292f3b, gun = 0x48566b, steel = 0x77889c, ice = 0xb5c5cf
  const stripe = 0x953d32, red = 0xff3725, core = 0xff9750
  const lights: Point[] = []
  const orbs: NonNullable<Freighter['orbs']> = []
  let pitch = 0
  function frame(origin: Point, spin = 0) {
    pitch = spin
    hull.frame.makeRotationX(spin).setPosition(...origin)
  }
  const world = (point: Point): Point => new THREE.Vector3(...point).applyMatrix4(hull.frame).toArray()
  function socket(surface: Point, outward: Point, radius: number) {
    const base = new THREE.Vector3(...surface)
    const axis = new THREE.Vector3(...outward).normalize()
    const facing = axis.clone().transformDirection(hull.frame).toArray()
    orbs.push({ at: world(base.clone().addScaledVector(axis, 29).toArray()), facing })
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)
    function ring(offset: number, width: number, depth: number, paint: number, lit = false) {
      const shape = new THREE.CylinderGeometry(width, width, depth, 12).toNonIndexed()
      const center = base.clone().addScaledVector(axis, offset)
      hull.geometry(shape, paint, new THREE.Matrix4().makeRotationFromQuaternion(rotation).setPosition(center), lit)
    }
    ring(1, radius, 8, ash)
    ring(5, radius * .88, 3, steel)
    ring(6.5, radius * .72, 2, core, true)
    ring(7.5, radius * .58, 3, soot)
    ring(10, radius * .32, 6, ice)
    ring(13, radius * .23, 2, core, true)
  }
  function solid(color: number, center: Point, size: Point) {
    hull.box(color, center, size)
    colliders.push({ center: world(center), size, spin: pitch })
  }
  function alarm(center: Point) {
    hull.box(red, center, [3, 2, 6], true)
    lights.push(world(center))
  }
  function engine(across: number, height: number, depth: number) {
    solid(ash, [across, height, depth], [60, 60, 44])
    for (const [offset, radius, paint] of [[19, 33, gun], [22, 29, soot], [23, 24, steel], [24, 22, ash], [25, 10, soot]]) {
      hull.cylinder(paint, [across, height, depth + offset], radius, 4, false, 12)
    }
    for (let index = 0; index < 12; index++) {
      const angle = index * Math.PI / 6
      hull.box(gun, [across + 17 * Math.cos(angle), height + 17 * Math.sin(angle), depth + 26], [7, 2, 2], false, [0, 0, angle])
    }
  }
  function fracture(depth: number, direction: number) {
    for (let deck = -3; deck <= 3; deck++) {
      for (let bay = -3; bay <= 3; bay++) {
        const reach = 5 + (bay * 17 + deck * 31 + 200) % 18
        hull.box((bay + deck) % 3 ? soot : steel, [bay * 18, deck * 19, depth + direction * (reach / 2 - 2)],
          [16, 2, reach], false, [direction * bay * .08, deck * .035, .04 * bay])
        if ((bay + deck) % 2) hull.box(ash, [bay * 18, deck * 19, depth + direction * 4], [3, 19, 12])
      }
    }
  }

  solid(soot, [0, 0, -64], [136, 142, 32])
  solid(ash, [0, 0, 94], [150, 144, 44])
  solid(gun, [0, 0, 268], [166, 154, 64])
  fracture(-80, -1)
  for (const side of [-1, 1]) {
    solid(soot, [0, side * 68, 105], [144, 26, 366])
    for (let bay = 0; bay < 12; bay++) {
      const depth = -61 + bay * 30
      hull.box(bay < 2 ? ash : bay === 9 ? stripe : gun, [0, side * 81, depth], [134, 5, 28])
      for (const edge of [-1, 1]) {
        hull.box(bay % 4 ? gun : steel, [edge * 72, side * 69, depth], [5, 21, 27])
        hull.box(ash, [edge * 73, side * 64, depth], [5, 4, 22])
        hull.box(steel, [edge * 52, side * 55, depth], [6, 5, 29])
        hull.box(soot, [edge * 42, side * 84, depth], [27, 3, 23])
      }
      hull.box(bay % 3 ? ash : gun, [0, side * 55, depth], [138, 5, 4])
    }
    for (const depth of [-49, 72, 116, 236]) {
      for (let rib = -2; rib <= 2; rib++) {
        hull.box(rib % 2 ? steel : gun, [rib * 31, 0, depth], [5, 115, 5])
      }
      for (const edge of [-1, 1]) {
        hull.box(soot, [side * 67, edge * 48, depth], [5, 34, 5], false, [edge * (depth === 72 || depth === 236 ? -.78 : .78), 0, 0])
      }
    }
    for (let deck = -3; deck <= 3; deck++) {
      hull.box(gun, [side * 75, deck * 17, 94], [5, 4, 42])
      hull.box(soot, [side * 83, deck * 18, 268], [5, 14, 58])
      hull.box(deck === 2 ? stripe : steel, [side * 86, deck * 18, 279], [2, 12, 29])
    }
    alarm([side * 87, 36, 260])
    engine(side * 36, -35, 318)
    if (side < 0) engine(-36, 35, 318)
    else hull.cylinder(ash, [36, 35, 301], 31, 5, false, 12)
  }
  for (const radius of [18, 13, 8]) {
    const disc = new THREE.CylinderGeometry(radius, radius, 3, 10).toNonIndexed()
    hull.geometry(disc, radius === 13 ? ash : core, new THREE.Matrix4().makeRotationZ(1.57).setPosition(81 - radius / 5, 0, 94), radius !== 13)
  }
  for (const [depth, sign] of [[12, 1], [176, -1]]) {
    const knot = new THREE.Vector3(60, 31 * sign, depth - 34)
    const anchors = [[-54, -60], [4, -60], [55, -54], [55, -15], [55, 41], [10, 60]]
    let previous: THREE.Vector3 | undefined
    const silk = (start: THREE.Vector3, end: THREE.Vector3) => {
      const delta = end.clone().sub(start)
      const transform = new THREE.Matrix4().compose(start.clone().lerp(end, .5),
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize()), new THREE.Vector3(.35, delta.length(), .35))
      hull.geometry(new THREE.BoxGeometry().toNonIndexed(), 0x8396a8, transform, true)
    }
    for (const [height, offset] of anchors) {
      const anchor = new THREE.Vector3(47 + height * .13, height * sign, depth + offset)
      silk(knot, anchor)
      if (previous) for (const fraction of [.31, .58]) silk(knot.clone().lerp(previous, fraction), knot.clone().lerp(anchor, fraction))
      previous = anchor
    }
  }

  socket([83, -6, 268], [1, 0, 0], 24)
  frame([0, 89, 239], -.89)
  solid(gun, [0, 32, 0], [54, 79, 42])
  solid(steel, [0, 73, 0], [122, 24, 51])
  hull.box(ash, [0, 73, 0], [125, 10, 54])
  for (let pane = -5; pane <= 5; pane++) hull.box(pane === 3 ? red : gun, [pane * 10, 73, -27], [8, 6, 1], pane === 3)
  alarm([63, 73, 0])

  frame([-15, 12, -261], .36)
  fracture(0, 1)
  for (const [depth, length, width, height] of [[-65, 130, 146, 142], [-207, 156, 124, 114], [-335, 102, 88, 82], [-420, 70, 48, 48]]) {
    solid(depth === -65 ? soot : gun, [0, 0, depth], [width, height, length])
    for (const side of [-1, 1]) {
      for (let panel = 0; panel < 5; panel++) {
        const station = depth + (panel - 2) * length / 5
        const paint = depth === -65 && panel > 1 ? ash : panel === 0 ? steel : gun
        hull.box(paint, [side * width / 2, 0, station], [5, height - 8, length / 5 - 2])
        hull.box(paint, [0, side * height / 2, station], [width - 9, 5, length / 5 - 2])
        hull.box(panel === 1 ? stripe : ice, [side * (width / 2 + 3), height * .26, station], [2, 7, length / 5 - 1])
        for (let vent = -2; vent <= 2; vent++) hull.box(ash, [side * (width / 2 + 3), -height * .17, station + vent * length / 30], [2, height * .3, 1.6])
      }
      alarm([side * (width / 2 + 4), 0, depth])
    }
  }
  for (const side of [-1, 1]) {
    solid(soot, [side * 42, 0, -401], [22, 31, 145])
    hull.box(steel, [side * 52, 0, -402], [5, 18, 136])
    hull.box(stripe, [side * 53, 0, -452], [5, 22, 12])
  }

  frame([363, -102, 452], -.46)
  solid(gun, [0, 0, -21], [76, 76, 146])
  socket([0, 0, -94], [0, 0, -1], 29)
  engine(0, 0, 72)
  for (let band = -3; band <= 3; band++) {
    hull.box(band === -2 ? stripe : soot, [0, 0, band * 19 - 20], [81, 81, 7])
    for (const side of [-1, 1]) hull.box(steel, [side * 39, 0, band * 19 - 20], [5, 14, 17])
  }

  frame([-370, 86, 218], .23)
  solid(gun, [0, 0, 51], [96, 62, 80])
  solid(soot, [0, -36, 51], [110, 16, 93])
  solid(steel, [0, 6, -24], [22, 22, 75])
  for (const depth of [-49, -34, -19, -4]) hull.box(ash, [0, 6, depth], [26, 26, 6])
  for (const side of [-1, 1]) hull.box(stripe, [side * 48, 8, 51], [4, 11, 71])
  frame(world([0, 6, -59]), -.54)
  solid(gun, [0, 0, -29], [19, 19, 63])
  hull.box(ash, [0, 0, -57], [23, 23, 10])

  frame([354, 103, -455], .68)
  solid(gun, [0, 0, 0], [17, 128, 198])
  hull.box(soot, [0, 0, 87], [24, 37, 23])
  socket([0, 0, 99], [0, 0, 1], 13)
  for (let index = -3; index <= 3; index++) {
    hull.box(index === 1 ? stripe : steel, [9, 0, index * 28], [4, 120, 26])
    hull.box(soot, [-9, 0, index * 28], [5, 144 + index * 7, 5])
  }
  hull.box(ash, [12, 18, 0], [3, 15, 196])

  frame([-412, -128, -265], -.59)
  solid(steel, [0, 0, 0], [16, 178, 16])
  solid(soot, [0, 54, 0], [24, 19, 126])
  for (let aerial = -3; aerial <= 3; aerial++) {
    hull.box(ice, [0, 69, aerial * 19], [4, 71 - Math.abs(aerial) * 10, 4])
    hull.box(stripe, [0, aerial * 18, 0], [19, 5, 19])
  }

  frame([85, -294, -231], .18)
  for (const [across, height, depth] of [[-54, 12, 5], [-21, -9, -16], [16, 7, 17], [55, -4, -8]]) {
    solid(ice, [across, height, depth], [24, 22, 42])
    hull.box(stripe, [across, height, depth + 9], [26, 24, 8])
    hull.box(ash, [across, height + 6, depth - 18], [25, 7, 9])
    hull.cylinder(soot, [across, height, depth + 21], 9, 5)
  }
  frame([0, 0, 0])
  for (let index = 1; index <= 160; index++) {
    const angle = index * 2.4, radius = 110 + index * 37 % 421
    hull.box(index % 3 ? gun : steel, [Math.cos(angle) * radius, Math.sin(index * 7) * 265, Math.sin(angle) * radius],
      [2, 1, 3 + index % 10], false, [angle, index, index * .8])
  }
  const model = hull.build(plateMetal())
  const skin = (model.children[0] as THREE.Mesh).geometry
  const positions = skin.getAttribute('position'), normals = skin.getAttribute('normal')
  const uv = new Float32Array(positions.count * 2)
  for (let index = 0; index < positions.count; index++) {
    uv[index * 2] = (Math.abs(normals.getX(index)) > .7 ? positions.getZ(index) : positions.getX(index)) / 65
    uv[index * 2 + 1] = (Math.abs(normals.getY(index)) > .7 ? positions.getZ(index) : positions.getY(index)) / 65
  }
  skin.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  for (const center of lights) glow(model, red, 39, center, .82)
  const flare = glow(model, core, 127, [85, 0, 94])
  flare.onBeforeRender = () => {
    const time = performance.now() / 1000
    flare.material.opacity = .58 + .24 * Math.sin(time * 7) + .17 * Math.sin(time * 31)
  }
  return { model, colliders, rocks, orbs }
}
