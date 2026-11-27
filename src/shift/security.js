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
  SphereGeometry,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three'
import { neon } from '../propkit.js'
import { mulberry32 } from '../textures.js'
import { rbox } from '../lobby/kit.js'
import { removePassenger, sitDown, startDissolve, updatePassenger, walkTo } from './passengers.js'
import * as P from './paint.js'
import * as X from './xpaint.js'
import { DOOR_HW, DOOR_X } from './door.js'
import { createGuard } from './guard.js'

const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })

// Layout (room-local). The hall spans the room's width behind its back wall.
// The screening lane (belt, X-ray tunnel, operator station, body scanner) is authored in its own
// "lane" frame -- flow runs along -z, the belt at x = beltX, the passenger lane at x = laneX -- and
// that frame is laid in the hall rotated so passengers walk WEST -> EAST, from the corridor door on
// the left wall to the waiting-area door on the right wall. The operator station sits on the far
// (north) side of the belt with every screen and control facing away from the passenger lane.
export const SEC = {
  laneX: -2.2,
  beltX: -3.5,
  beltZ0: 11.2,
  beltZ1: 17.6,
  tunnelZ: 14.4,
  beltY: 0.82,
  archZ: 12.4,
  consoleX: -4.75,
  kiosk: { x: -4.75, z: 12.15 }, // body-scan results desk, next to the X-ray console
  pedestal: { x: -4.7, z: 10.85 }, // "Scan Passenger" button unit at the end of the operator row
  lane: { tx: 14.1, tz: 18.3 }, // lane origin in the hall
  hallZ1: 21.3, // far wall of the security hall
  entryZ: 16.1, // where the passenger corridor enters the security hall (left wall), in line with the lane
  loungeDoorZ: 16.1, // where the security hall opens to the waiting area (right wall), in line with the lane
  hallOpenZ: -9.2, // where the check-in hall opens to the corridor (left wall of the hall)
  corrX: -11.0, // centre line of the passenger corridor
  corr: { x0: -12.6, z0: -10.4 },
  lounge: { x0: 9.3, x1: 22.0, z0: 7.3 },
  gateZ: 14.3, // the boarding door in the lounge's glass wall
  planeX: 33,
}
// Lane frame -> hall: (lx, lz) -> { x, z }.
export const H = (lx, lz) => ({ x: SEC.lane.tx - lz, z: SEC.lane.tz + lx })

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
  // The lane frame (see SEC). Everything authored in lane coordinates goes in here.
  const laneG = new Group()
  laneG.position.set(L.lane.tx, 0, L.lane.tz)
  laneG.rotation.y = -Math.PI / 2
  root.add(laneG)
  const lbox = (w, h, d, material, x, y, z, o = {}) => box(w, h, d, material, x, y, z, { parent: laneG, ...o })
  const ladd = (geo, material, x, y, z, o = {}) => add(geo, material, x, y, z, { parent: laneG, ...o })
  // Colliders: lane half-extents (hx across, hz along) -> hall axes swap.
  const lsolid = (hx, hy, hz, lx, y, lz) => solid(hz, hy, hx, L.lane.tx - lz, y, L.lane.tz + lx)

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
  const DOORH = 2.6
  const ENZ = L.entryZ // corridor entrance in the left wall
  const ENW = 1.2
  const LZ = L.loungeDoorZ // waiting-area opening in the right wall
  const LW = 1.2
  wall(W + 2 * T, HH, T, 0, HH / 2, Z1 + T / 2) // far wall
  wall(T, HH, LZ - LW - Z0, R.maxX + T / 2, HH / 2, (Z0 + LZ - LW) / 2)
  wall(T, HH, Z1 - (LZ + LW), R.maxX + T / 2, HH / 2, (LZ + LW + Z1) / 2)
  wall(T, HH - DOORH, LW * 2, R.maxX + T / 2, (HH + DOORH) / 2, LZ)
  wall(T, HH, ENZ - ENW - Z0, R.minX - T / 2, HH / 2, (Z0 + ENZ - ENW) / 2)
  wall(T, HH, Z1 - (ENZ + ENW), R.minX - T / 2, HH / 2, (ENZ + ENW + Z1) / 2)
  wall(T, HH - DOORH, ENW * 2, R.minX - T / 2, (HH + DOORH) / 2, ENZ)
  for (const [x, z] of [[R.minX, ENZ], [R.maxX, LZ]]) for (const sg of [-1, 1]) box(0.03, 2.6, 0.07, mat('#c4c9d4', 0.55, 0.2), x + (x < 0 ? 0.03 : -0.03), 1.3, z + sg * (x < 0 ? ENW : LW) * 1.02, { shadow: false })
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
    for (const s of [-1, 1]) box(0.07, 2.3, 0.04, mat('#c4c9d4', 0.55, 0.2), DOOR_X + s * (DOOR_HW + 0.115), 1.15, Z0 + 0.02)
    box(DOOR_HW * 2 + 0.3, 0.07, 0.04, mat('#c4c9d4', 0.55, 0.2), DOOR_X, 2.285, Z0 + 0.02)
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
  band(R.minX, Z1, R.maxX, Z1, { x: 0, z: -1 })
  band(R.maxX, Z0, R.maxX, LZ - LW, { x: -1, z: 0 })
  band(R.maxX, LZ + LW, R.maxX, Z1, { x: -1, z: 0 })
  band(R.minX, Z0, R.minX, ENZ - ENW, { x: 1, z: 0 })
  band(R.minX, ENZ + ENW, R.minX, Z1, { x: 1, z: 0 })
  band(R.minX, Z0, DOOR_X - DOOR_HW - 0.19, Z0, { x: 0, z: 1 })
  band(DOOR_X + DOOR_HW + 0.19, Z0, R.maxX, Z0, { x: 0, z: 1 })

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
  hangSign('Security', '', R.minX + 0.6, 3.25, ENZ, Math.PI / 2)
  hangSign('Waiting Area', '', R.maxX - 0.6, 3.25, LZ, -Math.PI / 2)
  hangSign('Security Screening', '', -5.2, 3.35, L.entryZ, Math.PI / 2)

  // --- Floor markings: yellow dashed passenger line from the corridor door to the waiting-area door ---
  const dash = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0)
    const n = Math.floor(len / 0.7)
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n
      const d = box(0.07, 0.006, 0.36, yellow, x0 + (x1 - x0) * u, 0.008, z0 + (z1 - z0) * u, { shadow: false })
      d.rotation.y = Math.atan2(x1 - x0, z1 - z0)
    }
  }
  const LANE_Z = L.entryZ
  dash(R.minX + 0.6, LANE_Z, R.maxX - 0.6, LANE_Z)
  const arrowM = decal(new MeshStandardMaterial({ map: canvasTex(X.paintArrow()), transparent: true, roughness: 0.6 }), 2)
  const arrow = (x, z, yaw) => add(new PlaneGeometry(0.62, 0.62), arrowM, x, 0.012, z, { rx: -Math.PI / 2, rz: yaw, shadow: false })
  for (const x of [-7.4, -5.4, 4.6, 6.4, 7.8]) arrow(x, LANE_Z - 0.55, -Math.PI / 2)
  // Corner brackets where the passenger stands to load the belt.
  {
    const lp = H(L.laneX, 16.9)
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const cx = lp.x + sx * 0.5
      const cz = lp.z + sz * 0.5
      box(0.32, 0.006, 0.07, yellow, cx - sx * 0.13, 0.009, cz, { shadow: false })
      box(0.07, 0.006, 0.32, yellow, cx, 0.009, cz - sz * 0.13, { shadow: false })
    }
  }

  // --- Bag X-ray: conveyor ---
  const BL = L.beltZ1 - L.beltZ0
  const BZ = (L.beltZ0 + L.beltZ1) / 2
  lbox(0.95, 0.74, BL, beltBody, L.beltX, 0.39, BZ, { r: 0.03 })
  lsolid(0.5, 0.45, BL / 2, L.beltX, 0.45, BZ)
  for (const s of [-1, 1]) {
    // Side rails, panel seams, rivets, kick strip.
    lbox(0.06, 0.09, BL + 0.04, M.steel, L.beltX + s * 0.47, 0.8, BZ)
    for (let i = 1; i < 5; i++) lbox(0.012, 0.6, 0.02, charcoal, L.beltX + s * 0.478, 0.4, L.beltZ0 + (i / 5) * BL, { shadow: false })
    lbox(0.012, 0.08, BL - 0.1, rubber, L.beltX + s * 0.478, 0.06, BZ, { shadow: false })
    for (let i = 0; i < 10; i++) lbox(0.012, 0.025, 0.025, M.steel, L.beltX + s * 0.481, 0.66, L.beltZ0 + 0.2 + i * (BL - 0.4) / 9, { shadow: false })
  }
  const beltTex = new CanvasTexture(X.paintBelt())
  beltTex.colorSpace = SRGBColorSpace
  beltTex.wrapS = beltTex.wrapT = RepeatWrapping
  beltTex.repeat.set(1, BL / 0.55)
  const beltM = mat('#ffffff', 0.85, 0, { map: beltTex })
  beltM.userData.unique = true
  ladd(new PlaneGeometry(0.86, BL), beltM, L.beltX, L.beltY - 0.003, BZ, { rx: -Math.PI / 2, shadow: false }).receiveShadow = true
  const rollers = []
  for (const z of [L.beltZ0 + 0.02, L.beltZ1 - 0.02]) {
    const r = ladd(new CylinderGeometry(0.055, 0.055, 0.9, 16), M.steel, L.beltX, L.beltY - 0.055, z, { rz: Math.PI / 2 })
    rollers.push(r)
  }
  // --- Bag X-ray: tunnel housing ---
  const tun = new Group()
  tun.position.set(L.beltX, 0, L.tunnelZ)
  laneG.add(tun)
  const TL = 1.9
  lbox(1.34, 0.64, TL, machine, 0, 1.72, 0, { parent: tun, r: 0.05 })
  for (const s of [-1, 1]) lbox(0.29, 0.62, TL, machine, s * 0.525, 1.1, 0, { parent: tun, r: 0.02 })
  lbox(1.34, 0.12, TL + 0.02, machineDark, 0, 0.73, 0, { parent: tun })
  // Dark tunnel lining.
  lbox(0.74, 0.02, TL - 0.02, charcoal, 0, 1.39, 0, { parent: tun, shadow: false })
  for (const s of [-1, 1]) lbox(0.02, 0.58, TL - 0.02, charcoal, s * 0.37, 1.1, 0, { parent: tun, shadow: false })
  // Bevel frames round both mouths + LED strip along the top edge.
  for (const f of [-1, 1]) {
    lbox(1.4, 0.08, 0.06, M.steel, 0, 2.02, f * (TL / 2 + 0.01), { parent: tun })
    lbox(0.86, 0.05, 0.05, M.steelDark, 0, 1.42, f * (TL / 2 + 0.02), { parent: tun })
    for (const s of [-1, 1]) lbox(0.05, 0.62, 0.05, M.steelDark, s * 0.4, 1.1, f * (TL / 2 + 0.02), { parent: tun })
    lbox(1.1, 0.03, 0.03, blueLed, 0, 1.95, f * (TL / 2 + 0.035), { parent: tun, shadow: false })
  }
  lbox(0.03, 0.03, TL - 0.1, blueLed, 0.68, 1.95, 0, { parent: tun, shadow: false })
  lbox(0.03, 0.03, TL - 0.1, blueLed, -0.68, 1.95, 0, { parent: tun, shadow: false })
  // Vents and the radiation label on the operator side (-x).
  for (let i = 0; i < 8; i++) lbox(0.012, 0.025, 0.5, charcoal, -0.671, 1.0 + i * 0.05, 0.45, { parent: tun, shadow: false })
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
  ladd(new PlaneGeometry(0.4, 0.2), decal(new MeshStandardMaterial({ map: canvasTex(radC), roughness: 0.5 })), -0.673, 1.75, -0.4, { parent: tun, ry: -Math.PI / 2, shadow: false })
  lsolid(0.68, 0.7, TL / 2, L.beltX, 1.4, L.tunnelZ)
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
      laneG.add(piv)
      const s = new Mesh(new PlaneGeometry(0.088, 0.56), curtainM)
      s.position.y = -0.28
      piv.add(s)
      strips.push({ piv, sway: 0, vel: 0 })
    }
    curtains.push({ z: L.tunnelZ + f * (TL / 2 - 0.04), strips })
  }
  // Pick-up table at the exit end.
  lbox(0.95, 0.06, 0.7, M.steel, L.beltX, L.beltY - 0.02, L.beltZ0 - 0.35, { r: 0.01 })
  for (const s of [-1, 1]) lbox(0.05, L.beltY - 0.05, 0.05, M.steelDark, L.beltX + s * 0.42, (L.beltY - 0.05) / 2, L.beltZ0 - 0.62)
  lsolid(0.48, 0.42, 0.36, L.beltX, 0.42, L.beltZ0 - 0.35)

  // --- Operator console (faces -x, the operator stands on the left of the belt) ---
  const con = new Group()
  con.position.set(L.consoleX, 0, L.tunnelZ)
  con.rotation.y = -Math.PI / 2
  laneG.add(con)
  const C = { parent: con }
  lbox(1.7, 0.86, 0.72, machine, 0, 0.43, 0, { ...C, r: 0.04 })
  lbox(1.72, 0.06, 0.8, machineDark, 0, 0.89, 0.04, { ...C, r: 0.02 })
  for (const x of [-0.42, 0.42]) {
    lbox(0.8, 0.62, 0.012, machineDark, x, 0.42, 0.366, { ...C, shadow: false })
    lbox(0.03, 0.12, 0.03, M.steel, x + (x < 0 ? 0.32 : -0.32), 0.48, 0.38, { ...C, shadow: false })
  }
  lbox(1.2, 0.03, 0.02, blueLed, 0, 0.8, 0.372, { ...C, shadow: false })
  for (let i = 0; i < 9; i++) lbox(0.12, 0.012, 0.012, charcoal, 0.68, 0.22 + i * 0.03, 0.367, { ...C, shadow: false })
  // Monitor housing with the blue top light.
  lbox(1.6, 1.0, 0.26, machine, 0, 1.5, -0.2, { ...C, r: 0.05 })
  lbox(1.44, 0.84, 0.02, M.black, 0, 1.5, -0.065, { ...C, shadow: false })
  lbox(1.3, 0.035, 0.04, blueLed, 0, 2.02, -0.15, { ...C, shadow: false })
  const xrayC = P.canvas(640, 384)
  X.paintXrayScreen(xrayC, { airport })
  const xrayTex = canvasTex(xrayC)
  const xrayScreen = decal(new MeshBasicMaterial({ map: xrayTex, toneMapped: false }))
  xrayScreen.color.setScalar(1.15)
  ladd(new PlaneGeometry(1.36, 0.78), xrayScreen, 0, 1.5, -0.052, { ...C, shadow: false })
  // Keyboard.
  lbox(0.5, 0.025, 0.17, M.plastic, 0.12, 0.935, 0.12, C)
  for (let r = 0; r < 4; r++) for (let k = 0; k < 11; k++) lbox(0.034, 0.012, 0.03, M.white, -0.09 + k * 0.042, 0.952, 0.06 + r * 0.04, { ...C, shadow: false })
  lsolid(0.4, 0.5, 0.85, L.consoleX, 0.5, L.tunnelZ)
  // Buttons: deny (red), pass (green), start conveyor (yellow).
  const buttons = {}
  const hitMat = new MeshBasicMaterial({ visible: false })
  const button = (id, color, parent, x, y, z, w = 0.17, d = 0.12) => {
    lbox(w + 0.05, 0.035, d + 0.05, M.black, x, y, z, { parent })
    const capM = mat(color, 0.35, 0.05, { emissive: color, emissiveIntensity: 0.25 })
    capM.userData.unique = true
    const cap = lbox(w, 0.045, d, capM, x, y + 0.035, z, { parent, r: 0.012 })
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
  laneG.add(arch)
  const A = { parent: arch }
  const AW = 0.66
  const glowMats = []
  for (const s of [-1, 1]) {
    lbox(0.24, 2.32, 0.5, charcoal, s * AW, 1.2, 0, { ...A, r: 0.03 })
    // Flared feet.
    const foot = ladd(new CylinderGeometry(0.2, 0.32, 0.42, 4, 1), charcoal2, s * AW, 0.21, 0, { ...A, ry: Math.PI / 4 })
    foot.scale.set(1, 1, 1.45)
    lbox(0.02, 2.1, 0.48, charcoal2, s * (AW + 0.125), 1.2, 0, { ...A, shadow: false })
    // Inner glow panel (brightens during a scan).
    const g = neon('#5fd7ff', 1.2)
    g.userData.unique = true
    glowMats.push(g)
    lbox(0.015, 1.7, 0.26, g, s * (AW - 0.125), 1.28, 0, { ...A, shadow: false })
    // White LED segments near the top of each pillar (both faces).
    for (const f of [-1, 1]) for (let i = 0; i < 3; i++) lbox(0.05, 0.08, 0.012, neon('#f4f8ff', 2), s * AW, 2.12 - i * 0.12, f * 0.255, { ...A, shadow: false })
  }
  lbox(AW * 2 + 0.34, 0.34, 0.58, charcoal, 0, 2.48, 0, { ...A, r: 0.04 })
  lbox(AW * 2 + 0.2, 0.06, 0.46, charcoal2, 0, 2.3, 0, { ...A, shadow: false })
  for (const f of [-1, 1]) {
    lbox(0.6, 0.14, 0.02, charcoal2, 0, 2.5, f * 0.295, { ...A, shadow: false })
    for (let i = 0; i < 5; i++) lbox(0.07, 0.1, 0.012, M.black, -0.24 + i * 0.12, 2.5, f * 0.305, { ...A, shadow: false })
  }
  for (const s of [-1, 1]) lsolid(0.15, 1.2, 0.3, L.laneX + s * AW, 1.2, L.archZ)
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
  const floorGlow = ladd(new PlaneGeometry(AW * 2 - 0.2, 0.08), floorGlowM, 0, 0.012, 0, { ...A, rx: -Math.PI / 2, shadow: false })
  floorGlow.userData.dynamic = true

  // --- "Scan Passenger" pedestal ---
  const ped = new Group()
  ped.position.set(L.pedestal.x, 0, L.pedestal.z)
  ped.rotation.y = -Math.PI / 2
  laneG.add(ped)
  lbox(0.42, 0.05, 0.42, charcoal2, 0, 0.025, 0, { parent: ped })
  lbox(0.26, 1.0, 0.26, charcoal, 0, 0.53, 0, { parent: ped, r: 0.02 })
  for (const s of [-1, 1]) lbox(0.012, 0.9, 0.2, charcoal2, s * 0.136, 0.5, 0, { parent: ped, shadow: false })
  const head = new Group()
  head.position.set(0, 1.06, 0)
  head.rotation.x = 0.42
  ped.add(head)
  lbox(0.36, 0.06, 0.32, charcoal2, 0, 0, 0, { parent: head, r: 0.015 })
  const padM = mat('#facc15', 0.4, 0.05, { emissive: '#facc15', emissiveIntensity: 0.3 })
  padM.userData.unique = true
  const pad = lbox(0.27, 0.03, 0.23, padM, 0, 0.04, 0, { parent: head, r: 0.008 })
  head.userData.dynamic = true
  void pad
  const pedHit = new Mesh(new BoxGeometry(0.5, 1.3, 0.5), hitMat)
  pedHit.position.set(0, 0.7, 0)
  pedHit.userData.dynamic = true
  ped.add(pedHit)
  lsolid(0.2, 0.55, 0.2, L.pedestal.x, 0.55, L.pedestal.z)

  // --- Scanner kiosk (tall portrait screen + Pass / Deny) ---
  const kio = new Group()
  kio.position.set(L.kiosk.x, 0, L.kiosk.z)
  kio.rotation.y = -Math.PI / 2
  laneG.add(kio)
  const K = { parent: kio }
  lbox(1.2, 0.86, 0.72, machine, 0, 0.43, 0, { ...K, r: 0.04 })
  lbox(0.012, 0.7, 0.012, charcoal, 0, 0.42, 0.366, { ...K, shadow: false })
  for (const x of [-0.3, 0.3]) {
    lbox(0.54, 0.7, 0.012, machineDark, x, 0.42, 0.364, { ...K, shadow: false })
    lbox(0.03, 0.22, 0.03, M.black, x + (x < 0 ? 0.18 : -0.18), 0.45, 0.385, K)
  }
  lbox(1.24, 0.08, 0.6, machineDark, 0, 0.9, 0.1, { ...K, r: 0.02 })
  lbox(1.1, 1.62, 0.24, machine, 0, 1.78, -0.15, { ...K, r: 0.05 })
  for (const s of [-1, 1]) lbox(0.05, 1.4, 0.03, M.steelDark, s * 0.5, 1.75, -0.02, { ...K, shadow: false })
  lbox(0.94, 1.36, 0.02, M.black, 0, 1.76, -0.025, { ...K, shadow: false })
  lbox(0.5, 0.06, 0.03, M.black, 0, 2.54, -0.02, { ...K, shadow: false })
  lbox(0.3, 0.02, 0.02, blueLed, 0, 2.5, -0.005, { ...K, shadow: false })
  for (let i = 0; i < 5; i++) lbox(0.06, 0.025, 0.01, neon('#f4f8ff', 2), -0.2 + i * 0.075, 1.04, -0.012, { ...K, shadow: false })
  const kioskC = P.canvas(360, 520)
  X.paintKiosk(kioskC, { airport })
  const kioskTex = canvasTex(kioskC)
  const kioskScreen = decal(new MeshBasicMaterial({ map: kioskTex, toneMapped: false }))
  kioskScreen.color.setScalar(1.15)
  ladd(new PlaneGeometry(0.88, 1.27), kioskScreen, 0, 1.76, -0.013, { ...K, shadow: false })
  button('kdeny', '#e11d2e', kio, -0.27, 0.94, 0.2, 0.26, 0.17)
  button('kpass', '#22c55e', kio, 0.27, 0.94, 0.2, 0.26, 0.17)
  lsolid(0.45, 0.5, 0.62, L.kiosk.x, 0.5, L.kiosk.z)
  lsolid(0.14, 1.3, 0.56, L.kiosk.x + 0.15, 1.3, L.kiosk.z)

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
  // Straight queue funnel from the corridor door to the loading end of the belt, then a fenced lane
  // past the arch and on to the waiting area. Everything the operator uses is on the OTHER side.
  line([[-8.2, 17.3], [-6.7, 17.3], [-5.2, 17.3], [-3.7, 17.3], [-2.2, 17.3], [-0.7, 17.3], [0.8, 17.3], [2.3, 17.3], [3.8, 17.3], [5.3, 17.3], [6.8, 17.3], [8.1, 17.3]])
  line([[-8.2, 14.9], [-6.7, 14.9], [-5.2, 14.9], [-4.4, 14.9]])
  line([[5.2, 14.9], [6.7, 14.9], [8.1, 14.9]])
  // Floor marking round the staff door's swing: hatched border + "STAFF ONLY" lettering.
  {
    const hc = P.canvas(512, 288)
    const g = hc.getContext('2d')
    g.fillStyle = 'rgba(0,0,0,0)'
    g.clearRect(0, 0, 512, 288)
    g.strokeStyle = '#f2c21b'
    g.lineWidth = 14
    g.strokeRect(7, 7, 498, 274)
    g.strokeStyle = '#17181c'
    g.lineWidth = 14
    g.setLineDash([26, 26])
    g.strokeRect(7, 7, 498, 274)
    g.setLineDash([])
    g.fillStyle = '#f2c21b'
    g.font = '700 54px Fredoka, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('STAFF ONLY', 256, 118)
    g.font = '700 34px Fredoka, sans-serif'
    g.fillText('KEEP CLEAR', 256, 180)
    const hm = decal(new MeshStandardMaterial({ map: canvasTex(hc), transparent: true, roughness: 0.7 }), 2)
    add(new PlaneGeometry(DOOR_HW * 2 + 0.4, 1.28), hm, DOOR_X, 0.007, Z0 + 0.8, { rx: -Math.PI / 2, shadow: false }).renderOrder = 1
  }

  // --- Wall decor ---
  const poster = (c, w, h, x, y, z, ry) => {
    const g = new Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    root.add(g)
    box(w + 0.08, h + 0.08, 0.04, M.black, 0, 0, 0.0, { parent: g })
    add(new PlaneGeometry(w, h), decal(new MeshStandardMaterial({ map: canvasTex(c), roughness: 0.55 })), 0, 0, 0.022, { parent: g, shadow: false })
  }
  poster(X.paintContraband(), 2.1, 1.31, R.minX + 0.03, 2.55, 12.4, Math.PI / 2)
  poster(X.paintCctv(), 0.62, 0.82, R.minX + 0.03, 2.2, 19.2, Math.PI / 2)
  poster(X.paintLostFound(), 0.78, 0.99, R.minX + 0.03, 2.2, 10.4, Math.PI / 2)
  poster(X.paintXraySafety(), 0.8, 1.12, R.maxX - 0.03, 2.2, 13.4, -Math.PI / 2)
  poster(P.paintPoster('SCREENING\nPROCEDURE', '1 Bag on the belt.\n2 X-ray. Pass/Deny.\n3 Walk through.\n4 Scan. Pass/Deny.', 'eye'), 0.8, 1.06, R.maxX - 0.03, 2.2, 12.2, -Math.PI / 2)
  poster(X.paintRestricted(), 0.62, 0.78, -1.4, 2.0, Z0 + 0.03, 0)
  poster(X.paintCctv(), 0.5, 0.66, 3.8, 2.1, Z0 + 0.03, 0)
  // "Staff" sign over the door on the hall side.
  add(new PlaneGeometry(0.9, 0.24), decal(new MeshStandardMaterial({ map: canvasTex(P.paintSign('STAFF', { w: 512, h: 128, bg: '#1d4ed8', px: 72 })), roughness: 0.5 })), 0.6, 2.62, Z0 + 0.012, { shadow: false })
  // Cork board.
  {
    const g = new Group()
    g.position.set(R.maxX - 0.03, 1.9, 19.4)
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
    g.position.set(R.minX + 0.4, 0, 9.0)
    g.rotation.y = Math.PI / 2
    root.add(g)
    const SW = 2.2
    for (const sx of [-SW / 2, SW / 2]) for (const sz of [-0.25, 0.25]) box(0.05, 2.0, 0.05, M.white, sx, 1.0, sz, { parent: g })
    for (const y of [0.15, 0.85, 1.55]) {
      box(SW, 0.04, 0.56, M.white, 0, y, 0, { parent: g })
      box(SW - 0.01, 0.05, 0.02, M.steel, 0, y - 0.01, 0.29, { parent: g })
    }
    for (const [x, y, s] of [[-0.6, 0.17, 0.42], [0.5, 0.17, 0.36], [-0.4, 0.87, 0.38], [0.55, 1.57, 0.4], [-0.55, 1.57, 0.3]]) box(s * 1.25, s, s, M.cardboard, x, y + s / 2, 0, { parent: g })
    solid(0.3, 1.0, SW / 2, R.minX + 0.4, 1.0, 9.0)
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

  // --- Extra detail around the screening lane ---
  {
    const grey = mat('#7b8394', 0.5, 0.2)
    const wood = mat('#6b4a2a', 0.7)
    // Tray cart at the start of the belt (operator side) with a stack of grey bins.
    const cart = new Group()
    cart.position.set(-5.2, 0, 18.6)
    root.add(cart)
    box(0.62, 0.05, 0.92, M.steel, 0, 0.78, 0, { parent: cart })
    for (const [x, z] of [[-0.28, -0.42], [0.28, -0.42], [-0.28, 0.42], [0.28, 0.42]]) box(0.03, 0.76, 0.03, M.steelDark, x, 0.38, z, { parent: cart })
    box(0.58, 0.04, 0.88, M.steelDark, 0, 0.2, 0, { parent: cart })
    for (let i = 0; i < 6; i++) {
      box(0.5, 0.03, 0.36, grey, 0, 0.83 + i * 0.045, 0, { parent: cart, r: 0.008 })
      box(0.52, 0.02, 0.38, grey, 0, 0.86 + i * 0.045, 0, { parent: cart })
    }
    solid(0.48, 0.5, 0.32, -5.2, 0.5, 18.6)
    // Shoe bench along the queue lane.
    const bench = new Group()
    bench.position.set(-7.4, 0, 18.7)
    bench.rotation.y = Math.PI / 2
    root.add(bench)
    for (let i = 0; i < 4; i++) box(0.12, 0.04, 1.8, wood, -0.15 + i * 0.1, 0.46, 0, { parent: bench })
    for (const z of [-0.7, 0.7]) box(0.5, 0.05, 0.05, M.steelDark, 0, 0.42, z, { parent: bench })
    for (const z of [-0.7, 0.7]) for (const x of [-0.2, 0.2]) box(0.04, 0.42, 0.04, M.steelDark, x, 0.21, z, { parent: bench })
    solid(0.95, 0.25, 0.28, -7.4, 0.25, 18.7)
    // Rubber mats under the arch and at the belt start (decals, a few mm above the carpet).
    const matM = decal(mat('#16181e', 0.95), 2)
    const m1 = ladd(new PlaneGeometry(1.9, 1.4), matM, L.laneX, 0.006, L.archZ, { rx: -Math.PI / 2, shadow: false })
    m1.renderOrder = 1
    const m2 = ladd(new PlaneGeometry(1.5, 0.8), matM, L.laneX, 0.006, 16.9, { rx: -Math.PI / 2, shadow: false })
    m2.renderOrder = 1
    // "Remove laptops and liquids" A-frame at the queue entrance.
    const sign = new Group()
    sign.position.set(-8.3, 0, 18.3)
    sign.rotation.y = 0.5
    root.add(sign)
    const sc = P.canvas(256, 384)
    {
      const g = sc.getContext('2d')
      g.fillStyle = '#13235e'
      g.fillRect(0, 0, 256, 384)
      g.fillStyle = '#f2c21b'
      g.fillRect(0, 0, 256, 64)
      g.fillStyle = '#13235e'
      g.font = '700 34px Fredoka, sans-serif'
      g.textAlign = 'center'
      g.fillText('SECURITY', 128, 46)
      g.fillStyle = '#fff'
      g.font = '700 28px Fredoka, sans-serif'
      ;['Remove laptops', 'and liquids.', 'Empty pockets.', 'Shoes off if', 'asked.'].forEach((t, i) => g.fillText(t, 128, 118 + i * 44))
    }
    const signM = decal(new MeshStandardMaterial({ map: canvasTex(sc), roughness: 0.5 }), 2)
    for (const f of [-1, 1]) {
      const pl = box(0.5, 0.78, 0.03, M.black, 0, 0.45, f * 0.14, { parent: sign })
      pl.rotation.x = f * 0.18
      const face = add(new PlaneGeometry(0.46, 0.74), signM, 0, 0.45, f * (0.14 + 0.025), { parent: sign, ry: f > 0 ? 0 : Math.PI, shadow: false })
      face.rotation.x = f * 0.18
    }
    // Bins, a wall clock on the far wall, a fire-alarm pull station.
    for (const [x, z] of [[5.6, 18.6], [-2.4, 19.9]]) {
      box(0.4, 0.8, 0.4, mat('#3a3f4c', 0.5), x, 0.4, z, { r: 0.04 })
      box(0.42, 0.04, 0.42, M.steel, x, 0.82, z)
    }
    const clk = new Group()
    clk.position.set(3.5, 3.0, Z1 - 0.06)
    clk.rotation.y = Math.PI
    root.add(clk)
    add(new CylinderGeometry(0.34, 0.34, 0.06, 28), M.black, 0, 0, 0.0, { parent: clk, rx: Math.PI / 2 })
    add(new PlaneGeometry(0.6, 0.6), decal(new MeshStandardMaterial({ map: canvasTex(P.paintClockFace(256)), roughness: 0.3 })), 0, 0, 0.04, { parent: clk, shadow: false })
    box(0.12, 0.16, 0.05, mat('#c0262f', 0.5), R.maxX - 0.03, 1.35, 8.2, { shadow: false })
    box(0.08, 0.08, 0.02, M.white, R.maxX - 0.06, 1.4, 8.2, { shadow: false })
  }

  return {
    laneG,
    Z0,
    Z1,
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
  const lining = new MeshStandardMaterial({ color: '#2a2e3d', roughness: 0.95 })
  const m = (parent, geo, mt, x, y, z) => {
    const o = new Mesh(geo, mt)
    o.position.set(x, y, z)
    o.castShadow = true
    parent.add(o)
    return o
  }
  // Base tray: floor, four walls and a quilted lining.
  m(g, rbox(0.52, 0.03, 0.2, 0.012), shell, 0, 0.015, 0)
  for (const z of [-0.09, 0.09]) m(g, rbox(0.52, 0.18, 0.02, 0.008), shell, 0, 0.09, z)
  for (const x of [-0.25, 0.25]) m(g, new BoxGeometry(0.02, 0.18, 0.16), shell, x, 0.09, 0)
  m(g, new BoxGeometry(0.46, 0.01, 0.16), lining, 0, 0.035, 0)
  // Trim ring round the opening (a frame, not a lid).
  for (const z of [-0.1, 0.1]) m(g, new BoxGeometry(0.54, 0.02, 0.012), trim, 0, 0.18, z)
  for (const x of [-0.265, 0.265]) m(g, new BoxGeometry(0.012, 0.02, 0.19), trim, x, 0.18, 0)
  for (const x of [-0.24, 0.24]) m(g, rbox(0.06, 0.06, 0.21, 0.02), trim, x, 0.03, 0)
  const tray = new Group()
  tray.position.y = 0.04
  g.add(tray)
  // Lid: a hollow shell hinged on the back edge, open = swung up and over backwards.
  const lid = new Group()
  lid.position.set(0, 0.18, -0.1)
  g.add(lid)
  m(lid, rbox(0.52, 0.02, 0.2, 0.012), shell, 0, 0.17, 0.1)
  for (const z of [0.01, 0.19]) m(lid, rbox(0.52, 0.18, 0.02, 0.008), shell, 0, 0.09, z)
  for (const x of [-0.25, 0.25]) m(lid, new BoxGeometry(0.02, 0.18, 0.16), shell, x, 0.09, 0.1)
  m(lid, new BoxGeometry(0.46, 0.008, 0.16), lining, 0, 0.157, 0.1)
  for (const x of [-0.24, 0.24]) m(lid, rbox(0.06, 0.06, 0.21, 0.02), trim, x, 0.15, 0.1)
  for (const x of [-0.12, 0.12]) m(lid, new BoxGeometry(0.04, 0.04, 0.03), metal, x, 0.07, 0.2)
  m(lid, new TorusGeometry(0.07, 0.014, 6, 14, Math.PI), trim, 0, 0.18, 0.1)
  g.userData.lid = lid
  g.userData.tray = tray
  g.userData.setOpen = (u) => {
    lid.rotation.x = -u * 1.95
  }
  return g
}

// --- Bag contents as real 3D objects (built on demand when a bag is searched) -----------------
const ITEM_INFO = {
  cloth: ['Clothes', 'Folded clothes. Nothing suspicious.'],
  laptop: ['Laptop', 'A laptop. Looks ordinary.'],
  bottle: ['Bottle', 'A sealed water bottle. Fine.'],
  shoes: ['Shoes', 'A pair of shoes. Nothing hidden.'],
  charger: ['Charger', 'A phone charger and cable.'],
  book: ['Book', 'A paperback. Nothing inside it.'],
  phone: ['Phone', 'A phone. Normal.'],
  keys: ['Keys', 'A set of house keys.'],
  gun: ['Pistol', 'A PISTOL! That is prohibited.'],
  knife: ['Knife', 'A large KNIFE! Prohibited.'],
  idol: ['Carved idol', 'That idol has an EYE... and it is looking at you.'],
  teeth: ['Teeth', 'A string of human teeth?! That is NOT normal.'],
}
export const itemName = (t) => ITEM_INFO[t]?.[0] ?? 'Item'
export const itemNote = (t) => ITEM_INFO[t]?.[1] ?? ''

function buildItem(def, seed) {
  const g = new Group()
  const std = (color, rough = 0.6, metal = 0, extra = {}) => new MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra })
  const add = (geo, mt, x = 0, y = 0, z = 0) => {
    const o = new Mesh(geo, mt)
    o.position.set(x, y, z)
    o.castShadow = true
    g.add(o)
    return o
  }
  const palette = ['#e45b5b', '#3f7fe4', '#e4c13f', '#4fb36a', '#a06be4', '#f08a3c']
  const c1 = palette[(seed + (def.x * 7) | 0) % palette.length]
  switch (def.t) {
    case 'cloth':
      add(rbox(0.11, 0.022, 0.075, 0.008), std(c1, 0.9), 0, 0.011, 0)
      add(rbox(0.1, 0.02, 0.07, 0.008), std(palette[(seed + 2) % palette.length], 0.9), 0, 0.032, 0.003)
      add(new BoxGeometry(0.113, 0.004, 0.02), std('#f4f4f6', 0.8), 0, 0.011, 0.0)
      break
    case 'laptop':
      add(rbox(0.12, 0.012, 0.085, 0.004), std('#8d95a6', 0.35, 0.8), 0, 0.006, 0)
      add(rbox(0.12, 0.01, 0.085, 0.004), std('#aab2c2', 0.3, 0.8), 0, 0.018, 0)
      add(new BoxGeometry(0.03, 0.002, 0.02), std('#e8ecf4', 0.4, 0.4), 0, 0.0245, 0)
      break
    case 'bottle': {
      const b = add(new CylinderGeometry(0.018, 0.018, 0.085, 14), std('#7ec8ff', 0.1, 0, { transparent: true, opacity: 0.75 }), 0, 0.02, 0)
      b.rotation.z = Math.PI / 2
      const cap = add(new CylinderGeometry(0.01, 0.01, 0.014, 10), std('#1d4ed8', 0.5), 0.047, 0.02, 0)
      cap.rotation.z = Math.PI / 2
      break
    }
    case 'shoes':
      for (const z of [-0.026, 0.026]) {
        add(rbox(0.1, 0.03, 0.04, 0.01), std('#e8e8ee', 0.7), 0, 0.015, z)
        add(rbox(0.05, 0.04, 0.036, 0.01), std('#2a2f3a', 0.7), -0.025, 0.025, z)
      }
      break
    case 'charger':
      add(rbox(0.035, 0.03, 0.035, 0.006), std('#f4f4f6', 0.4), -0.03, 0.015, 0)
      add(new TorusGeometry(0.03, 0.003, 6, 18), std('#f4f4f6', 0.5), 0.02, 0.004, 0).rotation.x = Math.PI / 2
      break
    case 'book':
      add(rbox(0.075, 0.025, 0.105, 0.004), std('#f2e7c9', 0.9), 0, 0.0125, 0)
      add(new BoxGeometry(0.078, 0.027, 0.012), std(c1, 0.8), 0, 0.0135, -0.047)
      break
    case 'phone':
      add(rbox(0.04, 0.008, 0.08, 0.006), std('#1b1d24', 0.3, 0.4), 0, 0.004, 0)
      add(new BoxGeometry(0.034, 0.0015, 0.07), std('#0b1d3a', 0.1, 0.6, { emissive: '#12306a', emissiveIntensity: 0.4 }), 0, 0.009, 0)
      break
    case 'keys':
      add(new TorusGeometry(0.014, 0.0025, 6, 14), std('#c9ced8', 0.3, 0.9), 0, 0.004, 0).rotation.x = Math.PI / 2
      for (let i = 0; i < 3; i++) add(new BoxGeometry(0.008, 0.002, 0.03), std('#d9b44a', 0.3, 0.9), 0.014 + i * 0.011, 0.004, 0.01 * (i - 1))
      break
    case 'gun': {
      const gm = std('#15171c', 0.35, 0.8)
      add(rbox(0.13, 0.026, 0.03, 0.006), gm, 0, 0.026, 0)
      add(rbox(0.032, 0.058, 0.028, 0.006), gm, -0.045, -0.002 + 0.02, 0).rotation.z = 0.2
      add(new CylinderGeometry(0.008, 0.008, 0.05, 10), gm, 0.07, 0.03, 0).rotation.z = Math.PI / 2
      add(new BoxGeometry(0.012, 0.012, 0.002), std('#c01f2f', 0.4), 0.0, 0.041, 0)
      break
    }
    case 'knife': {
      const blade = add(new BoxGeometry(0.1, 0.002, 0.022), std('#d8dde8', 0.15, 1), 0.04, 0.01, 0)
      blade.scale.x = 1
      add(rbox(0.06, 0.016, 0.02, 0.006), std('#1b1c20', 0.6), -0.05, 0.01, 0)
      add(new BoxGeometry(0.004, 0.02, 0.03), std('#c9ced8', 0.3, 0.9), -0.018, 0.01, 0)
      break
    }
    case 'idol': {
      const body = add(new SphereGeometry(0.04, 16, 12), std('#6b1b24', 0.4, 0.1, { emissive: '#4a0710', emissiveIntensity: 0.7 }), 0, 0.045, 0)
      body.scale.set(0.8, 1.25, 0.8)
      add(new SphereGeometry(0.017, 12, 8), std('#ffffff', 0.2, 0, { emissive: '#ffffff', emissiveIntensity: 0.4 }), 0, 0.06, 0.028)
      add(new SphereGeometry(0.008, 10, 8), std('#050505', 0.2), 0, 0.06, 0.042)
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const s = add(new ConeGeometry(0.006, 0.03, 6), std('#a02a38', 0.5), Math.cos(a) * 0.036, 0.045, Math.sin(a) * 0.03)
        s.rotation.z = -Math.cos(a) * 1.2
        s.rotation.x = Math.sin(a) * 1.2
      }
      break
    }
    case 'teeth':
      for (let i = 0; i < 8; i++) add(rbox(0.009, 0.016, 0.008, 0.002), std('#efe8d8', 0.4), -0.05 + i * 0.014, 0.01 + Math.sin(i) * 0.002, Math.sin(i * 1.7) * 0.006)
      add(new TorusGeometry(0.055, 0.0012, 4, 20, Math.PI), std('#cfd3dc', 0.4, 0.8), 0, 0.004, 0).rotation.x = Math.PI / 2
      break
  }
  return g
}

