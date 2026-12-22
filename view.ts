const key = 'starbreak.distance'
/** How far back the camera can sit, as a multiple of the usual distance. */
export const nearest = .6, farthest = 2.5

/** Always a usable distance, whatever it is given. */
const usable = (wanted: number) => Number.isFinite(wanted) ? Math.min(farthest, Math.max(nearest, wanted)) : 1

function remembered() {
  try { return usable(parseFloat(localStorage.getItem(key) ?? '1')) } catch { return 1 }
}

let distance = remembered()

/** Your camera, the same for every ship and level, and remembered between visits. */
export const view = {
  get distance() { return distance },
  set distance(wanted: number) {
    distance = usable(wanted)
    try { localStorage.setItem(key, String(distance)) } catch {}
  },
}
