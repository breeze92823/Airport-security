// Canvas painters for the airport lobby. Everything is drawn once at load (the
// live boards repaint their own canvas on change). Same seed = same look.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { fbm, heightToNormal, mulberry32 } from '../textures.js'

export const FONT = (px, weight = 700) => `${weight} ${px}px Fredoka, "Arial Black", sans-serif`

function canvas(w, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

export function tex(c, { repeat = [1, 1], srgb = true, aniso = 8 } = {}) {
  const t = new CanvasTexture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(repeat[0], repeat[1])
  t.anisotropy = aniso
  if (srgb) t.colorSpace = SRGBColorSpace
  return t
}

// Asphalt: dark aggregate with speckle, tar patches, fine cracks and wet-ish
// darker blotches -> colour, normal and roughness maps (tileable).
export function paintAsphalt(size = 512, seed = 71) {
  const rand = mulberry32(seed)
  const grain = fbm(size, 64, 2, seed)
  const blot = fbm(size, 4, 4, seed + 1)
  const mid = fbm(size, 12, 3, seed + 2)
  const height = new Float32Array(size * size)
  const color = canvas(size)
  const rough = canvas(size)
  const ctx = color.getContext('2d')
  const rctx = rough.getContext('2d')
  const img = ctx.createImageData(size, size)
  const rim = rctx.createImageData(size, size)
  for (let i = 0; i < size * size; i++) {
    const g = grain[i]
    const pebble = g > 0.7 ? (g - 0.7) * 1.4 : 0
    const tar = Math.max(0, blot[i] - 0.56) * 1.6
    let v = 76 + mid[i] * 12 + pebble * 50 - tar * 14
    v += (rand() - 0.5) * 10
    img.data[i * 4] = v * 0.95
    img.data[i * 4 + 1] = v * 0.97
    img.data[i * 4 + 2] = v * 1.05
    img.data[i * 4 + 3] = 255
    height[i] = g * 0.6 + pebble * 0.6
    const r = 225 - tar * 160 - pebble * 30
    rim.data[i * 4] = rim.data[i * 4 + 1] = rim.data[i * 4 + 2] = r
    rim.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  rctx.putImageData(rim, 0, 0)
  // Hairline cracks.
  ctx.strokeStyle = 'rgba(15,15,20,0.35)'
  ctx.lineWidth = 1
  for (let k = 0; k < 3; k++) {
    let x = rand() * size
    let y = rand() * size
    let a = rand() * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(x, y)
    for (let s = 0; s < 26; s++) {
      a += (rand() - 0.5) * 0.9
      x += Math.cos(a) * 5
      y += Math.sin(a) * 5
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  return { color, normal: heightToNormal(height, size, 1.2), rough }
}

// Pale stone blocks (perimeter wall, pillars, pedestal bases): staggered rows of
// slightly different greys with recessed mortar -> colour + normal.
export function paintStone(size = 256, rows = 4, cols = 2, seed = 33) {
  const rand = mulberry32(seed)
  const noise = fbm(size, 16, 3, seed)
  const height = new Float32Array(size * size)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  const rh = size / rows
  const cw = size / cols
  const shades = Array.from({ length: rows * (cols + 1) }, () => 0.86 + rand() * 0.14)
  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / rh)
    const off = r % 2 ? cw / 2 : 0
    const dy = Math.min(y % rh, rh - (y % rh))
    for (let x = 0; x < size; x++) {
      const xx = (x + off) % size
      const k = Math.floor(xx / cw)
      const dx = Math.min(xx % cw, cw - (xx % cw))
      const edge = Math.min(1, Math.max(0, (Math.min(dx, dy) - 2) / 2.5))
      const i = y * size + x
      const n = noise[i]
      height[i] = edge * 0.8 + n * 0.2
      const base = (196 + n * 40) * shades[r * (cols + 1) + k] * (0.55 + edge * 0.45)
      img.data[i * 4] = base
      img.data[i * 4 + 1] = base
      img.data[i * 4 + 2] = base * 1.02
      img.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return { color: c, normal: heightToNormal(height, size, 3) }
}

// Short grass seen at night: dark mottled green with blade strokes.
export function paintLawn(size = 256, seed = 12) {
  const rand = mulberry32(seed)
  const n = fbm(size, 8, 4, seed)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  for (let i = 0; i < size * size; i++) {
    const v = n[i]
    img.data[i * 4] = 40 + v * 30
    img.data[i * 4 + 1] = 78 + v * 60
    img.data[i * 4 + 2] = 32 + v * 20
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  for (let k = 0; k < 2200; k++) {
    const x = rand() * size
    const y = rand() * size
    ctx.strokeStyle = rand() < 0.5 ? 'rgba(120,170,80,0.35)' : 'rgba(20,45,20,0.35)'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rand() - 0.5) * 3, y - 3 - rand() * 4)
    ctx.stroke()
  }
  return c
}

// Radial glow (light pools on the ground, halos): white, tinted by the material.
export function paintRadial(size = 128, falloff = [[0, 1], [0.25, 0.6], [0.6, 0.18], [1, 0]]) {
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [t, a] of falloff) g.addColorStop(t, `rgba(255,255,255,${a})`)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  return c
}

// Vertical fade: opaque at the bottom (v=0) to clear at the top, with a brighter rim line.
export function paintZoneWall(size = 128) {
  const c = canvas(8, size)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, size, 0, 0)
  g.addColorStop(0, 'rgba(255,255,255,0.95)')
  g.addColorStop(0.08, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.5, 'rgba(255,255,255,0.16)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 8, size)
  return c
}

// The moon: pale disc with soft maria and a few craters, limb darkening, clear outside.
export function paintMoon(size = 256, seed = 5) {
  const rand = mulberry32(seed)
  const n = fbm(size, 5, 4, seed)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(size, size)
  const r = size / 2 - 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - size / 2
      const dy = y - size / 2
      const d = Math.hypot(dx, dy) / r
      const i = y * size + x
      if (d > 1) continue
      const limb = Math.pow(1 - d * d, 0.25)
      const maria = n[i] > 0.55 ? 0.72 : 1
      const v = (190 + n[i] * 65) * maria * (0.55 + limb * 0.45)
      img.data[i * 4] = v * 0.97
      img.data[i * 4 + 1] = v * 1.0
      img.data[i * 4 + 2] = v * 0.92
      img.data[i * 4 + 3] = Math.min(255, (1 - d) * 255 * 40)
    }
  }
  ctx.putImageData(img, 0, 0)
  ctx.globalCompositeOperation = 'source-atop'
  for (let k = 0; k < 18; k++) {
    const a = rand() * Math.PI * 2
    const d = Math.sqrt(rand()) * r * 0.85
    const cr = 3 + rand() * 12
    const x = size / 2 + Math.cos(a) * d
    const y = size / 2 + Math.sin(a) * d
    ctx.fillStyle = 'rgba(70,70,60,0.25)'
    ctx.beginPath()
    ctx.arc(x, y, cr, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,240,0.25)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(x - 1, y - 1, cr, Math.PI * 0.9, Math.PI * 1.9)
    ctx.stroke()
  }
  return c
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

// Outlined, slightly slanted game text drawn at (x, y) (centre-aligned by default).
export function slantText(ctx, text, x, y, { px = 64, fill = '#fff', outline = '#0b1024', ow = 10, slant = -0.18, align = 'center', weight = 700, shadow = true } = {}) {
  ctx.save()
  ctx.translate(x, y)
  ctx.transform(1, 0, slant, 1, 0, 0)
  ctx.font = FONT(px, weight)
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  if (shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fillText(text, px * 0.04, px * 0.08)
  }
  if (ow) {
    ctx.lineWidth = ow
    ctx.strokeStyle = outline
    ctx.strokeText(text, 0, 0)
  }
  ctx.fillStyle = fill
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

// Airport sign: navy panel with a plane glyph, two lines of light text and a suitcase glyph.
export function paintAirportSign(lines, w = 1024, h = 256) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#1d2a6b')
  g.addColorStop(1, '#121a49')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#8ea2e6'
  ctx.lineWidth = 6
  ctx.strokeRect(10, 10, w - 20, h - 20)
  drawPlane(ctx, 120, h / 2, 70, '#e6ecff')
  ctx.fillStyle = '#e8edff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = FONT(84, 600)
  ctx.fillText(lines[0], w / 2 + 20, h * 0.36)
  ctx.fillText(lines[1], w / 2 + 20, h * 0.7)
  // Suitcase glyph.
  ctx.fillStyle = '#e6ecff'
  roundRect(ctx, w - 175, h / 2 - 34, 92, 70, 10)
  ctx.fill()
  ctx.fillStyle = '#1a2560'
  ctx.fillRect(w - 160, h / 2 - 20, 4, 44)
  ctx.fillRect(w - 112, h / 2 - 20, 4, 44)
  ctx.strokeStyle = '#e6ecff'
  ctx.lineWidth = 8
  roundRect(ctx, w - 150, h / 2 - 56, 42, 28, 8)
  ctx.stroke()
  return c
}

// A simple airliner glyph pointing up-right, centred at (x, y).
export function drawPlane(ctx, x, y, s, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-Math.PI / 4)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(0, 0, s * 0.12, s * 0.62, 0, 0, Math.PI * 2) // fuselage
  ctx.fill()
  ctx.beginPath() // wings
  ctx.moveTo(0, -s * 0.12)
  ctx.lineTo(s * 0.62, s * 0.16)
  ctx.lineTo(s * 0.62, s * 0.26)
  ctx.lineTo(0, s * 0.1)
  ctx.lineTo(-s * 0.62, s * 0.26)
  ctx.lineTo(-s * 0.62, s * 0.16)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath() // tail
  ctx.moveTo(0, s * 0.4)
  ctx.lineTo(s * 0.25, s * 0.6)
  ctx.lineTo(-s * 0.25, s * 0.6)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// Plain building sign: white/blue text on a navy panel (OPERATIONS, UTILITY).
export function paintPanelSign(text, { w = 512, h = 160, bg = '#13235e', fg = '#ffffff', px = 70, plane = false } = {}) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'
  ctx.lineWidth = 5
  ctx.strokeRect(8, 8, w - 16, h - 16)
  ctx.fillStyle = fg
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = FONT(px, 600)
  if (plane) {
    drawPlane(ctx, w / 2, h * 0.34, h * 0.42, fg)
    ctx.font = FONT(px * 0.7, 600)
    ctx.fillText(text, w / 2, h * 0.76)
  } else ctx.fillText(text, w / 2, h / 2 + 2)
  return c
}

