// The burning emergency landing (docs/SYSTEM-DESIGN.md §6): a Major Incident.
//   approach - the tannoy, a jet far too low, straight over the roof, and down across the road
//   flood    - the survivors come through your desk: no papers, only a seat number. Send the
//              real ones to the medic; stop what came off the plane with them
//   fires    - burning debris drops through the hall ceiling: the extinguisher (slot 4)
// The module owns everything the incident adds to the building: the aircraft and its wreck,
// the fire on the street, the ambulance, the triage corner and its medic, the survivors' soot
// and bandages, the hall fires, the sprinklers and the extinguisher on the booth wall.
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  SRGBColorSpace,
  SphereGeometry,
  Vector3,
} from 'three'
import { SHIFT } from '../config.js'
import { sfx } from '../audio.js'
import { neon } from '../propkit.js'
import { buildExtinguisher } from './gear.js'
import { makePassenger, removePassenger, sitDown, spawnPassenger, standUp, updatePassenger, walkTo } from './passengers.js'

const C = SHIFT.landing
const R = SHIFT.room
const HALL = SHIFT.hall
const rnd = (a, b) => a + Math.random() * (b - a)
const one = (a) => a[Math.floor(Math.random() * a.length)]
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const smooth = (v) => v * v * (3 - 2 * v)
const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })
const hitMat = new MeshBasicMaterial({ visible: false })
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Room-local places.
const DOOR = { x: 0, z: -23.5 }
const ROOF = [0, 12.5, -4] // where the aircraft clears the building
const FROM = [-10, 46, 300] // where it is first seen (behind the terminal, over the apron)
const WRECK = [5, 0, -50.5] // where it stops, across the road (the skyline card is at z -58)
const DEBRIS = [3.6, 0, -26.6] // the engine that lands outside the doors
const AMBULANCE = [-7.5, 0, -32]
const TRIAGE = { x: 7.0, z: -17.6 }
const SEATS = [
  { x: 7.55, z: -18.9, yaw: -Math.PI / 2 },
  { x: 7.55, z: -18.1, yaw: -Math.PI / 2 },
  { x: 7.55, z: -16.8, yaw: -Math.PI / 2 },
  { x: 7.55, z: -16.0, yaw: -Math.PI / 2 },
]
const FIRES = [[-5.6, -16.8], [5.0, -12.4]]
// The extinguisher hangs on the booth's back wall, left of the staff door.
const EXT = { x: -2.5, y: 1.0, z: R.maxZ - 0.012 }

const REAL_LINES = [
  (s) => `Seat ${s}. I was in ${s}. The wing just... it was all fire.`,
  (s) => `${s}. Please. I climbed over the seats, I cannot breathe.`,
  (s) => `I had ${s}. By the window. Is everybody out?`,
  (s) => `${s}... seat ${s}. Somebody pulled me down the slide.`,
  (s) => `Row ${s.slice(0, -1)}, seat ${s.slice(-1)}. My hands, look at my hands.`,
]
const CALM_LINES = [
  (s) => `Seat ${s}. I am quite all right. May I go through?`,
  (s) => `${s}. Do not trouble the medic on my account.`,
  (s) => `I was in ${s}. A little warm, that is all.`,
]

function signTexture(lines, bg, fg, w = 256, h = 128) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  g.fillStyle = bg
  g.fillRect(0, 0, w, h)
  g.fillStyle = fg
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  lines.forEach(([text, size], i) => {
    g.font = `700 ${size}px Fredoka, sans-serif`
    g.fillText(text, w / 2, (h * (i + 1)) / (lines.length + 1))
  })
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}
function crossTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#d3222a'
  g.fillRect(48, 16, 32, 96)
  g.fillRect(16, 48, 96, 32)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// ctx: { scene, root, O, hud, player, camera, emit(opts), burst, sparks, addStress(v), pay(n, why),
