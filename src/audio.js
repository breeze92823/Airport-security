// Synthesized audio: every sound is built at runtime from oscillators and
// filtered noise (the game ships no audio files). Graph:
//   sources -> sfx / ambience / loop buses -> master gain -> compressor
//   (soft limiter) -> speakers, plus a shared convolution reverb send whose
//   impulse is generated decaying noise.
// The AudioContext is created on the first user gesture (autoplay rules) and
// suspended while the tab is hidden; until then every call is a silent no-op
// and nothing here ever throws.
//  - sfx.*: one-shot UI / gameplay sounds, a few short-lived nodes each
//  - addLoop: positional looping sources (PannerNode, linear distance model,
//    silent beyond `radius`), detached from the graph while out of range
//  - ambient bed: crickets, wind, distant rumble and rare far-off events
//    (plane, dog, PA chime), scheduled slightly ahead from updateAudio

const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

let ctx = null
let master = null
let muffle = null
let sfxBus = null
let ambBus = null
let loopBus = null
let verbIn = null
let noiseBuf = null
let brownBuf = null
let bed = null
let outBus = null
let inBus = null
let indoorBed = null
let wantIndoor = false
let tension = 0
let muted = false
let volume = 0.8
let installed = false
let lastHover = 0
const loops = [] // { kind, x, y, z, radius, level, nodes, attached, tickAt }
const ear = { x: 0, y: 0, z: 0, yaw: 0 }

const live = () => !!ctx && ctx.state === 'running'
const playable = () => live() && !muted
const now = () => ctx.currentTime + 0.005
const rnd = (a, b) => a + Math.random() * (b - a)
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
// Wraps a function so it never throws and returns undefined on failure.
const safe = (fn) => (...args) => {
  try {
    return fn(...args)
  } catch {
    return undefined
  }
}

// Semitones from A4 -> Hz; the major pentatonic steps used by chimes and fanfares.
const hz = (n) => 440 * Math.pow(2, n / 12)
const PENTA = [0, 2, 4, 7, 9]
const pentaNote = (root, i) => hz(root + Math.floor(i / 5) * 12 + PENTA[((i % 5) + 5) % 5])
const C5 = 3 // semitones from A4

// Partials [ratio, amplitude, decay multiplier]: a warm bell and a thinner metallic ring.
const BELL = [[1, 1, 1], [2.01, 0.42, 0.6], [2.76, 0.22, 0.42], [5.4, 0.1, 0.25]]
const METAL = [[1, 1, 1], [2.58, 0.55, 0.5], [4.25, 0.35, 0.33], [6.8, 0.18, 0.2]]

// --- Setup -------------------------------------------------------------------

export const initAudio = safe(() => {
  if (installed) return
  installed = true
  const unlock = () => {
    try {
      if (!ctx) build()
      if (ctx && ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {})
    } catch {
      // Ignore: audio simply stays off.
    }
  }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { capture: true, passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.hidden) ctx.suspend().catch(() => {})
    else ctx.resume().catch(() => {})
  })
})

function gainNode(value, dest) {
  const g = ctx.createGain()
  g.gain.value = value
  if (dest) g.connect(dest)
  return g
}

function biquad(type, freq, q = 0.7) {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  return f
}

// 2 s of mono noise; brown = integrated (deep rumble) instead of white.
function makeNoise(brown) {
  const len = ctx.sampleRate * 2
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    if (brown) {
      last = (last + 0.02 * w) / 1.02
      d[i] = last * 3.5
    } else d[i] = w
  }
  // Fade the seam so looped noise never clicks.
  const fade = 256
  for (let i = 0; i < fade; i++) {
    const k = i / fade
    d[i] *= k
    d[len - 1 - i] *= k
  }
  return buf
}

// Stereo reverb impulse: noise under an exponential decay, darkening as it fades.
function impulse(seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    let lp = 0
    for (let i = 0; i < len; i++) {
      const k = i / len
      const smooth = 0.15 + k * 0.75 // one-pole lowpass, heavier late in the tail
      lp += (Math.random() * 2 - 1 - lp) * (1 - smooth)
      d[i] = lp * Math.pow(1 - k, decay) * (i < 90 ? i / 90 : 1)
    }
  }
  return buf
}

function build() {
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  ctx = new AC({ latencyHint: 'interactive' })
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -14
  comp.knee.value = 12
  comp.ratio.value = 5
  comp.attack.value = 0.004
  comp.release.value = 0.22
  comp.connect(ctx.destination)
  // Everything runs through one low-pass that is wide open until setMuffle() closes it
  // (blacking out, ringing ears).
  muffle = biquad('lowpass', 20000, 0.5)
  muffle.connect(comp)
  master = gainNode(muted ? 0 : volume, muffle)
  sfxBus = gainNode(0.9, master)
  ambBus = gainNode(0.32, master)
  loopBus = gainNode(0.7, master)
  const verb = ctx.createConvolver()
  verb.buffer = impulse(1.8, 3.2)
  verbIn = gainNode(1)
  verbIn.connect(verb)
  verb.connect(gainNode(0.55, master))
  noiseBuf = makeNoise(false)
  brownBuf = makeNoise(true)
  for (const l of loops) buildLoop(l)
  outBus = gainNode(wantIndoor ? 0 : 1, ambBus)
  inBus = gainNode(wantIndoor ? 1 : 0, ambBus)
  bed = startBed()
  if (wantIndoor) indoorBed = startIndoor()
}

export const setMuted = safe((on) => {
  muted = !!on
  if (master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.05)
})
export const isMuted = () => muted
// 0..1: how muffled the whole mix is (0 = clear, 1 = heard through a wall).
export const setMuffle = safe((k) => {
  if (!muffle) return
  const v = Math.max(0, Math.min(1, Number(k) || 0))
  muffle.frequency.setTargetAtTime(20000 * Math.pow(0.018, v), ctx.currentTime, 0.12)
})
export const setVolume = safe((v) => {
  volume = Math.max(0, Math.min(1, Number(v) || 0))
  if (master && !muted) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.05)
})

// --- Voice helpers -----------------------------------------------------------

// Linear attack to `peak`, exponential decay to silence.
function env(param, t, a, peak, d) {
  param.setValueAtTime(0, t)
  param.linearRampToValueAtTime(Math.max(peak, 0.0002), t + Math.max(a, 0.002))
  param.exponentialRampToValueAtTime(0.0001, t + Math.max(a, 0.002) + d)
}

// Sends a voice's gain to `dest` (optionally panned) and `wet` of it to the reverb.
function route(g, dest, wet, pan) {
  let out = g
  if (pan) {
    const p = ctx.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, pan))
    g.connect(p)
    out = p
  }
  out.connect(dest)
  if (wet > 0) out.connect(gainNode(wet, verbIn))
}

// One oscillator voice, optionally gliding f -> f2 and through a lowpass.
function tone({ t = now(), f, f2 = 0, glide = 0, type = 'sine', a = 0.005, d = 0.2, peak = 0.2, wet = 0, pan = 0, dest = sfxBus, detune = 0, lp = 0 }) {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + (glide || a + d))
  if (detune) o.detune.value = detune
  const g = ctx.createGain()
  env(g.gain, t, a, peak, d)
  if (lp) {
    const fl = biquad('lowpass', lp)
    o.connect(fl)
    fl.connect(g)
  } else o.connect(g)
  route(g, dest, wet, pan)
  o.start(t)
  o.stop(t + a + d + 0.05)
  o.onended = () => g.disconnect()
}

// One filtered-noise burst, the filter optionally sweeping f -> f2.
function noise({ t = now(), a = 0.003, d = 0.1, peak = 0.2, type = 'bandpass', f = 1000, f2 = 0, q = 1, wet = 0, pan = 0, dest = sfxBus, brown = false, rate = 1 }) {
  const s = ctx.createBufferSource()
  s.buffer = brown ? brownBuf : noiseBuf
  s.loop = true
  s.playbackRate.value = rate
  const fl = biquad(type, f, q)
  fl.frequency.setValueAtTime(f, t)
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + d)
  const g = ctx.createGain()
  env(g.gain, t, a, peak, d)
  s.connect(fl)
  fl.connect(g)
  route(g, dest, wet, pan)
  s.start(t, Math.random() * 1.8)
  s.stop(t + a + d + 0.05)
  s.onended = () => g.disconnect()
}

function bell(t, f, peak, d, { wet = 0.3, partials = BELL, pan = 0, dest = sfxBus } = {}) {
  for (const [r, amp, dm] of partials) tone({ t, f: f * r, a: 0.002, d: d * dm, peak: peak * amp, wet, pan, dest })
}

// Quick high sparkles scattered over `span` seconds.
function sparkles(t, count, span, peak, root = C5 + 24) {
  for (let i = 0; i < count; i++) {
    const at = t + (i / Math.max(1, count - 1)) * span * rnd(0.85, 1)
    tone({ t: at, f: pentaNote(root, Math.floor(rnd(0, 8))), a: 0.002, d: rnd(0.12, 0.3), peak: peak * rnd(0.5, 1), wet: 0.5, pan: rnd(-0.6, 0.6) })
  }
}

// --- One-shot sound effects ----------------------------------------------------

const play = (fn) => safe((...args) => {
  if (playable()) fn(now(), ...args)
})

