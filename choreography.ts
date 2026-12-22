import { CatmullRomCurve3, Vector3 } from 'three'
import { hauler } from './orbit'

export type Point = [number, number, number]
type Box = { center: Point, size: Point, spin?: number, tilt?: number }
type Ball = { center: Point, radius: number }

/**
 * One level's dance, hand-authored for its landmark. Everything is in the landmark's own space:
 * +X faces where you start, +Y is up, Z is its long axis.
 */
export type Choreography = {
  /**
   * The paths waves fly in along, single file, threaded through and around the landmark.
   * Each starts well outside it and ends near the formation. Waves take them in turn.
   */
  entries: Point[][]
  /** The paths start out of sight inside the landmark, so waves fly out of it instead of warping in from far off. */
  hidden?: true
  /** How many formation slots there are. Must cover every route-flying bug that can be alive at once. */
  slots: number
  /**
   * Where formation slot `slot` is at `time`. The whole formation moves together through this.
   * `beat` counts the level music's beats, with a fraction, so a formation can move in time with it.
   */
  formation: (slot: number, time: number, out: Vector3, beat: number) => Vector3
  /** The middle of the formation, which is what moves toward you when it presses in. Left out, the landmark's centre. */
  heart?: Point
}

const samples = 400
/** However hard a formation presses, its centre stays this far from you. */
const standoff = 150
const spiralRadius = 18
/** Distance along a path for one full turn of a spiral. */
const spiralPitch = 210
const up = new Vector3(0, 1, 0)

/** A flight path through a level, measured in distance flown along it. */
export class Track {
  readonly length: number
  private curve: CatmullRomCurve3
  /** At each sample: how much open space there is around the path, from 0 (a tight squeeze) to 1 (open sky). */
  private rooms = new Float32Array(samples + 1)
  private tangent = new Vector3()
  private across = new Vector3()
  private over = new Vector3()

  constructor(points: Point[], colliders: readonly Box[], rocks: readonly Ball[] = []) {
    this.curve = new CatmullRomCurve3(points.map(point => new Vector3(...point)), false, 'centripetal')
    this.curve.arcLengthDivisions = samples * 2
    this.length = this.curve.getLength()
    const probe = new Vector3()
    for (let index = 0; index <= samples; index++) {
      this.curve.getPointAt(index / samples, probe)
      let gap = Infinity
      for (const { center, size, spin = 0, tilt = 0 } of colliders) {
        // Into the box's own frame: a spun box is turned about the X axis through its centre, and a tilted one
        // then about its own Z axis.
        const across = probe.x - center[0], up = probe.y - center[1], along = probe.z - center[2]
        const cos = Math.cos(spin), sin = Math.sin(spin)
        const raised = up * cos + along * sin
        const lean = Math.cos(tilt), slope = Math.sin(tilt)
        gap = Math.min(gap, Math.hypot(
          Math.max(0, Math.abs(across * lean + raised * slope) - size[0] / 2),
          Math.max(0, Math.abs(raised * lean - across * slope) - size[1] / 2),
          Math.max(0, Math.abs(along * cos - up * sin) - size[2] / 2),
        ))
      }
      for (const { center, radius } of rocks) gap = Math.min(gap, Math.max(0, Math.hypot(probe.x - center[0], probe.y - center[1], probe.z - center[2]) - radius))
      // A bug's body is about 13 across; a spiral needs its radius on top of that.
      this.rooms[index] = Math.min(1, Math.max(0, (gap - 16) / (spiralRadius + 8)))
    }
  }

  private fraction(distance: number) { return Math.min(1, Math.max(0, distance / this.length)) }

  /**
   * Where the path is after `distance`, in world space. With `spiral`, the point winds around the path
   * instead: the spiral is fixed in space, so a line of bugs following each other draws it out as a corkscrew.
   * It flattens to nothing wherever the path squeezes through a gap.
   */
  at(distance: number, out: Vector3, spiral = false) {
    const fraction = this.fraction(distance)
    this.curve.getPointAt(fraction, out)
    if (spiral) {
      const room = this.rooms[Math.round(fraction * samples)]
      if (room > 0) {
        this.curve.getTangentAt(fraction, this.tangent)
        this.across.crossVectors(this.tangent, up)
        if (this.across.lengthSq() < .01) this.across.set(1, 0, 0)
        this.across.normalize()
        this.over.crossVectors(this.tangent, this.across)
        const turn = distance / spiralPitch * Math.PI * 2
        out.addScaledVector(this.across, spiralRadius * room * Math.cos(turn)).addScaledVector(this.over, spiralRadius * room * Math.sin(turn))
      }
    }
    return out.applyMatrix4(hauler)
  }

  /** The direction the path sets off in, in world space. Bugs streak in along it. */
  heading(out: Vector3) {
    return this.curve.getTangentAt(0, out).transformDirection(hauler)
  }
}

/** A level's entry paths and formation, ready to fly. */
export class Course {
  readonly entries: Track[]
  readonly slots: number
  readonly hidden: boolean
  /** How many beats into the level's music we are, set every frame by whoever knows. */
  beat = 0
  /**
   * How hard the formation presses in on you, from 0 (it keeps its own ground) to 1. As it rises the whole
   * figure slides toward `focus` and tightens around it.
   */
  press = 0
  /** Where the formation presses toward: roughly where you are. */
  readonly focus = new Vector3()
  private middle = new Vector3()
  private toFocus = new Vector3()

  constructor(private dance: Choreography, colliders: readonly Box[], rocks: readonly Ball[] = []) {
    this.entries = dance.entries.map(points => new Track(points, colliders, rocks))
    this.slots = dance.slots
    this.hidden = dance.hidden ?? false
  }

  /** Where formation slot `slot` is at `time`, in world space. */
  slot(slot: number, time: number, out: Vector3) {
    this.dance.formation(slot, time, out, this.beat).applyMatrix4(hauler)
    if (this.press <= 0) return out
    // The figure keeps its shape but shrinks, and its centre moves most of the way to you, never closer than `standoff`.
    const middle = this.middle.set(...this.dance.heart ?? [0, 0, 0]).applyMatrix4(hauler)
    const gap = this.toFocus.subVectors(this.focus, middle).length()
    const slide = Math.max(0, gap - standoff) * .8 * this.press
    return out.sub(middle).multiplyScalar(1 - .4 * this.press).add(middle).addScaledVector(this.toFocus.normalize(), slide)
  }
}
