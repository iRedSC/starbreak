import * as THREE from 'three'

type Point = [number, number, number]
const { Vector3, Color, Matrix4, Quaternion } = THREE
const cube = new THREE.BoxGeometry().toNonIndexed()
const steel = 0x485360, dark = 0x171c2b, canvas = 0xeacfa0, rust = 0xb32f13
const ochre = 0xf69a1c, pale = 0x91a1a3
const lit = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true })
const neon = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })

/** Minimum gap between same-facing coplanar box faces, in model units. */
const coplanar = .04

export class Hull {
  private surfaces = [{ vertices: [] as number[], colors: [] as number[] }, { vertices: [] as number[], colors: [] as number[] }]
  frame = new Matrix4()

  geometry(shape: THREE.BufferGeometry, color: number, transform: THREE.Matrix4, luminous = false) {
    const source = shape.getAttribute('position')
    const tint = new Color(color)
    const vertex = new Vector3()
    const output = this.surfaces[+luminous]
    for (let index = 0; index < source.count; index++) {
      vertex.fromBufferAttribute(source, index).applyMatrix4(transform).applyMatrix4(this.frame)
      output.vertices.push(vertex.x, vertex.y, vertex.z)
      output.colors.push(tint.r, tint.g, tint.b)
    }
  }

  /** Faces of unrotated boxes added since the last frame change, for coplanar detection. */
  private faces: { axis: number, sign: number, plane: number, low: number[], high: number[] }[] = []
  private facesFrame = new THREE.Matrix4()

  /**
   * Grows `size` (and shifts `center`) so none of the new box's faces sits on the same plane,
   * facing the same way, as an overlapping face added earlier under the same frame. Coplanar
   * faces z-fight; the later (detail) box always ends up just outside the earlier one.
   * Only boxes built under the current `frame` are compared.
   */
  private separate(center: number[], size: number[]) {
    if (!this.facesFrame.equals(this.frame)) {
      this.faces = []
      this.facesFrame.copy(this.frame)
    }
    const local = this.faces
    for (let axis = 0; axis < 3; axis++) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3]
      for (const sign of [-1, 1]) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const plane = center[axis] + sign * size[axis] / 2
          const clash = local.some(face => face.axis === axis && face.sign === sign && Math.abs(face.plane - plane) < coplanar
            && center[u] - size[u] / 2 < face.high[0] && center[u] + size[u] / 2 > face.low[0]
            && center[v] - size[v] / 2 < face.high[1] && center[v] + size[v] / 2 > face.low[1])
          if (!clash) break
          size[axis] += coplanar
          center[axis] += sign * coplanar / 2
        }
      }
    }
    for (let axis = 0; axis < 3; axis++) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3]
      for (const sign of [-1, 1]) {
        this.faces.push({
          axis, sign, plane: center[axis] + sign * size[axis] / 2,
          low: [center[u] - size[u] / 2, center[v] - size[v] / 2], high: [center[u] + size[u] / 2, center[v] + size[v] / 2],
        })
      }
    }
  }

  box(color: number, center: Point, size: Point, luminous = false, rotation: Point = [0, 0, 0]) {
    if (rotation.every(angle => angle === 0)) {
      center = [...center]
      size = [...size]
      this.separate(center, size)
    }
    const transform = new Matrix4().compose(new Vector3(...center), new Quaternion().setFromEuler(new THREE.Euler(...rotation)), new Vector3(...size))
    this.geometry(cube, color, transform, luminous)
  }

  cylinder(color: number, center: Point, radius: number, length: number, luminous = false, sides = 8, front = radius) {
    const cylinder = new THREE.CylinderGeometry(radius, front, length, sides).toNonIndexed()
    this.geometry(cylinder, color, new Matrix4().makeRotationX(Math.PI / 2).setPosition(...center), luminous)
  }

  plate(color: number, outline: Point[], thickness: number, luminous = false, axis: 'y' | 'z' = 'y') {
    const points = outline.map(point => new Vector3(...point))
    const inset = axis === 'y' ? new Vector3(0, -thickness, 0) : new Vector3(0, 0, -thickness)
    const base = points.map(point => point.clone().add(inset))
    const faces = []
    for (let index = 1; index < points.length - 1; index++) {
      faces.push(points[0], points[index], points[index + 1], base[0], base[index + 1], base[index])
    }
    points.forEach((point, index) => {
      const next = (index + 1) % points.length
      faces.push(point, base[index], base[next], point, base[next], points[next])
    })
    this.geometry(new THREE.BufferGeometry().setFromPoints(faces), color, new Matrix4(), luminous)
  }

  face(color: number, outline: Point[], depth: number, luminous = false) {
    this.plate(color, outline, depth, luminous, 'z')
  }

  build(material = lit) {
    const group = new THREE.Group()
    this.surfaces.forEach(({ vertices, colors }, index) => {
      if (!vertices.length) return
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      geometry.computeVertexNormals()
      group.add(new THREE.Mesh(geometry, index ? neon : material))
    })
    return group
  }
}

const haloTexture = (() => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [stop, opacity] of [[0, 1], [.12, .74], [.26, .33], [.54, .09], [1, 0]]) {
    gradient.addColorStop(stop, `rgba(255,255,255,${opacity})`)
  }
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
})()

export function glow(parent: THREE.Object3D, color: number, size: number, center: Point, opacity = 1) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }))
  sprite.position.set(...center)
  sprite.scale.setScalar(size)
  parent.add(sprite)
  return sprite
}

export const repairPod = (() => {
  const pod = new Hull()
  pod.cylinder(0x9aff56, [0, 0, 0], 5.8, 2.1, true)
  pod.cylinder(0x083e30, [0, 0, 1], 5, 1, true)
  pod.box(0xe6ffb0, [0, 0, 1.8], [7.3, 2.4, .8], true)
  pod.box(0xe6ffb0, [0, 0, 1.8], [2.4, 7.3, .8], true)
  const body = pod.build()
  glow(body, 0x76ff20, 38, [0, 0, 0])
  glow(body, 0x9aff56, 12, [0, 0, 2.3], .55)
  return body
})()

export const warpTrail = (() => {
  const trail = new THREE.Group()
  const taper = new THREE.ConeGeometry(1, 1, 6).rotateX(Math.PI / 2).translate(0, 0, .5)
  for (const [color, radius, length, opacity] of [[0xfff8ff, 2.4, 230, .94], [0xe761ff, 5, 315, .66], [0x783fff, 11, 360, .34]]) {
    const beam = new THREE.Mesh(taper, new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    beam.scale.set(radius, radius, length)
    trail.add(beam)
  }
  glow(trail, 0xad36ff, 100, [0, 0, 0])
  glow(trail, 0xffbaff, 42, [0, 0, 0])
  glow(trail, 0xff94ff, 1, [0, 0, 0]).scale.set(105, 4, 1)
  return trail
})()

export function fighter() {
  const body = new Hull()
  body.cylinder(steel, [0, 0, -.44], .9, 5.1, false, 6, .61)
  body.cylinder(ochre, [0, 0, -2.75], .63, 1.3, false, 6, .42)
  body.box(dark, [0, .04, 1.94], [1.44, 1.05, .84])
  body.box(steel, [0, .22, 2.36], [1.15, .7, .13])
  for (let row = 0; row < 3; row++) body.box(dark, [0, .04 + .17 * row, 2.45], [.88, .1, .1])
  body.box(0xff5932, [0, -.27, 2.39], [.6, .1, .08], true)
  body.box(ochre, [0, .74, 1.42], [1.26, .43, 1.49])
  body.box(canvas, [0, .97, 1.38], [.38, .04, 1.48])
  body.box(dark, [0, 1.04, .51], [1.08, .22, .35])
  body.box(steel, [-.58, 1.27, 1.63], [.056, 1.21, .056], false, [.19, 0, .1])
  body.box(0xff5520, [-.64, 1.87, 1.74], [.076, .105, .076], true)
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    const paint = side < 0 ? ochre : rust
    body.plate(steel, [[.5, .08, -1.52], [4.56, -.1, -.27], [4.69, -.09, 1.75], [2.35, .02, 1.95], [.52, .03, 1.42]], .32)
    body.plate(ochre, [[1.5, .24, -1.07], [4.37, .06, -.18], [4.43, .07, 1.55], [1.61, .24, 1.78]], .21)
    body.plate(paint, [[3.37, .16, -.46], [4.42, .11, -.12], [4.57, .1, 1.66], [3.48, .16, 1.72]], .23)
    body.plate(canvas, [[2.94, .2, -.61], [3.27, .18, -.51], [3.37, .18, 1.65], [3.04, .2, 1.66]], .1)
    body.box(dark, [3.36, -.045, 1.79], [1.85, .19, .13])
    body.box(paint, [3.6, .08, 1.8], [1.09, .14, .21])
    for (let panel = 0; panel < 3; panel++) {
      body.box(steel, [2.19 + panel * .27, .02, 1.86], [.21, .26, .31])
      body.box(dark, [2.24, .23, .38 + panel * .32], [.49, .08, .16])
    }
    body.box(dark, [4.4, .01, .68], [.38, .42, 2.75])
    body.cylinder(steel, [4.4, 0, -.67], .15, 1.47, false, 6)
    body.box(paint, [4.4, .18, .84], [.42, .28, 1.91])
    body.box(canvas, [4.4, .34, 1.29], [.43, .08, .24])
    body.box(0x82faff, [4.4, .08, 2.07], [.21, .11, .08], true)
    body.plate(ochre, [[.09, .51, -3.23], [.77, .39, -1.37], [.85, .55, 1.76], [.08, .84, 1.89]], .29)
    body.plate(dark, [[0, .78, -2.48], [.62, .59, -1.04], [.61, .79, .7], [0, 1.27, .73]], .3)
    body.plate(0x216078, [[0, .84, -2.37], [.54, .68, -1.07], [.53, .88, .49], [0, 1.27, .5]], .09)
    body.cylinder(steel, [1.39, .08, .05], .81, 4.14, false, 8, .52)
    body.cylinder(ochre, [1.39, .08, -.55], .79, 2.96, false, 8, .53)
    body.cylinder(canvas, [1.39, .08, .66], .81, .32)
    body.cylinder(dark, [1.39, .08, 1.68], .76, 1.6)
    for (let rib = 0; rib < 3; rib++) body.cylinder(steel, [1.39, .08, 1.08 + rib * .32], .79, .14)
    body.cylinder(rust, [1.39, .08, 1.98], .8, .23)
    body.cylinder(pale, [1.39, .08, 2.22], .79, .18)
    body.cylinder(steel, [1.39, .08, 2.42], .66, .25, false, 8, .74)
    body.cylinder(dark, [1.39, .08, 2.56], .56, .09)
    body.cylinder(0x008dff, [1.39, .08, 2.62], .45, .06, true)
    body.cylinder(0xcfffff, [1.39, .08, 2.67], .31, .05, true)
    body.face(paint, [[1.6, .41, 1.61], [2.21, 1.75, 1.97], [2.62, 1.68, 2.05], [2.27, .15, 1.94]], .81)
    body.face(canvas, [[2.01, 1.29, 1.95], [2.09, 1.46, 2.01], [2.56, 1.39, 2.08], [2.52, 1.22, 2.06]], .86)
    body.face(steel, [[1.83, .45, 1.93], [2.11, .84, 2.01], [2.24, .8, 2.04], [2.15, .32, 2.02]], .32)
    for (const [across, height, depth] of [[2.27, 1.69, 2.03], [2.47, 1.63, 2.08], [2.41, .94, 2.03], [3.84, .11, 1.93]]) {
      body.box(pale, [across, height, depth], [.084, .038, .04], false, [0, 0, -.2])
    }
  }
  const ship = body.build()
  const jets = [-1, 1].map(side => {
    const jet = new THREE.Group()
    jet.position.set(1.39 * side, .08, 2.7)
    ship.add(jet)
    glow(jet, 0x008aff, 3.1, [0, 0, .12], .69)
    glow(jet, 0x23dfff, 1.55, [0, 0, .21], .85)
    glow(jet, 0x287aff, 1, [0, 0, .3], .75).scale.set(5, .18, 1)
    for (const [width, length, color, opacity] of [[.39, 2.4, 0x038fff, .55], [.28, 1.9, 0x35edff, .78], [.21, 1.35, 0xffffff, .98]]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(width, length, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }))
      cone.rotation.x = Math.PI / 2
      cone.position.z = length / 2
      jet.add(cone)
    }
    glow(ship, 0x01ceff, .65, [side * 4.4, .18, 2])
    return jet
  })
  const drill = new THREE.Group()
  for (let blade = 0; blade < 3; blade++) {
    const path = Array.from({ length: 24 }, (_, index) => {
      const progress = index / 23
      const angle = blade * Math.PI * 2 / 3 + progress * 3.8
      const radius = progress * 5
      return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, progress * 8 - 6)
    })
    const spiral = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 24, .15, 5)
    drill.add(new THREE.Mesh(spiral, new THREE.MeshBasicMaterial({ color: 0xffd156, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })))
  }
  glow(drill, 0xff8019, 10, [0, 0, -5])
  drill.visible = false
  const guard = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshPhongMaterial({
    color: 0x37cbff, emissive: 0x063681, flatShading: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }))
  guard.scale.set(5.65, 2.15, 4.8)
  guard.visible = false
  ship.add(drill, guard)
  return { ship, jets, drill, guard }
}

