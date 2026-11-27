// Lobby set pieces: the Gear Depot stall (crates for cash), the Payroll Vault,
// the shuttle bus with the class-picker zone, class statues on pedestals,
// leaderboards, the daily quests board, the "next update" teaser screen, the
// free-gifts billboard, a bench, the moon and an airliner circling overhead.
// Each piece registers its interactables (walk up + E / tap) and sound loops.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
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
  TorusGeometry,
  Vector3,
} from 'three'
import { AIRPORT_NAME, CLASSES, CRATES, LOBBY, STATUES } from '../config.js'
import { label, neon, put, setNeonColor, solidBox } from '../propkit.js'
import { beam, lightPool, mat, mats, rbox } from './kit.js'
import { buildFigure } from './figure.js'
import { makeAnimator } from '../avatar/animator.js'
import { makeLife } from '../avatar/life.js'
import { paintBusLivery, paintGiftBoard, paintLeaderboard, paintMarquee, paintMoon, paintPriceTag, paintQuestBoard, paintRadial, paintTeaser, slantText, FONT, roundRect, tex } from './paint.js'

const italic = (px = 96) => `italic 700 ${px}px Fredoka, "Arial Black", sans-serif`
const money = (n) => `$${n.toLocaleString('en-US')}`

function canvasPlane(w, h, cw, ch, { basic = true, bright = 1 } = {}) {
  const c = document.createElement('canvas')
  c.width = cw
  c.height = ch
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  const m = basic ? new MeshBasicMaterial({ map: t }) : new MeshStandardMaterial({ map: t, roughness: 0.6 })
  if (basic) m.color.setScalar(bright)
  const mesh = new Mesh(new PlaneGeometry(w, h), m)
  return { mesh, canvas: c, texture: t }
}

// Places a local-frame group (front = +Z) at x, z with a yaw, and converts
// local points to world for colliders / interactables.
function frame(root, x, z, yaw) {
  const g = new Group()
  g.position.set(x, 0, z)
  g.rotation.y = yaw
  root.add(g)
  g.updateMatrixWorld()
  const w = new Vector3()
  g.world = (lx, ly, lz) => {
    g.updateMatrixWorld()
    return g.localToWorld(w.set(lx, ly, lz)).clone()
  }
  // Axis-aligned-after-yaw box collider from local centre + half extents.
  g.solid = (lx, ly, lz, hx, hy, hz) => {
    const p = g.world(lx, ly, lz)
    solidBox(hx, hy, hz, p.x, p.y, p.z, yaw)
  }
  return g
}

export function buildProps(root, { addLight, createEmitter, playerName }) {
  const out = { interactables: [], loops: [], updaters: [] }
  const add = (o) => out.interactables.push(o)

  buildStall(root, out, add, addLight, createEmitter)
  buildVault(root, out, add, addLight, createEmitter)
  buildBus(root, out, add)
  out.statues = buildStatues(root, add, createEmitter)
  out.boards = buildBoards(root, out, add, playerName)
  buildBench(root)
  buildSky(root, out)
  return out
}

