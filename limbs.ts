import { Vector3 } from 'three'

/**
 * The clockwork spider's eight legs: where every joint is at every beat of the music.
 * Everything here is plain geometry in the landmark's space (+X out of the rock face toward you, +Y up).
 * Nothing here knows about meshes, damage or the player: the fight draws and breaks the legs from this,
 * and her spiderlings' dance is laid out from it, so legs and spiders move as one.
 *
 * The legs never stop. Her hips ride a ring that turns about her axis like a great wheel (`ringTurn`), so the
 * legs come round the chamber like spokes, steady through each four-bar phrase, easing to a new speed or turning
 * back over the bar before a phrase line, faster in the loud stretches of the song. Each spoke has its own shape,
 * changing slowly as the wheel turns: the even legs hunt, holding their line on your depth and your distance from
 * her axis (`state.aim`, fed by `followAim`), so each one that comes round passes through where you were a
 * moment ago; the odd legs roam the chamber on slow paths of their own, low along the back wall to out in front of
 * the gate, swinging in loops that change with the song's figures (`song`): a wave running round the ring, pairs
 * closing like shears, all eight closing like a hand. A ship that sits still is struck within a bar or two of a
 * hunter coming round; one that keeps moving slips between the spokes.
 */

export const legCount = 8
/** Her body sits in its socket here, and every hip is on a ring around it. */
export const hipRing = { x: 40, radius: 190 }
/** A leg from the body outward. `girth` is the radius of the solid part. */
export const segments = [
  { name: 'thigh', length: 320, girth: 30 },
  { name: 'shin', length: 300, girth: 22 },
  { name: 'foot', length: 240, girth: 14 },
] as const
/** The joints you shoot, from the body outward, and how big each is. */
export const joints = [
  { name: 'hip', radius: 44 },
  { name: 'knee', radius: 36 },
  { name: 'ankle', radius: 28 },
] as const
/** How far a whole leg can reach from the middle of her body. */
export const reach = hipRing.radius + segments.reduce((sum, { length }) => sum + length, 0)

/** One leg at one moment: its three joints and the tip of its foot. */
export type Pose = { hip: Vector3, knee: Vector3, ankle: Vector3, tip: Vector3 }
export const newPose = (): Pose => ({ hip: new Vector3(), knee: new Vector3(), ankle: new Vector3(), tip: new Vector3() })

/**
 * What the fight tells the dance. `attached[leg]` is how many segments that leg still has, from 3 (whole)
 * down to 0 (gone at the hip). `act` rises as the fight goes on and the dance gets wilder. `aim` is where
 * she strikes, in landmark space: set it through `followAim`, which eases it so it cannot be twitched; null,
 * she hunts a point that wanders the cavern on its own. Change the act on a phrase line (see `settles`): there
 * every act dances the same and the act's extra swings and wheel surge fade in after it; changed mid-phrase, the
 * legs jolt. A leg down to its thigh alone jabs that thigh straight along its line, a small jolt when the knee goes.
 */
export const state = {
  attached: Array.from({ length: legCount }, () => 3),
  act: 0 as 0 | 1 | 2,
  aim: null as Vector3 | null,
}
export function resetLimbs() {
  state.attached.fill(3)
  state.act = 0
  state.aim = null
}

/** How fast her aim can follow you, in units a second: well under your cruise, so a ship that keeps moving stays ahead. */
const aimSpeed = 90
/** How long her aim takes to settle on where you are, in seconds. */
const aimLag = .5
/**
 * Moves her aim toward `player` (landmark space) over `seconds`, eased and capped in speed, so legs swing through
 * where you were a moment ago. Call every frame; pass null to let her dance her own pattern again.
 */
export function followAim(player: Vector3 | null, seconds: number) {
  if (!player) { state.aim = null; return }
  if (!state.aim) { state.aim = player.clone(); return }
  const step = player.clone().sub(state.aim).multiplyScalar(Math.min(1, seconds / aimLag))
  state.aim.add(step.clampLength(0, aimSpeed * seconds))
}