const shellShape = new THREE.IcosahedronGeometry(1, 1)
const shellAt = (width: number, height: number, depth: number, center: Point) => new Matrix4().makeScale(width, height, depth).setPosition(...center)
const ink = 0x1d1423
const bone = 0xd3b88c

function spine(hull: Hull, color: number, start: Point, end: Point, root: number, tip: number) {
  const base = new Vector3(...start)
  const path = new Vector3(...end).sub(base)
  const segment = new THREE.CylinderGeometry(tip, root, path.length(), 5).toNonIndexed()
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), path.clone().normalize())
  hull.geometry(segment, color, new Matrix4().makeRotationFromQuaternion(rotation).setPosition(base.addScaledVector(path, .5)))
}

/**
 * Names the game animates. 'fin' (wings, torn off by hits) and 'jaw' are driven per species;
 * 'leg', 'feeler' (antennae) and 'tail' (abdomen) are driven the same way on every bug.
 */
type Limb = 'fin' | 'jaw' | 'leg' | 'feeler'

class CurlJoint extends THREE.Group {
  private readonly pose = new THREE.Euler()
  private readonly orientation = new Quaternion()

  override updateMatrix() {
    const { x, y, z } = this.rotation
    const clutch = this.name === 'leg' ? z * this.scale.x : 0
    this.pose.set(this.name === 'tail' ? -x : x - clutch * .35, y, -z)
    this.matrix.compose(this.position, this.orientation.setFromEuler(this.pose), this.scale)
    this.matrixWorldNeedsUpdate = true
  }
}

function hinged([across, height, depth]: Point) {
  const part = new Hull()
  part.frame.makeTranslation(-across, -height, -depth)
  return part
}

function abdomen(insect: THREE.Group, waist: Point, draw: (part: Hull) => void) {
  const part = hinged(waist)
  draw(part)
  const tail = new CurlJoint()
  tail.name = 'tail'
  tail.position.set(...waist)
  tail.add(part.build())
  insect.add(tail)
}

function paired(body: THREE.Group, part: Hull | THREE.Object3D, name: Limb, [offset, height, depth]: Point) {
  const template = part instanceof Hull ? part.build() : part
  for (const side of [-1, 1]) {
    const limb = name === 'leg' ? new CurlJoint().add(template.clone()) : template.clone()
    limb.position.set(side * offset, height, depth)
    limb.scale.x = side
    limb.name = name
    body.add(limb)
  }
}

/**
 * A leg in two pieces hinged at the knee, so the shin can trail the thigh as the leg drifts.
 * Both halves are drawn in the same space as `hip`; `at` is where the hip sits on the body, when that differs.
 */
function jointed(body: THREE.Group, name: 'leg' | 'fin', hip: Point, knee: Point, thigh: (part: Hull) => void, shin: (part: Hull) => void, at = hip) {
  const upper = hinged(hip)
  thigh(upper)
  const lower = hinged(knee)
  shin(lower)
  const limb = upper.build()
  const joint = new THREE.Group()
  joint.name = 'knee'
  joint.position.set(knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2])
  joint.add(lower.build())
  limb.add(joint)
  paired(body, limb, name, at)
}

function waspWing(wing: Hull) {
  wing.face(0x651c31, [[.2, .67, .68], [2.15, 1.97, .26], [4.9, 2.57, -.4], [3.34, .26, .2], [.35, -.55, 1]], .52)
  wing.face(0xf5421b, [[.36, .75, .86], [2.14, 1.96, .51], [4.89, 2.58, -.24], [3.32, .6, .47], [1.55, .22, .83]], .25)
  wing.face(0xffae27, [[.67, .81, .95], [2.21, 1.88, .6], [4.88, 2.55, -.12], [3.23, 1.78, .36]], .12)
  spine(wing, 0x633336, [.33, .28, 1], [3.84, 1.75, .38], .14, .045)
  spine(wing, 0x50313b, [2.87, 1.35, .63], [3.33, .56, .49], .09, .035)
  wing.face(ink, [[1.43, 1.16, .95], [1.92, 1.45, .87], [2.75, .44, .73], [2.22, .28, .81]], .14)
  wing.face(0xde2c1a, [[.46, -.25, .71], [2.57, -.41, .5], [3.4, -1.53, .25], [2.04, -1.21, .63], [1.06, -1.67, .85]], .34)
  wing.face(0xff841b, [[1.62, -.53, .82], [2.45, -.55, .71], [3.22, -1.4, .51]], .13)
}

function moth() {
  const body = new Hull()
  body.geometry(shellShape, 0x4d293e, shellAt(.85, 1.65, 1.13, [0, .4, 0]))
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.face(0xffdaa3, [[0, 1.82, 1.38], [.74, 1.54, 1.04], [.91, .53, 1.39], [.29, -.58, 1.94], [0, -.94, 1.88]], .96)
    body.face(ink, [[.11, .68, 1.83], [.57, 1.13, 1.6], [.7, .46, 1.75], [.22, .03, 1.93]], .52)
    body.geometry(shellShape, 0xff5e9c, shellAt(.105, .19, .11, [.39, .49, 1.89]), true)
    spine(body, ink, [.2, -.22, 1.92], [.06, -2.33, 2.75], .14, .015)
  }
  const insect = body.build()
  abdomen(insect, [0, -.67, -.27], part => {
    for (let segment = 0; segment < 5; segment++) {
      const width = .67 - segment * .082
      part.geometry(shellShape, segment % 2 ? 0x944176 : 0xd5819a, shellAt(width, .7, width, [0, -.67 - segment * .62, -.27 - segment * .2]))
    }
  })
  const base: Point = [.34, 1.19, 0]
  const feeler = hinged(base)
  spine(feeler, bone, base, [1.27, 3.48, 1.07], .11, .04)
  for (let barb = 0; barb < 6; barb++) {
    const root: Point = [.6 + barb * .13, 1.84 + barb * .32, .3 + barb * .15]
    spine(feeler, 0xf5ac97, root, [root[0] + .44, root[1] + .19, root[2]], .082, .012)
  }
  paired(insect, feeler, 'feeler', base)
  for (const depth of [.64, .11, -.42]) {
    const hip: Point = [.38, -.38, depth]
    const knee: Point = [.96, -.82, depth + .12]
    jointed(insect, 'leg', hip, knee,
      thigh => spine(thigh, ink, hip, knee, .1, .065),
      shin => spine(shin, bone, knee, [.67, -1.53, depth + .45], .07, .006))
  }
  const wing = new Hull()
  wing.frame.makeScale(1.24, 1, 1)
  wing.face(ink, [[0, .56, .42], [2.23, 3.4, -.44], [4.35, 3.96, -.84], [4.29, .97, -.24], [3, -.43, .59], [.28, -.78, .6]], .46)
  wing.face(0x9146e9, [[.18, .63, .77], [2.35, 3.21, -.16], [4.2, 3.73, -.6], [4.01, 1, .17], [2.79, -.13, .76]], .32)
  wing.face(0xf48bd2, [[.42, .58, .91], [2.37, 3.15, -.02], [4.05, 3.58, -.39], [2.31, 2.48, .4]], .15)
  wing.face(0xc12383, [[.21, -.42, .53], [3.07, -.27, .19], [3.64, -1.54, -.56], [2.88, -3.49, -.18], [1.36, -1.69, .6]], .45)
  wing.face(0xfb91e6, [[.6, -.55, .79], [2.92, -.49, .42], [3.26, -1.37, .08], [2.35, -1.09, .44]], .18)
  wing.face(0x5b267d, [[1.11, -.84, .78], [2.49, -1.32, .4], [2.86, -3.42, .05]], .17)
  wing.cylinder(ink, [2.55, 1.41, .59], 1, .77, false, 7)
  wing.cylinder(0xffbf93, [2.55, 1.41, 1], .7, .14, false, 7)
  wing.cylinder(0x511c66, [2.46, 1.35, 1.1], .42, .14, false, 7)
  for (let spot = 0; spot < 4; spot++) {
    wing.cylinder(bone, [3.73 - spot * .07, 2.8 - spot * .5, .1 + spot * .12], .19 - spot * .024, .26, false, 5)
    spine(wing, 0x592747, [.4, -.6, .91], [1.74 + spot * .43, -1.87 + spot * .17, .64], .092, .034)
  }
  wing.face(0xa12f72, [[2.38, -1.95, .32], [3.11, -2.51, .29], [2.16, -4.83, -.33], [1.49, -5.44, -.75]], .21)
  wing.face(0xff9882, [[2.78, -2.49, .43], [2.87, -2.88, .4], [1.56, -5.25, -.47]], .1)
  paired(insect, wing, 'fin', [.49, 0, 0])
  return insect
}

function beetle() {
  const body = new Hull()
  body.geometry(shellShape, 0x092535, shellAt(3.15, 2.15, 2.81, [0, 0, -.48]))
  body.geometry(shellShape, 0x166677, shellAt(2.6, 1.94, 2.56, [0, .66, .57]))
  body.geometry(shellShape, 0x143c48, shellAt(2.19, 1.54, 1.21, [0, -.36, 2.13]))
  body.cylinder(0x351b25, [0, -.58, 3.19], 1.05, .58, false, 9)
  body.cylinder(0xee6815, [0, -.58, 3.53], .72, .17, true, 9)
  body.cylinder(ink, [0, -.58, 3.65], .55, .17, false, 9)
  body.cylinder(0xffcb4a, [0, -.58, 3.74], .23, .06, true, 9)
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.face(0x1a9486, [[0, 2.76, 1.07], [1.77, 1.97, 1.57], [2.06, .63, 2.89], [0, .45, 3.49]], .81)
    body.face(0xc7eb5a, [[.73, .44, 3.41], [2, .66, 2.92], [1.71, .29, 3.16], [1.02, .14, 3.42]], .18, true)
  }
  const insect = body.build()
  const base: Point = [.49, 1.19, 2.62]
  const feeler = hinged(base)
  spine(feeler, ink, base, [.73, 1.94, 2.58], .13, .07)
  spine(feeler, 0x176b68, [.73, 1.94, 2.58], [1.16, 2.41, 2.41], .07, .12)
  paired(insect, feeler, 'feeler', base)
  for (let leg = 0; leg < 3; leg++) {
    const hip: Point = [1.05, -.71, 1.13 - leg]
    const knee: Point = [2.76 + leg * .67, -1.33 + leg * .42, 1.91 - leg * 1.45]
    jointed(insect, 'leg', hip, knee,
      thigh => spine(thigh, 0x334d54, hip, knee, .55, .4),
      shin => spine(shin, 0x176b68, knee, [2.4 + leg * .98, -2.97 + leg * .42, knee[2] + .52], .43, .04))
  }
  const jaw = new Hull()
  spine(jaw, 0x064b56, [0, 0, 0], [.73, 1.89, .81], .64, .46)
  spine(jaw, 0x177879, [.73, 1.89, .81], [.46, 3.48, 1.73], .47, .26)
  spine(jaw, bone, [.46, 3.48, 1.73], [-.74, 4.22, 2.26], .29, .01)
  spine(jaw, bone, [.66, 2.25, 1.13], [-.16, 2.71, 1.31], .26, .008)
  paired(insect, jaw, 'jaw', [1.33, -.58, 2.06])
  const wing = new Hull()
  wing.geometry(shellShape, 0x0b223e, shellAt(1.83, 2.41, 1.85, [1.64, .28, -.18]))
  wing.geometry(shellShape, 0x007389, shellAt(1.72, 2.16, 1.64, [1.77, .63, .29]))
  wing.face(0x21c3af, [[.55, 1.26, 1.55], [1.39, 2.71, .92], [2.6, 2.31, .98], [3.43, .77, .87], [1.87, 1.53, 1.99]], .41)
  wing.face(0x16223d, [[.56, .36, 1.68], [1.74, .89, 2.02], [3.24, .34, 1.45], [3.11, -.12, 1.46], [1.72, .35, 2.09]], .19)
  for (let ridge = 0; ridge < 3; ridge++) {
    spine(wing, 0x07344a, [1.04 + ridge * .36, 2.19, 1.48], [1.54 + ridge * .42, .81, 2], .095, .055)
  }
  wing.face(0x08627d, [[.72, -.53, 1.38], [2.81, -.79, 1.26], [2.16, -2.35, .31], [1.02, -1.92, .87]], .64)
  wing.face(0x32b8ac, [[1.19, -.82, 1.54], [2.57, -.96, 1.37], [2.18, -1.51, 1.06]], .14)
  paired(insect, wing, 'fin', [.88, .15, .12])
  return insect
}

