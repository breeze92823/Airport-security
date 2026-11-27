// Buildings: the terminal (white block with the airport sign, an arched glass
// entrance, a column-lined canopy and two glass rotunda wings), the operations
// building behind the east gate, the utility building behind the south gate,
// and a lattice radio mast. Lit windows are unlit (neon) materials so they read
// at night and catch the bloom.
import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'
import { AIRPORT_NAME, LOBBY } from '../config.js'
import { RAPIER, addFixed } from '../physics.js'
import { neon, put, solidBox } from '../propkit.js'
import { lightPool, mat, mats, rbox } from './kit.js'
import { paintAirportSign, paintGlass, paintLitWindows, paintPanelSign, tex } from './paint.js'

const T = LOBBY.terminal

function signMesh(canvas, w, h, bright = 1) {
  const t = tex(canvas, { repeat: [1, 1] })
  const m = new MeshBasicMaterial({ map: t, toneMapped: true })
  m.color.setScalar(bright)
  return new Mesh(new PlaneGeometry(w, h), m)
}

// A grid of windows on a wall plane (local XY, facing +Z), some lit warm.
function windowGrid(parent, { x0, y0, cols, rows, w, h, gapX, gapY, lit = 0.5, seed = 1, z = 0.02 }) {
  let s = seed
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const litTex = tex(paintLitWindows(128, 2, 2))
  const litMat = new MeshBasicMaterial({ map: litTex, color: '#ffe9a0' })
  litMat.color.multiplyScalar(1.25)
  const darkMat = new MeshStandardMaterial({ map: tex(paintGlass(128, 2, 2, seed, 0)), roughness: 0.15, metalness: 0.6 })
  const frameMat = mats().cap
  const plane = new PlaneGeometry(w, h)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const on = rand() < lit
      const x = x0 + c * (w + gapX)
      const y = y0 + r * (h + gapY)
      put(parent, new BoxGeometry(w + 0.22, h + 0.22, 0.12), frameMat, x, y, z - 0.03, false)
      put(parent, plane, on ? litMat : darkMat, x, y, z + 0.04, false)
    }
  }
}

export function buildBuildings(root, { addLight } = {}) {
  const terminal = buildTerminal(root, addLight)
  buildOperations(root)
  buildUtility(root)
  buildRadioMast(root, 56, -22)
  return { terminal }
}

