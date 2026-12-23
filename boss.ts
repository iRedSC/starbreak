import * as THREE from 'three'
import type { Point } from './choreography'
import type { Flight } from './flight'
import { glow, queenEyes } from './models'
import { hauler, type Obstacles } from './orbit'
import type { Rockets } from './rockets'
import type { Raider } from './swarm'
import type { Snares } from './snare'
import type { Sound } from './sound'
import type { Barrage } from './volley'
import type { Spread } from './spread'
import type { Wreckage } from './wreckage'

const { Vector3 } = THREE

/** Everything a boss's conductor works with, fixed for the whole fight. */
export type Kit = {
  /** Where her own effects go. */
  group: THREE.Group
  /** Where she hovers, in the landmark's space. */
  anchor: Point
  /** One beat of the level's music, in seconds. */
  beatLength: number
  obstacles: Obstacles
  sound: Sound
  barrage: Barrage
  rockets: Rockets
  snares: Snares
  effects: Wreckage
  /** A new drone bursts out at `at` and flies to a free place in the dance. Returns whether there was room for it. */
  hatch: (at: THREE.Vector3) => boolean
  /** You shot down something small of hers: it scores, and it carries your chain on. */
  downed: () => void
  /** A piece of her came off because of you: it scores, and it carries your chain on. */
  tore: () => void
  /** How far a slam would reach right now: the longer your chain, the wider. */
  blast: () => number
  /** Every drone goes, and no more come. */
  disband: () => void
  /** How thick the haze is, as a share of what the level has. */
  haze: (share: number) => void
  /** Everything goes white for a moment. */
  whiteout: () => void
  /** She is dead. */
  finish: () => void
  /** One of her own drones was in the way of something of hers, and bursts. It counts as your kill: you led it there. */
  crush: (drone: Raider) => void
}

/** How far from a slammed orb's centre its blast does damage. The damage stays local, so you still have to fly to the fight. The shock ring grows to exactly this. */
const blastReach = 220
/** How much wider each link of a chain makes the next blast, and the widest it gets. */
const blastStep = .16, blastMost = 1.8
export const blastAt = (chain: number) => blastReach * Math.min(blastMost, 1 + blastStep * chain)
/** What a slam does around an orb: bugs inside `hurt` take a hit, and shots inside `clear` are erased. */
export type Shock = { center: THREE.Vector3, hurt: number, clear: number }

/** One pull of the trigger: how many shots leave at once, how they part, how big each is, how many hits it is worth, and whether it goes on through what it kills. */
export type Volley = { fan: number, spread: Spread, size: number, damage: number, pierce: boolean }

/** What every boss offers the fight around her, whoever she is. */
export interface Conductor {
  /** Her body in the swarm. */
  readonly raider: Raider
  /** Her health, from 1 to 0. */
  readonly vigor: number
  /** How hard her swarm presses in on you, and how often it dives, each 0 to 1. */
  readonly press: number
  readonly dives: number
  /** The player has lingered in one place: her swarm dives at them now, not when its turn comes. */
  readonly hunting: boolean
  update(time: number, beat: number, enemies: readonly Raider[], pilot: Flight): void
  /** The nearest thing of hers a shot along `path` would burst within `reach`, burst on the spot. Returns how far along it was, or null. */
  shootDown(path: THREE.Ray, reach: number, pad: number): number | null
  /** Whether your guns are hers to fly right now, because ordinary shots would be left behind: then every volley goes to `fire`. */
  readonly gunnery: boolean
  fire(volley: Volley, pilot: Flight): void
  /** How far along `path`, within `reach`, a shot meets armour of hers that turns it aside, or null. */
  deflect(path: THREE.Ray, reach: number): number | null
  /** A slam went off: whatever of hers it reaches feels it, visibly. */
  shock(shock: Shock): void
  /** She goes quietly: no blast, no roar. */
  readonly quiet: boolean
  /** She has fallen: everything of hers still out there goes with her, visibly. */
  fall(): void
  /** After she falls: plays out the rest of her death. Returns whether there is still more to show; the level waits for it. Once it returns false, she has cleaned up after herself. */
  aftermath(time: number, pilot: Flight): boolean
  /** The level is over: take everything of hers out of the scene, silently. */
  dispose(): void
}

/** The fight escalates twice, as her health passes these marks. */
type Phase = 0 | 1 | 2
const phaseAt = (vigor: number): Phase => vigor > .66 ? 0 : vigor > .33 ? 1 : 2

/** How many beats between seeker volleys, by phase. */
const podEvery = [16, 12, 8] as const
/** Pods in a volley: this many at full health, growing steadily to this many as she nears death. One leaves every half beat, so bigger volleys also last longer. */
const podsAtFull = 5
const podsAtLast = 16
/** How many beats her eyes burn before a volley's first pod leaves. */
const podTell = 3
/**
 * Each compound eye is treated as a dome bulging out from the side of her head. A pod leaves from a facet
 * on that dome and flies straight out the way that facet faces, so the left eye sprays left and the right
 * eye right. Within a volley, each eye's pods step evenly around a ring of facets, this far off the eye's centre.
 */
