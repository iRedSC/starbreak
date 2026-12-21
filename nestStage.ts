import { Vector3 } from 'three'
import type { Level } from './levels'
import { legCount, legPose, newPose, segments, state, type Pose } from './limbs'
import { nest } from './nest'

const turn = Math.PI * 2
/** How hard the brood swells on each beat: it kicks just after the beat and fades before the next. */
const pulse = (beat: number) => {
  const into = beat - Math.floor(beat)
  return Math.min(1, into * 6) * Math.exp(-3 * into)
}

/** Spiderlings to a leg: one at each of these shares of the way out along it, from the knee out, where neighbouring legs are far apart. */
const beads = [.4, .58, .76]
/** Where spiderlings from a lost leg ride on the leg that takes them in: between its own riders. */
const guests = [.49, .67, .31]
/** How far a spiderling rides off the side of its leg, beyond the leg's own girth: clear of the leg wherever it swings in its sheet. */
const riding = 64
/** How far a spiderling's place spirals round its leg either side of straight off the sheet: it never turns into the leg's path. */
const twist = 26 * Math.PI / 180

/** The eight legs as they stand at one beat, worked out once for all 24 places. */
const legs = Array.from({ length: legCount }, newPose)
let posedAt = NaN
function poseAll(beat: number) {
  if (beat === posedAt) return
  for (let leg = 0; leg < legCount; leg++) legPose(leg, beat, legs[leg])
  posedAt = beat
}

const along = new Vector3(), side = new Vector3(), across = new Vector3(), axis = new Vector3(1, 0, 0)
/**
 * A point `share` of the way out along the standing part of `pose` (as far as `left` segments reach), set off to
 * one side of the leg's sheet by its girth and `riding`, spiralled round it by `spin`.
 */
function ride(pose: Pose, left: number, share: number, sign: number, spin: number, swell: number, out: Vector3) {
  const chain = [pose.hip, pose.knee, pose.ankle, pose.tip]
  const length = segments.slice(0, left).reduce((total, { length }) => total + length, 0)
  let distance = share * length, part = 0
  while (part < left - 1 && distance > segments[part].length) distance -= segments[part++].length
  along.subVectors(chain[part + 1], chain[part]).normalize()
  out.copy(chain[part]).addScaledVector(along, distance)
  // Straight off the leg's sheet, which stands square to the face through the whole leg: found from where the
  // leg reaches across the face, turned to the same hand as the hip's own side so it never flips.
  const reachY = pose.knee.y + pose.ankle.y + pose.tip.y - 3 * pose.hip.y, reachZ = pose.knee.z + pose.ankle.z + pose.tip.z - 3 * pose.hip.z
  side.set(0, -reachZ, reachY)
  if (side.y * -pose.hip.z + side.z * pose.hip.y < 0) side.negate()
  side.normalize().multiplyScalar(sign)
  across.crossVectors(along, side).normalize()
  const offset = segments[part].girth + riding + swell
  return out.addScaledVector(side, offset * Math.cos(spin)).addScaledVector(across, offset * Math.sin(spin))
}

/**
 * Where spiderling `slot` rides at `beat`: three to a leg, beads strung down its side, turning with the ring.
 * They spiral a little round their leg on a two-bar cycle and swell out on every beat. A leg that has lost
 * segments keeps its riders on what is left; one gone at the hip hands them to the nearest legs still standing,
 * and with every leg gone they swarm in a ring in front of her.
 */
function brood(slot: number, beat: number, out: Vector3) {
  poseAll(beat)
  const owner = slot % legCount, place = Math.floor(slot / legCount)
  // The nearest leg still standing, alternating sides outward from its own.
  let host = -1, away = 0
  for (let step = 0; step < legCount && host < 0; step++) {
    const leg = (owner + (step % 2 ? 1 : -1) * Math.ceil(step / 2) + legCount) % legCount
    if (state.attached[leg] > 0) { host = leg; away = step }
  }
  // Only a whole leg next door takes riders in; the rest swarm in a ring in front of her, turning with the ring.
  if (host < 0 || (host !== owner && (away > 1 || state.attached[host] < 3))) {
    const angle = slot * turn / 24 + beat * turn / 64
    const radius = 140 + 14 * pulse(beat)
    return out.set(290 + 50 * (slot % 3), radius * Math.cos(angle), radius * Math.sin(angle))
  }
  const left = state.attached[host], guest = host !== owner
  // A guest rides in the gaps between its host's own riders, on the side it came from, a little further along the
  // further it came, so guests from different legs never share a place.
  const share = guest ? guests[place] + .04 * (away - 1) : beads[place]
  const sign = guest ? ((owner - host + legCount) % legCount < legCount / 2 ? 1 : -1) : place % 2 ? -1 : 1
  const spin = twist * Math.sin(beat * turn / 8 + slot * 1.7)
  return ride(legs[host], left, share, sign, spin, 10 * pulse(beat - place * .12), out)
}

