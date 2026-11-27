// Hauntings (docs/SYSTEM-DESIGN.md §5): things in the building that the taser does nothing
// to. One at a time, between passengers:
//   flier - drifts through the walls straight at you; the crucifix banishes it
//   crier - kneels somewhere sobbing; leave it alone, and do not stare
//   tape  - only on the security cameras; hold it on screen or it walks a camera closer
//   dark  - puts the rooms out one by one; reset the breaker before it is behind you
// The module also owns the crucifix (wall mount, the burst of light, the cooldown) and the
// frost that creeps in at the edge of the screen when one of them is near.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PointLight,
  RingGeometry,
  SRGBColorSpace,
  SphereGeometry,
  Vector3,
} from 'three'
import { SHIFT } from '../config.js'
import { sfx } from '../audio.js'
import { neon } from '../propkit.js'
import { buildFigure } from '../lobby/figure.js'
import { buildCrucifix } from './gear.js'

const C = SHIFT.ghosts
const R = SHIFT.room
const IR = SHIFT.screening.room
const rnd = (a, b) => a + Math.random() * (b - a)
const one = (a) => a[Math.floor(Math.random() * a.length)]
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const smooth = (v) => v * v * (3 - 2 * v)
const hitMat = new MeshBasicMaterial({ visible: false })

// Where things appear (room-local metres).
const FLIER_FROM = [[0, -19.5], [-7, -15], [7, -17], [-11, 3], [-11, 14], [2, 19], [17, 14], [13, -6]]
const CRIER_AT = [[-6.4, -11.6], [6.1, -12.4], [-2.2, -17.4], [3.4, 12.6], [-5.6, 15.5], [-11, 7], [14.2, 12.2]]
// The tape ghost's walk, farthest camera first (ids from cameras.js FEEDS).
const TAPE_ROUTE = [
  { feed: 'gate', at: [15.4, 14.3] },
  { feed: 'xray', at: [0.4, 13.4] },
  { feed: 'screen', at: [SHIFT.screening.chair.x - 1.2, SHIFT.screening.chair.z - 1.5] },
  { feed: 'queue', at: [-0.6, -13.2] },
]
// The dark takes the building in this order; the booth is last.
const ZONES = [
  { id: 'lounge', name: 'Gate lounge', at: [15.5, 13] },
  { id: 'xray', name: 'X-ray hall', at: [1.5, 12] },
  { id: 'hall', name: 'Check-in hall', at: [0, -13] },
  { id: 'booth', name: 'Booth', at: [0, 0] },
]
// The crucifix hangs here until you own one: the booth's back wall, between the breaker and the lockers.
const MOUNT = { x: 4.97, y: 1.62, z: R.maxZ - 0.012 }

// A person-shape made of cold light: the shared rig with every surface swapped for one
// translucent material, no legs (a tapering trail instead) and two pale points for eyes.
function buildApparition(look, { tint = '#9fd8ff', opacity = 0.36, glow = 0.6, eyes = '#f4fbff', dark = false } = {}) {
  const fig = buildFigure({ civilian: true, face: 'hollow', ...look })
  const body = dark
    ? new MeshStandardMaterial({ color: '#030305', roughness: 1, transparent: true, opacity: 0.92, depthWrite: false })
    : new MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: glow, roughness: 1, transparent: true, opacity, depthWrite: false })
  const faceMesh = fig.userData.faceMesh
  let face = null
  fig.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = false
    o.receiveShadow = false
    o.renderOrder = 6
    // No painted face: two hollow sockets and a mouth that hangs open are added below.
    if (o === faceMesh) o.visible = false
    else o.material = body
  })
  const n = fig.nodes
  // Nothing below the waist but a trail that sways behind it.
  for (const leg of [n.LegR1, n.LegL1]) if (leg) leg.scale.setScalar(0.001)
  const trail = []
  const trailMat = body.clone()
  trailMat.side = DoubleSide
  const hip = (n.LegR1 ?? n.Spine1)?.parent ?? fig
  const hipY = n.LegR1?.position.y ?? 0
  for (let i = 0; i < 3; i++) {
    const h = 2.6 + i * 0.9
    const geo = new ConeGeometry(0.95 - i * 0.24, h, 9, 1, true)
    geo.rotateX(Math.PI) // point down
    geo.translate(0, -h / 2, 0) // hang from the hips
    const c = new Mesh(geo, trailMat)
    c.position.set(0, hipY + 0.2, -0.05 - i * 0.12)
    c.renderOrder = 6
    hip.add(c)
    trail.push(c)
  }
  const head = fig.userData.head
  const eyeMat = new MeshBasicMaterial({ color: new Color(eyes).multiplyScalar(dark ? 2.2 : 1.6), transparent: true, opacity: 1, depthWrite: false })
  const haloMat = new MeshBasicMaterial({ color: eyes, transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false })
  const voidMat = new MeshBasicMaterial({ color: '#01040a', transparent: true, opacity: 0.9, depthWrite: false })
  for (const x of [-0.245, 0.245]) {
    if (!dark) {
      // A long drooping socket, tilted like a skull's.
      const s = new Mesh(new SphereGeometry(0.2, 12, 10), voidMat)
      s.position.set(x, 0.84, 0.66)
      s.scale.set(0.95, 1.6, 0.45)
      s.rotation.z = Math.sign(x) * 0.32
      s.renderOrder = 7
      head?.add(s)
    }
    const c = new Mesh(new SphereGeometry(dark ? 0.075 : 0.028, 10, 8), eyeMat)
    c.position.set(x, dark ? 0.87 : 0.8, 0.77)
    c.renderOrder = 8
    head?.add(c)
    if (dark) {
      const h = new Mesh(new SphereGeometry(0.2, 10, 8), haloMat)
      h.position.copy(c.position)
      h.renderOrder = 8
      head?.add(h)
    }
  }
  // The jaw: a dark oval that stretches when it moans (userData.open 0..1).
  const mouth = new Mesh(new SphereGeometry(0.15, 12, 10), voidMat)
  mouth.position.set(0, 0.36, 0.68)
  mouth.scale.set(0.9, 1.1, 0.45)
  mouth.renderOrder = 7
  mouth.visible = !dark
  head?.add(mouth)
  const g = new Group()
  g.userData.dynamic = true
  g.visible = false
  g.add(fig)
  return { g, fig, n, head, body, face, trailMat, trail, eyeMat, haloMat, voidMat, mouth, open: 0, base: opacity, dark, baseY: fig.position.y }
}

