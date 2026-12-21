import * as THREE from 'three'
import { glow, Hull } from './models'
import { Drift } from './drift'
import { freighter, type Solids } from './freighter'
import type { Level } from './levels'

const { Vector3, Matrix4, Quaternion, MathUtils } = THREE
/** The fight happens around this point; swarm routes and orb beacons are laid out in its frame. */
export const arena = new Vector3(229, 26, -333)
const arenaScale = 1.82
const tilt = new Matrix4().makeRotationZ(-.29).multiply(new Matrix4().makeRotationY(.39))
export const arenaFrame = tilt.clone().scale(new Vector3().setScalar(arenaScale)).setPosition(arena)
export const relayRadius = 7.5 * arenaScale
export const relayNormal = new Vector3(0, 0, 1).transformDirection(arenaFrame)
/** Level 1 approach: the station looks the same size as before, but is six times bigger and six times farther. */
const stationScale = arenaScale * 6
/** The station hub's radius and half its length, in the station's own units. */
const hubRadius = 24
const hubHalfLength = 73
const planetRange = 34000
/** Everything out by the station is pushed this many times farther and made this many times bigger, which looks identical but keeps it behind anything you can reach. */
const farPush = 2
/** Unit direction from the start point to the station. */
export const stationBearing = arena.clone().normalize().multiplyScalar(3150).setY(-120).normalize()
/** Radians per second: one turn takes about five minutes, slow enough to read as enormous. */
const stationSpin = .02
const stationFrame = tilt.clone().scale(new Vector3().setScalar(stationScale)).setPosition(arena.clone().normalize().multiplyScalar(3150).setY(-120))
const tau = Math.PI * 2

export class Obstacles {
  readonly relays: THREE.Vector3[] = []
  private boxes: { inverse: THREE.Matrix4; rotation: THREE.Quaternion; bounds: THREE.Box3 }[] = []
  private rocks: THREE.Sphere[] = []
  private local = new Vector3()
  private normal = new Vector3()
  private ray = new THREE.Ray()
  private fatRock = new THREE.Sphere()
  private fatBox = new THREE.Box3()

  box(frame: THREE.Matrix4, width: number, height: number, depth: number) {
    const center = new Vector3(), rotation = new Quaternion(), scale = new Vector3()
    frame.decompose(center, rotation, scale)
    const extent = new Vector3(width, height, depth).multiply(scale).multiplyScalar(.5)
    const bounds = new THREE.Box3(extent.clone().negate(), extent)
    this.boxes.push({ bounds, inverse: new Matrix4().makeRotationFromQuaternion(rotation).setPosition(center).invert(), rotation })
  }

  /** The returned sphere is live: moving its center moves the collision. */
  rock(center: THREE.Vector3, radius: number) {
    const sphere = new THREE.Sphere(center, radius)
    this.rocks.push(sphere)
    return sphere
  }

  /**
   * How far a ray travels before hitting something, up to `max`. A `margin` fattens every obstacle by
   * that much, which answers "would a body this wide fit?" Obstacles the origin is already within
   * `margin` of are tested at their true size, so a body touching a wall can still see its way off it.
   */
  distance(origin: THREE.Vector3, direction: THREE.Vector3, max: number, margin = 0) {
    const hit = this.local
    this.ray.set(origin, direction)
    for (const rock of this.rocks) {
      let target = rock
      if (margin && rock.center.distanceTo(origin) > rock.radius + margin) {
        target = this.fatRock
        target.center.copy(rock.center)
        target.radius = rock.radius + margin
      }
      if (this.ray.intersectSphere(target, hit)) max = Math.min(max, hit.distanceTo(origin))
    }
    for (const { bounds, inverse } of this.boxes) {
      this.ray.set(origin, direction).applyMatrix4(inverse)
      let target = bounds
      if (margin && !this.fatBox.copy(bounds).expandByScalar(margin).containsPoint(this.ray.origin)) target = this.fatBox
      if (this.ray.intersectBox(target, hit)) max = Math.min(max, hit.distanceTo(this.ray.origin))
    }
    return max
  }

