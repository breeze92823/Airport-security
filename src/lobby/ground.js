// The ground of the lobby: an asphalt plaza with painted markings and raised
// sidewalks, a perimeter of pale stone pillars with black iron fencing (solid
// wall where the leaderboards hang), gates to the off-limits buildings, street
// lamps, a lawn and a dense pine/oak forest beyond, and lattice power pylons
// with sagging lines on the skyline. Repeated parts are instanced.
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Vector2,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LOBBY } from '../config.js'
import { RAPIER, addFixed } from '../physics.js'
import { label, neon, put, solidBox } from '../propkit.js'
import { fbm, mulberry32, paintPavement } from '../textures.js'
import { addSurface, lightPool, mats, rbox, streetLamp } from './kit.js'
import { paintAsphalt, paintLawn, tex } from './paint.js'

// Collects many transforms of one geometry+material and emits one InstancedMesh.
class Instancer {
  constructor(geo, material, { shadows = true, colors = false } = {}) {
    this.geo = geo
    this.material = material
    this.shadows = shadows
    this.colors = colors
    this.matrices = []
    this.tints = []
  }
  add(x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, tint = null) {
    const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(sx, sy, sz))
    this.matrices.push(m)
    if (this.colors) this.tints.push(tint ?? new Color(1, 1, 1))
  }
  addMatrix(m, tint) {
    this.matrices.push(m)
    if (this.colors) this.tints.push(tint)
  }
  build(parent) {
    if (!this.matrices.length) return null
    const mesh = new InstancedMesh(this.geo, this.material, this.matrices.length)
    this.matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
    if (this.colors) this.tints.forEach((c, i) => mesh.setColorAt(i, c))
    mesh.castShadow = this.shadows
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    parent.add(mesh)
    return mesh
  }
}
const UP = new Vector3(0, 1, 0)

const P = LOBBY.plaza
const W = LOBBY.wall

