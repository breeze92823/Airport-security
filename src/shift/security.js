// The X-ray screening hall behind the counter room (through the staff door in the
// back wall). Built here: the hall (navy carpet, pale blue-grey plaster, blue wall
// bands, drop ceiling with a broken tile), the bag X-ray (conveyor with a scrolling
// rubber belt and rollers, the tunnel housing with lead curtains and a blue LED
// strip, the operator console with its monitor and Start / Pass / Deny buttons), the
// walk-through body scanner arch with its glowing inner panels and scan beam, the
// "Scan Passenger" pedestal, the scanner kiosk (tall monitor + Pass / Deny), the
// queue posts, yellow floor lines and arrows, posters, signs, seats, cabinets, a
// shelf of boxes, a CCTV camera and the entrance / exit corridors.
//
// Flow (createSecurity): a passenger approved at check-in reappears at the hall
// entrance carrying a bag, puts it on the belt and waits. The player starts the
// conveyor, reads the X-ray image, passes or denies the bag, sends the passenger
// through the arch with the pedestal, reads the skeleton scan and passes or denies
// them. Anomalies the check-in missed show here (strange matter in the bag, a wrong
// skeleton) and can still be caught; contraband in a normal passenger's bag must be
// denied. Room-local metres under `root`; colliders at world coordinates.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three'
import { neon } from '../propkit.js'
import { rbox } from '../lobby/kit.js'
import { removePassenger, spawnPassenger, startDissolve, updatePassenger, walkTo } from './passengers.js'
import * as P from './paint.js'
import * as X from './xpaint.js'
import { DOOR_HW, DOOR_X } from './door.js'

const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })

// Layout (room-local). The hall spans the room's width behind its back wall.
export const SEC = {
  laneX: -2.2,
  beltX: -3.5,
  beltZ0: 11.2,
  beltZ1: 17.6,
  tunnelZ: 14.4,
  beltY: 0.82,
  archZ: 12.4,
  consoleX: -4.75,
  pedestal: { x: -0.95, z: 11.55 },
  kiosk: { x: 0.2, z: 12.75 },
}

function uvScale(geo, sx, sy) {
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy)
  return geo
}

function canvasTex(c) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