  repel(position: THREE.Vector3, velocity: THREE.Vector3, radius: number) {
    let nearest = Infinity
    const push = (gap: number) => {
      nearest = Math.min(nearest, gap)
      if (gap >= radius) return
      this.normal.normalize()
      position.addScaledVector(this.normal, radius - gap)
      velocity.addScaledVector(this.normal, -1.22 * Math.min(0, velocity.dot(this.normal)))
    }
    for (const rock of this.rocks) push(this.normal.subVectors(position, rock.center).length() - rock.radius)
    for (const { bounds, inverse, rotation } of this.boxes) {
      this.local.copy(position).applyMatrix4(inverse)
      bounds.clampPoint(this.local, this.normal)
      this.normal.subVectors(this.local, this.normal)
      const gap = this.normal.length()
      if (gap < radius) this.normal.applyQuaternion(rotation)
      push(gap)
    }
    return nearest
  }
}

/**
 * Sets each star's brightness from the nebula behind it: full inside bright gas, faint in empty sky.
 * Stars stay invisible until the nebula image has been read, so there is never a flash of uniform stars.
 */
function dimOutsideNebula(stars: THREE.BufferGeometry, path: string) {
  const image = new Image()
  image.onload = () => {
    const width = 256, height = 128
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0, width, height)
    const pixels = context.getImageData(0, 0, width, height).data
    const light = new Float32Array(width * height)
    for (let index = 0; index < light.length; index++) {
      light[index] = .2126 * pixels[index * 4] + .7152 * pixels[index * 4 + 1] + .0722 * pixels[index * 4 + 2]
    }
    const ranked = Float32Array.from(light).sort()
    const empty = ranked[Math.floor(ranked.length * .65)], gas = ranked[Math.floor(ranked.length * .93)]
    const position = stars.getAttribute('position'), color = stars.getAttribute('color')
    const direction = new Vector3()
    for (let index = 0; index < position.count; index++) {
      direction.fromBufferAttribute(position, index).normalize()
      // Inverse of the sky dome's SphereGeometry mapping (phiStart -π/2, mirrored on x).
      const u = ((Math.atan2(direction.z, direction.x) + Math.PI / 2) / tau % 1 + 1) % 1
      const v = Math.acos(MathUtils.clamp(direction.y, -1, 1)) / Math.PI
      const sample = light[Math.min(height - 1, Math.floor(v * height)) * width + Math.min(width - 1, Math.floor(u * width))]
      const brightness = .03 + .97 * MathUtils.smoothstep(sample, empty, gas) ** 1.6
      color.setXYZ(index, brightness, brightness, brightness)
    }
    color.needsUpdate = true
  }
  image.src = path
}

/**
 * Pushes scenery into the background: darkens it as if in the planet's shadow and lifts it toward
 * the nebula haze, while lit windows and beacons stay bright so the silhouette still reads.
 */
function recede(group: THREE.Object3D) {
  group.traverse(child => {
    if (!(child instanceof THREE.Mesh || child instanceof THREE.Sprite)) return
    child.material = child.material.clone()
    child.material.fog = false
    if (child.material instanceof THREE.MeshLambertMaterial) {
      child.material.color.multiplyScalar(.2)
      child.material.emissive.set(haze)
    } else if (child.material instanceof THREE.MeshBasicMaterial) {
      child.material.color.lerp(haze, .3)
    }
  })
}

const haze = new THREE.Color(0x18213d)

function space(random: () => number) {
  const sky = new THREE.Group()
  const texture = (path: string) => {
    const image = new THREE.TextureLoader().load(path)
    image.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshBasicMaterial({ map: image, depthWrite: false, fog: false })
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3200, 72, 48, -Math.PI / 2), texture('/veil.webp'))
  dome.material.side = THREE.BackSide
  dome.scale.x = -1
  dome.renderOrder = -4
  sky.add(dome)
  const stars = new THREE.BufferGeometry()
  const vertices = []
  for (let index = 0; index < 4400; index++) {
    const angle = random() * tau, height = random() * 2 - 1
    const radial = Math.sqrt(1 - height * height)
    vertices.push(2400 * radial * Math.sin(angle), 2400 * height, 2400 * radial * Math.cos(angle))
  }
  stars.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  stars.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(vertices.length).fill(0), 3))
  dimOutsideNebula(stars, '/veil.webp')
  const pinpoints = new THREE.Points(stars, new THREE.PointsMaterial({ size: 1.25, sizeAttenuation: false, fog: false, depthWrite: false, color: 0xb4dfff, vertexColors: true }))
  pinpoints.renderOrder = -3
  sky.add(pinpoints)
  // The planet sits far beyond the station so the station always draws in front of it.
  const planet = new THREE.Mesh(new THREE.PlaneGeometry(2100, 2100).scale(planetRange / 1590, planetRange / 1590, 1), texture('/aurelia.webp'))
  planet.position.set(-.96, .61, -1).setLength(planetRange)
  planet.lookAt(0, 0, 0)
  planet.material.transparent = true
  planet.renderOrder = -2
  sky.add(planet)
  return sky
}