function wasp() {
  const shell = 0xec3216, eyes = 0xffce23
  const body = new Hull()
  body.geometry(shellShape, ink, shellAt(1.58, 1.69, 2.39, [0, -.12, 0]))
  body.geometry(shellShape, shell, shellAt(1.62, 1.57, 1.94, [0, .39, .23]))
  body.geometry(shellShape, 0x34202c, shellAt(1.37, 1.44, 1.3, [0, -.28, 1.8]))
  body.geometry(shellShape, ink, shellAt(.76, .83, .63, [0, -.88, 2.58]))
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.face(shell, [[.03, .75, 2.95], [.01, 1.93, 1.47], [1.16, 1.48, 1.74], [1.49, .75, 2.11], [.92, .87, 2.66]], .76)
    body.geometry(shellShape, ink, shellAt(.72, .91, .69, [.92, .02, 2.19]))
    body.geometry(shellShape, eyes, shellAt(.48, .65, .44, [1.02, .03, 2.55]))
    for (const [across, height, depth, radius] of [[.32, .36, 2.98, .21], [.36, -.14, 3.04, .15], [.74, .91, 2.73, .13], [1.16, .17, 2.95, .15], [.94, -.19, 2.97, .12]]) {
      body.geometry(shellShape, eyes, shellAt(radius, radius, radius, [across, height, depth]), true)
    }
    spine(body, 0x73333b, [.26, -.66, 3.1], [.45, -1.4, 3.48], .19, .11)
    spine(body, bone, [.45, -1.4, 3.48], [.13, -1.83, 3.64], .12, .005)
  }
  const insect = body.build()
  abdomen(insect, [0, -.78, -1.56], part => {
    for (let segment = 0; segment < 4; segment++) {
      const girth = 1.04 - segment * .15
      part.geometry(shellShape, segment % 2 ? ink : shell, shellAt(girth, girth, .92, [0, -.78 - segment * .49, -1.56 - segment * .56]))
    }
    spine(part, 0x48343b, [0, -2.19, -3.17], [0, -3.52, -3.83], .44, .01)
  })
  const base: Point = [.53, 1.24, 1.83]
  const feeler = hinged(base)
  spine(feeler, ink, base, [.96, 2.66, 1.34], .17, .11)
  spine(feeler, 0x714336, [.96, 2.66, 1.34], [2.45, 3.51, 1.78], .13, .04)
  spine(feeler, bone, [2.45, 3.51, 1.78], [3.33, 3.47, 2.16], .06, .003)
  paired(insect, feeler, 'feeler', base)
  for (let leg = 0; leg < 3; leg++) {
    const hip: Point = [.79, -.94, 1.65 - leg * 1.1]
    const knee: Point = [1.91 + leg * .74, -1.51 + leg * .61, 2.36 - leg * 1.61]
    const ankle: Point = [1.42 + leg * 1.36, -3.37 + leg * .51, 3.42 - leg * 1.87]
    jointed(insect, 'leg', hip, knee, thigh => {
      spine(thigh, ink, hip, knee, .29, .16)
      spine(thigh, 0x9e795b, knee, [knee[0] + .27, knee[1] + .26, knee[2]], .12, .005)
    }, shin => {
      spine(shin, leg === 1 ? shell : 0x543744, knee, ankle, .19, .076)
      spine(shin, bone, ankle, [ankle[0] - .4, ankle[1] - .59, ankle[2] + .16], .093, .003)
    })
  }
  const wing = new Hull()
  waspWing(wing)
  paired(insect, wing, 'fin', [.83, 0, 0])
  const jaw = new Hull()
  spine(jaw, 0x733735, [0, .13, 0], [.42, -.54, .61], .38, .28)
  spine(jaw, 0xbb894f, [.42, -.54, .61], [.14, -1.32, 1.13], .3, .18)
  spine(jaw, bone, [.14, -1.32, 1.13], [-.72, -1.73, 1.48], .19, .004)
  spine(jaw, bone, [.3, -.99, .99], [-.15, -1.04, 1.18], .13, .009)
  paired(insect, jaw, 'jaw', [.85, -.64, 2.35])
  glow(insect, eyes, 4.6, [0, .04, 3.04], .23)
  return insect
}

/** Where the fly's proboscis ends, in its own model space; its laser and tractor beam start here. */
export const flyEmitter: Point = [0, -.86, 3.94]

/** A fat bottle fly: bulging faceted red eyes, a striped abdomen, broad pale wings, and a beam emitter for a mouth. */
function fly() {
  const oil = 0x23372e, jade = 0x568441, lime = 0xb4cd62, vein = 0x404f3c
  const body = new Hull()
  body.geometry(shellShape, ink, shellAt(2.14, 1.86, 1.96, [0, .26, .04]))
  body.geometry(shellShape, oil, shellAt(2.03, 1.76, 1.84, [0, .64, -.08]))
  body.geometry(shellShape, oil, shellAt(1.74, 1.38, 1.17, [0, .23, 1.98]))
  body.geometry(shellShape, ink, shellAt(.94, .89, .78, [0, -.52, 2.59]))
  spine(body, 0x745059, [0, -.49, 2.92], [0, -.86, 3.57], .49, .34)
  body.cylinder(ink, [0, -.86, 3.56], .61, .42, false, 10, .4)
  body.cylinder(0xb239ff, [0, -.86, 3.77], .48, .08, true, 10)
  body.cylinder(0x371546, [0, -.86, 3.82], .36, .1, false, 10)
  body.cylinder(0xffdfff, [0, -.86, 3.9], .23, .08, true, 10)
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.geometry(shellShape, jade, shellAt(.83, .81, 1.46, [.83, 1.55, .24]))
    spine(body, lime, [.33, 2.28, .26], [.69, 1.56, 1.69], .105, .025)
    for (let tuft = 0; tuft < 6; tuft++) {
      const root: Point = [.22 + tuft * .3, 2.08 - tuft * tuft * .033, .53]
      spine(body, oil, root, [root[0] * 1.39, root[1] + .84 - tuft * .056, -.13], .108, .006)
    }
    body.geometry(shellShape, ink, shellAt(1.12, 1.34, 1, [1.06, .41, 2.06]))
    body.geometry(shellShape, 0x691533, shellAt(1.04, 1.26, .96, [1.09, .43, 2.28]))
    body.geometry(shellShape, 0xce1635, shellAt(.94, 1.13, .86, [1.08, .53, 2.49]))
    body.face(0xff4939, [[.34, .91, 3.01], [.76, 1.48, 2.91], [1.32, 1.51, 2.87], [1.07, 1.14, 3.27]], .22, true)
    body.face(0xf62a38, [[1.07, 1.14, 3.27], [1.32, 1.51, 2.87], [1.84, .96, 2.99], [1.56, .74, 3.26]], .18, true)
    spine(body, jade, [.89, -.47, 2.54], [.68, -1.23, 3.23], .23, .13)
    spine(body, bone, [.68, -1.23, 3.23], [.38, -1.54, 3.57], .14, .006)
  }
  const insect = body.build()
  abdomen(insect, [0, -.58, -1.17], part => {
    for (const [height, depth, width, color] of [
      [-.58, -1.17, 2.23, jade], [-1.04, -1.55, 2.18, oil], [-1.51, -1.84, 1.99, 0x879941],
      [-1.92, -2.08, 1.71, oil], [-2.24, -2.31, 1.29, jade], [-2.48, -2.42, .82, ink],
    ]) {
      part.geometry(shellShape, color, shellAt(width, .77, .96, [0, height, depth]))
    }
  })
  const base: Point = [.13, 1.16, 2.61]
  const feeler = hinged(base)
  spine(feeler, oil, base, [.27, 1.81, 3.02], .14, .08)
  spine(feeler, lime, [.27, 1.81, 3.02], [.91, 2.19, 3.13], .085, .004)
  paired(insect, feeler, 'feeler', base)
  for (let leg = 0; leg < 3; leg++) {
    const knee: Point = [2.19 + leg * .7, -1.35 + leg * .58, 2.05 - leg * 1.46]
    const ankle: Point = [1.26 + leg * 1.51, -3.42 + leg * .49, 2.96 - leg * 1.81]
    const hook: Point = [ankle[0] - .29, ankle[1] - .52, ankle[2] + .19]
    const hip: Point = [1.13, -.64, 1.15 - leg * .9]
    jointed(insect, 'leg', hip, knee, thigh => spine(thigh, oil, hip, knee, .34, .17), shin => {
      shin.geometry(shellShape, jade, shellAt(.24, .26, .24, knee))
      spine(shin, 0x594651, knee, ankle, .18, .074)
      spine(shin, ink, ankle, hook, .11, .065)
      spine(shin, bone, hook, [hook[0] - .32, hook[1] + .05, hook[2] + .25], .08, .004)
      for (const fraction of [.22, .48, .74]) {
        const barb = new Vector3(...knee).lerp(new Vector3(...ankle), fraction)
        spine(shin, 0x9b965a, barb.toArray(), [barb.x + .36, barb.y - .21, barb.z + .14], .082, .004)
      }
    })
  }
  const wing = new Hull()
  wing.face(vein, [[0, .21, 0], [2.13, 1.69, 0], [4.93, 2.32, 0], [6.14, 2.03, 0], [6.61, 1.26, 0], [6.14, .42, 0], [4.58, -.29, 0], [2.41, -.57, 0], [0, -.23, 0]], .13)
  wing.face(0x95ae93, [[.22, .11, .05], [2.21, 1.52, .05], [4.94, 2.18, .05], [6.03, 1.9, .05], [6.45, 1.26, .05], [6.01, .53, .05], [4.54, -.16, .05], [2.4, -.43, .05]], .07)
  wing.face(0xdde8ae, [[.58, .29, .09], [2.21, 1.52, .09], [4.94, 2.18, .09], [6.03, 1.9, .09], [3.28, 1.14, .09]], .06)
  wing.face(0x648c80, [[.61, .11, .08], [3.11, .54, .08], [4.54, -.16, .08], [2.4, -.43, .08]], .05)
  const fork: Point = [3.11, .54, .12]
  spine(wing, oil, [0, 0, .12], fork, .17, .082)
  spine(wing, vein, fork, [6.47, 1.26, .12], .09, .026)
  spine(wing, vein, fork, [4.54, -.16, .12], .08, .026)
  spine(wing, vein, [1.26, .22, .12], [2.4, -.43, .12], .081, .03)
  spine(wing, vein, [.4, .15, .12], [3.28, 1.14, .12], .092, .06)
  spine(wing, vein, [3.28, 1.14, .12], [6.03, 1.9, .12], .067, .025)
  spine(wing, vein, [3.28, 1.14, .12], fork, .061, .046)
  paired(insect, wing, 'fin', [1.42, 1.07, .12])
  glow(insect, 0xbb35ff, 3.15, flyEmitter, .68)
  return insect
}

/** Where the weaver's snares leave its body, in its own model space. */
export const weaverEmitter: Point = [0, -.63, 3.5]