export const sfx = {
  // Soft plastic tick: a short bright noise tap over a quick falling body.
  click: play((t) => {
    noise({ t, d: 0.018, peak: 0.12, f: 3200, q: 1.5 })
    tone({ t, f: 1500, f2: 900, type: 'triangle', d: 0.045, peak: 0.09 })
  }),
  hover: play((t) => {
    if (t - lastHover < 0.05) return
    lastHover = t
    tone({ t, f: 2100, a: 0.004, d: 0.03, peak: 0.018 })
  }),
  open: play((t) => {
    noise({ t, a: 0.12, d: 0.16, peak: 0.07, f: 450, f2: 2600, q: 0.9, wet: 0.2 })
    bell(t + 0.1, pentaNote(C5 + 12, 2), 0.045, 0.5, { wet: 0.4 })
    bell(t + 0.17, pentaNote(C5 + 12, 4), 0.035, 0.6, { wet: 0.4 })
  }),
  close: play((t) => {
    noise({ t, a: 0.05, d: 0.18, peak: 0.06, f: 2300, f2: 380, q: 0.9, wet: 0.15 })
    tone({ t: t + 0.03, f: 700, f2: 440, type: 'triangle', a: 0.01, d: 0.14, peak: 0.04 })
  }),
  // "Ka-ching": drawer clack, a bright inharmonic bell and a spray of coin glints.
  buy: play((t) => {
    noise({ t, d: 0.03, peak: 0.16, type: 'highpass', f: 1800 })
    tone({ t, f: 260, f2: 120, d: 0.08, peak: 0.18 })
    tone({ t: t + 0.02, f: 1200, type: 'triangle', d: 0.05, peak: 0.08 })
    bell(t + 0.09, 2093, 0.09, 0.7, { partials: METAL, wet: 0.35 })
    bell(t + 0.09, 2637, 0.06, 0.6, { partials: METAL, wet: 0.35 })
    sparkles(t + 0.16, 7, 0.35, 0.035)
    tone({ t: t + 0.1, f: hz(C5), type: 'triangle', a: 0.02, d: 0.5, peak: 0.04, wet: 0.3 })
    tone({ t: t + 0.1, f: hz(C5 + 4), type: 'triangle', a: 0.02, d: 0.5, peak: 0.03, wet: 0.3 })
  }),
  // Gentle low double thud.
  error: play((t) => {
    for (const k of [0, 0.15]) {
      tone({ t: t + k, f: 150, f2: 85, d: 0.14, peak: 0.22 })
      tone({ t: t + k, f: 220, f2: 180, type: 'triangle', d: 0.1, peak: 0.05, lp: 700 })
    }
  }),
  coin: play((t, n = 1) => {
    const count = Math.max(1, Math.min(12, n | 0))
    for (let i = 0; i < count; i++) {
      const at = t + i * 0.065
      const f = pentaNote(C5 + 12, 2 + i)
      tone({ t: at, f, type: 'triangle', a: 0.002, d: 0.08, peak: 0.07, pan: rnd(-0.2, 0.2) })
      bell(at + 0.05, f * 1.335, 0.05, 0.35, { wet: 0.3 })
    }
  }),
  // Energy swell: a low saw opening up under a rising tone and a detuned shimmer.
  zoneEnter: play((t) => {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = 55
    const fl = biquad('lowpass', 180, 2)
    fl.frequency.setValueAtTime(180, t)
    fl.frequency.exponentialRampToValueAtTime(1400, t + 0.3)
    fl.frequency.exponentialRampToValueAtTime(300, t + 0.9)
    const g = ctx.createGain()
    env(g.gain, t, 0.22, 0.09, 0.7)
    o.connect(fl)
    fl.connect(g)
    route(g, sfxBus, 0.2, 0)
    o.start(t)
    o.stop(t + 1)
    o.onended = () => g.disconnect()
    tone({ t, f: 220, f2: 440, glide: 0.3, a: 0.15, d: 0.5, peak: 0.06, wet: 0.3 })
    for (const det of [-7, 7]) tone({ t: t + 0.12, f: hz(C5 + 19), detune: det, a: 0.08, d: 0.7, peak: 0.025, wet: 0.6 })
  }),
  zoneLeave: play((t) => {
    noise({ t, a: 0.03, d: 0.35, peak: 0.05, type: 'lowpass', f: 1500, f2: 200, q: 1.5 })
    tone({ t, f: 440, f2: 200, glide: 0.35, a: 0.02, d: 0.38, peak: 0.06, wet: 0.2 })
  }),
  // Woodblock tick; rises as the count nears zero, brighter for the last three.
  tick: play((t, secondsLeft = 10) => {
    const s = Math.max(0, Math.min(10, Number(secondsLeft) || 0))
    const f = 950 + (10 - s) * 55
    noise({ t, d: 0.012, peak: 0.06, f: 3500, q: 2 })
    tone({ t, f, f2: f * 0.92, d: 0.08, peak: 0.13, wet: 0.15 })
    if (s <= 3) tone({ t, f: f * 2, type: 'triangle', d: 0.12, peak: 0.05, wet: 0.3 })
  }),
  // Shift launch: rising whoosh + riser, then a soft deep boom (~1.5 s).
  launch: play((t) => {
    noise({ t, a: 0.9, d: 0.35, peak: 0.16, f: 220, f2: 3200, q: 0.8, wet: 0.3 })
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(110, t)
    o.frequency.exponentialRampToValueAtTime(880, t + 1)
    const fl = biquad('lowpass', 400, 3)
    fl.frequency.setValueAtTime(400, t)
    fl.frequency.exponentialRampToValueAtTime(3000, t + 1)
    const g = ctx.createGain()
    env(g.gain, t, 0.95, 0.06, 0.15)
    o.connect(fl)
    fl.connect(g)
    route(g, sfxBus, 0.3, 0)
    o.start(t)
    o.stop(t + 1.2)
    o.onended = () => g.disconnect()
    const b = t + 1
    tone({ t: b, f: 75, f2: 34, glide: 0.6, a: 0.01, d: 0.8, peak: 0.45 })
    noise({ t: b, a: 0.01, d: 0.6, peak: 0.25, type: 'lowpass', f: 260, f2: 80, brown: true, wet: 0.5 })
    bell(b, hz(C5 + 12), 0.03, 1.2, { wet: 0.8 })
  }),
  // A few wooden rattles: noise taps with a hollow knock under each.
  crateShake: play((t) => {
    for (let i = 0; i < 5; i++) {
      const at = t + i * rnd(0.06, 0.08)
      noise({ t: at, d: rnd(0.03, 0.05), peak: rnd(0.08, 0.13), f: rnd(1400, 2600), q: 1.2, pan: rnd(-0.3, 0.3) })
      tone({ t: at, f: rnd(150, 190), f2: 110, d: 0.06, peak: 0.12 })
    }
  }),
  // Pop + sparkle tail; higher rarity = longer tail, a chord swell (3+) and a boom + arpeggio (4).
  crateOpen: play((t, rarity = 0) => {
    const r = Math.max(0, Math.min(4, rarity | 0))
    noise({ t, d: 0.08, peak: 0.2, f: 1200, f2: 3500, q: 0.7 })
    tone({ t, f: 300, f2: 640, glide: 0.08, d: 0.12, peak: 0.12 })
    sparkles(t + 0.05, 3 + r * 5, 0.4 + r * 0.3, 0.04 + r * 0.008)
    if (r >= 3) {
      for (const n of [0, 4, 7, 12]) {
        for (const det of [-6, 6]) tone({ t: t + 0.08, f: hz(C5 + n), type: 'sawtooth', detune: det, lp: 1600, a: 0.3, d: 1.2, peak: 0.018, wet: 0.6 })
      }
    }
    if (r >= 4) {
      tone({ t, f: 90, f2: 40, d: 0.7, peak: 0.35 })
      for (let i = 0; i < 6; i++) tone({ t: t + 0.25 + i * 0.07, f: pentaNote(C5 + 12, i * 2), type: 'triangle', d: 0.25, peak: 0.06, wet: 0.4 })
    }
  }),
  reward: play((t) => {
    ;[0, 2, 3, 5].forEach((step, i) => tone({ t: t + i * 0.085, f: pentaNote(C5 + 12, step), type: 'triangle', a: 0.004, d: 0.3, peak: 0.08, wet: 0.35 }))
    sparkles(t + 0.34, 6, 0.35, 0.03)
    bell(t + 0.34, hz(C5 + 24), 0.05, 0.9, { wet: 0.5 })
  }),
  questComplete: play((t) => {
    ;[3, 4, 5, 7, 8].forEach((step, i) => tone({ t: t + i * 0.09, f: pentaNote(C5 + 7, step), type: 'triangle', a: 0.004, d: 0.28, peak: 0.075, wet: 0.35 }))
    const c = t + 0.48
    for (const n of [0, 4, 7, 12]) tone({ t: c, f: hz(C5 + 12 + n), type: 'triangle', a: 0.02, d: 1.0, peak: 0.045, wet: 0.5 })
    sparkles(c, 8, 0.6, 0.03)
  }),
  // Soft metallic clack and a short shimmer.
  equip: play((t) => {
    noise({ t, d: 0.03, peak: 0.14, type: 'highpass', f: 3000 })
    tone({ t, f: 320, f2: 180, d: 0.06, peak: 0.1 })
    bell(t + 0.01, 1800, 0.06, 0.28, { partials: METAL, wet: 0.3 })
    sparkles(t + 0.08, 4, 0.2, 0.025)
  }),
  footstep: play((t, surface = 'asphalt', intensity = 0.5) => {
    const k = Math.max(0, Math.min(1, Number(intensity) || 0))
    const lvl = (0.12 + 0.22 * k) * rnd(0.8, 1.1)
    const pan = rnd(-0.08, 0.08)
    if (surface === 'grass') {
      noise({ t, a: 0.012, d: rnd(0.08, 0.13), peak: lvl * 0.55, f: rnd(2600, 3800), q: 0.5, pan })
      noise({ t: t + 0.02, a: 0.01, d: 0.06, peak: lvl * 0.3, type: 'highpass', f: 5000, pan })
      tone({ t, f: rnd(70, 85), f2: 45, d: 0.05, peak: lvl * 0.35 })
    } else if (surface === 'metal') {
      noise({ t, d: rnd(0.03, 0.05), peak: lvl * 0.6, f: rnd(2200, 2900), q: 1.2, pan })
      bell(t, rnd(480, 560), lvl * 0.12, 0.16, { partials: METAL, wet: 0.15, pan })
      tone({ t, f: rnd(95, 110), f2: 60, d: 0.06, peak: lvl * 0.5 })
    } else if (surface === 'tile') {
      // Hard vinyl tile: a crisp heel click with a short room slap.
      noise({ t, a: 0.001, d: rnd(0.025, 0.04), peak: lvl * 0.75, f: rnd(1800, 2600), q: 1.1, pan, wet: 0.12 })
      noise({ t: t + 0.045, a: 0.001, d: 0.03, peak: lvl * 0.3, f: rnd(1200, 1700), q: 1.0, pan })
      tone({ t, f: rnd(110, 130), f2: 70, d: 0.04, peak: lvl * 0.45 })
    } else if (surface === 'carpet') {
      // Muffled carpet: soft low thud, a little fabric brush.
      noise({ t, a: 0.006, d: rnd(0.07, 0.1), peak: lvl * 0.35, type: 'lowpass', f: rnd(500, 700), pan })
      noise({ t, a: 0.01, d: 0.05, peak: lvl * 0.08, f: 3000, q: 0.6, pan })
      tone({ t, f: rnd(70, 80), f2: 45, d: 0.06, peak: lvl * 0.4 })
    } else {
      noise({ t, a: 0.002, d: rnd(0.05, 0.08), peak: lvl * 0.6, f: rnd(750, 1100), q: 0.8, pan })
      noise({ t, a: 0.001, d: 0.02, peak: lvl * 0.25, type: 'highpass', f: 4000, pan })
      tone({ t, f: rnd(82, 100), f2: 50, d: 0.06, peak: lvl * 0.6 })
    }
  }),
  jump: play((t) => {
    noise({ t, a: 0.02, d: 0.13, peak: 0.07, f: 600, f2: 1700, q: 0.8 })
    tone({ t, f: 140, f2: 90, d: 0.05, peak: 0.06 })
  }),
  land: play((t, strength = 0.5) => {
    const s = Math.max(0, Math.min(1, Number(strength) || 0))
    tone({ t, f: 115, f2: 48, d: 0.12 + 0.1 * s, peak: 0.15 + 0.35 * s })
    noise({ t, d: 0.06 + 0.05 * s, peak: 0.08 + 0.15 * s, type: 'lowpass', f: 500 })
    noise({ t: t + 0.01, d: 0.05, peak: 0.04 + 0.05 * s, f: 1400, q: 0.7 })
  }),
  whoosh: play((t) => {
    const s = ctx.createBufferSource()
    s.buffer = noiseBuf
    const fl = biquad('bandpass', 300, 0.9)
    fl.frequency.setValueAtTime(300, t)
    fl.frequency.exponentialRampToValueAtTime(2600, t + 0.16)
    fl.frequency.exponentialRampToValueAtTime(420, t + 0.38)
    const g = ctx.createGain()
    env(g.gain, t, 0.14, 0.12, 0.24)
    s.connect(fl)
    fl.connect(g)
    route(g, sfxBus, 0.1, 0)
    s.start(t, Math.random())
    s.stop(t + 0.45)
    s.onended = () => g.disconnect()
  }),
  notify: play((t) => {
    tone({ t, f: hz(C5 + 14), type: 'triangle', a: 0.005, d: 0.16, peak: 0.06, wet: 0.3 })
    tone({ t: t + 0.09, f: hz(C5 + 19), type: 'triangle', a: 0.005, d: 0.3, peak: 0.06, wet: 0.35 })
  }),
}

// --- Ambient bed ---------------------------------------------------------------

// A sine LFO added onto `param` (whose own value is the centre).
function lfo(param, rate, depth, center) {
  param.value = center
  const o = ctx.createOscillator()
  o.frequency.value = rate
  const g = gainNode(depth)
  o.connect(g)
  g.connect(param)
  o.start()
  return o
}

function loopSource(brown = false) {
  const s = ctx.createBufferSource()
  s.buffer = brown ? brownBuf : noiseBuf
  s.loop = true
  s.start(ctx.currentTime, Math.random() * 1.8)
  return s
}

function startBed() {
  // Wind: two slowly breathing bands of noise, one each side.
  ;[-0.6, 0.6].forEach((pan, i) => {
    const bp = biquad('bandpass', 500, 0.6)
    lfo(bp.frequency, 0.043 + i * 0.017, 220, 520)
    const g = gainNode(0)
    lfo(g.gain, 0.061 + i * 0.023, 0.05, 0.08)
    const p = ctx.createStereoPanner()
    p.pan.value = pan
    loopSource().connect(bp)
    bp.connect(g)
    g.connect(p)
    p.connect(outBus)
  })
  // Distant road / airport rumble.
  const lp = biquad('lowpass', 110)
  const rg = gainNode(0)
  lfo(rg.gain, 0.031, 0.06, 0.2)
  loopSource(true).connect(lp)
  lp.connect(rg)
  rg.connect(outBus)
  // Crickets: each insect is one quiet sine gated into chirps of a few pulses.
  const insects = []
  for (let i = 0; i < 5; i++) {
    const o = ctx.createOscillator()
    o.frequency.value = rnd(4200, 5400)
    const g = gainNode(0)
    const p = ctx.createStereoPanner()
    p.pan.value = rnd(-0.9, 0.9)
    o.connect(g)
    g.connect(p)
    p.connect(outBus)
    o.start()
    insects.push({ g, pulses: 2 + Math.floor(rnd(0, 3)), period: rnd(0.5, 1.0), level: rnd(0.015, 0.04), next: ctx.currentTime + rnd(0.2, 2) })
  }
  return { insects, nextEvent: ctx.currentTime + rnd(25, 60) }
}

function chirp(ins, t) {
  const gp = ins.g.gain
  for (let k = 0; k < ins.pulses; k++) {
    const s = t + k * 0.03
    gp.setValueAtTime(0, s)
    gp.linearRampToValueAtTime(ins.level, s + 0.006)
    gp.linearRampToValueAtTime(0, s + 0.02)
  }
}

// Far-off events, panned and soaked in reverb so they read as distant.
function distantPlane(t) {
  const s = ctx.createBufferSource()
  s.buffer = brownBuf
  s.loop = true
  const fl = biquad('lowpass', 300, 0.8)
  fl.frequency.setValueAtTime(260, t)
  fl.frequency.linearRampToValueAtTime(800, t + 4)
  fl.frequency.linearRampToValueAtTime(250, t + 9)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(0.35, t + 4)
  g.gain.linearRampToValueAtTime(0, t + 9)
  const p = ctx.createStereoPanner()
  const dir = Math.random() < 0.5 ? -1 : 1
  p.pan.setValueAtTime(-0.8 * dir, t)
  p.pan.linearRampToValueAtTime(0.8 * dir, t + 9)
  s.connect(fl)
  fl.connect(g)
  g.connect(p)
  p.connect(outBus)
  s.start(t, Math.random())
  s.stop(t + 9.1)
  s.onended = () => p.disconnect()
}

function distantDog(t) {
  const pan = rnd(-0.8, 0.8)
  const barks = 2 + Math.floor(rnd(0, 2))
  for (let i = 0; i < barks; i++) {
    const at = t + i * rnd(0.32, 0.45)
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(rnd(480, 560), at)
    o.frequency.exponentialRampToValueAtTime(280, at + 0.12)
    const bp = biquad('bandpass', 900, 1.4)
    const lp = biquad('lowpass', 1400)
    const g = ctx.createGain()
    env(g.gain, at, 0.012, 0.05, 0.12)
    o.connect(bp)
    bp.connect(lp)
    lp.connect(g)
    route(g, outBus, 0.9, pan)
    o.start(at)
    o.stop(at + 0.2)
    o.onended = () => g.disconnect()
  }
}

function paChime(t) {
  bell(t, hz(C5 + 7), 0.05, 1.4, { wet: 1.2, dest: outBus, pan: -0.3 })
  bell(t + 0.55, hz(C5 + 3), 0.05, 1.8, { wet: 1.2, dest: outBus, pan: -0.3 })
}

function updateBed() {
  if (!bed) return
  const t = ctx.currentTime
  if (indoorBed) updateIndoor(t)
  if (wantIndoor) return
  for (const ins of bed.insects) {
    if (ins.next > t + 0.25) continue
    const at = Math.max(ins.next, t + 0.02)
    chirp(ins, at)
    ins.next = at + ins.period * rnd(0.9, 1.1)
    if (Math.random() < 0.05) ins.next += rnd(3, 8) // pauses keep the chorus from sounding mechanical
  }
  if (t > bed.nextEvent) {
    const at = t + 0.05
    pick([distantPlane, distantDog, paChime])(at)
    bed.nextEvent = t + rnd(40, 90)
  }
}

// --- Positional loops ------------------------------------------------------------

function setParam(param, v, t) {
  param.setTargetAtTime(v, t, 0.03)
}

function placePanner(p, x, y, z) {
  if (p.positionX) {
    const t = ctx.currentTime
    setParam(p.positionX, x, t)
    setParam(p.positionY, y, t)
    setParam(p.positionZ, z, t)
  } else p.setPosition(x, y, z)
}

function osc(l, type, freq, dest, level) {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.value = freq
  const g = gainNode(level, dest)
  o.connect(g)
  o.start()
  l.nodes.sources.push(o)
  return o
}

function noiseInto(l, brown, filterType, freq, q, dest, level) {
  const s = loopSource(brown)
  const f = biquad(filterType, freq, q)
  const g = gainNode(level, dest)
  s.connect(f)
  f.connect(g)
  l.nodes.sources.push(s)
  return g
}