function buildTerminal(root, addLight) {
  const m = mats()
  const g = new Group()
  g.position.set(0, 0, T.z)
  root.add(g)
  const W = T.width
  const H = T.height
  const D = T.depth
  const panel = mat('#e9ecf2', 0.55)
  const trim = mat('#2a2f3b', 0.6)

  // Main block.
  put(g, new BoxGeometry(W, H, D), panel, 0, H / 2, -D / 2)
  put(g, new BoxGeometry(W + 0.6, 0.6, D + 0.6), trim, 0, H + 0.3, -D / 2) // parapet
  put(g, new BoxGeometry(W + 0.3, 0.25, 0.4), m.white, 0, H - 0.6, 0.15)
  // Horizontal panel joints across the front.
  for (const y of [4.6, 7.6]) put(g, new BoxGeometry(W, 0.06, 0.05), mat('#c7ccd6', 0.7), 0, y, 0.03, false)
  addFixed(RAPIER.ColliderDesc.cuboid(W / 2, H / 2, D / 2), { x: 0, y: H / 2, z: T.z - D / 2 })

  // The airport sign.
  const sign = signMesh(paintAirportSign(AIRPORT_NAME), 11.5, 2.9, 1.35)
  sign.position.set(0, 9.3, 0.08)
  g.add(sign)
  put(g, new BoxGeometry(12.1, 3.4, 0.2), mat('#c3c9d6', 0.4, 0.5), 0, 9.3, 0.0, false)
  // Sign up-lights.
  for (const sx of [-4, 0, 4]) {
    put(g, rbox(0.5, 0.2, 0.4, 0.05), m.steelDark, sx, 7.55, 0.4, false)
    put(g, new PlaneGeometry(0.4, 0.3), m.bulb, sx, 7.66, 0.42, false).rotation.x = -Math.PI / 2
  }

  // Arched entrance window with radial mullions, glass doors below.
  const archR = 2.9
  const archY = 4.9
  const glassMat = new MeshStandardMaterial({ color: '#0e1424', roughness: 0.08, metalness: 0.9, envMapIntensity: 2 })
  const archGlass = new Mesh(new CircleGeometry(archR, 32, 0, Math.PI), glassMat)
  archGlass.position.set(0, archY, 0.05)
  g.add(archGlass)
  const arch = new Mesh(new TorusGeometry(archR, 0.16, 8, 32, Math.PI), m.white)
  arch.position.set(0, archY, 0.1)
  g.add(arch)
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * Math.PI
    const bar = put(g, new BoxGeometry(0.07, archR, 0.06), trim, Math.cos(a) * archR * 0.5, archY + Math.sin(a) * archR * 0.5, 0.12, false)
    bar.rotation.z = a - Math.PI / 2
  }
  const hub = new Mesh(new CircleGeometry(0.7, 20, 0, Math.PI), m.white)
  hub.position.set(0, archY, 0.13)
  g.add(hub)
  // Doors: two pairs of glass panes with warm light behind.
  const glow = new MeshBasicMaterial({ color: '#ffd9a0' })
  glow.color.multiplyScalar(0.55)
  put(g, new PlaneGeometry(5.6, 3.6), glow, 0, 1.8, -0.4, false)
  for (const dx of [-1.95, -0.65, 0.65, 1.95]) {
    put(g, new BoxGeometry(1.2, 3.4, 0.06), new MeshStandardMaterial({ color: '#9fb6d6', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35 }), dx, 1.7, 0.02, false)
    put(g, new BoxGeometry(0.08, 3.5, 0.12), trim, dx - 0.62, 1.75, 0.05, false)
  }
  put(g, new BoxGeometry(5.4, 0.12, 0.14), trim, 0, 3.45, 0.05, false)

  // Ground floor storefront glass between the columns.
  const shopGlass = new MeshStandardMaterial({ map: tex(paintGlass(256, 3, 1, 21, 0.35), { repeat: [1, 1] }), roughness: 0.12, metalness: 0.5 })
  for (const sx of [-1, 1]) {
    put(g, new PlaneGeometry(6.5, 3.6), shopGlass, sx * 7.4, 1.9, 0.04, false)
    put(g, new PlaneGeometry(6.5, 2.6), shopGlass, sx * 7.4, 6.1, 0.04, false)
  }

  // Canopy on columns.
  const canopyD = 3.4
  put(g, rbox(W + 1.2, 0.45, canopyD, 0.12), m.white, 0, 3.95, canopyD / 2 - 0.2)
  put(g, new BoxGeometry(W + 1.2, 0.12, 0.2), trim, 0, 3.72, canopyD - 0.25, false)
  for (const cx of [-10.6, -4.4, 4.4, 10.6]) {
    put(g, rbox(0.7, 3.75, 0.7, 0.06), m.offwhite, cx, 1.88, canopyD - 0.6)
    solidBox(0.35, 1.9, 0.35, cx, 1.9, T.z + canopyD - 0.6)
  }
  // Downlights under the canopy and their pools.
  for (let k = -4; k <= 4; k++) {
    const x = k * 2.5
    const d = put(g, new CircleGeometry(0.18, 12), m.bulb, x, 3.71, canopyD / 2, false)
    d.rotation.x = Math.PI / 2
    lightPool(root, x, T.z + canopyD / 2 + 0.6, 2.2, '#fff0cf', 0.28, 0.2)
  }
  if (addLight) addLight(0, 3.3, T.z + 2, m.bulb)

  // Rotunda wings: banded glass drums and low stone links to the fence.
  const glassBand = new MeshStandardMaterial({ map: tex(paintGlass(256, 6, 1, 4, 0.18), { repeat: [5, 1] }), roughness: 0.1, metalness: 0.75, envMapIntensity: 1.5 })
  for (const sx of [-1, 1]) {
    const cx = sx * (W / 2 + 3.2)
    const cz = -6.2
    const r = 5.6
    for (const [y0, h] of [[0, 3.2], [3.5, 2.9], [6.7, 2.4]]) {
      const drum = put(g, new CylinderGeometry(r, r, h, 40, 1, true), glassBand, cx, y0 + h / 2, cz, false)
      drum.material.side = DoubleSide
    }
    for (const y of [0.15, 3.35, 6.55, 9.15]) put(g, new CylinderGeometry(r + 0.18, r + 0.18, y < 1 ? 0.3 : 0.3, 40), m.white, cx, y, cz)
    put(g, new CylinderGeometry(r + 0.35, r + 0.35, 0.35, 40), trim, cx, 9.4, cz)
    // Railing on the balcony ring.
    const rail = new Mesh(new TorusGeometry(r + 0.5, 0.05, 6, 48), m.steel)
    rail.rotation.x = Math.PI / 2
    rail.position.set(cx, 4.1, cz)
    g.add(rail)
    put(g, new CylinderGeometry(r + 0.6, r + 0.6, 0.12, 40), m.white, cx, 3.5, cz)
    // Interior glow seen through the glass.
    const inner = new Mesh(new CylinderGeometry(r - 0.6, r - 0.6, 9, 24, 1, true), new MeshBasicMaterial({ color: '#2a3550', side: DoubleSide }))
    inner.position.set(cx, 4.5, cz)
    g.add(inner)
    addFixed(RAPIER.ColliderDesc.cylinder(4.8, r + 0.3), { x: cx, y: 4.8, z: T.z + cz })
    // Low link wall from the drum to the fence line.
    const lx0 = cx + sx * (r - 1)
    const lx1 = sx * 26.5
    const lw = Math.abs(lx1 - lx0)
    put(g, new BoxGeometry(lw, 4.2, 1.2), m.stone, (lx0 + lx1) / 2, 2.1, 1.0)
    put(g, new BoxGeometry(lw + 0.2, 0.3, 1.5), m.cap, (lx0 + lx1) / 2, 4.3, 1.0)
    solidBox(lw / 2, 2.1, 0.6, (lx0 + lx1) / 2, 2.1, T.z + 1.0)
    // Wall lantern.
    put(g, rbox(0.36, 0.5, 0.3, 0.04), m.iron, sx * 21, 3.0, 1.75)
    put(g, new BoxGeometry(0.26, 0.34, 0.1), m.warmBulb, sx * 21, 3.0, 1.92, false)
    lightPool(root, sx * 21, T.z + 3, 2.6, '#ffc36a', 0.3)
  }

  // Roof clutter: AC units, vents.
  for (const [x, z] of [[-6, -4], [-2, -9], [5, -5], [8, -10]]) {
    put(g, rbox(2.2, 1.1, 1.6, 0.08), mat('#9aa1ad', 0.5, 0.5), x, H + 0.6 + 0.55, z)
    const fan = put(g, new CylinderGeometry(0.55, 0.55, 0.06, 18), m.iron, x - 0.4, H + 0.6 + 1.13, z, false)
    fan.userData.spin = true
    fan.userData.dynamic = true
  }
  return g
}

