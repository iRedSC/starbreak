import * as THREE from 'three'
import type { Point } from './choreography'
import type { Conductor, Kit, Shock } from './boss'
import type { Flight } from './flight'
import { eggSac, glow, matriarchEyes, matriarchSpinneret } from './models'
import { hauler } from './orbit'
import type { Raider } from './swarm'

const { Vector3 } = THREE

/** The fight escalates twice, as her health passes these marks. */
type Phase = 0 | 1 | 2
const phaseAt = (vigor: number): Phase => vigor > .66 ? 0 : vigor > .33 ? 1 : 2

/**
 * How each phase plays. Beats are beats of the music.
 *
 * NETS: her spiderlings fire together so their bolts arrive at the same instant as a spider web around
 * you: spokes from a hub plus rings. The cells between strands are the gaps. A faint web is drawn where
 * it will land for the whole wind-up, so you can pick a cell, run clear, or break for an orb on the rim.
 * `netEvery` is beats between nets, `netTell` the fewest beats from that faint web to the bolts landing,
 * `spokes` and `rings` its shape, `reach` how far the spokes run from the hub.
 *
 * SILK: she spits a fan of `globs` web globs from her mouth with every `silkEvery`th net, timed to reach
 * you just before that net lands. Caught, you crawl; drilling tears you free.
 *
 * EGG SACS: every `eggEvery` beats she lays `eggs` sacs that drift out into the arena, swell on the beat
 * for `ripen` beats, then each hatches `brood` spiderlings into the dance. One shot pops a sac.
 *
 * `perchEvery` is how many beats she holds a perch before gliding to the next.
 */
const acts = [
  { netEvery: 16, netTell: 6, spokes: 6, rings: [95], reach: 150, silkEvery: 2, globs: 3, eggEvery: 32, eggs: 1, ripen: 8, brood: 2, perchEvery: 32 },
  { netEvery: 12, netTell: 5, spokes: 7, rings: [80, 160], reach: 185, silkEvery: 1, globs: 3, eggEvery: 24, eggs: 2, ripen: 6, brood: 3, perchEvery: 16 },
  { netEvery: 8, netTell: 4, spokes: 8, rings: [80, 165], reach: 215, silkEvery: 1, globs: 5, eggEvery: 16, eggs: 2, ripen: 4, brood: 3, perchEvery: 16 },
] as const

/** Nothing is thrown for this many beats from the start, while you take in the nest. */
const openingGrace = 8
/** As she weakens, every net grows by up to this share on top of its phase's size. */
const netGrowth = .2
/** How far apart the bolts along a strand land. A ship needs 11 to slip between two, so a strand is a wall unless you are exact. */
const strandStep = 20
/** How far ahead of you a net is laid: this share of where you will be at landing if you hold your course. Running still beats it. */
const netLead = .55
/** The fewest spiderlings in formation that can make a net. */
const netCrew = 4
/** How fast her spiderlings' bolts fly (the same as every bug's), to time each so the whole net lands at once. */
const boltSpeed = 205
/** How long before its first bolt leaves a spiderling lights up, in seconds. */
const warning = .45
/** Seconds after landing that a net's bolts carry on before the strands snap; by then they are well past you. */
const netAfter = 1
/** Seconds the faint web takes to fade once its net has landed. */
const ghostFade = .45

/** How many beats her mouth glows before she spits. */
const silkWindup = 2
/** How many beats before a net lands her silk should reach you. */
const silkEarly = 1.5
/** Faster than your cruise (110), slower than a boost (165): holding course gets you webbed, a boost escapes. */
const silkSpeed = 150
/** She only spits when you are this close; a glob comes apart after flying this far. */
const silkReach = 720
/** Radians between neighbouring globs of a fan. */
const silkFan = .15

/** How many beats her spinneret glows before the first sac leaves; then one leaves every beat. */
const eggWindup = 2
/** A sac leaves her at this speed and glides to a stop about speed / drag out. */
const eggSpeed = 170
const eggDrag = .85
const eggSize = 7
/** How close a shot has to pass to pop a sac. Generous: shooting them is the answer. */
const eggBurst = 11