export function buildGround(root, { addLight } = {}) {
  const m = mats()
  const lamps = []

  // --- Lawn outside the walls ---
  const lawnTex = tex(paintLawn(), { repeat: [120, 120] })
  const lawn = new Mesh(new PlaneGeometry(800, 800), new MeshStandardMaterial({ color: '#7f9a70', map: lawnTex, roughness: 1 }))
  lawn.rotation.x = -Math.PI / 2
  lawn.position.y = -0.03
  lawn.receiveShadow = true
  root.add(lawn)
  addFixed(RAPIER.ColliderDesc.cuboid(400, 1, 400), { x: 0, y: -1, z: 0 }, null, { friction: 0.9 })

  // --- Asphalt plaza ---
  const asphalt = paintAsphalt()
  const pw = P.maxX - P.minX + 4
  const pd = P.maxZ - P.minZ + 12
  const tile = 6
  // Large-scale variation (patching, wear along the lanes) in vertex colours,
  // so the 6 m texture tile never reads as a repeat.
  const plazaGeo = new PlaneGeometry(pw, pd, 96, 84)
  const wear = fbm(128, 3, 4, 2024)
  const pos = plazaGeo.attributes.position
  const tint = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) / pw + 0.5) * 127
    const v = (pos.getY(i) / pd + 0.5) * 127
    const n = wear[(Math.floor(v) & 127) * 128 + (Math.floor(u) & 127)]
    const lane = Math.exp(-Math.pow(pos.getX(i) / 6, 2)) * 0.06 // polished centre lane
    const k = 0.84 + n * 0.3 + lane
    tint[i * 3] = k
    tint[i * 3 + 1] = k
    tint[i * 3 + 2] = k * 1.02
  }
  plazaGeo.setAttribute('color', new Float32BufferAttribute(tint, 3))
  const plaza = new Mesh(
    plazaGeo,
    new MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      map: tex(asphalt.color, { repeat: [pw / tile, pd / tile] }),
      normalMap: tex(asphalt.normal, { repeat: [pw / tile, pd / tile], srgb: false }),
      normalScale: new Vector2(0.28, 0.28),
      roughnessMap: tex(asphalt.rough, { repeat: [pw / tile, pd / tile], srgb: false }),
      roughness: 0.92,
      metalness: 0.05,
    }),
  )
  plaza.rotation.x = -Math.PI / 2
  plaza.position.set((P.minX + P.maxX) / 2, 0.0, (P.minZ + P.maxZ) / 2 - 4)
  plaza.receiveShadow = true
  root.add(plaza)

  // --- Sidewalks: in front of the terminal and along the inside of the walls ---
  const pave = paintPavement({ base: '#9a9ea8', alt: '#b3b7c0', joint: '#5c6068' }, 256, 4, 77)
  const paveMat = new MeshStandardMaterial({ map: tex(pave.color, { repeat: [1, 1] }), normalMap: tex(pave.normal, { srgb: false }), roughness: 0.9 })
  const sidewalk = (x0, x1, z0, z1, h = 0.16) => {
    const w = x1 - x0
    const d = z1 - z0
    const geo = new BoxGeometry(w, h, d)
    // World-scaled UVs on the top face (3 m per tile).
    const uv = geo.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 3), uv.getY(i) * (d / 3))
    const s = put(root, geo, paveMat, (x0 + x1) / 2, h / 2, (z0 + z1) / 2)
    s.castShadow = false
    // Curb lip.
    solidBox(w / 2, h / 2, d / 2, (x0 + x1) / 2, h / 2, (z0 + z1) / 2)
    return s
  }
  sidewalk(-27, 27, P.minZ - 1, -29.2) // terminal frontage
  sidewalk(P.minX, P.minX + 1.8, -32, P.maxZ) // west
  sidewalk(P.maxX - 1.8, P.maxX, -32, P.maxZ) // east
  sidewalk(P.minX + 1.8, P.maxX - 1.8, P.maxZ - 1.8, P.maxZ) // south
  addSurface('grass', -999, P.minX - 0.6, -999, 999)
  addSurface('grass', P.maxX + 0.6, 999, -999, 999)
  addSurface('grass', -999, 999, P.maxZ + 0.6, 999)

  buildMarkings(root)
  buildPerimeter(root)

  // --- Street lamps (arm toward the plaza) ---
  const lampSpots = [
    [-44.5, -20, -Math.PI / 2], [-44.5, 14, -Math.PI / 2], [-44.5, 32, -Math.PI / 2],
    [44.5, -24, Math.PI / 2], [44.5, 2, Math.PI / 2], [44.5, 22, Math.PI / 2], [44.5, 38, Math.PI / 2],
    [-30, 44.5, 0], [-6, 44.5, 0], [12, 44.5, 0], [30, 44.5, 0],
    [-24, -30.2, Math.PI], [24, -30.2, Math.PI],
  ]
  let real = 0
  for (const [x, z, yaw] of lampSpots) {
    // A handful get a real point light (the rest are pools + beams only).
    const useReal = addLight && real < 5 && (x === -44.5 || z === 44.5 || x === 44.5) && (lamps.length % 2 === 0)
    if (useReal) real++
    lamps.push(streetLamp(root, x, z, yaw, { realLight: useReal ? addLight : null }))
  }

  buildForest(root)
  buildPylons(root)
  return { lamps }
}

// White paint: dashed centre line, arrows toward the terminal, parking bays,
// edge lines. One merged mesh.
function buildMarkings(root) {
  const parts = []
  const rect = (cx, cz, w, d, yaw = 0) => {
    const g = new PlaneGeometry(w, d)
    g.rotateX(-Math.PI / 2)
    g.rotateY(yaw)
    g.translate(cx, 0.012, cz)
    parts.push(g)
  }
  for (let z = -16; z < 42; z += 5) rect(0, z, 0.22, 2.4) // centre dashes
  for (let z = -16; z < 42; z += 5) rect(-21, z, 0.18, 2.0)
  for (let z = -16; z < 42; z += 5) rect(21, z, 0.18, 2.0)
  // Arrows pointing north (to the zones).
  const arrow = (cx, cz, yaw = 0, s = 1) => {
    const shaft = new PlaneGeometry(0.55 * s, 4.2 * s)
    shaft.rotateX(-Math.PI / 2)
    shaft.translate(0, 0, 1.0 * s)
    const head = new BufferGeometry()
    head.setAttribute('position', new Float32BufferAttribute([-1.25 * s, 0, -0.9 * s, 1.25 * s, 0, -0.9 * s, 0, 0, -2.6 * s], 3))
    head.setAttribute('normal', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
    head.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2))
    head.setIndex([0, 1, 2])
    for (const g of [shaft, head]) {
      g.rotateY(yaw)
      g.translate(cx, 0.013, cz)
      parts.push(g.index ? g.toNonIndexed() : g)
    }
  }
  arrow(-11, 4, 0.35)
  arrow(0, 10)
  arrow(11, 4, -0.35)
  arrow(-30, 20, 0.6, 0.8)
  arrow(30, 22, -0.6, 0.8)
  // Parking bays along the south edge and in front of the boards (east).
  for (let x = -14; x <= 14; x += 3.2) rect(x, 41.2, 0.15, 5)
  rect(0, 38.8, 28.4, 0.15)
  for (let z = 4; z <= 34; z += 3.2) rect(41.5, z, 5, 0.15)
  // Stop line in front of the zones.
  rect(0, -18.2, 42, 0.3)
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))
  const paint = new Mesh(merged, new MeshStandardMaterial({ color: '#d9dbe0', roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1 }))
  paint.receiveShadow = true
  root.add(paint)
}