function weaver() {
  const ash = 0x393542, chalk = 0xebe2c7, lime = 0xb8ff5a
  const body = new Hull()
  body.geometry(shellShape, ash, shellAt(2.24, 2.15, 2.19, [0, .99, -1.02]))
  body.geometry(shellShape, ink, shellAt(1.54, 1.22, 1.61, [0, -.15, 1.26]))
  body.geometry(shellShape, ash, shellAt(1.31, .92, .93, [0, .12, 2.03]))
  body.cylinder(ink, [0, -.63, 2.89], .55, .8, false, 8, .39)
  body.cylinder(lime, [0, -.63, 3.29], .44, .1, true)
  body.cylinder(ash, [0, -.63, 3.35], .32, .1)
  body.cylinder(0xf4ffd5, [0, -.63, 3.45], .2, .1, true)
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.face(chalk, [[.12, 2.82, .21], [.83, 2.86, -.22], [1.8, 2.03, .04], [2.06, 1.04, .02], [1.31, 1.79, .76]], .46)
    body.face(ink, [[0, 2.81, .24], [.86, 2.29, .67], [1.37, 1.19, .89], [0, .68, 1.24]], .53)
    for (const [height, depth, width] of [[2.38, .77, .68], [1.83, 1.06, 1.02], [1.28, 1.23, .79]]) {
      body.face(lime, [[0, height, depth], [width, height + .27, depth - .15], [width * .65, height, depth], [0, height - .29, depth + .12]], .25, true)
    }
    for (const [offset, height, depth, radius] of [[.33, .16, 2.89, .28], [.83, .27, 2.64, .18], [.55, .63, 2.61, .15], [1.12, -.07, 2.4, .12]]) {
      body.geometry(shellShape, ink, shellAt(radius * 1.42, radius * 1.42, radius, [offset, height, depth]))
      body.geometry(shellShape, lime, shellAt(radius, radius, radius, [offset, height, depth + radius * .54]), true)
    }
  }
  const insect = body.build()
  const legs: [Point, Point, Point, Point][] = [
    [[.99, .41, .51], [1.89, 3.88, -1.42], [3.61, 4.65, -.48], [4.21, 2.86, .51]],
    [[1.17, .19, .98], [3.34, 2.43, -.49], [5.28, 1.34, .34], [5.59, -.37, 1.09]],
    [[1.22, -.29, 1.35], [3.57, .06, .31], [4.85, -2.13, .86], [4.34, -3.62, 1.45]],
    [[.98, -.66, 1.76], [2.13, -1.21, 1.02], [2.71, -3.73, 1.58], [1.62, -4.87, 1.96]],
  ]
  for (const [socket, knee, ankle, claw] of legs) {
    const band = new Vector3(...knee).multiplyScalar(.68).toArray()
    const cuff = new Vector3(...knee).lerp(new Vector3(...ankle), .31).toArray()
    jointed(insect, 'fin', [0, 0, 0], knee, thigh => {
      spine(thigh, ash, [0, 0, 0], band, .38, .24)
      spine(thigh, chalk, band, knee, .25, .19)
    }, shin => {
      shin.geometry(shellShape, ink, shellAt(.29, .29, .29, knee))
      shin.geometry(shellShape, lime, shellAt(.16, .16, .12, [knee[0], knee[1], knee[2] + .23]), true)
      spine(shin, ink, knee, cuff, .23, .19)
      spine(shin, chalk, cuff, ankle, .2, .11)
      spine(shin, ash, ankle, claw, .16, .006)
      for (const fraction of [.36, .59, .82]) {
        const barb = new Vector3(...knee).lerp(new Vector3(...ankle), fraction)
        spine(shin, ink, barb.toArray(), [barb.x + .35, barb.y + .29, barb.z + .12], .09, .005)
      }
    }, socket)
  }
  const fang = new Hull()
  fang.geometry(shellShape, ash, shellAt(.38, .52, .43, [.12, -.24, .14]))
  spine(fang, chalk, [.14, -.41, .29], [.09, -.98, .62], .25, .13)
  spine(fang, bone, [.09, -.98, .62], [-.47, -1.31, .8], .14, .005)
  paired(insect, fang, 'jaw', [.68, -.39, 2.44])
  glow(insect, lime, 2.32, weaverEmitter, .56)
  return insect
}

function mantis() {
  const bark = 0x613339, husk = 0xb2704d, ivory = 0xffdaa2, chalk = 0xfff9e9
  const body = new Hull()
  spine(body, bark, [0, -1.53, .05], [0, 1.78, 1.67], .54, .39)
  spine(body, husk, [0, -.54, .55], [0, .92, 1.3], .41, .73)
  body.geometry(shellShape, bark, shellAt(1.32, .67, .74, [0, 1.99, 1.88]))
  body.face(ivory, [[-1.26, 2.29, 2.28], [1.26, 2.29, 2.28], [0, 1.04, 2.82]], .66)
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    spine(body, ivory, [.18, -1.41, .5], [.44, .91, 1.82], .08, .14)
    body.geometry(shellShape, ink, shellAt(.56, .69, .59, [1.07, 2.12, 2.05]))
    body.geometry(shellShape, chalk, shellAt(.46, .58, .48, [1.16, 2.2, 2.27]), true)
    body.face(0xffc3ca, [[.79, 2.39, 2.55], [1.12, 2.74, 2.45], [1.49, 2.47, 2.55], [1.19, 2.51, 2.7]], .12, true)
    body.face(bark, [[0, 2.33, 2.63], [.83, 2.28, 2.58], [.21, 1.56, 2.79]], .23)
    spine(body, husk, [.33, 1.52, 2.48], [.13, 1.09, 2.94], .19, .01)
  }
  const insect = body.build()
  abdomen(insect, [0, -1.46, 0], part => {
    for (const [depth, width, color] of [[0, .74, bark], [-.72, .88, husk], [-1.41, .82, bark], [-2.08, .7, husk], [-2.73, .48, bark]]) {
      part.geometry(shellShape, color, shellAt(width, width * .87, .97, [0, -1.46 - depth * .15, depth]))
    }
  })
  const base: Point = [.42, 2.42, 1.84]
  const feeler = hinged(base)
  spine(feeler, bark, base, [.74, 3.24, 1.44], .097, .052)
  spine(feeler, ivory, [.74, 3.24, 1.44], [1.93, 3.51, .17], .059, .004)
  paired(insect, feeler, 'feeler', base)
  for (const depth of [-1.68, -.24]) {
    const knee: Point = [2.16 - depth * .47, -.75 + depth * .64, depth]
    const ankle: Point = [1.26 - depth * .77, -3.29, depth + .28]
    const hip: Point = [.4, -1.31, depth]
    jointed(insect, 'leg', hip, knee, thigh => spine(thigh, bark, hip, knee, .21, .11), shin => {
      spine(shin, husk, knee, ankle, .14, .056)
      spine(shin, ivory, ankle, [ankle[0] - .56, -3.58, depth + .64], .083, .004)
    })
  }
  const wing = new Hull()
  const tip: Point = [-.38, -1.43, -5.72]
  wing.face(bark, [[0, 0, 0], [.2, .72, -2.39], [.07, .41, -4.08], tip, [-.46, -1.68, -3.18], [-.23, -1.14, -1.41]], .12)
  const fork: Point = [-.06, -.33, -2.63]
  wing.face(husk, [[0, 0, 0], [.2, .72, -2.39], [.07, .41, -4.08], fork], .07)
  spine(wing, ivory, [0, 0, 0], fork, .093, .055)
  spine(wing, bone, fork, tip, .063, .012)
  spine(wing, bone, fork, [-.46, -1.68, -3.18], .054, .01)
  paired(insect, wing, 'fin', [.33, -.81, .11])
  const arm = new Hull()
  const elbow: Point = [1.42, -3.64, .73]
  const wrist: Point = [3.18, -.14, 1.4]
  spine(arm, bark, [0, 0, 0], elbow, .37, .23)
  spine(arm, ivory, [.22, -.34, .29], [1.35, -3.57, .94], .14, .058)
  arm.geometry(shellShape, husk, shellAt(.41, .48, .43, elbow))
  arm.face(husk, [elbow, [3.12, -2.14, 1.51], [3.59, -.78, 1.64], wrist, [2.41, -.86, 1.48]], .62)
  arm.face(ivory, [elbow, [3.12, -2.14, 1.55], [3.59, -.78, 1.68], [2.83, -1.39, 1.62]], .17)
  spine(arm, bark, elbow, wrist, .29, .31)
  for (const fraction of [.19, .34, .49, .64, .79]) {
    const tooth = new Vector3(...elbow).lerp(new Vector3(...wrist), fraction)
    arm.face(chalk, [[tooth.x, tooth.y, tooth.z + .29], [tooth.x + .22, tooth.y + .37, tooth.z + .38], [tooth.x - .46, tooth.y + .44, tooth.z + .52]], .21, true)
  }
  arm.geometry(shellShape, bark, shellAt(.36, .37, .39, wrist))
  arm.face(ivory, [[3.42, -.13, 1.67], [3.04, .29, 1.74], [2.31, -.06, 1.96], [1.67, -1.18, 2.21]], .37)
  arm.face(chalk, [[3.05, -.19, 1.99], [2.33, -.04, 2.03], [1.67, -1.18, 2.26], [1.24, -2.63, 2.37]], .17, true)
  paired(insect, arm, 'jaw', [.48, .61, 1.25])
  for (const side of [-1, 1]) glow(insect, chalk, 1.82, [side * 1.16, 2.2, 2.69], .42)
  return insect
}

/** Where the lantern bug's beam leaves its lamp, in its own model space. */
export const lanternEmitter: Point = [0, -.8, 3.6]

function lantern() {
  const soot = 0x191420, plum = 0x542947, ridge = 0x945975, pink = 0xff6fb1
  const [, height, front] = lanternEmitter
  const body = new Hull()
  body.geometry(shellShape, soot, shellAt(1.37, 1.68, 1.41, [0, .87, -.43]))
  for (const [level, depth, width, color] of [
    [-.35, -1.22, 1.46, plum], [-1.12, -.91, 1.74, soot], [-1.51, -.12, 1.96, plum], [-1.36, .72, 2.08, soot],
  ]) body.geometry(shellShape, color, shellAt(width, 1.44, 1.18, [0, level, depth]))
  body.geometry(shellShape, plum, shellAt(2.09, 1.93, 1.36, [0, height, 1.45]))
  body.geometry(shellShape, pink, shellAt(1.91, 1.76, 1.46, [0, height, front - 1.56]), true)
  body.geometry(shellShape, 0xffaccd, shellAt(.96, .91, .42, [0, height, front - .42]), true)
  body.geometry(shellShape, soot, shellAt(.93, .71, .78, [0, 1.44, 1.71]))
  body.geometry(shellShape, plum, shellAt(1.62, .88, 1.54, [0, 1.98, .88]))
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    for (const offset of [-1.13, -.46, .46, 1.13]) {
      const outer = Math.abs(offset) > 1
      const bend: Point = [outer ? 1.08 : 1.53, height + offset, outer ? 2.87 : 2.94]
      spine(body, soot, [outer ? 1.54 : 1.99, height + offset, 1.74], bend, .19, .12)
      spine(body, soot, bend, [outer ? .13 : .78, height + offset * 1.14, outer ? 3.12 : 3.42], .13, .018)
    }
    body.geometry(shellShape, 0x08060d, shellAt(.26, .32, .25, [.68, 1.39, 2.13]))
    body.face(soot, [[0, 2.74, 1.46], [1.53, 2.13, 1.52], [1.29, 1.48, 2.04], [0, 1.73, 2.61]], .53)
    spine(body, ridge, [0, 1.73, 2.61], [1.29, 1.48, 2.04], .081, .024)
    const apex: Point = [2.82, 2.57, -.98]
    body.face(plum, [[.62, 1.49, .45], [1.82, 2.72, -.26], apex, [2.63, 1.05, -1.26], [1.48, .19, -.68]], .45)
    spine(body, ridge, [.72, 1.51, .52], apex, .15, .036)
  }
  const insect = body.build()
  const base: Point = [.84, 1.64, 1.81]
  const feeler = hinged(base)
  spine(feeler, plum, base, [1.71, 2.54, 1.34], .11, .062)
  spine(feeler, ridge, [1.71, 2.54, 1.34], [1.39, 3.45, 1.09], .062, .15)
  feeler.geometry(shellShape, plum, shellAt(.19, .31, .18, [1.39, 3.45, 1.09]))
  paired(insect, feeler, 'feeler', base)
  for (const [level, reach, grip] of [[1.13, 2.47, .53], [.31, 2.91, -.87], [-.58, 2.64, -2.21]]) {
    const knee: Point = [reach, level, .78]
    const ankle: Point = [reach - .54, grip, 1.97]
    const hip: Point = [1, level - .28, .16]
    jointed(insect, 'leg', hip, knee, thigh => spine(thigh, soot, hip, knee, .25, .14), shin => {
      spine(shin, plum, knee, ankle, .16, .083)
      spine(shin, ridge, ankle, [reach - 1.19, grip + .09, 2.65], .097, .008)
    })
  }
  const wing = new Hull()
  const tip: Point = [5.28, -.83, .51]
  const fork: Point = [2.84, -.29, .36]
  wing.face(0x907d91, [[0, 0, 0], [3.76, .52, .43], [5.11, .06, .54], tip, [3.93, -1.43, .27], [2.12, -1.13, .14]], .08)
  spine(wing, plum, [0, 0, 0], [3.76, .52, .43], .14, .047)
  spine(wing, soot, [0, 0, 0], fork, .082, .049)
  spine(wing, soot, fork, tip, .055, .009)
  spine(wing, soot, fork, [3.93, -1.43, .27], .052, .012)
  paired(insect, wing, 'fin', [1, .84, -.09])
  glow(insect, pink, 7.6, lanternEmitter, .52)
  return insect
}

