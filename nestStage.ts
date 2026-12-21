import { Vector3 } from 'three'
import type { Level } from './levels'
import { nest } from './nest'

const turn = Math.PI * 2
const scratch = new Vector3()
/** How hard a figure swells on each beat: it kicks just after the beat and fades before the next. */
const pulse = (beat: number) => {
  const into = beat - Math.floor(beat)
  return Math.min(1, into * 6) * Math.exp(-3 * into)
}
/** Eases 0 to 1 with no jolt at either end. */
const ease = (x: number) => x * x * (3 - 2 * x)
/** A point `radius` out from the X axis at `angle`, the way the nest measures its rings: 0 is straight up. */
const around = (out: Vector3, x: number, radius: number, angle: number) =>
  out.set(x, radius * Math.cos(angle), radius * Math.sin(angle))

/** The eight legs, four a side, as angles out from straight up. */
const hips = [.52, 1.15, 1.88, 2.55]

/**
 * The figures the matriarch's spiderlings dance, each placing 24 slots in the landmark's space (+X out of the nest
 * toward you). All of them hang in the clear water in front of her, inside the ring of orb pylons, and all move to the beat.
 * Every motion repeats within 96 beats, so the whole cycle of six plays the same way each time round.
 */
const figures: ((slot: number, beat: number, out: Vector3) => Vector3)[] = [
  // An orb web hung in front of her: eight spokes and three rings, bellied toward you,
  // a ripple running out along the spokes on every beat as if something struck it.
  (slot, beat, out) => {
    const spoke = slot % 8, ring = slot >> 3
    const radius = 112 + ring * 86 + 20 * pulse(beat - ring * .22)
    return around(out, 236 - ring * 34 + 10 * pulse(beat - ring * .22), radius, spoke * turn / 8 + beat * turn / 48)
  },
  // Her eight legs reaching out toward you, three bugs to a leg from hip to knee to foot, arched over.
  // They walk: alternate legs swing up together every two beats, and each foot stamps on the beat.
  (slot, beat, out) => {
    const leg = slot % 8, joint = slot >> 3
    const side = leg < 4 ? 1 : -1, pair = leg % 4
    const gait = (beat / 4 + ((pair + (side > 0 ? 0 : 1)) % 2) / 2) % 1
    // Swinging forward through the air for the first half, then pushing back along the ground.
    const swing = gait < .5 ? 1 - 2 * ease(gait * 2) : 2 * ease(gait * 2 - 1) - 1
    const lift = gait < .5 ? Math.sin(gait * 2 * Math.PI) : 0
    const reach = [.3, .7, 1][joint]
    const angle = side * (hips[pair] + .14 * swing * reach) + beat * turn / 96
    const x = [150, 272, 168][joint] + [0, 30, 48][joint] * lift - (joint === 2 ? 16 * pulse(beat) : 0)
    return around(out, x, [118, 212, 300][joint], angle)
  },
  // A curtain of six silk threads hanging across her, four bugs on each, sliding up and down out of step
  // so a long wave rolls across it, every thread plucked taut on the beat.
  (slot, beat, out) => {
    const line = slot % 6, bead = slot / 6 | 0
    const z = (line - 2.5) * 92
    const sway = Math.min(185, Math.sqrt(312 * 312 - z * z) - 106)
    const middle = sway * Math.sin(beat * turn / 16 + line * turn / 6)
    const spacing = 64 + 9 * pulse(beat - line * .12)
    return out.set(232 + 34 * Math.sin(beat * turn / 32 + line * .9), middle + (bead - 1.5) * spacing, z)
  },
  // A funnel of four rings narrowing toward you, each ring turning faster than the one behind it,
  // so its spiral lines wind up; a gulp runs down its throat toward you on every beat.
  (slot, beat, out) => {
    const ring = slot % 4, place = slot >> 2
    const radius = (285 - ring * 70) * (1 + .09 * pulse(beat - ring * .2))
    const angle = place * turn / 6 + ring * turn / 12 + beat * turn / 96 * [3, 4, 6, 8][ring]
    return around(out, 125 + ring * 92, radius, angle)
  },
  // A cocoon: one long strand wound round and round an egg shape lying toward you. It spins so the
  // winding seems to crawl along it, and on every beat it twitches, as if something inside kicked.
  (slot, beat, out) => {
    const along = -1 + (slot + .5) / 12
    const kick = pulse(beat)
    const radius = (35 + 135 * Math.sqrt(1 - along * along)) * (1 + .1 * kick)
    const bend = 22 * Math.sin(along * Math.PI + beat * turn / 8)
    around(out, 250 + 150 * along * (1 - .05 * kick), radius, slot * .916 + beat * turn / 24)
    return out.setY(out.y + bend)
  },
  // The widow's hourglass: two triangles tip to tip, the bugs trickling round each one
  // a place every two beats like falling sand, the top one way and the bottom the other, as it slowly turns over.
  (slot, beat, out) => {
    const lower = slot % 2, place = slot >> 1
    const tick = Math.floor(beat / 2) + ease(beat / 2 % 1)
    const step = ((place + (lower ? -tick : tick)) % 12 + 12) % 12
    const edge = step / 4 | 0, part = step % 4 / 4
    const corners = [[262, -146], [262, 146], [45, 0]]
    const from = corners[edge], to = corners[(edge + 1) % 3]
    const swell = 1 + .06 * pulse(beat)
    const up = (from[0] + (to[0] - from[0]) * part) * (lower ? -1 : 1) * swell
    const across = (from[1] + (to[1] - from[1]) * part) * swell
    const spin = beat * turn / 96
    return out.set(214, up * Math.cos(spin) - across * Math.sin(spin), up * Math.sin(spin) + across * Math.cos(spin))
  },
]

