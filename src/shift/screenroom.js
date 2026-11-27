// The screening room: a windowless interview room east of the check-in hall, reached by
// two sliding steel doors in its west wall (one from the counter room for the officer,
// one from the passenger hall for the suspect). Built by buildRoom so the static parts are
// merged with the rest; everything that moves sits under a `dynamic` group.
//   table with the fingerprint scanner, the exam lamp on its arm, the decision box, a case
//   file and a recorder; the bolted suspect chair with wrist restraints; the officer's
//   stool; a caged pendant lamp with a light cone; the evidence screen and a height chart
//   on the wall behind the chair; a one-way mirror, acoustic panels, pipes, a corner
//   camera, an extinguisher, a first-aid box and the door signs.
// Room-local metres. The painters at the bottom draw every sign and screen in here.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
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
  Vector3,
} from 'three'
import { SHIFT } from '../config.js'
import { neon } from '../propkit.js'
import { mulberry32 } from '../textures.js'
import * as P from './paint.js'

const S = SHIFT.screening
const FONT = (px, w = 700) => `${w} ${px}px Fredoka, system-ui, sans-serif`
const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })
const hitMat = new MeshBasicMaterial({ visible: false })

// kit: { root, O, M, add, box, solid, wallBox, canvasMat, picture, decal, uvScale }
export function buildScreenRoom(kit) {
  const { root, O, M, add, box, solid, wallBox, canvasMat, picture, decal, uvScale } = kit
  const IR = S.room
  const W = IR.maxX - IR.minX
  const D = IR.maxZ - IR.minZ
  const cx = (IR.minX + IR.maxX) / 2
  const cz = (IR.minZ + IR.maxZ) / 2
  const Hh = IR.height
  const T = 0.2
  const faceW = -Math.PI / 2 // a picture on the east side of a wall, looking west (-X)
  const faceE = Math.PI / 2

  // --- Materials (a colder, harder room than the booth) ---
  const wallTex = P.tex(P.paintPlaster(512, 67, '#8d979a'), { repeat: [1, 1] })
  const floorTex = P.tex(P.paintVinyl(512, 71, '#3c4148', 2))
  const ceilTex = P.tex(P.paintCeiling(512, 9))
  const m = {
    wall: mat('#ffffff', 0.94, 0, { map: wallTex }),
    floor: mat('#ffffff', 0.5, 0, { map: floorTex }),
    ceil: mat('#b9bec6', 0.95, 0, { map: ceilTex }),
    steel: mat('#aab2c2', 0.3, 0.9),
    steelBrushed: mat('#8c94a4', 0.45, 0.8),
    steelDark: mat('#474d5c', 0.42, 0.75),
    gun: mat('#23262e', 0.5, 0.5),
    black: mat('#101116', 0.5, 0.2),
    rubber: mat('#15161b', 0.92),
    foam: mat('#2a2e36', 0.98),
    foamAlt: mat('#343943', 0.98),
    vinylSeat: mat('#1c2a52', 0.6),
    white: mat('#e9ecf1', 0.5),
    red: mat('#c9202a', 0.45),
    paper: mat('#f1ead7', 0.85),
    manila: mat('#d7b56a', 0.8),
    brass: mat('#c9a24a', 0.35, 0.8),
    mirror: mat('#0d1117', 0.05, 1, { envMapIntensity: 2.2 }),
    padGlass: mat('#0e2a22', 0.06, 0.6, { envMapIntensity: 1.8 }),
    wire: mat('#cfe6ff', 0.1, 0.2, { transparent: true, opacity: 0.28, depthWrite: false, side: DoubleSide }),
  }

  // --- Shell: floor, ceiling, three walls (the west wall is the existing building wall) ---
  add(uvScale(new PlaneGeometry(W, D), W / 2.4, D / 2.4), m.floor, cx, 0, cz, { rx: -Math.PI / 2, shadow: false }).receiveShadow = true
  add(uvScale(new PlaneGeometry(W, D), W / 2.4, D / 2.4), m.ceil, cx, Hh, cz, { rx: Math.PI / 2, shadow: false })
  solid(W / 2 + 0.3, 0.5, D / 2 + 0.3, cx, -0.5, cz)
  solid(W / 2 + 0.3, 0.3, D / 2 + 0.3, cx, Hh + 0.3, cz)
  wallBox(W + T * 2, Hh, T, m.wall, cx, Hh / 2, IR.maxZ + T / 2)
  wallBox(W + T * 2, Hh, T, m.wall, cx, Hh / 2, IR.minZ - T / 2)
  wallBox(T, Hh, D, m.wall, IR.maxX + T / 2, Hh / 2, cz)
  // Skin over the building wall on the room side (it is white plaster otherwise) and a
  // filler above its lower ceiling.
  const skin = decal(m.wall.clone())
  const doors = [S.staffDoorZ, S.suspectDoorZ]
  const hwOf = (z) => (z === S.staffDoorZ ? S.staffDoorHW : S.doorHW) // the officer's door is wider (player capsule)
  {
    const cuts = [IR.minZ, S.suspectDoorZ - S.doorHW, S.suspectDoorZ + S.doorHW, S.staffDoorZ - S.staffDoorHW, S.staffDoorZ + S.staffDoorHW, IR.maxZ]
    for (let i = 0; i < cuts.length - 1; i += 2) {
      const a = cuts[i]
      const b = cuts[i + 1]
      add(uvScale(new PlaneGeometry(b - a, Hh), (b - a) / 2.4, Hh / 2.4), skin, IR.minX + 0.006, Hh / 2, (a + b) / 2, { ry: faceE, shadow: false })
    }
    for (const z of doors) add(uvScale(new PlaneGeometry(hwOf(z) * 2, Hh - S.doorH), 0.4, 0.4), skin, IR.minX + 0.006, (Hh + S.doorH) / 2, z, { ry: faceE, shadow: false })
  }
  // Dark dado band and a rubber skirting all the way round.
  const dado = mat('#3a4250', 0.7)
  const skirt = (len, x, z, ry) => {
    const g = new Group()
    g.position.set(x, 0, z)
    g.rotation.y = ry
    root.add(g)
    box(len - 0.006, 0.12, 0.022, m.rubber, 0, 0.062, 0, { parent: g, shadow: false })
    box(len - 0.006, 0.05, 0.02, dado, 0, 1.02, 0, { parent: g, shadow: false })
  }
  skirt(W, cx, IR.maxZ - 0.013, Math.PI)
  skirt(W, cx, IR.minZ + 0.013, 0)
  skirt(D, IR.maxX - 0.013, cz, -Math.PI / 2)
  {
    const a = S.suspectDoorZ - S.doorHW - 0.1
    const b = S.suspectDoorZ + S.doorHW + 0.1
    const c = S.staffDoorZ - S.staffDoorHW - 0.1
    const d = S.staffDoorZ + S.staffDoorHW + 0.1
    for (const [z0, z1] of [[IR.minZ, a], [b, c], [d, IR.maxZ]]) skirt(z1 - z0, IR.minX + 0.02, (z0 + z1) / 2, Math.PI / 2)
  }

  // --- Doorways: steel liners through the 0.3 m building wall, thresholds, signs ---
  const wallX0 = IR.minX - 0.3 // public face of the building wall
  for (const z of doors) {
    const hw = hwOf(z)
    for (const s of [-1, 1]) box(0.34, S.doorH + 0.02, 0.04, m.steelDark, IR.minX - 0.15, (S.doorH + 0.02) / 2, z + s * (hw - 0.02))
    box(0.34, 0.04, hw * 2, m.steelDark, IR.minX - 0.15, S.doorH - 0.02, z)
    box(0.36, 0.012, hw * 2 - 0.08, m.steelBrushed, IR.minX - 0.15, 0.006, z, { shadow: false })
    // Architrave on the public side.
    for (const s of [-1, 1]) box(0.03, S.doorH + 0.1, 0.1, m.gun, wallX0 - 0.016, (S.doorH + 0.1) / 2, z + s * (hw + 0.05))
    box(0.03, 0.1, hw * 2 + 0.2, m.gun, wallX0 - 0.016, S.doorH + 0.05, z)
    // Hazard chevrons on the floor in front of each door.
    add(new PlaneGeometry(0.34, hw * 2), canvasMat(paintHazard(128, 384)), wallX0 - 0.19, 0.004, z, { rx: -Math.PI / 2, shadow: false })
  }
  picture(P.paintSign('SCREENING', { w: 512, h: 128, bg: '#7a1218', px: 60 }), 1.15, 0.29, wallX0 - 0.012, S.doorH + 0.34, S.staffDoorZ, faceW)
  picture(paintPlate('STAFF ONLY', 'Authorised officers'), 0.42, 0.2, wallX0 - 0.012, 1.55, S.staffDoorZ + S.staffDoorHW + 0.36, faceW)
  picture(P.paintSign('SCREENING ROOM', { w: 640, h: 128, bg: '#7a1218', px: 56 }), 1.5, 0.3, wallX0 - 0.012, S.doorH + 0.36, S.suspectDoorZ, faceW)
  picture(paintPlate('WAIT TO BE CALLED', 'Follow the officer'), 0.46, 0.2, wallX0 - 0.012, 1.55, S.suspectDoorZ + S.doorHW + 0.38, faceW)
  solid(0.05, S.doorH / 2, S.doorHW, IR.minX - 0.15, S.doorH / 2, S.suspectDoorZ) // the hall door only opens for suspects

  // Sliding door leaves, hung on a rail on the room side; `open` slides them along -Z.
  const makeDoor = (z) => {
    const hw = hwOf(z)
    const g = new Group()
    g.userData.dynamic = true
    g.position.set(IR.minX + 0.055, 0, z)
    root.add(g)
    const lw = hw * 2 + 0.12
    box(0.05, S.doorH + 0.04, lw, m.steelBrushed, 0, (S.doorH + 0.04) / 2, 0, { parent: g, r: 0.012 })
    // Pressed panel, kick plate, hazard strip, pull recess, wire-glass window.
    box(0.012, 0.92, lw - 0.24, m.steelDark, 0.028, 0.68, 0, { parent: g })
    box(0.014, 0.2, lw - 0.06, m.gun, 0.03, 0.12, 0, { parent: g })
    add(new PlaneGeometry(lw - 0.06, 0.09), canvasMat(paintHazard(256, 32)), 0.0375, 0.27, 0, { parent: g, ry: faceE, shadow: false })
    add(new PlaneGeometry(lw - 0.06, 0.09), canvasMat(paintHazard(256, 32)), -0.0265, 0.27, 0, { parent: g, ry: faceW, shadow: false })
    box(0.02, 0.3, 0.06, m.black, 0.03, 1.05, lw / 2 - 0.12, { parent: g, r: 0.01 })
    box(0.02, 0.3, 0.06, m.black, -0.03, 1.05, lw / 2 - 0.12, { parent: g, r: 0.01 })
    box(0.062, 0.5, 0.34, m.gun, 0, 1.62, 0, { parent: g, r: 0.01 })
    add(new PlaneGeometry(0.26, 0.42), m.wire, 0.033, 1.62, 0, { parent: g, ry: faceE, shadow: false }).renderOrder = 3
    add(new PlaneGeometry(0.26, 0.42), m.wire, -0.033, 1.62, 0, { parent: g, ry: faceW, shadow: false }).renderOrder = 3
    box(0.03, S.doorH, 0.03, m.rubber, 0, S.doorH / 2, lw / 2 + 0.012, { parent: g, shadow: false })
    // Rail + carriage (static) and a status lamp over the opening on both sides.
    box(0.07, 0.07, lw * 2 + 0.2, m.gun, IR.minX + 0.06, S.doorH + 0.1, z - lw / 2)
    for (const k of [-0.3, 0.3]) box(0.05, 0.1, 0.1, m.steelDark, 0, S.doorH + 0.07, k, { parent: g })
    const lamp = neon('#ff3a2a', 2.4)
    lamp.userData.unique = true
    add(new SphereGeometry(0.035, 12, 8), lamp, IR.minX + 0.11, S.doorH + 0.22, z, { shadow: false })
    add(new SphereGeometry(0.035, 12, 8), lamp, wallX0 - 0.04, S.doorH + 0.15, z - hw - 0.2, { shadow: false })
    box(0.03, 0.09, 0.09, m.gun, wallX0 - 0.016, S.doorH + 0.15, z - hw - 0.2)
    // Keypad by the public side.
    box(0.03, 0.18, 0.11, m.gun, wallX0 - 0.016, 1.25, z - hw - 0.2, { r: 0.008 })
    add(new PlaneGeometry(0.085, 0.14), canvasMat(paintKeypad()), wallX0 - 0.033, 1.25, z - hw - 0.2, { ry: faceW, shadow: false })
    return { g, z, lamp, open: 0, want: 0, slide: lw - 0.02 }
  }
  const staffDoor = makeDoor(S.staffDoorZ)
  const suspectDoor = makeDoor(S.suspectDoorZ)

  // --- Table (bolted down) ---
  const TB = S.table
  const TY = 0.76
  box(1.6, 0.045, 0.84, m.steelBrushed, TB.x, TY - 0.0225, TB.z, { r: 0.015 })
  box(1.5, 0.08, 0.74, m.steelDark, TB.x, TY - 0.085, TB.z)
  for (const sx of [-0.66, 0.66]) {
    box(0.07, TY - 0.13, 0.6, m.steelDark, TB.x + sx, (TY - 0.13) / 2 + 0.01, TB.z)
    box(0.2, 0.012, 0.76, m.gun, TB.x + sx, 0.007, TB.z)
    for (const bz of [-0.3, 0.3]) add(new CylinderGeometry(0.018, 0.018, 0.02, 8), m.steel, TB.x + sx, 0.022, TB.z + bz)
  }
  box(1.26, 0.05, 0.05, m.steelDark, TB.x, 0.2, TB.z) // stretcher
  solid(0.8, TY / 2, 0.42, TB.x, TY / 2, TB.z)
  // A steel loop welded to the table (for cuffs) and scratches of use: a coffee ring.
  add(new TorusGeometry(0.05, 0.01, 8, 16, Math.PI), m.steel, TB.x - 0.1, TY, TB.z - 0.24, { rx: 0 })
  add(new TorusGeometry(0.04, 0.004, 6, 20), mat('#3a2a1c', 0.9), TB.x + 0.36, TY + 0.0015, TB.z + 0.27, { rx: Math.PI / 2, shadow: false })

  // Fingerprint scanner on the suspect's side: slab body, dark glass pad, guide rails,
  // a status strip and a coiled cable to the box under the table.
  const scanner = new Group()
  scanner.position.set(TB.x - 0.02, TY, TB.z - 0.2)
  scanner.userData.dynamic = true
  root.add(scanner)
  box(0.34, 0.05, 0.3, m.gun, 0, 0.025, 0, { parent: scanner, r: 0.012 })
  box(0.3, 0.012, 0.2, m.steelDark, 0, 0.056, -0.03, { parent: scanner })
  const pad = box(0.24, 0.006, 0.15, m.padGlass.clone(), 0, 0.064, -0.03, { parent: scanner })
  pad.material.userData.unique = true
  pad.material.emissive.set('#19ff9a')
  pad.material.emissiveIntensity = 0
  for (const sx of [-0.13, 0.13]) box(0.012, 0.014, 0.15, m.steel, sx, 0.066, -0.03, { parent: scanner })
  const scanBarMat = neon('#3dffa0', 3)
  scanBarMat.userData.unique = true
  const scanBar = box(0.24, 0.004, 0.012, scanBarMat, 0, 0.069, -0.03, { parent: scanner, shadow: false })
  scanBar.visible = false
  const scanLed = neon('#ffb23d', 2.2)
  scanLed.userData.unique = true
  add(new PlaneGeometry(0.2, 0.012), scanLed, 0, 0.0515, 0.105, { parent: scanner, rx: -Math.PI / 2, shadow: false })
  add(new PlaneGeometry(0.3, 0.04), canvasMat(paintTiny('BIOMETRIC PAD  ·  RIGHT HAND', '#9fb0c8')), 0, 0.0512, 0.13, { parent: scanner, rx: -Math.PI / 2, shadow: false })
  for (let i = 0; i < 6; i++) add(new TorusGeometry(0.014, 0.004, 6, 10), m.black, TB.x + 0.19 + i * 0.012, TY - 0.06 - i * 0.05, TB.z - 0.18, { rx: Math.PI / 2, shadow: false })
  box(0.22, 0.14, 0.18, m.gun, TB.x + 0.3, 0.4, TB.z - 0.12, { r: 0.01 })

  // Exam lamp: a clamp on the table's east end, a two-part sprung arm and a small head
  // with a lens. The whole arm turns on its base, `elbow` folds and the head tilts.
  const lampBase = new Group()
  lampBase.position.set(TB.x + 0.62, TY, TB.z - 0.06)
  lampBase.userData.dynamic = true
  root.add(lampBase)
  box(0.09, 0.05, 0.09, m.gun, 0, 0.025, 0, { parent: lampBase, r: 0.01 })
  add(new CylinderGeometry(0.022, 0.026, 0.05, 12), m.steelDark, 0, 0.075, 0, { parent: lampBase })
  const lampArm = new Group()
  lampArm.position.set(0, 0.1, 0)
  lampBase.add(lampArm)
  const seg = (parent, len) => {
    for (const k of [-0.014, 0.014]) add(new CylinderGeometry(0.006, 0.006, len, 6), m.steel, k, len / 2, 0, { parent })
    add(new CylinderGeometry(0.004, 0.004, len * 0.7, 6), m.steelDark, 0, len / 2, 0.012, { parent, shadow: false }) // spring
    add(new CylinderGeometry(0.016, 0.016, 0.04, 10), m.gun, 0, len, 0, { parent, rz: Math.PI / 2 })
  }
  seg(lampArm, 0.36)
  const lampElbow = new Group()
  lampElbow.position.set(0, 0.36, 0)
  lampArm.add(lampElbow)
  seg(lampElbow, 0.32)
  const lampHead = new Group()
  lampHead.position.set(0, 0.32, 0)
  lampElbow.add(lampHead)
  add(new CylinderGeometry(0.034, 0.02, 0.1, 14), m.gun, 0, 0, 0.05, { parent: lampHead, rx: Math.PI / 2 })
  add(new CylinderGeometry(0.036, 0.036, 0.016, 14), m.steel, 0, 0, 0.105, { parent: lampHead, rx: Math.PI / 2 })
  const lensMat = neon('#fff4d0', 0.15)
  lensMat.userData.unique = true
  add(new CircleGeometry(0.03, 14), lensMat, 0, 0, 0.1135, { parent: lampHead, shadow: false })
  box(0.012, 0.02, 0.03, m.red, 0, 0.036, 0.03, { parent: lampHead }) // switch
  // A soft additive beam, shown while the light is on.
  const beamMat = new MeshBasicMaterial({ color: '#fff2c4', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const beamGeo = new ConeGeometry(0.11, 0.6, 14, 1, true)
  beamGeo.translate(0, -0.3, 0)
  const beam = add(beamGeo, beamMat, 0, 0, 0.115, { parent: lampHead, rx: -Math.PI / 2, shadow: false })
  beam.renderOrder = 4

  // Decision box at the west end of the table: two guarded mushroom buttons.
  const decide = new Group()
  decide.position.set(TB.x - 0.56, TY, TB.z + 0.2)
  decide.rotation.y = 0.25
  decide.userData.dynamic = true
  root.add(decide)
  box(0.36, 0.07, 0.2, m.gun, 0, 0.035, 0, { parent: decide, r: 0.012 })
  const wedge = box(0.36, 0.02, 0.2, m.steelDark, 0, 0.078, 0, { parent: decide })
  wedge.rotation.x = 0
  add(new PlaneGeometry(0.34, 0.07), canvasMat(paintButtons()), 0, 0.0895, 0.06, { parent: decide, rx: -Math.PI / 2, shadow: false })
  const buttons = {}
  for (const [id, x, color] of [['clear', -0.085, '#2bd65c'], ['detain', 0.085, '#ffa21f']]) {
    add(new CylinderGeometry(0.05, 0.054, 0.02, 18), m.steelBrushed, x, 0.098, -0.03, { parent: decide })
    const bm = mat(color, 0.35, 0.05)
    bm.emissive.set(color)
    bm.emissiveIntensity = 0.25
    bm.userData.unique = true
    const cap = add(new SphereGeometry(0.042, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), bm, x, 0.108, -0.03, { parent: decide })
    buttons[id] = { cap, mat: bm, y: 0.108, press: 0 }
  }

  // Case file, pen, a tape recorder with a blinking light and a paper cup.
  const folder = new Group()
  folder.position.set(TB.x + 0.24, TY, TB.z + 0.22)
  folder.rotation.y = -0.2
  root.add(folder)
  box(0.3, 0.008, 0.22, m.manila, 0, 0.004, 0, { parent: folder })
  for (let i = 0; i < 3; i++) box(0.27, 0.002, 0.2, m.paper, 0.004 * i, 0.01 + i * 0.0025, -0.004 * i, { parent: folder, ry: i * 0.03, shadow: false })
  add(new PlaneGeometry(0.26, 0.19), canvasMat(paintCaseSheet()), 0.008, 0.0175, -0.008, { parent: folder, rx: -Math.PI / 2, rz: 0.06, shadow: false })
  add(new CylinderGeometry(0.005, 0.005, 0.14, 6), m.black, 0.19, 0.006, 0.02, { parent: folder, rz: Math.PI / 2, ry: 0.5 })
  const rec = new Group()
  rec.position.set(TB.x - 0.3, TY, TB.z - 0.02)
  rec.rotation.y = 0.35
  rec.userData.dynamic = true
  root.add(rec)
  box(0.16, 0.04, 0.1, m.black, 0, 0.02, 0, { parent: rec, r: 0.008 })
  for (const k of [-0.035, 0.035]) add(new CylinderGeometry(0.02, 0.02, 0.004, 14), m.steelDark, k, 0.042, -0.005, { parent: rec })
  const recLed = neon('#ff2a2a', 2.6)
  recLed.userData.unique = true
  add(new SphereGeometry(0.006, 8, 6), recLed, 0.065, 0.043, 0.035, { parent: rec, shadow: false })
  const reels = rec.children.slice(1, 3)
  add(new CylinderGeometry(0.03, 0.024, 0.085, 12), m.white, TB.x + 0.52, TY + 0.0425, TB.z + 0.3)
  add(new CircleGeometry(0.027, 12), mat('#3a1e0e', 0.3), TB.x + 0.52, TY + 0.08, TB.z + 0.3, { rx: -Math.PI / 2, shadow: false })

  // --- Suspect chair: bolted steel frame, padded seat, arm rests with hinged restraints ---
  const CH = S.chair
  const chair = new Group()
  chair.position.set(CH.x, 0, CH.z)
  root.add(chair)
  for (const [x, z] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]]) {
    box(0.04, 0.46, 0.04, m.steelDark, x, 0.23, z, { parent: chair })
    add(new CylinderGeometry(0.05, 0.05, 0.012, 10), m.gun, x, 0.006, z, { parent: chair })
  }
  box(0.52, 0.03, 0.48, m.steelDark, 0, 0.47, 0, { parent: chair })
  box(0.46, 0.05, 0.42, m.vinylSeat, 0, 0.505, 0.01, { parent: chair, r: 0.02 })
  for (const x of [-0.24, 0.24]) box(0.04, 0.62, 0.04, m.steelDark, x, 0.79, -0.23, { parent: chair })
  box(0.46, 0.42, 0.05, m.vinylSeat, 0, 0.9, -0.215, { parent: chair, r: 0.02 })
  box(0.52, 0.04, 0.04, m.steelDark, 0, 1.11, -0.23, { parent: chair })
  for (const x of [-0.3, 0.3]) {
    box(0.03, 0.2, 0.03, m.steelDark, x, 0.6, 0.18, { parent: chair })
    box(0.06, 0.025, 0.42, m.steelBrushed, x, 0.71, 0.0, { parent: chair, r: 0.008 })
  }
  solid(0.28, 0.5, 0.26, CH.x, 0.5, CH.z - 0.06)
  // Restraints: a half-ring hinged on the outside of each arm rest, open (upright) at rest.
  const cuffs = []
  for (const sx of [-1, 1]) {
    const hinge = new Group()
    hinge.position.set(CH.x + sx * 0.335, 0.724, CH.z + 0.12)
    hinge.userData.dynamic = true
    root.add(hinge)
    const ring = add(new TorusGeometry(0.045, 0.011, 8, 16, Math.PI), m.steel, -sx * 0.045, 0, 0, { parent: hinge })
    ring.rotation.set(0, 0, 0)
    add(new CylinderGeometry(0.012, 0.012, 0.05, 8), m.gun, 0, 0, 0, { parent: hinge, rx: Math.PI / 2 })
    hinge.rotation.z = sx * 1.9 // swung open, clear of the wrist
    cuffs.push({ hinge, sx, k: 0 })
  }
  // Yellow box painted on the floor around the chair.
  add(new PlaneGeometry(1.5, 1.5), canvasMat(paintFloorBox(), { transparent: true, roughness: 0.8 }), CH.x, 0.005, CH.z - 0.02, { rx: -Math.PI / 2, shadow: false })
  // Floor drain between the chair and the door.
  add(new CircleGeometry(0.1, 16), m.gun, CH.x - 1.2, 0.006, CH.z - 0.9, { rx: -Math.PI / 2, shadow: false })
  for (let i = -2; i <= 2; i++) box(0.16 - Math.abs(i) * 0.03, 0.004, 0.012, m.steelBrushed, CH.x - 1.2, 0.009, CH.z - 0.9 + i * 0.035, { shadow: false })

  // --- Officer's stool (it rolls a little when you bump it; here it just sits) ---
  const stool = new Group()
  stool.position.set(TB.x + 0.1, 0, TB.z + 0.85)
  root.add(stool)
  add(new CylinderGeometry(0.19, 0.19, 0.07, 18), m.vinylSeat, 0, 0.52, 0, { parent: stool })
  add(new CylinderGeometry(0.025, 0.025, 0.4, 10), m.steel, 0, 0.3, 0, { parent: stool })
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const leg = box(0.26, 0.025, 0.035, m.steelDark, Math.cos(a) * 0.13, 0.09, Math.sin(a) * 0.13, { parent: stool })
    leg.rotation.y = -a
    add(new SphereGeometry(0.026, 8, 6), m.black, Math.cos(a) * 0.25, 0.028, Math.sin(a) * 0.25, { parent: stool })
  }
  solid(0.18, 0.28, 0.18, TB.x + 0.1, 0.28, TB.z + 0.85)

  // --- Pendant lamp over the table: cord, cage, shade, bulb and a faint cone of light ---
  const pend = new Group()
  pend.position.set(TB.x, Hh, TB.z - 0.05)
  pend.userData.dynamic = true
  root.add(pend)
  add(new CylinderGeometry(0.05, 0.05, 0.03, 12), m.gun, 0, -0.015, 0, { parent: pend })
  add(new CylinderGeometry(0.006, 0.006, 0.7, 6), m.black, 0, -0.38, 0, { parent: pend, shadow: false })
  const shade = add(new ConeGeometry(0.26, 0.2, 20, 1, true), mat('#2b3038', 0.5, 0.6, { side: DoubleSide }), 0, -0.82, 0, { parent: pend })
  shade.castShadow = false
  add(new CylinderGeometry(0.04, 0.05, 0.08, 10), m.gun, 0, -0.74, 0, { parent: pend })
  const bulbMat = neon('#ffe9b8', 3)
  bulbMat.userData.unique = true
  add(new SphereGeometry(0.055, 14, 10), bulbMat, 0, -0.9, 0, { parent: pend, shadow: false })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const bar = add(new CylinderGeometry(0.003, 0.003, 0.2, 4), m.steelDark, Math.cos(a) * 0.09, -0.93, Math.sin(a) * 0.09, { parent: pend, shadow: false })
    bar.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35)
  }
  add(new TorusGeometry(0.115, 0.004, 6, 18), m.steelDark, 0, -1.02, 0, { parent: pend, rx: Math.PI / 2, shadow: false })
  const coneMat = new MeshBasicMaterial({ color: '#ffe9b8', transparent: true, opacity: 0.02, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  coneMat.userData.unique = true
  const coneGeo = new ConeGeometry(1.25, 2.3, 24, 1, true)
  coneGeo.translate(0, -1.15, 0)
  add(coneGeo, coneMat, 0, -0.86, 0, { parent: pend, shadow: false }).renderOrder = 4
  // A warm pool on the table top and floor (fake, cheap).
  const pool = add(new CircleGeometry(1.5, 28), decal(new MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0.2, blending: AdditiveBlending, depthWrite: false })), TB.x, 0.008, TB.z - 0.05, { rx: -Math.PI / 2, shadow: false })
  pool.material.userData.unique = true

  // --- South wall (behind the chair): height chart, evidence screen ---
  const SZ = IR.minZ + 0.012
  picture(paintHeightChart(), 1.7, 2.3, CH.x, 1.3, SZ, 0, { roughness: 0.9 })
  const evC = P.canvas(768, 480)
  paintEvidence(evC, null)
  const evTex = new CanvasTexture(evC)
  evTex.colorSpace = SRGBColorSpace
  evTex.anisotropy = 8
  const evMat = decal(new MeshBasicMaterial({ map: evTex, toneMapped: false }))
  evMat.color.setScalar(1.25)
  const ev = new Group()
  ev.position.set(CH.x + 1.72, 1.78, IR.minZ + 0.02)
  ev.userData.dynamic = true
  root.add(ev)
  box(1.5, 0.96, 0.06, m.black, 0, 0, 0.03, { parent: ev, r: 0.02 })
  add(new PlaneGeometry(1.4, 0.875), evMat, 0, 0, 0.0625, { parent: ev, shadow: false })
  box(0.3, 0.2, 0.05, m.gun, 0, -0.1, 0.0, { parent: ev })
  const evLed = neon('#3dff6e', 2.4)
  evLed.userData.unique = true
  add(new PlaneGeometry(0.03, 0.012), evLed, 0.66, -0.455, 0.0615, { parent: ev, shadow: false })
  // Ruled camera target and a small sign.
  picture(paintPlate('LOOK AT THE LIGHT', 'Do not move'), 0.5, 0.22, CH.x - 1.25, 1.75, SZ, 0)

  // --- East wall: one-way mirror in a steel frame ---
  const EX = IR.maxX - 0.014
  add(new PlaneGeometry(3.0, 1.25), m.mirror, EX, 1.75, cz - 0.4, { ry: faceW, shadow: false })
  box(0.05, 0.07, 3.16, m.steelDark, EX - 0.012, 2.41, cz - 0.4)
  box(0.05, 0.07, 3.16, m.steelDark, EX - 0.012, 1.09, cz - 0.4)
  for (const s of [-1, 1]) box(0.05, 1.39, 0.07, m.steelDark, EX - 0.012, 1.75, cz - 0.4 + s * 1.545)
  box(0.1, 0.03, 3.1, m.gun, EX - 0.04, 1.05, cz - 0.4) // sill
  // Pipes along the top of the east wall, with brackets.
  for (const [y, r] of [[2.95, 0.035], [2.82, 0.022]]) add(new CylinderGeometry(r, r, D - 0.1, 10), m.steelBrushed, EX - 0.07, y, cz, { rx: Math.PI / 2 })
  for (let i = 0; i < 4; i++) box(0.1, 0.24, 0.03, m.gun, EX - 0.05, 2.9, IR.minZ + 0.9 + i * 1.8)
  // Extinguisher + first-aid box by the mirror.
  const ex = new Group()
  ex.position.set(EX - 0.13, 0, IR.maxZ - 0.75)
  root.add(ex)
  add(new CylinderGeometry(0.075, 0.075, 0.42, 14), m.red, 0, 0.62, 0, { parent: ex })
  add(new SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.red, 0, 0.83, 0, { parent: ex })
  add(new CylinderGeometry(0.02, 0.025, 0.06, 8), m.gun, 0, 0.93, 0, { parent: ex })
  box(0.03, 0.02, 0.12, m.black, 0, 0.96, 0.04, { parent: ex })
  box(0.02, 0.5, 0.16, m.gun, 0.1, 0.65, 0, { parent: ex })
  add(new PlaneGeometry(0.13, 0.16), canvasMat(paintTiny('FIRE', '#ffffff', '#c9202a', 44)), -0.076, 0.62, 0, { parent: ex, ry: faceW, shadow: false })
  picture(paintFirstAid(), 0.34, 0.34, EX, 1.6, IR.maxZ - 0.75, faceW)

  // --- North wall: acoustic foam tiles, a vent and a clock-less timer plate ---
  const NZ = IR.maxZ - 0.012
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
    const x = IR.minX + 1.75 + c * 0.62
    const y = 1.45 + r * 0.62
    box(0.58, 0.58, 0.05, (r + c) % 2 ? m.foam : m.foamAlt, x, y, NZ - 0.026, { r: 0.02, shadow: false })
    for (let k = -1; k <= 1; k++) box(0.5, 0.03, 0.03, m.black, x, y + k * 0.16, NZ - 0.062, { shadow: false })
  }
  box(0.7, 0.02, 0.4, m.white, IR.maxX - 1.0, Hh - 0.011, IR.maxZ - 0.9, { shadow: false })
  for (let i = 0; i < 6; i++) box(0.6, 0.012, 0.03, m.steelDark, IR.maxX - 1.0, Hh - 0.026, IR.maxZ - 1.05 + i * 0.06, { shadow: false })
  picture(paintPlate('ROOM B', 'Recording in progress'), 0.5, 0.22, IR.minX + 0.75, 2.05, NZ, Math.PI)

  // --- Corner camera with a blinking light ---
  const cam = new Group()
  cam.position.set(IR.maxX - 0.3, Hh - 0.28, IR.maxZ - 0.3)
  cam.rotation.set(0.45, -2.3, 0)
  cam.userData.dynamic = true
  root.add(cam)
  box(0.1, 0.1, 0.24, m.white, 0, 0, 0, { parent: cam, r: 0.02 })
  add(new CylinderGeometry(0.04, 0.045, 0.05, 14), m.black, 0, 0, 0.14, { parent: cam, rx: Math.PI / 2 })
  add(new CircleGeometry(0.03, 12), mat('#16264f', 0.05, 0.9, { envMapIntensity: 2 }), 0, 0, 0.166, { parent: cam, shadow: false })
  const camLed = neon('#ff2a2a', 2.6)
  camLed.userData.unique = true
  add(new SphereGeometry(0.008, 8, 6), camLed, 0.035, 0.035, 0.122, { parent: cam, shadow: false })
  box(0.03, 0.2, 0.03, m.gun, IR.maxX - 0.2, Hh - 0.12, IR.maxZ - 0.2)

  // --- Lie detector on a steel cart, to the suspect's right ---
  const PX = CH.x - 1.22
  const PZ = CH.z + 0.52
  const cart = new Group()
  cart.position.set(PX, 0, PZ)
  cart.rotation.y = 0.5
  root.add(cart)
  for (const [x, z] of [[-0.27, -0.2], [0.27, -0.2], [-0.27, 0.2], [0.27, 0.2]]) {
    add(new CylinderGeometry(0.014, 0.014, 0.8, 8), m.steel, x, 0.45, z, { parent: cart })
    add(new SphereGeometry(0.035, 10, 8), m.rubber, x, 0.035, z, { parent: cart })
  }
  box(0.6, 0.025, 0.46, m.steelBrushed, 0, 0.84, 0, { parent: cart, r: 0.01 })
  box(0.58, 0.02, 0.44, m.steelDark, 0, 0.3, 0, { parent: cart })
  add(new CylinderGeometry(0.012, 0.012, 0.46, 8), m.steel, -0.33, 0.88, 0, { parent: cart, rx: Math.PI / 2 })
  box(0.3, 0.16, 0.26, m.gun, 0.05, 0.39, 0, { parent: cart, r: 0.01 }) // spare paper + cuffs box
  solid(0.34, 0.45, 0.27, PX, 0.45, PZ, 0.5)
  // The instrument: case, chart bed with a paper strip, three pen arms, dials, lamps.
  const poly = new Group()
  poly.position.set(PX, 0.853, PZ)
  poly.rotation.y = 0.5
  poly.userData.dynamic = true
  root.add(poly)
  box(0.5, 0.09, 0.36, mat('#3d2f24', 0.6), 0, 0.045, 0, { parent: poly, r: 0.012 })
  box(0.46, 0.012, 0.32, m.gun, 0, 0.096, 0, { parent: poly })
  const chartC = paintChartPaper()
  const chartTex = new CanvasTexture(chartC)
  chartTex.colorSpace = SRGBColorSpace
  chartTex.wrapS = 1000 // RepeatWrapping
  chartTex.repeat.set(1.4, 1)
  const chartMat = decal(new MeshStandardMaterial({ map: chartTex, roughness: 0.85 }))
  add(new PlaneGeometry(0.3, 0.2), chartMat, -0.05, 0.1035, 0.02, { parent: poly, rx: -Math.PI / 2, shadow: false })
  for (const x of [-0.21, 0.11]) add(new CylinderGeometry(0.02, 0.02, 0.21, 12), m.paper, x, 0.118, 0.02, { parent: poly, rx: Math.PI / 2 })
  const pens = []
  for (const [i, color] of ['#2f6fd0', '#c9202a', '#1c8f3a'].entries()) {
    const pivot = new Group()
    pivot.position.set(0.17, 0.114, -0.045 + i * 0.065)
    poly.add(pivot)
    box(0.15, 0.006, 0.008, m.steel, -0.075, 0.004, 0, { parent: pivot, shadow: false })
    add(new ConeGeometry(0.006, 0.02, 6), mat(color, 0.4), -0.15, -0.002, 0, { parent: pivot, shadow: false })
    add(new CylinderGeometry(0.012, 0.012, 0.014, 10), m.gun, 0, 0.004, 0, { parent: pivot })
    pens.push(pivot)
  }
  for (const [i, x] of [-0.16, -0.09, -0.02].entries()) {
    add(new CylinderGeometry(0.018, 0.02, 0.02, 12), i === 1 ? m.red : m.steelBrushed, x, 0.112, -0.135, { parent: poly })
  }
  add(new CylinderGeometry(0.04, 0.04, 0.008, 18), m.white, 0.12, 0.106, -0.13, { parent: poly })
  const dialNeedle = box(0.004, 0.003, 0.036, m.red, 0.12, 0.112, -0.13, { parent: poly, shadow: false })
  const polyLed = neon('#ffb23d', 2.4)
  polyLed.userData.unique = true
  add(new SphereGeometry(0.008, 8, 6), polyLed, 0.2, 0.106, 0.13, { parent: poly, shadow: false })
  add(new PlaneGeometry(0.16, 0.03), canvasMat(paintTiny('POLYGRAPH  ·  3 CHANNEL', '#d9c9a8')), -0.1, 0.1028, 0.145, { parent: poly, rx: -Math.PI / 2, shadow: false })
  // Leads: a coiled cable over to the chair, ending in a finger clip on the arm rest.
  for (let i = 0; i < 9; i++) {
    const u = i / 8
    add(new TorusGeometry(0.016, 0.004, 6, 10), m.black, lerpN(PX + 0.2, CH.x - 0.36, u), lerpN(0.9, 0.74, u) - Math.sin(u * Math.PI) * 0.22, lerpN(PZ - 0.1, CH.z + 0.1, u), { ry: 0.6, shadow: false })
  }
  box(0.05, 0.03, 0.07, m.gun, CH.x - 0.3, 0.74, CH.z + 0.16, { r: 0.008 })
  const clipLed = neon('#ff3a2a', 2.4)
  clipLed.userData.unique = true
  add(new SphereGeometry(0.006, 8, 6), clipLed, CH.x - 0.3, 0.758, CH.z + 0.19, { shadow: false })

  // --- Brain scanner: a sensor halo on a telescoping ceiling column over the chair,
  // and its console on a pedestal to the suspect's left ---
  const HX = CH.x
  const HZ = CH.z + 0.06
  add(new CylinderGeometry(0.11, 0.11, 0.03, 16), m.gun, HX, Hh - 0.015, HZ)
  add(new CylinderGeometry(0.045, 0.045, 0.5, 12), m.steelDark, HX, Hh - 0.28, HZ)
  const halo = new Group()
  halo.position.set(HX, Hh - 0.62, HZ)
  halo.userData.dynamic = true
  root.add(halo)
  const haloStem = add(new CylinderGeometry(0.03, 0.03, 1, 10), m.steel, 0, 0.5, 0, { parent: halo })
  add(new SphereGeometry(0.05, 12, 8), m.gun, 0, 0.0, 0, { parent: halo })
  const yoke = new Group()
  halo.add(yoke)
  // Yoke: a crossbar under the column and two drops that carry the ring's bearings.
  for (const s of [-1, 1]) {
    box(0.025, 0.2, 0.035, m.steelDark, s * 0.38, -0.215, 0, { parent: yoke })
    add(new CylinderGeometry(0.022, 0.022, 0.05, 10), m.steel, s * 0.38, -0.3, 0, { parent: yoke, rz: Math.PI / 2 })
  }
  add(new CylinderGeometry(0.02, 0.02, 0.12, 8), m.steelDark, 0, -0.07, 0, { parent: yoke })
  box(0.78, 0.03, 0.04, m.steelDark, 0, -0.13, 0, { parent: yoke })
  const ring = new Group()
  ring.position.y = -0.3
  halo.add(ring)
  add(new TorusGeometry(0.37, 0.045, 10, 36), m.gun, 0, 0, 0, { parent: ring, rx: Math.PI / 2 })
  const haloGlow = neon('#39e0ff', 0.3)
  haloGlow.userData.unique = true
  add(new TorusGeometry(0.325, 0.012, 6, 36), haloGlow, 0, 0, 0, { parent: ring, rx: Math.PI / 2, shadow: false })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const nub = box(0.06, 0.07, 0.05, m.steelBrushed, Math.cos(a) * 0.37, 0, Math.sin(a) * 0.37, { parent: ring, r: 0.01 })
    nub.rotation.y = -a
    add(new SphereGeometry(0.012, 8, 6), i % 2 ? haloGlow : m.black, Math.cos(a) * 0.325, -0.028, Math.sin(a) * 0.325, { parent: ring, shadow: false })
  }
  // A soft curtain of light under the ring while it scans.
  const haloBeam = new MeshBasicMaterial({ color: '#39e0ff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  haloBeam.userData.unique = true
  const beamCyl = new CylinderGeometry(0.33, 0.3, 0.5, 24, 1, true)
  beamCyl.translate(0, -0.25, 0)
  add(beamCyl, haloBeam, 0, 0, 0, { parent: ring, shadow: false }).renderOrder = 4
  // Console pedestal.
  const BX = CH.x + 1.2
  const BZ = CH.z + 0.5
  const bcon = new Group()
  bcon.position.set(BX, 0, BZ)
  bcon.rotation.y = -0.5
  bcon.userData.dynamic = true
  root.add(bcon)
  add(new CylinderGeometry(0.2, 0.24, 0.03, 16), m.gun, 0, 0.015, 0, { parent: bcon })
  add(new CylinderGeometry(0.035, 0.035, 0.86, 10), m.steel, 0, 0.45, 0, { parent: bcon })
  const head = new Group()
  head.position.set(0, 0.94, 0)
  head.rotation.x = -0.5
  bcon.add(head)
  box(0.44, 0.3, 0.07, m.gun, 0, 0, 0, { parent: head, r: 0.012 })
  const brainC = P.canvas(384, 240)
  paintBrainIdle(brainC, 0)
  const brainTex = new CanvasTexture(brainC)
  brainTex.colorSpace = SRGBColorSpace
  const brainMat = decal(new MeshBasicMaterial({ map: brainTex, toneMapped: false }))
  add(new PlaneGeometry(0.3, 0.19), brainMat, -0.05, 0.03, 0.037, { parent: head, shadow: false })
  for (const [i, c] of ['#39e0ff', '#3dff8e', '#ffb23d'].entries()) add(new CylinderGeometry(0.014, 0.016, 0.014, 10), mat(c, 0.4, 0.1, { emissive: c, emissiveIntensity: 0.5 }), 0.16, 0.085 - i * 0.055, 0.04, { parent: head, rx: Math.PI / 2 })
  add(new PlaneGeometry(0.3, 0.03), canvasMat(paintTiny('CORTEX IMAGER', '#9fe8ff')), -0.05, -0.108, 0.0365, { parent: head, shadow: false })
  solid(0.2, 0.55, 0.2, BX, 0.55, BZ)
  // Cable up the wall to the column.
  for (let i = 0; i < 5; i++) add(new TorusGeometry(0.02, 0.005, 6, 10), m.black, lerpN(BX, HX + 0.1, i / 4), lerpN(0.9, Hh - 0.2, i / 4) + Math.sin((i / 4) * Math.PI) * 0.1, lerpN(BZ, HZ, i / 4), { shadow: false })

  // --- Hit boxes ---
  const hits = {}
  const hit = (id, w, h, d, x, y, z) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), hitMat)
    mesh.position.set(x, y, z)
    mesh.userData.hitId = id
    mesh.userData.dynamic = true
    root.add(mesh)
    hits[id] = { mesh, anchor: new Vector3(O.x + x, O.y + y + h / 2 + 0.06, O.z + z) }
  }
  hit('eye', 0.3, 0.8, 0.3, TB.x + 0.62, TY + 0.4, TB.z - 0.06)
  hit('print', 0.4, 0.2, 0.36, TB.x - 0.02, TY + 0.08, TB.z - 0.2)
  hit('clear', 0.17, 0.18, 0.2, TB.x - 0.64, TY + 0.1, TB.z + 0.18)
  hit('detain', 0.17, 0.18, 0.2, TB.x - 0.47, TY + 0.1, TB.z + 0.22)
  hit('lie', 0.6, 0.34, 0.5, PX, 1.0, PZ)
  hit('brain', 0.5, 0.5, 0.4, BX, 0.96, BZ)

  return {
    doors: { staff: staffDoor, suspect: suspectDoor },
    lamp: { base: lampBase, arm: lampArm, elbow: lampElbow, head: lampHead, lens: lensMat, beam: beamMat },
    scanner: { g: scanner, pad, bar: scanBar, barMat: scanBarMat, led: scanLed },
    buttons,
    cuffs,
    rec: { led: recLed, reels },
    cam: { led: camLed },
    pend: { g: pend, bulb: bulbMat, cone: coneMat, pool: pool.material },
    evidence: { canvas: evC, tex: evTex, led: evLed },
    poly: { pens, chart: chartTex, needle: dialNeedle, led: polyLed, clip: clipLed },
    halo: { g: halo, ring, glow: haloGlow, beam: haloBeam, stem: haloStem, restY: Hh - 0.62, screen: { canvas: brainC, tex: brainTex } },
    hits,
    // Where the room's own lights go (index.js creates them inside its budget).
    lightAt: { x: TB.x, y: Hh - 1.0, z: TB.z - 0.05 },
    faceAt: { x: CH.x, y: 1.52, z: CH.z + 0.1 },
    padAt: { x: TB.x - 0.02, y: TY + 0.07, z: TB.z - 0.23 },
  }
}