function hornet() {
  const pitch = 0x19171b, brass = 0xc4a332, chitin = 0x514435, pollen = 0xffea86
  const body = new Hull()
  body.geometry(shellShape, pitch, shellAt(1.72, 1.56, 1.76, [0, .48, .08]))
  body.geometry(shellShape, brass, shellAt(1.81, 1.27, 1.13, [0, .39, 1.94]))
  body.geometry(shellShape, pitch, shellAt(.85, .68, .66, [0, -.49, 2.82]))
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.geometry(shellShape, pitch, shellAt(.65, .98, .75, [1.21, .43, 2.22]))
    body.geometry(shellShape, pollen, shellAt(.31, .61, .34, [1.34, .41, 2.67]), true)
    body.face(brass, [[0, 1.54, 2.43], [1.69, 1.13, 2.62], [.63, .22, 3.09], [0, -.27, 3.32]], .43)
  }
  const insect = body.build()
  abdomen(insect, [0, -.58, -1.19], part => {
    for (const [height, depth, width, color] of [
      [-.58, -1.19, 1.52, pitch], [-1.02, -1.55, 1.75, brass], [-1.42, -1.87, 1.68, pitch],
      [-1.81, -2.16, 1.41, brass], [-2.12, -2.4, .99, pitch], [-2.39, -2.61, .59, brass],
    ]) part.geometry(shellShape, color, shellAt(width, .53, .78, [0, height, depth]))
    spine(part, chitin, [0, -2.42, -2.61], [0, -3.59, -3.46], .38, .008)
  })
  const base: Point = [.49, 1.02, 2.91]
  const feeler = hinged(base)
  spine(feeler, pitch, base, [.87, 2.36, 2.58], .15, .09)
  spine(feeler, chitin, [.87, 2.36, 2.58], [2.39, 2.87, 1.43], .11, .025)
  paired(insect, feeler, 'feeler', base)
  for (const [reach, height, depth] of [[2.09, -1.11, 1.72], [2.69, -.53, .27], [3.13, .11, -1.18]]) {
    const hip: Point = [.89, -.28, depth * .65]
    const knee: Point = [reach, height, depth]
    const foot: Point = [reach - .26, height - 1.36, depth + .39]
    jointed(insect, 'leg', hip, knee, thigh => spine(thigh, pitch, hip, knee, .27, .14), shin => {
      spine(shin, brass, knee, foot, .15, .055)
      spine(shin, chitin, foot, [reach - .72, height - 1.72, depth + .65], .08, .006)
    })
  }
  const wing = new Hull()
  const tip: Point = [5.38, 2.03, -.81]
  const fork: Point = [3.17, .82, -.47]
  wing.face(0x665e62, [[0, 0, 0], [2.54, 1.69, -.38], [4.87, 2.26, -.73], tip, [4.56, .68, -.68], [2.12, -.31, -.32]], .12)
  spine(wing, brass, [0, 0, 0], [2.54, 1.69, -.38], .17, .1)
  spine(wing, brass, [2.54, 1.69, -.38], [4.87, 2.26, -.73], .1, .021)
  spine(wing, pitch, [0, 0, 0], fork, .12, .07)
  spine(wing, pitch, fork, tip, .07, .016)
  spine(wing, pitch, fork, [2.12, -.31, -.32], .067, .026)
  paired(insect, wing, 'fin', [.96, .85, .37])
  const jaw = new Hull()
  spine(jaw, chitin, [0, 0, 0], [.23, -.77, .42], .43, .31)
  spine(jaw, bone, [.23, -.77, .42], [-.86, -1.18, .77], .32, .009)
  spine(jaw, bone, [.14, -.56, .39], [-.43, -.61, .61], .19, .008)
  paired(insect, jaw, 'jaw', [.81, -.36, 2.71])
  return insect
}

function dragonfly() {
  const gunmetal = 0x22293d, cobalt = 0x476ba9, silver = 0xbac9e2, iris = 0x91afff
  const body = new Hull()
  body.geometry(shellShape, cobalt, shellAt(1.21, 1.24, 1.79, [0, .14, .32]))
  body.geometry(shellShape, gunmetal, shellAt(1.41, .93, .98, [0, .01, 2.13]))
  body.geometry(shellShape, cobalt, shellAt(.68, .56, .59, [0, -.51, 2.89]))
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.geometry(shellShape, gunmetal, shellAt(1.04, 1.12, .96, [1, .45, 2.14]))
    body.geometry(shellShape, cobalt, shellAt(.99, 1.03, .92, [1.07, .54, 2.29]))
    body.geometry(shellShape, iris, shellAt(.91, .72, .73, [1.11, .83, 2.51]), true)
    spine(body, gunmetal, [.52, -.53, 3.04], [.17, -1.01, 3.52], .24, .034)
  }
  const insect = body.build()
  abdomen(insect, [0, 0, -1.24], part => {
    for (let segment = 0; segment < 9; segment++) {
      const depth = -1.55 - segment * .75
      const radius = .47 - Math.min(segment, 6) * .035
      part.cylinder(gunmetal, [0, 0, depth], radius, .76, false, 8, radius * .84)
      part.cylinder(cobalt, [0, 0, depth + .17], radius * 1.05, .33)
      part.cylinder(silver, [0, 0, depth + .32], radius * 1.09, .065)
    }
  })
  for (const [reach, depth] of [[1.33, 1.52], [1.76, .44], [2.17, -.61]]) {
    const knee: Point = [reach, -1.37, depth]
    const claw: Point = [reach * .47, -2.07, depth + 1.02]
    const hip: Point = [.58, -.33, depth]
    jointed(insect, 'leg', hip, knee, thigh => spine(thigh, gunmetal, hip, knee, .16, .089), shin => {
      spine(shin, cobalt, knee, claw, .11, .044)
      spine(shin, silver, claw, [claw[0] - .16, -1.77, claw[2] + .26], .05, .004)
    })
  }
  for (const side of [1, -1]) {
    const wing = new Hull()
    const edge = (span: number, chord: number): Point => [span, side * (.18 * span + .37 * chord), .08 * span + chord]
    const root = edge(0, 0), node = edge(2.54, .49), tip = edge(5.62, .08)
    wing.face(side > 0 ? silver : 0x899ab9, [root, node, edge(5.14, .41), tip, edge(5.17, -.36), edge(2.13, -.64)], .06)
    spine(wing, gunmetal, root, node, .094, .057)
    spine(wing, cobalt, node, edge(5.14, .41), .061, .035)
    spine(wing, gunmetal, root, tip, .056, .015)
    for (const span of [2.54, 3.41, 4.28, 5.14]) {
      spine(wing, steel, edge(span, .41), edge(span - .42, -.36), .032, .016)
    }
    paired(insect, wing, 'fin', [.78, .22 + side * .43, .16 + side * .84])
  }
  return insect
}

/** Where the queen's seeker pods launch from: the centre of each compound eye, in its own model space. */
export const queenEyes: [Point, Point] = [[-1.48, .48, 3.96], [1.48, .48, 3.96]]

function queen() {
  const oil = 0x23372e, jade = 0x568441, brass = 0xb4ad58, vein = 0x384e40
  const body = new Hull()
  body.geometry(shellShape, ink, shellAt(2.65, 2.45, 2.85, [0, .12, -.32]))
  body.geometry(shellShape, oil, shellAt(2.5, 2.28, 2.54, [0, .58, -.48]))
  body.geometry(shellShape, oil, shellAt(2.17, 1.86, 1.52, [0, .16, 1.88]))
  body.geometry(shellShape, ink, shellAt(1.12, 1.16, .94, [0, -.81, 2.54]))
  spine(body, 0x704653, [0, -.81, 2.86], [0, -1.47, 3.49], .67, .39)
  body.cylinder(ink, [0, -1.47, 3.53], .63, .45, false, 10, .42)
  body.cylinder(0xb239ff, [0, -1.47, 3.77], .5, .09, true, 10)
  body.cylinder(0x371546, [0, -1.47, 3.82], .37, .11, false, 10)
  body.cylinder(0xffdfff, [0, -1.47, 3.9], .21, .09, true, 10)
  const [offset, level, front] = queenEyes[1]
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.geometry(shellShape, jade, shellAt(1.18, 1.03, 2.06, [1.06, 1.69, -.11]))
    body.geometry(shellShape, ink, shellAt(1.56, 1.82, 1.39, [offset, level, 2.02]))
    body.geometry(shellShape, 0x74112d, shellAt(1.46, 1.71, 1.32, [offset, level, 2.42]))
    for (let row = -4; row <= 4; row++) {
      for (let column = -3; column <= 3; column++) {
        const across = (column + Math.abs(row % 2) / 2) * .42, rise = row * .364
        const radius = (across / 1.48) ** 2 + (rise / 1.72) ** 2
        if (radius > .78) continue
        const port = (!row && !column) || (Math.abs(row) === 2 && Math.abs(column) === 1)
        const center = new Vector3(offset + across, level + rise, front - .15 - .86 * radius)
        const normal = new Vector3(.79 * across, .58 * rise, 1).normalize()
        const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal)
        const facet = (color: number, size: number, depth: number, advance: number, luminous: boolean) => {
          const shape = new THREE.CylinderGeometry(size, size * 1.07, depth, 6).rotateX(Math.PI / 2).toNonIndexed()
          body.geometry(shape, color, new Matrix4().makeRotationFromQuaternion(rotation).setPosition(center.clone().addScaledVector(normal, advance)), luminous)
        }
        if (port) {
          const rim = new THREE.RingGeometry(.177, .238, 6, 1, Math.PI / 2).toNonIndexed()
          body.geometry(rim, 0xff2543, new Matrix4().makeRotationFromQuaternion(rotation).setPosition(center.clone().addScaledVector(normal, .15)), true)
          facet(0x100b1b, .236, .34, -.095, false)
        } else {
          const shade = [0xa30b32, 0xe71538, 0xbf1031, 0xff3745, 0xcc092b][(row * 7 + column + 35) % 5]
          facet(shade, .223, .42, -.12, true)
        }
      }
    }
    for (let tuft = 0; tuft < 6; tuft++) {
      const root: Point = [.22 + tuft * .32, 2.39 - tuft * .085, 1.03 - tuft * .26]
      const bend: Point = [root[0] * 1.59, 3.63 - tuft * .19, root[2] - .66]
      spine(body, oil, root, bend, .23, .115)
      spine(body, brass, bend, [bend[0] * 1.32, bend[1] + 1.29 - tuft * .13, bend[2] - 1.15], .13, .005)
    }
    spine(body, 0x75434b, [.67, -1.04, 2.96], [1.05, -2.13, 3.31], .29, .16)
    spine(body, bone, [1.05, -2.13, 3.31], [.38, -2.65, 3.89], .19, .006)
    body.face(vein, [[1, .85, -1], [4.2, .62, -2.32], [6.8, -.81, -3.21], [5.93, -1.69, -3], [3.14, -1.17, -2]], .12)
    for (const tip of [[6.8, -.81, -3.21], [5.93, -1.69, -3], [3.14, -1.17, -2]] as Point[]) {
      spine(body, 0x83a185, [1, .85, -1], tip, .135, .035)
    }
  }
  const insect = body.build()
  abdomen(insect, [0, -.54, -1.58], part => {
    for (const [index, width] of [2.59, 2.86, 2.91, 2.69, 2.25, 1.63, .94].entries()) {
      const height = -.54 - index * .29, depth = -1.58 - index * .76
      part.geometry(shellShape, index % 2 ? oil : 0x496638, shellAt(width, width * .85, 1.02, [0, height, depth]))
      part.geometry(shellShape, ink, shellAt(width * .99, width * .84, .76, [0, height - .14, depth - .36]))
      for (const side of [-1, 1]) {
        for (const angle of [-.94, -.48, 0, .48]) {
          const sac: Point = [side * width * .92 * Math.cos(angle), height + width * .78 * Math.sin(angle) - .15, depth - .39]
          part.geometry(shellShape, index % 2 ? 0xb4d453 : 0x85aa39, shellAt(.27, .31, .31, sac), true)
        }
      }
    }
  })
  const base: Point = [.29, 1.71, 2.19]
  const feeler = hinged(base)
  spine(feeler, oil, base, [.83, 3.39, 2.61], .16, .089)
  spine(feeler, bone, [.83, 3.39, 2.61], [2.7, 4.22, 2.99], .094, .006)
  paired(insect, feeler, 'feeler', base)
  const legs: [Point, Point, Point][] = [
    [[3.69, 1.13, 1.55], [4.31, -1.84, 2.72], [3.21, -3.24, 3.34]],
    [[4.41, -.83, -.36], [3.84, -3.57, .76], [2.67, -4.48, 1.72]],
    [[3.87, -1.66, -2.74], [3.08, -4.04, -2.32], [1.84, -4.69, -1.39]],
  ]
  for (const [index, [knee, ankle, hook]] of legs.entries()) {
    const hip: Point = [1.47, -.66, 1.41 - index * 1.3]
    jointed(insect, 'leg', hip, knee, thigh => spine(thigh, oil, hip, knee, .56, .32), shin => {
      shin.geometry(shellShape, jade, shellAt(.44, .48, .44, knee))
      spine(shin, 0x504048, knee, ankle, .36, .17)
      spine(shin, ink, ankle, hook, .21, .105)
      spine(shin, bone, hook, [hook[0] - .56, hook[1] + .21, hook[2] + .37], .13, .004)
      for (let tooth = 0; tooth < 7; tooth++) {
        const barb = new Vector3(...knee).lerp(new Vector3(...ankle), tooth * .14)
        spine(shin, tooth % 2 ? brass : bone, barb.toArray(), [barb.x + .83 - tooth * .06, barb.y + .42 - tooth * .14, barb.z + .3], .135, .004)
      }
    })
  }
  const wing = new Hull()
  const ribs = [[0, .24, -.25], [1.83, 1.81, -.59], [3.62, 2.52, -.61], [5.14, 2.89, -.37], [6.52, 2.73, .08], [7.39, 2.23, .69], [7.77, 1.65, 1.37]]
  const nodes = ribs.map(([span, top, bottom]) => [1, .76, .43, .2, 0].map((fraction, row): Point =>
    [span + (row % 2 ? .23 : 0), bottom + fraction * (top - bottom), Math.sin(fraction * Math.PI) * .21 - span * .04]))
  for (const [index, rib] of nodes.entries()) {
    for (const [row, node] of rib.entries()) {
      if (row) spine(wing, vein, rib[row - 1], node, .049, .034)
      if (!index) continue
      const previous = nodes[index - 1]
      spine(wing, row ? vein : oil, previous[row], node, row ? .066 : .14, row ? .047 : .11)
      if (!row || (row === 4 && (index === 3 || index === 5)) || (row === 2 && index === 5)) continue
      wing.face([0, 0xdde8ae, 0x9cbca1, 0x779d8b, 0x587b71][row], [previous[row - 1], rib[row - 1], node, previous[row]], .044)
    }
  }
  paired(insect, wing, 'fin', [1.59, 1.29, .12])
  glow(insect, 0xbb35ff, 3.6, [0, -1.47, 4], .7)
  return insect
}

