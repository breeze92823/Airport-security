// Curbside dressing that makes the plaza feel lived in: parked cars (one a
// patrol car with a flashing light bar), a central flag island with a lit
// welcome wall, a guard booth by the south gate, bollards along the terminal
// curb, luggage trolleys, bins, cones and the terminal's departures boards.
import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, Vector3 } from 'three'
import { AIRPORT_NAME, CLASSES, LOBBY } from '../config.js'
import { neon, put, solidBox, solidPole } from '../propkit.js'
import { buildFigure } from './figure.js'
import { makeAnimator } from '../avatar/animator.js'
import { makeLife } from '../avatar/life.js'
import { lightPool, mat, mats, rbox } from './kit.js'
import { FONT, drawPlane, paintLawn, slantText, tex } from './paint.js'

function frame(root, x, z, yaw) {
  const g = new Group()
  g.position.set(x, 0, z)
  g.rotation.y = yaw
  root.add(g)
  const w = new Vector3()
  g.world = (lx, ly, lz) => {
    g.updateMatrixWorld()
    return g.localToWorld(w.set(lx, ly, lz)).clone()
  }
  g.solid = (lx, ly, lz, hx, hy, hz) => {
    const p = g.world(lx, ly, lz)
    solidBox(hx, hy, hz, p.x, p.y, p.z, yaw)
  }
  return g
}

export function buildDetails(root) {
  const out = { updaters: [], obstacles: [] }
  buildCars(root, out)
  buildIsland(root, out)
  buildBooth(root, out)
  buildCurb(root, out)
  buildDepartures(root, out)
  return out
}

// --- Cars --------------------------------------------------------------------------
function car(root, out, x, z, yaw, { body = '#b8242c', kind = 'sedan' } = {}) {
  const m = mats()
  const g = frame(root, x, z, yaw)
  const paint = mat(body, 0.32, 0.12, { envMapIntensity: 1.2 })
  const L = kind === 'suv' ? 4.7 : 4.5
  const H = kind === 'suv' ? 0.95 : 0.75
  put(g, rbox(1.9, H, L, 0.22), paint, 0, 0.35 + H / 2, 0)
  // Cabin: glass all round with body-coloured pillars and roof.
  const cabinL = kind === 'suv' ? 3.0 : 2.4
  const cabinZ = kind === 'suv' ? -0.3 : -0.15
  put(g, rbox(1.72, 0.66, cabinL, 0.16), m.glass, 0, 0.35 + H + 0.31, cabinZ)
  put(g, rbox(1.76, 0.1, cabinL - 0.2, 0.05), paint, 0, 0.35 + H + 0.66, cabinZ)
  for (const pz of [-cabinL / 2 + 0.1, cabinL / 2 - 0.1]) put(g, new BoxGeometry(1.76, 0.62, 0.1), paint, 0, 0.35 + H + 0.31, cabinZ + pz, false)
  // Wheels.
  for (const wz of [L / 2 - 0.85, -L / 2 + 0.85]) for (const sx of [-0.88, 0.88]) {
    const w = put(g, new CylinderGeometry(0.36, 0.36, 0.26, 16), m.rubber, sx, 0.36, wz)
    w.rotation.z = Math.PI / 2
    put(g, new CylinderGeometry(0.2, 0.2, 0.28, 10), m.steel, sx, 0.36, wz, false).rotation.z = Math.PI / 2
  }
  // Lights + plates + bumpers.
  for (const sx of [-0.62, 0.62]) {
    put(g, rbox(0.36, 0.14, 0.06, 0.03), neon('#eef6ff', 1.4), sx, 0.35 + H * 0.7, L / 2 + 0.01, false)
    put(g, rbox(0.4, 0.12, 0.06, 0.03), neon('#ff1a1a', 1.8), sx, 0.35 + H * 0.72, -L / 2 - 0.01, false)
  }
  put(g, new BoxGeometry(1.92, 0.18, 0.12), mat('#1a1c22', 0.6), 0, 0.42, L / 2 + 0.02, false)
  put(g, new BoxGeometry(1.92, 0.18, 0.12), mat('#1a1c22', 0.6), 0, 0.42, -L / 2 - 0.02, false)
  put(g, new BoxGeometry(0.5, 0.14, 0.02), mat('#f2f2f2', 0.5), 0, 0.6, -L / 2 - 0.08, false)
  g.solid(0, 0.8, 0, 0.98, 0.8, L / 2)
  out.obstacles.push({ x, z, r: 2.2 })
  // Faint red glow behind the tail lights.
  const tail = g.world(0, 0, -L / 2 - 0.9)
  lightPool(root, tail.x, tail.z, 1.2, '#ff3030', 0.14)
  if (kind === 'patrol') {
    // Livery stripe + roof light bar that flashes red / blue.
    for (const sx of [-0.96, 0.96]) {
      const p = put(g, new PlaneGeometry(L - 0.6, 0.22), mat('#1b3db0', 0.4), sx, 0.35 + H * 0.5, 0, false)
      p.rotation.y = sx * Math.PI / 2
    }
    const bar = new Group()
    bar.userData.dynamic = true
    bar.position.set(0, 0.35 + H + 0.76, cabinZ)
    g.add(bar)
    put(bar, rbox(1.3, 0.12, 0.3, 0.04), mat('#1a1a1a', 0.4), 0, 0, 0, false)
    const red = put(bar, rbox(0.58, 0.14, 0.26, 0.05), neon('#ff2030', 5), -0.33, 0.1, 0, false)
    const blue = put(bar, rbox(0.58, 0.14, 0.26, 0.05), neon('#2050ff', 7), 0.33, 0.1, 0, false)
    const redPool = lightPool(root, g.world(-1.6, 0, 0).x, g.world(-1.6, 0, 0).z, 3.2, '#ff2030', 0.0)
    const bluePool = lightPool(root, g.world(1.6, 0, 0).x, g.world(1.6, 0, 0).z, 3.2, '#2050ff', 0.0)
    // Pools share materials by colour, so give these their own.
    redPool.material = redPool.material.clone()
    bluePool.material = bluePool.material.clone()
    redPool.userData.dynamic = bluePool.userData.dynamic = true
    out.updaters.push((dt, t) => {
      const phase = Math.floor(t * 6) % 6
      const r = phase === 0 || phase === 2
      const b = phase === 3 || phase === 5
      red.visible = r
      blue.visible = b
      redPool.material.opacity = r ? 0.45 : 0
      bluePool.material.opacity = b ? 0.5 : 0
    })
  }
  return g
}