export function plateMetal() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')!
  const random = MathUtils.seededRandom
  context.fillStyle = '#262834'
  context.fillRect(0, 0, 256, 256)
  for (let top = 0; top < 256; top += 64) {
    for (let left = 0; left < 256;) {
      const width = Math.min(256 - left, (1 + Math.floor(random() * 4)) * 32)
      context.fillStyle = '#f5f7ff'
      context.fillRect(left + 2, top + 2, width - 3, 61)
      const shade = Math.floor(158 + random() * 74)
      context.fillStyle = `rgb(${shade},${shade},${shade})`
      context.fillRect(left + 4, top + 4, width - 5, 59)
      context.fillStyle = '#454653'
      for (const offset of [6, width - 7]) {
        context.fillRect(left + offset, top + 6, 2, 2)
        context.fillRect(left + offset, top + 56, 2, 2)
      }
      if (random() < .4) {
        for (let slot = 0; slot < 6; slot++) context.fillRect(left + 8, top + 16 + slot * 5, width * .42, 3)
      }
      context.fillStyle = '#32323866'
      context.fillRect(left + 2, top + 60, width - 3, 3)
      left += width
    }
  }
  const pixels = context.getImageData(0, 0, 256, 256)
  for (let index = 0; index < pixels.data.length; index += 4) {
    const grain = (random() - .5) * 60
    for (let channel = 0; channel < 3; channel++) pixels.data[index + channel] += grain
  }
  context.putImageData(pixels, 0, 0)
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.NearestFilter
  return new THREE.MeshLambertMaterial({ map, vertexColors: true, flatShading: true })
}

/**
 * Distant scenery only: no collision and no fog. It hangs in the sky rather than the world, so it
 * never shifts or grows as you fly, the way a planet doesn't; that is what makes it read as out of reach.
 * Returns a function that turns it slowly on its axis.
 */