function midge() {
  const body = new Hull()
  const segment = new THREE.IcosahedronGeometry(1, 0)
  body.geometry(shellShape, 0x23372e, shellAt(1.57, 1.45, 1.65, [0, .18, .14]))
  for (const side of [-1, 1]) {
    body.frame.makeScale(side, 1, 1)
    body.geometry(shellShape, 0xff1637, shellAt(.85, 1.01, .79, [.88, .34, 1.31]), true)
  }
  const insect = body.build()
  abdomen(insect, [0, -.52, -1], part => {
    part.geometry(segment, 0x568441, shellAt(1.48, 1.24, 1.33, [0, -.52, -1]))
    part.geometry(segment, ink, shellAt(1.17, .93, .92, [0, -.92, -1.64]))
    part.geometry(segment, 0xff3957, shellAt(.56, .5, .56, [0, -1.21, -2.23]), true)
  })
  for (const offset of [0, .53, 1.06]) {
    const hip: Point = [.61, -.41, .52]
    const knee: Point = [1.8 + offset * .23, -1.04, .96 - offset]
    jointed(insect, 'leg', hip, knee,
      thigh => spine(thigh, ink, hip, knee, .24, .12),
      shin => spine(shin, 0x897456, knee, [1.09 + offset * .45, -1.99, 1.34 - offset], .14, .009))
  }
  const wing = new Hull()
  wing.face(0xbcd3a4, [[0, .18, 0], [2.6, 1.39, 0], [3.79, 1.19, 0], [4.1, .55, 0], [3.28, -.08, 0], [1.52, -.36, 0]], .08)
  spine(wing, 0x404f3c, [0, 0, .04], [3.97, .66, .04], .125, .025)
  paired(insect, wing, 'fin', [.9, .9, 0])
  return insect
}

export const seeker = (() => {
  const pod = new Hull()
  pod.cylinder(0x602039, [0, 0, -.26], .61, 1.95, false, 6, .18)
  pod.cylinder(0xff2543, [0, 0, .69], .68, .21, true, 6, .59)
  pod.cylinder(ink, [0, 0, .91], .55, .29, false, 6, .71)
  pod.cylinder(0xff1235, [0, 0, 1.24], .32, .43, true, 6, .51)
  pod.cylinder(0xffead2, [0, 0, 1.5], .13, .16, true, 6, .27)
  for (let vane = 0; vane < 3; vane++) {
    pod.frame.makeRotationZ(vane * Math.PI * 2 / 3)
    spine(pod, 0xc3494c, [0, .44, .38], [.26, .69, -.73], .17, .088)
    spine(pod, 0xff7849, [.26, .69, -.73], [.4, .18, -1.91], .097, .006)
  }
  const body = pod.build()
  glow(body, 0xff2b3d, 6, [0, 0, -1.4], .8)
  return body
})()

const orchid = 0xd3499d, silk = 0xffedcf, serum = 0x66ffdc
const jointShape = new THREE.IcosahedronGeometry(1, 0)
type SpiderLeg = [knee: Point, ankle: Point, claw: Point]
type SpiderFrame = [front: SpiderLeg, middleFront: SpiderLeg, middleRear: SpiderLeg, rear: SpiderLeg]

function spiderLegs(root: THREE.Group, frame: SpiderFrame, width: number, shell: number, band: number, style: 'smooth' | 'hairy' | 'royal' = 'smooth') {
  frame.forEach(([knee, ankle, claw], index) => {
    const hip: Point = [1, -.18, 1.57 - index * .61]
    const royal = style === 'royal'
    jointed(root, 'leg', hip, knee, thigh => {
      spine(thigh, shell, hip, knee, width, width * .74)
      if (royal) spine(thigh, orchid, hip, knee, width * .72, width * .99)
    }, shin => {
      spine(shin, shell, knee, ankle, width * .87, width * .48)
      spine(shin, royal ? silk : ink, ankle, claw, width * .58, .008)
      shin.geometry(jointShape, band, shellAt(width * 1.22, width * 1.22, width * 1.22, knee))
      shin.geometry(jointShape, band, shellAt(width * .75, width * .75, width * .75, ankle))
      if (style === 'hairy' || royal) {
        const count = royal ? 4 : 9
        for (let tooth = 0; tooth < count; tooth++) {
          const base = new Vector3(...knee).lerp(new Vector3(...ankle), tooth / count)
          const end = base.clone().add(new Vector3(royal ? .47 : .32, royal ? .81 : .45, tooth % 2 ? -.29 : .31))
          spine(shin, tooth % 2 ? band : shell, base.toArray(), end.toArray(), width * (royal ? .55 : .24), .004)
        }
        if (royal) shin.geometry(shellShape, serum, shellAt(.13, .13, .13, [knee[0], knee[1], knee[2] + width]), true)
      }
    })
  })
}

function spiderHead(shell: number, light: number, eyes: [Point, number][]) {
  const head = new Hull()
  head.geometry(shellShape, shell, shellAt(1.64, 1.22, 1.7, [0, 0, .91]))
  for (const [[across, height, depth], radius] of eyes) {
    for (const side of [-1, 1]) {
      const center: Point = [side * across, height, depth]
      head.geometry(shellShape, ink, shellAt(radius * 1.23, radius * 1.23, radius, center))
      head.geometry(shellShape, light, shellAt(radius, radius, radius, [center[0], height, depth + radius * .32]), true)
      if (radius > .5) {
        head.geometry(shellShape, 0x141335, shellAt(.39, .46, .23, [center[0], height, depth + radius * 1.14]))
        head.geometry(jointShape, silk, shellAt(.16, .16, .12, [center[0] - .14, height + .2, depth + radius * 1.42]), true)
      }
    }
  }
  return head
}

function mouthParts(root: THREE.Group, shell: number, enamel: number, tip: Point, width: number) {
  const base: Point = [.54, -.54, 2.05]
  const jaw = hinged(base)
  const bend: Point = [.59 + width * .56, -.81, tip[2] - .45]
  spine(jaw, shell, base, bend, width, width * .81)
  spine(jaw, enamel, bend, tip, width * .84, .008)
  paired(root, jaw, 'jaw', base)
  const socket: Point = [1.02, -.41, 1.7]
  const palp = hinged(socket)
  const knuckle: Point = [1.46, -.7, 2.4]
  spine(palp, shell, socket, knuckle, width * .53, width * .37)
  spine(palp, enamel, knuckle, [1.18, -.36, 2.97], width * .46, .023)
  paired(root, palp, 'feeler', socket)
}

function spitter() {
  const jade = 0x146559, acid = 0xcaff31
  const head = spiderHead(jade, acid, [[[.39, .45, 2.39], .32], [[.99, .34, 2.1], .2], [[.72, .86, 1.8], .16]])
  for (const side of [-1, 1]) head.geometry(shellShape, acid, shellAt(.48, .54, .64, [side * .85, -.38, 2.33]), true)
  head.cylinder(ink, [0, -.24, 2.8], .52, 1.26, false, 8, .68)
  head.cylinder(acid, [0, -.24, 3.4], .48, .24, true)
  head.cylinder(ink, [0, -.24, 3.51], .31, .14)
  const root = head.build()
  glow(root, acid, 2.6, [0, -.24, 3.58], .52)
  abdomen(root, [0, 0, -.35], part => {
    part.geometry(shellShape, jade, shellAt(1.38, 1.2, 1.92, [0, .21, -1.69]))
    for (const side of [-1, 1]) spine(part, 0x81ba22, [side * .83, .84, -1.08], [side * .31, .51, -3.68], .36, .015)
  })
  spiderLegs(root, [
    [[2.51, 1.54, 2.1], [3.63, .49, 1], [4.37, -.56, -.5]],
    [[2.94, .71, 1], [3.99, -.34, -.46], [4.25, -1.48, -1.93]],
    [[2.88, -.14, .08], [3.52, -1.03, -1.68], [3.58, -1.8, -3.13]],
    [[2.23, .9, -1.16], [2.64, .37, -2.83], [2.19, -.71, -4.2]],
  ], .24, jade, acid)
  mouthParts(root, jade, bone, [.29, -1.28, 3.2], .26)
  return root
}

