// The security cameras: "watch what your eyes miss". Sitting down at the camera desk in
// the booth puts the game's own camera on a ceiling mount, so a feed is the real scene,
// live, from somewhere you are not standing. Five feeds, and four things only they show:
//   reflections - everyone in the hall has one in the entrance glass, except the mimic;
//   height      - nobody is looking at the stretched while you watch a screen, so on
//                 camera it stands at its full height;
//   thermal     - (bought once) people glow, the hollow is as cold as the furniture, a
//                 smuggler has a cold block strapped under the shirt;
//   rewind      - (bought once) the last ten seconds again, at tape speed.
// The picture crackles when something that is not a person stands close to the lens.
// index.js owns the consequences; this module owns the panel, the mounts and the fakes.
import './cameras.css'
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import { SHIFT } from '../config.js'
import { sfx } from '../audio.js'

const C = SHIFT.cameras
const IR = SHIFT.screening.room
const HEAT_LAYER = 3
const clamp01 = (v) => Math.max(0, Math.min(1, v))

// Mounts, in room-local metres. `pan` = how far (rad) the head sweeps either side.
const FEEDS = [
  { id: 'doors', name: 'ENTRANCE', pos: [0.5, 3.0, -9.2], look: [0, 1.2, -21], fov: 52, pan: 0.14 }, // low enough that reflections stay inside the door glass
  { id: 'queue', name: 'CHECK-IN HALL', pos: [6.2, 4.1, -20.3], look: [-1.2, 0.9, -9.6], fov: 60, pan: 0.2 },
  { id: 'xray', name: 'X-RAY HALL', pos: [7.9, 3.7, 8.1], look: [-2.4, 0.8, 16.4], fov: 64, pan: 0.2 },
  { id: 'screen', name: 'SCREENING ROOM', pos: [IR.maxX - 0.55, IR.height - 0.5, IR.maxZ - 0.55], look: [SHIFT.screening.chair.x, 1.0, SHIFT.screening.chair.z + 0.3], fov: 66, pan: 0.06 },
  { id: 'gate', name: 'GATE LOUNGE', pos: [20.9, 3.3, 8.5], look: [13.6, 0.8, 16.4], fov: 66, pan: 0.2 },
]

function el(tag, cls, html = '') {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.innerHTML = html
  return e
}

