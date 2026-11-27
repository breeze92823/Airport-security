// Terminal lockdown: something that was let through is loose in the building, every door
// seals, and for a minute or two the shift is about not being found.
//   - Intruders (the things that got in, hollow-faced now) cross the building room by room
//     toward wherever you are. A shut door holds one for `doorHold` seconds while it
//     hammers on it, then it is forced and jams open for a while.
//   - From the camera desk you watch them on the feeds, shut and open the six doors and
//     ring the PA in a room to draw them there.
//   - The taser stops one for good. A locker in the booth hides you, unless it saw you
//     climb in.
//   - Variant `blackout`: the power is out (no cameras, no door controls, emergency light
//     only) until three breakers around the building are thrown.
// One that reaches you costs a quarter of the fear meter. There is no health bar.
// This module owns the event, the intruders, the doors and the props it adds to the
// building; index.js owns cash and fear, cameras.js draws the door panel.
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
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  Color,
} from 'three'
import { SHIFT } from '../config.js'
import { RAPIER, addFixed, removeFixed } from '../physics.js'
import { neon } from '../propkit.js'
import { sfx } from '../audio.js'
import { SEC } from './security.js'
import { makePassenger, removePassenger, spawnPassenger, updatePassenger, walkTo } from './passengers.js'

const C = SHIFT.lockdown
const R = SHIFT.room
const IR = SHIFT.screening.room
const rnd = (a, b) => a + Math.random() * (b - a)
const one = (a) => a[Math.floor(Math.random() * a.length)]
const mat = (color, roughness = 0.6, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })
const hitMat = new MeshBasicMaterial({ visible: false })

// Rooms (room-local rectangles) and the doors between them. `a` / `b` are where someone
// stands on each side; `at` is the doorway itself.
const ROOMS = {
  booth: { name: 'BOOTH', x0: R.minX, x1: R.maxX, z0: R.minZ, z1: R.maxZ, mid: [0, 1.5] },
  hall: { name: 'CHECK-IN HALL', x0: R.minX, x1: R.maxX, z0: SHIFT.hall.minZ, z1: R.minZ - 0.3, mid: [0, -14], pa: true },
  screening: { name: 'SCREENING', x0: IR.minX, x1: IR.maxX, z0: IR.minZ, z1: IR.maxZ, mid: [11.2, -5.4], pa: true },
  corridor: { name: 'CORRIDOR', x0: SEC.corr.x0, x1: R.minX - 0.3, z0: SEC.corr.z0, z1: SEC.hallZ1, mid: [SEC.corrX, 4], pa: true },
  xray: { name: 'X-RAY HALL', x0: R.minX, x1: R.maxX, z0: R.maxZ + 0.3, z1: SEC.hallZ1, mid: [1.5, 9.6], pa: true },
  lounge: { name: 'GATE LOUNGE', x0: R.maxX + 0.3, x1: SEC.lounge.x1, z0: SEC.lounge.z0, z1: SEC.hallZ1, mid: [15.5, 13], pa: true },
}
const DOORS = [
  { id: 'staff', name: 'BOOTH / X-RAY', rooms: ['booth', 'xray'], a: [0.6, R.maxZ - 1.0], b: [0.6, R.maxZ + 1.5], at: [0.6, R.maxZ + 0.15] },
  { id: 'scrA', name: 'BOOTH / SCREENING', rooms: ['booth', 'screening'], a: [R.maxX - 0.9, SHIFT.screening.staffDoorZ], b: [IR.minX + 0.9, SHIFT.screening.staffDoorZ], at: [R.maxX + 0.15, SHIFT.screening.staffDoorZ] },
  { id: 'scrB', name: 'HALL / SCREENING', rooms: ['hall', 'screening'], a: [R.maxX - 1.2, SHIFT.screening.suspectDoorZ], b: [IR.minX + 0.9, SHIFT.screening.suspectDoorZ], at: [R.maxX + 0.15, SHIFT.screening.suspectDoorZ] },
  { id: 'hallW', name: 'HALL / CORRIDOR', rooms: ['hall', 'corridor'], a: [R.minX + 1.1, SEC.hallOpenZ], b: [SEC.corrX + 0.3, SEC.hallOpenZ], at: [R.minX - 0.15, SEC.hallOpenZ], shutter: -1 },
  { id: 'xrayW', name: 'CORRIDOR / X-RAY', rooms: ['corridor', 'xray'], a: [SEC.corrX + 0.3, SEC.entryZ], b: [R.minX + 1.1, SEC.entryZ], at: [R.minX - 0.15, SEC.entryZ], shutter: 1 },
  { id: 'lounge', name: 'X-RAY / LOUNGE', rooms: ['xray', 'lounge'], a: [R.maxX - 1.1, SEC.loungeDoorZ], b: [R.maxX + 1.5, SEC.loungeDoorZ], at: [R.maxX + 0.15, SEC.loungeDoorZ], shutter: 1 },
]
const BREAKERS = [
  { id: 'b1', room: 'booth', x: 3.5, z: R.maxZ - 0.012, ry: Math.PI },
  { id: 'b2', room: 'xray', x: 4.6, z: R.maxZ + 0.312, ry: 0 },
  { id: 'b3', room: 'screening', x: IR.maxX - 1.4, z: IR.maxZ - 0.012, ry: Math.PI },
]
const SPAWNS = [['hall', 0, -19.4], ['lounge', 18.5, 13.5], ['corridor', SEC.corrX, 2]]
const LOCKER = { x: 6.7, z: R.maxZ - 0.75, eye: [6.7, 1.48, R.maxZ - 0.62], look: [3.5, 1.2, 0] }

