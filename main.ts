import './style.css'
import { Scene, Vector3 } from 'three'
import { Combat } from './combat'
import { Flight, Input } from './flight'
import { drawHud, element, sizeHud } from './hud'
import { levels } from './levels'
import type { LifeState } from './lives'
import { buildLevel, hauler } from './orbit'
import type { Level } from './levels'
import { outfit, parseShip, shipIcon, shipName, ships, type Ship } from './ships'
import { bankStart, bonuses, tallyAt, type Row } from './tally'
import { Sound } from './sound'
import { Screen } from './screen'
import { farthest, nearest, view } from './view'

const canvas = element('world') as HTMLCanvasElement
const screen = new Screen(canvas)
const scene = new Scene()
const sound = new Sound()
const input = new Input()
/** Adding ?level=2 to the address starts on that level, and ?ship=AA in that ship. */
const address = new URLSearchParams(location.search)
const requested = Number(address.get('level')) - 1
let stage = Number.isInteger(requested) && requested >= 0 && requested < levels.length ? requested : 0
/** The ship you have picked, and the one this run began in. They differ while a pick waits for the next launch. */
let ship = parseShip(address.get('ship'))
let flown = ship
let world = buildLevel(scene, levels[stage])
/** A ship for `level`, starting where that level says: the one carried over when `life` is given, otherwise the one picked. */
function launch(level: Level, obstacles: typeof world.obstacles, life?: LifeState) {
  if (!life) flown = ship
  const start = level.start && {
    at: new Vector3(...level.start.at).applyMatrix4(hauler),
    facing: new Vector3(...level.start.facing).transformDirection(hauler),
  }
  return new Flight(scene, obstacles, sound, life ?? outfit(ship), start, level.range, level.pace)
}
let pilot = launch(levels[stage], world.obstacles)
let battle = new Combat(scene, pilot, world.obstacles, sound, levels[stage], world.solids)
/** The score you arrived at this level with, which a retry gives back. */
let entryScore = 0
/** 'cleared' is the bonus tally over the live scene; 'jumping' is the flight out to the next level. */
type Mode = 'ready' | 'flying' | 'paused' | 'controls' | 'cleared' | 'jumping' | 'won' | 'lost'
let mode: Mode = 'ready'
const underway = (state: Mode) => state === 'flying' || state === 'cleared' || state === 'jumping'
sound.track(levels[stage].music)
element('sector').textContent = levels[stage].sector
element('place').textContent = levels[stage].name
let muted = false
const touch = matchMedia('(pointer: coarse)').matches
if (touch) element('launch').childNodes[1].textContent = ' Tap to engage '

function resize() {
  const ratio = Math.min(1.65, devicePixelRatio, Math.sqrt(3200000 / (innerWidth * innerHeight)))
  screen.resize(innerWidth, innerHeight)
  pilot.camera.aspect = innerWidth / innerHeight
  pilot.camera.updateProjectionMatrix()
  sizeHud(ratio)
}
resize()
window.addEventListener('resize', resize)

function change(next: Mode) {
  mode = next
  document.body.dataset.mode = next
  input.clear()
  sound.music(underway(next))
  const dialog = !underway(next) && next !== 'ready'
  element('overlay').hidden = !dialog
  if (!dialog) return
  if (document.pointerLockElement === canvas) document.exitPointerLock()
  sound.engine(0, false, false)
  const ended = next === 'won' || next === 'lost'
  element('heading').textContent = { won: `${levels[stage].name} clear`, lost: 'Ship lost', paused: 'Paused', controls: 'Flight controls' }[next]
  element('bindings').hidden = ended
  element('result').textContent = ended ? `${String(battle.score).padStart(6, '0')} points` : ''
  element('resume').hidden = ended
  element('restart').textContent = ended ? 'Fly again' : 'Restart'
  if (ended) sound.play(next === 'won' ? 'win' : 'lost')
  element(ended ? 'restart' : 'resume').focus({ preventScroll: true })
}

