import './style.css'
import { Scene } from 'three'
import { Combat } from './combat'
import { Flight, Input } from './flight'
import { drawHud, element, sizeHud } from './hud'
import { approach } from './orbit'
import { Sound } from './sound'
import { Screen } from './screen'

const canvas = element('world') as HTMLCanvasElement
const screen = new Screen(canvas)
const scene = new Scene()
const { sky, obstacles, scenery } = approach(scene)
const sound = new Sound()
const input = new Input()
let pilot = new Flight(scene, obstacles, sound)
let battle = new Combat(scene, pilot, obstacles, sound)
type Mode = 'ready' | 'flying' | 'paused' | 'controls' | 'won' | 'lost'
let mode: Mode = 'ready'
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
  sound.music(next === 'flying')
  const dialog = next !== 'flying' && next !== 'ready'
  element('overlay').hidden = !dialog
  if (!dialog) return
  if (document.pointerLockElement === canvas) document.exitPointerLock()
  sound.engine(0, false, false)
  const ended = next === 'won' || next === 'lost'
  element('heading').textContent = { won: 'Approach clear', lost: 'Ship lost', paused: 'Paused', controls: 'Flight controls' }[next]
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

function restart() {
  battle.dispose()
  pilot = new Flight(scene, obstacles, sound)
  battle = new Combat(scene, pilot, obstacles, sound)
  resize()
  engage()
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
element('controls').onclick = () => change('controls')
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
  const reverse = key === 'ControlLeft' || key === 'ControlRight'
  if (event.ctrlKey && !reverse) {
    if (mode !== 'flying' || !['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyR', 'KeyJ', 'KeyE', 'Space'].includes(key)) return
    event.preventDefault()
  }
  if (event.repeat) return
  if (key === 'KeyM') return toggleMute()
  if (mode === 'lost' || mode === 'won') return
  if (key === 'KeyP' || key === 'Escape' || key === 'KeyH') {
    if (mode === 'paused' || mode === 'controls') engage()
    else change(key === 'KeyH' ? 'controls' : 'paused')
    return
  }
  if (mode === 'ready' && (reverse || ['Space', 'Enter', 'ShiftLeft', 'ShiftRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyJ', 'KeyQ'].includes(key))) {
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

let previous = performance.now()
let idle = 0
function animate(now: number) {
  requestAnimationFrame(animate)
  let delta = Math.min(.075, (now - previous) / 1000)
  previous = now
  if (mode === 'ready') {
    idle += delta
    pilot.follow(delta, idle)
    battle.idle(idle)
    scenery.update(delta)
  } else if (mode === 'flying') {
    const freeze = Math.min(delta, battle.pauseFrame)
    battle.pauseFrame -= freeze
    delta -= freeze
    let remaining = delta
    while (remaining > 0) {
      const step = Math.min(1 / 90, remaining)
      scenery.update(step)
      battle.update(input, step)
      remaining -= step
      if (!pilot.lives || battle.cleared) {
        change(pilot.lives ? 'won' : 'lost')
        break
      }
    }
  } else return
  sky.position.copy(pilot.camera.position)
  screen.draw(scene, pilot.camera, pilot.speedFraction)
  drawHud(pilot, battle, delta)
}
requestAnimationFrame(animate)
