import * as THREE from 'three'
import { glow, Hull } from './models'

/** The ship upgrades that exist so far. A is rapid fire; AA is a continuous laser beam. */
export type Upgrade = 'A' | 'AA'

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

export function upgradeKit(upgrade: Upgrade): UpgradeKit {
  return { A: rapidFire, AA: laser }[upgrade]()
}
