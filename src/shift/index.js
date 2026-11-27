// The night shift at the check-in counter: its own Scene (room + passenger
// hall), lights and reflections, two check-in stations, the passenger queue,
// the six-step check-in procedure, anomalies and how they are dealt with
// (taser, lockdown, or a nasty surprise if one is let through), random scares,
// the stress meter and the shift's pay. main.js swaps this scene in when a
// shift zone launches and calls update() each frame while it is active.
import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  BoxGeometry,
  MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Raycaster,
  Scene,
  SpriteMaterial,
  Sprite,
  CanvasTexture,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { AIRPORT_NAME, SHIFT } from '../config.js'
import * as S from '../game/state.js'
import { sfx, addLoop, setTension } from '../audio.js'
import { segmentClear } from '../physics.js'
import { bakeStatic } from '../lobby/kit.js'
import { createEmitter } from '../lobby/particles.js'
import { buildFigure } from '../lobby/figure.js'
import { buildRoom } from './room.js'
import { createSecurity } from './security.js'
import { createStation } from './station.js'
import { PHOTO_LAYER, makePassenger, removePassenger, spawnPassenger, startDissolve, updatePassenger, walkTo } from './passengers.js'
import { buildSoda, buildTaser, createArc, createViewmodel } from './gear.js'
import { createShiftHud, rankFor } from './hud.js'
import * as P from './paint.js'

const STEP_TOTAL = 6
const DOOR = { x: 0, z: -20 }
const QUEUE = { x: 0, z: -13.6 }