/** Spots she glides between, in the landmark's space around her anchor. She never leaves the clear water in front of the web. */
const perches: readonly Point[] = [[0, 0, 0], [25, 150, -135], [25, -145, 140], [25, 140, 150], [25, -150, -140]]
/** Her mouth, in her model's space: where silk leaves her. */
const mouth: Point = [0, -.91, 4.14]

const turn = Math.PI * 2
/** How hard something swells on each beat: 1 on the beat, fading before the next. */
const pulse = (beat: number) => Math.exp(-5 * (beat - Math.floor(beat)))

/** One bolt of a net. Each strand point is fired by one spiderling, timed to land with all the others. */
type Thread =
  | { stage: 'waiting', drone: Raider }
  | { stage: 'flying', bolt: THREE.Object3D }
  /** Its spiderling died, a slam tore it out, or it snapped after landing. */
  | { stage: 'gone' }

type Net = {
  called: number
  lands: number
  /** Where each bolt lands, one per thread. */
  points: THREE.Vector3[]
  threads: Thread[]
  /** Pairs of point indices joined by a strand of the faint web. */
  strands: [number, number][]
  ghost: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>
}

type Spit = { at: number, globs: number }
type Sac = { mesh: THREE.Object3D, velocity: THREE.Vector3, hatches: number, laid: number }

const silkLine = new THREE.LineBasicMaterial({ color: 0xdcffb0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })

/**
 * Conducts the matriarch's fight: flies her between perches and schedules her nets, silk and egg sacs,
 * all on the beat of the level's music.
 */
export class Matriarch implements Conductor {
  private lastBeat = -1
  private lastTime: number | null = null
  private phase: Phase = 0
  private nets: Net[] = []
  private netsCalled = 0
  private spits: Spit[] = []
  /** When each of the next sacs leaves her. */
  private layings: number[] = []
  private sacs: Sac[] = []
  private perch = 0
  private station = new Vector3()
  private eyes: THREE.Sprite[]
  private mouthGlow: THREE.Sprite
  private wombGlow: THREE.Sprite
  /** The spinneret's rest point in her abdomen's own space, so it follows the abdomen as it curls. */
  private spinneret = new Vector3()
  private abdomen: THREE.Object3D
  private scratch = new Vector3()
  private aim = new Vector3()
  private sphere = new THREE.Sphere()
  private touch = new Vector3()

  constructor(readonly raider: Raider, private kit: Kit) {
    const { group } = kit
    this.eyes = matriarchEyes.map(() => glow(group, 0xff3a6a, 1, [0, 0, 0], 0))
    this.mouthGlow = glow(group, 0x9dff3c, 1, [0, 0, 0], 0)
    this.wombGlow = glow(group, 0xffb347, 1, [0, 0, 0], 0)
    this.abdomen = raider.body.getObjectByName('tail') ?? raider.body
    // Measured now, at rest, so later it rides along with however the abdomen is posed.
    raider.body.updateWorldMatrix(true, true)
    this.abdomen.worldToLocal(raider.body.localToWorld(this.spinneret.set(...matriarchSpinneret)))
    raider.station = this.perchAt(0, this.station).clone()
  }

  get vigor() { return this.raider.vigor }

  private get act() { return acts[this.phase] }

  /** Where she should be at `beat`: her current perch, bobbing gently. */
  private perchAt(beat: number, out: THREE.Vector3) {
    const [x, y, z] = perches[this.perch]
    const { anchor } = this.kit
    return out.set(anchor[0] + x, anchor[1] + y + 12 * Math.sin(beat * Math.PI / 4), anchor[2] + z + 8 * Math.sin(beat * Math.PI / 8)).applyMatrix4(hauler)
  }

