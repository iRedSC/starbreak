import { maxLives, type Kind, type LifeState } from './lives'
import { kits, type Upgrade } from './upgrades'

/** A ship you can choose to launch in: the plain fighter, or one that starts with an upgrade already merged. */
export type Ship = 'plain' | Upgrade

type Spec = { name: string, held: readonly [] | readonly [Kind] | readonly [Kind, Kind] }

const specs: Record<Ship, Spec> = {
  plain: { name: 'Fighter', held: [] },
  A: { name: 'Rapid fire', held: ['A'] },
  B: { name: 'Spread shot', held: ['B'] },
  C: { name: 'Big bullets', held: ['C'] },
  AB: { name: 'Rapid spread', held: ['A', 'B'] },
  AA: { name: 'Laser', held: ['A', 'A'] },
  BB: { name: 'Wide spread', held: ['B', 'B'] },
  CC: { name: 'Siege gun', held: ['C', 'C'] },
  AC: { name: 'Rapid heavy', held: ['A', 'C'] },
  BC: { name: 'Heavy spread', held: ['B', 'C'] },
}

/** Every ship, in the order the picker shows them. */
export const ships = Object.keys(specs) as Ship[]
export const shipName = (ship: Ship) => specs[ship].name

/** Reads a ship from text such as the address, falling back to the plain fighter when it names none. */
export function parseShip(text: string | null): Ship {
  return ships.find(ship => ship === text) ?? 'plain'
}

/** Full lives, with the ship's upgrades held just as if you had won them. */
export function outfit(ship: Ship): LifeState {
  return { lives: maxLives, taken: 0, held: specs[ship].held }
}

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`

/** The ship seen from above with the barrels it really fires from: their number, thickness and color. Dashed is rapid fire. */
export function shipIcon(ship: Ship) {
  const kit = ship === 'plain' ? null : kits[ship]
  const barrels = kit ? kit.mounts : [-4.4, 4.4]
  const color = kit ? hex(kit.accent) : 'currentColor'
  const width = ship === 'AA' ? 4 : 1.3 * (kit?.caliber ?? 1)
  const lines = barrels.map(across => {
    const lean = barrels.length < 3 ? 0 : across * .5
    return `<path d="M${12 + across * 1.6} 14L${12 + across * 1.6 + lean} 2" stroke="${color}" stroke-width="${width}"${kit?.rapid ? ' stroke-dasharray="3 1.6"' : ''}/>`
  })
  return `<svg viewBox="0 0 24 30" aria-hidden="true"><use href="#fighter-icon" y="7" fill="currentColor" stroke="none" opacity=".55"/>${lines.join('')}</svg>`
}
