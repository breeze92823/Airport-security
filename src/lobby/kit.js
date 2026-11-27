// Shared lobby building blocks: cached geometries and materials, fake night
// lighting (additive ground pools and faint beams, so a dozen lamps cost no
// real lights), street lamps, and a registry the lobby uses for footstep
// surfaces and interactables.
import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector2,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { neon, put, solidPole } from '../propkit.js'
import { paintRadial, paintStone, tex } from './paint.js'

const geoCache = new Map()
export function rbox(w, h, d, r = 0.08, seg = 2) {
  const key = `${w}|${h}|${d}|${r}|${seg}`
  if (!geoCache.has(key)) geoCache.set(key, new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2)))
  return geoCache.get(key)
}

export const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })

// Materials shared across props (created lazily, once).
let M = null
export function mats() {
  if (M) return M
  const stone = paintStone()
  const stoneMap = tex(stone.color, { repeat: [1, 1] })
  const stoneNormal = tex(stone.normal, { repeat: [1, 1], srgb: false })
  M = {
    stone: mat('#e6e8ee', 0.85, 0, { map: stoneMap, normalMap: stoneNormal, normalScale: new Vector2(0.8, 0.8) }),
    stoneDark: mat('#5b6070', 0.8),
    cap: mat('#3c414d', 0.7),
    iron: mat('#15171c', 0.45, 0.7),
    steel: mat('#8c95a6', 0.35, 0.8),
    steelDark: mat('#4a505e', 0.45, 0.7),
    white: mat('#eef1f6', 0.55),
    offwhite: mat('#d4d8e0', 0.6),
    navy: mat('#16245e', 0.5),
    navyDark: mat('#0c1230', 0.55),
    wood: mat('#7a4a2a', 0.75),
    woodDark: mat('#4a2c18', 0.8),
    rubber: mat('#14151a', 0.9),
    glass: mat('#0f1726', 0.08, 0.9, { envMapIntensity: 1.6 }),
    gold: mat('#f2b230', 0.35, 0.6),
    orange: mat('#ff8a1e', 0.5),
    red: mat('#d42a35', 0.5),
    concrete: mat('#8c909a', 0.95),
    curb: mat('#a9adb7', 0.9),
    lampHead: mat('#c9ced8', 0.4, 0.6),
    bulb: neon('#fff6dc', 2.4),
    warmBulb: neon('#ffd08a', 3),
    poolTex: tex(paintRadial(128), { srgb: false }),
    beamTex: null,
  }
  return M
}

// Ground light pool: an additive radial decal lying on the asphalt.
const poolGeo = new PlaneGeometry(1, 1)
poolGeo.rotateX(-Math.PI / 2)
const poolMats = new Map()
export function lightPool(parent, x, z, radius, color = '#ffe9bd', strength = 0.5, y = 0.03) {
  const key = `${color}|${strength}`
  if (!poolMats.has(key)) {
    poolMats.set(key, new MeshBasicMaterial({ color, map: mats().poolTex, transparent: true, opacity: strength, blending: AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  }
  const m = new Mesh(poolGeo, poolMats.get(key))
  m.scale.set(radius * 2, 1, radius * 2)
  m.position.set(x, y, z)
  m.renderOrder = 2
  parent.add(m)
  return m
}

// Faint volumetric beam: an open cone, brightest at the top, additive.
let beamGeo = null
const beamMats = new Map()
export function beam(parent, x, y, z, height, radius, color = '#fff3d6', opacity = 0.045) {
  if (!beamGeo) {
    beamGeo = new CylinderGeometry(0.12, 1, 1, 24, 1, true)
    beamGeo.translate(0, -0.5, 0)
    // Fade by vertex colour: top bright, bottom clear (uses vertexColors).
    const pos = beamGeo.attributes.position
    const col = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) + 1 // 1 at top, 0 at bottom
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = t * t
    }
    beamGeo.setAttribute('color', new Float32BufferAttribute(col, 3))
  }
  const key = `${color}|${opacity}`
  if (!beamMats.has(key)) beamMats.set(key, new MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: true }))
  const m = new Mesh(beamGeo, beamMats.get(key))
  m.scale.set(radius, height, radius)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}

