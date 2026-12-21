import type { Upgrade } from './upgrades'

/** The captor types whose rescued ships upgrade yours: A rapid fire, B spread shot, C big bullets. */
export type Kind = 'A' | 'B' | 'C'
/** Each kind's color, everywhere it shows: beam, tether, freed ship, life pips. The stylesheet repeats these. */
export const kindColor: Record<Kind, number> = { A: 0xffa733, B: 0xb8ff5a, C: 0xff6fb1 }
export type Lives = 0 | 1 | 2 | 3 | 4 | 5
/**
 * The upgrades you hold, in the order you won them: none, one, or two. Each is worth exactly one life.
 * The first holds while you have at least four lives and the second only at all five, so every life
 * lost from the top takes one upgrade with it.
 */
type Held = readonly [] | readonly [Kind] | readonly [Kind, Kind]

export type LifeState = {
  readonly lives: Lives
  /** Lives currently carried off by captors, one each. They are gone, not empty: nothing but a rescue brings them back. */
  readonly taken: number
  readonly held: Held
}
export type LifeEvent = { type: 'hit' } | { type: 'capture' } | { type: 'rescue', kind: Kind } | { type: 'repair' }
/** What an upgrade's life is colored by: its kind, or the doubled kind when both upgrades match. */
export type Tone = Kind | 'AA' | 'BB' | 'CC'
/** One pip of the life meter. `tone` says which upgrade this life belongs to, or null for a plain life. */
export type Slot = { state: 'taken' } | { state: 'full' | 'empty', tone: Tone | null }

export const maxLives = 5
export const fresh: LifeState = { lives: maxLives, taken: 0, held: [] }

const lives = (count: number) => Math.max(0, Math.min(maxLives, count)) as Lives
/** How many upgrades that many lives can carry: none below four, one at four, two at five. */
const room = (count: Lives) => Math.max(0, count - 3)
/** The upgrades that survive at `count` lives. The ones that do not are gone for good. */
const keep = (held: Held, count: Lives) => held.slice(0, room(count)) as unknown as Held

/** The only place lives change. A dead ship stays dead; rescuing a ship nobody took is a bug and throws. */
export function apply(state: LifeState, event: LifeEvent): LifeState {
  if (event.type === 'rescue' && !state.taken) throw new Error('Rescued a ship that was never captured')
  if (!state.lives) return state
  switch (event.type) {
    case 'hit': {
      const left = lives(state.lives - 1)
      return { lives: left, taken: state.taken, held: keep(state.held, left) }
    }
    case 'capture': {
      // The beam takes your top life, and whatever upgrade rode on it. Your last life is all of you.
      const left = lives(state.lives - 1)
      return left ? { lives: left, taken: state.taken + 1, held: keep(state.held, left) } : { lives: 0, taken: state.taken, held: [] }
    }
    case 'rescue': {
      // Merging heals you fully and adds the returned ship's upgrade on top of any you still hold.
      const taken = state.taken - 1
      return { lives: lives(maxLives - taken), taken, held: [...state.held, event.kind].slice(0, 2) as unknown as Held }
    }
    case 'repair':
      return canRepair(state) ? { ...state, lives: lives(state.lives + 1) } : state
    default:
      return event satisfies never
  }
}

export function canRepair(state: LifeState) {
  return state.lives > 0 && state.lives < maxLives - state.taken
}

const mixes: Record<Kind, Record<Kind, Upgrade>> = {
  A: { A: 'AA', B: 'AB', C: 'AC' },
  B: { A: 'AB', B: 'BB', C: 'BC' },
  C: { A: 'AC', B: 'BC', C: 'CC' },
}

/** The upgrade your ship has right now: the upgrades you hold that your current lives can carry. */
export function upgradeOf(state: LifeState): Upgrade | null {
  const [first, second] = keep(state.held, state.lives)
  if (!first) return null
  return second ? mixes[first][second] : first
}

/**
 * The life meter, first life to last. With one upgrade, lives four and five take its color. With two,
 * life five takes the second's instead, stacked on top of the first's at four.
 */
export function slots(state: LifeState): Slot[] {
  const [first, second] = state.held
  const top: Tone | null = second ? (second === first ? `${second}${second}` as Tone : second) : first ?? null
  return Array.from({ length: maxLives }, (_, index): Slot => {
    const count = index + 1
    if (count > maxLives - state.taken) return { state: 'taken' }
    return { state: count <= state.lives ? 'full' : 'empty', tone: count === 5 ? top : count === 4 ? first ?? null : null }
  })
}
