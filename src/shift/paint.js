// Canvas painters for the counter room: surfaces (drop ceiling, plaster,
// vinyl tiles, carpet, cork), signs and posters, the live LED counter, the
// station screens, and the paperwork (ID cards, boarding passes, portraits).
// Everything is procedural; seeded painters give the same look every load.
import { mulberry32 } from '../textures.js'
import { FONT, drawPlane, roundRect, tex } from '../lobby/paint.js'

export { tex }

export function canvas(w, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function speckle(ctx, w, h, rand, n, colors, rMin = 0.5, rMax = 1.6) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)]
    ctx.beginPath()
    ctx.arc(rand() * w, rand() * h, rMin + rand() * (rMax - rMin), 0, Math.PI * 2)
    ctx.fill()
  }
}

// Soft blotches (stains, wear) of a colour at low alpha.
function blotches(ctx, w, h, rand, n, color, rMin, rMax, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rand() * w
    const y = rand() * h
    const r = rMin + rand() * (rMax - rMin)
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color.replace('A', String(alpha * (0.5 + rand() * 0.5))))
    g.addColorStop(1, color.replace('A', '0'))
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
}

// --- Surfaces ---------------------------------------------------------------------

// Acoustic drop-ceiling tiles: pale lilac-grey fissured panels in a T-bar grid
// (2 x 2 tiles per texture).
export function paintCeiling(size = 512, seed = 3) {
  const rand = mulberry32(seed)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#d9d5e4'
  ctx.fillRect(0, 0, size, size)
  speckle(ctx, size, size, rand, 5200, ['#c3bfd0', '#bdb8cb', '#e8e5f0', '#cac5d6', '#a9a4b8'], 0.4, 1.4)
  // Short fissure worms.
  ctx.strokeStyle = 'rgba(120,114,140,0.35)'
  ctx.lineWidth = 1.2
  for (let i = 0; i < 700; i++) {
    const x = rand() * size
    const y = rand() * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo(x + (rand() - 0.5) * 6, y + (rand() - 0.5) * 6, x + (rand() - 0.5) * 9, y + (rand() - 0.5) * 9)
    ctx.stroke()
  }
  blotches(ctx, size, size, rand, 5, 'rgba(150,130,90,A)', 20, 60, 0.12) // water stains
  // T-bar grid.
  const half = size / 2
  for (const k of [0, half]) {
    ctx.fillStyle = '#f4f3f7'
    ctx.fillRect(k - 5, 0, 10, size)
    ctx.fillRect(0, k - 5, size, 10)
    ctx.fillStyle = 'rgba(70,70,90,0.35)'
    ctx.fillRect(k + 5, 0, 2, size)
    ctx.fillRect(0, k + 5, size, 2)
  }
  ctx.fillStyle = '#f4f3f7'
  ctx.fillRect(size - 5, 0, 5, size)
  ctx.fillRect(0, size - 5, size, 5)
  return c
}

// Mottled beige plaster with faint scuffs.
export function paintPlaster(size = 512, seed = 11, base = '#d6c89c') {
  const rand = mulberry32(seed)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  blotches(ctx, size, size, rand, 60, 'rgba(255,250,225,A)', 30, 120, 0.18)
  blotches(ctx, size, size, rand, 50, 'rgba(150,130,85,A)', 20, 100, 0.12)
  speckle(ctx, size, size, rand, 9000, ['rgba(255,255,240,0.22)', 'rgba(120,105,70,0.18)', 'rgba(90,80,60,0.12)'], 0.3, 1.1)
  ctx.strokeStyle = 'rgba(90,80,60,0.12)'
  for (let i = 0; i < 18; i++) {
    ctx.lineWidth = 1 + rand() * 2
    const x = rand() * size
    const y = rand() * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rand() - 0.5) * 60, y + (rand() - 0.5) * 8)
    ctx.stroke()
  }
  return c
}

