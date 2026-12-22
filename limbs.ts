import { MathUtils, Vector3 } from 'three'

/**
 * The clockwork spider's eight legs: plain geometry in the landmark's space (+X out of the cave toward you, +Y up).
 *
 * Every leg lives in a flat slice through her axis, like a page of an open book: `theta` is which slice, and a `Bend`
 * is how the leg is bent within it. Slices only meet on the axis, so legs whose slices are kept `spacing` apart cannot
 * pass through each other however they move, and every movement is a few angles turning, so none can snap or stretch.
 */

/** Which way each leg leaves her body at rest, in radians round the +X axis from +Y toward +Z: four a side. */
const bearings = [26, 67, 109, 150, 210, 251, 293, 334].map(degrees => degrees * Math.PI / 180)
export const legCount = bearings.length
export const legAngle = (leg: number) => bearings[leg]
/** The middle of the gap just before leg `gap`. Gap 0 is straight up, gap 4 straight down. */
export const gapAngle = (gap: number) => gap ? (bearings[gap - 1] + bearings[gap]) / 2 : 0
/** The closest two neighbouring legs' slices may come, in radians: their thighs just clear each other at her body. */
export const spacing = 21 * Math.PI / 180

/** Every hip is on this ring round her body. */
export const hip = { x: 62, radius: 168 }
/** A leg from the body outward. `girth` is the radius of the solid part. */
export const segments = [
  { name: 'thigh', length: 320, girth: 30 },
  { name: 'shin', length: 300, girth: 22 },
  { name: 'foot', length: 240, girth: 14 },
] as const
/** The one place a leg can be broken. */
export const kneeRadius = 52
export const reach = segments.reduce((sum, { length }) => sum + length, 0)
const [thigh, shin, foot] = segments.map(({ length }) => length)

/**
 * How a leg is bent in its slice: which way each piece points, in radians. 0 is straight out from her side along the
 * rock, a quarter turn is straight at you.
 */
export type Bend = { thigh: number, shin: number, foot: number }
export const straight = (angle: number): Bend => ({ thigh: angle, shin: angle, foot: angle })
export const mix = (a: Bend, b: Bend, thigh: number, shin: number, foot: number): Bend => ({
  thigh: MathUtils.lerp(a.thigh, b.thigh, thigh), shin: MathUtils.lerp(a.shin, b.shin, shin), foot: MathUtils.lerp(a.foot, b.foot, foot),
})

/** Where a point is as her legs see it: which slice, which way from the hip in that slice, and how far from the hip. */
export type Bearing = { theta: number, angle: number, range: number }
export function bearingOf({ x, y, z }: Vector3): Bearing {
  const out = Math.hypot(y, z) - hip.radius
  return { theta: Math.atan2(z, y), angle: Math.atan2(x - hip.x, out), range: Math.hypot(x - hip.x, out) }
}

/** One leg at one moment: its three joints and the tip of its foot. */
export type Pose = { hip: Vector3, knee: Vector3, ankle: Vector3, tip: Vector3 }
export const newPose = (): Pose => ({ hip: new Vector3(), knee: new Vector3(), ankle: new Vector3(), tip: new Vector3() })
const place = (theta: number, x: number, radius: number, out: Vector3) => out.set(x, radius * Math.cos(theta), radius * Math.sin(theta))
/** The point `range` out from the hip in slice `theta` along `angle`. */
export const along = (theta: number, angle: number, range: number, out: Vector3) =>
  place(theta, hip.x + range * Math.sin(angle), hip.radius + range * Math.cos(angle), out)
export function poseOf(theta: number, bend: Bend, out: Pose): Pose {
  let { x, radius } = hip
  place(theta, x, radius, out.hip)
  for (const [angle, length, joint] of [[bend.thigh, thigh, out.knee], [bend.shin, shin, out.ankle], [bend.foot, foot, out.tip]] as const) {
    x += length * Math.sin(angle)
    radius += length * Math.cos(angle)
    place(theta, x, radius, joint)
  }
  return out
}

/** Which way a foot points while it grips the rock: down into it and a little outward. */
const gripAngle = -.93
/** The bend that sets the tip down at depth `x`, `radius` from her axis, knee raised toward you. */
export function gripBend(x: number, radius: number): Bend {
  const forward = x - foot * Math.sin(gripAngle) - hip.x, outward = radius - foot * Math.cos(gripAngle) - hip.radius
  const gap = MathUtils.clamp(Math.hypot(forward, outward), thigh - shin + 1, thigh + shin - 1)
  const raised = Math.atan2(forward, outward) + Math.acos((thigh * thigh + gap * gap - shin * shin) / (2 * thigh * gap))
  return { thigh: raised, shin: Math.atan2(forward - thigh * Math.sin(raised), outward - thigh * Math.cos(raised)), foot: gripAngle }
}

/** The angle from `from` to `to` the short way round, between minus and plus half a turn. */
export const apart = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