function buildStation(sky: THREE.Group, random: () => number, distant: boolean) {
  const group = new THREE.Group()
  const hull = new Hull()
  const moon = 0xa1afa7, pale = 0xcbd2c9, iron = 0x627172, ink = 0x161d28, ember = 0xf3752a, blue = 0x4dcbdc
  const base = stationFrame
  const segments = 32
  for (let index = 0; index < segments; index++) {
    const frame = base.clone().multiply(new Matrix4().makeRotationZ(tau * index / segments))
    const section = (distance: number, depth = 0) => frame.clone().multiply(new Matrix4().makeTranslation(0, distance, depth))
    const dock = index % 4 === 0
    hull.frame = section(126)
    hull.box(ink, [0, 0, 0], [25.4, 19, 28])
    hull.box(iron, [0, 0, 0], [23.6, 22, 23])
    for (const side of [-1, 1]) {
      hull.box(moon, [0, 5, side * 13.1], [24.6, 11, 5])
      hull.box(blue, [0, -1.8, side * 14.2], [24.8, 1.05, 1.4], true)
      hull.box(iron, [0, -5.2, side * 13.6], [23.5, 3, 2])
      hull.box(pale, [0, -9, side * 13.5], [22.9, 3.4, 4.5])
      hull.box(blue, [0, -10.7, side * 8.5], [22.8, 1, 1.6], true)
      for (let panel = 0; panel < 4; panel++) {
        const across = panel * 6 - 9
        const shade = random() > .45 ? pale : moon
        hull.box(shade, [across, 6, side * 15.7], [5.75, 7.8, .8 + random()])
        hull.box(random() < .25 ? iron : shade, [across, 11.2, side * 6.1], [5.7, random() * 3 + 1, 8.8])
        hull.box(ink, [across, 3.8, side * 16.6], [4.5, 1.8, .46])
        for (let pane = 0; pane < 3; pane++) {
          hull.box(random() > .35 ? 0xb5edff : 0xffac4b, [across - 1.45 + pane * 1.45, 3.8, side * 16.91], [.83, .64, .3], true)
        }
      }
    }
    if (dock) {
      hull.box(iron, [0, 0, 0], [18, 32, 42])
      hull.box(pale, [0, 0, 0], [14, 34, 45])
      hull.box(ember, [0, 0, 0], [7, 34.3, 45.5])
      hull.box(ink, [0, 0, 24], [14.4, 21, 6])
      hull.cylinder(iron, [0, 0, 27.5], 10.5, 3, false, 12, 9.5)
      hull.cylinder(0x5dffd3, [0, 0, 29.2], 9, .6, true, 12)
      hull.cylinder(ink, [0, 0, 29.7], 8.3, 1.2, false, 12)
      for (let brace = 0; brace < 4; brace++) {
        const angle = tau * (brace + .5) / 4
        const arm = (distance: number, depth: number): [number, number, number] => [Math.cos(angle) * distance, Math.sin(angle) * distance, depth]
        hull.box(moon, arm(9, 29), [2.7, 3.8, 7], false, [0, 0, angle])
        hull.box(0x88ffda, arm(9, 32.6), [1.4, 3, .4], true, [0, 0, angle])
      }
      for (let antenna = -1; antenna <= 1; antenna++) {
        const size = antenna === 0 ? 26 : 12
        hull.box(iron, [antenna * 5, 16 + size / 2, 0], [1.8, size, 2.2])
        hull.box(0xff481e, [antenna * 5, 16 + size, 0], [2, 2, 2], true)
      }
      glow(group, 0xff360c, 15 * stationScale, new Vector3(0, 42, 0).applyMatrix4(hull.frame).toArray())
    }
    if (index % 8 === 0) {
      hull.frame = section(67)
      hull.box(iron, [0, 0, 0], [12, 100, 13])
      hull.box(ink, [0, 0, 0], [6, 100, 15])
      hull.box(blue, [0, 0, 0], [1, 100, 15.4], true)
      for (let row = -3; row <= 3; row++) {
        hull.box(moon, [0, row * 13, 0], [14, 5, 16])
      }
    }
  }
  hull.frame = base
  hull.cylinder(iron, [0, 0, 0], 24, 146, false, 12)
  for (let index = -3; index <= 3; index++) {
    const width = index === 0 ? 41 : 32 - Math.abs(index) * 2
    hull.cylinder(index === 2 ? ember : moon, [0, 0, index * 19], width, 12, false, 12, width - 2)
    hull.cylinder(ink, [0, 0, index * 19 + 8], width - 1, 4.8, false, 12)
    hull.cylinder(blue, [0, 0, index * 19 + 8], width - .9, .78, true, 12)
  }
  hull.cylinder(ink, [0, 0, 74], 21, 7, false, 12)
  hull.cylinder(0xff5013, [0, 0, 78], 14, 2, true, 12)
  hull.cylinder(0xffedb8, [0, 0, 79], 9, 2, true, 12)
  glow(group, 0xff5912, 84 * stationScale, new Vector3(0, 0, 84).applyMatrix4(base).toArray())
  const assembly = hull.build(plateMetal())
  const skin = assembly.children[0] as THREE.Mesh
  const position = skin.geometry.getAttribute('position')
  const normal = skin.geometry.getAttribute('normal')
  const coords = []
  for (let index = 0; index < position.count; index++) {
    const across = Math.abs(normal.getX(index)), up = Math.abs(normal.getY(index)), depth = Math.abs(normal.getZ(index))
    coords.push((across > Math.max(up, depth) ? position.getZ(index) : position.getX(index)) / 19,
      (up > Math.max(across, depth) ? position.getZ(index) : position.getY(index)) / 19)
  }
  skin.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2))
  group.add(assembly)
  if (distant) recede(group)
  sky.add(group)
  // The hull is built in place, so it turns about its own axis through its own center.
  const center = new Vector3().setFromMatrixPosition(stationFrame)
  const axis = new Vector3(0, 0, 1).transformDirection(stationFrame)
  const there = new Matrix4().makeTranslation(center), back = new Matrix4().makeTranslation(center.clone().negate())
  group.matrixAutoUpdate = false
  let angle = 0
  return (delta: number) => {
    angle += delta * stationSpin
    group.matrix.copy(there).multiply(new Matrix4().makeRotationAxis(axis, angle)).multiply(back)
  }
}

/**
 * Shuttle traffic: pinpoint lights crawling along lanes between the station and its freighters.
 * Ships reduced to dots are what tell the eye how big and how far away everything out there is.
 */
