// Canvas painters for the X-ray screening hall: the bag X-ray monitor (idle /
// scanning / the false-colour image of the bag's contents), the body-scanner kiosk
// (shield idle screen, scanning bar, the skeleton result), the hall's posters and
// hanging signs, the floor arrows and the rubber conveyor belt.
import { mulberry32 } from '../textures.js'
import { FONT, roundRect } from '../lobby/paint.js'
import { canvas } from './paint.js'

const CYAN = '#22d3ee'
const ORANGE = '#ff9a2e'

// --- Bag contents --------------------------------------------------------------
// A bag is a list of items laid out inside the case; kind = clean | contraband | anomaly.
export function makeBagContents(seed, kind) {
  const rand = mulberry32(seed)
  const items = []
  const clothes = 2 + Math.floor(rand() * 2)
  for (let i = 0; i < clothes; i++) items.push({ t: 'cloth', x: 0.12 + rand() * 0.45, y: 0.15 + rand() * 0.45, w: 0.28 + rand() * 0.15, h: 0.18 + rand() * 0.1, r: (rand() - 0.5) * 0.4 })
  const extras = ['laptop', 'bottle', 'shoes', 'charger', 'book', 'phone', 'keys']
  for (let i = 0; i < 3; i++) items.push({ t: extras[Math.floor(rand() * extras.length)], x: 0.1 + rand() * 0.6, y: 0.12 + rand() * 0.55, r: (rand() - 0.5) * 1.2 })
  if (kind === 'contraband') items.push({ t: rand() < 0.5 ? 'gun' : 'knife', x: 0.3 + rand() * 0.3, y: 0.3 + rand() * 0.3, r: (rand() - 0.5) * 1.4, hot: true })
  if (kind === 'anomaly') {
    items.push({ t: 'idol', x: 0.45, y: 0.42, r: 0, hot: true })
    items.push({ t: 'teeth', x: 0.2 + rand() * 0.2, y: 0.65, r: rand(), hot: true })
  }
  return items
}

function header(ctx, w, airport, y = 44, px = 30) {
  ctx.fillStyle = CYAN
  ctx.font = FONT(px)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(airport.toUpperCase(), w / 2, y)
  ctx.fillRect(w / 2 - ctx.measureText(airport.toUpperCase()).width / 2, y + px * 0.62, ctx.measureText(airport.toUpperCase()).width, 3)
}

function scanlines(ctx, w, h, a = 0.08) {
  ctx.fillStyle = `rgba(0,0,0,${a})`
  for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1)
}

function bagIcon(ctx, cx, cy, s, color) {
  ctx.strokeStyle = color
  ctx.lineWidth = s * 0.08
  roundRect(ctx, cx - s * 0.75, cy - s * 0.38, s * 1.5, s * 0.9, s * 0.12)
  ctx.stroke()
  roundRect(ctx, cx - s * 0.28, cy - s * 0.62, s * 0.56, s * 0.3, s * 0.08)
  ctx.stroke()
}

function bar(ctx, x, y, w, h, u, color = CYAN) {
  ctx.strokeStyle = color
  ctx.lineWidth = 4
  roundRect(ctx, x, y, w, h, h / 2)
  ctx.stroke()
  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = 14
  roundRect(ctx, x + 5, y + 5, Math.max(h - 10, (w - 10) * u), h - 10, (h - 10) / 2)
  ctx.fill()
  ctx.shadowBlur = 0
}

