// A "life" layer on top of the locomotion animator: blinking, talking mouths, head
// looks, nods, waves, fidgets (checking a watch, crossing arms, scratching, yawning,
// foot taps ...) and reactions (startle, hands up, alert). Poses are small ADDITIVE
// rotations applied right after the animator wrote its pose this frame (the animator
// rebuilds bone rotations from rest every frame, so nothing accumulates).
//
//   const life = makeLife(fig, { persona: 'nervous', onSound })
//   animator.update(...)            // or animator.reapply() when it was skipped
//   life.update(dt, t, { moving, seated, lookAt })
//   life.talk(1.4); life.wave(); life.nod(); life.react('startle')
//
// Personas weight the idle behaviours: calm, nervous, cheerful, tired, impatient, chatty,
// stern (guards), alert (guards on watch), operator (screen staff).
import { Euler, Quaternion } from 'three'

const rnd = (a, b) => a + Math.random() * (b - a)
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const ease = (t) => t * t * (3 - 2 * t)

const qa = new Quaternion()
const eu = new Euler(0, 0, 0, 'YXZ')
function addRot(b, x, y = 0, z = 0) {
  if (!b || (Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4 && Math.abs(z) < 1e-4)) return
  eu.set(x, y, z)
  b.quaternion.premultiply(qa.setFromEuler(eu))
}

// name -> { dur, weight per persona }
const IDLES = {
  lookAround: { dur: [1.6, 3.2], w: { calm: 3, nervous: 6, cheerful: 3, tired: 1, impatient: 4, chatty: 3, stern: 3, alert: 7, operator: 1 } },
  shift: { dur: [1.2, 2.4], w: { calm: 4, nervous: 3, cheerful: 2, tired: 4, impatient: 4, chatty: 2, stern: 1, alert: 1, operator: 2 } },
  checkWatch: { dur: [1.6, 2.4], w: { calm: 1, nervous: 3, cheerful: 0, tired: 2, impatient: 5, chatty: 0, stern: 2, alert: 1, operator: 0 } },
  armsCross: { dur: [3, 6], w: { calm: 1, nervous: 1, cheerful: 0, tired: 1, impatient: 4, chatty: 0, stern: 4, alert: 1, operator: 0 } },
  scratch: { dur: [1.4, 2.2], w: { calm: 1, nervous: 4, cheerful: 1, tired: 2, impatient: 1, chatty: 1, stern: 0, alert: 0, operator: 1 } },
  yawn: { dur: [2.2, 3], w: { calm: 0, nervous: 0, cheerful: 0, tired: 6, impatient: 0, chatty: 0, stern: 1, alert: 1, operator: 2 } },
  tapFoot: { dur: [2, 3.5], w: { calm: 0, nervous: 2, cheerful: 0, tired: 0, impatient: 6, chatty: 0, stern: 0, alert: 0, operator: 0 } },
  wave: { dur: [1.4, 1.8], w: { calm: 0, nervous: 0, cheerful: 4, tired: 0, impatient: 0, chatty: 3, stern: 0, alert: 0, operator: 0 } },
  nod: { dur: [0.9, 1.2], w: { calm: 1, nervous: 1, cheerful: 3, tired: 0, impatient: 0, chatty: 3, stern: 2, alert: 1, operator: 2 } },
  hips: { dur: [3, 5], w: { calm: 1, nervous: 0, cheerful: 1, tired: 0, impatient: 2, chatty: 1, stern: 4, alert: 4, operator: 0 } },
  radio: { dur: [2.6, 4.2], w: { calm: 0, nervous: 0, cheerful: 0, tired: 0, impatient: 0, chatty: 0, stern: 3, alert: 4, operator: 1 } },
  sniff: { dur: [0.8, 1.1], w: { calm: 1, nervous: 2, cheerful: 0, tired: 2, impatient: 0, chatty: 0, stern: 0, alert: 0, operator: 1 } },
  cough: { dur: [1, 1.4], w: { calm: 1, nervous: 1, cheerful: 0, tired: 2, impatient: 0, chatty: 0, stern: 1, alert: 0, operator: 1 } },
  sigh: { dur: [1.6, 2.2], w: { calm: 1, nervous: 1, cheerful: 0, tired: 4, impatient: 4, chatty: 0, stern: 1, alert: 0, operator: 2 } },
  stretch: { dur: [2, 2.6], w: { calm: 0, nervous: 0, cheerful: 0, tired: 4, impatient: 1, chatty: 0, stern: 0, alert: 0, operator: 3 } },
}

