// The screening-room tests as full-screen minigames (one canvas, Pointer Events, so the
// same code serves mouse and touch):
//   eye    - sweep a penlight over both eyes and watch how the pupils answer;
//   print  - slide the live fingerprint over the ID record until the cores lock;
//   lie    - ask three questions and capture each response as it crosses the chart;
//   brain  - time four slices of a brain scan.
// Each run ends with a machine reading: 'pass' (normal), 'fail' (abnormal) or 'unclear'
// (time ran out or you gave up). What the passenger's body does is decided by
// `data.tests` (passengers.js); how clearly you get to see it is up to your hands, which
// shake with fear (`tremor`). At panic the machine itself may misread (`corrupt`).
import './screening.css'
import { sfx } from '../audio.js'
import { mulberry32 } from '../textures.js'
import { drawPrint } from './screenroom.js'

const W = 800
const H = 460
const FONT = (px, w = 700) => `${w} ${px}px Fredoka, system-ui, sans-serif`
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const lerp = (a, b, u) => a + (b - a) * u

const EYE_NOTES = {
  normal: 'Pupils constrict and follow',
  fixed: 'Pupils do not react',
  reverse: 'Pupils widen in the light',
  slit: 'Pupils close to a slit',
  void: 'The iris floods black',
}
const PRINT_NOTES = {
  normal: 'Print matches the ID record',
  other: 'Print does not match the ID',
  mirror: 'Mirror image of the ID print',
  none: 'No ridge detail on the skin',
  six: 'Six digits on the scanned hand',
  same: 'Every finger has the same print',
}
const LIE_NOTES = {
  normal: 'Calm on every answer',
  spikes: 'Deception on the questions that matter',
  jittery: 'Stress on every answer, even the control',
  flatline: 'No pulse, no response at all',
}
const BRAIN_NOTES = {
  normal: 'Normal brain structure',
  none: 'The skull is empty',
  two: 'Two brains in one skull',
  curled: 'Something is curled up inside',
}
const TITLES = { eye: 'EYE EXAM', print: 'FINGERPRINT SCAN', lie: 'LIE DETECTOR', brain: 'BRAIN SCAN' }
const TIMEOUT = { eye: 'The light was not held on both eyes', print: 'The print never locked', lie: 'The questions ran out of time', brain: 'The scan ran out of time' }

function el(tag, cls, html = '') {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.innerHTML = html
  return e
}

