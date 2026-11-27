// The staff exit in the back wall of the counter room: a pair of painted-steel doors (each
// with a wire-glass vision panel, crash bar, closer, three hinges, kick plate and a floor
// sweep) in a steel frame with seals, a threshold, a badge reader and a hazard strip on the
// floor, hung in a real opening in the wall. Both leaves swing OUTWARD into the X-ray
// screening hall behind the counter room (security.js). Opening spills cool light across
// the carpet; the swing eases in/out, slams with a little rebound, and fires `fx`
// callbacks the shift turns into sounds and dust. Built in room-local metres; the leaves
// and the light spill are `dynamic` (skipped by the static mesh merge).
//
// Every flat face is offset from its neighbours by at least a millimetre or two so nothing
// z-fights: panels sit proud of the slab, bars overlap into the glass opening instead of
// ending flush with it, trim is thicker than the thing it covers.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three'
import { RAPIER, addFixed, world } from '../physics.js'
import { neon, setNeonColor } from '../propkit.js'
import * as P from './paint.js'

const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })
const MAX_ANGLE = 1.75 // ~100 degrees
const OPEN_TIME = 1.05
const CLOSE_TIME = 0.85

export const DOOR_X = 0.6
export const DOOR_HW = 0.95 // half width of the wall opening (the player capsule is 1.5 m wide, so it must clear it)
export const DOOR_H = 2.2 // height of the wall opening