// --- Gear Depot ------------------------------------------------------------------
function buildStall(root, out, add, addLight, createEmitter) {
  const m = mats()
  const S = LOBBY.stall
  const g = frame(root, S.x, S.z, -Math.PI / 2) // front faces west
  const W = 15
  const D = 7.5
  const navy = mat('#1a2a66', 0.5)
  const top = mat('#7a3a2a', 0.55)
  // Raised floor + counter with cubby holes full of cases.
  put(g, new BoxGeometry(W, 0.35, D), mat('#2a2f3c', 0.8), 0, 0.17, 0)
  put(g, rbox(W - 0.6, 1.25, 1.4, 0.06), navy, 0, 0.62 + 0.35, D / 2 - 0.9)
  put(g, rbox(W - 0.4, 0.12, 1.7, 0.04), top, 0, 1.66, D / 2 - 0.95)
  put(g, new BoxGeometry(W - 0.4, 0.08, 0.08), m.gold, 0, 1.58, D / 2 - 0.08, false)
  const caseCols = ['#cfd5df', '#2f4f8f', '#3a3d46', '#d9dde5', '#22252c']
  for (let k = 0; k < 6; k++) {
    const x = -W / 2 + 1.6 + k * 2.3
    put(g, new BoxGeometry(2.0, 0.9, 0.1), mat('#0b1030', 0.9), x, 0.95, D / 2 - 0.17, false)
    put(g, rbox(1.3, 0.62, 0.6, 0.08), mat(caseCols[k % caseCols.length], 0.45, 0.3), x, 0.82, D / 2 - 0.5)
    put(g, new BoxGeometry(0.5, 0.1, 0.08), m.iron, x, 1.05, D / 2 - 0.18, false)
  }
  g.solid(0, 0.9, D / 2 - 0.9, W / 2, 0.9, 0.85)
  // Back wall with shelves of cases and wall-mounted gear.
  put(g, new BoxGeometry(W - 1, 4.2, 0.3), mat('#eceef2', 0.7), 0, 2.45, -D / 2 + 0.5)
  for (const y of [1.6, 2.6]) put(g, new BoxGeometry(5.5, 0.1, 0.7), top, -3.5, y, -D / 2 + 0.9)
  for (let k = 0; k < 8; k++) put(g, rbox(1.1, 0.5, 0.5, 0.06), mat(caseCols[k % 5], 0.45, 0.3), -5.6 + (k % 4) * 1.4, 1.92 + Math.floor(k / 4) * 1.0, -D / 2 + 0.9)
  g.solid(0, 2.4, -D / 2 + 0.5, W / 2 - 0.5, 2.4, 0.3)
  // Gear on the wall: blasters (glowing accents), a bolt staff and a trident.
  const blaster = (x, y, accent) => {
    const b = new Group()
    b.position.set(x, y, -D / 2 + 0.75)
    g.add(b)
    put(b, rbox(1.3, 0.32, 0.22, 0.08), mat('#e8eaf0', 0.4, 0.3), 0, 0, 0, false)
    put(b, rbox(0.3, 0.5, 0.18, 0.06), mat('#2a2d36', 0.5), -0.3, -0.32, 0, false)
    put(b, new CylinderGeometry(0.07, 0.07, 0.5, 10), mat('#2a2d36', 0.5), 0.85, 0.02, 0, false).rotation.z = Math.PI / 2
    put(b, new BoxGeometry(0.9, 0.08, 0.24), neon(accent, 3), 0.05, 0.12, 0, false)
    put(b, new SphereGeometry(0.09, 8, 6), neon(accent, 4), 1.12, 0.02, 0, false)
  }
  blaster(1.6, 3.4, '#ff4fd8')
  blaster(1.6, 2.6, '#a84cff')
  blaster(1.6, 1.8, '#3fd6ff')
  const staff = new Group()
  staff.position.set(4.6, 2.6, -D / 2 + 0.75)
  staff.rotation.z = -0.5
  g.add(staff)
  put(staff, new CylinderGeometry(0.06, 0.06, 3.2, 8), mat('#2f3a66', 0.4, 0.5), 0, 0, 0, false)
  for (let k = 0; k < 4; k++) put(staff, new BoxGeometry(0.34, 0.16, 0.05), neon('#ffd23d', 3.2), (k % 2 ? 0.12 : -0.12), 0.9 - k * 0.5, 0.06, false).rotation.z = k % 2 ? 0.6 : -0.6
  const tri = new Group()
  tri.position.set(6.0, 2.8, -D / 2 + 0.75)
  tri.rotation.z = 0.45
  g.add(tri)
  put(tri, new CylinderGeometry(0.06, 0.06, 3.4, 8), mat('#1f4b8a', 0.4, 0.5), 0, 0, 0, false)
  for (const dx of [-0.25, 0, 0.25]) put(tri, new ConeGeometry(0.08, 0.7, 6), neon('#ff9a2a', 3), dx, 1.95, 0, false)
  // Steel truss: corner posts, lattice bracing, roof beams.
  const steel = mat('#5d6577', 0.4, 0.75)
  const posts = [[-W / 2 + 0.3, D / 2 - 0.3], [W / 2 - 0.3, D / 2 - 0.3], [-W / 2 + 0.3, -D / 2 + 0.3], [W / 2 - 0.3, -D / 2 + 0.3]]
  const H = 6.2
  for (const [x, z] of posts) {
    put(g, new BoxGeometry(0.34, H, 0.34), steel, x, H / 2, z)
    g.solid(x, H / 2, z, 0.2, H / 2, 0.2)
  }
  const truss = (ax, az, bx, bz, y) => {
    const len = Math.hypot(bx - ax, bz - az)
    const yaw = Math.atan2(bx - ax, bz - az)
    const t = new Group()
    t.position.set((ax + bx) / 2, y, (az + bz) / 2)
    t.rotation.y = yaw
    g.add(t)
    put(t, new BoxGeometry(0.14, 0.14, len), steel, 0, 0.4, 0, false)
    put(t, new BoxGeometry(0.14, 0.14, len), steel, 0, -0.4, 0, false)
    const n = Math.round(len / 0.9)
    for (let k = 0; k < n; k++) {
      const d = put(t, new BoxGeometry(0.06, 0.95, 0.06), steel, 0, 0, -len / 2 + (k + 0.5) * (len / n), false)
      d.rotation.x = k % 2 ? 0.75 : -0.75
    }
  }
  truss(posts[0][0], posts[0][1], posts[1][0], posts[1][1], H - 0.4)
  truss(posts[2][0], posts[2][1], posts[3][0], posts[3][1], H - 0.4)
  truss(posts[0][0], posts[0][1], posts[2][0], posts[2][1], H - 0.4)
  truss(posts[1][0], posts[1][1], posts[3][0], posts[3][1], H - 0.4)
  // Marquee sign, tilted toward the plaza, with a gold emblem.
  const marquee = canvasPlane(9.5, 2.8, 1024, 300, { bright: 1.5 })
  marquee.canvas.getContext('2d').drawImage(paintMarquee('GEAR DEPOT'), 0, 0)
  marquee.texture.needsUpdate = true
  marquee.mesh.position.set(0, H + 1.0, D / 2 - 0.2)
  marquee.mesh.rotation.x = -0.18
  g.add(marquee.mesh)
  put(g, rbox(9.9, 3.1, 0.3, 0.12), mat('#0d1430', 0.5), 0, H + 1.0, D / 2 - 0.38).rotation.x = -0.18
  const emblem = put(g, new CylinderGeometry(0.55, 0.55, 0.2, 24), m.gold, 0, H + 2.45, D / 2 - 0.5)
  emblem.rotation.x = Math.PI / 2
  // Spotlights hanging off the truss, each with a beam and a warm pool.
  for (const x of [-5, 0, 5]) {
    const sp = put(g, new CylinderGeometry(0.22, 0.3, 0.5, 12), m.steelDark, x, H - 0.9, D / 2 - 1.2, false)
    sp.rotation.x = 0.5
    put(g, new CircleGeometry(0.2, 12), m.bulb, x, H - 1.1, D / 2 - 1.05, false).rotation.x = Math.PI / 2 + 0.5
    const p = g.world(x, 0, D / 2 - 0.4)
    beam(root, p.x, H - 1.1, p.z, H - 1.4, 1.8, '#fff1cf', 0.06)
    lightPool(root, p.x, p.z, 3.2, '#ffe5b0', 0.35, 0.37)
  }
  // Floodlight panels (yellow LED arrays) on the truss corners.
  for (const [x, z] of [[-W / 2 + 0.3, D / 2], [W / 2 - 0.3, D / 2]]) {
    put(g, rbox(1.1, 0.6, 0.18, 0.04), m.steelDark, x, H + 0.3, z + 0.1, false)
    for (let k = 0; k < 3; k++) put(g, new PlaneGeometry(0.22, 0.4), neon('#ffd84a', 3.2), x - 0.3 + k * 0.3, H + 0.3, z + 0.2, false)
  }
  const lightPos = g.world(0, 3.4, D / 2 + 1.5)
  if (addLight) addLight(lightPos.x, lightPos.y, lightPos.z, m.bulb)

  // Featured crates on glowing pads, with price labels and interactables.
  const crateSpots = [-3.2, 3.2]
  CRATES.filter((c) => !c.shopOnly).forEach((c, i) => {
    const cx = crateSpots[i]
    const cz = D / 2 - 0.9
    const pad = put(g, rbox(2.5, 0.12, 1.4, 0.05), neon(i ? '#ff9b1f' : '#29e0ff', 2.6), cx, 1.76, cz, false)
    void pad
    const crate = buildCrateModel(c, i)
    crate.userData.dynamic = true
    crate.position.set(cx, 1.82, cz)
    crate.rotation.y = i ? -0.15 : 0.15
    g.add(crate)
    const name = label(c.name, 0.62, { color: i ? '#ffd23d' : '#8fd8ff', outline: '#0b1024', font: italic() })
    name.position.copy(g.world(cx, 4.35, cz))
    root.add(name)
    const price = label(money(c.price), 0.55, { color: '#ffffff', outline: '#0b1024', font: italic() })
    price.position.copy(g.world(cx, 3.75, cz))
    root.add(price)
    const wp = g.world(cx, 1.8, D / 2 + 1.0)
    add({ id: `crate:${c.id}`, x: wp.x, z: wp.z, radius: 2.6, prompt: `Open ${c.name} (${money(c.price)})`, crate: c.id, anchor: g.world(cx, 2.4, cz) })
    // Sparkles drifting up around the crate.
    const ce = g.world(cx, 2.2, cz)
    createEmitter({ count: 14, texture: 'spark', life: [1.2, 2.2], size: [0.12, 0.24], color: i ? '#ffc23d' : '#5fe6ff', spawn: (p) => {
      p.x = ce.x + (Math.random() - 0.5) * 1.8
      p.y = ce.y - 0.3 + Math.random() * 0.4
      p.z = ce.z + (Math.random() - 0.5) * 1.4
      p.vy = 0.35 + Math.random() * 0.4
    } })
    out.updaters.push((dt, t) => {
      crate.position.y = 1.82 + Math.sin(t * 1.6 + i) * 0.03
      crate.rotation.y = (i ? -0.15 : 0.15) + Math.sin(t * 0.6 + i) * 0.08
    })
  })
  // Clerk behind the counter.
  const clerk = buildFigure(CLASSES[0])
  clerk.userData.dynamic = true
  clerk.position.set(0, 0.35, D / 2 - 2.6)
  g.add(clerk)
  const clerkAnim = makeAnimator(clerk)
  const clerkLife = makeLife(clerk, { persona: 'cheerful' })
  out.updaters.push((dt, t) => {
    clerk.rotation.y = Math.sin(t * 0.4) * 0.35
    clerkAnim.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
    clerkLife.update(dt, t, {})
  })
  out.loops.push({ kind: 'neon', ...xyz(g.world(0, 2, D / 2)), radius: 16, level: 0.6 })
}

