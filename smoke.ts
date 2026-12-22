import { Group, NormalBlending, Sprite, Vector3 } from 'three'
import { glow } from './models'

type Puff = { sprite: Sprite, velocity: Vector3, age: number, life: number, size: number }
const most = 60

/** Soot from old chimneys: slow dark puffs that swell, drift and thin out. */
export class Smoke extends Group {
  private puffs: Puff[] = []

  /** One puff leaves `from`, drifting along `velocity`, growing to about `size` across. */
  puff(from: Vector3, velocity: Vector3, size: number, color = 0x2b2422) {
    if (this.puffs.length >= most) return
    const sprite = glow(this, color, 1, [0, 0, 0], 0)
    sprite.material.blending = NormalBlending
    sprite.material.rotation = Math.random() * 6
    sprite.position.copy(from)
    this.puffs.push({ sprite, velocity: velocity.clone(), age: 0, life: 2.6 + Math.random() * 1.4, size })
  }

  update(delta: number) {
    this.puffs = this.puffs.filter(puff => {
      puff.age += delta
      const share = puff.age / puff.life
      if (share >= 1) {
        puff.sprite.removeFromParent()
        puff.sprite.material.dispose()
        return false
      }
      puff.sprite.position.addScaledVector(puff.velocity, delta)
      puff.sprite.scale.setScalar(puff.size * (.35 + .65 * Math.sqrt(share)))
      puff.sprite.material.opacity = .7 * Math.min(1, share * 6) * (1 - share)
      return true
    })
  }

  dispose() {
    for (const { sprite } of this.puffs) sprite.material.dispose()
    this.puffs = []
    this.removeFromParent()
  }
}