// Grey speckled vinyl floor tiles (4 x 4 per texture) with dark seams and scuffs.
export function paintVinyl(size = 512, seed = 21, base = '#4b5160', tiles = 4) {
  const rand = mulberry32(seed)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const step = size / tiles
  for (let y = 0; y < tiles; y++) for (let x = 0; x < tiles; x++) {
    const v = (rand() - 0.5) * 14
    ctx.fillStyle = shade(base, v)
    ctx.fillRect(x * step, y * step, step, step)
  }
  speckle(ctx, size, size, rand, 7000, ['rgba(255,255,255,0.10)', 'rgba(0,0,0,0.16)', 'rgba(170,180,200,0.12)'], 0.4, 1.3)
  blotches(ctx, size, size, rand, 14, 'rgba(0,0,0,A)', 25, 80, 0.12)
  ctx.strokeStyle = 'rgba(15,17,22,0.75)'
  ctx.lineWidth = 2
  for (let k = 0; k <= tiles; k++) {
    ctx.beginPath()
    ctx.moveTo(k * step, 0)
    ctx.lineTo(k * step, size)
    ctx.moveTo(0, k * step)
    ctx.lineTo(size, k * step)
    ctx.stroke()
  }
  return c
}

// Low-pile blue carpet.
export function paintCarpet(size = 256, seed = 31, base = '#1d6ee0') {
  const rand = mulberry32(seed)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  speckle(ctx, size, size, rand, 9000, ['rgba(255,255,255,0.08)', 'rgba(0,0,40,0.18)', 'rgba(120,180,255,0.12)'], 0.3, 0.9)
  blotches(ctx, size, size, rand, 10, 'rgba(0,10,40,A)', 20, 60, 0.12)
  return c
}

// Cork board with a dark wood frame drawn by the mesh; `notes` pins papers on it.
export function paintCork(w = 512, h = 320, seed = 41, notes = 3) {
  const rand = mulberry32(seed)
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#c99a62'
  ctx.fillRect(0, 0, w, h)
  speckle(ctx, w, h, rand, 9000, ['#b78550', '#d8ad78', '#a87443', '#e0bb88'], 0.4, 1.6)
  const pins = ['#e23b3b', '#2fa3ff', '#2fd38a', '#ffcf3d']
  for (let i = 0; i < notes; i++) {
    const nw = w * (0.18 + rand() * 0.06)
    const nh = nw * (1.25 + rand() * 0.2)
    const x = (w / notes) * i + (w / notes - nw) / 2 + (rand() - 0.5) * 12
    const y = h * 0.12 + rand() * h * 0.12
    ctx.save()
    ctx.translate(x + nw / 2, y + nh / 2)
    ctx.rotate((rand() - 0.5) * 0.08)
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillRect(-nw / 2 + 4, -nh / 2 + 5, nw, nh)
    ctx.fillStyle = '#f3f3f6'
    ctx.fillRect(-nw / 2, -nh / 2, nw, nh)
    ctx.fillStyle = '#9aa0b2'
    for (let l = 0; l < 9; l++) ctx.fillRect(-nw / 2 + 10, -nh / 2 + 16 + l * (nh - 30) / 9, (nw - 20) * (0.5 + rand() * 0.5), 2.5)
    if (rand() < 0.5) {
      ctx.fillStyle = '#7d8499'
      ctx.fillRect(nw / 2 - 30, nh / 2 - 30, 20, 20)
    }
    ctx.fillStyle = pins[i % pins.length]
    ctx.beginPath()
    ctx.arc(0, -nh / 2 + 6, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  return c
}

export function paintCardboard(size = 256, seed = 51, label = true) {
  const rand = mulberry32(seed)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#b8936a'
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = 'rgba(120,90,55,0.25)'
  for (let i = 0; i < 60; i++) {
    ctx.lineWidth = 1
    const y = rand() * size
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(size, y + (rand() - 0.5) * 4)
    ctx.stroke()
  }
  speckle(ctx, size, size, rand, 1500, ['rgba(80,60,30,0.15)', 'rgba(255,240,210,0.15)'], 0.4, 1.2)
  ctx.fillStyle = 'rgba(200,180,140,0.6)' // tape
  ctx.fillRect(0, size * 0.45, size, size * 0.1)
  if (label) {
    ctx.fillStyle = '#f2f2f2'
    ctx.fillRect(size * 0.55, size * 0.12, size * 0.32, size * 0.2)
    ctx.fillStyle = '#555'
    for (let l = 0; l < 3; l++) ctx.fillRect(size * 0.58, size * 0.16 + l * 12, size * 0.24, 3)
  }
  return c
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16)
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount))
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount))
  const b = Math.max(0, Math.min(255, (n & 255) + amount))
  return `rgb(${r},${g},${b})`
}

// --- Signs ---------------------------------------------------------------------------

