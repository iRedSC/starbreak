import { Vector3 } from 'three'
import { Combat } from './combat'
import { Flight } from './flight'

export const element = (id: string) => document.getElementById(id)!
const radar = element('radar') as HTMLCanvasElement
const pen = radar.getContext('2d')!
const tau = Math.PI * 2
const point = new Vector3()
const streaks = Array.from({ length: 105 }, () => ({ angle: Math.random() * tau, offset: Math.random(), width: .35 + Math.random() }))
let travel = 0

export function sizeHud(ratio: number) {
  radar.width = innerWidth * ratio
  radar.height = innerHeight * ratio
  pen.setTransform(ratio, 0, 0, ratio, 0, 0)
}

function text(id: string, value: string) {
  const field = element(id)
  if (field.textContent !== value) field.textContent = value
}

function line(startX: number, startY: number, endX: number, endY: number) {
  pen.beginPath()
  pen.moveTo(startX, startY)
  pen.lineTo(endX, endY)
  pen.stroke()
}

function arc(radius: number, start = 0, end = tau) {
  pen.beginPath()
  pen.arc(0, 0, radius, start, end)
  pen.stroke()
}

const cells = Array.from(element('cells').children, cell => cell as HTMLElement)
const gauge = element('cells')
const gainFrames: Keyframe[] = [
  { filter: 'brightness(2.8)', boxShadow: '0 0 14px 3px #ffe1a8' },
  { filter: 'brightness(1)', boxShadow: '0 0 0 0 #ffe1a800' },
]
const deniedFrames: Keyframe[] = [
  { boxShadow: '0 0 12px 3px #ff564c' },
  { boxShadow: '0 0 0 0 #ff564c00' },
]
const shakeFrames: Keyframe[] = [
  { transform: 'translateX(-4px)' },
  { transform: 'translateX(4px)' },
  { transform: 'translateX(-2px)' },
  { transform: 'translateX(0)' },
]
const ships = Array.from(element('ships').children, ship => ship as SVGElement)
const repairFrames: Keyframe[] = [
  { fill: '#43ff9a', filter: 'drop-shadow(0 0 7px #43ff9a) brightness(1.6)' },
  { filter: 'drop-shadow(0 0 0 #43ff9a00) brightness(1)' },
]
const lossFrames: Keyframe[] = [
  { fill: '#ff564c', filter: 'drop-shadow(0 0 7px #ff564c) brightness(1.6)' },
  { filter: 'drop-shadow(0 0 0 #ff564c00) brightness(1)' },
]
let lastPilot: Flight | null = null
let lastLives = ships.length
let lastCharges = 3
let lastDenied = 0

function boostCells(pilot: Flight) {
  const { charges, denied } = pilot
  cells.forEach((cell, index) => cell.classList.toggle('on', index < charges))
  if (pilot === lastPilot && charges > lastCharges) {
    for (let index = lastCharges; index < charges; index++) cells[index]?.animate(gainFrames, { duration: 520, easing: 'ease-out' })
  }
  lastCharges = charges
  lastPilot = pilot
  if (denied > lastDenied) {
    gauge.animate(shakeFrames, { duration: 260 })
    for (const cell of cells) cell.animate(deniedFrames, { duration: 300, easing: 'ease-out' })
  }
  lastDenied = denied
  gauge.closest('section')!.classList.toggle('low', denied > 0)
}

