import type { Upgrade } from './upgrades'

export type Row = { label: string, detail: string, value: number }

const upgradeBonus: Record<Upgrade, { detail: string, value: number }> = {
  A: { detail: 'Rapid fire', value: 1500 },
  B: { detail: 'Spread shot', value: 1500 },
  C: { detail: 'Big bullets', value: 1500 },
  AA: { detail: 'Laser', value: 4000 },
  AB: { detail: 'Rapid spread', value: 4000 },
  AC: { detail: 'Rapid heavy', value: 4000 },
  BB: { detail: 'Wide spread', value: 4000 },
  BC: { detail: 'Heavy spread', value: 4000 },
  CC: { detail: 'Siege gun', value: 4000 },
}

/** What a cleared level pays out. Rows that cannot apply are left off rather than shown as zero. */
export function bonuses(run: { lives: number, upgrade: Upgrade | null, time: number, par: number, bestChain: number }): Row[] {
  const spare = Math.max(0, Math.floor(run.par - run.time))
  const minutes = Math.floor(run.time / 60), seconds = Math.floor(run.time % 60)
  const rows: Row[] = [{ label: 'Lives', detail: `${run.lives} × 500`, value: run.lives * 500 }]
  if (run.upgrade) rows.push({ label: 'Upgrade', ...upgradeBonus[run.upgrade] })
  rows.push({ label: 'Speed', detail: `${minutes}:${String(seconds).padStart(2, '0')}`, value: spare * 20 })
  rows.push({ label: 'Best chain', detail: `×${run.bestChain}`, value: run.bestChain * 200 })
  return rows
}

const firstRow = .7
const rowGap = .8
const countTime = .55
const bankDelay = .6
const bankTime = 1
const hold = .9
const ease = (fraction: number) => 1 - (1 - Math.min(1, Math.max(0, fraction))) ** 3

/** When the rows have all landed and the bonus starts pouring into the score. Skipping jumps here. */
export const bankStart = (rows: readonly Row[]) => firstRow + rows.length * rowGap + bankDelay

/**
 * The whole tally as a function of time: each row lands and counts up in turn,
 * then the bonus drains into the score. `banked` is how much has reached the score so far.
 */
export function tallyAt(rows: readonly Row[], time: number) {
  const shown = rows.map((row, index) => {
    const since = time - firstRow - index * rowGap
    return since < 0 ? null : Math.round(row.value * ease(since / countTime))
  })
  const total = rows.reduce((sum, row) => sum + row.value, 0)
  const banking = time - bankStart(rows)
  const banked = banking < 0 ? 0 : Math.round(total * ease(banking / bankTime))
  const counted = shown.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  return { shown, bonus: counted - banked, banked, banking: banking >= 0, done: banking >= bankTime + hold }
}