const lerpN = (a, b, u) => a + (b - a) * u

// --- Painters ----------------------------------------------------------------------

// The polygraph's paper: a fine grid with three faint old traces (the texture scrolls).
function paintChartPaper() {
  const c = P.canvas(512, 256)
  const g = c.getContext('2d')
  g.fillStyle = '#f3ecd8'
  g.fillRect(0, 0, 512, 256)
  g.strokeStyle = 'rgba(200,90,70,0.28)'
  g.lineWidth = 1
  for (let x = 0; x < 512; x += 16) {
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, 256)
    g.stroke()
  }
  for (let y = 0; y < 256; y += 16) {
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(512, y)
    g.stroke()
  }
  for (const [i, color] of ['#2f6fd0', '#c9202a', '#1c8f3a'].entries()) {
    g.strokeStyle = color
    g.lineWidth = 2
    g.beginPath()
    for (let x = 0; x <= 512; x += 4) {
      const y = 56 + i * 72 + Math.sin(x * 0.049 * (i + 1)) * 9 + (i === 1 && x % 64 < 8 ? -22 : 0)
      if (x) g.lineTo(x, y)
      else g.moveTo(x, y)
    }
    g.stroke()
  }
  return c
}

// The brain scanner's console screen at rest: a slow trace and a status word.
export function paintBrainIdle(c, t, word = 'STANDBY', color = '#39e0ff') {
  const g = c.getContext('2d')
  const w = c.width
  const h = c.height
  g.fillStyle = '#04121a'
  g.fillRect(0, 0, w, h)
  g.strokeStyle = 'rgba(57,224,255,0.14)'
  g.lineWidth = 1
  for (let x = 0; x < w; x += 24) {
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, h)
    g.stroke()
  }
  g.strokeStyle = color
  g.lineWidth = 3
  g.beginPath()
  for (let x = 0; x <= w; x += 4) {
    const y = h * 0.42 + Math.sin(x * 0.05 + t * 3) * 16 * Math.sin(x * 0.011 + t) + Math.sin(x * 0.21 + t * 9) * 4
    if (x) g.lineTo(x, y)
    else g.moveTo(x, y)
  }
  g.stroke()
  g.fillStyle = color
  g.font = FONT(40)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(word, w / 2, h * 0.8)
}