// The dot-matrix "check-ins remaining" board: green LEDs on black.
export function paintLedBoard(c, { airport, count, alert = false }) {
  const ctx = c.getContext('2d')
  const w = c.width
  const h = c.height
  ctx.fillStyle = '#050806'
  ctx.fillRect(0, 0, w, h)
  const col = alert ? '#ff3b3b' : '#3dff6e'
  ctx.strokeStyle = col
  ctx.lineWidth = 5
  ctx.setLineDash([14, 8])
  ctx.strokeRect(14, 14, w - 28, h - 28)
  ctx.setLineDash([])
  ctx.shadowColor = col
  ctx.shadowBlur = 14
  ctx.fillStyle = col
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.font = `700 ${Math.round(h * 0.12)}px "Courier New", monospace`
  ctx.fillText(airport, w / 2, h * 0.2)
  ctx.textAlign = 'left'
  ctx.font = `700 ${Math.round(h * 0.46)}px "Courier New", monospace`
  ctx.fillText(String(Math.max(0, count)).padStart(2, '0'), w * 0.07, h * 0.6)
  ctx.font = `700 ${Math.round(h * 0.15)}px "Courier New", monospace`
  ctx.fillText('CHECK-INS', w * 0.45, h * 0.5)
  ctx.fillText('REMAINING', w * 0.45, h * 0.7)
  ctx.shadowBlur = 0
  // LED grid.
  ctx.fillStyle = 'rgba(0,0,0,0.42)'
  for (let y = 0; y < h; y += 5) ctx.fillRect(0, y, w, 1.6)
  for (let x = 0; x < w; x += 5) ctx.fillRect(x, 0, 1.6, h)
  return c
}

// "CHECK-IN PROCEDURE" poster: three icon rows.
export function paintProcedure(w = 320, h = 400) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#0f1d52'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(14, 14, w - 28, h - 28)
  ctx.fillStyle = '#14286e'
  ctx.fillRect(24, 24, w - 48, h - 48)
  ctx.fillStyle = '#e9eeff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = FONT(36, 700)
  ctx.fillText('CHECK-IN', w / 2, 64)
  ctx.fillText('PROCEDURE', w / 2, 104)
  const rows = [
    ['id', 'VERIFY ID'],
    ['cam', 'TAKE PHOTO'],
    ['pass', 'ISSUE PASS'],
  ]
  rows.forEach(([icon, text], i) => {
    const y = 170 + i * 74
    ctx.fillStyle = '#ffffff'
    roundRect(ctx, 40, y - 24, 48, 48, 8)
    ctx.fill()
    ctx.fillStyle = '#14286e'
    if (icon === 'id') {
      ctx.fillRect(48, y - 12, 14, 18)
      for (let l = 0; l < 3; l++) ctx.fillRect(66, y - 12 + l * 8, 16, 4)
    } else if (icon === 'cam') {
      roundRect(ctx, 46, y - 12, 36, 26, 5)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(64, y + 1, 8, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#14286e'
      ctx.fillRect(56, y - 18, 16, 7)
    } else {
      ctx.fillRect(46, y - 12, 36, 24)
      ctx.fillStyle = '#ffffff'
      for (let l = 0; l < 3; l++) ctx.fillRect(50, y - 7 + l * 7, 18, 3)
      ctx.fillRect(72, y - 9, 2, 18)
    }
    ctx.fillStyle = '#e9eeff'
    ctx.textAlign = 'left'
    ctx.font = FONT(30, 700)
    ctx.fillText(text, 104, y + 2)
  })
  return c
}

// Yellow hazard panel above the lockdown button.
export function paintLockdown(w = 256, h = 320) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffd21f'
  ctx.fillRect(0, 0, w, h)
  // Hazard stripes along the top and bottom.
  for (const y0 of [0, h - 26]) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, y0, w, 26)
    ctx.clip()
    ctx.fillStyle = '#111'
    for (let x = -40; x < w + 40; x += 34) {
      ctx.beginPath()
      ctx.moveTo(x, y0 + 26)
      ctx.lineTo(x + 17, y0)
      ctx.lineTo(x + 34, y0)
      ctx.lineTo(x + 17, y0 + 26)
      ctx.fill()
    }
    ctx.restore()
  }
  // Warning triangle.
  ctx.fillStyle = '#111'
  ctx.beginPath()
  ctx.moveTo(w / 2, 46)
  ctx.lineTo(w / 2 + 46, 124)
  ctx.lineTo(w / 2 - 46, 124)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffd21f'
  ctx.font = FONT(56, 700)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('!', w / 2, 100)
  ctx.fillStyle = '#111'
  ctx.font = FONT(38, 700)
  ctx.fillText('LOCKDOWN', w / 2, 160)
  ctx.font = FONT(18, 600)
  ctx.fillText('ANOMALY AT WINDOW', w / 2, 192)
  ctx.fillText('PRESS TO SEAL', w / 2, 214)
  return c
}