export function makeLife(fig, { persona = 'calm', noBlink = false, lockFace = false, onSound = null, gaze = 1 } = {}) {
  return new Life(fig, persona, noBlink, lockFace, onSound, gaze)
}

class Life {
  constructor(fig, persona, noBlink, lockFace, onSound, gaze) {
    this.fig = fig
    this.n = fig.nodes
    this.persona = IDLES.nod.w[persona] !== undefined ? persona : 'calm'
    this.noBlink = noBlink
    this.lockFace = lockFace
    this.onSound = onSound
    this.gaze = gaze
    this.time = rnd(0, 10)
    this.blinkT = rnd(1, 4)
    this.blinkLeft = 0
    this.talkT = 0
    this.mouth = 0
    this.mouthOpen = false
    this.act = null // { name, t, dur, a: random look value }
    this.idleWait = rnd(1.5, 4.5)
    this.over = null // forced overlay { name, t, dur }
    this.look = 0 // current head yaw
    this.lookPitch = 0
    this.nodT = 0
    this.faceKind = null
    this.phase = Math.random() * 6
  }

  talk(seconds) {
    this.talkT = Math.max(this.talkT, seconds)
  }
  nod() {
    this.over = { name: 'nod', t: 0, dur: 0.9 }
  }
  shake() {
    this.over = { name: 'shake', t: 0, dur: 1 }
  }
  wave() {
    this.over = { name: 'wave', t: 0, dur: 1.6 }
  }
  // 'startle' | 'handsUp' | 'alert' | 'point' | 'flinch' | 'radio'
  react(name, dur = 1.2) {
    this.over = { name, t: 0, dur }
    if (name === 'radio') this.onSound?.('radio')
    if (name === 'startle' || name === 'handsUp') this.setFace('wide', dur)
  }
  setFace(kind, dur = 1) {
    if (this.lockFace) return
    this.faceKind = kind
    this.faceT = dur
    this.fig.userData.setExpression?.({ kind })
  }

  pickIdle() {
    const p = this.persona
    let total = 0
    for (const k in IDLES) total += IDLES[k].w[p]
    let r = Math.random() * total
    for (const k in IDLES) {
      r -= IDLES[k].w[p]
      if (r <= 0) return k
    }
    return 'shift'
  }