/**
 * Where leg `leg`'s hip socket is at `beat`: riding the turning ring (see `ringTurn`). Without a beat, where it
 * sits with the ring at rest, as at the song's first beat.
 */
export function hipAt(leg: number, beat: number, out: Vector3): Vector3
export function hipAt(leg: number, out: Vector3): Vector3
export function hipAt(leg: number, beatOrOut: number | Vector3, given?: Vector3) {
  const out = typeof beatOrOut === 'number' ? given! : beatOrOut
  return hipOnRing(leg, typeof beatOrOut === 'number' ? ringTurn(beatOrOut) : 0, out)
}
function hipOnRing(leg: number, turn: number, out: Vector3) {
  const angle = home(leg) + turn
  return out.set(hipRing.x, hipRing.radius * Math.cos(angle), hipRing.radius * Math.sin(angle))
}

// ---------------------------------------------------------------------------------------------
// The cavern and the leg's own geometry.

const degree = Math.PI / 180
const turnOf = 2 * Math.PI
const [thighLength, shinLength, footLength] = segments.map(({ length }) => length)
const home = (leg: number) => (leg + .5) * Math.PI / 4
const wrapTurn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t) }
/** Keeps `x` above `low` with a soft knee `soft` wide, so a swing slows into the limit instead of stopping dead. */
const above = (x: number, low: number, soft: number) => low + soft * Math.log1p(Math.exp((x - low) / soft))
const below = (x: number, high: number, soft: number) => -above(-x, -high, soft)

/**
 * How far the cavern's wall stands from her axis at depth x (nest.ts, measured at its narrowest panels).
 * Legs keep 30 inside it; marks keep well inside it.
 */
const wallProfile = [[0, 1086], [40, 1086], [200, 1067], [350, 1031], [500, 949], [600, 890], [700, 771], [780, 677], [850, 510], [900, 270], [940, 270]]
function wallAt(x: number) {
  if (x <= 0) return wallProfile[0][1]
  for (let index = 1; index < wallProfile.length; index++) {
    const [x1, r1] = wallProfile[index]
    if (x <= x1) { const [x0, r0] = wallProfile[index - 1]; return r0 + (r1 - r0) * (x - x0) / (x1 - x0) }
  }
  return 0
}
/** The gate in the front wall: nothing passes x = 920. */
const frontWall = 920

type Angles = { yaw: number, thigh: number, shin: number, foot: number }
/** Keeps an angle in the half turn a leg can point through. */
const tidy = (angle: number) => ((angle + Math.PI / 2) % turnOf + turnOf) % turnOf - Math.PI / 2

/**
 * The pose that puts the ankle at `out` along the face and `up` toward you from the hip, with the foot held at angle
 * `foot`. A leg reaching out over the face bends its knee up toward you; one leaning in over her middle bends it out
 * toward the wall, the way a spider reaches over something; pointing straight at you it is straight, so the knee
 * changes sides without a jump. Callers keep the reach long enough for that (see `shortestAt`).
 */
function aim(out: number, up: number, foot: number, yaw: number): Angles {
  const span = clamp(Math.hypot(out, up), thighLength - shinLength + 1, thighLength + shinLength - 1)
  // The side eases over within a few degrees of straight, where the bend is all but gone, so the knee never hops.
  const toward = Math.atan2(up, out), side = clamp((Math.PI / 2 - toward) / (3 * degree), -1, 1)
  const thigh = toward + side * Math.acos((thighLength ** 2 + span ** 2 - shinLength ** 2) / (2 * thighLength * span))
  const shin = Math.atan2(up - thighLength * Math.sin(thigh), out - thighLength * Math.cos(thigh))
  return { yaw, thigh: tidy(thigh), shin: tidy(shin), foot: tidy(foot) }
}
/**
 * The shortest reach along a line at `angle` the knee allows: over the face it may bend until the thigh points straight
 * at you; leaning in, it bends more the further it leans; straight at you, not at all.
 */