// The Gear Depot marquee: navy plate, gold rim, big chunky white/gold lettering.
export function paintMarquee(text, w = 1024, h = 300) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#0d1430'
  roundRect(ctx, 6, 6, w - 12, h - 12, 46)
  ctx.fill()
  ctx.strokeStyle = '#f5b82e'
  ctx.lineWidth = 14
  roundRect(ctx, 22, 22, w - 44, h - 44, 36)
  ctx.stroke()
  ctx.save()
  ctx.translate(w / 2, h / 2 + 8)
  ctx.transform(1, 0, -0.2, 1, 0, 0)
  ctx.font = FONT(170, 700)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 26
  ctx.strokeStyle = '#d99a17'
  ctx.strokeText(text, 0, 6)
  ctx.lineWidth = 14
  ctx.strokeStyle = '#1b2148'
  ctx.strokeText(text, 0, 0)
  const g = ctx.createLinearGradient(0, -70, 0, 70)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.55, '#e9eefc')
  g.addColorStop(1, '#a8b6dc')
  ctx.fillStyle = g
  ctx.fillText(text, 0, 0)
  ctx.restore()
  return c
}

// A dark screen showing something lurking in fog: two glowing eyes and a
// hunched silhouette with a flashlight cone (the "Next Update" teaser). `t`
// animates the eye glow; repainted every few frames by its board.
export function paintTeaser(c, t, blink) {
  const w = c.width
  const h = c.height
  const ctx = c.getContext('2d')
  const bg = ctx.createRadialGradient(w * 0.55, h * 0.45, 10, w * 0.5, h * 0.5, w * 0.7)
  bg.addColorStop(0, '#3a2a4a')
  bg.addColorStop(0.5, '#1a1330')
  bg.addColorStop(1, '#05040c')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  // Drifting fog bands.
  for (let k = 0; k < 4; k++) {
    const y = h * (0.55 + k * 0.1) + Math.sin(t * 0.5 + k) * 6
    const f = ctx.createLinearGradient(0, y - 30, 0, y + 30)
    f.addColorStop(0, 'rgba(120,110,160,0)')
    f.addColorStop(0.5, 'rgba(120,110,160,0.16)')
    f.addColorStop(1, 'rgba(120,110,160,0)')
    ctx.fillStyle = f
    ctx.fillRect(0, y - 30, w, 60)
  }
  // Creature silhouette: hunched back, long arms, horned head.
  ctx.fillStyle = '#0a0710'
  ctx.beginPath()
  const cx = w * 0.58
  const cy = h * 0.62
  ctx.moveTo(cx - w * 0.22, h)
  ctx.quadraticCurveTo(cx - w * 0.2, cy - h * 0.2, cx - w * 0.02, cy - h * 0.32)
  ctx.quadraticCurveTo(cx + w * 0.06, cy - h * 0.46, cx + w * 0.12, cy - h * 0.38) // head
  ctx.lineTo(cx + w * 0.17, cy - h * 0.5) // horn
  ctx.lineTo(cx + w * 0.15, cy - h * 0.33)
  ctx.quadraticCurveTo(cx + w * 0.2, cy - h * 0.2, cx + w * 0.16, cy - h * 0.05)
  ctx.quadraticCurveTo(cx + w * 0.26, cy + h * 0.05, cx + w * 0.3, h) // arm
  ctx.closePath()
  ctx.fill()
  // Ridge highlights (magenta rim light).
  ctx.strokeStyle = 'rgba(220,60,140,0.55)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(cx - w * 0.2, cy - h * 0.05)
  ctx.quadraticCurveTo(cx - w * 0.16, cy - h * 0.24, cx - w * 0.02, cy - h * 0.32)
  ctx.quadraticCurveTo(cx + w * 0.06, cy - h * 0.46, cx + w * 0.12, cy - h * 0.38)
  ctx.stroke()
  // Eyes.
  if (!blink) {
    const glow = 0.7 + Math.sin(t * 3) * 0.3
    for (const ex of [cx + w * 0.07, cx + w * 0.115]) {
      const ey = cy - h * 0.37
      const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, 18)
      eg.addColorStop(0, `rgba(255,240,200,${glow})`)
      eg.addColorStop(0.3, `rgba(255,60,90,${glow * 0.8})`)
      eg.addColorStop(1, 'rgba(255,0,60,0)')
      ctx.fillStyle = eg
      ctx.fillRect(ex - 18, ey - 18, 36, 36)
    }
  }
  // Flashlight cone from a small figure bottom-left.
  const fl = ctx.createLinearGradient(w * 0.12, h * 0.8, w * 0.5, h * 0.4)
  fl.addColorStop(0, 'rgba(255,250,220,0.55)')
  fl.addColorStop(1, 'rgba(255,250,220,0)')
  ctx.fillStyle = fl
  ctx.beginPath()
  ctx.moveTo(w * 0.15, h * 0.8)
  ctx.lineTo(w * 0.5, h * 0.28)
  ctx.lineTo(w * 0.62, h * 0.52)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#05040a'
  ctx.fillRect(w * 0.1, h * 0.78, w * 0.05, h * 0.22)
  ctx.beginPath()
  ctx.arc(w * 0.125, h * 0.76, w * 0.025, 0, Math.PI * 2)
  ctx.fill()
  // Scanlines + vignette.
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
}