  /** A point in her model's space, in the world. */
  private onBody(point: Point, out: THREE.Vector3) {
    this.raider.body.updateWorldMatrix(true, true)
    return this.raider.body.localToWorld(out.set(...point))
  }

  private spinneretAt(out: THREE.Vector3) {
    this.raider.body.updateWorldMatrix(true, true)
    return this.abdomen.localToWorld(out.copy(this.spinneret))
  }

  /** The time at which beat `beat` falls, given that beat `now` falls at `time`. */
  private timeOf(beat: number, now: number, time: number) {
    return time + (beat - now) * this.kit.beatLength
  }

  update(time: number, beat: number, enemies: readonly Raider[], pilot: Flight) {
    const { raider, kit } = this
    const delta = this.lastTime === null ? 0 : Math.min(.1, time - this.lastTime)
    this.lastTime = time
    const phase = phaseAt(raider.vigor)
    if (phase !== this.phase) {
      this.phase = phase
      kit.sound.play('roar')
    }
    const whole = Math.floor(beat)
    if (whole !== this.lastBeat) {
      this.lastBeat = whole
      const act = this.act
      // On phrase boundaries she glides to her next perch.
      if (whole > 0 && whole % act.perchEvery === 0) this.perch = (this.perch + 1) % perches.length
      if (!raider.arriving && pilot.lives > 0 && whole >= openingGrace) {
        if (whole % act.netEvery === 0) this.callNet(time, beat, whole, enemies, pilot)
        if (whole % act.eggEvery === act.eggEvery / 2 + 2) this.callEggs(time, beat, whole)
      }
    }
    raider.station = this.perchAt(beat, this.station)
    for (const enemy of enemies) if (enemy.species === 'spiderling') enemy.focus = 0
    this.flyNets(time, beat)
    this.flySilk(time, pilot)
    this.flySacs(time, beat, delta, pilot)
  }

  /**
   * Lays out a net where you will be and hands its bolts to the spiderlings in formation, each a stretch
   * of strand, so killing one leaves a gap. It lands on a beat at least `netTell` beats away, later if
   * the furthest spiderling needs longer to reach it.
   */
  private callNet(time: number, beat: number, whole: number, enemies: readonly Raider[], pilot: Flight) {
    const crew = enemies.filter(enemy => enemy.species === 'spiderling' && enemy.settled && !enemy.arriving).sort((a, b) => a.slot - b.slot)
    if (crew.length < netCrew) return
    const act = this.act
    const { beatLength } = this.kit
    // A first guess at the landing, to place the net; corrected below once we know who fires.
    let landBeat = whole + act.netTell
    const center = pilot.position.clone().addScaledVector(pilot.velocity, netLead * (landBeat - beat) * beatLength)
    const facing = this.scratch.subVectors(center, this.raider.position).normalize()
    const across = new Vector3().crossVectors(facing, THREE.Object3D.DEFAULT_UP)
    if (across.lengthSq() < .01) across.set(0, 0, 1)
    across.normalize()
    const over = new Vector3().crossVectors(across, facing)
    const grow = 1 + netGrowth * (1 - this.raider.vigor)
    const twist = this.netsCalled * 1.37
    const points: THREE.Vector3[] = [center.clone()]
    const strands: [number, number][] = []
    const at = (radius: number, angle: number) => center.clone().addScaledVector(across, radius * Math.cos(angle)).addScaledVector(over, radius * Math.sin(angle))
    for (let spoke = 0; spoke < act.spokes; spoke++) {
      const angle = twist + spoke * turn / act.spokes
      let previous = 0
      for (let radius = strandStep; radius <= act.reach * grow; radius += strandStep) {
        points.push(at(radius, angle))
        strands.push([previous, points.length - 1])
        previous = points.length - 1
      }
    }
    for (const ring of act.rings) {
      const radius = ring * grow
      const count = Math.round(radius * turn / strandStep)
      const first = points.length
      for (let place = 0; place < count; place++) {
        points.push(at(radius, twist + place * turn / count))
        strands.push([first + place, first + (place + 1) % count])
      }
    }
    // Each spiderling fires one unbroken stretch of the web.
    const share = Math.ceil(points.length / crew.length)
    const threads: Thread[] = points.map((_, index) => ({ stage: 'waiting', drone: crew[Math.floor(index / share)] }))
    let longest = 0
    points.forEach((point, index) => {
      const thread = threads[index]
      if (thread.stage === 'waiting') longest = Math.max(longest, point.distanceTo(thread.drone.position) / boltSpeed)
    })
    landBeat = Math.max(landBeat, Math.ceil(beat + (longest + warning) / beatLength))
    const geometry = new THREE.BufferGeometry().setFromPoints(points)
    const ghost = new THREE.LineSegments(geometry, silkLine.clone())
    ghost.frustumCulled = false
    this.kit.group.add(ghost)
    const net: Net = { called: time, lands: this.timeOf(landBeat, beat, time), points, threads, strands, ghost }
    this.rewire(net)
    this.nets.push(net)
    this.kit.sound.play('lock')
    // Silk to catch you just before it lands, if you are close enough to reach.
    if (this.netsCalled++ % act.silkEvery === 0) {
      const mouthAt = this.onBody(mouth, this.aim)
      const range = mouthAt.distanceTo(pilot.position)
      if (range < silkReach) {
        const throwAt = Math.max(time + silkWindup * beatLength, net.lands - silkEarly * beatLength - range / silkSpeed)
        this.spits.push({ at: throwAt, globs: act.globs })
      }
    }
  }

