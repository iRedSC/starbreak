import * as THREE from 'three'
import type { Obstacles } from './orbit'
import { arena } from './orbit'

const { Vector3 } = THREE
/** Rocks enter and leave at least this far from the arena center, well outside where you can fly. */
const nearestEdge = 1150
/** On a bigger level, rocks enter and leave this far past the turn-back distance instead, so they still appear out of reach. */
const edgePastRange = 370
/**
 * Rocks are normally aimed through a box around the arena and re-aimed until they miss the landmark. Past this
 * clearance the landmark fills that box, so rocks are aimed to pass beside it instead, between it and the edge of reach.
 */
const aimBesideAbove = 480
/** The usual three asteroids, and when each first arrives: the first reaches the fight after ~12 s, the others roughly 20 s apart. */
const usual = [34, 48, 26]
const usualHeads = [450, -150, -750]

type Rock = {
  mesh: THREE.Mesh
  sphere: THREE.Sphere
  velocity: THREE.Vector3
  spin: THREE.Vector3
  /** Distance travelled along the current pass; the pass ends at `2 * edge`. */
  travelled: number
}

function boulder(radius: number, random: () => number) {
  const geometry = new THREE.IcosahedronGeometry(radius, 2)
  const vertices = geometry.getAttribute('position')
  const point = new Vector3()
  const lumps = Array.from({ length: 7 }, () => new Vector3().randomDirection())
  for (let index = 0; index < vertices.count; index++) {
    point.fromBufferAttribute(vertices, index).normalize()
    let bulge = 1
    for (const lump of lumps) bulge += Math.max(0, point.dot(lump) - .6) * (random() * .12 + .4)
    for (const crater of lumps.slice(0, 3)) bulge -= Math.max(0, point.dot(crater.clone().negate()) - .85) * 1.1
    point.multiplyScalar(radius * bulge * (.94 + random() * .08))
    vertices.setXYZ(index, point.x, point.y * .82, point.z)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Large asteroids that cross the arena in straight lines, one after another. */
export class Drift {
  private rocks: Rock[]
  /** How far from the arena center a pass starts and ends. */
  private edge: number
  private range: number

  /**
   * `keepClear` is a region no pass may cross, such as the freighter. `sizes` are the asteroids' radii (left out,
   * the usual three) and `range` is how far from the arena center you may fly (left out, 780).
   */
  constructor(scene: THREE.Object3D, obstacles: Obstacles, private random: () => number, private keepClear: THREE.Sphere, { sizes = usual, range = 780 } = {}) {
    this.range = range
    this.edge = Math.max(nearestEdge, range + edgePastRange)
    const material = new THREE.MeshLambertMaterial({ color: 0x544b63, flatShading: true })
    this.rocks = sizes.map((radius, index) => {
      const mesh = new THREE.Mesh(boulder(radius, random), material)
      scene.add(mesh)
      const rock: Rock = { mesh, sphere: obstacles.rock(mesh.position, radius * .86), velocity: new Vector3(), spin: new Vector3(), travelled: 0 }
      this.launch(rock)
      // Stagger arrivals. A farther edge starts them farther back by the same amount, so they still arrive on time.
      const head = (sizes === usual ? usualHeads[index] : 450 - index * 2 * this.edge / sizes.length) - (this.edge - nearestEdge)
      rock.travelled = head
      mesh.position.addScaledVector(rock.velocity.clone().normalize(), head)
      return rock
    })
  }

  private launch(rock: Rock) {
    const random = this.random
    const through = new Vector3(), heading = new Vector3(), gap = new Vector3()
    const clearance = this.keepClear.radius + rock.sphere.radius + 20
    if (clearance < aimBesideAbove) {
      do {
        through.set(random() - .5, (random() - .5) * .4, random() - .5).multiplyScalar(820).add(arena)
        heading.set(random() - .5, (random() - .5) * .35, random() - .5).normalize()
        gap.subVectors(this.keepClear.center, through)
        gap.addScaledVector(heading, -gap.dot(heading))
      } while (gap.length() < clearance)
    } else {
      heading.set(random() - .5, (random() - .5) * .35, random() - .5).normalize()
      // Any direction square to the heading, kept fairly level, then out past the landmark but inside your reach.
      gap.set(random() - .5, (random() - .5) * .4, random() - .5)
      gap.addScaledVector(heading, -gap.dot(heading))
      if (gap.lengthSq() < 1e-6) gap.set(0, 1, 0).addScaledVector(heading, -heading.y)
      gap.setLength(clearance + random() * Math.max(60, this.range - clearance))
      through.copy(this.keepClear.center).add(gap)
    }
    rock.velocity.copy(heading).multiplyScalar(22 + random() * 12)
    rock.spin.set(random() - .5, random() - .5, random() - .5).multiplyScalar(.35)
    rock.mesh.position.copy(through).addScaledVector(heading, -this.edge)
    rock.travelled = 0
  }

  update(delta: number) {
    for (const rock of this.rocks) {
      rock.mesh.position.addScaledVector(rock.velocity, delta)
      rock.mesh.rotation.x += rock.spin.x * delta
      rock.mesh.rotation.y += rock.spin.y * delta
      rock.mesh.rotation.z += rock.spin.z * delta
      rock.travelled += rock.velocity.length() * delta
      if (rock.travelled > this.edge * 2) this.launch(rock)
    }
  }
}
