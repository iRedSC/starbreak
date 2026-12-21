import type { Level } from './levels'
import { miningRig } from './rig'

const turn = Math.PI * 2

/** Zone 2's first stage: a sawn asteroid being worked by a mining crew, its gear scattered around the claim. */
export const rigStage: Level = {
  sector: 'SECTOR 06',
  name: 'Mining rig',
  music: '/frantic-string-interplay.mp3',
  landmark: miningRig,
  // From the hopper and the spare drill head out back to the ore chunks and the derrick's crown orb.
  envelope: { x: 570, bottom: -260, top: 385, z: 560 },
  loom: .45,
  planet: 1.4,
  rubble: 2.6,
  start: { at: [900, 0, 0], facing: [-1, 0, 0] },
  range: 1350,
  pace: 1.2,
  par: 300,
  dance: {
    slots: 18,
    heart: [400, 0, 0],
    // A drill bit of bugs lying across the open pocket in front of the rock: two flutes winding round it,
    // tapering to a point, spinning so the threads crawl toward the tip. It bores in and backs out, and its tip swings slowly.
    formation: (slot, time, out) => {
      const flute = slot % 2, along = (slot >> 1) / 8
      const radius = 24 + 86 * along
      const angle = flute * Math.PI + along * 1.5 * turn + time * .9
      const length = -215 + along * 430 + 26 * Math.sin(time * .45)
      const swing = .2 * Math.sin(time * .3)
      const across = radius * Math.cos(angle)
      return out.set(
        400 + across * Math.cos(swing) + length * Math.sin(swing),
        radius * Math.sin(angle) + 10 * Math.sin(time * .6),
        length * Math.cos(swing) - across * Math.sin(swing),
      )
    },
    entries: [
      // In from behind the claim, low past the hopper's side, then straight down the trench between the two halves,
      // out between the clamp jaws, and round in a wide climbing turn onto the bit.
      [[-1100, 240, 400], [-760, 40, 300], [-470, 0, 270], [-300, 0, 90], [-190, 0, 0], [0, 0, 0], [163, 0, 0], [300, 0, 0], [530, -50, 120], [600, 60, -60], [470, 120, -140], [400, 40, -60]],
      // Dropping from high above, once around the derrick's crown orb, back over the gantry, a hairpin under it,
      // and plunging down the cut through the rock, then out under its belly and up into the pocket.
      [[-320, 950, -560], [-60, 500, -290], [148, 380, -137], [28, 370, -17], [-92, 360, -137], [28, 350, -257], [168, 330, -140], [60, 280, -20], [-130, 255, 0], [-250, 190, 0], [-180, 128, 0], [-86, 122, 0], [-15, 50, 0], [0, -100, 0], [0, -230, 0], [200, -270, 40], [420, -150, 50], [430, -30, 20]],
      // Up from deep below the far side: round behind the smelter, under it, between it and the netted ore chunk,
      // under the tug's belly, and up into the pocket.
      [[-700, -500, -1200], [-560, -220, -560], [-520, -110, -380], [-470, -250, -300], [-300, -270, -390], [-90, -200, -500], [80, -40, -460], [250, 60, -420], [360, 70, -420], [470, 75, -400], [560, 120, -260], [450, 60, -150]],
    ],
  },
  // New here: the spitter, which fires a ring of bolts. The weaver, a captor that reels your ship in, first shows here too.
  opening: ['spitter', 'wasp', 'moth', 'spitter', 'wasp', 'moth', 'spitter', 'beetle'],
  wings: [
    ['wasp', 'spitter', 'wasp', 'spitter', 'wasp'],
    ['beetle', 'moth', 'weaver', 'moth', 'spitter', 'beetle'],
    ['spitter', 'wasp', 'hornet', 'spitter', 'wasp', 'moth'],
    ['beetle', 'spitter', 'mantis', 'moth', 'spitter', 'wasp'],
    ['wasp', 'hornet', 'fly', 'spitter', 'moth', 'wasp', 'beetle'],
    ['spitter', 'moth', 'beetle', 'spitter', 'mantis', 'hornet', 'spitter'],
    ['beetle', 'spitter', 'weaver', 'wasp', 'spitter', 'mantis', 'hornet', 'spitter'],
  ],
}