  /** Redraws the faint web with only the strands whose both ends will still land. */
  private rewire(net: Net) {
    const index: number[] = []
    for (const [from, to] of net.strands) {
      if (net.threads[from].stage !== 'gone' && net.threads[to].stage !== 'gone') index.push(from, to)
    }
    net.ghost.geometry.setIndex(index)
  }

  private dropNet(net: Net) {
    net.ghost.removeFromParent()
    net.ghost.geometry.dispose()
    net.ghost.material.dispose()
  }

  private flyNets(time: number, beat: number) {
    const { barrage, obstacles, sound, effects } = this.kit
    let fired = false
    this.nets = this.nets.filter(net => {
      let torn = false
      net.threads.forEach((thread, index) => {
        if (thread.stage === 'waiting') {
          const { drone } = thread
          // A dead spiderling's stretch of web never comes.
          if (!drone.health) {
            net.threads[index] = { stage: 'gone' }
            torn = true
            return
          }
          const fireAt = net.lands - net.points[index].distanceTo(drone.position) / boltSpeed
          if (time >= fireAt && !drone.arriving) {
            net.threads[index] = { stage: 'flying', bolt: barrage.shoot(drone, net.points[index], obstacles) }
            fired = true
          } else if (fireAt - time < warning) drone.focus = Math.max(drone.focus, 1 - Math.max(0, fireAt - time) / warning)
        }
      })
      if (torn) this.rewire(net)
      // The faint web firms up as the net nears, throbbing on the beat, and flashes as it lands.
      const { material } = net.ghost
      if (time < net.lands) {
        const ripe = (time - net.called) / (net.lands - net.called)
        const last = net.lands - time < this.kit.beatLength ? .25 * Math.sin(time * 40) : 0
        material.opacity = Math.min(1, .1 + .45 * ripe * ripe + .15 * pulse(beat) * ripe + last)
        return true
      }
      material.opacity = .9 * Math.max(0, 1 - (time - net.lands) / ghostFade)
      if (time < net.lands + netAfter) return true
      // Well past you now: the strands snap.
      const snapping = new Set<THREE.Object3D>()
      for (const thread of net.threads) if (thread.stage === 'flying') snapping.add(thread.bolt)
      for (const at of barrage.erase(snapping)) effects.spray(at, 2, .35)
      this.dropNet(net)
      return false
    })
    if (fired) sound.play('volley')
  }