/** The 24 places at one beat, laid out together so they can make room for each other. */
const places = Array.from({ length: 24 }, () => new Vector3())
let placedAt = NaN
/** How close two spiderlings may sit. */
const apart = 28
const between = new Vector3()
function layout(beat: number) {
  if (beat === placedAt) return places
  places.forEach((place, slot) => brood(slot, beat, place))
  // A few rounds of making room: out of the legs, then apart from each other, ending out of the legs.
  for (let round = 0; round < 4; round++) {
    places.forEach(clear)
    for (let a = 0; a < 24; a++) for (let b = a + 1; b < 24; b++) {
      const gap = between.subVectors(places[b], places[a]).length()
      if (gap >= apart) continue
      if (gap < 1e-6) between.set(0, 1, 0)
      between.normalize().multiplyScalar((apart - gap) / 2 + .5)
      places[a].sub(between)
      places[b].add(between)
    }
  }
  // A place in the crook of a knee can be pushed from one segment into the other, so the last clearing goes round a few times.
  for (let round = 0; round < 10; round++) places.forEach(clear)
  placedAt = beat
  return places
}

const toward = new Vector3(), segment = new Vector3()
/** How close a spiderling may come to a leg: its girth and this much more. */
const room = 46
/** Moves a place just far enough out of any standing leg it is too close to. */
function clear(out: Vector3) {
  for (let leg = 0; leg < legCount; leg++) {
    const pose = legs[leg], chain = [pose.hip, pose.knee, pose.ankle, pose.tip]
    for (let part = 0; part < state.attached[leg]; part++) {
      segment.subVectors(chain[part + 1], chain[part])
      const share = Math.min(1, Math.max(0, toward.subVectors(out, chain[part]).dot(segment) / segment.lengthSq()))
      toward.addScaledVector(segment, -share)
      const short = segments[part].girth + room - toward.length()
      if (short > 0) out.addScaledVector(toward.normalize(), short)
    }
  }
  return out
}

/** Zone 2's boss: the clockwork matriarch sunk in her cavern wall, her legs turning round her like a wheel, her brood riding them. */
export const nestStage: Level = {
  sector: 'SECTOR 10',
  name: 'The nest',
  music: '/arachnid-ostinato.mp3',
  tempo: { bpm: 147.01, first: .287 },
  landmark: nest,
  // The sealed cavern: the quarried rock behind her, the chamber hugging her legs' reach, the gate at its front.
  envelope: { x: 1000, bottom: -1300, top: 1300, z: 1300 },
  loom: .45,
  // The planet fills the sky and the ring's ice streams past: seen through the gate.
  inRing: true,
  // Nothing outside shows but through the gate.
  rubble: 1,
  // You start just inside the shut gate, looking down the chamber at her.
  start: { at: [860, 0, 0], facing: [-1, 0, 0] },
  // The walls keep you in; this only has to sit outside them.
  range: 1400,
  haze: .00045,
  // The ship flies a little faster here than in zone 1.
  pace: 1.2,
  par: 320,
  // She sits in her socket in the middle of the back wall.
  boss: { kind: 'matriarch', anchor: [0, 0, 0] },
  // Her and nineteen spiderlings from the waves. The dance has 24 places, so the rest are left for what hatches from her egg sacs.
  crowd: 20,
  opening: ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
  dance: {
    slots: 24,
    heart: [260, 0, 0],
    formation: (slot, _time, out, beat) => out.copy(layout(beat)[slot]),
    // Each wave pours out of one of the six pipe mouths in the back wall, straight out along +X, then curls
    // round toward the hips to climb onto the legs.
    entries: [0, 1, 3, 4, 5, 7].map(index => {
      const angle = index * turn / 8, curl = angle + .35
      const at = (x: number, radius: number, angle: number): [number, number, number] =>
        [x, Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle))]
      return [at(16, 430, angle), at(110, 430, angle), at(210, 420, angle + .12), at(290, 380, curl), at(330, 330, curl + .2)]
    }),
  },
  // Wave after wave of her brood, for as long as she lives.
  wings: [
    ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
    ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
    ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
    ['spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling', 'spiderling'],
  ],
}