// Black label over the taser dock: "Taser: Ready" or a recharge countdown.
export function paintTaserLabel(c, ready, secondsLeft = 0) {
  const ctx = c.getContext('2d')
  const w = c.width
  const h = c.height
  ctx.fillStyle = '#07080c'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#2a2f3d'
  ctx.lineWidth = 4
  ctx.strokeRect(2, 2, w - 4, h - 4)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = FONT(Math.round(h * 0.34), 600)
  ctx.fillStyle = '#ffffff'
  const label = 'Taser: '
  const state = ready ? 'Ready' : `Charging ${Math.ceil(secondsLeft)}s`
  const lw = ctx.measureText(label).width
  const sw = ctx.measureText(state).width
  const x0 = w / 2 - (lw + sw) / 2
  ctx.textAlign = 'left'
  ctx.fillText(label, x0, h * 0.38)
  ctx.fillStyle = ready ? '#4dff7a' : '#ffb13d'
  ctx.fillText(state, x0 + lw, h * 0.38)
  ctx.fillStyle = '#f2d24a'
  ctx.textAlign = 'center'
  ctx.font = FONT(Math.round(h * 0.2), 500)
  ctx.fillText('Tase anomalies', w / 2, h * 0.76)
  return c
}

// The security camera desk's screen: red "CAMERA SYSTEM OFFLINE".
export function paintCamerasOffline(c, airport, blink = true) {
  const ctx = c.getContext('2d')
  const w = c.width
  const h = c.height
  ctx.fillStyle = '#120003'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#ff2a2a'
  ctx.fillStyle = '#ff2a2a'
  ctx.lineWidth = 4
  ctx.strokeRect(12, 12, w - 24, h - 24)
  ctx.font = FONT(Math.round(h * 0.08), 700)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(airport, 30, h * 0.12)
  // Camera glyph.
  ctx.save()
  ctx.translate(w * 0.16, h * 0.5)
  ctx.rotate(-0.3)
  ctx.lineWidth = 6
  ctx.strokeRect(-60, -24, 110, 48)
  ctx.beginPath()
  ctx.moveTo(50, -14)
  ctx.lineTo(80, -28)
  ctx.lineTo(80, 28)
  ctx.lineTo(50, 14)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(-20, 0, 12, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
  ctx.textAlign = 'center'
  ctx.font = FONT(Math.round(h * 0.09), 700)
  ctx.fillText('CAMERA SYSTEM', w * 0.62, h * 0.36)
  ctx.font = FONT(Math.round(h * 0.2), 700)
  ctx.fillText('OFFLINE', w * 0.62, h * 0.53)
  ctx.font = FONT(Math.round(h * 0.05), 600)
  if (blink) {
    ctx.beginPath()
    ctx.arc(w * 0.33, h * 0.68, 8, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillText('SURVEILLANCE NETWORK OFFLINE', w * 0.64, h * 0.68)
  for (let i = 0; i < 7; i++) ctx.fillRect(w * 0.12 + i * w * 0.11, h * 0.82, w * 0.05, h * 0.06)
  ctx.fillRect(w * 0.12, h * 0.845, w * 0.68, h * 0.01)
  // Scanlines.
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 2)
  return c
}

// The Air Marshal Pass ad (cash only, like every price in the game).
export function paintPassAd(price, w = 320, h = 420) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#0f1c56')
  g.addColorStop(1, '#070c26')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffd21f'
  ctx.font = FONT(44, 700)
  ctx.fillText('AIR', w / 2, 52)
  ctx.font = FONT(64, 700)
  ctx.fillText('MARSHAL', w / 2, 104)
  // Badge star.
  ctx.save()
  ctx.translate(w / 2, 200)
  ctx.fillStyle = '#3fa9ff'
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 26 : 62
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#d8efff'
  ctx.beginPath()
  ctx.arc(0, 0, 18, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = '#ffffff'
  ctx.font = FONT(24, 600)
  ctx.fillText('Free taser every shift', w / 2, 290)
  ctx.font = FONT(18, 500)
  ctx.fillText('+ Anomaly Scanner. Keep it forever.', w / 2, 318)
  ctx.fillStyle = '#ffd21f'
  ctx.fillRect(0, h - 66, w, 66)
  ctx.fillStyle = '#0f1c56'
  ctx.font = FONT(30, 700)
  ctx.fillText(`$${price.toLocaleString('en-US')} CASH`, w / 2, h - 33)
  return c
}

// Hall posters ("TAKE A BREATH", "KEEP YOUR EYES OPEN", ...).
export function paintPoster(title, sub, icon, w = 256, h = 340) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f4f5f8'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#1c2752'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.font = FONT(14, 600)
  ctx.fillText('A MESSAGE FROM SECURITY', 20, 18)
  ctx.font = FONT(36, 700)
  title.split('\n').forEach((line, i) => ctx.fillText(line, 20, 44 + i * 40))
  ctx.font = FONT(14, 500)
  ctx.fillStyle = '#4a5578'
  sub.split('\n').forEach((line, i) => ctx.fillText(line, 20, 140 + i * 18))
  ctx.save()
  ctx.translate(w / 2, h - 80)
  if (icon === 'cloud') {
    ctx.fillStyle = '#7cc4ff'
    for (const [x, y, r] of [[-40, 10, 30], [0, -8, 40], [40, 10, 30]]) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillRect(-70, 10, 140, 30)
    ctx.strokeStyle = '#2f6bd6'
    ctx.lineWidth = 4
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.moveTo(-60, 48 + i * 10)
      ctx.bezierCurveTo(-20, 38 + i * 10, 20, 58 + i * 10, 60, 48 + i * 10)
      ctx.stroke()
    }
  } else if (icon === 'eye') {
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#1c2752'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(-70, 0)
    ctx.quadraticCurveTo(0, -60, 70, 0)
    ctx.quadraticCurveTo(0, 60, -70, 0)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#2f6bd6'
    ctx.beginPath()
    ctx.arc(0, 0, 22, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#0b1024'
    ctx.beginPath()
    ctx.arc(0, 0, 10, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = '#e23b3b'
    ctx.beginPath()
    ctx.arc(0, 0, 50, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = FONT(64, 700)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('!', 0, 4)
  }
  ctx.restore()
  return c
}

// Simple text sign (STAFF ONLY, EXIT, GATES ->).
export function paintSign(text, { w = 512, h = 128, bg = '#13235e', fg = '#ffffff', px = 64, border = true, plane = false } = {}) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  if (border) {
    ctx.strokeStyle = fg
    ctx.globalAlpha = 0.7
    ctx.lineWidth = 4
    ctx.strokeRect(8, 8, w - 16, h - 16)
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = fg
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = FONT(px, 700)
  if (plane) {
    drawPlane(ctx, h * 0.55, h / 2, h * 0.5, fg)
    ctx.fillText(text, w / 2 + h * 0.3, h / 2 + 2)
  } else ctx.fillText(text, w / 2, h / 2 + 2)
  return c
}

// Wall clock face (hands are meshes).
export function paintClockFace(size = 256) {
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const r = size / 2
  ctx.fillStyle = '#fbfbf8'
  ctx.beginPath()
  ctx.arc(r, r, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1a1a1a'
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2
    const long = i % 5 === 0
    ctx.save()
    ctx.translate(r, r)
    ctx.rotate(a)
    ctx.fillRect(-(long ? 3 : 1), -r + 10, long ? 6 : 2, long ? 18 : 8)
    ctx.restore()
  }
  ctx.font = `600 ${Math.round(size * 0.07)}px Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2
    ctx.fillText(String(i), r + Math.sin(a) * r * 0.7, r - Math.cos(a) * r * 0.7)
  }
  return c
}

// --- People and paperwork ------------------------------------------------------------

// A flat ID-photo portrait of a passenger look (blocky head on a blue backdrop).
export function drawPortrait(ctx, x, y, w, h, look, { glitch = false } = {}) {
  const c = look.colors
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  const g = ctx.createLinearGradient(x, y, x, y + h)
  g.addColorStop(0, '#8fb4e8')
  g.addColorStop(1, '#5c84c4')
  ctx.fillStyle = g
  ctx.fillRect(x, y, w, h)
  const cx = x + w / 2
  // Shoulders.
  ctx.fillStyle = c.shirt
  roundRect(ctx, x + w * 0.08, y + h * 0.74, w * 0.84, h * 0.4, w * 0.12)
  ctx.fill()
  // Long hair behind.
  const style = look.hairStyle ?? 'short'
  ctx.fillStyle = c.hair
  if (style === 'long') ctx.fillRect(cx - w * 0.36, y + h * 0.2, w * 0.72, h * 0.58)
  if (style === 'pigtails') for (const s of [-1, 1]) {
    roundRect(ctx, cx + s * w * 0.34 - w * 0.09, y + h * 0.32, w * 0.18, h * 0.42, w * 0.08)
    ctx.fill()
  }
  // Neck + head.
  ctx.fillStyle = c.skin
  ctx.fillRect(cx - w * 0.1, y + h * 0.62, w * 0.2, h * 0.16)
  roundRect(ctx, cx - w * 0.3, y + h * 0.16, w * 0.6, h * 0.54, w * 0.12)
  ctx.fill()
  // Hair on top.
  ctx.fillStyle = c.hair
  if (style === 'cap') ctx.fillStyle = c.cap ?? '#c0392b'
  if (style !== 'bald') {
    roundRect(ctx, cx - w * 0.32, y + h * 0.1, w * 0.64, h * 0.17, w * 0.08)
    ctx.fill()
  }
  if (style === 'cap') ctx.fillRect(cx - w * 0.06, y + h * 0.22, w * 0.42, h * 0.05) // brim
  if (style === 'bun') {
    ctx.beginPath()
    ctx.arc(cx, y + h * 0.1, w * 0.12, 0, Math.PI * 2)
    ctx.fill()
  }
  if (style === 'curly') for (let i = 0; i < 5; i++) {
    ctx.beginPath()
    ctx.arc(cx - w * 0.26 + i * w * 0.13, y + h * 0.14, w * 0.1, 0, Math.PI * 2)
    ctx.fill()
  }
  // Eyes + mouth.
  ctx.fillStyle = '#ffffff'
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(cx + s * w * 0.12, y + h * 0.4, w * 0.065, h * 0.055, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#151515'
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(cx + s * w * 0.12, y + h * 0.41, w * 0.032, 0, Math.PI * 2)
    ctx.fill()
  }
  if (c.glasses) {
    ctx.strokeStyle = '#151515'
    ctx.lineWidth = Math.max(1.5, w * 0.018)
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(cx + s * w * 0.12, y + h * 0.405, w * 0.08, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  ctx.strokeStyle = '#2a1a12'
  ctx.lineWidth = Math.max(1.5, w * 0.02)
  ctx.beginPath()
  ctx.moveTo(cx - w * 0.07, y + h * 0.56)
  ctx.lineTo(cx + w * 0.07, y + h * 0.56)
  ctx.stroke()
  if (glitch) {
    // Horizontal slice offsets: a corrupted photo.
    for (let i = 0; i < 6; i++) {
      const sy = y + Math.random() * h
      const sh = 2 + Math.random() * h * 0.06
      ctx.drawImage(ctx.canvas, x, sy, w, sh, x + (Math.random() - 0.5) * w * 0.3, sy, w, sh)
    }
  }
  ctx.restore()
}

// Passenger travel ID (the card mesh and the View Screen both use it).
export function paintIdCard(p, airport, w = 512, h = 320) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#eef2f6'
  roundRect(ctx, 0, 0, w, h, 22)
  ctx.fill()
  // Guilloche-ish background lines.
  ctx.strokeStyle = 'rgba(80,140,200,0.12)'
  ctx.lineWidth = 1
  for (let i = 0; i < 26; i++) {
    ctx.beginPath()
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, 90 + i * 9 + Math.sin(x * 0.03 + i) * 6)
    ctx.stroke()
  }
  ctx.fillStyle = '#16307a'
  roundRect(ctx, 0, 0, w, 64, 22)
  ctx.fill()
  ctx.fillRect(0, 40, w, 24)
  drawPlane(ctx, 40, 32, 34, '#ffffff')
  ctx.fillStyle = '#ffffff'
  ctx.font = FONT(26, 700)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${airport} TRAVEL ID`, 72, 33)
  drawPortrait(ctx, 22, 82, 150, 188, p.idLook)
  ctx.fillStyle = '#5d6a86'
  ctx.font = FONT(15, 600)
  const rows = [
    ['NAME', p.idName],
    ['DATE OF BIRTH', p.dob],
    ['ID NO.', p.idNo],
    ['EXPIRES', p.expires],
  ]
  rows.forEach(([k, v], i) => {
    ctx.fillStyle = '#5d6a86'
    ctx.font = FONT(15, 600)
    ctx.fillText(k, 196, 92 + i * 46)
    ctx.fillStyle = '#121a33'
    ctx.font = FONT(24, 700)
    ctx.fillText(v, 196, 114 + i * 46)
  })
  // Signature.
  ctx.strokeStyle = '#1c2a66'
  ctx.lineWidth = 2
  ctx.beginPath()
  let sx = 330
  ctx.moveTo(sx, 290)
  for (let i = 0; i < 12; i++) {
    sx += 10
    ctx.lineTo(sx, 290 + Math.sin(i * 1.7 + p.seed) * 10)
  }
  ctx.stroke()
  // Hologram patch.
  const hg = ctx.createLinearGradient(w - 90, 80, w - 30, 140)
  hg.addColorStop(0, 'rgba(255,120,220,0.5)')
  hg.addColorStop(0.5, 'rgba(120,255,240,0.5)')
  hg.addColorStop(1, 'rgba(255,240,120,0.5)')
  ctx.fillStyle = hg
  ctx.beginPath()
  ctx.arc(w - 60, 110, 28, 0, Math.PI * 2)
  ctx.fill()
  return c
}

// Boarding pass: stub on the right, barcode, flight details.
export function paintBoardingPass(p, airport, w = 512, h = 200) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fbfbfd'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#7b4dff'
  ctx.fillRect(0, 0, w, 40)
  drawPlane(ctx, 24, 20, 24, '#ffffff')
  ctx.fillStyle = '#ffffff'
  ctx.font = FONT(20, 700)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${airport} • BOARDING PASS`, 46, 21)
  ctx.fillStyle = '#6b6f85'
  ctx.font = FONT(12, 600)
  const cells = [
    ['PASSENGER', p.bookingName, 16, 60],
    ['FLIGHT', p.flight, 16, 112],
    ['TO', p.dest, 130, 112],
    ['GATE', p.gate, 250, 112],
    ['SEAT', p.seat, 310, 112],
  ]
  for (const [k, v, x, y] of cells) {
    ctx.fillStyle = '#6b6f85'
    ctx.font = FONT(12, 600)
    ctx.fillText(k, x, y)
    ctx.fillStyle = '#141833'
    ctx.font = FONT(20, 700)
    ctx.fillText(v, x, y + 22)
  }
  // Perforation + stub.
  ctx.strokeStyle = '#c9ccd8'
  ctx.setLineDash([6, 6])
  ctx.beginPath()
  ctx.moveTo(372, 40)
  ctx.lineTo(372, h)
  ctx.stroke()
  ctx.setLineDash([])
  const rand = mulberry32(p.seed * 999)
  ctx.fillStyle = '#141833'
  for (let x = 386; x < w - 14; ) {
    const bw = 1 + Math.floor(rand() * 4)
    ctx.fillRect(x, 56, bw, 96)
    x += bw + 1 + Math.floor(rand() * 3)
  }
  ctx.font = FONT(14, 700)
  ctx.textAlign = 'center'
  ctx.fillText(`${p.flight}  ${p.seat}`, 386 + (w - 400) / 2, 172)
  return c
}

// The station's terminal screen (second monitor): idle, or the passenger record.
export function paintTerminal(c, { airport, p = null, scanned = false, photo = false, status = '' }) {
  const ctx = c.getContext('2d')
  const w = c.width
  const h = c.height
  ctx.fillStyle = '#0b1a3e'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#16307a'
  ctx.fillRect(0, 0, w, h * 0.14)
  ctx.fillStyle = '#dfe7ff'
  ctx.font = FONT(Math.round(h * 0.07), 700)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${airport} • CHECK-IN TERMINAL`, w * 0.04, h * 0.07)
  if (!p || !scanned) {
    ctx.textAlign = 'center'
    ctx.font = FONT(Math.round(h * 0.09), 600)
    ctx.fillStyle = '#8fa6e6'
    ctx.fillText(p ? 'INSERT PASSENGER ID' : 'WAITING FOR PASSENGER', w / 2, h * 0.52)
    drawPlane(ctx, w / 2, h * 0.32, h * 0.16, '#3a5bc4')
  } else {
    const rows = [
      ['NAME', p.bookingName],
      ['FLIGHT', `${p.flight} → ${p.dest}`],
      ['SEAT', `${p.seat}   GATE ${p.gate}`],
      ['ID CHECK', 'READ OK'],
      ['PHOTO', photo ? 'CAPTURED' : 'PENDING'],
    ]
    rows.forEach(([k, v], i) => {
      const y = h * (0.24 + i * 0.13)
      ctx.fillStyle = '#7f93cf'
      ctx.font = FONT(Math.round(h * 0.05), 600)
      ctx.fillText(k, w * 0.05, y)
      ctx.fillStyle = k === 'PHOTO' && !photo ? '#ffb13d' : '#ffffff'
      ctx.font = FONT(Math.round(h * 0.07), 700)
      ctx.fillText(v, w * 0.3, y)
    })
  }
  if (status) {
    ctx.fillStyle = '#31c95b'
    ctx.fillRect(0, h * 0.88, w, h * 0.12)
    ctx.fillStyle = '#052a10'
    ctx.textAlign = 'center'
    ctx.font = FONT(Math.round(h * 0.06), 700)
    ctx.fillText(status, w / 2, h * 0.94)
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1)
  return c
}