// --- Build -----------------------------------------------------------------------------
export function buildSecurityHall(root, { R, T, M, add, box, solid, decal, airport }) {
  const Z0 = R.maxZ + T
  const Z1 = 21.3
  const HH = R.height
  const W = R.maxX - R.minX
  const D = Z1 - Z0
  const ZC = (Z0 + Z1) / 2
  const L = SEC

  // Materials.
  const wallTex = P.tex(P.paintPlaster(512, 23, '#d7e0ea'))
  const wallM = mat('#ffffff', 0.9, 0, { map: wallTex })
  const carpetTex = P.tex(P.paintCarpet(256, 61, '#1b2e78'), { repeat: [W / 3, D / 3] })
  const floorM = mat('#ffffff', 0.95, 0, { map: carpetTex })
  const ceilTex = P.tex(P.paintCeiling(512, 5))
  const ceilM = mat('#ffffff', 0.95, 0, { map: ceilTex })
  const machine = mat('#b7bfcf', 0.45, 0.25)
  const machineDark = mat('#8e97aa', 0.5, 0.3)
  const charcoal = mat('#23262f', 0.55, 0.3)
  const charcoal2 = mat('#30343f', 0.5, 0.3)
  const beltBody = mat('#3a4157', 0.5, 0.35)
  const rubber = mat('#0f1014', 0.9)
  const yellow = mat('#f2c21b', 0.55)
  const postM = mat('#e9edf4', 0.45, 0.1)
  const strapM = mat('#15161b', 0.7)
  const blueLed = neon('#38bdf8', 2.6)
  blueLed.userData.unique = true

  // --- Floor, ceiling, light panels, broken tile ---
  add(new PlaneGeometry(W, D), floorM, 0, 0, ZC, { rx: -Math.PI / 2, shadow: false }).receiveShadow = true
  add(uvScale(new PlaneGeometry(W, D), W / 2.4, D / 2.4), ceilM, 0, HH, ZC, { rx: Math.PI / 2, shadow: false })
  solid(W / 2 + 1, 0.5, D / 2 + 0.5, 0, -0.5, ZC)
  solid(W / 2 + 1, 0.3, D / 2 + 0.5, 0, HH + 0.3, ZC)
  const panelGeo = new PlaneGeometry(1.25, 0.62)
  const lightSpots = []
  for (const z of [10.0, 14.6, 19.2]) for (const x of [-5.4, 0, 5.4]) {
    if (x === 0 && z === 14.6) continue // the broken tile is here
    box(1.36, 0.05, 0.73, M.white, x, HH - 0.02, z, { shadow: false })
    add(panelGeo, M.light, x, HH - 0.05, z, { rx: Math.PI / 2, shadow: false })
    lightSpots.push({ x, z })
  }
  // Broken ceiling tile: a jagged black hole with a cracked tile hanging off one edge.
  const hole = new Shape()
  const pts = 14
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2
    const r = (i % 2 ? 0.42 : 0.7) * (0.85 + ((i * 37) % 10) / 40)
    const x = Math.cos(a) * r * 1.3
    const y = Math.sin(a) * r
    if (i === 0) hole.moveTo(x, y)
    else hole.lineTo(x, y)
  }
  add(new ShapeGeometry(hole), decal(new MeshBasicMaterial({ color: '#030305' }), 3), -0.3, HH - 0.012, 14.9, { rx: Math.PI / 2, shadow: false })
  const flap = box(0.6, 0.02, 0.5, ceilM, 0.55, HH - 0.2, 15.15, { shadow: true })
  flap.rotation.set(0.5, 0.2, 0.75)
  const holeAt = { x: -0.3, y: HH - 0.05, z: 14.9 }

  // --- Walls (with the entrance in the far wall and the exit in the left wall) ---
  const wall = (w, h, d, x, y, z) => {
    const g = uvScale(new BoxGeometry(w, h, d), Math.max(w, d) / 2.4, h / 2.4)
    add(g, wallM, x, y, z)
    solid(w / 2, h / 2, d / 2, x, y, z)
  }
  const ENX = -6 // entrance centre x (far wall)
  const ENW = 1.15 // entrance half width
  const EXZ = 8.9 // exit centre z (left wall)
  const EXW = 1.0
  const DOORH = 2.6
  // Far wall.
  wall(ENX - ENW - R.minX + T, HH, T, (R.minX - T + ENX - ENW) / 2, HH / 2, Z1 + T / 2)
  wall(R.maxX + T - (ENX + ENW), HH, T, (ENX + ENW + R.maxX + T) / 2, HH / 2, Z1 + T / 2)
  wall(ENW * 2, HH - DOORH, T, ENX, (HH + DOORH) / 2, Z1 + T / 2)
  // Right wall.
  wall(T, HH, D, R.maxX + T / 2, HH / 2, ZC)
  // Left wall with the exit.
  wall(T, HH, Z1 - (EXZ + EXW), R.minX - T / 2, HH / 2, (EXZ + EXW + Z1) / 2)
  wall(T, HH, EXZ - EXW - Z0, R.minX - T / 2, HH / 2, (Z0 + EXZ - EXW) / 2)
  wall(T, HH - DOORH, EXW * 2, R.minX - T / 2, (HH + DOORH) / 2, EXZ)
  // Plaster skin on the hall side of the room's back wall.
  {
    const g = uvScale(new PlaneGeometry(W, HH), W / 2.4, HH / 2.4)
    // Cut out the door: three planes around it.
    const a = DOOR_X - DOOR_HW
    const b = DOOR_X + DOOR_HW
    const skin = decal(wallM.clone())
    add(uvScale(new PlaneGeometry(a - R.minX, HH), (a - R.minX) / 2.4, HH / 2.4), skin, (R.minX + a) / 2, HH / 2, Z0 + 0.006, { shadow: false })
    add(uvScale(new PlaneGeometry(R.maxX - b, HH), (R.maxX - b) / 2.4, HH / 2.4), skin, (b + R.maxX) / 2, HH / 2, Z0 + 0.006, { shadow: false })
    add(uvScale(new PlaneGeometry(b - a, HH - 2.2), 0.5, 0.8), skin, DOOR_X, (HH + 2.2) / 2, Z0 + 0.006, { shadow: false })
    g.dispose()
    // Architrave on the hall side.
    for (const s of [-1, 1]) box(0.07, 2.3, 0.03, mat('#c4c9d4', 0.55, 0.2), DOOR_X + s * (DOOR_HW + 0.115), 1.15, Z0 + 0.015)
    box(DOOR_HW * 2 + 0.3, 0.07, 0.03, mat('#c4c9d4', 0.55, 0.2), DOOR_X, 2.285, Z0 + 0.015)
  }

  // Blue bands + baseboards (as in the reference: navy band with a bright blue line).
  const band = (x0, z0, x1, z1, inward) => {
    const len = Math.hypot(x1 - x0, z1 - z0) - 0.01
    if (len < 0.05) return
    const g = new Group()
    g.position.set((x0 + x1) / 2 + inward.x * 0.014, 0, (z0 + z1) / 2 + inward.z * 0.014)
    g.rotation.y = Math.atan2(inward.x, inward.z)
    root.add(g)
    box(len, 0.24, 0.025, M.navy, 0, 1.12, 0, { parent: g, shadow: false })
    box(len, 0.08, 0.026, M.blue, 0, 1.3, 0, { parent: g, shadow: false })
    box(len, 0.13, 0.03, M.navy, 0, 0.067, 0, { parent: g, shadow: false })
  }
  band(R.minX, Z1, ENX - ENW, Z1, { x: 0, z: -1 })
  band(ENX + ENW, Z1, R.maxX, Z1, { x: 0, z: -1 })
  band(R.maxX, Z0, R.maxX, Z1, { x: -1, z: 0 })
  band(R.minX, EXZ + EXW, R.minX, Z1, { x: 1, z: 0 })
  band(R.minX, Z0, R.minX, EXZ - EXW, { x: 1, z: 0 })
  band(R.minX, Z0, DOOR_X - DOOR_HW - 0.19, Z0, { x: 0, z: 1 })
  band(DOOR_X + DOOR_HW + 0.19, Z0, R.maxX, Z0, { x: 0, z: 1 })

  // --- Corridors beyond the two openings (short, lit, closed at the end) ---
  const corridor = (cx, cz, alongX, len, sign) => {
    // alongX: the corridor runs along x (exit) or z (entrance), away from the hall by `sign`.
    const hw = 1.2
    const mx = alongX ? cx + sign * len / 2 : cx
    const mz = alongX ? cz : cz + sign * len / 2
    const fw = alongX ? len : hw * 2
    const fd = alongX ? hw * 2 : len
    add(new PlaneGeometry(fw, fd), floorM, mx, 0.002, mz, { rx: -Math.PI / 2, shadow: false })
    add(new PlaneGeometry(fw, fd), ceilM, mx, DOORH + 0.2, mz, { rx: Math.PI / 2, shadow: false })
    solid(fw / 2 + 0.3, 0.5, fd / 2 + 0.3, mx, -0.5, mz)
    for (const s of [-1, 1]) {
      if (alongX) wall(len, DOORH + 0.2, 0.15, mx, (DOORH + 0.2) / 2, cz + s * (hw + 0.075))
      else wall(0.15, DOORH + 0.2, len, cx + s * (hw + 0.075), (DOORH + 0.2) / 2, mz)
    }
    const ex = alongX ? cx + sign * (len + 0.075) : cx
    const ez = alongX ? cz : cz + sign * (len + 0.075)
    if (alongX) wall(0.15, DOORH + 0.2, hw * 2 + 0.3, ex, (DOORH + 0.2) / 2, ez)
    else wall(hw * 2 + 0.3, DOORH + 0.2, 0.15, ex, (DOORH + 0.2) / 2, ez)
    add(new PlaneGeometry(0.9, 0.4), M.light, mx, DOORH + 0.19, mz, { rx: Math.PI / 2, shadow: false })
  }
  corridor(ENX, Z1 + T, false, 3.2, 1)
  corridor(R.minX - T, EXZ, true, 3.2, -1)
  // Hanging signs over both openings.
  const hangSign = (text, glyph, x, y, z, ry) => {
    const g = new Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    root.add(g)
    for (const s of [-0.7, 0.7]) box(0.03, 0.35, 0.03, M.steelDark, s, 0.37, 0, { parent: g, shadow: false })
    box(1.92, 0.5, 0.06, M.navy, 0, 0, 0, { parent: g, r: 0.02 })
    const m = decal(new MeshStandardMaterial({ map: canvasTex(X.paintHangSign(text, glyph)), roughness: 0.5, emissive: '#1d4ed8', emissiveIntensity: 0.15 }))
    for (const f of [1, -1]) add(new PlaneGeometry(1.84, 0.46), m, 0, 0, f * 0.032, { parent: g, ry: f > 0 ? 0 : Math.PI, shadow: false })
  }
  hangSign('Check-In', '⬇', ENX, 3.25, Z1 - 0.6, 0)
  hangSign('Gate 1', '✈', R.minX + 0.6, 3.25, EXZ, Math.PI / 2)
  hangSign('X-Ray', '', L.beltX, 3.35, L.tunnelZ + 2.6, 0)

  // --- Floor markings: yellow dashed lane line, arrows, a box at the belt spot ---
  const dash = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0)
    const n = Math.floor(len / 0.7)
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n
      const d = box(0.07, 0.006, 0.36, yellow, x0 + (x1 - x0) * u, 0.008, z0 + (z1 - z0) * u, { shadow: false })
      d.rotation.y = Math.atan2(x1 - x0, z1 - z0)
    }
  }
  dash(ENX, Z1 - 0.3, L.laneX, 18.7)
  dash(L.laneX, 18.7, L.laneX, 13.1)
  dash(L.laneX, 11.7, L.laneX, 10.3)
  dash(L.laneX - 0.6, 9.6, R.minX + 0.4, EXZ)
  const arrowM = decal(new MeshStandardMaterial({ map: canvasTex(X.paintArrow()), transparent: true, roughness: 0.6 }), 2)
  const arrow = (x, z, yaw) => add(new PlaneGeometry(0.62, 0.62), arrowM, x, 0.012, z, { rx: -Math.PI / 2, rz: yaw, shadow: false })
  arrow(L.laneX, 15.6, 0)
  arrow(L.laneX, 13.75, 0)
  arrow(L.laneX, 10.9, 0)
  arrow(-6.2, 9.15, Math.PI / 2)
  arrow(ENX, 19.9, 0)
  // Corner brackets where the passenger stands at the belt.
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const cx = L.laneX + sx * 0.42
    const cz = 16.9 + sz * 0.42
    box(0.32, 0.006, 0.07, yellow, cx - sx * 0.13, 0.009, cz, { shadow: false })
    box(0.07, 0.006, 0.32, yellow, cx, 0.009, cz - sz * 0.13, { shadow: false })
  }

  // --- Bag X-ray: conveyor ---
  const BL = L.beltZ1 - L.beltZ0
  const BZ = (L.beltZ0 + L.beltZ1) / 2
  box(0.95, 0.74, BL, beltBody, L.beltX, 0.39, BZ, { r: 0.03 })
  solid(0.5, 0.45, BL / 2, L.beltX, 0.45, BZ)
  for (const s of [-1, 1]) {
    // Side rails, panel seams, rivets, kick strip.
    box(0.06, 0.09, BL + 0.04, M.steel, L.beltX + s * 0.47, 0.8, BZ)
    for (let i = 1; i < 5; i++) box(0.012, 0.6, 0.02, charcoal, L.beltX + s * 0.478, 0.4, L.beltZ0 + (i / 5) * BL, { shadow: false })
    box(0.012, 0.08, BL - 0.1, rubber, L.beltX + s * 0.478, 0.06, BZ, { shadow: false })
    for (let i = 0; i < 10; i++) box(0.012, 0.025, 0.025, M.steel, L.beltX + s * 0.481, 0.66, L.beltZ0 + 0.2 + i * (BL - 0.4) / 9, { shadow: false })
  }
  const beltTex = new CanvasTexture(X.paintBelt())
  beltTex.colorSpace = SRGBColorSpace
  beltTex.wrapS = beltTex.wrapT = RepeatWrapping
  beltTex.repeat.set(1, BL / 0.55)
  const beltM = mat('#ffffff', 0.85, 0, { map: beltTex })
  beltM.userData.unique = true
  add(new PlaneGeometry(0.86, BL), beltM, L.beltX, L.beltY - 0.003, BZ, { rx: -Math.PI / 2, shadow: false }).receiveShadow = true
  const rollers = []
  for (const z of [L.beltZ0 + 0.02, L.beltZ1 - 0.02]) {
    const r = add(new CylinderGeometry(0.055, 0.055, 0.9, 16), M.steel, L.beltX, L.beltY - 0.055, z, { rz: Math.PI / 2 })
    rollers.push(r)
  }
  // --- Bag X-ray: tunnel housing ---
  const tun = new Group()
  tun.position.set(L.beltX, 0, L.tunnelZ)
  root.add(tun)
  const TL = 1.9
  box(1.34, 0.64, TL, machine, 0, 1.72, 0, { parent: tun, r: 0.05 })
  for (const s of [-1, 1]) box(0.29, 0.62, TL, machine, s * 0.525, 1.1, 0, { parent: tun, r: 0.02 })
  box(1.34, 0.12, TL + 0.02, machineDark, 0, 0.73, 0, { parent: tun })
  // Dark tunnel lining.
  box(0.74, 0.02, TL - 0.02, charcoal, 0, 1.39, 0, { parent: tun, shadow: false })
  for (const s of [-1, 1]) box(0.02, 0.58, TL - 0.02, charcoal, s * 0.37, 1.1, 0, { parent: tun, shadow: false })
  // Bevel frames round both mouths + LED strip along the top edge.
  for (const f of [-1, 1]) {
    box(1.4, 0.08, 0.06, M.steel, 0, 2.02, f * (TL / 2 + 0.01), { parent: tun })
    box(0.86, 0.05, 0.05, M.steelDark, 0, 1.42, f * (TL / 2 + 0.02), { parent: tun })
    for (const s of [-1, 1]) box(0.05, 0.62, 0.05, M.steelDark, s * 0.4, 1.1, f * (TL / 2 + 0.02), { parent: tun })
    box(1.1, 0.03, 0.03, blueLed, 0, 1.95, f * (TL / 2 + 0.035), { parent: tun, shadow: false })
  }
  box(0.03, 0.03, TL - 0.1, blueLed, 0.68, 1.95, 0, { parent: tun, shadow: false })
  box(0.03, 0.03, TL - 0.1, blueLed, -0.68, 1.95, 0, { parent: tun, shadow: false })
  // Vents and the radiation label on the operator side (-x).
  for (let i = 0; i < 8; i++) box(0.012, 0.025, 0.5, charcoal, -0.671, 1.0 + i * 0.05, 0.45, { parent: tun, shadow: false })
  const radC = P.canvas(256, 128)
  {
    const g = radC.getContext('2d')
    g.fillStyle = '#f2c21b'
    g.fillRect(0, 0, 256, 128)
    g.fillStyle = '#111'
    g.beginPath()
    g.arc(64, 64, 10, 0, Math.PI * 2)
    g.fill()
    for (let k = 0; k < 3; k++) {
      g.beginPath()
      g.moveTo(64, 64)
      g.arc(64, 64, 46, k * (Math.PI * 2 / 3) - 0.5, k * (Math.PI * 2 / 3) + 0.5)
      g.closePath()
      g.fill()
    }
    g.fillStyle = '#f2c21b'
    g.beginPath()
    g.arc(64, 64, 16, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#111'
    g.beginPath()
    g.arc(64, 64, 10, 0, Math.PI * 2)
    g.fill()
    g.font = '800 30px Fredoka, sans-serif'
    g.textBaseline = 'middle'
    g.fillText('X-RAY', 122, 46)
    g.font = '700 18px Fredoka, sans-serif'
    g.fillText('CAUTION', 124, 84)
  }
  add(new PlaneGeometry(0.4, 0.2), decal(new MeshStandardMaterial({ map: canvasTex(radC), roughness: 0.5 })), -0.673, 1.75, -0.4, { parent: tun, ry: -Math.PI / 2, shadow: false })
  solid(0.68, 0.7, TL / 2, L.beltX, 1.4, L.tunnelZ)
  // Lead curtains at both mouths (dynamic: they swing when a bag pushes through).
  const curtainM = mat('#2b303b', 0.8, 0.1, { transparent: true, opacity: 0.9, side: DoubleSide })
  curtainM.userData.unique = true
  const curtains = []
  for (const f of [-1, 1]) {
    const strips = []
    for (let i = 0; i < 8; i++) {
      const piv = new Group()
      piv.position.set(L.beltX - 0.33 + i * 0.094, 1.385, L.tunnelZ + f * (TL / 2 - 0.04))
      piv.userData.dynamic = true
      root.add(piv)
      const s = new Mesh(new PlaneGeometry(0.088, 0.56), curtainM)
      s.position.y = -0.28
      piv.add(s)
      strips.push({ piv, sway: 0, vel: 0 })
    }
    curtains.push({ z: L.tunnelZ + f * (TL / 2 - 0.04), strips })
  }
  // Pick-up table at the exit end.
  box(0.95, 0.06, 0.7, M.steel, L.beltX, L.beltY - 0.02, L.beltZ0 - 0.35, { r: 0.01 })
  for (const s of [-1, 1]) box(0.05, L.beltY - 0.05, 0.05, M.steelDark, L.beltX + s * 0.42, (L.beltY - 0.05) / 2, L.beltZ0 - 0.62)
  solid(0.48, 0.42, 0.36, L.beltX, 0.42, L.beltZ0 - 0.35)

  // --- Operator console (faces -x, the operator stands on the left of the belt) ---
  const con = new Group()
  con.position.set(L.consoleX, 0, L.tunnelZ)
  con.rotation.y = -Math.PI / 2
  root.add(con)
  const C = { parent: con }
  box(1.7, 0.86, 0.72, machine, 0, 0.43, 0, { ...C, r: 0.04 })
  box(1.72, 0.06, 0.8, machineDark, 0, 0.89, 0.04, { ...C, r: 0.02 })
  for (const x of [-0.42, 0.42]) {
    box(0.8, 0.62, 0.012, machineDark, x, 0.42, 0.366, { ...C, shadow: false })
    box(0.03, 0.12, 0.03, M.steel, x + (x < 0 ? 0.32 : -0.32), 0.48, 0.38, { ...C, shadow: false })
  }
  box(1.2, 0.03, 0.02, blueLed, 0, 0.8, 0.372, { ...C, shadow: false })
  for (let i = 0; i < 9; i++) box(0.12, 0.012, 0.012, charcoal, 0.68, 0.22 + i * 0.03, 0.367, { ...C, shadow: false })
  // Monitor housing with the blue top light.
  box(1.6, 1.0, 0.26, machine, 0, 1.5, -0.2, { ...C, r: 0.05 })
  box(1.44, 0.84, 0.02, M.black, 0, 1.5, -0.065, { ...C, shadow: false })
  box(1.3, 0.035, 0.04, blueLed, 0, 2.02, -0.15, { ...C, shadow: false })
  const xrayC = P.canvas(640, 384)
  X.paintXrayScreen(xrayC, { airport })
  const xrayTex = canvasTex(xrayC)
  const xrayScreen = decal(new MeshBasicMaterial({ map: xrayTex, toneMapped: false }))
  xrayScreen.color.setScalar(1.15)
  add(new PlaneGeometry(1.36, 0.78), xrayScreen, 0, 1.5, -0.052, { ...C, shadow: false })
  // Keyboard.
  box(0.5, 0.025, 0.17, M.plastic, 0.12, 0.935, 0.12, C)
  for (let r = 0; r < 4; r++) for (let k = 0; k < 11; k++) box(0.034, 0.012, 0.03, M.white, -0.09 + k * 0.042, 0.952, 0.06 + r * 0.04, { ...C, shadow: false })
  solid(0.4, 0.5, 0.85, L.consoleX, 0.5, L.tunnelZ)
  // Buttons: deny (red), pass (green), start conveyor (yellow).
  const buttons = {}
  const hitMat = new MeshBasicMaterial({ visible: false })
  const button = (id, color, parent, x, y, z, w = 0.17, d = 0.12) => {
    box(w + 0.05, 0.035, d + 0.05, M.black, x, y, z, { parent })
    const capM = mat(color, 0.35, 0.05, { emissive: color, emissiveIntensity: 0.25 })
    capM.userData.unique = true
    const cap = box(w, 0.045, d, capM, x, y + 0.035, z, { parent, r: 0.012 })
    cap.parent.remove(cap)
    const holder = new Group()
    holder.userData.dynamic = true
    holder.position.set(x, y + 0.035, z)
    parent.add(holder)
    cap.position.set(0, 0, 0)
    holder.add(cap)
    const hit = new Mesh(new BoxGeometry(w + 0.14, 0.2, d + 0.14), hitMat)
    hit.position.set(x, y + 0.06, z)
    hit.userData.dynamic = true
    parent.add(hit)
    buttons[id] = { cap, holder, mat: capM, baseY: y + 0.035, press: 0, hit, glow: 0.25 }
  }
  button('deny', '#e11d2e', con, -0.62, 0.93, 0.18)
  button('pass', '#22c55e', con, -0.36, 0.93, 0.18)
  button('start', '#facc15', con, 0.58, 0.93, 0.18)

  // --- Body scanner arch ---
  const arch = new Group()
  arch.position.set(L.laneX, 0, L.archZ)
  root.add(arch)
  const A = { parent: arch }
  const AW = 0.66
  const glowMats = []
  for (const s of [-1, 1]) {
    box(0.24, 2.32, 0.5, charcoal, s * AW, 1.2, 0, { ...A, r: 0.03 })
    // Flared feet.
    const foot = add(new CylinderGeometry(0.2, 0.32, 0.42, 4, 1), charcoal2, s * AW, 0.21, 0, { ...A, ry: Math.PI / 4 })
    foot.scale.set(1, 1, 1.45)
    box(0.02, 2.1, 0.48, charcoal2, s * (AW + 0.125), 1.2, 0, { ...A, shadow: false })
    // Inner glow panel (brightens during a scan).
    const g = neon('#5fd7ff', 1.2)
    g.userData.unique = true
    glowMats.push(g)
    box(0.015, 1.7, 0.26, g, s * (AW - 0.125), 1.28, 0, { ...A, shadow: false })
    // White LED segments near the top of each pillar (both faces).
    for (const f of [-1, 1]) for (let i = 0; i < 3; i++) box(0.05, 0.08, 0.012, neon('#f4f8ff', 2), s * AW, 2.12 - i * 0.12, f * 0.255, { ...A, shadow: false })
  }
  box(AW * 2 + 0.34, 0.34, 0.58, charcoal, 0, 2.48, 0, { ...A, r: 0.04 })
  box(AW * 2 + 0.2, 0.06, 0.5, charcoal2, 0, 2.3, 0, { ...A, shadow: false })
  for (const f of [-1, 1]) {
    box(0.6, 0.14, 0.02, charcoal2, 0, 2.5, f * 0.295, { ...A, shadow: false })
    for (let i = 0; i < 5; i++) box(0.07, 0.1, 0.012, M.black, -0.24 + i * 0.12, 2.5, f * 0.305, { ...A, shadow: false })
  }
  for (const s of [-1, 1]) solid(0.15, 1.2, 0.3, L.laneX + s * AW, 1.2, L.archZ)
  const beamM = new MeshBasicMaterial({ color: '#7fe3ff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  beamM.userData.unique = true
  const beam = new Mesh(new PlaneGeometry(AW * 2 - 0.26, 0.42), beamM)
  beam.rotation.x = -Math.PI / 2
  beam.position.set(0, 1.0, 0)
  beam.userData.dynamic = true
  arch.add(beam)
  const beamEdgeM = new MeshBasicMaterial({ color: '#bff3ff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  beamEdgeM.userData.unique = true
  const beamEdge = new Mesh(new PlaneGeometry(AW * 2 - 0.26, 0.03), beamEdgeM)
  beam.add(beamEdge)
  beamEdge.rotation.x = Math.PI / 2
  const floorGlowM = new MeshBasicMaterial({ color: '#5fd7ff', transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false })
  floorGlowM.userData.unique = true
  const floorGlow = add(new PlaneGeometry(AW * 2 - 0.2, 0.08), floorGlowM, 0, 0.012, 0, { ...A, rx: -Math.PI / 2, shadow: false })
  floorGlow.userData.dynamic = true

  // --- "Scan Passenger" pedestal ---
  const ped = new Group()
  ped.position.set(L.pedestal.x, 0, L.pedestal.z)
  ped.rotation.y = Math.PI
  root.add(ped)
  box(0.42, 0.05, 0.42, charcoal2, 0, 0.025, 0, { parent: ped })
  box(0.26, 1.0, 0.26, charcoal, 0, 0.53, 0, { parent: ped, r: 0.02 })
  for (const s of [-1, 1]) box(0.012, 0.9, 0.2, charcoal2, s * 0.136, 0.5, 0, { parent: ped, shadow: false })
  const head = new Group()
  head.position.set(0, 1.06, 0)
  head.rotation.x = 0.42
  ped.add(head)
  box(0.36, 0.06, 0.32, charcoal2, 0, 0, 0, { parent: head, r: 0.015 })
  const padM = mat('#facc15', 0.4, 0.05, { emissive: '#facc15', emissiveIntensity: 0.3 })
  padM.userData.unique = true
  const pad = box(0.27, 0.03, 0.23, padM, 0, 0.04, 0, { parent: head, r: 0.008 })
  head.userData.dynamic = true
  void pad
  const pedHit = new Mesh(new BoxGeometry(0.5, 1.3, 0.5), hitMat)
  pedHit.position.set(0, 0.7, 0)
  pedHit.userData.dynamic = true
  ped.add(pedHit)
  solid(0.16, 0.55, 0.16, L.pedestal.x, 0.55, L.pedestal.z)

  // --- Scanner kiosk (tall portrait screen + Pass / Deny) ---
  const kio = new Group()
  kio.position.set(L.kiosk.x, 0, L.kiosk.z)
  kio.rotation.y = Math.PI - 0.25
  root.add(kio)
  const K = { parent: kio }
  box(1.2, 0.86, 0.72, machine, 0, 0.43, 0, { ...K, r: 0.04 })
  box(0.012, 0.7, 0.012, charcoal, 0, 0.42, 0.366, { ...K, shadow: false })
  for (const x of [-0.3, 0.3]) {
    box(0.54, 0.7, 0.012, machineDark, x, 0.42, 0.364, { ...K, shadow: false })
    box(0.03, 0.22, 0.03, M.black, x + (x < 0 ? 0.18 : -0.18), 0.45, 0.385, K)
  }
  box(1.24, 0.08, 0.6, machineDark, 0, 0.9, 0.1, { ...K, r: 0.02 })
  box(1.1, 1.62, 0.24, machine, 0, 1.78, -0.15, { ...K, r: 0.05 })
  for (const s of [-1, 1]) box(0.05, 1.4, 0.03, M.steelDark, s * 0.5, 1.75, -0.02, { ...K, shadow: false })
  box(0.94, 1.36, 0.02, M.black, 0, 1.76, -0.025, { ...K, shadow: false })
  box(0.5, 0.06, 0.03, M.black, 0, 2.54, -0.02, { ...K, shadow: false })
  box(0.3, 0.02, 0.02, blueLed, 0, 2.5, -0.005, { ...K, shadow: false })
  for (let i = 0; i < 5; i++) box(0.06, 0.025, 0.01, neon('#f4f8ff', 2), -0.2 + i * 0.075, 1.04, -0.012, { ...K, shadow: false })
  const kioskC = P.canvas(360, 520)
  X.paintKiosk(kioskC, { airport })
  const kioskTex = canvasTex(kioskC)
  const kioskScreen = decal(new MeshBasicMaterial({ map: kioskTex, toneMapped: false }))
  kioskScreen.color.setScalar(1.15)
  add(new PlaneGeometry(0.88, 1.27), kioskScreen, 0, 1.76, -0.013, { ...K, shadow: false })
  button('kdeny', '#e11d2e', kio, -0.27, 0.94, 0.2, 0.26, 0.17)
  button('kpass', '#22c55e', kio, 0.27, 0.94, 0.2, 0.26, 0.17)
  solid(0.62, 0.5, 0.45, L.kiosk.x, 0.5, L.kiosk.z)
  solid(0.56, 1.3, 0.2, L.kiosk.x, 1.3, L.kiosk.z + 0.15)

  // --- Queue posts and straps ---
  const post = (x, z) => {
    box(0.3, 0.04, 0.3, postM, x, 0.02, z)
    box(0.09, 0.92, 0.09, postM, x, 0.5, z)
    add(new ConeGeometry(0.08, 0.12, 4), postM, x, 1.02, z, { ry: Math.PI / 4 })
    solid(0.06, 0.5, 0.06, x, 0.5, z)
  }
  const strap = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0) - 0.09
    const s = box(0.025, 0.08, len, strapM, (x0 + x1) / 2, 0.86, (z0 + z1) / 2, { shadow: false })
    s.rotation.y = Math.atan2(x1 - x0, z1 - z0)
  }
  const line = (pts) => {
    pts.forEach(([x, z]) => post(x, z))
    for (let i = 0; i < pts.length - 1; i++) strap(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])
  }
  line([[-1.35, 13.2], [-1.35, 15.2], [-1.35, 17.2], [-1.35, 19.2], [-3.6, 20.2]])
  line([[-4.3, 18.4], [-4.3, 19.4], [-7.6, 19.4]])
  line([[1.2, 9.6], [1.2, 11.2], [3.0, 11.2]])

  // --- Wall decor ---
  const poster = (c, w, h, x, y, z, ry) => {
    const g = new Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    root.add(g)
    box(w + 0.08, h + 0.08, 0.04, M.black, 0, 0, 0.0, { parent: g })
    add(new PlaneGeometry(w, h), decal(new MeshStandardMaterial({ map: canvasTex(c), roughness: 0.55 })), 0, 0, 0.022, { parent: g, shadow: false })
  }
  poster(X.paintContraband(), 2.1, 1.31, R.minX + 0.03, 2.55, L.tunnelZ, Math.PI / 2)
  poster(X.paintCctv(), 0.62, 0.82, R.minX + 0.03, 2.2, 17.2, Math.PI / 2)
  poster(X.paintLostFound(), 0.78, 0.99, R.minX + 0.03, 2.2, 11.6, Math.PI / 2)
  poster(X.paintXraySafety(), 0.8, 1.12, R.maxX - 0.03, 2.2, 13.0, -Math.PI / 2)
  poster(P.paintPoster('SCREENING\nPROCEDURE', '1 Bag on the belt.\n2 X-ray. Pass/Deny.\n3 Walk through.\n4 Scan. Pass/Deny.', 'eye'), 0.8, 1.06, R.maxX - 0.03, 2.2, 14.6, -Math.PI / 2)
  poster(X.paintRestricted(), 0.62, 0.78, -1.4, 2.0, Z0 + 0.03, 0)
  poster(X.paintCctv(), 0.5, 0.66, 3.8, 2.1, Z0 + 0.03, 0)
  // "Staff" sign over the door on the hall side.
  add(new PlaneGeometry(0.9, 0.24), decal(new MeshStandardMaterial({ map: canvasTex(P.paintSign('STAFF', { w: 512, h: 128, bg: '#1d4ed8', px: 72 })), roughness: 0.5 })), 0.6, 2.62, Z0 + 0.012, { shadow: false })
  // Cork board.
  {
    const g = new Group()
    g.position.set(R.maxX - 0.03, 1.9, 17.2)
    g.rotation.y = -Math.PI / 2
    root.add(g)
    box(1.5, 0.9, 0.05, mat('#7a4a2a', 0.7), 0, 0, 0, { parent: g, r: 0.02 })
    add(new PlaneGeometry(1.38, 0.78), decal(new MeshStandardMaterial({ map: canvasTex(P.paintCork(512, 300, 133, 3)), roughness: 0.95 })), 0, 0, 0.03, { parent: g, shadow: false })
  }
  // Seats along the far wall.
  for (let i = 0; i < 5; i++) {
    const g = new Group()
    g.position.set(1.6 + i * 0.66, 0, Z1 - 0.45)
    g.rotation.y = Math.PI
    root.add(g)
    box(0.56, 0.08, 0.5, M.seat, 0, 0.46, 0, { parent: g, r: 0.03 })
    const back = box(0.56, 0.52, 0.07, M.seat, 0, 0.76, -0.24, { parent: g, r: 0.03 })
    back.rotation.x = -0.12
    box(0.05, 0.42, 0.05, M.steelDark, 0, 0.21, 0, { parent: g })
  }
  box(3.4, 0.05, 0.4, M.steelDark, 1.6 + 2 * 0.66, 0.3, Z1 - 0.45)
  solid(1.7, 0.5, 0.3, 1.6 + 2 * 0.66, 0.5, Z1 - 0.45)
  // Filing cabinets in the far right corner.
  for (let i = 0; i < 3; i++) {
    const z = Z1 - 0.5 - i * 0.92
    box(0.7, 1.35, 0.9, mat('#8e95a6', 0.45, 0.4), R.maxX - 0.4, 0.675, z, { r: 0.02 })
    for (let d = 0; d < 3; d++) {
      box(0.02, 0.36, 0.8, mat('#7a8192', 0.45, 0.4), R.maxX - 0.76, 0.25 + d * 0.43, z)
      box(0.03, 0.03, 0.2, M.steel, R.maxX - 0.78, 0.38 + d * 0.43, z)
    }
  }
  solid(0.36, 0.7, 1.4, R.maxX - 0.4, 0.7, Z1 - 1.42)
  // Potted plant beside the seats.
  {
    const g = new Group()
    g.position.set(5.4, 0, Z1 - 0.45)
    root.add(g)
    add(new CylinderGeometry(0.22, 0.17, 0.44, 16), M.terracotta, 0, 0.22, 0, { parent: g })
    const blade = new PlaneGeometry(0.07, 0.85, 1, 4)
    const pos = blade.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + 0.425
      pos.setZ(i, y * y * 0.35)
      pos.setX(i, pos.getX(i) * (1 - y / 1.05))
    }
    blade.translate(0, 0.425, 0)
    blade.computeVertexNormals()
    const leafM = new MeshStandardMaterial({ color: '#2f8a3c', roughness: 0.7, side: DoubleSide })
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2
      const m = new Mesh(blade, leafM)
      m.position.set(Math.cos(a) * 0.05, 0.44, Math.sin(a) * 0.05)
      m.rotation.set(0, -a + Math.PI / 2, 0)
      m.rotateX(-0.2 - (i % 3) * 0.12)
      m.scale.setScalar(0.75 + (i % 4) * 0.12)
      m.castShadow = true
      g.add(m)
    }
    solid(0.25, 0.5, 0.25, 5.4, 0.5, Z1 - 0.45)
  }
  // Shelving with cardboard boxes on the left wall.
  {
    const g = new Group()
    g.position.set(R.minX + 0.4, 0, 19.6)
    g.rotation.y = Math.PI / 2
    root.add(g)
    const SW = 2.2
    for (const sx of [-SW / 2, SW / 2]) for (const sz of [-0.25, 0.25]) box(0.05, 2.0, 0.05, M.white, sx, 1.0, sz, { parent: g })
    for (const y of [0.15, 0.85, 1.55]) {
      box(SW, 0.04, 0.56, M.white, 0, y, 0, { parent: g })
      box(SW - 0.01, 0.05, 0.02, M.steel, 0, y - 0.01, 0.29, { parent: g })
    }
    for (const [x, y, s] of [[-0.6, 0.17, 0.42], [0.5, 0.17, 0.36], [-0.4, 0.87, 0.38], [0.55, 1.57, 0.4], [-0.55, 1.57, 0.3]]) box(s * 1.25, s, s, M.cardboard, x, y + s / 2, 0, { parent: g })
    solid(0.3, 1.0, SW / 2, R.minX + 0.4, 1.0, 19.6)
  }
  // CCTV camera on a bracket, its red LED blinking.
  const cctvLed = neon('#ff2a2a', 3)
  cctvLed.userData.unique = true
  {
    const g = new Group()
    g.position.set(R.maxX - 0.15, 3.65, Z0 + 0.4)
    g.rotation.y = -2.4
    root.add(g)
    box(0.12, 0.12, 0.04, M.white, 0, 0, -0.18, { parent: g })
    box(0.04, 0.04, 0.2, M.white, 0, 0, -0.08, { parent: g })
    const body = new Group()
    body.rotation.x = 0.45
    g.add(body)
    box(0.14, 0.13, 0.34, M.white, 0, -0.05, 0.12, { parent: body, r: 0.03 })
    add(new CylinderGeometry(0.045, 0.045, 0.02, 14), M.black, 0, -0.05, 0.295, { parent: body, rx: Math.PI / 2 })
    add(new PlaneGeometry(0.02, 0.02), cctvLed, 0.05, 0.0, 0.292, { parent: body, shadow: false })
  }

  // --- Lights (two fluorescent points; the shift adds them to its flicker list) ---
  const lights = []
  for (const [x, z] of [[-3.2, 12.4], [-1.5, 18.2]]) {
    const l = new PointLight('#eef3ff', 10, 13, 1.4)
    l.position.set(x, HH - 0.35, z)
    root.add(l)
    lights.push(l)
  }

  return {
    Z0,
    Z1,
    entry: { x: ENX, z: Z1 + 2.2 },
    exitTo: { x: R.minX - 2.6, z: EXZ },
    beltTex,
    rollers,
    curtains,
    blueLed,
    xray: { canvas: xrayC, tex: xrayTex },
    kiosk: { canvas: kioskC, tex: kioskTex },
    buttons,
    arch: { group: arch, glowMats, beam, beamM, beamEdgeM, floorGlowM },
    pedestal: { padM, head, hit: pedHit },
    cctvLed,
    holeAt,
    lights,
  }
}