export function buildExitDoor(root, { R, T, O, M, add, box, decal, fx = {} }) {
  const DX = DOOR_X
  const hw = DOOR_HW
  const dh = DOOR_H
  const zc = R.maxZ + T / 2 // wall centre
  const vz0 = R.maxZ + T // the wall's outer face
  const lw = hw - 0.045 // width of ONE leaf (two leaves fill the opening)
  const paint = mat('#9fabbd', 0.5, 0.35)
  const paintDark = mat('#7d8aa0', 0.5, 0.35)
  const paintLight = mat('#aab5c6', 0.5, 0.35)
  const trim = mat('#c4c9d4', 0.55, 0.2)
  const brushed = mat('#b9c0cc', 0.28, 0.9)
  const chrome = mat('#e4e8ef', 0.16, 1)
  const rubber = mat('#0e0f13', 0.95)
  const black = mat('#15171d', 0.4, 0.3)
  const redBar = mat('#c93c3c', 0.4, 0.2)
  const closerM = mat('#2a2e38', 0.4, 0.5)

  // --- Frame, trim, seals, threshold (static) ---
  const fd = T + 0.06
  // The jambs and head stand 12 mm proud of the wall's reveal so their faces never share a plane with it.
  for (const s of [-1, 1]) box(0.1, dh + 0.04, fd, paintDark, DX + s * (hw + 0.038), (dh + 0.04) / 2, zc)
  box(hw * 2 + 0.2, 0.1, fd, paintDark, DX, dh + 0.038, zc)
  // Architrave trim proud of the wall on the room side.
  for (const s of [-1, 1]) box(0.07, dh + 0.1, 0.03, trim, DX + s * (hw + 0.115), (dh + 0.1) / 2, R.maxZ - 0.01)
  box(hw * 2 + 0.3, 0.07, 0.03, trim, DX, dh + 0.085, R.maxZ - 0.01)
  // Rubber seals running round the stop (thicker than the stop so they stand clear of it).
  for (const s of [-1, 1]) box(0.018, dh - 0.03, 0.024, rubber, DX + s * (hw - 0.021), (dh - 0.012) / 2, zc - 0.02)
  box(hw * 2 - 0.06, 0.018, 0.024, rubber, DX, dh - 0.021, zc - 0.02)
  // Aluminium threshold, a latch keeper, and a centre rubber stop where the leaves meet.
  box(hw * 2, 0.022, T + 0.02, brushed, DX, 0.011, zc)
  box(0.04, 0.02, 0.04, brushed, DX, 0.032, zc + 0.09) // floor stop
  // Hazard stripe on the floor in front of the door (keep clear).
  const stripeC = P.canvas(256, 48)
  {
    const g = stripeC.getContext('2d')
    g.fillStyle = '#f2c21b'
    g.fillRect(0, 0, 256, 48)
    g.fillStyle = '#17181c'
    for (let x = -48; x < 300; x += 32) {
      g.beginPath()
      g.moveTo(x, 48)
      g.lineTo(x + 16, 48)
      g.lineTo(x + 64, 0)
      g.lineTo(x + 48, 0)
      g.fill()
    }
  }
  const stripeTex = new CanvasTexture(stripeC)
  stripeTex.colorSpace = SRGBColorSpace
  stripeTex.anisotropy = 8
  const stripe = add(new PlaneGeometry(hw * 2 + 0.5, 0.22), decal(new MeshStandardMaterial({ map: stripeTex, roughness: 0.7 }), 2), DX, 0.02, R.maxZ - 0.5, { rx: -Math.PI / 2, shadow: false })
  stripe.renderOrder = 1

  // --- Badge reader beside the frame (room side) ---
  const readerX = DX + hw + 0.3
  box(0.13, 0.22, 0.04, black, readerX, 1.18, R.maxZ - 0.02, { r: 0.01 })
  box(0.09, 0.05, 0.012, mat('#0a2e44', 0.2, 0.2, { emissive: '#1a6f9c', emissiveIntensity: 0.9 }), readerX, 1.24, R.maxZ - 0.045)
  box(0.08, 0.012, 0.012, brushed, readerX, 1.15, R.maxZ - 0.045)
  const ledMat = neon('#ff3b3b', 2.6)
  ledMat.userData.unique = true
  add(new PlaneGeometry(0.02, 0.02), ledMat, readerX, 1.1, R.maxZ - 0.052, { ry: Math.PI, shadow: false })
  // Fixed hinge plates on the frame (vestibule side) for both leaves.
  for (const s of [-1, 1]) for (const y of [0.28, 1.06, 1.84]) box(0.045, 0.12, 0.012, brushed, DX + s * (hw + 0.012), y, vz0 + 0.034)

  // --- Wire glass shared by both vision panels ---
  const wireC = P.canvas(128, 256)
  {
    const g = wireC.getContext('2d')
    g.fillStyle = 'rgba(176,206,238,0.18)'
    g.fillRect(0, 0, 128, 256)
    g.strokeStyle = 'rgba(30,40,52,0.7)'
    g.lineWidth = 1.6
    for (let i = 0; i <= 128; i += 16) {
      g.beginPath()
      g.moveTo(i, 0)
      g.lineTo(i, 256)
      g.stroke()
    }
    for (let j = 0; j <= 256; j += 16) {
      g.beginPath()
      g.moveTo(0, j)
      g.lineTo(128, j)
      g.stroke()
    }
    const sheen = g.createLinearGradient(0, 0, 128, 256)
    sheen.addColorStop(0.2, 'rgba(255,255,255,0)')
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.28)')
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)')
    g.fillStyle = sheen
    g.fillRect(0, 0, 128, 256)
  }
  const wireTex = new CanvasTexture(wireC)
  wireTex.colorSpace = SRGBColorSpace
  const glassMat = new MeshStandardMaterial({ map: wireTex, transparent: true, roughness: 0.12, metalness: 0.1, side: DoubleSide, depthWrite: false, envMapIntensity: 1.5 })
  glassMat.userData.unique = true
  const pushC = P.paintSign('PUSH', { w: 256, h: 80, bg: '#13235e', px: 48 })
  const pushTex = new CanvasTexture(pushC)
  pushTex.colorSpace = SRGBColorSpace
  const pushMat = decal(new MeshStandardMaterial({ map: pushTex, roughness: 0.5 }), 2)

  // --- One door leaf. s = +1: hinged on the left (extends +x), s = -1: hinged on the right. ---
  const GY = 1.525 // vision panel centre
  function buildLeaf(s) {
    const hinge = new Group()
    hinge.position.set(DX - s * (hw - 0.03), 0, zc)
    hinge.userData.dynamic = true
    root.add(hinge)
    const leaf = new Group()
    leaf.position.x = s * (lw / 2 + 0.01)
    hinge.add(leaf)
    const lb = (w, h, d, m, x, y, z, o = {}) => box(w, h, d, m, s * x, y, z, { parent: leaf, ...o })
    const part = (geo, m, x, y, z, o = {}) => {
      const mesh = new Mesh(geo, m)
      mesh.position.set(s * x, y, z)
      Object.assign(mesh.rotation, o)
      mesh.castShadow = true
      leaf.add(mesh)
      return mesh
    }
    const FRONT = -1 // room side faces -z (into the room)
    const free = lw / 2 // x of the free (latch) edge, in this leaf's own mirrored frame

    // Slab in four plain boxes around the vision-panel opening (x +-0.2, y 1.15..1.9).
    const sw = free - 0.2
    lb(lw, 1.125, 0.05, paint, 0, 0.5875, 0) // 0.025 .. 1.15
    lb(lw, 0.24, 0.05, paint, 0, 2.02, 0) // 1.90 .. 2.14
    for (const q of [-1, 1]) lb(sw, 0.75, 0.05, paint, q * (0.2 + sw / 2), 1.525, 0)
    // Pressed panel (both faces): a darker frame with a lighter inset, each a different depth.
    for (const f of [-1, 1]) {
      lb(lw - 0.16, 0.62, 0.012, paintDark, 0, 0.6, f * 0.031)
      lb(lw - 0.26, 0.46, 0.008, paintLight, 0, 0.6, f * 0.0375)
      // Kick plate along the foot, door sweep (rubber) under it.
      lb(lw - 0.06, 0.2, 0.01, brushed, 0, 0.135, f * 0.03)
      lb(lw - 0.02, 0.04, 0.09, rubber, 0, 0.04, 0)
    }
    // Vision panel: a steel surround that overlaps INTO the opening (no flush edges) + wire glass.
    for (const f of [-1, 1]) {
      lb(0.46, 0.06, 0.07, paintDark, 0, 1.9, f * 0.003)
      lb(0.46, 0.06, 0.07, paintDark, 0, 1.15, f * 0.003)
      for (const q of [-1, 1]) lb(0.06, 0.8, 0.07, paintDark, q * 0.2, GY, f * 0.003)
    }
    const pane = new Mesh(new PlaneGeometry(0.34, 0.7), glassMat)
    pane.position.set(0, GY, 0)
    pane.renderOrder = 3
    leaf.add(pane)
    // Gasket strips on both vertical edges.
    lb(0.014, 2.06, 0.06, rubber, free + 0.0, 1.085, 0)
    lb(0.014, 2.06, 0.06, rubber, -free, 1.085, 0)

    // Room side (-z): crash bar on two brackets + red pad, PUSH plate, door closer with arm.
    for (const q of [-1, 1]) lb(0.05, 0.05, 0.07, brushed, q * 0.3, 1.05, FRONT * 0.065)
    const bar = part(new CylinderGeometry(0.022, 0.022, free * 2 - 0.18, 14), chrome, 0, 1.05, FRONT * 0.105, { z: Math.PI / 2 })
    void bar
    lb(free * 2 - 0.2, 0.04, 0.03, redBar, 0, 1.05, FRONT * 0.065)
    const push = new Mesh(new PlaneGeometry(0.3, 0.094), pushMat)
    push.rotation.y = Math.PI
    push.position.set(0, 0.965, FRONT * 0.0262)
    leaf.add(push)
    lb(0.3, 0.075, 0.06, closerM, -free * 0.3, 2.06, FRONT * 0.055, { r: 0.012 })
    lb(0.22, 0.014, 0.014, brushed, free * 0.0, 2.095, FRONT * 0.1).rotation.z = 0.09 * s
    lb(0.2, 0.014, 0.014, brushed, free * 0.45, 2.125, FRONT * 0.135).rotation.z = -0.14 * s

    // Hall side (+z): lever handle on a back plate with a latch cylinder, and hinge knuckles.
    lb(0.06, 0.34, 0.012, brushed, free - 0.1, 1.04, 0.034, { r: 0.004 })
    lb(0.16, 0.026, 0.034, chrome, free - 0.14, 1.07, 0.062, { r: 0.012 })
    part(new CylinderGeometry(0.018, 0.018, 0.016, 12), brushed, free - 0.1, 0.94, 0.04, { x: Math.PI / 2 })
    for (const y of [0.28, 1.06, 1.84]) {
      part(new CylinderGeometry(0.017, 0.017, 0.13, 12), brushed, -free - 0.014, y, 0.034)
      lb(0.07, 0.12, 0.01, brushed, -free + 0.03, y, 0.034)
      for (const sy of [-0.075, 0.075]) part(new CylinderGeometry(0.012, 0.012, 0.02, 10), chrome, -free - 0.014, y + sy, 0.034)
    }
    return hinge
  }
  const hingeL = buildLeaf(1)
  const hingeR = buildLeaf(-1)

  // --- Cool light spill across the carpet when the door is open (dynamic) ---
  const spillC = P.canvas(128, 256)
  {
    const g = spillC.getContext('2d')
    const v = g.createLinearGradient(0, 0, 0, 256)
    v.addColorStop(0, 'rgba(255,255,255,0.95)')
    v.addColorStop(0.45, 'rgba(255,255,255,0.35)')
    v.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = v
    g.fillRect(0, 0, 128, 256)
    g.globalCompositeOperation = 'destination-in'
    const h = g.createLinearGradient(0, 0, 128, 0)
    h.addColorStop(0, 'rgba(0,0,0,0)')
    h.addColorStop(0.3, 'rgba(0,0,0,1)')
    h.addColorStop(0.7, 'rgba(0,0,0,1)')
    h.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = h
    g.fillRect(0, 0, 128, 256)
  }
  const spillTex = new CanvasTexture(spillC)
  spillTex.colorSpace = SRGBColorSpace
  const spillGeo = new BufferGeometry()
  const z0 = R.maxZ - 0.03
  const z1 = R.maxZ - 3.6
  spillGeo.setAttribute('position', new BufferAttribute(new Float32Array([DX - hw, 0.03, z0, DX + hw, 0.03, z0, DX - 2.2, 0.03, z1, DX + 2.2, 0.03, z1]), 3))
  spillGeo.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2))
  spillGeo.setIndex([0, 2, 1, 1, 2, 3])
  const spillMat = new MeshBasicMaterial({ map: spillTex, color: '#bcd8ff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false })
  spillMat.userData.unique = true
  const spill = new Mesh(spillGeo, spillMat)
  spill.userData.dynamic = true
  spill.renderOrder = 2
  root.add(spill)

  // --- Door collider (world coordinates), removed while the doors stand open ---
  const fix = (hx, hy, hz, x, y, z) => addFixed(RAPIER.ColliderDesc.cuboid(hx, hy, hz), { x: O.x + x, y: O.y + y, z: O.z + z })
  let collider = null
  const block = () => {
    if (!collider) collider = fix(hw, dh / 2, 0.06, DX, dh / 2, zc)
  }
  const unblock = () => {
    if (collider && world) world.removeCollider(collider, true)
    collider = null
  }
  block()

  // --- Animation state ---
  let p = 0 // 0 shut .. 1 fully open
  let target = 0
  let rebound = 99 // seconds since the slam
  let ledState = 0
  const ease = (x) => x * x * (3 - 2 * x)

  const api = {
    fx,
    hinge: hingeL,
    hinges: [hingeL, hingeR],
    anchor: { x: DX, y: 1.5, z: R.maxZ - 0.25 },
    get isOpen() {
      return target === 1
    },
    get openness() {
      return p
    },
    toggle() {
      if (target === 1) api.close()
      else api.open()
    },
    open() {
      if (target === 1) return
      target = 1
      unblock()
      api.fx.onOpen?.(api)
    },
    close() {
      if (target === 0) return
      target = 0
      block()
      api.fx.onClose?.(api)
    },
    reset() {
      p = 0
      target = 0
      rebound = 99
      hingeL.rotation.y = 0
      hingeR.rotation.y = 0
      spillMat.opacity = 0
      block()
      ledState = 0
      setNeonColor(ledMat, '#ff3b3b')
    },
    // dt seconds, k = the room's light level (flicker / blackout).
    update(dt, k = 1) {
      const was = p
      if (target === 1) p = Math.min(1, p + dt / OPEN_TIME)
      else p = Math.max(0, p - dt / CLOSE_TIME)
      if (was > 0 && p === 0 && target === 0) {
        rebound = 0
        api.fx.onShut?.(api)
      }
      if (was < 1 && p === 1) api.fx.onOpened?.(api)
      let a = MAX_ANGLE * ease(p)
      let b = a
      if (target === 0 && p === 0) {
        // Slam rebound: the leaves kiss the stop and settle (slightly out of step, like real doors).
        rebound += dt
        a = 0.05 * Math.exp(-rebound * 11) * Math.abs(Math.sin(rebound * 32))
        b = 0.04 * Math.exp(-(rebound + 0.03) * 11) * Math.abs(Math.sin((rebound + 0.03) * 30))
      } else if (target === 1) {
        // The right leaf lags a touch behind on opening.
        b = MAX_ANGLE * ease(Math.max(0, p - 0.05) / 0.95)
      }
      hingeL.rotation.y = -a
      hingeR.rotation.y = b
      const o = ease(p)
      spillMat.opacity = o * 0.5 * Math.min(1, k * 1.4)
      spill.visible = o > 0.01
      if (ledState !== target) {
        ledState = target
        setNeonColor(ledMat, target === 1 ? '#3dff6e' : '#ff3b3b')
      }
    },
  }
  return api
}