const BUILDERS = {
  // Mains hum with harmonics, slowly wobbling.
  hum(l, out) {
    const lp = biquad('lowpass', 700)
    const g = gainNode(0, out)
    lp.connect(g)
    l.nodes.sources.push(lfo(g.gain, 0.2, 0.04, 0.18))
    osc(l, 'sine', 60, lp, 0.5)
    const h2 = osc(l, 'sine', 120, lp, 0.35)
    l.nodes.sources.push(lfo(h2.detune, 0.13, 4, 0))
    osc(l, 'triangle', 180, lp, 0.12)
    osc(l, 'sine', 240, lp, 0.06)
  },
  // Faint neon buzz with a little flicker.
  neon(l, out) {
    const bp = biquad('bandpass', 2200, 4)
    const g = gainNode(0, out)
    bp.connect(g)
    l.nodes.sources.push(lfo(g.gain, 0.37, 0.015, 0.05))
    osc(l, 'sawtooth', 120, bp, 1)
    noiseInto(l, false, 'highpass', 6000, 0.7, out, 0.008)
  },
  // Cold mechanical drone; soft ticks are added in updateAudio.
  vault(l, out) {
    noiseInto(l, true, 'lowpass', 160, 0.7, out, 0.5)
    osc(l, 'sine', 50, out, 0.08)
    osc(l, 'sine', 100.7, out, 0.04)
    l.tickAt = ctx.currentTime + rnd(2, 5)
  },
  // Distant airliner: broadband roar plus a thin turbine whine.
  jet(l, out) {
    noiseInto(l, false, 'lowpass', 650, 0.7, out, 0.35)
    noiseInto(l, true, 'lowpass', 220, 0.7, out, 0.5)
    const w = osc(l, 'sine', 2900, out, 0.012)
    l.nodes.sources.push(lfo(w.detune, 0.3, 8, 0))
  },
  // Diesel idle: a low saw pulsed at the firing rate, over a rumble.
  idle(l, out) {
    const lp = biquad('lowpass', 180, 1.2)
    const am = gainNode(0)
    const g = gainNode(0.35, out)
    lp.connect(am)
    am.connect(g)
    l.nodes.sources.push(lfo(am.gain, 15.5, 0.4, 0.5))
    const s = osc(l, 'sawtooth', 32, lp, 1)
    l.nodes.sources.push(lfo(s.frequency, 0.4, 1, 32))
    noiseInto(l, true, 'lowpass', 300, 0.7, out, 0.3)
  },
  fountain(l, out) {
    const g = noiseInto(l, false, 'bandpass', 1800, 0.4, out, 0)
    l.nodes.sources.push(lfo(g.gain, 0.27, 0.03, 0.12))
    noiseInto(l, false, 'highpass', 5000, 0.7, out, 0.04)
  },
}

function buildLoop(l) {
  const out = gainNode(l.level)
  const p = ctx.createPanner()
  p.panningModel = COARSE ? 'equalpower' : 'HRTF'
  p.distanceModel = 'linear'
  p.refDistance = Math.max(1, l.radius * 0.12)
  p.maxDistance = l.radius
  p.rolloffFactor = 1
  out.connect(p)
  l.nodes = { out, p, sources: [] }
  placePanner(p, l.x, l.y, l.z)
  BUILDERS[l.kind]?.(l, out)
  l.attached = false
}

function dropLoop(l) {
  if (!l.nodes) return
  for (const s of l.nodes.sources) {
    try {
      s.stop()
    } catch {
      // Already stopped.
    }
  }
  l.nodes.out.disconnect()
  l.nodes.p.disconnect()
  l.nodes = null
}

export const addLoop = safe((kind, { x = 0, y = 0, z = 0, radius = 25, level = 1 } = {}) => {
  const l = { kind, x, y, z, radius: Math.max(2, radius), level, nodes: null, attached: false, tickAt: 0 }
  loops.push(l)
  if (ctx) buildLoop(l)
  return {
    setPosition: safe((nx, ny, nz) => {
      l.x = nx
      l.y = ny
      l.z = nz
      if (l.nodes) placePanner(l.nodes.p, nx, ny, nz)
    }),
    setLevel: safe((v) => {
      l.level = Math.max(0, Math.min(1, Number(v) || 0))
      if (l.nodes) l.nodes.out.gain.setTargetAtTime(l.level, ctx.currentTime, 0.08)
    }),
    stop: safe(() => {
      const i = loops.indexOf(l)
      if (i >= 0) loops.splice(i, 1)
      dropLoop(l)
    }),
  }
})

// --- Per frame -------------------------------------------------------------------

function placeListener() {
  const L = ctx.listener
  const fx = -Math.sin(ear.yaw)
  const fz = -Math.cos(ear.yaw)
  if (L.positionX) {
    const t = ctx.currentTime
    setParam(L.positionX, ear.x, t)
    setParam(L.positionY, ear.y, t)
    setParam(L.positionZ, ear.z, t)
    setParam(L.forwardX, fx, t)
    setParam(L.forwardY, 0, t)
    setParam(L.forwardZ, fz, t)
    L.upX.value = 0
    L.upY.value = 1
    L.upZ.value = 0
  } else {
    L.setPosition(ear.x, ear.y, ear.z)
    L.setOrientation(fx, 0, fz, 0, 1, 0)
  }
}

export const updateAudio = safe((dt, listener) => {
  if (listener) {
    ear.x = listener.x ?? ear.x
    ear.y = listener.y ?? ear.y
    ear.z = listener.z ?? ear.z
    ear.yaw = listener.yaw ?? ear.yaw
  }
  if (!live()) return
  placeListener()
  updateBed()
  const t = ctx.currentTime
  for (const l of loops) {
    if (!l.nodes) continue
    const d = Math.hypot(l.x - ear.x, l.y - ear.y, l.z - ear.z)
    // Out of range: unplug the panner (HRTF is the costly part); hysteresis avoids flapping.
    if (l.attached && d > l.radius * 1.15) {
      l.nodes.p.disconnect()
      l.attached = false
    } else if (!l.attached && d < l.radius * 1.05) {
      l.nodes.p.connect(loopBus)
      l.attached = true
    }
    if (l.kind === 'vault' && l.attached && !muted && t > l.tickAt) {
      noise({ t: t + 0.02, d: 0.025, peak: 0.25, type: 'highpass', f: 2500, dest: l.nodes.out })
      tone({ t: t + 0.02, f: 900, f2: 700, d: 0.05, peak: 0.08, dest: l.nodes.out })
      l.tickAt = t + rnd(1.5, 4.5)
    }
  }
})

// --- Counter room (shift) sounds -------------------------------------------------