function buildTraffic(sky: THREE.Group, random: () => number) {
  const station = new Vector3().setFromMatrixPosition(stationFrame)
  const ends = [...parked.map(({ offset }) => new Vector3(...offset).add(station)), new Vector3(-2600, 700, -1500).add(station), new Vector3(2200, -500, 2600).add(station)]
  const tints = [0xffe2b0, 0x8fe9ff, 0xffb14d].map(color => new THREE.Color(color))
  const shuttles = Array.from({ length: 44 }, (_, index) => ({
    end: ends[index % ends.length],
    // Each keeps to its own thread of the lane, and half fly the other way.
    drift: new Vector3().randomDirection().multiplyScalar(18 + random() * 50),
    progress: random(),
    pace: (.006 + random() * .008) * (index % 2 ? -1 : 1),
  }))
  const geometry = new THREE.BufferGeometry()
  const positions = new THREE.Float32BufferAttribute(new Float32Array(shuttles.length * 3), 3)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shuttles.flatMap((_, index) => tints[index % tints.length].toArray()), 3))
  const lights = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  lights.frustumCulled = false
  sky.add(lights)
  const place = new Vector3()
  return (delta: number) => {
    shuttles.forEach((shuttle, index) => {
      shuttle.progress = (shuttle.progress + shuttle.pace * delta + 1) % 1
      // Stop short of both ends so lights dock and depart instead of passing through hulls.
      place.lerpVectors(station, shuttle.end, .12 + .8 * shuttle.progress).add(shuttle.drift)
      positions.setXYZ(index, place.x, place.y, place.z)
    })
    positions.needsUpdate = true
  }
}

/** The freighter you defend, broadside to the spawn with its hangar side facing you; the swarm loops around it. */
export const hauler = new Matrix4().compose(arena, new Quaternion().setFromRotationMatrix(tilt.clone().multiply(new Matrix4().makeRotationY(-Math.PI / 2))), new Vector3(1, 1, 1))
/** Freighters parked around the distant station, relative to its center. */
const parked: { offset: [number, number, number], heading: number, size: number }[] = [
  { offset: [-1650, 260, 420], heading: .5, size: 1.5 },
  { offset: [1100, -380, 900], heading: -1.1, size: 1.3 },
  { offset: [-300, 900, -600], heading: 2.2, size: 1.7 },
]

/** The landmark you fight around, solid, plus freighters parked out by the station. */
function buildShips(level: Level, world: THREE.Group, sky: THREE.Group | null, obstacles: Obstacles, landmark: Solids) {
  const { model, colliders, rocks = [] } = level.landmark()
  model.applyMatrix4(hauler)
  world.add(model)
  landmark.colliders = colliders
  landmark.rocks = rocks
  for (const { center, radius } of rocks) obstacles.rock(new Vector3(...center).applyMatrix4(hauler), radius)
  // Orbs float where the level puts them, in the landmark's space.
  for (const orb of level.orbs ?? []) obstacles.relays.push(new Vector3(...orb).applyMatrix4(hauler))
  for (const { center, size, spin } of colliders) {
    const frame = hauler.clone().multiply(new Matrix4().makeTranslation(...center))
    if (spin) frame.multiply(new Matrix4().makeRotationX(spin))
    obstacles.box(frame, ...size)
  }
  if (!sky) return
  const station = new Vector3().setFromMatrixPosition(stationFrame)
  for (const { offset, heading, size } of parked) {
    const copy = freighter().model
    copy.position.copy(station).add(new Vector3(...offset))
    copy.rotation.set(.1, heading, -.15)
    copy.scale.setScalar(size)
    recede(copy)
    sky.add(copy)
  }
}

