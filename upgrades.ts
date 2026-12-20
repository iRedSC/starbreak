import * as THREE from 'three'
import { glow, Hull } from './models'

/**
 * Every ship upgrade, named by the one or two rescued ships that make it.
 * A is rapid fire, B is a spread shot, C is big bullets; two letters mix them, and AA is a continuous laser.
 */
export type Upgrade = 'A' | 'B' | 'C' | 'AA' | 'AB' | 'AC' | 'BB' | 'BC' | 'CC'

export type UpgradeKit = {
  /** Extra hull parts layered on the base fighter, in the fighter's own space (nose toward -Z). Shown only while the upgrade is active. */
  model: THREE.Group
  /** Gun positions in fighter space. A fires them in rotation; AA uses the first as its single beam emitter. */
  muzzles: [number, number, number][]
}

const steel = 0x485360, dark = 0x171c2b, canvas = 0xeacfa0, rust = 0xb32f13
const ochre = 0xf69a1c, pale = 0x91a1a3, amber = 0xff8b17, cyan = 0x50edff

function rapidFire(): UpgradeKit {
  const hull = new Hull()
  const muzzles: UpgradeKit['muzzles'] = []
  for (const height of [.34, .94]) {
    for (const side of [-1, 1]) {
      const across = side * 4.4
      const tip = -4.25
      hull.cylinder(steel, [across, height, -2.2], .18, 3.8)
      for (const depth of [-3.5, -2.3, -2, -1.7]) hull.cylinder(dark, [across, height, depth], .235, .16)
      hull.cylinder(pale, [across, height, tip + .24], .25, .44)
      hull.cylinder(dark, [across, height, tip + .02], .16, .04)
      muzzles.push([across, height, tip])
    }
  }
  for (const side of [-1, 1]) {
    hull.frame.makeScale(side, 1, 1)
    hull.box(dark, [4.4, .48, .46], [.86, 1.44, 2.84])
    hull.box(side < 0 ? rust : ochre, [4.4, .69, .3], [.96, 1.23, 1.85])
    hull.box(canvas, [4.4, .7, .86], [1, 1.29, .23])
    hull.box(steel, [5, .25, .82], [1.52, .68, 1.46])
    hull.cylinder(dark, [5.59, .45, .74], .96, 2.46, false, 12)
    hull.cylinder(ochre, [5.59, .45, .62], 1, 1.68, false, 12)
    for (const depth of [-.2, 1.45, 1.87]) hull.cylinder(steel, [5.59, .45, depth], 1.04, .16, false, 12)
    hull.cylinder(rust, [5.59, .45, 2], .43, .16)
    hull.cylinder(pale, [5.59, .45, 2.1], .22, .12, false, 6)
    for (let index = 0; index < 12; index++) {
      const angle = index * Math.PI / 6
      hull.cylinder(index === 8 ? steel : amber, [5.59 + .72 * Math.sin(angle), .45 + .72 * Math.cos(angle), 2], .124, .14, index !== 8, 6)
    }
    for (const height of [.26, .62, .98]) hull.box(amber, [4.4, height, 1.91], [.55, .14, .1], true)
  }
  const model = hull.build()
  for (const side of [-1, 1]) glow(model, amber, 2.5, [side * 5.59, .45, 2.23], .45)
  return { model, muzzles }
}