// Street lamp: tall grey pole, one curved arm, a flat head with a glowing panel,
// a faint beam and a pool of light. `yaw` turns the arm (0 = arm toward -Z).
export function streetLamp(parent, x, z, yaw = 0, { height = 7.5, arm = 2.4, pool = 7.5, realLight = null } = {}) {
  const m = mats()
  const g = new Group()
  g.position.set(x, 0, z)
  g.rotation.y = yaw
  put(g, new CylinderGeometry(0.11, 0.16, height, 10), m.lampHead, 0, height / 2, 0)
  put(g, new CylinderGeometry(0.3, 0.36, 0.35, 12), m.steelDark, 0, 0.17, 0)
  const armMesh = put(g, rbox(0.14, 0.14, arm, 0.05), m.lampHead, 0, height - 0.05, -arm / 2 + 0.05)
  armMesh.rotation.x = -0.12
  put(g, rbox(0.7, 0.18, 1.2, 0.07), m.lampHead, 0, height - 0.2 + arm * 0.06, -arm)
  const panel = put(g, new PlaneGeometry(0.55, 1.0), m.bulb, 0, height - 0.3 + arm * 0.06, -arm, false)
  panel.rotation.x = Math.PI / 2
  parent.add(g)
  // World position of the head (for pools, beams, moths, real lights).
  const hx = x - Math.sin(yaw) * arm
  const hz = z - Math.cos(yaw) * arm
  const hy = height - 0.35 + arm * 0.06
  beam(parent, hx, hy, hz, hy, pool * 0.55)
  lightPool(parent, hx, hz, pool, '#ffe8c0', 0.42)
  solidPole(0.2, height, x, z)
  if (realLight) realLight(hx, hy - 0.4, hz, m.bulb)
  return { x: hx, y: hy, z: hz }
}

// Surfaces for footsteps: rectangles tested in order, default asphalt.
const surfaces = []
export function addSurface(kind, minX, maxX, minZ, maxZ) {
  surfaces.push({ kind, minX, maxX, minZ, maxZ })
}
export function surfaceAt(x, z) {
  for (const s of surfaces) if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) return s.kind
  return 'asphalt'
}

// Materials that look the same merge together (props create many identical
// ones); userData.unique keeps one apart (e.g. a zone that recolours itself).
function matSig(m) {
  if (m.userData.unique) return m.uuid
  return [m.type, m.color?.getHexString(), m.emissive?.getHexString(), m.map?.uuid, m.normalMap?.uuid, m.roughnessMap?.uuid, m.roughness, m.metalness, m.transparent, m.opacity, m.blending, m.side, m.vertexColors, m.flatShading, m.depthWrite, m.envMapIntensity, m.polygonOffset, m.polygonOffsetFactor, m.userData.k, m.userData.base?.getHexString()].join('|')
}

// Merges every static mesh under `root` into one mesh per (material, shadow
// flags, render order), so the lobby's thousand-odd small parts draw in a few
// dozen calls. Skips instanced meshes and anything under a node flagged
// userData.dynamic (moving, blinking or swinging parts).
export function bakeStatic(root) {
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert()
  const rel = new Matrix4()
  const groups = new Map()
  const victims = []
  const dynamic = (o) => {
    for (let p = o; p && p !== root; p = p.parent) if (p.userData.dynamic) return true
    return false
  }
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || !o.visible || dynamic(o)) return
    const key = `${matSig(o.material)}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}`
    let e = groups.get(key)
    if (!e) groups.set(key, (e = { mesh: o, geos: [] }))
    rel.multiplyMatrices(inv, o.matrixWorld)
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(rel)
    // A mirrored transform flips the winding; put it back.
    if (rel.determinant() < 0) {
      const p = g.attributes.position
      for (let i = 0; i < p.count; i += 3) for (const name of Object.keys(g.attributes)) {
        const a = g.attributes[name]
        for (let c = 0; c < a.itemSize; c++) {
          const t = a.array[(i + 1) * a.itemSize + c]
          a.array[(i + 1) * a.itemSize + c] = a.array[(i + 2) * a.itemSize + c]
          a.array[(i + 2) * a.itemSize + c] = t
        }
      }
    }
    e.geos.push(g)
    victims.push(o)
  })
  for (const o of victims) o.parent.remove(o)
  let made = 0
  for (const { mesh, geos } of groups.values()) {
    const names = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => g.attributes[n]))
    for (const g of geos) {
      for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n)
      g.morphAttributes = {}
      g.clearGroups()
    }
    const merged = mergeGeometries(geos)
    for (const g of geos) g.dispose()
    if (!merged) continue
    const m = new Mesh(merged, mesh.material)
    m.castShadow = mesh.castShadow
    m.receiveShadow = mesh.receiveShadow
    m.renderOrder = mesh.renderOrder
    root.add(m)
    made++
  }
  return { before: victims.length, after: made }
}