function lifeShips(pilot: Flight) {
  const { lives } = pilot
  // Slots are drawn every frame: a rescue or capture changes whose lives they are without changing the count.
  pilot.lifeSlots.forEach((slot, index) => {
    const ship = ships[index]
    ship.classList.toggle('on', slot.state === 'full')
    ship.classList.toggle('taken', slot.state === 'taken')
    const tone = slot.state === 'taken' ? '' : slot.tone ?? ''
    if (ship.dataset.tone !== tone) ship.dataset.tone = tone
  })
  if (pilot === lastPilot && lives === lastLives) return
  if (pilot === lastPilot) {
    for (let index = lastLives; index < lives; index++) ships[index]?.animate(repairFrames, { duration: 520, easing: 'ease-out' })
    for (let index = lives; index < lastLives; index++) ships[index]?.animate(lossFrames, { duration: 520, easing: 'ease-out' })
  }
  lastLives = lives
  const meter = element('lives')
  meter.classList.toggle('low', lives <= 1)
  meter.setAttribute('aria-valuenow', String(lives))
}

function waveProgress(battle: Combat) {
  const meterElement = element('wave')
  const vigor = battle.bossVigor
  meterElement.classList.toggle('boss', vigor !== null)
  if (vigor !== null) {
    // On a boss level the bar is her health, draining as she is hurt.
    const title = battle.bossTitle ?? ''
    const description = `${title} at ${Math.round(vigor * 100)} percent`
    if (meterElement.getAttribute('aria-valuetext') === description) return
    text('wave-label', title)
    element('wave-fill').style.width = `${vigor * 100}%`
    meterElement.setAttribute('aria-valuemax', '100')
    meterElement.setAttribute('aria-valuenow', String(Math.round(vigor * 100)))
    meterElement.setAttribute('aria-valuetext', description)
    return
  }
  const { waveNumber, waveCount, defeated, totalEnemies } = battle
  const wave = String(waveNumber).padStart(2, '0')
  const total = String(waveCount).padStart(2, '0')
  const meter = element('wave')
  const description = `Wave ${wave} of ${total}, ${defeated} of ${totalEnemies} destroyed`
  if (meter.getAttribute('aria-valuetext') === description) return
  const fraction = totalEnemies > 0 ? Math.min(1, defeated / totalEnemies) : 0
  text('wave-label', `Wave ${wave}/${total}`)
  element('wave-fill').style.width = `${fraction * 100}%`
  meter.setAttribute('aria-valuemax', String(totalEnemies))
  meter.setAttribute('aria-valuenow', String(defeated))
  meter.setAttribute('aria-valuetext', description)
}

