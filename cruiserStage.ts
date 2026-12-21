import type { Level } from './levels'
import { wreckedCruiser } from './cruiser'

/** Zone 2's third stage: a cruiser torn in two, its pieces drifting through the belt where it died. */
export const cruiserStage: Level = {
  sector: 'SECTOR 08',
  name: 'Wrecked cruiser',
  music: '/skittering-strings.mp3',
  landmark: wreckedCruiser,
  // From the bent turret out to the drifting nacelle, and from the lifeboats up to the bow's raised tip.
  envelope: { x: 430, bottom: -320, top: 220, z: 715 },
  loom: .45,
  planet: 2.4,
  rubble: 2.8,
  start: { at: [900, 0, 0], facing: [-1, 0, 0] },
  range: 1350,
  pace: 1.2,
  par: 320,
  dance: {
    slots: 18,
    heart: [395, 0, 0],
    // Three gun decks of six, stacked in the open space beside the wreck where its broadside used to face.
    // The decks slide past each other, the middle one against the other two, and swell apart and back together.
    // A broadside ripples down each deck in turn: each bug lurches toward you and settles, one after the next.
    // The whole battery rolls slowly, like a ship listing.
    formation: (slot, time, out) => {
      const deck = slot % 3, place = Math.floor(slot / 3)
      const kick = Math.max(0, Math.sin(time * 1.7 - place * .75 - deck * 2.1)) ** 4
      const height = (deck - 1) * (100 + 16 * Math.sin(time * .5))
      const along = (place - 2.5) * 66 + (deck === 1 ? -1 : 1) * 55 * Math.sin(time * .4)
      const list = .25 * Math.sin(time * .23)
      return out.set(
        405 + 8 * Math.sin(time * .7 + deck) - 42 * kick,
        height * Math.cos(list) + along * Math.sin(list),
        along * Math.cos(list) - height * Math.sin(list),
      )
    },
    entries: [
      // In from the far side, through the forward blast hole, round between the holes, back out through the aft one,
      // then a long dive under the keel and up into the pocket.
      [[-1050, 140, 80], [-560, 40, 40], [-250, 0, 12], [-120, 0, 12], [0, 0, 12], [120, 0, 12], [185, 0, 50], [195, 0, 140], [120, 0, 176], [0, 0, 176], [-120, 0, 176], [-225, -40, 200], [-250, -140, 120], [-110, -175, 20], [110, -170, -40], [280, -110, -60], [380, -40, -30]],
      // From far beyond the bow, under the armour slab and inside it, across the torn gap between the halves,
      // up over the gutted stern past the bridge, and down the near side into the pocket.
      [[750, -300, -1250], [520, -140, -760], [240, -70, -455], [150, -10, -250], [70, 0, -165], [-80, 0, -160], [-200, 40, -140], [-190, 160, -40], [-40, 175, 40], [130, 150, 100], [300, 80, 120], [390, 30, 60]],
      // In over the stern, wide round the drifting nacelle and under it, back past the dead engines, out round the bent turret,
      // down the whole far flank of the hull, under the bow and past the antenna mast, over the lifeboats and home.
      [[1100, 150, 1200], [620, -50, 820], [420, -260, 540], [260, -220, 400], [90, -120, 400], [-90, -20, 400], [-250, 60, 330], [-210, 90, 160], [-200, 40, -20], [-230, -40, -180], [-280, -150, -330], [-130, -210, -380], [60, -200, -300], [220, -160, -200], [360, -70, -90]],
    ],
  },
  // New here: the widow, a spider that hangs far back and slashes a thread of bolts across where you are.
  opening: ['spitter', 'widow', 'wasp', 'spitter', 'moth', 'widow', 'spitter', 'wasp'],
  wings: [
    ['wasp', 'spitter', 'widow', 'wasp', 'spitter'],
    ['spitter', 'moth', 'weaver', 'widow', 'moth', 'wasp'],
    ['hornet', 'spitter', 'weaver', 'wasp', 'widow', 'spitter'],
    ['widow', 'spitter', 'mantis', 'hornet', 'beetle', 'widow', 'wasp'],
    ['spitter', 'moth', 'fly', 'jumper', 'hornet', 'spitter', 'widow'],
    ['widow', 'hornet', 'spitter', 'jumper', 'moth', 'mantis', 'spitter', 'wasp'],
    ['spitter', 'widow', 'weaver', 'hornet', 'fly', 'spitter', 'widow', 'moth'],
  ],
}