function tagTexture(a, b, color) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 96
  const g = c.getContext('2d')
  const paint = (top, bottom, col) => {
    g.fillStyle = '#1b1410'
    g.fillRect(0, 0, 256, 96)
    g.strokeStyle = col
    g.lineWidth = 5
    g.strokeRect(5, 5, 246, 86)
    g.textAlign = 'center'
    g.fillStyle = '#f3e4c2'
    g.font = '700 34px Fredoka, sans-serif'
    g.fillText(top, 128, 42)
    g.fillStyle = col
    g.font = '700 28px Fredoka, sans-serif'
    g.fillText(bottom, 128, 78)
  }
  paint(a, b, color)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return { t, paint: (x, y, col) => { paint(x, y, col); t.needsUpdate = true } }
}

// ctx: { scene, root, O, hud, player, camera, emit(opts), burst, sparks, addStress(v), pay(n, why),
//        dip(strong), freeze(on), shiftNo(), blocked(), los(ax..bz), hasPerk(id), perkPrice(id),
//        buyPerk(id), give(), kick(), banishSpirits(x, z, r) -> count,
//        cams: { open(), feed(), kick(s), number(id), mount(id) -> [x, y, z] },
//        breaker: { hit, anchor, x, z, trip(on) } }
export function createGhosts(ctx) {
  const { scene, root, O, hud, player, camera } = ctx
  const group = new Group()
  group.name = 'ghosts'
  group.userData.dynamic = true
  root.add(group)

  // --- Particles and lights ---
  // Cold motes shed by anything that is not alive.
  const motes = ctx.emit({ count: 240, continuous: false, texture: 'dot', life: [0.9, 2.1], size: [0.03, 0.09], color: '#bfe9ff', alpha: 0.55, gravity: 0.18, drag: 1.1, fadeIn: 0.15, fadeOut: 0.6, twinkle: 0.8, step: (p, dt, t) => {
    p.vx += Math.sin(t * 1.9 + p.seed) * 0.3 * dt
    p.vz += Math.cos(t * 1.4 + p.seed * 1.3) * 0.3 * dt
  } })
  // The crucifix: warm sparks thrown outward, and slow gold dust that hangs afterwards.
  const holy = ctx.emit({ count: 200, continuous: false, texture: 'spark', life: [0.5, 1.2], size: [0.05, 0.13], color: '#ffe9a8', alpha: 1, gravity: 0.6, drag: 1.8, fadeIn: 0.01, fadeOut: 0.6, twinkle: 2 })
  const dust = ctx.emit({ count: 120, continuous: false, texture: 'dot', life: [1.4, 2.8], size: [0.02, 0.05], color: '#fff3c9', alpha: 0.7, gravity: 0.12, drag: 1.4, fadeIn: 0.2, fadeOut: 0.6, twinkle: 1.5 })
  // Black smoke off the thing that stands behind you.
  const soot = ctx.emit({ count: 140, continuous: false, texture: 'dot', additive: false, life: [0.8, 1.8], size: [0.05, 0.14], color: '#050407', alpha: 0.75, gravity: 0.25, drag: 1.2, fadeIn: 0.1, fadeOut: 0.6, sizeOverLife: (u) => 0.7 + u })
  const ghostLight = new PointLight('#8fd6ff', 0, 7, 1.6)
  scene.add(ghostLight)
  const holyLight = new PointLight('#fff0c0', 0, 13, 1.3)
  scene.add(holyLight)
  // The burst: a ring racing across the floor and a column of light around you.
  const ringMat = new MeshBasicMaterial({ color: '#ffe7a0', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const ring = new Mesh(new RingGeometry(0.86, 1, 56), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.visible = false
  ring.renderOrder = 8
  scene.add(ring)
  const pillarMat = new MeshBasicMaterial({ color: '#fff1c4', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const pillar = new Mesh(new CylinderGeometry(1, 1, 3.2, 28, 1, true), pillarMat)
  pillar.visible = false
  pillar.renderOrder = 8
  scene.add(pillar)

  // --- The crucifix on its wall mount ---
  const mount = new Group()
  mount.position.set(MOUNT.x, MOUNT.y, MOUNT.z)
  mount.rotation.y = Math.PI
  group.add(mount)
  const wood = new MeshStandardMaterial({ color: '#3a2416', roughness: 0.75 })
  const brass = new MeshStandardMaterial({ color: '#c9a04a', roughness: 0.35, metalness: 0.85 })
  const mAdd = (geo, m, x, y, z, parent = mount) => {
    const o = new Mesh(geo, m)
    o.position.set(x, y, z)
    o.castShadow = true
    parent.add(o)
    return o
  }
  mAdd(new BoxGeometry(0.4, 0.62, 0.03), wood, 0, 0, 0.015)
  mAdd(new BoxGeometry(0.44, 0.03, 0.04), brass, 0, 0.31, 0.02)
  mAdd(new BoxGeometry(0.44, 0.03, 0.04), brass, 0, -0.31, 0.02)
  mAdd(new CylinderGeometry(0.008, 0.008, 0.05, 8), brass, 0, 0.22, 0.05).rotation.x = Math.PI / 2
  const hung = buildCrucifix()
  hung.scale.setScalar(1.5)
  hung.position.set(0, 0.02, 0.06)
  mount.add(hung)
  // A shelf with a stub of candle under it.
  mAdd(new BoxGeometry(0.46, 0.025, 0.14), wood, 0, -0.4, 0.07)
  mAdd(new CylinderGeometry(0.022, 0.026, 0.09, 12), new MeshStandardMaterial({ color: '#efe6cf', roughness: 0.6 }), 0.14, -0.342, 0.08)
  const flameMat = neon('#ffb347', 3)
  flameMat.userData.unique = true
  const flame = mAdd(new ConeGeometry(0.012, 0.045, 8), flameMat, 0.14, -0.275, 0.08)
  flame.castShadow = false
  const tag = tagTexture('CRUCIFIX', `$${ctx.perkPrice(C.crucifix.perk)}`, '#ffcf5a')
  mAdd(new BoxGeometry(0.2, 0.075, 0.008), new MeshBasicMaterial({ map: tag.t }), -0.08, -0.372, 0.142).castShadow = false
  const mountHit = new Mesh(new BoxGeometry(0.6, 0.95, 0.4), hitMat)
  mountHit.position.set(MOUNT.x, MOUNT.y - 0.05, MOUNT.z - 0.2)
  group.add(mountHit)
  const mountAnchor = new Vector3(O.x + MOUNT.x, O.y + MOUNT.y + 0.5, O.z + MOUNT.z - 0.2)
  let tagOwned = null

  // --- The apparitions (built on first use) ---
  const apps = {}
  const app = (id) => {
    if (apps[id]) return apps[id]
    const a = id === 'flier'
      ? buildApparition({ body: 'tall', hairStyle: 'long', colors: { skin: '#cfe9ff', hair: '#e8f6ff', shirt: '#bfe2ff', pants: '#bfe2ff', shoes: '#bfe2ff', top: 'dress', bottom: 'skirt' } })
      : id === 'crier'
        ? buildApparition({ body: 'slim', hairStyle: 'long', colors: { skin: '#d6f0e8', hair: '#f0fff8', shirt: '#bfeede', pants: '#bfeede', shoes: '#bfeede', top: 'dress', bottom: 'skirt' } }, { tint: '#a8f0d8', opacity: 0.4 })
        : id === 'tape'
          ? buildApparition({ body: 'tall', hairStyle: 'short', colors: { skin: '#e8e4ff', hair: '#ffffff', shirt: '#d8d2ff', pants: '#d8d2ff', shoes: '#d8d2ff', top: 'long', bottom: 'pants', coat: '#d8d2ff' } }, { tint: '#cfc6ff', opacity: 0.5, glow: 0.8, eyes: '#ffffff' })
          : buildApparition({ body: 'tall', hairStyle: 'long', colors: { skin: '#050507', hair: '#020203', shirt: '#040406', pants: '#040406', shoes: '#040406', top: 'long', bottom: 'pants' } }, { dark: true, eyes: '#ffffff' })
    // Gaunt: narrower and taller than anyone alive (the shade most of all).
    const [w, h] = id === 'shade' ? [0.8, 1.22] : id === 'crier' ? [0.84, 1.0] : [0.82, 1.1]
    a.fig.scale.set(a.fig.scale.x * w, a.fig.scale.y * h, a.fig.scale.z * w)
    group.add(a.g)
    apps[id] = a
    return a
  }

  // --- State ---
  let t = 0
  let cur = null // the haunting in progress
  let left = 0 // hauntings still to come this shift
  let nextAt = 0
  let chill = 0
  let chillShown = -1
  let holdShown = false
  const told = {} // first-time hints, once per session
  const zoneK = { lounge: 1, xray: 1, hall: 1, booth: 1 }
  let darkAll = 1
  const cross = { readyAt: 0, span: 1, fx: 0, x: 0, y: 0, z: 0, was: true }
  const tmp = new Vector3()
  const fwd = new Vector3()
  const pl = () => ({ x: player.position.x - O.x, z: player.position.z - O.z })
  const owned = () => ctx.hasPerk(C.crucifix.perk)
  const hint = (key, text, kind = 'bad') => {
    if (told[key]) return
    told[key] = true
    hud.toast(text, kind)
  }

  function shed(a, x, z, n = 1, y0 = 0.3, y1 = 2.0, emitter = motes) {
    emitter.burst(n, (p) => {
      p.x = O.x + x + (Math.random() - 0.5) * 0.5
      p.y = y0 + Math.random() * (y1 - y0)
      p.z = O.z + z + (Math.random() - 0.5) * 0.5
      p.vx = (Math.random() - 0.5) * 0.3
      p.vy = 0.1 + Math.random() * 0.3
      p.vz = (Math.random() - 0.5) * 0.3
    })
  }
  // Shared look of every apparition: a slow bob, a flicker, the trail swaying behind.
  function pose(a, k, { lift = 0.14, lean = 0.12, reach = 0, bow = 0, shake = 0 } = {}) {
    const n = a.n
    const fl = 0.82 + 0.18 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1)
    a.body.opacity = a.base * k * (a.dark ? 1 : fl)
    a.trailMat.opacity = a.body.opacity * 0.8
    if (a.face) a.face.opacity = 0.8 * k
    a.eyeMat.opacity = k
    a.voidMat.opacity = 0.9 * k
    // The mouth falls open with every moan and eases shut again.
    a.mouth.scale.set(0.9 - a.open * 0.1, 1.05 + a.open * 1.3 + Math.sin(t * 2.3) * 0.06, 0.45)
    a.mouth.position.y = 0.36 - a.open * 0.14
    a.haloMat.opacity = (0.26 + Math.sin(t * 9) * 0.07) * k
    a.fig.position.y = a.baseY + lift + Math.sin(t * 1.3) * 0.06
    if (n.Spine1) n.Spine1.rotation.set(lean + bow * 0.7 + Math.sin(t * 1.1) * 0.02, 0, Math.sin(t * 0.7) * 0.04 + shake * Math.sin(t * 31) * 0.03)
    if (n.Spine2) n.Spine2.rotation.set(lean * 0.6 + bow * 0.5, 0, Math.sin(t * 0.9 + 1) * 0.03 + shake * Math.sin(t * 37) * 0.04)
    if (n.Neck1) n.Neck1.rotation.set(bow * 0.6 + Math.sin(t * 0.5) * 0.05, 0, 0.12 + Math.sin(t * 0.4) * 0.08)
    for (const [arm, s] of [[n.ArmR1, -1], [n.ArmL1, 1]]) {
      if (!arm) continue
      // reach: both arms out toward you; bow: hands up to the face.
      arm.rotation.x = -reach * (1.25 + Math.sin(t * 1.7 + s) * 0.08) - bow * 2.3 + (1 - reach - bow) * (0.1 + Math.sin(t * 0.8 + s) * 0.05)
      arm.rotation.z = s * (0.08 + reach * 0.1 - bow * 0.32 + Math.sin(t * 0.9 + s) * 0.03)
    }
    for (let i = 0; i < a.trail.length; i++) {
      const c = a.trail[i]
      c.rotation.x = 0.22 + i * 0.1 + Math.sin(t * 1.6 + i * 1.1) * 0.12
      c.rotation.z = Math.sin(t * 1.2 + i * 1.7) * 0.1
    }
  }
  const face = (a, x, z, tx, tz, dt, rate = 3) => {
    const want = Math.atan2(tx - x, tz - z)
    a.yaw = (a.yaw ?? want) + Math.atan2(Math.sin(want - (a.yaw ?? want)), Math.cos(want - (a.yaw ?? want))) * Math.min(1, dt * rate)
    a.g.rotation.y = a.yaw
  }
  function place(a, x, z) {
    a.g.position.set(x, 0, z)
    a.g.visible = true
  }
  const volAt = (x, z, range = 24) => {
    const p = pl()
    return clamp01(1 - Math.hypot(x - p.x, z - p.z) / range)
  }
  function end() {
    if (!cur) return
    if (cur.a) cur.a.g.visible = false
    if (cur.kind === 'dark') {
      ctx.breaker.trip(false)
      if (cur.holding && !ctx.blocked(true)) ctx.freeze(false) // (a crash out keeps you frozen itself)
      if (apps.shade) apps.shade.g.visible = false
    }
    cur = null
    nextAt = rnd(C.gap[0], C.gap[1])
    ghostLight.intensity = 0
    if (holdShown) {
      holdShown = false
      hud.hold(null)
    }
  }
  // Gone in a rush of cold light (banished = by you).
  function dispel(x, z, banished) {
    shed(null, x, z, 46, 0.2, 2.2)
    if (banished) {
      shed(null, x, z, 26, 0.3, 2.2, holy)
      ctx.pay(SHIFT.pay.banish, 'Banished!')
      ctx.addStress(SHIFT.stress.banish)
    }
    sfx.ghostMoan(0.9 * volAt(x, z))
  }

  // --- Flier ---
  function startFlier() {
    const p = pl()
    const far = FLIER_FROM.filter(([x, z]) => Math.hypot(x - p.x, z - p.z) > 13)
    const [x, z] = one(far.length ? far : FLIER_FROM)
    const a = app('flier')
    a.yaw = Math.atan2(p.x - x, p.z - z)
    cur = { kind: 'flier', a, x, z, k: 0, t: 0, moan: 1.5, dipped: false, out: false }
    place(a, x, z)
    sfx.ghostAppear(0.5 + 0.5 * volAt(x, z, 30))
    hint('flier', owned() ? 'Something cold is coming through the walls. Crucifix (3) when it is close.' : 'Something cold is coming through the walls. Keep moving. A crucifix would stop it.')
  }
  function updateFlier(g, dt) {
    const F = C.flier
    const p = pl()
    const dx = p.x - g.x
    const dz = p.z - g.z
    const dist = Math.hypot(dx, dz)
    g.t += dt
    g.k = Math.max(0, Math.min(1, g.k + (g.out ? -dt * 1.4 : dt * 0.8)))
    if (g.out) {
      pose(g.a, g.k, { reach: 0.3 })
      if (g.k <= 0) end()
      return
    }
    const sp = F.speed + F.speedPerShift * ctx.shiftNo()
    if (dist > 0.01) {
      g.x += (dx / dist) * sp * dt
      g.z += (dz / dist) * sp * dt
    }
    place(g.a, g.x, g.z)
    face(g.a, g.x, g.z, p.x, p.z, dt, 4)
    pose(g.a, g.k, { reach: smooth(clamp01(1 - (dist - 2) / 8)), lean: 0.22 })
    if (Math.random() < dt * 14) shed(g.a, g.x, g.z)
    g.moan -= dt
    if (g.moan <= 0) {
      g.moan = rnd(3, 5.5)
      g.a.open = 1
      sfx.ghostMoan(0.25 + 0.75 * clamp01(1 - dist / 22))
    }
    if (!g.dipped && dist < 6.5) {
      g.dipped = true
      ctx.dip(false)
    }
    if (dist < F.touch) {
      // Through you.
      ctx.addStress(SHIFT.stress.ghostTouch)
      hud.flash('white')
      hud.shake()
      sfx.ghostScream()
      shed(g.a, g.x, g.z, 60, 0.2, 2.2)
      hud.toast('It went straight through you.', 'bad')
      end()
    } else if (g.t > F.life) {
      g.out = true
    }
  }

  // --- Crier ---
  function startCrier() {
    const p = pl()
    const far = CRIER_AT.filter(([x, z]) => Math.hypot(x - p.x, z - p.z) > 7)
    const [x, z] = one(far.length ? far : CRIER_AT)
    const a = app('crier')
    a.yaw = Math.random() * Math.PI * 2
    a.g.rotation.y = a.yaw
    cur = { kind: 'crier', a, x, z, k: 0, t: 0, sob: 1, shake: 0, look: 0, state: 'weep', st: 0, out: false, quiet: false }
    place(a, x, z)
    hint('crier', 'Someone is crying out there. Leave it alone. Do not stare.', '')
  }
  function updateCrier(g, dt) {
    const K = C.crier
    const p = pl()
    const dist = Math.hypot(p.x - g.x, p.z - g.z)
    g.t += dt
    g.st += dt
    g.k = Math.max(0, Math.min(1, g.k + (g.out ? -dt * 1.2 : dt * 0.7)))
    g.shake = Math.max(0, g.shake - dt * 1.4)
    if (g.out) {
      pose(g.a, g.k, { bow: 1, lift: -0.26 })
      if (g.k <= 0) {
        if (g.quiet) {
          ctx.addStress(SHIFT.stress.crierLeft)
          ctx.pay(SHIFT.pay.crierLeft, 'The crying stopped. You left it in peace.')
        }
        end()
      }
      return
    }
    if (Math.random() < dt * 5) shed(g.a, g.x, g.z, 1, 0.1, 1.2)
    if (g.state === 'weep') {
      pose(g.a, g.k, { bow: 1, lift: -0.26, lean: 0.34, shake: g.shake })
      g.sob -= dt
      if (g.sob <= 0) {
        g.sob = rnd(2.4, 3.8)
        g.shake = 1
        g.a.open = 0.6
        sfx.sob(0.15 + 0.85 * clamp01(1 - dist / 26))
      }
      // Staring at it (a clear line, not on camera) is what it is waiting for.
      if (!ctx.cams.open() && dist < 18) {
        camera.getWorldDirection(fwd)
        camera.getWorldPosition(tmp)
        const tx = O.x + g.x - tmp.x
        const ty = 0.9 - tmp.y
        const tz = O.z + g.z - tmp.z
        const l = Math.hypot(tx, ty, tz) || 1
        const dot = (fwd.x * tx + fwd.y * ty + fwd.z * tz) / l
        if (dot > 0.975 && ctx.los(tmp.x, tmp.y, tmp.z, O.x + g.x, 0.9, O.z + g.z)) g.look += dt
        else g.look = Math.max(0, g.look - dt * 0.5)
      }
      if (dist < K.near || g.look > K.look) {
        g.state = 'rise'
        g.st = 0
        g.a.open = 1
        sfx.ghostMoan(1)
        hud.toast(dist < K.near ? 'It heard you.' : 'It saw you looking.', 'bad')
        ctx.dip(false)
      } else if (g.t > K.life) {
        g.out = true
        g.quiet = true
      }
    } else if (g.state === 'rise') {
      const u = smooth(clamp01(g.st / 1.2))
      face(g.a, g.x, g.z, p.x, p.z, dt, 6)
      pose(g.a, g.k, { bow: 1 - u, lift: -0.26 + u * 0.4, lean: 0.34 - u * 0.14, shake: 1 - u })
      if (g.st > 1.2) {
        g.state = 'follow'
        g.st = 0
      }
    } else {
      const dx = p.x - g.x
      const dz = p.z - g.z
      if (dist > 0.01) {
        g.x += (dx / dist) * K.follow * dt
        g.z += (dz / dist) * K.follow * dt
      }
      place(g.a, g.x, g.z)
      face(g.a, g.x, g.z, p.x, p.z, dt, 5)
      pose(g.a, g.k, { reach: 0.55, lean: 0.2, shake: 0.4 })
      g.sob -= dt
      if (g.sob <= 0) {
        g.sob = rnd(1.6, 2.6)
        sfx.sob(0.3 + 0.7 * clamp01(1 - dist / 20))
      }
      if (dist < K.touch) {
        ctx.addStress(SHIFT.stress.crier)
        hud.flash('white')
        sfx.ghostScream()
        shed(g.a, g.x, g.z, 50, 0.2, 2)
        hud.toast('It screamed in your face.', 'bad')
        end()
      } else if (g.st > K.followFor) g.out = true
    }
  }

  // --- The one on the tape ---
  function tapeMove(g, i) {
    g.i = i
    const r = TAPE_ROUTE[i]
    g.x = r.at[0]
    g.z = r.at[1]
    g.unw = 0
    place(g.a, g.x, g.z)
    const m = ctx.cams.mount(r.feed)
    g.a.yaw = Math.atan2(m[0] - g.x, m[2] - g.z)
    g.a.g.rotation.y = g.a.yaw
  }
  function startTape() {
    const a = app('tape')
    cur = { kind: 'tape', a, i: 0, x: 0, z: 0, k: 1, unw: 0, watched: 0, out: false }
    tapeMove(cur, 0)
    sfx.camStatic(0.9)
    ctx.cams.kick(0.8)
    hud.toast(`The camera wall crackles. Something is on CAM ${ctx.cams.number(TAPE_ROUTE[0].feed)}.`, 'bad')
    hint('tape', 'Hold it on screen until it burns off the tape.', '')
  }
  function updateTape(g, dt) {
    const T = C.tape
    const r = TAPE_ROUTE[g.i]
    const on = ctx.cams.open()
    const watching = on && ctx.cams.feed() === r.feed
    g.a.g.visible = on // it does not exist anywhere but on the monitors
    if (g.out) {
      g.k = Math.max(0, g.k - dt * 1.2)
      pose(g.a, g.k, { reach: 0.2 })
      if (g.k <= 0) end()
      return
    }
    const m = ctx.cams.mount(r.feed)
    if (watching) {
      g.watched += dt
      // It knows it is being watched: it turns to the lens and comes toward it.
      const dx = m[0] - g.x
      const dz = m[2] - g.z
      const d = Math.hypot(dx, dz)
      if (d > 3.2) {
        g.x += (dx / d) * 0.35 * dt
        g.z += (dz / d) * 0.35 * dt
        place(g.a, g.x, g.z)
      }
      face(g.a, g.x, g.z, m[0], m[2], dt, 2)
      if (Math.random() < dt * 3) ctx.cams.kick(0.12)
      if (Math.random() < dt * 10) shed(g.a, g.x, g.z)
      hud.hold('HOLD IT ON SCREEN', g.watched / T.watch)
      holdShown = true
      if (g.watched >= T.watch) {
        ctx.cams.kick(0.9)
        sfx.camRewind?.()
        dispel(g.x, g.z, false)
        ctx.pay(SHIFT.pay.banish, 'Burned off the tape!')
        ctx.addStress(SHIFT.stress.banish)
        hud.hold(null)
        holdShown = false
        g.out = true
      }
    } else {
      if (holdShown) {
        holdShown = false
        hud.hold(null)
      }
      g.unw += dt
      if (g.unw >= T.step) {
        if (g.i + 1 >= TAPE_ROUTE.length) {
          // Nobody watched it all the way in.
          ctx.addStress(SHIFT.stress.taken)
          hud.flash('red')
          hud.shake()
          sfx.ghostScream()
          hud.toast('It was standing behind your chair.', 'bad')
          const p = pl()
          shed(g.a, p.x, p.z, 50, 0.2, 2.2, soot)
          end()
          return
        }
        tapeMove(g, g.i + 1)
        sfx.camStatic(0.7)
        ctx.cams.kick(0.7)
        hud.toast(`It moved. CAM ${ctx.cams.number(TAPE_ROUTE[g.i].feed)}.`, 'bad')
      }
    }
    pose(g.a, g.k, { reach: watching ? clamp01(g.watched / T.watch) * 0.7 : 0, lean: 0.05 })
  }

  // --- The dark ---
  function startDark() {
    cur = { kind: 'dark', n: 0, acc: C.dark.step - 1.2, strike: 0, hold: 0, holding: false, arc: 0, sx: 0, sz: 0, k: 0 }
    ctx.breaker.trip(true)
    hint('dark', 'The lights are going out, room by room. Reset the breaker on the booth wall.')
  }
  function restoreLights() {
    for (const z of ZONES) zoneK[z.id] = Math.max(zoneK[z.id], 0.02)
  }
  function updateDark(g, dt) {
    const D = C.dark
    const p = pl()
    // Holding the breaker over.
    if (g.holding) {
      g.hold += dt
      g.arc -= dt
      if (g.arc <= 0) {
        g.arc = rnd(0.28, 0.5)
        sfx.breakerArc()
        ctx.burst(ctx.sparks, 10, O.x + ctx.breaker.x, 1.5, O.z + ctx.breaker.z - 0.2, 1.4, 0.6)
      }
      hud.hold('RESETTING BREAKER', g.hold / D.hold)
      holdShown = true
      if (g.hold >= D.hold) {
        ctx.freeze(false)
        g.holding = false
        sfx.breaker()
        ctx.dip(true)
        ctx.burst(ctx.sparks, 30, O.x + ctx.breaker.x, 1.6, O.z + ctx.breaker.z - 0.2, 1.8, 0.8)
        if (g.n >= ZONES.length && apps.shade?.g.visible) dispel(g.sx, g.sz, false)
        ctx.pay(SHIFT.pay.banish, 'Lights restored!')
        ctx.addStress(SHIFT.stress.banish)
        hud.toast('The lights hold. Whatever it was has let go.', 'good')
        end()
      }
      return
    }
    if (g.n < ZONES.length) {
      g.acc += dt
      if (g.acc >= D.step) {
        g.acc = 0
        const z = ZONES[g.n++]
        sfx.lightsOut(0.35 + 0.65 * volAt(z.at[0], z.at[1], 30))
        ctx.dip(false)
        ctx.burst(ctx.sparks, 16, O.x + z.at[0], 3.6, O.z + z.at[1], 1.6, -0.4)
        hud.toast(g.n >= ZONES.length ? 'The booth is dark. It is in here with you.' : `${z.name} lights are out.`, 'bad')
      }
      return
    }
    // Everything is dark: it stands behind you, and steps back there whenever you turn.
    const a = app('shade')
    camera.getWorldDirection(fwd)
    const fl = Math.hypot(fwd.x, fwd.z) || 1
    const bx = p.x - (fwd.x / fl) * 1.25
    const bz = p.z - (fwd.z / fl) * 1.25
    if (g.strike === 0) {
      g.sx = bx
      g.sz = bz
      sfx.ghostAppear(1)
    }
    g.strike += dt
    g.k = Math.min(1, g.k + dt * 1.5)
    const lag = Math.min(1, dt * 2.2)
    g.sx += (bx - g.sx) * lag
    g.sz += (bz - g.sz) * lag
    place(a, g.sx, g.sz)
    face(a, g.sx, g.sz, p.x, p.z, dt, 8)
    pose(a, g.k, { reach: smooth(clamp01(g.strike / D.strike)), lean: 0.25, lift: 0.1 })
    if (Math.random() < dt * 16) shed(a, g.sx, g.sz, 1, 0.2, 2.3, soot)
    if (g.strike >= D.strike) {
      ctx.addStress(SHIFT.stress.taken)
      hud.flash('red')
      hud.shake()
      sfx.ghostScream()
      shed(a, g.sx, g.sz, 70, 0.2, 2.3, soot)
      hud.toast('It had you. The lights come back by themselves.', 'bad')
      ctx.dip(true)
      end()
    }
  }

  // --- The crucifix ---
  function useCrucifix(time) {
    if (time < cross.readyAt) {
      sfx.error()
      hud.toast(`The crucifix is cold. ${Math.ceil(cross.readyAt - time)}s`, '')
      return false
    }
    const p = pl()
    const r = C.crucifix.radius
    let n = 0
    if (cur && !cur.out) {
      if ((cur.kind === 'flier' || cur.kind === 'crier') && Math.hypot(cur.x - p.x, cur.z - p.z) <= r) {
        dispel(cur.x, cur.z, true)
        cur.out = true
        cur.quiet = false
        n++
      } else if (cur.kind === 'dark' && cur.strike > 0) {
        // It cannot be banished, only driven back for a moment.
        shed(null, cur.sx, cur.sz, 40, 0.2, 2.2, soot)
        cur.strike = 0.01
        cur.k = 0
        hud.toast('It flinched. The breaker, quickly!', 'gold')
        n++
      }
    }
    n += ctx.banishSpirits(p.x, p.z, r)
    cross.span = n ? C.crucifix.cooldown : C.crucifix.missCooldown
    cross.readyAt = time + cross.span
    cross.was = false
    cross.fx = 1
    cross.x = player.position.x
    cross.y = player.position.y
    cross.z = player.position.z
    ctx.kick()
    if (n) {
      sfx.banish()
      hud.flash('white')
    } else {
      sfx.banishMiss()
      hud.toast('Nothing answers.', '')
    }
    const big = n ? 1 : 0.4
    holy.burst(Math.round(90 * big), (q) => {
      const a = Math.random() * Math.PI * 2
      const s = (2.5 + Math.random() * 3.5) * big
      q.x = cross.x
      q.y = cross.y + 1.2 + Math.random() * 0.4
      q.z = cross.z
      q.vx = Math.cos(a) * s
      q.vz = Math.sin(a) * s
      q.vy = 0.4 + Math.random() * 1.6
    })
    dust.burst(Math.round(70 * big), (q) => {
      const a = Math.random() * Math.PI * 2
      const d = Math.random() * r * big
      q.x = cross.x + Math.cos(a) * d
      q.y = cross.y + 0.2 + Math.random() * 2.2
      q.z = cross.z + Math.sin(a) * d
      q.vy = 0.1 + Math.random() * 0.3
    })
    cross.big = big
    return true
  }
  function crossFx(dt, time) {
    if (cross.fx > 0) {
      cross.fx = Math.max(0, cross.fx - dt * 1.5)
      const u = 1 - cross.fx
      const r = C.crucifix.radius * (cross.big ?? 1)
      ring.visible = pillar.visible = cross.fx > 0
      ring.position.set(cross.x, cross.y + 0.06, cross.z)
      ring.scale.setScalar(0.3 + smooth(clamp01(u * 1.6)) * r)
      ringMat.opacity = 0.9 * cross.fx * (cross.big ?? 1)
      pillar.position.set(cross.x, cross.y + 1.6, cross.z)
      pillar.scale.set(0.5 + u * 1.2, 1, 0.5 + u * 1.2)
      pillarMat.opacity = 0.35 * cross.fx * cross.fx * (cross.big ?? 1)
      holyLight.position.set(cross.x, cross.y + 1.7, cross.z)
      holyLight.intensity = 26 * cross.fx * cross.fx * (cross.big ?? 1)
    } else if (holyLight.intensity) {
      holyLight.intensity = 0
      ring.visible = pillar.visible = false
    }
    if (!cross.was && time >= cross.readyAt) {
      cross.was = true
      if (owned()) sfx.crossReady()
    }
  }

  const KINDS = { flier: startFlier, crier: startCrier, tape: startTape, dark: startDark }
  function start(kind = null) {
    if (cur) return false
    const k = kind ?? one(['flier', 'flier', 'flier', 'crier', 'crier', 'tape', 'tape', 'dark', 'dark'])
    if (!KINDS[k]) return false
    KINDS[k]()
    return true
  }

  return {
    get active() {
      return cur?.kind ?? null
    },
    // Holding the breaker: nothing else can be done.
    get busy() {
      return !!cur?.holding
    },
    // 0..1: how much of the rooms behind the booth is still lit (X-ray hall, lounge).
    get backK() {
      return Math.min(zoneK.xray, 0.35 + 0.65 * zoneK.lounge)
    },
    start,
    useCrucifix,
    // Dev: put the current apparition somewhere.
    move(x, z) {
      if (!cur) return
      cur.x = cur.sx = x
      cur.z = cur.sz = z
      if (cur.a) place(cur.a, x, z)
    },
    // A wisp of cold off something standing at (x, z) (the spirit in the queue).
    mist: (x, z) => shed(null, x, z, 2, 0.02, 0.7),
    charge: (time) => clamp01(1 - (cross.readyAt - time) / cross.span),
    reset(n = 0) {
      if (cur) end()
      for (const id in apps) apps[id].g.visible = false
      for (const z of ZONES) zoneK[z.id] = 1
      darkAll = 1
      const x = n >= C.from ? C.perShift(n) : 0
      left = Math.floor(x) + (Math.random() < x - Math.floor(x) ? 1 : 0)
      nextAt = rnd(C.first[0], C.first[1])
      cross.readyAt = 0
      cross.was = true
      cross.fx = 0
      chill = 0
      hud.chill(0)
      hud.hold(null)
      holdShown = false
      ghostLight.intensity = 0
      holyLight.intensity = 0
      ring.visible = pillar.visible = false
    },
    targets() {
      const out = []
      if (!owned()) out.push({ id: 'gh:cross', mesh: mountHit, anchor: mountAnchor, prompt: `Buy Crucifix ($${ctx.perkPrice(C.crucifix.perk)})` })
      if (cur?.kind === 'dark' && !cur.holding) out.push({ id: 'gh:breaker', mesh: ctx.breaker.hit, anchor: ctx.breaker.anchor, prompt: 'Reset the Breaker' })
      return out
    },
    interact(id) {
      if (id === 'gh:cross') {
        const r = ctx.buyPerk(C.crucifix.perk)
        if (r === 'ok' || r === 'owned') {
          sfx.banishMiss()
          hud.toast('Crucifix taken. Slot 3: it banishes ghosts within 4 m.', 'gold')
          const w = mount.getWorldPosition(tmp)
          holy.burst(24, (q) => {
            q.x = w.x + (Math.random() - 0.5) * 0.3
            q.y = w.y + (Math.random() - 0.5) * 0.5
            q.z = w.z - 0.1
            q.vz = -0.4 - Math.random() * 0.8
            q.vx = (Math.random() - 0.5) * 1.2
            q.vy = Math.random() * 1.2
          })
          ctx.give()
        } else {
          sfx.error()
          hud.toast(`The crucifix costs $${ctx.perkPrice(C.crucifix.perk)}.`, 'bad')
        }
        return
      }
      if (id === 'gh:breaker' && cur?.kind === 'dark' && !cur.holding) {
        cur.holding = true
        cur.hold = 0
        cur.arc = 0
        ctx.freeze(true)
        sfx.breakerArc()
      }
    },
    // After the room's own light pass: each room the dark has taken stays out.
    applyLights(hemi, sun, roomLights, lightMats) {
      if (darkAll > 0.995) return
      for (const l of roomLights) l.light.intensity *= l.hall || l.scr ? zoneK.hall : zoneK.booth
      const front = (zoneK.hall + zoneK.booth) / 2
      for (const m of lightMats) m.color.multiplyScalar(0.08 + 0.92 * front)
      // The fill light falls away faster than the rooms go, so what is out really looks out
      // from a room that is still lit.
      const amb = 0.1 + 0.9 * Math.pow(darkAll, 1.6)
      hemi.intensity *= amb
      sun.intensity *= 0.04 + 0.96 * Math.pow(darkAll, 1.6)
      scene.environmentIntensity *= amb
    },
    update(dt, time) {
      t += dt
      // The mount: candle flicker, the crucifix swinging a little on its hook, gone once it is yours.
      const have = owned()
      if (tagOwned !== have) {
        tagOwned = have
        hung.visible = !have
        tag.paint(have ? 'TAKEN' : 'CRUCIFIX', have ? 'slot 3' : `$${ctx.perkPrice(C.crucifix.perk)}`, have ? '#7dff9a' : '#ffcf5a')
      }
      hung.rotation.z = Math.sin(t * 1.3) * 0.03
      flame.scale.set(1 + Math.sin(t * 23) * 0.12, 1 + Math.sin(t * 17 + 1) * 0.22, 1)
      flameMat.color.setRGB(1, 0.62, 0.22).multiplyScalar(2.4 + Math.sin(t * 19) * 0.6)
      crossFx(dt, time)

      // Lights: each zone eases to where the dark has left it.
      let sum = 0
      for (let i = 0; i < ZONES.length; i++) {
        const id = ZONES[i].id
        const want = cur?.kind === 'dark' && i < cur.n ? 0 : 1
        const rate = want ? 2.4 : 5
        zoneK[id] += (want - zoneK[id]) * Math.min(1, dt * rate)
        // A dying tube: it stutters on the way down.
        if (!want && zoneK[id] > 0.05 && Math.random() < dt * 12) zoneK[id] *= 0.4
        sum += zoneK[id]
      }
      darkAll = sum / ZONES.length
      for (const id in apps) apps[id].open = Math.max(0, apps[id].open - dt * 0.6)

      if (cur) {
        if (ctx.blocked(true) || (cur.kind === 'dark' && ctx.lockdownActive())) {
          // A crash out or the end of the shift takes it with it.
          end()
        } else if (cur.kind === 'flier') updateFlier(cur, dt)
        else if (cur.kind === 'crier') updateCrier(cur, dt)
        else if (cur.kind === 'tape') updateTape(cur, dt)
        else if (cur.kind === 'dark') updateDark(cur, dt)
      } else if (left > 0 && !ctx.blocked(false)) {
        nextAt -= dt
        if (nextAt <= 0) {
          left--
          start()
        }
      }

      // Frost at the edge of the screen and a cold light on whatever is near.
      let near = 0
      let gx = 0
      let gz = 0
      let lit = false
      if (cur && cur.a && cur.a.g.visible && !cur.a.dark) {
        const p = pl()
        gx = cur.x
        gz = cur.z
        lit = true
        if (cur.kind !== 'tape') near = clamp01(1 - Math.hypot(gx - p.x, gz - p.z) / C.chillRange) * (cur.k ?? 1)
      } else if (cur?.kind === 'dark' && cur.strike > 0) near = 0.9 * cur.k
      chill += (near - chill) * Math.min(1, dt * 3)
      const shown = Math.round(chill * 20) / 20
      if (shown !== chillShown) {
        chillShown = shown
        hud.chill(shown)
      }
      if (lit) {
        ghostLight.position.set(O.x + gx, 1.5, O.z + gz)
        ghostLight.intensity = (1.6 + Math.sin(t * 9) * 0.4) * (cur.k ?? 1)
      } else ghostLight.intensity = 0
    },
    debug: () => ({ active: cur?.kind ?? null, left, nextAt: Math.round(nextAt), chill: Math.round(chill * 100) / 100, zones: Object.fromEntries(Object.entries(zoneK).map(([k, v]) => [k, Math.round(v * 100) / 100])), cross: Math.round(cross.readyAt), cur: cur && { state: cur.state, x: cur.x && Math.round(cur.x * 10) / 10, z: cur.z && Math.round(cur.z * 10) / 10, i: cur.i, n: cur.n, k: cur.k && Math.round(cur.k * 100) / 100, look: cur.look, watched: cur.watched && Math.round(cur.watched * 10) / 10, unw: cur.unw && Math.round(cur.unw), strike: cur.strike && Math.round(cur.strike * 10) / 10, holding: cur.holding, out: cur.out } }),
  }
}