// A hard-shell carry-on with a handle, corner caps and two latches.
export function buildBag(seed) {
  const colors = ['#7a4a26', '#2b3a67', '#3d3d44', '#8b2c2c', '#2f6b4f', '#5b3a7a']
  const color = colors[Math.abs(seed) % colors.length]
  const g = new Group()
  g.userData.dynamic = true
  const shell = new MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1 })
  const trim = new MeshStandardMaterial({ color: '#1a1b20', roughness: 0.6 })
  const metal = new MeshStandardMaterial({ color: '#c9ced8', roughness: 0.3, metalness: 0.9 })
  const m = (geo, mt, x, y, z) => {
    const o = new Mesh(geo, mt)
    o.position.set(x, y, z)
    o.castShadow = true
    g.add(o)
    return o
  }
  m(rbox(0.52, 0.36, 0.2, 0.04), shell, 0, 0.18, 0)
  m(new BoxGeometry(0.53, 0.02, 0.205), trim, 0, 0.2, 0)
  for (const x of [-0.24, 0.24]) for (const y of [0.03, 0.33]) m(rbox(0.06, 0.06, 0.21, 0.02), trim, x, y, 0)
  for (const x of [-0.12, 0.12]) m(new BoxGeometry(0.04, 0.04, 0.03), metal, x, 0.25, 0.1)
  const handle = m(new TorusGeometry(0.07, 0.014, 6, 14, Math.PI), trim, 0, 0.36, 0)
  void handle
  return g
}