// Rounded plaque, e.g. the "0/4  STARTING IN 5" zone status boards.
// `strip` = { text, kind: 'warn' | 'good' }: the head-count band (amber = harder, green = best pay).
export function paintPlaque(c, { title, sub, tag = null, tagColor = '#2f7cf6', locked = false, strip = null }) {
  const w = c.width
  const h = c.height
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  roundRect(ctx, 10, 14, w - 16, h - 18, 26)
  ctx.fill()
  ctx.fillStyle = locked ? '#ffe9ea' : '#f4f7ff'
  roundRect(ctx, 4, 4, w - 16, h - 18, 26)
  ctx.fill()
  ctx.strokeStyle = locked ? '#e0344a' : '#c9d4ef'
  ctx.lineWidth = 6
  roundRect(ctx, 4, 4, w - 16, h - 18, 26)
  ctx.stroke()
  slantText(ctx, title, w / 2 - 6, h * (strip ? 0.24 : 0.33), { px: strip ? 66 : 74, fill: '#1c2a5c', ow: 0, shadow: false })
  slantText(ctx, sub, w / 2 - 6, h * (strip ? 0.47 : 0.66), { px: strip ? 36 : 40, fill: locked ? '#c4243a' : '#1f3f9a', ow: 0, shadow: false })
  if (strip) {
    const warn = strip.kind === 'warn'
    const sy = h * 0.59
    const sh = 46
    ctx.fillStyle = warn ? '#ffb020' : '#22b765'
    roundRect(ctx, 22, sy, w - 52, sh, 12)
    ctx.fill()
    ctx.strokeStyle = warn ? '#8a4b00' : '#0d6b38'
    ctx.lineWidth = 4
    roundRect(ctx, 22, sy, w - 52, sh, 12)
    ctx.stroke()
    ctx.font = FONT(27, 700)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = warn ? '#3a1f00' : '#ffffff'
    const text = `${warn ? '⚠ ' : ''}${strip.text}`
    const tw = ctx.measureText(text).width
    ctx.save()
    ctx.translate(w / 2 - 6, sy + sh / 2 + 1)
    if (tw > w - 76) ctx.scale((w - 76) / tw, 1)
    ctx.fillText(text, 0, 0)
    ctx.restore()
  }
  if (tag) {
    ctx.font = FONT(24, 700)
    const tw = ctx.measureText(tag).width + 30
    ctx.fillStyle = tagColor
    roundRect(ctx, w / 2 - tw / 2 - 6, h - 46, tw, 30, 10)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(tag, w / 2 - 6, h - 30)
  }
}