const facetTilt = .95
/** How much of that ring is used, in radians, centred on the facet that faces straight out sideways. */
const facetArc = Math.PI * 4 / 3
/** In her model's units: roughly the middle of her head, and how far each eye bulges. */
const head: Point = [0, queenEyes[0][1], queenEyes[0][2] - 1.4]
const eyeBulge = 1.25
/** How many drones fire in a sweep, by phase. Odd, so the middle shot is the one aimed at you. */
const sweepSize = [9, 15, 21] as const
/** How fast the drones' shots fly, to judge where you will be when a sweep lands. */
const boltSpeed = 205
/** How many beats between sweeps, by phase. */
const sweepEvery = [8, 6, 4] as const
/** How far either side of you a sweep reaches. Its shots land in a row across this, one after another. */
const sweepSpan = 150
/** How long before a shot or a pod its source lights up, in seconds. */
const warning = .45

type Shot = { at: number, drone: Raider, aim: THREE.Vector3 }
/** `around` is which facet on the eye's ring the pod leaves from, as an angle around the eye. */
type Launch = { at: number, eye: 0 | 1, around: number }

/**
 * Conducts the boss fight: flies the queen, fires seeker pods from her eyes, and has her drones shoot in
 * sweeps. Everything is scheduled on the beat of the level's music.
 */
export class Boss implements Conductor {
  private shots: Shot[] = []
  private launches: Launch[] = []
  private lastBeat = -1
  private sweeps = 0
  private across = new Vector3()
  private over = new Vector3()
  private axis = new Vector3()
  private phase: Phase = 0
  private eyes: [THREE.Sprite, THREE.Sprite]
  private station = new Vector3()
  private eye = new Vector3()
  private side = new Vector3()

  private group: THREE.Group
  private anchor: Point
  private beatLength: number

  constructor(readonly queen: Raider, private kit: Kit) {
    this.group = kit.group
    this.anchor = kit.anchor
    this.beatLength = kit.beatLength
    this.eyes = [glow(this.group, 0xff2030, 1, [0, 0, 0], 0), glow(this.group, 0xff2030, 1, [0, 0, 0], 0)]
    queen.station = this.hover(0, this.station).clone()
  }

  get raider() { return this.queen }
  /** The weaker she gets, the harder her swarm presses in on you and the more often it dives. */
  get press() { return 1 - this.vigor }
  get dives() { return 1 - this.vigor }
  readonly hunting = false
  readonly gunnery = false
  fire() {}
  readonly quiet = false
  /** Her health, from 1 to 0. */
  get vigor() { return this.queen.vigor }

  /** She drifts in a slow figure of eight in front of the mouth, wider as the fight goes on. */
  private hover(beat: number, out: THREE.Vector3) {
    const reach = 1 + this.phase * .5
    return out.set(
      this.anchor[0] + 14 * Math.sin(beat * Math.PI / 4),
      this.anchor[1] + 34 * reach * Math.sin(beat * Math.PI / 8),
      this.anchor[2] + 62 * reach * Math.sin(beat * Math.PI / 16),
    ).applyMatrix4(hauler)
  }

  private eyeAt(eye: 0 | 1, out: THREE.Vector3) {
    this.queen.body.updateWorldMatrix(true, false)
    return this.queen.body.localToWorld(out.set(...queenEyes[eye]))
  }

  /**
   * A facet on the ring around one eye. Writes its world position to `from` and returns the world
   * direction it faces, which is the way a pod launched from it sets off.
   */
  private facet(eye: 0 | 1, around: number, from: THREE.Vector3, heading: THREE.Vector3) {
    const axis = this.axis.set(...queenEyes[eye]).sub(from.set(...head)).normalize()
    const across = this.across.crossVectors(axis, THREE.Object3D.DEFAULT_UP).normalize()
    const over = this.over.crossVectors(across, axis)
    heading.copy(axis).multiplyScalar(Math.cos(facetTilt))
      .addScaledVector(across, Math.sin(facetTilt) * Math.cos(around))
      .addScaledVector(over, Math.sin(facetTilt) * Math.sin(around))
    // The dome's centre sits one bulge behind the eye's front; the facet is on its surface.
    from.set(...queenEyes[eye]).addScaledVector(axis, -eyeBulge).addScaledVector(heading, eyeBulge * 1.05)
    this.queen.body.updateWorldMatrix(true, false)
    this.queen.body.localToWorld(from)
    return heading.transformDirection(this.queen.body.matrixWorld)
  }

