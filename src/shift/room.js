// The counter room and the passenger hall beyond its two service windows:
// architecture (walls with window openings, drop ceiling with light panels,
// vinyl + carpet floor, blue wall bands), the long check-in counter and its
// centre console, and the decor (LED counter board, clock, posters, cork
// boards, lockdown panel, taser dock, staff cooler, shelving with luggage,
// security-camera desk, lockers, coffee station, staff door), plus the hall
// (seats, queue barriers, filing cabinets, hanging screen, entrance doors).
// Built in room-local metres under `root`; colliders go in at world coords.
import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
} from 'three'
import { AIRPORT_NAME, CLASSES, SHIFT } from '../config.js'
import { neon, solidBox } from '../propkit.js'
import { rbox } from '../lobby/kit.js'
import * as P from './paint.js'
import { DOOR_H, DOOR_HW, DOOR_X, buildExitDoor } from './door.js'
import { SEC, buildSecurityHall } from './security.js'
import { buildTerminal } from './terminal.js'
import { buildScreenRoom } from './screenroom.js'

const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })
// Z-fighting guard for anything flat laid on another surface (posters, screens, carpet,
// wall skins): pulled toward the camera in the depth test, kept out of material merging.
export function decal(m, k = 1) {
  m.polygonOffset = true
  m.polygonOffsetFactor = -k
  m.polygonOffsetUnits = -2 * k
  m.userData.unique = true
  return m
}

// Scales a geometry's UVs so a repeating texture keeps `tile` metres per repeat.
function uvScale(geo, sx, sy) {
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy)
  return geo
}

