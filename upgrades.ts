import * as THREE from 'three'
import { glow, Hull } from './models'
import { fanStep } from './spread'

/**
 * Every ship upgrade, named by the one or two rescued ships that make it.
 * A is rapid fire, B is a spread shot, C is big bullets; two letters mix them, AA is a pulsing laser, and BC is a shotgun.
 */
export type Upgrade = 'A' | 'B' | 'C' | 'AA' | 'AB' | 'AC' | 'BB' | 'BC' | 'CC'

export type UpgradeKit = {
  /** Extra hull parts layered on the base fighter, in the fighter's own space (nose toward -Z). Shown only while the upgrade is active. */
  model: THREE.Group
  /** Shot s uses (volley * fan + s) % muzzles.length in fighter space. AA uses muzzle zero. */
  muzzles: [number, number, number][]
}

const steel = 0x485360, dark = 0x171c2b, rust = 0xb32f13, ochre = 0xf69a1c, pale = 0x91a1a3
const amber = 0xff8b17, cyan = 0x50edff, lime = 0xb8ff5a, pink = 0xff6fb1

/** How each upgrade's guns are built. The ship picker draws its icons from this too. */
export const kits = {
  A:  { mounts: [4.4, -4.4], length: 4.7, caliber: 1, rapid: true, accent: amber },
  B:  { mounts: [3.5, 0, -3.5], length: 5, caliber: 1, rapid: false, accent: lime },
  C:  { mounts: [0], length: 5.9, caliber: 2.2, rapid: false, accent: pink },
  AA: { mounts: [0], length: 6.4, caliber: 1, rapid: false, accent: cyan },
  AB: { mounts: [3.5, 0, -3.5], length: 5.4, caliber: 1, rapid: true, accent: lime },
  AC: { mounts: [0], length: 6.2, caliber: 2.2, rapid: true, accent: pink },
  BB: { mounts: [4.4, 2.2, 0, -2.2, -4.4], length: 5.2, caliber: 1, rapid: false, accent: lime },
  BC: { mounts: [3.5, 0, -3.5], length: 5.7, caliber: 2.2, rapid: false, accent: lime },
  CC: { mounts: [0], length: 7.2, caliber: 3.4, rapid: false, accent: pink },
} as const satisfies Record<Upgrade, object>

function barrel(hull: Hull, length: number, caliber: number, accent: number) {
  const bore = .29 * caliber, jacket = bore + .12
  const sides = caliber === 1 ? 6 : 10
  const profile = (color: number, points: [number, number][], luminous = false) => {
    const shape = new THREE.LatheGeometry(points.map(point => new THREE.Vector2(...point)), sides).toNonIndexed()
    hull.geometry(shape, color, new THREE.Matrix4().makeRotationX(Math.PI / 2), luminous)
  }
  profile(dark, [[0, .68], [bore, .68], [bore, 0]])
  profile(pale, [[bore, 0], [jacket + .08, 0], [jacket + .08, .48], [jacket, .55]])
  profile(accent, [[jacket, .55], [jacket, .8]], true)
  profile(steel, [[jacket, .8], [jacket, length]])
}

function feed(hull: Hull, length: number, radius: number) {
  for (let tooth = 0; tooth < 6; tooth++) {
    const angle = tooth * Math.PI / 3
    hull.box(dark, [radius * Math.cos(angle), radius * Math.sin(angle), 2.1], [.14, .19, 2.36], false, [0, 0, angle])
  }
  hull.cylinder(ochre, [0, 0, 2.75], radius + .13, .32, false, 6)
  for (const side of [-1, 1]) {
    const across = side * (radius + .38)
    hull.box(rust, [across, 0, length + .35], [.81, 1, 1.95])
    for (const offset of [-.28, .31, .9]) {
      hull.box(amber, [across, .13, length + offset], [.65, .92, .26], true)
    }
  }
}

function emitter(hull: Hull, length: number) {
  hull.cylinder(steel, [0, 0, .55], .52, .96, false, 10, .81)
  hull.cylinder(cyan, [0, 0, .05], .67, .1, true, 10)
  hull.cylinder(cyan, [0, 0, length / 2 + .45], .49, length - .9, true)
  for (const depth of [1.3, 2.1, 2.9, 3.7, 4.5]) hull.cylinder(steel, [0, 0, depth], .71, .36)
  for (const side of [-1, 1]) {
    hull.box(pale, [side * .61, 0, 2.89], [.18, .26, 4.44])
    for (const offset of [-.62, 0, .62]) hull.box(rust, [side * .83, 0, length + offset], [.72, 1.16, .29])
  }
}

export function upgradeKit(upgrade: Upgrade): UpgradeKit {
  const hull = new Hull()
  const { mounts, length, caliber, rapid, accent } = kits[upgrade]
  const radius = upgrade === 'AA' ? .65 : .29 * caliber + .12
  for (const side of [-1, 1]) hull.box(steel, [side * 4.4, .02, -.8], [.5, .47, 1.45])
  const muzzles = mounts.map((across, index): [number, number, number] => {
    const yaw = mounts.length < 3 ? 0 : (index - (mounts.length - 1) / 2) * fanStep
    const height = across === 0 ? 1.33 + radius : (Math.abs(across) === 2.2 ? .93 : .48) + radius
    const reach = length - Math.abs(across) * .24
    hull.frame.makeRotationY(yaw).setPosition(across, height, 0)
    hull.box(steel, [0, -height / 2, .12], [radius * 1.65, height, 1.38])
    hull.box(across > 0 ? rust : ochre, [0, 0, .11], [2 * radius + .48, 2 * radius + .25, 2.28])
    hull.box(accent, [0, .08, .34], [radius, 2 * radius + .2, 2.04], true)
    const mouth = new THREE.Vector3(0, 0, -reach).applyMatrix4(hull.frame)
    hull.frame.setPosition(mouth)
    if (upgrade === 'AA') emitter(hull, reach)
    else barrel(hull, reach, caliber, caliber > 1 ? pink : accent)
    if (rapid) feed(hull, reach, radius)
    if (caliber > 1) {
      hull.cylinder(rust, [0, 0, reach - 1.55], radius + .16, 1.02)
      hull.cylinder(pink, [0, 0, reach - 2.15], radius + .08, .2, true)
    }
    if (upgrade === 'CC') {
      for (const side of [-1, 1]) {
        for (const depth of [1.25, 2, 2.75]) hull.box(steel, [side * 1.39, 0, depth], [1.05, 1.38, .43])
        hull.box(rust, [side * 1.38, -.21, 6.78], [.64, 1.85, 3.31])
      }
    }
    return [mouth.x, mouth.y, mouth.z]
  })
  const model = hull.build()
  if (upgrade === 'AA') glow(model, cyan, 3.6, muzzles[0], .85)
  return { model, muzzles }
}
