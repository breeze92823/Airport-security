// Detailed blocky characters for class statues, the lobby crew, passengers and
// airport staff, on the same bone names and bind pose as the player's rig, so
// avatar/animator.js walks them. Rounded cartoon heads with big expressive eyes
// (painted per character: iris colour, brows, lashes, freckles, blush, beard,
// age lines, blink + talking variants), many hair styles, outfits (tee, sweater,
// hoodie, jacket, dress, shorts, skirt ...), accessories (backpack, scarf, beanie,
// headphones, earrings, watch ...), body types (slim .. stocky, kids, elders) and
// full officer uniforms (cap, epaulettes, tie, badge, radio, belt kit).
//
// look = { gear, civilian, face, hairStyle, body, colors: { shirt, pants, skin, hair,
//   top, bottom, shoe, eyes, brow, lashes, freckles, blush, beard, glasses, backpack,
//   scarf, earrings, watch, ... } }
import { Bone, BoxGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry } from 'three'
import { PLAYER_DIMS, RIG_HEIGHT } from '../config.js'
import { neon } from '../propkit.js'
import { rbox } from './kit.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const IN = 0.4 // inward shift of the arm meshes
const matCache = new Map()
const M = (color, roughness = 0.7, metalness = 0) => {
  const k = `${color}|${roughness}|${metalness}`
  if (!matCache.has(k)) matCache.set(k, new MeshStandardMaterial({ color, roughness, metalness }))
  return matCache.get(k)
}

// Body presets: height / width / head scale and a stoop (elders).
export const BODIES = {
  avg: { h: 1, w: 1, head: 1 },
  slim: { h: 1.04, w: 0.88, head: 1 },
  stocky: { h: 0.97, w: 1.16, head: 1.02 },
  tall: { h: 1.1, w: 0.96, head: 0.96 },
  short: { h: 0.9, w: 1, head: 1.05 },
  teen: { h: 0.88, w: 0.9, head: 1.08 },
  kid: { h: 0.64, w: 0.8, head: 1.32 },
  elder: { h: 0.94, w: 0.96, head: 1, stoop: 0.14 },
}

