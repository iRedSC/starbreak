import * as THREE from 'three'
import type { Obstacles } from './orbit'
import { arena } from './orbit'

const { Vector3 } = THREE
/** Rocks enter and leave this far from the arena center, well outside where you can fly. */
const edge = 1150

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

/** A few large asteroids that cross the arena in straight lines, one after another. */
export class Drift {
  private rocks: Rock[]

  /** `keepClear` is a region no pass may cross, such as the freighter. */
  constructor(scene: THREE.Object3D, obstacles: Obstacles, private random: () => number, private keepClear: THREE.Sphere) {
    const material = new THREE.MeshLambertMaterial({ color: 0x544b63, flatShading: true })
    this.rocks = [34, 48, 26].map((radius, index) => {
      const mesh = new THREE.Mesh(boulder(radius, random), material)
      scene.add(mesh)
      const rock: Rock = { mesh, sphere: obstacles.rock(mesh.position, radius * .86), velocity: new Vector3(), spin: new Vector3(), travelled: 0 }
      this.launch(rock)
      // Stagger arrivals: the first rock reaches the fight after ~12 s, the others roughly 20 s apart.
      const head = [450, -150, -750][index]
      rock.travelled = head
      mesh.position.addScaledVector(rock.velocity.clone().normalize(), head)
      return rock
    })
  }

  private launch(rock: Rock) {
    const random = this.random
    const through = new Vector3(), heading = new Vector3(), gap = new Vector3()
    const clearance = this.keepClear.radius + rock.sphere.radius + 20
    do {
      through.set(random() - .5, (random() - .5) * .4, random() - .5).multiplyScalar(820).add(arena)
      heading.set(random() - .5, (random() - .5) * .35, random() - .5).normalize()
      gap.subVectors(this.keepClear.center, through)
      gap.addScaledVector(heading, -gap.dot(heading))
    } while (gap.length() < clearance)
    rock.velocity.copy(heading).multiplyScalar(22 + random() * 12)
    rock.spin.set(random() - .5, random() - .5, random() - .5).multiplyScalar(.35)
    rock.mesh.position.copy(through).addScaledVector(heading, -edge)
    rock.travelled = 0
  }

  update(delta: number) {
    for (const rock of this.rocks) {
      rock.mesh.position.addScaledVector(rock.velocity, delta)
      rock.mesh.rotation.x += rock.spin.x * delta
      rock.mesh.rotation.y += rock.spin.y * delta
      rock.mesh.rotation.z += rock.spin.z * delta
      rock.travelled += rock.velocity.length() * delta
      if (rock.travelled > edge * 2) this.launch(rock)
    }
  }
}