// The bag X-ray monitor. mode: idle | scan | result.
export function paintXrayScreen(c, { airport, mode = 'idle', progress = 0, items = null, kind = 'clean', blink = false }) {
  const ctx = c.getContext('2d')
  const w = c.width
  const h = c.height
  ctx.fillStyle = '#02040a'
  ctx.fillRect(0, 0, w, h)
  header(ctx, w, airport, 34, 24)
  if (mode === 'idle' || mode === 'scan') {
    bagIcon(ctx, w / 2, h * 0.5, 70, CYAN)
    if (mode === 'scan') bar(ctx, w * 0.14, h * 0.78, w * 0.72, 30, progress)
    else {
      ctx.fillStyle = blink ? CYAN : 'rgba(34,211,238,0.45)'
      ctx.font = FONT(22, 600)
      ctx.fillText('READY', w / 2, h * 0.82)
    }
  } else {
    // False-colour transmission image: blue = dense metal outline, orange = organic.
    const bx = w * 0.12
    const by = h * 0.2
    const bw = w * 0.76
    const bh = h * 0.66
    ctx.fillStyle = 'rgba(40,120,255,0.12)'
    roundRect(ctx, bx, by, bw, bh, 18)
    ctx.fill()
    ctx.strokeStyle = '#3b82f6'
    ctx.lineWidth = 6
    ctx.shadowColor = '#3b82f6'
    ctx.shadowBlur = 10
    roundRect(ctx, bx, by, bw, bh, 18)
    ctx.stroke()
    ctx.lineWidth = 4
    roundRect(ctx, bx + bw * 0.36, by - 26, bw * 0.28, 30, 10)
    ctx.stroke()
    ctx.shadowBlur = 0
    for (const it of items ?? []) drawItem(ctx, bx + it.x * bw, by + it.y * bh, it, bw)
    scanlines(ctx, w, h)
    ctx.textAlign = 'left'
    ctx.font = FONT(14, 600)
    ctx.fillStyle = 'rgba(34,211,238,0.8)'
    ctx.fillText('ENERGY 160kV  ·  DUAL VIEW', 14, h - 14)
    if (kind === 'anomaly' && blink) {
      ctx.fillStyle = 'rgba(255,40,40,0.9)'
      ctx.textAlign = 'right'
      ctx.fillText('UNKNOWN MATTER', w - 14, h - 14)
    }
  }
}