const roomAt = (x, z) => {
  for (const id in ROOMS) {
    const r = ROOMS[id]
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return id
  }
  // In a doorway: whichever room centre is nearest.
  let best = 'booth'
  let bd = 1e9
  for (const id in ROOMS) {
    const r = ROOMS[id]
    const d = Math.hypot(x - (r.x0 + r.x1) / 2, z - (r.z0 + r.z1) / 2)
    if (d < bd) {
      bd = d
      best = id
    }
  }
  return best
}

function slatTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const g = c.getContext('2d')
  for (let y = 0; y < 256; y += 16) {
    const gr = g.createLinearGradient(0, y, 0, y + 16)
    gr.addColorStop(0, '#b9bfca')
    gr.addColorStop(0.5, '#7f8696')
    gr.addColorStop(1, '#4d5362')
    g.fillStyle = gr
    g.fillRect(0, y, 64, 16)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapT = 1000
  t.repeat.set(1, 9)
  return t
}
function stripes() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 32
  const g = c.getContext('2d')
  g.fillStyle = '#f2c21a'
  g.fillRect(0, 0, 256, 32)
  g.fillStyle = '#16171c'
  for (let x = -32; x < 290; x += 48) {
    g.beginPath()
    g.moveTo(x, 32)
    g.lineTo(x + 24, 32)
    g.lineTo(x + 56, 0)
    g.lineTo(x + 32, 0)
    g.fill()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}