// The perimeter: runs of stone-based iron fence between pillars, a solid wall
// section on the east side (leaderboards hang on it), gates with lanterns.
function buildPerimeter(root) {
  const m = mats()
  const bars = new Instancer(new BoxGeometry(0.05, 1, 0.05), m.iron)
  const spikes = new Instancer(new ConeGeometry(0.06, 0.18, 4), m.iron, { shadows: false })
  const rails = new Instancer(new BoxGeometry(1, 0.07, 0.07), m.iron)
  const bases = new Instancer(new BoxGeometry(1, 1, 1), m.stone)
  const baseCaps = new Instancer(new BoxGeometry(1, 1, 1), m.cap)
  const pillars = new Instancer(new BoxGeometry(1.15, 3.3, 1.15), m.stone)
  const pillarCaps = new Instancer(new BoxGeometry(1.4, 0.28, 1.4), m.cap)
  const pillarTops = new Instancer(new BoxGeometry(1.0, 0.18, 1.0), m.cap)

  const baseH = 0.85
  const fenceTop = baseH + W.fenceHeight
  const pillar = (x, z) => {
    pillars.add(x, 1.65, z)
    pillarCaps.add(x, 3.38, z)
    pillarTops.add(x, 3.6, z)
    solidBox(0.6, 1.8, 0.6, x, 1.8, z)
  }

  // A straight run from a to b; `gaps` are [t0, t1] distance ranges left open (gates).
  const run = (ax, az, bx, bz, { solid = false, gaps = [] } = {}) => {
    const len = Math.hypot(bx - ax, bz - az)
    const dx = (bx - ax) / len
    const dz = (bz - az) / len
    const yaw = Math.atan2(-dz, dx)
    const n = Math.max(1, Math.round(len / W.pillarEvery))
    const step = len / n
    for (let i = 0; i <= n; i++) pillar(ax + dx * step * i, az + dz * step * i)
    for (let i = 0; i < n; i++) {
      let s0 = step * i + 0.6
      let s1 = step * (i + 1) - 0.6
      for (const [g0, g1] of gaps) {
        if (g1 <= s0 || g0 >= s1) continue
        // Split around the gap: keep the left piece here, push the right piece.
        if (g0 > s0 + 0.3) segment(s0, g0)
        s0 = g1
      }
      if (s1 - s0 > 0.3) segment(s0, s1)
    }
    function segment(s0, s1) {
      const sl = s1 - s0
      const cx = ax + dx * (s0 + sl / 2)
      const cz = az + dz * (s0 + sl / 2)
      if (solid) {
        bases.add(cx, 1.6, cz, yaw, sl + 1.2, 3.2, 0.6)
        baseCaps.add(cx, 3.25, cz, yaw, sl + 1.3, 0.14, 0.8)
        solidBox(sl / 2, 1.6, 0.35, cx, 1.6, cz, yaw)
        return
      }
      bases.add(cx, baseH / 2, cz, yaw, sl + 1.2, baseH, 0.55)
      baseCaps.add(cx, baseH + 0.04, cz, yaw, sl + 1.2, 0.1, 0.68)
      rails.add(cx, baseH + 0.22, cz, yaw, sl, 1, 1)
      rails.add(cx, fenceTop - 0.12, cz, yaw, sl, 1, 1)
      const count = Math.floor(sl / 0.24)
      for (let k = 0; k <= count; k++) {
        const t = s0 + (k / count) * sl
        const x = ax + dx * t
        const z = az + dz * t
        bars.add(x, baseH + W.fenceHeight / 2, z, yaw, 1, W.fenceHeight, 1)
        spikes.add(x, fenceTop + 0.09, z, yaw)
      }
      solidBox(sl / 2, 1.5, 0.3, cx, 1.5, cz, yaw)
    }
  }

  const gateW = 4.6
  run(P.minX, -32, -26.5, -32, { gaps: [[6, 6 + gateW]] }) // NW, a side gate
  run(P.minX, -32, P.minX, P.maxZ)
  run(P.minX, P.maxZ, P.maxX, P.maxZ, { gaps: [[46 - gateW / 2, 46 + gateW / 2]] }) // south gate (utility)
  run(P.maxX, P.maxZ, P.maxX, 30 + gateW / 2 + 0.2) // east, south of the ops gate
  run(P.maxX, 30 - gateW / 2 - 0.2, P.maxX, -2) // gate gap between these two runs
  run(P.maxX, -2, P.maxX, -32) // east: fence by the stall
  run(26.5, -32, P.maxX, -32)
  // Solid wall behind the leaderboards (inside the east fence line).
  run(P.maxX - 0.9, -1, P.maxX - 0.9, 27.5, { solid: true })

  gate(root, P.minX + 6 + gateW / 2, -32, 0, false)
  gate(root, 0, P.maxZ, 0, true)
  gate(root, P.maxX, 30, Math.PI / 2, true)

  for (const inst of [bars, spikes, rails, bases, baseCaps, pillars, pillarCaps, pillarTops]) inst.build(root)
}