const xyz = (v) => ({ x: v.x, y: v.y, z: v.z })

// Hard-shell crate: rounded body, darker lid seam, metal corners, latches,
// a handle and a coloured emblem band.
export function buildCrateModel(c, fancy) {
  const g = new Group()
  const body = mat(fancy ? '#151515' : '#d9dde5', 0.45, 0.25)
  const accent = mat(c.color, 0.35, fancy ? 0.7 : 0.2)
  put(g, rbox(1.9, 1.0, 1.1, 0.14), body, 0, 0.5, 0)
  put(g, rbox(1.96, 0.12, 1.16, 0.05), accent, 0, 0.62, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(g, rbox(0.28, 1.04, 0.28, 0.06), accent, sx * 0.86, 0.5, sz * 0.47, false)
  for (const sx of [-0.45, 0.45]) put(g, rbox(0.22, 0.3, 0.08, 0.03), mat('#2a2a2a', 0.3, 0.8), sx, 0.6, 0.58, false)
  put(g, new TorusGeometry(0.22, 0.05, 6, 12, Math.PI), mat('#222', 0.5), 0, 1.0, 0, false)
  const em = put(g, new CylinderGeometry(0.22, 0.22, 0.05, 20), fancy ? neon('#ffd23d', 2) : neon('#5fd0ff', 2), 0, 0.36, 0.56, false)
  em.rotation.x = Math.PI / 2
  return g
}

// --- Payroll Vault -----------------------------------------------------------------
function buildVault(root, out, add, addLight, createEmitter) {
  const m = mats()
  const V = LOBBY.vault
  const g = frame(root, V.x, V.z, Math.PI) // front faces north
  const silver = mat('#e6eaf0', 0.42, 0.3)
  const dark = mat('#5a6170', 0.4, 0.6)
  put(g, rbox(9, 5.2, 4.2, 0.3), silver, 0, 2.6, -1.4)
  g.solid(0, 2.6, -1.4, 4.5, 2.6, 2.1)
  // Rivet rows.
  for (let k = 0; k < 14; k++) for (const y of [0.4, 4.8]) put(g, new SphereGeometry(0.07, 6, 4), dark, -4.2 + k * 0.65, y, 0.72, false)
  // Door ring and the glowing interior full of cash and gold.
  const ring = put(g, new TorusGeometry(1.9, 0.38, 16, 40), mat('#b9c0cc', 0.3, 0.8), -0.6, 2.5, 0.72)
  void ring
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2
    put(g, new BoxGeometry(0.2, 0.2, 0.3), dark, -0.6 + Math.cos(a) * 2.35, 2.5 + Math.sin(a) * 2.35, 0.72, false)
  }
  // Interior: deep blue rim to an icy centre (painted), with frosty blocks of cash and gold.
  const ic = document.createElement('canvas')
  ic.width = ic.height = 256
  const ictx = ic.getContext('2d')
  const igr = ictx.createRadialGradient(128, 128, 10, 128, 128, 128)
  igr.addColorStop(0, '#d8f8ff')
  igr.addColorStop(0.45, '#4fcfff')
  igr.addColorStop(1, '#0a3a8a')
  ictx.fillStyle = igr
  ictx.fillRect(0, 0, 256, 256)
  const iTex = new CanvasTexture(ic)
  iTex.colorSpace = SRGBColorSpace
  const insideMat = new MeshBasicMaterial({ map: iTex })
  insideMat.color.setScalar(1.15)
  put(g, new CircleGeometry(1.75, 40), insideMat, -0.6, 2.5, 0.5, false)
  const goldMat = neon('#ffcf4a', 1.4)
  const cashMat = mat('#3fbf62', 0.6)
  for (let k = 0; k < 7; k++) put(g, new BoxGeometry(0.55, 0.22, 0.3), goldMat, -1.4 + (k % 4) * 0.55, 1.2 + Math.floor(k / 4) * 0.24, 0.62, false)
  for (let k = 0; k < 6; k++) put(g, new BoxGeometry(0.5, 0.18, 0.28), cashMat, -1.2 + (k % 3) * 0.55, 1.75 + Math.floor(k / 3) * 0.2, 0.58, false)
  // The door: a heavy disc on a hinge with a spoked wheel; swings open when pay is ready.
  const hinge = new Group()
  hinge.userData.dynamic = true
  hinge.position.set(1.4, 2.5, 0.9)
  g.add(hinge)
  const door = new Group()
  door.position.set(1.9, 0, 0)
  hinge.add(door)
  const disc = put(door, new CylinderGeometry(1.95, 1.95, 0.55, 40), mat('#cfd5de', 0.3, 0.8), 0, 0, 0)
  disc.rotation.x = Math.PI / 2
  for (let k = 0; k < 3; k++) {
    const spoke = put(door, new BoxGeometry(2.4, 0.14, 0.14), dark, 0, 0, 0.42, false)
    spoke.rotation.z = (k / 3) * Math.PI
  }
  put(door, new TorusGeometry(1.25, 0.08, 8, 30), dark, 0, 0, 0.32, false)
  const wheel = put(door, new CylinderGeometry(0.3, 0.3, 0.3, 16), dark, 0, 0, 0.45, false)
  wheel.rotation.x = Math.PI / 2
  // Sign on top.
  const signW = 7.2
  const sign = canvasPlane(signW, 2.2, 1024, 320, { bright: 1.4 })
  const sc = sign.canvas.getContext('2d')
  const gr = sc.createLinearGradient(0, 0, 0, 320)
  gr.addColorStop(0, '#0b1a55')
  gr.addColorStop(1, '#0a1240')
  sc.fillStyle = gr
  roundRect(sc, 4, 4, 1016, 312, 40)
  sc.fill()
  sc.strokeStyle = '#47d7ff'
  sc.lineWidth = 12
  roundRect(sc, 14, 14, 996, 292, 32)
  sc.stroke()
  for (let k = 0; k < 6; k++) {
    sc.fillStyle = '#47d7ff'
    sc.beginPath()
    sc.moveTo(40 + k * 34, 300)
    sc.lineTo(70 + k * 34, 300)
    sc.lineTo(110 + k * 34, 20)
    sc.lineTo(80 + k * 34, 20)
    sc.fill()
    sc.beginPath()
    sc.moveTo(980 - k * 34, 300)
    sc.lineTo(950 - k * 34, 300)
    sc.lineTo(910 - k * 34, 20)
    sc.lineTo(940 - k * 34, 20)
    sc.fill()
  }
  slantText(sc, 'PAYROLL', 512, 110, { px: 110, fill: '#ffffff', outline: '#0b1024', ow: 14 })
  slantText(sc, 'VAULT', 512, 225, { px: 120, fill: '#5fe6ff', outline: '#06203a', ow: 14 })
  sign.texture.needsUpdate = true
  sign.mesh.position.set(0, 6.2, 0.5)
  g.add(sign.mesh)
  put(g, rbox(signW + 0.4, 2.5, 0.4, 0.2), mat('#c9d0da', 0.35, 0.7), 0, 6.2, 0.25)
  for (const x of [-2.6, 0, 2.6]) {
    put(g, rbox(0.6, 0.18, 0.4, 0.05), m.steelDark, x, 7.55, 0.6, false)
    put(g, new PlaneGeometry(0.5, 0.3), m.bulb, x, 7.45, 0.82, false).rotation.x = -Math.PI / 2
  }
  // Countdown screen above the door.
  const screen = canvasPlane(2.6, 0.7, 512, 136, { bright: 1.2 })
  screen.mesh.position.set(-0.6, 4.75, 0.74)
  g.add(screen.mesh)
  // Side crates of cash and ice-blue light.
  for (const [x, z] of [[-5.4, 0.2], [-5.5, -1.2], [5.2, 0.6]]) {
    put(g, rbox(1.4, 1.0, 1.2, 0.06), mat('#c9d0da', 0.4, 0.6), x, 0.5, z)
    put(g, new BoxGeometry(1.2, 0.2, 1.0), neon('#7fe9ff', 1.3), x, 1.08, z, false)
    g.solid(x, 0.5, z, 0.7, 0.5, 0.6)
  }
  const front = g.world(-0.6, 0, 3.2)
  lightPool(root, front.x, front.z, 5.5, '#5fd8ff', 0.4)
  const lp = g.world(-0.6, 3.5, 6)
  if (addLight) addLight(lp.x, lp.y, lp.z, m.bulb, '#7fdcff')
  // Frosty mist rolling out of the open door, and sparkles.
  const mouth = g.world(-0.6, 1.2, 1.2)
  const forward = g.world(-0.6, 1.2, 2.2).sub(mouth)
  const mist = createEmitter({ count: 26, additive: false, texture: 'dot', life: [2.5, 4.5], size: [1.2, 2.4], color: '#cfefff', alpha: 0.13, fadeIn: 0.25, fadeOut: 0.6, drag: 0.4, spawn: (p) => {
    p.x = mouth.x + (Math.random() - 0.5) * 2
    p.y = 0.4 + Math.random() * 1.4
    p.z = mouth.z + (Math.random() - 0.5) * 0.6
    p.vx = forward.x * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.3
    p.vz = forward.z * (0.5 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.3
    p.vy = -0.05
  } })
  const glints = createEmitter({ count: 24, texture: 'spark', life: [0.6, 1.4], size: [0.12, 0.3], color: '#bff4ff', fadeIn: 0.2, fadeOut: 0.6, spawn: (p) => {
    const a = Math.random() * Math.PI * 2
    const r = Math.random() * 1.8
    const c = g.world(-0.6 + Math.cos(a) * r, 2.5 + Math.sin(a) * r, 0.9)
    p.x = c.x
    p.y = c.y
    p.z = c.z
    p.vy = 0.15
  } })
  const anchor = g.world(-0.6, 2.6, 2)
  const pos = g.world(-0.6, 0, 3.3)
  const vault = { id: 'vault', x: pos.x, z: pos.z, radius: 3.6, prompt: 'Collect payroll', anchor, ready: true, ringR: 2.2 }
  add(vault)
  let openT = 1
  let shown = ''
  const paintScreen = (text, color) => {
    if (text === shown) return
    shown = text
    const c = screen.canvas.getContext('2d')
    c.fillStyle = '#06101f'
    c.fillRect(0, 0, 512, 136)
    c.strokeStyle = color
    c.lineWidth = 8
    c.strokeRect(6, 6, 500, 124)
    c.fillStyle = color
    c.font = FONT(68, 700)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(text, 256, 72)
    screen.texture.needsUpdate = true
  }
  out.vault = {
    setReadyIn(seconds) {
      vault.ready = seconds <= 0
      if (vault.ready) paintScreen('PAY READY!', '#39d36b')
      else paintScreen(`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`, '#5fe6ff')
    },
  }
  out.updaters.push((dt, t) => {
    const target = vault.ready ? 1 : 0
    openT += (target - openT) * Math.min(1, dt * 2.2)
    hinge.rotation.y = openT * 1.75
    wheel.rotation.y = t * (vault.ready ? 0.6 : 0)
    mist.setVisible(openT > 0.3)
    glints.setVisible(openT > 0.3)
  })
  out.loops.push({ kind: 'vault', ...xyz(anchor), radius: 18, level: 0.8 })
}

// --- Shuttle bus + class picker zone ---------------------------------------------
function buildBus(root, out, add) {
  const m = mats()
  const B = LOBBY.bus
  const g = frame(root, B.x, B.z, Math.PI) // nose toward the terminal (-Z)
  const L = 11
  const Wd = 2.7
  const white = mat('#f2f4f8', 0.35, 0.2)
  const navy = mat('#13308f', 0.4, 0.2)
  put(g, rbox(Wd, 1.5, L, 0.25), white, 0, 1.25, 0)
  put(g, rbox(Wd - 0.04, 1.3, L - 0.3, 0.3), white, 0, 2.55, 0)
  put(g, new BoxGeometry(Wd + 0.02, 0.9, L - 1.2), m.glass, 0, 2.45, -0.2) // window band
  for (let k = 0; k < 8; k++) put(g, new BoxGeometry(Wd + 0.06, 0.95, 0.12), white, 0, 2.45, -L / 2 + 1.2 + k * 1.25, false)
  put(g, rbox(Wd + 0.04, 0.42, L + 0.04, 0.12), navy, 0, 0.72, 0) // skirt
  put(g, new BoxGeometry(Wd + 0.06, 0.1, L - 0.5), mat('#e2382f', 0.4), 0, 1.92, 0, false)
  // Livery on both sides.
  const liv = tex(paintBusLivery(AIRPORT_NAME))
  const livMat = new MeshStandardMaterial({ map: liv, roughness: 0.4 })
  for (const sx of [-1, 1]) {
    const p = put(g, new PlaneGeometry(L - 1.4, 1.3), livMat, sx * (Wd / 2 + 0.02), 1.3, 0, false)
    p.rotation.y = sx * Math.PI / 2
  }
  // Windscreen, lights, wheels, mirrors, door.
  const ws = put(g, new PlaneGeometry(Wd - 0.3, 1.25), m.glass, 0, 2.4, L / 2 + 0.03, false)
  void ws
  for (const sx of [-0.95, 0.95]) {
    put(g, new CircleGeometry(0.18, 14), neon('#fff4d0', 3), sx, 1.0, L / 2 + 0.05, false)
    put(g, new PlaneGeometry(0.3, 0.2), neon('#ff2020', 2.5), sx, 1.2, -L / 2 - 0.05, false).rotation.y = Math.PI
    const mirror = put(g, rbox(0.12, 0.4, 0.25, 0.04), m.iron, sx * 1.6, 2.4, L / 2 - 0.2, false)
    void mirror
  }
  for (const z of [L / 2 - 2, -L / 2 + 2.2]) for (const sx of [-1, 1]) {
    const w = put(g, new CylinderGeometry(0.55, 0.55, 0.38, 22), m.rubber, sx * (Wd / 2 - 0.1), 0.55, z)
    w.rotation.z = Math.PI / 2
    const hub = put(g, new CylinderGeometry(0.3, 0.3, 0.4, 16), m.steel, sx * (Wd / 2 - 0.08), 0.55, z, false)
    hub.rotation.z = Math.PI / 2
  }
  // Door on the plaza side (-X locally = +X world).
  put(g, new BoxGeometry(0.06, 2.2, 1.6), mat('#22324a', 0.1, 0.6), -Wd / 2 - 0.02, 1.6, L / 2 - 2.6, false)
  g.solid(0, 1.6, 0, Wd / 2, 1.6, L / 2)
  // Destination LED board.
  const dest = canvasPlane(2.0, 0.32, 512, 80, { bright: 1.6 })
  const dc = dest.canvas.getContext('2d')
  dc.fillStyle = '#100800'
  dc.fillRect(0, 0, 512, 80)
  dc.fillStyle = '#ffb300'
  dc.font = FONT(52, 700)
  dc.textAlign = 'center'
  dc.textBaseline = 'middle'
  dc.fillText('STAFF SHUTTLE', 256, 42)
  dest.texture.needsUpdate = true
  dest.mesh.position.set(0, 3.0, L / 2 + 0.04)
  g.add(dest.mesh)
  out.loops.push({ kind: 'idle', x: B.x, y: 1, z: B.z, radius: 16, level: 0.5 })

  // Class-picker zone and the floating signage above it.
  const C = LOBBY.classZone
  const zone = makeZoneBox(C.w, C.d, 2.4, '#ffd21f')
  zone.position.set(C.x, 0, C.z)
  root.add(zone)
  const s1 = label('NEW!', 1.3, { color: '#ffffff', outline: '#0b1024', font: italic() })
  s1.position.set(C.x - 1, 6.4, C.z - 3)
  const s2 = label('CLASSES', 1.15, { color: '#ffe11f', outline: '#0b1024', font: italic() })
  s2.position.set(C.x, 5.0, C.z)
  const s3 = label('Choose your role!', 0.8, { color: '#ffffff', outline: '#0b1024', font: italic() })
  s3.position.set(C.x, 4.0, C.z)
  root.add(s1, s2, s3)
  out.updaters.push((dt, t) => {
    s1.position.y = 6.4 + Math.sin(t * 2) * 0.12
    s1.material.rotation = Math.sin(t * 1.3) * 0.05
  })
  add({ id: 'classzone', x: C.x, z: C.z, radius: 3.2, prompt: 'Choose your class', auto: true })
  out.classZone = zone
}

// Glowing zone volume: gradient walls + bright edge strips (bloom) + faint floor.
export function makeZoneBox(w, d, h, color) {
  const g = new Group()
  const wallTex = makeFadeTex()
  const wall = new MeshBasicMaterial({ color, map: wallTex, transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const sides = [
    [0, d / 2, w, 0],
    [0, -d / 2, w, 0],
    [w / 2, 0, d, Math.PI / 2],
    [-w / 2, 0, d, Math.PI / 2],
  ]
  for (const [x, z, len, yaw] of sides) {
    const p = new Mesh(new PlaneGeometry(len, h), wall)
    p.position.set(x, h / 2, z)
    p.rotation.y = yaw
    p.renderOrder = 3
    g.add(p)
  }
  const edge = neon(color, 4)
  const strip = 0.12
  for (const [x, z, sw, sd] of [[0, d / 2, w + strip, strip], [0, -d / 2, w + strip, strip], [w / 2, 0, strip, d], [-w / 2, 0, strip, d]]) {
    const e = new Mesh(new BoxGeometry(sw, 0.06, sd), edge)
    e.position.set(x, 0.04, z)
    g.add(e)
  }
  const floorMat = new MeshBasicMaterial({ color, transparent: true, opacity: 0.16, blending: AdditiveBlending, depthWrite: false })
  const floor = new Mesh(new PlaneGeometry(w, d), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = 0.025
  g.add(floor)
  for (const m of [wall, edge, floorMat]) m.userData.unique = true
  g.userData = { wall, edge, floorMat, color: new Color(color) }
  g.setColor = (c) => {
    g.userData.color.set(c)
    wall.color.set(c)
    floorMat.color.set(c)
    setNeonColor(edge, c)
  }
  return g
}
let fadeTex = null
function makeFadeTex() {
  if (fadeTex) return fadeTex
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 128
  const ctx = c.getContext('2d')
  const gr = ctx.createLinearGradient(0, 128, 0, 0)
  gr.addColorStop(0, 'rgba(255,255,255,1)')
  gr.addColorStop(0.06, 'rgba(255,255,255,0.6)')
  gr.addColorStop(0.45, 'rgba(255,255,255,0.2)')
  gr.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gr
  ctx.fillRect(0, 0, 4, 128)
  fadeTex = new CanvasTexture(c)
  return fadeTex
}

// --- Class statues -------------------------------------------------------------------
function buildStatues(root, add, createEmitter) {
  const m = mats()
  const list = []
  for (const s of STATUES) {
    const cls = CLASSES.find((c) => c.id === s.id)
    const g = frame(root, s.x, s.z, s.yaw)
    const steel = mat('#2b3140', 0.35, 0.8)
    put(g, new CylinderGeometry(1.0, 1.15, 0.55, 28), steel, 0, 0.28, 0)
    put(g, new CylinderGeometry(0.9, 1.0, 0.2, 28), mat('#1a1f2a', 0.4, 0.8), 0, 0.65, 0)
    const ring = put(g, new TorusGeometry(1.03, 0.045, 8, 40), neon('#2fd8ff', 3.5), 0, 0.56, 0, false)
    ring.rotation.x = Math.PI / 2
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      const panel = put(g, new PlaneGeometry(0.35, 0.22), neon('#1aa8ff', 1.6), Math.sin(a) * 1.13, 0.3, Math.cos(a) * 1.13, false)
      panel.rotation.y = a
    }
    // Price screen on the front.
    const tag = canvasPlane(0.95, 0.3, 256, 80, { bright: 1.3 })
    tag.mesh.position.set(0, 0.33, 1.16)
    tag.mesh.rotation.x = -0.25
    g.add(tag.mesh)
    const fig = buildFigure(cls)
    fig.position.set(0, 0.75, 0)
    g.add(fig)
    if (fig.userData.dog) {
      fig.userData.dog.position.set(0.75, 0.75, 0.25)
      fig.userData.dog.rotation.y = -0.3
      g.add(fig.userData.dog)
    }
    const name = label(cls.name, 0.52, { color: '#8fd8ff', outline: '#0b1024', font: italic() })
    name.position.copy(g.world(0, 3.15, 0))
    root.add(name)
    g.solid(0, 1.3, 0, 0.95, 1.3, 0.95)
    lightPool(root, s.x, s.z, 2.4, '#3fd0ff', 0.35)
    const front = g.world(0, 0, 1.9)
    const entry = { id: `statue:${cls.id}`, x: front.x, z: front.z, radius: 2.2, prompt: `View ${cls.name}`, cls: cls.id, anchor: g.world(0, 2.6, 0), ringX: s.x, ringZ: s.z, ringR: 1.5 }
    add(entry)
    const paint = (owned, equipped) => {
      const c = tag.canvas.getContext('2d')
      c.clearRect(0, 0, 256, 80)
      c.drawImage(paintPriceTag(equipped ? 'EQUIPPED' : owned ? 'OWNED' : money(cls.price), owned), 0, 0)
      tag.texture.needsUpdate = true
    }
    paint(false, false)
    list.push({ id: cls.id, paint, ring })
    // A few cyan motes rising off the pedestal ring.
    createEmitter({ count: 8, texture: 'dot', life: [1.5, 2.5], size: [0.08, 0.16], color: '#4fe2ff', spawn: (p) => {
      const a = Math.random() * Math.PI * 2
      p.x = s.x + Math.cos(a) * 1.05
      p.y = 0.6
      p.z = s.z + Math.sin(a) * 1.05
      p.vy = 0.5 + Math.random() * 0.4
    } })
  }
  void m
  return list
}

// --- Boards ---------------------------------------------------------------------------
function buildBoards(root, out, add, playerName) {
  const m = mats()
  const boards = {}
  // Leaderboards hang on the solid east wall, facing west.
  const lb = (z, title, accent, skull) => {
    const g = frame(root, LOBBY.plaza.maxX - 1.25, z, -Math.PI / 2)
    put(g, rbox(8.4, 4.9, 0.25, 0.08), mat('#0a1030', 0.6), 0, 2.95, 0)
    const face = canvasPlane(8, 4.5, 1024, 576, { bright: 1.05 })
    face.mesh.position.set(0, 2.95, 0.14)
    g.add(face.mesh)
    for (const x of [-2.8, 0, 2.8]) {
      put(g, rbox(0.5, 0.15, 0.6, 0.04), m.steelDark, x, 5.55, 0.4, false)
      put(g, new PlaneGeometry(0.4, 0.4), m.bulb, x, 5.47, 0.55, false).rotation.x = -Math.PI / 2
    }
    const p = g.world(0, 0, 2.5)
    lightPool(root, p.x, p.z, 3.5, '#9fb8ff', 0.2)
    return { face, title, accent, skull }
  }
  boards.shift = lb(5, 'Furthest Shift', '#2f5bd6', false)
  boards.hard = lb(14.5, 'Furthest Hard Shift', '#d62f45', true)
  const t1 = label('Leaderboards!', 0.75, { color: '#3dff6e', outline: '#0b1024', font: italic() })
  t1.position.set(42.5, 6.6, 5)
  const t2 = label('Climb the ranks!', 0.5, { color: '#ffffff', outline: '#0b1024', font: italic() })
  t2.position.set(42.5, 5.95, 5)
  const t3 = label('Hard Mode!', 0.75, { color: '#ff3b4b', outline: '#2a0008', font: italic() })
  t3.position.set(42.5, 6.6, 14.5)
  const t4 = label('Finish Shift 6 to unlock', 0.45, { color: '#ffffff', outline: '#0b1024', font: italic() })
  t4.position.set(42.5, 5.95, 14.5)
  root.add(t1, t2, t3, t4)
  const crew = [['Officer Vance', 31], ['M. Okafor', 27], ['R. Delgado', 24], ['Priya K.', 22], ['J. Lindqvist', 19], ['Tomasz B.', 17]]
  const crewHard = [['Night Owl Hale', 12], ['S. Moreau', 9], ['Officer Vance', 8], ['Kenji A.', 7], ['L. Brandt', 5], ['Ada F.', 4]]
  // Real standings from Boxity's leaderboards (setLive); the made-up crew only fills in until they exist.
  const live = { shift: [], hard: [] }
  boards.setLive = (shift, hard) => {
    live.shift = shift
    live.hard = hard
  }
  const rowsOf = (real, fake) => (real.length ? real : fake.map(([name, score]) => ({ name, score })))
  boards.paintLeaders = (best, bestHard) => {
    const me = playerName()
    paintLeaderboard(boards.shift.face.canvas, { title: boards.shift.title, rows: rowsOf(live.shift, crew), you: { name: me, score: best }, accent: boards.shift.accent })
    paintLeaderboard(boards.hard.face.canvas, { title: boards.hard.title, rows: rowsOf(live.hard, crewHard), you: { name: me, score: bestHard }, accent: boards.hard.accent, skull: true })
    boards.shift.face.texture.needsUpdate = true
    boards.hard.face.texture.needsUpdate = true
  }

  // "Next Update" teaser screen on legs.
  {
    const g = frame(root, LOBBY.plaza.maxX - 3.2, 23.5, -Math.PI / 2 + 0.2)
    for (const x of [-2.4, 2.4]) {
      put(g, new BoxGeometry(0.25, 5.8, 0.25), m.iron, x, 2.9, -0.1)
      g.solid(x, 1.5, -0.1, 0.2, 1.5, 0.2)
    }
    put(g, rbox(5.9, 3.7, 0.3, 0.08), mat('#13235e', 0.5), 0, 3.9, 0)
    const screen = canvasPlane(5.4, 3.2, 512, 304, { bright: 1.15 })
    screen.mesh.position.set(0, 3.9, 0.16)
    g.add(screen.mesh)
    const a = label('Next Update', 0.75, { color: '#ff3048', outline: '#2a0008', font: italic() })
    a.position.copy(g.world(0, 6.9, 0))
    const b = label('Any moment now!', 0.5, { color: '#ffffff', outline: '#0b1024', font: italic() })
    b.position.copy(g.world(0, 6.25, 0))
    root.add(a, b)
    let acc = 0
    let tt = 0
    out.updaters.push((dt) => {
      acc += dt
      tt += dt
      if (acc < 0.1) return
      acc = 0
      paintTeaser(screen.canvas, tt, tt % 4.3 < 0.15)
      screen.texture.needsUpdate = true
    })
    const p = g.world(0, 0, 2.2)
    lightPool(root, p.x, p.z, 3, '#b24cff', 0.22)
  }

  // Daily quests board on the west side, facing east.
  {
    const Q = LOBBY.questBoard
    const g = frame(root, Q.x, Q.z, Math.PI / 2)
    const black = mat('#1b1d24', 0.6, 0.3)
    put(g, rbox(6.4, 6.0, 0.8, 0.1), black, 0, 3.6, 0)
    for (const x of [-2.6, 2.6]) put(g, new BoxGeometry(0.7, 1.0, 0.9), black, x, 0.5, 0)
    g.solid(0, 3.3, 0, 3.2, 3.3, 0.5)
    // Hazard stripes down the sides.
    for (const x of [-3.25, 3.25]) for (let k = 0; k < 6; k++) put(g, new BoxGeometry(0.12, 0.35, 0.82), mat(k % 2 ? '#1b1d24' : '#ffc61f', 0.6), x, 1.6 + k * 0.7, 0, false)
    // Header.
    const head = canvasPlane(5.8, 2.0, 768, 264, { bright: 1.35 })
    const hc = head.canvas.getContext('2d')
    hc.fillStyle = '#121a49'
    roundRect(hc, 4, 4, 760, 256, 40)
    hc.fill()
    for (let k = 0; k < 4; k++) {
      hc.fillStyle = '#ffc61f'
      hc.beginPath()
      hc.moveTo(30 + k * 26, 250)
      hc.lineTo(52 + k * 26, 250)
      hc.lineTo(80 + k * 26, 150)
      hc.lineTo(58 + k * 26, 150)
      hc.fill()
      hc.beginPath()
      hc.moveTo(738 - k * 26, 250)
      hc.lineTo(716 - k * 26, 250)
      hc.lineTo(688 - k * 26, 150)
      hc.lineTo(710 - k * 26, 150)
      hc.fill()
    }
    slantText(hc, 'DAILY', 400, 85, { px: 108, fill: '#ffffff', outline: '#0b1024', ow: 12 })
    slantText(hc, 'QUESTS', 400, 185, { px: 108, fill: '#ffd21f', outline: '#3a2200', ow: 12 })
    head.texture.needsUpdate = true
    head.mesh.position.set(0, 7.3, 0.25)
    g.add(head.mesh)
    put(g, rbox(6.2, 2.3, 0.35, 0.1), black, 0, 7.3, 0.05)
    // Screen face.
    const face = canvasPlane(5.6, 4.6, 768, 640, { bright: 1.1 })
    face.mesh.position.set(0, 3.7, 0.42)
    g.add(face.mesh)
    // Flood lights + red beacon on top.
    for (const x of [-1.6, 1.6]) {
      put(g, rbox(0.7, 0.2, 0.5, 0.05), m.steelDark, x, 8.6, 0.4, false)
      put(g, new PlaneGeometry(0.55, 0.36), m.bulb, x, 8.5, 0.6, false).rotation.x = -Math.PI / 2
    }
    const bulb = put(g, new SphereGeometry(0.16, 10, 8), neon('#ff2a2a', 5), 2.9, 8.7, 0, false)
    bulb.userData.dynamic = true
    boards.questBeacon = bulb
    const p = g.world(0, 0, 3)
    lightPool(root, p.x, p.z, 4, '#ffe2a0', 0.3)
    const front = g.world(0, 0, 2.4)
    add({ id: 'quests', x: front.x, z: front.z, radius: 3, prompt: 'View daily quests', anchor: g.world(0, 4, 1) })
    boards.paintQuests = (data) => {
      paintQuestBoard(face.canvas, data)
      face.texture.needsUpdate = true
    }
  }

  // Free gifts billboard near the terminal's east corner.
  {
    const g = frame(root, 36.5, -27.8, -0.55)
    for (const x of [-2.6, 2.6]) {
      put(g, new BoxGeometry(0.3, 4.5, 0.3), m.iron, x, 2.25, -0.1)
      g.solid(x, 1.5, -0.1, 0.2, 1.5, 0.2)
    }
    put(g, rbox(6.6, 3.5, 0.3, 0.06), mat('#1a1e2a', 0.6), 0, 3.3, 0)
    const face = canvasPlane(6.2, 3.1, 1024, 512, { bright: 1.2 })
    paintGiftBoard(face.canvas, { title: 'FREE GIFTS!', sub: 'Stay on duty', line2: 'Open Rewards!' })
    face.texture.needsUpdate = true
    face.mesh.position.set(0, 3.3, 0.16)
    g.add(face.mesh)
    const t = label('Play to earn gifts!', 0.55, { color: '#ffe11f', outline: '#0b1024', font: italic() })
    t.position.copy(g.world(0, 5.6, 0))
    root.add(t)
    const front = g.world(0, 0, 2.4)
    add({ id: 'gifts', x: front.x, z: front.z, radius: 3, prompt: 'Open rewards', anchor: g.world(0, 3.4, 0.5) })
  }

  // Big hint label floating over the zones.
  const z = label('STEP INTO A ZONE TO START A SHIFT', 0.7, { color: '#ffffff', outline: '#0b1024', font: italic() })
  z.position.set(0, 7.6, -22)
  void z
  return boards
}

// --- Bench with a resting crew member -----------------------------------------------
function buildBench(root) {
  const m = mats()
  const g = frame(root, -43.4, 11, Math.PI / 2)
  for (let k = 0; k < 3; k++) put(g, new BoxGeometry(2.6, 0.08, 0.18), m.wood, 0, 0.55, -0.2 + k * 0.22)
  for (let k = 0; k < 2; k++) put(g, new BoxGeometry(2.6, 0.16, 0.06), m.wood, 0, 0.85 + k * 0.24, -0.38).rotation.x = -0.15
  for (const x of [-1.1, 1.1]) {
    put(g, new BoxGeometry(0.08, 0.55, 0.6), m.iron, x, 0.28, 0)
    put(g, new BoxGeometry(0.08, 0.7, 0.08), m.iron, x, 0.9, -0.4)
  }
  g.solid(0, 0.4, 0, 1.3, 0.4, 0.4)
  const npc = buildFigure({ colors: { shirt: '#1f1f24', pants: '#2a2f3a', skin: '#e0ac69', hair: '#1b1b1b' }, gear: 'shades' })
  npc.position.set(0.3, 0.12, 0.05)
  g.add(npc)
  const n = npc.nodes
  n.LegL1.rotation.x = -Math.PI / 2
  n.LegR1.rotation.x = -Math.PI / 2
  n.ArmL1.rotation.x = -0.35
  n.ArmR1.rotation.x = -0.35
  n.Neck1.rotation.y = 0.4
  npc.position.set(0.3, -0.05, 0.02) // hips (0.675 m up the figure) on the seat
  void m
}

// --- Moon + airliner -------------------------------------------------------------------
function buildSky(root, out) {
  const moonTex = new CanvasTexture(paintMoon())
  moonTex.colorSpace = SRGBColorSpace
  const moon = new Sprite(new SpriteMaterial({ map: moonTex, fog: false, depthWrite: false }))
  moon.material.color.setScalar(1.6)
  moon.scale.setScalar(38)
  const halo = new Sprite(new SpriteMaterial({ map: new CanvasTexture(paintRadial(128, [[0, 0.5], [0.3, 0.18], [1, 0]])), color: '#7f95d6', transparent: true, blending: AdditiveBlending, fog: false, depthWrite: false }))
  halo.scale.setScalar(140)
  moon.renderOrder = halo.renderOrder = -1
  root.add(halo, moon)
  out.moon = { moon, halo }

  // Airliner: fuselage, wings, tail, engines, blinking nav lights.
  const plane = new Group()
  plane.userData.dynamic = true
  const body = mat('#c9ced8', 0.5, 0.4)
  const fus = put(plane, new CylinderGeometry(1.6, 1.6, 26, 14), body, 0, 0, 0, false)
  fus.rotation.x = Math.PI / 2
  const nose = put(plane, new SphereGeometry(1.6, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, 0, 13, false)
  nose.rotation.x = Math.PI / 2
  const tail = put(plane, new ConeGeometry(1.6, 5, 14), body, 0, 0.4, -15.4, false)
  tail.rotation.x = -Math.PI / 2
  const wing = new BoxGeometry(30, 0.3, 4.5)
  put(plane, wing, body, 0, -0.6, 1, false)
  put(plane, new BoxGeometry(11, 0.25, 2.4), body, 0, 0.5, -15, false)
  put(plane, new BoxGeometry(0.3, 6, 3.4), mat('#1b3db0', 0.5), 0, 3.6, -15.2, false)
  for (const x of [-6, 6]) put(plane, new CylinderGeometry(0.9, 0.9, 3.5, 12), body, x, -1.6, 2.5, false).rotation.x = Math.PI / 2
  const red = neon('#ff2a2a', 6)
  const green = neon('#2aff6a', 6)
  const strobe = neon('#ffffff', 8)
  const nav = (m2, x, y, z) => put(plane, new SphereGeometry(0.45, 8, 6), m2, x, y, z, false)
  const lights = [nav(red, -15, -0.5, 1), nav(green, 15, -0.5, 1)]
  const strobes = [nav(strobe, 0, 1.8, 0), nav(strobe, 0, 0.6, -18)]
  plane.scale.setScalar(0.9)
  root.add(plane)
  const R = 210
  const period = 75
  out.plane = {
    object: plane,
    update(t) {
      const a = (t / period) * Math.PI * 2
      plane.position.set(Math.cos(a) * R + 20, 75 + Math.sin(a * 2) * 6, Math.sin(a) * R - 40)
      plane.rotation.set(0, -a, 0) // nose along the tangent
      plane.rotateZ(-0.12)
      const blink = t % 1.2 < 0.08
      for (const s of strobes) s.visible = blink
      for (const l of lights) l.visible = true
    },
  }
}