  update(dt, t, { moving = false, seated = false, lookAt = null } = {}) {
    if (!(dt > 0)) return
    this.time += dt
    const n = this.n
    const head = n.Neck1

    // --- Face: blink + talk + temporary expression ---
    if (this.faceT > 0) {
      this.faceT -= dt
      if (this.faceT <= 0 && this.faceKind && !this.lockFace) {
        this.fig.userData.setExpression?.({ kind: this.baseKind() })
        this.faceKind = null
      }
    }
    if (!this.noBlink) {
      this.blinkT -= dt
      if (this.blinkT <= 0) {
        this.blinkLeft = this.persona === 'tired' ? 0.28 : 0.13
        this.blinkT = this.persona === 'nervous' ? rnd(1.2, 3) : rnd(2.4, 6) * (Math.random() < 0.18 ? 0.15 : 1)
      }
    }
    let blink = false
    if (this.blinkLeft > 0) {
      this.blinkLeft -= dt
      blink = true
    }
    if (this.talkT > 0) {
      this.talkT -= dt
      this.mouth -= dt
      if (this.mouth <= 0) {
        this.mouthOpen = !this.mouthOpen
        this.mouth = this.mouthOpen ? rnd(0.07, 0.14) : rnd(0.05, 0.11)
      }
    } else this.mouthOpen = false
    const talking = this.talkT > 0 && this.mouthOpen
    const yawning = this.act?.name === 'yawn' && this.act.t > 0.5 && this.act.t < this.act.dur - 0.5
    this.fig.userData.setExpression?.({ blink, talk: talking || yawning })

    // --- Idle behaviour scheduling ---
    if (!this.act && !this.over) {
      this.idleWait -= dt
      if (this.idleWait <= 0) {
        const name = this.pickIdle()
        const d = IDLES[name].dur
        this.act = { name, t: 0, dur: rnd(d[0], d[1]), a: rnd(-1, 1) }
        if (name === 'lookAround') this.act.a = (Math.random() < 0.5 ? -1 : 1) * rnd(0.4, 1)
        this.idleWait = rnd(2, 6)
        if (name === 'cough') this.onSound?.('cough')
        else if (name === 'sniff') this.onSound?.('sniff')
        else if (name === 'sigh') this.onSound?.('sigh')
        else if (name === 'yawn') this.onSound?.('yawn')
        else if (name === 'radio') this.onSound?.('radio')
        else if (name === 'checkWatch' && Math.random() < 0.4) this.onSound?.('sigh')
      }
    }
    // Moving or sitting cancels arm business (head looks still allowed).
    const armsFree = !moving && !seated
    if (this.act && !armsFree && !['lookAround', 'shift', 'nod', 'sniff', 'cough', 'sigh'].includes(this.act.name)) this.act = null

    // Head target: look at the requested direction (relative yaw) and/or the idle look.
    let yawGoal = 0
    let pitchGoal = 0
    let rollGoal = 0
    if (lookAt !== null && lookAt !== undefined) yawGoal = clamp(lookAt, -1.0, 1.0) * this.gaze
    if (this.talkT > 0) pitchGoal += Math.sin(this.time * 9) * 0.05
    const a = this.act
    let ax = 0 // overlays: arm angles (R then L) as [x, y, z]
    void ax
    const R = { x: 0, y: 0, z: 0 } // ArmR1 additive
    const Lm = { x: 0, y: 0, z: 0 }
    let spineX = 0
    let spineZ = 0
    let legR = 0
    let hipY = 0
    const ov = this.over
    if (ov) {
      ov.t += dt
      if (ov.t >= ov.dur) this.over = null
    }
    if (a) {
      a.t += dt
      const u = a.t / a.dur
      const env = Math.sin(clamp(u, 0, 1) * Math.PI) // 0 -> 1 -> 0
      const hold = Math.min(1, ease(Math.min(1, a.t / 0.28))) * Math.min(1, ease(Math.min(1, (a.dur - a.t) / 0.28)))
      switch (a.name) {
        case 'lookAround':
          yawGoal += a.a * (u < 0.5 ? 1 : 0.3) * hold
          pitchGoal += -0.05 * hold
          break
        case 'shift':
          spineZ = Math.sin(env * Math.PI) * 0.05 * (a.a > 0 ? 1 : -1)
          hipY = env * 0.08 * (a.a > 0 ? 1 : -1)
          legR = env * 0.05
          break
        case 'checkWatch':
          Lm.x = -1.25 * hold
          Lm.z = 0.25 * hold
          pitchGoal += 0.28 * hold
          break
        case 'armsCross':
          R.x = -1.05 * hold
          R.z = 0.85 * hold
          Lm.x = -1.0 * hold
          Lm.z = -0.85 * hold
          pitchGoal += -0.04 * hold
          break
        case 'scratch':
          R.x = -2.55 * hold
          R.z = -0.45 * hold
          R.x += Math.sin(a.t * 16) * 0.12 * hold
          rollGoal += 0.1 * hold
          break
        case 'yawn':
          pitchGoal += -0.32 * hold
          R.x = -2.0 * hold
          R.z = 0.3 * hold
          spineX = -0.04 * hold
          break
        case 'stretch':
          R.x = -2.9 * hold
          Lm.x = -2.9 * hold
          R.z = -0.35 * hold
          Lm.z = 0.35 * hold
          spineX = -0.1 * hold
          pitchGoal += -0.2 * hold
          break
        case 'tapFoot':
          legR = Math.max(0, Math.sin(a.t * 14)) * 0.22 * hold
          pitchGoal += 0.05 * hold
          break
        case 'wave':
          R.z = -2.35 * hold + Math.sin(a.t * 12) * 0.28 * hold
          R.x = -0.1 * hold
          pitchGoal += -0.05 * hold
          break
        case 'nod':
          pitchGoal += Math.sin(a.t / a.dur * Math.PI * 2) * 0.22
          break
        case 'hips':
          R.z = -0.55 * hold
          Lm.z = 0.55 * hold
          R.x = 0.12 * hold
          Lm.x = 0.12 * hold
          yawGoal += Math.sin(a.t * 0.9) * 0.4 * hold
          break
        case 'radio':
          R.x = -2.45 * hold
          R.z = 0.85 * hold
          rollGoal += -0.12 * hold
          pitchGoal += 0.06 * hold
          break
        case 'sniff':
          pitchGoal += -0.1 * Math.sin(a.t * 12) * hold
          break
        case 'cough':
          R.x = -2.1 * hold
          R.z = 0.3 * hold
          spineX = (0.08 + Math.sin(a.t * 22) * 0.06) * hold
          pitchGoal += 0.2 * hold
          break
        case 'sigh':
          spineX = 0.1 * env
          pitchGoal += 0.2 * env
          break
      }
      if (a.t >= a.dur) this.act = null
    }
    if (ov) {
      const u = ov.t / ov.dur
      const hold = Math.min(1, ease(Math.min(1, ov.t / 0.15))) * Math.min(1, ease(Math.min(1, (ov.dur - ov.t) / 0.25)))
      switch (ov.name) {
        case 'nod':
          pitchGoal += Math.sin(u * Math.PI * 3) * 0.28 * (1 - u * 0.4)
          break
        case 'shake':
          yawGoal += Math.sin(u * Math.PI * 4) * 0.45 * (1 - u * 0.4)
          break
        case 'wave':
          R.z = -2.35 * hold + Math.sin(ov.t * 12) * 0.3 * hold
          pitchGoal += -0.05 * hold
          yawGoal += 0
          break
        case 'startle':
          spineX = -0.28 * hold
          R.x = -0.7 * hold
          Lm.x = -0.7 * hold
          R.z = -0.5 * hold
          Lm.z = 0.5 * hold
          pitchGoal += -0.25 * hold
          break
        case 'flinch':
          spineX = 0.2 * hold
          R.x = -0.9 * hold
          R.z = 0.5 * hold
          Lm.x = -0.9 * hold
          Lm.z = -0.5 * hold
          pitchGoal += 0.3 * hold
          break
        case 'handsUp':
          R.x = -2.9 * hold
          Lm.x = -2.9 * hold
          R.z = -0.3 * hold
          Lm.z = 0.3 * hold
          spineX = -0.1 * hold
          break
        case 'alert':
          R.x = 0.25 * hold
          R.z = -0.2 * hold
          Lm.x = -0.4 * hold
          Lm.z = -0.2 * hold
          spineX = 0.08 * hold
          pitchGoal += 0.05 * hold
          break
        case 'point':
          R.x = -1.55 * hold
          R.z = -0.12 * hold
          break
        case 'radio':
          R.x = -2.45 * hold
          R.z = 0.85 * hold
          rollGoal += -0.12 * hold
          break
      }
    }
    // Overlays and idle poses never touch the arms when moving or seated.
    if (!armsFree) {
      R.x = R.y = R.z = Lm.x = Lm.y = Lm.z = 0
      legR = 0
    }
    if (seated) spineX *= 0.5

    // Smooth head toward goals.
    const k = Math.min(1, dt * 7)
    this.look += (yawGoal - this.look) * k
    this.lookPitch += (pitchGoal - this.lookPitch) * k
    this.roll = (this.roll ?? 0) + (rollGoal - (this.roll ?? 0)) * k

    addRot(head, this.lookPitch, this.look, this.roll)
    addRot(n.Spine1, spineX, hipY * 0.4, spineZ)
    addRot(n.Spine2, spineX * 0.5, -hipY * 0.2, 0)
    addRot(n.ArmR1, R.x, R.y, R.z)
    addRot(n.ArmL1, Lm.x, Lm.y, Lm.z)
    addRot(n.LegR1, legR)
    // Breathing sway for characters that stand still for long.
    if (!moving) {
      const sway = Math.sin(this.time * 0.7 + this.phase) * 0.012
      addRot(n.Spine1, 0, 0, sway)
      addRot(n.ArmR1, 0, 0, -sway * 1.5 - 0.02)
      addRot(n.ArmL1, 0, 0, sway * 1.5 + 0.02)
    }
    const stoop = this.fig.userData.stoop
    if (stoop) addRot(n.Spine1, stoop, 0, 0)
  }

  baseKind() {
    return this.fig.userData.baseKind ?? 'normal'
  }
}
