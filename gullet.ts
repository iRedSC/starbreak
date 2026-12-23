import * as THREE from 'three'
import type { Kit, Volley } from './boss'
import { splay } from './spread'
import type { Flight } from './flight'
import { glow, Hull, repairPod, swarm, weathered } from './models'
import { hauler } from './orbit'
import { areas, boltedBack, chamber, flockOf, gather, latchRadius, meets, perch, pipeHalf, ringRadius, slidden, snapTime, spiderHalf, struck, throwFar, towMost, towStart, Track, valveAt, valveRadius, type Gate } from './track'

const { Vector3, Matrix4, Quaternion, MathUtils } = THREE
const tau = Math.PI * 2

/**
 * The way in to her furnace. You fly it as you fly anywhere, nose and all, but in a current that sweeps you on at
 * terrible speed. It goes on and on until you have burst enough of the pipes that feed her: then she gives
 * way, and it opens on somewhere worse. Four times, and then her furnace.
 *
 * Colours say everything. Blue is her, showing you the way. Mint is a boost. Gold can be drilled or shot. Violet is a
 * latch: shoot it. Green with a cross on it heals you. Red is what has hold of her: do not touch it. Her spiders can be shot or drilled.
 */

/**
 * How much of your forward speed goes into moving sideways. At 1, a touch of the stick turns your path by the same
 * angle however fast you are swept along, as it does outside; at 0, speed would leave you no nimbler.
 */
const nimble = .8
/**
 * The most it ever multiplies your own flying by. The bore is as wide at any speed and things come at you with the same
 * time between them, so past this, more would only make you twitch.
 */
const nimblest = 4.4
/** What each drill and each boost ring adds to the current for good, in m/s, and the share of what it has gathered that a crash takes away. See SPEED in track.ts. */
const drillAdds = 20, ringAdds = 60, crashTakes = .3
/**
 * GUNS. In here your shots go straight where your sights are, at `shotSpeed` m/s on top of the current, for `shotLife`
 * seconds. What they are aimed at counts as `shotPity` wider for every metre off it is. Every `spidersPerCell` spiders
 * shot down gives a boost cell back.
 */
const shotSpeed = 2800, shotLife = .85, shotPity = .011, spidersPerCell = 4
/** Targets in here are far off, so a volley parts by only this share of its usual angle. */
const shotTightness = .35
/** Hits a pipe's valve takes from your guns: a drill does it in one. */
const valveHits = 3
/**
 * A dodging valve twitches when you are `twitchAt` seconds off, then darts away in `dartTime` seconds at `dodgeAt`:
 * late enough to spoil a lazy line, soon enough to follow. It goes `dartFar` metres, from the first when you are slow to
 * the second when you are fast, because the faster you go the faster you can get across after it.
 */
const twitchAt = 1.55, dodgeAt = 1.08, dartFar = [68, 95] as const, dartTime = .24
/** Hits a door's latch takes, and how fast a door draws back, as a rate a second. */
const latchHits = 3, doorRate = 3.4
/** An arrow goes out once it is nearer than this, in metres, or a moment away. */
const signClear = 70
/** With this many lives or fewer you are low, and an area gives you two rings that heal instead of one. */
const lowLives = 2
/** The current you are left with by the time you reach the chamber. */
const towLast = 480
/** Flying speed outside, in m/s: what `nimble` is measured against. */
const cruise = 162
/** Seconds after a drill runs out that it still counts: at this speed, near enough is there. */
const drillGrace = .22
/** How far a twist may shove you before it counts as hitting it, and how fast that is forgiven, in metres a second. */
const shoveLimit = 40, shoveEase = 90
/**
 * DASHING A TWIST. A dash across one always does the same thing, however fast you are going and however you are tilted:
 * it takes you to the middle of the far side, in `crossTime` seconds. When is up to you. From `earlyBy` seconds before
 * the bore snaps, it carries you over as the way opens. Any sooner, or the wrong way, and you slam into the wall and
 * your boost jams for `jamTime` seconds, so guessing and mashing do not work. Leave it too late and the wall hits you.
 * Dashes in a twist cost nothing. The arrows swell for `swellTime` seconds and flash as the moment comes.
 */
const crossTime = .24, earlyBy = .12, jamTime = .38, swellTime = .6
/** The most a crossing may take, in seconds, waiting on the way to open. */
const crossMost = .75
/** How much your own flying moves you about inside a twist: the same at any speed. */
const twistGrip = 1.6
/** How far short of the middle of the chamber the current lets go of you. */
const landfall = 330
/** How much of her is in the pipes; the rest is in the locks on her furnace. */
const pipeShare = .85

const iron = 0x3b2f2b, rust = 0x7d3f22, metal = 0x574238, hot = 0xff3018, gold = 0xffc23a, blue = 0x9fdcff, mint = 0x3dffc8, healing = 0x9aff56, violet = 0xe25cff
/** What each area is made of: its plates, its ribs and its light. */
const looks = [
  { plates: [0x39302d, 0x46352e, 0x322827, 0x523a30], rib: 0x7d3f22, light: 0xc8400f },
  { plates: [0x2f3230, 0x3b3d38, 0x272b2a, 0x4a4438], rib: 0x8a6a2c, light: 0xe08a1a },
  { plates: [0x33202a, 0x402630, 0x291a22, 0x4d2b33], rib: 0x6b2534, light: 0xff2348 },
  { plates: [0x1c1a1c, 0x262123, 0x151315, 0x33262a], rib: 0x4a3530, light: 0xffd9a0 },
] as const

type Three = [number, number, number]
/** Marks a model whose shapes are used over and over, so taking one copy down leaves them be. */
function shared<T extends THREE.Object3D>(root: T): T {
  root.traverse(part => { if (part instanceof THREE.Mesh) part.geometry.userData.shared = true })
  return root
}
function bar(hull: Hull, color: number, from: Three, to: Three, width: number, lit = false) {
  const start = new Vector3(...from), axis = new Vector3(...to).sub(start), length = axis.length()
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().normalize())
  hull.geometry(new THREE.CylinderGeometry(width, width, length, 7).toNonIndexed(), color, new Matrix4().compose(start.addScaledVector(axis, .5), turn, new Vector3(1, 1, 1)), lit)
}
const hoop = (hull: Hull, color: number, radius: number, thick: number, at: Three, lit = true, sides = 28) =>
  hull.geometry(new THREE.TorusGeometry(radius, thick, 6, sides).toNonIndexed(), color, new Matrix4().makeTranslation(...at), lit)
/** A gold ball in a cage a unit across, shared by everything with one. */
const goldBall = (() => {
  const size = 1
  const ball = new Hull()
  ball.geometry(new THREE.IcosahedronGeometry(size * .72, 2), gold, new Matrix4(), true)
  const body = ball.build(), cage = new Hull()
  for (const spin of [0, Math.PI / 2]) {
    cage.frame.makeRotationY(spin)
    hoop(cage, iron, size * .95, size * .1, [0, 0, 0], false, 18)
  }
  cage.frame.identity()
  hoop(cage, iron, size * 1.05, size * .13, [0, 0, .12], false, 18)
  body.add(weathered(cage.build(), .4))
  return shared(body)
})()
/** Puts a gold ball on `parent`: drill here. */
function lockBall(parent: THREE.Object3D, at: Three, size: number) {
  const body = goldBall.clone()
  glow(body, gold, 5.5, [0, 0, 1], .75)
  body.scale.setScalar(size)
  body.position.set(...at)
  parent.add(body)
  return body
}

/** One of her spiders in a single piece, legs and all, so a whole formation costs next to nothing to draw. */
const brood = (() => {
  const root = swarm.spiderling.clone(), pieces = new Map<THREE.Material, { spots: number[], colors: number[] }>(), point = new Vector3()
  root.updateMatrixWorld(true)
  root.traverse(part => {
    if (!(part instanceof THREE.Mesh) || Array.isArray(part.material)) return
    const spots = part.geometry.getAttribute('position'), colors = part.geometry.getAttribute('color')
    const piece = pieces.get(part.material) ?? pieces.set(part.material, { spots: [], colors: [] }).get(part.material)!
    for (let index = 0; index < spots.count; index++) {
      piece.spots.push(...point.fromBufferAttribute(spots, index).applyMatrix4(part.matrixWorld).toArray())
      piece.colors.push(colors.getX(index), colors.getY(index), colors.getZ(index))
    }
  })
  const whole = new THREE.Group()
  for (const [material, { spots, colors }] of pieces) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    whole.add(new THREE.Mesh(geometry, material))
  }
  return shared(whole)
})()

