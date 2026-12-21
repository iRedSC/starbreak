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
  /** Orbs: where each one's centre is and which way it faces out from its mount, in world space. */
  readonly relays: { center: THREE.Vector3, facing: THREE.Vector3 }[] = []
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

  /** How many solid rocks there are; each one is tested by every ray and every push. */
  get rockCount() {
    return this.rocks.length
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

/** A seeded generator of its own, so new scenery never shifts what the shared one hands everything older. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let mix = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix
    return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296
  }
}

/** Width of the planet picture, in sky units, as it hangs from the freighter lane. */
const planetWidth = 2100 * planetRange / 1590
/** Where the globe sits in the planet picture and how big it is, as fractions of the picture's width (measured from the image). */
const globe = { x: .0039, y: -.0036, radius: .4004 }
/** How big the globe looks from the freighter lane: the tangent of the angle from its centre to its edge. */
const globeSpread = globe.radius * planetWidth / planetRange
/**
 * Nothing of the planet or its ring is drawn farther than this many times `planetRange`, which keeps all of it
 * inside the camera's far limit (60,000) however close the planet comes.
 */
const planetDepthCap = 1.7

/**
 * Moves a point of the flat planet picture, given in the planet frame (`z` is -`planetRange`), to where it hangs
 * for a planet `size` times larger than from the freighter lane. Its angle from the globe's centre grows so the
 * globe's edge widens by `size` in tangent, and the picture spreads evenly over that angle, so a near planet does
 * not smear toward its edges the way an enlarged flat picture would. At size 1 every point stays exactly where it was.
 */
export function hang(point: THREE.Vector3, size: number) {
  const center = new Vector3(globe.x * planetWidth, globe.y * planetWidth, -planetRange).normalize()
  const direction = point.clone().normalize()
  const angle = center.angleTo(direction) * Math.atan(globeSpread * size) / Math.atan(globeSpread)
  const side = direction.addScaledVector(center, -center.dot(direction))
  if (side.lengthSq() < 1e-12) side.set(1, 0, 0)
  side.normalize()
  const placed = center.multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle))
  const depth = -placed.z
  return point.copy(placed).multiplyScalar(planetRange * (depth > 1 / planetDepthCap ? 1 / depth : planetDepthCap))
}

/**
 * The planet's ring, measured in the planet's radius. It is worked out as a real ring around a real ball (x right,
 * y up, z toward you) so the near half crosses in front of the globe, the far half slips behind it, and the globe's
 * shadow falls across it where the sunlight says it should.
 */
export const ring = {
  /** Where the ring starts and ends, out from the planet's centre. */
  inner: 1.26,
  outer: 1.98,
  /** How open the ring looks: 0 is edge on, 1 face on. */
  open: .29,
  /** Which way the ring's long axis runs, in radians from level; negative dips its right end. */
  tilt: -.4,
  /** True when the near half crosses the globe's upper face, so you see the ring from a little below. */
  nearUp: true,
}
/** Where the planet's sunlight comes from, in the same frame: low on the right and from behind, matching the painted crescent. */
const sunward = new Vector3(.63, -.63, -.45).normalize()
/** The sunlight on the ring's face, in linear red, green, blue: warm like the planet's lit crescent, and dim because it lands at a low angle. */
const ringGlow = new THREE.Color(.5, .4, .31)
/** How much light reaches ring inside the globe's shadow: a little, bounced off the planet. */
const ringShadowLight = .1
/** How soft the shadow's edge is, in planet radii. */
const ringShadowEdge = .05
/** Texels across the ring's width: enough that its finest ringlets stay crisp when the planet fills the sky. */
const ringTexels = 2048

const ringAxes = () => {
  const along = new Vector3(Math.cos(ring.tilt), Math.sin(ring.tilt), 0)
  const across = new Vector3(-Math.sin(ring.tilt), Math.cos(ring.tilt), 0)
  const depth = Math.sqrt(1 - ring.open * ring.open) * (ring.nearUp ? 1 : -1)
  // The second in-plane direction: it shows on screen as `open` times `across`, and leans toward you by `depth`.
  const lean = across.clone().multiplyScalar(ring.open).setZ(depth)
  return { along, across, lean }
}

