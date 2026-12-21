import { CatmullRomCurve3, Vector3 } from 'three'
import { hauler } from './orbit'

export type Point = [number, number, number]
type Box = { center: Point, size: Point }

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
  /** How many formation slots there are. Must cover every route-flying bug that can be alive at once. */
  slots: number
  /**
   * Where formation slot `slot` is at `time`. The whole formation moves together through this.
   * `beat` counts the level music's beats, with a fraction, so a formation can move in time with it.
   */
  formation: (slot: number, time: number, out: Vector3, beat: number) => Vector3
}

const samples = 400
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

  constructor(points: Point[], colliders: readonly Box[]) {
    this.curve = new CatmullRomCurve3(points.map(point => new Vector3(...point)), false, 'centripetal')
    this.curve.arcLengthDivisions = samples * 2
    this.length = this.curve.getLength()
    const probe = new Vector3()
    for (let index = 0; index <= samples; index++) {
      this.curve.getPointAt(index / samples, probe)
      let gap = Infinity
      for (const { center, size } of colliders) {
        gap = Math.min(gap, Math.hypot(
          Math.max(0, Math.abs(probe.x - center[0]) - size[0] / 2),
          Math.max(0, Math.abs(probe.y - center[1]) - size[1] / 2),
          Math.max(0, Math.abs(probe.z - center[2]) - size[2] / 2),
        ))
      }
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
  /** How many beats into the level's music we are, set every frame by whoever knows. */
  beat = 0

  constructor(private dance: Choreography, colliders: readonly Box[]) {
    this.entries = dance.entries.map(points => new Track(points, colliders))
    this.slots = dance.slots
  }

  /** Where formation slot `slot` is at `time`, in world space. */
  slot(slot: number, time: number, out: Vector3) {
    return this.dance.formation(slot, time, out, this.beat).applyMatrix4(hauler)
  }
}