function engage() {
  sound.unlock()
  change('flying')
  if (!touch && canvas.requestPointerLock) {
    try { canvas.requestPointerLock()?.catch(() => {}) } catch {}
  }
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

/** Tears down the current level and builds another, carrying score and, when given, lives and upgrades. */
function enter(index: number, score: number, life?: LifeState) {
  battle.dispose()
  world.dispose()
  stage = index
  entryScore = score
  const level = levels[index]
  world = buildLevel(scene, level)
  pilot = launch(level, world.obstacles, life)
  battle = new Combat(scene, pilot, world.obstacles, sound, level, world.solids, score)
  sound.track(level.music)
  element('sector').textContent = level.sector
  element('place').textContent = level.name
  element('tally').hidden = true
  markPicks()
  resize()
}

// The picker lives in the pause dialog.
// One row per zone: a zone ends with its boss.
let zoneRow: HTMLElement | null = null
const levelButtons = levels.map((level, index) => {
  zoneRow ??= element('levels-menu').appendChild(document.createElement('div'))
  const button = zoneRow.appendChild(document.createElement('button'))
  if (level.boss) zoneRow = null
  button.textContent = String(index + 1)
  button.title = `${level.name} (${index + 1})`
  button.setAttribute('aria-label', `Level ${index + 1}: ${level.name}`)
  button.onclick = () => pick(index)
  return { button, index }
})

const shipButtons = ships.map(option => {
  const button = element('ships-menu').appendChild(document.createElement('button'))
  button.innerHTML = shipIcon(option)
  button.title = shipName(option)
  button.setAttribute('aria-label', shipName(option))
  button.onclick = () => pickShip(option)
  return { button, option }
})

/** Lights the current level and the picked ship, and keeps the address pointing at both so a reload stays on them. */
function markPicks() {
  for (const { button, index } of levelButtons) {
    button.setAttribute('aria-current', String(index === stage))
  }
  for (const { button, option } of shipButtons) button.setAttribute('aria-current', String(option === ship))
  // A ship waiting for the next launch lights the button that launches it.
  element('restart').classList.toggle('waiting', ship !== flown)
  const query = new URLSearchParams()
  if (stage) query.set('level', String(stage + 1))
  if (ship !== 'plain') query.set('ship', ship)
  history.replaceState(null, '', query.size ? `?${query}` : location.pathname)
}
markPicks()

/** Picks the ship for every launch from here on. Before the fight starts it swaps in at once; mid-fight your run is left alone. */
function pickShip(option: Ship) {
  ship = option
  if (battle.time === 0) enter(stage, entryScore)
  else markPicks()
}

/** Start any level fresh, in the picked ship, from any screen. */
function pick(index: number) {
  enter(index, 0)
  engage()
}

/** Retry the level you are on with fresh lives and the score you arrived with; after the last level, start over. */
function restart() {
  if (mode === 'won') enter(0, 0)
  else enter(stage, entryScore)
  engage()
}

let tallyRows: Row[] = []
let tallyTime = 0
let tallyBase = 0
let tallyLanded = 0
let tallyBanking = false
function startTally() {
  tallyRows = bonuses({ lives: pilot.lives, upgrade: pilot.upgrade, time: battle.time, par: levels[stage].par, bestChain: battle.bestChain })
  tallyTime = tallyLanded = 0
  tallyBanking = false
  tallyBase = battle.score
  element('tally-rows').replaceChildren(...tallyRows.map(row => {
    const item = document.createElement('li')
    for (const [tag, content] of [['span', row.label], ['em', row.detail], ['strong', '0']]) {
      item.appendChild(document.createElement(tag)).textContent = content
    }
    return item
  }))
  element('tally').hidden = false
  element('tally').classList.remove('banking')
  change('cleared')
}

/** Advances the tally, and returns true once the bonus is fully in the score. */
function runTally(delta: number) {
  tallyTime += delta
  const view = tallyAt(tallyRows, tallyTime)
  const items = element('tally-rows').children
  view.shown.forEach((value, index) => {
    if (value === null) return
    items[index].classList.add('in')
    items[index].lastElementChild!.textContent = String(value)
  })
  const landed = view.shown.filter(value => value !== null).length
  if (landed > tallyLanded) sound.play('tally')
  tallyLanded = landed
  if (view.banking && !tallyBanking) {
    sound.play('bank')
    element('tally').classList.add('banking')
  }
  tallyBanking = view.banking
  element('tally-bonus').textContent = String(view.bonus)
  battle.score = tallyBase + view.banked
  return view.done
}

const jumpLength = 1.5
let jumpTime = 0
let fade = 0
function startJump() {
  jumpTime = 0
  element('tally').hidden = true
  sound.play('jump')
  change('jumping')
}

function arrive() {
  enter(stage + 1, battle.score, pilot.lifeState)
  pilot.arrive()
  const card = element('card')
  element('card-sector').textContent = levels[stage].sector
  element('card-place').textContent = levels[stage].name
  // Re-adding the element restarts its entrance animation.
  card.hidden = true
  void card.offsetWidth
  card.hidden = false
  change('flying')
}

function toggleMute() {
  muted = !muted
  sound.mute(muted)
  element('audio').classList.toggle('muted', muted)
  element('audio').title = `${muted ? 'Unmute' : 'Mute'} (M)`
  element('audio').setAttribute('aria-label', muted ? 'Unmute' : 'Mute')
  element('audio').blur()
}

element('audio').onclick = toggleMute

const distance = element('distance') as HTMLInputElement
distance.min = String(nearest)
distance.max = String(farthest)
distance.value = String(view.distance)
// The game stands still behind the dialog, so each nudge redraws it: you see the distance you are choosing.
distance.oninput = () => {
  view.distance = distance.valueAsNumber
  pilot.reframe()
  draw()
}

element('pause').onclick = () => change('paused')
element('resume').onclick = engage
element('restart').onclick = restart
document.addEventListener('pointerlockchange', () => {
  if (mode === 'flying' && !document.pointerLockElement) change('paused')
})
window.addEventListener('blur', () => { if (mode === 'flying') change('paused') })
window.addEventListener('contextmenu', event => event.preventDefault())
window.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey) return
  const key = event.code
  if (event.ctrlKey) {
    if (mode !== 'flying' || !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyR', 'KeyJ', 'KeyQ', 'KeyE', 'KeyX', 'KeyC', 'Space'].includes(key)) return
    event.preventDefault()
  }
  if (event.repeat) return
  if (key === 'KeyM') return toggleMute()
  // Number keys pick a level from any screen except mid-flight, where they sit too close to the flight keys.
  // 1 to 9 pick those levels; 0 picks the tenth.
  const picked = /^Digit\d$/.test(key) ? (Number(key.slice(5)) + 9) % 10 : -1
  if (picked >= 0 && picked < levels.length && mode !== 'flying' && mode !== 'cleared' && mode !== 'jumping') return pick(picked)
  if (mode === 'lost' || mode === 'won' || mode === 'jumping') return
  if (mode === 'cleared') {
    // Any key skips straight to the payout.
    tallyTime = Math.max(tallyTime, bankStart(tallyRows))
    return
  }
  if (key === 'KeyP' || key === 'Escape' || key === 'KeyH') {
    if (mode === 'paused' || mode === 'controls') engage()
    else change(key === 'KeyH' ? 'controls' : 'paused')
    return
  }
  if (mode === 'ready' && (['Space', 'Enter', 'ShiftLeft', 'ShiftRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyJ', 'KeyQ', 'KeyE', 'KeyX'].includes(key))) {
    if (document.activeElement instanceof HTMLButtonElement) return
    engage()
  }
  if (mode !== 'flying') return
  if (key === 'Space' || key.startsWith('Arrow')) event.preventDefault()
  input.press(key, event.timeStamp)
})
window.addEventListener('keyup', event => {
  input.keys.delete(event.code)
  if (!event.shiftKey) {
    input.keys.delete('ShiftLeft')
    input.keys.delete('ShiftRight')
  }
})