//        dip(strong), shiftNo(), st(), nodes(), queue(list), letThrough(data), scare(data),
//        say(node, text, hold), openEntrance(), nozzle(out), firstPerson(), give(), addBadge(id) }
export function createLanding(ctx) {
  const { scene, root, O, hud, player, camera } = ctx
  const group = new Group()
  group.name = 'landing'
  group.userData.dynamic = true
  root.add(group)
  const W = (x, y, z, out = new Vector3()) => out.set(O.x + x, O.y + y, O.z + z)
  const add = (geo, m, x, y, z, parent = group, rot = null) => {
    const o = new Mesh(geo, m)
    o.position.set(x, y, z)
    if (rot) o.rotation.set(rot[0], rot[1], rot[2])
    o.castShadow = true
    parent.add(o)
    return o
  }

  // --- Particles ---
  const fire = ctx.emit({ count: 420, continuous: false, texture: 'dot', life: [0.35, 0.9], size: [0.18, 0.46], color: '#ffa63a', alpha: 0.95, gravity: 2.6, drag: 0.9, fadeIn: 0.03, fadeOut: 0.6, twinkle: 3 })
  const bigFire = ctx.emit({ count: 260, continuous: false, texture: 'dot', life: [0.6, 1.5], size: [1.2, 3.2], color: '#ff8a26', alpha: 0.9, gravity: 4.5, drag: 0.5, fadeIn: 0.05, fadeOut: 0.6, twinkle: 2 })
  const smoke = ctx.emit({ count: 320, continuous: false, texture: 'dot', additive: false, life: [1.8, 3.8], size: [0.3, 0.8], color: '#15110f', alpha: 0.5, gravity: 1.0, drag: 0.7, fadeIn: 0.2, fadeOut: 0.6, sizeOverLife: (u) => 0.6 + u * 2.4, step: (p, dt, t) => {
    p.vx += Math.sin(t * 0.9 + p.seed) * 0.25 * dt
  } })
  const bigSmoke = ctx.emit({ count: 260, continuous: false, texture: 'dot', additive: false, life: [3.5, 7], size: [2.5, 6], color: '#0d0b0a', alpha: 0.6, gravity: 2.4, drag: 0.25, fadeIn: 0.3, fadeOut: 0.6, sizeOverLife: (u) => 0.6 + u * 2.6, step: (p, dt) => {
    p.vx += 0.5 * dt // the night wind takes the column
  } })
  const embers = ctx.emit({ count: 160, continuous: false, texture: 'spark', life: [1.2, 2.6], size: [0.03, 0.08], color: '#ff6a1a', alpha: 1, gravity: 0.7, drag: 0.5, fadeIn: 0.05, fadeOut: 0.5, twinkle: 4 })
  const powder = ctx.emit({ count: 220, continuous: false, texture: 'dot', additive: false, life: [0.5, 1.0], size: [0.1, 0.24], color: '#f2f4f6', alpha: 0.6, gravity: -0.4, drag: 2.6, fadeIn: 0.03, fadeOut: 0.6, sizeOverLife: (u) => 0.5 + u * 3 })
  const steam = ctx.emit({ count: 120, continuous: false, texture: 'dot', additive: false, life: [1.0, 2.2], size: [0.2, 0.5], color: '#e9eef2', alpha: 0.5, gravity: 1.4, drag: 1.4, fadeIn: 0.1, fadeOut: 0.7, sizeOverLife: (u) => 0.6 + u * 2.2 })
  const rain = ctx.emit({ count: 320, continuous: false, texture: 'dot', life: [0.5, 0.8], size: [0.02, 0.05], color: '#cfe6ff', alpha: 0.7, gravity: -9, drag: 0, fadeIn: 0.02, fadeOut: 0.2 })
  const dust = ctx.emit({ count: 120, continuous: false, texture: 'dot', additive: false, life: [1.4, 2.8], size: [0.03, 0.08], color: '#cfc8ba', alpha: 0.5, gravity: -0.5, drag: 0.8, fadeIn: 0.05, fadeOut: 0.6 })
  const at = (e, n, x, y, z, spread = 0.3, vy = 1, vxz = 0.4) => e.burst(n, (p) => {
    p.x = O.x + x + (Math.random() - 0.5) * spread
    p.y = y + Math.random() * spread * 0.4
    p.z = O.z + z + (Math.random() - 0.5) * spread
    p.vx = (Math.random() - 0.5) * vxz
    p.vy = vy * (0.5 + Math.random())
    p.vz = (Math.random() - 0.5) * vxz
  })

  // --- Flame meshes: a cluster of additive cones that lick and lean (shared by every fire) ---
  const flameOut = new MeshBasicMaterial({ color: new Color('#ff5a0c').multiplyScalar(1.0), transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const flameIn = new MeshBasicMaterial({ color: new Color('#ffb030').multiplyScalar(1.0), transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const flameGeo = new ConeGeometry(0.5, 1, 7, 1, true)
  flameGeo.translate(0, 0.5, 0)
  function flames(parent, n, spread, size) {
    const list = []
    for (let i = 0; i < n; i++) {
      const outer = new Mesh(flameGeo, flameOut)
      const a = (i / n) * Math.PI * 2
      const r = i === 0 ? 0 : spread * (0.5 + Math.random() * 0.5)
      outer.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
      outer.renderOrder = 5
      const inner = new Mesh(flameGeo, flameIn)
      inner.scale.set(0.5, 0.6, 0.5)
      inner.renderOrder = 5
      outer.add(inner)
      parent.add(outer)
      list.push({ m: outer, s: size * (0.7 + Math.random() * 0.6), ph: Math.random() * 6, sp: 7 + Math.random() * 6 })
    }
    return list
  }
  function lick(list, t, k) {
    for (const f of list) {
      const h = f.s * k * (0.75 + Math.sin(t * f.sp + f.ph) * 0.18 + Math.sin(t * f.sp * 2.3 + f.ph) * 0.1)
      f.m.scale.set(f.s * k * 0.6, Math.max(0.001, h), f.s * k * 0.6)
      f.m.rotation.z = Math.sin(t * 3.1 + f.ph) * 0.12
      f.m.rotation.x = Math.cos(t * 2.7 + f.ph) * 0.1
      f.m.visible = k > 0.02
    }
  }

  // --- The aircraft ---
  const plane = new Group()
  plane.visible = false
  group.add(plane)
  {
    const body = mat('#c9ced8', 0.5, 0.4)
    const blue = mat('#1b3db0', 0.5)
    const dark = mat('#20242c', 0.6)
    const fus = add(new CylinderGeometry(1.7, 1.7, 26, 16), body, 0, 0, 0, plane, [Math.PI / 2, 0, 0])
    fus.castShadow = false
    add(new SphereGeometry(1.7, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, 0, 13, plane, [Math.PI / 2, 0, 0])
    add(new ConeGeometry(1.7, 5.5, 16), body, 0, 0.45, -15.6, plane, [-Math.PI / 2, 0, 0])
    add(new BoxGeometry(0.06, 0.5, 20), blue, 1.72, 0.2, 0, plane) // cheat line
    add(new BoxGeometry(0.06, 0.5, 20), blue, -1.72, 0.2, 0, plane)
    for (let i = -8; i <= 8; i++) for (const x of [-1.71, 1.71]) add(new BoxGeometry(0.05, 0.36, 0.5), neon('#ffe9b0', 1.4), x, 0.7, i * 1.25, plane).castShadow = false // cabin windows
    add(new BoxGeometry(1.5, 0.5, 0.06), dark, 0, 0.75, 14.2, plane, [-0.5, 0, 0]) // windscreen
    for (const s of [-1, 1]) {
      const wing = add(new BoxGeometry(14, 0.3, 4.2), body, s * 8.2, -0.7, 0.5, plane, [0, s * 0.32, s * 0.06])
      wing.castShadow = false
      add(new BoxGeometry(5, 0.22, 2.2), body, s * 3.4, 0.6, -15, plane, [0, s * 0.3, 0])
      add(new CylinderGeometry(0.95, 0.85, 3.6, 14), body, s * 5.6, -1.7, 2.6, plane, [Math.PI / 2, 0, 0])
      add(new CylinderGeometry(0.8, 0.8, 0.3, 14), dark, s * 5.6, -1.7, 4.45, plane, [Math.PI / 2, 0, 0])
      add(new SphereGeometry(0.35, 8, 6), neon(s < 0 ? '#ff2a2a' : '#2aff6a', 5), s * 15, -0.4, 0, plane).castShadow = false
    }
    add(new BoxGeometry(0.3, 6.2, 3.6), blue, 0, 3.9, -15.2, plane, [0.25, 0, 0])
    add(new SphereGeometry(0.5, 8, 6), neon('#ffffff', 9), 0, -1.4, 12, plane).castShadow = false // landing light
  }
  const planeFlames = flames(plane, 7, 1.6, 5)
  for (const f of planeFlames) {
    f.m.position.x -= 5.6
    f.m.position.y -= 1.2
    f.m.position.z += 1.5
    f.m.rotation.x = -1.3 // streaming back along the wing
  }
  const planeLight = new PointLight('#ff8a30', 0, 60, 1.2)
  scene.add(planeLight)

  // --- The wreck across the road ---
  const wreck = new Group()
  wreck.position.set(WRECK[0], 0, WRECK[2])
  wreck.visible = false
  group.add(wreck)
  {
    const char = mat('#17181c', 0.9)
    const scorch = mat('#5d626c', 0.7, 0.3)
    add(new CylinderGeometry(1.7, 1.7, 11, 14, 1, true), scorch, -3, 1.3, 0.5, wreck, [Math.PI / 2, 0.5, 0.18]).material.side = DoubleSide
    add(new CylinderGeometry(1.7, 1.5, 6, 14, 1, true), char, 6, 1.0, -1.5, wreck, [Math.PI / 2, -0.7, -0.3])
    add(new BoxGeometry(0.3, 6.2, 3.6), mat('#16286b', 0.7), 8.5, 3.2, -2.2, wreck, [0.3, 0.6, 0.5]) // the fin, still standing
    add(new BoxGeometry(11, 0.3, 4), scorch, -6, 0.9, 3.5, wreck, [0.1, 0.3, 0.42]) // a wing, tip in the air
    add(new CylinderGeometry(0.95, 0.85, 3.4, 12), char, 1.5, 0.9, 4.5, wreck, [Math.PI / 2, 0.9, 0])
    for (let i = 0; i < 9; i++) add(new BoxGeometry(rnd(0.5, 1.6), rnd(0.2, 0.7), rnd(0.5, 1.8)), i % 2 ? char : scorch, rnd(-12, 12), 0.2, rnd(-2, 6), wreck, [rnd(0, 0.6), rnd(0, 3), rnd(0, 0.6)])
    add(new CircleGeometry(15, 24), new MeshBasicMaterial({ color: '#040303', transparent: true, opacity: 0.8, depthWrite: false }), 0, 0.02, 1, wreck, [-Math.PI / 2, 0, 0]).castShadow = false
  }
  const wreckFlames = [...flames(wreck, 9, 7, 6.5), ...flames(wreck, 5, 3, 4)]
  const wreckLight = new PointLight('#ff7a22', 0, 70, 1.1)
  scene.add(wreckLight)
  // A glow on the low cloud behind it.
  const skyGlow = add(new PlaneGeometry(90, 40), new MeshBasicMaterial({ color: '#ff5a14', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, map: (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    const gr = g.createRadialGradient(64, 96, 4, 64, 96, 64)
    gr.addColorStop(0, 'rgba(255,255,255,1)')
    gr.addColorStop(0.4, 'rgba(255,255,255,0.35)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr
    g.fillRect(0, 0, 128, 128)
    return new CanvasTexture(c)
  })() }), WRECK[0], 14, WRECK[2] - 5)
  skyGlow.castShadow = false

  // --- The engine that lands outside the doors ---
  const debris = new Group()
  debris.visible = false
  group.add(debris)
  {
    const char = mat('#1a1b20', 0.85, 0.3)
    add(new CylinderGeometry(0.85, 0.75, 2.6, 14, 1, true), char, 0, 0.7, 0, debris, [Math.PI / 2 - 0.25, 0.5, 0.3]).material.side = DoubleSide
    add(new CylinderGeometry(0.7, 0.7, 0.2, 12), mat('#3a3d45', 0.5, 0.7), 0.5, 0.95, 0.9, debris, [Math.PI / 2 - 0.25, 0.5, 0.3])
    for (let i = 0; i < 6; i++) add(new BoxGeometry(rnd(0.2, 0.6), rnd(0.05, 0.2), rnd(0.2, 0.7)), char, rnd(-1.6, 1.6), 0.08, rnd(-1.4, 1.4), debris, [rnd(0, 0.5), rnd(0, 3), 0])
    add(new CircleGeometry(2.6, 20), new MeshBasicMaterial({ color: '#050404', transparent: true, opacity: 0.75, depthWrite: false }), 0, 0.015, 0, debris, [-Math.PI / 2, 0, 0]).castShadow = false
  }
  const debrisFlames = flames(debris, 6, 0.8, 1.8)
  const debrisLight = new PointLight('#ff8a30', 0, 18, 1.3)
  scene.add(debrisLight)

  // --- The ambulance on the road ---
  const amb = new Group()
  amb.position.set(AMBULANCE[0] - 40, 0, AMBULANCE[2])
  amb.rotation.y = Math.PI / 2
  amb.visible = false
  group.add(amb)
  const beaconR = neon('#ff2a2a', 4)
  const beaconB = neon('#2a6aff', 4)
  beaconR.userData.unique = beaconB.userData.unique = true
  {
    const white = mat('#eef1f5', 0.5)
    const red = mat('#d3222a', 0.5)
    const glass = mat('#0d1622', 0.2, 0.6)
    add(new BoxGeometry(2.2, 2.3, 3.8), white, 0, 1.75, -1.0, amb)
    add(new BoxGeometry(2.1, 1.5, 1.7), white, 0, 1.35, 1.7, amb)
    add(new BoxGeometry(2.0, 0.7, 0.06), glass, 0, 1.75, 2.56, amb)
    add(new BoxGeometry(2.24, 0.3, 3.82), red, 0, 1.3, -1.0, amb)
    add(new BoxGeometry(0.7, 0.7, 0.03), new MeshBasicMaterial({ map: crossTexture() }), 0, 2.2, -2.92, amb).castShadow = false
    for (const [x, z] of [[-1.05, 1.6], [1.05, 1.6], [-1.05, -1.9], [1.05, -1.9]]) add(new CylinderGeometry(0.42, 0.42, 0.3, 14), mat('#0d0e12', 0.9), x, 0.42, z, amb, [0, 0, Math.PI / 2])
    add(new BoxGeometry(0.5, 0.16, 0.3), beaconR, -0.55, 3.0, 0.4, amb).castShadow = false
    add(new BoxGeometry(0.5, 0.16, 0.3), beaconB, 0.55, 3.0, 0.4, amb).castShadow = false
  }
  const beaconLight = new PointLight('#ff2a2a', 0, 22, 1.4)
  scene.add(beaconLight)

  // --- The triage corner of the hall ---
  const triage = new Group()
  triage.visible = false
  group.add(triage)
  {
    const frame = mat('#aeb4bf', 0.4, 0.8)
    const canvas = mat('#2f5d8a', 0.8)
    const foil = mat('#e8d27a', 0.25, 0.9)
    for (const z of [-18.5, -16.4]) {
      add(new BoxGeometry(0.78, 0.06, 1.9), canvas, 8.05, 0.46, z, triage)
      for (const [dx, dz] of [[-0.36, -0.9], [0.36, -0.9], [-0.36, 0.9], [0.36, 0.9]]) add(new CylinderGeometry(0.02, 0.02, 0.46, 8), frame, 8.05 + dx, 0.23, z + dz, triage)
      add(new BoxGeometry(0.6, 0.1, 0.4), mat('#e9edf2', 0.8), 8.1, 0.54, z - 0.7, triage) // pillow
    }
    add(new BoxGeometry(0.7, 0.05, 0.9), foil, 8.1, 0.52, -16.1, triage, [0.05, 0.2, 0.04]) // a foil blanket
    // First-aid case, open on the floor.
    add(new BoxGeometry(0.5, 0.16, 0.36), mat('#c2202a', 0.5), 6.5, 0.08, -19.4, triage, [0, 0.4, 0])
    add(new BoxGeometry(0.5, 0.36, 0.04), mat('#c2202a', 0.5), 6.42, 0.3, -19.58, triage, [-0.3, 0.4, 0])
    add(new BoxGeometry(0.2, 0.2, 0.01), new MeshBasicMaterial({ map: crossTexture() }), 6.41, 0.31, -19.55, triage, [-0.3, 0.4, 0]).castShadow = false
    for (let i = 0; i < 4; i++) add(new BoxGeometry(0.09, 0.05, 0.06), mat(i % 2 ? '#f4f4f4' : '#7fc8e8', 0.6), 6.36 + i * 0.1, 0.18, -19.36, triage)
    // Oxygen cylinder and an IV stand.
    add(new CylinderGeometry(0.09, 0.09, 0.7, 14), mat('#2f9a56', 0.4, 0.3), 7.0, 0.35, -19.7, triage)
    add(new CylinderGeometry(0.03, 0.05, 0.1, 10), frame, 7.0, 0.75, -19.7, triage)
    add(new CylinderGeometry(0.015, 0.015, 1.9, 8), frame, 8.55, 0.95, -17.45, triage)
    add(new BoxGeometry(0.36, 0.02, 0.02), frame, 8.55, 1.88, -17.45, triage)
    add(new BoxGeometry(0.12, 0.2, 0.05), new MeshStandardMaterial({ color: '#dff3ff', roughness: 0.2, transparent: true, opacity: 0.75 }), 8.42, 1.72, -17.45, triage)
    // A pop-up TRIAGE banner and a work lamp on a stand.
    add(new BoxGeometry(0.9, 1.9, 0.03), new MeshBasicMaterial({ map: signTexture([['✚', 70], ['TRIAGE', 44], ['walking wounded', 22]], '#c2202a', '#ffffff', 256, 512) }), 5.6, 1.0, -19.85, triage, [0, 0.25, 0]).castShadow = false
    add(new BoxGeometry(1.0, 0.05, 0.3), frame, 5.6, 0.03, -19.85, triage, [0, 0.25, 0])
    add(new CylinderGeometry(0.02, 0.02, 1.7, 8), frame, 6.0, 0.85, -15.2, triage)
    add(new BoxGeometry(0.34, 0.22, 0.08), mat('#f2b21a', 0.5), 6.0, 1.75, -15.2, triage, [0.3, -0.9, 0])
    add(new BoxGeometry(0.3, 0.18, 0.02), neon('#fff6da', 3), 6.03, 1.74, -15.24, triage, [0.3, -0.9, 0]).castShadow = false
  }
  const triageLight = new PointLight('#fff1d0', 0, 8, 1.5)
  scene.add(triageLight)
  W(6.6, 2.2, -16.4, triageLight.position)

  // --- The extinguisher on the booth wall ---
  const extMount = new Group()
  extMount.position.set(EXT.x, EXT.y, EXT.z)
  extMount.rotation.y = Math.PI
  group.add(extMount)
  add(new BoxGeometry(0.3, 0.5, 0.02), mat('#8f1a20', 0.6), 0, 0.02, 0.01, extMount)
  add(new BoxGeometry(0.2, 0.03, 0.09), mat('#c9ced8', 0.3, 0.9), 0, 0.13, 0.05, extMount)
  add(new BoxGeometry(0.34, 0.2, 0.012), new MeshBasicMaterial({ map: signTexture([['FIRE', 50], ['EXTINGUISHER', 26]], '#c2202a', '#ffffff') }), 0, 0.62, 0.008, extMount).castShadow = false
  const extHung = buildExtinguisher()
  extHung.scale.setScalar(1.45)
  extHung.rotation.y = Math.PI / 2
  extHung.position.set(0, -0.02, 0.11)
  extMount.add(extHung)
  const extHit = new Mesh(new BoxGeometry(0.6, 1.1, 0.5), hitMat)
  extHit.position.set(EXT.x, EXT.y + 0.15, EXT.z - 0.25)
  group.add(extHit)
  const extAnchor = W(EXT.x, EXT.y + 0.75, EXT.z - 0.25)

  // --- Hall fires: fallen ceiling debris that burns until it is put out ---
  const fires = FIRES.map(([x, z]) => {
    const g = new Group()
    g.position.set(x, 0, z)
    g.visible = false
    group.add(g)
    const char = mat('#1b1a19', 0.95)
    const tile = mat('#8f8a80', 0.9)
    for (let i = 0; i < 5; i++) add(new BoxGeometry(rnd(0.3, 0.6), 0.04, rnd(0.3, 0.6)), i % 2 ? char : tile, rnd(-0.5, 0.5), 0.03 + i * 0.03, rnd(-0.5, 0.5), g, [rnd(-0.3, 0.3), rnd(0, 3), rnd(-0.3, 0.3)])
    add(new BoxGeometry(1.2, 0.07, 0.16), mat('#c9ced8', 0.4, 0.7), 0.1, 0.2, 0, g, [0.1, 0.7, 0.35]) // a light fitting
    add(new CylinderGeometry(0.03, 0.03, 0.9, 6), char, -0.2, 0.22, 0.2, g, [1.3, 0.4, 0])
    const scorch = add(new CircleGeometry(1.3, 20), new MeshBasicMaterial({ color: '#050404', transparent: true, opacity: 0, depthWrite: false }), 0, 0.012, 0, g, [-Math.PI / 2, 0, 0])
    scorch.castShadow = false
    const foam = add(new CircleGeometry(1.15, 20), new MeshBasicMaterial({ color: '#f2f4f6', transparent: true, opacity: 0, depthWrite: false }), 0, 0.02, 0, g, [-Math.PI / 2, 0, 0])
    foam.castShadow = false
    // The hole it came through.
    const hole = add(new PlaneGeometry(1.3, 1.3), new MeshBasicMaterial({ color: '#020202' }), 0, HALL.height - 0.012, 0, g, [Math.PI / 2, 0, 0])
    hole.castShadow = false
    const fl = flames(g, 6, 0.42, 1.35)
    const light = new PointLight('#ff8a30', 0, 10, 1.4)
    scene.add(light)
    W(x, 1.1, z, light.position)
    return { x, z, g, scorch, foam, fl, light, state: 'idle', heat: 0, age: 0, fall: 0, crackle: 0 }
  })

  // --- State ---
  let phase = 'idle' // idle | approach | flood | done
  let planned = false
  let done = false
  let cleared = false
  let t = 0
  let ft = 0 // time into the flood
  let flight = 731
  let roster = [] // the survivors' data, in the order they come
  let resolved = 0
  let sent = 0 // how many you have passed to the medic (more than the rescue count is its own warning)
  let hideAt = 0
  let expect = 0
  let chips = [] // seats dealt with so far
  let hero = true
  let flew = false
  let crashed = false
  let landed = false
  let jet = 0
  let sirenT = 0
  let sprayT = 0
  let rainT = 0
  let burn = 0 // 0..1: how hard the wreck is burning (it never goes out)
  let ambK = 0
  let medic = null
  let patients = [] // { node, seat, t, state }
  let seatTurn = 0
  let manAcc = 0
  const tmp = new Vector3()
  const fwd = new Vector3()
  const pl = () => ({ x: player.position.x - O.x, z: player.position.z - O.z })
  const volAt = (x, z, range = 30) => {
    const p = pl()
    return clamp01(1 - Math.hypot(x - p.x, z - p.z) / range)
  }

  // --- The survivors ---
  function buildRoster() {
    const n = Math.round(rnd(C.survivors[0], C.survivors[1]))
    const kinds = shuffle(['unburnt', 'seat0', 'double']).slice(0, Math.min(3, C.anomalies(ctx.shiftNo())))
    const seats = new Set()
    const seat = () => {
      for (;;) {
        const s = `${1 + Math.floor(Math.random() * C.rows)}${one(['A', 'B', 'C', 'D', 'E', 'F'])}`
        if (!seats.has(s)) {
          seats.add(s)
          return s
        }
      }
    }
    const make = (kind, s) => {
      const d = makePassenger(Math.floor(Math.random() * 1e6), kind === 'real' ? { shift: 1 } : { cls: kind, shift: 9 })
      d.survivor = { kind, seat: s }
      d.title = 'Survivor'
      d.look.prop = 'none'
      const c = d.look.colors
      c.headphones = c.backpack = c.satchel = c.scarf = null
      c.glasses = false
      if (kind !== 'unburnt') d.look.face = 'worried'
      d.persona = kind === 'unburnt' ? 'calm' : 'nervous'
      d.walk = Math.max(0.95, d.walk ?? 1) * (kind === 'unburnt' ? 1.05 : 0.92) // hurt, but the line has to move
      d.lines = { greet: one(kind === 'unburnt' ? CALM_LINES : REAL_LINES)(s), thanks: kind === 'unburnt' ? 'How kind.' : 'Thank you. Thank you.', hurt: 'No! Please, I was on the plane!' }
      return d
    }
    const list = []
    for (let i = 0; i < n - kinds.length; i++) list.push(make('real', seat()))
    for (const k of kinds) {
      if (k === 'double') {
        // The same seat as someone real who is ahead of it in the line.
        const i = Math.floor(Math.random() * Math.max(1, list.length - 1))
        const src = list.filter((d) => d.survivor.kind === 'real')[0] ?? list[0]
        const orig = list[i]?.survivor.kind === 'real' ? list[i] : src
        const at2 = list.indexOf(orig) + 1 + Math.floor(Math.random() * (list.length - list.indexOf(orig)))
        list.splice(at2, 0, make('double', orig.survivor.seat))
      } else if (k === 'seat0') {
        const bad = one([`0${one(['A', 'C', 'F'])}`, `${C.rows + 3 + Math.floor(Math.random() * 12)}${one(['A', 'B', 'D'])}`, `${1 + Math.floor(Math.random() * C.rows)}${one(['H', 'K', 'Z'])}`])
        list.splice(1 + Math.floor(Math.random() * list.length), 0, make('seat0', bad))
      } else list.splice(1 + Math.floor(Math.random() * list.length), 0, make('unburnt', seat()))
    }
    expect = n - (kinds.includes('double') ? 1 : 0)
    return list
  }
  // Soot, a bandage and scorched edges on a survivor's figure (not on the unburnt).
  const sootMat = new MeshBasicMaterial({ color: '#0b0908', transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  const sootGeo = new CircleGeometry(0.56, 9)
  const gauze = mat('#f1efe8', 0.9)
  const blood = mat('#7a1418', 0.8)
  function dress(node) {
    node.sv = { cough: rnd(2, 7), wisp: rnd(0, 2) }
    const kind = node.data.survivor.kind
    if (kind === 'unburnt') return
    const n = node.fig.nodes
    const head = node.fig.userData.head
    const patch = (parent, w, h, x, y, z, ry = 0) => {
      if (!parent) return
      // An uneven smear rather than a neat rectangle.
      const m = new Mesh(sootGeo, sootMat)
      m.scale.set(w, h, 1)
      m.position.set(x, y, z)
      m.rotation.y = ry
      m.rotation.z = rnd(-0.5, 0.5)
      m.renderOrder = 3
      parent.add(m)
    }
    // Chest, back and sleeves.
    for (let i = 0; i < 3; i++) patch(n.Spine1, rnd(0.7, 1.3), rnd(0.6, 1.1), rnd(-0.7, 0.7), rnd(0.5, 2.0), 0.6)
    for (let i = 0; i < 2; i++) patch(n.Spine1, rnd(0.8, 1.4), rnd(0.7, 1.2), rnd(-0.6, 0.6), rnd(0.5, 2.0), -0.6, Math.PI)
    for (const arm of [n.ArmR1, n.ArmL1]) patch(arm, 0.5, rnd(0.7, 1.2), 0, rnd(-1.6, -0.6), 0.3)
    for (const leg of [n.LegR1, n.LegL1]) patch(leg, 0.5, rnd(0.6, 1.1), 0, rnd(-1.8, -0.6), 0.3)
    // A smudged face.
    patch(head, 0.5, 0.36, rnd(-0.35, 0.35), rnd(0.35, 0.6), 0.765)
    patch(head, 0.36, 0.3, rnd(-0.4, 0.4), rnd(1.0, 1.25), 0.765)
    // Half of them have been bandaged already.
    if (head && Math.random() < 0.55) {
      const band = new Mesh(new BoxGeometry(1.58, 0.3, 1.58), gauze)
      band.position.set(0, 1.28, 0)
      band.rotation.z = rnd(-0.12, 0.12)
      head.add(band)
      const spot = new Mesh(new BoxGeometry(0.3, 0.2, 0.02), blood)
      spot.position.set(rnd(-0.4, 0.4), 1.28, 0.8)
      head.add(spot)
    }
  }

  // --- The medic ---
  function spawnMedic() {
    const d = makePassenger(4242 + Math.floor(Math.random() * 99), { shift: 1 })
    d.title = 'Medic'
    d.look.civilian = true
    d.look.prop = 'none'
    d.look.body = 'avg'
    Object.assign(d.look.colors, { top: 'jacket', jacket: '#c8242b', shirt: '#f4f4f4', pants: '#1f3d2c', bottom: 'cargo', shoes: '#101114', coat: null, headphones: null, backpack: null, scarf: null })
    d.persona = 'calm'
    const node = spawnPassenger(group, d, DOOR)
    node.walkMul = 1.5
    node.isStaff = true
    // A white cross on the chest and the back, reflective bands on the sleeves.
    const n = node.fig.nodes
    const cross = new MeshBasicMaterial({ map: crossTexture() })
    for (const z of [0.61, -0.61]) {
      const m = new Mesh(new PlaneGeometry(0.9, 0.9), cross)
      m.position.set(z > 0 ? -0.6 : 0, z > 0 ? 1.9 : 1.5, z)
      if (z < 0) {
        m.rotation.y = Math.PI
        m.scale.setScalar(1.6)
      }
      n.Spine1?.add(m)
    }
    for (const arm of [n.ArmR1, n.ArmL1]) {
      if (!arm) continue
      const band = new Mesh(new BoxGeometry(0.72, 0.16, 0.72), neon('#e9ff7a', 0.9))
      band.position.set(0, -1.2, 0)
      arm.add(band)
    }
    ctx.openEntrance()
    walkTo(node, [{ x: 0, z: -19.5 }, { x: 4.5, z: -17.8 }, { x: TRIAGE.x - 0.6, z: TRIAGE.z }], () => {
      node.faceYaw = Math.PI / 2
    })
    return { node, at: null, talk: 3 }
  }

  // --- Phases ---
  function start() {
    if (phase !== 'idle' || done) return false
    phase = 'approach'
    done = true
    t = 0
    flew = crashed = landed = false
    jet = 2
    hero = true
    resolved = 0
    sent = 0
    chips = []
    flight = 700 + Math.floor(Math.random() * 99)
    sfx.paEmergency()
    ctx.dip(false)
    hud.lockdown({ on: true, title: 'EMERGENCY', text: `Flight GW ${flight} is coming in on fire. Stay at your desk: the survivors come through you.`, time: C.approach })
    return true
  }
  function flood() {
    phase = 'flood'
    ft = 0
    hud.lockdown({ on: false })
    roster = buildRoster()
    ctx.queue(roster)
    triage.visible = true
    amb.visible = true
    ambK = 0
    medic = spawnMedic()
    sirenT = 0.5
    hud.toast(`${expect} survivors on the way. No papers: check each seat against the manifest.`, 'gold')
    setTimeout(() => hud.toast('Send the real ones to the medic at the window. Stop anything else.', ''), 3200)
  }
  function finish(paid) {
    if (phase === 'done' || phase === 'idle') return
    const was = phase
    phase = 'done'
    hud.lockdown({ on: false })
    if (was !== 'flood') return
    if (paid) {
      cleared = true
      ctx.pay(SHIFT.pay.landing, `Flight GW ${flight}: every survivor dealt with`)
      ctx.addStress(SHIFT.stress.landingClear)
      sfx.allClear()
      if (hero) {
        ctx.pay(SHIFT.pay.hero, 'No survivor was hurt on your watch')
        if (ctx.addBadge('hero')) hud.toast('Badge earned: Hero', 'gold')
      }
    }
    hideAt = t + (paid ? 6 : 0)
  }
  function ignite(f) {
    f.state = 'fall'
    f.fall = 0
    f.heat = 0.35
    f.age = 0
    f.g.visible = true
    f.g.position.y = HALL.height - 0.4
    f.foam.material.opacity = 0
    sfx.debrisFall(0.4 + 0.6 * volAt(f.x, f.z))
    at(dust, 30, f.x, HALL.height - 0.3, f.z, 1.2, -1)
  }
  function putOut(f, byYou) {
    f.state = 'out'
    f.heat = 0
    f.light.intensity = 0
    lick(f.fl, 0, 0)
    sfx.fireOut()
    at(steam, 40, f.x, 0.3, f.z, 1.2, 1.4)
    if (byYou) {
      f.foam.material.opacity = 0.5
      ctx.pay(SHIFT.pay.fireOut, 'Fire out!')
    } else ctx.pay(SHIFT.pay.fireLost, 'The sprinklers put it out. The hall is a mess')
  }

  // The extinguisher: one press is one burst.
  function spray() {
    if (sprayT > 0) return
    sprayT = C.spray.burst
    sfx.extinguisher()
    camera.getWorldDirection(fwd)
    camera.getWorldPosition(tmp)
    for (const f of fires) {
      if (f.state !== 'burn') continue
      const dx = O.x + f.x - tmp.x
      const dy = 0.6 - tmp.y
      const dz = O.z + f.z - tmp.z
      const d = Math.hypot(dx, dy, dz)
      if (d > C.spray.range) continue
      const dot = (fwd.x * dx + fwd.y * dy + fwd.z * dz) / (d || 1)
      if (Math.acos(Math.min(1, dot)) > C.spray.cone) continue
      f.heat -= C.spray.knock
      at(steam, 14, f.x, 0.4, f.z, 0.9, 1.2)
      if (f.heat <= 0) putOut(f, true)
    }
  }

  function manifest() {
    const live = fires.filter((f) => f.state === 'burn').length
    const st = ctx.st()
    hud.manifest({
      head: `FLIGHT GW ${flight} · ${sent}/${expect} WITH THE MEDIC`,
      info: `Rows 1-${C.rows}, seats A-F. Rescue count: ${expect}.`,
      rule: 'Not a survivor: clean clothes, a seat that is not on the aircraft, or a seat already used.',
      seats: chips,
      alert: live ? `FIRE IN THE HALL · ${st?.inv.ext ? 'EXTINGUISHER (4)' : 'EXTINGUISHER: BOOTH BACK WALL'}` : '',
    })
  }

  return {
    get active() {
      return phase === 'approach' || phase === 'flood'
    },
    get done() {
      return done
    },
    // The incident was seen through: the shift bonus is doubled.
    get cleared() {
      return cleared
    },
    get spraying() {
      return sprayT > 0
    },
    start,
    spray,
    // Is it time? (index.js asks every frame until it has happened.)
    due(st) {
      return planned && !done && phase === 'idle' && st.total > 0 && st.handled >= Math.ceil(st.total * C.at)
    },
    nodes: () => (medic && medic.node.alive ? [medic.node] : []),
    // The desk settled one of them (index.js resolve / the screening room does the rest).
    onResolved(node, outcome) {
      const sv = node.data.survivor
      if (!sv) return
      resolved++
      const anomaly = !!node.data.anomaly
      chips.push({ s: sv.seat, bad: anomaly && outcome !== 'medic' })
      if (outcome === 'medic') {
        sent++
        sfx.medic()
        if (anomaly) ctx.letThrough(node.data)
        else {
          ctx.pay(SHIFT.pay.medic, 'Survivor sent to the medic')
          ctx.addStress(SHIFT.stress.medic)
        }
        const seat = SEATS[seatTurn++ % SEATS.length]
        const p = { node, seat, t: 0, state: 'walk', anomaly }
        patients.push(p)
        walkTo(node, [{ x: node.x * 0.6, z: -10.6 }, { x: 5.2, z: -15.2 }, { x: seat.x - 0.7, z: seat.z }], () => {
          if (!node.alive) return
          sitDown(node, seat.x, seat.z, seat.yaw)
          p.state = 'sit'
          p.t = 0
          if (medic) medic.at = p
        })
      } else if (outcome === 'wrongTase' || outcome === 'wrongLock') {
        hero = false
        hud.toast('That was a survivor.', 'bad')
      }
      manifest()
      if (phase === 'flood' && resolved >= roster.length) finish(true)
    },
    // A crash out, or the shift ending early: the incident is over without the bonus.
    abort() {
      finish(false)
    },
    targets() {
      const st = ctx.st()
      return st && !st.inv.ext ? [{ id: 'ln:ext', mesh: extHit, anchor: extAnchor, prompt: 'Take Extinguisher' }] : []
    },
    interact(id) {
      if (id !== 'ln:ext') return
      ctx.give()
      sfx.lockerDoor?.(false)
      hud.toast('Extinguisher taken. Slot 4: aim at the base of the fire.', 'gold')
    },
    reset(n = 0) {
      phase = 'idle'
      done = false
      cleared = false
      planned = n > 0 && (n % C.every === 0 || (n >= C.from && Math.random() < C.chance))
      roster = []
      chips = []
      resolved = 0
      sent = 0
      hideAt = 0
      burn = 0
      ambK = 0
      sprayT = rainT = 0
      plane.visible = wreck.visible = debris.visible = amb.visible = triage.visible = false
      amb.position.x = AMBULANCE[0] - 40
      planeLight.intensity = wreckLight.intensity = debrisLight.intensity = beaconLight.intensity = triageLight.intensity = 0
      skyGlow.material.opacity = 0
      for (const f of fires) {
        f.state = 'idle'
        f.heat = 0
        f.g.visible = false
        f.light.intensity = 0
        f.scorch.material.opacity = 0
        f.foam.material.opacity = 0
      }
      if (medic) removePassenger(medic.node)
      medic = null
      for (const p of patients) if (p.node.alive) removePassenger(p.node)
      patients = []
      seatTurn = 0
      hud.manifest(null)
      hud.smoke(0)
    },
    update(dt, time) {
      // The mount: the wall extinguisher is there until you carry it.
      const st = ctx.st()
      extHung.visible = !st?.inv.ext
      sprayT = Math.max(0, sprayT - dt)
      if (sprayT > 0) {
        // Powder out of the horn, along where you are looking.
        camera.getWorldDirection(fwd)
        if (ctx.firstPerson()) ctx.nozzle(tmp)
        else tmp.set(player.position.x, player.position.y + 1.2, player.position.z)
        powder.burst(5, (p) => {
          const s = 7 + Math.random() * 5
          p.x = tmp.x
          p.y = tmp.y
          p.z = tmp.z
          p.vx = fwd.x * s + (Math.random() - 0.5) * 2.4
          p.vy = fwd.y * s + (Math.random() - 0.5) * 2.4
          p.vz = fwd.z * s + (Math.random() - 0.5) * 2.4
        })
      }
      if (phase === 'idle') return
      t += dt

      // --- The approach ---
      if (phase === 'approach') {
        hud.lockdown({ on: true, title: 'EMERGENCY', text: !crashed ? `Flight GW ${flight} is coming in on fire. Stay at your desk: the survivors come through you.` : `Flight GW ${flight} is down across the road. Survivors are being brought to your desk.`, time: Math.max(0, C.approach - t) })
        jet -= dt
        const near = clamp01((t - 2) / (C.crashAt - 2))
        if (!flew && jet <= 0) {
          jet = 1.5
          sfx.jetLow(0.15 + near * 0.85)
        }
        if (t > 3 && !crashed) {
          plane.visible = true
          const down = C.crashAt + 2.4
          let x, y, z
          if (t < C.crashAt) {
            const u = (t - 3) / (C.crashAt - 3)
            x = FROM[0] + (ROOF[0] - FROM[0]) * u
            y = FROM[1] + (ROOF[1] - FROM[1]) * u * u * (3 - 2 * u) * 0.6 + (ROOF[1] - FROM[1]) * u * 0.4
            z = FROM[2] + (ROOF[2] - FROM[2]) * u
          } else {
            const u = clamp01((t - C.crashAt) / (down - C.crashAt))
            x = ROOF[0] + (WRECK[0] - ROOF[0]) * u
            y = ROOF[1] + (1.4 - ROOF[1]) * smooth(clamp01((u - 0.56) / 0.44)) // level until the tail is clear of the hall, then down
            z = ROOF[2] + (WRECK[2] - ROOF[2]) * u
          }
          plane.position.set(x, y, z)
          plane.rotation.set(t < C.crashAt ? 0.06 : 0.1 + 0.4 * smooth(clamp01((t - C.crashAt - 1.2) / 1.0)), Math.PI, Math.sin(t * 2.3) * 0.12 - 0.14)
          lick(planeFlames, t, 1)
          // Fire and smoke streaming off the left engine.
          plane.updateMatrixWorld()
          tmp.set(-5.6, -1.4, 1).applyMatrix4(plane.matrixWorld)
          bigFire.burst(3, (p) => {
            p.x = tmp.x + (Math.random() - 0.5)
            p.y = tmp.y + (Math.random() - 0.5)
            p.z = tmp.z + (Math.random() - 0.5)
            p.vy = 1
            p.vz = 6
          })
          bigSmoke.burst(2, (p) => {
            p.x = tmp.x
            p.y = tmp.y
            p.z = tmp.z + 2
            p.vy = 0.5
            p.vz = 4
          })
          planeLight.position.copy(tmp)
          planeLight.intensity = 60 + Math.sin(t * 23) * 15
          if (!flew && t >= C.crashAt - 0.5) {
            // Over the roof.
            flew = true
            sfx.flyover()
            hud.shake()
            ctx.dip(true)
            ctx.addStress(SHIFT.stress.flyover)
            const p = pl()
            at(dust, 60, p.x, 3.6, p.z, 9, -1)
            at(dust, 40, 0, 4.2, -14, 12, -1)
          }
          if (t >= down) {
            crashed = true
            plane.visible = false
            planeLight.intensity = 0
            wreck.visible = true
            burn = 1.6
            sfx.crashBoom()
            hud.flash('white')
            hud.shake()
            ctx.dip(true)
            bigFire.burst(120, (p) => {
              const a = Math.random() * Math.PI * 2
              const s = Math.random() * 9
              p.x = O.x + WRECK[0] + Math.cos(a) * s
              p.y = 1 + Math.random() * 4
              p.z = O.z + WRECK[2] + Math.sin(a) * s * 0.5
              p.vx = Math.cos(a) * 7
              p.vy = 6 + Math.random() * 12
              p.vz = Math.sin(a) * 4
            })
            hud.toast(`GW ${flight} is down across the road.`, 'bad')
          }
        }
        if (crashed && !landed && t >= C.crashAt + 3.2) {
          // A burning engine comes down outside the doors.
          landed = true
          debris.visible = true
          debris.position.set(DEBRIS[0], 0, DEBRIS[2])
          sfx.debrisFall(0.5 + 0.5 * volAt(DEBRIS[0], DEBRIS[2], 40))
          ctx.burst(ctx.sparks, 40, O.x + DEBRIS[0], 0.6, O.z + DEBRIS[2], 4, 2)
          at(fire, 40, DEBRIS[0], 0.5, DEBRIS[2], 1.6, 3, 3)
        }
        if (t >= C.approach) flood()
      }

      // --- The wreck and the street fire burn for the rest of the night ---
      if (crashed) {
        burn += (1 - burn) * Math.min(1, dt * 0.4)
        lick(wreckFlames, t, burn)
        const fl = 0.8 + Math.sin(t * 13) * 0.12 + Math.sin(t * 31) * 0.08
        W(WRECK[0], 5, WRECK[2] + 4, wreckLight.position)
        wreckLight.intensity = 240 * burn * fl
        skyGlow.material.opacity = 0.5 * burn * (0.85 + Math.sin(t * 2.1) * 0.15)
        if (Math.random() < dt * 30) at(bigFire, 2, WRECK[0] + rnd(-9, 9), 1, WRECK[2] + rnd(-1, 4), 2, 5, 1.5)
        if (Math.random() < dt * 16) at(bigSmoke, 1, WRECK[0] + rnd(-7, 7), 4, WRECK[2] + rnd(-1, 3), 2, 3, 1)
        if (Math.random() < dt * 8) at(embers, 2, WRECK[0] + rnd(-9, 9), 3, WRECK[2] + 2, 3, 3, 3)
      }
      if (landed) {
        lick(debrisFlames, t, 1)
        W(DEBRIS[0], 1.2, DEBRIS[2] + 0.6, debrisLight.position)
        debrisLight.intensity = 14 * (0.8 + Math.sin(t * 17) * 0.14 + Math.sin(t * 41) * 0.08)
        if (Math.random() < dt * 40) at(fire, 1, DEBRIS[0], 0.9, DEBRIS[2], 1.4, 2.4, 0.5)
        if (Math.random() < dt * 9) at(smoke, 1, DEBRIS[0], 1.6, DEBRIS[2], 1, 1.4, 0.4)
        if (Math.random() < dt * 5) at(embers, 1, DEBRIS[0], 1.2, DEBRIS[2], 1, 2, 2.5)
      }
      if (phase === 'approach' || !triage.visible) return

      // --- The flood (and what is left of it afterwards) ---
      ft += dt
      // The ambulance pulls up; its beacons sweep the street and the hall doors.
      ambK = Math.min(1, ambK + dt * 0.22)
      amb.position.x = AMBULANCE[0] - 40 * (1 - smooth(ambK))
      const flash = Math.floor(t * 4) % 2
      beaconR.color.setRGB(1, 0.16, 0.16).multiplyScalar(flash ? 5 : 0.4)
      beaconB.color.setRGB(0.16, 0.4, 1).multiplyScalar(flash ? 0.4 : 5)
      W(amb.position.x, 3.2, AMBULANCE[2], beaconLight.position)
      beaconLight.color.set(flash ? '#ff2a2a' : '#2a6aff')
      beaconLight.intensity = 30
      triageLight.intensity = 5
      sirenT -= dt
      if (sirenT <= 0 && phase === 'flood') {
        sirenT = rnd(14, 24)
        sfx.siren(0.3 + 0.5 * volAt(AMBULANCE[0], AMBULANCE[2], 50))
      }

      // Survivors: dress the new ones; they cough and smoulder.
      for (const n of ctx.nodes()) {
        if (!n.data.survivor || !n.alive) continue
        if (!n.sv) dress(n)
        if (n.data.survivor.kind === 'unburnt' || n.dissolve > 0) continue
        n.sv.cough -= dt
        if (n.sv.cough <= 0) {
          n.sv.cough = rnd(4, 10)
          const v = volAt(n.x, n.z, 16)
          if (v > 0.05) sfx.cough(n.data.voice ?? 1, v * 0.8)
          n.life?.react?.('flinch', 0.5)
        }
        n.sv.wisp -= dt
        if (n.sv.wisp <= 0) {
          n.sv.wisp = rnd(0.5, 1.4)
          at(smoke, 1, n.x, 1.5, n.z, 0.3, 0.5, 0.1)
        }
      }

      // Patients with the medic; then out to the ambulance.
      for (let i = patients.length - 1; i >= 0; i--) {
        const p = patients[i]
        if (!p.node.alive) {
          patients.splice(i, 1)
          continue
        }
        if (p.state !== 'sit') continue
        p.t += dt
        if (p.anomaly && p.t > 5) {
          // It was never going to wait for an ambulance.
          at(smoke, 20, p.node.x, 1, p.node.z, 0.8, 1)
          removePassenger(p.node)
          patients.splice(i, 1)
          hud.toast("The medic's patient is gone.", 'bad')
          if (medic) sfx.gasp(1, 0.8 * volAt(medic.node.x, medic.node.z, 20))
          ctx.scare(p.node.data)
        } else if (p.t > C.medicStay) {
          p.state = 'leave'
          standUp(p.node)
          ctx.openEntrance()
          walkTo(p.node, [{ x: 4.8, z: -18.6 }, { x: 0.6, z: -20.5 }, DOOR], () => removePassenger(p.node))
        }
      }
      if (medic) {
        const m = medic
        if (updatePassenger(m.node, dt, time)) {
          const p = m.at && m.at.state === 'sit' ? m.at : patients.find((q) => q.state === 'sit')
          if (p && !m.node.path.length) {
            const tx = p.seat.x - 0.95
            if (Math.hypot(m.node.x - tx, m.node.z - p.seat.z) > 0.3) walkTo(m.node, [{ x: tx, z: p.seat.z }], () => (m.node.faceYaw = Math.PI / 2))
            m.talk -= dt
            if (m.talk <= 0) {
              m.talk = rnd(5, 9)
              if (volAt(m.node.x, m.node.z, 9) > 0) ctx.say(m.node, one(['Sit. Breathe slowly. In... and out.', 'Look at me. You are out. You are safe.', 'Keep that on the burn. The ambulance is outside.', 'Any pain in the chest? Squeeze my hand.']), 2.4)
            }
          } else if (phase === 'done' && !patients.length && !m.leaving) {
            // Nobody left to treat.
            m.leaving = true
            ctx.openEntrance()
            walkTo(m.node, [{ x: 4.8, z: -18.6 }, { x: 0.6, z: -20.5 }, DOOR], () => removePassenger(m.node))
          }
        } else medic = null
      }

      // Hall fires.
      let heat = 0
      for (let i = 0; i < fires.length; i++) {
        const f = fires[i]
        if (f.state === 'idle' && phase === 'flood' && ft >= C.fires[i]) {
          ignite(f)
          hud.toast('Burning debris has come through the hall ceiling!', 'bad')
        }
        if (f.state === 'fall') {
          f.fall += dt * 2.4
          f.g.position.y = Math.max(0, (HALL.height - 0.4) * (1 - f.fall * f.fall))
          if (f.fall >= 1) {
            f.state = 'burn'
            f.g.position.y = 0
            ctx.burst(ctx.sparks, 36, O.x + f.x, 0.3, O.z + f.z, 3.5, 1.6)
            at(dust, 30, f.x, 0.2, f.z, 1.6, 1)
            hud.shake()
          }
        } else if (f.state === 'burn') {
          f.age += dt
          f.heat = Math.min(1, f.heat + dt * (0.65 / C.grow))
          heat += f.heat
          lick(f.fl, t + i * 3, 0.5 + f.heat * 0.9)
          f.scorch.material.opacity = Math.min(0.8, f.scorch.material.opacity + dt * 0.1)
          f.light.intensity = (9 + f.heat * 16) * (0.8 + Math.sin(t * 19 + i) * 0.14 + Math.sin(t * 43) * 0.07)
          if (Math.random() < dt * (20 + f.heat * 40)) at(fire, 1, f.x, 0.3, f.z, 0.9 + f.heat * 0.5, 2.2, 0.4)
          if (Math.random() < dt * (5 + f.heat * 12)) at(smoke, 1, f.x, 1.2 + f.heat, f.z, 0.7, 1.2, 0.3)
          if (Math.random() < dt * 4) at(embers, 1, f.x, 0.8, f.z, 0.8, 2, 1.6)
          f.crackle -= dt
          if (f.crackle <= 0) {
            f.crackle = 1.3
            const v = volAt(f.x, f.z, 22)
            if (v > 0.03) sfx.fireCrackle(f.heat, v)
          }
          ctx.addStress(SHIFT.stress.fire * f.heat * dt)
          if (f.age > C.burnout) {
            // Nobody came: the sprinklers open.
            rainT = 5
            sfx.sprinkler()
            for (const g of fires) if (g.state === 'burn') putOut(g, false)
          }
        }
      }
      if (rainT > 0) {
        rainT -= dt
        rain.burst(14, (p) => {
          p.x = O.x + rnd(R.minX + 0.5, R.maxX - 0.5)
          p.y = HALL.height - 0.1
          p.z = O.z + rnd(HALL.minZ + 0.5, R.minZ - 0.6)
          p.vy = -4
        })
      }
      // Smoke in the air: thick in the hall, a haze behind the glass.
      const p = pl()
      const inHall = p.z < R.minZ - 0.2 && p.z > HALL.minZ
      hud.smoke(clamp01(heat * (inHall ? 0.42 : 0.16)))

      // The manifest stays up while there is anything left to do (a fire counts).
      manAcc += dt
      if (manAcc > 0.5) {
        manAcc = 0
        if (phase === 'flood' || heat > 0 || t < hideAt) manifest()
        else hud.manifest(null)
      }
    },
    debug: () => ({ phase, planned, done, cleared, t: Math.round(t), ft: Math.round(ft), flight, expect, resolved, hero, roster: roster.map((d) => `${d.survivor.kind}:${d.survivor.seat}`), fires: fires.map((f) => `${f.state}:${Math.round(f.heat * 100) / 100}`), patients: patients.map((q) => q.state), medic: medic && { x: Math.round(medic.node.x * 10) / 10, z: Math.round(medic.node.z * 10) / 10 } }),
  }
}