// Leaderboard: navy board, coloured trophies for 1-3, name + "Shift N" in green,
// and a "YOU!" row at the bottom.
export function paintLeaderboard(c, { title, rows, you, accent = '#2f5bd6', skull = false }) {
  const w = c.width
  const h = c.height
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#13245e')
  g.addColorStop(1, '#0b1640')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = accent
  ctx.lineWidth = 14
  ctx.strokeRect(7, 7, w - 14, h - 14)
  const icon = skull ? '☠' : '✈'
  slantText(ctx, `${icon} ${title} ${icon}`, w / 2, 62, { px: 52, ow: 0, fill: '#ffffff' })
  const trophy = ['#ffd23d', '#d9e1ee', '#e08a3c']
  const top = 120
  const rowH = (h - top - 90) / rows.length
  rows.forEach((r, i) => {
    const y = top + rowH * (i + 0.5)
    if (i < 3) {
      ctx.fillStyle = trophy[i]
      ctx.beginPath()
      ctx.moveTo(60, y - 16)
      ctx.lineTo(92, y - 16)
      ctx.quadraticCurveTo(92, y + 8, 76, y + 10)
      ctx.quadraticCurveTo(60, y + 8, 60, y - 16)
      ctx.fill()
      ctx.fillRect(72, y + 8, 8, 8)
      ctx.fillRect(64, y + 15, 24, 5)
    } else slantText(ctx, String(i + 1), 76, y, { px: 30, ow: 0, fill: '#ffffff', shadow: false })
    ctx.fillStyle = `hsl(${(i * 67) % 360},55%,62%)`
    ctx.beginPath()
    ctx.arc(140, y, 15, 0, Math.PI * 2)
    ctx.fill()
    slantText(ctx, r.name, 175, y, { px: 34, ow: 0, fill: '#ffffff', align: 'left', shadow: false })
    slantText(ctx, `Shift ${r.score}`, w - 50, y, { px: 30, ow: 0, fill: '#36e07a', align: 'right', shadow: false })
  })
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.fillRect(30, h - 78, w - 60, 2)
  slantText(ctx, 'YOU!', 60, h - 42, { px: 28, ow: 0, fill: '#ffffff', align: 'left', shadow: false })
  slantText(ctx, you.name, w / 2, h - 42, { px: 28, ow: 0, fill: '#ffffff', shadow: false })
  slantText(ctx, you.score ? `Shift ${you.score}` : '-', w - 50, h - 42, { px: 28, ow: 0, fill: '#ffffff', align: 'right', shadow: false })
}