function shortestAt(angle: number) {
  const bend = clamp(angle <= Math.PI / 2 ? Math.PI / 2 - angle : 2 * (angle - Math.PI / 2), 0, 70 * degree)
  const lever = thighLength * Math.cos(bend)
  return lever + Math.sqrt(Math.max(0, lever * lever - (thighLength ** 2 - shinLength ** 2)))
}

const outward = new Vector3()
/** Lays a leg's angles into joints, with the ring turned by `turn`. */
function build(leg: number, angles: Angles, turn: number, out: Pose) {
  hipOnRing(leg, turn, out.hip)
  const heading = home(leg) + turn + angles.yaw
  outward.set(0, Math.cos(heading), Math.sin(heading))
  const joint = (from: Vector3, angle: number, length: number, to: Vector3) =>
    to.set(from.x + length * Math.sin(angle), from.y + outward.y * length * Math.cos(angle), from.z + outward.z * length * Math.cos(angle))
  joint(out.hip, angles.thigh, thighLength, out.knee)
  joint(out.knee, angles.shin, shinLength, out.ankle)
  joint(out.ankle, angles.foot, footLength, out.tip)
  return out
}


// ---------------------------------------------------------------------------------------------
// Marks: how deep and how far from her axis each leg is reaching. The ring carries every leg round; the mark
// sets the shape of its spoke.

/** How far a sheet may turn from straight out along its spoke: neighbours turned toward each other never cross. */
const yawLimit = 20 * degree
/** Where the orbs sit round the ring: a spoke passing over one is raised off the face. */
const orbAngles = [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]

/**
 * Where she strikes when nobody feeds her an aim: a point that wanders the cavern, round and in and out, about as
 * fast as her aim can follow a ship. Its periods divide the loop.
 */
function wander(beat: number, out: Vector3) {
  const angle = beat * turnOf / 144
  const x = 540 + 200 * Math.sin(beat * turnOf / 54)
  const spread = (wallAt(x) - 200) * (.5 + .35 * Math.sin(beat * turnOf / 72))
  return out.set(x, spread * Math.cos(angle), spread * Math.sin(angle))
}
/** Where she is striking at dance beat `beat`: the aim, or her own wandering point. */
const target = (beat: number, out: Vector3) => state.aim ? out.copy(state.aim) : wander(beat, out)

/** Whether leg `leg` hunts: every other leg reaches for your depth and distance out, so each pass of one is a pass at you. */
const hunts = (leg: number) => leg % 2 === 0
/**
 * Leg `leg`'s mark at dance beat `beat`, as depth and distance from her axis. Hunters take yours, kept inside the
 * cavern; near the axis, where they would crowd, the two at right angles to the others stay further out. The others roam the chamber on slow
 * paths of their own, low along the back wall to out in front of the gate, so together the spokes sweep all of it.
 */
function markFor(leg: number, beat: number) {
  let x = 450 + 310 * Math.sin(beat * turnOf / 72 + leg * 1.3)
  let spread = 240 + Math.max(0, wallAt(x) - 420) * (.5 + .5 * Math.sin(beat * turnOf / 72 + leg * 2.1))
  const keen = hunting(leg, beat)
  if (keen > 0) {
    const roamX = x, roamSpread = spread
    target(beat, aimed)
    spread = Math.hypot(aimed.y, aimed.z)
    // Low against the back wall is fair game away from her body.
    const lowest = 240 - 130 * smooth((spread - 260) / 120)
    x = clamp(aimed.x, lowest, 860)
    spread = Math.min(spread, Math.max(40, wallAt(x) - 80))
    // Near the axis the two opposite hunters lance along it from either side at your depth; the two at right angles
    // to them stay further out, so no two feet meet in the middle.
    if (leg % 4 === 2) spread += (260 - spread) * smooth((260 - spread) / 200)
    // On the axis the ankle stops short of your depth, so the lance runs out along the axis through you.
    else x = Math.max(Math.min(x, 300), x - 120 * smooth((120 - spread) / 100))
    x = roamX + (x - roamX) * keen
    spread = roamSpread + (spread - roamSpread) * keen
  }
  return { x, spread }
}
/**
 * How keenly leg `leg` hunts at dance beat `beat`, 0 to 1: hunters ease in over the song's first three bars, so the
 * start is safe for a moment, and ease off over the silent last two, so the loop closes without a jump.
 */
