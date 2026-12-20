import type { Upgrade } from './upgrades'

/** The captor types whose rescued ships upgrade yours. */
export type Kind = 'A'
export type Lives = 0 | 1 | 2 | 3 | 4 | 5
/** Lives currently carried off by captors. They are gone, not empty: nothing but a rescue brings them back. */
type Taken = 0 | 2 | 4
/** Two rescued lives. Their upgrade holds while you have more lives than `floor`, so it survives losing one of the two. */
type Pair = { kind: Kind, floor: Lives }

export type LifeState = { readonly lives: Lives, readonly taken: Taken, readonly pairs: readonly Pair[] }
export type LifeEvent = { type: 'hit' } | { type: 'capture' } | { type: 'rescue', kind: Kind } | { type: 'repair' }
/** One pip of the life meter. `tier` says whose life it is: 0 plain, 1 the first upgrade's, 2 the second's. */
export type Slot = { state: 'taken' } | { state: 'full' | 'empty', tier: 0 | 1 | 2 }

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

const mixes: Record<string, Upgrade> = { A: 'A', AA: 'AA' }

/** The upgrade your ship has right now, from the rescued pairs that still hold. */
export function upgradeOf(state: LifeState): Upgrade | null {
  return mixes[holding(state.pairs, state.lives).map(pair => pair.kind).sort().join('')] ?? null
}

/** The life meter, first life to last. */
export function slots(state: LifeState): Slot[] {
  return Array.from({ length: maxLives }, (_, index): Slot => {
    const count = lives(index + 1)
    if (count > maxLives - state.taken) return { state: 'taken' }
    let tier: 0 | 1 | 2 = 0
    state.pairs.forEach((pair, index) => {
      if (pair.floor < count && count <= pair.floor + 2) tier = index ? 2 : 1
    })
    return { state: count <= state.lives ? 'full' : 'empty', tier }
  })
}