/** Where slot `slot` sits in figure `figure`, before any melting. */
const place = (figure: number, slot: number, beat: number, out: Vector3) =>
  figures[(figure % figures.length + figures.length) % figures.length](slot, beat, out)

/**
 * Which place in its phrase's figure each slot takes. A melt slides every bug in a straight line from its place in
 * one figure to its place in the next, so each new figure hands out its places to whoever is nearest, which keeps
 * the lines short and keeps them from tangling. Worked out a phrase at a time, the first time each phrase is danced.
 */
const casting: number[][] = [Array.from({ length: 24 }, (_, slot) => slot)]
const from = new Vector3(), to = new Vector3()
function cast(phrase: number) {
  while (casting.length <= phrase) {
    const before = casting.length - 1, previous = casting[before]
    // How far apart the old and new places are through the melt, summed over a few moments of it.
    const cost = previous.map(seat => Array.from({ length: 24 }, (_, next) => {
      let total = 0
      for (const beat of [11, 13, 15, 16]) {
        place(before, seat, before * 16 + beat, from)
        total += from.distanceToSquared(place(before + 1, next, before * 16 + beat, to))
      }
      return total
    }))
    // Start with the order the slots already have, then trade places between any two slots while that brings them nearer.
    const chosen = Array.from({ length: 24 }, (_, slot) => slot)
    for (let improved = true; improved;) {
      improved = false
      for (let a = 0; a < 24; a++) for (let b = a + 1; b < 24; b++) {
        if (cost[a][chosen[b]] + cost[b][chosen[a]] < cost[a][chosen[a]] + cost[b][chosen[b]] - 1e-6) {
          [chosen[a], chosen[b]] = [chosen[b], chosen[a]]
          improved = true
        }
      }
    }
    casting.push(chosen)
  }
  return casting[Math.max(0, phrase)]
}

/** Zone 2's boss: the matriarch at the heart of her nest, her brood dancing in front of her to the music. */
export const nestStage: Level = {
  sector: 'SECTOR 10',
  name: 'The nest',
  music: '/grim-triumphant-cadence.mp3',
  tempo: { bpm: 137.108, first: .287 },
  landmark: nest,
  // From the brood chamber behind the web out to the forward stones, and the whole cup of stones around.
  envelope: { x: 560, bottom: -780, top: 780, z: 790 },
  loom: .45,
  planet: 1.4,
  rubble: 3,
  // You start in open water off the mouth of the cup, looking in at her.
  start: { at: [950, 0, 0], facing: [-1, 0, 0] },
  range: 1250,
  haze: .0006,
  par: 320,
  // She hovers at the heart of the cup, in front of her web.
  boss: { kind: 'matriarch', anchor: [0, 0, 0] },
  // Her and nineteen spiderlings from the waves. The dance has 24 places, so the rest are left for what hatches from her egg sacs.
  crowd: 20,
  opening: ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
  dance: {
    slots: 24,
    heart: [230, 0, 0],
    // A new figure every sixteen beats of the music, melting into the next over the last five, every one swelling on the beat.
    formation: (slot, time, out, beat) => {
      const phrase = Math.floor(beat / 16), within = beat / 16 - phrase
      place(phrase, cast(phrase)[slot], beat, out)
      const melt = Math.min(1, Math.max(0, (within - 11 / 16) / (5 / 16)))
      return melt > 0 ? out.lerp(place(phrase + 1, cast(phrase + 1)[slot], beat, scratch), ease(melt)) : out
    },
    entries: [
      // In from open water, close past the upper orb pylon, then spiralling down round the inside of the cup and up into the dance.
      [[920, 400, 440], [620, 330, 240], [330, 300, 80], [210, 130, -290], [110, -230, -250], [60, -330, 110], [80, 0, 340], [150, 290, 120], [220, 160, -150]],
      // Out of the brood chamber behind her, past the egg mass, round the rim of the great web and forward into the dance.
      [[-640, 0, 0], [-560, -150, 50], [-470, -300, 30], [-300, -400, 0], [-150, -480, -40], [0, -400, -160], [120, -220, -270], [210, 60, -250]],
    ],
  },
  // Wave after wave of her brood, for as long as she lives.
  wings: [
    ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
    ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
    ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
    ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
  ],
}