function jumper() {
  const cobalt = 0x354abe, cyan = 0x2afcff, gold = 0xffac29
  const head = spiderHead(cobalt, cyan, [[[.72, .21, 2.36], .68], [[1.44, .39, 1.72], .23], [[1.11, .91, 1.49], .19]])
  for (const side of [-1, 1]) spine(head, gold, [side * .18, .93, 2.15], [side * 1.53, 1.28, 1.63], .17, .035)
  const root = head.build()
  abdomen(root, [0, 0, -.2], part => {
    part.geometry(shellShape, 0x762edd, shellAt(1.81, 1.49, 1.61, [0, .47, -1.37]))
    for (const side of [-1, 1]) {
      spine(part, cyan, [side * 1.56, .86, -.97], [0, 1.81, -1.93], .28, .13)
      spine(part, gold, [side * 1.35, .92, -2], [0, 1.43, -2.63], .21, .09)
    }
  })
  spiderLegs(root, [
    [[2.54, .44, 2.46], [2.14, -1.17, 2.83], [1.63, -1.54, 3.59]],
    [[3.32, .02, 1.26], [2.96, -1.58, 1.39], [3.82, -1.83, 2.11]],
    [[3.68, .77, -.23], [3.17, -1.21, -.42], [4.16, -1.67, -1.24]],
    [[2.78, 1.52, -1.57], [2.31, -.76, -1.98], [3.35, -1.54, -2.77]],
  ], .44, cobalt, gold)
  mouthParts(root, cobalt, gold, [.2, -1.37, 3.06], .38)
  return root
}

function widow() {
  const jet = 0x131424, ruby = 0xff1236
  const root = spiderHead(jet, ruby, [[[.31, .14, 2.55], .26], [[.87, .28, 2.26], .2], [[.57, .67, 2.16], .15]]).build()
  abdomen(root, [0, .19, -.22], part => {
    part.geometry(shellShape, jet, shellAt(2.02, 2.06, 2.12, [0, 1.36, -1.86]))
    part.face(ruby, [[-.86, 2.93, -.44], [.86, 2.93, -.44], [0, 2.1, .22]], .14, true)
    part.face(ruby, [[0, 2.15, .22], [.74, 1.37, .29], [-.74, 1.37, .29]], .14, true)
    for (const side of [-1, 1]) spine(part, 0x656488, [side * 1.48, 2.5, -1.33], [side * .61, 3.35, -2.14], .14, .015)
  })
  spiderLegs(root, [
    [[3.23, 1.68, 2.76], [4.24, -.67, 3.34], [3.19, -2.9, 3.92]],
    [[4.13, .66, 1.48], [4.96, -1.47, 1.17], [4.39, -2.35, .64]],
    [[4.47, 1.55, -.92], [5.1, -.52, -1.29], [4.86, -1.45, -2.1]],
    [[3.52, 2.89, -2.27], [4.21, 1.03, -3.48], [3.74, -.71, -4.37]],
  ], .165, 0x292639, 0xe82740)
  mouthParts(root, jet, ruby, [.16, -1.69, 3.14], .3)
  return root
}

function tarantula() {
  const copper = 0xd45b22, umber = 0x572626
  const head = spiderHead(umber, 0xffcf4d, [[[.38, .34, 2.47], .31], [[.99, .42, 2.12], .24], [[.67, .8, 2], .18]])
  for (const side of [-1, 1]) {
    for (let tuft = 0; tuft < 7; tuft++) spine(head, tuft % 2 ? copper : umber, [side * 1.09, .22, 1.9 - tuft * .25], [side * 1.91, 1.03 + tuft * .09, 2.18 - tuft * .41], .26, .01)
  }
  const root = head.build()
  abdomen(root, [0, 0, -.32], part => {
    part.geometry(shellShape, umber, shellAt(2.04, 1.58, 1.97, [0, .18, -1.65]))
    for (const side of [-1, 1]) {
      for (let row = 0; row < 5; row++) spine(part, copper, [0, 1.53, -.92 - row * .41], [side * 1.91, 1.04, -1.12 - row * .54], .24, .012)
    }
  })
  spiderLegs(root, [
    [[2.65, 1.3, 2.49], [3.61, -.09, 3.21], [3.14, -1.62, 3.86]],
    [[3.54, .68, 1.26], [4.59, -.68, 1.68], [4.38, -2.01, 2.04]],
    [[3.81, .26, -.52], [4.68, -1.03, -.77], [4.39, -1.97, -1.38]],
    [[3.09, 1.06, -1.82], [3.92, -.56, -2.62], [3.48, -1.67, -3.36]],
  ], .54, umber, copper, 'hairy')
  mouthParts(root, copper, bone, [.16, -2.04, 3.83], .62)
  return root
}

export const matriarchEyes: Point[] = []
export const matriarchSpinneret: Point = [0, 0, -4.92]
export const matriarchFangs: [Point, Point] = [[-.45, -3.55, 5.1], [.45, -3.55, 5.1]]
export const matriarchCore: Point = [0, -.68, 3.22]

function cocoon(part: Hull, [across, height, depth]: Point, size: number) {
  part.geometry(shellShape, serum, shellAt(size * .87, size, size * .87, [across, height, depth]), true)
  for (let rib = 0; rib < 9; rib++) {
    const angle = rib * Math.PI * 2 / 9
    const wrap = (turn: number, rise: number, radius: number): Point => [across + size * radius * Math.cos(angle + turn), height + rise * size, depth + size * radius * Math.sin(angle + turn)]
    const upper = wrap(.26, .63, .74)
    const belt = wrap(.52, 0, .91)
    const lower = wrap(.78, -.63, .74)
    spine(part, silk, wrap(0, 1.23, .08), upper, size * .19, size * .13)
    spine(part, silk, upper, belt, size * .13, size * .1)
    spine(part, silk, belt, lower, size * .1, size * .13)
    spine(part, silk, lower, wrap(1, -1.09, .06), size * .13, size * .21)
  }
}

export const eggSac = (() => {
  const part = new Hull()
  cocoon(part, [0, 0, 0], 1)
  const root = part.build()
  glow(root, serum, 3.6, [0, 0, .52], .48)
  return root
})()

const brass = 0x9c6a35, bronze = 0x74391d, gilt = 0xb98d4e, gunmetal = 0x2b2626

/**
 * Ages everything unlit in a model: rust blooms in patches, soot gathers, and here and there bare metal shows. Every
 * face is tinted by where it is, so the same part always wears the same way.
 */
export function weathered<T extends THREE.Object3D>(root: T, scale: number): T {
  const rusty = new Color(0x8a3d18), soot = new Color(0x15100e), color = new Color(), middle = new Vector3(), corner = new Vector3()
  root.traverse(part => {
    if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshLambertMaterial)) return
    const spots = part.geometry.getAttribute('position'), colors = part.geometry.getAttribute('color')
    for (let face = 0; face < spots.count; face += 3) {
      middle.setScalar(0)
      for (let index = 0; index < 3; index++) middle.add(corner.fromBufferAttribute(spots, face + index))
      middle.divideScalar(3 * scale)
      const bloom = Math.sin(middle.x * 1.7 + middle.z * .9) + Math.sin(middle.y * 2.3 - middle.x) + Math.sin(middle.z * 2.9 + middle.y * 1.3)
      const speck = THREE.MathUtils.euclideanModulo(Math.sin(middle.x * 91.7 + middle.y * 47.3 + middle.z * 71.9) * 4375.85, 1)
      color.fromBufferAttribute(colors, face)
      color.lerp(rusty, THREE.MathUtils.clamp(.18 + .3 * bloom + .35 * (speck - .5), 0, .85))
      color.lerp(soot, THREE.MathUtils.clamp(.12 - .22 * bloom + .3 * (speck - .6), 0, .7))
      for (let index = 0; index < 3; index++) colors.setXYZ(face + index, color.r, color.g, color.b)
    }
  })
  return root
}

function cog(part: Hull, center: Point, radius: number, teeth: number, phase = 0) {
  const [across, height, depth] = center
  part.cylinder(brass, center, radius * .82, radius * .23, false, teeth * 2)
  part.cylinder(gunmetal, [across, height, depth + radius * .12], radius * .65, radius * .07)
  for (let index = 0; index < teeth; index++) {
    const turn = phase + index * Math.PI * 2 / teeth
    const spoke = index % 2 === 0
    const offset = radius * (spoke ? .5 : .87)
    part.box(brass, [across + offset * Math.cos(turn), height + offset * Math.sin(turn), depth],
      [radius * (spoke ? 1 : .26), radius * 2.6 / teeth, radius * .34], false, [0, 0, turn])
  }
  part.cylinder(gilt, [across, height, depth + radius * .15], radius * .29, radius * .23, false, 6)
}

function furnace(parent: THREE.Group, center: Point, radius: number) {
  const ember = new Hull()
  ember.geometry(shellShape, 0xffeb99, shellAt(radius, radius, radius, [0, 0, 0]), true)
  const core = ember.build()
  core.name = 'core'
  core.position.set(...center)
  glow(core, 0xff620b, radius * 5, [0, 0, 0], .92)
  parent.add(core)
}

/** Where her opened mouth ends, out in front of her, and how wide it is there, in her own units. */
export const mawLip = { depth: 6.7, radius: 2.65 }
/** How many hoops of light line her throat. They are named 'hoop' and run from the lip inward. */
const throatHoops = 6
/**
 * Her mouth thrown open: a flared collar of iron petals round a black throat, lit all the way down by hoops of blue.
 * Hidden until she lets you in.
 */
function maw() {
  const [across, height] = matriarchCore, petals = 12, flesh = new Hull(), root = new THREE.Group()
  root.name = 'maw'
  root.position.set(across, height, 0)
  const rim = (turn: number, radius: number, depth: number): Point => [radius * Math.cos(turn), radius * Math.sin(turn), depth]
  const quad = (color: number, a: Point, b: Point, c: Point, d: Point, luminous = false) =>
    flesh.geometry(new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d].map(point => new Vector3(...point))), color, new Matrix4(), luminous)
  for (let petal = 0; petal < petals; petal++) {
    const from = petal * Math.PI * 2 / petals, to = from + Math.PI * 2 / petals, near = from + .06, far = to - .06, mid = (from + to) / 2
    // The throat, black all the way down, then the collar flaring out of it.
    quad(0x0a0708, rim(from, 1.68, 3.46), rim(to, 1.68, 3.46), rim(to, 1.9, 5.3), rim(from, 1.9, 5.3))
    quad(petal % 2 ? bronze : gunmetal, rim(near, 1.88, 5.28), rim(far, 1.88, 5.28), rim(far, mawLip.radius, mawLip.depth), rim(near, mawLip.radius, mawLip.depth))
    quad(gunmetal, rim(near, 2.1, 5.24), rim(far, 2.1, 5.24), rim(far, mawLip.radius + .16, mawLip.depth - .04), rim(near, mawLip.radius + .16, mawLip.depth - .04))
    // A strip of blue down each petal, pointing in.
    quad(0x9fdcff, rim(mid - .02, 1.95, 5.42), rim(mid + .02, 1.95, 5.42), rim(mid + .055, 2.5, 6.45), rim(mid - .055, 2.5, 6.45), true)
    spine(flesh, brass, rim(mid, mawLip.radius - .05, mawLip.depth - .1), rim(mid, mawLip.radius + .1, mawLip.depth + .55), .15, .01)
  }
  flesh.geometry(new THREE.CircleGeometry(1.7, 24).toNonIndexed(), 0x000000, new Matrix4().makeTranslation(0, 0, 3.47), true)
  root.add(flesh.build())
  for (let index = 0; index < throatHoops; index++) {
    // Each smaller than it need be, so the throat looks far deeper than there is room for.
    const share = index / (throatHoops - 1), radius = 1.78 * .72 ** index * (1 - .1 * share), depth = 5.2 - 1.66 * Math.sqrt(share)
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(radius, .05 * (1 - .6 * share), 6, 32), new THREE.MeshBasicMaterial({ color: 0x9fdcff }))
    hoop.name = 'hoop'
    hoop.position.z = depth
    root.add(hoop)
  }
  root.visible = false
  return root
}