export function drawHud(pilot: Flight, battle: Combat, delta: number) {
  const { camera, charges, velocity } = pilot
  const speed = velocity.length()
  text('count', String(battle.enemies.length).padStart(2, '0'))
  text('points', String(battle.score).padStart(6, '0'))
  text('chain', battle.combo > 1 ? `×${battle.combo} CHAIN` : '')
  text('energy', String(charges))
  lifeShips(pilot)
  waveProgress(battle)
  boostCells(pilot)
  element('speed').firstElementChild!.textContent = String(Math.round(speed))
  element('speed').lastElementChild!.textContent = pilot.returning ? 'RETURNING' : pilot.drilling ? 'DRILL' : pilot.braking ? 'BRAKE' : pilot.drifting ? 'COAST' : ''
  const halfWidth = innerWidth / 2, halfHeight = innerHeight / 2
  pen.clearRect(0, 0, innerWidth, innerHeight)
  pen.save()
  pen.translate(halfWidth, halfHeight)
  if (pilot.hurt || pilot.skim || pilot.rebound) {
    const flash = pen.createRadialGradient(0, 0, halfHeight * .4, 0, 0, Math.hypot(halfHeight, halfWidth))
    flash.addColorStop(0, 'transparent')
    flash.addColorStop(1, pilot.hurt ? `rgba(255,50,15,${pilot.hurt * .84})` : pilot.rebound ? `rgba(0,255,160,${pilot.rebound * .85})` : `rgba(0,227,255,${pilot.skim * .45})`)
    pen.fillStyle = flash
    pen.fillRect(-halfWidth, -halfHeight, innerWidth, innerHeight)
  }
  const intensity = pilot.speedFraction
  if (intensity > .02) {
    travel += delta * intensity * 1.24
    const local = velocity.clone().normalize().applyQuaternion(camera.quaternion.clone().invert())
    for (const streak of streaks) {
      const phase = (travel + streak.offset) % 1
      const across = Math.cos(streak.angle), down = Math.sin(streak.angle)
      const radius = halfHeight * (.36 + phase * 2.05)
      const length = phase * phase * intensity * halfHeight * .32
      pen.strokeStyle = `rgba(178,234,255,${phase * intensity * .76})`
      pen.lineWidth = streak.width
      line(across * radius, down * radius, across * radius - length * (local.x + across * local.z), down * radius + length * (local.y - down * local.z))
    }
  }
  pen.shadowColor = '#040917'
  pen.shadowBlur = 4
  // Bugs get an arrow at the screen's edge when out of view. A boss's joints do not, but both get lock brackets.
  const bugs = battle.enemies.length
  const marks = [...battle.enemies, ...battle.parts]
  for (const [index, enemy] of marks.entries()) {
    point.copy(enemy.position).project(camera)
    const across = point.x * halfWidth, down = -point.y * halfHeight
    const locked = enemy === battle.locked || enemy === battle.drillTarget
    const distance = enemy.position.distanceTo(camera.position)
    pen.save()
    pen.lineWidth = 1.6
    const drillReady = enemy === battle.drillTarget
    pen.strokeStyle = drillReady ? '#ffd261' : locked ? '#8affff' : '#ff6864'
    if (point.z > 1 || Math.abs(across) > halfWidth - 23 || Math.abs(down) > halfHeight - 30) {
      if (index >= bugs) {
        pen.restore()
        continue
      }
      const behind = point.z > 1 ? -1 : 1
      const angle = Math.atan2(down * behind, across * behind)
      const radius = Math.min((halfWidth - 30) / Math.abs(Math.cos(angle)), (halfHeight - 66) / Math.abs(Math.sin(angle)))
      pen.rotate(angle)
      pen.translate(radius, 0)
      pen.fillStyle = pen.strokeStyle
      pen.beginPath()
      pen.moveTo(8, 0)
      pen.lineTo(-6, 5)
      pen.lineTo(-3, 0)
      pen.lineTo(-6, -5)
      pen.fill()
    } else if (locked) {
      const size = Math.min(185, halfHeight * enemy.radius * camera.projectionMatrix.elements[5] / distance)
      const extent = size + 7
      pen.translate(across, down)
      for (let corner = 0; corner < 4; corner++) {
        line(extent - 9, extent, extent, extent)
        line(extent, extent, extent, extent - 9)
        pen.rotate(tau / 4)
      }
    }
    pen.restore()
  }
  pen.scale(Math.max(.73, Math.min(1.35, innerHeight / 880)), Math.max(.73, Math.min(1.35, innerHeight / 880)))
  pen.lineWidth = 2
  pen.strokeStyle = battle.drillTarget || pilot.drilling ? '#ffd261' : battle.hit ? '#ffbb53' : '#e2fbff'
  pen.fillStyle = pen.strokeStyle
  pen.beginPath()
  pen.arc(0, 0, 2.7, 0, tau)
  pen.fill()
  if (battle.drillTarget) {
    pen.font = 'bold 13px "Chakra Petch"'
    pen.textAlign = 'center'
    pen.fillText('DRILL', 0, 49)
  }
  for (let corner = 0; corner < 4; corner++) {
    arc(20, .22, Math.PI / 2 - .22)
    line(25, 0, corner % 2 === 0 ? 40 : 32, 0)
    if (battle.hit) line(7, 7, 12 + battle.hit * 4, 12 + battle.hit * 4)
    pen.rotate(Math.PI / 2)
  }
  if (battle.kill) {
    pen.globalAlpha = battle.kill
    pen.strokeStyle = '#ffa941'
    arc(26 + (1 - battle.kill) * 26)
  }
  pen.restore()
}
