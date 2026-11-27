// The rest of the passenger route, built behind the counter room:
//  - the PASSENGER CORRIDOR: leaves the check-in hall on the left, runs the full length
//    of the building past night windows and wayfinding, and enters the security hall;
//  - the WAITING AREA (gate lounge) east of the security hall: rows of seats, departures
//    board, vending machines, a cafe, the gate desk with its agent and the boarding door;
//  - the JET BRIDGE, the night APRON beyond the glass wall and a parked airliner with
//    animated beacons, a baggage tug and mast lights.
// Everything is static mesh built in room-local metres (merged by the shift's bake) except
// the few `dynamic` things `update` animates. Colliders go in at world coordinates.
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
  SphereGeometry,
  SRGBColorSpace,
} from 'three'
import { neon } from '../propkit.js'
import { buildFigure } from '../lobby/figure.js'
import { makeAnimator } from '../avatar/animator.js'
import { makeLife } from '../avatar/life.js'
import { sfx } from '../audio.js'
import { passengerAudio } from './passengers.js'
import { SEC } from './security.js'
import * as P from './paint.js'
import * as X from './xpaint.js'

const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })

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
function glowTexture() {
  const c = P.canvas(128, 128)
  const g = c.getContext('2d')
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,0.9)')
  r.addColorStop(0.4, 'rgba(255,255,255,0.3)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  return new CanvasTexture(c)
}