// Double iron gate between two tall pillars with lanterns; `soon` adds the
// "Coming Soon!" sign (the building behind it is not open yet).
function gate(root, x, z, yaw, soon) {
  const m = mats()
  const g = new Object3D()
  g.position.set(x, 0, z)
  g.rotation.y = yaw
  root.add(g)
  const half = 2.3
  for (const s of [-1, 1]) {
    put(g, rbox(1.3, 4.2, 1.3, 0.04), m.stone, s * (half + 0.65), 2.1, 0)
    put(g, rbox(1.55, 0.3, 1.55, 0.04), m.cap, s * (half + 0.65), 4.35, 0)
    // Lantern on the inner face.
    const lx = s * (half + 0.65)
    put(g, rbox(0.34, 0.5, 0.34, 0.04), m.iron, lx, 3.1, 0.82)
    const glass = put(g, new BoxGeometry(0.24, 0.34, 0.24), neon('#ffcf6a', 3.2), lx, 3.1, 0.82, false)
    glass.userData.flicker = true
    glass.userData.dynamic = true
    lightPool(g, lx, 1.5, 2.4, '#ffbf5a', 0.32)
  }
  const wp = new Vector3()
  // Gate leaves: frames of bars.
  for (const s of [-1, 1]) {
    const leaf = new Object3D()
    leaf.position.set(s * half, 0, 0)
    g.add(leaf)
    const lw = half - 0.05
    put(leaf, new BoxGeometry(lw, 0.08, 0.08), m.iron, -s * lw / 2, 0.25, 0)
    put(leaf, new BoxGeometry(lw, 0.08, 0.08), m.iron, -s * lw / 2, 2.6, 0)
    for (let k = 0; k <= 9; k++) {
      const bx = -s * (k / 9) * lw
      const h = 2.9 + Math.sin((k / 9) * Math.PI * 0.5) * 0.6 * (k / 9)
      put(leaf, new BoxGeometry(0.05, h, 0.05), m.iron, bx, h / 2 + 0.1, 0, false)
      put(leaf, new ConeGeometry(0.06, 0.2, 4), m.iron, bx, h + 0.2, 0, false)
    }
  }
  g.updateMatrixWorld(true)
  g.localToWorld(wp.set(0, 1.5, 0))
  solidBox(Math.abs(Math.cos(yaw)) * half + Math.abs(Math.sin(yaw)) * 0.3, 1.6, Math.abs(Math.sin(yaw)) * half + Math.abs(Math.cos(yaw)) * 0.3, wp.x, 1.6, wp.z)
  if (soon) {
    const s = label('Coming Soon!', 1.0, { color: '#ffffff', outline: '#0b1024', font: 'italic 700 96px Fredoka, "Arial Black", sans-serif' })
    g.localToWorld(wp.set(0, 2.3, 0.6))
    s.position.copy(wp)
    root.add(s)
  }
}