function plate(title, sub, bg = '#7a1218') {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = bg
  g.fillRect(0, 0, 256, 128)
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '700 40px Fredoka, sans-serif'
  g.fillText(title, 128, 48)
  g.font = '600 22px Fredoka, sans-serif'
  g.fillText(sub, 128, 94)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// ctx: { scene, root, O, hud, player, camera, emitters: { ash, embers, sparks }, burst, addStress,
//        pay, st(), reveal(data, good), setStaffDoor(open), staffDoorOpen(), screenDoor(id, v),
//        stationShutters(down), dip(strong), freeze(on), shiftNo(), slipped(): passenger data[] }
export function createLockdown(ctx) {
  const { scene, root, O, hud, player, camera } = ctx
  const group = new Group()
  group.name = 'lockdown'
  group.userData.dynamic = true
  root.add(group)
  const add = (geo, material, x, y, z, parent = group, rot = null) => {
    const m = new Mesh(geo, material)
    m.position.set(x, y, z)
    if (rot) m.rotation.set(rot[0] ?? 0, rot[1] ?? 0, rot[2] ?? 0)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  const M = {
    steel: mat('#8c94a4', 0.4, 0.8),
    dark: mat('#2a2e38', 0.5, 0.5),
    gun: mat('#191b22', 0.5, 0.4),
    red: mat('#c9202a', 0.45),
    slat: mat('#ffffff', 0.45, 0.6, { map: slatTexture() }),
    stripe: mat('#ffffff', 0.6, 0, { map: stripes() }),
    box: mat('#7d8494', 0.5, 0.5),
  }

  // --- Fire shutters over the three open doorways ---
  // A slatted curtain that drops out of a housing, in guide rails, with a hazard bar on its
  // bottom edge and an amber lamp that turns while it moves.
  const shutters = {}
  const slatGeo = new BoxGeometry(0.07, 2.62, 2.42)
  slatGeo.translate(0, -1.31, 0)
  for (const d of DOORS) {
    if (!d.shutter) continue
    const g = new Group()
    g.position.set(d.at[0], 0, d.at[1])
    group.add(g)
    add(new BoxGeometry(0.4, 0.34, 2.7), M.dark, 0, 2.8, 0, g)
    add(new BoxGeometry(0.42, 0.06, 2.74), M.stripe, 0, 2.62, 0, g)
    for (const s of [-1, 1]) add(new BoxGeometry(0.16, 2.64, 0.08), M.dark, 0, 1.32, s * 1.25, g)
    const curtain = add(slatGeo, M.slat, 0, 2.63, 0, g)
    curtain.scale.y = 0.001
    const bar = add(new BoxGeometry(0.11, 0.1, 2.42), M.stripe, 0, 2.6, 0, g)
    const lampM = neon('#ffb23d', 0.3)
    lampM.userData.unique = true
    add(new SphereGeometry(0.07, 12, 8), lampM, d.shutter * 0.26, 2.86, 1.1, g)
    add(new SphereGeometry(0.07, 12, 8), lampM, -d.shutter * 0.26, 2.86, -1.1, g)
    shutters[d.id] = { g, curtain, bar, lamp: lampM, k: 0, collider: null, shake: 0 }
  }
  const shutterBlock = (d, on) => {
    const s = shutters[d.id]
    if (on && !s.collider) s.collider = addFixed(RAPIER.ColliderDesc.cuboid(0.12, 1.4, 1.22), { x: O.x + d.at[0], y: O.y + 1.4, z: O.z + d.at[1] })
    else if (!on && s.collider) {
      removeFixed(s.collider)
      s.collider = null
    }
  }
  // The screening room's staff doorway has no collider of its own: one while it is sealed.
  let scrACollider = null
  const scrABlock = (on) => {
    const d = DOORS[1]
    if (on && !scrACollider) scrACollider = addFixed(RAPIER.ColliderDesc.cuboid(0.14, 1.2, SHIFT.screening.staffDoorHW), { x: O.x + d.at[0], y: O.y + 1.2, z: O.z + d.at[1] })
    else if (!on && scrACollider) {
      removeFixed(scrACollider)
      scrACollider = null
    }
  }

  // --- Rotating red beacons, one per room ---
  const beacons = []
  const beamMat = new MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0.07, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const beamGeo = new ConeGeometry(0.34, 2.6, 12, 1, true)
  beamGeo.rotateZ(Math.PI / 2)
  beamGeo.translate(1.35, 0, 0)
  for (const [x, y, z] of [[0, R.height - 0.06, 1.2], [0, SHIFT.hall.height - 0.06, -14], [1.5, R.height - 0.06, 14], [SEC.corrX, 3.34, 4], [15.5, R.height - 0.06, 13.5], [IR.minX + 1.2, IR.height - 0.06, IR.maxZ - 1.2]]) {
    const g = new Group()
    g.position.set(x, y, z)
    g.visible = false
    group.add(g)
    add(new CylinderGeometry(0.1, 0.12, 0.05, 14), M.dark, 0, -0.025, 0, g)
    const domeM = neon('#ff2a1a', 3)
    domeM.userData.unique = true
    add(new SphereGeometry(0.1, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), domeM, 0, -0.05, 0, g)
    const spin = new Group()
    spin.position.y = -0.1
    g.add(spin)
    for (const r of [0, Math.PI]) {
      const b = add(beamGeo, beamMat, 0, 0, 0, spin, [0, r, 0])
      b.castShadow = false
      b.renderOrder = 4
    }
    beacons.push({ g, spin, dome: domeM })
  }

  // --- Breaker boxes (the blackout variant): a steel cabinet with a throw lever ---
  const breakers = BREAKERS.map((b) => {
    const g = new Group()
    g.position.set(b.x, 1.45, b.z)
    g.rotation.y = b.ry
    group.add(g)
    add(new BoxGeometry(0.5, 0.7, 0.14), M.box, 0, 0, 0.07, g)
    add(new BoxGeometry(0.46, 0.66, 0.02), M.dark, 0, 0, 0.15, g)
    add(new BoxGeometry(0.44, 0.16, 0.012), new MeshBasicMaterial({ map: plate('BREAKER', 'PULL TO RESTORE', '#b8860b') }), 0, 0.22, 0.163, g)
    for (let i = 0; i < 3; i++) add(new BoxGeometry(0.06, 0.1, 0.03), M.gun, -0.13 + i * 0.13, -0.2, 0.165, g)
    const ledM = neon('#3dff6e', 2.4)
    ledM.userData.unique = true
    add(new SphereGeometry(0.018, 8, 6), ledM, 0.17, -0.02, 0.165, g)
    const pivot = new Group()
    pivot.position.set(-0.04, -0.02, 0.17)
    g.add(pivot)
    add(new BoxGeometry(0.035, 0.22, 0.035), M.steel, 0, 0.11, 0.02, pivot)
    add(new SphereGeometry(0.035, 10, 8), M.red, 0, 0.23, 0.02, pivot)
    add(new CylinderGeometry(0.025, 0.025, 0.5, 8), M.steel, 0.3, 0.45, 0.05, g) // conduit up the wall
    const hit = new Mesh(new BoxGeometry(0.6, 0.8, 0.4), hitMat)
    hit.position.set(b.x, 1.45, b.z + (b.ry ? -0.2 : 0.2))
    group.add(hit)
    return { ...b, g, pivot, led: ledM, hit, anchor: new Vector3(O.x + b.x, O.y + 1.95, O.z + b.z + (b.ry ? -0.2 : 0.2)), on: true, k: 1 }
  })
  // The locker you can hide in (the existing locker bank on the booth's back wall).
  const lockerHit = new Mesh(new BoxGeometry(2.9, 2.0, 0.7), hitMat)
  lockerHit.position.set(LOCKER.x, 1.0, R.maxZ - 0.4)
  group.add(lockerHit)
  const lockerAnchor = new Vector3(O.x + LOCKER.x, O.y + 1.5, O.z + R.maxZ - 0.75)

  // --- State ---
  let active = false
  let done = false // one lockdown per shift
  let phase = 'idle' // idle | alarm | live | clear
  let mode = 'breach' // breach | blackout
  let t = 0
  let left = 0
  let total = 0
  let stopped = 0
  let hunters = [] // { node, room, path, state, wait, lure, sawHide }
  const dying = []
  let doors = {} // id -> { shut, holdT, jamT }
  let paT = 0
  let klaxon = 0
  let hidden = false
  let power = true
  let panelAcc = 0
  let tinted = false
  let bt = 0 // breaker blink clock (runs with or without a lockdown)
  const redLight = new Color('#ff2a1a')
  const tmp = new Vector3()
  const pl = () => ({ x: player.position.x - O.x, z: player.position.z - O.z })

  const doorDef = (id) => DOORS.find((d) => d.id === id)
  function applyDoor(d) {
    const s = doors[d.id]
    if (d.id === 'staff') ctx.setStaffDoor(!s.shut)
    else if (d.id === 'scrA') {
      ctx.screenDoor('staff', s.shut ? 'closed' : 'open')
      scrABlock(s.shut)
    } else if (d.id === 'scrB') ctx.screenDoor('suspect', s.shut ? 'closed' : 'open')
    else shutterBlock(d, s.shut)
  }
  function setDoor(id, shut, forced = false) {
    const d = doorDef(id)
    const s = doors[id]
    if (!d || !s || s.shut === shut) return false
    if (!forced && (!power || s.jamT > 0)) return false
    s.shut = shut
    s.holdT = 0
    applyDoor(d)
    const p = pl()
    const vol = Math.max(0, 1 - Math.hypot(d.at[0] - p.x, d.at[1] - p.z) / 22)
    if (vol > 0.05 && d.shutter) sfx.rollerShutter()
    return true
  }

  const doorHold = () => C.doorHold(ctx.shiftNo())

  // --- Intruders ---
  function spawnHunter(i) {
    const slipped = ctx.slipped()
    const base = slipped[i] ?? makePassenger(Math.floor(Math.random() * 1e6), { anomaly: true, shift: ctx.shiftNo() })
    // The face it wore at the desk is gone.
    const data = { ...base, look: { ...base.look, face: 'hollow', prop: 'none', colors: { ...base.look.colors, glasses: false } }, title: 'Intruder' }
    if (!data.anomaly) data.anomaly = { cls: 'mimic', tells: [] }
    const far = SPAWNS.filter(([r]) => r !== roomAt(pl().x, pl().z))
    const [room, x, z] = far[i % far.length]
    const node = spawnPassenger(group, data, { x: x + rnd(-0.8, 0.8), z: z + rnd(-0.8, 0.8) })
    node.walkMul = C.hunterSpeed
    node.isHunter = true
    return { node, room, state: 'roam', wait: 0, plan: 0, lure: null, lureT: 0, sawHide: false, door: null, bang: 0, search: 0 }
  }
  // Rooms to cross from `from` to `to`, cheapest first (a shut door costs its hold time).
  function route(from, to) {
    if (from === to) return []
    const cost = { [from]: 0 }
    const via = {}
    const open = [from]
    while (open.length) {
      open.sort((a, b) => cost[a] - cost[b])
      const r = open.shift()
      if (r === to) break
      for (const d of DOORS) {
        if (!d.rooms.includes(r)) continue
        const o = d.rooms[0] === r ? d.rooms[1] : d.rooms[0]
        const c = cost[r] + 6 + (doors[d.id]?.shut ? doorHold() : 0)
        if (cost[o] === undefined || c < cost[o]) {
          cost[o] = c
          via[o] = { door: d, from: r }
          if (!open.includes(o)) open.push(o)
        }
      }
    }
    const out = []
    let r = to
    while (via[r]) {
      out.unshift(via[r].door)
      r = via[r].from
    }
    return out
  }
  function killHunter(h, quiet = false) {
    const n = h.node
    hunters = hunters.filter((x) => x !== h)
    if (quiet) removePassenger(n)
    else dying.push(n)
  }
  function attack(h) {
    const n = h.node
    hud.flash('red')
    hud.shake()
    sfx.jumpscare()
    ctx.addStress(SHIFT.stress.intruderTouch)
    ctx.pay(SHIFT.pay.missed, 'An intruder got to you')
    const wp = n.g.getWorldPosition(tmp)
    ctx.burst(ctx.emitters.ash, 90, wp.x, wp.y + 1, wp.z, 1.6, 1.2)
    ctx.burst(ctx.emitters.embers, 50, wp.x, wp.y + 1.2, wp.z, 1.4, 1.4)
    if (hidden) setHidden(false)
    killHunter(h, true)
  }
  function updateHunter(h, dt, time) {
    const n = h.node
    updatePassenger(n, dt, time)
    if (!n.alive) return
    const p = pl()
    const here = roomAt(n.x, n.z)
    h.room = here
    const pRoom = roomAt(p.x, p.z)
    const dist = Math.hypot(n.x - p.x, n.z - p.z)
    // A trail of ash and embers, so you can see where it has been.
    if (Math.random() < dt * 9) {
      const wp = n.g.getWorldPosition(tmp)
      ctx.emitters.ash.burst(1, (q) => {
        q.x = wp.x + (Math.random() - 0.5) * 0.3
        q.y = wp.y + 0.2 + Math.random() * 1.6
        q.z = wp.z + (Math.random() - 0.5) * 0.3
        q.vy = 0.2 + Math.random() * 0.3
      })
    }
    // Hammering on a shut door.
    if (h.door) {
      const d = h.door
      const s = doors[d.id]
      if (!s.shut) {
        h.door = null
        h.plan = 0
      } else {
        s.holdT += dt
        h.bang -= dt
        if (h.bang <= 0) {
          h.bang = rnd(0.7, 1.3)
          const vol = Math.max(0, 1 - Math.hypot(d.at[0] - p.x, d.at[1] - p.z) / 24)
          if (vol > 0.04) sfx.doorBang(vol)
          if (shutters[d.id]) shutters[d.id].shake = 1
          ctx.burst(ctx.emitters.sparks, 8, O.x + d.at[0], 1.2 + Math.random(), O.z + d.at[1], 1.2, 0.6)
          n.life?.react('flinch', 0.4)
        }
        if (s.holdT >= doorHold()) {
          // Forced: it jams open for a while.
          setDoor(d.id, false, true)
          s.jamT = C.doorJam
          sfx.doorForced(Math.max(0.2, 1 - Math.hypot(d.at[0] - p.x, d.at[1] - p.z) / 26))
          ctx.burst(ctx.emitters.sparks, 30, O.x + d.at[0], 1.4, O.z + d.at[1], 2, 1)
          hud.toast(`${d.name} door forced!`, 'bad')
          h.door = null
          h.plan = 0
        }
        return
      }
    }
    // Where is it going? A PA lure wins; otherwise wherever you are.
    if (h.lureT > 0) h.lureT -= dt
    const goal = h.lureT > 0 ? h.lure : pRoom
    if (here === goal) {
      if (h.lureT > 0) {
        // Standing under the speaker, looking for whoever spoke.
        if (!n.path.length) walkTo(n, [{ x: ROOMS[goal].mid[0] + rnd(-1.5, 1.5), z: ROOMS[goal].mid[1] + rnd(-1.5, 1.5) }], null)
        return
      }
      if (hidden && !h.sawHide) {
        // It knows you came in here. It does not know where you went.
        h.search += dt
        if (!n.path.length) walkTo(n, [{ x: ROOMS[here].mid[0] + rnd(-4, 4), z: ROOMS[here].mid[1] + rnd(-3, 3) }], null)
        if (h.search > C.searchTime) {
          h.search = 0
          h.lure = one(Object.keys(ROOMS).filter((r) => r !== here && ROOMS[r].pa))
          h.lureT = 14
        }
        return
      }
      // In the room with you: straight at you (or at the locker it saw you climb into).
      h.plan -= dt
      if (h.plan <= 0) {
        h.plan = 0.35
        walkTo(n, [hidden ? { x: LOCKER.x, z: LOCKER.z - 0.5 } : { x: p.x, z: p.z }], null)
        if (!h.seen) {
          h.seen = true
          sfx.hunterScreech(Math.max(0.3, 1 - dist / 18))
        }
      }
      const reach = hidden ? Math.hypot(n.x - LOCKER.x, n.z - (LOCKER.z - 0.5)) < 0.7 : dist < C.touch
      if (reach) attack(h)
      return
    }
    h.seen = false
    h.plan -= dt
    if (h.plan > 0 && n.path.length) return
    h.plan = 1.2
    const path = route(here, goal)
    const d = path[0]
    if (!d) return
    const near = d.rooms[0] === here ? d.a : d.b
    const farS = d.rooms[0] === here ? d.b : d.a
    if (Math.hypot(n.x - near[0], n.z - near[1]) < 0.5) {
      if (doors[d.id].shut) {
        h.door = d
        h.bang = 0.2
        n.faceYaw = Math.atan2(d.at[0] - n.x, d.at[1] - n.z)
      } else walkTo(n, [{ x: farS[0], z: farS[1] }], null)
    } else walkTo(n, [{ x: near[0], z: near[1] }], null)
  }

  // --- Hiding ---
  function setHidden(on) {
    if (hidden === on) return
    hidden = on
    ctx.freeze(on)
    hud.hide(on)
    sfx.lockerDoor(on)
    if (on) {
      const p = pl()
      // Anything in the room with a clear view saw exactly where you went.
      for (const h of hunters) h.sawHide = h.room === 'booth' && Math.hypot(h.node.x - p.x, h.node.z - p.z) < 10
      for (const h of hunters) h.search = 0
    }
  }

  // --- Start / end ---
  function start(kind = null) {
    if (active || done) return false
    const n = ctx.shiftNo()
    active = true
    done = true
    phase = 'alarm'
    mode = kind ?? (n >= C.blackoutFrom && Math.random() < 0.4 ? 'blackout' : 'breach')
    t = 0
    left = C.alarm
    total = Math.min(C.maxHunters, 1 + Math.floor(n / 4))
    stopped = 0
    hidden = false
    power = mode !== 'blackout'
    paT = 0
    doors = {}
    for (const d of DOORS) doors[d.id] = { shut: false, holdT: 0, jamT: 0 }
    for (const b of breakers) {
      b.on = power
      b.k = power ? 1 : 0
    }
    for (const b of beacons) b.g.visible = true
    ctx.addStress(SHIFT.stress.lockdownStart)
    ctx.stationShutters(true)
    sfx.alarm()
    setTimeout(() => sfx.rollerShutter(), 300)
    hud.shake()
    ctx.dip(true)
    // Everything seals (a blackout leaves the doors as they are: there is nothing to drive them).
    if (power) for (const d of DOORS) setDoor(d.id, true, true)
    hud.lockdown({ on: true, title: mode === 'blackout' ? 'POWER FAILURE' : 'LOCKDOWN', text: objective(), time: left })
    return true
  }
  // paid = you were on your feet when it was lifted (a crash out ends it without the bonus).
  function finish(paid = true) {
    phase = 'clear'
    left = paid ? 4 : 0.01
    if (paid) {
      // Each intruder was paid for when it went down; this is the bonus for still standing.
      ctx.pay(SHIFT.pay.lockdownClear, `Lockdown lifted. Intruders stopped ${stopped}/${total}`)
      ctx.addStress(SHIFT.stress.lockdownClear)
    }
    for (const h of [...hunters]) killHunter(h)
    for (const n of dying) if (n.dissolve <= 0) ctx.dissolve(n)
    if (hidden) setHidden(false)
    if (paid) {
      sfx.allClear()
      hud.lockdown({ on: true, title: 'ALL CLEAR', text: `Intruders stopped ${stopped}/${total}`, time: 0, clear: true })
    } else hud.lockdown({ on: false })
    power = true
    for (const b of breakers) b.on = true
    for (const d of DOORS) {
      doors[d.id].jamT = 0
      setDoor(d.id, false, true)
    }
    ctx.screenDoor('staff', null)
    ctx.screenDoor('suspect', null)
    scrABlock(false)
    ctx.setStaffDoor(false)
    ctx.stationShutters(false)
  }
  function reset() {
    for (const h of hunters) removePassenger(h.node)
    for (const n of dying) removePassenger(n)
    hunters = []
    dying.length = 0
    if (hidden) setHidden(false)
    active = false
    done = false
    phase = 'idle'
    power = true
    for (const d of DOORS) if (d.shutter) shutterBlock(d, false)
    scrABlock(false)
    for (const id in shutters) {
      const s = shutters[id]
      s.k = 0
      s.curtain.scale.y = 0.001
      s.bar.position.y = 2.6
    }
    for (const b of beacons) b.g.visible = false
    for (const b of breakers) {
      b.on = true
      b.k = 1
    }
    doors = {}
    hud.lockdown({ on: false })
    hud.hide(false)
  }
  const objective = () => {
    if (phase === 'alarm') return power ? 'All doors sealing. Get to the camera desk.' : 'The power is gone and the doors are dead. Find the breakers.'
    if (!power) {
      const need = breakers.filter((b) => !b.on).length
      return `Power is out. Throw ${need} breaker${need > 1 ? 's' : ''}: booth, X-ray hall, screening room.`
    }
    return `Hold out. Shut doors from the camera desk, tase what gets close, or hide in the lockers.`
  }

  return {
    get active() {
      return active
    },
    get done() {
      return done
    },
    get hidden() {
      return hidden
    },
    // Cameras and door controls need power (the blackout variant cuts it).
    get powered() {
      return !active || power
    },
    start,
    reset,
    // The booth breaker also answers to the thing that puts the lights out (ghosts.js).
    breaker: {
      hit: breakers[0].hit,
      anchor: breakers[0].anchor,
      x: breakers[0].x,
      z: breakers[0].z,
      trip(on) {
        if (!active) breakers[0].on = !on
      },
    },
    // You blacked out in the middle of it: security clears the building without you.
    abort() {
      if (active && phase !== 'clear') finish(false)
    },
    nodes: () => hunters.map((h) => h.node),
    owns: (node) => hunters.some((h) => h.node === node),
    // The taser hit one (index.js has started its dissolve).
    onTased(node) {
      const h = hunters.find((x) => x.node === node)
      if (!h) return false
      stopped++
      ctx.pay(SHIFT.pay.intruder, 'Intruder stopped!')
      ctx.addStress(SHIFT.stress.caught)
      ctx.reveal(node.data, true)
      killHunter(h)
      return true
    },
    targets() {
      const out = []
      if (!active || phase === 'clear') return out
      if (hidden) return [{ id: 'ld:hide', mesh: lockerHit, anchor: lockerAnchor, prompt: 'Leave the Locker' }]
      out.push({ id: 'ld:hide', mesh: lockerHit, anchor: lockerAnchor, prompt: 'Hide in the Locker' })
      for (const b of breakers) if (!b.on) out.push({ id: `ld:${b.id}`, mesh: b.hit, anchor: b.anchor, prompt: 'Throw Breaker' })
      return out
    },
    interact(id) {
      if (id === 'ld:hide') {
        setHidden(!hidden)
        return
      }
      const b = breakers.find((x) => `ld:${x.id}` === id)
      if (!b || b.on) return
      b.on = true
      sfx.breaker()
      ctx.burst(ctx.emitters.sparks, 26, O.x + b.x, 1.6, O.z + b.z, 1.6, 0.6)
      if (breakers.every((x) => x.on)) {
        power = true
        ctx.dip(true)
        hud.toast('Power restored. Doors and cameras are back.', 'good')
        for (const d of DOORS) setDoor(d.id, true, true)
      } else hud.toast(`Breaker thrown. ${breakers.filter((x) => !x.on).length} to go.`, 'gold')
    },
    // The door panel (drawn by cameras.js): states + actions.
    panel: {
      get power() {
        return power
      },
      doors: () => DOORS.map((d) => {
        const s = doors[d.id] ?? { shut: false, holdT: 0, jamT: 0 }
        return { id: d.id, name: d.name, state: s.jamT > 0 ? 'jammed' : s.shut ? (s.holdT > 0 ? 'holding' : 'shut') : 'open', secs: Math.ceil(s.jamT > 0 ? s.jamT : doorHold() - s.holdT), rooms: d.rooms }
      }),
      toggle(id) {
        const s = doors[id]
        if (!s || !active || phase !== 'live') return false
        const ok = setDoor(id, !s.shut)
        if (ok) sfx.click()
        else sfx.error()
        return ok
      },
      rooms: () => Object.entries(ROOMS).filter(([, r]) => r.pa).map(([id, r]) => ({ id, name: r.name })),
      paReady: () => Math.ceil(paT),
      lure(room) {
        if (!active || phase !== 'live' || !power || paT > 0 || !ROOMS[room]?.pa) {
          sfx.error()
          return false
        }
        paT = C.paCooldown
        sfx.paLure()
        for (const h of hunters) {
          h.lure = room
          h.lureT = C.paLure
          h.plan = 0
          h.door = null
        }
        hud.toast(`PA chime in the ${ROOMS[room].name.toLowerCase()}.`, 'gold')
        return true
      },
    },
    // While you are in the locker the game looks out through the slats.
    applyCamera() {
      if (!hidden) return
      camera.position.set(O.x + LOCKER.eye[0], O.y + LOCKER.eye[1], O.z + LOCKER.eye[2])
      camera.lookAt(O.x + LOCKER.look[0] + Math.sin(t * 0.5) * 1.4, O.y + LOCKER.look[1], O.z + LOCKER.look[2])
    },
    // Emergency lighting: everything pulses red; with the power out it is nearly dark.
    applyLights(hemi, sun, roomLights, lightMats) {
      if (!active || phase === 'clear') {
        // Back to white light once it is over.
        if (tinted) {
          tinted = false
          for (const l of roomLights) if (l.baseColor) l.light.color.copy(l.baseColor)
        }
        if (!active) return
      }
      const pulse = 0.6 + 0.4 * Math.sin(t * 5.2)
      const k = phase === 'clear' ? 1 : power ? 0.5 + pulse * 0.2 : 0.05
      if (phase !== 'clear') {
        tinted = true
        for (const l of roomLights) {
          l.baseColor ??= l.light.color.clone()
          l.light.color.copy(l.baseColor).lerp(redLight, 0.82)
        }
      }
      for (const l of roomLights) l.light.intensity *= k
      // The reflected room light goes with the tubes (fear.applyLights set it this frame).
      if (phase !== 'clear') scene.environmentIntensity *= power ? 0.55 : 0.1
      for (const m of lightMats) m.color.multiplyScalar(power ? 0.6 : 0.06)
      if (phase !== 'clear') {
        hemi.color.setRGB(0.9, 0.16 + pulse * 0.1, 0.14)
        hemi.intensity = power ? 0.5 + pulse * 0.2 : 0.2 + pulse * 0.14
        sun.intensity *= power ? 0.35 : 0.06
      }
    },
    update(dt, time) {
      // Shutters, beacons and breakers animate whether or not a lockdown is running.
      bt += dt
      for (const id in shutters) {
        const s = shutters[id]
        const want = doors[id]?.shut ? 1 : 0
        const was = s.k
        s.k += Math.sign(want - s.k) * Math.min(Math.abs(want - s.k), dt * (want ? 1.9 : 0.8))
        s.shake = Math.max(0, s.shake - dt * 4)
        if (was !== s.k || s.shake > 0) {
          s.curtain.scale.y = Math.max(0.001, s.k)
          s.bar.position.y = 2.6 - s.k * 2.55
          s.g.position.x = doorDef(id).at[0] + Math.sin(s.shake * 40) * 0.02 * s.shake
        }
        const moving = was !== s.k
        s.lamp.color.copy(s.lamp.userData.base).multiplyScalar(moving || (active && Math.sin(t * 8) > 0) ? 2.6 : 0.3)
      }
      for (const b of breakers) {
        b.k += ((b.on ? 1 : 0) - b.k) * Math.min(1, dt * 9)
        b.pivot.rotation.x = (1 - b.k) * 1.9
        // A dead breaker blinks red so it can be found in the dark.
        if (b.on) b.led.color.copy(b.led.userData.base).multiplyScalar(2.4)
        else b.led.color.setRGB(1, 0.08, 0.04).multiplyScalar(Math.sin(bt * 9 + b.x) > 0 ? 4 : 0.3)
      }
      for (let i = dying.length - 1; i >= 0; i--) if (!updatePassenger(dying[i], dt, time)) dying.splice(i, 1)
      if (!active) return
      t += dt
      for (const b of beacons) b.spin.rotation.y = t * 4.4
      left -= dt
      klaxon -= dt
      paT = Math.max(0, paT - dt)
      for (const id in doors) doors[id].jamT = Math.max(0, doors[id].jamT - dt)
      // The staff door has a handle: what you do to it by hand counts (a jammed one will not stay shut).
      if (doors.staff) {
        const isOpen = ctx.staffDoorOpen()
        if (doors.staff.jamT > 0 && !isOpen) ctx.setStaffDoor(true)
        else if (doors.staff.shut === isOpen) {
          doors.staff.shut = !isOpen
          doors.staff.holdT = 0
        }
      }
      if (phase === 'alarm') {
        if (klaxon <= 0) {
          klaxon = 1.6
          sfx.alarm()
        }
        if (left <= 0) {
          phase = 'live'
          left = C.survive + ctx.shiftNo() * 2
          hunters = Array.from({ length: total }, (_, i) => spawnHunter(i))
          sfx.hunterScreech(0.5)
        }
      } else if (phase === 'live') {
        if (klaxon <= 0) {
          klaxon = 7
          sfx.klaxon()
        }
        for (const h of [...hunters]) updateHunter(h, dt, time)
        // Hiding steadies you a little; standing in the open with one in the room does not.
        if (hidden) ctx.addStress(-C.hideCalm * dt)
        if (left <= 0 || (!hunters.length && stopped >= total)) finish()
      } else if (phase === 'clear' && left <= 0) {
        active = false
        phase = 'idle'
        for (const b of beacons) b.g.visible = false
        hud.lockdown({ on: false })
        return
      }
      panelAcc += dt
      if (panelAcc > 0.2 && phase !== 'clear') {
        panelAcc = 0
        hud.lockdown({ on: true, title: phase === 'alarm' ? (mode === 'blackout' ? 'POWER FAILURE' : 'LOCKDOWN') : power ? 'LOCKDOWN' : 'POWER OUT', text: objective(), time: phase === 'live' ? left : 0, count: phase === 'live' ? `${hunters.length} loose` : '' })
      }
    },
    debug: () => ({ active, phase, mode, left: Math.round(left), power, hidden, stopped, total, hunters: hunters.map((h) => ({ room: h.room, x: Math.round(h.node.x * 10) / 10, z: Math.round(h.node.z * 10) / 10, door: h.door?.id ?? null, lure: h.lureT > 0 ? h.lure : null })), doors: Object.fromEntries(Object.entries(doors).map(([k, v]) => [k, v.jamT > 0 ? 'jam' : v.shut ? `shut${v.holdT > 0 ? ':' + Math.round(v.holdT) : ''}` : 'open'])) }),
  }
}