// Slots across the open bag: 2 rows x 4 columns.
const SLOT_X = [-0.18, -0.06, 0.06, 0.18]
const SLOT_Z = [-0.045, 0.045]
export function fillBag(bag, defs, seed) {
  const rand = mulberry32(seed)
  const order = defs.map((_, i) => i).sort(() => rand() - 0.5)
  const out = []
  defs.forEach((def, i) => {
    const slot = order[i] % 8
    const g = buildItem(def, seed + i)
    g.position.set(SLOT_X[slot % 4], 0, SLOT_Z[Math.floor(slot / 4)])
    g.rotation.y = (rand() - 0.5) * 0.8
    bag.userData.tray.add(g)
    out.push({ def, g, baseY: 0, rot: g.rotation.y, done: false, lift: 0, dir: 0, hold: 0 })
  })
  return out
}

// --- Flow --------------------------------------------------------------------------------
// Every approved passenger is ADOPTED here and keeps walking the real route: out of the
// check-in hall, down the passenger corridor, into the security hall (queue -> belt ->
// body scanner), through to the waiting area where they sit; when everyone is through
// the gate boards. Anomalies keep their tells all along the route (head tracking,
// glitches) and in the waiting area they stand and creep closer whenever you look away.
const BOARD_DELAY = 16
const WALK_BUSY = new Set(['corridor', 'queue', 'screen', 'guard', 'toLounge'])

