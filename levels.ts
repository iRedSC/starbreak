import { fuelDepot } from './depot'
import { drydock } from './drydock'
import { relayArray } from './relay'
import { freighter, type Freighter } from './freighter'
import type { Envelope, Species } from './swarm'

export type Level = {
  /** Shown in the header and on the card when you arrive. */
  sector: string
  name: string
  music: string
  /** The solid structure the fight happens around. */
  landmark: () => Freighter
  /** The box the landmark fits inside, in its own space. Bug routes are generated around it. */
  envelope: Envelope
  /** How many times larger the station looms than it does from level 1. */
  loom: number
  /** Reinforcement waves, in order. */
  wings: readonly (readonly Species[])[]
  /** Seconds to beat for a speed bonus. */
  par: number
}

export const levels: readonly Level[] = [
  {
    sector: 'SECTOR 01',
    name: 'Freighter lane',
    music: '/string-duel-in-orbit.mp3',
    landmark: freighter,
    envelope: { x: 68, bottom: -45, top: 63, z: 210 },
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
]