/**
 * A boost ring: a bright hoop in an iron collar with a sheet of light stretched across it, blades sweeping round
 * outside one way and arcs chasing round inside the other. Its children are the collar, the blades and the arcs.
 */
const ringOf = (color: number, pale: number) => {
  const root = new THREE.Group(), collar = new Hull(), blades = new Hull(), arcs = new Hull()
  hoop(collar, iron, ringRadius + 6, 3.4, [0, 0, -3], false)
  hoop(collar, color, ringRadius, 3.8, [0, 0, 0])
  hoop(collar, pale, ringRadius - .6, 1.7, [0, 0, 3])
  for (let blade = 0; blade < 8; blade++) {
    blades.frame.makeRotationZ(blade * tau / 8)
    blades.face(color, [[ringRadius + 10, -5, 0], [ringRadius + 27, 7, -14], [ringRadius + 12, 6, 0]], 2, true)
  }
  for (const [radius, share, turn] of [[.8, .3, 0], [.8, .3, Math.PI], [.6, .22, 1.2], [.6, .22, 1.2 + Math.PI], [.38, .4, 2.2]]) {
    arcs.geometry(new THREE.TorusGeometry(ringRadius * radius, 1.3, 5, 14, tau * share).toNonIndexed(), pale, new Matrix4().makeRotationZ(turn), true)
  }
  const sheet = new THREE.Mesh(new THREE.CircleGeometry(ringRadius, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .1, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }))
  root.add(collar.build(), blades.build(), arcs.build(), sheet)
  return root
}
const boostRing = shared(ringOf(mint, 0xeafff9))
/** The same in green, with the cross every repair in the game has in the middle of it. */
const healRing = (() => {
  const root = ringOf(healing, 0xf0ffe0), cross = repairPod.clone()
  cross.scale.setScalar(3.4)
  root.add(cross)
  return shared(root)
})()
const valveRing = (() => {
  const lit = new Hull()
  hoop(lit, gold, valveRadius * 1.45, 2.4, [0, 0, 6])
  return shared(lit.build())
})()
/** The latch in the middle of a sealed door: shoot it off. Its first child is the hoop round it. */
const doorLatch = (() => {
  const mark = new Hull(), lit = new Hull(), lid = new Hull(), body = new THREE.Group()
  hoop(mark, violet, latchRadius * 1.7, 2.4, [0, 0, 0])
  lit.geometry(new THREE.IcosahedronGeometry(latchRadius * .72, 2), violet, new Matrix4(), true)
  lit.geometry(new THREE.IcosahedronGeometry(latchRadius * .34, 1), 0xffffff, new Matrix4().makeTranslation(0, 0, latchRadius * .55), true)
  hoop(lid, iron, latchRadius, 6, [0, 0, 0], false, 8)
  for (let claw = 0; claw < 4; claw++) {
    lid.frame.makeRotationZ((claw + .5) * tau / 4)
    lid.box(iron, [latchRadius * 1.15, 0, -4], [latchRadius * .8, 11, 12])
  }
  body.add(mark.build(), lit.build(), lid.build())
  return shared(body)
})()
/** A shot: one long streak, pointing along Z. */
const streak = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2)
const streakLook = new THREE.MeshBasicMaterial({ color: 0xbdf6ff, transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
/** What a burst throws out: hoops of light and splinters. */
const popHoop = new THREE.TorusGeometry(1, .035, 6, 40), splinter = new THREE.OctahedronGeometry(1)

type Shot = { body: THREE.Mesh, way: THREE.Vector3, speed: number, left: number, volley: Volley, hit: Set<object> }
/** Something a shot can hit: where it is, how big, and what being hit by `damage` does to it. That returns whether it is gone. */
type Mark = { at: THREE.Vector3, radius: number, hit: (damage: number) => boolean }
/**
 * A piece of a burst. It rides along with the ship, `x`, `y` across from it and `ahead` of it, falling back at `lag`
 * m/s: left where it happened, it would be gone behind you before you ever saw it.
 */
type Bit = { body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, x: number, y: number, driftX: number, driftY: number, ahead: number, lag: number, age: number, life: number, from: number, to: number }

type Machine = { gate: Gate, body: THREE.Group, spin: THREE.Object3D | null, spiders: THREE.Object3D[], door: Door | null, valve: Valve | null, mid: { x: number, y: number }, spent: boolean }
/** A pipe's valve: the hits it has left, and where along its pipe it has darted to, and since when. */
type Valve = { hits: number, dart: { to: number, began: number } | null }
const dartOf = (valve: Valve | null, time: number) => valve?.dart ? valve.dart.to * MathUtils.smoothstep(time, valve.dart.began, valve.dart.began + dartTime) : 0
/** A sealed door: its leaves, its latch and the hits that has left, and how far open it is, 0 to 1. Above 0 it is on its way and nothing stops it. */
type Door = { leaves: THREE.Object3D[], latch: { body: THREE.Object3D, hits: number }, open: number }
/** Draws a door's leaves back as far as it is open. */
function spread({ leaves, open }: Door) {
  const back = 260 * open * open
  for (const leaf of leaves) leaf.position.set(back * Math.cos(leaf.rotation.z), back * Math.sin(leaf.rotation.z), 0)
}
/** Builds `gate` for a bore `wide` across there, its middle at `mid`. */
function machine(gate: Gate, wide: number, mid: { x: number, y: number }): Machine {
  const body = new THREE.Group()
  let spin: THREE.Object3D | null = null
  const spiders: THREE.Object3D[] = []
  let door: Door | null = null
  switch (gate.kind) {
    case 'flock':
      for (let index = 0; index < flockOf(gate.dance); index++) {
        const spider = brood.clone()
        spider.scale.setScalar(5.4)
        glow(spider, hot, 13, [0, 0, 2], .5)
        body.add(spider)
        spiders.push(spider)
      }
      break
    case 'bars': {
      const hull = new Hull(), lit = new Hull()
      for (const { lie, off, half } of gate.bars) {
        const reach = gate.slide ? wide + 24 : Math.sqrt(Math.max(0, (wide + 14) ** 2 - off ** 2)) + 10
        hull.frame.makeRotationZ(lie)
        lit.frame.copy(hull.frame)
        bar(hull, metal, [-reach, off, 0], [reach, off, 0], half)
        for (let band = -Math.floor(reach / 70); band <= reach / 70; band++) bar(hull, band % 2 ? iron : rust, [band * 70 - 9, off, 0], [band * 70 + 9, off, 0], half * 1.22)
        for (const side of [-1, 1]) lit.box(hot, [0, off + side * half * .55, half * .92], [reach * 2, 3, 3], true)
      }
      const turning = new THREE.Group()
      turning.add(weathered(hull.build(), 24), lit.build())
      if (gate.spin || gate.slide) spin = turning
      body.add(turning)
      break
    }
    case 'pipe': {
      const hull = new Hull(), lit = new Hull(), out = [Math.cos(gate.lie), Math.sin(gate.lie)]
      // Right across from wall to wall, with what feeds her showing gold through its seams. The valve rides on it.
      const along = gate.x * out[0] + gate.y * out[1], half = Math.sqrt(Math.max(0, along ** 2 - gate.x ** 2 - gate.y ** 2 + (wide + 14) ** 2))
      const spot = (far: number): Three => [gate.x + far * out[0], gate.y + far * out[1], 0]
      bar(hull, metal, spot(-along - half), spot(-along + half), pipeHalf)
      for (let far = -along - half + 12; far < -along + half - 8; far += 34) {
        bar(hull, rust, spot(far), spot(far + 7), pipeHalf * 1.3)
        bar(lit, 0xd98a1e, spot(far + 12), spot(far + 17), pipeHalf * 1.04, true)
      }
      body.add(weathered(hull.build(), 24), lit.build())
      spin = valveRing.clone()
      lockBall(spin, [0, 0, 0], valveRadius)
      // The shy ones look it: hoops streaming off behind a bolter, barbs along the pipe on a dodger.
      const tell = new Hull()
      if (gate.habit.does === 'bolt') for (const [size, back] of [[1.2, 26], [.95, 48], [.7, 66]]) hoop(tell, gold, valveRadius * size, 2, [0, 0, -back])
      if (gate.habit.does === 'dodge') for (const side of [-1, 1]) for (const far of [62, 80]) {
        tell.frame.makeRotationZ(gate.lie + (side < 0 ? Math.PI : 0))
        tell.face(gold, [[far + 15, 0, 8], [far, 13, 8], [far, -13, 8]], 3, true)
      }
      spin.add(tell.build())
      body.add(spin)
      break
    }
    case 'iris': {
      const latch = doorLatch.clone()
      glow(latch, violet, latchRadius * 5.5, [0, 0, 8], .6)
      latch.position.z = 20
      body.add(latch)
      door = { leaves: [], latch: { body: latch, hits: latchHits }, open: 0 }
      const leaves = 8
      for (let leaf = 0; leaf < leaves; leaf++) {
        const hull = new Hull(), lit = new Hull(), half = Math.PI / leaves, far = wide + 14, side = far * Math.tan(half)
        // Built pointing right, turned into place, and drawn back along itself to open.
        hull.plate(leaf % 2 ? metal : 0x4a3a34, [[0, 0, 8], [far, -side, 8], [far, side, 8]], 16, false, 'z')
        hull.box(iron, [far * .62, 0, 10], [far * .7, 9, 10])
        bar(lit, gold, [3, 0, 10], [far, side, 10], 1.8, true)
        const plate = new THREE.Group()
        plate.add(weathered(hull.build(), 24), lit.build())
        plate.rotation.z = leaf * 2 * half
        body.add(plate)
        door.leaves.push(plate)
      }
      break
    }
    case 'ring': {
      const turning = (gate.heals ? healRing : boostRing).clone()
      glow(turning, gate.heals ? healing : mint, ringRadius * 3.6, [0, 0, 0], .22)
      turning.position.set(gate.x, gate.y, 0)
      spin = turning
      body.add(turning)
    }
  }
  return { gate, body, spin, spiders, door, valve: gate.kind === 'pipe' ? { hits: valveHits, dart: null } : null, mid, spent: false }
}
/** Three blue arrows pointing right: this way, now. */
const arrows = (() => {
  const lit = new Hull()
  for (let arrow = 0; arrow < 3; arrow++) {
    const tip = 34 - arrow * 26
    lit.face(blue, [[tip, 0, 0], [tip - 17, 19, 0], [tip - 27, 19, 0], [tip - 10, 0, 0], [tip - 27, -19, 0], [tip - 17, -19, 0]], 2, true)
  }
  return shared(lit.build())
})()

/** What a crash leaves of a current. */
const slowed = (tow: number) => tow - crashTakes * Math.max(0, tow - towStart)

/** Where the run stands. */
type Stage =
  | { stage: 'waiting' }
  /**
   * In the current: how far along the ship is and where across, how fast the current is running, in m/s, how
   * hard the last twist has shoved it, how many seconds more its boost is jammed, where a dash is taking it across a twist and for how many seconds more, which area it is in and how many pipes it has burst there.
   */
  | { stage: 'running', along: number, x: number, y: number, tow: number, shoved: number, jammed: number, crossing: { x: number, y: number, left: number } | null, area: number, burst: number }
  /** In the chamber, out of the current. */
  | { stage: 'chamber' }
  | { stage: 'over' }

/** The locks on her furnace: how far out they ride and how fast they go round, in radians a second. */
const lockRide = 205, lockTurn = .32, lockSize = 30
const lockAxes = [[1, .3, .2], [-.4, 1, .3], [.2, -.4, 1], [-1, -.5, .4]].map(([x, y, z]) => new Vector3(x, y, z).normalize())
type Lock = { body: THREE.Object3D, chain: THREE.Mesh, axis: THREE.Vector3, from: THREE.Vector3, off: boolean }
/** A length of wall, as built: it goes once you have left it behind. */
type Chunk = { body: THREE.Object3D, from: number, to: number }
/** Nearer than this many seconds to the end of what is built, everything waiting is built at once instead of a piece a frame. */
const pressing = 1.3
const chunkLong = 120, ringLong = 20, sides = 16

/** The run: draws the track, sweeps the ship down it, and says when her furnace is out. */
export class Gullet {
  private state: Stage = { stage: 'waiting' }
  private group = new THREE.Group()
  private track: Track | null = null
  private chunks: Chunk[] = []
  private built = 0
  private machines: Machine[] = []
  private signs: { body: THREE.Object3D, at: number, from: number, lit: boolean }[] = []
  private known = { gate: null as Gate | null, snap: -Infinity }
  private wheels: { body: THREE.Object3D, spin: THREE.Object3D, at: number, rate: number }[] = []
  private nextWheel = 0
  private spiders: { body: THREE.Object3D, from: number }[] = []
  private heart = new THREE.Group()
  private heartGlow: THREE.Sprite
  private locks: Lock[]
  /** The dark at each end of what is built, ahead and behind: there is always one or the other between you and the sky. */
  private lid: THREE.Mesh
  private tail: THREE.Mesh
  /** The door that slams behind you as you come into the chamber, or null until then. */
  private shut: Door | null = null
  private shutBody: THREE.Object3D | null = null
  private heartLit = new THREE.Color(0xff9a3c)
  private at = new Vector3()
  private on = new Vector3()
  private turn = new Quaternion()
  private turnOn = new Quaternion()
  private local = new Vector3()
  private spot = new Vector3()
  private stirred = 0
  /** How fast the ship is really going forward of its own accord, smoothed. */
  private own = 160
  private shots: Shot[] = []
  private bits: Bit[] = []
  /** Spiders shot since the last boost cell, and which barrel fires next. */
  private bagged = 0
  private barrel = 0
  /** Boost cells your shooting has earned and not been given yet. */
  private owed = 0
  private clock = 0
  /** Pipes your guns have burst that have not been counted yet. */
  private shotOut = 0
  /** When the ship was last drilling. */
  private drilledAt = -Infinity

  constructor(private kit: Kit) {
    const { group } = this
    // Far off behind her, turned so that forward is on into the dark.
    group.quaternion.setFromRotationMatrix(hauler).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2))
    group.position.set(-6000, 0, 0).applyMatrix4(hauler)
    group.visible = false
    // Her brood, riding out along the walls as you go in.
    for (let index = 0; index < 10; index++) {
      const body = brood.clone()
      body.scale.setScalar(4)
      body.visible = false
      group.add(body)
      this.spiders.push({ body, from: index * 190 })
    }
    // The dark at the end of what has been built.
    this.lid = new THREE.Mesh(new THREE.CircleGeometry(700, 24), new THREE.MeshBasicMaterial({ color: 0x0b0708 }))
    this.tail = this.lid.clone()
    group.add(this.lid, this.tail)
    const cage = new Hull(), ember = new Hull()
    ember.geometry(new THREE.IcosahedronGeometry(78, 3), 0xffd9a0, new Matrix4(), true)
    for (let rib = 0; rib < 5; rib++) {
      cage.frame.makeRotationFromEuler(new THREE.Euler(rib * .7, rib * 1.3, 0))
      hoop(cage, rib % 2 ? rust : iron, 92, 7, [0, 0, 0], false, 20)
    }
    cage.frame.identity()
    this.heart.add(weathered(cage.build(), 24), ember.build())
    this.heartGlow = glow(this.heart, 0xff9a3c, 560, [0, 0, 0], .8)
    this.heart.visible = false
    group.add(this.heart)
    this.locks = lockAxes.map((axis, index) => {
      const from = new Vector3().crossVectors(axis, index % 2 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize().multiplyScalar(lockRide)
      const body = lockBall(this.heart, [0, 0, 0], lockSize)
      const link = new Hull()
      link.box(iron, [0, 0, .5], [11, 11, 1])
      const chain = link.build().children[0] as THREE.Mesh
      this.heart.add(chain)
      return { body, chain, axis, from, off: false }
    })
    kit.group.add(group)
  }

  /** A length of wall from `from` to `to`: plates, ribs, light down the sides, and slag along the floor of a hall. */
  private wall(track: Track, from: number, to: number, look: typeof looks[number]) {
    const hull = new Hull(), at = new Vector3(), turn = new Quaternion(), point = new Vector3(), origin = new Vector3()
    track.at(from, origin, turn)
    const hoopAt = (along: number, grow = 0) => {
      track.at(along, at, turn)
      const { x, y, wide } = track.shape(along), radius = Math.max(1, wide + grow)
      return Array.from({ length: sides }, (_, side): Three => point.set(x + radius * Math.cos(side * tau / sides), y + radius * Math.sin(side * tau / sides), 0).applyQuaternion(turn).add(at).sub(origin).toArray())
    }
    const batches = new Map<string, { color: number, lit: boolean, spots: number[] }>()
    const quad = (color: number, a: Three, b: Three, c: Three, d: Three, lit = false) => {
      const key = color + (lit ? 'lit' : ''), batch = batches.get(key) ?? batches.set(key, { color, lit, spots: [] }).get(key)!
      batch.spots.push(...a, ...b, ...c, ...a, ...c, ...d)
    }
    const mid = (a: Three, b: Three, share: number): Three => [0, 1, 2].map(axis => MathUtils.lerp(a[axis], b[axis], share)) as Three
    let last = hoopAt(from, 6), inner = hoopAt(from, 3)
    for (let along = from; along < to - .01; along += ringLong) {
      const ring = Math.round(along / ringLong), next = Math.min(to, along + ringLong), ahead = hoopAt(next, 6), innerOn = hoopAt(next, 3)
      const { wide, tight } = track.shape(along), hall = wide > 260 && track.leg.kind !== 'last'
      // Ribs crowd together where it twists, so you can see the turn of it.
      const rim = ring % (tight > .5 ? 2 : 7) === 0 ? [hoopAt(along + 1, 6), hoopAt(along + 2, -3), hoopAt(along + 7, -3), hoopAt(along + 8, 6)] : []
      for (let side = 0; side < sides; side++) {
        const on = (side + 1) % sides, slag = hall && (side === 11 || side === 12)
        quad(slag ? ((ring >> 2) + side) % 2 ? 0xff6a1a : 0xe04a0c : look.plates[(side * 5 + (ring >> 1) * 3) % look.plates.length], last[side], last[on], ahead[on], ahead[side], slag)
        for (let edge = 0; edge < rim.length - 1; edge++) quad(edge === 1 ? look.rib : iron, rim[edge][side], rim[edge][on], rim[edge + 1][on], rim[edge + 1][side])
      }
      // Light down the walls: what tells you how fast you are going, and which way it bends.
      if (ring % 3) for (const side of [2, 6, 10, 14]) {
        const on = (side + 1) % sides
        quad(look.light, mid(inner[side], inner[on], .44), mid(inner[side], inner[on], .56), mid(innerOn[side], innerOn[on], .56), mid(innerOn[side], innerOn[on], .44), true)
      }
      last = ahead
      inner = innerOn
    }
    for (const { color, lit, spots } of batches.values()) hull.geometry(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)), color, new Matrix4(), lit)
    const body = weathered(hull.build(), 60)
    body.position.copy(origin)
    return body
  }

  /** Builds what the track has settled on, and clears away what is behind. */
  private build(track: Track, along: number, look: typeof looks[number], speed: number) {
    const { group } = this
    // One piece a frame, so building never costs you a frame: there are seconds to spare before you reach any of it.
    let spare = speed > 1200 ? 2 : 1
    const may = (at: number) => at < along + pressing * speed || spare-- > 0
    // Whole lengths at a time as they are settled, and then right up to the far wall of the chamber and no further.
    const finish = track.heart === null ? null : track.heart + chamber - .5
    while (finish === null ? this.built + chunkLong <= track.sure : this.built < finish) {
      if (!may(this.built)) break
      const to = Math.min(finish ?? Infinity, this.built + chunkLong)
      const body = this.wall(track, this.built, to, look)
      group.add(body)
      this.chunks.push({ body, from: this.built, to })
      // Great wheels turning in the walls of a hall.
      const { wide } = track.shape(this.built)
      if (wide > 330 && track.leg.kind !== 'last' && this.built > this.nextWheel) {
        this.nextWheel = this.built + 300
        this.wheels.push(this.wheel(track, this.built + 60, wide))
      }
      this.built = to
    }
    track.at(Math.min(this.built, track.end), this.lid.position, this.lid.quaternion)
    for (const gate of track.gates) {
      if (this.known.gate && gate.at <= this.known.gate.at) continue
      if (gate.at > this.built || !may(gate.at)) break
      this.known.gate = gate
      const { x, y, wide } = track.shape(gate.at), made = machine(gate, wide, { x, y })
      track.at(gate.at, made.body.position, made.body.quaternion)
      made.body.position.add(this.spot.set(x, y, 0).applyQuaternion(made.body.quaternion))
      group.add(made.body)
      this.machines.push(made)
    }
    for (const snap of track.snaps) {
      if (snap.from <= this.known.snap) continue
      if (snap.to > this.built) break
      this.known.snap = snap.from
      // Her arrows on the outside of the turn: the wall that is coming at you says which way to go.
      for (const share of [.12, .45]) {
        const at = MathUtils.lerp(snap.from, snap.to, share), { x, y, wide } = track.shape(at), body = arrows.clone()
        track.at(at, body.position, body.quaternion)
        const back = (wide - 12) / Math.hypot(snap.x - snap.was.x, snap.y - snap.was.y)
        body.position.add(this.spot.set(x - back * (snap.x - snap.was.x), y - back * (snap.y - snap.was.y), 0).applyQuaternion(body.quaternion))
        body.quaternion.multiply(this.turn.setFromAxisAngle(this.spot.set(0, 0, 1), snap.way))
        group.add(body)
        glow(body, blue, 90, [0, 0, 4], .5)
        this.signs.push({ body, at, from: snap.from, lit: false })
      }
    }
    const gone = along - 300
    this.chunks = this.chunks.filter(({ body, to }) => to > gone || this.scrap(body))
    // Facing the way you are going, so it is what you see looking back.
    track.at(this.chunks[0]?.from ?? 0, this.tail.position, this.tail.quaternion)
    this.tail.quaternion.multiply(this.turn.setFromAxisAngle(this.spot.set(0, 1, 0), Math.PI))
    this.machines = this.machines.filter(({ gate, body }) => gate.at > gone || this.scrap(body))
    this.wheels = this.wheels.filter(({ body, at }) => at > gone || this.scrap(body))
    this.signs = this.signs.filter(({ body, at }) => at > gone || this.scrap(body))
  }

  private wheel(track: Track, at: number, wide: number) {
    const hull = new Hull(), size = 110 + 50 * Math.random(), body = new THREE.Group()
    hoop(hull, iron, size, 20, [0, 0, 0], false, 20)
    hoop(hull, rust, size * .45, 12, [0, 0, 0], false, 14)
    for (let tooth = 0; tooth < 14; tooth++) {
      hull.frame.makeRotationZ(tooth * tau / 14)
      hull.box(tooth % 2 ? iron : metal, [size + 22, 0, 0], [26, 26, 34])
      if (tooth % 2) hull.box(rust, [size * .5, 0, 0], [size, 14, 16])
    }
    const spin = weathered(hull.build(), 30), side = Math.random() * tau, out = wide - 14
    track.at(at, body.position, body.quaternion)
    body.position.add(new Vector3(out * Math.cos(side), out * Math.sin(side), 0).applyQuaternion(body.quaternion))
    // Flat against the wall.
    body.quaternion.multiply(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(-Math.cos(side), -Math.sin(side), 0)))
    body.add(spin)
    this.group.add(body)
    return { body, spin, at, rate: (Math.random() < .5 ? 1 : -1) * (.5 + .4 * Math.random()) }
  }

  /** Takes something down for good. Always false, for filtering with. */
  private scrap(body: THREE.Object3D) {
    body.removeFromParent()
    body.traverse(part => {
      if (part instanceof THREE.Sprite) part.material.dispose()
      else if (part instanceof THREE.Mesh && !part.geometry.userData.shared) part.geometry.dispose()
    })
    return false
  }

  /** Puts the ship in at the start of it. */
  enter(pilot: Flight) {
    this.group.visible = true
    this.group.updateMatrixWorld(true)
    this.track = new Track({ kind: 'area', area: 0 })
    this.state = { stage: 'running', along: 60, x: 0, y: 0, tow: towStart, shoved: 0, jammed: 0, crossing: null, area: 0, burst: 0 }
    this.own = 160
    this.track.extend(60, towStart, this.own, 0, 0)
    this.build(this.track, 60, looks[0], 900)
    this.place(this.track, 60)
    // Level with the track, not with the sky outside.
    pilot.alight(this.at, new Vector3(0, 0, -1).applyQuaternion(this.turn), 160, new Vector3(0, 1, 0).applyQuaternion(this.turn))
    pilot.unbound = pilot.limber = true
    pilot.room = (from, way, most) => this.room(from, way, most)
    pilot.refuel()
  }

  leave(pilot: Flight) {
    pilot.unbound = pilot.limber = false
    pilot.room = null
    this.clear()
    pilot.rush = pilot.tow = 0
    this.kit.haze(1)
    this.group.visible = false
  }

  /** The middle of the track at `along` in the world, in `at` and `turn`. */
  private place(track: Track, along: number, at = this.at, turn = this.turn) {
    track.at(along, at, turn)
    at.applyMatrix4(this.group.matrixWorld)
    turn.premultiply(this.group.quaternion)
  }

  /** How far back from `from` along `way` stays inside the bore: where the camera may sit. */
  private room(from: THREE.Vector3, way: THREE.Vector3, most: number) {
    const { state, track } = this
    if (state.stage !== 'running' || !track) return most
    this.place(track, state.along)
    this.turnOn.copy(this.turn).invert()
    const at = this.local.copy(from).sub(this.at).applyQuaternion(this.turnOn), back = this.spot.copy(way).applyQuaternion(this.turnOn)
    for (let far = 0; far < most; far++) {
      const { x, y, wide } = track.shape(state.along - at.z - back.z * far)
      if (Math.hypot(at.x + back.x * far - x, at.y + back.y * far - y) > wide - 6) return Math.max(4.5, far - 1.5)
    }
    return most
  }

  private heartPlace(out: THREE.Vector3) { return this.heart.getWorldPosition(out) }
  /** What to aim for next: the nearest pipe still to burst or latch still to shoot off, or her furnace, or just the way ahead. */
  sights(out: THREE.Vector3) {
    const { state, track } = this
    if (state.stage !== 'running' || !track) return this.heartPlace(out)
    for (const { gate, body, door, valve, spent } of this.machines) {
      if (spent || gate.at <= state.along) continue
      if (gate.kind === 'pipe') return body.localToWorld(out.set(...valveAt(gate, this.clock, dartOf(valve, this.clock)), 0))
      if (door?.open === 0) return body.localToWorld(out.set(0, 0, 20))
    }
    if (track.leg.kind === 'last') return this.heartPlace(out)
    track.at(state.along + 1400, out, this.turnOn)
    return out.applyMatrix4(this.group.matrixWorld)
  }

  /** How much of her is left, 1 to 0. */
  get left() {
    const { state } = this
    if (state.stage === 'running') {
      const all = areas.reduce((sum, { pipes }) => sum + pipes, 0)
      return 1 - pipeShare * (areas.slice(0, state.area).reduce((sum, { pipes }) => sum + pipes, 0) + Math.min(state.burst, areas[Math.min(state.area, areas.length - 1)].pipes)) / all
    }
    return state.stage === 'chamber' ? (1 - pipeShare) * this.locks.filter(({ off }) => !off).length / this.locks.length : 0
  }
  get over() { return this.state.stage === 'over' }
  get inChamber() { return this.state.stage === 'chamber' }
  /** Where the ship is on the track, while the current has it. */
  get where() { return this.state.stage === 'running' && this.track ? { ...this.state, track: this.track } : null }

  update(time: number, delta: number, pilot: Flight) {
    this.clock = time
    if (pilot.drilling) this.drilledAt = time
    if (this.state.stage === 'running' && this.track) this.sweep(this.state, this.track, time, delta, pilot)
    else if (this.state.stage === 'chamber') this.siege(time, pilot)
    this.fly(time, delta)
    this.stir(time, delta, pilot)
  }

  /** The current: carries the ship on, keeps it in the bore, and settles everything it met on the way. */
  private sweep(state: Extract<Stage, { stage: 'running' }>, track: Track, time: number, delta: number, pilot: Flight) {
    // Where its own flying has taken it, along and across.
    let along = state.along
    for (let round = 0; round < 2; round++) {
      this.place(track, along)
      this.local.copy(pilot.position).sub(this.at).applyQuaternion(this.turnOn.copy(this.turn).invert())
      along = Math.max(0, along - this.local.z)
    }
    this.place(track, along)
    const flown = delta > 0 ? (along - state.along) / delta : 0
    this.own = MathUtils.damp(this.own, MathUtils.clamp(flown, 0, 260), 3, delta)
    // Then the current: always gathering, and every drill brings it on by the same little bit.
    const last = track.heart === null ? Infinity : track.heart - landfall, bores = pilot.takeBores()
    let tow = Math.min(towMost, state.tow + gather * delta + drillAdds * bores)
    if (bores) pilot.impact(.8)
    // It runs down on the way into the chamber, and dies away as it gets there.
    if (track.leg.kind === 'last') tow = MathUtils.damp(state.tow, Math.min(state.tow, towLast), 1.3, delta)
    const flow = tow * MathUtils.smoothstep(last + 60 - along, 0, 620 + 1.8 * Math.max(0, tow - 340))
    const on = Math.min(last + 60, along + flow * delta)
    this.place(track, on, this.on, this.turnOn)
    // The faster it all goes, the faster you go across it, so your path bends by the same angle for the same touch.
    const speed = flow + this.own, was = track.shape(state.along), shape = track.shape(on)
    const gain = MathUtils.lerp(Math.min(nimblest, 1 + nimble * Math.max(0, speed / cruise - 1)), twistGrip, MathUtils.smoothstep(shape.tight, .3, .9))
    let x = state.x + (this.local.x - state.x) * gain, y = state.y + (this.local.y - state.y) * gain
    // Dashes in a twist cost nothing, but you need one to begin with: never go into one without.
    if (was.tight <= .3 && shape.tight > .3 && !pilot.charges) pilot.refund()
    const dash = pilot.takeDash()
    let crossing = state.crossing && state.crossing.left > delta ? { ...state.crossing, left: state.crossing.left - delta } : null
    let jammed = Math.max(0, state.jammed - delta)
    if (dash && shape.tight > .3) {
      pilot.refund()
      if (jammed || !crossing) {
        const launched = jammed ? 'jammed' : this.launch(track, on, speed, dash)
        if (launched === 'jammed') {
          // Into the wall, and nothing to show for it. Trying again while it is jammed only jams it afresh.
          const fresh = !jammed
          jammed = pilot.denied = jamTime
          if (fresh) {
            pilot.impact(1.2)
            this.scatter(0xffc060, 26, 0, 0)
            this.kit.sound.play('rebound')
          }
          this.steady(pilot)
        } else if (launched) crossing = launched
      }
    }
    if (crossing) {
      // On its way across: straight there, and nothing else moves it.
      const toX = crossing.x - state.x, toY = crossing.y - state.y, away = Math.hypot(toX, toY), hop = Math.min(away, throwFar / crossTime * delta)
      x = state.x + (away ? toX / away * hop : 0)
      y = state.y + (away ? toY / away * hop : 0)
      this.steady(pilot)
      if (away - hop < 2 && Math.hypot(crossing.x - shape.x, crossing.y - shape.y) < 6) crossing = null
    }
    // The walls hold you in, in sparks. In a twist they come at you.
    const offX = x - shape.x, offY = y - shape.y, out = Math.hypot(offX, offY), most = shape.wide - 9
    let shoved = Math.max(0, state.shoved - shoveEase * delta)
    const snapping = track.snaps.some(({ from, to }) => on > from && on < to + speed * .1)
    if (out > most) {
      x = shape.x + offX * most / out
      y = shape.y + offY * most / out
      // Only the wall coming at you in a snap counts, not one you have thrown yourself against.
      if (snapping && offX * (shape.x - was.x) + offY * (shape.y - was.y) < 0) shoved += out - most
      // A drill skips off it and away. Otherwise you stick to a wall you dash into, and slide along it.
      const inward = this.spot.set(-offX, -offY, 0).normalize().applyQuaternion(this.turnOn), into = -pilot.velocity.dot(inward)
      if (pilot.drilling && !crossing && !snapping) {
        if (into > 0) this.scatter(0xffc060, 22, offX / out, offY / out)
        pilot.skip(inward)
      } else {
        if (into > 0) pilot.velocity.addScaledVector(inward, into)
        if (into > 60) pilot.impact(.5)
        if (into > 30 || shoved > 8) this.scatter(0xff9a40, 3, offX / out, offY / out)
      }
      if (shoved > shoveLimit) {
        shoved = -60
        this.crash(pilot)
        tow = slowed(tow)
      }
    }
    pilot.position.copy(this.on).add(this.spot.set(x, y, 0).applyQuaternion(this.turnOn))
    pilot.rush = MathUtils.damp(pilot.rush, MathUtils.clamp(speed / 520 - .25, 0, 1) + .75 * tow / towMost, 4, delta)
    pilot.tow = flow
    // The faster you go the further you need to see.
    this.kit.haze(Math.min(1, 480 / tow))
    let { area, burst } = state
    for (const made of this.machines) {
      const { gate } = made
      if (made.spent || gate.at > on || gate.at <= state.along) continue
      // Where it was as it crossed.
      const share = MathUtils.clamp((gate.at - state.along) / Math.max(1e-6, on - state.along), 0, 1)
      switch (this.cross(made, time, MathUtils.lerp(state.x, x, share) - made.mid.x, MathUtils.lerp(state.y, y, share) - made.mid.y, pilot)) {
        case 'ring': tow = Math.min(towMost, tow + ringAdds); break
        case 'crash': tow = slowed(tow); break
        case 'burst': burst++; break
        case 'past':
      }
    }
    burst += this.shotOut
    this.shotOut = 0
    // Enough of them, and she gives way.
    if (area < areas.length && burst >= areas[area].pipes) {
      area++
      burst = 0
      track.open(area)
      this.give(pilot, track)
    }
    this.state = on >= last ? { stage: 'chamber' } : { stage: 'running', along: on, x, y, tow, shoved, jammed, crossing, area, burst }
    track.extend(on, tow, this.own, this.rolled(pilot), pilot.canRepair ? pilot.lives <= lowLives ? 2 : 1 : 0)
    this.build(track, on, looks[Math.min(area, looks.length - 1)], speed)
    if (this.state.stage === 'chamber') {
      this.kit.sound.play('plead')
      this.slamShut(track)
    }
  }

  /**
   * Where a dash along `way`, in the world, takes you across the twist you are in: the far side if it is time,
   * 'jammed' if it is too soon or the wrong way, or null when the last snap is behind you and it is just a dash.
   */
  private launch(track: Track, along: number, speed: number, way: THREE.Vector3): { x: number, y: number, left: number } | 'jammed' | null {
    const snap = track.snaps.find(({ to }) => to > along)
    if (!snap) return null
    if ((snap.from - along) / speed > earlyBy) return 'jammed'
    // Only which side you meant counts, not how you were tilted.
    this.spot.copy(way).applyQuaternion(this.turn.copy(this.turnOn).invert())
    if (this.spot.x * Math.cos(snap.way) + this.spot.y * Math.sin(snap.way) < .5) return 'jammed'
    return { x: snap.x, y: snap.y, left: crossMost }
  }

  /** Takes the sideways out of the ship's own flying, so it stops dead where a dash leaves it. */
  private steady(pilot: Flight) {
    const ahead = this.spot.set(0, 0, -1).applyQuaternion(this.turnOn), forward = Math.max(0, pilot.velocity.dot(ahead))
    pilot.velocity.copy(ahead).multiplyScalar(forward)
  }

  /** Seals the way you came in, right behind you: there is only her furnace now. */
  private slamShut(track: Track) {
    if (track.leg.kind !== 'last') return
    const { mouth } = track.leg, made = machine({ kind: 'iris', at: mouth }, track.shape(mouth - 1).wide, { x: 0, y: 0 })
    track.at(mouth, made.body.position, made.body.quaternion)
    // Its face is to you, in here, and it has no latch.
    made.body.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI))
    this.group.add(made.body)
    this.shut = made.door
    this.shutBody = made.body
    if (this.shut) {
      this.shut.latch.body.visible = false
      // Nor any gold on it: there is no going back this way.
      for (const leaf of this.shut.leaves) leaf.children[1].visible = false
      this.shut.open = 1
    }
    this.kit.sound.play('heavy')
  }

  /** An area is done: she cries out, everything still ahead in it goes slack, and you get your breath back. Only a ring gives you a life. */
  private give(pilot: Flight, track: Track) {
    const { sound, effects } = this.kit
    sound.play('plead')
    sound.play('roar')
    effects.burst(pilot.position, pilot.camera.quaternion, 260)
    pilot.impact(2.2)
    pilot.refuel()
    if (track.leg.kind !== 'last') return
    track.at(track.heart!, this.heart.position, this.heart.quaternion)
    this.heart.visible = true
  }

  /** How far the ship is rolled over against the track where it is, in radians, whichever way its nose points. */
  private rolled(pilot: Flight) {
    this.turn.copy(this.turnOn).invert().multiply(pilot.rotation)
    return 2 * Math.atan2(this.turn.z, this.turn.w)
  }

  /** The ship has just crossed `made` at `x`, `y`. Returns what came of it. */
  private cross(made: Machine, time: number, x: number, y: number, pilot: Flight): 'past' | 'ring' | 'burst' | 'crash' {
    const { gate, door } = made, { sound } = this.kit
    if (gate.kind === 'flock') {
      const index = struck(gate, time, x, y, spider => made.spiders[spider].visible)
      if (index === null) return 'past'
      // It bursts either way. Drilled, it gives the boost back, so you can go straight on through the next.
      made.spiders[index].visible = false
      this.pop(hot, 26, 1, 14)
      sound.play('kill')
      if (time - this.drilledAt < drillGrace) {
        pilot.refund()
        pilot.impact(.9)
        this.kit.downed()
        return 'past'
      }
      this.crash(pilot)
      return 'crash'
    }
    const met = meets(gate, time, x, y, dartOf(made.valve, time)), drilled = time - this.drilledAt < drillGrace
    if (gate.kind === 'ring') {
      if (!met) return 'past'
      made.spent = true
      pilot.refuel('surge')
      pilot.impact(2.2)
      if (gate.heals) pilot.repair()
      this.pop(gate.heals ? healing : mint, 60, 4, 24)
      return 'ring'
    }
    if (!met || (door && door.open > 0)) return 'past'
    if (gate.kind === 'pipe' && drilled) {
      if (met === 'iron') {
        // The pipe but not the valve: it rings, and holds.
        this.scatter(0xffc060, 16, 0, 0)
        sound.play('tally')
        return 'past'
      }
      made.spent = true
      pilot.refund()
      pilot.impact(1.9)
      this.pop(gold, 72, 3, 34)
      sound.play('slam')
      this.kit.tore()
      return 'burst'
    }
    if (door) {
      // A door gives way to a ship going this fast. Drilled, it costs you no more than the boost it took.
      door.open = .01
      if (drilled) {
        made.spent = true
        pilot.impact(2.2)
        this.pop(gold, 84, 4, 44)
        sound.play('slam')
        this.kit.downed()
        return 'past'
      }
    }
    this.crash(pilot)
    return 'crash'
  }

  /** Into something solid. It gives, but so do you. */
  private crash(pilot: Flight) {
    pilot.stall()
    pilot.damage()
    pilot.impact(1.8)
    this.scatter(0xff6a30, 34, 0, 0)
    this.kit.sound.play('heavy')
  }

  /** Your guns, in here. */
  fire(volley: Volley, pilot: Flight) {
    if (this.state.stage !== 'running') return
    const { camera, forward, rotation } = pilot, aim = camera.position.clone().addScaledVector(forward, 1500), up = new Vector3(0, 1, 0).applyQuaternion(rotation)
    const { fan, spread, size } = volley, part = splay(spread, fan, up, shotTightness)
    for (let shot = 0; shot < fan; shot++) {
      const from = new Vector3((this.barrel++ % 2 ? 1 : -1) * 4.4, 0, -4).applyQuaternion(rotation).add(pilot.position)
      const way = part(aim.clone().sub(from).normalize(), shot), body = new THREE.Mesh(streak, streakLook)
      body.scale.set(.7 * Math.sqrt(size), .7 * Math.sqrt(size), 90)
      body.position.copy(from)
      body.lookAt(from.clone().add(way))
      this.kit.group.add(body)
      this.shots.push({ body, way, speed: shotSpeed + this.state.tow, left: shotLife, volley, hit: new Set() })
    }
  }

  /** Everything a shot can hit right now. */
  private marks(time: number): Mark[] {
    const { state } = this, marks: Mark[] = [], { sound, effects } = this.kit
    if (state.stage !== 'running') return marks
    for (const made of this.machines) {
      const { gate, body, spin, spiders, door, valve, spent } = made
      if (spent || gate.at < state.along || gate.at > state.along + 3400 || (gate.kind !== 'flock' && !door && !valve) || this.hidden(state.along, gate.at)) continue
      if (gate.kind === 'pipe' && valve) {
        const at = body.localToWorld(new Vector3(...valveAt(gate, time, dartOf(valve, time)), 0))
        marks.push({ at, radius: valveRadius, hit: damage => {
          valve.hits -= damage
          spin?.scale.setScalar(1.3)
          effects.spray(at, 10, 1.2)
          sound.play('hit')
          if (valve.hits > 0) return false
          made.spent = true
          this.shotOut++
          effects.burst(at, this.turnOn, 240)
          effects.spray(at, 60, 2.4)
          sound.play('slam')
          this.kit.tore()
          return true
        } })
      }
      if (gate.kind === 'flock') spiders.forEach((spider, index) => {
        if (!spider.visible) return
        const at = body.localToWorld(new Vector3(...perch(gate, index, time), 0))
        marks.push({ at, radius: spiderHalf, hit: () => {
          spider.visible = false
          effects.burst(at, this.turnOn, 90)
          effects.spray(at, 26, 1.6)
          sound.play('kill')
          this.kit.downed()
          if (++this.bagged % spidersPerCell === 0) this.owed++
          return true
        } })
      })
      if (door && door.open === 0) {
        const { latch } = door, at = body.localToWorld(new Vector3(0, 0, 20))
        marks.push({ at, radius: latchRadius, hit: damage => {
          latch.hits -= damage
          latch.body.scale.setScalar(1.35)
          effects.spray(at, 10, 1.2)
          sound.play('hit')
          if (latch.hits > 0) return false
          latch.body.visible = false
          door.open = .01
          effects.burst(at, this.turnOn, 200)
          effects.spray(at, 50, 2.2)
          sound.play('kill')
          sound.play('bank')
          this.kit.downed()
          return true
        } })
      }
    }
    return marks
  }

  /** Whether a bend of the bore stands between the ship and what is `at` so far along: shots do not go through walls. */
  private hidden(along: number, at: number) {
    const { track } = this, steps = 6
    if (!track) return true
    const from = this.on.clone().applyMatrix4(this.group.matrixWorld.clone().invert()), to = new Vector3(), turn = new Quaternion(), middle = new Vector3(), off = new Vector3()
    const centre = (far: number, out: THREE.Vector3) => {
      track.at(far, out, turn)
      const { x, y, wide } = track.shape(far)
      out.add(off.set(x, y, 0).applyQuaternion(turn))
      return wide
    }
    centre(at, to)
    for (let step = 1; step < steps; step++) {
      const wide = centre(along + (at - along) * step / steps, middle)
      if (off.lerpVectors(from, to, step / steps).distanceTo(middle) > wide + 20) return true
    }
    return false
  }

  /** Flies your shots on, and lands them. */
  private fly(time: number, delta: number) {
    if (!this.shots.length) return
    const marks = this.marks(time), ship = this.where ? this.at.copy(this.on) : null, path = new THREE.Line3(), near = new Vector3()
    this.shots = this.shots.filter(shot => {
      const { body, way, volley } = shot
      path.start.copy(body.position)
      path.end.copy(body.position).addScaledVector(way, shot.speed * delta)
      const met = marks.filter(mark => {
        path.closestPointToPoint(mark.at, true, near)
        return near.distanceTo(mark.at) < mark.radius + 2 * volley.size + (ship ? ship.distanceTo(mark.at) * shotPity : 0)
      }).sort((a, b) => a.at.distanceToSquared(path.start) - b.at.distanceToSquared(path.start))
      for (const mark of met) {
        marks.splice(marks.indexOf(mark), 1)
        if (mark.hit(volley.damage) && volley.pierce) continue
        body.removeFromParent()
        return false
      }
      body.position.copy(path.end)
      shot.left -= delta
      if (shot.left > 0) return true
      body.removeFromParent()
      return false
    })
  }

  /** Something bursts where the ship is: `hoops` rings of light flung wide, and splinters. */
  private pop(color: number, size: number, hoops: number, splinters: number) {
    for (let index = 0; index < hoops; index++) {
      this.throwBit(popHoop, color, { x: 0, y: 0, driftX: 0, driftY: 0, ahead: 26 + index * 16, lag: 30 + 26 * index, life: .42 + .1 * index, from: size * .5, to: size * (1.5 + .45 * index) })
    }
    for (let index = 0; index < splinters; index++) {
      const way = Math.random() * tau, fast = size * (1 + 2.6 * Math.random())
      this.throwBit(splinter, index % 3 ? color : 0xffffff, { x: 0, y: 0, driftX: fast * Math.cos(way), driftY: fast * Math.sin(way), ahead: 14 + 34 * Math.random(), lag: 20 + 90 * Math.random(), life: .35 + .35 * Math.random(), from: .6 + 1.3 * Math.random(), to: 0 })
    }
  }

  /** Sparks off something touched on the side `x`, `y` points to, or all round for 0, 0. */
  private scatter(color: number, count: number, x: number, y: number) {
    for (let index = 0; index < count; index++) {
      const way = Math.random() * tau, fast = 14 + 40 * Math.random()
      this.throwBit(splinter, index % 3 ? color : 0xfff0c8, { x: x * 6, y: y * 6, driftX: fast * Math.cos(way) - x * 26, driftY: fast * Math.sin(way) - y * 26, ahead: 2 + 6 * Math.random(), lag: -20 + 90 * Math.random(), life: .25 + .3 * Math.random(), from: .35 + .5 * Math.random(), to: 0 })
    }
  }

  private throwBit(shape: THREE.BufferGeometry, color: number, how: Omit<Bit, 'body' | 'age'>) {
    if (this.bits.length > 260) return
    const body = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
    body.scale.setScalar(how.from)
    body.visible = false
    this.kit.group.add(body)
    this.bits.push({ ...how, body, age: 0 })
  }

  /** Takes down every shot and every piece of every burst. */
  private clear() {
    for (const { body } of this.shots) body.removeFromParent()
    for (const { body } of this.bits) {
      body.removeFromParent()
      body.material.dispose()
    }
    this.shots = []
    this.bits = []
  }

  /** In the chamber: free flight round her furnace. Four locks hold it shut; then there is only it, and you. */
  private siege(time: number, pilot: Flight) {
    const { effects, sound } = this.kit, center = this.heartPlace(this.at)
    pilot.rush = Math.max(0, pilot.rush - .02)
    pilot.tow = 0
    const off = this.spot.subVectors(pilot.position, center), out = off.length()
    if (out > chamber - 14) {
      off.normalize()
      pilot.position.copy(center).addScaledVector(off, chamber - 14)
      pilot.glance(off.clone().negate())
    }
    const holding = this.locks.filter(lock => !lock.off)
    if (!pilot.drilling) return
    if (!holding.length) {
      if (out > 136) return
      this.state = { stage: 'over' }
      effects.burst(center, pilot.camera.quaternion, 420)
      effects.spray(center, 140, 2.4)
      sound.play('slam')
      return
    }
    for (const lock of holding) {
      lock.body.getWorldPosition(this.on)
      if (this.on.distanceTo(pilot.position) > lockSize + 18) continue
      lock.off = true
      lock.body.visible = lock.chain.visible = false
      effects.burst(this.on, pilot.camera.quaternion, 170)
      effects.spray(this.on, 70, 1.7)
      sound.play('slam')
      sound.play('kill')
      pilot.refund()
      pilot.impact(1.6)
      const [next] = holding.filter(other => other !== lock).map(other => other.body.getWorldPosition(new Vector3()).sub(pilot.position)).sort((a, b) => a.length() - b.length())
      // On to the next, if you are anywhere near facing it.
      if (next) pilot.bend(next.normalize(), .9)
      else {
        // The last of them: everything stops, and she waits.
        sound.play('plead')
        pilot.stall()
        pilot.refuel()
      }
      return
    }
  }

  /** Everything that moves. */
  private stir(time: number, delta: number, pilot: Flight) {
    const { state, track } = this
    for (; this.owed > 0; this.owed--) pilot.refund()
    const pace = Math.max(1, pilot.tow + this.own), here = state.stage === 'running' ? state.along : 0
    for (const { gate, body, spin, spiders, door, valve, mid, spent } of this.machines) {
      body.visible = !spent
      if (door) {
        if (door.open > 0) door.open = Math.min(1, door.open + doorRate * delta)
        spread(door)
        const { body: latch, hits } = door.latch
        latch.scale.setScalar(MathUtils.damp(latch.scale.x, 1, 12, delta))
        // Its hoop closes in on it as you shoot it down, like a valve's.
        latch.children[0].scale.setScalar(MathUtils.lerp(.62, 1, Math.max(0, hits) / latchHits))
      }
      if (gate.kind === 'flock') spiders.forEach((spider, index) => {
        const [x, y] = perch(gate, index, time)
        spider.position.set(x, y, 0)
        spider.rotation.set(.12 * Math.sin(time * 5 + index), .16 * Math.sin(time * 3.1 + index * 2), .22 * Math.sin(time * 2.3 + index * 1.7))
      })
      if (!spin) continue
      if (gate.kind === 'pipe' && valve) {
        const wait = (gate.at - here) / pace, { habit } = gate
        if (habit.does === 'bolt' && track && state.stage === 'running' && wait > 0) {
          const from = gate.at - boltedBack(habit, wait), { x, y } = track.shape(from)
          track.at(from, body.position, body.quaternion)
          body.position.add(this.spot.set(x, y, 0).applyQuaternion(body.quaternion))
        }
        if (habit.does === 'dodge' && !valve.dart && state.stage === 'running' && wait < dodgeAt) {
          // Away from wherever you are along the pipe, unless the wall is too close that way.
          const cos = Math.cos(gate.lie), sin = Math.sin(gate.lie), is = gate.x * cos + gate.y * sin, you = (state.x - mid.x) * cos + (state.y - mid.y) * sin
          const wall = Math.sqrt(Math.max(0, (track!.shape(gate.at).wide - valveRadius) ** 2 - (gate.x * sin - gate.y * cos) ** 2))
          const far = MathUtils.mapLinear(MathUtils.clamp(pace, 420, 1000), 420, 1000, ...dartFar)
          const away = you > is ? -1 : 1, reach = (way: number) => MathUtils.clamp(is + way * far, -wall, wall) - is
          valve.dart = { to: Math.abs(reach(away)) > far * .8 ? reach(away) : reach(-away), began: time }
          this.kit.sound.play('skim')
        }
        const nervy = habit.does === 'dodge' && !valve.dart && wait < twitchAt ? 4 * Math.sin(time * 70) : 0
        spin.position.set(...valveAt(gate, time, dartOf(valve, time) + nervy), 0)
        spin.scale.setScalar(MathUtils.damp(spin.scale.x, 1, 14, delta))
        // Its hoop closes in on it as you shoot it down.
        spin.children[0].scale.setScalar(MathUtils.lerp(.7, 1, Math.max(0, valve.hits) / valveHits))
        continue
      }
      spin.rotation.z = gate.kind === 'bars' ? gate.spin * time : 0
      if (gate.kind === 'bars') spin.position.set(...slidden(gate, time), 0)
      if (gate.kind !== 'ring') continue
      // It wheels faster and opens out to meet you as you come to it.
      const soon = 1 - MathUtils.clamp((gate.at - here) / pace / .7, 0, 1)
      spin.children[1].rotation.z = time * 2.4 + soon * 3
      spin.children[2].rotation.z = -time * 3.6 - soon * 4
      spin.scale.setScalar(1 + .05 * Math.sin(time * 9 + gate.at) + .24 * soon)
    }
    if (this.shut && this.shut.open > 0) {
      this.shut.open = Math.max(0, this.shut.open - doorRate * delta)
      spread(this.shut)
    }
    for (const { spin, rate } of this.wheels) spin.rotation.z = rate * time
    // They swell as the moment comes, then flash with a tick when a dash will take: now.
    for (const sign of this.signs) {
      if (state.stage !== 'running' || !track) break
      const wait = (sign.from - state.along) / Math.max(1, pilot.tow + this.own)
      const now = wait < earlyBy && wait > -snapTime
      if (now && !sign.lit) this.kit.sound.play('tally')
      sign.lit = now
      sign.body.scale.setScalar(now ? 1.75 : MathUtils.lerp(1.3, .7, MathUtils.clamp((wait - earlyBy) / swellTime, 0, 1)))
      // Gone before it reaches you: it has said its piece, and it must never fly through your view.
      sign.body.visible = sign.at - state.along > Math.max(signClear, pace * .06)
    }
    // The burst pieces, riding along with the ship as it is drawn.
    const ship = pilot.model.ship.position
    this.bits = this.bits.filter(bit => {
      const { body, life } = bit
      bit.age += delta
      if (bit.age >= life) {
        body.removeFromParent()
        body.material.dispose()
        return false
      }
      const share = bit.age / life
      bit.x += bit.driftX * delta
      bit.y += bit.driftY * delta
      bit.ahead -= bit.lag * delta
      body.visible = true
      body.position.copy(ship).add(this.spot.set(bit.x, bit.y, -bit.ahead).applyQuaternion(this.turnOn))
      body.quaternion.copy(this.turnOn)
      body.scale.setScalar(Math.max(.01, MathUtils.lerp(bit.from, bit.to, 1 - (1 - share) ** 2)))
      body.material.opacity = (1 - share) ** 1.4
      return true
    })
    this.stirred += delta
    const span = 190 * this.spiders.length
    this.spiders.forEach(({ body, from }, index) => {
      // They come toward you, and round again.
      const along = state.stage === 'running' ? state.along : 0, at = along - 60 + MathUtils.euclideanModulo(from - along - this.stirred * 90, span)
      body.visible = state.stage === 'running' && track !== null && track.leg.kind !== 'last' && at < this.built - 40
      if (!body.visible || !track) return
      track.at(at, body.position, body.quaternion)
      const side = index * 2.4, { x, y, wide } = track.shape(at)
      body.position.add(this.spot.set(x + (wide - 12) * Math.cos(side), y + (wide - 12) * Math.sin(side), 0).applyQuaternion(body.quaternion))
      body.quaternion.multiply(this.turn.setFromAxisAngle(this.spot.set(0, 0, 1), side + Math.PI / 2))
    })
    if (!this.heart.visible) return
    const held = this.locks.filter(({ off }) => !off).length
    for (const { body, chain, axis, from, off } of this.locks) {
      if (off) continue
      body.position.copy(from).applyAxisAngle(axis, time * lockTurn)
      chain.lookAt(this.heart.localToWorld(this.spot.copy(body.position)))
      chain.scale.z = lockRide - 20
    }
    // It races while it is held, and slows right down once it is free.
    const throb = Math.exp(-3 * MathUtils.euclideanModulo(time / (held ? .82 : 1.7), 1))
    this.heart.children[1].scale.setScalar(1 + .07 * throb)
    this.heartGlow.scale.setScalar(520 + 200 * throb)
    this.heartGlow.material.color.lerp(this.heartLit.set(held ? 0xff9a3c : blue), 1 - Math.exp(-1.5 * delta))
  }

  dispose() {
    this.clear()
    for (const { body } of [...this.chunks, ...this.machines, ...this.wheels]) this.scrap(body)
    this.scrap(this.heart)
    this.scrap(this.lid)
    this.scrap(this.tail)
    if (this.shutBody) this.scrap(this.shutBody)
    this.group.removeFromParent()
  }
}
