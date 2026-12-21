const key = 'starbreak.unlocked'
/** The furthest reached this session, so unlocks still work when the browser will not store anything. */
let reached = 1

function stored() {
  try {
    const count = Number(localStorage.getItem(key))
    return Number.isInteger(count) && count > 0 ? count : 1
  } catch {
    return 1
  }
}

/**
 * How many levels are open, counting from the first, out of `total`. Clearing a level opens the next,
 * and that is remembered in this browser. On the development server every level is open, for testing.
 */
export function unlocked(total: number) {
  if (import.meta.env.DEV) return total
  return Math.min(total, Math.max(reached, stored()))
}

/** Opens levels up to and including number `count`. Never closes one. */
export function unlock(count: number) {
  reached = Math.max(reached, count)
  try {
    if (count > stored()) localStorage.setItem(key, String(count))
  } catch {
    // Private windows and blocked storage: progress lasts for this visit only.
  }
}