function laser(): UpgradeKit {
  const hull = new Hull()
  const height = 2.18, tip = -7.8
  hull.cylinder(dark, [0, height, -2.34], .69, 9.68, false, 8, .46)
  hull.cylinder(steel, [0, height, -7.29], .72, .82, false, 8, .88)
  hull.cylinder(cyan, [0, height, tip + .09], .64, .14, true)
  hull.cylinder(0xeaffff, [0, height, tip + .025], .44, .05, true)
  for (let index = 0; index < 7; index++) {
    const depth = -6.52 + .73 * index
    hull.cylinder(cyan, [0, height, depth], .64, .34, true)
    hull.cylinder(index % 3 ? steel : rust, [0, height, depth + .32], .82, .28)
  }
  hull.cylinder(steel, [0, height, .49], 1.02, 3.82)
  hull.cylinder(ochre, [0, height, .27], 1.06, 2.18)
  hull.cylinder(canvas, [0, height, .9], 1.09, .28)
  hull.cylinder(dark, [0, height, 2.44], .92, .24)
  hull.cylinder(cyan, [0, height, 2.58], .73, .1, true)
  hull.cylinder(steel, [0, height, 2.67], .52, .16, false, 6)
  hull.cylinder(pale, [0, height, 2.79], .25, .14, false, 6)
  for (const side of [-1, 1]) {
    hull.frame.makeScale(side, 1, 1)
    hull.box(pale, [.68, height, -4.16], [.19, .28, 5.76])
    for (const depth of [-.74, 1.24]) {
      hull.box(steel, [1.02, 1.38, depth], [.42, 2, .48], false, [0, 0, .56])
      hull.box(rust, [1.42, .83, depth], [.76, .46, .62])
    }
    hull.box(dark, [1.38, 1.95, .36], [1.16, 1.04, 3.38])
    for (const depth of [-1.02, -.24, .54, 1.32]) {
      hull.box(steel, [1.46, 2.07, depth], [1.16, 1.26, .55])
      hull.box(cyan, [1.46, 2.04, depth + .35], [1.04, 1.17, .13], true)
    }
    hull.box(side < 0 ? ochre : rust, [1.44, 2, 1.96], [1.14, 1.25, .32])
    for (const across of [1.15, 1.44, 1.73]) hull.box(cyan, [across, 2, 2.16], [.13, .78, .12], true)
  }
  const model = hull.build()
  glow(model, cyan, 3.6, [0, height, tip], .85)
  glow(model, cyan, 3.2, [0, height, 2.87], .55)
  for (const side of [-1, 1]) glow(model, cyan, 2, [side * 1.44, 2, 2.28], .5)
  return { model, muzzles: [[0, height, tip]] }
}

const lime = 0xb8ff5a, pink = 0xff6fb1

function fanRack(count: 3 | 5): UpgradeKit {
  const hull = new Hull()
  const muzzles: UpgradeKit['muzzles'] = []
  const heavy = count === 5
  const center = heavy ? 3.1 : 2.7, height = heavy ? 2.15 : 1.55
  const width = heavy ? 2.62 : 1.58, tip = heavy ? -4.1 : -3.35
  for (const side of [-1, 1]) {
    hull.frame.makeScale(side, 1, 1)
    for (const depth of [-.32, .85]) {
      hull.box(steel, [center, height / 2, depth], [width * .69, height, .34])
      hull.box(rust, [center, .32, depth], [width * .82, .35, .48])
    }
    hull.box(dark, [center, height, .34], [width, .89, 2.18])
    hull.box(side < 0 ? ochre : rust, [center, height, .39], [width + .1, 1.02, 1.2])
    hull.box(canvas, [center, height, .72], [width + .14, 1.06, .17])
    hull.cylinder(steel, [center, height, 1.4], .46, .52)
    if (heavy) {
      for (const offset of [-1.15, 1.15]) {
        hull.box(steel, [center + offset, 2.75, .5], [.17, 1.11, 1.54], false, [-.32, 0, 0])
        hull.box(lime, [center + offset, 3.19, .36], [.19, .12, 1.56], true, [-.32, 0, 0])
      }
    }
    const half = (count - 1) / 2
    for (let lane = -half; lane <= half; lane++) {
      const feed = center + lane * .48
      hull.box(steel, [feed, height + .48, .3], [.34, .28, 1.88])
      hull.box(lime, [feed, height + .63, .31], [.16, .06, 1.6], true)
      hull.cylinder(dark, [feed, height, 1.64], .23, .56)
      hull.cylinder(lime, [feed, height, 1.95], .17, .1, true, 6)
      const across = side * (center + lane * (heavy ? .94 : .79))
      const depth = tip + Math.abs(lane) * .22
      const yaw = Math.atan2(side * feed - across, -.65 - depth)
      hull.frame.makeRotationY(yaw).setPosition(across, height, depth)
      hull.cylinder(steel, [0, 0, 1.85], .19, 3.5)
      hull.cylinder(pale, [0, 0, .28], .265, .48)
      hull.cylinder(dark, [0, 0, .04], .2, .08)
      hull.cylinder(lime, [0, 0, .62], .23, .18, true)
      for (const distance of [1.1, 1.45, 1.8]) hull.cylinder(dark, [0, 0, distance], .24, .14)
      muzzles.push([across, height, depth])
      hull.frame.makeScale(side, 1, 1)
    }
  }
  const model = hull.build()
  for (const side of [-1, 1]) glow(model, lime, width, [side * center, height, 2.04], .5)
  return { model, muzzles }
}