Object.assign(sfx, {
  // Brass service bell: a tap, then a long bright inharmonic ring.
  bell: play((t) => {
    noise({ t, d: 0.012, peak: 0.12, type: 'highpass', f: 4200 })
    bell(t, 2380, 0.12, 1.7, { partials: METAL, wet: 0.5 })
    tone({ t, f: 2380 * 1.004, a: 0.002, d: 1.4, peak: 0.03, wet: 0.4 })
  }),
  // A plastic card or paper sliding across the desk.
  slide: play((t) => {
    noise({ t, a: 0.06, d: 0.2, peak: 0.07, f: 2600, f2: 1600, q: 0.6, wet: 0.1 })
    noise({ t: t + 0.24, d: 0.02, peak: 0.07, type: 'highpass', f: 3200 })
  }),
  pickup: play((t) => {
    noise({ t, d: 0.025, peak: 0.09, f: 3800, q: 1.2 })
    tone({ t, f: 900, f2: 1500, type: 'triangle', d: 0.07, peak: 0.05 })
  }),
  // Card reader: swipe, a motor whirr, two confirmation beeps.
  scan: play((t) => {
    noise({ t, a: 0.02, d: 0.25, peak: 0.09, f: 1500, f2: 3800, q: 1 })
    tone({ t: t + 0.05, f: 150, type: 'sawtooth', a: 0.03, d: 0.32, peak: 0.035, lp: 700 })
    tone({ t: t + 0.45, f: 1760, type: 'square', d: 0.07, peak: 0.045, lp: 4000 })
    tone({ t: t + 0.57, f: 2350, type: 'square', d: 0.12, peak: 0.045, lp: 4000 })
  }),
  // Short terminal beep: high double for OK, low buzz for a problem.
  beep: play((t, ok = true) => {
    if (ok) {
      tone({ t, f: 1975, type: 'square', d: 0.05, peak: 0.035, lp: 3500 })
      tone({ t: t + 0.08, f: 2637, type: 'square', d: 0.08, peak: 0.035, lp: 3500 })
    } else tone({ t, f: 220, type: 'square', d: 0.32, peak: 0.06, lp: 900 })
  }),
  // Camera: flash capacitor whine, shutter click-clack, flash pop.
  shutter: play((t) => {
    tone({ t, f: 2200, f2: 7200, glide: 0.28, a: 0.02, d: 0.28, peak: 0.012 })
    const s = t + 0.3
    noise({ t: s, d: 0.012, peak: 0.22, type: 'highpass', f: 2500 })
    tone({ t: s, f: 420, f2: 160, d: 0.04, peak: 0.12 })
    noise({ t: s + 0.07, d: 0.018, peak: 0.16, type: 'highpass', f: 1800 })
    tone({ t: s + 0.07, f: 300, f2: 120, d: 0.05, peak: 0.09 })
    noise({ t: s, a: 0.001, d: 0.25, peak: 0.05, f: 6000, f2: 2000, q: 0.5, wet: 0.4 })
  }),
  // Thermal printer: a burst of stepper ticks over a motor buzz, then the tear.
  printer: play((t) => {
    tone({ t, f: 95, type: 'sawtooth', a: 0.05, d: 1.05, peak: 0.03, lp: 500 })
    for (let i = 0; i < 24; i++) {
      const at = t + 0.05 + i * 0.042
      noise({ t: at, d: 0.018, peak: rnd(0.035, 0.055), f: rnd(2200, 3200), q: 2 })
    }
    noise({ t: t + 1.15, a: 0.01, d: 0.16, peak: 0.12, f: 4200, f2: 1500, q: 0.7, wet: 0.15 })
  }),
  // Taser shot: crackling arc over a mains buzz, with a hard snap at the start.
  taser: play((t) => {
    noise({ t, d: 0.03, peak: 0.3, type: 'highpass', f: 1500 })
    tone({ t, f: 60, type: 'sawtooth', a: 0.005, d: 0.55, peak: 0.12, lp: 2400 })
    tone({ t, f: 121, type: 'square', a: 0.005, d: 0.5, peak: 0.05, lp: 3000 })
    for (let i = 0; i < 18; i++) {
      const at = t + rnd(0, 0.55)
      noise({ t: at, d: rnd(0.008, 0.025), peak: rnd(0.06, 0.18), type: 'highpass', f: rnd(2000, 6000), pan: rnd(-0.3, 0.3) })
    }
    tone({ t, f: 3200, f2: 900, glide: 0.5, d: 0.5, peak: 0.02 })
  }),
  // Taser recharged: a rising whine that settles on a little ready blip.
  taserReady: play((t) => {
    tone({ t, f: 400, f2: 2400, glide: 0.5, a: 0.05, d: 0.5, peak: 0.025 })
    tone({ t: t + 0.55, f: 2400, type: 'triangle', d: 0.12, peak: 0.04 })
  }),
  // Digital glitch: hard random square chirps and crushed noise.
  glitch: play((t, k = 1) => {
    const n = Math.round(6 + 8 * k)
    for (let i = 0; i < n; i++) {
      const at = t + i * rnd(0.018, 0.04)
      tone({ t: at, f: rnd(120, 2400), type: 'square', d: rnd(0.012, 0.03), peak: 0.04 * k, lp: 5000 })
      if (Math.random() < 0.5) noise({ t: at, d: 0.02, peak: 0.06 * k, type: 'highpass', f: rnd(800, 5000), rate: 0.3 })
    }
  }),
  // Jump scare: a detuned screeching cluster over a sub boom, a breathy scream on top.
  jumpscare: play((t) => {
    tone({ t, f: 70, f2: 30, glide: 0.9, a: 0.005, d: 1.0, peak: 0.6 })
    noise({ t, a: 0.005, d: 0.8, peak: 0.35, type: 'lowpass', f: 400, f2: 90, brown: true, wet: 0.4 })
    for (const n of [0, 1, 6, 11]) {
      tone({ t, f: 330 * Math.pow(2, n / 12), f2: 240 * Math.pow(2, n / 12), glide: 1.2, type: 'sawtooth', a: 0.01, d: 1.2, peak: 0.07, lp: 3800, wet: 0.4 })
    }
    noise({ t, a: 0.02, d: 1.1, peak: 0.22, f: 2400, f2: 1300, q: 6, wet: 0.5 })
    noise({ t: t + 0.05, a: 0.02, d: 0.9, peak: 0.12, f: 3600, f2: 2100, q: 8, wet: 0.5 })
  }),
  // Fluorescent tube struggling: buzzy ticks and a starter click.
  flicker: play((t) => {
    for (let i = 0; i < 4; i++) {
      const at = t + i * rnd(0.07, 0.16)
      tone({ t: at, f: 120, type: 'sawtooth', d: rnd(0.04, 0.09), peak: 0.05, lp: 1800 })
      noise({ t: at, d: 0.01, peak: 0.05, type: 'highpass', f: 3500 })
    }
  }),
  spark: play((t) => {
    for (let i = 0; i < 10; i++) {
      const at = t + rnd(0, 0.35)
      noise({ t: at, d: rnd(0.005, 0.02), peak: rnd(0.05, 0.14), type: 'highpass', f: rnd(3000, 7000), wet: 0.2 })
    }
    tone({ t, f: 60, type: 'sawtooth', d: 0.25, peak: 0.05, lp: 1500 })
  }),
  // Two-tone lockdown klaxon.
  alarm: play((t) => {
    for (let i = 0; i < 4; i++) tone({ t: t + i * 0.24, f: i % 2 ? 560 : 760, type: 'square', a: 0.01, d: 0.22, peak: 0.07, lp: 2200, wet: 0.35 })
  }),
  // A roller shutter rattling down and slamming shut.
  rollerShutter: play((t) => {
    for (let i = 0; i < 16; i++) {
      const at = t + i * 0.045
      noise({ t: at, d: 0.03, peak: 0.06 + i * 0.004, f: rnd(900, 1600), q: 1.5 })
      tone({ t: at, f: rnd(180, 230), d: 0.03, peak: 0.04 })
    }
    const s = t + 0.75
    tone({ t: s, f: 110, f2: 45, d: 0.35, peak: 0.4 })
    bell(s, 340, 0.08, 0.6, { partials: METAL, wet: 0.4 })
    noise({ t: s, d: 0.2, peak: 0.25, type: 'lowpass', f: 900, wet: 0.3 })
  }),
  // One spoken "syllable" for the dialogue typewriter (pitch = the speaker's voice).
  blip: play((t, pitch = 1, rough = false) => {
    const f = 190 * pitch * rnd(0.88, 1.14)
    tone({ t, f, f2: f * rnd(0.85, 1.1), type: rough ? 'sawtooth' : 'triangle', a: 0.006, d: 0.055, peak: rough ? 0.05 : 0.07, lp: rough ? 900 : 2600 })
    noise({ t, a: 0.004, d: 0.04, peak: 0.012, f: 1800 * pitch, q: 3 })
  }),
  // Soda can: tab crack, fizz, two gulps.
  soda: play((t) => {
    noise({ t, d: 0.02, peak: 0.2, type: 'highpass', f: 2500 })
    noise({ t: t + 0.02, a: 0.01, d: 0.5, peak: 0.1, type: 'highpass', f: 5000, wet: 0.1 })
    for (const k of [0.75, 1.15]) {
      tone({ t: t + k, f: 140, f2: 80, d: 0.12, peak: 0.12 })
      noise({ t: t + k, d: 0.08, peak: 0.04, type: 'lowpass', f: 600 })
    }
    tone({ t: t + 1.5, f: hz(C5 + 7), type: 'triangle', d: 0.25, peak: 0.04, wet: 0.3 })
  }),
  // A cooler / vending thunk.
  thunk: play((t) => {
    tone({ t, f: 120, f2: 60, d: 0.14, peak: 0.25 })
    noise({ t, d: 0.06, peak: 0.08, type: 'lowpass', f: 800 })
  }),
  heartbeat: play((t, k = 1) => {
    for (const [o, p] of [[0, 1], [0.2, 0.7]]) {
      tone({ t: t + o, f: 62, f2: 38, d: 0.16, peak: 0.32 * p * k })
      noise({ t: t + o, d: 0.06, peak: 0.06 * p * k, type: 'lowpass', f: 180, brown: true })
    }
  }),
  // A locked door: handle rattle and a dead thunk.
  locked: play((t) => {
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.09
      noise({ t: at, d: 0.02, peak: 0.12, f: rnd(2500, 3500), q: 2 })
      bell(at, rnd(900, 1100), 0.03, 0.08, { partials: METAL, wet: 0.1 })
    }
    tone({ t: t + 0.3, f: 95, f2: 60, d: 0.12, peak: 0.2 })
  }),
  // Steel exit door, opened by its crash bar: the bar clunks down, the latch snaps
  // free, the seal unsticks with a soft suck, the hinges give a low groan and the
  // cooler vestibule air breathes in.
  doorOpen: play((t) => {
    tone({ t, f: 170, f2: 72, d: 0.09, peak: 0.2 })
    noise({ t, d: 0.03, peak: 0.1, type: 'lowpass', f: 900 })
    noise({ t: t + 0.05, d: 0.016, peak: 0.16, type: 'highpass', f: 3200 })
    bell(t + 0.05, 1180, 0.03, 0.12, { partials: METAL, wet: 0.15 })
    noise({ t: t + 0.09, a: 0.02, d: 0.22, peak: 0.05, type: 'bandpass', f: 620, f2: 260, q: 0.8, brown: true })
    tone({ t: t + 0.14, f: 210, f2: 330, glide: 0.75, type: 'sawtooth', a: 0.16, d: 0.62, peak: 0.016, lp: 820, wet: 0.25 })
    tone({ t: t + 0.18, f: 290, f2: 255, glide: 0.6, type: 'sawtooth', a: 0.12, d: 0.5, peak: 0.009, lp: 1100, wet: 0.2, detune: 14 })
    noise({ t: t + 0.12, a: 0.3, d: 0.9, peak: 0.05, type: 'lowpass', f: 380, f2: 1300, wet: 0.3 })
  }),
  // The closer pulls the door back: an airy swing and a short hinge squeak.
  doorClose: play((t) => {
    noise({ t, a: 0.25, d: 0.5, peak: 0.04, type: 'lowpass', f: 1200, f2: 420, wet: 0.2 })
    tone({ t: t + 0.05, f: 320, f2: 240, glide: 0.4, type: 'sawtooth', a: 0.1, d: 0.35, peak: 0.01, lp: 900, wet: 0.2 })
  }),
  // Steel leaf hitting the stop: a deep body thud, the frame ringing, the latch click.
  doorShut: play((t) => {
    tone({ t, f: 105, f2: 42, d: 0.32, peak: 0.42 })
    noise({ t, d: 0.16, peak: 0.22, type: 'lowpass', f: 700, wet: 0.35, brown: true })
    bell(t, 260, 0.06, 0.55, { partials: METAL, wet: 0.45 })
    noise({ t: t + 0.03, d: 0.014, peak: 0.15, type: 'highpass', f: 3600 })
    bell(t + 0.035, 1450, 0.025, 0.09, { partials: METAL, wet: 0.1 })
    for (let i = 0; i < 3; i++) noise({ t: t + 0.08 + i * 0.05, d: 0.02, peak: 0.03 / (i + 1), f: rnd(2200, 3000), q: 2 })
  }),
  // Chunky arcade-style console button: plastic clack, a spring under it, tiny tick back up.
  buttonPress: play((t) => {
    noise({ t, d: 0.02, peak: 0.16, type: 'bandpass', f: 2400, q: 1.4 })
    tone({ t, f: 420, f2: 160, type: 'triangle', d: 0.07, peak: 0.13 })
    tone({ t: t + 0.01, f: 95, f2: 60, d: 0.06, peak: 0.12 })
    noise({ t: t + 0.11, d: 0.012, peak: 0.05, type: 'highpass', f: 4200 })
  }),
  // Conveyor motor engaging: relay click, a whine spinning up, the belt slack snapping taut.
  beltStart: play((t) => {
    noise({ t, d: 0.012, peak: 0.12, type: 'highpass', f: 3800 })
    tone({ t: t + 0.03, f: 70, f2: 190, glide: 0.6, type: 'sawtooth', a: 0.08, d: 0.7, peak: 0.05, lp: 700 })
    tone({ t: t + 0.03, f: 140, f2: 380, glide: 0.6, type: 'triangle', a: 0.1, d: 0.6, peak: 0.025, lp: 1600 })
    noise({ t: t + 0.2, d: 0.08, peak: 0.07, type: 'lowpass', f: 500, brown: true })
  }),
  beltStop: play((t) => {
    tone({ t, f: 190, f2: 60, glide: 0.45, type: 'sawtooth', a: 0.01, d: 0.5, peak: 0.04, lp: 600 })
    noise({ t: t + 0.4, d: 0.05, peak: 0.08, type: 'lowpass', f: 420, brown: true })
  }),
  // X-ray tube: a rising high hum with soft ticks of the detector, then the image chime.
  xrayScan: play((t) => {
    tone({ t, f: 520, f2: 880, glide: 2.2, type: 'sine', a: 0.3, d: 2.0, peak: 0.03, wet: 0.2 })
    tone({ t, f: 1040, f2: 1760, glide: 2.2, type: 'sine', a: 0.3, d: 2.0, peak: 0.012, wet: 0.2 })
    noise({ t, a: 0.3, d: 2.0, peak: 0.018, type: 'bandpass', f: 3000, q: 3 })
    for (let i = 0; i < 10; i++) noise({ t: t + 0.15 + i * 0.22, d: 0.01, peak: 0.04, type: 'highpass', f: 5000 })
  }),
  // Body scanner: a charge-up, a shimmering sweep down and back up, a soft completion chime.
  bodyScan: play((t) => {
    tone({ t, f: 180, f2: 620, glide: 0.5, type: 'sawtooth', a: 0.05, d: 0.5, peak: 0.03, lp: 1400, wet: 0.2 })
    for (const [s, f0, f1] of [[0.5, 1500, 400], [1.8, 400, 1500]]) {
      noise({ t: t + s, a: 0.1, d: 1.2, peak: 0.05, type: 'bandpass', f: f0, f2: f1, q: 4, wet: 0.3 })
      tone({ t: t + s, f: f0 / 2, f2: f1 / 2, glide: 1.25, type: 'triangle', a: 0.1, d: 1.2, peak: 0.02, wet: 0.3 })
    }
    sparkles(t + 0.5, 10, 2.0, 0.012)
    tone({ t: t + 2.7, f: hz(C5 + 7), type: 'triangle', d: 0.3, peak: 0.04, wet: 0.4 })
  }),
  // A hard-shell case being opened: two latch snaps, the lid creaking over, a zip of fabric.
  bagOpen: play((t) => {
    for (const o of [0, 0.09]) {
      noise({ t: t + o, d: 0.014, peak: 0.14, type: 'highpass', f: 3400 })
      bell(t + o + 0.005, rnd(1500, 1900), 0.025, 0.07, { partials: METAL, wet: 0.1 })
    }
    tone({ t: t + 0.2, f: 260, f2: 420, glide: 0.5, type: 'sawtooth', a: 0.08, d: 0.4, peak: 0.012, lp: 900, wet: 0.15 })
    noise({ t: t + 0.25, a: 0.05, d: 0.4, peak: 0.03, type: 'bandpass', f: 1800, f2: 800, q: 0.9 })
    tone({ t: t + 0.72, f: 120, f2: 70, d: 0.1, peak: 0.12 })
  }),
  // The lid falls shut and the latches click home.
  bagClose: play((t) => {
    tone({ t, f: 130, f2: 60, d: 0.16, peak: 0.2 })
    noise({ t, d: 0.08, peak: 0.1, type: 'lowpass', f: 700 })
    for (const o of [0.14, 0.22]) {
      noise({ t: t + o, d: 0.012, peak: 0.13, type: 'highpass', f: 3600 })
      bell(t + o + 0.004, rnd(1400, 1800), 0.02, 0.06, { partials: METAL, wet: 0.1 })
    }
  }),
  // Automatic sliding glass door: pneumatic whoosh + rail rumble.
  slideDoor: play((t) => {
    noise({ t, a: 0.08, d: 0.7, peak: 0.07, type: 'bandpass', f: 500, f2: 1400, q: 0.8, wet: 0.2 })
    tone({ t, f: 90, f2: 70, glide: 0.8, type: 'sawtooth', a: 0.05, d: 0.7, peak: 0.02, lp: 400 })
    noise({ t: t + 0.7, d: 0.05, peak: 0.1, type: 'lowpass', f: 600, brown: true })
  }),
  // Someone settling onto a padded seat.
  sit: play((t) => {
    tone({ t, f: 110, f2: 62, d: 0.14, peak: 0.1 })
    noise({ t, a: 0.01, d: 0.12, peak: 0.05, type: 'lowpass', f: 500, brown: true })
  }),
  // Airport PA: soft descending two-note chime with hall reverb, then a breath of speaker hiss.
  paChime: play((t) => {
    for (const [o, n] of [[0, 7], [0.45, 3]]) {
      tone({ t: t + o, f: hz(C5 + n), type: 'sine', a: 0.01, d: 1.1, peak: 0.1, wet: 1.2 })
      tone({ t: t + o, f: hz(C5 + n) * 2, type: 'sine', a: 0.01, d: 0.7, peak: 0.03, wet: 1.2 })
    }
    noise({ t, a: 0.05, d: 1.6, peak: 0.012, type: 'highpass', f: 4500, wet: 0.5 })
  }),
  // Hard-shell case set down on a rubber belt.
  bagDrop: play((t) => {
    tone({ t, f: 140, f2: 70, d: 0.12, peak: 0.25 })
    noise({ t, d: 0.07, peak: 0.12, type: 'lowpass', f: 900 })
    noise({ t: t + 0.05, d: 0.03, peak: 0.04, f: 2600, q: 2 })
  }),
  // Guard's whistle: two sharp trilled blasts.
  whistle: play((t) => {
    for (const o of [0, 0.34]) {
      tone({ t: t + o, f: 2850, f2: 3100, glide: 0.05, type: 'sine', a: 0.01, d: 0.26, peak: 0.07, wet: 0.35 })
      tone({ t: t + o, f: 2850 * 1.5, type: 'sine', a: 0.01, d: 0.22, peak: 0.02, wet: 0.35 })
      for (let i = 0; i < 7; i++) tone({ t: t + o + i * 0.035, f: 3300, type: 'sine', d: 0.02, peak: 0.012 })
    }
    noise({ t, d: 0.6, peak: 0.02, type: 'highpass', f: 5500 })
  }),
  // Rubber stamp thumping a ticket: thud + paper snap.
  stamp: play((t) => {
    tone({ t, f: 140, f2: 55, d: 0.12, peak: 0.22 })
    noise({ t, d: 0.05, peak: 0.12, type: 'lowpass', f: 900 })
    noise({ t: t + 0.04, d: 0.03, peak: 0.06, type: 'highpass', f: 3000 })
  }),
  // Fine issued: handheld scanner buzz, a descending cash-register sting.
  fine: play((t) => {
    tone({ t, f: 220, type: 'square', d: 0.14, peak: 0.06, lp: 900 })
    tone({ t: t + 0.16, f: 165, type: 'square', d: 0.14, peak: 0.06, lp: 800 })
    tone({ t: t + 0.34, f: 110, f2: 80, type: 'sawtooth', d: 0.35, peak: 0.07, lp: 700 })
    bell(t + 0.5, 1320, 0.02, 0.35, { partials: METAL, wet: 0.3 })
  }),
  // Handheld wand: a short rising chirp, then a confirmation pair.
  wand: play((t) => {
    tone({ t, f: 600, f2: 1500, glide: 0.25, type: 'triangle', d: 0.3, peak: 0.04, wet: 0.2 })
    tone({ t: t + 0.32, f: 1760, type: 'triangle', d: 0.08, peak: 0.05 })
  }),
  // Machine powering up / down (X-ray tube, belt electronics).
  powerUp: play((t) => {
    tone({ t, f: 90, f2: 440, glide: 0.7, type: 'sawtooth', a: 0.05, d: 0.8, peak: 0.04, lp: 1200, wet: 0.2 })
    tone({ t: t + 0.65, f: hz(C5 + 12), type: 'sine', d: 0.2, peak: 0.05, wet: 0.3 })
  }),
  powerDown: play((t) => {
    tone({ t, f: 440, f2: 70, glide: 0.6, type: 'sawtooth', a: 0.01, d: 0.7, peak: 0.04, lp: 1000, wet: 0.2 })
  }),
  approve: play((t) => {
    tone({ t, f: hz(C5 + 7), type: 'triangle', d: 0.18, peak: 0.07, wet: 0.3 })
    tone({ t: t + 0.1, f: hz(C5 + 12), type: 'triangle', d: 0.35, peak: 0.07, wet: 0.35 })
    sparkles(t + 0.15, 4, 0.2, 0.025)
  }),
  deny: play((t) => {
    tone({ t, f: 180, type: 'square', d: 0.18, peak: 0.07, lp: 900 })
    tone({ t: t + 0.2, f: 140, type: 'square', d: 0.3, peak: 0.07, lp: 800 })
  }),
  // Creepy breathy whisper (anomalies).
  whisper: play((t) => {
    for (let i = 0; i < 5; i++) {
      const at = t + i * rnd(0.12, 0.2)
      noise({ t: at, a: 0.04, d: rnd(0.1, 0.2), peak: 0.05, f: rnd(1200, 3200), f2: rnd(800, 2400), q: 5, wet: 0.8, pan: rnd(-0.8, 0.8) })
    }
  }),
  // Contained anomaly: a reversed-feeling suck in and a dark pop.
  dissolve: play((t) => {
    noise({ t, a: 0.6, d: 0.1, peak: 0.16, f: 300, f2: 4000, q: 1.2, wet: 0.6 })
    tone({ t: t + 0.65, f: 90, f2: 40, d: 0.4, peak: 0.3 })
    sparkles(t + 0.65, 6, 0.3, 0.025, C5)
  }),
  // Shift start: low brass swell and a bell.
  shiftStart: play((t) => {
    for (const n of [-24, -12, -5, 0]) for (const det of [-5, 5]) tone({ t, f: hz(C5 + n), type: 'sawtooth', detune: det, lp: 900, a: 0.25, d: 1.3, peak: 0.025, wet: 0.5 })
    bell(t + 0.2, hz(C5 + 12), 0.05, 1.6, { wet: 0.7 })
  }),
  shiftComplete: play((t) => {
    const steps = [0, 2, 4, 5, 7]
    steps.forEach((step, i) => tone({ t: t + i * 0.1, f: pentaNote(C5 + 12, step), type: 'triangle', a: 0.004, d: 0.32, peak: 0.08, wet: 0.35 }))
    const c = t + 0.55
    for (const n of [0, 4, 7, 12, 16]) tone({ t: c, f: hz(C5 + n), type: 'triangle', a: 0.02, d: 1.4, peak: 0.045, wet: 0.5 })
    sparkles(c, 12, 0.8, 0.03)
  }),
  // --- Case classes (src/shift/anomalies.js, passengers.js) ---
  // The hollow walking: empty cloth slapping against itself.
  clothFlap: play((t, vol = 1) => {
    noise({ t, a: 0.01, d: 0.09, peak: 0.07 * vol, type: 'lowpass', f: 900, q: 0.6 })
    noise({ t: t + 0.05, a: 0.01, d: 0.07, peak: 0.04 * vol, f: 2200, q: 1.2 })
  }),
  // The stretched unfolding: a slow run of dry joint cracks.
  jointCrack: play((t, vol = 1) => {
    let at = t
    for (let i = 0; i < 5; i++) {
      at += rnd(0.05, 0.16)
      noise({ t: at, a: 0.001, d: 0.02, peak: 0.12 * vol, type: 'highpass', f: rnd(1800, 3600), q: 3, pan: rnd(-0.4, 0.4) })
      tone({ t: at, f: rnd(420, 700), f2: 200, d: 0.03, peak: 0.05 * vol, type: 'square', lp: 2400 })
    }
    tone({ t: t + 0.1, f: 90, f2: 70, a: 0.2, d: 0.6, peak: 0.05 * vol, type: 'sawtooth', lp: 300, wet: 0.4 })
  }),
  // The mimic's face slipping: a wet double-click and a breath of two voices.
  mimicSlip: play((t, vol = 1) => {
    for (const o of [0, 0.045]) noise({ t: t + o, a: 0.001, d: 0.03, peak: 0.1 * vol, f: 1400, f2: 500, q: 4 })
    for (const det of [-30, 30]) tone({ t: t + 0.02, f: 310, f2: 240, detune: det, type: 'sawtooth', a: 0.02, d: 0.16, peak: 0.02 * vol, lp: 1500, wet: 0.5 })
  }),
  // A nervous swallow.
  gulp: play((t, pitch = 1, vol = 1) => {
    tone({ t, f: 180 * pitch, f2: 110 * pitch, d: 0.07, peak: 0.07 * vol, lp: 700 })
    tone({ t: t + 0.09, f: 120 * pitch, f2: 240 * pitch, glide: 0.08, d: 0.09, peak: 0.06 * vol, lp: 800 })
  }),
  // The case card: a file dropping on the desk, then a major (solved) or minor (missed) chord.
  caseReveal: play((t, good = true) => {
    noise({ t, a: 0.002, d: 0.07, peak: 0.12, type: 'lowpass', f: 1200 })
    tone({ t, f: 110, f2: 70, d: 0.1, peak: 0.2 })
    for (const n of good ? [0, 4, 7, 12] : [0, 3, 6]) tone({ t: t + 0.12, f: hz(C5 - 12 + n), type: 'triangle', a: 0.01, d: good ? 0.9 : 1.3, peak: 0.04, wet: 0.5 })
  }),
  // --- Lockdown (src/shift/lockdown.js) ---
  // The standing alarm between sirens: two low horn notes.
  klaxon: play((t) => {
    for (const [o, f] of [[0, 196], [0.5, 156]]) for (const det of [-6, 6]) tone({ t: t + o, f, detune: det, type: 'sawtooth', a: 0.03, d: 0.42, peak: 0.035, lp: 1100, wet: 0.5 })
  }),
  // Something throwing itself at a shut door.
  doorBang: play((t, vol = 1) => {
    tone({ t, f: 88, f2: 36, d: 0.3, peak: 0.5 * vol })
    noise({ t, a: 0.001, d: 0.16, peak: 0.2 * vol, type: 'lowpass', f: 700, brown: true })
    noise({ t: t + 0.02, a: 0.001, d: 0.08, peak: 0.1 * vol, f: 2600, q: 1.4, wet: 0.3 })
  }),
  // The door gives: metal tearing and a slam.
  doorForced: play((t, vol = 1) => {
    noise({ t, a: 0.02, d: 0.5, peak: 0.16 * vol, f: 900, f2: 3800, q: 2.2, wet: 0.4 })
    tone({ t, f: 300, f2: 1400, glide: 0.4, type: 'sawtooth', a: 0.02, d: 0.45, peak: 0.05 * vol, lp: 2600 })
    tone({ t: t + 0.45, f: 70, f2: 30, d: 0.5, peak: 0.6 * vol })
    noise({ t: t + 0.45, d: 0.25, peak: 0.24 * vol, type: 'lowpass', f: 900, brown: true })
  }),
  // It has seen you.
  hunterScreech: play((t, vol = 1) => {
    for (const [f, det] of [[640, -20], [960, 20], [1280, 0]]) tone({ t, f, f2: f * 0.5, glide: 0.7, detune: det, type: 'sawtooth', a: 0.04, d: 0.8, peak: 0.035 * vol, lp: 3600, wet: 0.6 })
    noise({ t, a: 0.05, d: 0.7, peak: 0.1 * vol, f: 2200, f2: 700, q: 1.6, wet: 0.5 })
  }),
  // A steel locker door (shut behind you, or easing open).
  lockerDoor: play((t, shut = true) => {
    noise({ t, a: 0.01, d: 0.12, peak: 0.07, f: 1800, f2: 900, q: 3 })
    tone({ t: t + (shut ? 0.08 : 0.2), f: shut ? 190 : 140, f2: 80, d: 0.16, peak: shut ? 0.3 : 0.12 })
    for (let i = 0; i < 3; i++) noise({ t: t + 0.12 + i * 0.05, a: 0.001, d: 0.03, peak: 0.04, type: 'highpass', f: 3200, q: 3 })
  }),
  // A breaker lever going over: a heavy clunk and the hum coming back.
  breaker: play((t) => {
    tone({ t, f: 140, f2: 60, d: 0.2, peak: 0.5 })
    noise({ t, a: 0.001, d: 0.06, peak: 0.2, type: 'highpass', f: 2000, q: 2 })
    tone({ t: t + 0.1, f: 100, type: 'sawtooth', a: 0.3, d: 0.9, peak: 0.03, lp: 500 })
    for (let i = 0; i < 4; i++) noise({ t: t + 0.08 + i * 0.06, a: 0.001, d: 0.03, peak: 0.08, type: 'highpass', f: rnd(3000, 6000), q: 3 })
  }),
  // The PA chime that draws them: three bright notes down a long room.
  paLure: play((t) => {
    for (const [o, n] of [[0, 12], [0.28, 7], [0.56, 4]]) bell(t + o, hz(C5 + n), 0.05, 1.2, { wet: 0.8 })
  }),
  allClear: play((t) => {
    for (const [o, n] of [[0, 0], [0.16, 4], [0.32, 7], [0.5, 12]]) tone({ t: t + o, f: hz(C5 + n), type: 'triangle', a: 0.01, d: 0.7, peak: 0.06, wet: 0.5 })
  }),
  // --- Endless mode (src/shift/endless.js) ---
  // Thunder: close = a crack then the roll; far = just the roll.
  thunder: play((t, vol = 1, close = false) => {
    if (close) noise({ t, a: 0.002, d: 0.25, peak: 0.5 * vol, type: 'highpass', f: 1800, q: 0.6, wet: 0.3 })
    noise({ t: t + (close ? 0.08 : 0), a: 0.08, d: 3.2, peak: 0.36 * vol, type: 'lowpass', f: 420, f2: 60, q: 0.5, brown: true, wet: 0.6 })
    for (let i = 0; i < 4; i++) tone({ t: t + 0.2 + i * rnd(0.3, 0.6), f: rnd(46, 70), f2: 30, d: 0.7, peak: 0.25 * vol, wet: 0.5 })
  }),
  // A couple of seconds of rain on glass and tarmac (called on a loop while it storms).
  rain: play((t, vol = 1) => {
    noise({ t, a: 0.6, d: 2.2, peak: 0.05 * vol, type: 'highpass', f: 3200, q: 0.4, wet: 0.2 })
    noise({ t, a: 0.6, d: 2.2, peak: 0.035 * vol, f: 900, q: 0.5, wet: 0.2 })
  }),
  // Knuckles on a door, three times.
  knock3: play((t, vol = 1) => {
    for (const o of [0, 0.26, 0.52]) {
      tone({ t: t + o, f: 150, f2: 82, d: 0.11, peak: 0.42 * vol })
      noise({ t: t + o, a: 0.001, d: 0.05, peak: 0.16 * vol, type: 'lowpass', f: 900, q: 0.9, wet: 0.25 })
    }
  }),
  // A door that should not exist, opening.
  wrongDoor: play((t) => {
    tone({ t, f: 300, f2: 90, glide: 1.1, type: 'sawtooth', a: 0.05, d: 1.1, peak: 0.06, lp: 900, wet: 0.6 })
    noise({ t, a: 0.3, d: 1.4, peak: 0.12, type: 'lowpass', f: 300, f2: 60, brown: true, wet: 0.6 })
    for (const [n, det] of [[-24, -20], [-23, 15], [-18, 0]]) tone({ t: t + 0.2, f: hz(C5 + n), detune: det, type: 'sawtooth', a: 0.4, d: 1.4, peak: 0.04, lp: 1200, wet: 0.7 })
  }),
  // The second hand going the wrong way.
  tockBack: play((t, vol = 1) => {
    tone({ t, f: 520, f2: 880, glide: 0.05, d: 0.05, peak: 0.05 * vol })
    noise({ t: t + 0.04, a: 0.03, d: 0.005, peak: 0.05 * vol, type: 'highpass', f: 3000, q: 2 })
  }),
  // A pencil on a clipboard.
  scribble: play((t, vol = 1) => {
    for (let i = 0; i < 5; i++) noise({ t: t + i * 0.07, a: 0.01, d: 0.05, peak: 0.04 * vol, f: rnd(2600, 4200), q: 2.5 })
  }),
  // On to the next shift without going home.
  nextShift: play((t) => {
    for (const [o, n] of [[0, -5], [0.12, 2], [0.24, 7], [0.4, 14]]) tone({ t: t + o, f: hz(C5 + n), type: 'triangle', a: 0.01, d: 0.5, peak: 0.07, wet: 0.5 })
    noise({ t, a: 0.2, d: 0.6, peak: 0.06, type: 'highpass', f: 1500, f2: 6000, q: 0.6, wet: 0.4 })
  }),
  // --- The man who remembers (src/shift/killer.js) ---
  // His three notes: low, unhurried, a half-step that does not resolve.
  killerMotif: play((t, vol = 1) => {
    for (const [o, n, d] of [[0, -21, 1.6], [0.55, -22, 1.6], [1.25, -17, 2.4]]) {
      bell(t + o, hz(C5 + n), 0.11 * vol, d, { wet: 0.75 })
      tone({ t: t + o, f: hz(C5 + n - 12), a: 0.02, d: d * 0.8, peak: 0.07 * vol, wet: 0.6 })
    }
  }),
  // A ring tapped on the counter: tick, tick... tick.
  ringTap: play((t, vol = 1) => {
    for (const o of [0, 0.19, 0.5]) {
      bell(t + o, 2600, 0.03 * vol, 0.12, { partials: METAL, wet: 0.25 })
      noise({ t: t + o, a: 0.001, d: 0.02, peak: 0.05 * vol, type: 'highpass', f: 3800, q: 2 })
    }
  }),
  // The desk phone: two bursts of an old bell.
  phoneRing: play((t, vol = 1) => {
    for (const o of [0, 0.5]) {
      for (let i = 0; i < 9; i++) bell(t + o + i * 0.04, i % 2 ? 1180 : 1420, 0.03 * vol, 0.09, { partials: METAL, wet: 0.2 })
    }
  }),
  phonePick: play((t) => {
    noise({ t, a: 0.001, d: 0.04, peak: 0.12, type: 'highpass', f: 2600, q: 2 })
    tone({ t: t + 0.05, f: 170, d: 0.07, peak: 0.12 })
    noise({ t: t + 0.12, a: 0.3, d: 1.6, peak: 0.02, f: 1600, q: 0.5 }) // the open line
  }),
  phoneDead: play((t) => {
    noise({ t, a: 0.001, d: 0.04, peak: 0.1, type: 'highpass', f: 2600, q: 2 })
    for (let i = 0; i < 3; i++) tone({ t: t + 0.12 + i * 0.38, f: 425, d: 0.24, a: 0.01, peak: 0.035 })
  }),
  // Paper unfolding.
  paper: play((t) => {
    for (let i = 0; i < 4; i++) noise({ t: t + i * rnd(0.05, 0.1), a: 0.004, d: rnd(0.04, 0.09), peak: rnd(0.03, 0.06), type: 'highpass', f: rnd(2600, 5200), q: 1.4 })
  }),
  // A quiet laugh that goes on a beat too long.
  lowLaugh: play((t, vol = 1) => {
    for (let i = 0; i < 5; i++) {
      const at = t + i * 0.2
      tone({ t: at, f: 150 - i * 6, f2: 120 - i * 5, glide: 0.12, type: 'sawtooth', a: 0.015, d: 0.13, peak: 0.06 * vol, lp: 700, wet: 0.35 })
      noise({ t: at, a: 0.01, d: 0.1, peak: 0.02 * vol, f: 900, q: 1.5, wet: 0.3 })
    }
  }),
  // --- The emergency landing (src/shift/landing.js) ---
  // The tannoy before bad news: three falling notes and a burst of garbled speech.
  paEmergency: play((t) => {
    for (const [o, n] of [[0, 12], [0.3, 9], [0.6, 5]]) bell(t + o, hz(C5 + n), 0.06, 1.1, { wet: 0.8 })
    for (let i = 0; i < 9; i++) tone({ t: t + 1.1 + i * rnd(0.09, 0.14), f: rnd(260, 520), type: 'square', a: 0.01, d: 0.08, peak: 0.018, lp: 1500, wet: 0.7 })
  }),
  // A jet coming in far too low: vol 0..1 as it nears, a whine over a roar.
  jetLow: play((t, vol = 1) => {
    noise({ t, a: 0.5, d: 1.6, peak: 0.16 * vol, type: 'lowpass', f: 260 + vol * 900, q: 0.6, brown: true, wet: 0.3 })
    tone({ t, f: 520 + vol * 500, f2: 480 + vol * 420, glide: 1.8, type: 'sawtooth', a: 0.4, d: 1.5, peak: 0.02 * vol, lp: 2600, wet: 0.4 })
    noise({ t, a: 0.4, d: 1.4, peak: 0.05 * vol, f: 2800, q: 0.7, wet: 0.3 })
  }),
  // Straight over the roof.
  flyover: play((t) => {
    noise({ t, a: 0.25, d: 2.6, peak: 0.5, type: 'lowpass', f: 1800, f2: 120, q: 0.6, brown: true, wet: 0.35 })
    tone({ t, f: 1400, f2: 420, glide: 1.8, type: 'sawtooth', a: 0.1, d: 2.0, peak: 0.05, lp: 3200, wet: 0.4 })
    tone({ t, f: 60, f2: 34, d: 2.4, peak: 0.5 })
    for (let i = 0; i < 6; i++) noise({ t: t + 0.3 + i * rnd(0.1, 0.25), a: 0.002, d: 0.08, peak: 0.06, type: 'highpass', f: rnd(2000, 5000), q: 2 }) // ceiling tiles rattling
  }),
  // It came down: the hit, the fireball, things landing for a long time afterwards.
  crashBoom: play((t) => {
    tone({ t, f: 90, f2: 24, glide: 1.6, d: 2.2, peak: 0.9 })
    noise({ t, a: 0.005, d: 2.4, peak: 0.5, type: 'lowpass', f: 900, f2: 70, q: 0.5, brown: true, wet: 0.5 })
    noise({ t: t + 0.05, a: 0.01, d: 0.9, peak: 0.25, f: 2400, f2: 500, q: 0.7, wet: 0.5 })
    for (let i = 0; i < 9; i++) {
      const at = t + 0.5 + i * rnd(0.12, 0.3)
      tone({ t: at, f: rnd(70, 160), f2: 40, d: 0.25, peak: 0.12, wet: 0.5 })
      noise({ t: at, a: 0.002, d: 0.12, peak: 0.07, type: 'highpass', f: rnd(1500, 4000), q: 1.5, wet: 0.5 })
    }
  }),
  // Something burning lands close by.
  debrisFall: play((t, vol = 1) => {
    noise({ t, a: 0.2, d: 0.3, peak: 0.08 * vol, f: 1600, f2: 400, q: 1 }) // the whistle down
    tone({ t: t + 0.42, f: 110, f2: 40, d: 0.5, peak: 0.6 * vol })
    noise({ t: t + 0.42, a: 0.003, d: 0.5, peak: 0.3 * vol, type: 'lowpass', f: 1400, f2: 200, q: 0.7, wet: 0.3 })
    for (let i = 0; i < 5; i++) bell(t + 0.5 + i * rnd(0.05, 0.14), rnd(900, 2400), 0.03 * vol, 0.3, { partials: METAL, wet: 0.4 })
  }),
  // Fire: a few seconds of crackle and a low roar (heat 0..1, vol by distance).
  fireCrackle: play((t, heat = 1, vol = 1) => {
    noise({ t, a: 0.3, d: 1.4, peak: 0.06 * vol * (0.4 + heat), type: 'lowpass', f: 420, q: 0.6, brown: true })
    const n = 5 + Math.floor(heat * 8)
    for (let i = 0; i < n; i++) noise({ t: t + rnd(0, 1.5), a: 0.001, d: rnd(0.015, 0.05), peak: rnd(0.03, 0.09) * vol, type: 'highpass', f: rnd(1800, 5200), q: 2.5, pan: rnd(-0.5, 0.5) })
  }),
  // The extinguisher: a hard hiss that tails off.
  extinguisher: play((t) => {
    noise({ t, a: 0.02, d: 1.1, peak: 0.22, type: 'highpass', f: 2200, f2: 3600, q: 0.6 })
    noise({ t, a: 0.02, d: 0.9, peak: 0.1, f: 900, q: 0.8 })
    tone({ t, f: 180, f2: 120, d: 0.2, peak: 0.12 })
  }),
  // A fire going out: steam.
  fireOut: play((t) => {
    noise({ t, a: 0.05, d: 1.6, peak: 0.14, type: 'highpass', f: 3000, f2: 1200, q: 0.5, wet: 0.4 })
    tone({ t, f: 140, f2: 60, d: 0.4, peak: 0.1 })
  }),
  // Sprinkler heads opening over the hall.
  sprinkler: play((t) => {
    for (let i = 0; i < 3; i++) tone({ t: t + i * 0.12, f: 900 - i * 120, d: 0.06, peak: 0.08, type: 'square', lp: 2400 })
    noise({ t: t + 0.3, a: 0.4, d: 4.5, peak: 0.12, type: 'highpass', f: 2600, q: 0.4, wet: 0.5 })
  }),
  // An ambulance or fire engine somewhere outside (vol by distance).
  siren: play((t, vol = 1) => {
    for (let i = 0; i < 4; i++) {
      tone({ t: t + i * 0.9, f: 660, f2: 940, glide: 0.45, type: 'triangle', a: 0.05, d: 0.42, peak: 0.028 * vol, lp: 2200, wet: 0.85 })
      tone({ t: t + i * 0.9 + 0.45, f: 940, f2: 660, glide: 0.45, type: 'triangle', a: 0.05, d: 0.42, peak: 0.028 * vol, lp: 2200, wet: 0.85 })
    }
  }),
  // Sent to the medic: a soft two-note confirm.
  medic: play((t) => {
    for (const [o, n] of [[0, 4], [0.12, 9]]) tone({ t: t + o, f: hz(C5 + n), type: 'triangle', a: 0.01, d: 0.35, peak: 0.06, wet: 0.4 })
  }),
  // --- Hauntings (src/shift/ghosts.js) ---
  // Something arrives: the air drops out of the room.
  ghostAppear: play((t, vol = 1) => {
    noise({ t, a: 0.6, d: 1.6, peak: 0.07 * vol, type: 'lowpass', f: 900, f2: 160, q: 0.7, wet: 0.8, brown: true })
    for (const [n, det] of [[-17, -14], [-10, 9], [-5, 0]]) tone({ t: t + 0.1, f: hz(C5 + n), detune: det, a: 0.7, d: 1.8, peak: 0.022 * vol, wet: 0.9 })
    tone({ t: t + 0.5, f: 2900, f2: 2500, glide: 1.4, a: 0.3, d: 1.4, peak: 0.006 * vol, wet: 0.9 })
  }),
  // A hollow, breathy voice with no words in it.
  ghostMoan: play((t, vol = 1) => {
    const f = rnd(190, 250)
    for (const [k, det] of [[1, -18], [1.5, 12], [2.02, 0]]) tone({ t, f: f * k, f2: f * k * rnd(0.82, 0.9), glide: 1.6, detune: det, a: 0.5, d: 1.5, peak: 0.02 * vol, lp: 1400, wet: 0.9, pan: rnd(-0.6, 0.6) })
    noise({ t, a: 0.5, d: 1.4, peak: 0.03 * vol, f: 700, f2: 420, q: 2.4, wet: 0.9 })
  }),
  // It went through you.
  ghostScream: play((t) => {
    for (const [f, det] of [[520, -25], [784, 25], [1046, 0], [1568, 10]]) tone({ t, f, f2: f * 1.6, glide: 0.5, detune: det, type: 'sawtooth', a: 0.02, d: 0.9, peak: 0.04, lp: 4200, wet: 0.7 })
    noise({ t, a: 0.02, d: 1.0, peak: 0.16, f: 1800, f2: 5200, q: 1.2, wet: 0.6 })
    tone({ t, f: 70, f2: 38, d: 0.9, peak: 0.5 })
  }),
  // Crying, somewhere else in the building: three or four short broken sobs.
  sob: play((t, vol = 1) => {
    let at = t
    const n = 3 + Math.floor(Math.random() * 2)
    for (let i = 0; i < n; i++) {
      const f = rnd(430, 520) * (1 - i * 0.05)
      tone({ t: at, f, f2: f * 0.78, glide: 0.22, type: 'triangle', a: 0.03, d: 0.24, peak: 0.05 * vol, lp: 1800, wet: 0.85 })
      noise({ t: at, a: 0.02, d: 0.2, peak: 0.02 * vol, f: 1500, q: 2, wet: 0.85 })
      at += rnd(0.26, 0.4)
    }
    noise({ t: at + 0.1, a: 0.2, d: 0.5, peak: 0.018 * vol, f: 900, q: 1.2, wet: 0.9 }) // the breath in
  }),
  // The crucifix: a struck bell, a rising chord and a rush of air.
  banish: play((t) => {
    bell(t, hz(C5 + 7), 0.12, 2.2, { wet: 0.7 })
    bell(t + 0.04, hz(C5 + 14), 0.07, 1.8, { wet: 0.7 })
    for (const [o, n] of [[0, 0], [0.05, 7], [0.1, 12], [0.16, 16], [0.22, 19]]) tone({ t: t + o, f: hz(C5 + n), type: 'triangle', a: 0.06, d: 1.3, peak: 0.035, wet: 0.8 })
    noise({ t, a: 0.02, d: 0.7, peak: 0.12, type: 'highpass', f: 1800, f2: 7000, q: 0.8, wet: 0.5 })
    tone({ t, f: 110, f2: 55, d: 0.5, peak: 0.3 })
    sparkles(t + 0.15, 9, 0.9, 0.03)
  }),
  // Held up at nothing: the bell alone, small.
  banishMiss: play((t) => {
    bell(t, hz(C5 + 7), 0.05, 1.0, { wet: 0.6 })
    noise({ t, a: 0.02, d: 0.25, peak: 0.03, type: 'highpass', f: 3000, q: 1 })
  }),
  // It is ready again.
  crossReady: play((t) => {
    bell(t, hz(C5 + 19), 0.03, 0.7, { wet: 0.6 })
  }),
  // A room's lights going out: relay clack, tubes ringing down.
  lightsOut: play((t, vol = 1) => {
    tone({ t, f: 120, f2: 50, d: 0.14, peak: 0.4 * vol })
    noise({ t, a: 0.001, d: 0.05, peak: 0.14 * vol, type: 'highpass', f: 2600, q: 2 })
    tone({ t: t + 0.05, f: 100, f2: 40, glide: 1.1, type: 'sawtooth', a: 0.02, d: 1.1, peak: 0.05 * vol, lp: 600, wet: 0.4 })
    for (let i = 0; i < 3; i++) bell(t + 0.1 + i * 0.13, rnd(1900, 3200), 0.012 * vol, 0.4, { partials: METAL, wet: 0.6 })
  }),
  // Working the breaker back on: arcing while you hold it.
  breakerArc: play((t) => {
    for (let i = 0; i < 5; i++) noise({ t: t + i * rnd(0.03, 0.07), a: 0.001, d: 0.04, peak: 0.07, type: 'highpass', f: rnd(2500, 6500), q: 3 })
    tone({ t, f: 100, type: 'sawtooth', a: 0.02, d: 0.3, peak: 0.03, lp: 420 })
  }),
  // A taser dart through something that is not there.
  passThrough: play((t) => {
    noise({ t, a: 0.01, d: 0.35, peak: 0.08, f: 2400, f2: 600, q: 2, wet: 0.7 })
    tone({ t, f: 880, f2: 220, glide: 0.4, a: 0.01, d: 0.4, peak: 0.04, wet: 0.8 })
  }),
  // --- Coworkers (src/shift/coworkers.js) ---
  // A slurp of bad coffee.
  sip: play((t, vol = 1) => {
    noise({ t, a: 0.08, d: 0.3, peak: 0.07 * vol, f: 2600, f2: 4200, q: 3 })
    noise({ t: t + 0.42, a: 0.05, d: 0.3, peak: 0.03 * vol, f: 900, f2: 500, q: 0.9 })
  }),
  // A bite of a stale donut, with chewing.
  munch: play((t, vol = 1) => {
    for (const [o, p] of [[0, 1], [0.24, 0.6], [0.44, 0.6], [0.64, 0.5]]) {
      noise({ t: t + o, a: 0.004, d: 0.07, peak: 0.09 * p * vol, type: 'lowpass', f: 1100, q: 0.8 })
      noise({ t: t + o, a: 0.002, d: 0.03, peak: 0.04 * p * vol, type: 'highpass', f: 3000, q: 2 })
    }
  }),
  trustUp: play((t) => {
    for (const [o, n] of [[0, 0], [0.1, 7]]) tone({ t: t + o, f: hz(C5 + n), type: 'triangle', a: 0.004, d: 0.28, peak: 0.06, wet: 0.3 })
  }),
  trustDown: play((t) => {
    for (const [o, n] of [[0, 3], [0.14, -2]]) tone({ t: t + o, f: hz(C5 - 12 + n), type: 'triangle', a: 0.004, d: 0.34, peak: 0.07, wet: 0.3 })
  }),
  // --- Security cameras (src/shift/cameras.js) ---
  // The monitor wall waking up: a degauss thump and a rising whine.
  camOn: play((t) => {
    tone({ t, f: 60, f2: 38, d: 0.3, peak: 0.3 })
    tone({ t: t + 0.02, f: 2400, f2: 15000, glide: 0.5, a: 0.02, d: 0.6, peak: 0.012 })
    noise({ t, a: 0.01, d: 0.35, peak: 0.08, f: 3000, f2: 700, q: 1 })
  }),
  // Switching feed: a relay click and a burst of snow.
  camSwitch: play((t) => {
    noise({ t, a: 0.001, d: 0.025, peak: 0.16, type: 'highpass', f: 2200, q: 2 })
    noise({ t: t + 0.02, a: 0.01, d: 0.16, peak: 0.06, f: 4200, q: 0.7 })
    tone({ t, f: 140, f2: 90, d: 0.06, peak: 0.12 })
  }),
  // Interference: something that is not a person is close to the lens. k = 0..1.
  camStatic: play((t, k = 0.5) => {
    noise({ t, a: 0.02, d: 0.3 + k * 0.3, peak: 0.05 + k * 0.08, f: 5200, f2: 1800, q: 0.6 })
    for (let i = 0; i < 3; i++) tone({ t: t + rnd(0, 0.3), f: rnd(600, 2400), type: 'square', a: 0.001, d: 0.03, peak: 0.02 * k, lp: 3000 })
  }),
  // Thermal imaging on / off.
  camThermal: play((t, on = true) => {
    tone({ t, f: on ? 300 : 900, f2: on ? 900 : 300, glide: 0.2, type: 'triangle', a: 0.01, d: 0.25, peak: 0.06, wet: 0.2 })
    noise({ t: t + 0.05, a: 0.05, d: 0.25, peak: 0.03, f: 6000, q: 2 })
  }),
  // Rewind: tape running backwards, fast.
  camRewind: play((t) => {
    for (const det of [-14, 14]) tone({ t, f: 240, f2: 1500, glide: 0.5, detune: det, type: 'sawtooth', a: 0.03, d: 1.3, peak: 0.02, lp: 2600 })
    for (let i = 0; i < 14; i++) noise({ t: t + i * 0.09, a: 0.001, d: 0.03, peak: 0.05, type: 'highpass', f: 3600, q: 3 })
  }),
  // --- Screening room (src/shift/screening.js) ---
  // Lie detector: the paper motor starts and the pens settle on the chart.
  polyStart: play((t) => {
    tone({ t, f: 48, f2: 92, glide: 0.5, type: 'sawtooth', a: 0.1, d: 1.2, peak: 0.04, lp: 400 })
    for (let i = 0; i < 7; i++) noise({ t: t + 0.3 + i * 0.12, a: 0.002, d: 0.05, peak: 0.035, type: 'highpass', f: 5200, q: 4, pan: rnd(-0.3, 0.3) })
    tone({ t: t + 1.1, f: hz(C5 + 7), type: 'triangle', d: 0.1, peak: 0.05 })
  }),
  // A pen scratching hard across the chart (a response).
  polyPen: play((t, k = 1) => {
    noise({ t, a: 0.01, d: 0.22, peak: 0.06 * k, type: 'highpass', f: 4200, f2: 6500, q: 3 })
    noise({ t: t + 0.05, a: 0.01, d: 0.12, peak: 0.03 * k, f: 2400, q: 6 })
  }),
  // Brain scanner: the halo spins up as it comes down.
  brainSpin: play((t) => {
    for (const det of [-10, 10]) tone({ t, f: 90, f2: 520, glide: 1.5, detune: det, type: 'sawtooth', a: 0.2, d: 1.9, peak: 0.022, lp: 1800, wet: 0.3 })
    noise({ t, a: 0.6, d: 1.3, peak: 0.04, f: 800, f2: 5200, q: 2, wet: 0.3 })
    for (let i = 0; i < 5; i++) tone({ t: t + 0.5 + i * 0.26, f: hz(C5 + 12 + i * 2), type: 'triangle', a: 0.003, d: 0.08, peak: 0.03 })
  }),
  // One slice: a clean capture, or a smeared one.
  sliceHit: play((t) => {
    tone({ t, f: hz(C5 + 12), type: 'square', a: 0.002, d: 0.06, peak: 0.04, lp: 3200 })
    tone({ t: t + 0.05, f: hz(C5 + 19), type: 'triangle', a: 0.003, d: 0.2, peak: 0.06, wet: 0.25 })
  }),
  sliceMiss: play((t) => {
    noise({ t, a: 0.004, d: 0.22, peak: 0.1, f: 1300, f2: 400, q: 1.2 })
    tone({ t, f: 150, f2: 110, type: 'square', d: 0.16, peak: 0.05, lp: 900 })
  }),
  // Desk intercom: a mic click, a two-tone chime and a breath of line noise.
  intercomCall: play((t) => {
    noise({ t, a: 0.001, d: 0.03, peak: 0.1, type: 'highpass', f: 2600, q: 1 })
    bell(t + 0.06, hz(C5 + 4), 0.06, 0.7, { wet: 0.4 })
    bell(t + 0.3, hz(C5), 0.06, 0.9, { wet: 0.4 })
    noise({ t: t + 0.05, a: 0.1, d: 1.1, peak: 0.02, f: 1800, q: 0.6, wet: 0.2 })
  }),
  // Sliding steel door: air release, a motor run and the stop. vol 0..1 by distance.
  secDoor: play((t, open = true, vol = 1) => {
    noise({ t, a: 0.01, d: 0.35, peak: 0.1 * vol, type: 'highpass', f: open ? 3200 : 2400, q: 0.7, wet: 0.2 })
    tone({ t: t + 0.05, f: open ? 70 : 96, f2: open ? 96 : 66, glide: 0.4, type: 'sawtooth', a: 0.05, d: 0.45, peak: 0.05 * vol, lp: 520 })
    noise({ t: t + 0.05, a: 0.05, d: 0.45, peak: 0.05 * vol, type: 'lowpass', f: 700, brown: true })
    tone({ t: t + 0.46, f: 130, f2: 60, d: 0.14, peak: 0.28 * vol })
    noise({ t: t + 0.46, d: 0.06, peak: 0.1 * vol, type: 'lowpass', f: 1400 })
  }),
  // Wrist restraints: two ratchet snaps (or the release when `open`).
  cuffs: play((t, open = false) => {
    for (const o of open ? [0] : [0, 0.07]) {
      noise({ t: t + o, a: 0.001, d: 0.035, peak: 0.2, type: 'highpass', f: 3400, q: 2 })
      tone({ t: t + o, f: open ? 900 : 1400, f2: open ? 1500 : 700, d: 0.05, peak: 0.08, type: 'square', lp: 4000 })
    }
    tone({ t: t + (open ? 0.02 : 0.09), f: 180, f2: 90, d: 0.12, peak: 0.2 })
  }),
  // The exam lamp's switch, with the filament ringing up.
  lampClick: play((t) => {
    noise({ t, a: 0.001, d: 0.02, peak: 0.14, type: 'highpass', f: 2800, q: 2 })
    tone({ t: t + 0.01, f: 220, f2: 140, d: 0.05, peak: 0.1 })
    tone({ t: t + 0.03, f: 3200, f2: 4200, glide: 0.3, a: 0.05, d: 0.4, peak: 0.012 })
  }),
  // Fingerprint pad: a rising sweep with scanner ticks.
  scanSweep: play((t) => {
    tone({ t, f: 320, f2: 1250, glide: 1.3, type: 'triangle', a: 0.05, d: 1.4, peak: 0.045, wet: 0.2 })
    for (let i = 0; i < 9; i++) noise({ t: t + 0.1 + i * 0.14, a: 0.001, d: 0.02, peak: 0.05, type: 'highpass', f: 4200, q: 3 })
    tone({ t: t + 1.36, f: hz(C5 + 12), type: 'triangle', d: 0.12, peak: 0.06 })
  }),
  // One eye checked.
  eyeDone: play((t) => {
    tone({ t, f: hz(C5 + 7), type: 'triangle', a: 0.004, d: 0.16, peak: 0.07, wet: 0.2 })
    tone({ t: t + 0.07, f: hz(C5 + 14), type: 'triangle', a: 0.004, d: 0.2, peak: 0.06, wet: 0.25 })
  }),
  // The print's core locks on the record.
  printLock: play((t) => {
    for (const [o, n] of [[0, 0], [0.06, 5], [0.12, 12]]) tone({ t: t + o, f: hz(C5 + n), type: 'square', a: 0.002, d: 0.08, peak: 0.04, lp: 3000 })
    noise({ t: t + 0.15, a: 0.2, d: 0.4, peak: 0.03, f: 2000, f2: 5000, q: 2, wet: 0.3 })
  }),
  // Machine readings.
  readingPass: play((t) => {
    for (const [o, n] of [[0, 0], [0.09, 4], [0.18, 7]]) tone({ t: t + o, f: hz(C5 + n), type: 'triangle', a: 0.004, d: 0.3, peak: 0.07, wet: 0.3 })
  }),
  readingFail: play((t) => {
    for (const o of [0, 0.16, 0.32]) tone({ t: t + o, f: 196, type: 'square', a: 0.004, d: 0.11, peak: 0.07, lp: 1400 })
    for (const n of [0, 1, 6]) tone({ t: t + 0.1, f: hz(C5 - 17 + n), type: 'sawtooth', a: 0.3, d: 1.1, peak: 0.022, lp: 800, wet: 0.6 })
    tone({ t: t + 0.05, f: 58, f2: 36, d: 0.7, peak: 0.3 })
  }),
  readingUnclear: play((t) => {
    tone({ t, f: 330, f2: 250, glide: 0.25, type: 'triangle', d: 0.3, peak: 0.07, wet: 0.2 })
    noise({ t: t + 0.05, a: 0.02, d: 0.25, peak: 0.05, f: 1500, q: 1.5 })
  }),
  // The decision buttons: a heavy, hollow thock.
  bigButton: play((t) => {
    tone({ t, f: 150, f2: 70, d: 0.12, peak: 0.35 })
    noise({ t, a: 0.001, d: 0.04, peak: 0.12, type: 'lowpass', f: 1800 })
    tone({ t: t + 0.08, f: 420, d: 0.05, peak: 0.03, type: 'square', lp: 1500 })
  }),
  // Someone sits down on a bolted steel chair.
  chairSit: play((t) => {
    noise({ t, a: 0.02, d: 0.14, peak: 0.08, type: 'lowpass', f: 500, brown: true })
    tone({ t: t + 0.05, f: 520, f2: 380, glide: 0.2, type: 'sawtooth', a: 0.03, d: 0.22, peak: 0.02, lp: 1600 })
    tone({ t: t + 0.02, f: 95, f2: 60, d: 0.14, peak: 0.16 })
  }),
  // --- Fear (src/shift/fear.js) ---
  // One breath: 'in' is thin and rising, 'out' is lower and longer. k = how shaky (0..1).
  breath: play((t, dir = 'in', k = 0, vol = 1) => {
    if (dir === 'in') {
      noise({ t, a: 0.18, d: 0.34, peak: 0.05 * vol, f: 1500, f2: 2600, q: 0.9, wet: 0.12 })
      if (k > 0.5) for (const o of [0.12, 0.22]) noise({ t: t + o, a: 0.02, d: 0.06, peak: 0.03 * vol * k, f: 2400, q: 2 })
    } else {
      noise({ t, a: 0.1, d: 0.6 - k * 0.2, peak: 0.06 * vol, f: 1100, f2: 500, q: 0.8, wet: 0.15 })
      if (k > 0.6) tone({ t: t + 0.05, f: 190, f2: 150, type: 'triangle', a: 0.08, d: 0.3, peak: 0.012 * vol * k, lp: 700 })
    }
  }),
  // A fear stage is crossed: a dissonant swell that gets nastier with the stage (1..3).
  fearSting: play((t, stage = 1) => {
    const root = [-17, -19, -22][Math.min(2, stage - 1)]
    for (const n of stage >= 3 ? [0, 1, 6, 13] : stage === 2 ? [0, 6, 11] : [0, 7]) for (const det of [-8, 8]) tone({ t, f: hz(C5 + root + n), type: 'sawtooth', detune: det, a: 0.5, d: 1.4 + stage * 0.3, peak: 0.016 + stage * 0.006, lp: 700 + stage * 300, wet: 0.7 })
    noise({ t: t + 0.3, a: 0.5, d: 0.9, peak: 0.03 * stage, f: 500, f2: 3000, q: 1.5, wet: 0.7 })
    if (stage >= 2) tone({ t: t + 0.55, f: 52, f2: 34, d: 0.9, peak: 0.3 })
  }),
  // A face that is not there, for a blink: a tiny digital tear.
  faceGlitch: play((t) => {
    for (let i = 0; i < 4; i++) noise({ t: t + i * 0.022, a: 0.001, d: 0.02, peak: 0.07, type: 'highpass', f: rnd(2500, 7000), q: 3, pan: rnd(-0.5, 0.5) })
    tone({ t, f: 70, f2: 50, d: 0.12, peak: 0.12 })
  }),
  // The watcher comes apart: a breath sucked backwards and a low drop.
  shadowVanish: play((t, vol = 1) => {
    noise({ t, a: 0.35, d: 0.12, peak: 0.12 * vol, f: 500, f2: 5000, q: 1.4, wet: 0.7 })
    for (let i = 0; i < 4; i++) noise({ t: t + 0.3 + i * 0.07, a: 0.03, d: 0.16, peak: 0.04 * vol, f: rnd(1400, 3200), q: 5, wet: 0.8, pan: rnd(-0.9, 0.9) })
    tone({ t: t + 0.36, f: 110, f2: 36, d: 0.7, peak: 0.28 * vol, wet: 0.3 })
  }),
  // It has noticed you looking: three dry clicks and a rising hiss.
  shadowNotice: play((t, vol = 1) => {
    for (const o of [0, 0.11, 0.2]) noise({ t: t + o, a: 0.001, d: 0.025, peak: 0.09 * vol, type: 'highpass', f: 3200, q: 2, pan: rnd(-0.6, 0.6) })
    noise({ t: t + 0.1, a: 0.4, d: 0.2, peak: 0.05 * vol, f: 900, f2: 3600, q: 3, wet: 0.6 })
  }),
  // Crashing out: a choked cry...
  scream: play((t) => {
    for (const [o, f, d] of [[0, 520, 0.5], [0.04, 780, 0.42]]) tone({ t: t + o, f, f2: f * 0.55, glide: 0.5, type: 'sawtooth', a: 0.03, d, peak: 0.07, lp: 2400, wet: 0.35 })
    noise({ t, a: 0.02, d: 0.5, peak: 0.12, f: 1900, f2: 900, q: 1.1, wet: 0.3 })
    noise({ t: t + 0.5, a: 0.05, d: 0.5, peak: 0.07, f: 900, f2: 400, q: 0.9, wet: 0.3 })
  }),
  // ...the body hitting the carpet...
  bodyFall: play((t) => {
    tone({ t, f: 95, f2: 34, d: 0.35, peak: 0.6 })
    noise({ t, d: 0.2, peak: 0.22, type: 'lowpass', f: 420, brown: true })
    noise({ t: t + 0.12, d: 0.16, peak: 0.1, type: 'lowpass', f: 900 })
    tone({ t: t + 0.16, f: 70, f2: 40, d: 0.2, peak: 0.25 })
    for (const o of [0.28, 0.36, 0.5]) noise({ t: t + o, a: 0.002, d: 0.05, peak: 0.04, f: 2600, q: 3, pan: rnd(-0.5, 0.5) }) // keys, radio, badge
  }),
  // ...and the ringing that fills the dark.
  tinnitus: play((t, d = 3) => {
    for (const [f, p] of [[6100, 0.02], [6170, 0.014], [3050, 0.008]]) tone({ t, f, a: 0.5, d, peak: p })
  }),
  // Coming round: a huge gasp, two coughs, a shaky breath out.
  wakeGasp: play((t) => {
    noise({ t, a: 0.3, d: 0.25, peak: 0.16, f: 900, f2: 3200, q: 1, wet: 0.2 })
    tone({ t: t + 0.05, f: 240, f2: 420, glide: 0.3, type: 'triangle', a: 0.2, d: 0.2, peak: 0.03, lp: 1200 })
    for (const [o, p] of [[0.75, 1], [0.95, 0.7]]) {
      noise({ t: t + o, a: 0.006, d: 0.09, peak: 0.11 * p, f: 850, f2: 480, q: 1.2, wet: 0.15 })
      tone({ t: t + o, f: 140, f2: 100, type: 'sawtooth', a: 0.004, d: 0.08, peak: 0.05 * p, lp: 800 })
    }
    noise({ t: t + 1.4, a: 0.15, d: 0.8, peak: 0.06, f: 1100, f2: 450, q: 0.8, wet: 0.2 })
  }),
  crashOut: play((t) => {
    for (const n of [0, 1, 7]) tone({ t, f: 220 * Math.pow(2, n / 12), f2: 55 * Math.pow(2, n / 12), glide: 2.2, type: 'sawtooth', a: 0.05, d: 2.4, peak: 0.05, lp: 1400, wet: 0.6 })
    tone({ t: t + 0.1, f: 60, f2: 28, d: 2, peak: 0.45 })
    noise({ t, a: 0.3, d: 2, peak: 0.12, type: 'lowpass', f: 600, f2: 80, brown: true, wet: 0.6 })
  }),
  // --- People: small human sounds (pitch = the speaker's voice, vol = 0..1 by distance) ---
  cough: play((t, pitch = 1, vol = 1) => {
    for (const [o, p] of [[0, 1], [0.13, 0.8], [0.25, 0.6]]) {
      noise({ t: t + o, a: 0.006, d: 0.08, peak: 0.1 * p * vol, f: 900 * pitch, f2: 500 * pitch, q: 1.2, wet: 0.15 })
      tone({ t: t + o, f: 150 * pitch, f2: 105 * pitch, type: 'sawtooth', a: 0.004, d: 0.07, peak: 0.05 * p * vol, lp: 800 })
    }
  }),
  sniff: play((t, pitch = 1, vol = 1) => {
    for (const o of [0, 0.14]) noise({ t: t + o, a: 0.02, d: 0.08, peak: 0.07 * vol, type: 'highpass', f: 2400 * pitch, q: 0.8, wet: 0.1 })
  }),
  sigh: play((t, pitch = 1, vol = 1) => {
    noise({ t, a: 0.35, d: 0.6, peak: 0.07 * vol, f: 1400 * pitch, f2: 500 * pitch, q: 0.9, wet: 0.2 })
    tone({ t: t + 0.1, f: 210 * pitch, f2: 150 * pitch, type: 'triangle', a: 0.25, d: 0.5, peak: 0.025 * vol, lp: 900 })
  }),
  yawn: play((t, pitch = 1, vol = 1) => {
    noise({ t, a: 0.5, d: 0.9, peak: 0.07 * vol, f: 1000 * pitch, f2: 400 * pitch, q: 0.8, wet: 0.2 })
    tone({ t: t + 0.2, f: 260 * pitch, f2: 120 * pitch, glide: 1.1, type: 'triangle', a: 0.35, d: 0.8, peak: 0.04 * vol, lp: 1000, wet: 0.2 })
  }),
  gasp: play((t, pitch = 1, vol = 1) => {
    noise({ t, a: 0.06, d: 0.2, peak: 0.12 * vol, f: 800 * pitch, f2: 2600 * pitch, q: 1.1, wet: 0.2 })
    tone({ t, f: 300 * pitch, f2: 480 * pitch, type: 'triangle', a: 0.02, d: 0.18, peak: 0.04 * vol, lp: 1800 })
  }),
  // "Hm-hm": a short two-note acknowledgement.
  hmm: play((t, pitch = 1, vol = 1) => {
    for (const [o, f] of [[0, 190], [0.16, 230]]) tone({ t: t + o, f: f * pitch, f2: f * pitch * 0.95, type: 'triangle', a: 0.02, d: 0.14, peak: 0.05 * vol, lp: 700 })
  }),
  laugh: play((t, pitch = 1, vol = 1) => {
    for (let i = 0; i < 4; i++) {
      const f = (250 - i * 14) * pitch * rnd(0.95, 1.05)
      tone({ t: t + i * 0.13, f, f2: f * 0.8, type: 'triangle', a: 0.01, d: 0.09, peak: 0.07 * vol, lp: 1800 })
      noise({ t: t + i * 0.13, a: 0.01, d: 0.06, peak: 0.02 * vol, f: 2200 * pitch, q: 2 })
    }
  }),
  // Throat clear.
  throat: play((t, pitch = 1, vol = 1) => {
    noise({ t, a: 0.05, d: 0.22, peak: 0.08 * vol, f: 600 * pitch, f2: 1400 * pitch, q: 2.5, brown: true })
    tone({ t: t + 0.04, f: 120 * pitch, f2: 170 * pitch, type: 'sawtooth', a: 0.03, d: 0.18, peak: 0.04 * vol, lp: 700 })
  }),
  // A staff radio: squelch click, garbled voice, closing squelch.
  radio: play((t, pitch = 1, vol = 1) => {
    noise({ t, a: 0.002, d: 0.06, peak: 0.1 * vol, f: 2600, q: 0.6, wet: 0.05 })
    tone({ t, f: 1800, f2: 1200, type: 'square', a: 0.002, d: 0.05, peak: 0.02 * vol, lp: 3000 })
    const syl = 5 + Math.floor(rnd(0, 5))
    for (let i = 0; i < syl; i++) {
      const at = t + 0.12 + i * rnd(0.09, 0.16)
      const f = rnd(160, 300) * pitch
      tone({ t: at, f, f2: f * rnd(0.8, 1.2), type: 'sawtooth', a: 0.008, d: 0.07, peak: 0.045 * vol, lp: 1400 })
      noise({ t: at, a: 0.005, d: 0.06, peak: 0.02 * vol, f: 1500, q: 4 })
    }
    const end = t + 0.2 + syl * 0.13
    noise({ t: end, a: 0.002, d: 0.08, peak: 0.1 * vol, f: 2200, q: 0.6, wet: 0.05 })
    tone({ t: end, f: 1100, f2: 700, type: 'square', a: 0.002, d: 0.06, peak: 0.018 * vol, lp: 3000 })
  }),
  // Key ring jingle.
  keys: play((t, pitch = 1, vol = 1) => {
    for (let i = 0; i < 7; i++) bell(t + i * rnd(0.025, 0.06), rnd(2200, 3600) * pitch, 0.02 * vol, 0.12, { partials: METAL, wet: 0.12, pan: rnd(-0.2, 0.2) })
  }),
  // Belt gear / uniform rustle.
  rustle: play((t, pitch = 1, vol = 1) => {
    noise({ t, a: 0.03, d: 0.16, peak: 0.05 * vol, type: 'highpass', f: 2800 * pitch, q: 0.5, wet: 0.08 })
    noise({ t: t + 0.08, a: 0.02, d: 0.1, peak: 0.03 * vol, f: 1800, q: 0.7 })
  }),
  // A person's footstep heard from a distance (surface: tile | carpet | asphalt | metal).
  stepFar: play((t, surface = 'carpet', vol = 0.4) => {
    sfx.footstep(surface, Math.max(0.05, Math.min(1, vol)))
  }),
  // The surprised "huh?" blip (startle).
  huh: play((t, pitch = 1, vol = 1) => {
    tone({ t, f: 210 * pitch, f2: 330 * pitch, type: 'triangle', a: 0.01, d: 0.16, peak: 0.07 * vol, lp: 1800 })
    noise({ t, a: 0.01, d: 0.1, peak: 0.03 * vol, f: 1800, q: 2 })
  }),
  // Phone ringtone buzz.
  phoneBuzz: play((t, pitch = 1, vol = 1) => {
    for (let i = 0; i < 3; i++) tone({ t: t + i * 0.22, f: 105 * pitch, type: 'square', a: 0.01, d: 0.16, peak: 0.05 * vol, lp: 500, wet: 0.1 })
  }),
})