// Forest: instanced trunks and lumpy foliage clumps (two greens), scattered
// outside the wall, thinned where the buildings stand.
function buildForest(root) {
  const rand = mulberry32(99)
  const trunkGeo = new CylinderGeometry(0.22, 0.38, 1, 6)
  trunkGeo.translate(0, 0.5, 0)
  const clump = lumpy(new IcosahedronGeometry(1, 2), 0.22, 5)
  const pine = new ConeGeometry(1, 1, 8, 3)
  pine.translate(0, 0.5, 0)
  const pineLumpy = lumpy(pine, 0.08, 9)
  const trunks = new Instancer(trunkGeo, new MeshStandardMaterial({ color: '#3d2a1c', roughness: 1 }), { shadows: false })
  const leaves = new Instancer(clump, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true }), { shadows: false, colors: true })
  const pines = new Instancer(pineLumpy, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true }), { shadows: false, colors: true })
  const greens = ['#2f5a2a', '#3b6b2e', '#4a7a33', '#29502a', '#56803a'].map((c) => new Color(c))
  const blocked = (x, z) =>
    (x > P.minX - 3 && x < P.maxX + 3 && z > -34 && z < P.maxZ + 3) || // the plaza
    (x > -32 && x < 32 && z > -62 && z < -30) || // terminal
    (x > 48 && x < 82 && z > 8 && z < 50) || // operations
    (x > -14 && x < 14 && z > 47 && z < 68) || // utility
    (x > 47 && x < 60 && z > -40 && z < 6) // radio mast
  let placed = 0
  for (let tries = 0; tries < 5000 && placed < 520; tries++) {
    const a = rand() * Math.PI * 2
    const r = 52 + Math.pow(rand(), 0.7) * 110
    const x = Math.cos(a) * r * 1.05
    const z = Math.sin(a) * r + 6
    if (blocked(x, z)) continue
    placed++
    const h = 6 + rand() * 7
    const tint = greens[Math.floor(rand() * greens.length)].clone().multiplyScalar(0.8 + rand() * 0.35)
    if (rand() < 0.35) {
      trunks.add(x, 0, z, 0, 1, h * 0.35, 1)
      pines.add(x, h * 0.25, z, rand() * 6, h * 0.32, h * 0.9, h * 0.32, tint)
    } else {
      trunks.add(x, 0, z, 0, 1.2, h * 0.55, 1.2)
      const n = 3 + Math.floor(rand() * 2)
      for (let k = 0; k < n; k++) {
        const s = h * (0.28 + rand() * 0.14)
        leaves.add(x + (rand() - 0.5) * h * 0.4, h * (0.55 + rand() * 0.3), z + (rand() - 0.5) * h * 0.4, rand() * 6, s, s * 0.85, s, tint.clone().multiplyScalar(0.85 + rand() * 0.3))
      }
    }
  }
  // Hedges and flowering shrubs hugging the outside of the fence.
  const shrubs = new Instancer(lumpy(new IcosahedronGeometry(1, 1), 0.25, 3), new MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }), { shadows: false, colors: true })
  const shrubCols = ['#2f5f2c', '#3d6d33', '#c48aa6', '#2a4f27'].map((c) => new Color(c))
  for (let i = 0; i < 150; i++) {
    const side = i % 4
    const t = rand()
    let x
    let z
    if (side === 0) [x, z] = [P.minX - 1.6 - rand(), -32 + t * 78]
    else if (side === 1) [x, z] = [P.maxX + 1.6 + rand(), -32 + t * 78]
    else if (side === 2) [x, z] = [P.minX + t * 92, P.maxZ + 1.6 + rand()]
    else [x, z] = [(t < 0.5 ? -1 : 1) * (28 + rand() * 17), -33.6 - rand()]
    const s = 0.7 + rand() * 0.8
    shrubs.add(x, s * 0.5, z, rand() * 6, s * 1.3, s, s * 1.3, shrubCols[Math.floor(rand() * shrubCols.length)].clone())
  }
  for (const inst of [trunks, leaves, pines, shrubs]) inst.build(root)
}