function glowTex() {
  const c = P.canvas(128, 128)
  const g = c.getContext('2d')
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,236,190,1)')
  r.addColorStop(0.5, 'rgba(255,226,170,0.35)')
  r.addColorStop(1, 'rgba(255,226,170,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// Yellow / black diagonal stripes.
export function paintHazard(w = 256, h = 64) {
  const c = P.canvas(w, h)
  const g = c.getContext('2d')
  g.fillStyle = '#f2c21a'
  g.fillRect(0, 0, w, h)
  g.fillStyle = '#16171c'
  const s = Math.min(w, h) * 0.9
  for (let x = -h * 2; x < w + h * 2; x += s * 2) {
    g.beginPath()
    g.moveTo(x, h)
    g.lineTo(x + s, h)
    g.lineTo(x + s + h, 0)
    g.lineTo(x + h, 0)
    g.fill()
  }
  return c
}

function paintPlate(title, sub) {
  const c = P.canvas(512, 224)
  const g = c.getContext('2d')
  g.fillStyle = '#e9ecf1'
  g.fillRect(0, 0, 512, 224)
  g.fillStyle = '#7a1218'
  g.fillRect(0, 0, 512, 22)
  g.fillRect(0, 202, 512, 22)
  g.fillStyle = '#16171c'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  let px = 62
  g.font = FONT(px)
  while (g.measureText(title).width > 470 && px > 20) g.font = FONT((px -= 2))
  g.fillText(title, 256, 96)
  g.font = FONT(30, 500)
  g.fillStyle = '#4a5060'
  g.fillText(sub, 256, 160)
  for (const [x, y] of [[20, 44], [492, 44], [20, 180], [492, 180]]) {
    g.fillStyle = '#9aa0ad'
    g.beginPath()
    g.arc(x, y, 7, 0, Math.PI * 2)
    g.fill()
  }
  return c
}

function paintTiny(text, fg = '#ffffff', bg = null, px = 22) {
  const c = P.canvas(512, bg ? 512 : 64)
  const g = c.getContext('2d')
  if (bg) {
    g.fillStyle = bg
    g.fillRect(0, 0, c.width, c.height)
  } else {
    g.fillStyle = '#23262e'
    g.fillRect(0, 0, c.width, c.height)
  }
  g.fillStyle = fg
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = FONT(bg ? px * 4 : px + 8)
  g.fillText(text, c.width / 2, c.height / 2 + 2)
  return c
}

function paintKeypad() {
  const c = P.canvas(128, 208)
  const g = c.getContext('2d')
  g.fillStyle = '#16181e'
  g.fillRect(0, 0, 128, 208)
  g.fillStyle = '#0c3a26'
  g.fillRect(12, 10, 104, 34)
  g.fillStyle = '#3dff8e'
  g.font = FONT(22)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('LOCKED', 64, 28)
  for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) {
    g.fillStyle = '#3a3f4c'
    g.fillRect(14 + k * 36, 54 + r * 37, 28, 29)
    g.fillStyle = '#d9dde6'
    g.font = FONT(18, 600)
    g.fillText('123456789*0#'[r * 3 + k], 28 + k * 36, 69 + r * 37)
  }
  return c
}