function hunting(leg: number, beat: number) {
  return hunts(leg) ? smooth((beat - 1) / 11) * smooth((loopBeats - beat) / 8) : 0
}
const aimed = new Vector3()

// ---------------------------------------------------------------------------------------------
// The song: one figure per four bars, chosen for what that stretch of the track does.

/** Beats in a phrase: four bars of the song. */
const phraseBeats = 16
/** The dance loops on 432 beats, 27 phrases; every swing's period divides it, so the loop has no seam. */
const loopBeats = 432
/** The recording is a little longer than its 27 phrases; the fade's last bars are danced a little slower to fit. */
const songBeats = (177.13 - .287) * 147.01 / 60
type Figure = 'wake' | 'wave' | 'stabs' | 'scissors' | 'sweep' | 'drum' | 'slam' | 'hand'
/**
 * Phrase by phrase through arachnid-ostinato.mp3 (147 beats a minute), measured from the recording, with how
 * loud that stretch is: quiet ones swing tighter and lower, loud ones wider and further out.
 */
const song: readonly (readonly [Figure, number])[] = [
  ['wake', .45], // bars 0-3: the intro
  ['wave', .65], // bars 4-7: the ostinato comes in
  ['stabs', .7], // bars 8-11
  ['stabs', .9], // bars 12-15: the drive lands, heavy accents
  ['scissors', .9], // bars 16-19: the strongest accents of the opening
  ['sweep', .8], // bars 20-23
  ['drum', .7], // bars 24-27: the softer stretch
  ['slam', .8], // bars 28-31: a fill at the end
  ['stabs', .9], // bars 32-35: accents again
  ['scissors', .75], // bars 36-39
  ['drum', .75], // bars 40-43: a lull
  ['slam', .85], // bars 44-47: rising into the big section
  ['hand', 1], // bars 48-51: the big section, low end at its heaviest
  ['stabs', 1], // bars 52-55
  ['sweep', 1], // bars 56-59
  ['scissors', .9], // bars 60-63: the big section closes
  ['drum', .75], // bars 64-67: the break
  ['slam', 1], // bars 68-71: hard accents climbing back in
  ['wave', .75], // bars 72-75: a sparse dip
  ['stabs', 1], // bars 76-79: loud again
  ['sweep', 1], // bars 80-83
  ['scissors', 1], // bars 84-87
  ['hand', .95], // bars 88-91: a stop at bar 90
  ['drum', .95], // bars 92-95: the drum build, the most accents in the track
  ['stabs', 1], // bars 96-99: the climax
  ['sweep', 1], // bars 100-103
  ['hand', .7], // bars 104-107: the last loud bars, then the fade into the loop
]

/**
 * How the ring turns through each phrase, as a share of its top speed: + one way, - the other. It turns back on a
 * phrase line with the music (the big accents at bars 16, 56, 68, 84), always winding down over the bar before.
 * The last phrase's turn is worked out so the ring is back where it started when the song loops.
 */
const spins = [.4, .7, .8, 1, -.9, -1, -.6, .8, 1, -.9, -.6, .9, 1, 1, -1, 1, .6, -1, -.6, 1, 1, -1, -1, .8, 1, -1]
/** The ring's top speed, in radians a beat: 0.3 radians a second, a spoke passing any spot every bar and a half. */
const topSpin = .3 / (147.01 / 60)
/** How much faster the ring surges through the middle of each phrase in each act, in radians gained by mid-phrase. */
const surge = [0, .06, .12] as const
const turns: number[] = [], starts: number[] = []
function spinOf(phrase: number) {
  if (!turns.length) {
    const sum = spins.reduce((total, spin) => total + spin, 0)
    // Whole turns over the loop: the last phrase spins whatever closes the circle, nearest an easing-off 0.6.
    const perUnit = phraseBeats * topSpin, whole = Math.round((sum + .6) * perUnit / turnOf)
    turns.push(...spins, whole * turnOf / perUnit - sum)
    let at = 0
    for (let index = 0; index <= turns.length; index++) {
      starts.push(at)
      const here = turns[index % turns.length], next = turns[(index + 1) % turns.length]
      at += (phraseBeats * here + 2 * (next - here)) * topSpin
    }
  }
  return turns[((phrase % turns.length) + turns.length) % turns.length]
}
/**
 * How far the ring has turned about +X at `beat`, in radians: steady through each phrase, easing to the next
 * phrase's speed over its last bar, with a little surge on every beat and, in later acts, through mid-phrase.
 */