function matriarch() {
  const head = new Hull()
  /** Her eyes, white here so whoever has hold of her can colour them. One went out long ago. */
  const eyes = new Hull()
  head.geometry(shellShape, gunmetal, shellAt(4.93, 4.58, 3.65, [0, 0, -1.27]))
  head.cylinder(bronze, [0, 0, .1], 4.77, 2.1, false, 24, 5)
  head.cylinder(gunmetal, [0, 0, 1.23], 4.42, 1.32, false, 24, 4.7)
  for (let tick = 0; tick < 24; tick++) {
    head.frame.makeRotationZ(tick * Math.PI / 12)
    head.box(tick % 3 ? bronze : brass, [0, 4.37, 1.38], [.85, .89, .79])
    head.cylinder(gilt, [0, 4.37, 1.82], .14, .19, false, 6)
  }
  head.frame.identity()
  head.cylinder(brass, [0, -.68, 2.39], 1.94, 1.53, false, 16, 2.28)
  head.cylinder(dark, [0, -.68, 3.23], 1.72, .34, false, 16)
  head.geometry(shellShape, bronze, shellAt(3.55, 1.73, 1.23, [0, 2.25, 1.83]))
  for (const side of [-1, 1]) {
    cog(head, [side * 3.17, .06, 2.12], 1.21, 12)
    cog(head, [side * 3.42, -1.6, 2.17], .67, 8, .34)
    spine(head, gilt, [side * 2.57, -.87, 2.55], [side * 3.44, -1.58, 2.56], .11, .17)
    for (const [offset, height, depth, radius] of [[.84, 1.99, 3.47, .78], [2.21, 1.71, 3.01, .5], [.59, 3.32, 2.83, .41], [1.66, 3.04, 2.77, .39]]) {
      const across = side * offset
      const eye: Point = [across, height, depth]
      matriarchEyes.push(eye)
      head.cylinder(brass, [across, height, depth - .55], radius * 1.11, 1.08, false, 12, radius * 1.27)
      head.cylinder(dark, eye, radius * .94, .17, false, 12)
      if (side > 0 && offset === 2.21) {
        head.geometry(shellShape, dark, shellAt(radius * .81, radius * .81, radius * .4, eye))
        for (const crack of [.4, 2.1, 3.9]) spine(head, gunmetal, [across, height, depth + radius * .42], [across + radius * .8 * Math.cos(crack), height + radius * .8 * Math.sin(crack), depth + radius * .25], .05, .02)
        continue
      }
      eyes.geometry(shellShape, 0xd8d8d8, shellAt(radius * .81, radius * .81, radius * .52, eye), true)
      eyes.geometry(shellShape, 0xffffff, shellAt(radius * .29, radius * .56, radius * .2, [across, height, depth + radius * .42]), true)
    }
  }
  // Smokestacks on her back, crooked, and pipes burst out of her sides.
  const stacks: Point[] = []
  for (const [across, tall, lean] of [[-1.15, 6.9, -.25], [.2, 7.4, .1], [1.35, 6.3, .4]]) {
    const top: Point = [across + lean, tall, -1.9]
    spine(head, bronze, [across, 3.6, -1.4], top, .52, .43)
    for (const share of [.45, .8, 1]) {
      const at = new Vector3(across, 3.6, -1.4).lerp(new Vector3(...top), share)
      spine(head, share === 1 ? brass : gunmetal, [at.x, at.y - .12, at.z], [at.x, at.y + .12, at.z], .62, .6)
    }
    stacks.push(top)
  }
  for (const side of [-1, 1]) for (const [height, drop] of [[1.5, .9], [-1.1, -.7], [-2.6, -1.3]]) {
    const elbow: Point = [side * 4.9, height + drop * .3, .2]
    spine(head, gunmetal, [side * 3.9, height, .9], elbow, .3, .3)
    spine(head, bronze, elbow, [side * 4.7, height + drop, -1.4], .3, .26)
  }
  const root = head.build()
  const lamps = eyes.build()
  lamps.name = 'eyes'
  root.add(lamps)
  for (const top of stacks) {
    const mouth = new THREE.Object3D()
    mouth.name = 'stack'
    mouth.position.set(...top)
    root.add(mouth)
  }
  furnace(root, matriarchCore, 1.32)
  root.add(maw())
  for (const side of [-1, 1]) {
    const door = new Hull()
    door.frame.makeScale(side, 1, 1)
    door.face(gunmetal, [[0, -1, 0], [-.72, -1.51, 0], [-1.77, -1.51, 0], [-1.77, 1.51, 0], [-.72, 1.51, 0], [0, 1, 0]], .34)
    for (const height of [-.96, 0, .96]) {
      door.box(bronze, [-.9, height, .06], [1.59, .81, .18])
      door.box(brass, [-.92, height + .26, .2], [1.53, .2, .16])
      door.cylinder(gilt, [-.29, height - .1, .2], .105, .13, false, 6)
    }
    spine(door, brass, [0, -1.18, -.14], [0, 1.18, -.14], .22, .22)
    const shutter = door.build()
    shutter.name = 'shutter'
    shutter.position.set(side * 1.79, -.68, 4.96)
    root.add(shutter)
  }
  const pivot: Point = [2.31, -2.18, 2.51]
  const jaw = hinged(pivot)
  cog(jaw, pivot, .87, 10)
  spine(jaw, bronze, pivot, [1.92, -3.96, 4.09], .63, .48)
  for (let coil = 0; coil < 6; coil++) {
    const base: Point = [2.29 - coil * .057, -2.39 - coil * .24, 2.72 + coil * .21]
    spine(jaw, gilt, base, [base[0], base[1] - .12, base[2] + .11], .67, .67)
  }
  spine(jaw, brass, [1.92, -3.96, 4.09], [1.41, -4.31, 4.65], .54, .39)
  spine(jaw, pale, [1.41, -4.31, 4.65], matriarchFangs[1], .44, 0)
  paired(root, jaw, 'jaw', pivot)
  const arm = new Hull()
  spine(arm, brass, [0, 0, 0], [.86, -.85, 1.35], .31, .24)
  spine(arm, steel, [.86, -.85, 1.35], [.23, -1.31, 2.19], .23, .19)
  cog(arm, [.86, -.85, 1.35], .43, 8)
  for (const side of [-1, 1]) {
    const claw: Point = [.22 + side * .36, -1.57, 2.49]
    spine(arm, bronze, [.23, -1.31, 2.19], claw, .18, .14)
    spine(arm, gilt, claw, [.14 + side * .13, -1.83, 2.94], .15, 0)
  }
  paired(root, arm, 'feeler', [3.32, -1.96, 2.08])
  return root
}

function drive(length: number, radius: number, blade = false) {
  const beam = new Hull()
  const end = blade ? length * .56 : length
  beam.box(gunmetal, [0, 0, end / 2], [radius, radius * .83, end])
  for (const side of [-1, 1]) {
    const rail = side * radius * .68
    beam.box(bronze, [rail, 0, end / 2], [radius * .38, radius * .99, end * .95])
    beam.cylinder(pale, [0, rail, end * .5], radius * .21, end * .91)
    beam.cylinder(brass, [0, rail, end * .32], radius * .32, end * .49)
    for (let band = 0; band < 3; band++) {
      beam.cylinder(gunmetal, [0, rail, end * (.34 + band * .09)], radius * .35, end * .035, false, 6)
    }
    if (!blade) {
      beam.frame.makeRotationY(side * Math.PI / 2).setPosition(side * radius * .88, 0, end * .34)
      cog(beam, [0, 0, 0], radius * .91, 10)
      cog(beam, [radius * 1.39, 0, 0], radius * .62, 8, .36)
      beam.frame.identity()
    }
  }
  for (const fraction of [.08, .59, .93]) {
    beam.cylinder(brass, [0, 0, end * fraction], radius, end * .07)
    beam.cylinder(dark, [0, 0, end * fraction], radius * 1.03, end * .025)
  }
  if (blade) {
    const tip = new Vector3(-8, 0, length)
    for (const side of [-1, 1]) {
      const ridge = new Vector3(5, side * 13, end - 7)
      const bend = new Vector3(4, side * 8, 196)
      for (const bevel of [-1, 1]) {
        const heel = new Vector3(bevel * 14, 0, end - 7)
        const edge = new Vector3(4 + bevel * 10, 0, 196)
        const facets = [heel, ridge, bend, heel, bend, edge, edge, bend, tip]
        beam.geometry(new THREE.BufferGeometry().setFromPoints(facets), bevel < 0 ? pale : brass, new Matrix4())
      }
    }
  }
  return beam.build()
}

function clockJoint() {
  const cage = new Hull()
  const rim = new THREE.TorusGeometry(.81, .09, 4, 16).toNonIndexed()
  for (const angle of [0, Math.PI / 2]) {
    cage.frame.makeRotationX(angle)
    cage.geometry(rim, brass, new Matrix4())
    for (let tooth = 0; tooth < 8; tooth++) {
      const turn = (tooth + .5) * Math.PI / 4
      cage.box(bronze, [.89 * Math.cos(turn), .89 * Math.sin(turn), 0], [.2, .23, .26], false, [0, 0, turn])
    }
  }
  cage.geometry(shellShape, gunmetal, shellAt(.7, .7, .7, [0, 0, 0]))
  const joint = cage.build()
  return joint
}

export const clockworkLeg = {
  thigh: weathered(drive(320, 30), 34),
  shin: weathered(drive(300, 22), 30),
  foot: weathered(drive(240, 14, true), 26),
  /** Every joint: a caged ball a unit across from its middle, to be scaled. */
  hinge: weathered(clockJoint(), .4),
}

/** A rounder ball than the other bugs are built from: the spiderlings are polished, not chipped. */
const polished = new THREE.IcosahedronGeometry(1, 3)

function spiderling() {
  const head = new Hull()
  head.geometry(polished, brass, shellAt(1.62, 1.25, 1.62, [0, 0, .95]))
  head.geometry(polished, bronze, shellAt(1.3, .62, 1.2, [0, .72, .82]))
  for (const [[across, height, depth], radius] of [[[.56, .2, 2.24], .5], [[1.18, .42, 1.78], .26], [[.36, .86, 1.98], .2]] as [Point, number][]) {
    for (const side of [-1, 1]) {
      head.geometry(polished, gunmetal, shellAt(radius * 1.22, radius * 1.22, radius, [side * across, height, depth]))
      head.geometry(polished, 0xff7a24, shellAt(radius, radius, radius, [side * across, height, depth + radius * .34]), true)
    }
  }
  const root = head.build()
  abdomen(root, [0, 0, -.31], part => {
    part.geometry(polished, gunmetal, shellAt(1.78, 1.62, 2.05, [0, .42, -2.05]))
    // Bands of brass round it, following its curve, and a furnace glow at its tip.
    for (const [depth, color] of [[-1.15, brass], [-2.05, bronze], [-2.95, brass]] as const) {
      const share = Math.sqrt(1 - ((depth + 2.05) / 2.05) ** 2)
      part.geometry(new THREE.TorusGeometry(1, .09, 6, 28).toNonIndexed(), color, new Matrix4().makeScale(1.8 * share, 1.64 * share, 1.6).setPosition(0, .42, depth))
    }
    part.geometry(polished, 0xff7021, shellAt(.42, .4, .3, [0, .42, -4]), true)
  })
  const key = new Hull()
  key.box(gilt, [0, .46, 0], [.29, .96, .29])
  const loop = new THREE.TorusGeometry(.39, .13, 6, 14).toNonIndexed()
  for (const side of [-1, 1]) key.geometry(loop, brass, new Matrix4().makeTranslation(side * .45, .99, 0))
  const fin = key.build()
  fin.name = 'fin'
  fin.position.set(0, 1.86, -2.05)
  root.add(fin)
  spiderLegs(root, [
    [[2.6, 1.7, 2.3], [3.9, .3, 3.1], [3.7, -1.5, 3.7]],
    [[3.0, 1.5, 1.2], [4.5, -.1, 1.6], [4.4, -1.9, 1.8]],
    [[3.0, 1.6, -.4], [4.5, 0, -.9], [4.3, -1.8, -1.5]],
    [[2.5, 1.9, -1.5], [3.7, .5, -2.7], [3.5, -1.4, -3.9]],
  ], .27, bronze, gilt)
  mouthParts(root, brass, pale, [.19, -1.58, 3.11], .36)
  return root
}

export const swarm = {
  wasp: wasp(),
  moth: moth(),
  beetle: beetle(),
  fly: fly(),
  weaver: weaver(),
  mantis: mantis(),
  lantern: lantern(),
  hornet: hornet(),
  dragonfly: dragonfly(),
  queen: queen(),
  midge: midge(),
  spitter: spitter(),
  jumper: jumper(),
  widow: widow(),
  tarantula: tarantula(),
  matriarch: weathered(matriarch(), 1.1),
  spiderling: weathered(spiderling(), .8),
}

/** The ship a fly is carrying, and the one that flies back to you when the fly dies. */
export const captive = (() => {
  const { ship } = fighter()
  glow(ship, 0xb44dff, 22, [0, 0, 0], .7)
  return ship
})()