/** Light at a point near the planet, in planet radii: from `ringShadowLight` inside the globe's shadow to 1 in full sun. */
function sunlit(point: THREE.Vector3) {
  const toward = point.dot(sunward)
  if (toward >= 0) return 1
  const fromAxis = Math.sqrt(Math.max(0, point.lengthSq() - toward * toward))
  return ringShadowLight + (1 - ringShadowLight) * MathUtils.smoothstep(fromAxis, 1 - ringShadowEdge, 1 + ringShadowEdge)
}

/** Light on the ring at `angle` around it and `radius` out, from 0 in the globe's shadow to 1 in full sun. */
export function ringShade(angle: number, radius: number) {
  const { along, lean } = ringAxes()
  return sunlit(along.multiplyScalar(Math.cos(angle) * radius).addScaledVector(lean, Math.sin(angle) * radius))
}

/**
 * The ring's colour and thickness from its inner edge (first texel) to its outer edge, as sRGB red, green, blue
 * and opacity from 0 to 1: a faint dusty inner ring, a broad bright ring of ice, a wide dark gap, a rockier
 * outer ring split by a narrow gap, and one thin bright ringlet on the very edge.
 */
export function ringProfile(size = ringTexels) {
  const random = seeded(2718)
  const ripples = Array.from({ length: 56 }, () => ({ frequency: 30 + random() * 420, phase: random() * tau, weight: .2 + random() ** 2 }))
  const total = ripples.reduce((sum, { weight }) => sum + weight, 0)
  const ice = new THREE.Color(.96, .88, .75), rust = new THREE.Color(.66, .4, .29), soot = new THREE.Color(.4, .29, .27)
  const band = (at: number, from: number, to: number, soft: number) => MathUtils.smoothstep(at, from - soft, from + soft) * (1 - MathUtils.smoothstep(at, to - soft, to + soft))
  const texels = new Float32Array(size * 4)
  const color = new THREE.Color()
  for (let index = 0; index < size; index++) {
    const at = (index + .5) / size
    let ripple = 0
    for (const { frequency, phase, weight } of ripples) ripple += weight * Math.sin(at * frequency + phase)
    ripple = ripple / total * 2.6
    const faint = band(at, .02, .2, .02), broad = band(at, .2, .56, .008), outer = band(at, .61, .9, .005), edge = band(at, .945, .958, .003)
    const split = 1 - .96 * band(at, .806, .816, .002)
    // The broad ring thickens toward its outer half, the way the brightest rings do.
    const thick = .2 * faint + broad * (.72 + .26 * MathUtils.smoothstep(at, .24, .45)) + .6 * outer * split + .72 * edge
    const opacity = MathUtils.clamp(thick * (1 + .42 * ripple), 0, 1)
    const icy = MathUtils.clamp(broad * .78 + outer * .3 + edge * .8 + .55 * ripple, 0, 1)
    color.copy(rust).lerp(soot, faint).lerp(ice, icy)
    texels.set([color.r, color.g, color.b, opacity], index * 4)
  }
  return texels
}

let ringMap: THREE.CanvasTexture | null = null
/** The ring's banding as a texture, painted once and shared by every level. */
function ringTexture() {
  if (ringMap) return ringMap
  const texels = ringProfile()
  const size = texels.length / 4
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = 1
  const context = canvas.getContext('2d')!
  const image = context.createImageData(size, 1)
  for (let index = 0; index < texels.length; index++) image.data[index] = Math.round(texels[index] * 255)
  context.putImageData(image, 0, 0)
  ringMap = new THREE.CanvasTexture(canvas)
  ringMap.colorSpace = THREE.SRGBColorSpace
  ringMap.wrapS = ringMap.wrapT = THREE.ClampToEdgeWrapping
  return ringMap
}

/**
 * Half the ring, in the planet frame: the near half draws after the globe and crosses in front of it, the far half
 * draws before it and disappears behind it. The globe's shadow is baked in.
 */