canvas.addEventListener('mousedown', event => {
  if (mode === 'ready') return engage()
  if (mode === 'cleared') tallyTime = Math.max(tallyTime, bankStart(tallyRows))
  if (mode !== 'flying') return
  if (event.button === 0) input.fire = true
  if (event.button === 2) input.tapDrill()
})
window.addEventListener('mouseup', event => {
  if (event.button === 0) input.fire = false
})
window.addEventListener('mousemove', event => {
  if (mode !== 'flying') return
  input.mouseX += event.movementX
  input.mouseY += event.movementY
})

if (touch) {
  let lastX = 0, lastY = 0
  canvas.addEventListener('pointerdown', event => {
    if (mode === 'ready') engage()
    lastX = event.clientX
    lastY = event.clientY
    event.preventDefault()
  })
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') return
    input.mouseX += (event.clientX - lastX) * 2.1
    input.mouseY += (event.clientY - lastY) * 2.1
    lastX = event.clientX
    lastY = event.clientY
  })
  const stick = element('stick')
  const knob = stick.firstElementChild as HTMLElement
  const moveStick = (event: PointerEvent) => {
    const bounds = stick.getBoundingClientRect()
    const across = event.clientX - bounds.left - 51, down = event.clientY - bounds.top - 51
    const length = Math.max(36, Math.hypot(across, down))
    input.strafe = across / length
    input.thrust = -down / length
    knob.style.transform = `translate(${input.strafe * 33}px,${-input.thrust * 33}px)`
  }
  stick.onpointerdown = event => {
    stick.setPointerCapture(event.pointerId)
    moveStick(event)
    const { strafe, thrust } = input
    if (Math.hypot(strafe, thrust) < .45) return
    input.tap(Math.abs(strafe) > Math.abs(thrust) ? (strafe > 0 ? 'KeyD' : 'KeyA') : (thrust > 0 ? 'KeyW' : 'KeyS'), event.timeStamp)
  }
  stick.onpointermove = moveStick
  stick.onlostpointercapture = () => {
    input.strafe = input.thrust = 0
    knob.style.transform = ''
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-key]')) {
    const code = button.dataset.key!
    button.onpointerdown = event => {
      input.press(code)
      button.classList.add('pressed')
      button.setPointerCapture(event.pointerId)
    }
    button.onlostpointercapture = () => {
      input.keys.delete(code)
      button.classList.remove('pressed')
    }
  }
}

