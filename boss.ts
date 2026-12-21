import * as THREE from 'three'
import type { Point } from './choreography'
import type { Flight } from './flight'
import { glow, queenEyes } from './models'
import { hauler, type Obstacles } from './orbit'
import type { Rockets } from './rockets'
import type { Raider } from './swarm'
import type { Sound } from './sound'
import type { Barrage } from './volley'

const { Vector3 } = THREE

/** The fight escalates twice, as her health passes these marks. */
type Phase = 0 | 1 | 2
const phaseAt = (vigor: number): Phase => vigor > .66 ? 0 : vigor > .33 ? 1 : 2

/** How many beats between seeker volleys, by phase. */
const podEvery = [16, 16, 12] as const
/** Pods in a volley: this many at full health, growing steadily to this many as she nears death. One leaves every half beat, so bigger volleys also last longer. */
const podsAtFull = 5
const podsAtLast = 14
/** How many beats her eyes burn before a volley's first pod leaves. */
const podTell = 3
/** Each pod leaves this much further around her than the last, so a volley fans out on all sides. */
const fanStep = Math.PI * (3 - Math.sqrt(5))
/** How many drones fire in a sweep, by phase. Odd, so the middle shot is the one aimed at you. A sweep starts every `sweepEvery` beats. */
const sweepSize = [9, 13, 17] as const
/** How fast the drones' shots fly, to judge where you will be when a sweep lands. */
const boltSpeed = 205
const sweepEvery = 8
/** How far either side of you a sweep reaches. Its shots land in a row across this, one after another. */
const sweepSpan = 150
/** How long before a shot or a pod its source lights up, in seconds. */
const warning = .45

type Shot = { at: number, drone: Raider, aim: THREE.Vector3 }
/** `bearing` is which way around her the pod leaves, as an angle. */
type Launch = { at: number, eye: 0 | 1, bearing: number }

/**
 * Conducts the boss fight: flies the queen, fires seeker pods from her eyes, and has her drones shoot in
 * sweeps. Everything is scheduled on the beat of the level's music.
 */
export class Boss {
  private shots: Shot[] = []
  private launches: Launch[] = []
  private lastBeat = -1
  private sweeps = 0
  private volleys = 0
  private across = new Vector3()
  private over = new Vector3()
  private phase: Phase = 0
  private eyes: [THREE.Sprite, THREE.Sprite]
  private station = new Vector3()
  private eye = new Vector3()
  private side = new Vector3()

  /** `anchor` is where she hovers, in the landmark's space. `beatLength` is one beat of the level's music in seconds. */
  constructor(private group: THREE.Group, readonly queen: Raider, private anchor: Point, private beatLength: number) {
    this.eyes = [glow(group, 0xff2030, 1, [0, 0, 0], 0), glow(group, 0xff2030, 1, [0, 0, 0], 0)]
    queen.station = this.hover(0, this.station).clone()
  }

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

  update(time: number, beat: number, enemies: readonly Raider[], pilot: Flight, obstacles: Obstacles, sound: Sound, barrage: Barrage, rockets: Rockets) {
    const { queen } = this
    queen.station = this.hover(beat, this.station)
    const phase = phaseAt(queen.vigor)
    if (phase !== this.phase) {
      this.phase = phase
      sound.play('roar')
    }
    const whole = Math.floor(beat)
    if (whole !== this.lastBeat && !queen.arriving && pilot.lives > 0) {
      this.lastBeat = whole
      if (whole % sweepEvery === 0) this.sweep(time, enemies, pilot)
      if (whole % podEvery[phase] === podEvery[phase] / 2) {
        // The warning: her eyes flare and she growls for three beats. Then pods leave on the half-beat, alternating eyes.
        sound.play('coil')
        const count = Math.round(podsAtFull + (podsAtLast - podsAtFull) * (1 - queen.vigor))
        for (let pod = 0; pod < count; pod++) {
          this.launches.push({ at: time + (podTell + pod / 2) * this.beatLength, eye: pod % 2 ? 1 : 0, bearing: this.volleys * 1.1 + pod * fanStep })
        }
        this.volleys++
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
      if (!shot.drone.arriving) {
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
      const from = this.eyeAt(launch.eye, this.eye)
      // It shoots straight out sideways from her, each pod a different way around, and only then curves back in on you.
      const toPilot = this.side.subVectors(pilot.position, queen.position).normalize()
      const across = this.across.crossVectors(toPilot, THREE.Object3D.DEFAULT_UP)
      if (across.lengthSq() < .01) across.set(1, 0, 0)
      across.normalize()
      const over = this.over.crossVectors(across, toPilot)
      const heading = across.multiplyScalar(Math.cos(launch.bearing)).addScaledVector(over, Math.sin(launch.bearing)).addScaledVector(toPilot, .12)
      rockets.launch(from, heading)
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

  dispose() {
    for (const sprite of this.eyes) {
      this.group.remove(sprite)
      sprite.material.dispose()
    }
    this.queen.station = null
  }
}