// "NO SIGNAL" card for the camera monitor when nobody is at the window.
export function paintNoSignal(c, t = 0) {
  const ctx = c.getContext('2d')
  const w = c.width
  const h = c.height
  const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0']
  bars.forEach((b, i) => {
    ctx.fillStyle = b
    ctx.fillRect((i * w) / 7, 0, w / 7 + 1, h * 0.7)
  })
  ctx.fillStyle = '#111'
  ctx.fillRect(0, h * 0.7, w, h * 0.3)
  ctx.fillStyle = '#000'
  ctx.fillRect(w * 0.25, h * 0.36, w * 0.5, h * 0.2)
  ctx.fillStyle = '#fff'
  ctx.font = FONT(Math.round(h * 0.11), 700)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('NO SIGNAL', w / 2, h * 0.46)
  ctx.fillStyle = 'rgba(255,255,255,0.08)'
  const y = (t * 60) % h
  ctx.fillRect(0, y, w, 6)
  return c
}

// Speech bubble sprite canvas (white rounded box with a tail).
export function paintBubble(c, text) {
  const ctx = c.getContext('2d')
  const w = c.width
  const h = c.height
  ctx.clearRect(0, 0, w, h)
  ctx.font = FONT(40, 500)
  const tw = Math.min(w - 40, ctx.measureText(text).width + 60)
  const x = (w - tw) / 2
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  roundRect(ctx, x + 3, 13, tw, h - 46, 24)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  roundRect(ctx, x, 8, tw, h - 46, 24)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(w / 2 - 14, h - 40)
  ctx.lineTo(w / 2, h - 12)
  ctx.lineTo(w / 2 + 14, h - 40)
  ctx.fill()
  ctx.fillStyle = '#20232e'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, w / 2, (h - 38) / 2 + 8, w - 60)
  return c
}