function paintButtons() {
  const c = P.canvas(544, 112)
  const g = c.getContext('2d')
  g.fillStyle = '#23262e'
  g.fillRect(0, 0, 544, 112)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = FONT(46)
  g.fillStyle = '#2bd65c'
  g.fillText('CLEAR', 136, 58)
  g.fillStyle = '#ffa21f'
  g.fillText('DETAIN', 408, 58)
  return c
}

function paintCaseSheet() {
  const c = P.canvas(416, 304)
  const g = c.getContext('2d')
  g.fillStyle = '#f4efe0'
  g.fillRect(0, 0, 416, 304)
  g.fillStyle = '#7a1218'
  g.font = FONT(26)
  g.fillText('SCREENING REPORT', 18, 36)
  g.fillStyle = '#8b8672'
  for (let i = 0; i < 9; i++) g.fillRect(18, 62 + i * 25, 380 - ((i * 53) % 130), 5)
  g.strokeStyle = '#7a1218'
  g.lineWidth = 4
  g.strokeRect(288, 214, 104, 62)
  g.font = FONT(20)
  g.fillStyle = '#7a1218'
  g.fillText('FORM 7-B', 296, 252)
  return c
}

function paintFloorBox() {
  const c = P.canvas(512, 512)
  const g = c.getContext('2d')
  g.clearRect(0, 0, 512, 512)
  const hz = paintHazard(512, 28)
  g.globalAlpha = 0.85
  g.drawImage(hz, 0, 0)
  g.drawImage(hz, 0, 484)
  g.save()
  g.translate(256, 256)
  g.rotate(Math.PI / 2)
  g.drawImage(hz, -256, -256)
  g.drawImage(hz, -256, 228)
  g.restore()
  return c
}