export function createShift({ renderer, camera, preset, thumbs, player, isFirstPerson, onExit }) {
  const O = SHIFT.origin
  const OV = new Vector3(O.x, O.y, O.z)
  const airport = AIRPORT_NAME.join(' ')
  const scene = new Scene()
  scene.background = new Color('#07090f')
  const root = new Group()
  root.position.copy(OV)
  scene.add(root)
  const toWorld = (v, out = new Vector3()) => out.copy(v).add(OV)

  // --- Light: image-based fill from a neutral room, warm-white fluorescent points, one shadow caster ---
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.28
  pmrem.dispose()
  const hemi = new HemisphereLight('#fff4e0', '#2b3048', 0.55)
  scene.add(hemi)
  const sun = new DirectionalLight('#fff6e6', 0.9)
  sun.position.set(O.x + 2, 14, O.z + 3)
  sun.target.position.set(O.x, 0, O.z - 3)
  sun.castShadow = preset.shadows
  sun.shadow.mapSize.set(preset.shadowMap, preset.shadowMap)
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 14, bottom: -14, near: 2, far: 30 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)

  const room = buildRoom(root, { preset })
  const stations = SHIFT.stations.map((_, i) => createStation(root, i, { M: room.materials, deskY: room.deskY, ledgeY: room.ledgeY, airport }))

  const budget = preset.shadows ? (preset.bloom ? 6 : 4) : 2
  const roomLights = []
  const order = [1, 4, 0, 2, 3, 5] // the two over the windows first
  for (const i of order.slice(0, budget)) {
    const p = room.panels[i]
    const l = new PointLight('#fff1dc', budget >= 6 ? 7 : 10, 11, 1.4)
    l.position.set(O.x + p.x, p.y, O.z + p.z)
    scene.add(l)
    roomLights.push({ light: l, base: l.intensity })
  }
  for (const p of room.hallPanels.slice(0, preset.shadows ? 2 : 1)) {
    const l = new PointLight('#e8f0ff', 14, 16, 1.4)
    l.position.set(O.x + p.x * 0.5, p.y, O.z + p.z)
    scene.add(l)
    roomLights.push({ light: l, base: l.intensity, hall: true })
  }
  for (const l of room.hall.lights) roomLights.push({ light: l, base: l.intensity, hall: true })
  const flashLight = new PointLight('#ffffff', 0, 7, 1.6)
  scene.add(flashLight)
  const scareLight = new PointLight('#ff2020', 0, 6, 1.5)
  scene.add(scareLight)

  // Clock + door + cooler hit boxes, the taser on its dock, things that move.
  room.clock.hourHand.parent.userData.dynamic = true
  const dockTaser = buildTaser()
  dockTaser.scale.setScalar(1.8)
  dockTaser.rotation.set(Math.PI / 2, 0, Math.PI / 2)
  dockTaser.position.set(0, 0.02, 0.09)
  room.taser.dock.add(dockTaser)

  const baked = bakeStatic(root)
  if (import.meta.env.DEV) console.info(`[shift] baked ${baked.before} static meshes into ${baked.after}`)

  const hitMat = new MeshBasicMaterial({ visible: false })
  const globalHits = {}
  const ghit = (id, w, h, d, x, y, z, anchor) => {
    const m = new Mesh(new BoxGeometry(w, h, d), hitMat)
    m.position.set(x, y, z)
    m.userData.hitId = id
    root.add(m)
    globalHits[id] = { mesh: m, anchor: toWorld(anchor ?? new Vector3(x, y + h / 2, z)) }
  }
  const R = SHIFT.room
  ghit('dock', 0.3, 0.8, 0.7, R.maxX - 0.15, 1.6, 2.4)
  ghit('cooler', 0.9, 1.9, 0.9, R.maxX - 0.42, 0.95, -3.1, new Vector3(R.maxX - 0.8, 1.5, -3.1))
  ghit('lock', 0.3, 1.0, 0.7, R.maxX - 0.15, 1.5, -4.7, new Vector3(R.maxX - 0.2, 1.3, -4.7))
  const exitDoor = room.exitDoor
  const xa = exitDoor.anchor
  ghit('door', 1.3, 2.2, 0.5, xa.x, 1.1, R.maxZ + 0.15, new Vector3(xa.x, xa.y, xa.z))

  // --- Cameras for the desk monitor (live) and the check-in photo ---
  const feedRT = new WebGLRenderTarget(320, 240)
  feedRT.texture.colorSpace = SRGBColorSpace
  const photoRT = new WebGLRenderTarget(320, 240)
  photoRT.texture.colorSpace = SRGBColorSpace
  const feedCam = new PerspectiveCamera(30, 4 / 3, 0.05, 40)
  const photoCam = new PerspectiveCamera(28, 4 / 3, 0.05, 40)
  photoCam.layers.enable(PHOTO_LAYER)

  // --- Particles ---
  const W = (x, y, z) => ({ x: O.x + x, y: O.y + y, z: O.z + z })
  const emitters = []
  const emit = (opts) => {
    const e = createEmitter(scene, opts)
    emitters.push(e)
    return e
  }
  // Dust motes hanging in the fluorescent light.
  emit({ count: 90, texture: 'dot', life: [5, 9], size: [0.02, 0.045], color: '#fff6e0', alpha: 0.5, fadeIn: 0.3, fadeOut: 0.3, twinkle: 0.15, spawn: (p) => {
    p.x = O.x + R.minX + 1 + Math.random() * (R.maxX - R.minX - 2)
    p.y = 0.4 + Math.random() * 3.4
    p.z = O.z + R.minZ + 1 + Math.random() * (R.maxZ - R.minZ - 2)
    p.vx = (Math.random() - 0.5) * 0.06
    p.vy = (Math.random() - 0.5) * 0.03
    p.vz = (Math.random() - 0.5) * 0.06
  } })
  // Steam over the coffee mug and the coffee machine.
  for (const src of [room.mugTop, room.coffeeTop]) {
    const w = W(src.x, src.y, src.z)
    emit({ count: 16, texture: 'dot', additive: false, life: [1.6, 2.6], size: [0.05, 0.1], color: '#f2f4f8', alpha: 0.22, fadeIn: 0.2, fadeOut: 0.6, sizeOverLife: (u) => 0.6 + u * 1.8, spawn: (p) => {
      p.x = w.x + (Math.random() - 0.5) * 0.04
      p.y = w.y
      p.z = w.z + (Math.random() - 0.5) * 0.04
      p.vy = 0.12 + Math.random() * 0.08
      p.vx = (Math.random() - 0.5) * 0.03
    }, step: (p, dt, time) => {
      p.vx += Math.sin(time * 2 + p.seed) * 0.02 * dt
    } })
  }
  const sparks = emit({ count: 160, continuous: false, texture: 'spark', life: [0.4, 0.9], size: [0.05, 0.12], gravity: -9, drag: 0.6, fadeIn: 0.01, fadeOut: 0.5, color: '#ffd68a' })
  const zap = emit({ count: 120, continuous: false, texture: 'spark', life: [0.2, 0.5], size: [0.05, 0.12], gravity: -3, drag: 2, fadeIn: 0.01, fadeOut: 0.5, color: '#8fe0ff' })
  const ash = emit({ count: 220, continuous: false, texture: 'dot', additive: false, life: [0.9, 1.8], size: [0.06, 0.16], gravity: 1.2, drag: 1.5, fadeIn: 0.05, fadeOut: 0.6, color: '#14060a', alpha: 0.9 })
  const embers = emit({ count: 120, continuous: false, texture: 'spark', life: [0.6, 1.3], size: [0.06, 0.14], gravity: 1.5, drag: 1.2, fadeIn: 0.02, fadeOut: 0.5, color: '#ff2a2a' })
  const glints = emit({ count: 80, continuous: false, texture: 'spark', life: [0.5, 1.0], size: [0.1, 0.2], gravity: -2, drag: 2, fadeIn: 0.02, fadeOut: 0.6, color: '#7dff9a' })
  const burst = (e, n, x, y, z, speed = 2, up = 1) => e.burst(n, (p) => {
    const a = Math.random() * Math.PI * 2
    const s = speed * (0.4 + Math.random() * 0.8)
    p.x = x
    p.y = y
    p.z = z
    p.vx = Math.cos(a) * s
    p.vz = Math.sin(a) * s
    p.vy = up * (0.5 + Math.random() * 2)
  })
  // Exit door: a puff of floor dust kicked up by the swing / slam.
  const doorDust = emit({ count: 90, continuous: false, texture: 'dot', additive: false, life: [0.7, 1.5], size: [0.05, 0.13], gravity: 0.25, drag: 2.4, fadeIn: 0.05, fadeOut: 0.7, color: '#cfc5b0', alpha: 0.4, sizeOverLife: (u) => 0.7 + u * 1.6 })
  const doorPuff = (n, swing) => {
    const zDoor = O.z + R.maxZ + 0.15
    doorDust.burst(n, (p) => {
      p.x = O.x + xa.x + (Math.random() - 0.5) * 1.2
      p.y = 0.03 + Math.random() * 0.08
      p.z = zDoor + (Math.random() - 0.5) * 0.3
      p.vx = (Math.random() - 0.5) * 0.9
      p.vy = 0.1 + Math.random() * 0.35
      p.vz = (swing ? 0.4 : -0.9) * (0.4 + Math.random())
    })
  }
  exitDoor.fx.onOpen = () => {
    sfx.doorOpen()
    doorPuff(14, true)
  }
  exitDoor.fx.onClose = () => sfx.doorClose()
  exitDoor.fx.onShut = () => {
    sfx.doorShut()
    doorPuff(26, false)
  }
  // X-ray hall: cyan motes trailing the body-scan beam, grey dust (bag drop, ceiling hole).
  const scanMotes = emit({ count: 140, continuous: false, texture: 'spark', life: [0.4, 0.9], size: [0.03, 0.07], gravity: 0, drag: 1.5, fadeIn: 0.05, fadeOut: 0.6, color: '#7fe3ff' })
  const hallDust = emit({ count: 60, continuous: false, texture: 'dot', additive: false, life: [1.2, 2.4], size: [0.03, 0.07], gravity: -0.1, drag: 0.8, fadeIn: 0.1, fadeOut: 0.6, color: '#b9b4a8', alpha: 0.45, sizeOverLife: (u) => 0.8 + u })
  for (const e of emitters) e.setVisible(false)

  // Hum loops: the tubes, the cooler compressor, the security console.
  const loops = []

  const arc = createArc(scene)
  const viewmodel = createViewmodel(camera)
  viewmodel.root.visible = false

  // Speech bubble sprite (one, follows whoever is talking).
  const bubbleC = P.canvas(768, 160)
  const bubbleTex = new CanvasTexture(bubbleC)
  bubbleTex.colorSpace = SRGBColorSpace
  const bubble = new Sprite(new SpriteMaterial({ map: bubbleTex, transparent: true, depthWrite: false }))
  bubble.scale.set(2.4, 0.5, 1)
  bubble.visible = false
  let bubbleT = 0

  // --- HUD ---
  const hud = createShiftHud({
    thumbs,
    onInteract: () => interact(),
    onSlot: (id) => selectSlot(id),
    onUse: () => use(),
    onCloseView: () => {
      if (cur && cur.step === 3 && cur.scanned && !cur.viewed) {
        cur.viewed = true
        setStep(4)
      }
    },
    onLeave: () => leave(),
  })

  // --- X-ray screening (the hall behind the staff door) ---
  let secHud = false
  let lastObjective = null
  const security = createSecurity(room.hall, {
    root,
    O,
    sfx,
    hud,
    player,
    airport,
    addLoop,
    emitters: { glints, sparks, ash, scanMotes, dust: hallDust },
    say: (node, text, hold) => say(node, text, hold),
    pay: (n, why) => pay(n, why),
    addStress: (v) => addStress(v),
    payRates: SHIFT.security.pay,
    isTutorial: () => st?.n === 1,
    scheduleScare: (data) => {
      scare = { at: time + 5 + Math.random() * 4, data }
    },
    onCaught: (why) => {
      st.caught++
      st.letThrough = Math.max(0, st.letThrough - 1)
      pay(SHIFT.pay.catch, why)
      addStress(SHIFT.stress.caught)
    },
    onMistake: (why, k = 1) => {
      st.mistakes++
      addStress(SHIFT.stress.wrongTase * 0.5 * k)
      pay(Math.round(SHIFT.security.pay.mistake * k), why)
    },
    objective: (title, text, step, label = '') => {
      secHud = true
      hud.setObjective(title, text, step, STEP_TOTAL, false, label)
    },
    release: () => {
      secHud = false
      if (lastObjective) hud.setObjective(...lastObjective)
    },
  })

  // --- State ---
  let st = null
  let cur = null // { node, station, step, scanned, viewed, photo, printed, photoImg, idImg }
  let waiting = null // a node standing in the queue
  let time = 0
  let elapsed = 0
  const raycaster = new Raycaster()
  const center = new Vector2(0, 0)
  const tmp = new Vector3()
  const tmp2 = new Vector3()
  const eye = new Vector3()
  let target = null // { id, station?, anchor, prompt }
  let ledShown = -1
  let taserLabelState = ''
  let lightsOff = 0
  let flicker = 0
  let nextEvent = 0
  let scare = null // pending jumpscare { at, data }
  let scareFig = null
  let lockT = 0

  function resetState(n, hard) {
    const count = SHIFT.passengers(n)
    const chance = SHIFT.anomalyChance(n) * (hard ? 1.6 : 1)
    const seed0 = (Date.now() % 100000) * 7 + n * 131
    const list = []
    for (let i = 0; i < count; i++) {
      let anomaly = Math.random() < chance
      let tells = null
      if (n === 1) {
        // The first shift teaches the game: a normal passenger, then an obvious one.
        anomaly = i === 1
        tells = anomaly ? ['photo', 'stare'] : null
      }
      list.push(makePassenger(seed0 + i * 977, { anomaly, tells }))
    }
    if (n > 1 && !list.some((p) => p.anomaly)) list[1 + Math.floor(Math.random() * (count - 1))] = makePassenger(seed0 + 55, { anomaly: true })
    list.forEach((p, i) => {
      p.window = (i % 2) + 1
    })
    st = {
      n,
      hard,
      total: count,
      queue: list,
      handled: 0,
      checkedIn: 0,
      caught: 0,
      mistakes: 0,
      letThrough: 0,
      earned: 0,
      lost: 0,
      stress: 6,
      inv: { taser: false, soda: false },
      equipped: null,
      holding: null,
      taserReadyAt: 0,
      over: false,
      endAt: 0,
      clockMin: SHIFT.startHour * 60,
      stationTurn: 0,
      idleSince: 0,
    }
  }

  // --- Helpers ---
  const stationOf = (i) => stations[i]
  function pay(n, why) {
    if (n > 0) {
      const got = S.addCash(n)
      st.earned += got
      hud.toast(`${why}  +$${got}`, 'good')
    } else if (n < 0) {
      const took = S.deductCash(-n)
      st.lost += took
      hud.toast(`${why}  -$${took}`, 'bad')
    }
  }
  function addStress(v) {
    st.stress = Math.max(0, Math.min(100, st.stress + v))
  }
  function setObjective(title, text, step, warn = false) {
    lastObjective = [title, text, step, STEP_TOTAL, warn]
    if (!secHud) hud.setObjective(title, text, step, STEP_TOTAL, warn)
  }
  function windowName(station) {
    return `window ${station.index + 1}`
  }
  function say(node, text, hold) {
    const rough = !!node?.data.anomaly?.tells.includes('voice')
    hud.say('Passenger', text, { voice: node?.data.voice ?? 1, rough, hold })
    if (node) {
      P.paintBubble(bubbleC, text.length > 34 ? `${text.slice(0, 32)}…` : text)
      bubbleTex.needsUpdate = true
      node.g.add(bubble)
      bubble.position.set(0, 2.45, 0)
      bubble.visible = true
      bubbleT = 3.5
    }
  }

  // What the X-ray hall finds on a normal passenger (shift 1 is always clean).
  function secKind() {
    if (st.n <= 1) return 'clean'
    const r = Math.random()
    if (r < SHIFT.security.contraband(st.n)) return 'contraband'
    if (r < SHIFT.security.contraband(st.n) + SHIFT.security.concealed(st.n)) return 'item'
    return 'clean'
  }

  // --- Passenger flow ---
  function spawnWaiting() {
    if (waiting || !st.queue.length) return
    const data = st.queue.shift()
    const node = spawnPassenger(root, data, DOOR)
    waiting = node
    walkTo(node, [QUEUE], () => {
      node.faceYaw = 0
      node.inQueue = true
      if (!cur) callNext()
    })
  }

  function callNext() {
    if (cur || !waiting || !waiting.inQueue || st.over) return
    const node = waiting
    waiting = null
    node.inQueue = false
    const station = stationOf(st.stationTurn % stations.length)
    st.stationTurn++
    station.reset()
    cur = { node, station, step: 1, arrived: false, greeted: false, scanned: false, viewed: false, photo: false, printed: false, taken: false, resolved: false }
    node.data.window = station.index + 1
    setObjective('Check in the passenger', `A passenger is heading to ${windowName(station)}. Meet them at the check-in desk.`, 1)
    walkTo(node, [station.queueApproach, station.spot], () => {
      node.faceYaw = 0
      cur.arrived = true
      cur.arrivedAt = time
      sfx.bell()
      station.setFeed('live', feedRT.texture)
      station.paintTerminal({ p: node.data, scanned: false })
    })
    setTimeout(spawnWaiting, 2500)
  }

  function greet() {
    const node = cur.node
    cur.greeted = true
    say(node, node.data.lines.greet)
    if (node.data.anomaly) setTimeout(() => sfx.whisper(), 900)
    setTimeout(() => {
      if (!cur || cur.node !== node || cur.resolved) return
      sfx.slide()
      cur.station.setCardTexture(cardCanvas(node.data))
      cur.station.slideCardIn(() => {
        if (!cur || cur.node !== node || cur.resolved) return
        setStep(2)
      })
    }, 1400)
  }

  const idCanvases = new Map()
  function cardCanvas(p) {
    if (!idCanvases.has(p)) idCanvases.set(p, P.paintIdCard(p, AIRPORT_NAME[0]))
    return idCanvases.get(p)
  }

  function setStep(n) {
    if (!cur) return
    cur.step = n
    const w = windowName(cur.station)
    const T = 'Check in the passenger'
    if (n === 2) setObjective(T, 'Grab their ID card off the front desk.', 2)
    else if (n === 3) setObjective(T, cur.scanned ? 'Check the screen: does the ID match the booking and their face?' : 'Insert the ID card into the scanner.', 3)
    else if (n === 4) setObjective(T, 'Take their photo with the desk camera.', 4)
    else if (n === 5) setObjective(T, cur.printed ? 'Take the boarding pass from the printer.' : 'Print their boarding pass.', 5)
    else if (n === 6) setObjective(T, `Hand the boarding pass to the passenger at ${w}.`, 6)
  }

  // A passenger leaves through the entrance and is removed.
  function sendAway(node, delay = 0) {
    setTimeout(() => {
      if (!node.alive) return
      walkTo(node, [{ x: node.x * 0.5, z: -10.5 }, { x: 0.6, z: -15 }, DOOR], () => removePassenger(node))
    }, delay)
  }

  // Ends the current passenger: outcome = approved | caught | lockdown | wrongTase | wrongLock
  function resolve(outcome) {
    if (!cur || cur.resolved) return
    cur.resolved = true
    const { node, station } = cur
    const anomaly = !!node.data.anomaly
    st.handled++
    st.holding = null
    if (outcome === 'approved') {
      if (anomaly) {
        // It got past the desk; the X-ray hall is the last chance to catch it.
        st.letThrough++
      } else {
        st.checkedIn++
        pay(SHIFT.pay.checkIn, 'Check-in complete')
        sfx.approve()
        burst(glints, 26, O.x + station.x, 1.6, O.z + R.minZ + 0.3, 1.5, 1)
      }
      say(node, node.data.lines.thanks, 2)
      sendAway(node, 1200)
      security.enqueue(node.data, { delay: 7, kind: secKind() })
    } else if (outcome === 'caught' || outcome === 'lockdown') {
      st.caught++
      pay(outcome === 'caught' ? SHIFT.pay.catch : SHIFT.pay.lockdown, outcome === 'caught' ? 'Anomaly contained!' : 'Anomaly sealed out!')
      addStress(SHIFT.stress.caught)
    } else {
      st.mistakes++
      addStress(outcome === 'wrongTase' ? SHIFT.stress.wrongTase : SHIFT.stress.wrongTase * 0.6)
      pay(SHIFT.pay.wrongTase, outcome === 'wrongTase' ? 'You tased an innocent passenger' : 'False alarm')
      sendAway(node, 1800)
    }
    station.hideCard()
    station.hidePass()
    setTimeout(() => {
      station.setFeed('none')
      station.paintTerminal({})
    }, 1600)
    const done = st.handled >= st.total
    cur = null
    if (done) {
      setObjective('Shift almost over', 'That was the last check-in. Finish the X-ray line, then hang tight...', STEP_TOTAL)
    } else {
      setObjective('Check in the passenger', 'Next passenger, please. They will come to the next free window.', 1)
      setTimeout(() => {
        if (!st.over) callNext()
      }, 2200)
    }
  }

  // --- Interactions ---
  function enabledTargets() {
    const out = []
    if (!st.inv.taser) out.push({ id: 'dock', mesh: globalHits.dock.mesh, anchor: globalHits.dock.anchor, prompt: 'Take Taser' })
    if (!st.inv.soda) out.push({ id: 'cooler', mesh: globalHits.cooler.mesh, anchor: globalHits.cooler.anchor, prompt: 'Grab Soda' })
    out.push({ id: 'lock', mesh: globalHits.lock.mesh, anchor: globalHits.lock.anchor, prompt: 'Lockdown' })
    out.push({ id: 'door', mesh: globalHits.door.mesh, anchor: globalHits.door.anchor, prompt: exitDoor.isOpen ? 'Close Door' : 'Open Door' })
    for (const t of security.targets()) out.push(t)
    for (const s of stations) out.push({ id: 'bell', station: s, mesh: s.hits.bell, anchor: toWorld(s.anchors.bell, new Vector3()), prompt: 'Ring Bell', rayOnly: true })
    if (cur && !cur.resolved && cur.greeted) {
      const s = cur.station
      const t = (id, prompt) => out.push({ id, station: s, mesh: s.hits[id], anchor: toWorld(s.anchors[id], new Vector3()), prompt })
      if (cur.step === 2) t('card', 'Take ID')
      if (cur.step === 3 && !cur.scanned) t('scanner', 'Scan ID')
      if (cur.scanned) t('monitor', 'View Screen')
      if (cur.step === 4) t('camera', 'Take Photo')
      if (cur.step === 5) t('printer', cur.printed ? 'Take Pass' : 'Print Pass')
      if (cur.step === 6) t('window', 'Give Pass')
    }
    return out
  }

  function pickTarget() {
    if (hud.isViewOpen() || st.over) return null
    const list = enabledTargets()
    camera.getWorldPosition(tmp)
    eye.set(player.position.x, player.position.y + 1.6, player.position.z)
    raycaster.setFromCamera(center, camera)
    raycaster.far = 40
    raycaster.layers.set(0)
    const meshes = list.map((t) => t.mesh)
    const hits = raycaster.intersectObjects(meshes, false)
    for (const h of hits) {
      if (h.point.distanceTo(eye) > SHIFT.reach) continue
      return list.find((t) => t.mesh === h.object)
    }
    // Fallback: the closest target near the crosshair within reach.
    camera.getWorldDirection(tmp2)
    let best = null
    let bestA = 0.22
    for (const t of list) {
      if (t.rayOnly || t.anchor.distanceTo(eye) > SHIFT.reach) continue
      const d = tmp.copy(t.anchor).sub(camera.position).normalize()
      const a = Math.acos(Math.min(1, d.dot(tmp2)))
      if (a < bestA) {
        bestA = a
        best = t
      }
    }
    return best
  }

  function interact() {
    if (!st || st.over) return
    if (hud.isViewOpen()) {
      hud.closeView()
      return
    }
    const t = target
    if (!t) return
    const s = t.station
    switch (t.id) {
      case 'dock':
        st.inv.taser = true
        dockTaserVisible(false)
        sfx.equip()
        selectSlot('taser', true)
        hud.toast('Taser equipped. Click / TASE to fire.', 'gold')
        break
      case 'cooler':
        st.inv.soda = true
        sfx.thunk()
        sfx.pickup()
        hud.toast('Grabbed a FIZZ. Drink it to calm down.', '')
        break
      case 'lock':
        pressLockdown()
        break
      case 'door':
        exitDoor.toggle()
        break
      case 'bell':
        sfx.bell()
        break
      case 'card':
        sfx.pickup()
        s.hideCard()
        st.holding = 'id'
        viewmodel.id.setCanvas(cardCanvas(cur.node.data))
        setStep(3)
        break
      case 'scanner':
        st.holding = null
        sfx.scan()
        cur.step = 3
        s.scanCard(() => {
          if (!cur || cur.resolved) return
          cur.scanned = true
          sfx.beep(true)
          s.paintTerminal({ p: cur.node.data, scanned: true, photo: false, status: 'ID READ OK' })
          setStep(3)
        })
        break
      case 'monitor':
        openView()
        break
      case 'camera':
        takePhoto()
        break
      case 'printer':
        if (!cur.printed && !cur.printing) {
          cur.printing = true
          sfx.printer()
          s.printPass((c) => c.getContext('2d').drawImage(P.paintBoardingPass(cur.node.data, AIRPORT_NAME[0]), 0, 0), () => {
            if (!cur || cur.resolved) return
            cur.printed = true
            cur.printing = false
            setStep(5)
          })
        } else if (cur.printed) {
          sfx.pickup()
          s.hidePass()
          st.holding = 'pass'
          viewmodel.pass.setCanvas(P.paintBoardingPass(cur.node.data, AIRPORT_NAME[0]))
          setStep(6)
        }
        break
      case 'window': {
        sfx.slide()
        st.holding = null
        const c = cur
        s.givePass(() => {
          if (cur === c) resolve('approved')
        })
        break
      }
      default:
        if (t.id.startsWith('sec:')) security.interact(t.id)
    }
  }

  // --- View Screen ---
  function rtToDataUrl(rt, glitch = false) {
    try {
      const w = rt.width
      const h = rt.height
      const buf = new Uint8Array(w * h * 4)
      renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf)
      const c = P.canvas(w, h)
      const ctx = c.getContext('2d')
      const img = ctx.createImageData(w, h)
      for (let y = 0; y < h; y++) {
        const src = (h - 1 - y) * w * 4
        img.data.set(buf.subarray(src, src + w * 4), y * w * 4)
      }
      if (glitch) {
        for (let i = 0; i < img.data.length; i += 4) {
          img.data[i] = Math.min(255, img.data[i] * 1.25 + 20)
          img.data[i + 1] *= 0.7
          img.data[i + 2] *= 0.7
          if (Math.random() < 0.02) img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
        }
      }
      ctx.putImageData(img, 0, 0)
      if (glitch) {
        for (let i = 0; i < 9; i++) {
          const sy = Math.random() * h
          const sh = 2 + Math.random() * 10
          ctx.drawImage(c, 0, sy, w, sh, (Math.random() - 0.5) * 40, sy, w, sh)
        }
      }
      // Timestamp burned in, like a real kiosk camera.
      ctx.fillStyle = 'rgba(0,0,0,0.5)'
      ctx.fillRect(0, h - 18, w, 18)
      ctx.fillStyle = glitch ? '#ff5050' : '#9fffb5'
      ctx.font = '600 12px monospace'
      ctx.fillText(`${clockText()}  CAM ${cur?.station.index + 1 ?? ''}`, 6, h - 5)
      return c.toDataURL('image/png')
    } catch {
      return null
    }
  }

  function openView() {
    if (!cur) return
    renderFeed(true)
    const live = rtToDataUrl(feedRT)
    hud.openView({ p: cur.node.data, idImg: cardCanvas(cur.node.data).toDataURL('image/png'), liveImg: live, photoImg: cur.photoImg ?? null, scanned: cur.scanned })
  }

  // --- Camera feed + photo ---
  function aimCam(cam, station) {
    cam.position.copy(station.lensWorld())
    cam.lookAt(station.faceWorld())
  }
  let feedAcc = 0
  function renderFeed(force = false) {
    const s = cur?.station
    if (!s || s.feedMode !== 'live' || s.photoShowing()) return
    feedAcc += 1
    if (!force && feedAcc % 3 !== 0) return
    aimCam(feedCam, s)
    const au = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    const vm = viewmodel.root.visible
    viewmodel.root.visible = false
    renderer.setRenderTarget(feedRT)
    renderer.render(scene, feedCam)
    renderer.setRenderTarget(null)
    viewmodel.root.visible = vm
    renderer.shadowMap.autoUpdate = au
  }

  function takePhoto() {
    const c = cur
    if (!c || c.photoBusy) return
    c.photoBusy = true
    sfx.shutter()
    setTimeout(() => {
      if (cur !== c || c.resolved) return
      const s = c.station
      // Flash: a bright point light at the lens for the capture and a few frames after.
      flashLight.position.copy(s.lensWorld())
      flashLight.intensity = 4 // gentle for the capture itself...
      s.flash()
      aimCam(photoCam, s)
      const au = renderer.shadowMap.autoUpdate
      renderer.shadowMap.autoUpdate = false
      const vm = viewmodel.root.visible
      viewmodel.root.visible = false
      renderer.setRenderTarget(photoRT)
      renderer.render(scene, photoCam)
      renderer.setRenderTarget(null)
      viewmodel.root.visible = vm
      renderer.shadowMap.autoUpdate = au
      flashLight.intensity = 22 // ...then the visible pop in the room
      const reveal = !!c.node.data.anomaly?.tells.includes('photo')
      c.photoImg = rtToDataUrl(photoRT, reveal)
      c.photo = true
      s.setFeed('photo', photoRT.texture, 4)
      s.paintTerminal({ p: c.node.data, scanned: true, photo: true, status: reveal ? 'PHOTO ERROR: SUBJECT NOT RECOGNISED' : 'PHOTO CAPTURED' })
      const lp = s.lensWorld()
      burst(glints, 10, lp.x, lp.y, lp.z, 0.8, 0.3)
      if (reveal) {
        sfx.glitch(1)
        sfx.beep(false)
        addStress(SHIFT.stress.scare * 0.5)
        if (st.n === 1) setObjective('Something is wrong...', "That's no passenger. Grab the taser off the right wall and tase it, or slam the LOCKDOWN button.", 4, true)
        else setObjective('Check in the passenger', 'The photo came out... wrong. Decide: print their pass, or deal with them.', 5, true)
        c.step = 5
      } else setStep(5)
      setTimeout(() => {
        if (cur === c && !c.resolved) s.setFeed('live', feedRT.texture)
      }, 4000)
    }, 320)
  }

  // --- Lockdown ---
  function pressLockdown() {
    sfx.click()
    sfx.alarm()
    lockT = 1
    if (!cur || !cur.arrived || cur.resolved) {
      hud.toast('Nobody at the windows. The alarm echoes down the hall.', '')
      addStress(2)
      return
    }
    const c = cur
    const s = c.station
    s.setShutter(true)
    setTimeout(() => sfx.rollerShutter(), 50)
    setTimeout(() => {
      hud.shake()
      if (c.node.data.anomaly) {
        // It hammers on the shutter, then the hall goes quiet.
        sfx.land(1)
        setTimeout(() => {
          sfx.land(1)
          hud.shake()
        }, 450)
        setTimeout(() => {
          sfx.dissolve()
          removePassenger(c.node)
        }, 900)
        resolve('lockdown')
      } else {
        say(c.node, 'Hey! What is going on?!', 2)
        resolve('wrongLock')
      }
      setTimeout(() => s.setShutter(false), 3500)
    }, 900)
  }

  // --- Taser + soda ---
  function selectSlot(id, silent = false) {
    if (!st || st.over) return
    const have = id === 'taser' ? st.inv.taser : st.inv.soda
    if (!have) {
      if (!silent) hud.toast(id === 'taser' ? 'The taser hangs on its dock, right wall.' : 'Grab a soda from the staff cooler.', '')
      return
    }
    st.equipped = st.equipped === id ? null : id
    if (st.equipped) {
      viewmodel.raise()
      sfx.equip()
    }
  }

  function use() {
    if (!st || st.over || hud.isViewOpen()) return
    if (st.equipped === 'soda') drink()
    else if (st.equipped === 'taser') fire()
  }

  function drink() {
    st.inv.soda = false
    viewmodel.drink()
    sfx.soda()
    setTimeout(() => {
      addStress(SHIFT.stress.soda)
      hud.toast('Ahh. Much better.', 'good')
      if (st.equipped === 'soda') st.equipped = null
    }, 1500)
  }

  function fire() {
    if (time < st.taserReadyAt) {
      sfx.error()
      hud.toast(`Taser charging... ${Math.ceil(st.taserReadyAt - time)}s`, '')
      return
    }
    st.taserReadyAt = time + SHIFT.taser.cooldown
    viewmodel.kick()
    sfx.taser()
    raycaster.setFromCamera(center, camera)
    raycaster.far = SHIFT.taser.range + 14
    raycaster.layers.set(0)
    const nodes = [cur?.node, waiting].filter((n) => n && n.alive && n.dissolve <= 0)
    const hits = raycaster.intersectObjects(nodes.map((n) => n.hit), false)
    const from = new Vector3()
    if (isFirstPerson()) viewmodel.muzzleWorld(from)
    else from.set(player.position.x, player.position.y + 1.3, player.position.z)
    let to = null
    let node = null
    for (const h of hits) {
      if (h.point.distanceTo(from) > SHIFT.taser.range) continue
      node = nodes.find((n) => n.hit === h.object)
      to = h.point.clone()
      break
    }
    if (!to) {
      const dir = raycaster.ray.direction
      const o = raycaster.ray.origin
      const len = SHIFT.taser.range
      const f = segmentClear(o.x, o.y, o.z, o.x + dir.x * len, o.y + dir.y * len, o.z + dir.z * len)
      to = o.clone().addScaledVector(dir, len * f)
    }
    arc.fire(from, to)
    burst(zap, 26, to.x, to.y, to.z, 2.5, 1)
    if (node) tased(node)
  }

  function tased(node) {
    node.jitter = 1.1
    const anomaly = !!node.data.anomaly
    const wp = node.g.getWorldPosition(new Vector3())
    if (anomaly) {
      sfx.glitch(1.2)
      setTimeout(() => {
        sfx.dissolve()
        startDissolve(node)
        burst(ash, 70, wp.x, wp.y + 1, wp.z, 1.4, 1.2)
        burst(embers, 40, wp.x, wp.y + 1.2, wp.z, 1.2, 1.4)
      }, 700)
    } else {
      setTimeout(() => say(node, node.data.lines.hurt, 2.4), 600)
    }
    if (cur && cur.node === node) resolve(anomaly ? 'caught' : 'wrongTase')
    else if (waiting === node) {
      // Tased in the queue: it counts as dealt with.
      waiting = null
      st.handled++
      if (anomaly) {
        st.caught++
        pay(SHIFT.pay.catch, 'Anomaly contained!')
      } else {
        st.mistakes++
        addStress(SHIFT.stress.wrongTase)
        pay(SHIFT.pay.wrongTase, 'You tased an innocent passenger')
        sendAway(node, 1800)
      }
      if (st.handled >= st.total && !cur) st.endAt = time + (scare ? 11 : 3)
      else setTimeout(spawnWaiting, 1500)
    }
  }

  // --- Scares and atmosphere ---
  function startFlicker(strong = false) {
    flicker = strong ? 1.6 : 0.9
    sfx.flicker()
    if (Math.random() < 0.6 || strong) {
      const p = room.panels[Math.floor(Math.random() * room.panels.length)]
      setTimeout(() => {
        sfx.spark()
        burst(sparks, 30, O.x + p.x, R.height - 0.08, O.z + p.z, 1.2, 0.3)
      }, 150)
    }
    addStress(SHIFT.stress.flicker)
  }

  function jumpscare(data) {
    // Lights die, it is right in front of you, then gone.
    lightsOff = 1.25
    const look = { ...data.look, face: 'hollow', colors: { ...data.look.colors, glasses: false } }
    scareFig = buildFigure(look)
    const fwd = camera.getWorldDirection(new Vector3())
    fwd.y = 0
    fwd.normalize()
    const pos = camera.getWorldPosition(new Vector3()).addScaledVector(fwd, 0.95)
    scareFig.position.set(pos.x, player.position.y - 0.05, pos.z)
    scareFig.scale.multiplyScalar(1.08)
    scareFig.lookAt(camera.position.x, scareFig.position.y, camera.position.z)
    scene.add(scareFig)
    scareLight.position.copy(pos).add(new Vector3(0, 1.4, 0)).addScaledVector(fwd, -0.4)
    scareLight.intensity = 18
    sfx.jumpscare()
    hud.flash('red')
    hud.shake()
    addStress(SHIFT.stress.missedAnomaly)
    pay(SHIFT.pay.missed, 'You let an anomaly through!')
    setTimeout(() => {
      scene.remove(scareFig)
      scareFig = null
      scareLight.intensity = 0
      hud.toast('Check the photo. Check the ID. Every time.', 'bad')
    }, 950)
  }

  // --- Shift end ---
  function endShift(crashed) {
    if (st.over) return
    st.over = true
    hud.setPrompt(null)
    hud.hideTalk()
    setTension(0)
    if (crashed) {
      sfx.crashOut()
      hud.flash('red')
      hud.openSummary({
        title: 'CRASHED OUT',
        sub: `The stress got to you on Shift ${st.n}. Take a breather in the lobby.`,
        bad: true,
        rows: [
          ['Passengers checked in', st.checkedIn],
          ['Anomalies caught', st.caught],
          ['Mistakes', st.mistakes, st.mistakes ? 'neg' : ''],
          ['Cash earned', `+$${st.earned}`, 'pos'],
          ['Penalties', `-$${st.lost}`, st.lost ? 'neg' : ''],
        ],
        button: 'Back to the Lobby',
      })
      return
    }
    const bonus = SHIFT.pay.completeBonus(st.n) * (st.hard ? 2 : 1)
    const got = S.addCash(bonus)
    st.earned += got
    S.recordShift(st.n, st.hard)
    sfx.shiftComplete()
    burst(glints, 60, player.position.x, player.position.y + 2.2, player.position.z, 2, 1.5)
    hud.openSummary({
      title: `SHIFT ${st.n} COMPLETE`,
      sub: st.letThrough ? 'You made it... but something got through tonight.' : 'Clean shift. The terminal is quiet. For now.',
      rows: [
        ['Passengers checked in', st.checkedIn],
        ['Anomalies caught', st.caught],
        ['Anomalies let through', st.letThrough, st.letThrough ? 'neg' : ''],
        ['Mistakes', st.mistakes, st.mistakes ? 'neg' : ''],
        ['Shift bonus', `+$${got}`, 'pos'],
        ['Total cash earned', `+$${st.earned}`, 'pos'],
        ['Penalties', `-$${st.lost}`, st.lost ? 'neg' : ''],
        ['Rank', rankFor(S.state.bestShift)],
      ],
      button: 'Back to the Lobby',
    })
  }

  function leave() {
    const result = { n: st.n, completed: !st.crashed && st.handled >= st.total }
    exit()
    onExit?.(result)
  }

  function dockTaserVisible(on) {
    dockTaser.visible = on
  }

  function clockText() {
    const m = Math.floor(st?.clockMin ?? 0)
    return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  }

  // --- Enter / exit ---
  let active = false
  function enter(n, { hard = false } = {}) {
    resetState(n, hard)
    active = true
    time = 0
    elapsed = 0
    cur = null
    waiting = null
    scare = null
    lightsOff = 0
    flicker = 0
    nextEvent = 30 + Math.random() * 20
    ledShown = -1
    taserLabelState = ''
    for (const s of stations) s.reset()
    exitDoor.reset()
    security.reset()
    secHud = false
    lastObjective = null
    // Clear any leftover passengers.
    for (const o of [...root.children]) if (o.userData.passengerNode) root.remove(o)
    dockTaserVisible(true)
    for (const e of emitters) e.setVisible(true)
    scene.add(camera)
    viewmodel.root.visible = true
    hud.setBanner(`Shift ${n}`, hard ? 'HARD MODE' : '')
    hud.setPlayer({ thumb: thumbs?.[S.state.equipped] ?? thumbs?.rookie, rank: rankFor(S.state.bestShift) })
    setObjective('Check in the passenger', 'Your first passenger is on the way. Meet them at the check-in desk.', 1)
    hud.show(true)
    sfx.shiftStart()
    if (!loops.length) {
      loops.push(addLoop('neon', { x: O.x, y: 4, z: O.z - 1, radius: 14, level: 0.25 }))
      loops.push(addLoop('hum', { x: O.x + R.maxX - 0.4, y: 1, z: O.z - 3.1, radius: 6, level: 0.5 }))
      loops.push(addLoop('hum', { x: O.x - 5.6, y: 1.5, z: O.z + R.maxZ - 0.6, radius: 7, level: 0.35 }))
    }
    setTimeout(spawnWaiting, 1200)
  }

  function exit() {
    active = false
    hud.show(false)
    for (const e of emitters) e.setVisible(false)
    scene.remove(camera)
    viewmodel.root.visible = false
    if (scareFig) scene.remove(scareFig)
    for (const l of loops) l?.stop?.()
    loops.length = 0
    for (const o of [...root.children]) if (o.userData.passengerNode) root.remove(o)
    cur = null
    waiting = null
    security.reset()
    exitDoor.reset()
    secHud = false
    setTension(0)
  }

  // --- Per frame ---
  const proj = new Vector3()
  function update(dt) {
    if (!active || !st) return
    time += dt
    elapsed += dt

    // Passengers.
    if (cur?.node) updatePassenger(cur.node, dt, time)
    if (waiting) updatePassenger(waiting, dt, time)
    for (const n of leaving()) updatePassenger(n, dt, time)

    // Greeting: the passenger speaks once you come to the desk.
    if (cur && cur.arrived && !cur.greeted && !cur.resolved) {
      const dx = player.position.x - (O.x + cur.station.x)
      const dz = player.position.z - (O.z + R.minZ + 1.6)
      if (Math.hypot(dx, dz) < 3.6) greet()
      else if (time - cur.arrivedAt > 22) {
        cur.arrivedAt = time
        sfx.bell()
        say(cur.node, 'Hello? Is anyone working here?', 2)
        addStress(3)
      }
    }

    for (const s of stations) s.update(dt)
    arc.update(dt)
    if (flashLight.intensity > 0) flashLight.intensity = Math.max(0, flashLight.intensity - dt * 120)

    // Stress.
    if (!st.over) {
      addStress(SHIFT.stress.perSecond * (st.hard ? 1.4 : 1) * dt * (cur ? 1 : 0.5))
      if (st.stress >= SHIFT.stress.crash) {
        st.crashed = true
        endShift(true)
      }
    }
    setTension(st.stress / 100)

    // Random atmosphere events.
    nextEvent -= dt
    if (nextEvent <= 0 && !st.over) {
      const r = Math.random()
      if (r < 0.55) startFlicker(r < 0.15)
      else if (r < 0.8) {
        sfx.locked()
        hud.toast('Something knocks on the staff door.', '')
        addStress(3)
      } else {
        sfx.whisper()
        addStress(2)
      }
      nextEvent = (40 + Math.random() * 40) / (1 + st.n * 0.08)
    }
    // Pending jumpscare from a passenger let through.
    if (scare && time > scare.at && !st.over) {
      const data = scare.data
      scare = null
      startFlicker(true)
      setTimeout(() => jumpscare(data), 600)
    }
    // Shift end.
    if (!st.endAt && st.handled >= st.total && security.idle && !st.over) st.endAt = time + (scare ? 11 : 3.2)
    if (st.endAt && time > st.endAt && !scare && !st.over) endShift(false)

    // Lights: flicker + blackout.
    flicker = Math.max(0, flicker - dt)
    lightsOff = Math.max(0, lightsOff - dt)
    const flickOn = flicker > 0 ? Math.random() > 0.45 : true
    const k = lightsOff > 0 ? 0.03 : flickOn ? 1 : 0.15
    for (const l of roomLights) l.light.intensity = l.base * (l.hall ? Math.max(k, 0.4) : k)
    for (const m of room.lightMats) m.color.copy(m.userData.base).multiplyScalar(k > 0.5 ? m.userData.k ?? 2.2 : 0.25)
    hemi.intensity = 0.55 * (k > 0.5 ? 1 : 0.35)
    sun.intensity = 0.9 * (k > 0.5 ? 1 : 0.2)
    hud.blackout(lightsOff > 0.3 && !scareFig)
    exitDoor.update(dt, k > 0.5 ? 1 : 0.3)
    security.update(dt, time, k)

    // Clock, LED counter, taser label, console blinkers, lockdown button glow.
    st.clockMin += dt / 2
    const m = st.clockMin
    room.clock.hourHand.rotation.z = -(((m / 60) % 12) / 12) * Math.PI * 2
    room.clock.minuteHand.rotation.z = -((m % 60) / 60) * Math.PI * 2
    room.clock.secondHand.rotation.z = -(Math.floor(elapsed) % 60) / 60 * Math.PI * 2
    const remaining = st.total - st.handled
    if (remaining !== ledShown) {
      ledShown = remaining
      P.paintLedBoard(room.led.canvas, { airport: room.led.airport, count: remaining })
      room.led.tex.needsUpdate = true
    }
    const ready = time >= st.taserReadyAt
    const lbl = st.inv.taser ? (ready ? 'r' : `c${Math.ceil(st.taserReadyAt - time)}`) : 'dock'
    if (lbl !== taserLabelState) {
      if (taserLabelState && lbl === 'r') sfx.taserReady()
      taserLabelState = lbl
      P.paintTaserLabel(room.taser.label.canvas, ready || !st.inv.taser, st.taserReadyAt - time)
      room.taser.label.tex.needsUpdate = true
    }
    for (let i = 0; i < room.blinkers.length; i++) {
      const b = room.blinkers[i]
      const on = Math.sin(time * (1.3 + i * 0.37) + i * 2.1) > -0.2
      b.material.color.copy(b.material.userData.base).multiplyScalar(on ? 2.5 : 0.25)
    }
    lockT = Math.max(0, lockT - dt * 1.5)
    room.lockButton.position.z = 0.13 - lockT * 0.03
    room.lockButton.material.emissiveIntensity = 0.25 + lockT * 2 + (cur?.node.data.anomaly && cur.photo ? (Math.sin(time * 6) * 0.5 + 0.5) * 0.8 : 0)
    if (Math.floor(time * 2) !== Math.floor((time - dt) * 2)) {
      P.paintCamerasOffline(room.camScreen.canvas, airport, Math.floor(time * 2) % 2 === 0)
      room.camScreen.tex.needsUpdate = true
    }

    // Bubble fades.
    if (bubbleT > 0) {
      bubbleT -= dt
      if (bubbleT <= 0) {
        bubble.visible = false
        bubble.parent?.remove(bubble)
      }
    }

    // Live feed for the active window.
    renderFeed()

    // Viewmodel + hotbar.
    const fp = isFirstPerson()
    viewmodel.set({ equipped: st.equipped, holding: st.holding, visible: fp && !st.over })
    viewmodel.update(dt, Math.hypot(player.velocity.x, player.velocity.z), ready)
    hud.setSlots({ taser: st.inv.taser, soda: st.inv.soda, equipped: st.equipped, taserCharge: st.inv.taser ? (ready ? 1 : 1 - (st.taserReadyAt - time) / SHIFT.taser.cooldown) : 1 })

    // Interact target + prompt.
    target = pickTarget()
    if (target) {
      proj.copy(target.anchor).project(camera)
      const x = (proj.x * 0.5 + 0.5) * window.innerWidth
      const y = (-proj.y * 0.5 + 0.5) * window.innerHeight
      if (proj.z < 1) hud.setPrompt(target.prompt, x, y)
      else hud.setPrompt(null)
    } else hud.setPrompt(null)

    hud.update(dt, { stress: st.stress })
  }

  // Passengers walking out after being handled (no longer cur/waiting).
  function leaving() {
    const out = []
    for (const o of root.children) {
      if (!o.userData.passengerNode) continue
      const n = o.userData.passengerNode
      if (n !== cur?.node && n !== waiting && n.alive && !n.sec) out.push(n)
    }
    return out
  }

  return {
    scene,
    enter,
    exit,
    update,
    interact,
    use,
    selectSlot,
    get active() {
      return active
    },
    surfaceAt(x, z) {
      return room.surfaceAt(x - O.x, z - O.z)
    },
    spawn() {
      return { x: O.x + SHIFT.spawn.x, y: O.y + 0.05, z: O.z + SHIFT.spawn.z, facing: SHIFT.spawn.facing }
    },
    get viewOpen() {
      return hud.isViewOpen()
    },
    debug: () => ({ st, cur, waiting, sec: security.debug() }),
    testScare: () => jumpscare(makePassenger(7, { anomaly: true })),
    testFlicker: () => startFlicker(true),
    // Dev: send a passenger straight to the X-ray hall (kind: clean | contraband | item | anomaly).
    testSecurity: (kind = 'clean') => security.enqueue(makePassenger(Math.floor(Math.random() * 1e6), { anomaly: kind === 'anomaly' }), { kind }),
  }
}