function buildOperations(root) {
  const m = mats()
  const g = new Group()
  g.position.set(66, 0, 30)
  g.rotation.y = -Math.PI / 2 // front faces west (-X)
  root.add(g)
  const W = 28
  const H = 12
  const D = 14
  put(g, new BoxGeometry(W, H, D), mat('#eef0f4', 0.6), 0, H / 2, -D / 2)
  for (const y of [0.3, 4.1, 8.1]) put(g, new BoxGeometry(W + 0.2, 0.5, 0.3), m.navy, 0, y, 0.05)
  put(g, new BoxGeometry(W + 0.6, 0.6, D + 0.6), mat('#1c2a66', 0.5), 0, H + 0.3, -D / 2)
  // Central sign tower.
  put(g, new BoxGeometry(6, H + 3, 1.4), mat('#f4f5f8', 0.5), 0, (H + 3) / 2, 0.6)
  put(g, new BoxGeometry(6.3, 0.4, 1.6), m.navy, 0, H + 3.1, 0.6)
  const sign = signMesh(paintPanelSign('OPERATIONS', { w: 512, h: 300, px: 76, plane: true }), 5.2, 3.0, 1.3)
  sign.position.set(0, H + 0.9, 1.32)
  g.add(sign)
  windowGrid(g, { x0: -1.4, y0: 3.0, cols: 2, rows: 2, w: 2.3, h: 2.4, gapX: 0.4, gapY: 1.6, lit: 1, seed: 3, z: 1.32 })
  // Wings of windows.
  for (const sx of [-1, 1]) windowGrid(g, { x0: sx * 5.8 - (sx < 0 ? 6.6 : 0), y0: 2.2, cols: 4, rows: 3, w: 1.6, h: 1.9, gapX: 0.6, gapY: 2.1, lit: 0.55, seed: 11 + sx, z: 0.02 })
  // Entrance canopy and door (behind the gate).
  put(g, new BoxGeometry(4, 2.8, 0.2), mat('#1b1f29', 0.4), 0, 1.4, 1.35, false)
  const door = new MeshBasicMaterial({ color: '#ffe7b0' })
  door.color.multiplyScalar(0.7)
  put(g, new PlaneGeometry(3.4, 2.4), door, 0, 1.3, 1.47, false)
  // Rooftop: railings, dish, mast with beacon, AC units.
  const roofY = H + 0.6
  for (let k = 0; k <= 14; k++) put(g, new BoxGeometry(0.06, 1, 0.06), m.steel, -W / 2 + (k / 14) * W, roofY + 0.5, -0.3, false)
  put(g, new BoxGeometry(W, 0.06, 0.06), m.steel, 0, roofY + 1, -0.3, false)
  for (const [x, z] of [[-9, -4], [-5, -9], [8, -8], [11, -3]]) put(g, rbox(2.4, 1.2, 1.8, 0.08), mat('#9aa1ad', 0.5, 0.4), x, roofY + 0.6, z)
  const dish = new Group()
  dish.position.set(-11, roofY + 1.6, -7)
  dish.rotation.set(-0.6, 0.9, 0)
  g.add(dish)
  const bowl = new Mesh(new SphereGeometry(2.2, 24, 10, 0, Math.PI * 2, 0, 0.9), mat('#dfe3ea', 0.4, 0.2, { side: DoubleSide }))
  bowl.rotation.x = Math.PI
  dish.add(bowl)
  put(dish, new CylinderGeometry(0.06, 0.06, 2.2), m.steel, 0, -1.1, 0, false)
  put(g, new CylinderGeometry(0.2, 0.3, 2), m.steelDark, -11, roofY + 0.4, -7)
  // Mast with red/white bands.
  const mx = 9
  const mz = -10
  for (let k = 0; k < 6; k++) put(g, new CylinderGeometry(0.16, 0.18, 1.3, 8), k % 2 ? m.red : m.white, mx, roofY + 0.65 + k * 1.3, mz, false)
  const beacon = new Mesh(new SphereGeometry(0.28, 10, 8), neon('#ff2a2a', 6))
  beacon.position.set(mx, roofY + 8.2, mz)
  g.add(beacon)
  root.userData.opsBeacon = beacon
  beacon.userData.dynamic = true
  // Small dish on the mast.
  const d2 = new Mesh(new SphereGeometry(0.6, 16, 6, 0, Math.PI * 2, 0, 1), mat('#dfe3ea', 0.4, 0.2, { side: DoubleSide }))
  d2.position.set(mx + 0.3, roofY + 6, mz)
  d2.rotation.z = Math.PI / 2
  g.add(d2)
  // Light spill on the lawn in front.
  lightPool(root, 55.5, 30, 6, '#ffe39a', 0.25)
}

