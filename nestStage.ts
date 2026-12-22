import type { Point } from './choreography'
import type { Level } from './levels'
import { nest } from './nest'

const turn = Math.PI * 2
const slots = 12

/** Zone 2's boss: the matriarch, a factory that cannot stop, in the mouth of her cave, out in the open inside the planet's ring. */
export const nestStage: Level = {
  sector: 'SECTOR 10',
  name: 'The nest',
  music: '/arachnid-ostinato.mp3',
  tempo: { bpm: 147.01, first: .287 },
  landmark: nest,
  // The asteroid runs back from the cave; her legs reach out about as far in front of it.
  envelope: { x: 1000, bottom: -760, top: 760, z: 760 },
  loom: .45,
  // The planet fills the sky and the ring's ice streams past.
  inRing: true,
  rubble: 1,
  // You arrive out in front of the cave, just past the reach of her legs, looking straight in.
  start: { at: [940, 0, 0], facing: [-1, 0, 0] },
  // Little further than her legs can reach: there is nowhere to sit and shoot her in peace.
  range: 1000,
  haze: .00045,
  // The ship flies a little faster here than in zone 1.
  pace: 1.2,
  par: 150,
  // Wedged in the cave's mouth.
  boss: { kind: 'matriarch', anchor: [0, 0, 0] },
  // Her and ten spiderlings: few enough to know each one.
  crowd: 11,
  opening: ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
  dance: {
    slots,
    heart: [520, 0, 0],
    // Two slow wheels turning together, one inside the other, each rolling gently toward you and away as it goes
    // round. Everything is a long sine, so each spider follows one unbroken curve.
    formation: (slot, _time, out, beat) => {
      const outer = slot % 2, place = slot >> 1
      const angle = place * turn / 6 + outer * turn / 12 + beat * turn / 54
      const radius = (outer ? 330 : 200) + 24 * Math.sin(beat * turn / 36 + place)
      return out.set(520 + 80 * Math.sin(angle * 2 + outer * 1.5 + beat * turn / 72), radius * Math.cos(angle), radius * Math.sin(angle))
    },
    hidden: true,
    // Each one is made inside her, comes out between her shutters, and swings wide into the wheels.
    entries: [0, 3, 1, 4, 2, 5].map(way => {
      const angle = (way + .5) * turn / 6
      const at = (x: number, radius: number, lead: number): Point => [x, Math.round(radius * Math.cos(angle + lead)) - (x < 260 ? 26 : 0), Math.round(radius * Math.sin(angle + lead))]
      return [at(40, 0, 0), at(130, 0, 0), at(260, 12, 0), at(390, 90, .1), at(500, 210, .35), at(520, 320, .8)]
    }),
  },
  // She cannot stop making them.
  wings: [
    ['spiderling', 'spiderling', 'spiderling'],
    ['spiderling', 'spiderling', 'spiderling', 'spiderling'],
  ],
}