/** Builds one level's whole world into `scene`. Call `dispose` before building the next. */
export function buildLevel(scene: THREE.Scene, level: Level) {
  MathUtils.seededRandom(814)
  const random = () => MathUtils.seededRandom()
  const obstacles = new Obstacles()
  const sky = space(random)
  const world = new THREE.Group()
  scene.add(sky, world)
  scene.fog = new THREE.FogExp2(0x283966, level.haze ?? .00105)
  const sun = new THREE.DirectionalLight(0xffebdf, 2.44)
  sun.position.set(-4, 6, 2)
  const rim = new THREE.DirectionalLight(0x649cff, 2.1)
  rim.position.set(2, 1, -5)
  world.add(sun, rim, new THREE.HemisphereLight(0xc8deff, 0x655b97, 1.42))
  // The station and everything around it: pushed out of reach, then enlarged about the station by how close this level is.
  const far = new THREE.Group()
  const station = new Vector3().setFromMatrixPosition(stationFrame)
  far.matrixAutoUpdate = false
  let turn = (_delta: number) => {}
  let traffic = turn
  if (level.dock) {
    // You are at the station itself, so it is built for real around the landmark instead of hung in the sky:
    // its hub runs straight back from the landmark, thruster at the far end, and its end face sits just behind
    // the landmark's back wall. It is lit and fogged like everything else nearby.
    const size = level.dock.hub / hubRadius
    const center = new Vector3(-(level.dock.depth + hubHalfLength * size), 0, 0)
    const seat = hauler.clone().multiply(new Matrix4().makeTranslation(center))
    far.matrix.copy(seat).multiply(new Matrix4().makeRotationY(-Math.PI / 2)).multiply(new Matrix4().makeScale(size, size, size)).multiply(stationFrame.clone().invert())
    world.add(far)
    buildStation(far, random, false)
    // The hub is solid: one long block, a little inside its twelve-sided skin.
    obstacles.box(seat, hubHalfLength * 2 * size, level.dock.hub * 1.9, level.dock.hub * 1.9)
  } else {
    far.matrix.makeScale(farPush, farPush, farPush)
      .multiply(new Matrix4().makeTranslation(station))
      .multiply(new Matrix4().makeScale(level.loom, level.loom, level.loom))
      .multiply(new Matrix4().makeTranslation(station.clone().negate()))
    sky.add(far)
    turn = buildStation(far, random, true)
    traffic = buildTraffic(far, random)
  }
  const landmark: Solids = { colliders: [] }
  buildShips(level, world, level.dock ? null : far, obstacles, landmark)
  const belt = new Hull()
  // Loose rock keeps clear of the landmark, and of the station's hub on a level that has it.
  const reach = Math.hypot(level.envelope.x, Math.max(-level.envelope.bottom, level.envelope.top), level.envelope.z)
  const clearance = Math.max(190 * arenaScale, reach + 60)
  const toLandmark = hauler.clone().invert(), probe = new Vector3()
  const insideHub = (point: THREE.Vector3) => {
    if (!level.dock) return false
    probe.copy(point).applyMatrix4(toLandmark)
    return probe.x < -level.dock.depth + 60 && Math.hypot(probe.y, probe.z) < level.dock.hub + 80
  }
  const stone = (center: THREE.Vector3, radius: number) => {
    const rock = new THREE.IcosahedronGeometry(radius, radius > 8 ? 1 : 0)
    const vertices = rock.getAttribute('position')
    const point = new Vector3()
    for (let index = 0; index < vertices.count; index++) {
      point.fromBufferAttribute(vertices, index)
      point.multiplyScalar(.98 + Math.sin(point.x * 1.7 + point.y * 3 + point.z) * .17)
      vertices.setXYZ(index, point.x, point.y * .86, point.z)
    }
    const transform = new Matrix4().makeRotationZ(random() * tau).setPosition(center)
    belt.geometry(rock, random() > .6 ? 0x635775 : 0x47425a, transform)
    obstacles.rock(center, radius)
  }
  stone(new Vector3(-81, -24, -101), 13)
  stone(new Vector3(48, -24, -58), 6)
  for (let index = 0; index < 640; index++) {
    const angle = random() * tau, radius = 320 + random() * 540
    const center = new Vector3(Math.cos(angle) * radius, (random() - .5) * 340, Math.sin(angle) * radius)
    center.y += center.x * .31 - 52
    if (center.distanceTo(arena) > clearance && !insideHub(center)) stone(center, 1.2 + random() ** 5 * 24)
  }
  world.add(belt.build())
  // Asteroids steer clear of a sphere around the landmark, whatever its shape. None drift past the station itself.
  const drift = level.dock ? null : new Drift(world, obstacles, random, new THREE.Sphere(arena, reach + 25))
  /** Everything in the level that moves on its own: asteroids, the station's turn, shuttle traffic. */
  const scenery = {
    update(delta: number) {
      drift?.update(delta)
      turn(delta)
      traffic(delta)
    },
  }
  scenery.update(0)
  const dispose = () => {
    scene.remove(sky, world)
    for (const root of [sky, world]) {
      root.traverse(child => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Points) child.geometry.dispose()
      })
    }
  }
  return { sky, obstacles, scenery, dispose, solids: landmark }
}