function buildCars(root, out) {
  const north = Math.PI // nose toward the terminal
  car(root, out, -12.4, 41.4, north, { body: '#9e1f2a' })
  car(root, out, -9.2, 41.2, north, { body: '#5d6470', kind: 'suv' })
  car(root, out, 9.8, 41.3, north, { body: '#f2f4f8', kind: 'patrol' })
  car(root, out, 12.95, 41.4, north, { body: '#1d3f8f' })
  car(root, out, 41.6, 32.0, -Math.PI / 2, { body: '#2b2e35', kind: 'suv' })
  car(root, out, 41.6, 28.8, -Math.PI / 2, { body: '#c9a227' })
}

// --- Central flag island -------------------------------------------------------------
function flagTexture(kind) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 160
  const ctx = c.getContext('2d')
  if (kind === 0) {
    ctx.fillStyle = '#13235e'
    ctx.fillRect(0, 0, 256, 160)
    ctx.fillStyle = '#2fd8ff'
    ctx.fillRect(0, 124, 256, 12)
    drawPlane(ctx, 128, 70, 90, '#ffffff')
  } else if (kind === 1) {
    for (let k = 0; k < 8; k++) {
      ctx.fillStyle = k % 2 ? '#141414' : '#ffc61f'
      ctx.beginPath()
      ctx.moveTo(k * 40 - 40, 160)
      ctx.lineTo(k * 40, 160)
      ctx.lineTo(k * 40 + 80, 0)
      ctx.lineTo(k * 40 + 40, 0)
      ctx.fill()
    }
    ctx.fillStyle = '#141414'
    ctx.fillRect(48, 50, 160, 60)
    ctx.fillStyle = '#ffc61f'
    ctx.font = FONT(40, 700)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('SECURITY', 128, 82)
  } else {
    ctx.fillStyle = '#0d7f78'
    ctx.fillRect(0, 0, 256, 160)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(128, 80, 44, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#0d7f78'
    ctx.beginPath()
    ctx.moveTo(128, 46)
    ctx.lineTo(156, 80)
    ctx.lineTo(128, 114)
    ctx.lineTo(100, 80)
    ctx.fill()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function buildIsland(root, out) {
  const m = mats()
  const cx = 0
  const cz = 27
  const W = 12
  const D = 6.5
  // Curbed planter island.
  put(root, rbox(W, 0.32, D, 0.12), m.stone, cx, 0.16, cz)
  const lawn = put(root, new BoxGeometry(W - 0.6, 0.06, D - 0.6), new MeshStandardMaterial({ map: tex(paintLawn(), { repeat: [3, 2] }), roughness: 1 }), cx, 0.33, cz, false)
  lawn.receiveShadow = true
  solidBox(W / 2, 0.5, D / 2, cx, 0.5, cz)
  out.obstacles.push({ x: cx - 3.5, z: cz, r: 3.6 }, { x: cx + 3.5, z: cz, r: 3.6 })
  // Welcome wall: a low stone wall with backlit lettering.
  put(root, rbox(7.4, 1.4, 0.7, 0.06), m.stone, cx, 1.0, cz - 1.6)
  put(root, rbox(7.6, 0.16, 0.85, 0.04), m.cap, cx, 1.76, cz - 1.6)
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 160
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#0c1230'
  ctx.fillRect(0, 0, 1024, 160)
  slantText(ctx, `WELCOME TO ${AIRPORT_NAME.join(' ')}`, 512, 84, { px: 74, fill: '#e8f4ff', outline: '#2fd8ff', ow: 4, shadow: false, slant: 0 })
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  const signMat = new MeshBasicMaterial({ map: t })
  signMat.color.setScalar(1.3)
  for (const side of [-1, 1]) {
    const s = put(root, new PlaneGeometry(6.6, 1.0), signMat, cx, 1.02, cz - 1.6 + side * 0.36, false)
    s.rotation.y = side > 0 ? 0 : Math.PI
  }
  solidBox(3.7, 0.9, 0.4, cx, 0.9, cz - 1.6)
  // Hedges and small trees.
  const leaf = mat('#2f5f2c', 0.95, 0, { flatShading: true })
  for (let k = 0; k < 7; k++) {
    const b = put(root, new SphereGeometry(0.55, 7, 5), leaf, cx - 5 + k * 1.65, 0.65, cz - 2.6, false)
    b.scale.set(1.3, 0.8, 1)
  }
  for (const sx of [-4.4, 4.4]) {
    put(root, new CylinderGeometry(0.12, 0.18, 2, 6), mat('#3d2a1c', 1), cx + sx, 1.3, cz + 1.6)
    for (let k = 0; k < 3; k++) put(root, new SphereGeometry(1.0 - k * 0.2, 7, 5), mat(k % 2 ? '#3b6b2e' : '#2f5a2a', 0.95, 0, { flatShading: true }), cx + sx + (k - 1) * 0.4, 2.6 + k * 0.5, cz + 1.6 + (k % 2) * 0.3)
    solidPole(0.25, 2, cx + sx, cz + 1.6)
  }
  // Three flagpoles with waving flags and uplights.
  const flags = []
  for (let i = 0; i < 3; i++) {
    const fx = cx - 2.4 + i * 2.4
    const fz = cz + 1.4
    put(root, new CylinderGeometry(0.06, 0.08, 8, 8), m.steel, fx, 4.3, fz)
    put(root, new SphereGeometry(0.12, 8, 6), m.gold, fx, 8.35, fz)
    solidPole(0.15, 8, fx, fz)
    const geo = new PlaneGeometry(2.2, 1.4, 16, 6)
    geo.translate(1.1, 0, 0)
    const base = geo.attributes.position.array.slice()
    const flag = new Mesh(geo, new MeshStandardMaterial({ map: flagTexture(i), side: 2, roughness: 0.8 }))
    flag.position.set(fx + 0.06, 7.4, fz)
    flag.rotation.y = -0.3
    flag.castShadow = true
    flag.userData.dynamic = true
    root.add(flag)
    flags.push({ geo, base, seed: i * 1.7 })
    put(root, new CylinderGeometry(0.14, 0.18, 0.12, 10), m.steelDark, fx + 0.5, 0.42, fz, false)
    lightPool(root, fx, fz, 1.6, '#fff2d0', 0.3, 0.37)
  }
  out.updaters.push((dt, t) => {
    for (const f of flags) {
      const p = f.geo.attributes.position
      for (let i = 0; i < p.count; i++) {
        const x = f.base[i * 3]
        const y = f.base[i * 3 + 1]
        const u = x / 2.2
        p.array[i * 3 + 2] = Math.sin(x * 2.6 - t * 5 + f.seed) * 0.16 * u + Math.sin(y * 3 + t * 3) * 0.04 * u
        p.array[i * 3 + 1] = y - u * u * 0.12
      }
      p.needsUpdate = true
      f.geo.computeVertexNormals()
    }
  })
}

// --- Guard booth by the south gate -----------------------------------------------------
function buildBooth(root, out) {
  const m = mats()
  const g = frame(root, 4.9, 42.3, Math.PI)
  put(g, rbox(2.6, 0.2, 2.6, 0.04), m.concrete, 0, 0.1, 0)
  for (const [x, z, w, d] of [[-1.2, 0, 0.2, 2.4], [1.2, 0, 0.2, 2.4], [0, -1.2, 2.4, 0.2], [0, 1.2, 2.4, 0.2]]) {
    put(g, new BoxGeometry(w, 1.0, d), mat('#e9ecf2', 0.6), x, 0.7, z)
    put(g, new BoxGeometry(w, 0.3, d), m.navy, x, 2.45, z)
  }
  // Windows all round with a warm interior.
  const warm = new MeshBasicMaterial({ color: '#ffd98a' })
  warm.color.multiplyScalar(0.45)
  put(g, new BoxGeometry(2.2, 1.0, 2.2), warm, 0, 1.7, 0, false)
  for (const [x, z, ry] of [[0, 1.21, 0], [0, -1.21, Math.PI], [1.21, 0, Math.PI / 2], [-1.21, 0, -Math.PI / 2]]) {
    const p = put(g, new PlaneGeometry(2.2, 1.0), new MeshStandardMaterial({ color: '#9fc0e0', roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.3 }), x, 1.7, z, false)
    p.rotation.y = ry
  }
  for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) put(g, new BoxGeometry(0.16, 1.1, 0.16), m.navy, x, 1.7, z, false)
  put(g, rbox(3.0, 0.22, 3.0, 0.06), m.navyDark, 0, 2.7, 0)
  const lamp = put(g, new SphereGeometry(0.16, 10, 8), neon('#ffb300', 4), 0, 2.95, 0, false)
  lamp.userData.dynamic = true
  g.solid(0, 1.4, 0, 1.3, 1.4, 1.3)
  out.obstacles.push({ x: 4.9, z: 42.3, r: 1.8 })
  const guard = buildFigure(CLASSES[3])
  guard.position.set(0, 0.2, 0.2)
  guard.userData.dynamic = true
  g.add(guard)
  const guardAnim = makeAnimator(guard)
  const guardLife = makeLife(guard, { persona: 'alert' })
  out.updaters.push((dt, t) => {
    guardAnim.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
    guardLife.update(dt, t, {})
  })
  lightPool(root, 4.9, 40.6, 2.4, '#ffd98a', 0.3)
  // Boom barrier across the inside of the gate.
  const arm = new Group()
  arm.position.set(1.7, 1.0, -0.6)
  g.add(arm)
  put(g, rbox(0.4, 1.0, 0.4, 0.05), m.steelDark, 1.7, 0.5, -0.6)
  for (let k = 0; k < 9; k++) put(arm, new BoxGeometry(0.5, 0.12, 0.12), k % 2 ? m.red : m.white, 0.25 + k * 0.5, 0, 0, false)
  out.updaters.push((dt, t) => {
    lamp.visible = t % 1.4 < 0.7
  })
}

// --- Terminal curb: bollards, trolleys, bins, cones -----------------------------------------
function buildCurb(root, out) {
  const m = mats()
  const glowTop = neon('#9fe8ff', 2.2)
  for (const x of [-25, -21.5, -12.5, -9.5, -2.2, 2.2, 9.5, 12.5, 21.5, 25]) {
    put(root, new CylinderGeometry(0.16, 0.18, 1.0, 12), m.steelDark, x, 0.66, -29.55)
    put(root, new CylinderGeometry(0.17, 0.17, 0.06, 12), glowTop, x, 1.18, -29.55, false)
    solidPole(0.2, 1.2, x, -29.55)
  }
  // Nested luggage trolleys either side of the entrance.
  const trolley = (x, z, yaw, bags = false) => {
    const g = frame(root, x, z, yaw)
    put(g, new BoxGeometry(0.7, 0.05, 1.0), m.steel, 0, 0.35, 0, false)
    put(g, new BoxGeometry(0.7, 0.9, 0.05), m.steel, 0, 0.8, -0.5, false)
    put(g, new BoxGeometry(0.75, 0.06, 0.06), mat('#d42a35', 0.5), 0, 1.28, -0.55, false)
    for (const sx of [-0.3, 0.3]) for (const sz of [-0.4, 0.4]) put(g, new CylinderGeometry(0.07, 0.07, 0.05, 10), m.rubber, sx, 0.08, sz, false).rotation.z = Math.PI / 2
    for (const sx of [-0.33, 0.33]) put(g, new BoxGeometry(0.04, 0.3, 0.9), m.steel, sx, 0.22, 0, false)
    if (bags) {
      put(g, rbox(0.6, 0.38, 0.85, 0.08), mat('#2a4f8a', 0.5), 0, 0.57, 0.05)
      put(g, rbox(0.52, 0.3, 0.6, 0.08), mat('#8a2a3a', 0.5), 0, 0.91, -0.05)
    }
    g.solid(0, 0.6, 0, 0.4, 0.6, 0.55)
  }
  for (let k = 0; k < 4; k++) {
    trolley(-6.7, -31.1 + k * 0.32, 0)
    trolley(6.7, -31.1 + k * 0.32, 0)
  }
  trolley(-36.5, -9.5, 0.6, true)
  trolley(24.5, -2.5, -0.8, true)
  // Bins.
  for (const [x, z] of [[-42.8, 8.5], [43, -6], [-27.5, -30.6], [27.5, -30.6], [-6, 43.6]]) {
    put(root, new CylinderGeometry(0.34, 0.3, 0.95, 14), mat('#2d4a3a', 0.6, 0.3), x, 0.6, z)
    put(root, new CylinderGeometry(0.38, 0.38, 0.1, 14), mat('#1d2a22', 0.5, 0.4), x, 1.1, z, false)
    solidPole(0.38, 1.1, x, z)
  }
  // Cones by the shuttle and the utility gate.
  const cone = mat('#ff6a1a', 0.55)
  const stripe = mat('#f2f2f2', 0.5)
  for (const [x, z] of [[-37.4, 2.6], [-36.2, 3.4], [-35, 4.1], [-3.2, 44.4], [3.2, 44.4]]) {
    put(root, new BoxGeometry(0.5, 0.06, 0.5), mat('#202020', 0.8), x, 0.03, z, false)
    put(root, new CylinderGeometry(0.04, 0.22, 0.72, 12), cone, x, 0.42, z)
    put(root, new CylinderGeometry(0.11, 0.15, 0.12, 12), stripe, x, 0.48, z, false)
  }
}

// --- Departures boards on the terminal facade (statuses flip now and then) -----------
function buildDepartures(root, out) {
  const flights = [
    ['GW 102', 'PORTLAND', 'BOARDING', '#39d36b'],
    ['GW 417', 'ANCHORAGE', 'DELAYED', '#ffb300'],
    ['GW 233', 'HALIFAX', 'ON TIME', '#e8f4ff'],
    ['GW 909', '- - - - -', 'CANCELLED', '#ff3048'],
    ['GW 318', 'DULUTH', 'DELAYED', '#ffb300'],
    ['GW 666', 'UNKNOWN', 'BOARDING', '#ff3048'],
    ['GW 145', 'BOISE', 'ON TIME', '#e8f4ff'],
  ]
  const boards = []
  for (const sx of [-1, 1]) {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 224
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    const m = new MeshBasicMaterial({ map: t })
    m.color.setScalar(1.2)
    const mesh = new Mesh(new PlaneGeometry(4.2, 1.84), m)
    mesh.position.set(sx * 7.4, 6.1, LOBBY.terminal.z + 0.12)
    root.add(mesh)
    put(root, new BoxGeometry(4.4, 2.04, 0.12), mats().navyDark, sx * 7.4, 6.1, LOBBY.terminal.z + 0.05, false)
    boards.push({ c, t, offset: sx > 0 ? 3 : 0 })
  }
  let tick = 0
  let acc = 99
  const paint = () => {
    for (const b of boards) {
      const ctx = b.c.getContext('2d')
      ctx.fillStyle = '#05070d'
      ctx.fillRect(0, 0, 512, 224)
      ctx.fillStyle = '#ffd21f'
      ctx.font = FONT(30, 700)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillText('DEPARTURES', 16, 24)
      ctx.fillStyle = '#1a2340'
      ctx.fillRect(0, 44, 512, 2)
      for (let r = 0; r < 4; r++) {
        const f = flights[(tick + b.offset + r) % flights.length]
        const y = 70 + r * 40
        ctx.fillStyle = r % 2 ? '#0b0f1a' : '#080b14'
        ctx.fillRect(0, y - 18, 512, 38)
        ctx.font = FONT(24, 600)
        ctx.fillStyle = '#e8f4ff'
        ctx.fillText(f[0], 14, y)
        ctx.fillText(f[1], 130, y)
        ctx.fillStyle = f[3]
        ctx.textAlign = 'right'
        ctx.fillText(f[2], 498, y)
        ctx.textAlign = 'left'
      }
      b.t.needsUpdate = true
    }
  }
  out.updaters.push((dt) => {
    acc += dt
    if (acc < 7) return
    acc = 0
    tick++
    paint()
  })
}