// --- Indoor ambience (the counter room) ---------------------------------------------
// HVAC rumble + air, the mains hum of the fluorescent tubes, a far crowd murmur
// from the passenger hall, a tension drone that swells with the player's stress,
// and rare far-off events (PA chime, intercom chatter, a door slam, a creak).
function startIndoor() {
  const hv = biquad('lowpass', 180, 0.7)
  const hg = gainNode(0.32)
  loopSource(true).connect(hv)
  hv.connect(hg)
  hg.connect(inBus)
  const air = biquad('bandpass', 700, 0.5)
  const ag = gainNode(0)
  lfo(ag.gain, 0.05, 0.012, 0.035)
  loopSource().connect(air)
  air.connect(ag)
  ag.connect(inBus)
  // Tube hum: 120 Hz saw through a resonant band, very quiet.
  const hum = ctx.createOscillator()
  hum.type = 'sawtooth'
  hum.frequency.value = 120
  const hb = biquad('bandpass', 1900, 5)
  const hgain = gainNode(0.03)
  hum.connect(hb)
  hb.connect(hgain)
  hgain.connect(inBus)
  hum.start()
  // Crowd murmur through the glass.
  const mur = biquad('bandpass', 520, 1.4)
  const mg = gainNode(0)
  lfo(mg.gain, 0.09, 0.02, 0.05)
  lfo(mur.frequency, 0.37, 120, 520)
  loopSource().connect(mur)
  mur.connect(mg)
  mg.connect(inBus)
  // Tension drone (setTension).
  const drone = gainNode(0)
  const dl = biquad('lowpass', 420, 1)
  dl.connect(drone)
  drone.connect(inBus)
  for (const f of [55, 55.6, 82.4, 110.9]) {
    const o = ctx.createOscillator()
    o.type = f > 100 ? 'triangle' : 'sawtooth'
    o.frequency.value = f
    o.connect(dl)
    o.start()
  }
  lfo(dl.frequency, 0.07, 160, 420)
  return { drone, nextEvent: ctx.currentTime + rnd(12, 25), nextBeat: 0 }
}