// ctx: { scene, root, O, camera, renderer, hud, player, room, nodes(), freeze(on), clockText(),
//        hasPerk(id), perkPrice(id), buyPerk(id), entranceOpen(), liveScreen (bool: render the desk monitor) }
export function createCameras(ctx) {
  const { scene, root, O, camera, renderer, hud, player, room } = ctx
  const H = SHIFT.hall

  // --- The panel (DOM over the game) ---
  const ui = el('div', 'cam')
  ui.innerHTML = `
    <div class="cam-fx"></div>
    <canvas class="cam-noise" width="160" height="90"></canvas>
    <div class="cam-top"><b></b><span></span><i>REC</i><em></em></div>
    <div class="cam-mid"></div>
    <div class="cam-bar">
      <div class="cam-feeds"></div>
      <div class="cam-tools">
        <button type="button" data-tool="thermal"></button>
        <button type="button" data-tool="rewind"></button>
        <button type="button" data-tool="exit" class="exit">EXIT</button>
      </div>
    </div>`
  document.body.appendChild(ui)
  // Door control + PA: only there while a lockdown is running (ctx.lockdown() -> its panel).
  const ldBox = el('div', 'cam-ld', '<h4>DOORS</h4><div class="cam-doors"></div><h4>PA CHIME <small></small></h4><div class="cam-pa"></div>')
  ui.appendChild(ldBox)
  const doorBox = ldBox.querySelector('.cam-doors')
  const paBox = ldBox.querySelector('.cam-pa')
  const paNote = ldBox.querySelector('small')
  let ldBtns = null
  ldBox.addEventListener('click', (e) => {
    e.stopPropagation()
    const b = e.target.closest('button')
    const p = ctx.lockdown?.()
    if (!b || !p) return
    if (b.dataset.door) p.toggle(b.dataset.door)
    else if (b.dataset.room) p.lure(b.dataset.room)
    doorPanel(true)
  })
  function doorPanel(force = false) {
    const p = ctx.lockdown?.()
    ui.classList.toggle('ld', !!p)
    if (!p) return
    ldAcc = force ? 0 : ldAcc
    if (!ldBtns) {
      ldBtns = { doors: {}, rooms: {} }
      for (const d of p.doors()) {
        const b = el('button', '', `<span>${d.name}</span><b></b>`)
        b.type = 'button'
        b.dataset.door = d.id
        doorBox.appendChild(b)
        ldBtns.doors[d.id] = b
      }
      for (const r of p.rooms()) {
        const b = el('button', '', r.name)
        b.type = 'button'
        b.dataset.room = r.id
        paBox.appendChild(b)
        ldBtns.rooms[r.id] = b
      }
    }
    for (const d of p.doors()) {
      const b = ldBtns.doors[d.id]
      b.className = d.state
      b.lastChild.textContent = d.state === 'open' ? 'OPEN' : d.state === 'shut' ? 'SHUT' : d.state === 'holding' ? `HOLDING ${d.secs}s` : `JAMMED ${d.secs}s`
    }
    const wait = p.paReady()
    paNote.textContent = wait > 0 ? `ready in ${wait}s` : 'ready'
    for (const id in ldBtns.rooms) ldBtns.rooms[id].classList.toggle('wait', wait > 0)
  }
  let ldAcc = 0
  const noise = ui.querySelector('.cam-noise')
  const ng = noise.getContext('2d')
  const topNo = ui.querySelector('.cam-top b')
  const topName = ui.querySelector('.cam-top span')
  const topClock = ui.querySelector('.cam-top em')
  const mid = ui.querySelector('.cam-mid')
  const feedBox = ui.querySelector('.cam-feeds')
  const btnThermal = ui.querySelector('[data-tool="thermal"]')
  const btnRewind = ui.querySelector('[data-tool="rewind"]')
  const feedBtns = FEEDS.map((f, i) => {
    const b = el('button', '', `<b>${i + 1}</b><span>${f.name}</span>`)
    b.type = 'button'
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      select(i)
    })
    feedBox.appendChild(b)
    return b
  })
  btnThermal.addEventListener('click', (e) => {
    e.stopPropagation()
    toggleThermal()
  })
  btnRewind.addEventListener('click', (e) => {
    e.stopPropagation()
    startRewind()
  })
  ui.querySelector('[data-tool="exit"]').addEventListener('click', (e) => {
    e.stopPropagation()
    close()
  })
  for (const ev of ['pointerdown', 'pointerup', 'click']) ui.addEventListener(ev, (e) => e.stopPropagation())

  // --- State ---
  let open = false
  let idx = 0
  let t = 0
  let thermal = false
  let staticK = 0 // 0..1 interference shown
  let staticKick = 0
  let noiseAcc = 0
  let crackle = 0
  let replay = null // { at: seconds back from now, from }
  const frames = [] // ring of { t, list: [node, x, y, z, yaw, sy] }
  let recAcc = 0
  let now = 0
  const hidden = new Set()
  const v = new Vector3()
  const look = new Vector3()

  const owned = (id) => ctx.hasPerk(C[id].perk)
  function labels() {
    btnThermal.innerHTML = owned('thermal') ? `<b>T</b><span>THERMAL ${thermal ? 'ON' : 'OFF'}</span>` : `<b>T</b><span>THERMAL $${ctx.perkPrice(C.thermal.perk)}</span>`
    btnThermal.classList.toggle('on', thermal)
    btnThermal.classList.toggle('locked', !owned('thermal'))
    btnRewind.innerHTML = owned('rewind') ? `<b>Z</b><span>REWIND ${C.rewind.seconds}s</span>` : `<b>Z</b><span>REWIND $${ctx.perkPrice(C.rewind.perk)}</span>`
    btnRewind.classList.toggle('locked', !owned('rewind'))
    feedBtns.forEach((b, i) => b.classList.toggle('on', i === idx))
    topNo.textContent = `CAM ${idx + 1}`
    topName.textContent = FEEDS[idx].name
    ui.classList.toggle('thermal', thermal)
  }
  function buy(id, what) {
    const r = ctx.buyPerk(C[id].perk)
    if (r === 'ok') {
      sfx.approve()
      hud.toast(`${what} installed.`, 'good')
    } else {
      sfx.error()
      hud.toast(`${what} costs $${ctx.perkPrice(C[id].perk)}.`, 'bad')
    }
    labels()
    return r === 'ok'
  }
  function select(i) {
    if (!open) return
    idx = (i + FEEDS.length) % FEEDS.length
    staticKick = 0.28
    sfx.camSwitch()
    labels()
  }
  function toggleThermal() {
    if (!open) return
    if (!owned('thermal') && !buy('thermal', 'Thermal imaging')) return
    thermal = !thermal
    sfx.camThermal(thermal)
    staticKick = 0.2
    labels()
  }
  function startRewind() {
    if (!open || replay) return
    if (!owned('rewind') && !buy('rewind', 'Camera rewind')) return
    if (frames.length < 4) return
    replay = { at: Math.min(C.rewind.seconds, now - frames[0].t) }
    sfx.camRewind()
    staticKick = 0.35
  }
  function openPanel() {
    if (open) return
    open = true
    t = 0
    staticKick = 0.4
    ctx.freeze(true)
    if (document.pointerLockElement) document.exitPointerLock?.()
    ui.classList.add('on')
    sfx.camOn()
    labels()
  }
  function close() {
    if (!open) return
    open = false
    replay = null
    endReplay()
    ui.classList.remove('on')
    camera.layers.disable(HEAT_LAYER)
    ctx.freeze(false)
    sfx.camSwitch()
  }
  window.addEventListener('keydown', (e) => {
    if (!open) return
    const k = e.code
    let hit = true
    if (k === 'Escape') close()
    else if (k === 'ArrowRight' || k === 'KeyD') select(idx + 1)
    else if (k === 'ArrowLeft' || k === 'KeyA') select(idx - 1)
    else if (/^Digit[1-5]$/.test(k)) select(Number(k.slice(5)) - 1)
    else if (k === 'KeyT') toggleThermal()
    else if (k === 'KeyZ') startRewind()
    else hit = false
    if (hit) {
      e.stopPropagation()
      e.preventDefault()
    }
  }, true)

  // --- Reflections in the entrance glass ---
  // A real mirror is too dear, so each person in the hall gets a soft silhouette painted on
  // the glass where their mirror image would appear from wherever the picture is being
  // taken. Whatever copies a face has nothing to show.
  const GLASS_Z = H.minZ + 0.11
  const reflGeo = new PlaneGeometry(1, 1)
  reflGeo.translate(0, 0.5, 0)
  function reflTexture(look) {
    const c = document.createElement('canvas')
    c.width = 48
    c.height = 128
    const g = c.getContext('2d')
    const col = look.colors ?? {}
    g.filter = 'blur(1.6px)'
    g.fillStyle = col.pants ?? '#1f2a44'
    g.fillRect(13, 70, 22, 54)
    g.fillStyle = col.shirt ?? '#3b5f9e'
    g.beginPath()
    g.roundRect(7, 30, 34, 46, 8)
    g.fill()
    g.fillStyle = col.skin ?? '#e0ac69'
    g.beginPath()
    g.roundRect(13, 4, 22, 26, 7)
    g.fill()
    g.fillStyle = col.hair ?? '#2b1a10' // the back of the head faces the glass
    g.beginPath()
    g.roundRect(12, 3, 24, 20, 7)
    g.fill()
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    return tex
  }
  function reflections() {
    camera.getWorldPosition(v)
    const cz = v.z - O.z
    const cx = v.x - O.x
    const cy = v.y - O.y
    const shut = 1 - clamp01(ctx.entranceOpen() * 1.6)
    for (const n of ctx.nodes()) {
      let m = n.refl
      const ok = n.alive && n.dissolve <= 0 && n.z > H.minZ + 0.4 && n.z < H.minZ + 13 && cz > H.minZ + 0.6 && shut > 0.05 && n.data.tests?.cam !== 'noReflection'
      if (!ok) {
        if (m) m.visible = false
        continue
      }
      if (!m) {
        m = n.refl = new Mesh(reflGeo, new MeshBasicMaterial({ map: reflTexture(n.data.look), transparent: true, opacity: 0, depthWrite: false, color: '#8fa0b8' }))
        m.userData.dynamic = true
        m.renderOrder = 4
        root.add(m)
      }
      // The mirror image sits as far behind the glass as the person stands in front of it;
      // where the sight line to it crosses the glass is where the reflection is drawn.
      const d = n.z - H.minZ
      const c0 = cz - H.minZ
      const k = c0 / (c0 + d)
      const gx = cx + (n.x - cx) * k
      const gy = cy + (0 - cy) * k
      const head = n.fig.userData.head
      const h = (head ? head.getWorldPosition(look).y - O.y + 0.46 : 1.85) * k
      const inGlass = Math.abs(gx) < 1.42 && gy > -0.05 && gy + h < 2.75
      m.visible = inGlass
      if (!inGlass) continue
      m.position.set(gx, gy, GLASS_Z)
      m.scale.set(h * 0.42, h, 1)
      m.material.opacity = 0.5 * shut * clamp01(1.25 - d / 13)
    }
  }

  // --- Thermal: heat blobs on their own layer ---
  const heatMats = {}
  const heat = (hex) => (heatMats[hex] ??= new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(1.6), toneMapped: false }))
  const haloMat = new MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0.11, blending: AdditiveBlending, depthWrite: false })
  const coldMat = new MeshBasicMaterial({ color: '#0a1a66', toneMapped: false })
  const ball = new SphereGeometry(0.5, 12, 8)
  const cube = new BoxGeometry(1, 1, 1)
  function heatBlob(n) {
    const kind = n.data.tests?.heat ?? 'warm'
    const g = new Group()
    g.userData.dynamic = true
    n.heat = g
    if (kind === 'cold') return g // nothing in there to be warm
    const head = n.fig.userData.head
    const hy = head ? head.getWorldPosition(v).y - n.g.getWorldPosition(look).y : 1.4
    const hot = kind === 'hot'
    const add = (geo, mat, x, y, z, sx, sy, sz) => {
      const m = new Mesh(geo, mat)
      m.position.set(x, y, z)
      m.scale.set(sx, sy, sz)
      m.layers.set(HEAT_LAYER)
      g.add(m)
    }
    add(ball, heat(hot ? '#ffffff' : '#ffe9a0'), 0, hy + 0.2, 0, 0.46, 0.5, 0.46)
    add(cube, heat(hot ? '#ffd24a' : '#ffa51f'), 0, hy * 0.78, 0, 0.56, hy * 0.44, 0.34)
    add(cube, heat('#ff6a14'), 0, hy * 0.28, 0, 0.44, hy * 0.56, 0.3)
    for (const s of [-1, 1]) add(cube, heat('#ff7f1a'), s * 0.36, hy * 0.72, 0, 0.16, hy * 0.5, 0.2)
    add(ball, haloMat, 0, hy * 0.62, 0, 1.25, hy * 1.5, 1.0)
    // A smuggler's package is cold where a belly should be warm.
    if (kind === 'package') add(cube, coldMat, 0, hy * 0.7, 0, 0.36, 0.26, 0.4)
    n.g.add(g)
    return g
  }
  function heatPass() {
    const on = open && thermal
    if (on) camera.layers.enable(HEAT_LAYER)
    else camera.layers.disable(HEAT_LAYER)
    if (!on) return
    for (const n of ctx.nodes()) {
      if (!n.heat) heatBlob(n)
      n.heat.visible = n.dissolve <= 0
    }
  }

  // --- Rewind: positions only, replayed at tape speed ---
  function record(dt) {
    now += dt
    recAcc += dt
    if (recAcc < C.rewind.step) return
    recAcc = 0
    const list = []
    for (const n of ctx.nodes()) list.push([n, n.g.position.x, n.g.position.y, n.g.position.z, n.g.rotation.y, n.fig.scale.y])
    frames.push({ t: now, list })
    while (frames.length && now - frames[0].t > C.rewind.seconds + 1) frames.shift()
  }
  function endReplay() {
    for (const n of hidden) n.g.visible = true
    hidden.clear()
    mid.classList.remove('on')
  }
  function playback(dt) {
    replay.at -= dt * C.rewind.speed
    if (replay.at <= 0) {
      replay = null
      endReplay()
      staticKick = 0.25
      sfx.camSwitch()
      return
    }
    const want = now - replay.at
    let f = frames[0]
    for (const fr of frames) if (fr.t <= want) f = fr
    const seen = new Set()
    for (const [n, x, y, z, yaw, sy] of f.list) {
      if (!n.alive) continue
      seen.add(n)
      n.g.position.set(x, y, z)
      n.g.rotation.y = yaw
      n.fig.scale.y = sy
    }
    // Whoever was not there yet is not in the old picture.
    for (const n of ctx.nodes()) {
      const show = seen.has(n)
      if (!show && n.g.visible) {
        n.g.visible = false
        hidden.add(n)
      } else if (show && hidden.has(n)) {
        n.g.visible = true
        hidden.delete(n)
      }
    }
    mid.textContent = `REPLAY  -${replay.at.toFixed(1)}s`
    mid.classList.add('on')
  }

  // --- Interference ---
  function interference(dt) {
    const f = FEEDS[idx]
    let near = 0
    for (const n of ctx.nodes()) {
      if (!n.data.anomaly || n.dissolve > 0) continue
      const d = Math.hypot(n.x - f.pos[0], n.z - f.pos[2])
      near = Math.max(near, clamp01(1 - d / C.staticRange))
    }
    staticKick = Math.max(0, staticKick - dt)
    const want = Math.max(near * 0.65, staticKick > 0 ? 0.85 : 0, replay ? 0.22 : 0, thermal ? 0.03 : 0.014)
    staticK += (want - staticK) * Math.min(1, dt * 9)
    crackle -= dt
    if (near > 0.25 && crackle <= 0) {
      crackle = 0.5 + Math.random() * 0.9
      sfx.camStatic(near)
    }
    noiseAcc += dt
    if (noiseAcc > 0.07) {
      noiseAcc = 0
      const w = noise.width
      const h = noise.height
      const img = ng.createImageData(w, h)
      const d = img.data
      const tear = Math.random() < staticK * 0.6 ? Math.floor(Math.random() * h) : -1
      for (let y = 0; y < h; y++) {
        const band = tear >= 0 && Math.abs(y - tear) < 4
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4
          const r = Math.random()
          const a = band ? 230 : r < staticK * 0.55 ? 150 + r * 200 : 0
          d[i] = d[i + 1] = d[i + 2] = 200 + r * 55
          d[i + 3] = a
        }
      }
      ng.putImageData(img, 0, 0)
      noise.style.opacity = String(Math.min(1, 0.18 + staticK))
    }
  }

  // --- The wall screen over the camera desk: a small live picture, cycling feeds ---
  const live = ctx.liveScreen ? new WebGLRenderTarget(320, 172) : null
  const liveCam = new PerspectiveCamera(60, 320 / 172, 0.1, 80)
  let liveAcc = 0
  let liveIdx = 0
  let liveSwap = 0
  if (live) {
    live.texture.colorSpace = SRGBColorSpace
    room.camScreen.mat.map = live.texture
    room.camScreen.mat.needsUpdate = true
  }
  function pose(cam, f, sweep) {
    v.set(O.x + f.pos[0], O.y + f.pos[1], O.z + f.pos[2])
    look.set(O.x + f.look[0], O.y + f.look[1], O.z + f.look[2]).sub(v)
    const a = Math.sin(sweep) * f.pan
    const x = look.x * Math.cos(a) - look.z * Math.sin(a)
    const z = look.x * Math.sin(a) + look.z * Math.cos(a)
    cam.position.copy(v)
    cam.lookAt(v.x + x, v.y + look.y, v.z + z)
  }
  function wallScreen(dt) {
    if (!live || open) return
    liveAcc += dt
    liveSwap += dt
    if (liveSwap > 4) {
      liveSwap = 0
      liveIdx = (liveIdx + 1) % FEEDS.length
    }
    if (liveAcc < 0.3) return
    liveAcc = 0
    // Only when you are in the booth to see it.
    const px = player.position.x - O.x
    const pz = player.position.z - O.z
    if (Math.abs(px) > 9 || Math.abs(pz) > 7) return
    if (ctx.wallVisible && !ctx.wallVisible()) return // the desk screen is not in view: skip the extra pass
    const f = FEEDS[liveIdx]
    pose(liveCam, f, t * 0.25 + liveIdx)
    liveCam.fov = f.fov
    liveCam.updateProjectionMatrix()
    const au = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    const draw = () => {
      renderer.setRenderTarget(live)
      renderer.render(scene, liveCam)
      renderer.setRenderTarget(null)
    }
    if (ctx.renderFrom) ctx.renderFrom(liveCam.position, draw)
    else draw()
    renderer.shadowMap.autoUpdate = au
  }

  return {
    get open() {
      return open
    },
    get thermal() {
      return open && thermal
    },
    openPanel,
    close,
    select,
    // Which feed is up, a burst of static, and where a camera hangs (for things that live on the tape).
    get feed() {
      return FEEDS[idx].id
    },
    kick(s = 0.3) {
      staticKick = Math.max(staticKick, s)
    },
    number: (id) => FEEDS.findIndex((f) => f.id === id) + 1,
    mount: (id) => FEEDS.find((f) => f.id === id).pos,
    reset() {
      if (open) close()
      thermal = false
      replay = null
      endReplay()
      frames.length = 0
      now = 0
      idx = 0
      camera.layers.disable(HEAT_LAYER)
    },
    // Early in the frame: put the game's camera on the mount.
    apply(dt) {
      t += dt
      if (!open) return
      const f = FEEDS[idx]
      pose(camera, f, t * 0.22)
      if (Math.abs(camera.fov - f.fov) > 0.01) {
        camera.fov = f.fov
        camera.updateProjectionMatrix()
      }
      topClock.textContent = ctx.clockText()
    },
    // Thermal imaging is faked with light: the room goes dark and blue, the heat blobs
    // (unlit, on their own layer) are what is left glowing. Call after the room's light pass.
    applyLights(hemi, sun, roomLights, lightMats) {
      if (!(open && thermal)) return
      for (const l of roomLights) l.light.intensity *= 0.07
      for (const m of lightMats) m.color.multiplyScalar(0.12)
      hemi.intensity = 0.5
      hemi.color.set('#2438ff')
      sun.intensity = 0.03
      scene.environmentIntensity = 0.02
    },
    // Late in the frame, after everyone has moved.
    late(dt) {
      record(dt)
      reflections()
      heatPass()
      if (open) {
        if (replay) playback(dt)
        interference(dt)
        ldAcc += dt
        if (ldAcc > 0.2) {
          ldAcc = 0
          doorPanel()
        }
        if (ctx.powered && !ctx.powered()) {
          close()
          hud.toast('The monitors go dark. No power.', 'bad')
        }
      }
      wallScreen(dt)
    },
    debug: () => ({ open, idx, feed: FEEDS[idx].id, thermal, replay: replay && replay.at, frames: frames.length, staticK }),
  }
}
