// Endless mode (docs/SYSTEM-DESIGN.md §8): what makes one shift of a run different from the
// last. index.js owns the run itself (the next-shift button, fear carried over, records);
// this module owns the night's MODIFIERS and the endless-only CASES:
//   blackout   - most of the light is gone (the Night Vision perk helps)
//   storm      - a longer line, rain on the street, lightning that makes you jump
//   costume    - everyone is masked: faces tell you nothing
//   silent     - nobody speaks
//   inspector  - a man with a clipboard in your booth: pay x2, penalties x3
//   doubled    - a passenger you already checked in comes to the window again
//   backwards  - clean on every test, but the clock runs backwards while it stands there
//   extra door - a door that was never in the booth; something knocks; do not open it
import {
  BoxGeometry,
  CanvasTexture,
  Color,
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
import { rollTests } from './anomalies.js'
import { makePassenger, removePassenger, spawnPassenger, updatePassenger } from './passengers.js'

const C = SHIFT.endless
const R = SHIFT.room
const HALL = SHIFT.hall
const rnd = (a, b) => a + Math.random() * (b - a)
const one = (a) => a[Math.floor(Math.random() * a.length)]
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const smooth = (v) => v * v * (3 - 2 * v)
const hitMat = new MeshBasicMaterial({ visible: false })
const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const MODS = {
  blackout: { name: 'Blackout', color: '#8fa0c8', tip: 'Most of the lights are out. Night Vision helps.' },
  storm: { name: 'Storm', color: '#7fc8ff', tip: 'A longer line, and lightning.' },
  costume: { name: 'Costume Night', color: '#ff9ad5', tip: 'Everyone is masked. Trust papers and tests, not faces.' },
  silent: { name: 'Silent', color: '#c9ced8', tip: 'Nobody speaks tonight.' },
  inspector: { name: 'Inspector', color: '#ffd23d', tip: 'Pay x2. Penalties x3. He writes everything down.' },
}
// The extra door stands on the booth's left wall, between the coffee station and the poster.
const DOOR = { x: R.minX + 0.03, z: -1.2 }
const INSPECTOR_AT = { x: -7.2, z: 4.9 }

// Four paper masks for Costume Night.
function maskTexture(kind) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const base = { blank: '#f2efe6', cat: '#2a2a30', clown: '#ffffff', skull: '#e9e4d2' }[kind]
  g.fillStyle = base
  g.beginPath()
  g.roundRect(6, 8, 116, 112, kind === 'skull' ? 40 : 26)
  g.fill()
  g.lineWidth = 4
  g.strokeStyle = '#141414'
  g.stroke()
  g.fillStyle = '#050505'
  if (kind === 'cat') {
    g.fillStyle = '#2a2a30'
    for (const x of [22, 106]) {
      g.beginPath()
      g.moveTo(x - 16, 26)
      g.lineTo(x, 0)
      g.lineTo(x + 16, 26)
      g.fill()
    }
    g.fillStyle = '#ffd23d'
    for (const x of [40, 88]) {
      g.beginPath()
      g.ellipse(x, 56, 13, 9, x < 64 ? 0.3 : -0.3, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = '#ff7aa8'
    g.fillRect(58, 76, 12, 8)
  } else {
    for (const x of [40, 88]) {
      g.beginPath()
      g.ellipse(x, 54, kind === 'skull' ? 15 : 11, kind === 'skull' ? 17 : 8, 0, 0, Math.PI * 2)
      g.fill()
    }
    if (kind === 'clown') {
      g.fillStyle = '#e3232f'
      g.beginPath()
      g.arc(64, 74, 10, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = '#e3232f'
      g.lineWidth = 6
      g.beginPath()
      g.arc(64, 84, 26, 0.2, Math.PI - 0.2)
      g.stroke()
    } else if (kind === 'skull') {
      g.fillRect(60, 72, 8, 12)
      for (let i = 0; i < 5; i++) g.fillRect(40 + i * 10, 96, 6, 16)
    } else {
      g.fillRect(44, 92, 40, 5)
    }
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// ctx: { scene, root, O, hud, player, camera, emit(opts), burst, sparks, addStress(v), pay(n, why),
//        dip(strong), say(node, text, hold), st(), cur(), nodes(), hasPerk(id), crash(),
//        flash(light, k) }
export function createEndless(ctx) {
  const { scene, root, O, hud, player } = ctx
  const group = new Group()
  group.name = 'endless'
  group.userData.dynamic = true
  root.add(group)
  const add = (geo, m, x, y, z, parent = group, rot = null) => {
    const o = new Mesh(geo, m)
    o.position.set(x, y, z)
    if (rot) o.rotation.set(rot[0], rot[1], rot[2])
    o.castShadow = true
    parent.add(o)
    return o
  }
  const W = (x, y, z, out = new Vector3()) => out.set(O.x + x, O.y + y, O.z + z)
  const pl = () => ({ x: player.position.x - O.x, z: player.position.z - O.z })

  // --- Particles and lights ---
  const rain = ctx.emit({ count: 360, continuous: false, texture: 'dot', life: [0.5, 0.75], size: [0.03, 0.06], color: '#bcd8ff', alpha: 0.6, gravity: -6, drag: 0, fadeIn: 0.02, fadeOut: 0.2 })
  const splash = ctx.emit({ count: 80, continuous: false, texture: 'dot', life: [0.2, 0.4], size: [0.03, 0.07], color: '#dbeaff', alpha: 0.5, gravity: -3, drag: 1, fadeIn: 0.01, fadeOut: 0.5 })
  const dust = ctx.emit({ count: 80, continuous: false, texture: 'dot', additive: false, life: [0.8, 1.6], size: [0.04, 0.1], color: '#cfc8ba', alpha: 0.45, gravity: 0.2, drag: 2, fadeIn: 0.05, fadeOut: 0.6, sizeOverLife: (u) => 0.7 + u * 1.4 })
  const bolt = new PointLight('#cfe0ff', 0, 90, 1)
  scene.add(bolt)
  W(0, 16, -34, bolt.position)
  // Emergency lighting for a blackout: two green exit-sign glows.
  const exitA = new PointLight('#4dff9a', 0, 9, 1.6)
  const exitB = new PointLight('#4dff9a', 0, 11, 1.6)
  scene.add(exitA, exitB)
  W(0.6, 2.9, R.maxZ - 0.6, exitA.position)
  W(0, 3.2, HALL.minZ + 1.2, exitB.position)

  // --- The extra door ---
  const door = new Group()
  door.position.set(DOOR.x, 0, DOOR.z)
  door.rotation.y = Math.PI / 2
  door.visible = false
  group.add(door)
  const woodM = new MeshStandardMaterial({ color: '#3a1410', roughness: 0.65 })
  const frameM = new MeshStandardMaterial({ color: '#1c0c0a', roughness: 0.8 })
  add(new BoxGeometry(1.12, 2.24, 0.06), frameM, 0, 1.12, 0.0, door)
  const leaf = new Group()
  leaf.position.set(-0.46, 0, 0.04) // hinge on the left edge
  door.add(leaf)
  add(new BoxGeometry(0.92, 2.06, 0.05), woodM, 0.46, 1.05, 0.02, leaf)
  for (const [y, h] of [[1.55, 0.72], [0.62, 0.82]]) add(new BoxGeometry(0.68, h, 0.012), new MeshStandardMaterial({ color: '#2c0f0c', roughness: 0.7 }), 0.46, y, 0.05, leaf) // panels
  add(new SphereGeometry(0.035, 12, 10), new MeshStandardMaterial({ color: '#c9a04a', roughness: 0.3, metalness: 0.9 }), 0.82, 1.02, 0.09, leaf)
  // What is behind it: nothing, and two eyes.
  const voidM = new MeshBasicMaterial({ color: '#000000' })
  add(new PlaneGeometry(0.92, 2.06), voidM, 0, 1.05, 0.035, door).castShadow = false
  const eyeM = new MeshBasicMaterial({ color: new Color('#ff2a1a').multiplyScalar(2.4), transparent: true, opacity: 0 })
  for (const x of [-0.09, 0.09]) add(new SphereGeometry(0.022, 8, 6), eyeM, x, 1.62, 0.04, door).castShadow = false
  // Light under the door.
  const sillM = neon('#ff7a3a', 0.4)
  sillM.userData.unique = true
  add(new BoxGeometry(0.9, 0.012, 0.05), sillM, 0, 0.01, 0.06, door).castShadow = false
  const sillLight = new PointLight('#ff6a2a', 0, 3.4, 1.6)
  scene.add(sillLight)
  W(DOOR.x + 0.3, 0.15, DOOR.z, sillLight.position)
  const doorHit = new Mesh(new BoxGeometry(0.5, 2.1, 1.1), hitMat)
  doorHit.position.set(DOOR.x + 0.25, 1.05, DOOR.z)
  group.add(doorHit)
  const doorAnchor = W(DOOR.x + 0.3, 1.25, DOOR.z)

  // --- State ---
  let on = false
  let n = 0
  let mods = [] // ids
  let t = 0
  let strikeT = 0
  let boltK = 0
  let rainT = 0
  let inspector = null // { node, note }
  let ev = null // the extra door: { state: 'wait' | 'knock' | 'open' | 'gone', at, t, knock, shake, swing }
  let tick = 0
  const maskTex = {}
  const maskGeo = new PlaneGeometry(1.5, 1.5)
  const has = (id) => mods.includes(id)

  function dressMask(node) {
    node.masked = true
    const head = node.fig.userData.head
    if (!head) return
    const kind = one(['blank', 'cat', 'clown', 'skull'])
    const m = new Mesh(maskGeo, new MeshStandardMaterial({ map: (maskTex[kind] ??= maskTexture(kind)), roughness: 0.8, transparent: true }))
    m.position.set(0, 0.82, 0.79)
    head.add(m)
    // The elastic round the back.
    const band = new Mesh(new BoxGeometry(1.6, 0.08, 1.58), new MeshStandardMaterial({ color: '#141414', roughness: 0.8 }))
    band.position.set(0, 0.9, 0)
    head.add(band)
  }
  function spawnInspector() {
    const d = makePassenger(7700 + n, { shift: 1 })
    d.title = 'Inspector'
    d.look.civilian = true
    d.look.body = 'tall'
    d.look.prop = 'none'
    Object.assign(d.look.colors, { top: 'jacket', jacket: '#23262e', shirt: '#f4f4f4', pants: '#23262e', bottom: 'pants', shoes: '#0e0e10', glasses: 'square', coat: null, scarf: null, headphones: null, backpack: null, satchel: null })
    d.persona = 'calm'
    const node = spawnPassenger(group, d, INSPECTOR_AT)
    node.isStaff = true
    node.yaw = node.faceYaw = Math.PI * 0.75
    // The clipboard in the crook of his left arm.
    const a = node.fig.nodes
    if (a.ArmL1) {
      const board = new Mesh(new BoxGeometry(0.9, 1.2, 0.06), new MeshStandardMaterial({ color: '#6b4a2a', roughness: 0.7 }))
      board.position.set(-0.4, -1.9, 0.2)
      board.rotation.x = -0.5
      const sheet = new Mesh(new PlaneGeometry(0.78, 1.0), new MeshBasicMaterial({ color: '#f1efe6' }))
      sheet.position.set(0, -0.04, 0.034)
      board.add(sheet)
      const clip = new Mesh(new BoxGeometry(0.4, 0.12, 0.08), new MeshStandardMaterial({ color: '#c9ced8', roughness: 0.3, metalness: 0.9 }))
      clip.position.set(0, 0.56, 0.03)
      board.add(clip)
      a.ArmL1.add(board)
    }
    return { node, note: 0, look: 0, marks: 0 }
  }

  // Tonight's cases are written into the line before anyone walks in.
  function plantCases(st, force = null) {
    const plain = (d) => d && !d.anomaly && !d.smuggler && !d.innocent && !d.killer && !d.survivor && !d.twin
    const q = st.queue
    if (force === 'doubled' || (!force && Math.random() < C.doubled.chance)) {
      const idx = q.map((d, i) => (plain(d) ? i : -1)).filter((i) => i >= 0 && i < q.length - 1)
      if (idx.length) {
        const i = one(idx)
        const d = q[i]
        d.twin = true // the real one: nothing else may be planted on them
        const copy = { ...d, look: { ...d.look, colors: { ...d.look.colors } }, lines: { ...d.lines }, anomaly: { cls: 'doubled', tells: [] }, cls: 'doubled', doubled: true, persona: 'uncanny' }
        copy.tests = rollTests(Math.random, 'doubled')
        q.splice(Math.min(q.length, i + 2 + Math.floor(Math.random() * 2)), 0, copy)
        st.total++
      }
    }
    if (force === 'backwards' || (!force && n >= C.backwards.from && Math.random() < C.backwards.chance)) {
      const idx = q.map((d, i) => (plain(d) ? i : -1)).filter((i) => i >= 1)
      if (idx.length) {
        const d = q[one(idx)]
        d.anomaly = { cls: 'backwards', tells: [] }
        d.cls = 'backwards'
        d.backwards = true
        d.tests = rollTests(Math.random, 'backwards')
      }
    }
  }

  function closeDoor(opened) {
    if (!ev) return
    ev.state = 'gone'
    door.visible = false
    sillLight.intensity = 0
    dust.burst(26, (p) => {
      p.x = O.x + DOOR.x + 0.2
      p.y = Math.random() * 2.1
      p.z = O.z + DOOR.z + (Math.random() - 0.5) * 1.0
      p.vx = 0.3 + Math.random() * 0.6
      p.vy = 0.1 + Math.random() * 0.3
    })
    if (!opened) {
      ctx.pay(SHIFT.pay.doorLeft, 'You did not open it')
      ctx.addStress(SHIFT.stress.doorLeft)
      hud.toast('The knocking stops. There is no door on that wall.', 'good')
    }
  }

  return {
    get on() {
      return on
    },
    get mods() {
      return mods
    },
    get silent() {
      return on && has('silent')
    },
    // How much of the room's light is left (1 = all of it).
    get lightK() {
      return on && has('blackout') ? (ctx.hasPerk('nightvision') ? C.blackout.kPerk : C.blackout.k) : 1
    },
    // The wall clock: 1 = forwards; negative while the backwards one stands at your window.
    get clockDir() {
      const c = ctx.cur()
      return on && c && c.arrived && !c.resolved && c.node.data.backwards ? C.backwards.speed : 1
    },
    // Every payment and penalty goes through here.
    adjust(amount) {
      if (!on) return amount
      if (amount > 0) return Math.round(amount * (1 + C.payStep * Math.max(0, n - 20)) * (has('inspector') ? C.inspector.pay : 1))
      if (amount < 0 && has('inspector')) {
        if (inspector) inspector.note = 1.6
        return amount * C.inspector.fine
      }
      return amount
    },
    payMul: () => (on ? 1 + C.payStep * Math.max(0, n - 20) : 1),
    nodes: () => (inspector?.node.alive ? [inspector.node] : []),
    // Called once the shift's line exists (index.js enter()). active = this is an Endless shift.
    begin(shiftNo, active) {
      this.reset()
      on = !!active
      n = shiftNo
      if (!on) return
      const st = ctx.st()
      const count = Math.min(C.maxMods, 1 + Math.floor(Math.max(0, n - C.start) / C.modEvery))
      mods = shuffle(Object.keys(MODS)).slice(0, count)
      if (has('storm')) {
        // The weather has every flight late: more people in the line.
        const extra = Math.ceil(st.queue.length * (C.storm.queue - 1))
        for (let i = 0; i < extra; i++) st.queue.push(makePassenger(Math.floor(Math.random() * 1e6), { shift: n }))
        st.total += extra
        strikeT = rnd(4, 8)
      }
      plantCases(st)
      st.queue.forEach((p, i) => {
        p.window = (i % 2) + 1
      })
      if (has('inspector')) inspector = spawnInspector()
      if (n >= C.door.from && Math.random() < C.door.chance) ev = { state: 'wait', at: rnd(C.door.at[0], C.door.at[1]), t: 0, knock: 0, shake: 0, swing: 0 }
      hud.setMods(mods.map((id) => MODS[id]))
      mods.forEach((id, i) => setTimeout(() => on && hud.toast(`${MODS[id].name}: ${MODS[id].tip}`, 'gold'), 1600 + i * 2600))
    },
    reset() {
      on = false
      mods = []
      t = 0
      boltK = 0
      bolt.intensity = 0
      exitA.intensity = exitB.intensity = 0
      if (inspector?.node.alive) removePassenger(inspector.node)
      inspector = null
      ev = null
      door.visible = false
      sillLight.intensity = 0
      hud.setMods([])
    },
    targets() {
      return ev?.state === 'knock' ? [{ id: 'en:door', mesh: doorHit, anchor: doorAnchor, prompt: 'Open Door' }] : []
    },
    interact(id) {
      if (id !== 'en:door' || ev?.state !== 'knock') return
      // You were told. Everybody is told.
      ev.state = 'open'
      ev.t = 0
      sfx.wrongDoor()
      hud.shake()
      ctx.dip(true)
    },
    // After the room's own light pass.
    applyLights(hemi, sun, roomLights, lightMats) {
      const k = this.lightK
      if (k < 1) {
        for (const l of roomLights) l.light.intensity *= k
        for (const m of lightMats) m.color.multiplyScalar(0.1 + 0.9 * k)
        hemi.intensity *= 0.14 + 0.86 * k
        sun.intensity *= k * 0.6
        scene.environmentIntensity *= 0.14 + 0.86 * k
        exitA.intensity = 1.6
        exitB.intensity = 2.2
      }
      if (boltK > 0) {
        // Lightning lifts everything for an instant.
        hemi.intensity += boltK * 0.5
        scene.environmentIntensity += boltK * 0.25
      }
    },
    update(dt, time) {
      if (!on) return
      t += dt
      const st = ctx.st()
      const p = pl()

      // --- Storm ---
      if (has('storm')) {
        // Rain on the street outside the doors, with splashes on the kerb.
        rain.burst(8, (q) => {
          q.x = O.x + rnd(-9, 9)
          q.y = 5.5
          q.z = O.z + rnd(HALL.minZ - 9, HALL.minZ - 0.6)
          q.vy = -7
          q.vx = -0.8
        })
        if (Math.random() < dt * 30) {
          splash.burst(1, (q) => {
            q.x = O.x + rnd(-6, 6)
            q.y = 0.03
            q.z = O.z + rnd(HALL.minZ - 6, HALL.minZ - 0.8)
            q.vy = 0.8
            q.vx = (Math.random() - 0.5) * 0.8
            q.vz = (Math.random() - 0.5) * 0.8
          })
        }
        rainT -= dt
        if (rainT <= 0) {
          rainT = 1.9
          sfx.rain(0.25 + 0.75 * clamp01(1 - Math.hypot(p.x, p.z - (HALL.minZ - 2)) / 30))
        }
        strikeT -= dt
        if (strikeT <= 0) {
          strikeT = rnd(C.storm.strike[0], C.storm.strike[1])
          const close = Math.random() < C.storm.close
          boltK = close ? 1 : 0.5
          setTimeout(() => (boltK = Math.max(boltK, close ? 0.8 : 0.35)), 130) // the second flicker
          setTimeout(() => sfx.thunder(close ? 1 : 0.5, close), close ? 250 : 1600)
          if (close) {
            ctx.dip(false)
            ctx.addStress(SHIFT.stress.thunder)
            hud.flash('white')
          }
        }
      }
      boltK = Math.max(0, boltK - dt * 5)
      bolt.intensity = boltK * 900

      // --- Costume Night: every passenger who walks in is masked ---
      if (has('costume')) for (const node of ctx.nodes()) if (!node.masked && node.alive) dressMask(node)

      // --- The backwards clock ticks the wrong way ---
      if (this.clockDir < 0) {
        tick -= dt
        if (tick <= 0) {
          tick = 0.42
          sfx.tockBack(0.8)
        }
      }

      // --- The inspector watches you work ---
      if (inspector) {
        const node = inspector.node
        if (updatePassenger(node, dt, time)) {
          node.faceYaw = Math.atan2(p.x - node.x, p.z - node.z)
          if (inspector.note > 0) {
            // He writes it down.
            const was = inspector.note
            inspector.note -= dt
            if (was > 1.5) {
              sfx.scribble(0.4 + 0.6 * clamp01(1 - Math.hypot(p.x - node.x, p.z - node.z) / 12))
              inspector.marks++
              if (Math.hypot(p.x - node.x, p.z - node.z) < 9) ctx.say(node, one(['Noted.', 'Hm. Writing that down.', 'That will be in the report.', 'Interesting choice.']), 1.8)
            }
            const a = node.fig.nodes
            if (a.ArmR1) a.ArmR1.rotation.set(-1.15 + Math.sin(t * 34) * 0.05, 0, 0.5)
            if (a.ArmL1) a.ArmL1.rotation.set(-0.9, 0, -0.2)
          } else {
            const a = node.fig.nodes
            if (a.ArmL1) a.ArmL1.rotation.set(-0.75, 0, -0.2)
          }
        } else inspector = null
      }

      // --- The extra door ---
      if (ev && st && !st.over) {
        if (ev.state === 'wait') {
          if (t >= ev.at && !ctx.busy()) {
            ev.state = 'knock'
            ev.t = 0
            ev.knock = 1.2
            door.visible = true
            leaf.rotation.y = 0
            eyeM.opacity = 0
            ctx.dip(false)
            dust.burst(20, (q) => {
              q.x = O.x + DOOR.x + 0.15
              q.y = Math.random() * 2.2
              q.z = O.z + DOOR.z + (Math.random() - 0.5) * 1.1
              q.vx = 0.2 + Math.random() * 0.4
            })
          }
        } else if (ev.state === 'knock') {
          ev.t += dt
          ev.knock -= dt
          ev.shake = Math.max(0, ev.shake - dt * 2.2)
          if (ev.knock <= 0) {
            ev.knock = rnd(C.door.knock[0], C.door.knock[1])
            ev.shake = 1
            sfx.knock3(0.3 + 0.7 * clamp01(1 - Math.hypot(p.x - DOOR.x, p.z - DOOR.z) / 16))
            ctx.addStress(SHIFT.stress.doorKnock)
            if (!ev.told) {
              ev.told = true
              hud.toast('Something is knocking. That wall never had a door.', 'bad')
            }
          }
          // The leaf jumps in its frame with each knock; the light under it breathes.
          leaf.rotation.y = -Math.abs(Math.sin(ev.shake * 19)) * 0.02 * ev.shake
          const glow = 0.5 + Math.sin(t * 2.2) * 0.25 + ev.shake * 0.6
          sillM.color.setRGB(1, 0.42, 0.18).multiplyScalar(glow * 3)
          sillLight.intensity = glow * 1.4
          if (ev.t > C.door.stay) closeDoor(false)
        } else if (ev.state === 'open') {
          ev.t += dt
          leaf.rotation.y = -smooth(clamp01(ev.t / 0.7)) * 1.7
          eyeM.opacity = clamp01((ev.t - 0.25) / 0.3)
          sillLight.intensity = 3
          if (ev.t > 0.95) {
            closeDoor(true)
            hud.toast('You opened it.', 'bad')
            ctx.crash()
          }
        }
      }
    },
    // Dev: force('door') starts the knocking now; force('blackout' | 'storm' | ...) adds a modifier.
    force(what) {
      if (!on) return false
      if (what === 'door') {
        ev = { state: 'wait', at: 0, t: 0, knock: 0, shake: 0, swing: 0 }
        return true
      }
      if (what === 'doubled' || what === 'backwards') {
        plantCases(ctx.st(), what)
        return true
      }
      if (MODS[what] && !has(what)) {
        mods.push(what)
        if (what === 'inspector') inspector = spawnInspector()
        hud.setMods(mods.map((id) => MODS[id]))
        return true
      }
      return false
    },
    debug: () => ({ on, n, mods, payMul: on ? 1 + C.payStep * Math.max(0, n - 20) : 1, door: ev && { state: ev.state, at: Math.round(ev.at), t: Math.round(ev.t) }, inspector: inspector && { marks: inspector.marks }, cases: ctx.st()?.queue.filter((d) => d.doubled || d.backwards).map((d) => d.cls) ?? [] }),
  }
}
