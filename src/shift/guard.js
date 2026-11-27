// The gate guard: stands at the boarding-pass check in the fenced exit lane between the
// X-ray hall and the waiting area. Every passenger that finished screening stops at the
// yellow mark, the guard sweeps them with a handheld scanner and checks their desk record
// (ID scanned? check-in photo taken? boarding pass handed over?). A clean record gets a
// green stamp and the barrier lifts; skipped desk steps get a whistle, a red alarm, an
// itemised fine deducted from the player's cash and a stamped ticket.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { SHIFT } from '../config.js'
import { rbox } from '../lobby/kit.js'
import { neon, solidBox } from '../propkit.js'
import { spawnPassenger, updatePassenger, walkTo } from './passengers.js'
import { guardLook } from './staff.js'
import * as P from './paint.js'

export const GUARD_POST = { x: 6.3, z: 16.95 } // where the guard stands
export const GUARD_STOP = { x: 6.3, z: 16.0 } // the yellow mark passengers stop on
const PODIUM = { x: 7.45, z: 16.95 }
const BARRIER = { x: 8.55, z: 14.98 }

const mat = (color, roughness = 0.5, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })
const tex = (c) => {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

// --- Canvas painters ------------------------------------------------------------------
function paintTablet(c, mode, progress = 0, lines = [], t = 0) {
  const g = c.getContext('2d')
  const w = c.width
  const h = c.height
  const tone = mode === 'ok' ? '#22c55e' : mode === 'bad' ? '#ef4444' : '#38bdf8'
  g.fillStyle = '#04070f'
  g.fillRect(0, 0, w, h)
  g.fillStyle = tone
  g.globalAlpha = 0.18
  g.fillRect(0, 0, w, 46)
  g.globalAlpha = 1
  g.fillStyle = tone
  g.font = '800 26px Fredoka, sans-serif'
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.fillText('BOARDING PASS CHECK', 14, 24)
  g.fillRect(0, 46, w, 3)
  g.textAlign = 'center'
  if (mode === 'idle') {
    g.globalAlpha = 0.55 + 0.45 * Math.sin(t * 3)
    g.font = '700 34px Fredoka, sans-serif'
    g.fillText('STEP FORWARD', w / 2, h * 0.5)
    g.globalAlpha = 1
    g.font = '600 20px Fredoka, sans-serif'
    g.fillStyle = '#7d8aa6'
    g.fillText('papers ready please', w / 2, h * 0.72)
  } else if (mode === 'scan') {
    g.font = '800 34px Fredoka, sans-serif'
    g.fillText('CHECKING RECORD', w / 2, h * 0.42)
    g.fillStyle = 'rgba(56,189,248,0.2)'
    g.fillRect(w * 0.1, h * 0.6, w * 0.8, 26)
    g.fillStyle = tone
    g.fillRect(w * 0.1, h * 0.6, w * 0.8 * progress, 26)
    g.font = '600 18px Fredoka, sans-serif'
    g.fillText('ID  ·  PHOTO  ·  PASS', w / 2, h * 0.86)
  } else if (mode === 'ok') {
    g.font = '900 76px Fredoka, sans-serif'
    g.fillText('✓', w / 2, h * 0.4)
    g.font = '800 34px Fredoka, sans-serif'
    g.fillText('CLEARED', w / 2, h * 0.72)
  } else {
    g.font = '900 60px Fredoka, sans-serif'
    g.fillText('✗ VIOLATION', w / 2, h * 0.3)
    g.font = '700 22px Fredoka, sans-serif'
    g.textAlign = 'left'
    lines.slice(0, 3).forEach((l, i) => g.fillText(`• ${l}`, 22, h * 0.54 + i * 30))
  }
  // Scanlines.
  g.fillStyle = 'rgba(0,0,0,0.16)'
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1)
}