// Bobbing objective arrow (sprite).
export function paintArrow(size = 128) {
  const c = canvas(size)
  const ctx = c.getContext('2d')
  ctx.translate(size / 2, size / 2)
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#0b1640'
  ctx.lineWidth = 8
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(-18, -46)
  ctx.lineTo(18, -46)
  ctx.lineTo(18, 4)
  ctx.lineTo(40, 4)
  ctx.lineTo(0, 48)
  ctx.lineTo(-40, 4)
  ctx.lineTo(-18, 4)
  ctx.closePath()
  ctx.stroke()
  ctx.fill()
  return c
}

// Luggage tag / brand plate for the hard-shell case.
export function paintLuggageBrand(airport, w = 256, h = 96) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#1f3d8a'
  ctx.fillRect(0, 0, w, h)
  drawPlane(ctx, w / 2, h * 0.36, h * 0.42, '#ffffff')
  ctx.fillStyle = '#ffffff'
  ctx.font = FONT(Math.round(h * 0.22), 700)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(airport, w / 2, h * 0.78)
  return c
}

// The staff cooler's front panel.
export function paintCooler(w = 256, h = 512) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, w, 0)
  g.addColorStop(0, '#b3121c')
  g.addColorStop(0.5, '#e3232f')
  g.addColorStop(1, '#a50f18')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#ffffff'
  ctx.font = FONT(54, 700)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.save()
  ctx.translate(w / 2, 70)
  ctx.rotate(-0.08)
  ctx.fillText('FIZZ', 0, 0)
  ctx.restore()
  ctx.font = FONT(22, 600)
  ctx.fillText('ICE COLD', w / 2, 120)
  // Swoosh.
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(10, 160)
  ctx.bezierCurveTo(80, 130, 170, 200, 246, 150)
  ctx.stroke()
  ctx.font = FONT(18, 600)
  ctx.fillText('STAFF ONLY • FREE', w / 2, h - 40)
  return c
}