export function ringTurn(beat: number) {
  const time = danceBeat(beat), phrase = Math.min(Math.floor(time / phraseBeats), song.length), within = time - phrase * phraseBeats
  const here = spinOf(phrase), next = spinOf(phrase + 1), change = next - here
  const settle = Math.max(0, within - 12) / 4
  let turned = starts[phrase] + topSpin * (here * within + change * 4 * (settle ** 3 - settle ** 4 / 2))
  const speed = here + change * smooth(settle)
  turned += topSpin * speed * .1 * Math.sin(time * turnOf) / turnOf
  turned += Math.sign(here) * surge[state.act] * (1 - Math.cos(within * turnOf / phraseBeats)) / 2
  return turned
}

/** The dance's own clock: the song's beat, with the fade's last bars eased so the loop closes. */
function danceBeat(beat: number) {
  const time = clamp(beat, 0, songBeats)
  const fade = loopBeats - 8
  return time <= fade ? time : fade + (time - fade) * 8 / (songBeats - fade)
}
/** The beat bent so every swing surges on the beat and eases between: never stopping, always on the pulse. */
const pulsed = (beat: number) => beat + .04 * Math.sin(beat * turnOf)

/**
 * How one leg swings in one figure, in the dance's degrees: `lift` turns the leg up (toward you) or down in its
 * sheet from the line to its mark, `turn` turns the sheet, `pull` draws it back from the mark (0 reaching right
 * through it, 1 drawn in by half), `curl` bends the foot.
 */
type Swing = { lift: number, turn: number, pull: number, curl: number }
/** A full cycle of `period` beats; `offset` in turns. Every period divides the loop. */
const cycle = (beat: number, period: number, offset = 0) => (beat / period + offset) * turnOf

/**
 * One loop through the mark: the leg passes through it at the start of each cycle, then rises (or falls, with
 * `sense` -1) and draws back, comes round and reaches through it again. Rising and reaching take turns, so the
 * leg never stops anywhere on the loop. `lift` is in degrees, `depth` how far it draws back at the far side.
 */
function loop(phase: number, lift: number, depth: number, sense = 1): Swing {
  return { lift: sense * lift * Math.sin(phase), turn: 0, pull: depth * (1 - Math.cos(phase)) / 2, curl: 0 }
}

