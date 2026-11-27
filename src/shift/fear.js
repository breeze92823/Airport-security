// Fear: the stress meter is the player's only life bar, and this module is what it
// feels like. It turns the 0..100 number into four stages (calm / uneasy / shaken /
// panic) and gives each one a body:
//   - a heartbeat and breathing that speed up (the HUD, the camera and a red light pulse
//     on every beat), breath fogging in front of the camera, trembling hands;
//   - the room dimming and going cold, dark motes and embers gathering at the edge of sight;
//   - from "shaken": false tells on innocent passengers (they vanish when you calm down),
//     faces that tear for a blink, and the watcher, a tall figure that is only there until
//     you look straight at it;
//   - holding an anomaly's gaze costs fear;
//   - the crash out itself: the fall, the dark with ringing ears, and coming round on the floor.
// index.js owns the number (st.stress) and the consequences; everything here is presentation
// plus the small rules that depend on the stage.
import {
  AdditiveBlending,
  Color,
  ConeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  SphereGeometry,
  Vector3,
} from 'three'
import { SHIFT } from '../config.js'
import { sfx, setMuffle } from '../audio.js'
import { buildFigure } from '../lobby/figure.js'

const F = SHIFT.fear
const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const lerp = (a, b, u) => a + (b - a) * u
const smooth = (a, b, v) => {
  const u = clamp01((v - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const rnd = (a, b) => a + Math.random() * (b - a)

// Where the watcher may stand (room-local metres): out in the passenger hall, seen through
// the service windows, and at the edges of the counter room.
const SPOTS = [
  { x: -5.6, z: -13.5 },
  { x: 5.4, z: -14.2 },
  { x: -3.2, z: -17.5 },
  { x: 3.4, z: -18.2 },
  { x: -6.4, z: -18.8 },
  { x: 6.2, z: -17.6 },
  { x: 0.3, z: -20.3 },
  { x: -1.8, z: -11.2 },
  { x: 1.9, z: -11.6 },
]

// The watcher: a too-tall, too-thin person-shape in matte black with a pale hollow face,
// long arms that end in long fingers, and two dull red points for eyes. Built on the same
// rig as everyone else, posed and animated by hand (it never walks).
function buildWatcher() {
  const fig = buildFigure({ civilian: true, body: 'tall', face: 'hollow', hairStyle: 'long', colors: { skin: '#8d93a1', hair: '#050506', shirt: '#07070a', pants: '#050507', shoes: '#030304', top: 'long', bottom: 'pants' } })
  const dark = new MeshStandardMaterial({ color: '#060609', roughness: 0.96, metalness: 0 })
  const faceMesh = fig.userData.faceMesh
  fig.traverse((o) => {
    if (!o.isMesh || o === faceMesh) return
    o.material = dark
    o.castShadow = true
  })
  if (faceMesh) {
    faceMesh.material = faceMesh.material.clone()
    faceMesh.material.color = new Color('#b9bfcc')
    faceMesh.material.emissive = new Color('#20232c')
    faceMesh.material.emissiveIntensity = 0.5
  }
  const n = fig.nodes
  // Long arms, hanging a little forward, with four thin fingers on each hand.
  const fingerGeo = new ConeGeometry(0.075, 1.25, 5)
  fingerGeo.translate(0, -0.62, 0)
  const fingers = []
  for (const arm of [n.ArmR1, n.ArmL1]) {
    if (!arm) continue
    arm.scale.y = 1.32
    for (let i = 0; i < 4; i++) {
      const f = new Mesh(fingerGeo, dark)
      f.position.set(-0.27 + i * 0.18, -2.95, 0.08)
      f.rotation.z = (i - 1.5) * 0.11
      f.userData.base = f.rotation.z
      arm.add(f)
      fingers.push(f)
    }
  }
  // Eyes: a hot core and a soft halo each (bright enough to bloom on the high presets).
  const head = fig.userData.head
  const eyes = []
  const core = new MeshBasicMaterial({ color: new Color('#ff3a24').multiplyScalar(2.6) })
  const halo = new MeshBasicMaterial({ color: '#ff1a10', transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false })
  for (const x of [-0.245, 0.245]) {
    const c = new Mesh(new SphereGeometry(0.07, 10, 8), core)
    c.position.set(x, 0.87, 0.74)
    const h = new Mesh(new SphereGeometry(0.2, 10, 8), halo)
    h.position.copy(c.position)
    head?.add(c, h)
    eyes.push(c, h)
  }
  const g = new Group()
  g.userData.dynamic = true
  g.add(fig)
  g.visible = false
  // Stretched: a head taller than anyone in the hall and a third narrower.
  const base = fig.userData.baseScale.clone()
  base.set(base.x * 0.76, base.y * 1.24, base.z * 0.76)
  fig.scale.copy(base)
  if (head) head.scale.multiplyScalar(1.12)
  return { g, fig, nodes: n, head, fingers, halo, base }
}

// ctx: { scene, root, camera, canvas, player, hud, O, R, emit, isFirstPerson, dip(strong),
//        addStress(v), freeze(on), deskNode(), nodes(), los(ax,ay,az,bx,by,bz), shiftNo() }
export function createFear(ctx) {
  const { scene, root, camera, canvas, player, hud, O } = ctx

  // --- Particles ---
  // Breath: a small cold cloud on every exhale once you are shaken.
  const mist = ctx.emit({ count: 70, continuous: false, texture: 'dot', additive: false, life: [0.9, 1.7], size: [0.05, 0.1], color: '#dbe6f2', alpha: 0.2, gravity: 0.12, drag: 2.6, fadeIn: 0.12, fadeOut: 0.7, sizeOverLife: (u) => 0.6 + u * 2.4 })
  // Dread: dark motes drifting in at the edge of sight; the same pool sheds off the watcher.
  const shade = ctx.emit({ count: 260, continuous: false, texture: 'dot', additive: false, life: [1.1, 2.4], size: [0.035, 0.11], color: '#07050a', alpha: 0.7, gravity: 0.1, drag: 0.9, fadeIn: 0.2, fadeOut: 0.6, sizeOverLife: (u) => 0.7 + u * 0.9, step: (p, dt, t) => {
    p.vx += Math.sin(t * 1.7 + p.seed) * 0.25 * dt
    p.vz += Math.cos(t * 1.3 + p.seed * 1.7) * 0.25 * dt
  } })
  // Panic: red embers floating up through the dark motes.
  const cinders = ctx.emit({ count: 70, continuous: false, texture: 'spark', life: [1.2, 2.2], size: [0.02, 0.05], color: '#ff3a2a', alpha: 0.9, gravity: 0.25, drag: 0.6, fadeIn: 0.2, fadeOut: 0.6, twinkle: 1.6 })
  // Carpet dust kicked up when you hit the floor.
  const floorDust = ctx.emit({ count: 60, continuous: false, texture: 'dot', additive: false, life: [0.8, 1.6], size: [0.06, 0.15], color: '#c9c0ae', alpha: 0.35, gravity: 0.2, drag: 2.4, fadeIn: 0.05, fadeOut: 0.7, sizeOverLife: (u) => 0.7 + u * 1.8 })
  for (const e of [mist, shade, cinders, floorDust]) e.setVisible(false)

  // One light, always in the scene so the light count never changes (no shader recompiles):
  // the watcher's glow while it stands there, otherwise the red pulse of a panicking heart.
  const dread = new PointLight('#ff2418', 0, 5.5, 1.7)
  scene.add(dread)

  const watcher = buildWatcher()
  root.add(watcher.g)

  // --- State ---
  let stage = 0
  let stress = 0
  let beat = 0 // 1 on a heartbeat, decays
  let nextBeat = 0
  let breathAt = 0
  let breathIn = true
  let lightK = 1 // smoothed dimming of the room
  let tint = 0 // smoothed 0..1 colour shift of the fill light
  let gazeT = 0
  let gaze = 0 // 0..1 how hard an anomaly's stare is pulling
  let gazeWhisper = 0
  let gazeHint = false
  let hinted = [false, false, false, false]
  let hintAt = 0
  // How to bring fear down: soda from the cooler (free, never runs out), then drink it.
  const fixHint = () => (ctx.hasSoda?.() ? 'Press 2 (or tap the soda) and use it to drink and calm down.' : 'Grab a free FIZZ from the cooler (E), then press 2 to drink it.')
  let glitchAt = 0
  let glitch = null // { node, t }
  let spawnAcc = 0
  let cinderAcc = 0
  let seq = null // crash-out sequence
  let lids = 0
  let filterKey = ''
  let zoomShown = 1
  let t = 0
  // The watcher.
  let w = null // { state: 'in'|'idle'|'seen'|'out', t, look, ttl, x, z, yaw, loud }
  let watcherAt = 0
  let shedAcc = 0

  const fwd = new Vector3()
  const cam = new Vector3()
  const tmp = new Vector3()
  const hemiBase = new Color()
  const hemiCold = new Color('#8ea3c8')
  const hemiPanic = new Color('#c0566a')
  let hemiSaved = false

  const fearU = () => clamp01((stress - F.stages[0]) / (100 - F.stages[0])) // 0 at "uneasy", 1 at 100%

  function setFilter(key) {
    if (key === filterKey) return
    filterKey = key
    canvas.style.filter = key
  }

  // --- False tells: an innocent passenger looks wrong while you are shaken ---
  function tag(node) {
    if (!node || node.falseTell || node.data.anomaly || !node.alive || ctx.shiftNo() <= 1) return
    if (Math.random() < F.falseTell) node.falseTell = { kind: Math.random() < 0.5 ? 'stare' : 'grin', on: false, base: node.tilt }
  }
  function applyTell(node) {
    const f = node.falseTell
    if (!f) return
    const want = stage >= 2 && node.alive && !seq
    if (want === f.on) return
    f.on = want
    const fig = node.fig
    const life = node.life
    if (want) {
      if (f.kind === 'stare') node.tilt = 0.34
      if (life) {
        life.noBlink = true
        life.lockFace = true
      }
      fig.userData.setExpression?.({ kind: f.kind === 'stare' ? 'wide' : 'grin', blink: false })
    } else {
      node.tilt = f.base
      if (fig.userData.head) fig.userData.head.rotation.z = 0
      if (life) {
        life.noBlink = false
        life.lockFace = false
      }
      fig.userData.setExpression?.({ kind: fig.userData.baseKind })
    }
  }

  // --- The watcher ---
  function placeWatcher() {
    const px = player.position.x - O.x
    const pz = player.position.z - O.z
    camera.getWorldDirection(fwd)
    const others = ctx.nodes()
    let best = null
    let bestScore = -1e9
    for (const s of SPOTS) {
      const dx = s.x - px
      const dz = s.z - pz
      const d = Math.hypot(dx, dz)
      if (d < 6 || d > 24) continue
      if (others.some((n) => Math.hypot(n.x - s.x, n.z - s.z) < 1.6)) continue
      // Prefer the edge of the view: visible if you glance, not dead centre.
      const dot = (dx * fwd.x + dz * fwd.z) / d
      const edge = 1 - Math.abs(dot - 0.72) * 1.6
      const score = edge + Math.random() * 0.5 - (stage >= 3 ? d * 0.04 : 0)
      if (score > bestScore) {
        bestScore = score
        best = s
      }
    }
    return best
  }
  function summon(force = false, spot = null) {
    if (w) return false
    const s = spot ?? placeWatcher()
    if (!s) return false
    w = { state: 'in', t: 0, look: 0, ttl: rnd(9, 15), x: s.x, z: s.z, yaw: 0, noticed: false, force }
    watcher.g.position.set(s.x, 0, s.z)
    watcher.g.visible = true
    watcher.fig.scale.copy(watcher.base)
    ctx.dip(false)
    return true
  }
  function banish(loud) {
    if (!w || w.state === 'out') return
    w.state = 'out'
    w.t = 0
    const wx = O.x + w.x
    const wz = O.z + w.z
    shade.burst(loud ? 150 : 60, (p) => {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * 0.32
      p.x = wx + Math.cos(a) * r
      p.y = 0.15 + Math.random() * 2.1
      p.z = wz + Math.sin(a) * r
      const s = loud ? 0.6 + Math.random() * 1.6 : 0.2 + Math.random() * 0.4
      p.vx = Math.cos(a) * s
      p.vz = Math.sin(a) * s
      p.vy = (Math.random() - 0.3) * (loud ? 1.4 : 0.4)
      p.life = 0.8 + Math.random() * 1.2
    })
    if (loud) {
      const d = Math.hypot(wx - player.position.x, wz - player.position.z)
      sfx.shadowVanish(clamp01(1.25 - d / 26))
      ctx.dip(false)
      ctx.addStress(SHIFT.stress.watcher)
    }
  }
  function updateWatcher(dt) {
    if (!w) {
      if (stage >= 2 && !seq) {
        watcherAt -= dt * (stage >= 3 ? 1.8 : 1)
        if (watcherAt <= 0) {
          summon()
          watcherAt = rnd(F.watcher.every[0], F.watcher.every[1])
        }
      }
      return
    }
    w.t += dt
    const g = watcher.g
    const n = watcher.nodes
    const px = player.position.x - O.x
    const pz = player.position.z - O.z
    const dx = px - w.x
    const dz = pz - w.z
    const dist = Math.hypot(dx, dz)
    // It always faces you. Slowly.
    const want = Math.atan2(dx, dz)
    w.yaw += Math.atan2(Math.sin(want - w.yaw), Math.cos(want - w.yaw)) * Math.min(1, dt * (w.state === 'in' ? 20 : 1.4))
    g.rotation.y = w.yaw
    // Pose: hunched, head low, a slow sway and a breath that is slightly too long.
    const sway = Math.sin(t * 0.7) * 0.035
    const breathe = Math.sin(t * 1.1)
    if (n.Spine1) n.Spine1.rotation.set(0.1 + breathe * 0.012, 0, sway)
    if (n.Spine2) n.Spine2.rotation.set(0.14 + breathe * 0.02, 0, sway * 0.6)
    const tilt = w.noticed ? 0.5 : 0.12 + Math.sin(t * 0.4) * 0.06
    if (n.Neck1) {
      n.Neck1.rotation.x = 0.2
      n.Neck1.rotation.z += (tilt - n.Neck1.rotation.z) * Math.min(1, dt * (w.noticed ? 14 : 1.5))
      // At panic the head stutters.
      if (stage >= 3 && Math.random() < dt * 5) n.Neck1.rotation.z += (Math.random() - 0.5) * 0.5
    }
    for (const [arm, s] of [[n.ArmR1, -1], [n.ArmL1, 1]]) {
      if (!arm) continue
      arm.rotation.x = 0.16 + breathe * 0.02 + (w.noticed ? Math.sin(t * 23 + s) * 0.03 : 0)
      arm.rotation.z = s * (0.07 + Math.sin(t * 0.9 + s) * 0.02)
    }
    for (let i = 0; i < watcher.fingers.length; i++) {
      const f = watcher.fingers[i]
      f.rotation.z = f.userData.base + Math.sin(t * 2.1 + i * 1.7) * 0.05
      f.rotation.x = Math.max(0, Math.sin(t * 1.3 + i * 0.9)) * 0.35 + (w.noticed ? 0.3 : 0)
    }
    watcher.halo.opacity = 0.3 + Math.sin(t * 9) * 0.06 + (w.noticed ? 0.3 : 0)

    // Smoke shedding off it.
    shedAcc += dt * (w.noticed ? 46 : 20)
    if (shedAcc >= 1) {
      const k = Math.floor(shedAcc)
      shedAcc -= k
      const wx = O.x + w.x
      const wz = O.z + w.z
      shade.burst(k, (p) => {
        const a = Math.random() * Math.PI * 2
        p.x = wx + Math.cos(a) * 0.28
        p.y = 0.1 + Math.random() * 2.2
        p.z = wz + Math.sin(a) * 0.28
        p.vx = Math.cos(a) * 0.12
        p.vz = Math.sin(a) * 0.12
        p.vy = -0.15 - Math.random() * 0.25
        p.life = 0.7 + Math.random() * 0.9
      })
    }

    if (w.state === 'in') {
      const u = clamp01(w.t / 0.3)
      watcher.fig.scale.set(watcher.base.x, watcher.base.y * (0.86 + 0.14 * u), watcher.base.z)
      if (u >= 1) w.state = 'idle'
    } else if (w.state === 'out') {
      // Pulled thin and upward, then gone.
      const u = clamp01(w.t / 0.42)
      const k = 1 - u * u
      watcher.fig.scale.set(watcher.base.x * k, watcher.base.y * (1 + u * 0.35), watcher.base.z * k)
      if (u >= 1) {
        g.visible = false
        w = null
      }
      return
    } else {
      // Are you looking at it? (chest height, clear line of sight)
      camera.getWorldPosition(cam)
      camera.getWorldDirection(fwd)
      tmp.set(O.x + w.x, 1.45, O.z + w.z).sub(cam)
      const d3 = tmp.length()
      const dot = tmp.dot(fwd) / Math.max(0.001, d3)
      const seen = dot > 0.972 && !ctx.onCamera?.() && ctx.los(cam.x, cam.y, cam.z, O.x + w.x, 1.45, O.z + w.z)
      if (seen) {
        if (!w.noticed) {
          w.noticed = true
          w.state = 'seen'
          sfx.shadowNotice(clamp01(1.3 - dist / 24))
        }
        w.look += dt
      } else w.look = Math.max(0, w.look - dt * 0.5)
      if (w.look > F.watcher.look || dist < F.watcher.near) banish(true)
      else if ((w.t > w.ttl || (stage < 2 && !w.force)) && !seen) banish(false)
    }
  }

  // --- Crash out ---
  // { final, onDark, onWake, onEnd }: the fall, the dark, then either the end of the shift
  // (final) or coming round on the floor.
  function crash(opts = {}) {
    if (seq) return
    seq = { ...opts, phase: 'fall', t: 0, hit: false, dark: false }
    ctx.freeze(true)
    sfx.scream()
    hud.flash('red')
    banish(false)
  }
  const FALL = 1.25
  const WAKE = 2.8
  function updateCrash(dt) {
    const s = seq
    s.t += dt
    if (s.phase === 'fall') {
      const u = clamp01(s.t / FALL)
      // Knees go first, then the floor comes up fast; a small bounce on impact.
      const g = u < 0.72 ? Math.pow(u / 0.72, 2.2) : 1 - Math.sin(((u - 0.72) / 0.28) * Math.PI) * 0.05
      s.drop = g
      s.roll = g * 1.18
      lids = smooth(0.5, 1, u) * 0.9
      setMuffle(u * 0.8)
      if (!s.hit && u >= 0.72) {
        s.hit = true
        sfx.bodyFall()
        hud.shake()
        camera.getWorldPosition(cam)
        floorDust.burst(34, (p) => {
          const a = Math.random() * Math.PI * 2
          p.x = cam.x + Math.cos(a) * 0.3
          p.y = player.position.y + 0.04 + Math.random() * 0.1
          p.z = cam.z + Math.sin(a) * 0.3
          p.vx = Math.cos(a) * (0.5 + Math.random())
          p.vz = Math.sin(a) * (0.5 + Math.random())
          p.vy = 0.15 + Math.random() * 0.4
        })
      }
      if (u >= 1) {
        s.phase = 'out'
        s.t = 0
        s.len = s.final ? 1.7 : 2.5
        lids = 1
        setMuffle(1)
        sfx.tinnitus(s.len + 1)
        hud.crashText(true, 'CRASH OUT', s.final ? 'The fear took you.' : 'You blacked out.')
      }
    } else if (s.phase === 'out') {
      lids = 1
      if (!s.dark && s.t > 0.5) {
        s.dark = true
        s.onDark?.()
      }
      if (s.t >= s.len) {
        if (s.final) {
          const end = s.onEnd
          hud.crashText(false)
          setMuffle(0)
          seq = null
          ctx.freeze(false)
          end?.()
          return
        }
        s.phase = 'wake'
        s.t = 0
        hud.crashText(false)
        sfx.wakeGasp()
        s.onWake?.()
      }
    } else {
      const u = clamp01(s.t / WAKE)
      // Eyelids: a crack of light, shut again, half open, a blink, then open.
      lids =
        u < 0.16 ? lerp(1, 0.6, u / 0.16)
        : u < 0.27 ? lerp(0.6, 1, (u - 0.16) / 0.11)
        : u < 0.46 ? lerp(1, 0.32, (u - 0.27) / 0.19)
        : u < 0.54 ? lerp(0.32, 0.8, (u - 0.46) / 0.08)
        : lerp(0.8, 0, smooth(0.54, 0.8, u))
      setMuffle(lerp(0.75, 0, smooth(0.1, 0.7, u)))
      // Lie there a moment, then push up off the carpet with a wobble.
      const r = smooth(0.34, 1, u)
      s.drop = 1 - r
      s.roll = (1 - r) * 1.18 + Math.sin(r * Math.PI * 2) * 0.06 * (1 - r)
      if (!COARSE) setFilter(u < 0.85 ? `blur(${(lerp(7, 0, smooth(0.1, 0.85, u))).toFixed(1)}px)` : '')
      if (u >= 1) {
        const end = s.onEnd
        seq = null
        lids = 0
        setFilter('')
        ctx.freeze(false)
        // You come round calmer: take the stage straight from the meter (no hysteresis, no sting).
        stage = 0
        while (stage < 3 && stress >= F.stages[stage]) stage++
        end?.()
      }
    }
  }

  function reset() {
    stage = 0
    stress = 0
    beat = 0
    nextBeat = 0
    breathAt = 0
    lightK = 1
    tint = 0
    gazeT = 0
    gaze = 0
    gazeHint = false
    hinted = [false, false, false, false]
    glitch = null
    glitchAt = rnd(6, 12)
    seq = null
    lids = 0
    w = null
    watcher.g.visible = false
    watcherAt = rnd(5, 10)
    dread.intensity = 0
    setMuffle(0)
    setFilter('')
    if (camera.zoom !== 1) {
      camera.zoom = 1
      camera.updateProjectionMatrix()
    }
    zoomShown = 1
    hud.crashText(false)
    hud.setFear({ stage: 0, name: F.names[0], beat: 0, gaze: 0, lids: 0, panic: 0 })
  }

  return {
    get stage() {
      return stage
    },
    // True while the crash-out sequence owns the player (no input, no stress, no events).
    get busy() {
      return !!seq
    },
    get lightK() {
      return lightK
    },
    // Hall lights sink further than the room's: the dark creeps in from the far end.
    get hallK() {
      return lightK * (1 - 0.3 * tint)
    },
    get tremor() {
      return stage === 0 ? 0 : clamp01(0.18 + fearU() * 0.95)
    },
    get lower() {
      return seq ? clamp01(seq.drop ?? 1) : 0
    },
    reset,
    crash,
    tag,
    // Fill-light colour and reflections follow the stage (call after the room's own light pass).
    applyLights(hemi, k) {
      if (!hemiSaved) {
        hemiBase.copy(hemi.color)
        hemiSaved = true
      }
      const panic = smooth(F.stages[2] - 5, 100, stress)
      hemi.color.copy(hemiBase).lerp(hemiCold, tint * 0.55).lerp(hemiPanic, panic * 0.5)
      scene.environmentIntensity = 0.28 * (1 - 0.45 * tint)
      // The watcher glows faintly; otherwise the light is your own pulse at panic.
      if (w && watcher.g.visible) {
        dread.position.set(O.x + w.x + Math.sin(w.yaw) * 0.5, 2.05, O.z + w.z + Math.cos(w.yaw) * 0.5)
        dread.intensity = (1.1 + Math.sin(t * 11) * 0.25 + (w.noticed ? 2.2 : 0)) * (k > 0.5 ? 1 : 1.6)
      } else {
        camera.getWorldPosition(cam)
        dread.position.copy(cam)
        dread.intensity = beat * panic * 2.4
      }
    },
    update(dt, { stress: v, over, firstPerson }) {
      t += dt
      stress = v
      // Stage, with a little hysteresis so it does not chatter at a threshold.
      let s = stage
      while (s < 3 && v >= F.stages[s]) s++
      while (s > 0 && v < F.stages[s - 1] - F.leave) s--
      if (s !== stage && !seq && !over) {
        const up = s > stage
        stage = s
        hud.fearPop(stage, F.names[stage], up)
        if (up) {
          sfx.fearSting(stage)
          if (stage >= 2) {
            ctx.dip(stage >= 3)
            for (const n of ctx.nodes()) tag(n)
          }
          hud.toast(['', 'Fear is rising! ' + fixHint(), 'You are SHAKEN. ' + fixHint(), 'PANIC! ' + fixHint()][stage], stage >= 2 ? 'bad' : 'gold')
          hintAt = t + 25
        } else sfx.sigh(1, 0.5)
      }
      // While fear stays up, repeat how to bring it down every 25 s.
      if (stage >= 1 && !seq && !over && t > hintAt) {
        hintAt = t + 25
        hud.toast('Fear is high. ' + fixHint(), stage >= 2 ? 'bad' : 'gold')
      }
      const u = fearU()
      const panic = smooth(F.stages[2] - 5, 100, v)

      // Heartbeat: paced by fear; everything that pulses reads `beat`.
      beat = Math.max(0, beat - dt * 3.2)
      nextBeat -= dt
      const racing = seq?.phase === 'fall'
      if ((stage >= 1 || seq) && nextBeat <= 0 && !over) {
        const slow = seq && seq.phase !== 'fall'
        sfx.heartbeat(slow ? 0.5 : racing ? 1 : 0.22 + u * 0.78)
        beat = 1
        nextBeat = slow ? 1.15 : racing ? 0.3 : lerp(1.08, 0.46, u)
      }
      // Breathing: in, out, faster and shakier as it builds. Fog on the way out.
      if (stage >= 1 && !seq && !over) {
        breathAt -= dt
        if (breathAt <= 0) {
          const period = lerp(3.5, 1.2, u)
          sfx.breath(breathIn ? 'in' : 'out', u, 0.3 + u * 0.7)
          breathAt = period * (breathIn ? 0.42 : 0.58)
          if (!breathIn && stage >= 2 && firstPerson) {
            camera.getWorldPosition(cam)
            camera.getWorldDirection(fwd)
            mist.burst(8 + Math.round(u * 6), (p) => {
              p.x = cam.x + fwd.x * 0.3 + (Math.random() - 0.5) * 0.05
              p.y = cam.y - 0.11 + (Math.random() - 0.5) * 0.03
              p.z = cam.z + fwd.z * 0.3 + (Math.random() - 0.5) * 0.05
              const sp = 0.5 + Math.random() * 0.5
              p.vx = fwd.x * sp + (Math.random() - 0.5) * 0.16 + player.velocity.x * 0.5
              p.vy = fwd.y * sp - 0.05 + (Math.random() - 0.5) * 0.1
              p.vz = fwd.z * sp + (Math.random() - 0.5) * 0.16 + player.velocity.z * 0.5
            })
          }
          breathIn = !breathIn
        }
      }

      // The room dims and cools; at panic it also swells and sinks with a slow breath.
      const wantK = 1 - (stage >= 1 ? 0.05 : 0) - smooth(F.stages[1], F.stages[2], v) * 0.1 - panic * (0.1 + Math.sin(t * 1.9) * 0.05)
      lightK += (wantK - lightK) * Math.min(1, dt * 1.6)
      tint += (smooth(F.stages[1] - 8, F.stages[2] + 10, v) - tint) * Math.min(1, dt * 1.2)

      // Motes at the edge of sight, embers at panic.
      if (stage >= 2 && !seq && !over) {
        camera.getWorldPosition(cam)
        spawnAcc += dt * (stage >= 3 ? 30 : 11)
        if (spawnAcc >= 1) {
          const k = Math.floor(spawnAcc)
          spawnAcc -= k
          shade.burst(k, (p) => {
            const a = Math.random() * Math.PI * 2
            const r = 1.3 + Math.random() * 2.6
            p.x = cam.x + Math.cos(a) * r
            p.y = player.position.y + 0.2 + Math.random() * 2.5
            p.z = cam.z + Math.sin(a) * r
            // Drifting in toward you.
            p.vx = -Math.cos(a) * (0.1 + Math.random() * 0.2)
            p.vz = -Math.sin(a) * (0.1 + Math.random() * 0.2)
            p.vy = (Math.random() - 0.4) * 0.15
          })
        }
        if (stage >= 3) {
          cinderAcc += dt * 7
          if (cinderAcc >= 1) {
            cinderAcc -= 1
            cinders.burst(1, (p) => {
              const a = Math.random() * Math.PI * 2
              const r = 0.9 + Math.random() * 2.2
              p.x = cam.x + Math.cos(a) * r
              p.y = player.position.y + 0.1 + Math.random() * 1.2
              p.z = cam.z + Math.sin(a) * r
              p.vy = 0.2 + Math.random() * 0.3
              p.vx = (Math.random() - 0.5) * 0.2
              p.vz = (Math.random() - 0.5) * 0.2
            })
          }
        }
      }

      // Holding an anomaly's gaze.
      const desk = ctx.deskNode()
      let locked = false
      if (desk && desk.data.anomaly && desk.alive && desk.dissolve <= 0 && !seq && !over) {
        camera.getWorldPosition(cam)
        camera.getWorldDirection(fwd)
        tmp.set(O.x + desk.x, 1.62, O.z + desk.z).sub(cam)
        const d = tmp.length()
        locked = d < 7 && tmp.dot(fwd) / Math.max(0.001, d) > 0.972
      }
      gazeT = locked ? gazeT + dt : Math.max(0, gazeT - dt * 2.5)
      const pulling = gazeT > F.eyeContactAfter
      gaze += ((pulling ? clamp01((gazeT - F.eyeContactAfter) / 2.5 + 0.35) : 0) - gaze) * Math.min(1, dt * 3)
      if (pulling) {
        ctx.addStress(SHIFT.stress.eyeContact * dt)
        gazeWhisper -= dt
        if (gazeWhisper <= 0) {
          sfx.whisper()
          gazeWhisper = rnd(1.8, 3.2)
        }
        if (!gazeHint) {
          gazeHint = true
          hud.toast('Do not hold its gaze.', 'bad')
        }
      }

      // A face that tears for a blink (innocents only: anomalies have their own).
      if (glitch) {
        glitch.t -= dt
        if (glitch.t <= 0) {
          const n = glitch.node
          const ft = n.falseTell
          n.fig.userData.setExpression?.({ kind: ft?.on ? (ft.kind === 'stare' ? 'wide' : 'grin') : n.fig.userData.baseKind })
          glitch = null
        }
      } else if (stage >= 2 && !seq && !over) {
        glitchAt -= dt * (stage >= 3 ? 1.7 : 1)
        if (glitchAt <= 0) {
          glitchAt = rnd(7, 15)
          if (desk && !desk.data.anomaly && desk.alive && desk.dissolve <= 0 && desk.speed < 0.1) {
            desk.fig.userData.setExpression?.({ kind: 'hollow' })
            glitch = { node: desk, t: stage >= 3 ? 0.22 : 0.12 }
            sfx.faceGlitch()
          }
        }
      }
      for (const n of ctx.nodes()) applyTell(n)

      updateWatcher(dt)
      // It is in your head, not in the room: no camera has ever recorded it.
      if (w) watcher.g.visible = !ctx.onCamera?.()
      if (seq) updateCrash(dt)

      // Camera: a seasick sway at panic, a tiny push-in on each beat and when something
      // holds your eyes, and the fall itself. The rig re-aims the camera every frame, so
      // these are applied on top and never accumulate.
      const sway = panic * (Math.sin(t * 0.9) * 0.016 + Math.sin(t * 2.3 + 1) * 0.007)
      const roll = sway + (seq ? seq.roll ?? 0 : 0)
      if (roll) camera.rotateZ(roll)
      if (seq?.drop) camera.position.y -= seq.drop * 1.12
      const zoom = 1 + beat * (0.004 + panic * 0.01) + gaze * 0.06
      if (Math.abs(zoom - zoomShown) > 0.0005) {
        zoomShown = zoom
        camera.zoom = zoom
        camera.updateProjectionMatrix()
      }
      // Colour drains at panic (desktop only: a filter on a full-screen canvas is too heavy for phones).
      if (!COARSE && !(seq && seq.phase === 'wake')) setFilter(stage >= 3 && !over ? 'saturate(0.62) contrast(1.06)' : '')

      hud.setFear({ stage, name: F.names[stage], beat: stage >= 1 || seq ? beat : 0, gaze, lids, panic })
    },
    // Dev.
    testWatcher: (x, z) => summon(true, x === undefined ? null : { x, z }),
    los: (...a) => ctx.los(...a),
    debug: () => ({ stage, stress, lightK, tint, gaze, lids, seq: seq && { phase: seq.phase, t: seq.t }, watcher: w && { ...w } }),
  }
}