function draw() {
  world.sky.position.copy(pilot.camera.position)
  screen.draw(scene, pilot.camera, pilot.speedFraction + pilot.rush + (mode === 'jumping' ? jumpTime * 2.4 : fade * 2))
}

let previous = performance.now()
let idle = 0
function animate(now: number) {
  requestAnimationFrame(animate)
  let delta = Math.min(.075, (now - previous) / 1000)
  previous = now
  idle += delta
  if (mode === 'ready') {
    pilot.follow(delta, idle)
    battle.idle(idle)
    world.scenery.update(delta)
  } else if (mode === 'flying' || mode === 'cleared') {
    // Formations that dance to the music need to know where in it we are. A level without a measured tempo counts two beats a second.
    const { tempo } = levels[stage]
    battle.beat = tempo ? Math.max(0, (sound.musicTime - tempo.first) * tempo.bpm / 60) : battle.time * 2
    const freeze = Math.min(delta, battle.pauseFrame)
    battle.pauseFrame -= freeze
    delta -= freeze
    let remaining = delta
    while (remaining > 0) {
      const step = Math.min(1 / 90, remaining)
      world.scenery.update(step)
      battle.update(input, step)
      remaining -= step
      if (mode !== 'flying') continue
      if (!pilot.lives) change('lost')
      else if (battle.cleared) startTally()
      else continue
      break
    }
    if (mode === 'cleared' && runTally(delta)) {
      if (stage + 1 < levels.length) startJump()
      else {
        element('tally').hidden = true
        change('won')
      }
    }
  } else if (mode === 'jumping') {
    jumpTime += delta
    pilot.jump(delta)
    pilot.follow(delta, idle)
    world.scenery.update(delta)
    if (jumpTime >= jumpLength) arrive()
  } else return
  // The jump whites out as it accelerates, and the new level fades in from white.
  fade = mode === 'jumping' ? Math.min(1, (jumpTime / (jumpLength - .15)) ** 2.5) : Math.max(0, fade - delta / 1.1)
  if (battle.flash) fade = battle.flash
  battle.flash = 0
  element('fade').style.opacity = String(fade)
  draw()
  drawHud(pilot, battle, delta)
}
requestAnimationFrame(animate)