// Displaces each vertex along its normal by smooth noise (merged first, so
// shared positions move together and the surface stays closed).
function lumpy(geo, amount, seed) {
  const g = geo.index ? geo.toNonIndexed() : geo
  const pos = g.attributes.position
  const n = fbm(64, 4, 2, seed)
  const v = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const u = Math.floor(((Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5) * 63) | 0)
    const w = Math.floor(((v.y * 0.5 + 0.5) * 63) | 0) & 63
    const k = 1 + (n[w * 64 + (u & 63)] - 0.5) * amount * 2
    pos.setXYZ(i, v.x * k, v.y * (v.y > 0 ? k : 1), v.z * k)
  }
  g.computeVertexNormals()
  return g
}

// Lattice power pylons on the skyline, wires sagging between them, and a red
// beacon on each top. One LineSegments for every tower and wire.
function buildPylons(root) {
  const pts = []
  const seg = (a, b) => pts.push(a.x, a.y, a.z, b.x, b.y, b.z)
  const V = (x, y, z) => new Vector3(x, y, z)
  const tower = (cx, cz, yaw, h = 34) => {
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const P2 = (x, y, z) => V(cx + x * c - z * s, y, cz + x * s + z * c)
    const levels = 9
    const legs = []
    for (let i = 0; i <= levels; i++) {
      const t = i / levels
      const y = t * h
      const w = 4 * (1 - t) + 0.8 * t
      legs.push([P2(-w, y, -w), P2(w, y, -w), P2(w, y, w), P2(-w, y, w)])
    }
    for (let i = 0; i < levels; i++) {
      for (let k = 0; k < 4; k++) {
        const a = legs[i][k]
        const b = legs[i][(k + 1) % 4]
        const a2 = legs[i + 1][k]
        const b2 = legs[i + 1][(k + 1) % 4]
        seg(a, a2)
        seg(a, b)
        seg(a, b2) // cross bracing
        seg(b, a2)
      }
    }
    // Cross arms with insulator drops.
    const arms = []
    for (const [y, span] of [[h * 0.72, 9], [h * 0.86, 7]]) {
      seg(P2(-span, y, 0), P2(span, y, 0))
      seg(P2(-span, y, 0), P2(-1.5, y + 2, 0))
      seg(P2(span, y, 0), P2(1.5, y + 2, 0))
      for (const sx of [-span, span]) {
        seg(P2(sx, y, 0), P2(sx, y - 1.5, 0))
        arms.push(P2(sx, y - 1.5, 0))
      }
    }
    seg(P2(0, h, 0), P2(0, h + 4, 0))
    return { arms, top: P2(0, h + 4, 0) }
  }
  const lines = [
    { from: [-170, -95], to: [170, -110], n: 7 },
    { from: [-160, 120], to: [175, 105], n: 7 },
  ]
  const beacons = []
  for (const l of lines) {
    let prev = null
    for (let i = 0; i < l.n; i++) {
      const t = i / (l.n - 1)
      const x = l.from[0] + (l.to[0] - l.from[0]) * t
      const z = l.from[1] + (l.to[1] - l.from[1]) * t
      const yaw = Math.atan2(l.to[1] - l.from[1], l.to[0] - l.from[0]) + Math.PI / 2
      const tw = tower(x, z, yaw, 30 + (i % 2) * 6)
      beacons.push(tw.top)
      if (prev) {
        for (let k = 0; k < tw.arms.length; k++) {
          const a = prev.arms[k]
          const b = tw.arms[k]
          let last = a
          for (let j = 1; j <= 12; j++) {
            const u = j / 12
            const p = a.clone().lerp(b, u)
            p.y -= Math.sin(u * Math.PI) * 4.5 // sag
            seg(last, p)
            last = p
          }
        }
      }
      prev = tw
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pts, 3))
  const lattice = new LineSegments(geo, new LineBasicMaterial({ color: '#6f7890', transparent: true, opacity: 0.85 }))
  root.add(lattice)
  const red = neon('#ff2a2a', 5)
  const bulb = new IcosahedronGeometry(0.45, 1)
  const reds = []
  for (const b of beacons) {
    const mesh = new Mesh(bulb, red)
    mesh.userData.dynamic = true
    mesh.position.copy(b)
    root.add(mesh)
    reds.push(mesh)
  }
  root.userData.beacons = reds
  void MeshBasicMaterial
}