  private flySilk(time: number, pilot: Flight) {
    const { beatLength, snares, sound } = this.kit
    const from = this.onBody(mouth, this.scratch)
    let charge = 0
    this.spits = this.spits.filter(spit => {
      if (time < spit.at) {
        charge = Math.max(charge, 1 - (spit.at - time) / (silkWindup * beatLength))
        return true
      }
      if (pilot.lives > 0) {
        // Aimed where you will meet it if you hold your course, with the rest of the fan in a ring around that.
        const toPilot = this.aim.subVectors(pilot.position, from)
        const closing = silkSpeed ** 2 - pilot.velocity.lengthSq()
        const along = toPilot.dot(pilot.velocity)
        const meet = closing > 1 ? (along + Math.sqrt(along ** 2 + closing * toPilot.lengthSq())) / closing : 0
        const heading = toPilot.addScaledVector(pilot.velocity, Math.min(meet, silkReach / silkSpeed)).normalize()
        const side = new Vector3().crossVectors(heading, THREE.Object3D.DEFAULT_UP).normalize()
        const life = silkReach / silkSpeed
        snares.fling(this.raider, from, heading, silkSpeed, life)
        for (let glob = 1; glob < spit.globs; glob++) {
          const around = (glob - 1) * turn / (spit.globs - 1)
          const axis = side.clone().applyAxisAngle(heading, around)
          snares.fling(this.raider, from, heading.clone().applyAxisAngle(axis, silkFan), silkSpeed, life)
        }
        sound.play('snare')
      }
      return false
    })
    // Her mouth swells green and flickers as she gathers silk.
    this.mouthGlow.position.copy(from)
    this.mouthGlow.material.opacity = Math.min(1, charge * 1.3)
    this.mouthGlow.scale.setScalar((20 + 90 * charge) * (1 + .2 * charge * Math.sin(time * 30)))
    // Her eyes burn while a net is coming.
    let calling = 0
    for (const net of this.nets) if (time < net.lands) calling = Math.max(calling, (time - net.called) / (net.lands - net.called))
    this.eyes.forEach((sprite, index) => {
      this.onBody(matriarchEyes[index], sprite.position)
      sprite.material.opacity = Math.min(1, calling * 1.2)
      sprite.scale.setScalar(10 + 26 * calling)
    })
  }

  /** Her spinneret glows amber, then sacs leave one per beat. */
  private callEggs(time: number, beat: number, whole: number) {
    const act = this.act
    const count = Math.round(act.eggs + (1 - this.raider.vigor))
    for (let egg = 0; egg < count; egg++) this.layings.push(this.timeOf(whole + eggWindup + egg, beat, time))
    this.kit.sound.play('coil')
  }

