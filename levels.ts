import { fuelDepot } from './depot'
import { drydock } from './drydock'
import { relayArray } from './relay'
import { freighter, type Freighter } from './freighter'
import { Vector3 } from 'three'
import type { Choreography, Point } from './choreography'
import { stationMouth } from './mouth'
import type { Species } from './swarm'

/** The box a landmark fits inside, in its own space. */
type Envelope = { x: number, bottom: number, top: number, z: number }

export type Level = {
  /** Shown in the header and on the card when you arrive. */
  sector: string
  name: string
  music: string
  /** The solid structure the fight happens around. */
  landmark: () => Freighter
  /** The box the landmark fits inside, in its own space. Drifting asteroids steer clear of it. */
  envelope: Envelope
  /** How the bugs move around this landmark: authored by hand for its shape and openings. */
  dance: Choreography
  /** How many times larger the station looms than it does from level 1. */
  loom: number
  /** Reinforcement waves, in order. */
  wings: readonly (readonly Species[])[]
  /** Seconds to beat for a speed bonus. */
  par: number
  /** The bugs on station when the level starts. Left out, it is the usual six fliers and two beetles. */
  opening?: readonly Species[]
  /** The most bugs alive at once. Left out, sixteen. */
  crowd?: number
  /** The music's tempo and when its first beat falls, in seconds. With this, formations can move in time with it. */
  tempo?: { bpm: number, first: number }
  /** A boss fight: she hovers at `anchor`, in the landmark's space, and the waves repeat until she falls. */
  boss?: { anchor: Point }
  /** You are at the station itself: its glowing port faces you, right behind the landmark, instead of looming off to one side. */
  mouth?: boolean
}


const turn = Math.PI * 2
const scratch = new Vector3()
/** How hard a figure swells on each beat: 1 on the beat, fading before the next. */
const pulse = (beat: number) => Math.exp(-5 * (beat - Math.floor(beat)))

/**
 * The figures the queen's drones dance, each placing 24 slots in the landmark's space (+X toward you).
 * All of them sit in front of the gate and clear of the queen, and all are driven by the music's beat.
 */
const figures: ((slot: number, beat: number, out: Vector3) => Vector3)[] = [
  // Two rings around her, turning opposite ways, one full turn every sixteen beats.
  (slot, beat, out) => {
    const outer = slot % 2, place = slot >> 1
    const angle = place * turn / 12 + (outer ? -1 : 1) * beat * turn / 16
    const radius = (outer ? 232 : 150) + 16 * pulse(beat)
    return out.set(outer ? 150 : 185, radius * Math.sin(angle), radius * Math.cos(angle))
  },
  // A single line running endlessly around a figure of eight in front of her.
  (slot, beat, out) => {
    const along = (slot / 24 + beat / 32) * turn
    return out.set(205 + 30 * Math.cos(along), (135 + 14 * pulse(beat)) * Math.sin(2 * along), 335 * Math.sin(along))
  },
  // Two strands twisting around each other, reaching out toward you.
  (slot, beat, out) => {
    const strand = slot % 2, place = slot >> 1
    const angle = place * .55 + beat * turn / 8 + strand * Math.PI
    const radius = 128 + 12 * pulse(beat)
    return out.set(115 + place * 17, radius * Math.sin(angle), radius * Math.cos(angle))
  },
  // Two rows, above and below, with a wave rolling along them.
  (slot, beat, out) => {
    const lower = slot % 2, place = slot >> 1
    const height = 85 + 62 * Math.sin(place * .6 + beat * turn / 4) + 10 * pulse(beat)
    return out.set(190, lower ? -height : height, (place - 5.5) * 58)
  },
  // Three spiral arms wheeling around her.
  (slot, beat, out) => {
    const arm = slot % 3, place = Math.floor(slot / 3)
    const angle = arm * turn / 3 + place * .42 + beat * turn / 16
    const radius = 112 + place * 24 + 12 * pulse(beat)
    return out.set(165, radius * Math.sin(angle), radius * Math.cos(angle))
  },
]