  update(time: number, beat: number, enemies: readonly Raider[], pilot: Flight) {
    const { queen } = this
    const { obstacles, sound, barrage, rockets } = this.kit
    queen.station = this.hover(beat, this.station)
    const phase = phaseAt(queen.vigor)
    if (phase !== this.phase) {
      this.phase = phase
      sound.play('roar')
    }
    const whole = Math.floor(beat)
    if (whole !== this.lastBeat && !queen.arriving && pilot.lives > 0) {
      this.lastBeat = whole
      if (whole % sweepEvery[phase] === 0) this.sweep(time, enemies, pilot)
      if (whole % podEvery[phase] === podEvery[phase] / 2) {
        // The warning: her eyes flare and she growls for three beats. Then pods leave on the half-beat, alternating eyes.
        sound.play('coil')
        const count = Math.round(podsAtFull + (podsAtLast - podsAtFull) * (1 - queen.vigor))
        const perEye = Math.ceil(count / 2)
        for (let pod = 0; pod < count; pod++) {
          // Alternate eyes. Each eye works its way across the outer two thirds of its ring, from above to below,
          // so no pod sets off straight at you; the two eyes mirror each other.
          const eye = pod % 2 ? 1 : 0
          const turn = Math.floor(pod / 2)
          const sweep = perEye > 1 ? (turn / (perEye - 1) - .5) * facetArc : 0
          const around = eye ? Math.PI - sweep : sweep
          this.launches.push({ at: time + (podTell + pod / 2) * this.beatLength, eye, around })
        }
      }
    }
    for (const enemy of enemies) if (enemy.species === 'midge') enemy.focus = 0
    this.shots = this.shots.filter(shot => {
      if (!shot.drone.health) return false
      if (time < shot.at) {
        // Each drone lights up just before its turn, so the sweep can be read before it lands.
        if (shot.at - time < warning) shot.drone.focus = 1 - (shot.at - time) / warning
        return true
      }
      // A stunned drone misses its turn.
      if (!shot.drone.arriving && !shot.drone.stunned) {
        barrage.shoot(shot.drone, shot.aim, obstacles)
        sound.play('volley')
      }
      return false
    })
    const charge = [0, 0]
    this.launches = this.launches.filter(launch => {
      if (time < launch.at) {
        charge[launch.eye] = Math.max(charge[launch.eye], 1 - (launch.at - time) / (podTell * this.beatLength))
        return true
      }
      // It leaves from a facet of that eye and flies straight out the way the facet faces, then curves back in on you.
      const heading = this.facet(launch.eye, launch.around, this.eye, this.side)
      rockets.launch(this.eye, heading)
      return false
    })
    this.eyes.forEach((sprite, index) => {
      sprite.position.copy(this.eyeAt(index ? 1 : 0, this.eye))
      // The eye swells and flickers harder as the volley nears, and stays lit while it pours out.
      sprite.material.opacity = Math.min(1, charge[index] * 1.4)
      sprite.scale.setScalar((34 + 130 * charge[index]) * (1 + .18 * charge[index] * Math.sin(time * 34 + index)))
    })
  }

  /**
   * A sweep: drones fire one after another on the sixteenth notes, each at the next point along a line
   * through where you are. The line alternates between level and upright from sweep to sweep.
   */
  private sweep(time: number, enemies: readonly Raider[], pilot: Flight) {
    const drones = enemies.filter(enemy => enemy.species === 'midge' && enemy.settled).sort((a, b) => a.slot - b.slot)
    if (drones.length < 3) return
    const count = Math.min(drones.length, sweepSize[this.phase])
    const toPilot = this.eye.subVectors(pilot.position, this.queen.position)
    const across = this.sweeps++ % 2 ? this.side.set(0, 1, 0) : this.side.crossVectors(toPilot, THREE.Object3D.DEFAULT_UP).normalize()
    if (across.lengthSq() < .01) across.set(1, 0, 0)
    // Centred on where you will be when it lands if you hold your course, so coasting is no escape.
    const center = pilot.position.clone().addScaledVector(pilot.velocity, toPilot.length() / boltSpeed)
    for (let turn = 0; turn < count; turn++) {
      // Spread the firing drones evenly through the formation so the sweep runs its whole length.
      const drone = drones[Math.floor(turn * drones.length / count)]
      const aim = center.clone().addScaledVector(across, sweepSpan * (2 * turn / (count - 1) - 1))
      this.shots.push({ at: time + warning + turn * this.beatLength / 4, drone, aim })
    }
  }

  /** Her pods are shot down by the fight itself; she has nothing else to burst. */
  shootDown() { return null }
  /** A slam's clearing of her pods and drones' bolts is done by the fight itself. */
  shock() {}
  /** Nothing of hers turns shots aside. */
  deflect() { return null }
  /** Her pods and bolts are cleared by the fight itself. */
  fall() { this.dispose() }
  /** Her death is the one burst the fight already sets off. */
  aftermath() { return false }

  dispose() {
    for (const sprite of this.eyes) {
      this.group.remove(sprite)
      sprite.material.dispose()
    }
    this.queen.station = null
  }
}
