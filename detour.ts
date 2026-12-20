import { Vector3 } from 'three'
import type { Obstacles } from './orbit'

/** Directions tried when looking for a way around: 80 spread evenly over a sphere, about 13 degrees apart. */
const headings = Array.from({ length: 80 }, (_, index) => {
  const height = 1 - (index + .5) / 40
  return new Vector3().setFromSphericalCoords(1, Math.acos(height), index * Math.PI * (3 - Math.sqrt(5)))
})
const strides = [70, 140, 240, 400]
const replan = .2
const line = new Vector3(), corner = new Vector3()

/** Whether a body `girth` wide can fly straight from one point to within `girth` of the other. */
function clear(from: Vector3, to: Vector3, obstacles: Obstacles, girth: number) {
  const distance = line.subVectors(to, from).length() - girth - 1
  return distance < 1 || obstacles.distance(from, line.normalize(), distance, girth) >= distance
}

/**
 * The shortest two-leg path around whatever blocks the straight line: out to a corner, then on to the goal.
 * When no single corner reaches the goal, heads for the corner that can see closest to it, which
 * works its way around a large obstacle one corner at a time.
 */
function around(from: Vector3, goal: Vector3, obstacles: Obstacles, girth: number): Vector3 | null {
  let best = Infinity
  const waypoint = new Vector3()
  for (const heading of headings) {
    for (const stride of strides) {
      if (obstacles.distance(from, heading, stride, girth) < stride) break
      corner.copy(from).addScaledVector(heading, stride)
      const remaining = line.subVectors(goal, corner).length()
      const seen = obstacles.distance(corner, line.normalize(), remaining, girth)
      const cost = seen >= remaining - girth - 1 ? stride + remaining : 1e5 + remaining - seen
      if (cost >= best) continue
      best = cost
      waypoint.copy(corner)
    }
  }
  if (best < Infinity) return waypoint
  // Boxed in, such as inside the hangar: squeeze out along any line that is open at all.
  return girth > 0 ? around(from, goal, obstacles, girth > 4 ? girth / 2 : 0) : null
}

/** Steers one bug around solid obstacles whenever the straight line to where it wants to be is blocked. */
export class Detour {
  private waypoint: Vector3 | null = null
  private recheck = Math.random() * replan

  /**
   * Rewrites `velocity` to head for a waypoint at `speed` while `goal` cannot be reached directly.
   * `girth` is the body's collision radius; paths too narrow for it count as blocked.
   */
  steer(position: Vector3, goal: Vector3, velocity: Vector3, speed: number, girth: number, obstacles: Obstacles, delta: number) {
    this.recheck -= delta
    const arrived = this.waypoint !== null && this.waypoint.distanceTo(position) < 10
    if (this.recheck <= 0 || arrived) {
      this.recheck = replan
      if (clear(position, goal, obstacles, girth)) this.waypoint = null
      // A waypoint is kept until it is reached or something moves into the way, so the bug never dithers between two.
      else if (!this.waypoint || arrived || !clear(position, this.waypoint, obstacles, girth)) {
        this.waypoint = around(position, goal, obstacles, girth)
      }
    }
    if (this.waypoint) velocity.subVectors(this.waypoint, position).setLength(speed)
  }

  get active() { return this.waypoint !== null }
}