function paintSign(c) {
  const g = c.getContext('2d')
  const w = c.width
  const h = c.height
  const gr = g.createLinearGradient(0, 0, 0, h)
  gr.addColorStop(0, '#162a5a')
  gr.addColorStop(1, '#0c1838')
  g.fillStyle = gr
  g.fillRect(0, 0, w, h)
  g.strokeStyle = '#ffd21f'
  g.lineWidth = 8
  g.strokeRect(6, 6, w - 12, h - 12)
  g.fillStyle = '#ffd21f'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '900 64px Fredoka, sans-serif'
  g.fillText('GATE GUARD', w / 2, h * 0.38)
  g.fillStyle = '#ffffff'
  g.font = '700 38px Fredoka, sans-serif'
  g.fillText('BOARDING PASS CHECK', w / 2, h * 0.72)
}

function paintStopMark(c) {
  const g = c.getContext('2d')
  const w = c.width
  const h = c.height
  g.clearRect(0, 0, w, h)
  g.fillStyle = 'rgba(255, 210, 31, 0.92)'
  g.fillRect(0, 0, w, 16)
  g.fillRect(0, h - 16, w, 16)
  g.fillRect(0, 0, 16, h)
  g.fillRect(w - 16, 0, 16, h)
  g.fillStyle = 'rgba(255, 210, 31, 0.95)'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '900 54px Fredoka, sans-serif'
  g.fillText('STOP HERE', w / 2, h / 2)
}