// Mugshot-style height lines behind the chair.
function paintHeightChart() {
  const w = 544
  const h = 736
  const c = P.canvas(w, h)
  const g = c.getContext('2d')
  g.fillStyle = '#e7e9ee'
  g.fillRect(0, 0, w, h)
  g.fillStyle = '#16171c'
  g.textBaseline = 'middle'
  // 15 cm (bottom of the panel) to 245 cm (top): 3.2 px per cm.
  for (let cm = 20; cm <= 240; cm += 5) {
    const y = h - (cm - 15) * 3.2
    const major = cm % 20 === 0
    g.globalAlpha = major ? 0.9 : 0.35
    g.fillRect(major ? 70 : 96, y - (major ? 2.5 : 1), w - (major ? 140 : 192), major ? 5 : 2)
    if (major) {
      g.globalAlpha = 0.9
      g.font = FONT(30)
      g.textAlign = 'left'
      g.fillText(String(cm), 12, y)
      g.textAlign = 'right'
      g.fillText(String(cm), w - 12, y)
    }
  }
  g.globalAlpha = 1
  return c
}

function paintFirstAid() {
  const c = P.canvas(256, 256)
  const g = c.getContext('2d')
  g.fillStyle = '#eef1f4'
  g.fillRect(0, 0, 256, 256)
  g.strokeStyle = '#1c8f3a'
  g.lineWidth = 14
  g.strokeRect(7, 7, 242, 242)
  g.fillStyle = '#1c8f3a'
  g.fillRect(104, 52, 48, 152)
  g.fillRect(52, 104, 152, 48)
  return c
}