export function createSecurity(hall, ctx) {
  const { root, O, sfx, hud, player, say, pay, scare, onCaught, onMistake, objective, release, emitters, airport, addLoop, isTutorial, checkinDone, terminal, lookDir, openEntrance } = ctx
  const L = SEC
  const tmp = new Vector3()
  const toWorld = (x, y, z) => new Vector3(O.x + x, O.y + y, O.z + z)
  const B = hall.buttons

  const all = new Set() // every passenger record on the route
  let line = [] // waiting for the belt, in order
  let cur = null
  let takeAt = 0
  let beltOn = 0
  let beltWant = 0
  let beltLoop = null
  let time = 0
  let paintAcc = 0
  let blink = 0
  let board = { state: 'idle', t: 0, nextAt: 0, say: 0 }
  // The X-ray conveyor can be switched on and off by hand at any time (belt + tube, bag or no bag);
  // the body-scanner arch scans whoever stands in it (player, remote players) with or without a
  // passenger being processed.
  let manualBelt = false
  let xrayAcc = 0
  let xrayRun = false
  const FLOW = new Set(['toTunnel', 'toInspect', 'toEnd'])
  const free = { state: 'idle', t: 0, who: null, label: '', kind: 'clean', wasOcc: false, clearAt: 0, occ: false }

  const { glints, ash, scanMotes, dust } = emitters
  const guard = createGuard(root, { O, sfx, hud, emitters, pay, say, addStress: ctx.addStress ?? (() => {}), onFined: ctx.onFined, fineScale: ctx.fineScale, isLive: (rec) => all.has(rec) })
  const laneG = hall.laneG
  const hp = (lx, lz) => H(lx, lz)

  let anchors = null
  const anchorsNow = () => {
    if (anchors) return anchors
    root.updateMatrixWorld(true)
    const at = (m, dy = 0.04) => m.getWorldPosition(new Vector3()).add(new Vector3(0, dy, 0))
    anchors = { start: at(B.start.hit), pass: at(B.pass.hit), deny: at(B.deny.hit), ped: at(hall.pedestal.hit, 0.45), kpass: at(B.kpass.hit), kdeny: at(B.kdeny.hit) }
    return anchors
  }

  function paintXray(mode, progress = 0) {
    X.paintXrayScreen(hall.xray.canvas, { airport, mode, progress, items: cur?.items, kind: cur?.bagKind ?? 'clean', blink: blink > 0.5 })
    hall.xray.tex.needsUpdate = true
  }
  function paintKiosk(mode, progress = 0) {
    const fr = !cur && free.state !== 'idle'
    X.paintKiosk(hall.kiosk.canvas, { airport, mode, progress, body: fr ? free.kind : cur?.bodyKind ?? 'clean', t: time, label: fr || free.state === 'scan' ? free.label : '' })
    hall.kiosk.tex.needsUpdate = true
  }
  function setStep(n, text) {
    if (!cur) return
    cur.step = n
    objective('Go to the X-Ray station', text, n)
  }

  // --- Adoption: the walk from the counter to the security queue ---
  const spot = (i) => ({ x: -4.3 - Math.min(i, 4) * 0.95, z: L.entryZ })
  function pathToSecurity(node, i) {
    const pts = []
    if (node.x > -9.2 && node.z < -7.4) pts.push({ x: node.x, z: L.hallOpenZ }, { x: -8.2, z: L.hallOpenZ })
    pts.push({ x: L.corrX, z: L.hallOpenZ }, { x: L.corrX, z: L.entryZ }, { x: -8.5, z: L.entryZ }, spot(i))
    return pts
  }
  function goSpot(rec) {
    const i = line.indexOf(rec)
    if (i < 0) return
    walkTo(rec.node, [spot(i)], () => {
      rec.queued = true
      rec.stage = 'queue'
      rec.node.faceYaw = Math.PI / 2
    })
  }
  // kind: clean | contraband | item (what a normal passenger carries); anomalies are always anomalies.
  function adopt(node, kind = 'clean') {
    const data = node.data
    node.sec = true
    const bag = buildBag(data.seed)
    bag.position.set(0.38, 0.42, 0.06)
    bag.rotation.set(0, Math.PI / 2, 0)
    node.g.add(bag)
    const anomaly = !!data.anomaly
    // A smuggler's bag is always dirty; the body scan shows what the case table says (anomalies.js).
    const bagKind = anomaly ? 'anomaly' : data.smuggler || kind === 'contraband' ? 'contraband' : 'clean'
    const scanBody = data.tests?.body
    const rec = {
      node,
      data,
      bag,
      step: 1,
      stage: 'corridor',
      queued: false,
      mode: anomaly ? 'watch' : 'sit',
      bagKind,
      bodyKind: anomaly ? (scanBody ?? 'anomaly') : scanBody === 'prosthetic' ? 'prosthetic' : kind === 'item' ? 'item' : 'clean',
      items: X.makeBagContents(data.seed + 7, bagKind),
      bagZ: 0,
      bagOnBelt: false,
      arrived: false,
      scanT: 0,
      bodyT: 0,
    }
    node.rec = rec
    all.add(rec)
    line.push(rec)
    if (board.state !== 'idle') {
      board = { state: 'idle', t: 0, nextAt: 0, say: 0 }
      terminal.setGate('closed')
    }
    walkTo(node, pathToSecurity(node, line.length - 1), () => {
      rec.stage = 'queue'
      rec.queued = true
      node.faceYaw = Math.PI / 2
      goSpot(rec)
    })
  }

  function takeNext() {
    if (cur || !line.length || time < takeAt) return
    const rec = line[0]
    if (!rec.queued || rec.node.path.length) return
    line.shift()
    line.forEach((r) => r.queued && goSpot(r))
    cur = rec
    rec.stage = 'screen'
    setStep(1, 'Follow your passenger to the security belt.')
    paintXray('idle')
    paintKiosk('idle')
    walkTo(rec.node, [hp(L.laneX, 16.9)], () => {
      rec.node.faceYaw = Math.PI // facing the belt (north)
      setTimeout(() => placeBag(rec), 500)
    })
  }

  const LINES = ["Hope I didn't miss boarding.", 'Do I need to take my shoes off?', 'Careful, there are souvenirs in there.', "Think I'm in the right place.", 'Is this going to take long?']
  const pickLine = (seed) => LINES[Math.abs(seed) % LINES.length]

  function placeBag(c) {
    if (cur !== c || c.bagOnBelt) return
    root.updateMatrixWorld(true)
    c.bag.getWorldPosition(tmp)
    c.node.g.remove(c.bag)
    laneG.add(c.bag)
    laneG.worldToLocal(tmp)
    c.bag.position.copy(tmp)
    c.bag.rotation.set(0, 0, 0)
    c.lift = { from: c.bag.position.clone(), to: new Vector3(L.beltX, L.beltY, 16.9), t: 0 }
    c.bagOnBelt = true
    c.bagZ = 16.9
    setTimeout(() => {
      if (cur === c) say(c.node, pickLine(c.data.seed), 3)
    }, 700)
  }

  // --- Targets for the shift's crosshair picker ---
  const archBusy = () => !!cur && !!cur.bs // the passenger's own body scan (runs alongside the bag X-ray)
  function targets() {
    const out = []
    const a = anchorsNow()
    const t = (id, mesh, anchor, prompt) => out.push({ id: `sec:${id}`, mesh, anchor, prompt })
    // Machines work on their own: the conveyor toggles any time the belt is not carrying a bag
    // through the check, the arch scans whoever stands in it.
    if (cur && cur.step === 2 && cur.stage === 'ready') t('start', B.start.hit, a.start, 'Start Conveyor')
    else if (!(cur && FLOW.has(cur.stage))) t('start', B.start.hit, a.start, manualBelt ? 'Stop Conveyor' : 'Start Conveyor')
    if (!archBusy() && free.state !== 'scan') t('ped', hall.pedestal.hit, a.ped, 'Scan Person')
    if (!cur) return out
    if (cur.insp?.phase === 'ready' && !cur.insp.found) {
      cur.insp.items.forEach((it, i) => {
        if (!it.done) t(`item${i}`, it.hit, it.anchor, `Inspect ${itemName(it.def.t)}`)
      })
    }
    if (cur.stage === 'xrayDone') {
      t('pass', B.pass.hit, a.pass, 'Approve')
      t('deny', B.deny.hit, a.deny, 'Deny')
    }
    if (cur.bs === 'done' && !cur.insp) {
      t('kpass', B.kpass.hit, a.kpass, 'Approve')
      t('kdeny', B.kdeny.hit, a.kdeny, 'Deny')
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

  function startFlow(c) {
    manualBelt = false
    sfx.beltStart()
    beltWant = 0.55
    c.stage = 'toTunnel'
    c.par = true // the passenger walks into the body scanner while the bag is X-rayed
    setStep(3, 'Both scans are running at once...')
    toArch(c)
  }

  function interact(id) {
    if (id === 'sec:start') {
      press('start')
      if (cur && cur.step === 2 && cur.stage === 'ready') return startFlow(cur)
      if (cur && FLOW.has(cur.stage)) return
      manualBelt = !manualBelt
      if (manualBelt) {
        sfx.beltStart()
        sfx.powerUp()
      } else {
        sfx.beltStop()
        sfx.powerDown()
      }
      hud.toast(manualBelt ? 'X-ray conveyor ON' : 'X-ray conveyor OFF', manualBelt ? 'good' : '')
      return
    }
    if (id === 'sec:ped') {
      hall.pedestal.press = 1
      sfx.buttonPress()
      triggerFreeScan(true)
      return
    }
    if (!cur) return
    const c = cur
    switch (id) {
      case 'sec:pass':
        press('pass')
        bagDecision(true)
        break
      case 'sec:deny':
        press('deny')
        bagDecision(false)
        break
      case 'sec:kpass':
        press('kpass')
        bodyDecision(true)
        break
      case 'sec:kdeny':
        press('kdeny')
        bodyDecision(false)
        break
      default:
        if (id.startsWith('sec:item')) inspectItem(c, Number(id.slice(8)))
    }
  }

  function toArch(c) {
    walkTo(c.node, [hp(L.laneX, 13.6), hp(L.laneX, L.archZ)], () => {
      c.node.faceYaw = Math.PI / 2 // facing the way on (east)
      c.arrived = true // update() starts their body scan
    })
  }

  // Bag and person are done separately; they leave together once both are approved.
  function tryFinish(c) {
    if (cur === c && c.stage === 'bagEnd' && c.bs === 'ok') finish(c)
  }
  function decideText(c) {
    const tut = isTutorial()
    const bagOk = c.bagKind === 'clean'
    const bodyOk = c.bodyKind === 'clean'
    if (c.stage === 'xrayDone' && c.bs === 'done') return [4, tut ? (bagOk && bodyOk ? 'Both scans look clean. Approve the bag and the body scan.' : 'Something is wrong. Deny what looks wrong.') : 'Both scans are done. Approve or Deny the bag and the body scan.']
    if (c.stage === 'xrayDone') return [4, bagOk ? (tut ? 'Their bag looks clean. Press Approve.' : 'Check the X-ray image. Approve or Deny?') : tut ? 'Something is wrong in that bag. Press Deny.' : 'Check the X-ray image. Approve or Deny?']
    return [6, bodyOk ? (tut ? 'Their scan looks clean. Press Approve.' : 'Check the body scan. Approve or Deny?') : tut ? 'That is NOT a normal skeleton. Press Deny.' : 'Check the body scan. Approve or Deny?']
  }

  function bagDecision(passIt) {
    const c = cur
    if (!passIt) return startInspection(c)
    if (c.bagKind === 'contraband') {
      sfx.deny()
      onMistake('Contraband got through', 0.8)
    } else sfx.approve()
    beltWant = 0.55
    c.stage = 'toEnd'
    if (c.bs === 'done') setStep(6, decideText(c)[1])
  }

  // --- Manual bag search: a declined bag rides to the end of the belt, opens, and you check every item ---
  const hitBox = new MeshBasicMaterial({ visible: false })
  function startInspection(c) {
    beltWant = 0.55
    c.stage = 'toInspect'
    objective('Go to the X-Ray station', 'Bag declined. It rides to the end of the belt: walk over and search it.', 4, 'Search')
  }

  function beginSearch(c) {
    c.stage = 'inspect'
    c.insp = { phase: 'move', t: 0, items: [], found: null, resolveAt: 0, cleanAt: 0, closing: false }
    sfx.pickup()
  }

  function inspectItem(c, i) {
    const I = c.insp
    const it = I?.items[i]
    if (!it || it.done || I.phase !== 'ready' || I.found) return
    it.done = true
    it.dir = 1
    sfx.pickup()
    const flagged = !!it.def.hot
    hud.toast(itemNote(it.def.t), flagged ? 'bad' : '')
    const n = I.items.filter((x) => x.done).length
    if (flagged) {
      I.found = it
      I.resolveAt = time + 1.7
      if (c.bagKind === 'anomaly') sfx.glitch?.(0.8)
      else sfx.deny()
      hud.flash(c.bagKind === 'anomaly' ? 'red' : 'white')
      objective('Go to the X-Ray station', itemNote(it.def.t), 4, 'Found it!')
    } else if (n === I.items.length) {
      I.cleanAt = time + 1.3
      objective('Go to the X-Ray station', 'That was everything. The bag is clean...', 4, 'Search')
    } else objective('Go to the X-Ray station', `Search the bag: inspect every item (${n}/${I.items.length}).`, 4, 'Search')
  }

  function closeBag(c, after) {
    const I = c.insp
    I.phase = 'close'
    I.t = 0
    I.after = after
    for (const it of I.items) it.dir = -1
    sfx.bagClose()
  }

  function updateInspection(c, dt) {
    const I = c.insp
    I.t += dt
    const bag = c.bag
    const ease = (x) => x * x * (3 - 2 * x)
    // Items hop up for a closer look, then settle back.
    for (const it of I.items) {
      if (it.dir > 0) {
        it.lift = Math.min(1, it.lift + dt / 0.4)
        if (it.lift >= 1 && !I.found) {
          it.hold += dt
          if (it.hold > 1.2) it.dir = -1
        }
      } else if (it.dir < 0) {
        it.lift = Math.max(0, it.lift - dt / 0.35)
        if (it.lift <= 0) it.dir = 0
      }
      const e = ease(it.lift)
      it.g.position.y = e * 0.14
      it.g.rotation.y = it.rot + e * Math.PI * 2
      it.g.scale.setScalar(1 + e * 0.6)
      it.hit.getWorldPosition(it.anchor)
      it.anchor.y += 0.05
    }
    if (I.phase === 'move') {
      const u = Math.min(1, I.t / 0.55)
      const e = ease(u)
      bag.position.set(L.beltX, L.beltY - 0.005 + (0.96 - L.beltY) * e + Math.sin(u * Math.PI) * 0.12, 11.1 + (10.85 - 11.1) * e)
      bag.rotation.y = Math.PI * e
      bag.rotation.x = -0.62 * e // tilted toward you so you can see into it
      bag.scale.setScalar(1 + 0.8 * e)
      if (u >= 1) {
        I.phase = 'open'
        I.t = 0
        I.items = fillBag(bag, c.items, c.data.seed + 11)
        for (const it of I.items) {
          it.hit = new Mesh(new BoxGeometry(0.14, 0.1, 0.12), hitBox)
          it.hit.position.copy(it.g.position)
          it.hit.position.y = 0.04
          it.hit.userData.dynamic = true
          bag.userData.tray.add(it.hit)
          it.anchor = new Vector3()
        }
        sfx.bagOpen()
      }
    } else if (I.phase === 'open') {
      const u = Math.min(1, I.t / 0.8)
      bag.userData.setOpen(ease(u))
      if (u >= 1) {
        I.phase = 'ready'
        objective('Go to the X-Ray station', `Search the bag: inspect every item (0/${I.items.length}).`, 4, 'Search')
      }
    } else if (I.phase === 'ready') {
      if (I.found && time >= I.resolveAt && !I.closing) {
        I.closing = true
        closeBag(c, () => {
          c.insp = null
          if (c.bagKind === 'anomaly') catchIt(c, 'Anomaly found in the bag!')
          else {
            sfx.deny()
            pay(ctx.payRates.contraband, 'Contraband confiscated')
            hud.flash('white')
            c.bag.visible = false
            say(c.node, "Hey! That's mine! ...Fine.", 2.5)
            turnAway(c)
          }
        })
      } else if (!I.found && !I.closing && I.cleanAt && time >= I.cleanAt) {
        I.closing = true
        closeBag(c, () => {
          I.phase = 'return'
          I.t = 0
        })
      }
    } else if (I.phase === 'close') {
      const u = Math.min(1, I.t / 0.6)
      bag.userData.setOpen(1 - ease(u))
      if (u >= 1) {
        const f = I.after
        I.after = null
        f?.()
      }
    } else if (I.phase === 'return') {
      const u = Math.min(1, I.t / 0.5)
      const e = ease(u)
      bag.position.set(L.beltX, 0.96 + (L.beltY - 0.005 - 0.96) * e + Math.sin(u * Math.PI) * 0.1, 10.85 + (11.1 - 10.85) * e)
      bag.rotation.y = Math.PI * (1 - e)
      bag.rotation.x = -0.62 * (1 - e)
      bag.scale.setScalar(1.8 - 0.8 * e)
      if (u >= 1) {
        c.insp = null
        c.bagZ = L.beltZ0 - 0.1
        onMistake('Their bag was clean', 0.4)
        say(c.node, "Told you. It's just my stuff.", 2.5)
        c.stage = 'bagEnd'
        tryFinish(c)
      }
    }
  }

  // --- Free-standing body scan: whoever stands in the arch (player or remote player) ---
  const ARCH = hp(L.laneX, L.archZ)
  const inArch = (x, z) => Math.abs(x - ARCH.x) < 0.45 && Math.abs(z - ARCH.z) < 0.54
  function subjectsInArch() {
    const out = []
    const px = player.position.x - O.x
    const pz = player.position.z - O.z
    if (inArch(px, pz)) out.push({ id: 'player', name: 'You', x: px, z: pz, kind: ctx.bodyKind?.() ?? 'clean' })
    for (const r of ctx.remotePlayers?.() ?? []) {
      const x = r.x - O.x
      const z = r.z - O.z
      if (inArch(x, z)) out.push({ id: r.id, name: r.name ?? 'Player', x, z, kind: r.kind ?? 'clean' })
    }
    return out
  }
  function triggerFreeScan(manual) {
    if (archBusy()) {
      if (manual) hud.toast('The scanner is busy with a passenger.', '')
      return
    }
    if (free.state === 'scan') return
    const subs = subjectsInArch()
    if (!subs.length) {
      if (manual) {
        free.state = 'none'
        free.label = ''
        paintKiosk('none')
        sfx.beep(false)
        hud.toast('Nobody in the scanner. Step into the arch.', '')
        free.clearAt = time + 2.6
      }
      return
    }
    free.who = subs[0]
    free.label = subs[0].name
    free.kind = subs[0].kind
    free.state = 'scan'
    free.t = 0
    free.clearAt = 0
    sfx.bodyScan()
    paintKiosk('scan', 0)
  }
  function finishFreeScan() {
    free.state = 'result'
    sfx.beep(free.kind === 'clean')
    if (free.kind === 'clean') sfx.approve()
    else sfx.deny()
    paintKiosk('result')
    hud.toast(free.kind === 'clean' ? `${free.label}: scan complete, no threats` : `${free.label}: concealed object detected`, free.kind === 'clean' ? 'good' : 'bad')
    const a = toWorld(ARCH.x, 2.1, ARCH.z)
    glints.burst(22, (p) => {
      const ang = Math.random() * Math.PI * 2
      p.x = a.x + Math.cos(ang) * 0.3
      p.y = a.y
      p.z = a.z + Math.sin(ang) * 0.3
      p.vx = Math.cos(ang) * 1.0
      p.vz = Math.sin(ang) * 1.0
      p.vy = 0.5 + Math.random() * 1.4
    })
  }
  function updateFree() {
    const occ = !archBusy() && subjectsInArch().length > 0
    free.occ = occ
    if (free.state === 'scan') {
      if (!occ) {
        free.state = 'idle'
        sfx.beep(false)
        hud.toast('Scan interrupted. Stay inside the arch.', 'bad')
        paintKiosk('idle')
      }
    } else {
      if (occ && !free.wasOcc && free.state !== 'result') triggerFreeScan(false)
      if (!occ && free.state !== 'idle') {
        if (!free.clearAt) free.clearAt = time + 2
        if (time > free.clearAt) {
          free.state = 'idle'
          free.clearAt = 0
        }
      } else if (occ) free.clearAt = 0
    }
    free.wasOcc = occ
  }

  function startBodyScan() {
    const c = cur
    c.bs = 'scan'
    c.bodyT = 0
    sfx.bodyScan()
  }

  function bodyDecision(passIt) {
    const c = cur
    if (!passIt) {
      // Denying an anomaly always stops it, even one whose skeleton looks right (the mimic).
      if (c.data.anomaly) return catchIt(c, 'Anomaly caught in the scanner!')
      if (c.bodyKind === 'prosthetic') {
        sfx.deny()
        onMistake('That was a prosthetic arm. It is on their booking.', 0.8)
        ctx.reveal?.(c.data, false)
        say(c.node, 'It is a prosthetic arm! It is on my booking!', 2.6)
        return turnAway(c)
      }
      if (c.bodyKind === 'item') {
        sfx.deny()
        pay(ctx.payRates.contraband, 'Concealed item found')
        say(c.node, 'Okay, okay, I forgot it was there!', 2.5)
        return turnAway(c)
      }
      sfx.deny()
      onMistake('Their scan was clean', 0.6)
      say(c.node, "What? I'm going to miss my flight!", 2.5)
      return turnAway(c)
    }
    if (c.bodyKind === 'item') {
      sfx.deny()
      onMistake('A concealed item got through', 0.8)
    } else if (c.bodyKind === 'clean' || c.bodyKind === 'prosthetic') {
      sfx.approve()
      pay(ctx.payRates.clear, 'Passenger cleared')
      const ap = hp(L.laneX, L.archZ)
      const a = toWorld(ap.x, 2.3, ap.z)
      glints.burst(24, (p) => {
        const ang = Math.random() * Math.PI * 2
        p.x = a.x + Math.cos(ang) * 0.3
        p.y = a.y
        p.z = a.z + Math.sin(ang) * 0.3
        p.vx = Math.cos(ang) * 1.2
        p.vz = Math.sin(ang) * 1.2
        p.vy = 0.6 + Math.random() * 1.6
      })
    } else sfx.approve() // an anomaly the scan let through: it will show itself in the waiting area
    c.bs = 'ok'
    if (c.stage !== 'bagEnd') objective('Go to the X-Ray station', 'Body scan approved. Finish the bag check.', 4)
    tryFinish(c)
  }

  // --- After the screening ---
  function freeStation(c) {
    if (cur !== c) return
    cur = null
    takeAt = time + 1.4
    beltWant = 0
    setTimeout(() => {
      if (cur) return
      paintXray('idle')
      paintKiosk('idle')
    }, 1500)
    release()
  }

  // Collect the bag at the end of the belt and head for the waiting area.
  function finish(c) {
    c.stage = 'pickup'
    const n = c.node
    walkTo(n, [hp(L.laneX, 10.7), hp(L.beltX + 0.62, L.beltZ0 - 0.35)], () => {
      n.faceYaw = Math.PI // facing the belt exit
      setTimeout(() => {
        if (c.bag.visible && c.bag.parent === laneG) {
          sfx.pickup()
          laneG.remove(c.bag)
          n.g.add(c.bag)
          c.bag.position.set(0.38, 0.42, 0.06)
          c.bag.rotation.set(0, Math.PI / 2, 0)
        }
        toLounge(c)
      }, 450)
    })
    freeStation(c)
  }

  // Denied but innocent (or confiscated): back out the way they came, then the front door.
  function turnAway(c) {
    const n = c.node
    c.stage = 'leaving'
    c.mode = 'leaving'
    if (c.bag.parent === laneG) laneG.remove(c.bag)
    beltWant = 0
    walkTo(n, [{ x: -4.3, z: L.entryZ }, { x: -8.5, z: L.entryZ }, { x: L.corrX, z: L.entryZ }, { x: L.corrX, z: L.hallOpenZ }, { x: -8.2, z: L.hallOpenZ }, { x: -4, z: -13 }, { x: 0, z: -18 }], () => {
      openEntrance()
      walkTo(n, [{ x: 0, z: -24 }], () => removePassenger(n))
    })
    freeStation(c)
  }

  function catchIt(c, why) {
    const n = c.node
    sfx.glitch?.(1)
    sfx.dissolve?.()
    hud.flash('red')
    onCaught(why, c.data)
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
    all.delete(c)
    freeStation(c)
  }

  // --- The waiting area ---
  // Everyone stops at the gate guard's boarding-pass check first; skipped desk steps get fined there.
  function toLounge(rec) {
    rec.stage = 'guard'
    guard.check(rec, () => enterLounge(rec))
  }
  function enterLounge(rec) {
    rec.stage = 'toLounge'
    const n = rec.node
    const base = [{ x: 8.2, z: L.loungeDoorZ }, { x: 10.4, z: L.loungeDoorZ }, { x: 10.4, z: 11.7 }]
    if (rec.mode === 'sit') {
      const free = terminal.seats.filter((s) => !s.taken)
      const seat = free[Math.floor(Math.random() * free.length)]
      if (seat) {
        seat.taken = true
        rec.seat = seat
        const fx = seat.x + 1.1
        walkTo(n, [...base, { x: fx, z: 11.7 }, { x: fx, z: seat.z }, { x: seat.x + 0.1, z: seat.z }], () => {
          sitDown(n, seat.x + 0.04, seat.z, Math.PI / 2)
          rec.stage = 'lounge'
          sfx.sit()
        })
        return
      }
      rec.mode = 'stand'
    }
    const wb = terminal.watchBox
    const sp = { x: wb.x0 + Math.random() * (wb.x1 - wb.x0), z: wb.z0 + Math.random() * (wb.z1 - wb.z0) }
    walkTo(n, [...base, sp], () => {
      n.faceYaw = Math.PI / 2
      rec.stage = 'lounge'
    })
  }

  function startBoarding(rec) {
    const n = rec.node
    const s = rec.seat
    if (s) s.taken = false
    rec.stage = 'boarding'
    const pts = []
    if (s) pts.push({ x: s.x + 1.1, z: s.z }, { x: s.x + 1.1, z: 11.7 })
    else pts.push({ x: n.x, z: 11.7 })
    pts.push({ x: 18.1, z: 11.7 }, { x: 18.1, z: terminal.gate.z }, { x: terminal.gate.x - 0.9, z: terminal.gate.z })
    walkTo(n, pts, () => {
      sfx.beep(true)
      setTimeout(() => {
        walkTo(n, [{ x: terminal.bridgeEnd, z: terminal.gate.z }], () => {
          rec.stage = 'gone'
          removePassenger(n)
          all.delete(rec)
        })
      }, 500)
    })
  }

  function updateBoarding(dt, t) {
    const list = [...all]
    const busy = list.some((r) => WALK_BUSY.has(r.stage)) || cur || line.length
    const seated = list.filter((r) => r.stage === 'lounge')
    if (board.state === 'idle' || board.state === 'done') {
      if (board.state === 'idle' && !busy && checkinDone() && seated.length) board = { state: 'countdown', t: BOARD_DELAY, nextAt: 0, say: 0 }
      return
    }
    if (board.state === 'countdown') {
      if (busy) {
        board.state = 'idle'
        release()
        return
      }
      board.t -= dt
      if (t - board.say > 1) {
        board.say = t
        objective('Watch the waiting area', `Gate 1 boards in ${Math.max(0, Math.ceil(board.t))}s. Anomalies hide among the passengers: find them and tase them!`, 6, 'Waiting area')
      }
      if (board.t <= 0) {
        board.state = 'board'
        board.nextAt = t
        sfx.paChime()
        hud.toast('Gate 1 is now boarding', 'good')
        terminal.setGate('boarding')
        objective('Gate 1 is boarding', 'Passengers are heading for the plane. Tase anyone who is not right.', 6, 'Boarding')
      }
      return
    }
    if (board.state === 'board') {
      if (t >= board.nextAt) {
        const rec = seated.find((r) => r.mode === 'sit' || r.mode === 'stand')
        if (rec) {
          startBoarding(rec)
          board.nextAt = t + 2.1
        }
      }
      if (!list.some((r) => (r.mode === 'sit' || r.mode === 'stand') && r.stage !== 'gone')) {
        board.state = 'finish'
        board.t = 2.4
        terminal.setGate('final')
      }
      return
    }
    if (board.state === 'finish') {
      board.t -= dt
      if (board.t > 0) return
      const bad = list.filter((r) => r.mode === 'watch')
      if (bad.length) {
        scare(bad[0].data)
        for (const r of bad) {
          const p = toWorld(r.node.x, 1.0, r.node.z)
          ash.burst(40, (q) => {
            q.x = p.x
            q.y = p.y + Math.random()
            q.z = p.z
            q.vx = (Math.random() - 0.5) * 1.4
            q.vz = (Math.random() - 0.5) * 1.4
            q.vy = Math.random() * 1.2
          })
          startDissolve(r.node)
          all.delete(r)
        }
      }
      terminal.setGate('closed')
      board.state = 'done'
      release()
    }
  }

  // Tased on the route: anomalies are removed here (index handles pay and the dissolve effect).
  function onTased(node) {
    const rec = node.rec
    if (!rec || !rec.data.anomaly) return
    all.delete(rec)
    guard.drop(rec)
    line = line.filter((r) => r !== rec)
    if (rec.seat) rec.seat.taken = false
    if (rec.bag.parent) rec.bag.parent.remove(rec.bag)
    if (cur === rec) freeStation(rec)
  }

  // --- Per frame ---
  function update(dt, t, k = 1) {
    time = t
    blink = (blink + dt * 1.6) % 1
    takeNext()
    updateBoarding(dt, t)
    guard.update(dt, t, k, player.position)

    // Move every passenger on the route; anomalies watch you and glitch.
    const px = player.position.x - O.x
    const pz = player.position.z - O.z
    const dir = lookDir()
    for (const r of [...all]) {
      const n = r.node
      if (!updatePassenger(n, dt, t)) {
        all.delete(r)
        continue
      }
      if (!r.data.anomaly || n.dissolve > 0) continue
      const dx = px - n.x
      const dz = pz - n.z
      const d = Math.hypot(dx, dz) || 1
      const head = n.fig.userData.head
      if (head && d < 10 && !n.path.length) {
        let rel = Math.atan2(dx, dz) - n.yaw
        rel = Math.atan2(Math.sin(rel), Math.cos(rel))
        head.rotation.y += (Math.max(-1.1, Math.min(1.1, rel)) - head.rotation.y) * Math.min(1, dt * 4)
      }
      if (d < 6 && Math.random() < dt * 0.1) {
        n.jitter = 0.16
        sfx.glitch?.(0.35)
      }
      if (d < 4.5 && Math.random() < dt * 0.05) sfx.whisper?.()
      // The waiting-area anomaly: stands facing the glass; creeps toward you whenever unseen.
      if (r.mode === 'watch' && r.stage === 'lounge' && board.state !== 'finish' && px > L.lounge.x0 && pz > L.lounge.z0) {
        const seen = (-dx * dir.x - dz * dir.z) / d > 0.3
        if (!seen && d > 1.6) {
          const wb = terminal.watchBox
          n.x = Math.max(wb.x0 - 0.4, Math.min(wb.x1 + 0.4, n.x + (dx / d) * 0.9 * dt))
          n.z = Math.max(wb.z0 - 0.4, Math.min(wb.z1 + 0.4, n.z + (dz / d) * 0.9 * dt))
          n.yaw = Math.atan2(dx, dz)
        } else if (!seen && d <= 1.6) {
          scare(r.data)
          startDissolve(n)
          all.delete(r)
        }
      }
    }

    if (cur?.insp) updateInspection(cur, dt)

    // Step 1 -> 2 once the bag is down and the player is at the console.
    const c = cur
    if (c && c.step === 1 && c.bagOnBelt && !c.lift) {
      const op = hp(L.consoleX - 0.6, L.tunnelZ)
      // Any player at the console counts (a teammate working the X-ray post).
      const mate = (ctx.remotePlayers?.() ?? []).some((r) => Math.hypot(r.x - O.x - op.x, r.z - O.z - op.z) < 2.6)
      if (mate || Math.hypot(px - op.x, pz - op.z) < 2.6) {
        c.stage = 'ready'
        setStep(2, 'Press Start Conveyor to X-ray their bag.')
        if (manualBelt) {
          hud.toast('The belt was already running: bag is on its way in.', '')
          startFlow(c)
        }
      }
    }
    // Bag lift arc from the hand to the belt.
    if (c?.lift) {
      const lf = c.lift
      lf.t = Math.min(1, lf.t + dt / 0.45)
      const u = lf.t
      c.bag.position.lerpVectors(lf.from, lf.to, u)
      c.bag.position.y += Math.sin(u * Math.PI) * 0.18
      c.bag.rotation.y = ((1 - u) * Math.PI) / 2
      if (u >= 1) {
        c.lift = null
        sfx.bagDrop()
        dust.burst(10, (p) => {
          const dp = hp(L.beltX, 16.9)
          p.x = O.x + dp.x + (Math.random() - 0.5) * 0.3
          p.y = O.y + L.beltY + 0.02
          p.z = O.z + dp.z + (Math.random() - 0.5) * 0.5
          p.vx = (Math.random() - 0.5) * 0.5
          p.vy = 0.15 + Math.random() * 0.2
          p.vz = (Math.random() - 0.5) * 0.5
        })
      }
    }

    // Conveyor: runs for the flow stages, otherwise it follows the manual switch.
    if (!(c && FLOW.has(c.stage))) beltWant = manualBelt ? 0.55 : 0
    const was = beltOn
    beltOn += (beltWant - beltOn) * Math.min(1, dt * 4)
    if (beltOn > 0.02 && !beltLoop) beltLoop = addLoop('hum', { x: O.x + hp(L.beltX, L.tunnelZ).x, y: 0.6, z: O.z + hp(L.beltX, L.tunnelZ).z, radius: 9, level: 0.6 })
    if (beltOn < 0.02 && beltLoop && was >= 0.02) {
      beltLoop.stop()
      beltLoop = null
    }
    hall.beltTex.offset.y += (beltOn * dt) / 0.55
    for (const r of hall.rollers) r.rotation.x -= (beltOn * dt) / 0.055
    if (c?.bagOnBelt && !c.lift && !c.insp && c.bag.parent === laneG && FLOW.has(c.stage)) {
      const before = c.bagZ
      c.bagZ = Math.max(L.beltZ0 - 0.1, c.bagZ - beltOn * dt) // a bag can never ride off the end of the belt
      if (c.stage === 'toTunnel' && c.bagZ <= L.tunnelZ) {
        c.bagZ = L.tunnelZ
        beltWant = 0
        sfx.beltStop()
        c.stage = 'xray'
        c.scanT = 0
        sfx.xrayScan()
      }
      if (c.stage === 'toInspect' && c.bagZ <= L.beltZ0 - 0.1) {
        c.bagZ = L.beltZ0 - 0.1
        beltWant = 0
        sfx.beltStop()
        beginSearch(c)
      }
      if (c.stage === 'toEnd' && c.bagZ <= L.beltZ0 - 0.1) {
        c.bagZ = L.beltZ0 - 0.1
        beltWant = 0
        sfx.beltStop()
        c.stage = 'bagEnd'
        tryFinish(c)
      }
      c.bag.position.z = c.bagZ
      c.bag.position.y = c.bagZ < L.beltZ0 ? L.beltY - 0.005 : L.beltY
      for (const cu of hall.curtains) {
        if ((before - cu.z) * (c.bagZ - cu.z) <= 0 || Math.abs(c.bagZ - cu.z) < 0.25) {
          for (const s of cu.strips) {
            const dx = Math.abs(s.piv.position.x - L.beltX)
            if (dx < 0.3) s.vel -= 2.6 * dt * 60 * 0.05 * (1 - dx / 0.3) * Math.sign(beltOn || 1)
          }
        }
      }
    }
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
        setStep(...decideText(c))
      }
    } else {
      hall.blueLed.color.copy(hall.blueLed.userData.base).multiplyScalar(beltOn > 0.05 ? 2.6 + Math.sin(t * 18) * 1.2 : 2.6 * Math.max(0.3, k))
      if (c?.stage === 'xrayDone' && c.bagKind === 'anomaly' && paintAcc > 0.5) {
        paintAcc = 0
        paintXray('result')
      }
    }

    // Machine running with nothing in it: the monitor shows the empty tunnel sweep.
    xrayAcc += dt
    if (beltOn > 0.05 && !(c && (c.stage === 'xray' || c.stage === 'xrayDone')) && !c?.insp) {
      if (xrayAcc > 0.07) {
        xrayAcc = 0
        xrayRun = true
        paintXray('run', (t * 0.45) % 1)
      }
    } else if (xrayRun) {
      xrayRun = false
      paintXray(c?.stage === 'xrayDone' ? 'result' : 'idle')
    }

    // Body scan.
    const A = hall.arch
    updateFree()
    if (c && c.par && c.arrived && !c.bs) startBodyScan()
    const flowScan = c?.bs === 'scan'
    if (free.state === 'scan') free.t += dt
    if (flowScan || free.state === 'scan') {
      if (flowScan) c.bodyT += dt
      const T = 2.6
      const u = Math.min(1, (flowScan ? c.bodyT : free.t) / T)
      const sweep = u < 0.5 ? 1 - u * 2 : (u - 0.5) * 2
      A.beam.position.y = 0.08 + sweep * 2.05
      A.beamM.opacity = 0.32 * Math.sin(Math.min(1, u * 1.2) * Math.PI) + 0.12
      A.beamEdgeM.opacity = 0.9
      for (const g of A.glowMats) g.color.copy(g.userData.base).multiplyScalar(2.6 + Math.sin(t * 20) * 0.4)
      if (paintAcc > 0.06) {
        paintAcc = 0
        paintKiosk('scan', u)
      }
      const bpl = hp(L.laneX, L.archZ)
      const bp = toWorld(bpl.x, A.beam.position.y, bpl.z)
      scanMotes.burst(2, (p) => {
        p.x = bp.x + (Math.random() - 0.5) * 1.0
        p.y = bp.y
        p.z = bp.z + (Math.random() - 0.5) * 0.3
        p.vx = (Math.random() - 0.5) * 0.2
        p.vy = (Math.random() - 0.5) * 0.3
        p.vz = (Math.random() - 0.5) * 0.2
      })
      if (u >= 1 && !flowScan) finishFreeScan()
      if (u >= 1 && flowScan) {
        c.bs = 'done'
        A.beamM.opacity = 0
        A.beamEdgeM.opacity = 0
        sfx.beep(c.bodyKind === 'clean')
        paintKiosk('result')
        if (c.bodyKind === 'anomaly' || c.bodyKind === 'hollow') sfx.glitch?.(0.5)
        const [sn, msg] = decideText(c)
        setStep(c.stage === 'xrayDone' ? 4 : sn, msg)
      }
    } else {
      A.beamM.opacity = 0
      A.beamEdgeM.opacity = 0
      for (const g of A.glowMats) g.color.copy(g.userData.base).multiplyScalar((1.1 + Math.sin(t * 1.6) * 0.15) * Math.max(0.3, k))
      if (c?.bs === 'done' && (c.bodyKind === 'anomaly' || c.bodyKind === 'hollow') && paintAcc > 0.12) {
        paintAcc = 0
        paintKiosk('result')
      }
      if (!c && free.state === 'idle' && paintAcc > 0.25) {
        paintAcc = 0
        paintKiosk('idle')
      }
    }
    A.floorGlowM.opacity = 0.25 + Math.sin(t * 2.2) * 0.1 + (flowScan || free.state === 'scan' ? 0.4 : 0) + (free.occ ? 0.2 : 0)

    // Buttons and the pedestal pad.
    const want = new Set(targets().map((x) => x.id.slice(4)))
    for (const [id, b] of Object.entries(B)) {
      b.press = Math.max(0, b.press - dt * 5)
      b.holder.position.y = b.baseY - Math.sin(b.press * Math.PI) * 0.02
      const live = want.has(id) || (id === 'start' && manualBelt)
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
  }

  function reset() {
    for (const r of all) {
      removePassenger(r.node)
      if (r.bag.parent) r.bag.parent.remove(r.bag)
    }
    all.clear()
    line = []
    cur = null
    takeAt = 0
    board = { state: 'idle', t: 0, nextAt: 0, say: 0 }
    beltWant = 0
    beltOn = 0
    manualBelt = false
    xrayRun = false
    free.state = 'idle'
    free.wasOcc = false
    free.clearAt = 0
    beltLoop?.stop()
    beltLoop = null
    guard.reset()
    terminal.reset()
    paintXray('idle')
    paintKiosk('idle')
  }

  return {
    adopt,
    // Dev: put a passenger's bag straight onto the search table.
    debugSearch(node, kind) {
      adopt(node, kind)
      const rec = node.rec
      line = line.filter((r) => r !== rec)
      cur = rec
      node.path = []
      const dh = hp(L.laneX, 16.9)
      node.x = dh.x
      node.z = dh.z
      node.faceYaw = Math.PI
      node.g.remove(rec.bag)
      laneG.add(rec.bag)
      rec.bag.position.set(L.beltX, L.beltY - 0.005, 11.1)
      rec.bagOnBelt = true
      rec.bagZ = L.beltZ0 - 0.1
      rec.step = 4
      rec.stage = 'toInspect'
      beginSearch(rec)
    },
    // Dev: drop a passenger at the pickup table and send them to the gate guard with this desk record.
    debugGuard(node, proc) {
      adopt(node, 'clean')
      const rec = node.rec
      line = line.filter((r) => r !== rec)
      node.path = []
      node.x = 3.4
      node.z = 16.1
      node.data.proc = proc
      toLounge(rec)
    },
    update,
    targets,
    interact,
    onTased,
    reset,
    nodes: () => [...all].map((r) => r.node).filter((n) => n.alive && n.dissolve <= 0),
    get idle() {
      return all.size === 0 && !cur && !line.length
    },
    get active() {
      return !!cur
    },
    get boarding() {
      return board.state
    },
    debug: () => ({ cur, line, board, count: all.size, stages: [...all].map((r) => r.stage + '/' + r.mode), anchors: anchorsNow() }),
  }
}