export const levels: readonly Level[] = [
  {
    sector: 'SECTOR 01',
    name: 'Freighter lane',
    music: '/string-duel-in-orbit.mp3',
    landmark: freighter,
    envelope: { x: 68, bottom: -45, top: 63, z: 210 },
    dance: {
      slots: 16,
      // Two long rows riding above the spine, swaying along its length.
      formation: (slot, time, out) => {
        const row = slot % 2, column = slot >> 1
        return out.set(30 + row * 18, 112 + row * 34 + 5 * Math.sin(time * 1.4 + column), (column - 3.5) * 52 + 20 * Math.sin(time * .7))
      },
      entries: [
        // From the bow: low along the hangar side, around the stern, up over the bridge and back along the spine.
        [[150, 20, -520], [125, -5, -300], [120, -8, -120], [120, 0, 60], [95, 10, 230], [20, 30, 275], [-25, 105, 200], [0, 118, 60], [30, 118, -100]],
        // From the stern: down under the belly for its whole length, up around the bow and back over the top.
        [[140, 60, 540], [110, 40, 300], [60, -40, 245], [0, -100, 150], [0, -105, -50], [10, -90, -200], [40, -20, -272], [30, 70, -250], [20, 120, -150], [30, 118, 60]],
      ],
    },
    loom: 1,
    par: 210,
    wings: [
      ['wasp', 'wasp', 'wasp', 'wasp', 'wasp'],
      ['beetle', 'moth', 'fly', 'moth', 'beetle'],
      ['wasp', 'wasp', 'moth', 'wasp', 'wasp', 'moth'],
      ['beetle', 'wasp', 'beetle', 'wasp', 'beetle'],
      ['wasp', 'wasp', 'fly', 'wasp', 'moth', 'moth', 'wasp'],
      ['beetle', 'moth', 'beetle', 'moth', 'beetle'],
      ['wasp', 'wasp', 'beetle', 'wasp', 'moth', 'wasp', 'beetle'],
    ],
  },
  {
    sector: 'SECTOR 02',
    name: 'Dry dock',
    music: '/dust-and-determination.mp3',
    landmark: drydock,
    envelope: { x: 80, bottom: -85, top: 85, z: 135 },
    dance: {
      slots: 16,
      // A wall four wide and four high in front of the cage, its columns rising and falling against each other.
      formation: (slot, time, out) => {
        const row = slot % 4, column = slot >> 2
        return out.set(152 + 8 * Math.sin(time * .9 + row), -72 + row * 50 + (column % 2 ? 13 : -13) * Math.sin(time * .8), (column - 1.5) * 64)
      },
      entries: [
        // In through an upper crossway, around the back, out through a lower one, and up the front.
        [[430, 120, 300], [220, 60, 150], [120, 39, 80], [0, 39, 80], [-120, 39, 80], [-178, -5, 40], [-150, -47, -4], [-115, -49, -8], [0, -49, -8], [115, -49, -8], [185, -30, -50], [175, 30, -40]],
        // Down the lengthwise passage from end to end, up around the far end, back over the roof and down the front.
        [[300, -30, 520], [100, -48, 320], [10, -49, 225], [10, -49, 100], [10, -49, -100], [10, -49, -160], [10, -49, -200], [22, -10, -240], [40, 80, -215], [30, 128, -100], [60, 130, 0], [150, 100, 40], [170, 40, 20]],
      ],
    },
    loom: 1.8,
    par: 240,
    // New here: the mantis, which lunges. Two flies arrive together in the fifth wave: the first chance at a double capture.
    wings: [
      ['wasp', 'wasp', 'mantis', 'wasp', 'wasp', 'wasp'],
      ['beetle', 'fly', 'moth', 'moth', 'beetle'],
      ['wasp', 'moth', 'wasp', 'mantis', 'moth', 'wasp', 'wasp'],
      ['beetle', 'fly', 'wasp', 'beetle', 'wasp', 'fly'],
      ['wasp', 'mantis', 'wasp', 'moth', 'moth', 'wasp', 'beetle'],
      ['beetle', 'moth', 'fly', 'mantis', 'moth', 'beetle'],
      ['wasp', 'wasp', 'beetle', 'mantis', 'moth', 'wasp', 'beetle', 'wasp'],
    ],
  },
  {
    sector: 'SECTOR 03',
    name: 'Fuel depot',
    music: '/string-duel-in-orbit.mp3',
    landmark: fuelDepot,
    envelope: { x: 72, bottom: -115, top: 115, z: 72 },
    dance: {
      slots: 16,
      // Two rings around the tower, one above the other, turning opposite ways.
      formation: (slot, time, out) => {
        const lower = slot % 2, place = slot >> 1
        const angle = place * Math.PI / 4 + (lower ? -.3 : .3) * time
        return out.set(152 * Math.cos(angle), (lower ? -30 : 62) + 8 * Math.sin(time * 1.2 + place), 152 * Math.sin(angle))
      },
      entries: [
        // A spiral up the outside of the tower, bottom to top.
        [[300, -170, 330], [69, -110, 120], [-36, -94, 133], [-120, -79, 69], [-133, -63, -36], [-69, -47, -120], [36, -31, -133], [120, -16, -69], [133, 0, 36], [69, 16, 120], [-36, 31, 133], [-120, 47, 69], [-133, 63, -36], [-69, 79, -120], [36, 94, -133], [120, 110, -69], [150, 62, 20]],
        // Back and forth through the gaps between tiers, top to bottom, then out around the base.
        [[420, 150, -200], [170, 66, -40], [80, 66, -40], [0, 66, -40], [-80, 66, -40], [-165, 66, -40], [-190, 40, -5], [-165, 14, 30], [-80, 14, 30], [0, 14, 30], [80, 14, 30], [165, 14, 30], [190, -21, -5], [165, -56, -40], [80, -56, -40], [0, -56, -40], [-80, -56, -40], [-165, -56, -40], [-150, -40, -150], [0, -10, -205], [150, 20, -120]],
      ],
    },
    loom: 2.6,
    par: 260,
    // New here: the hornet, which corkscrews and fires a bracketing pair.
    wings: [
      ['wasp', 'hornet', 'wasp', 'hornet', 'moth', 'wasp'],
      ['beetle', 'moth', 'mantis', 'beetle', 'fly', 'wasp'],
      ['hornet', 'wasp', 'hornet', 'moth', 'wasp', 'hornet', 'wasp'],
      ['beetle', 'fly', 'wasp', 'mantis', 'beetle', 'fly'],
      ['wasp', 'hornet', 'mantis', 'moth', 'moth', 'hornet', 'beetle'],
      ['beetle', 'hornet', 'moth', 'beetle', 'fly', 'mantis'],
      ['wasp', 'hornet', 'beetle', 'hornet', 'moth', 'wasp', 'beetle', 'hornet'],
    ],
  },
  {
    sector: 'SECTOR 04',
    name: 'Relay array',
    music: '/dust-and-determination.mp3',
    landmark: relayArray,
    envelope: { x: 150, bottom: -32, top: 48, z: 150 },
    dance: {
      slots: 16,
      // A pinwheel of four spokes above the hub, lying over the gaps between the arms and slowly turning.
      formation: (slot, time, out) => {
        const spoke = slot % 4, place = slot >> 2
        const angle = Math.PI / 4 + spoke * Math.PI / 2 + .1 * time
        const radius = 58 + place * 40
        return out.set(radius * Math.cos(angle), 108 + 9 * Math.sin(time * 1.1 + place), radius * Math.sin(angle))
      },
      entries: [
        // Once around the hub, over one arm and under the next.
        [[420, 150, -360], [220, 60, -200], [71, 8, -71], [100, 86, 0], [71, 8, 71], [0, -70, 100], [-71, 8, 71], [-100, 86, 0], [-71, 8, -71], [0, -70, -100], [71, 8, -71], [60, 108, -60]],
        // Down through one gap between the arms, under the nearest arm, and up through the next gap.
        [[380, 260, 380], [67, 130, 67], [67, 0, 67], [67, -75, 67], [95, -80, 0], [67, -75, -67], [67, 0, -67], [67, 110, -67], [40, 115, 0]],
      ],
    },
    loom: 3.6,
    par: 280,
    // New here: the dragonfly, which darts and fires a stream of three.
    wings: [
      ['wasp', 'dragonfly', 'wasp', 'dragonfly', 'moth', 'wasp'],
      ['beetle', 'hornet', 'mantis', 'beetle', 'fly', 'hornet'],
      ['dragonfly', 'wasp', 'hornet', 'moth', 'dragonfly', 'wasp', 'wasp'],
      ['beetle', 'fly', 'dragonfly', 'mantis', 'beetle', 'fly'],
      ['wasp', 'hornet', 'dragonfly', 'moth', 'moth', 'mantis', 'dragonfly'],
      ['beetle', 'dragonfly', 'moth', 'mantis', 'fly', 'beetle', 'hornet'],
      ['wasp', 'dragonfly', 'beetle', 'hornet', 'moth', 'mantis', 'beetle', 'dragonfly'],
    ],
  },
  {
    sector: 'SECTOR 05',
    name: 'Station mouth',
    music: '/grim-triumphant-cadence.mp3',
    // Measured from the recording: the beat grid is steady from about a third of the way in, and looser before that.
    tempo: { bpm: 137.108, first: .287 },
    landmark: stationMouth,
    envelope: { x: 35, bottom: -260, top: 260, z: 260 },
    loom: 4.8,
    mouth: true,
    par: 300,
    boss: { anchor: [70, 0, 0] },
    crowd: 25,
    opening: ['midge', 'midge', 'midge', 'midge', 'midge', 'midge', 'midge', 'midge'],
    dance: {
      slots: 24,
      // The queen's drones change figure every sixteen beats of the music, melting from one into the next
      // over the last five, and every figure swells on the beat.
      formation: (slot, time, out, beat) => {
        const phrase = Math.floor(beat / 16), within = beat / 16 - phrase
        figures[phrase % figures.length](slot, beat, out)
        const melt = Math.min(1, Math.max(0, (within - 11 / 16) / (5 / 16)))
        return melt > 0 ? out.lerp(figures[(phrase + 1) % figures.length](slot, beat, scratch), melt * melt * (3 - 2 * melt)) : out
      },
      entries: [
        // A spiral inward across the face of the gate.
        [[420, 400, -430], [230, 300, -270], [190, 380, 0], [190, 250, 250], [190, 0, 330], [190, -230, 230], [190, -300, 0], [190, -200, -200], [190, 0, -260], [190, 170, -170], [180, 210, 0]],
        // From behind, out through the gate's opening, coiling around the queen.
        [[-460, 230, 320], [-220, 150, 170], [-110, 100, 100], [0, 99, 99], [110, 100, 100], [165, 0, 150], [175, -140, 0], [175, 0, -160], [165, 150, -60]],
      ],
    },
    // Wave after wave of drones, for as long as she lives.
    wings: [
      ['midge', 'midge', 'midge', 'midge', 'midge', 'midge'],
      ['midge', 'midge', 'midge', 'midge', 'midge', 'midge', 'midge'],
      ['midge', 'midge', 'midge', 'midge', 'midge', 'midge'],
      ['midge', 'midge', 'midge', 'midge', 'midge', 'midge', 'midge', 'midge'],
    ],
  },
]