function paintBang(c) {
  const g = c.getContext('2d')
  g.clearRect(0, 0, 128, 128)
  g.fillStyle = '#e11d2e'
  g.beginPath()
  g.arc(64, 64, 58, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = '#fff'
  g.lineWidth = 7
  g.stroke()
  g.fillStyle = '#fff'
  g.font = '900 86px Fredoka, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('!', 64, 70)
}

function glowTex() {
  const c = P.canvas(128, 128)
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, 'rgba(255,60,60,0.95)')
  gr.addColorStop(0.5, 'rgba(255,30,30,0.35)')
  gr.addColorStop(1, 'rgba(255,0,0,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 128, 128)
  return tex(c)
}

export function createGuard(root, ctx) {
  const { O, sfx, hud, emitters, pay, say, addStress, onFined, isLive, fineScale } = ctx
  const F = SHIFT.guard
  const W = (x, y, z) => ({ x: O.x + x, y: O.y + y, z: O.z + z })
  const g = new Group()
  root.add(g)
  const add = (geo, m, x, y, z, { parent = g, rx = 0, ry = 0, rz = 0, shadow = true } = {}) => {
    const mesh = new Mesh(geo, m)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, ry, rz)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const navy = mat('#1c2a52', 0.55, 0.1)
  const steel = mat('#aab2c2', 0.35, 0.7)
  const black = mat('#101218', 0.5, 0.2)
  const white = mat('#eef1f6', 0.5)

  // --- Podium with tablet, stamp, lamps ---
  const pod = new Group()
  pod.position.set(PODIUM.x, 0, PODIUM.z)
  g.add(pod)
  add(rbox(1.0, 0.98, 0.56, 0.03), navy, 0, 0.49, 0, { parent: pod })
  add(rbox(1.06, 0.05, 0.62, 0.02), white, 0, 1.0, 0, { parent: pod })
  add(new BoxGeometry(0.9, 0.03, 0.02), mat('#ffd21f', 0.4), 0, 0.82, -0.285, { parent: pod, shadow: false })
  add(new BoxGeometry(0.9, 0.03, 0.02), mat('#ffd21f', 0.4), 0, 0.2, -0.285, { parent: pod, shadow: false })
  // Tablet on a stand, tilted to face the guard (south, +z is behind the podium for the passenger).
  const tabC = P.canvas(384, 240)
  const tabTex = tex(tabC)
  const tablet = new Group()
  tablet.position.set(-0.12, 1.03, -0.02)
  tablet.rotation.x = -0.35
  pod.add(tablet)
  add(rbox(0.46, 0.3, 0.025, 0.02), black, 0, 0.16, 0, { parent: tablet })
  add(new PlaneGeometry(0.42, 0.26), new MeshBasicMaterial({ map: tabTex, toneMapped: false }), 0, 0.16, -0.0135, { parent: tablet, ry: Math.PI, shadow: false })
  add(new BoxGeometry(0.05, 0.16, 0.03), steel, 0, 0.05, 0.02, { parent: tablet })
  // Stamp + ink pad, ticket stub, wand dock.
  const stamp = new Group()
  stamp.position.set(0.28, 1.03, 0.04)
  pod.add(stamp)
  add(new CylinderGeometry(0.045, 0.045, 0.02, 16), mat('#6b1d1d', 0.6), 0, 0.01, 0, { parent: stamp })
  const stampHead = new Group()
  stamp.add(stampHead)
  add(new CylinderGeometry(0.03, 0.035, 0.05, 14), mat('#2a2f3a', 0.4, 0.3), 0, 0.07, 0, { parent: stampHead })
  add(new SphereGeometry(0.03, 12, 8), mat('#b3261e', 0.4), 0, 0.115, 0, { parent: stampHead })
  add(new BoxGeometry(0.16, 0.003, 0.08), white, 0.0, 1.028, -0.12, { parent: pod, ry: 0.2, shadow: false })
  // Status lamps on a bar across the podium front: red / green.
  const lampRed = neon('#ff2a2a', 0.2)
  const lampGreen = neon('#3dff6e', 0.2)
  lampRed.userData.unique = lampGreen.userData.unique = true
  add(new BoxGeometry(0.34, 0.07, 0.04), black, 0, 0.9, -0.29, { parent: pod })
  add(new CylinderGeometry(0.025, 0.025, 0.02, 14), lampRed, -0.08, 0.9, -0.315, { parent: pod, rx: Math.PI / 2, shadow: false })
  add(new CylinderGeometry(0.025, 0.025, 0.02, 14), lampGreen, 0.08, 0.9, -0.315, { parent: pod, rx: Math.PI / 2, shadow: false })
  solidBox(0.5, 0.5, 0.28, O.x + PODIUM.x, O.y + 0.5, O.z + PODIUM.z)

  // --- Rotating beacon on a post beside the guard ---
  const beacon = new Group()
  beacon.position.set(GUARD_POST.x - 0.85, 0, GUARD_POST.z)
  g.add(beacon)
  add(new CylinderGeometry(0.1, 0.12, 0.06, 14), black, 0, 0.03, 0, { parent: beacon })
  add(new CylinderGeometry(0.025, 0.025, 1.3, 10), steel, 0, 0.7, 0, { parent: beacon })
  add(new CylinderGeometry(0.075, 0.075, 0.12, 16), black, 0, 1.4, 0, { parent: beacon })
  const beaconM = new MeshStandardMaterial({ color: '#7a0f16', emissive: '#ff1a1a', emissiveIntensity: 0.1, transparent: true, opacity: 0.9, roughness: 0.2 })
  beaconM.userData.unique = true
  add(new SphereGeometry(0.1, 16, 12), beaconM, 0, 1.52, 0, { parent: beacon, shadow: false })
  const beaconSpin = new Group()
  beaconSpin.position.set(0, 1.52, 0)
  beacon.add(beaconSpin)
  const fanM = new MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  fanM.userData.unique = true
  const fan = add(new PlaneGeometry(2.4, 0.26), fanM, 1.25, 0, 0, { parent: beaconSpin, shadow: false })
  fan.rotation.x = -Math.PI / 2
  solidBox(0.14, 0.7, 0.14, O.x + GUARD_POST.x - 0.85, O.y + 0.7, O.z + GUARD_POST.z)

  // --- Hanging sign above the checkpoint ---
  const signC = P.canvas(512, 160)
  paintSign(signC)
  const signTex = tex(signC)
  const sign = new Group()
  sign.position.set(GUARD_STOP.x - 0.9, 2.85, 16.1)
  sign.rotation.y = Math.PI / 2
  g.add(sign)
  add(new BoxGeometry(1.7, 0.56, 0.05), black, 0, 0, 0, { parent: sign })
  for (const f of [-1, 1]) add(new PlaneGeometry(1.64, 0.5), new MeshBasicMaterial({ map: signTex, toneMapped: false }), 0, 0, f * 0.027, { parent: sign, ry: f < 0 ? Math.PI : 0, shadow: false })
  for (const x of [-0.7, 0.7]) add(new CylinderGeometry(0.008, 0.008, 1.1, 6), steel, x, 0.8, 0, { parent: sign, shadow: false })

  // --- Floor mark ---
  const markC = P.canvas(512, 256)
  paintStopMark(markC)
  const markM = new MeshBasicMaterial({ map: tex(markC), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  add(new PlaneGeometry(1.5, 0.75), markM, GUARD_STOP.x, 0.012, GUARD_STOP.z, { rx: -Math.PI / 2, shadow: false })
  // Alarm glow on the floor under the passenger (pulses red on a violation).
  const alarmM = new MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false })
  alarmM.userData.unique = true
  add(new PlaneGeometry(2.6, 2.6), alarmM, GUARD_STOP.x, 0.02, GUARD_STOP.z, { rx: -Math.PI / 2, shadow: false })

  // --- Swing barrier across the lane (arm lowered while a passenger is held) ---
  const barrier = new Group()
  barrier.position.set(BARRIER.x, 0.95, BARRIER.z)
  g.add(barrier)
  add(new BoxGeometry(0.2, 0.95, 0.2), navy, 0, -0.475, 0, { parent: g, shadow: true }).position.set(BARRIER.x, 0.475, BARRIER.z)
  add(new SphereGeometry(0.09, 12, 8), steel, 0, 0, 0, { parent: barrier })
  for (let i = 0; i < 8; i++) add(new BoxGeometry(0.06, 0.07, 0.29), i % 2 ? white : mat('#e11d2e', 0.5), 0, 0, 0.2 + i * 0.28, { parent: barrier })
  const tipM = neon('#ff2a2a', 0.4)
  tipM.userData.unique = true
  add(new SphereGeometry(0.04, 10, 8), tipM, 0, 0.06, 2.4, { parent: barrier, shadow: false })
  let barrierK = 0 // 0 = down (closed), 1 = raised
  let barrierWant = 1

  // --- The guard ---
  const look = { ...guardLook(4242, 'guard'), prop: 'none' } // the scanner is modelled below
  const node = spawnPassenger(g, { look, anomaly: null, seed: 4242, name: 'GUARD', voice: 0.9, persona: 'stern' }, GUARD_POST)
  node.fig.scale.multiplyScalar(1.07)
  node.yaw = Math.PI
  node.faceYaw = Math.PI
  node.tilt = 1e-4 // hand-posed: the walk animator stays off
  node.hit.visible = false
  const N = node.fig.nodes
  // Handheld scanner in the left hand.
  const wand = new Group()
  wand.position.set(-0.4, -2.6, 0.2)
  N.ArmL1.add(wand)
  add(rbox(0.3, 0.95, 0.3, 0.06), black, 0, -0.1, 0.2, { parent: wand, shadow: false })
  add(rbox(0.34, 0.5, 0.34, 0.08), mat('#ffd21f', 0.4), 0, 0.5, 0.2, { parent: wand, shadow: false })
  const wandGlow = neon('#7dff9a', 0.3)
  wandGlow.userData.unique = true
  add(new BoxGeometry(0.26, 0.1, 0.05), wandGlow, 0, 0.55, 0.4, { parent: wand, shadow: false })
  // Radio on the vest + a name badge: tiny details that read at desk distance.
  add(rbox(0.5, 0.8, 0.3, 0.06), black, 1.1, 0.4, 0.62, { parent: N.Spine1, shadow: false })
  add(new BoxGeometry(0.5, 0.3, 0.06), white, -0.65, 1.7, 0.62, { parent: N.Spine1, shadow: false })

  // Alert sprite over the passenger.
  const bangC = P.canvas(128, 128)
  paintBang(bangC)
  const bang = new Sprite(new SpriteMaterial({ map: tex(bangC), transparent: true, depthWrite: false, depthTest: false }))
  bang.visible = false
  bang.renderOrder = 20

  // Scan beam from the wand to the passenger.
  const beamM = new MeshBasicMaterial({ color: '#7dff9a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  beamM.userData.unique = true
  const beam = new Mesh(new CylinderGeometry(0.02, 0.2, 1, 14, 1, true), beamM)
  beam.visible = false
  root.add(beam)

  // --- Job queue ---
  let job = null
  const queue = []
  const tabletState = { mode: 'idle', progress: 0, lines: [] }
  let tabletAcc = 0
  let time = 0
  const wandTip = new Vector3()
  const target = new Vector3()
  const mid = new Vector3()

  const alive = (j) => j.rec.node.alive && isLive(j.rec)
  function check(rec, done) {
    queue.push({ rec, done, phase: 'wait', t: 0, miss: [] })
    pump()
  }
  function pump() {
    if (job || !queue.length) return
    const j = queue.shift()
    if (!alive(j)) return pump()
    job = j
    j.phase = 'walk'
    barrierWant = 0
    sfx.beep?.(true)
    walkTo(j.rec.node, [{ x: GUARD_STOP.x - 1.8, z: 16.1 }, GUARD_STOP], () => {
      if (job !== j) return
      j.rec.node.faceYaw = 0 // facing the guard (south)
      j.phase = 'scan'
      j.t = 0
      sfx.wand()
      tabletState.mode = 'scan'
    })
  }
  function drop(rec) {
    const i = queue.findIndex((j) => j.rec === rec)
    if (i >= 0) queue.splice(i, 1)
    if (job?.rec === rec) release(true)
  }
  function release(aborted = false) {
    const j = job
    job = null
    barrierWant = 1
    bang.visible = false
    bang.parent?.remove(bang)
    beam.visible = false
    tabletState.mode = 'idle'
    if (j && !aborted && alive(j)) j.done()
    pump()
  }

  function evaluate(j) {
    const proc = j.rec.data.proc
    const miss = []
    if (proc) {
      if (!proc.scanned) miss.push(['ID never scanned', F.fine.id])
      if (!proc.photo) miss.push(['No check-in photo', F.fine.photo])
      if (!proc.pass) miss.push(['No boarding pass', F.fine.pass])
    }
    j.miss = miss
    const n = j.rec.node
    if (!miss.length) {
      j.phase = 'ok'
      j.t = 0
      tabletState.mode = 'ok'
      sfx.approve()
      sfx.stamp()
      stampHit()
      const p = W(n.x, 1.2, n.z)
      emitters.glints.burst(26, (q) => {
        const a = Math.random() * Math.PI * 2
        q.x = p.x + Math.cos(a) * 0.3
        q.y = p.y + Math.random() * 0.6
        q.z = p.z + Math.sin(a) * 0.3
        q.vx = Math.cos(a) * 1.1
        q.vz = Math.sin(a) * 1.1
        q.vy = 0.5 + Math.random() * 1.4
      })
      hud.say('Gate Guard', 'All in order. Have a good flight!', { voice: 0.55, hold: 1.6 })
    } else {
      j.phase = 'bad'
      j.t = 0
      j.stage = 0
      tabletState.mode = 'bad'
      tabletState.lines = miss.map(([k]) => k)
      sfx.whistle()
      sfx.alarm?.()
      hud.flash('red')
      hud.shake()
      n.g.add(bang)
      bang.position.set(0, 2.55, 0)
      bang.scale.setScalar(0.01)
      bang.visible = true
      hud.say('Gate Guard', `HOLD IT! ${miss.map(([k]) => k.toLowerCase()).join(', ')}!`, { voice: 0.5, hold: 2.4 })
      const p = W(n.x, 1.0, n.z)
      emitters.sparks.burst(40, (q) => {
        const a = Math.random() * Math.PI * 2
        q.x = p.x
        q.y = p.y + Math.random() * 1.2
        q.z = p.z
        q.vx = Math.cos(a) * 1.8
        q.vz = Math.sin(a) * 1.8
        q.vy = 0.5 + Math.random() * 1.5
      })
    }
  }

  let stampK = 0
  const stampHit = () => {
    stampK = 1
  }

  function issueFine(j) {
    const total = j.miss.reduce((s, [, v]) => s + v, 0)
    // The card shows the amounts at this shift's rate (pay() applies the same scale).
    const k = fineScale?.() ?? 1
    sfx.fine()
    hud.fineCard({ title: 'GATE GUARD FINE', lines: j.miss.map(([why, v]) => [why, Math.max(1, Math.round(v * k))]), total: Math.max(1, Math.round(total * k)) })
    pay(-total, 'Guard fine')
    onFined?.(total)
    addStress(F.stress)
    const n = j.rec.node
    say(n, j.miss.some(([k]) => k === 'No boarding pass') ? "Nobody gave me a boarding pass!" : 'Nobody told me that was needed...', 2.2)
  }

  function updateJob(dt) {
    const j = job
    if (!j) return
    if (!alive(j)) return release(true)
    j.t += dt
    const n = j.rec.node
    if (j.phase === 'scan') {
      tabletState.progress = Math.min(1, j.t / 1.7)
      // Beam from the wand tip to the passenger's chest.
      N.ArmL1.updateWorldMatrix(true, false)
      wand.getWorldPosition(wandTip)
      root.worldToLocal(wandTip)
      target.set(n.x, 1.15 + Math.sin(j.t * 6) * 0.35, n.z)
      mid.copy(wandTip).add(target).multiplyScalar(0.5)
      beam.position.copy(mid)
      const len = wandTip.distanceTo(target)
      beam.scale.set(1, len, 1)
      beam.lookAt(target)
      beam.rotateX(Math.PI / 2)
      beam.visible = true
      beamM.opacity = 0.35 + Math.sin(j.t * 30) * 0.1
      if (Math.random() < dt * 40) {
        const p = W(target.x, target.y, target.z)
        emitters.scanMotes.burst(1, (q) => {
          q.x = p.x + (Math.random() - 0.5) * 0.4
          q.y = p.y + (Math.random() - 0.5) * 0.4
          q.z = p.z + (Math.random() - 0.5) * 0.2
          q.vy = 0.2
        })
      }
      if (j.t >= 1.8) {
        beam.visible = false
        evaluate(j)
      }
    } else if (j.phase === 'ok') {
      if (j.t > 1.3) release()
    } else if (j.phase === 'bad') {
      const u = j.t
      // "!" pops with overshoot.
      const k = Math.min(1, u / 0.35)
      bang.scale.setScalar(0.01 + (0.5 + Math.sin(k * Math.PI) * 0.16) * k * (1 + Math.sin(u * 8) * 0.04))
      if (j.stage === 0 && u > 1.0) {
        j.stage = 1
        issueFine(j)
      }
      if (j.stage === 1 && u > 2.3) {
        j.stage = 2
        sfx.stamp()
        stampHit()
        hud.shake()
        const p = W(n.x, 1.0, n.z)
        emitters.sparks.burst(28, (q) => {
          q.x = p.x
          q.y = p.y
          q.z = p.z
          q.vx = (Math.random() - 0.5) * 2
          q.vz = (Math.random() - 0.5) * 2
          q.vy = 1 + Math.random() * 1.2
        })
      }
      if (u > 3.6) release()
    }
  }

  // --- Per frame ---
  const want = { l: -0.12, r: -0.72 }
  const pose = { l: -0.12, r: -0.72, z: 0 }
  function update(dt, t, k = 1, playerPos = null) {
    time = t
    updatePassenger(node, dt, t)
    const phase = job?.phase
    // Posing: clipboard arm forward at rest; scanner arm sweeps while checking; flat palm up on a violation.
    want.l = phase === 'scan' ? -1.3 + Math.sin(t * 7) * 0.14 : phase === 'bad' ? -1.75 : phase === 'ok' ? -0.35 : -0.12
    want.r = -0.72 + (stampK > 0 ? Math.sin(stampK * Math.PI) * -0.5 : 0)
    pose.l += (want.l - pose.l) * Math.min(1, dt * 10)
    pose.r += (want.r - pose.r) * Math.min(1, dt * 14)
    pose.z += ((phase === 'bad' ? 0.22 : 0) - pose.z) * Math.min(1, dt * 8)
    // Set (not accumulated): the walk animator may rewrite the rest pose every frame.
    N.ArmL1.rotation.x = pose.l
    N.ArmL1.rotation.z = pose.z
    N.ArmR1.rotation.x = pose.r
    stampK = Math.max(0, stampK - dt * 3)
    N.Spine1.rotation.x = Math.sin(t * 1.6) * 0.015 + (phase === 'bad' ? 0.06 : 0)
    // Head: follows the held passenger, otherwise glances at the player now and then.
    const head = N.Neck1
    let want_y = 0
    if (job && job.rec.node.alive) want_y = Math.atan2(job.rec.node.x - GUARD_POST.x, job.rec.node.z - GUARD_POST.z) - node.yaw
    else if (playerPos) {
      const dx = playerPos.x - O.x - GUARD_POST.x
      const dz = playerPos.z - O.z - GUARD_POST.z
      if (Math.hypot(dx, dz) < 7) want_y = Math.atan2(dx, dz) - node.yaw
    }
    want_y = Math.atan2(Math.sin(want_y), Math.cos(want_y))
    head.rotation.y += (Math.max(-1.1, Math.min(1.1, want_y)) - head.rotation.y) * Math.min(1, dt * 5)
    head.rotation.x = phase === 'ok' ? Math.sin(Math.min(1, job.t / 0.5) * Math.PI) * 0.25 : Math.sin(t * 0.7) * 0.03
    // Stamp press.
    stampHead.position.y = -Math.sin(Math.min(1, stampK) * Math.PI) * 0.05

    // Barrier eases up / down.
    barrierK += Math.sign(barrierWant - barrierK) * Math.min(Math.abs(barrierWant - barrierK), dt * 1.4)
    barrier.rotation.x = -1.45 * barrierK
    // Lamps, beacon, floor alarm.
    const bad = phase === 'bad'
    const ok = phase === 'ok'
    const flash = bad ? (Math.sin(t * 14) > 0 ? 1 : 0.2) : 0
    lampRed.color.copy(lampRed.userData.base).multiplyScalar(bad ? 0.3 + flash * 3 : 0.25)
    lampGreen.color.copy(lampGreen.userData.base).multiplyScalar(ok ? 3 : job ? 0.25 : 1.1)
    tipM.color.copy(tipM.userData.base).multiplyScalar(barrierK < 0.5 ? 2.5 * (0.6 + Math.sin(t * 6) * 0.4) : 0.3)
    wandGlow.color.copy(wandGlow.userData.base).multiplyScalar(phase === 'scan' ? 3 : 0.5)
    beaconM.emissiveIntensity = bad ? 0.6 + flash * 3 : 0.1
    beaconSpin.rotation.y += dt * (bad ? 9 : 0)
    fanM.opacity = bad ? 0.55 : 0
    alarmM.opacity += ((bad ? 0.35 + flash * 0.55 : 0) - alarmM.opacity) * Math.min(1, dt * 14)
    // Tablet repaint (progress bar, pulsing idle prompt).
    tabletAcc += dt
    if (tabletAcc > 0.08) {
      tabletAcc = 0
      paintTablet(tabC, tabletState.mode, tabletState.progress, tabletState.lines, t)
      tabTex.needsUpdate = true
    }
    updateJob(dt)
  }

  function reset() {
    job = null
    queue.length = 0
    barrierK = 1
    barrierWant = 1
    bang.visible = false
    bang.parent?.remove(bang)
    beam.visible = false
    tabletState.mode = 'idle'
    stampK = 0
    node.x = GUARD_POST.x
    node.z = GUARD_POST.z
    node.yaw = Math.PI
  }
  reset()
  paintTablet(tabC, 'idle')
  tabTex.needsUpdate = true

  return { check, drop, update, reset, node, get busy() { return !!job || queue.length > 0 } }
}