function intercom(t) {
  // Garbled far-away announcement: a chime then muffled syllables in a big room.
  bell(t, hz(C5 + 7), 0.03, 1.2, { wet: 1.4, dest: inBus, pan: 0.4 })
  bell(t + 0.45, hz(C5 + 3), 0.03, 1.4, { wet: 1.4, dest: inBus, pan: 0.4 })
  for (let i = 0; i < 14; i++) {
    const at = t + 1.3 + i * rnd(0.1, 0.18)
    tone({ t: at, f: rnd(150, 230), type: 'sawtooth', d: rnd(0.06, 0.12), peak: 0.03, lp: 700, wet: 1.2, pan: 0.4, dest: inBus })
  }
}
function doorSlam(t) {
  const pan = rnd(-0.8, 0.8)
  tone({ t, f: 90, f2: 50, d: 0.3, peak: 0.12, wet: 1.4, pan, dest: inBus })
  noise({ t, d: 0.15, peak: 0.06, type: 'lowpass', f: 700, wet: 1.4, pan, dest: inBus })
}
function creak(t) {
  const o = ctx.createOscillator()
  o.type = 'sawtooth'
  o.frequency.setValueAtTime(rnd(70, 110), t)
  o.frequency.linearRampToValueAtTime(rnd(140, 200), t + 1.1)
  const bp = biquad('bandpass', 900, 8)
  const g = ctx.createGain()
  env(g.gain, t, 0.3, 0.025, 0.9)
  o.connect(bp)
  bp.connect(g)
  route(g, inBus, 1, rnd(-0.8, 0.8))
  o.start(t)
  o.stop(t + 1.3)
  o.onended = () => g.disconnect()
}

function updateIndoor(t) {
  const b = indoorBed
  b.drone.gain.setTargetAtTime(wantIndoor ? tension * tension * 0.12 : 0, t, 0.8)
  if (!wantIndoor) return
  if (t > b.nextEvent) {
    const at = t + 0.05
    const r = Math.random()
    if (r < 0.4) intercom(at)
    else if (r < 0.7) doorSlam(at)
    else creak(at)
    b.nextEvent = t + rnd(18, 40) * (1 - tension * 0.5)
  }
}

// 'indoor' (counter room) or 'outdoor' (the lobby): crossfades the two beds.
export const setAmbience = safe((kind) => {
  wantIndoor = kind === 'indoor'
  if (!ctx) return
  if (wantIndoor && !indoorBed) indoorBed = startIndoor()
  const t = ctx.currentTime
  outBus.gain.setTargetAtTime(wantIndoor ? 0 : 1, t, 0.6)
  inBus.gain.setTargetAtTime(wantIndoor ? 1 : 0, t, 0.6)
})
// 0..1: how stressed the player is (drives the drone and the heartbeat).
export const setTension = safe((v) => {
  tension = Math.max(0, Math.min(1, Number(v) || 0))
})