/** The figures, each a set of loops for every leg, the cycles timed on the bars. */
const figures: Record<Figure, (leg: number, beat: number) => Swing> = {
  // She wakes: small slow loops, half drawn in, rippling round the ring.
  wake: (leg, beat) => {
    const swing = loop(cycle(beat, 16, leg / 8), 10, .7)
    return { ...swing, pull: swing.pull + .25 }
  },
  // A wave running round the eight: each leg comes through you an eighth of a cycle after its neighbour.
  wave: (leg, beat) => {
    const phase = cycle(beat, 16, leg / 8)
    return { ...loop(phase, 14, .8), turn: 5 * Math.sin(cycle(beat, 32, leg / 8)), curl: -6 * Math.sin(phase) }
  },
  // Stabs: alternate legs drive right through you and draw back, a bar each way, others a bar behind.
  stabs: (leg, beat) => {
    const phase = cycle(beat, 8, leg % 2 / 2)
    return { ...loop(phase, 5, .6, leg % 4 < 2 ? 1 : -1), turn: 4 * Math.sin(cycle(beat, 16, leg / 8)), curl: 5 * Math.sin(phase) }
  },
  // Pairs close and open like the blades of shears: each pair's sheets turn toward each other through you.
  scissors: (leg, beat) => {
    const phase = cycle(beat, 16), side = leg % 2 ? -1 : 1
    return { ...loop(phase, 11, .7, side), turn: 10 * side * Math.sin(phase) }
  },
  // All eight swing together like a turnstile, round and through you, a loop every four bars.
  sweep: (leg, beat) => {
    const phase = cycle(beat, 16)
    return { ...loop(phase, 12, .8), turn: 12 * Math.sin(phase) }
  },
  // Alternate legs rise high over you and come down through you, then the others.
  slam: (leg, beat) => {
    const phase = cycle(beat, 16, leg % 2 / 2)
    return { ...loop(phase, 14, .6), curl: -6 * Math.sin(phase) }
  },
  // All eight close on you together like a hand and open wide again.
  hand: (leg, beat) => {
    const phase = cycle(beat, 16)
    return { ...loop(phase, 12, .8), turn: 4 * Math.sin(cycle(beat, 32, leg / 8)), curl: 8 * Math.sin(phase) }
  },
  // Feet drum on the beat while the legs loop slowly through you, rippling round the ring.
  drum: (leg, beat) => {
    const phase = cycle(beat, 16, leg / 8)
    return { ...loop(phase, 11, .8), curl: 3 * Math.sin(cycle(beat, 2, leg / 8)) }
  },
}

/** How much wilder each act is: wider swings, and extra swings on top, faded in from each phrase line. */
const wildness = [0, .1, .2] as const