  private flySacs(time: number, beat: number, delta: number, pilot: Flight) {
    const { group, beatLength, effects, sound, obstacles } = this.kit
    const from = this.spinneretAt(this.scratch)
    let charge = 0
    this.layings = this.layings.filter(at => {
      if (time < at) {
        charge = Math.max(charge, 1 - (at - time) / (eggWindup * beatLength))
        return true
      }
      // Out into the arena toward you, spread wide so they settle among the dance.
      const mesh = eggSac.clone()
      mesh.scale.setScalar(eggSize)
      mesh.position.copy(from)
      group.add(mesh)
      const direction = new Vector3(1, (Math.random() - .5) * 1.4, (Math.random() - .5) * 1.4).normalize().transformDirection(hauler)
      this.sacs.push({ mesh, velocity: direction.multiplyScalar(eggSpeed), hatches: Math.floor(beat) + this.act.ripen, laid: beat })
      sound.play('pod')
      return false
    })
    this.wombGlow.position.copy(from)
    this.wombGlow.material.opacity = Math.min(1, charge * 1.3)
    this.wombGlow.scale.setScalar(18 + 70 * charge)
    for (let index = this.sacs.length - 1; index >= 0; index--) {
      const sac = this.sacs[index]
      const { mesh, velocity } = sac
      const step = velocity.length() * delta
      if (step > .01 && obstacles.distance(mesh.position, this.aim.copy(velocity).normalize(), step) < step) velocity.setScalar(0)
      mesh.position.addScaledVector(velocity, delta)
      velocity.multiplyScalar(Math.exp(-eggDrag * delta))
      // It swells on every beat, harder as it ripens, and shivers through its last beat.
      const ripe = Math.min(1, (beat - sac.laid) / (sac.hatches - sac.laid))
      const shiver = sac.hatches - beat < 1 ? .08 * Math.sin(time * 50) : 0
      mesh.scale.setScalar(eggSize * (1 + ripe * .35 * pulse(beat) + ripe * .25 + shiver))
      mesh.rotation.y += delta * .6
      // Drilling straight through one pops it.
      if (pilot.drilling && mesh.position.distanceTo(pilot.position) < eggBurst + 2.3) {
        this.pop(index)
        continue
      }
      if (beat < sac.hatches) continue
      // Ripe, it hatches the moment the dance has room for even one, and keeps shivering until then.
      let born = 0
      for (; born < this.act.brood; born++) {
        const at = mesh.position.clone().add(this.aim.randomDirection().multiplyScalar(eggSize * .6))
        if (!this.kit.hatch(at)) break
      }
      if (!born) continue
      effects.spray(mesh.position, 26, .8)
      sound.play('lunge')
      mesh.removeFromParent()
      this.sacs.splice(index, 1)
    }
  }

  private pop(index: number) {
    const [{ mesh }] = this.sacs.splice(index, 1)
    this.kit.effects.spray(mesh.position, 20, .75)
    this.kit.sound.play('kill')
    mesh.removeFromParent()
  }

  shootDown(path: THREE.Ray, reach: number, pad: number) {
    let nearest = -1, distance = reach
    this.sacs.forEach(({ mesh }, index) => {
      this.sphere.set(mesh.position, eggBurst + pad)
      if (!path.intersectSphere(this.sphere, this.touch)) return
      const along = path.origin.distanceTo(this.touch)
      if (along > distance) return
      distance = along
      nearest = index
    })
    if (nearest < 0) return null
    this.pop(nearest)
    return distance
  }

  /** A slam pops sacs within its hurt radius and tears every net strand due to land within its clearing radius, even ones still on their way. */
  shock({ center, hurt, clear }: Shock) {
    for (let index = this.sacs.length - 1; index >= 0; index--) {
      if (this.sacs[index].mesh.position.distanceTo(center) <= hurt) this.pop(index)
    }
    const { barrage, effects } = this.kit
    for (const net of this.nets) {
      const erasing = new Set<THREE.Object3D>()
      let torn = false
      net.threads.forEach((thread, index) => {
        if (thread.stage === 'gone') return
        // Torn if it was due to land inside the clearing, or was flying through it (the fight already erased those).
        const inside = net.points[index].distanceTo(center) <= clear || (thread.stage === 'flying' && thread.bolt.position.distanceTo(center) <= clear)
        if (!inside) return
        if (thread.stage === 'flying') erasing.add(thread.bolt)
        net.threads[index] = { stage: 'gone' }
        torn = true
      })
      for (const at of barrage.erase(erasing)) effects.spray(at, 3, .6)
      if (torn) this.rewire(net)
    }
  }

  fall() {
    for (let index = this.sacs.length - 1; index >= 0; index--) this.pop(index)
    this.dispose()
  }

  dispose() {
    for (const net of this.nets) this.dropNet(net)
    this.nets = []
    for (const { mesh } of this.sacs) mesh.removeFromParent()
    this.sacs = []
    this.spits = []
    this.layings = []
    for (const sprite of [...this.eyes, this.mouthGlow, this.wombGlow]) {
      sprite.removeFromParent()
      sprite.material.dispose()
    }
    this.raider.station = null
  }
}