// --- Colour helpers ------------------------------------------------------------------------
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16)
  const f = (v) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)))
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`
}

// --- Faces ---------------------------------------------------------------------------------
// Painted on a 128-unit grid (rendered at 256 px). Kinds: 'normal', 'wide' (unblinking
// stare), 'hollow' (black sockets), 'grin' (too wide a smile), 'worried', 'happy', 'tired'.
// States: 'open', 'blink', 'talk', 'talkblink'. Textures are cached (LRU; evicted ones are
// disposed and simply re-uploaded if drawn again).
const faceCache = new Map()
const FACE_CAP = 90
const EYE_X = [38, 90]

function faceKey(kind, o, state) {
  return [kind, state, o.skin, o.eyes, o.brow, o.browC, o.lash ? 1 : 0, o.freckles ? 1 : 0, o.blush ? 1 : 0, o.beard, o.beardC, o.lip, o.eyeSize, o.age, o.smile].join('|')
}

export function face(kind = 'normal', o = {}, state = 'open') {
  const key = faceKey(kind, o, state)
  const hit = faceCache.get(key)
  if (hit) {
    faceCache.delete(key)
    faceCache.set(key, hit)
    return hit
  }
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  ctx.scale(2, 2)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  drawFace(ctx, kind, o, state)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  faceCache.set(key, t)
  if (faceCache.size > FACE_CAP) {
    const oldest = faceCache.keys().next().value
    faceCache.get(oldest).dispose()
    faceCache.delete(oldest)
  }
  return t
}

function drawFace(ctx, kind, o, state) {
  const skin = o.skin ?? '#f1c27d'
  const blink = state === 'blink' || state === 'talkblink'
  const talk = state === 'talk' || state === 'talkblink'
  if (kind === 'hollow') {
    ctx.fillStyle = '#050505'
    for (const x of EYE_X) {
      ctx.beginPath()
      ctx.ellipse(x, 56, 13, 17, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#ff2a2a'
    for (const x of EYE_X) {
      ctx.beginPath()
      ctx.arc(x, 58, 2.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = '#050505'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(46, 90)
    ctx.lineTo(82, 90)
    ctx.stroke()
    return
  }
  const wide = kind === 'wide'
  const worried = kind === 'worried'
  const tired = kind === 'tired'
  const hair = o.browC ?? '#2a1a12'

  // Blush, freckles, nose.
  if (o.blush || kind === 'happy') {
    for (const x of [22, 106]) {
      const g = ctx.createRadialGradient(x, 76, 1, x, 76, 13)
      g.addColorStop(0, 'rgba(255,90,110,0.38)')
      g.addColorStop(1, 'rgba(255,90,110,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - 14, 62, 28, 28)
    }
  }
  if (o.freckles) {
    ctx.fillStyle = shade(skin, -0.38)
    for (const [x, y] of [[20, 72], [26, 78], [31, 70], [36, 76], [92, 76], [98, 70], [103, 78], [108, 72], [52, 68], [76, 68], [64, 64]]) {
      ctx.beginPath()
      ctx.arc(x, y, 1.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.strokeStyle = shade(skin, -0.28)
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.arc(64, 71, 4.2, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.stroke()
  if (o.age === 'old') {
    ctx.strokeStyle = shade(skin, -0.22)
    ctx.lineWidth = 1.4
    for (const dy of [0, 4]) {
      ctx.beginPath()
      ctx.moveTo(36, 22 + dy)
      ctx.quadraticCurveTo(64, 18 + dy, 92, 22 + dy)
      ctx.stroke()
    }
    for (const x of EYE_X) {
      ctx.beginPath()
      ctx.moveTo(x - 9, 72)
      ctx.quadraticCurveTo(x, 76, x + 9, 72)
      ctx.stroke()
    }
    for (const s of [-1, 1]) for (const d of [0, 5]) {
      ctx.beginPath()
      ctx.moveTo(64 + s * 38, 56 + d)
      ctx.lineTo(64 + s * 46, 52 + d * 1.6)
      ctx.stroke()
    }
  }

  // Beard / stubble sits under the features.
  if (o.beard) {
    const bc = o.beardC ?? hair
    ctx.fillStyle = bc
    if (o.beard === 'stubble') {
      ctx.globalAlpha = 0.28
      ctx.beginPath()
      ctx.moveTo(18, 70)
      ctx.quadraticCurveTo(20, 124, 64, 124)
      ctx.quadraticCurveTo(108, 124, 110, 70)
      ctx.quadraticCurveTo(64, 98, 18, 70)
      ctx.fill()
      ctx.globalAlpha = 1
    } else if (o.beard === 'full') {
      ctx.beginPath()
      ctx.moveTo(16, 62)
      ctx.quadraticCurveTo(14, 126, 64, 126)
      ctx.quadraticCurveTo(114, 126, 112, 62)
      ctx.quadraticCurveTo(100, 78, 88, 78)
      ctx.quadraticCurveTo(64, 70, 40, 78)
      ctx.quadraticCurveTo(28, 78, 16, 62)
      ctx.fill()
      ctx.fillStyle = skin
      ctx.beginPath()
      ctx.ellipse(64, 87, 17, 8.5, 0, 0, Math.PI * 2)
      ctx.fill()
    } else if (o.beard === 'goatee') {
      ctx.beginPath()
      ctx.ellipse(64, 100, 12, 11, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = skin
      ctx.beginPath()
      ctx.ellipse(64, 88, 11, 6, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    if (o.beard !== 'stubble') {
      // Moustache above the mouth.
      ctx.fillStyle = bc
      ctx.beginPath()
      ctx.moveTo(64, 76)
      ctx.quadraticCurveTo(46, 70, 36, 84)
      ctx.quadraticCurveTo(52, 80, 64, 82)
      ctx.quadraticCurveTo(76, 80, 92, 84)
      ctx.quadraticCurveTo(82, 70, 64, 76)
      ctx.fill()
    }
  }

  // Eyes: big white eyes with an iris + small pupil, outline, upper-lid line, lashes.
  const big = o.eyeSize !== 'normal' && o.eyeSize !== 'small'
  const small = o.eyeSize === 'small'
  const rx = wide ? 18 : small ? 11 : big ? 16 : 13.5
  const ry = wide ? 21 : small ? 12.5 : big ? 18 : 15.5
  const lidDrop = tired ? ry * 0.35 : 0
  ctx.save()
  ctx.translate(0, 3)
  for (const [i, x] of EYE_X.entries()) {
    const side = i === 0 ? -1 : 1
    if (blink) {
      ctx.fillStyle = skin
      ctx.beginPath()
      ctx.ellipse(x, 55, rx + 1.5, ry + 1.5, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#1a1210'
      ctx.lineWidth = 3.2
      ctx.beginPath()
      ctx.moveTo(x - rx, 54)
      ctx.quadraticCurveTo(x, 63, x + rx, 54)
      ctx.stroke()
      if (o.lash) {
        ctx.lineWidth = 1.8
        for (const d of [0, 1, 2]) {
          ctx.beginPath()
          ctx.moveTo(x + side * (rx - 1 - d * 3.2), 56 + d)
          ctx.lineTo(x + side * (rx + 3 - d * 3.2), 60 + d * 1.5)
          ctx.stroke()
        }
      }
      continue
    }
    ctx.fillStyle = '#fdfdfd'
    ctx.beginPath()
    ctx.ellipse(x, 55, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(30,20,20,0.7)'
    ctx.lineWidth = 2.2
    ctx.stroke()
    // Iris + pupil + highlight.
    const ir = wide ? 5.5 : big ? 7.5 : 6.5
    const ox = -side * 1.2
    const oy = tired ? 3 : 1
    ctx.fillStyle = o.eyes ?? '#3b2a1a'
    ctx.beginPath()
    ctx.arc(x + ox, 56 + oy, ir, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#0c0a0a'
    ctx.beginPath()
    ctx.arc(x + ox, 56 + oy, wide ? 2.4 : ir * 0.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(x + ox + 2.2, 53.5 + oy, 1.9, 0, Math.PI * 2)
    ctx.fill()
    // Upper lid line (heavier when tired: lid covers the top of the eye).
    if (tired || lidDrop) {
      ctx.fillStyle = skin
      ctx.beginPath()
      ctx.ellipse(x, 55, rx + 1.2, ry + 1.2, 0, Math.PI, Math.PI * 2)
      ctx.lineTo(x + rx + 1.2, 55 - ry + lidDrop * 2)
      ctx.lineTo(x - rx - 1.2, 55 - ry + lidDrop * 2)
      ctx.fill()
      ctx.strokeStyle = '#1a1210'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(x - rx, 55 - ry + lidDrop * 2)
      ctx.lineTo(x + rx, 55 - ry + lidDrop * 2)
      ctx.stroke()
    } else {
      ctx.strokeStyle = 'rgba(20,12,10,0.8)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.ellipse(x, 55, rx, ry, 0, Math.PI * 1.08, Math.PI * 1.92)
      ctx.stroke()
    }
    if (o.lash) {
      ctx.strokeStyle = '#1a1210'
      ctx.lineWidth = 2
      for (const d of [0, 1, 2]) {
        ctx.beginPath()
        ctx.moveTo(x + side * (rx - 1 - d * 0.5), 52 - ry * 0.18 + d * -2.6 + 3)
        ctx.lineTo(x + side * (rx + 4 - d * 0.5), 47 - d * 3.2 + 3)
        ctx.stroke()
      }
    }
    if (o.age === 'old' || tired) {
      ctx.strokeStyle = shade(skin, -0.3)
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.ellipse(x, 58, rx * 0.9, ry * 0.7, 0, 0.25 * Math.PI, 0.75 * Math.PI)
      ctx.stroke()
    }
  }
  ctx.restore()

  // Brows.
  const bw = o.brow === 'thick' ? 7 : o.brow === 'thin' ? 3 : 4.8
  ctx.strokeStyle = hair
  ctx.lineWidth = bw
  const lift = wide ? -4 : kind === 'happy' ? -2 : 0
  for (const [i, x] of EYE_X.entries()) {
    const side = i === 0 ? -1 : 1
    const tilt = worried ? 5 : tired ? 2 : kind === 'grin' ? -2 : 0 // inner end raised when worried
    const y = 33 + lift
    ctx.beginPath()
    ctx.moveTo(x + side * 15, y + 2)
    ctx.quadraticCurveTo(x, y - 5 - tilt * 0.3, x - side * 15, y + 2 - tilt)
    ctx.stroke()
  }

  // Mouth.
  const lip = o.lip
  ctx.strokeStyle = lip ?? '#2b1612'
  ctx.lineWidth = lip ? 5.4 : 4.5
  if (talk) {
    ctx.fillStyle = '#4a1414'
    ctx.beginPath()
    ctx.ellipse(64, 86, wide ? 6 : 9, 7, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#d9606b'
    ctx.beginPath()
    ctx.ellipse(64, 90, 5.5, 3, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(57, 80, 14, 3.2)
    ctx.lineWidth = 2
    ctx.strokeStyle = lip ?? '#2b1612'
    ctx.beginPath()
    ctx.ellipse(64, 86, wide ? 6 : 9, 7, 0, 0, Math.PI * 2)
    ctx.stroke()
    return
  }
  ctx.beginPath()
  if (kind === 'grin') {
    ctx.moveTo(26, 78)
    ctx.quadraticCurveTo(64, 116, 102, 78)
    ctx.stroke()
    ctx.lineWidth = 1.5
    ctx.strokeStyle = '#ffffff'
    for (let x = 36; x < 94; x += 7) {
      ctx.beginPath()
      ctx.moveTo(x, 86 + Math.abs(x - 64) * -0.12)
      ctx.lineTo(x, 96 - Math.abs(x - 64) * 0.2)
      ctx.stroke()
    }
  } else if (kind === 'happy' || o.smile === 'big') {
    ctx.fillStyle = '#4a1414'
    ctx.moveTo(40, 80)
    ctx.quadraticCurveTo(64, 108, 88, 80)
    ctx.quadraticCurveTo(64, 84, 40, 80)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(48, 81, 32, 3.4)
    ctx.stroke()
  } else if (worried || wide || tired) {
    if (worried) {
      ctx.moveTo(48, 88)
      ctx.quadraticCurveTo(56, 84, 64, 88)
      ctx.quadraticCurveTo(72, 92, 80, 88)
    } else {
      ctx.moveTo(54, 87)
      ctx.lineTo(74, 87)
    }
    ctx.stroke()
  } else if (o.smile === 'smirk') {
    ctx.moveTo(50, 87)
    ctx.quadraticCurveTo(68, 91, 82, 80)
    ctx.stroke()
  } else if (o.smile === 'flat') {
    ctx.moveTo(52, 87)
    ctx.lineTo(76, 87)
    ctx.stroke()
  } else {
    ctx.arc(64, 76, 14, 0.25 * Math.PI, 0.75 * Math.PI)
    ctx.stroke()
  }
}

// --- Construction helpers ------------------------------------------------------------------
function part(parent, geo, material, x, y, z) {
  const m = new Mesh(geo, material)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}
function bone(name, parent, x, y, z) {
  const b = new Bone()
  b.name = name
  b.position.set(x, y, z)
  parent.add(b)
  return b
}

// Hair on the head bone (neck), by style. `hairM` is the hair material.
function buildHair(neck, style, hairM, c) {
  const P = (geo, mat, x, y, z) => part(neck, geo, mat, x, y, z)
  const cap = () => {
    P(rbox(1.55, 0.45, 1.45, 0.18), hairM, 0, 1.47, -0.03)
    P(rbox(1.55, 0.9, 0.4, 0.15), hairM, 0, 1.0, -0.56)
  }
  switch (style) {
    case 'bald':
      return
    case 'buzz':
      P(rbox(1.5, 0.28, 1.4, 0.14), hairM, 0, 1.46, -0.02)
      P(rbox(1.5, 0.7, 0.2, 0.1), hairM, 0, 1.1, -0.62)
      return
    case 'balding':
      for (const x of [-0.74, 0.74]) P(rbox(0.2, 0.7, 1.0, 0.08), hairM, x, 0.95, -0.12)
      P(rbox(1.5, 0.7, 0.3, 0.1), hairM, 0, 0.98, -0.6)
      P(rbox(1.0, 0.1, 0.6, 0.04), hairM, 0, 1.54, -0.2)
      return
    case 'sidepart': {
      cap()
      const sw = P(rbox(1.0, 0.4, 0.5, 0.15), hairM, 0.28, 1.4, 0.55)
      sw.rotation.z = -0.28
      P(rbox(0.2, 0.55, 0.9, 0.08), hairM, 0.76, 1.0, 0)
      return
    }
    case 'spiky':
      P(rbox(1.5, 0.3, 1.4, 0.14), hairM, 0, 1.47, -0.02)
      P(rbox(1.5, 0.8, 0.3, 0.1), hairM, 0, 1.0, -0.6)
      for (const [x, z, r] of [[-0.5, 0.3, 0.2], [0, 0.45, 0], [0.5, 0.3, -0.2], [-0.45, -0.25, 0.25], [0.05, -0.2, 0], [0.5, -0.25, -0.25]]) {
        const sp = P(new ConeGeometry(0.26, 0.6, 5), hairM, x, 1.82, z)
        sp.rotation.z = r
        sp.rotation.x = z > 0 ? 0.18 : -0.12
      }
      return
    case 'mohawk':
      P(rbox(1.5, 0.2, 1.4, 0.1), hairM, 0, 1.44, -0.02)
      P(rbox(0.32, 0.65, 1.3, 0.1), hairM, 0, 1.78, -0.05)
      return
    case 'bob':
      cap()
      P(rbox(1.7, 1.2, 0.55, 0.2), hairM, 0, 0.7, -0.52)
      for (const x of [-0.82, 0.82]) P(rbox(0.3, 1.1, 1.25, 0.12), hairM, x, 0.78, -0.08)
      P(rbox(1.62, 0.36, 0.34, 0.14), hairM, 0, 1.3, 0.62) // fringe
      for (const x of [-0.7, 0.7]) P(rbox(0.3, 0.6, 0.3, 0.1), hairM, x, 1.1, 0.6)
      return
    case 'long':
      cap()
      P(rbox(1.6, 1.7, 0.45, 0.18), hairM, 0, 0.55, -0.6)
      for (const x of [-0.74, 0.74]) P(rbox(0.22, 1.2, 1.1, 0.08), hairM, x, 0.75, -0.1)
      P(rbox(1.5, 0.3, 0.3, 0.12), hairM, 0, 1.36, 0.62)
      return
    case 'braids': {
      cap()
      P(rbox(1.5, 1.0, 0.4, 0.15), hairM, 0, 0.7, -0.58)
      const bead = M('#f2c230', 0.4, 0.4)
      for (const x of [-0.64, -0.3, 0.3, 0.64]) {
        P(rbox(0.2, 1.9, 0.2, 0.08), hairM, x, 0.1, -0.55)
        P(new SphereGeometry(0.1, 8, 6), bead, x, -0.9, -0.55)
      }
      return
    }
    case 'pigtails':
      cap()
      for (const x of [-0.95, 0.95]) {
        P(new SphereGeometry(0.22, 10, 8), M('#d23c6a', 0.5), x * 0.9, 1.25, -0.35)
        const tail = P(rbox(0.5, 1.3, 0.5, 0.22), hairM, x, 0.55, -0.35)
        tail.rotation.z = x * 0.18
      }
      P(rbox(1.5, 0.3, 0.3, 0.12), hairM, 0, 1.4, 0.6) // fringe
      return
    case 'puffs': {
      cap()
      for (const x of [-0.78, 0.78]) {
        P(new SphereGeometry(0.52, 14, 10), hairM, x, 1.6, -0.15)
        P(new SphereGeometry(0.2, 8, 6), M('#e86f9a', 0.5), x * 0.82, 1.32, -0.12)
      }
      P(rbox(1.5, 0.3, 0.3, 0.12), hairM, 0, 1.4, 0.6)
      return
    }
    case 'ponytail':
      cap()
      P(new SphereGeometry(0.2, 10, 8), M('#2a2a30', 0.5), 0, 1.15, -0.78)
      P(rbox(0.5, 1.5, 0.45, 0.2), hairM, 0, 0.5, -0.92).rotation.x = -0.12
      return
    case 'bun':
      cap()
      P(new SphereGeometry(0.42, 14, 10), hairM, 0, 1.75, -0.45)
      return
    case 'afro': {
      const af = P(new SphereGeometry(1.08, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairM, 0, 1.0, -0.14)
      af.scale.set(1.06, 1, 1.0)
      P(rbox(1.5, 0.7, 0.4, 0.15), hairM, 0, 0.95, -0.62)
      return
    }
    case 'curly':
      cap()
      for (const [x, z] of [[-0.5, 0.3], [0, 0.35], [0.5, 0.3], [-0.55, -0.3], [0, -0.35], [0.55, -0.3]]) P(new SphereGeometry(0.42, 10, 8), hairM, x, 1.6, z)
      return
    case 'cap':
      P(new CylinderGeometry(0.8, 0.8, 0.4, 20), M(c.cap ?? '#c0392b', 0.7), 0, 1.68, 0)
      P(new BoxGeometry(1.2, 0.08, 0.7), M(c.cap ?? '#c0392b', 0.7), 0, 1.5, 0.62)
      P(rbox(1.5, 0.7, 0.3, 0.1), hairM, 0, 1.0, -0.6)
      return
    case 'beanie': {
      const bm = M(c.cap ?? '#c0392b', 0.95)
      const dome = P(new SphereGeometry(0.88, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), bm, 0, 1.28, -0.02)
      dome.scale.set(1, 0.85, 1)
      P(new CylinderGeometry(0.88, 0.88, 0.26, 20), M(c.cap ?? '#c0392b', 1), 0, 1.3, -0.02)
      P(new SphereGeometry(0.2, 10, 8), M('#f2f2f2', 1), 0, 2.02, -0.02)
      P(rbox(1.5, 0.6, 0.3, 0.1), hairM, 0, 1.0, -0.6)
      return
    }
    case 'hijab': {
      const hm = M(c.scarf ?? '#6b4aa0', 0.9)
      P(rbox(1.68, 0.62, 1.58, 0.22), hm, 0, 1.4, -0.04)
      P(rbox(1.68, 1.5, 0.55, 0.2), hm, 0, 0.55, -0.55)
      for (const x of [-0.8, 0.8]) P(rbox(0.3, 1.5, 1.2, 0.12), hm, x, 0.55, -0.1)
      P(rbox(1.5, 0.5, 0.4, 0.12), hm, 0, 1.28, 0.55)
      P(rbox(1.7, 0.9, 0.7, 0.2), hm, 0, -0.05, 0.1) // draped under the chin
      return
    }
    default:
      cap() // 'short'
  }
}

// Glasses on the head bone: 'round' | 'square' | 'shades' (true = round).
function buildGlasses(neck, kind) {
  const frame = M('#1a1a1a', 0.3, 0.5)
  const y = 0.83
  if (kind === 'shades') {
    part(neck, new BoxGeometry(1.1, 0.3, 0.07), M('#050505', 0.1, 0.5), 0, y, 0.74)
    for (const x of [-0.58, 0.58]) part(neck, new BoxGeometry(0.06, 0.06, 0.55), frame, x, y + 0.05, 0.5)
    return
  }
  if (kind === 'square') {
    part(neck, new BoxGeometry(0.16, 0.05, 0.05), frame, 0, y + 0.06, 0.74)
    for (const x of [-0.27, 0.27]) {
      part(neck, new BoxGeometry(0.46, 0.04, 0.05), frame, x, y + 0.2, 0.74)
      part(neck, new BoxGeometry(0.46, 0.04, 0.05), frame, x, y - 0.2, 0.74)
      for (const s of [-1, 1]) part(neck, new BoxGeometry(0.04, 0.44, 0.05), frame, x + s * 0.23, y, 0.74)
    }
    return
  }
  part(neck, new BoxGeometry(0.16, 0.05, 0.05), frame, 0, y + 0.06, 0.74)
  for (const x of [-0.27, 0.27]) part(neck, new TorusGeometry(0.22, 0.035, 6, 20), frame, x, y, 0.74)
}

// --- Characters ----------------------------------------------------------------------------
// Builds a character in rig units, scaled to metres. Returns the root Group (with .nodes for the
// animator and userData.head / faceMesh / setExpression) and, for the K-9 class, userData.dog.
export function buildFigure(look) {
  const c = { shirt: '#3b5f9e', pants: '#1f2a44', skin: '#f1c27d', hair: '#3a2518', ...look.colors }
  const gear = look.gear
  const root = new Group()
  root.name = 'character'
  const rig = bone('Rig1', root, 0, 0, 0)
  const spine1 = bone('Spine1', rig, 0, 2.4, 0)
  const spine2 = bone('Spine2', spine1, 0, 1.8, 0)
  const armR = bone('ArmR1', bone('ArmR_Offset', spine2, -2, 0.6, 0.4), 0, 0, 0)
  const armL = bone('ArmL1', bone('ArmL_Offset', spine2, 2, 0.6, 0.4), 0, 0, 0)
  const neck = bone('Neck1', bone('Neck_Offset', spine2, 0, 0.6, 0), 0, 0, 0)
  const legR = bone('LegR1', bone('LegR_Offset', rig, -0.6, 2.4, 0), 0, 0, 0)
  const legL = bone('LegL1', bone('LegL_Offset', rig, 0.6, 2.4, 0), 0, 0, 0)
  const civ = !!look.civilian
  const top = c.top ?? (c.hoodie ? 'hoodie' : 'long')
  const bottom = c.bottom ?? 'pants'
  const skinM = M(c.skin, 0.6)
  const shirt = M(c.shirt)
  const sleeve = c.coat ? M(c.coat, 0.8) : top === 'jacket' ? M(c.jacket ?? '#3a4a66', 0.8) : shirt
  const dress = top === 'dress'

  // Torso with a belt (not for dresses), collar and badge.
  part(spine1, rbox(2.4, 2.4, 1.05, 0.12), shirt, 0, 1.2, 0)
  if (!dress) part(spine1, rbox(2.45, 0.22, 1.1, 0.06), M(c.belt ?? '#1a1a1f', 0.5, 0.3), 0, 0.15, 0)
  if (!civ) {
    part(spine1, new BoxGeometry(0.26, 0.18, 0.06), M('#d9b44a', 0.3, 0.7), 0, 0.15, 0.56)
    part(spine1, new BoxGeometry(0.3, 0.36, 0.06), M('#e2c35c', 0.3, 0.8), 0.6, 1.75, 0.55) // badge
  }
  if (top === 'hoodie') {
    // Hood bunched behind the neck, a kangaroo pocket and drawstrings.
    part(spine1, rbox(1.9, 0.75, 0.7, 0.3), shirt, 0, 2.35, -0.42)
    part(spine1, rbox(1.5, 0.55, 0.08, 0.06), M(c.shirt, 0.85), 0, 0.75, 0.55)
    for (const x of [-0.25, 0.25]) part(spine1, new BoxGeometry(0.06, 0.55, 0.06), M('#f2f2f2', 0.6), x, 1.95, 0.56)
  } else if (top === 'sweater') {
    const rib = M(shade(c.shirt, -0.15), 0.95)
    part(spine1, rbox(2.5, 0.28, 1.12, 0.08), rib, 0, 0.18, 0)
    part(spine1, new CylinderGeometry(0.62, 0.7, 0.3, 16), rib, 0, 2.42, 0)
    part(spine1, rbox(2.46, 0.2, 1.1, 0.05), M(c.stripe ?? shade(c.shirt, 0.35), 0.9), 0, 1.5, 0)
    part(spine1, rbox(2.46, 0.2, 1.1, 0.05), M(c.stripe ?? shade(c.shirt, 0.35), 0.9), 0, 1.0, 0)
  } else if (top === 'jacket') {
    const jm = M(c.jacket ?? '#3a4a66', 0.8)
    part(spine1, rbox(2.55, 2.1, 1.14, 0.1), jm, 0, 1.25, 0)
    part(spine1, new BoxGeometry(0.62, 2.0, 0.05), shirt, 0, 1.3, 0.58) // shirt showing at the opening
    part(spine1, new BoxGeometry(0.05, 2.0, 0.05), M('#cfd3da', 0.3, 0.7), 0.34, 1.3, 0.6) // zip
    part(spine1, rbox(1.5, 0.3, 0.9, 0.1), jm, 0, 2.5, -0.1) // collar
    for (const x of [-0.9, 0.9]) part(spine1, new BoxGeometry(0.5, 0.06, 0.05), M('#1a1a1f', 0.6), x, 0.5, 0.58) // pockets
  } else if (top === 'tee' && c.print) {
    part(spine1, rbox(0.9, 0.7, 0.04, 0.02), M(c.print, 0.6), 0, 1.4, 0.54)
  } else if (top === 'tank') {
    part(spine1, rbox(2.42, 0.3, 1.07, 0.06), skinM, 0, 2.3, 0)
  }
  if (c.lanyard) {
    part(spine1, new BoxGeometry(0.4, 0.5, 0.05), M(c.lanyard, 0.5), 0, 1.3, 0.56)
    part(spine1, new BoxGeometry(0.34, 0.44, 0.04), M('#f2f2f2', 0.5), 0, 0.9, 0.58)
  }
  if (c.vest) {
    part(spine1, rbox(2.5, 1.9, 1.14, 0.1), M(c.vest, 0.6), 0, 1.25, 0)
    if (c.vest === '#ff7a1a') for (const y of [0.85, 1.45]) part(spine1, new BoxGeometry(2.52, 0.12, 1.16), M('#e8f0f0', 0.3, 0.4), 0, y, 0)
  }
  if (c.coat) {
    part(spine1, rbox(2.55, 2.5, 1.16, 0.1), M(c.coat, 0.8), 0, 1.2, 0)
    part(spine1, new BoxGeometry(0.6, 2.2, 0.06), shirt, 0, 1.3, 0.6) // open front
    part(rig, rbox(2.55, 1.6, 1.16, 0.08), M(c.coat, 0.8), 0, 1.75, 0) // coat tails
  }
  if (dress) {
    // A flared skirt over the hips (part of the rig, so the legs swing under it).
    const sk = part(rig, new CylinderGeometry(1.15, 1.75, 1.7, 18), M(c.shirt, 0.85), 0, 2.25, 0)
    sk.scale.set(1, 1, 0.78)
    part(spine1, rbox(2.45, 0.2, 1.1, 0.05), M(c.belt ?? shade(c.shirt, -0.3), 0.7), 0, 0.12, 0)
  }

  // Arms: sleeve + hand (short sleeves leave bare forearms).
  const short = top === 'tee' || top === 'tank' || dress
  // c.prosthetic ('L' | 'R'): that arm's forearm and hand are an artificial limb.
  // c.noHands: empty cuffs (nothing is wearing these clothes).
  const limbM = M('#8a909c', 0.35, 0.6)
  for (const arm of [armR, armL]) {
    const ix = arm === armR ? IN : -IN
    const fake = c.prosthetic === (arm === armR ? 'R' : 'L')
    const handM = fake ? limbM : skinM
    if (short) {
      part(arm, rbox(0.98, 0.9, 0.98, 0.12), top === 'tank' ? skinM : shirt, ix, -0.45, -0.4)
      part(arm, rbox(0.82, 1.2, 0.82, 0.12), handM, ix, -1.45, -0.4)
      if (fake) part(arm, rbox(0.9, 0.16, 0.9, 0.05), M('#2a2c33', 0.5, 0.4), ix, -0.92, -0.4) // socket cuff
    } else {
      part(arm, rbox(0.95, 2.0, 0.95, 0.1), sleeve, ix, -1.0, -0.4)
      if (top === 'jacket' || top === 'sweater') part(arm, rbox(0.99, 0.22, 0.99, 0.06), M(top === 'sweater' ? shade(c.shirt, -0.15) : '#1a1a1f', 0.9), ix, -1.88, -0.4)
    }
    if (c.noHands) {
      part(arm, new CylinderGeometry(0.4, 0.4, 0.05, 12), M('#040405', 1), ix, -2.0, -0.4) // the dark inside of the cuff
      continue
    }
    part(arm, rbox(0.78, 0.5, 0.78, 0.12), handM, ix, -2.2, -0.4)
    part(arm, rbox(0.2, 0.34, 0.4, 0.06), handM, ix + (arm === armR ? 0.4 : -0.4), -2.1, -0.15) // thumb
    if (fake) for (const k of [-0.2, 0, 0.2]) part(arm, rbox(0.06, 0.4, 0.8, 0.02), M('#2a2c33', 0.5, 0.4), ix + k, -2.2, -0.4) // knuckle seams
  }
  if (c.watch) part(armL, new CylinderGeometry(0.5, 0.5, 0.3, 14), M(c.watch === true ? '#2a2a30' : c.watch, 0.35, 0.6), -IN, -1.95, -0.4)
  if (c.bracelet) part(armR, new CylinderGeometry(0.5, 0.5, 0.18, 14), M(c.bracelet, 0.4, 0.5), IN, -1.95, -0.4)

  // Legs: trousers / jeans / shorts / skirt + socks + shoes.
  const legM = M(c.pants)
  const shoeC = c.shoe ?? '#141418'
  const sneaker = c.shoeKind === 'sneaker'
  const boot = c.shoeKind === 'boot'
  for (const leg of [legR, legL]) {
    if (bottom === 'shorts' || dress) {
      part(leg, rbox(1.2, bottom === 'shorts' ? 1.0 : 0.6, 1.05, 0.08), dress ? skinM : legM, 0, bottom === 'shorts' ? -0.5 : -0.3, 0)
      part(leg, rbox(1.0, 1.1, 0.9, 0.08), skinM, 0, bottom === 'shorts' ? -1.55 : -1.45, 0)
      part(leg, rbox(1.06, 0.5, 0.96, 0.08), M(c.sock ?? '#f2f2f2', 0.9), 0, -1.95, 0)
    } else {
      part(leg, rbox(1.15, 2.1, 1.0, 0.08), legM, 0, -1.05, 0)
      if (bottom === 'jeans') {
        part(leg, rbox(1.17, 0.18, 1.02, 0.04), M(shade(c.pants, 0.22), 0.9), 0, -1.95, 0) // turned-up hem
        part(leg, new BoxGeometry(0.06, 1.7, 0.04), M(shade(c.pants, 0.3), 0.8), 0.52, -1.0, 0.0) // outseam stitching
      } else if (bottom === 'cargo') {
        part(leg, rbox(0.3, 0.7, 0.8, 0.06), M(shade(c.pants, -0.1), 0.85), leg === legR ? -0.62 : 0.62, -0.95, 0)
      }
    }
    if (boot) {
      part(leg, rbox(1.2, 0.9, 1.1, 0.12), M(shoeC, 0.6), 0, -1.85, 0.02)
      part(leg, rbox(1.2, 0.38, 1.3, 0.1), M(shoeC, 0.6), 0, -2.2, 0.1)
    } else {
      part(leg, rbox(1.18, 0.38, 1.28, 0.12), M(shoeC, sneaker ? 0.5 : 0.45), 0, -2.2, 0.12)
      if (sneaker) {
        part(leg, rbox(1.22, 0.14, 1.32, 0.05), M('#f4f4f4', 0.6), 0, -2.38, 0.12)
        part(leg, new BoxGeometry(1.0, 0.06, 0.04), M(c.shoeAccent ?? '#f4f4f4', 0.5), 0, -2.18, 0.76)
      }
    }
  }
  if (bottom === 'skirt') {
    const sk = part(rig, new CylinderGeometry(1.1, 1.5, 1.2, 16), M(c.pants, 0.85), 0, 2.0, 0)
    sk.scale.set(1, 1, 0.8)
  }
  if (c.belt && !dress) part(spine1, new BoxGeometry(0.34, 0.2, 0.06), M('#d9b44a', 0.3, 0.7), 0, 0.15, 0.58) // buckle

  // Head: rounded block, ears, nose, painted face, hair.
  const faceOpts = {
    skin: c.skin,
    eyes: c.eyes,
    brow: c.brow,
    browC: c.browColor ?? c.hair,
    lash: c.lashes,
    freckles: c.freckles,
    blush: c.blush,
    beard: c.beard,
    beardC: c.beardColor ?? c.hair,
    lip: c.lip,
    eyeSize: c.eyeSize,
    age: look.body === 'elder' ? 'old' : null,
    smile: c.smile,
  }
  part(neck, rbox(1.45, 1.45, 1.35, 0.32, 3), skinM, 0, 0.8, 0)
  for (const x of [-0.76, 0.76]) part(neck, rbox(0.16, 0.36, 0.3, 0.06), skinM, x, 0.78, -0.02)
  const nose = part(neck, new SphereGeometry(0.13, 10, 8), skinM, 0, 0.7, 0.72)
  nose.scale.set(1, 1.15, 0.95)
  const baseKind = look.face ?? 'normal'
  const f = new Mesh(new PlaneGeometry(1.3, 1.3), new MeshStandardMaterial({ map: face(baseKind, faceOpts), transparent: true, roughness: 0.6 }))
  f.position.set(0, 0.78, 0.69)
  neck.add(f)
  if (c.earrings) for (const x of [-0.8, 0.8]) part(neck, new SphereGeometry(0.1, 8, 6), M(c.earrings === true ? '#e8c35a' : c.earrings, 0.25, 0.8), x, 0.55, -0.02)
  buildHair(neck, look.hairStyle ?? 'short', M(c.hair, 0.9), c)
  if (c.glasses) buildGlasses(neck, c.glasses === true ? 'round' : c.glasses)
  if (c.sunHead) {
    part(neck, new BoxGeometry(1.0, 0.2, 0.06), M('#050505', 0.1, 0.5), 0, 1.38, 0.62)
  }
  if (c.headphones) {
    const band = new Mesh(new TorusGeometry(0.82, 0.07, 6, 20, Math.PI), M('#222', 0.4, 0.4))
    band.position.set(0, 0.85, 0)
    band.rotation.y = Math.PI / 2
    neck.add(band)
    for (const sx of [-0.8, 0.8]) part(neck, new CylinderGeometry(0.3, 0.3, 0.22, 14), M(c.headphones === true ? '#e04040' : c.headphones, 0.5), sx, 0.82, 0).rotation.z = Math.PI / 2
  }
  if (c.scarf && look.hairStyle !== 'hijab') {
    const sc = M(c.scarf, 0.95)
    const ring = part(neck, new TorusGeometry(0.78, 0.26, 8, 20), sc, 0, 0.02, 0)
    ring.rotation.x = Math.PI / 2
    ring.scale.set(1, 0.9, 1)
    part(neck, rbox(0.42, 1.2, 0.18, 0.06), sc, 0.4, -0.55, 0.78)
    part(neck, rbox(0.42, 0.9, 0.18, 0.06), sc, 0.62, -0.4, 0.82)
  }
  if (c.tie) {
    const tm = M(c.tie, 0.6)
    part(spine1, new BoxGeometry(0.26, 0.22, 0.08), tm, 0, 2.18, 0.57)
    part(spine1, new BoxGeometry(0.22, 1.25, 0.05), tm, 0, 1.5, 0.57)
    for (const s of [-1, 1]) part(spine1, new BoxGeometry(0.5, 0.12, 0.05), M('#f4f4f4', 0.7), s * 0.3, 2.34, 0.55).rotation.z = s * 0.4
  }

  // Backpacks / satchels.
  if (c.backpack) {
    const bp = M(c.backpack, 0.8)
    part(spine1, rbox(1.7, 2.1, 0.8, 0.16), bp, 0, 1.35, -0.92)
    part(spine1, rbox(1.3, 0.8, 0.3, 0.1), M(shade(c.backpack, -0.2), 0.8), 0, 0.8, -1.4)
    part(spine1, new BoxGeometry(0.4, 0.08, 0.1), M('#1a1a1a', 0.7), 0, 2.45, -0.92)
    for (const x of [-0.7, 0.7]) part(spine1, rbox(0.3, 2.3, 0.1, 0.04), M(shade(c.backpack, -0.3), 0.9), x, 1.35, 0.55)
  }
  if (c.satchel) {
    const sm = M(c.satchel, 0.75)
    const strap = part(spine1, new BoxGeometry(0.2, 3.0, 0.06), sm, 0, 1.2, 0.6)
    strap.rotation.z = 0.78
    part(spine1, rbox(0.9, 0.9, 0.5, 0.1), sm, 1.45, -0.4, 0.2)
  }

  // Headwear / face gear.
  switch (gear) {
    case undefined: // rookie / guard: police cap
      part(neck, new CylinderGeometry(0.82, 0.78, 0.45, 20), M(c.cap ?? '#1c2a52'), 0, 1.75, 0)
      part(neck, new BoxGeometry(1.2, 0.08, 0.6), M('#101522', 0.4), 0, 1.55, 0.6)
      part(neck, new BoxGeometry(0.28, 0.22, 0.05), M('#e2c35c', 0.3, 0.8), 0, 1.78, 0.81)
      part(neck, new CylinderGeometry(0.85, 0.85, 0.08, 20), M('#0e1426', 0.5), 0, 1.54, 0)
      break
    case 'brass': // supervisor: peaked cap with a gold band
      part(neck, new CylinderGeometry(0.86, 0.8, 0.5, 22), M(c.cap ?? '#0f1730'), 0, 1.78, 0)
      part(neck, new CylinderGeometry(0.88, 0.88, 0.1, 22), M('#d9b44a', 0.3, 0.8), 0, 1.58, 0)
      part(neck, new BoxGeometry(1.3, 0.08, 0.7), M('#0b1020', 0.35), 0, 1.54, 0.64)
      part(neck, new BoxGeometry(0.32, 0.26, 0.05), M('#e2c35c', 0.3, 0.8), 0, 1.8, 0.85)
      break
    case 'headset': {
      const band = new Mesh(new TorusGeometry(0.82, 0.08, 6, 20, Math.PI), M('#222', 0.4, 0.4))
      band.position.set(0, 0.85, 0)
      band.rotation.y = Math.PI / 2
      neck.add(band)
      for (const sx of [-0.78, 0.78]) part(neck, new CylinderGeometry(0.3, 0.3, 0.22, 14), M('#ff8a1e', 0.5), sx, 0.82, 0).rotation.z = Math.PI / 2
      part(neck, new BoxGeometry(0.06, 0.06, 0.7), M('#222'), -0.72, 0.5, 0.4)
      part(neck, new SphereGeometry(0.1, 8, 6), M('#222'), -0.72, 0.5, 0.78)
      break
    }
    case 'blower':
      part(neck, new CylinderGeometry(0.8, 0.8, 0.35, 20), M('#2e6b2a'), 0, 1.68, 0)
      part(neck, new BoxGeometry(1.2, 0.08, 0.7), M('#2e6b2a'), 0, 1.55, 0.62)
      break
    case 'lantern':
      part(neck, new CylinderGeometry(0.82, 0.85, 0.32, 20), M('#3a3a42', 0.9), 0, 1.7, 0.05)
      part(neck, new BoxGeometry(1.4, 0.08, 0.6), M('#3a3a42', 0.9), 0, 1.58, 0.55)
      break
    case 'dog':
      part(neck, new CylinderGeometry(0.8, 0.8, 0.4, 20), M('#121826'), 0, 1.72, 0)
      part(neck, new BoxGeometry(1.2, 0.08, 0.65), M('#121826'), 0, 1.55, 0.6)
      break
    case 'magnifier': {
      const beret = part(neck, new SphereGeometry(0.85, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#7a1f2b', 0.9), 0.1, 1.55, 0)
      beret.scale.set(1.05, 0.45, 1.05)
      beret.rotation.z = -0.15
      break
    }
    case 'pack':
      part(neck, rbox(1.3, 0.38, 0.32, 0.12), M('#1b1b20', 0.3, 0.4), 0, 1.25, 0.6)
      for (const sx of [-0.33, 0.33]) part(neck, new CylinderGeometry(0.2, 0.2, 0.12, 14), neon('#4cff9a', 2.5), sx, 1.25, 0.78).rotation.x = Math.PI / 2
      break
    case 'shades':
      part(neck, new BoxGeometry(1.25, 0.28, 0.08), M('#050505', 0.1, 0.6), 0, 0.92, 0.7)
      part(neck, new CylinderGeometry(0.05, 0.05, 0.5), M('#cfd6e0', 0.3), -0.74, 0.55, 0.15)
      break
  }

  // Officer uniform kit: epaulettes, name tag, radio, belt gear. 'full' | 'light' | 'none'.
  const kit = look.kit ?? (civ ? 'none' : gear === 'pack' ? 'none' : gear === 'blower' || gear === 'magnifier' ? 'light' : 'full')
  if (kit !== 'none') {
    const dark = M('#14161c', 0.5, 0.3)
    const gold = M('#d9b44a', 0.3, 0.8)
    for (const x of [-1.0, 1.0]) {
      part(spine1, rbox(0.8, 0.14, 1.0, 0.05), M(c.epaulette ?? '#1c2a52', 0.6), x, 2.46, 0)
      part(spine1, new BoxGeometry(0.5, 0.05, 0.14), gold, x, 2.55, 0)
    }
    part(spine1, new BoxGeometry(0.56, 0.18, 0.04), M('#101522', 0.6), 0.6, 1.38, 0.55) // name tag
    part(spine1, new BoxGeometry(0.4, 0.06, 0.04), M('#f4f4f4', 0.6), 0.6, 1.38, 0.575)
    const radio = part(spine1, rbox(0.34, 0.6, 0.24, 0.05), dark, -0.78, 1.85, 0.6) // shoulder radio
    radio.rotation.z = 0.04
    part(spine1, new CylinderGeometry(0.03, 0.03, 0.5), dark, -0.66, 2.3, 0.6)
    part(spine1, new SphereGeometry(0.05, 6, 6), neon('#ff3030', 3), -0.78, 2.2, 0.73)
    if (kit === 'full') {
      part(spine1, rbox(0.42, 0.6, 0.6, 0.06), dark, -1.28, -0.15, 0.1) // holster
      part(spine1, rbox(0.5, 0.45, 0.28, 0.06), dark, 0.55, 0.28, 0.6) // mag / cuff pouch
      part(spine1, rbox(0.5, 0.45, 0.28, 0.06), dark, -0.55, 0.28, 0.6)
      part(spine1, new CylinderGeometry(0.12, 0.12, 1.0, 10), dark, 1.3, -0.05, 0.1) // flashlight
      part(spine1, new CylinderGeometry(0.15, 0.15, 0.14, 10), M('#c9cdd4', 0.3, 0.7), 1.3, 0.5, 0.1)
      part(spine1, rbox(0.6, 0.36, 0.2, 0.05), M('#cfd3da', 0.3, 0.8), 0.4, 0.05, -0.62) // handcuffs
    }
  }

  // Hand props (right hand = ArmR1, hand at y -2.2, z -0.4).
  const hand = (geo, material, x, y, z) => part(armR, geo, material, x + IN, y, z)
  if (gear === 'lantern') {
    hand(new BoxGeometry(0.06, 0.6, 0.06), M('#1a1a1a'), 0, -2.6, -0.4)
    hand(rbox(0.55, 0.7, 0.55, 0.05), M('#2a2a2a', 0.4, 0.7), 0, -3.2, -0.4)
    hand(new BoxGeometry(0.4, 0.5, 0.4), neon('#ffc061', 3.5), 0, -3.2, -0.4)
  } else if (gear === 'blower') {
    hand(rbox(0.6, 0.6, 1.0, 0.1), M('#e8512a', 0.5), 0, -2.4, 0.2)
    const tube = hand(new CylinderGeometry(0.14, 0.18, 2.0, 10), M('#2a2a2a'), 0, -2.6, 1.3)
    tube.rotation.x = Math.PI / 2 - 0.4
    part(spine1, rbox(1.4, 1.6, 0.8, 0.12), M('#e8512a', 0.5), 0, 1.3, -0.85) // engine pack
  } else if (gear === 'magnifier') {
    hand(new CylinderGeometry(0.08, 0.08, 0.7), M('#5a3a1a'), 0, -2.6, -0.2)
    const ring = new Mesh(new TorusGeometry(0.4, 0.07, 8, 20), M('#d9b44a', 0.3, 0.8))
    ring.position.set(IN, -3.2, -0.2)
    armR.add(ring)
    const lens = new Mesh(new CylinderGeometry(0.36, 0.36, 0.04, 20), new MeshStandardMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.45, roughness: 0.05 }))
    lens.position.copy(ring.position)
    lens.rotation.x = Math.PI / 2
    armR.add(lens)
  } else if (gear === 'pack') {
    part(spine1, rbox(1.5, 1.9, 0.9, 0.12), M('#c9cdd4', 0.5, 0.3), 0, 1.3, -0.95)
    part(spine1, new CylinderGeometry(0.05, 0.05, 2.4), M('#333'), 0.5, 3.4, -1.0)
    part(spine1, new SphereGeometry(0.15, 10, 8), neon('#ff3355', 4), 0.5, 4.6, -1.0)
    hand(rbox(0.6, 0.9, 0.25, 0.06), M('#2a2f3a', 0.4, 0.5), 0, -2.6, 0.1)
    hand(new PlaneGeometry(0.4, 0.4), neon('#4cff9a', 2), 0, -2.5, 0.24)
  } else if (gear === 'shades') {
    hand(rbox(0.25, 0.4, 0.9, 0.05), M('#222', 0.3, 0.6), 0, -2.5, 0.1)
  } else if (gear === 'headset') {
    if (look.prop !== 'none') {
      hand(rbox(0.75, 1.0, 0.08, 0.04), M('#6b4a2a', 0.8), 0, -2.4, 0.2) // clipboard
      hand(new BoxGeometry(0.6, 0.75, 0.02), M('#f2f2f2'), 0, -2.38, 0.25)
    }
  } else if (gear === 'dog') {
    hand(new CylinderGeometry(0.03, 0.03, 1.6), M('#b11d2b'), 0, -2.9, 0.4).rotation.x = 0.6
  } else if (gear === undefined || gear === 'brass') {
    if (look.prop === 'wand') {
      // Hand-held metal detector wand.
      hand(rbox(0.16, 0.2, 1.7, 0.04), M('#111216', 0.5, 0.3), 0, -2.5, 0.5)
      hand(new BoxGeometry(0.22, 0.05, 0.9), neon('#ffcc33', 2.5), 0, -2.42, 0.95)
    } else if (look.prop !== 'none') {
      hand(new CylinderGeometry(0.12, 0.12, 0.8, 10), M('#222', 0.4, 0.6), 0, -2.6, -0.1).rotation.x = Math.PI / 2
      hand(new CylinderGeometry(0.1, 0.1, 0.04, 10), neon('#fff6cc', 3), 0, -2.6, 0.32).rotation.x = Math.PI / 2
    }
  }

  // Civilian hand props: cane, coffee, phone, teddy bear.
  if (civ && look.prop && look.prop !== 'none') {
    if (look.prop === 'cane') {
      hand(new CylinderGeometry(0.07, 0.07, 2.7, 8), M('#5a3a1a', 0.7), 0, -3.55, -0.4)
      hand(new BoxGeometry(0.34, 0.12, 0.14), M('#5a3a1a', 0.7), 0.1, -2.2, -0.4)
    } else if (look.prop === 'coffee') {
      hand(new CylinderGeometry(0.24, 0.19, 0.55, 12), M('#f2f2f2', 0.6), 0, -2.45, 0.1)
      hand(new CylinderGeometry(0.26, 0.26, 0.08, 12), M('#3a2a1a', 0.7), 0, -2.14, 0.1)
      hand(new CylinderGeometry(0.245, 0.2, 0.18, 12), M('#6b4a2a', 0.8), 0, -2.45, 0.1)
    } else if (look.prop === 'phone') {
      hand(rbox(0.36, 0.62, 0.05, 0.03), M('#15161c', 0.3, 0.4), 0, -2.5, 0.12)
      hand(new PlaneGeometry(0.3, 0.52), neon('#7fc4ff', 1.6), 0, -2.5, 0.15)
    } else if (look.prop === 'teddy') {
      const fur = M('#b07a45', 0.95)
      hand(new SphereGeometry(0.34, 10, 8), fur, 0, -2.75, 0.1)
      hand(new SphereGeometry(0.24, 10, 8), fur, 0, -2.3, 0.1)
      for (const sx of [-0.17, 0.17]) hand(new SphereGeometry(0.1, 8, 6), fur, sx, -2.12, 0.1)
      for (const sx of [-0.4, 0.4]) hand(new SphereGeometry(0.12, 8, 6), fur, sx, -2.65, 0.1)
    }
  }

  mergePerBone(root)
  root.userData.faceMesh = f
  root.userData.baseKind = baseKind
  root.userData.head = neck
  root.userData.arms = { armR, armL }
  root.animations = []
  root.nodes = {}
  root.traverse((o) => {
    if (o.name) root.nodes[o.name] = o
  })
  // Blink / talk by swapping the face texture (cheap: textures are cached).
  const expr = { blink: false, talk: false, kind: baseKind }
  root.userData.setExpression = ({ blink = expr.blink, talk = expr.talk, kind = expr.kind } = {}) => {
    if (blink === expr.blink && talk === expr.talk && kind === expr.kind) return
    expr.blink = blink
    expr.talk = talk
    expr.kind = kind
    f.material.map = face(kind, faceOpts, talk ? (blink ? 'talkblink' : 'talk') : blink ? 'blink' : 'open')
  }
  const body = BODIES[look.body] ?? BODIES.avg
  const s = PLAYER_DIMS.height / RIG_HEIGHT
  root.scale.set(s * body.w, s * body.h, s * body.w)
  root.userData.baseScale = root.scale.clone()
  root.userData.stoop = body.stoop ?? 0
  neck.scale.setScalar(body.head)
  if (gear === 'dog') root.userData.dog = buildDog()
  return root
}

// Biscuit the K-9: a blocky shepherd (metres, not rig units).
export function buildDog() {
  const g = new Group()
  const fur = M('#8a5a2b', 0.9)
  const dark = M('#2a1c12', 0.9)
  part(g, rbox(0.34, 0.3, 0.8, 0.08), fur, 0, 0.5, 0)
  part(g, rbox(0.36, 0.2, 0.5, 0.06), dark, 0, 0.62, -0.08) // saddle
  part(g, rbox(0.28, 0.28, 0.3, 0.08), fur, 0, 0.72, 0.42)
  part(g, rbox(0.16, 0.14, 0.2, 0.04), dark, 0, 0.66, 0.6) // muzzle
  part(g, new BoxGeometry(0.06, 0.06, 0.04), M('#050505'), 0, 0.7, 0.71)
  for (const sx of [-0.09, 0.09]) part(g, new BoxGeometry(0.07, 0.16, 0.05), dark, sx, 0.92, 0.38).rotation.z = sx * 2
  for (const [x, z] of [[-0.11, 0.28], [0.11, 0.28], [-0.11, -0.28], [0.11, -0.28]]) part(g, rbox(0.09, 0.38, 0.09, 0.03), fur, x, 0.19, z)
  const tail = part(g, rbox(0.07, 0.07, 0.4, 0.03), fur, 0, 0.6, -0.55)
  tail.rotation.x = 0.6
  part(g, new BoxGeometry(0.3, 0.06, 0.06), M('#b11d2b'), 0, 0.6, 0.36) // collar
  g.userData.tail = tail
  return g
}

// Each bone's rigid parts that share a material become one mesh (a figure
// drops from ~30 draw calls to ~12; bones still animate them as before).
function mergePerBone(root) {
  const bones = []
  root.traverse((o) => o.isBone && bones.push(o))
  for (const b of bones) {
    const groups = new Map()
    for (const c of [...b.children]) {
      if (!c.isMesh) continue
      c.updateMatrix()
      let e = groups.get(c.material)
      if (!e) groups.set(c.material, (e = []))
      e.push(c)
    }
    for (const [material, meshes] of groups) {
      if (meshes.length < 2) continue
      const geos = meshes.map((m) => {
        const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix)
        g.clearGroups()
        return g
      })
      const names = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => g.attributes[n]))
      for (const g of geos) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n)
      const merged = mergeGeometries(geos)
      if (!merged) continue
      for (const m of meshes) b.remove(m)
      const mesh = new Mesh(merged, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      b.add(mesh)
    }
  }
}