function drawItem(ctx, x, y, it, scale) {
  const s = scale / 6
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(it.r || 0)
  const metal = '#60a5fa'
  const organic = ORANGE
  ctx.lineWidth = 3
  switch (it.t) {
    case 'cloth':
      ctx.fillStyle = 'rgba(255,154,46,0.28)'
      ctx.strokeStyle = 'rgba(255,154,46,0.6)'
      ctx.beginPath()
      ctx.moveTo(0, 0)
      for (let i = 0; i <= 6; i++) ctx.lineTo((i / 6) * it.w * scale * 0.9, Math.sin(i * 1.7) * 4)
      ctx.lineTo(it.w * scale * 0.9, it.h * scale * 0.8)
      ctx.lineTo(0, it.h * scale * 0.8)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    case 'laptop':
      ctx.fillStyle = 'rgba(96,165,250,0.35)'
      ctx.strokeStyle = metal
      ctx.fillRect(-s * 0.9, -s * 0.6, s * 1.8, s * 1.2)
      ctx.strokeRect(-s * 0.9, -s * 0.6, s * 1.8, s * 1.2)
      ctx.fillStyle = '#93c5fd'
      ctx.fillRect(-s * 0.6, s * 0.2, s * 0.5, s * 0.25)
      break
    case 'bottle':
      ctx.fillStyle = 'rgba(34,197,94,0.5)'
      roundRect(ctx, -s * 0.18, -s * 0.5, s * 0.36, s * 1.0, 8)
      ctx.fill()
      ctx.fillRect(-s * 0.08, -s * 0.68, s * 0.16, s * 0.2)
      break
    case 'shoes':
      ctx.fillStyle = 'rgba(255,154,46,0.55)'
      for (const o of [-0.25, 0.25]) {
        ctx.beginPath()
        ctx.ellipse(o * s, 0, s * 0.2, s * 0.48, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    case 'charger':
      ctx.strokeStyle = metal
      ctx.strokeRect(-s * 0.2, -s * 0.15, s * 0.4, s * 0.3)
      ctx.beginPath()
      ctx.moveTo(s * 0.2, 0)
      ctx.bezierCurveTo(s * 0.8, -s * 0.5, s * 0.2, s * 0.8, s * 0.9, s * 0.4)
      ctx.stroke()
      break
    case 'book':
      ctx.fillStyle = 'rgba(255,154,46,0.5)'
      ctx.fillRect(-s * 0.4, -s * 0.3, s * 0.8, s * 0.6)
      break
    case 'phone':
      ctx.fillStyle = 'rgba(96,165,250,0.6)'
      roundRect(ctx, -s * 0.15, -s * 0.3, s * 0.3, s * 0.6, 5)
      ctx.fill()
      break
    case 'keys':
      ctx.strokeStyle = '#bfdbfe'
      ctx.beginPath()
      ctx.arc(0, 0, s * 0.12, 0, Math.PI * 2)
      ctx.moveTo(s * 0.1, 0)
      ctx.lineTo(s * 0.4, 0)
      ctx.stroke()
      break
    case 'gun':
      ctx.fillStyle = '#1e3a8a'
      ctx.strokeStyle = '#bfdbfe'
      ctx.beginPath()
      ctx.moveTo(-s * 0.6, -s * 0.15)
      ctx.lineTo(s * 0.5, -s * 0.15)
      ctx.lineTo(s * 0.5, s * 0.08)
      ctx.lineTo(-s * 0.2, s * 0.08)
      ctx.lineTo(-s * 0.3, s * 0.55)
      ctx.lineTo(-s * 0.58, s * 0.55)
      ctx.lineTo(-s * 0.48, s * 0.08)
      ctx.lineTo(-s * 0.6, s * 0.08)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      break
    case 'knife':
      ctx.fillStyle = '#1e3a8a'
      ctx.strokeStyle = '#bfdbfe'
      ctx.beginPath()
      ctx.moveTo(-s * 0.1, 0)
      ctx.lineTo(s * 0.8, -s * 0.05)
      ctx.lineTo(s * 0.1, s * 0.12)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = ORANGE
      ctx.fillRect(-s * 0.5, -s * 0.06, s * 0.4, s * 0.16)
      break
    case 'idol':
      // A carved figure with one wide eye and a halo of ridges.
      ctx.fillStyle = 'rgba(255,50,50,0.55)'
      ctx.strokeStyle = '#ff6b6b'
      ctx.beginPath()
      ctx.ellipse(0, 0, s * 0.35, s * 0.55, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.ellipse(0, -s * 0.1, s * 0.16, s * 0.1, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#000'
      ctx.beginPath()
      ctx.arc(0, -s * 0.1, s * 0.05, 0, Math.PI * 2)
      ctx.fill()
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.6)
        ctx.lineTo(Math.cos(a) * s * 0.6, Math.sin(a) * s * 0.8)
        ctx.stroke()
      }
      break
    case 'teeth':
      ctx.fillStyle = '#e5e7eb'
      for (let i = 0; i < 7; i++) ctx.fillRect(i * s * 0.12, Math.sin(i) * 4, s * 0.08, s * 0.16)
      break
  }
  ctx.restore()
}

// --- Body scanner kiosk ---------------------------------------------------------
function shield(ctx, cx, cy, s, color) {
  ctx.strokeStyle = color
  ctx.lineWidth = s * 0.07
  ctx.shadowColor = color
  ctx.shadowBlur = 16
  ctx.beginPath()
  ctx.moveTo(cx, cy - s)
  ctx.lineTo(cx + s * 0.85, cy - s * 0.65)
  ctx.lineTo(cx + s * 0.75, cy + s * 0.35)
  ctx.quadraticCurveTo(cx + s * 0.4, cy + s * 0.85, cx, cy + s)
  ctx.quadraticCurveTo(cx - s * 0.4, cy + s * 0.85, cx - s * 0.75, cy + s * 0.35)
  ctx.lineTo(cx - s * 0.85, cy - s * 0.65)
  ctx.closePath()
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy - s * 0.22, s * 0.25, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy + s * 0.55, s * 0.45, Math.PI * 1.05, Math.PI * 1.95)
  ctx.closePath()
  ctx.stroke()
  ctx.shadowBlur = 0
}

function bone(ctx, x1, y1, x2, y2, w) {
  ctx.lineWidth = w
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  for (const [x, y] of [[x1, y1], [x2, y2]]) {
    ctx.beginPath()
    ctx.arc(x, y, w * 0.75, 0, Math.PI * 2)
    ctx.fill()
  }
}

function skeleton(ctx, cx, top, s, color, weird, item) {
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineCap = 'round'
  ctx.shadowColor = color
  ctx.shadowBlur = 12
  const neck = weird ? 0.42 : 0.3
  // Skull + jaw + sockets.
  ctx.lineWidth = s * 0.04
  ctx.beginPath()
  ctx.ellipse(cx, top + s * 0.18, s * 0.17, s * 0.2, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx - s * 0.1, top + s * 0.36)
  ctx.lineTo(cx + s * 0.1, top + s * 0.36)
  ctx.stroke()
  ctx.fillStyle = '#000'
  const sockets = weird ? [-0.08, 0, 0.08] : [-0.065, 0.065]
  for (const o of sockets) {
    ctx.beginPath()
    ctx.ellipse(cx + o * s, top + s * 0.17, s * 0.045, s * 0.055, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = color
  // Spine.
  const sy0 = top + s * neck
  const sy1 = top + s * 1.25
  for (let y = sy0; y < sy1; y += s * 0.055) {
    roundRect(ctx, cx - s * 0.03, y, s * 0.06, s * 0.035, 3)
    ctx.fill()
  }
  // Ribs.
  ctx.lineWidth = s * 0.025
  const ribs = weird ? 9 : 6
  for (let i = 0; i < ribs; i++) {
    const y = sy0 + s * 0.12 + i * s * 0.065
    const rw = s * (0.26 - Math.abs(i - 2) * 0.02)
    for (const d of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(cx, y)
      ctx.quadraticCurveTo(cx + d * rw * 1.1, y - s * 0.02, cx + d * rw, y + s * 0.07)
      ctx.stroke()
    }
  }
  // Clavicles + arms.
  const shY = sy0 + s * 0.08
  const armSets = weird ? [0, 0.2] : [0]
  for (const d of [-1, 1]) {
    bone(ctx, cx, shY, cx + d * s * 0.3, shY, s * 0.03)
    for (const k of armSets) {
      const ex = cx + d * s * (0.38 + k * 0.3)
      const ey = shY + s * (0.42 + k * 0.3)
      bone(ctx, cx + d * s * 0.3, shY + k * s * 0.2, ex, ey, s * 0.035)
      bone(ctx, ex, ey, ex + d * s * 0.05, ey + s * (weird ? 0.6 : 0.4), s * 0.03)
      const hx = ex + d * s * 0.05
      const hy = ey + s * (weird ? 0.6 : 0.4)
      for (let f = -2; f <= 2; f++) bone(ctx, hx, hy, hx + f * s * 0.025, hy + s * (weird ? 0.16 : 0.1), s * 0.012)
    }
  }
  // Pelvis.
  ctx.lineWidth = s * 0.04
  ctx.beginPath()
  ctx.ellipse(cx, sy1 + s * 0.06, s * 0.2, s * 0.1, 0, 0, Math.PI * 2)
  ctx.stroke()
  // Legs + feet.
  for (const d of [-1, 1]) {
    const hx = cx + d * s * 0.12
    const hy = sy1 + s * 0.12
    const kx = cx + d * s * 0.14
    const ky = hy + s * 0.55
    bone(ctx, hx, hy, kx, ky, s * 0.045)
    bone(ctx, kx, ky, kx + d * s * 0.01, ky + s * 0.52, s * 0.04)
    bone(ctx, kx + d * s * 0.01, ky + s * 0.52, kx + d * s * 0.12, ky + s * 0.58, s * 0.03)
  }
  ctx.shadowBlur = 0
  if (item) {
    ctx.strokeStyle = '#ff3b3b'
    ctx.lineWidth = 4
    ctx.setLineDash([8, 6])
    ctx.strokeRect(cx + s * 0.18, sy1 - s * 0.05, s * 0.24, s * 0.3)
    ctx.setLineDash([])
    ctx.fillStyle = '#ff9a2e'
    ctx.save()
    ctx.translate(cx + s * 0.3, sy1 + s * 0.1)
    ctx.rotate(0.5)
    ctx.fillRect(-s * 0.02, -s * 0.12, s * 0.04, s * 0.24)
    ctx.restore()
  }
}

// mode: idle | scan | result; body: clean | item | anomaly
export function paintKiosk(c, { airport, mode = 'idle', progress = 0, body = 'clean', t = 0 }) {
  const ctx = c.getContext('2d')
  const w = c.width
  const h = c.height
  ctx.fillStyle = '#010309'
  ctx.fillRect(0, 0, w, h)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (mode !== 'result') {
    ctx.fillStyle = CYAN
    ctx.font = FONT(30)
    const words = airport.toUpperCase().split(' ')
    const mid = Math.ceil(words.length / 2)
    ctx.fillText(words.slice(0, mid).join(' '), w / 2, 46)
    ctx.fillText(words.slice(mid).join(' '), w / 2, 82)
    ctx.fillRect(w * 0.08, 104, w * 0.84, 3)
    shield(ctx, w / 2, h * 0.47, w * 0.27, CYAN)
    if (mode === 'scan') {
      ctx.fillStyle = CYAN
      ctx.font = FONT(44)
      ctx.fillText('SCANNING', w / 2, h * 0.76)
      bar(ctx, w * 0.1, h * 0.84, w * 0.8, 26, progress)
    } else {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3)
      ctx.font = FONT(26, 600)
      ctx.fillStyle = CYAN
      ctx.fillText('STEP INTO SCANNER', w / 2, h * 0.8)
      ctx.globalAlpha = 1
    }
  } else {
    const weird = body === 'anomaly'
    const color = weird ? '#ff3344' : '#38bdf8'
    skeleton(ctx, w / 2, h * 0.06, h * 0.36, color, weird, body === 'item')
    if (weird) {
      // Tear lines through the image.
      for (let i = 0; i < 6; i++) {
        const y = (Math.sin(t * 7 + i * 3) * 0.5 + 0.5) * h
        ctx.drawImage(c, 0, y, w, 6, (Math.random() - 0.5) * 30, y, w, 6)
      }
    }
    scanlines(ctx, w, h, 0.12)
  }
}

// --- Posters & signs --------------------------------------------------------------
function panel(w, h, bg = '#f4f6fb', frame = '#0b1224') {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = frame
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = bg
  ctx.fillRect(10, 10, w - 20, h - 20)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  return { c, ctx }
}

function noEntry(ctx, x, y, r, draw) {
  ctx.save()
  ctx.translate(x, y)
  ctx.strokeStyle = '#13235e'
  ctx.fillStyle = '#13235e'
  ctx.lineWidth = r * 0.14
  draw(ctx, r)
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(-r * 0.7, -r * 0.7)
  ctx.lineTo(r * 0.7, r * 0.7)
  ctx.stroke()
  ctx.restore()
}

export function paintContraband() {
  const { c, ctx } = panel(640, 400)
  ctx.fillStyle = '#13235e'
  ctx.fillRect(10, 10, 620, 96)
  ctx.fillStyle = '#fff'
  ctx.font = FONT(50)
  ctx.fillText('CONTRABAND ITEMS', 320, 52)
  ctx.font = FONT(16, 600)
  ctx.fillText('DO NOT BRING PROHIBITED OBJECTS THROUGH SCREENING', 320, 90)
  const icons = [
    ['FIREARMS', (g, r) => g.fillRect(-r * 0.5, -r * 0.15, r * 0.9, r * 0.22)],
    ['SHARP\nOBJECTS', (g, r) => {
      g.beginPath()
      g.moveTo(-r * 0.5, r * 0.3)
      g.lineTo(r * 0.5, -r * 0.35)
      g.stroke()
    }],
    ['OCCULT\nOBJECTS', (g, r) => {
      g.beginPath()
      g.ellipse(0, 0, r * 0.25, r * 0.4, 0, 0, Math.PI * 2)
      g.stroke()
    }],
  ]
  icons.forEach(([label, draw], i) => {
    const x = 130 + i * 190
    noEntry(ctx, x, 190, 56, draw)
    ctx.fillStyle = '#13235e'
    ctx.font = FONT(20)
    label.split('\n').forEach((l, j) => ctx.fillText(l, x, 272 + j * 22))
  })
  ctx.fillStyle = '#f2c21b'
  ctx.fillRect(10, 330, 620, 60)
  ctx.fillStyle = '#13235e'
  ctx.font = FONT(17, 700)
  ctx.fillText('Weapons and anomalous objects are not permitted.', 320, 350)
  ctx.fillText('ITEMS WILL BE CONFISCATED. SECURITY WILL BE CALLED.', 320, 372)
  return c
}

export function paintCctv() {
  const { c, ctx } = panel(256, 340, '#f4f6fb', '#0b0d14')
  // Camera icon.
  ctx.save()
  ctx.translate(128, 100)
  ctx.rotate(0.2)
  ctx.fillStyle = '#13235e'
  roundRect(ctx, -56, -24, 100, 44, 8)
  ctx.fill()
  ctx.fillRect(44, -14, 18, 24)
  ctx.fillRect(-14, 18, 14, 34)
  ctx.fillRect(-30, 48, 46, 10)
  ctx.restore()
  ctx.fillStyle = '#13235e'
  ctx.font = FONT(26)
  ctx.fillText('CCTV NOTICE', 128, 186)
  ctx.font = FONT(17, 600)
  ;['This area is under', '24 hour', 'surveillance.'].forEach((l, i) => ctx.fillText(l, 128, 218 + i * 22))
  ctx.font = FONT(13, 600)
  ctx.fillText('All activity is recorded.', 128, 300)
  return c
}

export function paintLostFound() {
  const { c, ctx } = panel(300, 380, '#f4f6fb', '#0b0d14')
  ctx.fillStyle = '#13235e'
  ctx.fillRect(10, 10, 280, 80)
  ctx.fillStyle = '#fff'
  ctx.font = FONT(24)
  ctx.fillText('LOST & FOUND /', 150, 36)
  ctx.fillText('UNATTENDED ITEMS', 150, 66)
  ctx.fillStyle = '#13235e'
  roundRect(ctx, 40, 116, 60, 42, 6)
  ctx.fill()
  ctx.fillRect(58, 106, 24, 12)
  ctx.textAlign = 'left'
  ctx.font = FONT(16, 600)
  ;['Do not leave baggage', 'unattended.', '', 'Report unattended items', 'to security personnel', 'immediately.'].forEach((l, i) => ctx.fillText(l, 34, 190 + i * 22))
  ctx.textAlign = 'center'
  ctx.font = FONT(22)
  ctx.fillText('Thank you.', 150, 340)
  return c
}

export function paintXraySafety() {
  const { c, ctx } = panel(300, 420, '#f4f6fb', '#0b0d14')
  ctx.fillStyle = '#13235e'
  ctx.fillRect(10, 10, 280, 60)
  ctx.fillStyle = '#fff'
  ctx.font = FONT(22)
  ctx.fillText('X-RAY SCREENING SAFETY', 150, 40)
  ctx.fillStyle = '#f2c21b'
  ctx.beginPath()
  ctx.moveTo(56, 92)
  ctx.lineTo(86, 146)
  ctx.lineTo(26, 146)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#13235e'
  ctx.font = FONT(30)
  ctx.fillText('!', 56, 128)
  ctx.textAlign = 'left'
  ctx.font = FONT(15, 600)
  ctx.fillText('Do not place the following', 100, 106)
  ctx.fillText('in luggage:', 100, 126)
  ;['Electronics', 'Flammable items', 'Sharp objects', 'Pressurised cans', 'Unknown organics'].forEach((l, i) => {
    ctx.fillStyle = '#13235e'
    ctx.beginPath()
    ctx.arc(42, 186 + i * 40, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillText(l, 66, 186 + i * 40)
  })
  ctx.textAlign = 'center'
  ctx.font = FONT(14, 600)
  ctx.fillText('Thank you for your cooperation.', 150, 396)
  return c
}

export function paintRestricted() {
  const { c, ctx } = panel(256, 320, '#c0262f', '#0b0d14')
  ctx.fillStyle = '#fff'
  ctx.fillRect(24, 22, 208, 34)
  ctx.fillStyle = '#c0262f'
  ctx.font = FONT(18)
  ctx.fillText('RESTRICTED AREA', 128, 40)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.arc(128, 130, 54, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(128, 100, 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillRect(118, 114, 20, 50)
  ctx.beginPath()
  ctx.moveTo(88, 90)
  ctx.lineTo(168, 170)
  ctx.stroke()
  ctx.font = FONT(17)
  ;['AUTHORIZED', 'PERSONNEL', 'ONLY BEYOND', 'THIS POINT'].forEach((l, i) => ctx.fillText(l, 128, 214 + i * 22))
  return c
}

// Blue hanging sign with an icon glyph and text.
export function paintHangSign(text, glyph = '') {
  const c = canvas(512, 128)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#1d4ed8'
  roundRect(ctx, 0, 0, 512, 128, 14)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'
  ctx.lineWidth = 5
  roundRect(ctx, 8, 8, 496, 112, 10)
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.font = FONT(64)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${glyph}${glyph ? ' ' : ''}${text}`, 256, 68)
  return c
}

// Yellow floor arrow (points toward -v, i.e. "up" the canvas).
export function paintArrow() {
  const c = canvas(128, 128)
  const ctx = c.getContext('2d')
  ctx.strokeStyle = '#f2c21b'
  ctx.lineWidth = 18
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(26, 78)
  ctx.lineTo(64, 34)
  ctx.lineTo(102, 78)
  ctx.stroke()
  return c
}

// Rubber conveyor belt: dark ribs, wear and seam marks (tiles along v).
export function paintBelt(seed = 9) {
  const rand = mulberry32(seed)
  const c = canvas(128, 256)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#17181d'
  ctx.fillRect(0, 0, 128, 256)
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = y % 16 ? '#1d1f25' : '#121318'
    ctx.fillRect(0, y, 128, 4)
  }
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.02 + rand() * 0.03})`
    ctx.fillRect(rand() * 128, rand() * 256, 1 + rand() * 6, 1)
  }
  ctx.fillStyle = '#2a2c33'
  ctx.fillRect(0, 120, 128, 3)
  return c
}