// The evidence screen. s = null (idle) or
// { name, idNo, left (e.g. 'Tests left: 2'), status, statusColor, tests: [{ label, state: 'pending'|'pass'|'fail'|'unclear'|'locked', note, shaky }] }
export function paintEvidence(c, s, blink = true) {
  const g = c.getContext('2d')
  const w = c.width
  const h = c.height
  g.fillStyle = '#070b14'
  g.fillRect(0, 0, w, h)
  g.fillStyle = '#7a1218'
  g.fillRect(0, 0, w, 66)
  g.fillStyle = '#ffffff'
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  g.font = FONT(36)
  g.fillText('SCREENING  ·  ROOM B', 24, 35)
  g.textAlign = 'right'
  g.font = FONT(26, 600)
  g.fillStyle = blink ? '#ff5a5a' : '#7a2a2a'
  g.fillText(s ? '● REC' : 'STANDBY', w - 24, 35)
  if (!s) {
    g.textAlign = 'center'
    g.fillStyle = '#5d6b86'
    g.font = FONT(44)
    g.fillText('NO SUSPECT', w / 2, h / 2 - 10)
    g.font = FONT(26, 500)
    g.fillText('Flag a passenger at the desk intercom', w / 2, h / 2 + 44)
    return
  }
  g.textAlign = 'left'
  g.fillStyle = '#ffffff'
  g.font = FONT(34)
  g.fillText(s.name, 24, 98)
  g.fillStyle = '#8fa3c8'
  g.font = FONT(22, 500)
  g.fillText(`${s.idNo}   ·   ${s.left}`, 24, 132)
  const colors = { pending: '#5d6b86', pass: '#3dff8e', fail: '#ff4d4d', unclear: '#ffcf3d', locked: '#5d6b86' }
  const words = { pending: 'NOT RUN', pass: 'NORMAL', fail: 'ABNORMAL', unclear: 'UNCLEAR', locked: 'LOCKED' }
  s.tests.forEach((t, i) => {
    const y = 154 + i * 68
    g.fillStyle = '#101a2e'
    g.fillRect(20, y, w - 40, 60)
    g.fillStyle = colors[t.state]
    g.fillRect(20, y, 10, 60)
    g.fillStyle = '#ffffff'
    g.font = FONT(27)
    g.textAlign = 'left'
    g.fillText(t.label, 46, y + 21)
    g.fillStyle = '#8fa3c8'
    g.font = FONT(18, 500)
    g.fillText(t.note ?? '', 46, y + 45)
    g.textAlign = 'right'
    g.fillStyle = colors[t.state]
    g.font = FONT(30)
    g.fillText(words[t.state] + (t.shaky ? ' ?' : ''), w - 36, y + 31)
  })
  g.textAlign = 'center'
  g.fillStyle = s.statusColor ?? '#ffcf3d'
  g.font = FONT(30)
  g.fillText(s.status ?? '', w / 2, h - 22)
}