const swung: Swing = { lift: 0, turn: 0, pull: 0, curl: 0 }
/** Leg `leg`'s swings at dance beat `beat`: this phrase's figure, blending into the next over its last two bars. */
function swingAt(leg: number, beat: number, out: Swing) {
  const phrase = Math.floor(beat / phraseBeats), within = beat - phrase * phraseBeats
  const [figure, loud] = song[phrase % song.length], [next, nextLoud] = song[(phrase + 1) % song.length]
  const into = smooth((within - 8) / 8)
  const bent = pulsed(beat)
  const a = figures[figure](leg, bent), b = figures[next](leg, bent)
  const loudness = loud + (nextLoud - loud) * into
  // The act's extras rise after each phrase line and fall before the next, so every act meets at the line.
  const wild = 1 + wildness[state.act] * smooth(within / 4) * smooth((phraseBeats - within) / 4)
  const scale = (.7 + .3 * loudness) * wild
  out.lift = (a.lift + (b.lift - a.lift) * into) * scale
  out.turn = (a.turn + (b.turn - a.turn) * into) * scale
  out.curl = (a.curl + (b.curl - a.curl) * into) * scale
  // Quiet stretches hold the legs further in.
  out.pull = clamp(a.pull + (b.pull - a.pull) * into + .35 * (1 - loudness), 0, 1)
  if (state.act > 0) {
    const extra = (wild - 1) / .2
    out.turn += 5 * extra * Math.sin(cycle(bent, 8, leg / 4))
    out.lift += 6 * extra * Math.sin(cycle(bent, 12, leg * 3 / 8))
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Posing.

const hip = new Vector3(), probe = new Vector3(), fitted = newPose()
/** The ankle can drive this far from the hip, leaving the foot to reach on past it. */
const ankleReach = 600
/** The leg's angles at `beat` with the ring turned by `turn`: its spoke shaped about its mark. */
function anglesAt(leg: number, beat: number, turn: number): Angles {
  const time = danceBeat(beat)
  const { x, spread } = markFor(leg, time)
  const swing = swingAt(leg, time, swung)
  // Hunters hold their line on your depth and reach, so each one that comes round passes through you; the others swing wide.
  const keen = hunting(leg, time), size = 1 - keen
  hipOnRing(leg, turn, hip)
  const yaw = size * yawLimit * Math.tanh(swing.turn * degree / yawLimit)
  const heading = home(leg) + turn + yaw
  // A hunter after a mark near the axis aims a little past it, so its lance lies flat along the axis on its own side.
  const out = spread - hipRing.radius * Math.cos(yaw) - 40 * keen * smooth((120 - spread) / 100), up = x - hip.x
  // Passing over an orb, the spoke is raised off the face.
  let floor = 6 * degree
  for (const orb of orbAngles) floor = Math.max(floor, 6 * degree + 18 * degree * smooth(1 - Math.abs(wrapTurn(heading - orb)) / (40 * degree)))
  // A hunter leans in over the middle of the chamber to reach you on her axis; the others stay over their own side.
  const bounded = (line: number) => below(above(line, floor, 4 * degree), (100 + 25 * keen) * degree, 4 * degree)
  let angle = bounded(Math.atan2(up, out) + size * swing.lift * degree)
  // A hunter's mark closer in than its ankle can stand: the leg drops its line so its thigh, or the shin between knee
  // and ankle, passes through the mark instead of the foot.
  const near = Math.hypot(out, up), standing = Math.max(330, Math.min(thighLength + shinLength - 2, shortestAt(angle)))
  if (keen > 0 && near < standing) {
    const bend = Math.acos(clamp((thighLength ** 2 + standing ** 2 - shinLength ** 2) / (2 * thighLength * standing), -1, 1))
    angle = bounded(angle - keen * bend * smooth((standing - near) / Math.max(1, standing - thighLength)))
  }
  const direction = { y: Math.cos(heading) * Math.cos(angle), x: Math.sin(angle), z: Math.sin(heading) * Math.cos(angle) }
  // How far along that line the leg may reach and stay 30 inside the wall and short of the gate.
  const outside = (distance: number) => {
    probe.set(hip.x + direction.x * distance, hip.y + direction.y * distance, hip.z + direction.z * distance)
    return Math.hypot(probe.y, probe.z) > wallAt(probe.x) - 44 || probe.x > frontWall
  }
  let room = 860
  for (let distance = 300; distance <= 860; distance += 40) {
    if (!outside(distance)) continue
    // Found by halving, so the reach shifts smoothly as the spoke turns.
    let inside = distance - 40
    for (let halving = 0; halving < 8; halving++) {
      const middle = (inside + distance) / 2
      if (outside(middle)) distance = middle
      else inside = middle
    }
    room = inside
    break
  }
  // Reaching far enough along the line that the knee can bend up toward you without folding back over her.
  const shortest = Math.max(330, Math.min(thighLength + shinLength - 2, shortestAt(angle)))
  const ankle = clamp(Math.min(Math.hypot(out, up), ankleReach) * (1 - .5 * size * swing.pull), shortest, Math.max(shortest, room - footLength))
  if (state.attached[leg] === 1) return { yaw, thigh: angle, shin: angle, foot: angle }
  /** The pose with the ankle `reach` out along the line. */
  const finish = (reach: number): Angles => {
    // Nothing crosses her axis: an ankle leaning over it stops short, and a foot near it turns to point straight out
    // along it, a lance on its own side, so legs from opposite sides never meet in the middle.
    // Ankles stop 24 short of the axis, so opposite shins pass 4 apart; feet lie 16 off it, 4 apart, close enough to
    // clip a ship sitting on the axis.
    const ankleSide = -hipRing.radius + 24, across = -hipRing.radius + 16
    const line = below(angle, Math.acos(clamp(ankleSide / reach, -1, 1)), degree)
    const ankleOut = reach * Math.cos(line), ankleUp = reach * Math.sin(line)
    const foot = below(above(line + size * swing.curl * degree, 6 * degree, 3 * degree), Math.acos(clamp((across - ankleOut) / footLength, -1, 1)), 3 * degree)
    return aim(ankleOut, ankleUp, foot, yaw)
  }
  // Last, the whole leg as built is checked against the wall and the gate: by however far it comes past 30 inside
  // them, the ankle draws in, a few times over, so the correction grows smoothly from nothing.
  const excess = (angles: Angles) => {
    const pose = build(leg, angles, turn, fitted), chain = [pose.hip, pose.knee, pose.ankle, pose.tip]
    let most = 0
    for (let part = 0; part < 3; part++) for (const share of [.5, 1]) {
      probe.lerpVectors(chain[part], chain[part + 1], share)
      most = Math.max(most, Math.hypot(probe.y, probe.z) - (wallAt(probe.x) - 30 - segments[part].girth), probe.x - frontWall)
    }
    return most
  }
  let reach = ankle, angles = finish(reach)
  for (let round = 0; round < 5; round++) {
    const over = excess(angles)
    if (over <= 0 || reach <= shortest) break
    reach = Math.max(shortest, reach - 1.3 * over)
    angles = finish(reach)
  }
  return angles
}

/** Where leg `leg` is at `beat` of the music. The same beat and the same `state` always give the same pose. */
export function legPose(leg: number, beat: number, out: Pose): Pose {
  const turn = ringTurn(beat)
  return build(leg, anglesAt(leg, beat, turn), turn, out)
}

const now = newPose(), soon = newPose(), toMark = new Vector3(), mark = new Vector3()
/** How far the outer half of a leg (ankle to tip, or the stump's end) is from the mark. */
function gap(leg: number, pose: Pose, point: Vector3) {
  const left = state.attached[leg]
  const start = left >= 3 ? pose.ankle : left === 2 ? pose.knee : pose.hip
  const end = left >= 3 ? pose.tip : left === 2 ? pose.ankle : pose.knee
  probe.subVectors(end, start)
  const share = clamp(toMark.subVectors(point, start).dot(probe) / probe.lengthSq(), 0, 1)
  return toMark.addScaledVector(probe, -share).length()
}

/**
 * How threatening leg `leg` is at `beat`, from 0 to 1: how close its outer half is to coming through where she
 * is aiming within the next beat, and how fast it is closing. This is what its warning glow shows.
 */
export function legWindup(leg: number, beat: number) {
  target(danceBeat(beat), mark)
  const before = gap(leg, legPose(leg, beat, now), mark)
  const after = gap(leg, legPose(leg, beat + 1, soon), mark)
  const closing = clamp((before - after) / 150, 0, 1)
  const near = clamp(1 - after / 450, 0, 1)
  return clamp(.55 * near + .45 * closing + .3 * near * closing, 0, 1)
}

/** A pass that is coming: when it starts and lands, and where the foot's tip is at each end. */
export type Strike = { starts: number, lands: number, from: Vector3, to: Vector3 }
/**
 * The next time, after `beat` and within two bars, that leg `leg`'s outer half comes through nearest where she is
 * aiming, landing on a whole or half beat: `lands` is that beat, `starts` a beat before it, and `from` and `to`
 * are where the tip is at those beats. Null if it does not come within 120 in that time.
 */
export function nextStrike(leg: number, beat: number): Strike | null {
  let best = Infinity, lands = -1, falling = false, previous = Infinity
  for (let at = Math.floor(beat * 2) / 2 + .5; at <= beat + 8; at += .5) {
    target(danceBeat(at), mark)
    const distance = gap(leg, legPose(leg, at, now), mark)
    if (distance < previous) falling = true
    else if (falling && previous < 120) break
    if (distance < best) { best = distance; lands = at }
    previous = distance
  }
  if (best > 120 || lands < 0) return null
  return { starts: lands - 1, lands, from: legPose(leg, lands - 1, now).tip.clone(), to: legPose(leg, lands, soon).tip.clone() }
}

/** The figure being danced at `beat`, and the beats its phrase starts and ends on. */
export function phraseAt(beat: number) {
  const phrase = Math.floor(Math.max(0, beat) / phraseBeats)
  return { figure: song[phrase % song.length][0], starts: phrase * phraseBeats, ends: (phrase + 1) * phraseBeats }
}

/** The next beat, at or after `beat`, on a phrase line: where every act dances the same, so the act can change there without a jolt. */
export function settles(beat: number) {
  const time = Math.max(0, beat), phrase = Math.floor(time / phraseBeats)
  return time === phrase * phraseBeats ? time : (phrase + 1) * phraseBeats
}