function buildUtility(root) {
  const m = mats()
  const g = new Group()
  g.position.set(0, 0, 58)
  g.rotation.y = Math.PI // front faces north (-Z), toward the plaza
  root.add(g)
  const W = 20
  const H = 8
  const D = 10
  put(g, new BoxGeometry(W, H, D), mat('#f1f2f5', 0.6), 0, H / 2, -D / 2)
  put(g, new BoxGeometry(W + 0.2, 0.9, 0.3), m.navy, 0, H - 1.4, 0.05)
  put(g, new BoxGeometry(W + 0.5, 0.5, D + 0.5), m.cap, 0, H + 0.25, -D / 2)
  const sign = signMesh(paintPanelSign('UTILITY', { w: 512, h: 128, px: 72 }), 4.6, 1.15, 1.2)
  sign.position.set(0, 4.3, 0.12)
  g.add(sign)
  // Brown double doors with a lit transom, hazard placards, a few windows.
  put(g, new BoxGeometry(3, 3.2, 0.3), m.navyDark, 0, 1.6, 0.1, false)
  for (const sx of [-0.7, 0.7]) put(g, new BoxGeometry(1.3, 2.9, 0.12), m.woodDark, sx, 1.45, 0.26, false)
  const transom = new MeshBasicMaterial({ color: '#ffd98a' })
  put(g, new PlaneGeometry(2.6, 0.3), transom, 0, 3.05, 0.33, false)
  const plac = [neon('#e8312f', 1), neon('#ffffff', 1), neon('#f6c033', 1)]
  plac.forEach((p, i) => {
    const d = put(g, new PlaneGeometry(0.5, 0.5), p, -2.4, 2.6 - i * 0.7, 0.04, false)
    d.rotation.z = Math.PI / 4
  })
  windowGrid(g, { x0: -8.5, y0: 2.2, cols: 3, rows: 2, w: 1.5, h: 1.5, gapX: 0.6, gapY: 1.1, lit: 0.5, seed: 31 })
  windowGrid(g, { x0: 4.7, y0: 2.2, cols: 3, rows: 2, w: 1.5, h: 1.5, gapX: 0.6, gapY: 1.1, lit: 0.3, seed: 37 })
  // Stacks, tanks and a wall clock on the roof.
  for (const [x, h] of [[-6, 4], [-4.6, 3.2], [6, 3.6]]) put(g, new CylinderGeometry(0.6, 0.7, h, 14), m.steelDark, x, H + h / 2, -6)
  put(g, new CylinderGeometry(1.6, 1.6, 2.4, 20), mat('#b6bcc8', 0.5, 0.4), 2, H + 1.2, -4)
  const clock = put(g, new CylinderGeometry(0.8, 0.8, 0.12, 24), m.white, -7.5, H + 1.6, -1)
  clock.rotation.x = Math.PI / 2
  put(g, new BoxGeometry(0.1, 1.8, 0.1), m.steelDark, -7.5, H + 0.8, -1.1, false)
  // Warm light spilling out of the door onto the path.
  lightPool(root, 0, 52, 4.5, '#ffcf80', 0.3)
  // Flower beds either side of the door.
  for (const sx of [-1, 1]) {
    put(g, new BoxGeometry(3.6, 0.5, 1.2), m.stone, sx * 4, 0.25, 1.2)
    for (let k = 0; k < 6; k++) {
      const f = put(g, new SphereGeometry(0.28, 8, 6), mat(k % 2 ? '#d48cb6' : '#3f6b34', 0.9), sx * 4 - 1.5 + k * 0.6, 0.65, 1.2 + (k % 2) * 0.2, false)
      f.scale.y = 0.8
    }
  }
}