// Daily quests board face: timer row + one bar per quest with a cash coin.
export function paintQuestBoard(c, { hours, minutes, seconds, quests }) {
  const w = c.width
  const h = c.height
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#16181f'
  ctx.fillRect(0, 0, w, h)
  // Timer panel.
  ctx.fillStyle = '#0c0d12'
  roundRect(ctx, 24, 18, w * 0.6, 150, 14)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = FONT(22, 600)
  ctx.textAlign = 'center'
  ctx.fillText('RESETS IN', 24 + w * 0.3, 40)
  const cells = [hours, minutes, seconds]
  const names = ['HOURS', 'MINUTES', 'SECONDS']
  cells.forEach((v, i) => {
    const x = 24 + w * 0.1 + i * w * 0.2
    slantText(ctx, String(v).padStart(2, '0'), x, 98, { px: 76, ow: 0, fill: '#ffffff', shadow: false })
    ctx.font = FONT(18, 600)
    ctx.fillStyle = '#c8cbd6'
    ctx.textAlign = 'center'
    ctx.fillText(names[i], x, 150)
  })
  slantText(ctx, 'COMPLETE', w * 0.81, 48, { px: 30, ow: 0, fill: '#4fd6ff', shadow: false })
  slantText(ctx, 'DAILY QUESTS', w * 0.81, 82, { px: 30, ow: 0, fill: '#4fd6ff', shadow: false })
  slantText(ctx, 'TO EARN', w * 0.81, 116, { px: 30, ow: 0, fill: '#4fd6ff', shadow: false })
  slantText(ctx, 'REWARDS', w * 0.81, 150, { px: 30, ow: 0, fill: '#4fd6ff', shadow: false })
  // Quest bars.
  const top = 200
  const rowH = (h - top - 16) / 3
  quests.forEach((q, i) => {
    const y = top + i * rowH
    const cy = y + rowH / 2
    // Coin badge.
    ctx.fillStyle = '#3b3f4c'
    ctx.beginPath()
    ctx.arc(70, cy, 44, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = q.done ? '#39d36b' : '#ffcd3c'
    ctx.beginPath()
    ctx.arc(70, cy, 32, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#5b3d00'
    ctx.font = FONT(36, 700)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(q.done ? '✓' : '$', 70, cy + 2)
    // Bar.
    const bx = 140
    const bw = w - bx - 30
    ctx.fillStyle = '#0b0c10'
    roundRect(ctx, bx, cy - 38, bw, 76, 12)
    ctx.fill()
    ctx.fillStyle = '#e9ecf3'
    roundRect(ctx, bx + 6, cy - 32, bw - 12, 64, 9)
    ctx.fill()
    ctx.fillStyle = q.done ? '#39d36b' : '#4f8dff'
    roundRect(ctx, bx + 6, cy - 32, Math.max(18, (bw - 12) * Math.min(1, q.progress)), 64, 9)
    ctx.fill()
    ctx.fillStyle = '#10162a'
    ctx.font = FONT(28, 700)
    ctx.textAlign = 'left'
    ctx.fillText(q.text, bx + 22, cy - 6)
    ctx.font = FONT(22, 600)
    ctx.fillStyle = '#2a3350'
    ctx.fillText(q.status, bx + 22, cy + 22)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#10162a'
    ctx.font = FONT(30, 700)
    ctx.fillText(`$${q.cash}`, bx + bw - 22, cy + 4)
  })
}

// Price screen on a pedestal (cash, never premium currency).
export function paintPriceTag(text, owned) {
  const c = canvas(256, 80)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#05101f'
  roundRect(ctx, 2, 2, 252, 76, 12)
  ctx.fill()
  ctx.strokeStyle = owned ? '#39d36b' : '#3ad8ff'
  ctx.lineWidth = 5
  roundRect(ctx, 4, 4, 248, 72, 10)
  ctx.stroke()
  ctx.fillStyle = owned ? '#39d36b' : '#ffffff'
  ctx.font = FONT(owned ? 40 : 44, 700)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 128, 42)
  return c
}

// Livery strip for the shuttle bus side: navy band with plane glyph + name.
export function paintBusLivery(lines) {
  const c = canvas(1024, 256)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 1024, 256)
  const g = ctx.createLinearGradient(0, 0, 1024, 0)
  g.addColorStop(0, '#0f2a8a')
  g.addColorStop(1, '#1b3db0')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(0, 110)
  ctx.lineTo(1024, 60)
  ctx.lineTo(1024, 256)
  ctx.lineTo(0, 256)
  ctx.closePath()
  ctx.fill()
  drawPlane(ctx, 560, 180, 80, '#ffffff')
  ctx.fillStyle = '#ffffff'
  ctx.font = FONT(44, 600)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(lines[0], 640, 160)
  ctx.fillText(lines[1], 640, 210)
  return c
}