// --- Flow --------------------------------------------------------------------------------
export function createSecurity(hall, ctx) {
  const { root, O, sfx, hud, player, say, pay, addStress, scheduleScare, onCaught, onMistake, objective, release, emitters, airport, addLoop, isTutorial } = ctx
  const L = SEC
  const tmp = new Vector3()
  const toWorld = (x, y, z) => new Vector3(O.x + x, O.y + y, O.z + z)

  let pending = [] // { data, at }
  let cur = null
  let leavers = []
  let beltOn = 0 // belt speed m/s (eases)
  let beltWant = 0
  let beltLoop = null
  let time = 0
  let paintAcc = 0
  let blink = 0
  const B = hall.buttons

  // Prompt anchors: the hit boxes' world positions (read once the scene graph is placed).
  let anchors = null
  const anchorsNow = () => {
    if (anchors) return anchors
    root.updateMatrixWorld(true)
    const at = (m, dy = 0.04) => m.getWorldPosition(new Vector3()).add(new Vector3(0, dy, 0))
    anchors = { start: at(B.start.hit), pass: at(B.pass.hit), deny: at(B.deny.hit), ped: at(hall.pedestal.hit, 0.45), kpass: at(B.kpass.hit), kdeny: at(B.kdeny.hit) }
    return anchors
  }

  // Effects.
  const { glints, sparks, ash, scanMotes, dust } = emitters

  function paintXray(mode, progress = 0) {
    X.paintXrayScreen(hall.xray.canvas, { airport, mode, progress, items: cur?.items, kind: cur?.bagKind ?? 'clean', blink: blink > 0.5 })
    hall.xray.tex.needsUpdate = true
  }
  function paintKiosk(mode, progress = 0) {
    X.paintKiosk(hall.kiosk.canvas, { airport, mode, progress, body: cur?.bodyKind ?? 'clean', t: time })
    hall.kiosk.tex.needsUpdate = true
  }

  function setStep(n, text) {
    if (!cur) return
    cur.step = n
    objective('Go to the X-Ray station', text, n)
  }

  // --- Queue ---
  function enqueue(data, { delay = 0, kind = 'clean' } = {}) {
    pending.push({ data, at: time + delay, kind })
  }

  function spawnNext() {
    const next = pending.shift()
    const data = next.data
    const node = spawnPassenger(root, data, hall.entry)
    node.sec = true
    const bag = buildBag(data.seed)
    bag.position.set(0.38, 0.42, 0.06)
    bag.rotation.set(0, Math.PI / 2, 0)
    node.g.add(bag)
    const anomaly = !!data.anomaly
    const bagKind = anomaly ? 'anomaly' : next.kind === 'contraband' ? 'contraband' : 'clean'
    const bodyKind = anomaly ? 'anomaly' : next.kind === 'item' ? 'item' : 'clean'
    cur = { node, bag, data, step: 1, bagKind, bodyKind, items: X.makeBagContents(data.seed + 7, bagKind), bagZ: 0, bagOnBelt: false, stage: 'walk', scanT: 0, bodyT: 0 }
    setStep(1, 'Follow your passenger to the security belt.')
    paintXray('idle')
    paintKiosk('idle')
    walkTo(node, [{ x: hall.entry.x, z: 19.9 }, { x: L.laneX, z: 18.7 }, { x: L.laneX, z: 16.9 }], () => {
      node.faceYaw = -Math.PI / 2
      setTimeout(() => placeBag(), 500)
    })
  }

  function placeBag() {
    if (!cur || cur.bagOnBelt) return
    const c = cur
    // Hand -> belt: re-parent to the hall at the same spot, then an arc onto the belt.
    c.bag.getWorldPosition(tmp)
    c.node.g.remove(c.bag)
    root.add(c.bag)
    c.bag.position.set(tmp.x - O.x, tmp.y - O.y, tmp.z - O.z)
    c.bag.rotation.set(0, 0, 0)
    c.lift = { from: c.bag.position.clone(), to: new Vector3(L.beltX, L.beltY, 16.9), t: 0 }
    c.bagOnBelt = true
    c.bagZ = 16.9
    setTimeout(() => {
      if (cur !== c) return
      say(c.node, pickLine(c.data.seed), 3)
    }, 700)
  }

  const LINES = ["Hope I didn't miss boarding.", "Do I need to take my shoes off?", 'Careful, there are souvenirs in there.', 'Think I\'m in the right place.', 'Is this going to take long?']
  const pickLine = (seed) => LINES[Math.abs(seed) % LINES.length]

  // --- Targets (for the shift's crosshair picker) ---
  function targets() {
    const out = []
    if (!cur) return out
    const anchors = anchorsNow()
    const t = (id, mesh, anchor, prompt) => out.push({ id: `sec:${id}`, mesh, anchor, prompt })
    if (cur.step === 2 && cur.stage === 'ready') t('start', B.start.hit, anchors.start, 'Start Conveyor')
    if (cur.step === 4) {
      t('pass', B.pass.hit, anchors.pass, 'Approve')
      t('deny', B.deny.hit, anchors.deny, 'Deny')
    }
    if (cur.step === 5 && cur.stage === 'inArch') t('ped', hall.pedestal.hit, anchors.ped, 'Scan Passenger')
    if (cur.step === 6) {
      t('kpass', B.kpass.hit, anchors.kpass, 'Approve')
      t('kdeny', B.kdeny.hit, anchors.kdeny, 'Deny')
    }
    return out
  }

  function press(id) {
    const b = B[id]
    if (b) {
      b.press = 1
      b.glow = 2.2
    }
    sfx.buttonPress()
  }

  function interact(id) {
    if (!cur) return
    const c = cur
    switch (id) {
      case 'sec:start':
        press('start')
        sfx.beltStart()
        beltWant = 0.55
        c.stage = 'toTunnel'
        setStep(3, 'Scanning... hang on a second.')
        break
      case 'sec:pass':
        press('pass')
        bagDecision(true)
        break
      case 'sec:deny':
        press('deny')
        bagDecision(false)
        break
      case 'sec:ped':
        hall.pedestal.press = 1
        sfx.buttonPress()
        startBodyScan()
        break
      case 'sec:kpass':
        press('kpass')
        bodyDecision(true)
        break
      case 'sec:kdeny':
        press('kdeny')
        bodyDecision(false)
        break
    }
  }

  function bagDecision(passIt) {
    const c = cur
    const bad = c.bagKind !== 'clean'
    if (!passIt) {
      if (c.bagKind === 'anomaly') return catchIt('Anomaly found in the bag!')
      if (c.bagKind === 'contraband') {
        sfx.deny()
        pay(ctx.payRates.contraband, 'Contraband confiscated')
        hud.flash('white')
        c.bag.visible = false
        say(c.node, "Hey! That's mine! ...Fine.", 2.5)
        return sendBack(c, true)
      }
      sfx.deny()
      onMistake('Their bag was clean', 0.6)
      say(c.node, 'There was nothing in there!', 2.5)
      c.bag.visible = false
      return sendBack(c, false)
    }
    if (bad && c.bagKind === 'contraband') {
      sfx.deny()
      onMistake('Contraband got through', 0.8)
    } else sfx.approve()
    // Bag continues to the pick-up end; passenger walks to the arch.
    beltWant = 0.55
    c.stage = 'toEnd'
    setStep(5, 'Press Scan Passenger to check them in the body scanner.')
    walkTo(c.node, [{ x: L.laneX, z: 13.6 }, { x: L.laneX, z: L.archZ }], () => {
      c.node.faceYaw = Math.PI
      c.stage = 'inArch'
    })
  }

  function startBodyScan() {
    const c = cur
    c.stage = 'bodyScan'
    c.bodyT = 0
    sfx.bodyScan()
    objective('Go to the X-Ray station', 'Scanning... stand still.', 5)
  }

  function bodyDecision(passIt) {
    const c = cur
    if (!passIt) {
      if (c.bodyKind === 'anomaly') return catchIt('Anomaly caught in the scanner!')
      if (c.bodyKind === 'item') {
        sfx.deny()
        pay(ctx.payRates.contraband, 'Concealed item found')
        say(c.node, 'Okay, okay, I forgot it was there!', 2.5)
        return sendBack(c, true)
      }
      sfx.deny()
      onMistake('Their scan was clean', 0.6)
      say(c.node, "What? I'm going to miss my flight!", 2.5)
      return sendBack(c, false)
    }
    if (c.bodyKind === 'anomaly' || c.bagKind === 'anomaly') {
      scheduleScare(c.data)
    } else if (c.bodyKind === 'item') {
      sfx.deny()
      onMistake('A concealed item got through', 0.8)
    } else {
      sfx.approve()
      pay(ctx.payRates.clear, 'Passenger cleared')
      const a = toWorld(L.laneX, 2.3, L.archZ)
      glints.burst(24, (p) => {
        const ang = Math.random() * Math.PI * 2
        p.x = a.x + Math.cos(ang) * 0.3
        p.y = a.y
        p.z = a.z + Math.sin(ang) * 0.3
        p.vx = Math.cos(ang) * 1.2
        p.vz = Math.sin(ang) * 1.2
        p.vy = 0.6 + Math.random() * 1.6
      })
    }
    finish(c)
  }

  // Passenger collects the bag at the end of the belt and leaves for the gate.
  function finish(c) {
    c.stage = 'leaving'
    const n = c.node
    walkTo(n, [{ x: L.laneX, z: 10.7 }, { x: L.beltX + 0.62, z: L.beltZ0 - 0.35 }], () => {
      n.faceYaw = -Math.PI / 2
      setTimeout(() => {
        if (c.bag.visible) {
          sfx.pickup()
          root.remove(c.bag)
          n.g.add(c.bag)
          c.bag.position.set(0.38, 0.42, 0.06)
          c.bag.rotation.set(0, Math.PI / 2, 0)
        }
        walkTo(n, [{ x: -6.2, z: 9.0 }, hall.exitTo], () => removePassenger(n))
      }, 450)
    })
    leavers.push(n)
    done(c)
  }

  function sendBack(c) {
    c.stage = 'leaving'
    const n = c.node
    if (c.bag.parent === root) root.remove(c.bag)
    walkTo(n, [{ x: L.laneX, z: 18.7 }, { x: hall.entry.x, z: 19.9 }, hall.entry], () => removePassenger(n))
    leavers.push(n)
    beltWant = 0
    done(c)
  }

  function catchIt(why) {
    const c = cur
    const n = c.node
    sfx.glitch?.(1)
    sfx.dissolve?.()
    hud.flash('red')
    onCaught(why)
    const p = toWorld(n.x, 1.0, n.z)
    ash.burst(90, (q) => {
      const ang = Math.random() * Math.PI * 2
      q.x = p.x + (Math.random() - 0.5) * 0.4
      q.y = p.y + (Math.random() - 0.3) * 1.4
      q.z = p.z + (Math.random() - 0.5) * 0.4
      q.vx = Math.cos(ang) * 0.9
      q.vz = Math.sin(ang) * 0.9
      q.vy = 0.4 + Math.random() * 1.4
    })
    startDissolve(n)
    if (c.bag.parent) c.bag.parent.remove(c.bag)
    leavers.push(n)
    beltWant = 0
    done(c)
  }

  function done(c) {
    if (cur !== c) return
    cur = null
    setTimeout(() => {
      paintXray('idle')
      paintKiosk('idle')
    }, 1500)
    if (!pending.length) {
      objective('Nice work, trainee!', "That's everyone through. Wait for them to board.", 6, 'Done!')
      setTimeout(() => {
        if (!cur && !pending.length) release()
      }, 4500)
    }
  }

  // --- Per frame ---
  function update(dt, t, k = 1) {
    time = t
    blink = (blink + dt * 1.6) % 1
    // Spawn the next passenger when the station is free.
    if (!cur && pending.length && pending[0].at <= t) spawnNext()

    const c = cur
    if (c) updatePassenger(c.node, dt, t)
    leavers = leavers.filter((n) => updatePassenger(n, dt, t))

    // Step 1 -> 2 once the bag is down and the player is at the console.
    if (c && c.step === 1 && c.bagOnBelt && !c.lift) {
      const lp = { x: player.position.x - O.x, z: player.position.z - O.z }
      if (Math.hypot(lp.x - (L.consoleX - 0.6), lp.z - L.tunnelZ) < 2.4) {
        c.stage = 'ready'
        setStep(2, 'Press Start Conveyor to X-ray their bag.')
      }
    }
    // Bag lift arc from the hand to the belt.
    if (c?.lift) {
      const lf = c.lift
      lf.t = Math.min(1, lf.t + dt / 0.45)
      const u = lf.t
      c.bag.position.lerpVectors(lf.from, lf.to, u)
      c.bag.position.y += Math.sin(u * Math.PI) * 0.18
      c.bag.rotation.y = (1 - u) * Math.PI / 2
      if (u >= 1) {
        c.lift = null
        sfx.bagDrop()
        dust.burst(10, (p) => {
          p.x = O.x + L.beltX + (Math.random() - 0.5) * 0.5
          p.y = O.y + L.beltY + 0.02
          p.z = O.z + 16.9 + (Math.random() - 0.5) * 0.3
          p.vx = (Math.random() - 0.5) * 0.5
          p.vy = 0.15 + Math.random() * 0.2
          p.vz = (Math.random() - 0.5) * 0.5
        })
      }
    }

    // Conveyor: ease toward the wanted speed; scroll the belt and roll the rollers.
    const was = beltOn
    beltOn += (beltWant - beltOn) * Math.min(1, dt * 4)
    if (beltOn > 0.02 && !beltLoop) beltLoop = addLoop('hum', { x: O.x + L.beltX, y: 0.6, z: O.z + L.tunnelZ, radius: 9, level: 0.6 })
    if (beltOn < 0.02 && beltLoop && was >= 0.02) {
      beltLoop.stop()
      beltLoop = null
    }
    hall.beltTex.offset.y += (beltOn * dt) / 0.55
    for (const r of hall.rollers) r.rotation.x -= (beltOn * dt) / 0.055
    if (c?.bagOnBelt && !c.lift && c.bag.parent === root) {
      const before = c.bagZ
      c.bagZ -= beltOn * dt
      if (c.stage === 'toTunnel' && c.bagZ <= L.tunnelZ) {
        c.bagZ = L.tunnelZ
        beltWant = 0
        sfx.beltStop()
        c.stage = 'xray'
        c.scanT = 0
        sfx.xrayScan()
      }
      if (c.stage === 'toEnd' && c.bagZ <= L.beltZ0 - 0.1) {
        c.bagZ = L.beltZ0 - 0.1
        beltWant = 0
        sfx.beltStop()
        c.stage = c.stage === 'toEnd' ? 'atEnd' : c.stage
      }
      c.bag.position.z = c.bagZ
      c.bag.position.y = c.bagZ < L.beltZ0 ? L.beltY - 0.005 : L.beltY
      // Push the curtains as the bag passes through each.
      for (const cu of hall.curtains) {
        if ((before - cu.z) * (c.bagZ - cu.z) <= 0 || Math.abs(c.bagZ - cu.z) < 0.25) {
          for (const s of cu.strips) {
            const dx = Math.abs(s.piv.position.x - L.beltX)
            if (dx < 0.3) s.vel -= 2.6 * dt * 60 * 0.05 * (1 - dx / 0.3) * Math.sign(beltOn || 1)
          }
        }
      }
    }
    // Curtain springs.
    for (const cu of hall.curtains) for (const s of cu.strips) {
      s.vel += (-s.sway * 40 - s.vel * 4) * dt
      s.sway += s.vel * dt
      s.piv.rotation.x = s.sway
    }

    // X-ray scanning progress on the monitor.
    paintAcc += dt
    if (c?.stage === 'xray') {
      c.scanT += dt
      const u = Math.min(1, c.scanT / 2.4)
      if (paintAcc > 0.06) {
        paintAcc = 0
        paintXray('scan', u)
      }
      hall.blueLed.color.copy(hall.blueLed.userData.base).multiplyScalar(2.6 + Math.sin(t * 18) * 1.2)
      if (u >= 1) {
        c.stage = 'xrayDone'
        sfx.beep(c.bagKind === 'clean')
        paintXray('result')
        const tut = isTutorial()
        const msg = c.bagKind === 'clean' ? (tut ? 'Their bag looks clean. Press Approve.' : 'Check the X-ray image. Approve or Deny?') : tut ? 'Something is wrong in that bag. Press Deny.' : 'Check the X-ray image. Approve or Deny?'
        setStep(4, msg)
      }
    } else {
      hall.blueLed.color.copy(hall.blueLed.userData.base).multiplyScalar(2.6 * Math.max(0.3, k))
      if (c?.step === 4 && c.bagKind === 'anomaly' && paintAcc > 0.5) {
        paintAcc = 0
        paintXray('result')
      }
    }

    // Body scan: the beam sweeps down then up, the inner panels flare, sparkles trail it.
    const A = hall.arch
    if (c?.stage === 'bodyScan') {
      c.bodyT += dt
      const T = 2.6
      const u = Math.min(1, c.bodyT / T)
      const sweep = u < 0.5 ? 1 - u * 2 : (u - 0.5) * 2
      A.beam.position.y = 0.08 + sweep * 2.05
      A.beamM.opacity = 0.32 * Math.sin(Math.min(1, u * 1.2) * Math.PI) + 0.12
      A.beamEdgeM.opacity = 0.9
      for (const g of A.glowMats) g.color.copy(g.userData.base).multiplyScalar(2.6 + Math.sin(t * 20) * 0.4)
      if (paintAcc > 0.06) {
        paintAcc = 0
        paintKiosk('scan', u)
      }
      const bp = toWorld(L.laneX, A.beam.position.y, L.archZ)
      scanMotes.burst(2, (p) => {
        p.x = bp.x + (Math.random() - 0.5) * 1.0
        p.y = bp.y
        p.z = bp.z + (Math.random() - 0.5) * 0.3
        p.vx = (Math.random() - 0.5) * 0.2
        p.vy = (Math.random() - 0.5) * 0.3
        p.vz = (Math.random() - 0.5) * 0.2
      })
      if (u >= 1) {
        c.stage = 'bodyDone'
        A.beamM.opacity = 0
        A.beamEdgeM.opacity = 0
        sfx.beep(c.bodyKind === 'clean')
        paintKiosk('result')
        if (c.bodyKind === 'anomaly') sfx.glitch?.(0.5)
        const tut = isTutorial()
        const msg = c.bodyKind === 'clean' ? (tut ? 'Their scan looks clean. Press Approve.' : 'Check the body scan. Approve or Deny?') : tut ? 'That is NOT a normal skeleton. Press Deny.' : 'Check the body scan. Approve or Deny?'
        setStep(6, msg)
      }
    } else {
      A.beamM.opacity = 0
      A.beamEdgeM.opacity = 0
      for (const g of A.glowMats) g.color.copy(g.userData.base).multiplyScalar((1.1 + Math.sin(t * 1.6) * 0.15) * Math.max(0.3, k))
      if (c?.step === 6 && c.bodyKind === 'anomaly' && paintAcc > 0.12) {
        paintAcc = 0
        paintKiosk('result')
      }
      if (!c && paintAcc > 0.25) {
        paintAcc = 0
        paintKiosk('idle')
      }
    }
    A.floorGlowM.opacity = 0.25 + Math.sin(t * 2.2) * 0.1 + (c?.stage === 'bodyScan' ? 0.4 : 0)

    // Buttons: spring back from a press; glow pulses on the ones you should press.
    const want = new Set(targets().map((x) => x.id.slice(4)))
    for (const [id, b] of Object.entries(B)) {
      b.press = Math.max(0, b.press - dt * 5)
      b.holder.position.y = b.baseY - Math.sin(b.press * Math.PI) * 0.02
      const live = want.has(id)
      b.glow += ((live ? 0.55 + Math.sin(t * 5) * 0.35 : 0.15) - b.glow) * Math.min(1, dt * 6)
      b.mat.emissiveIntensity = b.glow
    }
    const pd = hall.pedestal
    pd.press = Math.max(0, (pd.press ?? 0) - dt * 5)
    pd.head.position.y = 1.06 - Math.sin(pd.press * Math.PI) * 0.015
    pd.padM.emissiveIntensity = want.has('ped') ? 0.6 + Math.sin(t * 5) * 0.4 : 0.25
    pd.padM.emissive.set(want.has('ped') && Math.sin(t * 5) > 0.6 ? '#ff8ad8' : '#facc15')

    // CCTV blink + dust trickling from the broken ceiling tile.
    hall.cctvLed.color.copy(hall.cctvLed.userData.base).multiplyScalar(Math.sin(t * 3.2) > 0.6 ? 3 : 0.2)
    if (Math.random() < dt * 1.2) {
      const h = toWorld(hall.holeAt.x, hall.holeAt.y, hall.holeAt.z)
      dust.burst(1, (p) => {
        p.x = h.x + (Math.random() - 0.5) * 0.6
        p.y = h.y
        p.z = h.z + (Math.random() - 0.5) * 0.4
        p.vy = -0.25
      })
    }
    void sparks
  }

  function reset() {
    pending = []
    if (cur) {
      removePassenger(cur.node)
      if (cur.bag.parent) cur.bag.parent.remove(cur.bag)
    }
    for (const n of leavers) removePassenger(n)
    leavers = []
    cur = null
    beltWant = 0
    beltOn = 0
    beltLoop?.stop()
    beltLoop = null
    paintXray('idle')
    paintKiosk('idle')
  }

  return {
    enqueue,
    update,
    targets,
    interact,
    reset,
    get idle() {
      return !cur && !pending.length
    },
    get active() {
      return !!cur
    },
    debug: () => ({ cur, pending, beltOn }),
  }
}