export function createScreenTests({ onDone }) {
  const root = el('div', 'scr')
  root.innerHTML = `
    <div class="scr-win">
      <div class="scr-head"><h2></h2><span class="scr-name"></span><button class="scr-x" type="button" aria-label="Stop the test">X</button></div>
      <div class="scr-timer"><i></i></div>
      <div class="scr-stage"><canvas width="${W}" height="${H}"></canvas><div class="scr-stamp"><b></b><span></span></div></div>
      <p class="scr-hint"></p>
    </div>`
  document.body.appendChild(root)
  const title = root.querySelector('h2')
  const nameEl = root.querySelector('.scr-name')
  const timerFill = root.querySelector('.scr-timer i')
  const cv = root.querySelector('canvas')
  const g = cv.getContext('2d')
  const stamp = root.querySelector('.scr-stamp')
  const hint = root.querySelector('.scr-hint')

  let run = null // the test in progress
  const ptr = { x: W / 2, y: H * 0.8, down: false, seen: false, lx: 0, ly: 0 }

  const toCanvas = (e) => {
    const r = cv.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      cv.setPointerCapture?.(e.pointerId)
    } catch {
      // No active pointer to capture (synthetic event): dragging still works inside the canvas.
    }
    const p = toCanvas(e)
    ptr.down = true
    ptr.seen = true
    ptr.tap = { x: p.x, y: p.y }
    ptr.lx = p.x
    ptr.ly = p.y
    ptr.x = p.x
    ptr.y = p.y
  })
  cv.addEventListener('pointermove', (e) => {
    const p = toCanvas(e)
    ptr.dx = (ptr.dx ?? 0) + (ptr.down ? p.x - ptr.lx : 0)
    ptr.dy = (ptr.dy ?? 0) + (ptr.down ? p.y - ptr.ly : 0)
    ptr.lx = p.x
    ptr.ly = p.y
    ptr.x = p.x
    ptr.y = p.y
    ptr.seen = true
  })
  const up = () => {
    ptr.down = false
  }
  cv.addEventListener('pointerup', up)
  cv.addEventListener('pointercancel', up)
  root.querySelector('.scr-x').addEventListener('click', (e) => {
    e.stopPropagation()
    abort()
  })
  root.addEventListener('pointerdown', (e) => e.stopPropagation())
  root.addEventListener('click', (e) => e.stopPropagation())

  function finish(reading, detail) {
    if (!run || run.done) return
    const r = run
    r.done = true
    // At panic the machine may misread a clear result.
    let shaky = false
    if (r.corrupt && reading !== 'unclear') {
      reading = reading === 'pass' ? 'fail' : 'pass'
      shaky = true
    }
    r.result = { kind: r.kind, reading, detail, shaky }
    stamp.className = `scr-stamp on ${reading}`
    stamp.querySelector('b').textContent = (reading === 'pass' ? 'NORMAL' : reading === 'fail' ? 'ABNORMAL' : 'UNCLEAR') + (shaky ? ' ?' : '')
    stamp.querySelector('span').textContent = shaky ? 'Reading unstable. Your hands are shaking.' : detail
    if (reading === 'pass') sfx.readingPass()
    else if (reading === 'fail') sfx.readingFail()
    else sfx.readingUnclear()
    r.closeIn = 1.9
  }
  function abort() {
    if (!run) return
    if (run.done) run.closeIn = 0
    else finish('unclear', 'Test stopped early')
  }
  function close() {
    const r = run
    run = null
    root.classList.remove('on')
    stamp.className = 'scr-stamp'
    if (r?.result) onDone(r.result)
  }

  // ---------------------------------------------------------------- eye exam
  function eyeStart(r) {
    const look = r.data.look ?? {}
    const c = look.colors ?? {}
    r.skin = c.skin ?? '#e0ac69'
    r.iris = c.eyes ?? ['#5a3a1e', '#3b6ea8', '#4d7a3a', '#6b4a2a', '#2d2d33'][Math.floor(mulberry32(r.data.seed ?? 1)() * 5)]
    r.brow = c.brow ?? c.hair ?? '#2b1a10'
    r.eyes = [{ x: 250, y: 236 }, { x: 550, y: 236 }].map((e) => ({ ...e, lit: 0, pupil: 0.46, gx: 0, gy: 0, void: 0, slit: 0, done: false }))
    r.blink = 0
    r.nextBlink = 1.6
    r.light = { x: W / 2, y: H * 0.86 }
    r.variant = r.data.tests?.eye ?? 'normal'
    hint.textContent = r.touch ? 'Drag the light over each eye and hold it there.' : 'Move the light over each eye and hold it there.'
  }
  function eyeUpdate(r, dt) {
    // The light follows the pointer, shaken by your hands.
    const k = r.tremor
    const jx = (Math.sin(r.t * 31) * 0.6 + Math.sin(r.t * 47.3 + 1.3) * 0.4) * k * 26
    const jy = (Math.sin(r.t * 37.1 + 0.7) * 0.6 + Math.sin(r.t * 53.9) * 0.4) * k * 22
    r.light.x += (ptr.x + jx - r.light.x) * Math.min(1, dt * 14)
    r.light.y += (ptr.y + jy - r.light.y) * Math.min(1, dt * 14)
    const v = r.variant
    let any = false
    for (const e of r.eyes) {
      const d = Math.hypot(r.light.x - e.x, r.light.y - e.y)
      const lit = !r.done && d < 74
      any ||= lit
      if (lit && !e.done) {
        e.lit += dt
        if (e.lit >= r.hold) {
          e.done = true
          sfx.eyeDone()
        }
      }
      e.isLit = lit
    }
    for (const e of r.eyes) {
      const other = r.eyes.find((o) => o !== e)
      const lit = e.isLit
      const cons = other.isLit // the other eye's light: human pupils answer together
      let want = 0.46
      if (v === 'normal') want = lit ? 0.2 : cons ? 0.3 : 0.46
      else if (v === 'reverse') want = lit ? 0.86 : cons ? 0.66 : 0.46
      else if (v === 'slit') want = lit || cons ? 0.4 : 0.46
      e.pupil += (want - e.pupil) * Math.min(1, dt * (v === 'reverse' ? 3 : 7))
      e.slit += ((v === 'slit' && (lit || cons) ? 1 : 0) - e.slit) * Math.min(1, dt * 9)
      e.void += ((v === 'void' && lit ? 1 : 0) - e.void) * Math.min(1, dt * (lit ? 1.6 : 0.9))
      // Gaze: people follow the light a little; the wrong ones do not, or look away.
      let gx = 0
      let gy = 0
      if (v === 'normal' || v === 'slit') {
        gx = Math.max(-1, Math.min(1, (r.light.x - e.x) / 260)) * 15
        gy = Math.max(-1, Math.min(1, (r.light.y - e.y) / 200)) * 9
      } else if (v === 'reverse') {
        gx = -Math.max(-1, Math.min(1, (r.light.x - e.x) / 260)) * 12
      }
      const sp = v === 'slit' ? 30 : 5
      e.gx += (gx - e.gx) * Math.min(1, dt * sp)
      e.gy += (gy - e.gy) * Math.min(1, dt * sp)
    }
    // Blinks (the fixed stare never blinks).
    if (v !== 'fixed' && v !== 'void') {
      r.nextBlink -= dt
      if (r.nextBlink <= 0) {
        r.blink = 0.16
        r.nextBlink = 2 + Math.random() * 2.5
      }
    }
    r.blink = Math.max(0, r.blink - dt)
    r.anyLit = any
    if (!r.done && r.eyes.every((e) => e.done)) finish(v === 'normal' ? 'pass' : 'fail', EYE_NOTES[v])
  }
  function eyeDraw(r) {
    g.fillStyle = '#05070c'
    g.fillRect(0, 0, W, H)
    // The face, close up: skin, brows, the bridge of the nose.
    g.fillStyle = r.skin
    g.beginPath()
    g.roundRect(-40, 40, W + 80, H - 30, 90)
    g.fill()
    const sh = g.createLinearGradient(0, 40, 0, H)
    sh.addColorStop(0, 'rgba(0,0,0,0.28)')
    sh.addColorStop(0.35, 'rgba(0,0,0,0)')
    sh.addColorStop(1, 'rgba(0,0,0,0.32)')
    g.fillStyle = sh
    g.fillRect(0, 40, W, H)
    g.strokeStyle = 'rgba(0,0,0,0.16)'
    g.lineWidth = 10
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(385, 150)
    g.quadraticCurveTo(372, 300, 360, 400)
    g.moveTo(415, 150)
    g.quadraticCurveTo(428, 300, 440, 400)
    g.stroke()
    for (const e of r.eyes) {
      const s = e.x < W / 2 ? -1 : 1
      // Brow.
      g.strokeStyle = r.brow
      g.lineWidth = 20
      g.beginPath()
      g.moveTo(e.x - s * 118, 150 + (r.variant === 'normal' ? 0 : 4))
      g.quadraticCurveTo(e.x, 106, e.x + s * 122, 138)
      g.stroke()
      // Almond eye.
      const lid = r.blink > 0 ? Math.sin((r.blink / 0.16) * Math.PI) : 0
      const hh = 62 * (1 - lid * 0.94)
      g.save()
      g.beginPath()
      g.moveTo(e.x - 122, e.y)
      g.quadraticCurveTo(e.x, e.y - hh * 1.5, e.x + 122, e.y)
      g.quadraticCurveTo(e.x, e.y + hh * 1.25, e.x - 122, e.y)
      g.closePath()
      g.fillStyle = '#f3efe9'
      g.fill()
      g.clip()
      // Lower-lid shadow, faint veins.
      g.fillStyle = 'rgba(120,40,40,0.08)'
      g.fillRect(e.x - 130, e.y - 80, 44, 160)
      g.fillRect(e.x + 86, e.y - 80, 44, 160)
      const ix = e.x + e.gx
      const iy = e.y + e.gy
      const ig = g.createRadialGradient(ix, iy, 6, ix, iy, 50)
      ig.addColorStop(0, r.iris)
      ig.addColorStop(0.75, r.iris)
      ig.addColorStop(1, '#101014')
      g.fillStyle = ig
      g.beginPath()
      g.arc(ix, iy, 50, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = 'rgba(0,0,0,0.25)'
      g.lineWidth = 2
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2
        g.beginPath()
        g.moveTo(ix + Math.cos(a) * 16, iy + Math.sin(a) * 16)
        g.lineTo(ix + Math.cos(a) * 46, iy + Math.sin(a) * 46)
        g.stroke()
      }
      // Pupil: a disc that closes to a slit for the wrong ones.
      g.fillStyle = '#050506'
      g.beginPath()
      g.ellipse(ix, iy, 50 * e.pupil * lerp(1, 0.16, e.slit), 50 * e.pupil * lerp(1, 2.1, e.slit), 0, 0, Math.PI * 2)
      g.fill()
      // The iris flooding black across the white.
      if (e.void > 0.01) {
        g.beginPath()
        g.arc(ix, iy, 50 * e.pupil + e.void * 190, 0, Math.PI * 2)
        g.fill()
      }
      // Light on the eye: a hot spot and the catch-light.
      if (e.isLit) {
        const lg = g.createRadialGradient(r.light.x, r.light.y, 0, r.light.x, r.light.y, 120)
        lg.addColorStop(0, 'rgba(255,250,225,0.55)')
        lg.addColorStop(1, 'rgba(255,250,225,0)')
        g.fillStyle = lg
        g.fillRect(e.x - 130, e.y - 90, 260, 180)
      }
      g.fillStyle = 'rgba(255,255,255,0.85)'
      g.beginPath()
      g.arc(ix - 15, iy - 17, 7, 0, Math.PI * 2)
      g.fill()
      g.restore()
      // Lid line and lashes.
      g.strokeStyle = 'rgba(20,10,6,0.85)'
      g.lineWidth = 6
      g.beginPath()
      g.moveTo(e.x - 122, e.y)
      g.quadraticCurveTo(e.x, e.y - hh * 1.5, e.x + 122, e.y)
      g.stroke()
      g.lineWidth = 2.5
      g.strokeStyle = 'rgba(20,10,6,0.35)'
      g.beginPath()
      g.moveTo(e.x + 122, e.y)
      g.quadraticCurveTo(e.x, e.y + hh * 1.25, e.x - 122, e.y)
      g.stroke()
      // Progress ring.
      const u = clamp01(e.lit / r.hold)
      g.lineWidth = 7
      g.strokeStyle = 'rgba(255,255,255,0.16)'
      g.beginPath()
      g.arc(e.x, e.y, 140, 0, Math.PI * 2)
      g.stroke()
      if (u > 0) {
        g.strokeStyle = e.done ? '#3dff8e' : '#ffd23d'
        g.beginPath()
        g.arc(e.x, e.y, 140, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2)
        g.stroke()
      }
      g.fillStyle = e.done ? '#3dff8e' : 'rgba(255,255,255,0.75)'
      g.font = FONT(22)
      g.textAlign = 'center'
      g.fillText(e.done ? 'CHECKED' : s < 0 ? 'RIGHT EYE' : 'LEFT EYE', e.x, 420)
    }
    // Darkness outside the light, then the penlight's glow on top.
    const dk = g.createRadialGradient(r.light.x, r.light.y, 60, r.light.x, r.light.y, 520)
    dk.addColorStop(0, 'rgba(0,0,0,0)')
    dk.addColorStop(1, 'rgba(0,0,0,0.62)')
    g.fillStyle = dk
    g.fillRect(0, 0, W, H)
    g.globalCompositeOperation = 'lighter'
    const lg = g.createRadialGradient(r.light.x, r.light.y, 0, r.light.x, r.light.y, 150)
    lg.addColorStop(0, 'rgba(255,246,214,0.5)')
    lg.addColorStop(0.3, 'rgba(255,240,190,0.16)')
    lg.addColorStop(1, 'rgba(255,240,190,0)')
    g.fillStyle = lg
    g.fillRect(r.light.x - 150, r.light.y - 150, 300, 300)
    g.globalCompositeOperation = 'source-over'
    g.strokeStyle = 'rgba(255,255,255,0.7)'
    g.lineWidth = 2
    g.beginPath()
    g.arc(r.light.x, r.light.y, 26, 0, Math.PI * 2)
    g.stroke()
  }

  // ---------------------------------------------------------------- fingerprints
  const offscreen = (w, h) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  }
  function printStart(r) {
    const seed = (r.data.seed ?? 1) * 7 + 13
    const v = (r.variant = r.data.tests?.print ?? 'normal')
    const liveSeed = v === 'other' || v === 'six' ? seed + 7919 : seed
    const R0 = 132
    const mk = (s, opts) => {
      const c = offscreen(240, 300)
      const core = drawPrint(c.getContext('2d'), 120, 150, R0, s, opts)
      return { c, core: { x: core.cx - 120, y: core.cy - 150 } }
    }
    r.rec = mk(seed, { color: '#7fd6ff' })
    r.live = mk(liveSeed, { color: '#ffc46b', mirror: v === 'mirror', ridges: v !== 'none' })
    // The hand strip: every finger of the scanned hand.
    const n = v === 'six' ? 6 : 5
    r.fingers = Array.from({ length: n }, (_, i) => {
      const c = offscreen(52, 64)
      drawPrint(c.getContext('2d'), 26, 32, 27, v === 'same' ? liveSeed : liveSeed + i * 131, { color: '#ffc46b', ridges: v !== 'none', bg: 'rgba(255,196,107,0.08)' })
      return c
    })
    const a = Math.random() * Math.PI * 2
    r.off = { x: Math.cos(a) * 96, y: Math.sin(a) * 78 }
    r.lock = 0
    r.locked = false
    r.pad = { x: 596, y: 262 }
    ptr.dx = 0
    ptr.dy = 0
    hint.textContent = 'Drag the live scan until its core sits on the record. Hold it steady.'
  }
  function printUpdate(r, dt) {
    if (!r.locked && !r.done) {
      // Drag deltas only build up while the pointer is down (a quick flick still counts).
      r.off.x += ptr.dx ?? 0
      r.off.y += ptr.dy ?? 0
      // A sweating hand slides on the glass; a shaking one more so.
      const k = 0.35 + r.tremor * 1.8
      r.off.x += (Math.sin(r.t * 1.3) * 9 + Math.sin(r.t * 23) * 5 * r.tremor) * dt * k * 2.2
      r.off.y += (Math.cos(r.t * 1.7 + 1) * 8 + Math.sin(r.t * 29 + 2) * 5 * r.tremor) * dt * k * 2.2
      r.off.x = Math.max(-150, Math.min(150, r.off.x))
      r.off.y = Math.max(-130, Math.min(130, r.off.y))
      const dx = r.off.x + r.live.core.x - r.rec.core.x
      const dy = r.off.y + r.live.core.y - r.rec.core.y
      r.err = Math.hypot(dx, dy)
      if (r.err < r.tol * 300) {
        r.lock += dt
        if (r.lock >= r.hold) {
          r.locked = true
          r.analyse = 0.7
          sfx.printLock()
        }
      } else r.lock = Math.max(0, r.lock - dt * 2)
    }
    ptr.dx = 0
    ptr.dy = 0
    if (r.locked && !r.done) {
      r.analyse -= dt
      if (r.analyse <= 0) finish(r.variant === 'normal' ? 'pass' : 'fail', PRINT_NOTES[r.variant])
    }
  }
  function printDraw(r) {
    g.fillStyle = '#060b14'
    g.fillRect(0, 0, W, H)
    g.strokeStyle = 'rgba(127,214,255,0.07)'
    g.lineWidth = 1
    for (let x = 0; x < W; x += 40) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, H)
      g.stroke()
    }
    for (let y = 0; y < H; y += 40) {
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(W, y)
      g.stroke()
    }
    const panel = (x, y, w, h, label, color) => {
      g.fillStyle = 'rgba(10,22,40,0.9)'
      g.strokeStyle = color
      g.lineWidth = 2
      g.beginPath()
      g.roundRect(x, y, w, h, 12)
      g.fill()
      g.stroke()
      g.fillStyle = color
      g.font = FONT(20)
      g.textAlign = 'left'
      g.fillText(label, x + 12, y + 26)
    }
    // Left: the print on the ID record.
    panel(24, 60, 300, 380, 'ID RECORD', '#7fd6ff')
    g.drawImage(r.rec.c, 174 - 120, 262 - 150)
    cross(174 + r.rec.core.x, 262 + r.rec.core.y, '#7fd6ff')
    // Hand strip.
    panel(350, 8, 426, 96, 'SCANNED HAND', '#ffc46b')
    const step = Math.min(48, 236 / r.fingers.length)
    r.fingers.forEach((c, i) => g.drawImage(c, 528 + i * step, 22))
    // Right: the pad, record ghost under the live scan.
    panel(350, 112, 426, 328, 'LIVE SCAN', '#ffc46b')
    g.save()
    g.beginPath()
    g.roundRect(352, 140, 422, 298, 10)
    g.clip()
    g.globalAlpha = 0.5
    g.drawImage(r.rec.c, r.pad.x - 120, r.pad.y - 150)
    g.globalAlpha = 1
    g.globalCompositeOperation = 'lighter'
    g.drawImage(r.live.c, r.pad.x - 120 + r.off.x, r.pad.y - 150 + r.off.y)
    g.globalCompositeOperation = 'source-over'
    // Sweep line while it analyses.
    if (r.locked && !r.done) {
      const y = 140 + (1 - r.analyse / 0.7) * 298
      g.fillStyle = 'rgba(61,255,160,0.8)'
      g.fillRect(352, y, 422, 4)
    }
    g.restore()
    const rx = r.pad.x + r.rec.core.x
    const ry = r.pad.y + r.rec.core.y
    cross(rx, ry, '#7fd6ff')
    cross(r.pad.x + r.off.x + r.live.core.x, r.pad.y + r.off.y + r.live.core.y, '#ffc46b')
    const u = clamp01(r.lock / r.hold)
    g.lineWidth = 5
    g.strokeStyle = 'rgba(255,255,255,0.18)'
    g.beginPath()
    g.arc(rx, ry, 30, 0, Math.PI * 2)
    g.stroke()
    if (u > 0 || r.locked) {
      g.strokeStyle = r.locked ? '#3dff8e' : '#ffd23d'
      g.beginPath()
      g.arc(rx, ry, 30, -Math.PI / 2, -Math.PI / 2 + (r.locked ? 1 : u) * Math.PI * 2)
      g.stroke()
    }
    g.fillStyle = r.locked ? '#3dff8e' : 'rgba(255,255,255,0.7)'
    g.font = FONT(20)
    g.textAlign = 'right'
    g.fillText(r.locked ? 'LOCKED  ·  ANALYSING' : `OFFSET ${Math.round(r.err ?? 0)}`, 764, 138)
  }
  function cross(x, y, color) {
    g.strokeStyle = color
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(x - 13, y)
    g.lineTo(x + 13, y)
    g.moveTo(x, y - 13)
    g.lineTo(x, y + 13)
    g.stroke()
    g.beginPath()
    g.arc(x, y, 7, 0, Math.PI * 2)
    g.stroke()
  }

  // ---------------------------------------------------------------- lie detector
  // Three questions. You pick each one, the suspect answers, and the response rides the
  // chart from the pens toward the capture window: tap while its flag is inside. The first
  // question is a control (their own name or destination), the others are the ones that
  // matter. What the pens draw depends on `data.tests.lie`:
  //   normal   - a ripple on every answer
  //   spikes   - calm on the control, a wall on the questions that matter (deception)
  //   jittery  - a wall on every answer, even the control (plain fear: an innocent can do this)
  //   flatline - nothing at all, and no pulse on the middle pen
  const nice = (s) => String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
  const RELEVANT_Q = [['Is this ID your own?', 'yes'], ['Did you pack your bag yourself?', 'yes'], ['Is anyone travelling with you?', 'no'], ['Have you ever lied to an officer?', 'no'], ['Are you carrying anything for someone else?', 'no'], ['Have you been in this airport before tonight?', 'no']]
  const one = (a) => a[Math.floor(Math.random() * a.length)]
  const PEN_X = 772
  const CHART_V = 150 // px per second
  function lieStart(r) {
    r.variant = r.data.tests?.lie ?? 'normal'
    r.round = 0
    r.caught = 0
    r.events = []
    r.phase = 'ask'
    r.pool = [...RELEVANT_Q].sort(() => Math.random() - 0.5)
    r.band = { x: 330, w: 52 * (1 - r.tremor * 0.3) }
    lieCards(r)
    hint.textContent = 'Pick a question. Then tap when its flag is inside the capture window.'
  }
  function lieCards(r) {
    const d = r.data
    r.cards = r.round === 0 ? [[`Is your name ${nice(d.idName ?? d.name ?? 'on this ID')}?`, 'yes'], [`Are you flying to ${nice(d.dest ?? 'the gate')} tonight?`, 'yes']] : [r.pool.pop(), r.pool.pop()]
  }
  function lieAnswer(r, q) {
    const yes = q[1] === 'yes'
    const v = r.variant
    const control = r.round === 0
    if (v === 'flatline') return one(['...', q[0].replace('?', '.'), yes ? 'It is.' : 'It is not.'])
    if (v === 'jittery') return yes ? 'Y-yes. Sorry. Yes.' : 'N-no! No. Sorry.'
    if (v === 'spikes' && !control) return yes ? 'Yes. Obviously. Why are you asking me that?' : 'No. No, of course not. Next question.'
    if (r.data.anomaly) return yes ? 'Yes, officer.' : 'No, officer.'
    return yes ? one(['Yes.', 'Yes, it is.', 'That is right.']) : one(['No.', 'No, just me.', 'Never.'])
  }
  const lieAmp = (v, control) => (v === 'flatline' ? 0 : v === 'jittery' ? 46 : v === 'spikes' ? (control ? 7 : 50) : control ? 6 : 9)
  function lieNext(r) {
    r.round++
    if (r.round >= r.rounds) {
      r.phase = 'done'
      if (r.caught >= r.need) finish(r.variant === 'normal' ? 'pass' : 'fail', LIE_NOTES[r.variant])
      else finish('unclear', 'Too few responses were captured')
      return
    }
    r.phase = 'ask'
    lieCards(r)
  }
  function lieUpdate(r, dt) {
    const tap = ptr.tap
    ptr.tap = null
    r.bandX = r.band.x + (Math.sin(r.t * 5.1) * 0.6 + Math.sin(r.t * 8.3 + 1) * 0.4) * r.tremor * 34
    if (r.done) return
    if (r.phase === 'ask') {
      if (tap && tap.y > 322) {
        const i = tap.x < W / 2 ? 0 : 1
        r.q = r.cards[i]
        r.ans = lieAnswer(r, r.q)
        r.typed = 0
        r.hold = 0.3
        r.phase = 'answer'
        sfx.click()
      }
    } else if (r.phase === 'answer') {
      const before = Math.floor(r.typed)
      r.typed = Math.min(r.ans.length, r.typed + dt * 24)
      const now = Math.floor(r.typed)
      if (now !== before && now % 2 === 0) sfx.blip(r.data.voice ?? 1, r.variant === 'flatline')
      if (r.typed >= r.ans.length) {
        r.hold -= dt
        if (r.hold <= 0) {
          const amp = lieAmp(r.variant, r.round === 0)
          r.events.push({ t: r.t, amp, hit: null, n: r.round + 1 })
          if (amp > 20) sfx.polyPen(1)
          r.phase = 'travel'
        }
      }
    } else if (r.phase === 'travel') {
      const ev = r.events[r.events.length - 1]
      const x = PEN_X - (r.t - ev.t) * CHART_V
      if (tap) {
        ev.hit = Math.abs(x - r.bandX) <= r.band.w
        if (ev.hit) {
          r.caught++
          sfx.eyeDone()
        } else sfx.error()
        lieNext(r)
      } else if (x < r.bandX - r.band.w - 12) {
        ev.hit = false
        sfx.error()
        lieNext(r)
      }
    }
  }
  const bump = (u) => (u <= 0 ? 0 : (u / 0.25) * Math.exp(1 - u / 0.25))
  function lieTrace(r, ch, t) {
    if (t < 0) return 0
    const v = r.variant
    let near = 0
    for (const e of r.events) near += e.amp * bump(t - e.t)
    if (ch === 0) {
      // Breathing.
      if (v === 'flatline') return Math.sin(t * 0.7) * 1.5
      if (v === 'jittery') return Math.sin(t * 3.3) * 9 + Math.sin(t * 7.9) * 4
      return Math.sin(t * 1.9) * 13 * (1 - Math.min(0.6, near / 90))
    }
    if (ch === 1) {
      // Pulse: a sharp beat. Nothing at all on the ones without a heart.
      if (v === 'flatline') return 0
      const P = (v === 'jittery' ? 0.52 : 0.84) / (1 + Math.min(0.7, near / 70))
      const f = (t % P) / P
      return f < 0.08 ? -24 * Math.sin((f / 0.08) * Math.PI) : f < 0.16 ? 9 * Math.sin(((f - 0.08) / 0.08) * Math.PI) : 0
    }
    // Skin response.
    return -near + (v === 'flatline' ? 0 : Math.sin(t * 2.7) * 1.5)
  }
  function lieDraw(r) {
    g.fillStyle = '#0b0f18'
    g.fillRect(0, 0, W, H)
    // The paper.
    g.fillStyle = '#f3ecd8'
    g.fillRect(16, 14, W - 32, 290)
    g.strokeStyle = 'rgba(200,90,70,0.3)'
    g.lineWidth = 1
    const shift = (r.t * CHART_V) % 24
    for (let x = PEN_X - shift; x > 16; x -= 24) {
      g.beginPath()
      g.moveTo(x, 14)
      g.lineTo(x, 304)
      g.stroke()
    }
    for (let y = 38; y < 304; y += 24) {
      g.beginPath()
      g.moveTo(16, y)
      g.lineTo(PEN_X, y)
      g.stroke()
    }
    // Capture window.
    const bx = r.bandX ?? r.band.x
    g.fillStyle = 'rgba(61,180,255,0.16)'
    g.fillRect(bx - r.band.w, 14, r.band.w * 2, 290)
    g.strokeStyle = '#2f8fd0'
    g.lineWidth = 3
    g.strokeRect(bx - r.band.w, 15, r.band.w * 2, 288)
    g.fillStyle = '#1d5f96'
    g.font = FONT(15)
    g.textAlign = 'center'
    g.fillText('CAPTURE', bx, 298)
    // Three traces.
    const rows = [['BREATH', 78, '#2f6fd0'], ['PULSE', 160, '#c9202a'], ['SKIN', 252, '#1c8f3a']]
    rows.forEach(([label, y0, color], ch) => {
      g.strokeStyle = color
      g.lineWidth = 2.5
      g.lineJoin = 'round'
      g.beginPath()
      for (let x = PEN_X; x >= 18; x -= 3) {
        const y = y0 + lieTrace(r, ch, r.t - (PEN_X - x) / CHART_V)
        if (x === PEN_X) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.stroke()
      // The pen.
      const py = y0 + lieTrace(r, ch, r.t)
      g.fillStyle = color
      g.beginPath()
      g.moveTo(PEN_X, py)
      g.lineTo(PEN_X + 14, py - 6)
      g.lineTo(PEN_X + 14, py + 6)
      g.fill()
      g.fillStyle = 'rgba(0,0,0,0.45)'
      g.font = FONT(14)
      g.textAlign = 'left'
      g.fillText(label, 24, y0 - 30)
    })
    // Answer flags riding the top edge.
    for (const e of r.events) {
      const x = PEN_X - (r.t - e.t) * CHART_V
      if (x < 10) continue
      g.fillStyle = e.hit === true ? '#1c8f3a' : e.hit === false ? '#c9202a' : '#16171c'
      g.beginPath()
      g.moveTo(x, 40)
      g.lineTo(x - 11, 16)
      g.lineTo(x + 11, 16)
      g.fill()
      g.fillRect(x - 1, 16, 2, 288)
      g.font = FONT(15)
      g.textAlign = 'center'
      g.fillStyle = '#fff'
      g.fillText(`Q${e.n}`, x, 28)
    }
    // The lower panel.
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (let i = 0; i < r.rounds; i++) {
      const e = r.events[i]
      g.fillStyle = e?.hit === true ? '#3dff8e' : e?.hit === false ? '#ff4d4d' : i === r.round ? '#ffd23d' : 'rgba(255,255,255,0.2)'
      g.beginPath()
      g.arc(W / 2 - (r.rounds - 1) * 13 + i * 26, 322, 6, 0, Math.PI * 2)
      g.fill()
    }
    if (r.phase === 'ask') {
      r.cards.forEach((q, i) => {
        const x = 18 + i * 386
        g.fillStyle = '#16264f'
        g.strokeStyle = '#3d5cc9'
        g.lineWidth = 3
        g.beginPath()
        g.roundRect(x, 338, 378, 108, 12)
        g.fill()
        g.stroke()
        g.fillStyle = '#ffd23d'
        g.font = FONT(r.touch ? 18 : 15)
        g.fillText(r.round === 0 ? 'CONTROL QUESTION' : 'ASK', x + 189, 356)
        g.fillStyle = '#fff'
        // Phones show the canvas at under half size: the question text grows to stay readable.
        if (r.touch) wrapText(q[0], x + 189, 402, 352, 30, 28)
        else wrapText(q[0], x + 189, 396, 346, 24, 21)
      })
    } else if (r.phase === 'answer' || r.phase === 'travel') {
      g.fillStyle = '#9fb3e0'
      g.font = FONT(r.touch ? 22 : 17, 600)
      g.fillText(r.q[0], W / 2, 350)
      g.fillStyle = '#fff'
      let px = r.touch ? 34 : 26
      g.font = FONT(px)
      while (g.measureText(`"${r.ans}"`).width > W - 40 && px > 16) g.font = FONT((px -= 2))
      g.fillText(`"${r.ans.slice(0, Math.floor(r.typed))}"`, W / 2, 388)
      if (r.phase === 'travel') {
        g.fillStyle = Math.sin(r.t * 12) > 0 ? '#ffd23d' : '#fff3b0'
        g.font = FONT(r.touch ? 28 : 22)
        g.fillText(r.touch ? 'TAP when the flag is in the window' : 'CLICK or SPACE when the flag is in the window', W / 2, 432)
      }
    }
    g.textBaseline = 'alphabetic'
  }
  function wrapText(text, cx, cy, maxW, lh, px) {
    g.font = FONT(px)
    const words = text.split(' ')
    const lines = []
    let line = ''
    for (const w of words) {
      const t = line ? `${line} ${w}` : w
      if (g.measureText(t).width > maxW && line) {
        lines.push(line)
        line = w
      } else line = t
    }
    lines.push(line)
    lines.forEach((l, i) => g.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * lh))
  }

  // ---------------------------------------------------------------- brain scan
  // The imager takes the head in slices, front to back. A marker sweeps a gauge; tap while
  // it is in the zone for a clean slice, miss and that slice comes back as noise. Three
  // clean slices out of four give a picture you can read.
  function brainImage(variant, seed) {
    const c = offscreen(300, 372)
    const b = c.getContext('2d')
    const rand = mulberry32((seed ?? 1) * 3 + 5)
    const lobe = (cx, cy, rx, ry) => {
      // One brain: two hemispheres with a groove between them and folded ridges.
      for (const s of [-1, 1]) {
        b.save()
        b.beginPath()
        b.ellipse(cx + s * rx * 0.52, cy, rx * 0.5, ry, 0, 0, Math.PI * 2)
        b.fillStyle = 'rgba(40,150,110,0.55)'
        b.fill()
        b.clip()
        b.strokeStyle = '#8dffc9'
        b.lineWidth = 3
        b.lineCap = 'round'
        for (let i = 0; i < 9; i++) {
          const y0 = cy - ry + (i + 0.5) * ((ry * 2) / 9)
          b.beginPath()
          for (let k = 0; k <= 10; k++) {
            const x = cx + s * (rx * 0.06 + (k / 10) * rx * 0.98)
            const y = y0 + Math.sin(k * 1.4 + i * 2.1 + rand() * 0.6) * ry * 0.075
            if (k) b.lineTo(x, y)
            else b.moveTo(x, y)
          }
          b.stroke()
        }
        b.restore()
        b.strokeStyle = '#8dffc9'
        b.lineWidth = 3
        b.beginPath()
        b.ellipse(cx + s * rx * 0.52, cy, rx * 0.5, ry, 0, 0, Math.PI * 2)
        b.stroke()
      }
    }
    if (variant === 'normal') lobe(150, 190, 118, 150)
    else if (variant === 'two') {
      lobe(150, 104, 84, 74)
      lobe(150, 276, 84, 74)
    } else if (variant === 'curled') {
      // Something coiled up where the brain should be.
      b.strokeStyle = '#ff8d6b'
      b.lineWidth = 26
      b.lineCap = 'round'
      b.beginPath()
      for (let a = 0; a < Math.PI * 5.4; a += 0.08) {
        const rr = 12 + a * 7.4
        const x = 150 + Math.cos(a) * rr * 0.84
        const y = 190 + Math.sin(a) * rr * 1.04
        if (a) b.lineTo(x, y)
        else b.moveTo(x, y)
      }
      b.stroke()
      b.strokeStyle = 'rgba(0,0,0,0.35)'
      b.lineWidth = 3
      for (let a = 0.4; a < Math.PI * 5.3; a += 0.42) {
        const rr = 12 + a * 7.4
        b.beginPath()
        b.arc(150 + Math.cos(a) * rr * 0.84, 190 + Math.sin(a) * rr * 1.04, 11, a - 1.2, a + 1.2)
        b.stroke()
      }
      b.fillStyle = '#ffe14a'
      b.beginPath()
      b.arc(160, 188, 7, 0, Math.PI * 2)
      b.fill()
      b.fillStyle = '#16171c'
      b.fillRect(158, 182, 4, 12)
    }
    // 'none': an empty skull. Nothing is drawn.
    return c
  }
  function brainZone(r) {
    r.zone = 0.18 + Math.random() * 0.64
    r.zw = Math.max(0.05, 0.115 - r.slice * 0.012 - r.tremor * 0.035)
    r.speed = 0.85 + r.slice * 0.22
  }
  function brainStart(r) {
    r.variant = r.data.tests?.brain ?? 'normal'
    r.img = brainImage(r.variant, r.data.seed)
    r.slice = 0
    r.hits = []
    r.pos = 0
    r.dir = 1
    r.analyse = 0
    brainZone(r)
    hint.textContent = r.touch ? 'Tap when the marker is inside the green zone.' : 'Click or press Space when the marker is inside the green zone.'
  }
  function brainUpdate(r, dt) {
    const tap = ptr.tap
    ptr.tap = null
    if (r.done) return
    if (r.slice >= r.slices) {
      r.analyse -= dt
      if (r.analyse <= 0) {
        const clean = r.hits.filter(Boolean).length
        if (clean >= r.need) finish(r.variant === 'normal' ? 'pass' : 'fail', BRAIN_NOTES[r.variant])
        else finish('unclear', 'Too many slices came back as noise')
      }
      return
    }
    r.pos += r.dir * r.speed * dt
    if (r.pos > 1) {
      r.pos = 1
      r.dir = -1
    } else if (r.pos < 0) {
      r.pos = 0
      r.dir = 1
    }
    if (tap) {
      const jit = (Math.sin(r.t * 41) * 0.5 + Math.sin(r.t * 27.3)) * r.tremor * 0.02
      const hit = Math.abs(r.pos + jit - r.zone) <= r.zw
      r.hits.push(hit)
      if (hit) sfx.sliceHit()
      else sfx.sliceMiss()
      r.slice++
      if (r.slice >= r.slices) r.analyse = 0.8
      else brainZone(r)
    }
  }
  function brainDraw(r) {
    g.fillStyle = '#03090d'
    g.fillRect(0, 0, W, H)
    // Head from above: skull, nose, ears.
    const cx = 232
    const cy = 238
    g.strokeStyle = '#2f6f86'
    g.lineWidth = 5
    g.beginPath()
    g.ellipse(cx, cy, 166, 204, 0, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    g.moveTo(cx - 22, cy - 200)
    g.quadraticCurveTo(cx, cy - 236, cx + 22, cy - 200)
    g.stroke()
    for (const s of [-1, 1]) {
      g.beginPath()
      g.ellipse(cx + s * 172, cy + 10, 12, 30, 0, 0, Math.PI * 2)
      g.stroke()
    }
    g.fillStyle = '#39e0ff'
    g.font = FONT(14)
    g.textAlign = 'center'
    g.fillText('FRONT', cx, 22)
    // Slices, front (top) to back, seen only inside the skull.
    const ix = cx - 150
    const iy = cy - 186
    const sh = 372 / r.slices
    g.save()
    g.beginPath()
    g.ellipse(cx, cy, 163, 201, 0, 0, Math.PI * 2)
    g.clip()
    for (let i = 0; i < r.slices; i++) {
      const y = iy + i * sh
      if (i < r.hits.length) {
        if (r.hits[i]) g.drawImage(r.img, 0, i * sh, 300, sh, ix, y, 300, sh)
        else {
          g.globalAlpha = 0.22
          g.drawImage(r.img, 0, i * sh, 300, sh, ix + Math.sin(i * 9.1) * 14, y, 300, sh)
          g.globalAlpha = 1
          g.fillStyle = 'rgba(140,200,220,0.5)'
          for (let k = 0; k < 150; k++) {
            const a = Math.sin(k * 12.9898 + i * 78.233 + Math.floor(r.t * 14) * 3.1) * 43758.5453
            const c = Math.sin(k * 39.346 + i * 11.135 + Math.floor(r.t * 14) * 7.7) * 24634.6345
            g.fillRect(ix + (a - Math.floor(a)) * 300, y + (c - Math.floor(c)) * sh, 5, 2)
          }
        }
      } else if (i === r.slice) {
        // The slice being taken: a bright bar sweeping across it.
        g.fillStyle = 'rgba(57,224,255,0.1)'
        g.fillRect(ix, y, 300, sh)
        g.fillStyle = 'rgba(57,224,255,0.75)'
        g.fillRect(ix + r.pos * 296, y, 4, sh)
      }
      g.strokeStyle = 'rgba(57,224,255,0.25)'
      g.lineWidth = 1
      g.strokeRect(ix - 20, y, 340, sh)
    }
    g.restore()
    // Right: the gauge.
    const gx = 470
    const gw = 300
    g.textAlign = 'left'
    g.fillStyle = '#39e0ff'
    g.font = FONT(30)
    g.fillText(r.slice >= r.slices ? 'ASSEMBLING IMAGE' : `SLICE ${r.slice + 1} / ${r.slices}`, gx, 96)
    g.fillStyle = '#7fa3b4'
    g.font = FONT(17, 600)
    g.fillText(`${r.need} clean slices make a readable image`, gx, 126)
    g.fillStyle = '#0d2530'
    g.beginPath()
    g.roundRect(gx, 190, gw, 46, 10)
    g.fill()
    if (r.slice < r.slices) {
      g.fillStyle = 'rgba(61,255,142,0.85)'
      g.fillRect(gx + (r.zone - r.zw) * gw, 190, r.zw * 2 * gw, 46)
      g.fillStyle = '#fff'
      g.fillRect(gx + r.pos * gw - 3, 180, 6, 66)
    }
    g.strokeStyle = '#39e0ff'
    g.lineWidth = 3
    g.beginPath()
    g.roundRect(gx, 190, gw, 46, 10)
    g.stroke()
    for (let i = 0; i < r.slices; i++) {
      g.fillStyle = i < r.hits.length ? (r.hits[i] ? '#3dff8e' : '#ff4d4d') : i === r.slice ? '#ffd23d' : 'rgba(255,255,255,0.18)'
      g.beginPath()
      g.roundRect(gx + i * 78, 280, 64, 22, 6)
      g.fill()
    }
    g.fillStyle = '#fff'
    g.font = FONT(r.touch ? 28 : 20)
    if (r.slice < r.slices) g.fillText(r.touch ? 'TAP in the green zone' : 'CLICK or SPACE in the green zone', gx, 350)
  }

  const GAMES = {
    eye: [eyeStart, eyeUpdate, eyeDraw],
    print: [printStart, printUpdate, printDraw],
    lie: [lieStart, lieUpdate, lieDraw],
    brain: [brainStart, brainUpdate, brainDraw],
  }
  window.addEventListener('keydown', (e) => {
    if (!run) return
    if (e.code === 'Escape') {
      e.stopPropagation()
      abort()
    } else if (e.code === 'Space' || e.code === 'Enter') {
      // The timing games take the keyboard too.
      e.stopPropagation()
      e.preventDefault()
      if (!e.repeat) ptr.tap = { x: W / 2, y: 0 }
    }
  }, true)

  return {
    get open() {
      return !!run
    },
    // kind: 'eye' | 'print' | 'lie' | 'brain'. opts: { data, tremor 0..1, corrupt, ...SHIFT.screening.tests[kind] }
    start(kind, opts) {
      run = { kind, t: 0, done: false, closeIn: 0, touch: matchMedia('(pointer: coarse)').matches, tremor: 0, corrupt: false, ...opts, left: opts.time }
      title.textContent = TITLES[kind]
      nameEl.textContent = opts.data.name ?? ''
      ptr.x = W / 2
      ptr.y = H * 0.86
      ptr.down = false
      ptr.tap = null
      GAMES[kind][0](run)
      root.classList.add('on')
      if (document.pointerLockElement) document.exitPointerLock?.()
      sfx.open()
    },
    update(dt) {
      const r = run
      if (!r) return
      r.t += dt
      if (!r.done) {
        r.left -= dt
        timerFill.style.width = `${clamp01(r.left / r.time) * 100}%`
        timerFill.classList.toggle('low', r.left < r.time * 0.3)
        if (r.left <= 0) finish('unclear', TIMEOUT[r.kind])
      }
      GAMES[r.kind][1](r, dt)
      GAMES[r.kind][2](r)
      if (r.done) {
        r.closeIn -= dt
        if (r.closeIn <= 0) close()
      }
    },
    // Drops a running test without a result (shift over, crash out).
    cancel() {
      run = null
      root.classList.remove('on')
      stamp.className = 'scr-stamp'
    },
    notes: { eye: EYE_NOTES, print: PRINT_NOTES, lie: LIE_NOTES, brain: BRAIN_NOTES },
  }
}