// A fingertip print: ridges as distorted rings around a core, clipped to an oval.
// opts: { mirror, ridges (false = a smooth, featureless pad), color, alpha, bg }
export function drawPrint(g, cx, cy, r, seed, opts = {}) {
  const rand = mulberry32(seed >>> 0)
  const { mirror = false, ridges = true, color = '#bfe9ff', alpha = 1, bg = null } = opts
  const tilt = (rand() - 0.5) * 0.9
  const asp = 0.62 + rand() * 0.3
  const h1 = 0.1 + rand() * 0.16
  const h2 = 0.04 + rand() * 0.1
  const p1 = rand() * 6.283
  const p2 = rand() * 6.283
  const k1 = 2 + Math.floor(rand() * 2)
  const k2 = 3 + Math.floor(rand() * 3)
  const ox = (rand() - 0.5) * 0.24
  const oy = (rand() - 0.5) * 0.2 + 0.08
  const breaks = Array.from({ length: 26 }, () => [rand(), rand() * 6.283, 0.12 + rand() * 0.3])
  g.save()
  g.translate(cx, cy)
  if (mirror) g.scale(-1, 1)
  g.beginPath()
  g.ellipse(0, 0, r * 0.74, r, 0, 0, Math.PI * 2)
  if (bg) {
    g.fillStyle = bg
    g.fill()
  }
  g.clip()
  g.globalAlpha = alpha
  if (!ridges) {
    // Skin with nothing on it: a soft blotchy pad.
    const gr = g.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r)
    gr.addColorStop(0, color)
    gr.addColorStop(1, 'rgba(0,0,0,0)')
    g.globalAlpha = alpha * 0.35
    g.fillStyle = gr
    g.fillRect(-r, -r, r * 2, r * 2)
    g.restore()
    return { cx: cx + (mirror ? -1 : 1) * ox * r, cy: cy + oy * r }
  }
  g.strokeStyle = color
  g.lineWidth = Math.max(1.2, r * 0.028)
  g.lineCap = 'round'
  const n = 22
  for (let i = 1; i <= n; i++) {
    const rr = (i / n) * r * 1.5
    const gaps = breaks.filter((b) => Math.abs(b[0] - i / n) < 0.035)
    g.beginPath()
    let pen = false
    for (let a = 0; a <= 6.2832 + 0.05; a += 0.05) {
      if (gaps.some((b) => Math.abs(Math.atan2(Math.sin(a - b[1]), Math.cos(a - b[1]))) < b[2] * 0.5)) {
        pen = false
        continue
      }
      const wob = 1 + h1 * Math.sin(a * k1 + p1 + i * 0.12) + h2 * Math.sin(a * k2 + p2 - i * 0.2)
      const x0 = Math.cos(a) * rr * wob * asp
      const y0 = Math.sin(a) * rr * wob
      const x = ox * r + x0 * Math.cos(tilt) - y0 * Math.sin(tilt)
      const y = oy * r + x0 * Math.sin(tilt) + y0 * Math.cos(tilt)
      if (pen) g.lineTo(x, y)
      else g.moveTo(x, y)
      pen = true
    }
    g.stroke()
  }
  g.restore()
  return { cx: cx + (mirror ? -1 : 1) * ox * r, cy: cy + oy * r }
}
