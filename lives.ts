import type { Upgrade } from './upgrades'

/** The captor types whose rescued ships upgrade yours: A rapid fire, B spread shot, C big bullets. */
export type Kind = 'A' | 'B' | 'C'
/** Each kind's color, everywhere it shows: beam, tether, freed ship, life pips. The stylesheet repeats these. */
export const kindColor: Record<Kind, number> = { A: 0xffa733, B: 0xb8ff5a, C: 0xff6fb1 }
export type Lives = 0 | 1 | 2 | 3 | 4 | 5
/** Lives currently carried off by captors. They are gone, not empty: nothing but a rescue brings them back. */
type Taken = 0 | 2 | 4
/** Two rescued lives. Their upgrade holds while you have more lives than `floor`, so it survives losing one of the two. */
type Pair = { kind: Kind, floor: Lives }

export type LifeState = { readonly lives: Lives, readonly taken: Taken, readonly pairs: readonly Pair[] }
export type LifeEvent = { type: 'hit' } | { type: 'capture' } | { type: 'rescue', kind: Kind } | { type: 'repair' }
/** What an upgrade's lives are colored by: its kind, or the doubled kind when both rescued ships match. */
export type Tone = Kind | 'AA' | 'BB' | 'CC'
/** One pip of the life meter. `tone` says which upgrade this life belongs to, or null for a plain life. */
export type Slot = { state: 'taken' } | { state: 'full' | 'empty', tone: Tone | null }

export const maxLives = 5
export const fresh: LifeState = { lives: maxLives, taken: 0, pairs: [] }

const lives = (count: number) => Math.max(0, Math.min(maxLives, count)) as Lives
const holding = (pairs: readonly Pair[], count: Lives) => pairs.filter(pair => pair.floor < count)

/** The only place lives change. A dead ship stays dead; rescuing a ship nobody took is a bug and throws. */
export function apply(state: LifeState, event: LifeEvent): LifeState {
  if (event.type === 'rescue' && !state.taken) throw new Error('Rescued a ship that was never captured')
  if (!state.lives) return state
  switch (event.type) {
    case 'hit': {
      const left = lives(state.lives - 1)
      return { lives: left, taken: state.taken, pairs: holding(state.pairs, left) }
    }
    case 'capture': {
      // The beam takes your top two lives. With two or fewer, that is all of them.
      if (state.lives <= 2) return { lives: 0, taken: state.taken, pairs: [] }
      const left = lives(state.lives - 2)
      return { lives: left, taken: (state.taken + 2) as Taken, pairs: holding(state.pairs, left) }
    }
    case 'rescue': {
      // Merging heals you fully, and the returned ship's two lives are the top two of the meter.
      const taken = (state.taken - 2) as Taken
      const full = lives(maxLives - taken)
      return { lives: full, taken, pairs: [...state.pairs, { kind: event.kind, floor: lives(full - 2) }] }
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

/** The upgrade your ship has right now, from the rescued pairs that still hold. */
export function upgradeOf(state: LifeState): Upgrade | null {
  const [first, second] = holding(state.pairs, state.lives)
  if (!first) return null
  return second ? mixes[first.kind][second.kind] : first.kind
}

/** The life meter, first life to last. */
export function slots(state: LifeState): Slot[] {
  return Array.from({ length: maxLives }, (_, index): Slot => {
    const count = lives(index + 1)
    if (count > maxLives - state.taken) return { state: 'taken' }
    let tone: Tone | null = null
    state.pairs.forEach((pair, index) => {
      if (pair.floor >= count || count > pair.floor + 2) return
      // The second of two matching ships gets the doubled tone, since together they make a different weapon.
      tone = index && state.pairs[0].kind === pair.kind ? `${pair.kind}${pair.kind}` as Tone : pair.kind
    })
    return { state: count <= state.lives ? 'full' : 'empty', tone }
  })
}