export function buildRoom(root, { preset }) {
  const O = SHIFT.origin
  const R = SHIFT.room
  const H = SHIFT.hall
  const airport = AIRPORT_NAME.join(' ')
  const solid = (hx, hy, hz, x, y, z, yaw = 0) => solidBox(hx, hy, hz, O.x + x, O.y + y, O.z + z, yaw)

  // --- Materials ---
  const plasterTex = P.tex(P.paintPlaster(512, 11), { repeat: [1, 1] })
  const hallTex = P.tex(P.paintPlaster(512, 19, '#e4e6ea'), { repeat: [1, 1] })
  const ceilTex = P.tex(P.paintCeiling(512, 3))
  const vinylTex = P.tex(P.paintVinyl(512, 21, '#4a505f'))
  const hallFloorTex = P.tex(P.paintVinyl(512, 27, '#24418c', 3))
  const carpetTex = P.tex(P.paintCarpet(256, 31, '#1a62c4'))
  const M = {
    plaster: mat('#ffffff', 0.92, 0, { map: plasterTex }),
    hallWall: mat('#ffffff', 0.9, 0, { map: hallTex }),
    ceiling: mat('#ffffff', 0.95, 0, { map: ceilTex }),
    vinyl: mat('#ffffff', 0.55, 0, { map: vinylTex }),
    hallFloor: mat('#ffffff', 0.4, 0, { map: hallFloorTex }),
    carpet: decal(mat('#ffffff', 1, 0, { map: carpetTex })),
    hallSkin: null,
    navy: mat('#16224f', 0.55),
    blue: mat('#2b63d8', 0.5),
    stripe: mat('#1b3fa8', 0.5),
    desk: mat('#4c5468', 0.5, 0.05),
    deskTop: mat('#6b7388', 0.35, 0.05),
    deskDark: mat('#262b38', 0.6),
    frame: mat('#2a2f3b', 0.4, 0.4),
    steel: mat('#9aa3b5', 0.32, 0.85),
    steelDark: mat('#4d5465', 0.4, 0.7),
    black: mat('#121318', 0.45, 0.2),
    plastic: mat('#c9ccd6', 0.45),
    white: mat('#eceef3', 0.5),
    wood: mat('#5a3420', 0.65),
    cork: null,
    glass: new MeshStandardMaterial({ color: '#cfe6ff', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.16, envMapIntensity: 1.6, depthWrite: false, side: DoubleSide }),
    seat: mat('#2e7ff0', 0.45),
    rubber: mat('#15161b', 0.9),
    light: neon('#fffbef', 2.2),
    lightHall: neon('#f1f6ff', 2.4),
    exit: neon('#36ff7a', 3),
    cardboard: mat('#ffffff', 0.9, 0, { map: P.tex(P.paintCardboard(256, 51)) }),
    leaf: mat('#2f8a3c', 0.7),
    leafDark: mat('#1f6a2c', 0.75),
    terracotta: mat('#b5643a', 0.85),
    soil: mat('#3a2617', 1),
    red: mat('#d0222c', 0.45),
    yellow: mat('#ffcc1a', 0.5),
    gold: mat('#e2b04a', 0.3, 0.8),
  }
  M.light.userData.unique = true
  M.hallSkin = decal(M.hallWall.clone())
  const lightMats = [M.light]

  const add = (geo, material, x, y, z, { ry = 0, rx = 0, rz = 0, parent = root, shadow = true } = {}) => {
    const m = new Mesh(geo, material)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    m.castShadow = shadow
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  const box = (w, h, d, material, x, y, z, opts = {}) => add(opts.r ? rbox(w, h, d, opts.r) : new BoxGeometry(w, h, d), material, x, y, z, opts)
  const canvasMat = (c, extra = {}) => {
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return decal(new MeshStandardMaterial({ map: t, roughness: 0.6, ...extra }))
  }
  // A flat picture on a wall: `facing` = the yaw it looks along (0 = +Z).
  const picture = (c, w, h, x, y, z, ry, extra) => add(new PlaneGeometry(w, h), canvasMat(c, extra), x, y, z, { ry, shadow: false })

  // --- Floors and ceilings ---
  const W = R.maxX - R.minX
  const D = R.maxZ - R.minZ
  add(uvScale(new PlaneGeometry(W, D), W / 4, D / 4), M.vinyl, 0, 0, 0, { rx: -Math.PI / 2, shadow: false })
  const carpet = add(uvScale(new PlaneGeometry(11.4, 8.6), 4, 3), M.carpet, 0, 0.012, 0.6, { rx: -Math.PI / 2, shadow: false })
  carpet.receiveShadow = true
  box(11.6, 0.02, 0.08, M.navy, 0, 0.012, -3.73)
  box(11.6, 0.02, 0.08, M.navy, 0, 0.012, 4.93)
  const HD = R.minZ - 0.3 - H.minZ
  add(uvScale(new PlaneGeometry(W, HD), W / 3, HD / 3), M.hallFloor, 0, 0, (R.minZ - 0.3 + H.minZ) / 2, { rx: -Math.PI / 2, shadow: false })
  add(uvScale(new PlaneGeometry(W, D), W / 2.4, D / 2.4), M.ceiling, 0, R.height, 0, { rx: Math.PI / 2, shadow: false })
  add(uvScale(new PlaneGeometry(W, HD), W / 2.4, HD / 2.4), M.ceiling, 0, H.height, (R.minZ - 0.3 + H.minZ) / 2, { rx: Math.PI / 2, shadow: false })
  solid(W / 2 + 1, 0.5, (R.maxZ - H.minZ) / 2 + 1, 0, -0.5, (R.maxZ + H.minZ) / 2)
  solid(W / 2 + 1, 0.3, D / 2 + 1, 0, R.height + 0.3, 0)

  // Ceiling light panels (room 2 x 3, hall 2 x 2): emissive diffusers in a metal trim.
  const panels = []
  const panelGeo = new PlaneGeometry(1.25, 0.62)
  for (const z of [-3.6, 2.6]) for (const x of [-5.4, 0, 5.4]) {
    box(1.36, 0.05, 0.73, M.white, x, R.height - 0.02, z, { shadow: false })
    const p = add(panelGeo, M.light, x, R.height - 0.05, z, { rx: Math.PI / 2, shadow: false })
    panels.push({ mesh: p, x, y: R.height - 0.3, z })
  }
  const hallPanels = []
  for (const z of [-11, -17]) for (const x of [-4.5, 4.5]) {
    box(1.36, 0.05, 0.73, M.white, x, H.height - 0.02, z, { shadow: false })
    add(panelGeo, M.lightHall, x, H.height - 0.05, z, { rx: Math.PI / 2, shadow: false })
    hallPanels.push({ x, y: H.height - 0.3, z })
  }
  // HVAC vents.
  for (const [x, z] of [[-2.7, -0.5], [2.7, 5.6], [0, -15]]) {
    const y = z < R.minZ ? H.height : R.height
    box(0.62, 0.03, 0.62, M.white, x, y - 0.015, z, { shadow: false })
    for (let i = 0; i < 5; i++) box(0.52, 0.02, 0.04, M.steelDark, x, y - 0.035, z - 0.2 + i * 0.1, { shadow: false })
  }

  // --- Walls ---
  // Plaster walls are boxes with UVs scaled to keep ~2.4 m per texture repeat.
  const wallBox = (w, h, d, material, x, y, z, tile = 2.4) => {
    const g = uvScale(new BoxGeometry(w, h, d), Math.max(w, d) / tile, h / tile)
    const m = add(g, material, x, y, z)
    solid(w / 2, h / 2, d / 2, x, y, z)
    return m
  }
  const T = 0.3
  const FZ = R.minZ - T / 2 // front wall centre z
  const winL = 1.3 // half width of a service window
  const winY0 = 1.05
  const winY1 = 2.75
  const wallH = H.height
  // Front wall around the two windows.
  const sx = SHIFT.stations
  const cuts = [R.minX, sx[0] - winL, sx[0] + winL, sx[1] - winL, sx[1] + winL, R.maxX]
  for (let i = 0; i < cuts.length - 1; i += 2) {
    const a = cuts[i]
    const b = cuts[i + 1]
    wallBox(b - a, wallH, T, M.plaster, (a + b) / 2, wallH / 2, FZ)
  }
  for (const x of sx) {
    wallBox(winL * 2, winY0, T, M.plaster, x, winY0 / 2, FZ)
    wallBox(winL * 2, wallH - winY1, T, M.plaster, x, (winY1 + wallH) / 2, FZ)
  }
  // The hall side of the front wall is painted white (thin skin over the plaster).
  for (let i = 0; i < cuts.length - 1; i += 2) {
    const a = cuts[i]
    const b = cuts[i + 1]
    add(uvScale(new PlaneGeometry(b - a, wallH), (b - a) / 2.4, wallH / 2.4), M.hallSkin, (a + b) / 2, wallH / 2, R.minZ - T - 0.008, { ry: Math.PI, shadow: false })
  }
  for (const x of sx) {
    add(uvScale(new PlaneGeometry(winL * 2, winY0), 1, 0.4), M.hallSkin, x, winY0 / 2, R.minZ - T - 0.008, { ry: Math.PI, shadow: false })
    add(uvScale(new PlaneGeometry(winL * 2, wallH - winY1), 1, 0.7), M.hallSkin, x, (winY1 + wallH) / 2, R.minZ - T - 0.008, { ry: Math.PI, shadow: false })
  }
  // Side and back walls of the room.
  wallBox(T, R.height, D + T * 2, M.plaster, R.minX - T / 2, R.height / 2, 0)
  // Right wall, with the staff doorway into the screening room (screenroom.js).
  const SCR = SHIFT.screening
  {
    const z0 = R.minZ - T
    const z1 = R.maxZ + T
    const a = SCR.staffDoorZ - SCR.staffDoorHW
    const b = SCR.staffDoorZ + SCR.staffDoorHW
    wallBox(T, R.height, a - z0, M.plaster, R.maxX + T / 2, R.height / 2, (z0 + a) / 2)
    wallBox(T, R.height, z1 - b, M.plaster, R.maxX + T / 2, R.height / 2, (b + z1) / 2)
    wallBox(T, R.height - SCR.doorH, b - a, M.plaster, R.maxX + T / 2, (R.height + SCR.doorH) / 2, SCR.staffDoorZ)
  }
  // Back wall with the staff exit opening (door built in door.js).
  {
    const a = DOOR_X - DOOR_HW
    const b = DOOR_X + DOOR_HW
    wallBox(a - R.minX, R.height, T, M.plaster, (R.minX + a) / 2, R.height / 2, R.maxZ + T / 2)
    wallBox(R.maxX - b, R.height, T, M.plaster, (b + R.maxX) / 2, R.height / 2, R.maxZ + T / 2)
    wallBox(b - a, R.height - DOOR_H, T, M.plaster, DOOR_X, (R.height + DOOR_H) / 2, R.maxZ + T / 2)
  }
  // Hall walls (white).
  {
    // Left wall of the check-in hall, with the opening to the passenger corridor.
    const z0 = H.minZ
    const z1 = R.minZ - T
    const oa = SEC.hallOpenZ - 1.2
    const ob = SEC.hallOpenZ + 1.2
    wallBox(T, H.height, oa - z0, M.hallWall, R.minX - T / 2, H.height / 2, (z0 + oa) / 2)
    wallBox(T, H.height, z1 - ob, M.hallWall, R.minX - T / 2, H.height / 2, (ob + z1) / 2)
    wallBox(T, H.height - 2.6, ob - oa, M.hallWall, R.minX - T / 2, (H.height + 2.6) / 2, SEC.hallOpenZ)
  }
  {
    // Right wall of the hall, with the suspects' doorway into the screening room.
    const z0 = H.minZ
    const z1 = R.minZ - T
    const a = SCR.suspectDoorZ - SCR.doorHW
    const b = SCR.suspectDoorZ + SCR.doorHW
    wallBox(T, H.height, a - z0, M.hallWall, R.maxX + T / 2, H.height / 2, (z0 + a) / 2)
    wallBox(T, H.height, z1 - b, M.hallWall, R.maxX + T / 2, H.height / 2, (b + z1) / 2)
    wallBox(T, H.height - SCR.doorH, b - a, M.hallWall, R.maxX + T / 2, (H.height + SCR.doorH) / 2, SCR.suspectDoorZ)
  }
  // Back hall wall with the entrance: two segments + header.
  wallBox(W / 2 - 1.6, H.height, T, M.hallWall, -(W / 2 + 1.6) / 2, H.height / 2, H.minZ - T / 2)
  wallBox(W / 2 - 1.6, H.height, T, M.hallWall, (W / 2 + 1.6) / 2, H.height / 2, H.minZ - T / 2)
  wallBox(3.2, H.height - 2.6, T, M.hallWall, 0, (H.height + 2.6) / 2, H.minZ - T / 2)
  solid(1.6, 1.3, T / 2, 0, 1.3, H.minZ - T / 2) // the entrance doors are closed glass

  // Blue wall bands + navy baseboards, room side.
  const band = (len, x, z, ry, y0 = 0.98, inside = true) => {
    const g = new Group()
    g.position.set(x, 0, z)
    g.rotation.y = ry
    root.add(g)
    // 3 mm short at each end and 2 mm off the floor: no face lies on a wall end or the floor.
    const L = len - 0.006
    box(L, 0.2, 0.025, M.navy, 0, y0 + 0.1, 0, { parent: g, shadow: false })
    box(L, 0.07, 0.025, M.blue, 0, y0 + 0.28, 0, { parent: g, shadow: false })
    box(L, 0.13, 0.03, M.navy, 0, 0.067, 0, { parent: g, shadow: false })
    void inside
  }
  band(D - 0.06, R.minX + 0.012, 0, Math.PI / 2)
  {
    const a = SCR.staffDoorZ - SCR.staffDoorHW - 0.1 // stop at the door frame
    const b = SCR.staffDoorZ + SCR.staffDoorHW + 0.1
    band(a - (R.minZ + 0.03), R.maxX - 0.012, (R.minZ + 0.03 + a) / 2, -Math.PI / 2)
    band(R.maxZ - 0.03 - b, R.maxX - 0.012, (b + R.maxZ - 0.03) / 2, -Math.PI / 2)
  }
  {
    const a = DOOR_X - DOOR_HW - 0.19 // stop at the architrave
    const b = DOOR_X + DOOR_HW + 0.19
    band(a - R.minX - 0.03, (R.minX + 0.03 + a) / 2, R.maxZ - 0.012, Math.PI)
    band(R.maxX - 0.03 - b, (b + R.maxX - 0.03) / 2, R.maxZ - 0.012, Math.PI)
  }
  for (let i = 0; i < cuts.length - 1; i += 2) band(cuts[i + 1] - cuts[i], (cuts[i] + cuts[i + 1]) / 2, R.minZ + 0.012, 0, 2.95)
  // Hall bands (navy and bright blue, like the terminal).
  {
    const oa = SEC.hallOpenZ - 1.2
    const ob = SEC.hallOpenZ + 1.2
    band(oa - H.minZ - 0.03, R.minX + 0.012, (H.minZ + oa) / 2, Math.PI / 2, 1.0)
    band(R.minZ - T - ob - 0.03, R.minX + 0.012, (ob + R.minZ - T) / 2, Math.PI / 2, 1.0)
  }
  {
    const a = SCR.suspectDoorZ - SCR.doorHW - 0.1
    const b = SCR.suspectDoorZ + SCR.doorHW + 0.1
    band(a - (H.minZ + 0.03), R.maxX - 0.012, (H.minZ + 0.03 + a) / 2, -Math.PI / 2, 1.0)
    if (R.minZ - T - 0.03 - b > 0.05) band(R.minZ - T - 0.03 - b, R.maxX - 0.012, (b + R.minZ - T - 0.03) / 2, -Math.PI / 2, 1.0)
  }
  for (let i = 0; i < cuts.length - 1; i += 2) band(cuts[i + 1] - cuts[i], (cuts[i] + cuts[i + 1]) / 2, R.minZ - T - 0.012, Math.PI, 1.0)

  // --- Service windows ---
  const windows = []
  for (const x of sx) {
    // Dark metal frame + a header box (like a ticket booth) over each opening.
    box(winL * 2 + 0.16, 0.11, T + 0.14, M.frame, x, winY1 + 0.045, FZ)
    box(0.1, winY1 - winY0 + 0.02, T + 0.14, M.frame, x - winL - 0.03, (winY0 + winY1) / 2, FZ)
    box(0.1, winY1 - winY0 + 0.02, T + 0.14, M.frame, x + winL + 0.03, (winY0 + winY1) / 2, FZ)
    box(winL * 2 + 0.5, 0.42, 0.6, M.frame, x, winY1 + 0.32, R.minZ + 0.18, { r: 0.03 })
    box(winL * 2 + 0.44, 0.04, 0.54, M.black, x, winY1 + 0.1, R.minZ + 0.18)
    // Glass pane with a pass-through slot under it, and a speaking grille.
    const glass = add(new PlaneGeometry(winL * 2, winY1 - winY0 - 0.16), M.glass, x, (winY0 + 0.16 + winY1) / 2, FZ, { shadow: false })
    glass.renderOrder = 3
    box(winL * 2, 0.03, 0.06, M.steel, x, winY0 + 0.15, FZ)
    solid(winL, (winY1 - winY0) / 2, 0.05, x, (winY0 + winY1) / 2, FZ)
    // Passenger-side ledge.
    box(winL * 2 + 0.2, 0.06, 0.5, M.deskTop, x, winY0 - 0.026, R.minZ - T - 0.22)
    box(winL * 2 + 0.2, winY0 - 0.06, 0.08, M.desk, x, (winY0 - 0.06) / 2, R.minZ - T - 0.43)
    windows.push({ x, glass })
  }

  // --- The check-in counter ---
  const deskZ0 = R.minZ
  const deskZ1 = R.minZ + 1.3
  const deskY = 1.0
  const deskZ = (deskZ0 + deskZ1) / 2
  const DW = W - 0.6
  box(DW, 0.06, 1.3, M.deskTop, 0, deskY - 0.03, deskZ, { r: 0.02 })
  box(DW, deskY - 0.06, 1.05, M.desk, 0, (deskY - 0.06) / 2, deskZ - 0.12)
  // Front face: two dark grooves (the reference's striped counter skirt).
  for (const y of [0.42, 0.58]) box(DW - 0.01, 0.05, 0.02, M.deskDark, 0, y, deskZ1 - 0.24)
  box(DW - 0.01, 0.1, 0.06, M.deskDark, 0, 0.052, deskZ1 - 0.27) // kick plate
  solid(DW / 2, deskY / 2, 0.65, 0, deskY / 2, deskZ)
  // Centre console (angled island) between the two stations.
  const island = new Group()
  island.position.set(0, 0, deskZ1 + 0.55)
  root.add(island)
  box(1.5, 0.06, 1.2, M.deskTop, 0, deskY - 0.027, 0, { parent: island, r: 0.02 })
  box(1.36, deskY - 0.06, 1.06, M.desk, 0, (deskY - 0.06) / 2, 0, { parent: island })
  for (const y of [0.18, 0.3, 0.42]) box(1.38, 0.05, 1.08, M.deskDark, 0, y, 0, { parent: island })
  for (const s of [-1, 1]) {
    const wedge = box(0.8, deskY - 0.07, 0.8, M.desk, s * 0.62, (deskY - 0.07) / 2, -0.15, { parent: island })
    wedge.rotation.y = Math.PI / 4
    const top = box(0.9, 0.06, 0.9, M.deskTop, s * 0.62, deskY - 0.0285, -0.15, { parent: island })
    top.rotation.y = Math.PI / 4
  }
  solid(1.05, deskY / 2, 0.6, 0, deskY / 2, deskZ1 + 0.5)
  // Console kit: keyboard, a small monitor, the desk phone.
  box(0.5, 0.025, 0.18, M.black, 0.05, deskY + 0.013, 0.25, { parent: island })
  for (let r = 0; r < 4; r++) for (let k = 0; k < 11; k++) box(0.035, 0.012, 0.03, M.white, -0.17 + k * 0.042 + 0.05, deskY + 0.03, 0.19 + r * 0.04, { parent: island, shadow: false })
  monitor(island, 0.05, deskY, -0.25, 0.55, 0.34, Math.PI * 0, M, add, box)
  phone(island, -0.5, deskY, 0.15, M, box, add)

  // --- Decor on the front wall ---
  // Live LED counter board (repainted by the shift).
  const ledCanvas = P.canvas(512, 224)
  P.paintLedBoard(ledCanvas, { airport, count: 0 })
  const ledTex = new CanvasTexture(ledCanvas)
  ledTex.colorSpace = SRGBColorSpace
  const led = new Group()
  led.position.set(-7.25, 2.75, R.minZ + 0.03)
  root.add(led)
  box(2.3, 1.06, 0.12, M.navy, 0, 0, 0.04, { parent: led, r: 0.05 })
  const ledMat = decal(new MeshBasicMaterial({ map: ledTex, toneMapped: false }))
  ledMat.color.setScalar(1.4)
  add(new PlaneGeometry(2.1, 0.92), ledMat, 0, 0, 0.105, { parent: led, shadow: false })
  // Wall clock between the windows (hands animated by the shift).
  const clock = new Group()
  clock.position.set(0, 3.1, R.minZ + 0.05)
  root.add(clock)
  add(new TorusGeometry(0.4, 0.05, 10, 40), M.black, 0, 0, 0.02, { parent: clock })
  add(new CircleGeometry(0.4, 40), canvasMat(P.paintClockFace(256), { roughness: 0.3 }), 0, 0, 0.03, { parent: clock, shadow: false })
  const hand = (len, w, color, z) => {
    const g = new Group()
    g.position.z = z
    clock.add(g)
    const m = add(new BoxGeometry(w, len, 0.01), mat(color, 0.4), 0, len / 2 - 0.04, 0, { parent: g, shadow: false })
    void m
    return g
  }
  const hourHand = hand(0.22, 0.03, '#111', 0.045)
  const minuteHand = hand(0.32, 0.02, '#111', 0.058)
  const secondHand = hand(0.34, 0.008, '#d0222c', 0.071)
  add(new CylinderGeometry(0.02, 0.02, 0.03, 12), M.black, 0, 0, 0.07, { parent: clock, rx: Math.PI / 2, shadow: false })
  // Check-in procedure poster.
  picture(P.paintProcedure(), 0.86, 1.08, 7.1, 2.3, R.minZ + 0.026, 0)
  box(0.92, 1.14, 0.03, M.black, 7.1, 2.3, R.minZ + 0.006)

  // --- Right wall: lockdown panel, cooler, cork board + side table, plant, taser dock, shelves ---
  const RX = R.maxX - 0.02
  const faceLeft = -Math.PI / 2
  // Lockdown panel with the red mushroom button.
  const lock = new Group()
  lock.position.set(RX, 1.62, SHIFT.lockZ) // just clear of the screening-room door
  lock.rotation.y = faceLeft
  root.add(lock)
  box(0.62, 0.8, 0.06, M.black, 0, 0, 0.0, { parent: lock, r: 0.02 })
  add(new PlaneGeometry(0.56, 0.7), canvasMat(P.paintLockdown()), 0, 0.02, 0.035, { parent: lock, shadow: false })
  box(0.36, 0.26, 0.1, M.steelDark, 0, -0.52, 0.036, { parent: lock, r: 0.02 })
  add(new CylinderGeometry(0.06, 0.06, 0.06, 20), M.yellow, 0, -0.52, 0.1, { parent: lock, rx: Math.PI / 2 })
  const lockButton = add(new SphereGeometry(0.085, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.red, 0, -0.52, 0.13, { parent: lock, rx: Math.PI / 2 })
  lockButton.material = M.red.clone()
  lockButton.material.emissive.set('#ff0000')
  lockButton.material.emissiveIntensity = 0.2
  lockButton.material.userData.unique = true
  lock.userData.dynamic = true

  // Staff cooler (free soda: lowers stress).
  const cooler = new Group()
  cooler.position.set(R.maxX - 0.42, 0, -3.1)
  cooler.rotation.y = faceLeft
  root.add(cooler)
  box(0.8, 1.85, 0.72, M.red, 0, 0.925, 0, { parent: cooler, r: 0.04 })
  add(new PlaneGeometry(0.7, 1.35), canvasMat(P.paintCooler(), { roughness: 0.35 }), 0, 1.05, 0.365, { parent: cooler, shadow: false })
  box(0.62, 0.22, 0.04, M.black, 0, 0.28, 0.37, { parent: cooler })
  box(0.08, 0.5, 0.06, M.steel, 0.3, 1.05, 0.4, { parent: cooler })
  solid(0.36, 0.92, 0.4, R.maxX - 0.42, 0.92, -3.1)
  const coolerGlow = add(new PlaneGeometry(0.5, 0.06), neon('#9fd8ff', 2), 0, 0.28, 0.395, { parent: cooler, shadow: false })
  void coolerGlow

  // Cork board + the side table with a flashlight and a donut box.
  const corkC = P.paintCork(640, 400, 41, 3)
  const cork = new Group()
  cork.position.set(RX, 2.0, -0.7)
  cork.rotation.y = faceLeft
  root.add(cork)
  box(2.5, 1.6, 0.06, M.woodDark ?? mat('#3a2216', 0.7), 0, 0, 0, { parent: cork, r: 0.03 })
  add(new PlaneGeometry(2.3, 1.42), canvasMat(corkC, { roughness: 0.95 }), 0, 0, 0.035, { parent: cork, shadow: false })
  const table = new Group()
  table.position.set(R.maxX - 0.55, 0, -0.7)
  root.add(table)
  box(0.9, 0.06, 2.0, M.deskTop, 0, 0.82, 0, { parent: table, r: 0.02 })
  box(0.84, 0.76, 1.94, M.desk, 0, 0.4, 0, { parent: table })
  solid(0.45, 0.42, 1.0, R.maxX - 0.55, 0.42, -0.7)
  // Flashlight.
  const fl = new Group()
  fl.position.set(-0.05, 0.9, -0.45)
  fl.rotation.y = 0.5
  table.add(fl)
  add(new CylinderGeometry(0.035, 0.035, 0.32, 14), M.black, 0, 0, 0, { parent: fl, rz: Math.PI / 2 })
  add(new CylinderGeometry(0.05, 0.035, 0.08, 14), M.steelDark, 0.19, 0, 0, { parent: fl, rz: Math.PI / 2 })
  add(new CircleGeometry(0.045, 14), neon('#fff6d8', 1.5), 0.231, 0, 0, { parent: fl, ry: Math.PI / 2, shadow: false })
  // Donut on a napkin.
  add(new PlaneGeometry(0.22, 0.22), M.white, 0.05, 0.856, 0.35, { parent: table, rx: -Math.PI / 2, shadow: false })
  add(new TorusGeometry(0.06, 0.035, 10, 20), mat('#c98a4a', 0.7), 0.05, 0.885, 0.35, { parent: table, rx: Math.PI / 2 })
  add(new TorusGeometry(0.06, 0.03, 10, 20, Math.PI * 2), mat('#6b3a1e', 0.5), 0.05, 0.9, 0.35, { parent: table, rx: Math.PI / 2 })
  // Coffee mug (the shift spawns steam over it).
  add(new CylinderGeometry(0.045, 0.04, 0.1, 16), mat('#e8e8ee', 0.4), -0.15, 0.905, 0.6, { parent: table })
  add(new TorusGeometry(0.03, 0.008, 8, 14), mat('#e8e8ee', 0.4), -0.1, 0.905, 0.6, { parent: table })
  add(new CircleGeometry(0.04, 16), mat('#3a1e0e', 0.2), -0.15, 0.95, 0.6, { parent: table, rx: -Math.PI / 2, shadow: false })
  const mugTop = { x: R.maxX - 0.55 - 0.15, y: 0.98, z: -0.7 + 0.6 }

  // Potted plant.
  plant(root, R.maxX - 0.6, 1.25, M, add)
  solid(0.3, 0.6, 0.3, R.maxX - 0.6, 0.6, 1.25)

  // Taser dock + label.
  const dock = new Group()
  dock.position.set(RX, 1.45, 2.4)
  dock.rotation.y = faceLeft
  root.add(dock)
  box(0.5, 0.62, 0.06, M.navy, 0, 0, 0, { parent: dock, r: 0.03 })
  box(0.42, 0.54, 0.02, M.black, 0, 0, 0.035, { parent: dock })
  const dockLight = add(new PlaneGeometry(0.06, 0.03), neon('#4dff7a', 3), 0.13, -0.22, 0.05, { parent: dock, shadow: false })
  dockLight.material.userData.unique = true
  const taserLabelC = P.canvas(512, 200)
  P.paintTaserLabel(taserLabelC, true)
  const taserLabelTex = new CanvasTexture(taserLabelC)
  taserLabelTex.colorSpace = SRGBColorSpace
  const taserLabel = new Group()
  taserLabel.position.set(RX, 2.15, 2.4)
  taserLabel.rotation.y = faceLeft
  root.add(taserLabel)
  add(new PlaneGeometry(0.85, 0.33), decal(new MeshBasicMaterial({ map: taserLabelTex })), 0, 0, 0.01, { parent: taserLabel, shadow: false })
  dock.userData.dynamic = true
  taserLabel.userData.dynamic = true

  // Metal shelving with luggage and boxes.
  const shelf = new Group()
  shelf.position.set(R.maxX - 0.45, 0, 5.1)
  shelf.rotation.y = faceLeft
  root.add(shelf)
  const SW = 2.6
  for (const sxp of [-SW / 2, SW / 2]) for (const sz of [-0.3, 0.3]) box(0.05, 2.2, 0.05, M.white, sxp, 1.1, sz, { parent: shelf })
  for (const y of [0.15, 0.9, 1.65]) {
    box(SW, 0.04, 0.66, M.white, 0, y, 0, { parent: shelf })
    box(SW - 0.01, 0.06, 0.02, M.steel, 0, y - 0.014, 0.335, { parent: shelf })
  }
  solid(0.35, 1.1, SW / 2, R.maxX - 0.45, 1.1, 5.1)
  // Black and gold trunk, blue hard case, cardboard boxes.
  const trunk = new Group()
  trunk.position.set(0.35, 0.92 + 0.27, 0)
  shelf.add(trunk)
  box(1.0, 0.52, 0.56, mat('#15161c', 0.5), 0, 0, 0, { parent: trunk, r: 0.06 })
  for (const x of [-0.42, 0.42]) box(0.1, 0.54, 0.58, M.gold, x, 0, 0, { parent: trunk, r: 0.02 })
  for (const y of [-0.2, 0.2]) box(1.02, 0.05, 0.58, M.gold, 0, y, 0, { parent: trunk })
  add(new TorusGeometry(0.1, 0.02, 8, 20), M.gold, 0, 0, 0.29, { parent: trunk })
  const caseG = new Group()
  caseG.position.set(-0.3, 0.17 + 0.25, 0)
  shelf.add(caseG)
  box(0.95, 0.5, 0.48, mat('#a9b2d6', 0.3, 0.3), 0, 0, 0, { parent: caseG, r: 0.08 })
  for (const x of [-0.36, 0.36]) box(0.14, 0.52, 0.5, mat('#2a2e3a', 0.5), x, 0, 0, { parent: caseG, r: 0.04 })
  add(new PlaneGeometry(0.5, 0.18), canvasMat(P.paintLuggageBrand(AIRPORT_NAME[0])), 0, 0, 0.245, { parent: caseG, shadow: false })
  box(0.3, 0.04, 0.04, M.black, 0, 0.27, 0, { parent: caseG })
  for (const [x, y, s] of [[-0.75, 1.65 + 0.2, 0.4], [0.9, 0.15 + 0.2, 0.4], [-0.95, 0.92 + 0.17, 0.34], [0.2, 1.65 + 0.24, 0.48]]) {
    box(s * 1.2, s, s, M.cardboard, x, y, 0, { parent: shelf })
  }

  // --- Back wall: security camera desk, staff door, Air Marshal ad, lockers ---
  const BZ = R.maxZ - 0.02
  const camDesk = new Group()
  camDesk.position.set(-5.6, 0, R.maxZ - 0.55)
  camDesk.rotation.y = Math.PI
  root.add(camDesk)
  box(3.4, 0.06, 1.0, M.deskTop, 0, 0.92, 0, { parent: camDesk, r: 0.02 })
  box(3.3, 0.86, 0.9, M.desk, 0, 0.45, 0.02, { parent: camDesk })
  solid(1.7, 0.47, 0.5, -5.6, 0.47, R.maxZ - 0.55)
  // Big wall screen + bezel.
  box(2.7, 1.45, 0.1, M.black, 0, 1.95, -0.42, { parent: camDesk, r: 0.03 })
  const camScreenC = P.canvas(512, 280)
  P.paintCamerasOffline(camScreenC, airport)
  const camScreenTex = new CanvasTexture(camScreenC)
  camScreenTex.colorSpace = SRGBColorSpace
  const camScreenMat = decal(new MeshBasicMaterial({ map: camScreenTex }))
  camScreenMat.color.setScalar(1.25)
  add(new PlaneGeometry(2.56, 1.32), camScreenMat, 0, 1.95, -0.365, { parent: camDesk, shadow: false })
  // Control panel with blinking buttons.
  box(1.1, 0.12, 0.42, M.steelDark, 0.8, 1.0, 0.1, { parent: camDesk, r: 0.02 }).rotation.x = 0.25
  const blinkers = []
  for (let i = 0; i < 12; i++) {
    const m = neon(['#ff3b3b', '#3dff6e', '#ffcf3d', '#3fa9ff'][i % 4], 2.5)
    m.userData.unique = true
    const b = add(new BoxGeometry(0.06, 0.02, 0.05), m, 0.475 + (i % 6) * 0.13, 1.075, 0.04 + Math.floor(i / 6) * 0.12, { parent: camDesk, rx: 0.25, shadow: false })
    blinkers.push(b)
  }
  box(0.7, 0.025, 0.22, M.black, -0.5, 0.96, 0.2, { parent: camDesk })
  camDesk.userData.screen = { canvas: camScreenC, tex: camScreenTex, mat: camScreenMat }

  // Staff exit: a real steel door in an opening, swinging out into a vestibule.
  const exitDoor = buildExitDoor(root, { R, T, O, M, add, box, decal })
  const door = exitDoor.hinge
  // The X-ray screening hall behind the back wall.
  const hall = buildSecurityHall(root, { R, T, M, add, box, solid, decal, airport })
  // The passenger corridor, waiting area, gate, jet bridge and apron.
  const terminal = buildTerminal(root, { R, T, H, M, add, box, solid, decal, airport })
  hall.lights.push(...terminal.lights)
  picture(P.paintSign('STAFF EXIT', { w: 512, h: 128, bg: '#13235e', px: 60 }), 1.0, 0.25, DOOR_X, 2.62, BZ - 0.01, Math.PI)
  const exitMat = decal(neon('#36ff7a', 2.4))
  const exitC = P.paintSign('EXIT', { w: 256, h: 96, bg: '#0a5a2a', fg: '#e8ffe8', px: 60 })
  const exitTex = new CanvasTexture(exitC)
  exitTex.colorSpace = SRGBColorSpace
  exitMat.map = exitTex
  add(new BoxGeometry(0.5, 0.2, 0.06), M.white, 0.6, 3.05, BZ - 0.03, { shadow: false })
  add(new PlaneGeometry(0.46, 0.17), exitMat, 0.6, 3.05, BZ - 0.07, { ry: Math.PI, shadow: false })
  const marshal = CLASSES.find((c) => c.id === 'marshal')
  picture(P.paintPassAd(marshal?.price ?? 9999), 1.0, 1.3, 4.0, 1.9, BZ - 0.01, Math.PI)
  box(1.08, 1.38, 0.03, mat('#0b0f24', 0.5), 4.0, 1.9, BZ + 0.014)
  // Lockers.
  for (let i = 0; i < 4; i++) {
    const x = 5.6 + i * 0.72
    box(0.68, 2.0, 0.55, mat(i % 2 ? '#3b5aa8' : '#3555a0', 0.45, 0.3), x, 1.0, R.maxZ - 0.3, { r: 0.015 })
    for (let v = 0; v < 4; v++) box(0.36, 0.02, 0.02, M.black, x, 1.6 + v * 0.06, R.maxZ - 0.58)
    box(0.03, 0.14, 0.03, M.steel, x + 0.24, 1.05, R.maxZ - 0.585)
  }
  solid(1.45, 1.0, 0.3, 5.6 + 1.08, 1.0, R.maxZ - 0.3)

  // --- Left wall: coffee station, bench, notice board ---
  const LX = R.minX + 0.02
  const coffee = new Group()
  coffee.position.set(R.minX + 0.45, 0, -2.6)
  root.add(coffee)
  box(0.8, 0.06, 1.6, M.deskTop, 0, 0.9, 0, { parent: coffee, r: 0.02 })
  box(0.76, 0.84, 1.56, M.desk, 0, 0.43, 0, { parent: coffee })
  box(0.38, 0.48, 0.34, M.black, 0.02, 1.17, -0.3, { parent: coffee, r: 0.04 })
  box(0.3, 0.06, 0.26, M.steel, 0.075, 0.962, -0.3, { parent: coffee })
  add(new CylinderGeometry(0.08, 0.07, 0.18, 16), mat('#2a3550', 0.1, 0.3, { transparent: true, opacity: 0.7 }), 0.1, 1.02, -0.3, { parent: coffee })
  const red = add(new PlaneGeometry(0.03, 0.03), neon('#ff3b3b', 3), 0.215, 1.3, -0.3, { parent: coffee, ry: Math.PI / 2, shadow: false })
  void red
  for (let i = 0; i < 3; i++) add(new CylinderGeometry(0.045, 0.04, 0.1, 14), mat(['#f0f0f4', '#2f63d8', '#d0222c'][i], 0.4), 0.15, 0.98, 0.15 + i * 0.13, { parent: coffee })
  solid(0.4, 0.45, 0.8, R.minX + 0.45, 0.45, -2.6)
  const coffeeTop = { x: R.minX + 0.45 + 0.1, y: 1.12, z: -2.6 - 0.3 }
  // Bench.
  const bench = new Group()
  bench.position.set(R.minX + 0.5, 0, 3.4)
  root.add(bench)
  box(0.45, 0.06, 2.4, M.wood, 0, 0.46, 0, { parent: bench, r: 0.02 })
  for (const z of [-1.0, 1.0]) box(0.4, 0.44, 0.06, M.steelDark, 0, 0.22, z, { parent: bench })
  solid(0.25, 0.25, 1.2, R.minX + 0.5, 0.25, 3.4)
  // Notice board + "keep calm" poster.
  const notice = new Group()
  notice.position.set(LX, 2.0, 3.4)
  notice.rotation.y = Math.PI / 2
  root.add(notice)
  box(1.8, 1.1, 0.05, mat('#3a2216', 0.7), 0, 0, 0, { parent: notice, r: 0.02 })
  add(new PlaneGeometry(1.65, 0.96), canvasMat(P.paintCork(512, 300, 77, 2), { roughness: 0.95 }), 0, 0, 0.03, { parent: notice, shadow: false })
  picture(P.paintPoster('STAY\nALERT', 'Anomalies look like\npassengers. Check every\nphoto. Trust the camera.', 'alert'), 0.72, 0.96, LX + 0.01, 2.0, 0.2, Math.PI / 2)

  // --- The passenger hall ---
  // Rows of blue seats along the left wall.
  for (const rowZ of [-12.5, -16]) {
    for (let i = 0; i < 4; i++) seat(root, -7.6, rowZ - 0.8 + i * 0.7, Math.PI / 2, M, add, box)
    box(0.5, 0.05, 2.9, M.steelDark, -7.55, 0.3, rowZ + 0.25)
  }
  // Filing cabinets on the right.
  for (let i = 0; i < 3; i++) {
    const z = -9.4 - i * 0.95
    box(0.7, 1.35, 0.9, mat('#8e95a6', 0.45, 0.4), 8.4, 0.675, z, { r: 0.02 })
    for (let d = 0; d < 3; d++) {
      box(0.02, 0.36, 0.8, mat('#7a8192', 0.45, 0.4), 8.04, 0.25 + d * 0.43, z)
      box(0.03, 0.03, 0.2, M.steel, 8.02, 0.38 + d * 0.43, z)
    }
  }
  // Queue barriers: stanchions with navy belts from the entrance to the windows.
  const posts = []
  for (const x of [-1.4, 1.4]) for (let i = 0; i < 4; i++) posts.push([x, -11 - i * 2])
  for (const [x, z] of posts) stanchion(root, x, z, M, add)
  for (const x of [-1.4, 1.4]) {
    for (let i = 0; i < 3; i++) {
      const z0 = -11 - i * 2
      const belt = box(0.025, 0.06, 2.0, mat('#1b2a6b', 0.6), x, 0.9, z0 - 1)
      belt.castShadow = false
    }
  }
  // Hall posters.
  picture(P.paintPoster('TAKE A\nBREATH', 'Long night? Slow down.\nCount to four.', 'cloud'), 0.8, 1.06, R.maxX - 0.02, 2.0, -14.5, -Math.PI / 2)
  picture(P.paintPoster('KEEP YOUR\nEYES OPEN', 'If a passenger looks\nwrong, they are wrong.', 'eye'), 0.8, 1.06, R.maxX - 0.02, 2.0, -16.3, -Math.PI / 2)
  const hallCork = P.paintCork(512, 300, 91, 3)
  picture(hallCork, 1.7, 1.0, R.minX + 0.02, 2.2, -19.4, Math.PI / 2, { roughness: 0.95 })
  // Gates sign + entrance doors.
  picture(P.paintSign('GATES', { w: 512, h: 128, bg: '#13235e', px: 64, plane: true }), 1.8, 0.45, 0, 3.15, H.minZ + 0.02, 0)
  // Automatic sliding entrance doors: two framed glass leaves that part when a passenger arrives.
  const entLeaves = []
  const entGlass = new MeshStandardMaterial({ color: '#bfe0ff', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.2, envMapIntensity: 1.8, depthWrite: false, side: DoubleSide })
  entGlass.userData.unique = true
  const frostC = P.canvas(512, 64)
  {
    const g = frostC.getContext('2d')
    g.fillStyle = 'rgba(255,255,255,0.55)'
    g.fillRect(0, 0, 512, 64)
    g.fillStyle = 'rgba(19,35,94,0.9)'
    g.font = '700 34px Fredoka, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(airport.toUpperCase(), 256, 34)
  }
  const frostM = canvasMat(frostC, { transparent: true, roughness: 0.5 })
  for (const sg of [-1, 1]) {
    const leaf = new Group()
    leaf.position.set(sg * 0.77, 0, H.minZ + 0.07)
    leaf.userData.dynamic = true
    root.add(leaf)
    // Frame: stiles, a deep bottom rail, a top rail, and a mid rail at hand height.
    for (const q of [-1, 1]) box(0.08, 2.55, 0.05, M.frame, q * 0.69, 1.275, 0, { parent: leaf })
    box(1.46, 0.14, 0.05, M.frame, 0, 2.48, 0, { parent: leaf })
    box(1.46, 0.24, 0.05, M.frame, 0, 0.12, 0, { parent: leaf })
    box(1.3, 0.05, 0.05, M.frame, 0, 1.0, 0, { parent: leaf })
    const glass = add(new PlaneGeometry(1.3, 2.2), entGlass, 0, 1.3, 0, { parent: leaf, shadow: false })
    glass.renderOrder = 3
    // Frosted airport band at eye level, both sides.
    for (const f of [1, -1]) add(new PlaneGeometry(1.3, 0.16), frostM, 0, 1.52, f * 0.027, { parent: leaf, ry: f > 0 ? 0 : Math.PI, shadow: false })
    // Vertical pull handles on the inner stiles + brackets.
    for (const f of [1, -1]) {
      add(new CylinderGeometry(0.018, 0.018, 0.8, 12), M.steel, -sg * 0.6, 1.1, f * 0.075, { parent: leaf })
      for (const y of [0.78, 1.42]) box(0.04, 0.04, 0.05, M.steelDark, -sg * 0.6, y, f * 0.05, { parent: leaf })
    }
    // Brush seal on the meeting stile.
    box(0.02, 2.3, 0.07, M.black, -sg * 0.73, 1.25, 0, { parent: leaf })
    entLeaves.push({ leaf, base: sg * 0.77, dir: sg })
  }
  // Fixed jambs, head rail, floor track and a motion sensor over the doors.
  for (const q of [-1, 1]) box(0.1, 2.6, 0.34, M.frame, q * 1.55, 1.3, H.minZ - 0.12)
  box(3.3, 0.12, 0.34, M.frame, 0, 2.54, H.minZ - 0.12)
  box(3.3, 0.14, 0.14, M.steelDark, 0, 2.63, H.minZ + 0.1)
  box(3.2, 0.03, 0.22, M.steel, 0, 0.015, H.minZ + 0.07)
  box(0.3, 0.06, 0.1, M.black, 0, 2.5, H.minZ + 0.18)
  add(new PlaneGeometry(0.03, 0.03), neon('#3dff6e', 3), 0.1, 2.5, H.minZ + 0.232, { shadow: false })
  const entrance = {
    open: 0,
    until: 0,
    request(t) {
      this.until = t + 4
    },
    update(dt, t) {
      const want = t < this.until ? 1 : 0
      const was = this.open
      this.open += Math.sign(want - this.open) * Math.min(Math.abs(want - this.open), dt / 0.85)
      const e = this.open * this.open * (3 - 2 * this.open)
      for (const l of entLeaves) l.leaf.position.x = l.base + l.dir * 1.45 * e
      return was === this.open ? 0 : want > was ? 1 : -1
    },
  }
  // Hanging departures screen over the queue.
  const tv = new Group()
  tv.position.set(-4.6, 3.3, -9.4)
  tv.rotation.set(0.25, 0.5, 0)
  root.add(tv)
  box(0.04, 0.6, 0.04, M.steelDark, 0, 0.55, 0, { parent: tv })
  box(1.3, 0.78, 0.08, M.black, 0, 0, 0, { parent: tv, r: 0.02 })
  const depC = P.paintSign('DEPARTURES', { w: 512, h: 300, bg: '#0b1a3e', px: 54 })
  const dctx = depC.getContext('2d')
  dctx.font = '600 28px Fredoka, sans-serif'
  dctx.textAlign = 'left'
  const deps = [['GW 204', 'PORTMERE', 'ON TIME'], ['GW 377', 'ASHFALL', 'BOARDING'], ['GW 513', 'NORTHWICK', 'DELAYED'], ['GW 666', '--------', 'CANCELLED']]
  deps.forEach(([f, d, s], i) => {
    dctx.fillStyle = '#ffffff'
    dctx.fillText(f, 24, 120 + i * 44)
    dctx.fillText(d, 160, 120 + i * 44)
    dctx.fillStyle = s === 'DELAYED' || s === 'CANCELLED' ? '#ff5a5a' : '#4dff7a'
    dctx.fillText(s, 360, 120 + i * 44)
  })
  dctx.fillStyle = '#0b1a3e'
  dctx.fillRect(0, 0, 512, 80)
  dctx.fillStyle = '#ffd21f'
  dctx.textAlign = 'center'
  dctx.font = '700 44px Fredoka, sans-serif'
  dctx.fillText('DEPARTURES', 256, 48)
  const depMat = decal(new MeshBasicMaterial({ map: new CanvasTexture(depC) }))
  depMat.map.colorSpace = SRGBColorSpace
  add(new PlaneGeometry(1.2, 0.7), depMat, 0, 0, 0.045, { parent: tv, shadow: false })
  // Water fountain + bin by the entrance.
  box(0.5, 0.9, 0.4, M.steel, 6.5, 0.45, H.minZ + 0.25, { r: 0.04 })
  box(0.45, 0.65, 0.45, mat('#3a3f4c', 0.5), -6.4, 0.33, H.minZ + 0.35, { r: 0.04 })

  // --- The screening room east of the hall (flagged passengers are tested here) ---
  const screen = buildScreenRoom({ root, O, M, add, box, solid, wallBox, canvasMat, picture, decal, uvScale })

  const ledTexRef = ledTex
  void preset
  return {
    screen,
    panels,
    hallPanels,
    lightMats,
    led: { canvas: ledCanvas, tex: ledTexRef, mat: ledMat, airport },
    clock: { hourHand, minuteHand, secondHand },
    lockButton,
    lockPanel: lock,
    cooler,
    taser: { dock, dockLight, label: { canvas: taserLabelC, tex: taserLabelTex } },
    camScreen: camDesk.userData.screen,
    blinkers,
    windows,
    mugTop,
    coffeeTop,
    door,
    exitDoor,
    hall,
    terminal,
    entrance,
    deskY,
    ledgeY: winY0 + 0.004,
    deskZ0,
    deskZ1,
    materials: M,
    surfaceAt(x, z) {
      if (z > R.maxZ + T) return x < R.minX - T ? 'tile' : 'carpet'
      if (x < R.minX - T) return 'tile'
      return Math.abs(x) < 5.7 && z > -3.7 && z < 4.9 ? 'carpet' : 'tile'
    },
  }
}

// --- Prop helpers ---------------------------------------------------------------------

// A flat-panel monitor on a stand at (x, deskY, z) facing +Z (rotated by ry).
export function monitor(parent, x, deskY, z, w, h, ry, M, add, box, screenMat = null) {
  const g = new Group()
  g.position.set(x, deskY, z)
  g.rotation.y = ry
  parent.add(g)
  box(0.22, 0.015, 0.16, M.black, 0, 0.008, 0, { parent: g })
  box(0.05, h * 0.55, 0.03, M.black, 0, h * 0.28, -0.03, { parent: g })
  box(w, h, 0.045, M.black, 0, h * 0.62, 0, { parent: g, r: 0.012 })
  const screen = add(new PlaneGeometry(w - 0.04, h - 0.04), decal(screenMat ?? new MeshStandardMaterial({ color: '#05070b', roughness: 0.15, metalness: 0.3 })), 0, h * 0.62, 0.027, { parent: g, shadow: false })
  const led = add(new PlaneGeometry(0.012, 0.012), neon('#3dff6e', 3), w / 2 - 0.04, h * 0.62 - h / 2 + 0.012, 0.028, { parent: g, shadow: false })
  void led
  g.userData.screen = screen
  return g
}

function phone(parent, x, deskY, z, M, box, add) {
  const g = new Group()
  g.position.set(x, deskY, z)
  g.rotation.y = 0.4
  parent.add(g)
  box(0.22, 0.06, 0.2, M.black, 0, 0.03, 0, { parent: g, r: 0.02 })
  box(0.22, 0.04, 0.06, M.black, 0, 0.08, -0.03, { parent: g, r: 0.02 })
  for (let i = 0; i < 9; i++) box(0.025, 0.01, 0.02, M.plastic, -0.04 + (i % 3) * 0.04, 0.062, 0.02 + Math.floor(i / 3) * 0.03, { parent: g, shadow: false })
  void add
}

function plant(root, x, z, M, add) {
  const g = new Group()
  g.position.set(x, 0, z)
  root.add(g)
  add(new CylinderGeometry(0.24, 0.18, 0.46, 18), M.terracotta, 0, 0.23, 0, { parent: g })
  add(new CylinderGeometry(0.22, 0.22, 0.02, 18), M.soil, 0, 0.45, 0, { parent: g, shadow: false })
  // Long blade leaves fanning out.
  const blade = new PlaneGeometry(0.07, 0.9, 1, 4)
  const pos = blade.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 0.45
    pos.setZ(i, y * y * 0.35)
    pos.setX(i, pos.getX(i) * (1 - y / 1.1))
  }
  blade.translate(0, 0.45, 0)
  blade.computeVertexNormals()
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + Math.random() * 0.3
    const m = new Mesh(blade, new MeshStandardMaterial({ color: i % 3 ? '#2f8a3c' : '#24702f', roughness: 0.7, side: DoubleSide }))
    m.position.set(Math.cos(a) * 0.05, 0.45, Math.sin(a) * 0.05)
    m.rotation.set(0, -a + Math.PI / 2, 0)
    m.rotateX(-0.15 - Math.random() * 0.35)
    m.scale.setScalar(0.7 + Math.random() * 0.5)
    m.castShadow = true
    g.add(m)
  }
  void M
}

function seat(root, x, z, ry, M, add, box) {
  const g = new Group()
  g.position.set(x, 0, z)
  g.rotation.y = ry
  root.add(g)
  box(0.56, 0.08, 0.52, M.seat, 0, 0.46, 0, { parent: g, r: 0.03 })
  const back = box(0.56, 0.55, 0.07, M.seat, 0, 0.78, -0.25, { parent: g, r: 0.03 })
  back.rotation.x = -0.12
  for (const s of [-0.3, 0.3]) box(0.04, 0.2, 0.4, M.steelDark, s, 0.6, -0.02, { parent: g })
  box(0.05, 0.42, 0.05, M.steelDark, 0, 0.21, 0, { parent: g })
  void add
}

function stanchion(root, x, z, M, add) {
  add(new CylinderGeometry(0.16, 0.18, 0.04, 20), M.steelDark, x, 0.02, z)
  add(new CylinderGeometry(0.03, 0.03, 0.92, 12), M.steel, x, 0.48, z)
  add(new CylinderGeometry(0.05, 0.05, 0.06, 14), M.steel, x, 0.95, z)
  void root
}

export { Vector2 }
