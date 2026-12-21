import { researchFleet } from './fleet'
import type { Level } from './levels'

const turn = Math.PI * 2
/** The middle of the atom: out in the open pocket between the flagship and where you start. */
const nucleus = [385, 0, 0] as const

export const fleetStage: Level = {
  sector: 'SECTOR 07',
  name: 'Research fleet',
  music: '/frantic-string-interplay.mp3',
  landmark: researchFleet,
  // From the tank ship's far side to the cage's pylons, the listening mast's foot to the cage's top, and the cage to the sample raft.
  envelope: { x: 490, bottom: -360, top: 210, z: 570 },
  loom: .45,
  planet: 1.4,
  rubble: 2.6,
  start: { at: [900, 0, 0], facing: [-1, 0, 0] },
  range: 1350,
  pace: 1.2,
  par: 310,
  dance: {
    slots: 18,
    heart: [...nucleus],
    // An atom seen from where you start: three rings of six, crossing like the symbol on a lab door. Each ring
    // leans back toward the fleet, the bugs race around their own ring, and the whole atom slowly rolls and breathes.
    formation: (slot, time, out) => {
      const ring = slot % 3, place = Math.floor(slot / 3)
      const roll = ring * turn / 6 + .14 * time
      const angle = place * turn / 6 + ring * turn / 18 + (ring === 1 ? -.55 : .55) * time
      const radius = 122 + 12 * Math.sin(time * 1.3)
      const lean = .38 + .08 * Math.sin(time * .7 + ring * 2)
      const wide = radius * Math.cos(angle), deep = radius * Math.sin(angle)
      // `wide` runs along the ring's long axis, across your view; `deep` mostly toward and away from you.
      const across = Math.cos(roll), up = Math.sin(roll)
      return out.set(
        nucleus[0] + deep * Math.sqrt(1 - lean * lean),
        nucleus[1] + wide * up - deep * lean * across,
        nucleus[2] + wide * across + deep * lean * up,
      )
    },
    entries: [
      // In over the bow, down the flagship's spine through the top of the lab ring, around the engines,
      // and back the whole length under the keel through the bottom of the ring.
      [[-120, 420, -1250], [-20, 190, -620], [0, 100, -320], [0, 95, -130], [0, 75, 0], [0, 72, 120], [0, 80, 260], [0, 10, 335], [0, -75, 260], [0, -72, 120], [0, -70, 0], [0, -80, -130], [0, -100, -230], [30, -95, -320], [130, -60, -360], [290, -30, -250], [370, -5, -120]],
      // Down onto the caged asteroid from above, a turn and a half around it outside the pylons, and out into the pocket.
      [[900, 620, -1350], [520, 430, -900], [215, 280, -640], [215, 260, -592], [335, 237, -642], [455, 213, -592], [505, 190, -472], [455, 167, -352], [335, 143, -302], [215, 120, -352], [165, 97, -472], [215, 73, -592], [335, 50, -642], [455, 27, -592], [505, 3, -472], [455, -20, -352], [400, -15, -210], [385, 0, -110]],
      // Past the listening mast, wide around the twin-engine surveyor, inside the tank ship, along the trail of
      // probes from its last to its first, up past the forked sampler and over the flagship's engines.
      [[-700, -150, -1300], [-180, -150, -680], [-170, -120, -480], [-300, 40, -430], [-470, 80, -480], [-575, 170, -360], [-540, 130, -180], [-340, -150, 20], [-350, -150, 120], [-440, -120, 230], [-412, -121, 212], [-383, -87, 231], [-354, -18, 250], [-325, -29, 269], [-296, -101, 288], [-267, -115, 307], [-238, -47, 326], [-209, -11, 345], [-180, -66, 364], [-150, 40, 420], [-40, 70, 330], [150, 40, 290], [300, 10, 200], [370, 0, 100]],
    ],
  },
  // New here: the jumper, which perches near you, leaps to a new perch, and fires a fan of five as it lands.
  opening: ['spitter', 'wasp', 'jumper', 'spitter', 'moth', 'jumper', 'spitter', 'wasp'],
  wings: [
    ['wasp', 'jumper', 'spitter', 'wasp', 'spitter'],
    ['beetle', 'moth', 'weaver', 'spitter', 'moth', 'hornet'],
    ['jumper', 'wasp', 'spitter', 'hornet', 'jumper', 'wasp'],
    ['beetle', 'fly', 'spitter', 'dragonfly', 'moth', 'spitter', 'wasp'],
    ['jumper', 'hornet', 'spitter', 'moth', 'jumper', 'dragonfly', 'wasp'],
    ['beetle', 'weaver', 'spitter', 'jumper', 'moth', 'hornet', 'spitter'],
    ['jumper', 'weaver', 'spitter', 'hornet', 'fly', 'spitter', 'dragonfly', 'wasp'],
  ],
}
