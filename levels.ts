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
    loom: 2.6,
    par: 260,
    // New here: the weaver (B). A weaver and a fly arrive together in the fifth wave, for a mixed capture.
    wings: [
      ['wasp', 'wasp', 'weaver', 'wasp', 'moth', 'wasp'],
      ['beetle', 'moth', 'mantis', 'beetle', 'wasp', 'wasp'],
      ['wasp', 'weaver', 'wasp', 'moth', 'wasp', 'weaver', 'wasp'],
      ['beetle', 'fly', 'wasp', 'weaver', 'beetle', 'moth'],
      ['wasp', 'wasp', 'mantis', 'moth', 'moth', 'wasp', 'beetle'],
      ['beetle', 'weaver', 'moth', 'beetle', 'fly', 'mantis'],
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
    // New here: the lantern (C). All three captors appear, so every mix is possible.
    wings: [
      ['wasp', 'wasp', 'lantern', 'wasp', 'moth', 'wasp'],
      ['beetle', 'moth', 'weaver', 'beetle', 'mantis', 'wasp'],
      ['wasp', 'lantern', 'wasp', 'moth', 'wasp', 'lantern', 'wasp'],
      ['beetle', 'fly', 'wasp', 'lantern', 'beetle', 'mantis'],
      ['wasp', 'wasp', 'weaver', 'moth', 'moth', 'wasp', 'lantern'],
      ['beetle', 'lantern', 'moth', 'mantis', 'fly', 'beetle', 'wasp'],
      ['wasp', 'lantern', 'beetle', 'weaver', 'moth', 'mantis', 'beetle', 'wasp'],
    ],
  },
]