// Triangular lattice radio mast with red beacons up its height.
function buildRadioMast(root, x, z) {
  const pts = []
  const h = 58
  const levels = 22
  const ring = (y) => {
    const r = 2.2 * (1 - (y / h) * 0.75)
    return [0, 1, 2].map((k) => new Vector3(x + Math.cos((k * Math.PI * 2) / 3) * r, y, z + Math.sin((k * Math.PI * 2) / 3) * r))
  }
  for (let i = 0; i < levels; i++) {
    const a = ring((i / levels) * h)
    const b = ring(((i + 1) / levels) * h)
    for (let k = 0; k < 3; k++) {
      pts.push(...a[k].toArray(), ...b[k].toArray())
      pts.push(...a[k].toArray(), ...b[(k + 1) % 3].toArray())
      pts.push(...a[k].toArray(), ...a[(k + 1) % 3].toArray())
    }
  }
  pts.push(x, h, z, x, h + 8, z)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pts, 3))
  root.add(new LineSegments(geo, new LineBasicMaterial({ color: '#7d8698' })))
  const beacons = root.userData.mastBeacons = []
  for (const y of [20, 40, h + 8]) {
    const b = new Mesh(new SphereGeometry(0.5, 10, 8), neon('#ff2a2a', 6))
    b.position.set(x, y, z)
    b.userData.dynamic = true
    root.add(b)
    beacons.push(b)
  }
  void RingGeometry
}
