import * as THREE from 'three'

/**
 * How the shots of one trigger pull part from each other. A `fan` opens flat, left to right, `step` radians between neighbours.
 * A `cone` is a shotgun blast: a round cloud reaching `angle` radians off your aim.
 */
export type Spread = { shape: 'fan', step: number } | { shape: 'cone', angle: number }

/** Radians between neighbouring shots of a fan, and between the barrels that fire them. */
export const fanStep = .13
/** Turning by this much from one pellet to the next fills a circle evenly, whatever the count. */
const golden = Math.PI * (3 - Math.sqrt(5))

/**
 * Turns the heading of each of the `count` shots in one volley off your aim. The first pellet of a cone goes straight there and
 * the rest surround it evenly, so a blast is never holed by luck; only the way round it sits changes from one to the next.
 * `tightness` scales every angle, for places where targets are much further off than usual.
 */
export function splay(spread: Spread, count: number, up: THREE.Vector3, tightness = 1) {
  const spin = Math.random() * Math.PI * 2
  return (heading: THREE.Vector3, shot: number) => {
    if (spread.shape === 'fan') return heading.applyAxisAngle(up, (shot - (count - 1) / 2) * spread.step * tightness)
    const off = spread.angle * tightness * Math.sqrt(shot / Math.max(1, count - 1)), round = spin + shot * golden
    const side = new THREE.Vector3().crossVectors(heading, up).normalize()
    return heading.applyAxisAngle(up, off * Math.cos(round)).applyAxisAngle(side, off * Math.sin(round))
  }
}