// Glass facade with mullions; `lit` fraction of panes show a warm interior.
export function paintGlass(size = 256, cols = 4, rows = 2, seed = 8, warm = 0.0) {
  const rand = mulberry32(seed)
  const c = canvas(size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#0d1424'
  ctx.fillRect(0, 0, size, size)
  const cw = size / cols
  const rh = size / rows
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const g = ctx.createLinearGradient(0, r * rh, 0, (r + 1) * rh)
      if (rand() < warm) {
        g.addColorStop(0, '#6a6450')
        g.addColorStop(1, '#2a2a28')
      } else {
        g.addColorStop(0, '#3a4c6e')
        g.addColorStop(0.5, '#1a2438')
        g.addColorStop(1, '#101828')
      }
      ctx.fillStyle = g
      ctx.fillRect(k * cw + 4, r * rh + 4, cw - 8, rh - 8)
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      ctx.beginPath()
      ctx.moveTo(k * cw + 4, r * rh + rh * 0.6)
      ctx.lineTo(k * cw + cw * 0.5, r * rh + 4)
      ctx.lineTo(k * cw + cw * 0.7, r * rh + 4)
      ctx.lineTo(k * cw + 4, r * rh + rh * 0.9)
      ctx.fill()
    }
  }
  return c
}

// Warm lit office windows (operations/utility building): yellow panes with
// cross mullions on a black emissive canvas.
export function paintLitWindows(size = 256, cols = 2, rows = 2) {
  const c = canvas(size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffe680'
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#1a1a1a'
  const t = 10
  for (let k = 0; k <= cols; k++) ctx.fillRect((k * size) / cols - t / 2, 0, t, size)
  for (let r = 0; r <= rows; r++) ctx.fillRect(0, (r * size) / rows - t / 2, size, t)
  return c
}

// A billboard face with a big message (playtime gift sign).
export function paintGiftBoard(c, { title, sub, line2 }) {
  const w = c.width
  const h = c.height
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#111521'
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = '#2a3148'
  ctx.lineWidth = 16
  ctx.strokeRect(8, 8, w - 16, h - 16)
  // Gift box glyph.
  const gx = w * 0.2
  const gy = h * 0.58
  ctx.fillStyle = '#ff4f6d'
  roundRect(ctx, gx - 90, gy - 60, 180, 140, 14)
  ctx.fill()
  ctx.fillStyle = '#ff7a8e'
  roundRect(ctx, gx - 105, gy - 100, 210, 50, 12)
  ctx.fill()
  ctx.fillStyle = '#ffd23d'
  ctx.fillRect(gx - 16, gy - 100, 32, 180)
  ctx.beginPath()
  ctx.ellipse(gx - 38, gy - 116, 36, 20, -0.4, 0, Math.PI * 2)
  ctx.ellipse(gx + 38, gy - 116, 36, 20, 0.4, 0, Math.PI * 2)
  ctx.fill()
  slantText(ctx, title, w * 0.66, h * 0.32, { px: 96, fill: '#ffd23d', outline: '#3a2200', ow: 12 })
  slantText(ctx, sub, w * 0.66, h * 0.58, { px: 70, fill: '#ffffff', ow: 10 })
  slantText(ctx, line2, w * 0.66, h * 0.8, { px: 56, fill: '#7fe0ff', ow: 8 })
}