const spread = () => fanRack(3)
const heavySpread = () => fanRack(5)

function bellyGun(size: 'slug' | 'siege'): UpgradeKit {
  const hull = new Hull()
  const siege = size === 'siege'
  const height = siege ? -2.12 : -1.96, tip = siege ? -7.6 : -6
  const radius = siege ? 1.16 : .78
  hull.box(steel, [0, -.94, -.32], [1.23, 1.18, 3.85])
  hull.box(dark, [0, height, .41], [2.22, 1.86, 4.12])
  hull.box(ochre, [0, height, .18], [2.36, 1.99, 2.74])
  hull.cylinder(steel, [0, height, (tip - 1) / 2], radius, -tip - 1.1, false, 12)
  hull.cylinder(rust, [0, height, -2.24], radius + .18, 1.86, false, 12)
  for (const depth of [-3.12, -2.58, -2.04, -1.5]) {
    hull.cylinder(dark, [0, height, depth], radius + .23, .22, false, 12)
    hull.cylinder(pink, [0, height, depth + .16], radius + .2, .09, true, 12)
  }
  hull.cylinder(pale, [0, height, tip + .42], radius + .2, .78, false, 12)
  hull.cylinder(dark, [0, height, tip + .02], radius * .96, .04, false, 12)
  hull.cylinder(pink, [0, height, tip + .9], radius + .06, .17, true, 12)
  hull.cylinder(steel, [0, height, 2.51], .89, .34)
  hull.cylinder(pink, [0, height, 2.72], .72, .12, true)
  hull.cylinder(dark, [0, height, 2.82], .51, .16, false, 6)
  hull.cylinder(pale, [0, height, 2.95], .25, .14, false, 6)
  if (!siege) {
    hull.box(rust, [0, -2.33, .79], [3.02, 1.57, 2.88])
    for (const depth of [-.48, .16, .8, 1.44, 2.08]) hull.box(steel, [0, -2.33, depth], [3.16, 1.69, .18])
  }
  for (const side of [-1, 1]) {
    hull.frame.makeScale(side, 1, 1)
    hull.cylinder(pale, [radius + .16, height, -1.78], .14, 4.64)
    hull.box(steel, [radius + .16, height, -3.92], [.53, .48, .42])
    if (!siege) {
      hull.box(pink, [1.24, -2.33, 2.26], [.32, 1.16, .09], true)
      continue
    }
    for (const depth of [-7.28, -6.53, -5.78]) {
      hull.box(steel, [1.33, height, depth], [1.36, 1.58, .4])
      hull.box(rust, [1.94, height, depth], [.29, 1.65, .46])
    }
    hull.cylinder(dark, [1.92, height, .74], 1.13, 3.96, false, 12)
    hull.cylinder(side < 0 ? rust : ochre, [1.92, height, .72], 1.19, 3.45, false, 12)
    for (const depth of [-.96, .18, 2.42]) hull.cylinder(steel, [1.92, height, depth], 1.26, .24, false, 12)
    hull.cylinder(pink, [1.92, height, 2.77], .92, .14, true, 12)
    hull.cylinder(steel, [1.92, height, 2.9], .68, .22)
    hull.cylinder(canvas, [1.92, height, 3.06], .31, .16, false, 6)
  }
  const model = hull.build()
  glow(model, pink, 3, [0, height, 3.06], .48)
  if (siege) for (const side of [-1, 1]) glow(model, pink, 3, [side * 1.92, height, 3.18], .55)
  return { model, muzzles: [[0, height, tip]] }
}

const bigBore = () => bellyGun('slug')
const hugeBore = () => bellyGun('siege')

/** A mixed upgrade wears both of its halves' parts and fires from both sets of guns. */
function mix(first: () => UpgradeKit, second: () => UpgradeKit): UpgradeKit {
  const a = first(), b = second()
  const model = new THREE.Group()
  model.add(a.model, b.model)
  return { model, muzzles: [...a.muzzles, ...b.muzzles] }
}

const kits: Record<Upgrade, () => UpgradeKit> = {
  A: rapidFire,
  B: spread,
  C: bigBore,
  AA: laser,
  BB: heavySpread,
  CC: hugeBore,
  AB: () => mix(rapidFire, spread),
  AC: () => mix(rapidFire, bigBore),
  BC: () => mix(spread, bigBore),
}

export function upgradeKit(upgrade: Upgrade): UpgradeKit {
  return kits[upgrade]()
}