function ringHalf(near: boolean, size: number) {
  const { along, across } = ringAxes()
  const unit = globe.radius * planetWidth
  const center = new Vector3(globe.x * planetWidth, globe.y * planetWidth, -planetRange)
  const arcs = 360, rings = 40
  const positions: number[] = [], coords: number[] = [], shades: number[] = [], indices: number[] = []
  const place = new Vector3()
  for (let arc = 0; arc <= arcs; arc++) {
    // From 0 to π the ring leans the way `nearUp` says, so that half is the near one when it leans toward you.
    const angle = (near === ring.nearUp ? 0 : Math.PI) + Math.PI * arc / arcs
    for (let step = 0; step <= rings; step++) {
      const reach = ring.inner + (ring.outer - ring.inner) * step / rings
      place.copy(center).addScaledVector(along, Math.cos(angle) * reach * unit).addScaledVector(across, Math.sin(angle) * reach * unit * ring.open)
      hang(place, size)
      positions.push(place.x, place.y, place.z)
      coords.push(step / rings, .5)
      const light = ringShade(angle, reach)
      shades.push(light, light, light)
      if (arc && step) {
        const corner = arc * (rings + 1) + step
        indices.push(corner - rings - 2, corner - 1, corner, corner - rings - 2, corner, corner - rings - 1)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
  geometry.setIndex(indices)
  const material = new THREE.MeshBasicMaterial({
    map: ringTexture(), color: ringGlow, vertexColors: true,
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = near ? -1.5 : -2.5
  return mesh
}

/** Which way the planet hangs from the freighter lane. */
const planetBearing = new Vector3(-.96, .61, -1).normalize()

/** The frame the planet is drawn in: centred on you, -Z toward the planet, x and y across the picture. */
function planetFrame() {
  const frame = new THREE.Object3D()
  // An object's lookAt turns its +Z toward the target, so aim it directly away from the planet.
  frame.lookAt(planetBearing.clone().negate())
  return frame
}

/** The planet and its ring, hung `size` times larger than from the freighter lane. */
function hangPlanet(sky: THREE.Group, size: number, map: THREE.Material) {
  const frame = planetFrame()
  const picture = new THREE.PlaneGeometry(planetWidth, planetWidth, 128, 128)
  const position = picture.getAttribute('position'), point = new Vector3()
  for (let index = 0; index < position.count; index++) {
    hang(point.fromBufferAttribute(position, index).setZ(-planetRange), size)
    position.setXYZ(index, point.x, point.y, point.z)
  }
  const planet = new THREE.Mesh(picture, map)
  planet.renderOrder = -2
  frame.add(planet, ringHalf(false, size), ringHalf(true, size))
  sky.add(frame)
  return frame
}

/** The direction the ring's plane faces, in the world, for a planet hung from `frame`. */
function ringUp(frame: THREE.Object3D) {
  const { along, lean } = ringAxes()
  return new Vector3().crossVectors(along, lean).normalize().applyQuaternion(frame.quaternion)
}

/** Inside the ring: where you sit out from the planet's centre, in planet radii: in the middle of the ring's wide dark gap, the lane a moonlet keeps clear. */
const ringLane = ring.inner + .585 * (ring.outer - ring.inner)
/** Half the ring sheet's thickness, in planet radii. Thinner makes the edge-on band slimmer. */
const ringSheet = .0012
/**
 * How thick the ring's material is from inside, against how opaque it looks from outside. Below 1 you see deeper
 * into the sheet, so the band fades softly from its core and the globe's shadow shows beyond the nearest ice; much
 * lower and the band thins to a bare line.
 */
const ringDensity = .03
/**
 * Where the planet hangs when you are inside its ring, seen from the landmark looking out along its +X (out of the
 * nest's gate): `side` radians round toward the landmark's +Z and `up` radians above, so its edge crosses the gate.
 * `dip` tips the ring's band that far below the gate's middle. `shadow` is how far you sit from the axis of the
 * globe's shadow, in planet radii (below 1 is inside it), and `sunSide` (1 or -1) picks which side it passes.
 */
const ringView = { side: .87, up: .17, dip: .07, shadow: 1.2, sunSide: -1 }
/** How fast the ring's specks stream past, in radians a second, for the farthest of three layers; each nearer layer is three times faster. */
const ringStream = .003

/**
 * Inside the ring, the sky is drawn by a shader on a sphere around you: rays from where you sit meet the planet
 * (its picture wrapped onto the visible face of a ball) and march through the ring's sheet, so it shows as a bright
 * band sweeping away both ways round the planet, the globe's shadow biting into it, and specks streaming past.
 */
export function inRingFrame() {
  const turn = new THREE.Matrix4().extractRotation(hauler)
  const out = new Vector3(1, 0, 0).applyMatrix4(turn), up = new Vector3(0, 1, 0).applyMatrix4(turn), aside = new Vector3(0, 0, 1).applyMatrix4(turn)
  const toward = out.clone().multiplyScalar(Math.cos(ringView.side) * Math.cos(ringView.up))
    .addScaledVector(aside, Math.sin(ringView.side) * Math.cos(ringView.up)).addScaledVector(up, Math.sin(ringView.up)).normalize()
  // The ring's plane holds you, the planet's centre and the line out of the gate, dipped a little.
  const z = toward.clone().negate()
  const band = out.clone().addScaledVector(up, -Math.tan(ringView.dip))
  band.addScaledVector(z, -band.dot(z)).normalize()
  // The sun sits low behind the planet, in the ring's plane, with the globe's shadow passing just beside you on the
  // gate's side: the band you see out of the gate dims where it runs into that shadow. The picture is turned so its
  // lit crescent faces that sun.
  const lean = Math.asin(ringView.shadow / ringLane)
  const crescent = Math.atan2(sunward.y, sunward.x) - (ringView.sunSide > 0 ? 0 : Math.PI)
  const square = new Vector3().crossVectors(z, band)
  const x = band.clone().multiplyScalar(Math.cos(crescent)).addScaledVector(square, -Math.sin(crescent))
  const y = band.clone().multiplyScalar(Math.sin(crescent)).addScaledVector(square, Math.cos(crescent))
  const normal = new Vector3(-band.dot(y), band.dot(x), 0)
  const sun = new Vector3(Math.cos(crescent + (ringView.sunSide > 0 ? 0 : Math.PI)), Math.sin(crescent + (ringView.sunSide > 0 ? 0 : Math.PI)), 0)
    .multiplyScalar(Math.sin(lean)).setZ(-Math.cos(lean))
  const toRing = new THREE.Matrix3().set(x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z)
  const worldUp = x.clone().multiplyScalar(normal.x).addScaledVector(y, normal.y).normalize()
  return { toRing, viewer: new Vector3(0, 0, ringLane), normal, sun, worldUp }
}

const inRingShader = /* glsl */ `
uniform sampler2D planetMap;
uniform sampler2D profile;
uniform mat3 toRing;
uniform vec3 viewer;
uniform vec3 ringNormal;
uniform vec3 sun;
uniform vec3 glow;
uniform vec3 globe;
uniform float inner;
uniform float outer;
uniform float sheet;
uniform float shadowLight;
uniform float shadowEdge;
uniform float time;
uniform float stream;
uniform float density;
varying vec3 place;

float hash(vec2 cell) {
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}

float sunlit(vec3 point) {
  float toward = dot(point, sun);
  if (toward >= 0.) return 1.;
  float fromAxis = sqrt(max(0., dot(point, point) - toward * toward));
  return mix(shadowLight, 1., smoothstep(1. - shadowEdge, 1. + shadowEdge, fromAxis));
}

void main() {
  vec3 ray = toRing * normalize(place - cameraPosition);
  // The planet: its picture wrapped onto the face of the ball you can see, its glow carried on past the edge.
  float along = dot(viewer, ray), gap = dot(viewer, viewer) - 1.;
  float meet = along * along - gap;
  float limb = sqrt(1. - 1. / dot(viewer, viewer));
  float hit = 1e9;
  vec2 spot;
  if (meet > 0. && -along - sqrt(meet) > 0.) {
    hit = -along - sqrt(meet);
    spot = (viewer + ray * hit).xy / limb;
  } else if (along < 0.) {
    vec3 nearest = viewer - ray * along;
    spot = normalize(nearest.xy + 1e-6) * length(nearest);
  } else {
    spot = vec2(9.);
  }
  vec2 coord = vec2(.5 + globe.x, .5 + globe.y) + spot * globe.z;
  vec4 planet = all(greaterThan(coord, vec2(0.))) && all(lessThan(coord, vec2(1.))) ? texture2D(planetMap, coord) : vec4(0.);
  // The ring: march out through the sheet until leaving it, its outer edge, or the planet.
  float rise = dot(ray, ringNormal);
  float leave = -along + sqrt(max(0., along * along - dot(viewer, viewer) + outer * outer));
  // The sheet thins away from its middle, so march until three times its half thickness above or below.
  float end = min(min(3. * sheet / max(abs(rise), 1e-5), hit), leave);
  float scatter = 1. + 1.5 * pow(max(0., dot(ray, sun)), 8.);
  vec3 light = vec3(0.);
  float clear = 1.;
  for (int index = 0; index < 48; index++) {
    float from = float(index) / 48., to = float(index + 1) / 48.;
    float near = end * from * from, far = end * to * to, span = far - near;
    vec3 point = viewer + ray * (near + far) * .5;
    float radius = length(point);
    float across = (radius - inner) / (outer - inner);
    if (across < 0. || across > 1.) continue;
    float blur = log2(max(1., abs(dot(point / radius, ray)) * span * 2048. / (outer - inner)));
    vec4 band = textureLod(profile, vec2(across, .5), blur);
    float lift = (near + far) * .5 * rise / sheet;
    float thickness = density * exp(-lift * lift) * -log(max(1. - band.a, .002)) / (1.77 * sheet);
    float catches = 1. - exp(-thickness * span);
    light += clear * catches * band.rgb * glow * sunlit(point) * scatter;
    clear *= 1. - catches;
  }
  // Specks of ice streaming past in three layers, the nearest biggest and fastest, thickest close to the sheet.
  vec3 first = normalize(viewer), second = cross(ringNormal, first);
  float height = asin(clamp(rise, -1., 1.)), around = atan(dot(ray, second), dot(ray, first));
  float pixel = length(fwidth(ray));
  float specks = 0.;
  for (int layer = 0; layer < 3; layer++) {
    float grow = pow(2., float(layer));
    float cell = .004 * grow, reach = .02 * pow(2.2, float(layer));
    vec2 grid = vec2(around + time * stream * pow(3., float(layer)), height) / cell;
    vec2 id = floor(grid);
    float seed = hash(id + float(layer) * 17.31);
    float here = step(seed, .35 * exp(-pow(height / reach, 2.)));
    vec2 center = .2 + .6 * vec2(hash(id + 3.1), hash(id + 7.7));
    float apart = length((fract(grid) - center) * cell);
    float size = cell * .06;
    specks += here * (.5 + .5 * grow / 4.) * size / (size + pixel) * (1. - smoothstep(0., size + pixel, apart));
  }
  vec3 color = light + clear * planet.rgb * planet.a + specks * glow * 2.2;
  float alpha = clamp(1. - clear * (1. - planet.a) + specks, 0., 1.);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** The whole sky beyond the stars when you are inside the ring. Call `update` each frame to stream the specks. */
function insideRing(sky: THREE.Group, map: THREE.Texture) {
  const { toRing, viewer, normal, sun } = inRingFrame()
  const material = new THREE.ShaderMaterial({
    uniforms: {
      planetMap: { value: map }, profile: { value: ringTexture() }, toRing: { value: toRing }, viewer: { value: viewer },
      ringNormal: { value: normal }, sun: { value: sun }, glow: { value: ringGlow }, globe: { value: new Vector3(globe.x, globe.y, globe.radius) },
      inner: { value: ring.inner }, outer: { value: ring.outer }, sheet: { value: ringSheet }, shadowLight: { value: ringShadowLight },
      shadowEdge: { value: ringShadowEdge }, time: { value: 0 }, stream: { value: ringStream }, density: { value: ringDensity },
    },
    vertexShader: 'varying vec3 place;\nvoid main() {\n  place = (modelMatrix * vec4(position, 1.)).xyz;\n  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.);\n}',
    fragmentShader: inRingShader,
    transparent: true, depthWrite: false, side: THREE.BackSide, premultipliedAlpha: true,
  })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(planetRange * .9, 48, 24), material)
  dome.renderOrder = -2
  sky.add(dome)
  return (delta: number) => { material.uniforms.time.value += delta }
}

function space(random: () => number, level: Level) {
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
  const planet = texture('/aurelia.webp')
  planet.transparent = true
  if (level.inRing) return { sky, ringUp: inRingFrame().worldUp, stream: insideRing(sky, planet.map!) }
  // The planet sits far beyond the station, so the station always draws in front of it.
  const frame = hangPlanet(sky, level.planet ?? 1, planet)
  return { sky, ringUp: ringUp(frame), stream: null }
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
  const { model, colliders, rocks = [], orbs = [] } = level.landmark()
  model.applyMatrix4(hauler)
  world.add(model)
  landmark.colliders = colliders
  landmark.rocks = rocks
  for (const { center, radius } of rocks) obstacles.rock(new Vector3(...center).applyMatrix4(hauler), radius)
  // Orbs sit on the mounts the landmark was built with.
  for (const { at, facing } of orbs) obstacles.relays.push({ center: new Vector3(...at).applyMatrix4(hauler), facing: new Vector3(...facing).transformDirection(hauler) })
  for (const { center, size, spin, tilt } of colliders) {
    const frame = hauler.clone().multiply(new Matrix4().makeTranslation(...center))
    if (spin) frame.multiply(new Matrix4().makeRotationX(spin))
    if (tilt) frame.multiply(new Matrix4().makeRotationZ(tilt))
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

/** A lumpy, slightly squashed rock of about `radius`. The same radius always gives the same shape. */
function lump(radius: number) {
  const rock = new THREE.IcosahedronGeometry(radius, radius > 8 ? 1 : 0)
  const vertices = rock.getAttribute('position')
  const point = new Vector3()
  for (let index = 0; index < vertices.count; index++) {
    point.fromBufferAttribute(vertices, index)
    point.multiplyScalar(.98 + Math.sin(point.x * 1.7 + point.y * 3 + point.z) * .17)
    vertices.setXYZ(index, point.x, point.y * .86, point.z)
  }
  return rock
}

/** Loose rock no more than this past the turn-back distance is solid; farther out it is scenery you can only see. */
const solidMargin = 90
/** The most solid rocks a level may hold, counting the landmark's and the drifting ones: every shot and flight path tests each, many times a frame. */
const solidBudget = 700
/** Half the asteroid belt's thickness: rock thins out above and below its middle. */
const beltDepth = 560
/** How far past the turn-back distance the belt's loose rock carries on, by which point the haze has swallowed it. */
const beltFar = 1500
/** The belt's middle, tipped the way the loose rock around the freighter lane already lies. */
const beltUp = new Vector3(-.31, 1, 0).normalize()
/** The drifting asteroids' radii in the belt: more of them, and bigger, than the usual three. */
const beltDrift = [44, 62, 34, 88, 50, 72, 38]
/** Solid rocks added per step of `rubble` above 1, and scenery rocks beyond reach. */
const beltSolids = 220
const beltScenery = 1500
const rockColors = [0x635775, 0x47425a, 0x564a5e]

/** A point in the belt between `near` and `far` from the arena center, most often near the belt's middle. */
function inBelt(random: () => number, near: number, far: number, out: THREE.Vector3, up = beltUp, depth = beltDepth) {
  const across = new Vector3(1, 0, 0).projectOnPlane(up).normalize(), along = new Vector3().crossVectors(up, across)
  for (let attempt = 0; attempt < 40; attempt++) {
    const angle = random() * tau, lean = random() * 2 - 1
    // Even across the band of the belt's disc that can reach the shell.
    const spread = Math.sqrt(MathUtils.lerp(Math.max(0, near * near - depth * depth), far * far, random()))
    out.copy(arena).addScaledVector(across, Math.cos(angle) * spread).addScaledVector(along, Math.sin(angle) * spread)
      .addScaledVector(up, depth * Math.sign(lean) * Math.abs(lean) ** 1.6)
    const distance = out.distanceTo(arena)
    if (distance >= near && distance <= far) return true
  }
  return false
}

/**
 * The asteroid belt around the fight: solid rock from the edge of the landmark's clearance out to just past where
 * you can fly, then scenery rock on into the haze. A separate seeded generator keeps older scenery exactly as it was.
 */
function fillBelt(belt: Hull, obstacles: Obstacles, { rubble, range, clearance, solids, insideHub }: {
  rubble: number, range: number, clearance: number, solids: number, insideHub: (point: THREE.Vector3) => boolean
}) {
  const random = seeded(4417)
  const solidReach = range + solidMargin
  const center = new Vector3()
  const place = (radius: number, near: number, far: number, solid: boolean) => {
    if (!inBelt(random, near + radius, far + radius, center) || insideHub(center)) return
    const transform = new Matrix4().makeRotationFromEuler(new THREE.Euler(random() * tau, random() * tau, random() * tau)).setPosition(center)
    belt.geometry(lump(radius), rockColors[Math.floor(random() * rockColors.length)], transform)
    if (solid) obstacles.rock(center.clone(), radius)
  }
  const solid = Math.max(0, Math.min(Math.round(beltSolids * (rubble - 1)), solidBudget - solids))
  for (let index = 0; index < solid; index++) {
    // Mostly gravel and boulders, with a big piece every so often.
    place(index % 9 ? 2 + random() ** 3.4 * 44 : 28 + random() * 46, clearance, solidReach, true)
  }
  const scenery = Math.round(beltScenery * (rubble - 1))
  for (let index = 0; index < scenery; index++) {
    place(index % 7 ? 3 + random() ** 3 * 52 : 40 + random() * 70, solidReach, range + beltFar, false)
  }
}

/** Where the belt's far rubble starts and ends, in sky units: past the haze, and well short of the planet. */
const bandNear = 2600
const bandFar = 14000
/** Rocks and specks of dust in the far band, per step of `rubble` above 1. */
const bandRocks = 1600
const bandDust = 9000
/** The planet size at which the far band has thinned all the way into the ring: tipped toward its plane, pale as its ice, mostly dust. */
const bandInRing = 3.2
/** How far the far band tips toward the ring's plane at `bandInRing`: 1 would lie exactly in it. */
const bandTip = .85
/** The far band's rubble and dust at `bandInRing`, in linear red, green, blue before the haze. */
const bandIce = new THREE.Color(.5, .45, .4)
const dustIce = new THREE.Color(.8, .72, .62)

/**
 * The belt seen from inside: a band of rubble right around the sky, broad overhead and narrowing to a thread at
 * the horizon, so it reads as a belt running into the distance and not a cloud around the fight. It hangs in the
 * sky like the station, so it never shifts as you fly; nearer belt rock in the world covers the join.
 */
function beltBand(rubble: number, size: number, ringPlane: THREE.Vector3) {
  const random = seeded(9091)
  const band = new THREE.Group()
  // As the planet nears, the belt thins into its ring: fewer rocks, more dust, tipped toward the ring and paler.
  const approach = MathUtils.smoothstep(size, 1, bandInRing)
  const up = beltUp.clone().lerp(ringPlane.clone().multiplyScalar(Math.sign(ringPlane.dot(beltUp)) || 1), approach * bandTip).normalize()
  const across = new Vector3(1, 0, 0).projectOnPlane(up).normalize(), along = new Vector3().crossVectors(up, across)
  const place = (out: THREE.Vector3) => {
    const angle = random() * tau, lean = random() * 2 - 1
    const distance = Math.sqrt(MathUtils.lerp(bandNear * bandNear, bandFar * bandFar, random()))
    out.copy(across).multiplyScalar(Math.cos(angle) * distance).addScaledVector(along, Math.sin(angle) * distance)
      .addScaledVector(up, beltDepth * Math.sign(lean) * Math.abs(lean) ** 1.6)
    // Farther rubble sinks into the haze.
    return MathUtils.smoothstep(distance, bandNear, bandFar)
  }
  const hull = new Hull()
  const center = new Vector3(), tint = new THREE.Color()
  for (let index = 0; index < Math.round(bandRocks * (rubble - 1) * (1 - .5 * approach)); index++) {
    const fade = place(center)
    const radius = center.length() * (.0014 + random() ** 3 * .006)
    const transform = new Matrix4().makeRotationFromEuler(new THREE.Euler(random() * tau, random() * tau, random() * tau)).setPosition(center)
    tint.set(rockColors[Math.floor(random() * rockColors.length)]).multiplyScalar(.32).lerp(bandIce, .7 * approach).lerp(haze, .3 + .55 * fade)
    hull.geometry(new THREE.IcosahedronGeometry(radius, 0), tint.getHex(), transform)
  }
  band.add(hull.build(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false, emissive: haze })))
  const dust = Math.round(bandDust * (rubble - 1) * (1 + approach))
  const specks = new Float32Array(dust * 3), shades = new Float32Array(dust * 3)
  for (let index = 0; index < dust; index++) {
    const fade = place(center)
    center.toArray(specks, index * 3)
    tint.setRGB(.42, .36, .38).lerp(dustIce, approach).multiplyScalar(.5 + random() * .7).lerp(haze, .2 + .6 * fade).toArray(shades, index * 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(specks, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
  // Drawn after the planet and its ring, since all of it is nearer.
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false }))
  points.renderOrder = -1
  band.add(points)
  return band
}

/** Inside the ring: chunks of its ice and rock out past the landmark, and motes among them. */
const ringChunks = 700
const ringMotes = 5000
/** Half the thickness of the sheet the chunks lie in, in world units: flat, like the ring itself. */
const ringChunkDepth = 70
/** Radians a second the ring's chunks turn about the fight, so they stream past the gate: about 30 a second at the nest's clearance. */
const ringDrift = .022
const iceColors = [0xd9d2c4, 0xb8aa98, 0x9c8c80]

/**
 * The ring's own material around a fight inside it: pale chunks and motes flattened into the ring's plane `up`,
 * none nearer than `clearance`, turning slowly about the fight so they stream past. Scenery only: none of it is solid.
 * Returns a function that turns it.
 */
function ringMaterial(world: THREE.Group, up: THREE.Vector3, clearance: number, range: number) {
  const random = seeded(5309)
  const group = new THREE.Group()
  group.position.copy(arena)
  const hull = new Hull(), center = new Vector3()
  for (let index = 0; index < ringChunks; index++) {
    const radius = index % 11 ? 3 + random() ** 3 * 40 : 30 + random() * 50
    if (!inBelt(random, clearance + radius, range + beltFar + radius, center, up, ringChunkDepth)) continue
    const transform = new Matrix4().makeRotationFromEuler(new THREE.Euler(random() * tau, random() * tau, random() * tau)).setPosition(center.sub(arena))
    hull.geometry(lump(radius), iceColors[Math.floor(random() * iceColors.length)], transform)
  }
  group.add(hull.build())
  const motes: number[] = []
  for (let index = 0; index < ringMotes; index++) {
    if (inBelt(random, clearance, range + beltFar, center, up, ringChunkDepth * .6)) motes.push(...center.sub(arena).toArray())
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(motes, 3))
  group.add(new THREE.Points(geometry, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xe8dccb })))
  world.add(group)
  return (delta: number) => group.rotateOnAxis(up, ringDrift * delta)
}

/** Builds one level's whole world into `scene`. Call `dispose` before building the next. */
export function buildLevel(scene: THREE.Scene, level: Level) {
  MathUtils.seededRandom(814)
  const random = () => MathUtils.seededRandom()
  const obstacles = new Obstacles()
  const { sky, ringUp: ringPlane, stream } = space(random, level)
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
    const transform = new Matrix4().makeRotationZ(random() * tau).setPosition(center)
    // Inside the ring, loose rock is the ring's pale ice and stone.
    belt.geometry(lump(radius), random() > .6 ? (level.inRing ? 0xcfc6b8 : 0x635775) : (level.inRing ? 0xa89a8c : 0x47425a), transform)
    obstacles.rock(center, radius)
  }
  // Two stones placed by hand near the fight in zone 1, left out in the belt, where the landmark sprawls over them.
  for (const [center, radius] of [[new Vector3(-81, -24, -101), 13], [new Vector3(48, -24, -58), 6]] as const) {
    if ((level.rubble ?? 1) <= 1 || center.distanceTo(arena) > clearance) stone(center, radius)
  }
  for (let index = 0; index < 640; index++) {
    const angle = random() * tau, radius = 320 + random() * 540
    const center = new Vector3(Math.cos(angle) * radius, (random() - .5) * 340, Math.sin(angle) * radius)
    center.y += center.x * .31 - 52
    if (center.distanceTo(arena) > clearance && !insideHub(center)) stone(center, 1.2 + random() ** 5 * 24)
  }
  // Inside the ring its own material takes the belt's place, so `rubble` does not apply there.
  const range = level.range ?? 780, rubble = level.inRing ? 1 : level.rubble ?? 1
  // In the belt, more asteroids drift through and they are bigger.
  const drifting = rubble > 1 ? beltDrift.slice(0, Math.min(beltDrift.length, 3 + Math.round(2 * (rubble - 1)))) : undefined
  if (rubble > 1) {
    fillBelt(belt, obstacles, { rubble, range, clearance, solids: obstacles.rockCount + (drifting?.length ?? 0), insideHub })
    sky.add(beltBand(rubble, level.planet ?? 1, ringPlane))
  }
  world.add(belt.build())
  const ringTurn = level.inRing ? ringMaterial(world, ringPlane, clearance, range) : null
  // Asteroids steer clear of a sphere around the landmark, whatever its shape. None drift past the station itself.
  const drift = level.dock ? null : new Drift(world, obstacles, random, new THREE.Sphere(arena, reach + 25), { sizes: drifting, range })
  /** Everything in the level that moves on its own: asteroids, the station's turn, shuttle traffic, the ring streaming past. */
  const scenery = {
    update(delta: number) {
      drift?.update(delta)
      turn(delta)
      traffic(delta)
      stream?.(delta)
      ringTurn?.(delta)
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
