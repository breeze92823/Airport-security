// Blocky characters for class statues and the lobby crew, on the same bone
// names and bind pose as the player's rig, so avatar/animator.js walks them.
// Each class gets its own outfit (vest, long coat, hats, goggles, headset) and
// prop (lantern, leaf blower, magnifier, field pack, K-9 dog).
import { Bone, BoxGeometry, CanvasTexture, Matrix4, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry } from 'three'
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

// Face decals (cached per variant): 'normal', 'wide' (unblinking stare),
// 'hollow' (black sockets), 'grin' (too wide a smile), 'worried'.
const faceTexs = {}
export function face(kind = 'normal') {
  if (faceTexs[kind]) return faceTexs[kind]
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  ctx.lineCap = 'round'
  if (kind === 'hollow') {
    ctx.fillStyle = '#050505'
    for (const x of [44, 84]) {
      ctx.beginPath()
      ctx.ellipse(x, 56, 12, 16, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#ff2a2a'
    for (const x of [44, 84]) {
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
  } else {
    const wide = kind === 'wide'
    // Whites of the eyes, then pupils.
    ctx.fillStyle = '#ffffff'
    for (const x of [44, 84]) {
      ctx.beginPath()
      ctx.ellipse(x, 55, wide ? 13 : 11, wide ? 15 : 12, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'
    ctx.lineWidth = 2
    for (const x of [44, 84]) {
      ctx.beginPath()
      ctx.ellipse(x, 55, wide ? 13 : 11, wide ? 15 : 12, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.fillStyle = '#171717'
    for (const x of [44, 84]) {
      ctx.beginPath()
      ctx.arc(x + (wide ? 0 : 1), 56, wide ? 3.2 : 6, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#ffffff'
    if (!wide) for (const x of [47, 87]) {
      ctx.beginPath()
      ctx.arc(x, 53, 2, 0, Math.PI * 2)
      ctx.fill()
    }
    // Brows + mouth.
    ctx.strokeStyle = '#2a1a12'
    ctx.lineWidth = 4
    for (const [x, d] of [[44, kind === 'worried' ? 4 : -2], [84, kind === 'worried' ? -4 : 2]]) {
      ctx.beginPath()
      ctx.moveTo(x - 10, 38 + d)
      ctx.lineTo(x + 10, 38 - d)
      ctx.stroke()
    }
    ctx.strokeStyle = '#171717'
    ctx.lineWidth = 4.5
    ctx.beginPath()
    if (kind === 'grin') {
      ctx.moveTo(30, 80)
      ctx.quadraticCurveTo(64, 112, 98, 80)
      ctx.stroke()
      ctx.lineWidth = 1.5
      for (let x = 38; x < 92; x += 8) {
        ctx.beginPath()
        ctx.moveTo(x, 84)
        ctx.lineTo(x, 92)
        ctx.stroke()
      }
    } else if (kind === 'worried' || wide) {
      ctx.moveTo(54, 86)
      ctx.lineTo(74, 86)
      ctx.stroke()
    } else {
      ctx.arc(64, 76, 14, 0.25 * Math.PI, 0.75 * Math.PI)
      ctx.stroke()
    }
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  faceTexs[kind] = t
  return t
}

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

// Builds a character in rig units, scaled to metres. `look` = a CLASSES entry's
// colors + gear (or any { colors }). Returns the root Group (with .nodes for the
// animator) and, for the K-9 class, root.userData.dog.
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

  const shirt = M(c.shirt)
  const sleeve = c.coat ? M(c.coat, 0.8) : shirt
  // Torso with a belt, collar and badge.
  part(spine1, rbox(2.4, 2.4, 1.05, 0.12), shirt, 0, 1.2, 0)
  part(spine1, rbox(2.45, 0.22, 1.1, 0.06), M('#1a1a1f', 0.5, 0.3), 0, 0.15, 0)
  const civ = !!look.civilian
  if (!civ) {
    part(spine1, new BoxGeometry(0.26, 0.18, 0.06), M('#d9b44a', 0.3, 0.7), 0, 0.15, 0.56)
    part(spine1, new BoxGeometry(0.3, 0.36, 0.06), M('#e2c35c', 0.3, 0.8), 0.6, 1.75, 0.55) // badge
  }
  if (c.hoodie) {
    // Hood bunched behind the neck, a kangaroo pocket and drawstrings.
    part(spine1, rbox(1.9, 0.75, 0.7, 0.3), shirt, 0, 2.35, -0.42)
    part(spine1, rbox(1.5, 0.55, 0.08, 0.06), M(c.shirt, 0.85), 0, 0.75, 0.55)
    for (const x of [-0.25, 0.25]) part(spine1, new BoxGeometry(0.06, 0.55, 0.06), M('#f2f2f2', 0.6), x, 1.95, 0.56)
  }
  if (c.lanyard) part(spine1, new BoxGeometry(0.4, 0.5, 0.05), M(c.lanyard, 0.5), 0, 1.3, 0.56)
  if (c.vest) {
    part(spine1, rbox(2.5, 1.9, 1.14, 0.1), M(c.vest, 0.6), 0, 1.25, 0)
    if (c.vest === '#ff7a1a') for (const y of [0.85, 1.45]) part(spine1, new BoxGeometry(2.52, 0.12, 1.16), M('#e8f0f0', 0.3, 0.4), 0, y, 0)
  }
  if (c.coat) {
    part(spine1, rbox(2.55, 2.5, 1.16, 0.1), M(c.coat, 0.8), 0, 1.2, 0)
    part(spine1, new BoxGeometry(0.6, 2.2, 0.06), shirt, 0, 1.3, 0.6) // open front
    part(rig, rbox(2.55, 1.6, 1.16, 0.08), M(c.coat, 0.8), 0, 1.75, 0) // coat tails
  }
  // Arms: sleeve + hand.
  // The rig's shoulders sit wide (+-2): arm meshes are pulled in to meet the torso.
  for (const arm of [armR, armL]) {
    const ix = arm === armR ? IN : -IN
    part(arm, rbox(0.95, 2.0, 0.95, 0.1), sleeve, ix, -1.0, -0.4)
    part(arm, rbox(0.78, 0.5, 0.78, 0.12), M(c.skin, 0.6), ix, -2.2, -0.4)
  }
  // Legs: trousers + shoes.
  for (const leg of [legR, legL]) {
    part(leg, rbox(1.15, 2.1, 1.0, 0.08), M(c.pants), 0, -1.05, 0)
    part(leg, rbox(1.18, 0.38, 1.25, 0.1), M('#141418', 0.5), 0, -2.2, 0.12)
  }
  // Head: rounded block, face decal, hair.
  const skin = M(c.skin, 0.6)
  part(neck, rbox(1.45, 1.45, 1.35, 0.32, 3), skin, 0, 0.8, 0)
  const f = new Mesh(new PlaneGeometry(1.2, 1.2), new MeshStandardMaterial({ map: face(look.face), transparent: true, roughness: 0.6 }))
  f.position.set(0, 0.78, 0.69)
  neck.add(f)
  const hair = M(c.hair, 0.9)
  const style = look.hairStyle ?? 'short'
  if (style !== 'bald') {
    part(neck, rbox(1.55, 0.45, 1.45, 0.18), hair, 0, 1.47, -0.03)
    part(neck, rbox(1.55, 0.9, 0.4, 0.15), hair, 0, 1.0, -0.56)
  }
  if (style === 'long') {
    part(neck, rbox(1.6, 1.7, 0.45, 0.18), hair, 0, 0.55, -0.6)
    for (const x of [-0.74, 0.74]) part(neck, rbox(0.22, 1.2, 1.1, 0.08), hair, x, 0.75, -0.1)
  } else if (style === 'pigtails') {
    for (const x of [-0.95, 0.95]) {
      part(neck, new SphereGeometry(0.22, 10, 8), M('#d23c6a', 0.5), x * 0.9, 1.25, -0.35)
      const tail = part(neck, rbox(0.5, 1.3, 0.5, 0.22), hair, x, 0.55, -0.35)
      tail.rotation.z = x * 0.18
    }
    part(neck, rbox(1.5, 0.3, 0.3, 0.12), hair, 0, 1.4, 0.6) // fringe
  } else if (style === 'bun') {
    part(neck, new SphereGeometry(0.42, 14, 10), hair, 0, 1.75, -0.45)
  } else if (style === 'curly') {
    for (const [x, z] of [[-0.5, 0.3], [0, 0.35], [0.5, 0.3], [-0.55, -0.3], [0, -0.35], [0.55, -0.3]]) part(neck, new SphereGeometry(0.42, 10, 8), hair, x, 1.6, z)
  } else if (style === 'cap') {
    part(neck, new CylinderGeometry(0.8, 0.8, 0.4, 20), M(c.cap ?? '#c0392b', 0.7), 0, 1.68, 0)
    part(neck, new BoxGeometry(1.2, 0.08, 0.7), M(c.cap ?? '#c0392b', 0.7), 0, 1.5, 0.62)
  }
  if (c.glasses) {
    part(neck, new BoxGeometry(0.2, 0.05, 0.05), M('#1a1a1a', 0.3, 0.5), 0, 0.88, 0.73)
    for (const x of [-0.31, 0.31]) part(neck, new TorusGeometry(0.17, 0.035, 6, 18), M('#1a1a1a', 0.3, 0.5), x, 0.86, 0.73)
  }

  // Headwear / face gear.
  switch (gear) {
    case undefined: // rookie: police cap
      part(neck, new CylinderGeometry(0.82, 0.78, 0.45, 20), M('#1c2a52'), 0, 1.75, 0)
      part(neck, new BoxGeometry(1.2, 0.08, 0.6), M('#101522', 0.4), 0, 1.55, 0.6)
      part(neck, new BoxGeometry(0.28, 0.22, 0.05), M('#e2c35c', 0.3, 0.8), 0, 1.78, 0.81)
      break
    case 'headset': {
      const band = new Mesh(new TorusGeometry(0.82, 0.08, 6, 20, Math.PI), M('#222', 0.4, 0.4))
      band.position.set(0, 0.85, 0)
      band.rotation.y = Math.PI / 2
      neck.add(band)
      for (const sx of [-0.78, 0.78]) part(neck, new CylinderGeometry(0.3, 0.3, 0.22, 14), M('#ff8a1e', 0.5), sx, 0.82, 0).rotation.z = Math.PI / 2
      part(neck, new BoxGeometry(0.06, 0.06, 0.7), M('#222'), -0.72, 0.5, 0.4)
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
    hand(rbox(0.75, 1.0, 0.08, 0.04), M('#6b4a2a', 0.8), 0, -2.4, 0.2) // clipboard
    hand(new BoxGeometry(0.6, 0.75, 0.02), M('#f2f2f2'), 0, -2.38, 0.25)
  } else if (gear === 'dog') {
    hand(new CylinderGeometry(0.03, 0.03, 1.6), M('#b11d2b'), 0, -2.9, 0.4).rotation.x = 0.6
  } else if (gear === undefined) {
    hand(new CylinderGeometry(0.12, 0.12, 0.8, 10), M('#222', 0.4, 0.6), 0, -2.6, -0.1).rotation.x = Math.PI / 2
    hand(new CylinderGeometry(0.1, 0.1, 0.04, 10), neon('#fff6cc', 3), 0, -2.6, 0.32).rotation.x = Math.PI / 2
  }

  mergePerBone(root)
  root.userData.faceMesh = f
  root.userData.head = neck
  root.animations = []
  root.nodes = {}
  root.traverse((o) => {
    if (o.name) root.nodes[o.name] = o
  })
  root.scale.setScalar(PLAYER_DIMS.height / RIG_HEIGHT)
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
void Matrix4