export function buildTerminal(root, { R, T, H, M, add, box, solid, decal, airport }) {
  const L = SEC
  const Z0 = R.maxZ + T // 7.3
  const Z1 = L.hallZ1 // 21.3
  const LG = L.lounge
  const CW = L.corr
  const HH = 4.4 // lounge ceiling
  const CH = 3.4 // corridor ceiling

  // --- Materials ---
  const wallM = mat('#ffffff', 0.9, 0, { map: P.tex(P.paintPlaster(512, 41, '#d9e2ec')) })
  const wallCream = mat('#ffffff', 0.9, 0, { map: P.tex(P.paintPlaster(512, 43, '#e6e0cc')) })
  const vinylM = mat('#ffffff', 0.5, 0.05, { map: P.tex(P.paintVinyl(512, 33, '#8d96a8', 4)) })
  const carpetM = mat('#ffffff', 0.95, 0, { map: P.tex(P.paintCarpet(256, 71, '#1b2e78'), { repeat: [LG.x1 / 3 - LG.x0 / 3, (LG.z1 - LG.z0) / 3] }) })
  const ceilM = mat('#ffffff', 0.95, 0, { map: P.tex(P.paintCeiling(512, 9)) })
  const steelM = mat('#aeb6c6', 0.3, 0.85)
  const darkM = mat('#1d212b', 0.5, 0.3)
  const frameM = mat('#2a2f3b', 0.4, 0.5)
  const glassM = new MeshStandardMaterial({ color: '#cfe6ff', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.1, envMapIntensity: 1.6, depthWrite: false, side: DoubleSide })
  const seatM = mat('#2f6bd8', 0.5)
  const seatDark = mat('#1d2a52', 0.55)
  const poolTex = glowTexture()
  const poolM = new MeshBasicMaterial({ map: poolTex, color: '#fff2d8', transparent: true, opacity: 0.2, blending: AdditiveBlending, depthWrite: false })
  const floorFix = (m) => m

  const wall = (w, h, d, x, y, z, material = wallM) => {
    const g = uvScale(new BoxGeometry(w, h, d), Math.max(w, d) / 2.4, h / 2.4)
    add(g, material, x, y, z)
    solid(w / 2, h / 2, d / 2, x, y, z)
  }
  const bandAlong = (len, x, z, ry, y0 = 1.0) => {
    const g = new Group()
    g.position.set(x, 0, z)
    g.rotation.y = ry
    root.add(g)
    box(len, 0.24, 0.025, M.navy, 0, y0 + 0.12, 0, { parent: g, shadow: false })
    box(len, 0.08, 0.026, M.blue, 0, y0 + 0.3, 0, { parent: g, shadow: false })
    box(len, 0.13, 0.03, M.navy, 0, 0.067, 0, { parent: g, shadow: false })
  }
  const poster = (c, w, h, x, y, z, ry) => {
    const g = new Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    root.add(g)
    box(w + 0.07, h + 0.07, 0.04, M.black, 0, 0, 0, { parent: g })
    add(new PlaneGeometry(w, h), decal(new MeshStandardMaterial({ map: canvasTex(c), roughness: 0.55 })), 0, 0, 0.022, { parent: g, shadow: false })
  }
  const hangSign = (text, x, y, z, ry, drop = 0.5, w = 1.9) => {
    const g = new Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    root.add(g)
    for (const s of [-w * 0.35, w * 0.35]) box(0.03, drop, 0.03, M.steelDark, s, drop / 2 + 0.25, 0, { parent: g, shadow: false })
    box(w + 0.06, 0.52, 0.06, M.navy, 0, 0, 0, { parent: g, r: 0.02 })
    const m = decal(new MeshStandardMaterial({ map: canvasTex(X.paintHangSign(text)), roughness: 0.5, emissive: '#1d4ed8', emissiveIntensity: 0.15 }))
    for (const f of [1, -1]) add(new PlaneGeometry(w, 0.46), m, 0, 0, f * 0.032, { parent: g, ry: f > 0 ? 0 : Math.PI, shadow: false })
  }
  const lightPanel = (x, y, z, pool = 2.9) => {
    box(1.36, 0.05, 0.73, M.white, x, y - 0.02, z, { shadow: false })
    add(new PlaneGeometry(1.25, 0.62), M.light, x, y - 0.05, z, { rx: Math.PI / 2, shadow: false })
    // Fake pool of light on the floor beneath it (kept inside the walls).
    const p = add(new PlaneGeometry(pool, pool), poolM, x, 0.015, z, { rx: -Math.PI / 2, shadow: false })
    p.renderOrder = 1
  }
  const extinguisher = (x, z, ry) => {
    const g = new Group()
    g.position.set(x, 0, z)
    g.rotation.y = ry
    root.add(g)
    box(0.34, 0.5, 0.12, mat('#d0222c', 0.45), 0, 1.0, 0.0, { parent: g, r: 0.02 })
    add(new CylinderGeometry(0.07, 0.07, 0.4, 14), mat('#d0222c', 0.35, 0.3), 0, 1.0, 0.1, { parent: g })
    add(new SphereGeometry(0.06, 10, 8), steelM, 0, 1.22, 0.1, { parent: g })
    box(0.2, 0.08, 0.02, mat('#ffffff', 0.5), 0, 1.4, 0.0, { parent: g, shadow: false })
  }
  const plant = (x, z, s = 1) => {
    const g = new Group()
    g.position.set(x, 0, z)
    g.scale.setScalar(s)
    root.add(g)
    add(new CylinderGeometry(0.24, 0.18, 0.46, 18), M.terracotta, 0, 0.23, 0, { parent: g })
    add(new CylinderGeometry(0.22, 0.22, 0.02, 18), M.soil, 0, 0.45, 0, { parent: g, shadow: false })
    const blade = new PlaneGeometry(0.08, 0.95, 1, 4)
    const pos = blade.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + 0.475
      pos.setZ(i, y * y * 0.35)
      pos.setX(i, pos.getX(i) * (1 - y / 1.15))
    }
    blade.translate(0, 0.475, 0)
    blade.computeVertexNormals()
    const leafM = new MeshStandardMaterial({ color: '#2f8a3c', roughness: 0.7, side: DoubleSide })
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const m = new Mesh(blade, leafM)
      m.position.set(Math.cos(a) * 0.05, 0.45, Math.sin(a) * 0.05)
      m.rotation.set(0, -a + Math.PI / 2, 0)
      m.rotateX(-0.2 - (i % 3) * 0.12)
      m.scale.setScalar(0.75 + (i % 4) * 0.12)
      m.castShadow = true
      g.add(m)
    }
  }
  const bin = (x, z) => {
    box(0.4, 0.8, 0.4, mat('#3a3f4c', 0.5), x, 0.4, z, { r: 0.04 })
    box(0.42, 0.04, 0.42, M.steel, x, 0.82, z)
    box(0.2, 0.06, 0.02, M.black, x, 0.66, z + 0.205, { shadow: false })
  }

  // ===== The passenger corridor =============================================
  const cx = (CW.x0 + (R.minX - T)) / 2 // centre x
  const cw = R.minX - T - CW.x0
  const cz0 = CW.z0
  const cLen = Z1 - cz0
  const ccz = (cz0 + Z1) / 2
  add(uvScale(new PlaneGeometry(cw, cLen), cw / 2.2, cLen / 2.2), vinylM, cx, 0.002, ccz, { rx: -Math.PI / 2, shadow: false })
  add(uvScale(new PlaneGeometry(cw, cLen), cw / 2.4, cLen / 2.4), ceilM, cx, CH, ccz, { rx: Math.PI / 2, shadow: false })
  solid(cw / 2 + 0.3, 0.5, cLen / 2 + 0.3, cx, -0.5, ccz)
  solid(cw / 2 + 0.3, 0.3, cLen / 2 + 0.3, cx, CH + 0.3, ccz)
  // West wall with real window openings (sill 0.96 m, head 2.48 m).
  const WIN_Z = [-3.5, 3.0, 9.5, 16.0]
  const WIN_HALF = 1.15
  {
    let z = cz0 - 0.15
    for (const wz of WIN_Z) {
      if (wz - WIN_HALF > z) wall(0.3, CH, wz - WIN_HALF - z, CW.x0 - 0.15, CH / 2, (z + wz - WIN_HALF) / 2)
      wall(0.3, 0.96, WIN_HALF * 2, CW.x0 - 0.15, 0.48, wz)
      wall(0.3, CH - 2.48, WIN_HALF * 2, CW.x0 - 0.15, (CH + 2.48) / 2, wz)
      z = wz + WIN_HALF
    }
    wall(0.3, CH, Z1 + 0.15 - z, CW.x0 - 0.15, CH / 2, (z + Z1 + 0.15) / 2)
  }
  wall(cw + 0.6, CH, 0.3, cx, CH / 2, cz0 - 0.15) // north end
  wall(cw + 0.6, CH, 0.3, cx, CH / 2, Z1 + 0.15) // south end
  // Matching paint on the building's own outside walls that form the corridor's east side.
  const skin = decal(wallM.clone())
  add(uvScale(new PlaneGeometry(14.6, CH), 14.6 / 2.4, CH / 2.4), skin, R.minX - T - 0.008, CH / 2, 0, { ry: -Math.PI / 2, shadow: false })
  {
    // The building-side band stops at the two doorways (hall opening and security entrance).
    const gaps = [[L.hallOpenZ - 1.2, L.hallOpenZ + 1.2], [L.entryZ - 1.2, L.entryZ + 1.2]]
    let z = cz0 + 0.05
    for (const [g0, g1] of gaps) {
      if (g0 - z > 0.1) bandAlong(g0 - z, R.minX - T - 0.016, (z + g0) / 2, -Math.PI / 2)
      z = g1
    }
    bandAlong(Z1 - 0.05 - z, R.minX - T - 0.016, (z + Z1 - 0.05) / 2, -Math.PI / 2)
    // Architrave round the security entrance on the corridor side (stands proud of the band).
    const trimC = mat('#c4c9d4', 0.55, 0.2)
    for (const sg of [-1, 1]) box(0.04, 2.62, 0.08, trimC, R.minX - T - 0.02, 1.31, L.entryZ + sg * 1.24, { shadow: false })
    box(0.04, 0.09, 2.56, trimC, R.minX - T - 0.02, 2.645, L.entryZ, { shadow: false })
    for (const sg of [-1, 1]) box(0.04, 2.62, 0.08, trimC, R.minX - T - 0.02, 1.31, L.hallOpenZ + sg * 1.24, { shadow: false })
    box(0.04, 0.09, 2.56, trimC, R.minX - T - 0.02, 2.645, L.hallOpenZ, { shadow: false })
  }
  {
    // The blue band stops at each window.
    let z = cz0 + 0.05
    const jamb = WIN_HALF + 0.05 // the centre line of a window jamb: band ends are buried in it
    for (const wz of WIN_Z) {
      if (wz - jamb > z) bandAlong(wz - jamb - z, CW.x0 + 0.014, (z + wz - jamb) / 2, Math.PI / 2)
      // The baseboard carries on under the window.
      box(0.03, 0.13, jamb * 2, M.navy, CW.x0 + 0.014, 0.067, wz, { shadow: false })
      z = wz + jamb
    }
    bandAlong(Z1 - 0.05 - z, CW.x0 + 0.014, (z + Z1 - 0.05) / 2, Math.PI / 2)
  }
  // Ceiling light panels every 4 m, ducts and sprinkler heads.
  for (let z = cz0 + 1.8; z < Z1 - 1; z += 4.1) {
    lightPanel(cx, CH, z)
    for (const s of [-1, 1]) add(new CylinderGeometry(0.025, 0.025, 0.05, 8), steelM, cx + s * 1.0, CH - 0.025, z + 1.6, { shadow: false })
  }
  box(0.5, 0.18, cLen - 0.4, mat('#cfd3dc', 0.6), cx - 1.0, CH - 0.09, ccz, { shadow: false })
  // Night windows along the west wall with a painted city beyond.
  const nightM = new MeshBasicMaterial({ map: canvasTex(X.paintNight(8)), toneMapped: false })
  nightM.color.setScalar(0.8)
  for (const z of WIN_Z) {
    for (const y of [0.92, 2.52]) box(0.1, 0.1, 2.5, frameM, CW.x0 + 0.05, y, z, { shadow: false })
    for (const s of [-1.2, 1.2]) box(0.1, 1.7, 0.1, frameM, CW.x0 + 0.05, 1.72, z + s, { shadow: false })
    box(0.14, 0.06, 2.58, steelM, CW.x0 + 0.07, 0.96, z)
    add(new PlaneGeometry(2.3, 1.5), glassM, CW.x0 + 0.1, 1.7, z, { ry: Math.PI / 2, shadow: false }).renderOrder = 3
    add(new PlaneGeometry(4.4, 2.6), nightM, CW.x0 - 0.36, 1.72, z, { ry: Math.PI / 2, shadow: false })
    solid(0.02, 0.8, 1.2, CW.x0 - 0.35, 1.72, z)
    box(0.04, 1.5, 0.05, frameM, CW.x0 + 0.1, 1.7, z, { shadow: false })
  }
  // The turn-in from the check-in hall: trimmed opening + sign, and wayfinding.
  const hoZ = L.hallOpenZ
  for (const s of [-1, 1]) box(0.07, 2.5, 0.03, mat('#c4c9d4', 0.55, 0.2), R.minX - T / 2 - 0.0, 1.25, hoZ + s * 1.17, { shadow: false })
  hangSign('Security & Gates', cx + 0.3, 3.05, hoZ, 0, 0.35, 2.4)
  // Hall side of that opening: architrave + a hanging sign so it reads as a way through.
  {
    const trimM = mat('#c4c9d4', 0.55, 0.2)
    for (const sg of [-1, 1]) box(0.04, 2.62, 0.08, trimM, R.minX + 0.02, 1.31, hoZ + sg * 1.24, { shadow: false })
    box(0.04, 0.09, 2.56, trimM, R.minX + 0.02, 2.645, hoZ, { shadow: false })
    hangSign('Security & Gates', R.minX + 0.9, 3.55, hoZ, Math.PI / 2, 0.45, 2.2)
    // Floor arrows leading the way from the counters.
    const arrowH = decal(new MeshStandardMaterial({ map: canvasTex(X.paintArrow()), transparent: true, roughness: 0.6 }), 2)
    for (const x of [-6.2, -4.4]) add(new PlaneGeometry(0.62, 0.62), arrowH, x, 0.012, hoZ, { rx: -Math.PI / 2, rz: Math.PI / 2, shadow: false })
  }
  poster(P.paintPoster('PASSENGERS\nONLY', 'Boarding pass and ID\nready, please.', 'plane'), 0.72, 0.96, CW.x0 + 0.03, 2.1, -6.0, Math.PI / 2)
  poster(X.paintWayfinding('Security', 'down'), 1.4, 0.44, CW.x0 + 0.03, 2.45, 0.2, Math.PI / 2)
  poster(X.paintCctv(), 0.5, 0.66, CW.x0 + 0.03, 2.1, 5.2, Math.PI / 2)
  poster(P.paintPoster('KEEP\nMOVING', 'Queue ahead. Have your\nbags ready for scanning.', 'cloud'), 0.72, 0.96, CW.x0 + 0.03, 2.1, 11.6, Math.PI / 2)
  poster(X.paintWayfinding('X-Ray', 'down'), 1.4, 0.44, CW.x0 + 0.03, 2.45, 14.2, Math.PI / 2)
  poster(X.paintCctv(), 0.5, 0.66, CW.x0 + 0.03, 2.1, 18.2, Math.PI / 2)
  extinguisher(CW.x0 + 0.1, -1.0, Math.PI / 2)
  extinguisher(CW.x0 + 0.1, 13.0, Math.PI / 2)
  bin(CW.x0 + 0.35, 1.2)
  bin(CW.x0 + 0.35, 7.0)
  plant(CW.x0 + 0.45, -9.6)
  plant(CW.x0 + 0.45, 20.5)
  // Floor arrows down the corridor.
  const arrowM = decal(new MeshStandardMaterial({ map: canvasTex(X.paintArrow()), transparent: true, roughness: 0.6 }), 2)
  for (const z of [-5, 0, 5, 10, 15]) add(new PlaneGeometry(0.62, 0.62), arrowM, L.corrX, 0.012, z, { rx: -Math.PI / 2, rz: Math.PI, shadow: false })
  // Dome CCTV mid-corridor.
  {
    const g = new Group()
    g.position.set(cx + 0.9, CH - 0.02, 6.0)
    root.add(g)
    add(new CylinderGeometry(0.16, 0.16, 0.04, 16), M.white, 0, 0, 0, { parent: g })
    add(new SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#101218', 0.1, 0.5), 0, -0.01, 0, { parent: g })
  }
  // Wall-mounted EXIT at the security end.
  {
    const exitMat = neon('#36ff7a', 2.4)
    exitMat.map = canvasTex(P.paintSign('EXIT', { w: 256, h: 96, bg: '#0a5a2a', fg: '#e8ffe8', px: 60 }))
    box(0.5, 0.2, 0.06, M.white, cx, 3.05, Z1 - 0.06, { shadow: false })
    add(new PlaneGeometry(0.46, 0.17), exitMat, cx, 3.05, Z1 - 0.095, { ry: Math.PI, shadow: false })
  }

  // ===== The waiting area ====================================================
  const lw = LG.x1 - LG.x0
  const ld = Z1 - LG.z0
  const lcx = (LG.x0 + LG.x1) / 2
  const lcz = (LG.z0 + Z1) / 2
  add(new PlaneGeometry(lw, ld), carpetM, lcx, 0.002, lcz, { rx: -Math.PI / 2, shadow: false }).receiveShadow = true
  add(uvScale(new PlaneGeometry(lw, ld), lw / 2.4, ld / 2.4), ceilM, lcx, HH, lcz, { rx: Math.PI / 2, shadow: false })
  solid(lw / 2 + 0.5, 0.5, ld / 2 + 0.5, lcx, -0.5, lcz)
  solid(lw / 2 + 0.5, 0.3, ld / 2 + 0.5, lcx, HH + 0.3, lcz)
  // Walls: north, south, plus the glass wall on the east.
  wall(lw + 0.6, HH, 0.3, lcx, HH / 2, LG.z0 - 0.15, wallM)
  wall(lw + 0.6, HH, 0.3, lcx, HH / 2, Z1 + 0.15, wallM)
  // Inside-face paint for the shared west wall (the security hall's right wall).
  {
    // The paint skin stops at the doorway to the security hall (it used to cover the opening and
    // make it look like a solid wall from this side): two full-height pieces + a strip over the head.
    const skinM = decal(wallM.clone())
    const oa = L.loungeDoorZ - 1.2
    const ob = L.loungeDoorZ + 1.2
    const piece = (z0, z1, y0, y1) => add(uvScale(new PlaneGeometry(z1 - z0, y1 - y0), (z1 - z0) / 2.4, (y1 - y0) / 2.4), skinM, LG.x0 + 0.008, (y0 + y1) / 2, (z0 + z1) / 2, { ry: Math.PI / 2, shadow: false })
    piece(LG.z0, oa, 0, HH)
    piece(ob, Z1, 0, HH)
    piece(oa, ob, 2.6, HH)
  }
  {
    // Split round the opening to the security hall (z 9.0 .. 11.4); ends are buried in the door trim.
    const oa = L.loungeDoorZ - 1.2
    const ob = L.loungeDoorZ + 1.2
    bandAlong(oa - LG.z0 - 0.05, LG.x0 + 0.016, (LG.z0 + 0.05 + oa) / 2, Math.PI / 2)
    bandAlong(Z1 - 0.05 - ob, LG.x0 + 0.016, (ob + Z1 - 0.05) / 2, Math.PI / 2)
  }
  bandAlong(lw - 0.1, lcx, LG.z0 + 0.014, 0)
  bandAlong(lw - 0.1, lcx, Z1 - 0.014, Math.PI)
  // East glass wall with the gate opening.
  const EX = LG.x1
  const gz = L.gateZ
  const gw = 1.3 // half width of the gate opening
  const sill = 0.85
  const topY = HH - 0.4
  const glassSeg = (z0, z1) => {
    const len = z1 - z0
    box(0.25, sill, len, wallM, EX + 0.12, sill / 2, (z0 + z1) / 2)
    solid(0.13, sill / 2, len / 2, EX + 0.12, sill / 2, (z0 + z1) / 2)
    box(0.18, 0.1, len, steelM, EX + 0.05, sill + 0.04, (z0 + z1) / 2, { shadow: false })
    const n = Math.max(1, Math.round(len / 2.2))
    for (let i = 0; i <= n; i++) box(0.1, topY - sill, 0.1, frameM, EX + 0.1, (topY + sill) / 2, z0 + (i / n) * len)
    add(new PlaneGeometry(len, topY - sill), glassM, EX + 0.1, (topY + sill) / 2, (z0 + z1) / 2, { ry: -Math.PI / 2, shadow: false }).renderOrder = 3
    solid(0.08, (topY - sill) / 2, len / 2, EX + 0.1, (topY + sill) / 2, (z0 + z1) / 2)
  }
  glassSeg(LG.z0, gz - gw)
  glassSeg(gz + gw, Z1)
  box(0.25, HH - topY, Z1 - LG.z0, wallM, EX + 0.12, (HH + topY) / 2, lcz)
  box(0.25, topY - 2.6 + 0.4, gw * 2, wallM, EX + 0.12, (topY + 2.6) / 2 - 0.2, gz)
  for (const s of [-1, 1]) box(0.14, 2.6, 0.14, frameM, EX + 0.1, 1.3, gz + s * gw)

  // Apron (outside, lower than the terminal floor), lit from the mast lights.
  const AY = -3.0
  const apronM = mat('#14171f', 0.92, 0)
  add(new PlaneGeometry(90, 70), apronM, EX + 45, AY, 14, { rx: -Math.PI / 2, shadow: false })
  const stripe = mat('#e8b923', 0.7)
  box(0.22, 0.02, 60, stripe, 33, AY + 0.012, 0, { shadow: false })
  box(0.22, 0.02, 24, stripe, 36.3, AY + 0.012, 28, { shadow: false })
  for (const z of [30, 34, 38, 42]) box(8, 0.02, 0.18, mat('#c9ced8', 0.7), 33, AY + 0.016, z, { shadow: false })
  box(0.3, 0.02, 40, mat('#d0222c', 0.7), EX + 3.2, AY + 0.012, 14, { shadow: false })
  // Apron wall under the terminal facade.
  box(0.5, 3.1, ld + 1, mat('#6e7686', 0.8), EX + 0.12, AY + 1.5, lcz)

  // The jet bridge from the gate opening to the aircraft door.
  const bridge = new Group()
  root.add(bridge)
  const BX0 = EX + 0.2
  const BX1 = L.planeX - 1.9 + 0.1
  const BL = BX1 - BX0
  const BXC = (BX0 + BX1) / 2
  const bw = gw * 2 - 0.1
  box(BL, 0.12, bw + 0.4, mat('#40485a', 0.6, 0.3), BXC, -0.06, gz)
  solid(BL / 2, 0.3, bw / 2 + 0.2, BXC, -0.3, gz)
  const tunnelM = mat('#d9dee8', 0.4, 0.3)
  for (const s of [-1, 1]) {
    box(BL, 2.35, 0.1, tunnelM, BXC, 1.17, gz + s * (bw / 2 + 0.05))
    solid(BL / 2, 1.3, 0.06, BXC, 1.3, gz + s * (bw / 2 + 0.05))
    // Window strip along each side.
    box(BL - 0.8, 0.5, 0.04, mat('#142036', 0.1, 0.6), BXC, 1.5, gz + s * (bw / 2 - 0.0))
    add(new PlaneGeometry(BL - 0.8, 0.46), neon('#6aa8ff', 0.7), BXC, 1.5, gz + s * (bw / 2 - 0.03), { ry: s > 0 ? Math.PI : 0, shadow: false })
  }
  box(BL, 0.12, bw + 0.4, tunnelM, BXC, 2.4, gz)
  solid(BL / 2, 0.2, bw / 2 + 0.2, BXC, 2.5, gz)
  for (let x = BX0 + 1.2; x < BX1 - 0.5; x += 2.4) {
    box(0.4, 0.04, 0.5, M.white, x, 2.33, gz, { shadow: false })
    add(new PlaneGeometry(0.34, 0.44), neon('#f4f8ff', 2), x, 2.3, gz, { rx: Math.PI / 2, shadow: false })
  }
  // Support legs with wheels and a yellow hazard stripe.
  for (const x of [BX0 + 3.5, BX1 - 1.0]) {
    for (const s of [-1, 1]) {
      box(0.18, -AY + 0.1, 0.18, mat('#e8b923', 0.5), x, AY / 2 - 0.02, gz + s * (bw / 2 + 0.05))
      add(new CylinderGeometry(0.28, 0.28, 0.2, 14), mat('#101114', 0.9), x, AY + 0.28, gz + s * (bw / 2 + 0.05), { rx: Math.PI / 2 })
    }
    box(0.18, 0.16, bw + 0.3, mat('#e8b923', 0.5), x, -0.2, gz)
  }
  // Accordion cab at the aircraft end + a closed rear wall with the cabin door glow.
  const cabin = mat('#fbe3a8', 0.6)
  box(0.2, 2.35, bw + 0.34, mat('#222834', 0.6), BX1 + 0.05, 1.17, gz)
  const doorGlow = neon('#ffd98a', 1.4)
  doorGlow.userData.unique = true
  add(new PlaneGeometry(bw - 0.3, 2.0), doorGlow, BX1 - 0.06, 1.15, gz, { ry: -Math.PI / 2, shadow: false })
  solid(0.14, 1.3, bw / 2 + 0.2, BX1 + 0.06, 1.3, gz)
  void cabin
  // Gate-side door frame + sign (state painted live).
  const gateC = P.canvas(512, 160)
  X.paintGateSign(gateC, 'closed')
  const gateTex = canvasTex(gateC)
  const gateMat = decal(new MeshBasicMaterial({ map: gateTex, toneMapped: false }))
  gateMat.color.setScalar(1.2)
  box(2.2, 0.62, 0.1, M.navy, EX - 0.1, 3.05, gz, { r: 0.02 })
  add(new PlaneGeometry(2.1, 0.52), gateMat, EX - 0.16, 3.05, gz, { ry: -Math.PI / 2, shadow: false })

  // --- Airliner parked on the stand: nose to +z side of the bridge, door level with the bridge ---
  const plane = new Group()
  plane.position.set(L.planeX, 0.35, 8 + 18)
  root.add(plane)
  const fus = mat('#eef2f8', 0.35, 0.15)
  const blue = mat('#1d4ed8', 0.4, 0.1)
  const livery = decal(mat('#1d4ed8', 0.4, 0.1, { side: DoubleSide }), 2)
  const body = add(new CylinderGeometry(1.9, 1.9, 30, 28), fus, 0, 0, 0, { parent: plane, rx: Math.PI / 2 })
  void body
  add(new SphereGeometry(1.9, 24, 14), fus, 0, 0, -15, { parent: plane }).scale.set(1, 1, 1.5)
  const tail = add(new ConeGeometry(1.9, 7, 24), fus, 0, 0.45, 18.5, { parent: plane, rx: -Math.PI / 2 })
  tail.scale.set(1, 1, 0.6)
  // Livery band + windows.
  add(new CylinderGeometry(1.915, 1.915, 29.5, 20, 1, true, Math.PI / 2 - 0.3, 0.22), livery, 0, 0, 0, { parent: plane, rx: Math.PI / 2, shadow: false })
  add(new CylinderGeometry(1.915, 1.915, 29.5, 20, 1, true, -Math.PI / 2 + 0.08, 0.22), livery, 0, 0, 0, { parent: plane, rx: Math.PI / 2, shadow: false })
  const winM = decal(neon('#ffe2a1', 1.3), 2)
  // Windows are short arcs of the hull itself (radius a touch larger), so they follow its curve.
  const winArcE = new CylinderGeometry(1.922, 1.922, 0.28, 8, 1, true, Math.PI / 2 + 0.29 - 0.1, 0.2)
  const winArcW = new CylinderGeometry(1.922, 1.922, 0.28, 8, 1, true, -Math.PI / 2 - 0.29 - 0.1, 0.2)
  for (let i = 0; i < 26; i++) {
    const z = -9.5 + i * 0.78
    for (const s of [-1, 1]) {
      if (s < 0 && Math.abs(z - (gz - plane.position.z)) < 1.2) continue // door gap
      add(s > 0 ? winArcE : winArcW, winM, 0, 0, z, { parent: plane, rx: Math.PI / 2, shadow: false })
    }
  }
  // Cockpit windows.
  add(new PlaneGeometry(1.1, 0.32), mat('#10151f', 0.1, 0.8), 0, 0.8, -16.55, { parent: plane, rx: -0.5, shadow: false })
  // Cabin door on the left (west) side, right where the bridge ends.
  box(0.1, 2.1, 1.1, mat('#d7dce6', 0.4, 0.3), -1.9, -0.25, gz - plane.position.z, { parent: plane })
  add(new PlaneGeometry(0.9, 1.9), doorGlow, -1.96, -0.25, gz - plane.position.z, { parent: plane, ry: -Math.PI / 2, shadow: false })
  // Wings, engines, tail fin and stabilisers.
  const wingM = mat('#dfe4ee', 0.4, 0.2)
  for (const s of [-1, 1]) {
    const wing = box(13, 0.28, 4.6, wingM, s * 7.5, -0.7, 4.5, { parent: plane })
    wing.rotation.y = s * 0.55
    wing.rotation.z = s * -0.06
    const eng = add(new CylinderGeometry(0.62, 0.55, 2.8, 18), mat('#c9ced8', 0.3, 0.6), s * 5.2, -1.4, 0.4, { parent: plane, rx: Math.PI / 2 })
    void eng
    add(new CylinderGeometry(0.46, 0.46, 0.08, 16), mat('#07080c', 0.6), s * 5.2, -1.4, -1.0, { parent: plane, rx: Math.PI / 2, shadow: false })
    const stab = box(5.2, 0.16, 1.9, wingM, s * 2.8, 0.7, 19.5, { parent: plane })
    stab.rotation.y = s * 0.5
    const tip = add(new SphereGeometry(0.1, 8, 6), neon(s < 0 ? '#ff2a2a' : '#2aff6a', 3), s * 13.6, -0.35, 8.6, { parent: plane, shadow: false })
    void tip
  }
  const fin = box(0.28, 5.2, 4.2, blue, 0, 4.2, 18.4, { parent: plane })
  fin.rotation.x = 0.32
  // Landing gear.
  const gearM = mat('#1c1f27', 0.7, 0.4)
  const wheelM = mat('#0d0e12', 0.95)
  const gear = (x, z) => {
    box(0.14, 1.9, 0.14, gearM, x, -2.55, z, { parent: plane })
    for (const s of [-1, 1]) add(new CylinderGeometry(0.4, 0.4, 0.3, 14), wheelM, x + s * 0.32, -3.35, z, { parent: plane, rz: Math.PI / 2 })
  }
  gear(0, -11.2)
  gear(-1.2, 3.2)
  gear(1.2, 3.2)
  // Beacons (blink) and a belly strobe.
  const beaconM = neon('#ff2a2a', 4)
  beaconM.userData.unique = true
  const beacon = add(new SphereGeometry(0.12, 10, 8), beaconM, 0, 2.0, 0.5, { parent: plane, shadow: false })
  beacon.userData.dynamic = true
  const strobeM = neon('#f4fbff', 5)
  strobeM.userData.unique = true
  const strobe = add(new SphereGeometry(0.1, 10, 8), strobeM, 0, 0.1, 14.5, { parent: plane, shadow: false })
  strobe.userData.dynamic = true
  const beaconGlowM = new MeshBasicMaterial({ map: poolTex, color: '#ff2a2a', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false })
  const beaconGlow = add(new PlaneGeometry(2.2, 2.2), beaconGlowM, 0, 2.1, 0.5, { parent: plane, ry: Math.PI / 2, shadow: false })
  beaconGlow.userData.dynamic = true

  // Apron life: a baggage tug with carts and an amber beacon, mast lights, a fuel truck.
  const tug = new Group()
  tug.position.set(EX + 9, AY, 4)
  tug.userData.dynamic = true
  root.add(tug)
  box(1.0, 0.6, 1.8, mat('#d98a1c', 0.5), 0, 0.55, 0, { parent: tug, r: 0.05 })
  box(0.9, 0.5, 0.8, mat('#2a3550', 0.3, 0.2), 0, 1.0, -0.3, { parent: tug, r: 0.05 })
  for (const [x, z] of [[-0.5, -0.6], [0.5, -0.6], [-0.5, 0.6], [0.5, 0.6]]) add(new CylinderGeometry(0.22, 0.22, 0.18, 12), wheelM, x, 0.22, z, { parent: tug, rz: Math.PI / 2 })
  const tugBeaconM = neon('#ffae1a', 3)
  tugBeaconM.userData.unique = true
  const tugBeacon = add(new SphereGeometry(0.09, 8, 6), tugBeaconM, 0, 1.35, -0.3, { parent: tug, shadow: false })
  tugBeacon.userData.dynamic = true
  for (let i = 1; i <= 2; i++) {
    box(1.1, 0.12, 1.6, mat('#58617a', 0.5), 0, 0.42, 1.9 * i + 0.3, { parent: tug })
    box(0.9, 0.5, 1.3, mat('#a9b2d6', 0.4, 0.2), 0, 0.75, 1.9 * i + 0.3, { parent: tug, r: 0.04 })
    for (const s of [-0.5, 0.5]) add(new CylinderGeometry(0.2, 0.2, 0.14, 10), wheelM, s, 0.2, 1.9 * i + 0.3, { parent: tug, rz: Math.PI / 2 })
  }
  const fuel = new Group()
  fuel.position.set(EX + 22, AY, -3)
  root.add(fuel)
  box(2.2, 1.0, 5.5, mat('#e8eaf0', 0.5), 0, 1.0, 0, { parent: fuel, r: 0.05 })
  add(new CylinderGeometry(0.95, 0.95, 4.6, 18), mat('#e8eaf0', 0.35, 0.4), 0, 1.9, 0.3, { parent: fuel, rx: Math.PI / 2 })
  box(2.0, 1.3, 1.3, mat('#d0222c', 0.5), 0, 0.9, -3.2, { parent: fuel, r: 0.05 })
  for (const [x, z] of [[-1, -3], [1, -3], [-1, 1.5], [1, 1.5]]) add(new CylinderGeometry(0.45, 0.45, 0.3, 12), wheelM, x, 0.45, z, { parent: fuel, rz: Math.PI / 2 })
  const mastHead = neon('#fff4d6', 3)
  const mastGlowM = new MeshBasicMaterial({ map: poolTex, color: '#fff0cc', transparent: true, opacity: 0.45, blending: AdditiveBlending, depthWrite: false })
  for (const [x, z] of [[EX + 12, -6], [EX + 12, 26], [EX + 40, -6], [EX + 40, 30]]) {
    box(0.22, 12 + 3, 0.22, mat('#4d5465', 0.5, 0.6), x, AY + 7.5, z)
    box(1.6, 0.3, 0.4, darkM, x, AY + 14.9, z)
    for (let i = -1; i <= 1; i++) add(new PlaneGeometry(0.4, 0.2), mastHead, x + i * 0.5, AY + 14.72, z, { rx: Math.PI / 2, shadow: false })
    add(new PlaneGeometry(14, 14), mastGlowM, x, AY + 0.03, z, { rx: -Math.PI / 2, shadow: false })
  }
  // Taxiway edge lights, a control tower and the skyline far away, and the moon.
  const blueLight = neon('#2a6bff', 3)
  const whiteLight = neon('#fff4d6', 2.4)
  for (let z = -20; z < 60; z += 5) {
    box(0.14, 0.14, 0.14, blueLight, EX + 55, AY + 0.1, z, { shadow: false })
    box(0.14, 0.14, 0.14, whiteLight, EX + 58, AY + 0.1, z + 2.5, { shadow: false })
  }
  const tower = new Group()
  tower.position.set(EX + 82, AY, -20)
  root.add(tower)
  box(2.6, 22, 2.6, mat('#2b303c', 0.7), 0, 11, 0, { parent: tower })
  box(5.4, 2.6, 5.4, mat('#10141f', 0.4, 0.4), 0, 23.3, 0, { parent: tower })
  add(new PlaneGeometry(5, 1.8), neon('#9fd0ff', 1.1), 0, 23.3, 2.72, { parent: tower, shadow: false })
  add(new PlaneGeometry(5, 1.8), neon('#9fd0ff', 1.1), -2.72, 23.3, 0, { parent: tower, ry: -Math.PI / 2, shadow: false })
  box(0.1, 3, 0.1, steelM, 0, 26.2, 0, { parent: tower })
  const skyC = P.canvas(1024, 256)
  {
    const g = skyC.getContext('2d')
    g.fillStyle = '#04060f'
    g.fillRect(0, 0, 1024, 256)
    g.fillStyle = '#080c18'
    for (let i = 0; i < 40; i++) g.fillRect(i * 26, 256 - 40 - ((i * 53) % 90), 22, 200)
    for (let i = 0; i < 380; i++) {
      g.fillStyle = (i * 7) % 5 ? '#ffd27a' : '#8fd0ff'
      g.fillRect((i * 97) % 1024, 100 + ((i * 41) % 150), 2, 2)
    }
  }
  const skyline = new Mesh(new PlaneGeometry(220, 55), new MeshBasicMaterial({ map: canvasTex(skyC), toneMapped: false }))
  skyline.position.set(EX + 118, AY + 26, 14)
  skyline.rotation.y = -Math.PI / 2
  root.add(skyline)
  const moon = new Mesh(new SphereGeometry(5, 18, 12), neon('#dfe8ff', 1.1))
  moon.position.set(EX + 112, 38, 70)
  root.add(moon)

  // --- Seating: rows facing the glass ---
  const seats = []
  const rowXs = [11.8, 14.0, 16.2]
  const seatZ0 = 13.4
  for (let r = 0; r < rowXs.length; r++) {
    const x = rowXs[r]
    for (let i = 0; i < 9; i++) {
      const z = seatZ0 + i * 0.72
      seats.push({ x, z, row: r, idx: i, taken: false })
      const g = new Group()
      g.position.set(x, 0, z)
      g.rotation.y = Math.PI / 2
      root.add(g)
      box(0.56, 0.08, 0.52, seatM, 0, 0.46, 0, { parent: g, r: 0.03 })
      const back = box(0.56, 0.55, 0.07, seatM, 0, 0.78, -0.25, { parent: g, r: 0.03 })
      back.rotation.x = -0.12
      if (i % 3 !== 2) for (const s of [0.3]) box(0.04, 0.2, 0.4, M.steelDark, s, 0.6, -0.02, { parent: g })
    }
    box(0.5, 0.05, 9 * 0.72 + 0.1, M.steelDark, x - 0.02, 0.3, seatZ0 + 4 * 0.72)
    solid(0.3, 0.45, (9 * 0.72) / 2, x, 0.45, seatZ0 + 4 * 0.72)
    // A small side table with a charging post every third row.
    if (r === 1) {
      box(0.5, 0.05, 0.5, M.deskTop, x + 0.45, 0.58, seatZ0 - 0.7, { r: 0.01 })
      box(0.06, 0.58, 0.06, M.steelDark, x + 0.45, 0.29, seatZ0 - 0.7)
    }
  }
  // Hard-case luggage left by seats (decor).
  for (const [x, z, c] of [[13.2, 14.2, '#7a4a26'], [15.8, 17.6, '#2b3a67'], [13.0, 18.6, '#3d3d44']]) {
    const b = box(0.5, 0.36, 0.2, mat(c, 0.45, 0.1), x, 0.19, z, { r: 0.04 })
    b.rotation.y = 0.6
    box(0.02, 0.2, 0.02, M.steel, x - 0.2, 0.46, z)
  }

  // --- North wall: departures board, vending machines, water fountain, notices ---
  const depC = P.canvas(1024, 420)
  X.paintDepartures(depC)
  const depTex = canvasTex(depC)
  const depMat = decal(new MeshBasicMaterial({ map: depTex, toneMapped: false }))
  depMat.color.setScalar(1.15)
  box(4.0, 1.75, 0.14, M.black, 17.0, 3.0, LG.z0 + 0.08, { r: 0.03 })
  add(new PlaneGeometry(3.88, 1.6), depMat, 17.0, 3.0, LG.z0 + 0.16, { shadow: false })
  for (const s of [-1.6, 1.6]) box(0.04, 0.4, 0.04, M.steelDark, 17.0 + s, 3.95, LG.z0 + 0.1, { shadow: false })
  const vendC = X.paintVending(4)
  const vendMat = decal(new MeshBasicMaterial({ map: canvasTex(vendC), toneMapped: false }))
  vendMat.color.setScalar(0.95)
  for (const [x, c] of [[11.6, '#c0262f'], [12.75, '#1d4ed8']]) {
    box(1.0, 1.95, 0.8, mat(c, 0.4, 0.2), x, 0.98, LG.z0 + 0.45, { r: 0.04 })
    add(new PlaneGeometry(0.72, 1.08), vendMat, x - 0.08, 1.12, LG.z0 + 0.855, { shadow: false })
    box(0.18, 0.5, 0.03, M.black, x + 0.32, 1.15, LG.z0 + 0.86, { shadow: false })
    box(0.76, 0.16, 0.03, M.black, x - 0.08, 0.28, LG.z0 + 0.86, { shadow: false })
    add(new PlaneGeometry(0.6, 0.3), neon('#ffffff', 1.4), x - 0.08, 1.92, LG.z0 + 0.862, { shadow: false })
  }
  solid(1.1, 1.0, 0.45, 12.2, 1.0, LG.z0 + 0.45)
  box(0.5, 0.9, 0.4, M.steel, 14.3, 0.45, LG.z0 + 0.25, { r: 0.04 })
  box(0.3, 0.08, 0.2, M.black, 14.3, 0.96, LG.z0 + 0.3)
  poster(X.paintContraband(), 1.5, 0.94, 20.0, 2.1, LG.z0 + 0.03, 0)
  poster(P.paintPoster('FREE\nWI-FI', 'Network: GreyWater-Guest\nNo password needed.', 'cloud'), 0.72, 0.96, 9.9, 2.2, LG.z0 + 0.03, 0)
  bin(10.6, LG.z0 + 0.32)
  plant(21.2, LG.z0 + 0.6)
  plant(9.9, Z1 - 0.6)
  extinguisher(LG.x0 + 0.1, 8.1, Math.PI / 2)
  // West wall: arrow signage + clock.
  hangSign('Gate 1', LG.x0 + 1.2, 3.6, LG.z0 + 1.6, Math.PI / 2, 0.35, 1.6)
  const clock = new Group()
  clock.position.set(LG.x0 + 0.06, 3.0, 13.2)
  clock.rotation.y = Math.PI / 2
  root.add(clock)
  add(new CylinderGeometry(0.34, 0.34, 0.06, 28), M.black, 0, 0, 0.02, { parent: clock, rx: Math.PI / 2 })
  add(new PlaneGeometry(0.6, 0.6), decal(new MeshStandardMaterial({ map: canvasTex(P.paintClockFace(256)), roughness: 0.3 })), 0, 0, 0.056, { parent: clock, shadow: false })

  // --- South wall: the Night Owl cafe ---
  {
    const cafe = new Group()
    cafe.position.set(18.2, 0, Z1 - 0.45)
    cafe.rotation.y = Math.PI
    root.add(cafe)
    box(3.6, 1.0, 0.8, mat('#5a3420', 0.6), 0, 0.5, 0, { parent: cafe, r: 0.03 })
    box(3.7, 0.06, 0.95, mat('#d8cbb0', 0.35), 0, 1.03, 0.04, { parent: cafe, r: 0.015 })
    box(1.2, 0.6, 0.6, mat('#6a6f7c', 0.3, 0.8), -1.0, 1.36, -0.05, { parent: cafe, r: 0.04 })
    add(new CylinderGeometry(0.08, 0.07, 0.18, 14), mat('#e8e8ee', 0.4), -1.2, 1.15, 0.28, { parent: cafe })
    box(1.4, 0.5, 0.4, mat('#cfe6ff', 0.05, 0.1, { transparent: true, opacity: 0.35 }), 0.9, 1.3, 0.2, { parent: cafe })
    for (let i = 0; i < 4; i++) box(0.22, 0.1, 0.18, mat(['#d9a05b', '#c78a45', '#e0b070', '#b57a3a'][i], 0.7), 0.5 + i * 0.28, 1.12, 0.2, { parent: cafe, r: 0.04 })
    add(new PlaneGeometry(1.9, 0.95), decal(new MeshBasicMaterial({ map: canvasTex(X.paintMenu()), toneMapped: false })), 0.3, 2.35, -0.365, { parent: cafe, shadow: false })
    box(2.0, 1.05, 0.08, M.black, 0.3, 2.35, -0.42, { parent: cafe })
    const cafeSign = neon('#ffc766', 2.0)
    cafeSign.map = canvasTex(P.paintSign('CAFE', { w: 256, h: 96, bg: '#3a1e0e', fg: '#ffd9a0', px: 60 }))
    add(new PlaneGeometry(1.0, 0.375), cafeSign, -1.3, 2.9, -0.36, { parent: cafe, shadow: false })
    for (const x of [-0.5, 0.9]) {
      box(0.4, 0.06, 0.4, mat('#40485a', 0.5), x, 0.7, 1.4, { parent: cafe })
      box(0.06, 0.7, 0.06, M.steelDark, x, 0.35, 1.4, { parent: cafe })
    }
    solid(1.85, 0.55, 0.5, 18.2, 0.55, Z1 - 0.45)
  }

  // --- The gate desk with its agent, queue posts ---
  const desk = new Group()
  desk.position.set(EX - 1.9, 0, gz + 2.4)
  desk.rotation.y = -Math.PI / 2
  root.add(desk)
  box(2.4, 1.0, 0.7, M.desk, 0, 0.5, 0, { parent: desk, r: 0.03 })
  box(2.5, 0.06, 0.8, M.deskTop, 0, 1.03, 0.02, { parent: desk, r: 0.015 })
  box(2.0, 0.05, 0.02, M.blue, 0, 0.7, 0.36, { parent: desk, shadow: false })
  for (const x of [-0.6, 0.5]) {
    box(0.5, 0.34, 0.04, M.black, x, 1.28, -0.05, { parent: desk, r: 0.01 })
    box(0.05, 0.22, 0.04, M.black, x, 1.14, -0.05, { parent: desk })
  }
  box(0.22, 0.06, 0.2, M.black, 1.0, 1.08, 0.1, { parent: desk, r: 0.02 })
  add(new PlaneGeometry(0.1, 0.1), neon('#3dff6e', 3), 1.0, 1.115, 0.1, { parent: desk, rx: -Math.PI / 2, shadow: false })
  solid(0.4, 0.55, 1.25, EX - 1.9, 0.55, gz + 2.4)
  const agent = buildFigure({
    gear: 'headset',
    kit: 'none',
    prop: 'none',
    civilian: false,
    face: 'normal',
    hairStyle: 'bun',
    colors: { shirt: '#f4f6fa', jacket: '#1d4ed8', top: 'jacket', pants: '#111827', skin: '#e0ac69', hair: '#1b1b1b', scarf: '#e9c46a', lashes: true, lip: '#b3262e', earrings: true, eyes: '#5a3a1e', blush: true, smile: 'smile', tie: undefined },
  })
  const agentAnim = makeAnimator(agent)
  const agentLife = makeLife(agent, { persona: 'cheerful', onSound: (name) => sfx[name]?.(1.15, Math.max(0.15, hearAgent())) })
  agent.position.set(EX - 1.2, 0, gz + 2.4)
  agent.rotation.y = -Math.PI / 2
  agent.userData.dynamic = true
  root.add(agent)
  const hearAgent = () => Math.max(0, 1 - Math.hypot(agent.position.x - passengerAudio.px, agent.position.z - passengerAudio.pz) / 24) ** 1.6
  // Retractable-belt posts funnelling to the door.
  for (const [x, z] of [[EX - 3.4, gz - 1.4], [EX - 3.4, gz + 1.4], [EX - 2.0, gz - 1.4], [EX - 2.0, gz + 0.5]]) {
    box(0.3, 0.04, 0.3, M.steelDark, x, 0.02, z)
    box(0.09, 0.92, 0.09, M.white, x, 0.5, z)
    solid(0.06, 0.5, 0.06, x, 0.5, z)
  }
  for (const [x0, z0, x1, z1] of [[EX - 3.4, gz - 1.4, EX - 2.0, gz - 1.4], [EX - 3.4, gz + 1.4, EX - 2.0, gz + 0.5]]) {
    const len = Math.hypot(x1 - x0, z1 - z0)
    const s = box(0.025, 0.08, len, mat('#15161b', 0.7), (x0 + x1) / 2, 0.86, (z0 + z1) / 2, { shadow: false })
    s.rotation.y = Math.atan2(x1 - x0, z1 - z0)
  }

  // --- Lighting: ceiling panels with fake pools, two real lights ---
  for (const z of [9.6, 14.3, 19.0]) for (const x of [12.0, 16.5, 20.2]) lightPanel(x, HH, z, 3.0)
  const lights = []
  for (const [x, z] of [[13.2, 12.4], [18.6, 15.8]]) {
    const l = new PointLight('#eaf1ff', 9, 13, 1.4)
    l.position.set(x, HH - 0.4, z)
    root.add(l)
    lights.push(l)
  }

  // --- Threshold plates: a brushed strip across each wall-thickness gap in a doorway floor ---
  {
    const plate = mat('#aeb6c6', 0.3, 0.85)
    const strip = (x, z, along) => {
      const w = along === 'z' ? 0.32 : 2.4
      const d = along === 'z' ? 2.4 : 0.32
      box(w, 0.02, d, plate, x, 0.0, z, { shadow: false })
      // Two rubber inserts so it reads as a real transition strip.
      for (const o of [-0.09, 0.09]) box(along === 'z' ? 0.03 : 2.3, 0.026, along === 'z' ? 2.3 : 0.03, mat('#15171d', 0.8), x + (along === 'z' ? o : 0), 0.0, z + (along === 'z' ? 0 : o), { shadow: false })
    }
    strip(R.maxX + T / 2, L.loungeDoorZ, 'z') // security hall -> waiting area
    strip(R.minX - T / 2, L.entryZ, 'z') // corridor -> security hall
    strip(R.minX - T / 2, L.hallOpenZ, 'z') // check-in hall -> corridor
  }

  // --- Doorway trim: lounge opening (west wall), "Waiting Area" sign ---
  for (const s of [-1, 1]) box(0.05, 2.6, 0.07, mat('#c4c9d4', 0.55, 0.2), LG.x0 + 0.03, 1.3, L.loungeDoorZ + s * 1.23, { shadow: false })
  box(2.5, 0.07, 0.05, mat('#c4c9d4', 0.55, 0.2), LG.x0 + 0.03, 2.585, L.loungeDoorZ, { shadow: false }) // head trim

  // ===== Outside the entrance: canopy, sidewalk, road, lamps, a taxi and passing traffic =====
  const street = (() => {
    const SZ0 = H.minZ - T // wall outer face (-21.3)
    const sw = P.tex(P.paintVinyl(512, 77, '#80879a', 6), { repeat: [9, 3] })
    const walkM = mat('#ffffff', 0.85, 0, { map: sw })
    const roadM = mat('#16181f', 0.95)
    const concrete = mat('#9aa1b0', 0.8)
    const whiteLine = mat('#e9edf4', 0.7)
    const yellowLine = mat('#e8b923', 0.7)
    const wheel = mat('#0d0e12', 0.95)
    const SWD = 6.4 // sidewalk depth
    const roadZ0 = SZ0 - SWD - 0.3
    // Sidewalk (slightly below the hall floor), kerb, road.
    add(new PlaneGeometry(60, SWD), walkM, 0, -0.012, SZ0 - SWD / 2, { rx: -Math.PI / 2, shadow: false }).receiveShadow = true
    solid(30, 0.5, SWD / 2 + 0.1, 0, -0.5, SZ0 - SWD / 2)
    box(60, 0.16, 0.3, concrete, 0, -0.08, SZ0 - SWD - 0.15)
    add(new PlaneGeometry(60, 22), roadM, 0, -0.16, roadZ0 - 11, { rx: -Math.PI / 2, shadow: false })
    for (let x = -28; x < 29; x += 4) box(1.8, 0.012, 0.16, yellowLine, x, -0.152, roadZ0 - 6.2, { shadow: false })
    box(60, 0.012, 0.14, whiteLine, 0, -0.152, roadZ0 - 0.7, { shadow: false })
    // Zebra crossing in front of the doors.
    for (let i = -4; i <= 4; i++) box(0.5, 0.012, 3.2, whiteLine, i * 0.9, -0.151, roadZ0 - 2.2, { shadow: false })
    // Canopy over the doors on two round columns, with downlights and an LED edge.
    box(12, 0.22, 4.6, mat('#2a3042', 0.5, 0.4), 0, 3.5, SZ0 - 2.3)
    box(12.1, 0.05, 0.07, neon('#6aa8ff', 2.2), 0, 3.43, SZ0 - 4.64, { shadow: false })
    for (const x of [-5.6, 5.6]) {
      add(new CylinderGeometry(0.14, 0.14, 3.4, 16), steelM, x, 1.7, SZ0 - 4.2)
      solid(0.16, 1.7, 0.16, x, 1.7, SZ0 - 4.2)
    }
    const downM = neon('#fff1cf', 2.6)
    for (const x of [-4, -1.3, 1.3, 4]) {
      box(0.34, 0.03, 0.34, M.white, x, 3.375, SZ0 - 2.4, { shadow: false })
      add(new PlaneGeometry(0.28, 0.28), downM, x, 3.355, SZ0 - 2.4, { rx: Math.PI / 2, shadow: false })
      add(new PlaneGeometry(4.6, 4.6), poolM, x, -0.004, SZ0 - 2.4, { rx: -Math.PI / 2, shadow: false })
    }
    // Bollards, benches, bins and planters on the walk.
    for (const x of [-3.2, -1.8, 1.8, 3.2]) {
      add(new CylinderGeometry(0.1, 0.1, 0.9, 12), steelM, x, 0.45, SZ0 - 4.3)
      add(new CylinderGeometry(0.1, 0.1, 0.05, 12), neon('#ffcf5a', 1.6), x, 0.9, SZ0 - 4.3)
    }
    for (const x of [-8, 8]) {
      box(1.8, 0.07, 0.5, mat('#6b4a2a', 0.7), x, 0.5, SZ0 - 3.2)
      for (const s of [-0.75, 0.75]) box(0.07, 0.5, 0.45, M.steelDark, x + s, 0.25, SZ0 - 3.2)
      box(1.8, 0.45, 0.06, mat('#6b4a2a', 0.7), x, 0.8, SZ0 - 3.43)
    }
    bin(-10.5, SZ0 - 2.2)
    bin(10.5, SZ0 - 2.2)
    plant(-6.8, SZ0 - 1.0, 1.2)
    plant(6.8, SZ0 - 1.0, 1.2)
    // Street lamps along the kerb with soft pools on the tarmac.
    const lampM = neon('#ffe9b8', 3)
    const lampGlow = new MeshBasicMaterial({ map: poolTex, color: '#ffd89a', transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false })
    for (const x of [-18, -6, 6, 18]) {
      box(0.16, 6.2, 0.16, mat('#2f3544', 0.5, 0.6), x, 3.1, SZ0 - SWD - 0.25)
      box(0.1, 0.1, 1.2, mat('#2f3544', 0.5, 0.6), x, 6.15, SZ0 - SWD - 0.85)
      box(0.5, 0.1, 0.3, darkM, x, 6.1, SZ0 - SWD - 1.35)
      add(new PlaneGeometry(0.44, 0.24), lampM, x, 6.04, SZ0 - SWD - 1.35, { rx: Math.PI / 2, shadow: false })
      add(new PlaneGeometry(10, 10), lampGlow, x, -0.01, SZ0 - SWD - 1.35, { rx: -Math.PI / 2, shadow: false }).renderOrder = 1
      const halo = add(new PlaneGeometry(2.2, 2.2), lampGlow, x, 6.0, SZ0 - SWD - 1.35, { shadow: false })
      halo.material = lampGlow
    }
    // A parked taxi.
    const taxi = new Group()
    taxi.position.set(11.5, -0.16, roadZ0 - 8.5)
    root.add(taxi)
    const tY = mat('#e8b923', 0.4, 0.2)
    box(4.2, 0.7, 1.8, tY, 0, 0.7, 0, { parent: taxi, r: 0.1 })
    box(2.3, 0.6, 1.6, tY, -0.1, 1.3, 0, { parent: taxi, r: 0.12 })
    box(2.05, 0.46, 1.64, mat('#10151f', 0.1, 0.5), -0.1, 1.3, 0, { parent: taxi })
    box(0.5, 0.18, 0.3, neon('#fff0b0', 2), -0.1, 1.72, 0, { parent: taxi, shadow: false })
    box(0.05, 0.14, 1.78, mat('#15161b', 0.6), 2.1, 0.5, 0, { parent: taxi })
    for (const [x, z] of [[1.3, 0.9], [-1.3, 0.9], [1.3, -0.9], [-1.3, -0.9]]) add(new CylinderGeometry(0.36, 0.36, 0.26, 16), wheel, x, 0.36, z, { parent: taxi, rx: Math.PI / 2 })
    for (const z of [-0.6, 0.6]) add(new PlaneGeometry(0.28, 0.14), neon('#fff6d8', 2.4), 2.11, 0.75, z, { parent: taxi, ry: Math.PI / 2, shadow: false })
    for (const z of [-0.65, 0.65]) add(new PlaneGeometry(0.28, 0.12), neon('#ff2a2a', 2.2), -2.11, 0.8, z, { parent: taxi, ry: -Math.PI / 2, shadow: false })
    // Passing traffic: a car that drives the road on a loop, headlights throwing light ahead.
    const car = new Group()
    car.userData.dynamic = true
    root.add(car)
    const carBody = mat('#3a4a78', 0.35, 0.3)
    box(4.0, 0.62, 1.7, carBody, 0, 0.65, 0, { parent: car, r: 0.1 })
    box(2.1, 0.55, 1.5, carBody, -0.2, 1.2, 0, { parent: car, r: 0.12 })
    box(1.9, 0.4, 1.54, mat('#10151f', 0.1, 0.5), -0.2, 1.2, 0, { parent: car })
    for (const [x, z] of [[1.25, 0.85], [-1.25, 0.85], [1.25, -0.85], [-1.25, -0.85]]) add(new CylinderGeometry(0.34, 0.34, 0.24, 14), wheel, x, 0.34, z, { parent: car, rx: Math.PI / 2 })
    for (const z of [-0.6, 0.6]) add(new PlaneGeometry(0.28, 0.14), neon('#fff6d8', 3), 2.01, 0.7, z, { parent: car, ry: Math.PI / 2, shadow: false })
    for (const z of [-0.6, 0.6]) add(new PlaneGeometry(0.26, 0.12), neon('#ff2a2a', 2.6), -2.01, 0.72, z, { parent: car, ry: -Math.PI / 2, shadow: false })
    const beam = add(new PlaneGeometry(7, 3), new MeshBasicMaterial({ map: poolTex, color: '#fff2c8', transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false }), 5.5, -0.0, 0, { parent: car, rx: -Math.PI / 2, shadow: false })
    beam.position.y = 0.02
    // The far skyline and the moon behind the street.
    const skyC2 = P.canvas(1024, 256)
    {
      const g = skyC2.getContext('2d')
      g.fillStyle = '#050813'
      g.fillRect(0, 0, 1024, 256)
      g.fillStyle = '#0a0f1e'
      for (let i = 0; i < 44; i++) g.fillRect(i * 24, 256 - 30 - ((i * 61) % 120), 20, 200)
      for (let i = 0; i < 420; i++) {
        g.fillStyle = (i * 7) % 5 ? '#ffd27a' : '#8fd0ff'
        g.fillRect((i * 89) % 1024, 70 + ((i * 47) % 180), 2, 2)
      }
    }
    const sky = new Mesh(new PlaneGeometry(240, 60), new MeshBasicMaterial({ map: canvasTex(skyC2), toneMapped: false }))
    sky.position.set(0, 26, roadZ0 - 30)
    root.add(sky)
    const moonS = new Mesh(new SphereGeometry(5, 18, 12), neon('#dfe8ff', 1.1))
    moonS.position.set(-40, 48, roadZ0 - 60)
    root.add(moonS)
    let carT = 3
    return {
      update(dt) {
        carT += dt
        const cycle = 16
        const u = (carT % cycle) / cycle
        car.position.set(36 - u * 72, -0.16, roadZ0 - 3.1)
        car.rotation.y = Math.PI
        car.visible = u > 0.02 && u < 0.98
      },
    }
  })()

  // ===== Extra detail: corridor furniture and fittings =====
  const wheelBlack = mat('#0d0e12', 0.95)
  const brushedStrip = mat('#b9c0cc', 0.3, 0.8)
  const wood2 = mat('#6b4a2a', 0.7)
  {
    const wood = mat('#6b4a2a', 0.7)
    const sanitizer = (z) => {
      const g = new Group()
      g.position.set(R.minX - T - 0.04, 0, z)
      g.rotation.y = -Math.PI / 2
      root.add(g)
      box(0.16, 0.34, 0.1, M.white, 0, 1.25, 0, { parent: g, r: 0.03 })
      box(0.05, 0.05, 0.08, mat('#1d4ed8', 0.4), 0, 1.07, 0.06, { parent: g })
      box(0.12, 0.1, 0.012, mat('#1d4ed8', 0.5), 0, 1.3, 0.056, { parent: g, shadow: false })
    }
    sanitizer(-2.0)
    sanitizer(12.0)
    // Benches along the building side of the corridor.
    for (const z of [-4.6, 10.4]) {
      const g = new Group()
      g.position.set(R.minX - T - 0.28, 0, z)
      g.rotation.y = -Math.PI / 2
      root.add(g)
      box(1.7, 0.06, 0.46, wood, 0, 0.46, 0, { parent: g, r: 0.015 })
      box(1.7, 0.4, 0.05, wood, 0, 0.72, -0.22, { parent: g, r: 0.015 })
      for (const s of [-0.7, 0.7]) box(0.06, 0.44, 0.42, M.steelDark, s, 0.22, 0, { parent: g })
      for (const s of [-0.4, 0.4]) box(0.5, 0.05, 0.4, mat('#2f6bd8', 0.6), s, 0.505, 0, { parent: g, r: 0.02 })
      solid(0.3, 0.45, 0.9, R.minX - T - 0.28, 0.45, z)
    }
    // Wet-floor A-frame sign.
    {
      const g = new Group()
      g.position.set(cx + 0.55, 0, 3.4)
      g.rotation.y = 0.35
      root.add(g)
      const y = mat('#f2c21b', 0.5)
      for (const s of [-1, 1]) {
        const p = box(0.4, 0.62, 0.02, y, 0, 0.31, s * 0.1, { parent: g })
        p.rotation.x = s * 0.2
      }
      box(0.3, 0.1, 0.012, mat('#17181c', 0.5), 0, 0.46, -0.115, { parent: g, shadow: false })
      box(0.3, 0.1, 0.012, mat('#17181c', 0.5), 0, 0.46, 0.115, { parent: g, shadow: false })
    }
    // Info screen with flights, mounted on the building wall.
    {
      const c = P.canvas(1024, 420)
      X.paintDepartures(c, { gate: 'closed', clock: '23:05' })
      const m = decal(new MeshBasicMaterial({ map: canvasTex(c), toneMapped: false }))
      m.color.setScalar(0.9)
      const g = new Group()
      g.position.set(R.minX - T - 0.05, 2.35, 3.4)
      g.rotation.y = -Math.PI / 2
      root.add(g)
      box(1.9, 0.86, 0.08, M.black, 0, 0, 0, { parent: g, r: 0.02 })
      add(new PlaneGeometry(1.8, 0.74), m, 0, 0, 0.05, { parent: g, shadow: false })
    }
    // Luggage trolley parked at the south end.
    {
      const g = new Group()
      g.position.set(CW.x0 + 0.7, 0, 18.3)
      g.rotation.y = 0.2
      root.add(g)
      box(0.55, 0.05, 0.9, M.steel, 0, 0.18, 0, { parent: g })
      for (const s of [-0.26, 0.26]) box(0.03, 0.9, 0.03, M.steel, s, 0.6, -0.42, { parent: g })
      box(0.56, 0.03, 0.03, M.steel, 0, 1.03, -0.42, { parent: g })
      for (const [x, z] of [[-0.24, -0.4], [0.24, -0.4], [-0.24, 0.4], [0.24, 0.4]]) add(new CylinderGeometry(0.04, 0.04, 0.03, 10), wheelBlack, x, 0.05, z, { parent: g, rz: Math.PI / 2 })
      box(0.5, 0.34, 0.2, mat('#7a4a26', 0.5), 0, 0.38, 0.1, { parent: g, r: 0.04 })
      box(0.4, 0.28, 0.18, mat('#2b3a67', 0.5), 0, 0.7, 0.1, { parent: g, r: 0.04 })
    }
    // Floor expansion strips and a recycling bin.
    for (let z = -2.5; z < 20; z += 5.8) box(cw - 0.2, 0.01, 0.07, brushedStrip, cx, 0.005, z, { shadow: false })
    box(0.36, 0.8, 0.36, mat('#2f8a3c', 0.5), CW.x0 + 0.35, 0.4, 1.8, { r: 0.04 })
    box(0.38, 0.04, 0.38, M.steel, CW.x0 + 0.35, 0.82, 1.8)
    // Ceiling pipework, PA speakers and sprinkler drops.
    add(new CylinderGeometry(0.05, 0.05, cLen - 0.4, 10), mat('#c0262f', 0.5, 0.3), cx + 1.45, CH - 0.12, ccz, { rx: Math.PI / 2, shadow: false })
    for (const z of [-6, 0, 6, 12, 18]) {
      add(new CylinderGeometry(0.07, 0.11, 0.1, 12), M.white, cx - 0.9, CH - 0.05, z, { shadow: false })
      add(new CylinderGeometry(0.012, 0.012, 0.1, 6), steelM, cx + 1.45, CH - 0.18, z + 1, { shadow: false })
    }
  }

  // ===== Extra detail: the waiting area =====
  {
    // A big rug under the seating (decal: sits just above the carpet and cannot fight with it).
    const rugC = P.canvas(256, 256)
    {
      const g = rugC.getContext('2d')
      g.fillStyle = '#243a8a'
      g.fillRect(0, 0, 256, 256)
      g.strokeStyle = '#d4b45a'
      g.lineWidth = 6
      g.strokeRect(10, 10, 236, 236)
      g.strokeStyle = '#4b6ad0'
      g.lineWidth = 3
      g.strokeRect(24, 24, 208, 208)
      g.fillStyle = '#34509e'
      for (let i = 0; i < 6; i++) {
        g.beginPath()
        g.moveTo(128, 40 + i * 6)
        g.lineTo(216 - i * 6, 128)
        g.lineTo(128, 216 - i * 6)
        g.lineTo(40 + i * 6, 128)
        g.closePath()
        g.globalAlpha = 0.25
        g.fill()
      }
      g.globalAlpha = 1
    }
    const rug = add(new PlaneGeometry(9.0, 8.6), decal(new MeshStandardMaterial({ map: canvasTex(rugC), roughness: 1 }), 2), 14.7, 0.0055, 16.5, { rx: -Math.PI / 2, shadow: false })
    rug.renderOrder = 1
    // Charging pillars at the end of each seat row.
    for (const x of [11.8, 14.0, 16.2]) {
      box(0.16, 0.9, 0.16, mat('#242833', 0.4, 0.4), x - 0.45, 0.45, seatZ0 - 0.55, { r: 0.02 })
      box(0.12, 0.06, 0.02, neon('#3dff6e', 2), x - 0.45, 0.78, seatZ0 - 0.46, { shadow: false })
    }
    // TV on the south wall with a muted news ticker.
    {
      const c = P.canvas(768, 432)
      const g = c.getContext('2d')
      g.fillStyle = '#0b1530'
      g.fillRect(0, 0, 768, 432)
      g.fillStyle = '#c0262f'
      g.fillRect(0, 340, 768, 92)
      g.fillStyle = '#fff'
      g.font = '700 40px Fredoka, sans-serif'
      g.textAlign = 'left'
      g.fillText('NIGHT DESK  ·  CLEAR SKIES OVER GREYWATER', 24, 395)
      g.fillStyle = '#1d4ed8'
      g.fillRect(40, 50, 240, 36)
      g.fillStyle = '#fff'
      g.font = '700 26px Fredoka, sans-serif'
      g.fillText('LIVE', 52, 78)
      g.fillStyle = 'rgba(255,255,255,0.15)'
      g.beginPath()
      g.arc(560, 190, 110, 0, Math.PI * 2)
      g.fill()
      const m = decal(new MeshBasicMaterial({ map: canvasTex(c), toneMapped: false }))
      m.color.setScalar(0.85)
      box(2.0, 1.2, 0.1, M.black, 11.8, 2.9, Z1 - 0.08, { r: 0.02 })
      add(new PlaneGeometry(1.9, 1.07), m, 11.8, 2.9, Z1 - 0.14, { ry: Math.PI, shadow: false })
    }
    // Kids' corner: a low table, small chairs and toy blocks on a play mat.
    {
      const mat2 = decal(mat('#e45b5b', 0.9), 2)
      const mt = add(new PlaneGeometry(2.4, 2.2), mat2, 10.7, 0.0085, 19.9, { rx: -Math.PI / 2, shadow: false })
      mt.renderOrder = 1
      box(0.9, 0.05, 0.9, mat('#f2c21b', 0.6), 10.7, 0.45, 19.9, { r: 0.02 })
      for (const [dx, dz] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) box(0.05, 0.43, 0.05, M.steelDark, 10.7 + dx, 0.215, 19.9 + dz)
      for (const [dx, c] of [[-0.8, '#3f7fe4'], [0.8, '#4fb36a']]) {
        box(0.34, 0.04, 0.34, mat(c, 0.6), 10.7 + dx, 0.3, 19.9, { r: 0.01 })
        box(0.34, 0.3, 0.04, mat(c, 0.6), 10.7 + dx + (dx < 0 ? -0.15 : 0.15), 0.46, 19.9, { r: 0.01 }).rotation.y = Math.PI / 2
        for (const [px, pz] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) box(0.03, 0.28, 0.03, M.steelDark, 10.7 + dx + px, 0.14, 19.9 + pz)
      }
      const blocks = [['#e45b5b', 10.5, 20.5], ['#3f7fe4', 10.8, 20.6], ['#e4c13f', 10.65, 20.55]]
      blocks.forEach(([c, x, z], i) => box(0.15, 0.15, 0.15, mat(c, 0.5), x, 0.083 + (i === 2 ? 0.15 : 0), z, { r: 0.015 }).rotation.y = i * 0.5)
      solid(0.55, 0.3, 0.55, 10.7, 0.3, 19.9)
    }
    // Magazine rack and a water cooler.
    {
      box(0.9, 1.2, 0.3, wood2, 15.5, 0.6, LG.z0 + 0.2, { r: 0.02 })
      for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) box(0.13, 0.17, 0.02, mat(['#e45b5b', '#3f7fe4', '#e4c13f', '#4fb36a', '#a06be4'][(i + j) % 5], 0.7), 15.5 - 0.33 + j * 0.165, 0.3 + i * 0.27, LG.z0 + 0.36, { shadow: false })
      box(0.34, 1.1, 0.34, M.white, 16.4, 0.55, LG.z0 + 0.25, { r: 0.04 })
      add(new CylinderGeometry(0.15, 0.15, 0.4, 14), mat('#7ec8ff', 0.1, 0, { transparent: true, opacity: 0.6 }), 16.4, 1.3, LG.z0 + 0.25)
      box(0.1, 0.04, 0.04, mat('#1d4ed8', 0.5), 16.33, 0.88, LG.z0 + 0.5, { shadow: false })
      box(0.1, 0.04, 0.04, mat('#c0262f', 0.5), 16.47, 0.88, LG.z0 + 0.5, { shadow: false })
      solid(0.55, 0.65, 0.2, 15.5, 0.65, LG.z0 + 0.2)
    }
    // Ceiling ductwork and sprinkler heads, a gate floor arrow and a yellow guide line to the door.
    box(0.6, 0.3, ld - 0.6, mat('#d3d7df', 0.6), 14.7, HH - 0.17, lcz, { shadow: false })
    box(0.9, 0.06, ld - 0.8, mat('#bfc4cf', 0.6), 14.7, HH - 0.34, lcz, { shadow: false })
    for (const z of [8.6, 11.4, 14.2, 17, 19.8]) add(new CylinderGeometry(0.014, 0.014, 0.1, 6), steelM, 18.3, HH - 0.05, z, { shadow: false })
    const arrowM2 = decal(new MeshStandardMaterial({ map: canvasTex(X.paintArrow()), transparent: true, roughness: 0.6 }), 2)
    for (const [x, z, rz] of [[18.1, 12.6, -Math.PI / 2], [19.4, gz, -Math.PI / 2]]) add(new PlaneGeometry(0.7, 0.7), arrowM2, x, 0.01, z, { rx: -Math.PI / 2, rz, shadow: false })
    // Fire exit sign + a second extinguisher by the cafe.
    {
      const exitMat = neon('#36ff7a', 2.4)
      exitMat.map = canvasTex(P.paintSign('EXIT', { w: 256, h: 96, bg: '#0a5a2a', fg: '#e8ffe8', px: 60 }))
      box(0.5, 0.2, 0.06, M.white, 21.2, 3.0, LG.z0 + 0.03, { shadow: false })
      add(new PlaneGeometry(0.46, 0.17), exitMat, 21.2, 3.0, LG.z0 + 0.065, { shadow: false })
    }
  }

  // --- Dynamic bits: gate sign, board, beacons, tug ---
  let gateState = 'closed'
  let boardKey = ''
  let tugT = 0
  const api = {
    seats,
    lights,
    gate: { x: EX - 1.0, z: gz, bridgeEnd: BX1 - 0.9 },
    bridgeEnd: BX1 - 0.9,
    watchBox: { x0: 10.6, x1: 21.2, z0: 8.0, z1: 12.4 },
    setGate(state) {
      if (state === gateState) return
      gateState = state
      X.paintGateSign(gateC, state)
      gateTex.needsUpdate = true
      api.touchBoard(true)
    },
    touchBoard(force = false) {
      const key = `${gateState}`
      if (!force && key === boardKey) return
      boardKey = key
      X.paintDepartures(depC, { gate: gateState, clock: api.clockText?.() ?? '23:05', blink: true })
      depTex.needsUpdate = true
    },
    clockText: null,
    update(dt, t, k = 1) {
      const blinkOn = t % 1.6 < 0.12 || (t % 1.6 > 0.3 && t % 1.6 < 0.4)
      beaconM.color.copy(beaconM.userData.base).multiplyScalar(blinkOn ? 6 : 0.1)
      beaconGlowM.opacity = blinkOn ? 0.5 : 0
      strobeM.color.copy(strobeM.userData.base).multiplyScalar(t % 2.4 < 0.07 ? 8 : 0.05)
      tugBeaconM.color.copy(tugBeaconM.userData.base).multiplyScalar(Math.sin(t * 7) > 0 ? 4 : 0.3)
      // The tug trundles along the stand and turns round at either end.
      tugT += dt * 1.1
      const u = (Math.sin(tugT * 0.12) + 1) / 2
      tug.position.z = 4 + u * 24
      tug.rotation.y = Math.cos(tugT * 0.12) > 0 ? 0 : Math.PI
      if (gateState !== 'closed' && Math.floor(t * 1.6) !== Math.floor((t - dt) * 1.6)) {
        X.paintDepartures(depC, { gate: gateState, clock: api.clockText?.() ?? '23:05', blink: Math.floor(t * 1.6) % 2 === 0 })
        depTex.needsUpdate = true
      }
      street.update(dt)
      // Agent: a small idle sway.
      agent.rotation.y = -Math.PI / 2 + Math.sin(t * 0.6) * 0.12
      agentAnim?.update(dt, { grounded: true, speed: 0, verticalVelocity: 0, turn: 0 })
      agentLife.update(dt, t, { lookAt: null })
      for (const l of lights) l.intensity = 9 * k
    },
    reset() {
      for (const s of seats) s.taken = false
      api.setGate('closed')
    },
  }
  void floorFix
  void RepeatWrapping
  void doorGlow
  return api
}
