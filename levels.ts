import { fuelDepot } from './depot'
import { drydock } from './drydock'
import { relayArray } from './relay'
import { freighter, type Freighter } from './freighter'
import type { Species } from './swarm'

export type Level = {
  /** Shown in the header and on the card when you arrive. */
  sector: string
  name: string
  music: string
  /** The solid structure the fight happens around. Bug routes assume it fits the freighter's envelope. */
  landmark: () => Freighter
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
    loom: 1.8,
    par: 240,
    // Two flies arrive together in the fourth wave: the one chance at a double capture.
    wings: [
      ['wasp', 'wasp', 'moth', 'wasp', 'wasp', 'wasp'],
      ['beetle', 'fly', 'moth', 'moth', 'beetle'],
      ['wasp', 'moth', 'wasp', 'wasp', 'moth', 'wasp', 'wasp'],
      ['beetle', 'fly', 'wasp', 'beetle', 'wasp', 'fly'],
      ['wasp', 'wasp', 'wasp', 'moth', 'moth', 'wasp', 'beetle'],
      ['beetle', 'moth', 'fly', 'beetle', 'moth', 'beetle'],
      ['wasp', 'wasp', 'beetle', 'wasp', 'moth', 'wasp', 'beetle', 'wasp'],
    ],
  },
  {
    sector: 'SECTOR 03',
    name: 'Fuel depot',
    music: '/string-duel-in-orbit.mp3',
    landmark: fuelDepot,
    loom: 2.6,
    par: 260,
    // New here: the weaver (B). A weaver and a fly arrive together in the fifth wave, for a mixed capture.
    wings: [
      ['wasp', 'wasp', 'weaver', 'wasp', 'moth', 'wasp'],
      ['beetle', 'moth', 'moth', 'beetle', 'wasp', 'wasp'],
      ['wasp', 'weaver', 'wasp', 'moth', 'wasp', 'weaver', 'wasp'],
      ['beetle', 'fly', 'wasp', 'weaver', 'beetle', 'moth'],
      ['wasp', 'wasp', 'wasp', 'moth', 'moth', 'wasp', 'beetle'],
      ['beetle', 'weaver', 'moth', 'beetle', 'fly', 'beetle'],
      ['wasp', 'wasp', 'beetle', 'weaver', 'moth', 'wasp', 'beetle', 'wasp'],
    ],
  },
  {
    sector: 'SECTOR 04',
    name: 'Relay array',
    music: '/dust-and-determination.mp3',
    landmark: relayArray,
    loom: 3.6,
    par: 280,
    // New here: the mantis (C). All three captors appear, so every mix is possible.
    wings: [
      ['wasp', 'wasp', 'mantis', 'wasp', 'moth', 'wasp'],
      ['beetle', 'moth', 'weaver', 'beetle', 'wasp', 'wasp'],
      ['wasp', 'mantis', 'wasp', 'moth', 'wasp', 'mantis', 'wasp'],
      ['beetle', 'fly', 'wasp', 'mantis', 'beetle', 'moth'],
      ['wasp', 'wasp', 'weaver', 'moth', 'moth', 'wasp', 'mantis'],
      ['beetle', 'mantis', 'moth', 'beetle', 'fly', 'beetle', 'wasp'],
      ['wasp', 'mantis', 'beetle', 'weaver', 'moth', 'wasp', 'beetle', 'wasp'],
    ],
  },
]
