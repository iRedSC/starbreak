import { asteroidColony } from './colony'
import type { Level } from './levels'

const turn = Math.PI * 2
/** The middle of the web, out in the open in front of the colony's landing pads. */
const hub = { x: 390, y: 0, z: 0 }

export const colonyStage: Level = {
  sector: 'SECTOR 09',
  name: 'Lost colony',
  music: '/skittering-strings.mp3',
  landmark: asteroidColony,
  // From the tank farm out west to the docking ring east, the drifting hab and keel below to the solar field above.
  envelope: { x: 575, bottom: -335, top: 300, z: 615 },
  loom: .45,
  planet: 1.4,
  rubble: 3,
  start: { at: [900, 0, 0], facing: [-1, 0, 0] },
  range: 1350,
  pace: 1.2,
  par: 330,
  dance: {
    slots: 20,
    heart: [hub.x, hub.y, hub.z],
    // A spider web hung facing you: five threads out from the middle, four rings along them. The whole web
    // turns slowly, each ring breathes in and out a little after the one inside it, and a ripple runs out
    // along the threads, bowing the web toward you and away as if something just landed in it.
    formation: (slot, time, out) => {
      const thread = slot % 5, ring = Math.floor(slot / 5)
      const reach = 48 + ring * 42 + 9 * Math.sin(time * 1.6 - ring * .9)
      // Each ring sits a little twisted from the one inside it, so the threads curl like a real orb web.
      const angle = thread * turn / 5 + ring * .1 + .11 * time
      const ripple = 16 * Math.sin(time * 2.1 - ring * 1.3) * (ring + 1) / 4
      return out.set(hub.x + ripple, hub.y + reach * Math.sin(angle), hub.z + reach * Math.cos(angle))
    },
    entries: [
      // Down from high behind the colony, once around the comms spire, low over the saddle between the lobes,
      // and down the colony's face between the landing pads into the web.
      [[-1150, 420, 520], [-700, 330, 330], [-300, 220, 200], [-120, 182, 118], [-36, 176, 202], [48, 170, 118], [-36, 164, 34], [-120, 156, 100],
        [-140, 140, 20], [-60, 124, 0], [10, 118, 0], [95, 112, 0], [175, 60, 0], [250, 0, -10], [330, -20, 20]],
      // Up from deep below, skimming under the drifting hab, curling in under the colony and straight through
      // the keel arch, then climbing up the front into the web.
      [[-1150, -420, 640], [-700, -340, 540], [-226, -305, 470], [-150, -275, 230], [-150, -252, 60], [-90, -248, 0], [-22, -248, 0], [60, -248, 0],
        [150, -225, -40], [260, -160, -90], [350, -70, -50]],
      // In from far off past the tower rock, along the colony's flank and through the docking ring's bore,
      // then a wide turn around the far side of the web.
      [[-900, 300, 1150], [-450, 150, 800], [-150, 40, 620], [100, -30, 510], [215, -35, 500], [295, -35, 500], [380, -35, 500], [500, -10, 420],
        [560, 40, 260], [500, 60, 120], [420, 30, 60]],
    ],
  },
  // The star here is the tarantula, which rears up close and throws a pinwheel of twelve.
  opening: ['spitter', 'wasp', 'spitter', 'hornet', 'spitter', 'moth', 'widow', 'tarantula'],
  wings: [
    ['spitter', 'wasp', 'tarantula', 'spitter', 'hornet', 'jumper'],
    ['beetle', 'spitter', 'weaver', 'moth', 'tarantula', 'spitter', 'wasp'],
    ['hornet', 'widow', 'spitter', 'tarantula', 'spitter', 'jumper', 'hornet'],
    ['tarantula', 'fly', 'spitter', 'moth', 'beetle', 'spitter', 'wasp'],
    ['spitter', 'weaver', 'hornet', 'tarantula', 'tarantula', 'spitter', 'moth', 'wasp'],
    ['widow', 'spitter', 'weaver', 'hornet', 'jumper', 'spitter', 'wasp'],
    ['tarantula', 'spitter', 'weaver', 'hornet', 'tarantula', 'fly', 'spitter', 'wasp'],
  ],
}
