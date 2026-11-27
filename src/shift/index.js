// The night shift at the check-in counter: its own Scene (room + passenger
// hall), lights and reflections, two check-in stations, the passenger queue,
// the six-step check-in procedure, anomalies and how they are dealt with
// (taser, lockdown, or a nasty surprise if one is let through), random scares,
// the stress meter and the shift's pay. main.js swaps this scene in when a
// shift zone launches and calls update() each frame while it is active.
import {
  Color,
  DirectionalLight,
  Frustum,
  Matrix4,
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
  Sphere,
  Vector3,
  WebGLRenderTarget,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { AIRPORT_NAME, CAMERA, ECONOMY, SHIFT, SHOP, TEAM } from '../config.js'
import { crewLine, payBonus } from '../lobby/crew.js'
import { mulberry32 } from '../textures.js'
import * as net from '../net.js'
import * as S from '../game/state.js'
import { sfx, addLoop, setTension } from '../audio.js'
import { segmentClear } from '../physics.js'
import { bakeStatic } from '../lobby/kit.js'
import { createEmitter } from '../lobby/particles.js'
import { buildFigure } from '../lobby/figure.js'
import { buildRoom } from './room.js'
import { createSecurity } from './security.js'
import { createStaff } from './staff.js'
import { findZFights } from './zcheck.js'
import { DOOR_HW } from './door.js'
import { createStation } from './station.js'
import { PHOTO_LAYER, makePassenger, passengerAudio, removePassenger, spawnPassenger, speak, startDissolve, updatePassenger, walkTo } from './passengers.js'
import { CLASSES, caseCard } from './anomalies.js'
import { buildSoda, buildTaser, createArc, createViewmodel } from './gear.js'
import { createShiftHud, rankFor } from './hud.js'
import { createTutorial } from './tutorial.js'
import { createFear } from './fear.js'
import { createScreening } from './screening.js'
import { createCameras } from './cameras.js'
import { createLightPool } from './lightpool.js'
import { createCoworkers } from './coworkers.js'
import { createLockdown } from './lockdown.js'
import { createGhosts } from './ghosts.js'
import { createLanding } from './landing.js'
import { createKiller } from './killer.js'
import { createEndless } from './endless.js'
import * as bloxity from '../bloxity.js'
import * as P from './paint.js'

const STEP_TOTAL = 6
const DOOR = { x: 0, z: -23.5 } // outside the sliding entrance doors
const QUEUE = { x: 0, z: -13.6 }

// The camera desk's wall screen when it is not showing a live picture.
function paintCamsCard(c, airport, blink) {
  const g = c.getContext('2d')
  const w = c.width
  const h = c.height
  g.fillStyle = '#04121a'
  g.fillRect(0, 0, w, h)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#39e0ff'
  g.font = '700 30px Fredoka, sans-serif'
  g.fillText(airport.toUpperCase(), w / 2, 48)
  g.fillStyle = '#3dff8e'
  g.font = '700 54px Fredoka, sans-serif'
  g.fillText('CAMERAS ONLINE', w / 2, h / 2)
  g.fillStyle = blink ? '#ff4d4d' : '#5a1c1c'
  g.beginPath()
  g.arc(w / 2 - 150, h - 56, 9, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#d8ffe6'
  g.font = '600 26px Fredoka, sans-serif'
  g.fillText('5 FEEDS  ·  SIT DOWN TO WATCH', w / 2 + 14, h - 54)
}

export function createShift({ renderer, camera, preset, thumbs, player, isFirstPerson, onExit, respawn, setSpeed }) {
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
  // The ~30 lights this scene (and its subsystems) drive are virtual: only the few nearest the
  // camera are real each frame (lightpool.js). Registered on enter(), after everything is built.
  const lightPool = createLightPool(scene, preset.lights ?? 6)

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
  // Screening room: the pendant lamp over the table (flickers with the rest) and the exam lamp's spill.
  const scrLamp = new PointLight('#ffdca6', 5.5, 8, 1.5)
  scrLamp.position.set(O.x + room.screen.lightAt.x, room.screen.lightAt.y, O.z + room.screen.lightAt.z)
  scene.add(scrLamp)
  roomLights.push({ light: scrLamp, base: scrLamp.intensity, scr: true })
  const scrLampBase = scrLamp.color.clone()
  const scrLampRed = new Color('#ff3a20')
  const examLight = new PointLight('#fff2cc', 0, 2.6, 1.8)
  examLight.position.set(O.x + room.screen.faceAt.x, room.screen.faceAt.y, O.z + room.screen.faceAt.z + 0.45)
  scene.add(examLight)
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

  if (import.meta.env.DEV) window.__zfight = findZFights(root, 600) // dev: coplanar face pairs found before the static merge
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
  ghit('lock', 0.3, 1.0, 0.7, R.maxX - 0.15, 1.5, SHIFT.lockZ, new Vector3(R.maxX - 0.2, 1.3, SHIFT.lockZ))
  ghit('cams', 3.2, 1.9, 0.9, -5.6, 1.45, R.maxZ - 0.6, new Vector3(-5.6, 1.25, R.maxZ - 0.95)) // camera desk + wall screen
  const exitDoor = room.exitDoor
  const xa = exitDoor.anchor
  ghit('door', DOOR_HW * 2, 2.2, 0.5, xa.x, 1.1, R.maxZ + 0.15, new Vector3(xa.x, xa.y, xa.z))

  // --- Cameras for the desk monitor (live) and the check-in photo ---
  // One live feed per window: in a team both windows can be busy at once.
  const feedRTs = SHIFT.stations.map(() => {
    const rt = new WebGLRenderTarget(320, 240)
    rt.texture.colorSpace = SRGBColorSpace
    return rt
  })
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
  // Nervous people (and smugglers) sweat: a bead or two off the brow now and then.
  const sweat = emit({ count: 40, continuous: false, texture: 'dot', additive: false, life: [0.5, 0.9], size: [0.012, 0.024], gravity: -2.6, drag: 0.4, fadeIn: 0.05, fadeOut: 0.4, color: '#cfe6ff', alpha: 0.85 })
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
    onReply: (i) => (flagAsk ? answerFlag(i === 0) : killer.pick(i)),
    onUse: () => use(),
    onCloseView: () => {},
    onLeave: () => leave(),
  })
  // While a teammate's relayed action is being applied (`actor` is set) nothing is announced
  // to this player: the toast belongs to whoever pressed the button.
  let actor = null // null = the local player; { holding } = a teammate (see runTarget)
  const rawToast = hud.toast
  hud.toast = (...a) => {
    if (!actor) rawToast.apply(hud, a)
  }

  // --- First-shift tutorial (tutorial.js): highlights, floor arrows, Skip. Brand-new players only. ---
  const tutorial = createTutorial({
    parent: root,
    origin: OV,
    hudRoot: hud.root,
    camera,
    player,
    toast: (...a) => hud.toast(...a),
    onStepDone: (at) => burst(glints, 18, at.x, at.y, at.z, 1.2, 1),
  })
  let tutViewed = null // the desk passenger whose View Screen the player has opened (tutorial step)
  // Which tutorial step the player is on, read from the real desk state: { id, target, stop, ... } or null.
  function tutorialWanted() {
    if (!tutorial.active || !st || st.over) return null
    const hit = (s, id) => ({ mesh: s.hits[id], anchor: toWorld(s.anchors[id], new Vector3()) })
    if (st.handled >= 1 && !st.team) {
      // The second passenger is the obvious anomaly: show the player where the taser is.
      if (st.inv.taser) {
        tutorial.finish()
        return null
      }
      return { id: 'taser', target: { mesh: globalHits.dock.mesh, anchor: globalHits.dock.anchor }, stop: 2.2 }
    }
    const c = cur && !cur.resolved && !cur.node.data.survivor ? cur : null
    const s = c?.station ?? stations[Math.max(0, st.stationTurn - 1) % stations.length] ?? stations[0]
    const win = windowName(s)
    if (!c || !c.greeted) return { id: 'walk', win, target: hit(s, 'window'), stop: 2.6 }
    const p = c.proc
    const b = bench[s.index]
    if (!p.scanned) {
      const holdingId = held() === 'id'
      if (!holdingId && s.cardOnDesk()) return { id: 'card', win, target: hit(s, 'card'), stop: 1.9 }
      return { id: 'scan', win, holdingId, target: hit(s, 'scanner'), stop: 1.9 }
    }
    if (tutViewed !== c) return { id: 'view', win, target: hit(s, 'monitor'), stop: 1.9 }
    if (!p.photo) return { id: 'photo', win, target: hit(s, 'camera'), stop: 1.9 }
    if (!p.pass && st.holding !== 'pass') {
      if (b.printing) return { id: 'print', win, printing: true, target: hit(s, 'printer'), stop: 1.9 }
      if (b.printed) return { id: 'take', win, target: hit(s, 'printer'), stop: 1.9 }
      if (!c.printed) return { id: 'print', win, target: hit(s, 'printer'), stop: 1.9 }
    }
    if (!p.pass) return { id: 'give', win, target: hit(s, 'window'), stop: 2.2 }
    return null // handed over: the passenger is leaving
  }

  // --- X-ray screening (the hall behind the staff door) ---
  let secObj = null // objective of the passenger in the X-ray hall; shown while you are back there
  let lastObjective = null // objective of the check-in counter
  let shownKey = ''
  const lookTmp = new Vector3()
  let entDir = 0
  const openEntrance = () => {
    if (time >= room.entrance.until) sfx.slideDoor()
    room.entrance.request(time)
  }
  const staff = createStaff(root)
  const security = createSecurity(room.hall, {
    root,
    O,
    sfx,
    hud,
    player,
    airport,
    addLoop,
    terminal: room.terminal,
    emitters: { glints, sparks, ash, scanMotes, dust: hallDust },
    say: (node, text, hold, kind) => say(node, text, hold, kind),
    pay: (n, why) => pay(n, why),
    payRates: SHIFT.security.pay,
    isTutorial: () => st?.n === 1,
    addStress: (v) => addStress(v),
    fineScale: () => S.payScale(st.n) * st.fineMul,
    onFined: (n) => {
      st.fined += Math.max(1, Math.round(n * S.payScale(st.n) * st.fineMul))
      st.fines++
    },
    bodyKind: () => (st.inv.taser ? 'item' : 'clean'), // carrying the taser lights up in the body scanner
    remotePlayers: () => remotePlayers,
    checkinDone: () => st.handled >= st.total && !cur && !waiting,
    lookDir: () => camera.getWorldDirection(lookTmp),
    openEntrance,
    scare: (data) => {
      if (!scare) scare = { at: time + 0.4, data }
    },
    reveal: (data, good) => reveal(data, good),
    onCaught: (why, data) => {
      if (data) reveal(data, true)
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
      secObj = [title, text, step, STEP_TOTAL, false, label]
    },
    release: () => {
      secObj = null
    },
  })
  // --- Fear: stages, heartbeat, hallucinations and the crash-out sequence (fear.js) ---
  const fear = createFear({
    scene,
    root,
    camera,
    canvas: renderer.domElement,
    player,
    hud,
    O,
    R,
    emit,
    dip: (strong) => {
      flicker = Math.max(flicker, strong ? 1.2 : 0.45)
      sfx.flicker()
    },
    addStress: (v) => addStress(v),
    freeze: (on) => setSpeed?.(on ? 0 : SHIFT.speedScale),
    deskNode: () => (cur && cur.arrived && !cur.resolved ? cur.node : null),
    nodes: () => passengerNodes(),
    // Line of sight for the eyes: the service-window glass is solid for physics, so a
    // sight line that crosses the front wall is clear only through a window opening.
    los: (ax, ay, az, bx, by, bz) => {
      const fz = O.z + R.minZ - 0.15
      if ((az - fz) * (bz - fz) >= 0) return segmentClear(ax, ay, az, bx, by, bz) >= 0.999
      const u = (fz - az) / (bz - az)
      const x = ax + (bx - ax) * u - O.x
      const y = ay + (by - ay) * u
      if (y < 1.22 || y > 2.72 || !SHIFT.stations.some((sx) => Math.abs(x - sx) < 1.25)) return false
      const e = 0.4 / Math.abs(bz - az)
      const ua = Math.max(0, u - e)
      const ub = Math.min(1, u + e)
      const near = segmentClear(ax, ay, az, ax + (bx - ax) * ua, ay + (by - ay) * ua, az + (bz - az) * ua) >= 0.999
      return near && segmentClear(ax + (bx - ax) * ub, ay + (by - ay) * ub, az + (bz - az) * ub, bx, by, bz) >= 0.999
    },
    shiftNo: () => st?.n ?? 1,
    onCamera: () => cams.open,
    hasSoda: () => !!st?.inv?.soda,
  })
  // --- Screening room: flagged passengers, tests and decisions (screening.js) ---
  const screening = createScreening({
    root,
    O,
    room: room.screen,
    hud,
    player,
    camera,
    fear,
    lights: {
      exam: examLight,
      lampColor: (red) => scrLamp.color.copy(scrLampBase).lerp(scrLampRed, red),
    },
    emit,
    burst,
    emitters: { scanMotes, ash, embers, sparks },
    say: (node, text, hold, kind) => say(node, text, hold, kind),
    pay: (n, why) => pay(n, why),
    addStress: (v) => addStress(v),
    dip: (strong) => {
      flicker = Math.max(flicker, strong ? 1.2 : 0.45)
      sfx.flicker()
    },
    freeze: (on) => setSpeed?.(on ? 0 : SHIFT.speedScale),
    st: () => st,
    adopt: (node) => security.adopt(node, node.data.anomaly ? 'clean' : secKind(node.data)),
    sendAway: (node, delay) => sendAway(node, delay),
    scare: (data) => {
      if (!scare) scare = { at: time + 2.5, data }
    },
    hasPerk: (id) => S.state.perks.includes(id),
    perkPrice: (id) => SHOP.find((s) => s.id === id)?.price ?? 0,
    buyPerk: (id) => S.buyShopItem(id).result,
    evidence: (data) => killer.evidence(data),
    onWanted: (node) => killer.onWanted(node),
    setFlagLamp: (free) => {
      for (const s of stations) s.setFlagLamp(free)
    },
    staffAlert: (x, z) => staff.alert(x, z, 'alert'),
    tell: (k, d) => tell(k, d),
    hosting: () => hosting(),
    reveal: (data, good) => reveal(data, good),
  })
  // The case card: what that passenger really was (only special cases have one).
  function reveal(data, good) {
    const c = caseCard(data, good)
    if (!c) return
    hud.caseCard(c)
    sfx.caseReveal(good)
  }
  // Per-frame class effects that need the scene: beads of sweat on the nervous.
  let sweatAcc = 0
  const sweatAt = new Vector3()
  function classFx(dt) {
    sweatAcc += dt
    if (sweatAcc < 0.45) return
    sweatAcc = 0
    for (const n of passengerNodes()) {
      if (n.spirit && n.dissolve <= 0) ghosts.mist(n.x, n.z) // cold comes off it
      if (!n.data.look.sweaty || n.dissolve > 0 || Math.random() > 0.55) continue
      if (Math.hypot(n.x - (player.position.x - O.x), n.z - (player.position.z - O.z)) > 12) continue
      const head = n.fig.userData.head
      if (!head) continue
      head.getWorldPosition(sweatAt) // the neck joint; the brow is a little above it
      const side = Math.random() < 0.5 ? -1 : 1
      sweat.burst(1, (p) => {
        p.x = sweatAt.x + Math.cos(n.yaw) * side * 0.17 + Math.sin(n.yaw) * 0.1
        p.y = sweatAt.y + 0.3
        p.z = sweatAt.z - Math.sin(n.yaw) * side * 0.17 + Math.cos(n.yaw) * 0.1
        p.vx = (Math.random() - 0.5) * 0.1
        p.vy = -0.1
        p.vz = (Math.random() - 0.5) * 0.1
      })
    }
  }
  // --- Security cameras: the desk on the back wall (cameras.js) ---
  const cams = createCameras({
    scene,
    root,
    O,
    camera,
    renderer,
    hud,
    player,
    room,
    nodes: () => everyone(),
    freeze: (on) => {
      setSpeed?.(on ? 0 : SHIFT.speedScale)
      hud.root.classList.toggle('cams', on)
      document.body.classList.toggle('cams-open', on)
    },
    clockText: () => clockText(),
    hasPerk: (id) => S.state.perks.includes(id),
    perkPrice: (id) => SHOP.find((s) => s.id === id)?.price ?? 0,
    buyPerk: (id) => S.buyShopItem(id).result,
    entranceOpen: () => room.entrance.open,
    liveScreen: !!preset.shadows,
    wallVisible: () => inView(wallScreenAt, 2.2),
    renderFrom: (pos, fn) => lightPool.renderFrom(pos, fn),
    lockdown: () => (lockdown.active ? lockdown.panel : null),
    powered: () => lockdown.powered,
  })
  // --- The night crew: Mo, Dez and Priya (coworkers.js) ---
  const coworkers = createCoworkers({
    root,
    O,
    hud,
    player,
    emit,
    state: S,
    say: (node, text, hold, kind) => say(node, text, hold, kind),
    radio: (name, text, voice) => {
      sfx.radio?.(voice, 0.8)
      hud.say(name, text, { voice, hold: 3 })
    },
    pay: (n, why) => pay(n, why),
    addStress: (v) => addStress(v),
    st: () => st,
    scare: (data) => {
      if (!scare) scare = { at: time + 1.5, data }
    },
    reveal: (data, good) => reveal(data, good),
    openStaffDoor: (open) => {
      if (exitDoor.isOpen !== open) exitDoor.toggle()
    },
    openEntrance: () => openEntrance(),
    giveSoda: () => {
      if (st.inv.soda) return false
      st.inv.soda = true
      sfx.pickup()
      hud.toast('Dez tossed you a FIZZ.', 'good')
      return true
    },
    upcoming: () => [cur && !cur.resolved ? cur.node.data : null, waiting?.data, ...st.queue].filter(Boolean),
    onCamera: () => cams.open,
    calm: (on) => hud.setCalm(on),
  })
  // --- Terminal lockdown: intruders, doors, hiding (lockdown.js) ---
  const lockdown = createLockdown({
    scene,
    root,
    O,
    hud,
    player,
    camera,
    emitters: { ash, embers, sparks },
    burst,
    addStress: (v) => addStress(v),
    pay: (n, why) => pay(n, why),
    st: () => st,
    reveal: (data, good) => reveal(data, good),
    setStaffDoor: (open) => {
      if (exitDoor.isOpen !== open) exitDoor.toggle()
    },
    staffDoorOpen: () => exitDoor.isOpen,
    screenDoor: (id, v) => screening.setDoorLock(id, v),
    stationShutters: (down) => {
      for (const s of stations) s.setShutter(down)
    },
    dip: (strong) => {
      flicker = Math.max(flicker, strong ? 1.2 : 0.45)
      sfx.flicker()
    },
    freeze: (on) => setSpeed?.(on ? 0 : SHIFT.speedScale),
    shiftNo: () => st?.n ?? 1,
    slipped: () => slippedData,
    dissolve: (node) => {
      const wp = node.g.getWorldPosition(new Vector3())
      sfx.dissolve()
      startDissolve(node)
      burst(ash, 60, wp.x, wp.y + 1, wp.z, 1.2, 1)
    },
  })
  // --- Hauntings and the crucifix (ghosts.js) ---
  const ghosts = createGhosts({
    scene,
    root,
    O,
    hud,
    player,
    camera,
    emit,
    burst,
    sparks,
    addStress: (v) => addStress(v),
    pay: (n, why) => pay(n, why),
    dip: (strong) => {
      flicker = Math.max(flicker, strong ? 1.2 : 0.45)
      sfx.flicker()
    },
    freeze: (on) => setSpeed?.(on ? 0 : SHIFT.speedScale),
    shiftNo: () => st?.n ?? 1,
    // hard = nothing can go on (the shift is over, or you are on the floor); otherwise: is this a bad moment to start one?
    blocked: (hard) => !st || st.over || fear.busy || (!hard && (lockdown.active || landing.active || screening.testOpen || st.handled >= st.total)),
    lockdownActive: () => lockdown.active,
    los: (...a) => fear.los(...a),
    hasPerk: (id) => S.state.perks.includes(id),
    perkPrice: (id) => SHOP.find((s) => s.id === id)?.price ?? 0,
    buyPerk: (id) => S.buyShopItem(id).result,
    give: () => {
      st.inv.crucifix = true
      st.equipped = 'crucifix'
      viewmodel.raise()
    },
    kick: () => viewmodel.kick(),
    // The crucifix also works on what queues up at the desk: every spirit within r metres.
    banishSpirits: (x, z, r) => {
      let n = 0
      for (const node of [cur?.node, waiting, screening.node, ...security.nodes()]) {
        if (!node || !node.alive || node.dissolve > 0 || node.data.anomaly?.cls !== 'spirit') continue
        if (Math.hypot(node.x - x, node.z - z) > r) continue
        tased(node, 'crucifix')
        n++
      }
      return n
    },
    cams: { open: () => cams.open, feed: () => cams.feed, kick: (s) => cams.kick(s), number: (id) => cams.number(id), mount: (id) => cams.mount(id) },
    breaker: lockdown.breaker,
  })
  // --- The burning emergency landing (landing.js) ---
  const landing = createLanding({
    scene,
    root,
    O,
    hud,
    player,
    camera,
    emit,
    burst,
    sparks,
    addStress: (v) => addStress(v),
    pay: (n, why) => pay(n, why),
    dip: (strong) => {
      flicker = Math.max(flicker, strong ? 1.2 : 0.45)
      sfx.flicker()
    },
    shiftNo: () => st?.n ?? 1,
    st: () => st,
    nodes: () => passengerNodes(),
    // The survivors go to the front of the line.
    queue: (list) => {
      st.queue.unshift(...list)
      st.total += list.length
      st.endAt = 0
      spawnWaiting()
    },
    letThrough: (data) => {
      st.letThrough++
      slippedData.push(data)
    },
    scare: (data) => {
      if (!scare) scare = { at: time + 2.2, data }
    },
    say: (node, text, hold) => say(node, text, hold),
    openEntrance: () => openEntrance(),
    nozzle: (out) => viewmodel.nozzleWorld(out),
    firstPerson: () => isFirstPerson(),
    give: () => {
      st.inv.ext = true
      st.equipped = 'ext'
      viewmodel.raise()
    },
    addBadge: (id) => S.addBadge(id),
  })
  // --- The man who remembers (killer.js) ---
  const killer = createKiller({
    scene,
    root,
    O,
    hud,
    player,
    camera,
    emit,
    addStress: (v) => addStress(v),
    pay: (n, why) => pay(n, why),
    dip: (strong) => {
      flicker = Math.max(flicker, strong ? 1.2 : 0.45)
      sfx.flicker()
    },
    say: (node, text, hold) => say(node, text, hold),
    caller: (text, hold) => hud.say('Unknown caller', text, { voice: 0.62, hold }),
    st: () => st,
    cur: () => cur,
    nodes: () => passengerNodes(),
    // He stands in the line like anyone else.
    insert: (data) => {
      const at = Math.min(st.queue.length, Math.max(st.queue.length ? 1 : 0, Math.floor(st.queue.length * SHIFT.killer.at)))
      st.queue.splice(at, 0, data)
      st.total++
    },
    upcoming: () => [cur && !cur.resolved ? cur.node.data : null, waiting?.data, ...st.queue].filter(Boolean),
    fearStage: () => fear.stage,
    blocked: () => !st || st.over || fear.busy || lockdown.active || landing.active || cams.open || screening.testOpen,
    cams: { open: () => cams.open, feed: () => cams.feed, number: (id) => cams.number(id), kick: (s) => cams.kick(s) },
    S: { killerState: S.killerState, killerVisit: S.killerVisit, setKiller: S.setKiller },
  })
  // --- Endless mode: tonight's modifiers and the endless-only cases (endless.js) ---
  const endless = createEndless({
    scene,
    root,
    O,
    hud,
    player,
    camera,
    emit,
    burst,
    sparks,
    addStress: (v) => addStress(v),
    pay: (n, why) => pay(n, why),
    dip: (strong) => {
      flicker = Math.max(flicker, strong ? 1.2 : 0.45)
      sfx.flicker()
    },
    say: (node, text, hold) => say(node, text, hold),
    st: () => st,
    cur: () => cur,
    nodes: () => passengerNodes(),
    hasPerk: (id) => S.state.perks.includes(id),
    busy: () => fear.busy || lockdown.active || landing.active || cams.open || screening.testOpen,
    crash: () => addStress(100),
  })
  // What walked past you tonight (a lockdown brings them back).
  const slippedData = []
  let lockRolled = false
  let wasLocked = false
  // Everybody with a body: passengers, the patrolling staff and the crew.
  const everyoneList = []
  function everyone() {
    everyoneList.length = 0
    for (const n of passengerNodes()) everyoneList.push(n)
    for (const n of staff.nodes()) if (n.alive) everyoneList.push(n)
    for (const n of coworkers.nodes()) everyoneList.push(n)
    for (const n of lockdown.nodes()) everyoneList.push(n)
    for (const n of landing.nodes()) everyoneList.push(n)
    for (const n of killer.nodes()) everyoneList.push(n)
    for (const n of endless.nodes()) everyoneList.push(n)
    return everyoneList
  }
  const nodeList = []
  function passengerNodes() {
    nodeList.length = 0
    for (const o of root.children) {
      const n = o.userData.passengerNode
      if (n && n.alive) nodeList.push(n)
    }
    return nodeList
  }
  // The objective card follows where you are: security steps in the back, check-in up front.
  function showObjective() {
    const back = player.position.z - O.z > R.maxZ + 0.3 || player.position.x - O.x < R.minX - 0.3
    const scr = screening.objective()
    const o = scr ?? (secObj && back ? secObj : lastObjective)
    hud.setChecklist(scr ? screening.checklist() : o === lastObjective ? deskItems : null)
    if (!o) return
    const key = o.join('|')
    if (key === shownKey) return
    shownKey = key
    hud.setObjective(...o)
  }

  // --- State ---
  let st = null
  // The desk passengers, one per window (null = free). Solo shifts serve one window at a time,
  // a team serves both at once. `cur` is the one nearest the local player: the passenger this
  // player is dealing with (objective card, checklist, the fear gaze).
  const slots = stations.map(() => null)
  const freeAt = stations.map(() => 0) // a window takes a moment to clear before the next call
  let cur = null // { node, station, step, scanned, viewed, photo, printed, photoImg, idImg }
  const liveSlots = () => slots.filter((c) => c && !c.resolved)
  function refocus() {
    let best = null
    let bd = Infinity
    for (const c of slots) {
      if (!c || c.resolved) continue
      const d = Math.abs(player.position.x - (O.x + c.station.x))
      if (d < bd) {
        bd = d
        best = c
      }
    }
    cur = best
  }
  const slotOf = (node) => slots.find((c) => c && !c.resolved && c.node === node) ?? null
  const deskMax = () => (st.size > 1 ? stations.length : 1)

  // --- Shared shift (a team of real players, see CLAUDE.md "Multiplayer") ---
  // Every teammate runs this same simulation on the same passenger queue (the team seed). The
  // HOST's client decides the flow (who walks in, who is called to which window); everyone's
  // button presses are relayed (net.sendAct) and replayed on the other clients through the
  // same code, in the order the server relayed them. Outcomes follow from those presses, so
  // they are never sent separately.
  const shared = () => !!st?.team
  const hosting = () => !st?.team || net.isHost()
  const tell = (k, d) => {
    if (st?.team) net.sendAct(k, d)
  }
  const flowq = [] // relayed flow + desk + taser actions, applied in order
  const secq = [] // relayed X-ray hall presses (each waits until that button is live here)
  const queued = (q, run) => q.push({ run, until: time + 12 })
  function pump(q) {
    while (q.length) {
      let ok = true
      try {
        ok = q[0].run()
      } catch (err) {
        console.warn('[shift] a relayed action failed', err)
      }
      if (!ok && time < q[0].until) break
      q.shift()
    }
  }
  const asMate = (holding, fn) => {
    actor = { holding: holding ?? null }
    try {
      fn()
    } finally {
      actor = null
    }
  }
  const held = () => (actor ? actor.holding : st.holding)
  const hold = (v) => {
    if (actor) actor.holding = v
    else st.holding = v
  }
  const nodeByQi = (qi) => passengerNodes().find((n) => n.data.qi === qi) ?? null
  function onTeamAct(k, d) {
    switch (k) {
      case 'spawn':
        queued(flowq, () => {
          if (!st.queue.length) return true
          if (waiting) return false
          spawnWaiting(true)
          return true
        })
        break
      case 'call':
        queued(flowq, () => {
          const i = Number(d)
          if (!stations[i] || !waiting) return true
          if (slots[i]) return false
          callNext(i)
          return true
        })
        break
      case 'desk':
        queued(flowq, () => {
          const [i, id, holding, qi] = d ?? []
          const s = stations[i]
          if (!s || !DESK_SHARED.has(id)) return true
          const at = slots[i] && !slots[i].resolved ? slots[i].node.data.qi : -1
          if (at !== qi) return true // that passenger has already gone here
          asMate(holding, () => runTarget(id, s))
          return true
        })
        break
      case 'lock':
        queued(flowq, () => {
          asMate(null, () => pressLockdown())
          return true
        })
        break
      case 'tase':
        queued(flowq, () => {
          const [qi, f, t] = d ?? []
          if (!Array.isArray(f) || !Array.isArray(t)) return true
          const to = new Vector3(t[0], t[1], t[2])
          sfx.taser()
          arc.fire(new Vector3(f[0], f[1], f[2]), to)
          burst(zap, 26, to.x, to.y, to.z, 2.5, 1)
          const node = qi >= 0 ? nodeByQi(qi) : null
          if (node && node.dissolve <= 0) asMate(null, () => tased(node))
          return true
        })
        break
      case 'door':
        if (exitDoor.isOpen !== !!d) exitDoor.toggle()
        break
      case 'scr':
        // The screening room (screening.js `remote`), in order with the desk and the taser.
        queued(flowq, () => {
          let ok = true
          asMate(null, () => {
            ok = screening.remote(d)
          })
          return ok
        })
        break
      case 'sec':
        queued(secq, () => {
          const [id, flow] = d ?? []
          if (typeof id !== 'string' || !id.startsWith('sec:')) return true
          if (!security.targets().some((x) => x.id === id)) return false
          if (flow) {
            // "Start Conveyor" for the bag on the belt: wait until that bag is ready here too.
            const c = security.debug().cur
            if (!(c && c.step === 2 && c.stage === 'ready')) return false
          }
          asMate(null, () => security.interact(id))
          return true
        })
        break
    }
  }
  net.onAct((k, d) => {
    if (active && st?.team && !st.over) onTeamAct(k, d)
  })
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
  let hostTick = 0
  let crewNow = 1 // players on shift right now (the local one + teammates in the building)
  let remotePlayers = [] // other players in this room: [{ id, name, x, z }] (world coords); the scanners read them
  const newBench = () => ({ printed: false, printing: false, forData: null, photoBusy: false })
  const bench = stations.map(newBench)

  // `size` = real players on the team (1 = solo). A bigger crew gets more passengers in total
  // (fewer each) and better pay per player (TEAM in config.js); there is no bot and no helper.
  // `seed` = the team's seed from the server: every teammate builds the very same queue (same
  // people, same anomalies, same order). 0 = a solo shift, rolled locally.
  function resetState(n, hard, long = false, size = 1, seed = 0) {
    const roll = seed ? mulberry32(seed) : Math.random
    const base = long ? Math.min(SHIFT.endless.passengerCap, SHIFT.passengers(n)) : SHIFT.passengers(n)
    const count = Math.max(base, Math.round(base * TEAM.passengers[size - 1]))
    const chance = SHIFT.anomalyChance(n) * (hard ? 1.6 : 1)
    const seed0 = ((seed || Date.now()) % 100000) * 7 + n * 131
    const list = []
    for (let i = 0; i < count; i++) {
      let anomaly = roll() < chance
      let tells = null
      if (n === 1) {
        // The first shift teaches the game: a normal passenger, then an obvious one.
        anomaly = i === 1
        tells = anomaly ? ['photo', 'stare'] : null
      }
      list.push(makePassenger(seed0 + i * 977, { anomaly, tells, shift: n }))
    }
    if (n > 1 && !list.some((p) => p.anomaly)) list[1 + Math.floor(roll() * (count - 1))] = makePassenger(seed0 + 55, { anomaly: true, shift: n })
    list.forEach((p, i) => {
      p.qi = i // the same number on every teammate's client
      p.window = (i % 2) + 1
    })
    st = {
      n,
      hard,
      team: null, // { id, size, seed, names } when launched with others (enter())
      size,
      payMul: TEAM.pay[size - 1], // the shift bonus
      // A team shares every payout and every fine (each member gets all of them): scaled so a
      // member ends the shift on TEAM.pay x a solo shift, whoever did the work.
      shareMul: TEAM.pay[size - 1] / TEAM.passengers[size - 1],
      fineMul: 1 / TEAM.passengers[size - 1],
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
      sodas: S.sodaStock(), // cans left in the staff cooler this shift
      inv: { taser: false, soda: false, ext: false, crucifix: S.state.perks.includes(SHIFT.ghosts.crucifix.perk) },
      equipped: null,
      holding: null,
      taserReadyAt: 0,
      over: false,
      endAt: 0,
      clockMin: SHIFT.startHour * 60,
      stationTurn: 0,
      idleSince: 0,
      fined: 0,
      fines: 0,
      blackouts: 0, // crash outs survived this shift
    }
  }

  // --- Helpers ---
  const stationOf = (i) => stations[i]
  function pay(n, why) {
    n = endless.adjust(n) // Endless: the run's pay multiplier, and the inspector
    n *= S.payScale(st.n) // pay and fines both grow with the shift number (ECONOMY.payCurve)
    if (n > 0) {
      n = Math.max(1, Math.round(n * st.shareMul * S.payBonus())) // crew pay (see resetState), Overtime Contract, gear
      const got = S.addCash(n)
      st.earned += got
      hud.toast(`${why}  +$${got}`, 'good')
    } else if (n < 0) {
      const took = S.deductCash(Math.max(1, Math.round(-n * st.fineMul)))
      st.lost += took
      hud.toast(`${why}  -$${took}`, 'bad')
    }
  }
  function addStress(v) {
    st.stress = Math.max(0, Math.min(100, st.stress + v))
  }
  function setObjective(title, text, step, warn = false) {
    lastObjective = [title, text, step, STEP_TOTAL, warn]
  }
  function windowName(station) {
    return `window ${station.index + 1}`
  }
  function say(node, text, hold, kind = 'talk') {
    if (endless.silent && node && !node.isStaff && !node.data.coworker) {
      // The Silent modifier: their mouths move and nothing comes out.
      text = '. . .'
    } else {
      speak(node, text, kind)
      const rough = !!node?.data.anomaly?.tells.includes('voice')
      // In a team the talk box follows the conversation next to you, not the other window's.
      const far = shared() && node && Math.hypot(node.x - (player.position.x - O.x), node.z - (player.position.z - O.z)) > 7
      if (!far) hud.say(node?.data.title ?? 'Passenger', text, { voice: node?.data.voice ?? 1, rough, hold })
    }
    if (node) {
      P.paintBubble(bubbleC, text.length > 34 ? `${text.slice(0, 32)}…` : text)
      bubbleTex.needsUpdate = true
      node.g.add(bubble)
      bubble.position.set(0, 2.45, 0)
      // Coworkers talk to you from arm's length: a smaller bubble, clear of their name tag.
      const close = !!node.data.coworker
      bubble.scale.set(close ? 1.5 : 2.4, close ? 0.31 : 0.5, 1)
      if (close) bubble.position.y = 2.72
      bubble.visible = true
      bubbleT = 3.5
    }
  }

  // What the X-ray hall finds on a normal passenger (shift 1 is always clean).
  function secKind(data) {
    if (st.n <= 1) return 'clean'
    // In a team every client must find the same thing in the same bag.
    const r = shared() && data?.qi !== undefined ? mulberry32((st.team.seed ^ Math.imul(data.qi + 1, 0x9e3779b1)) | 0)() : Math.random()
    if (r < SHIFT.security.contraband(st.n)) return 'contraband'
    if (r < SHIFT.security.contraband(st.n) + SHIFT.security.concealed(st.n)) return 'item'
    return 'clean'
  }

  // --- Passenger flow ---
  // `relayed` = the host's client did this and told us (onTeamAct). In a team only the host
  // starts it on its own.
  function spawnWaiting(relayed = false) {
    if (waiting || !st.queue.length || lockdown.active) return
    if (relayed !== true && !hosting()) return
    if (relayed !== true) tell('spawn')
    const data = st.queue.shift()
    const node = spawnPassenger(root, data, DOOR)
    waiting = node
    openEntrance()
    walkTo(node, [{ x: 0, z: -19 }, QUEUE], () => {
      node.faceYaw = 0
      node.inQueue = true
      callNext()
    })
  }

  // The next passenger in the hall goes to a free window. `to` = the window the host chose
  // (relayed); otherwise this client chooses, if it is the host (or solo).
  function callNext(to = -1) {
    if (!waiting || st.over || lockdown.active) return
    let station = null
    if (to >= 0) station = stations[to]
    else {
      if (!waiting.inQueue || !hosting() || liveSlots().length >= deskMax()) return
      const free = (s) => !slots[s.index] && time >= freeAt[s.index]
      const turn = stationOf(st.stationTurn % stations.length)
      station = free(turn) ? turn : stations.find(free) ?? null
      if (station) tell('call', station.index)
    }
    if (!station || slots[station.index]) return
    const node = waiting
    waiting = null
    node.inQueue = false
    st.stationTurn = station.index + 1
    station.reset()
    bench[station.index] = newBench()
    const c = { node, station, step: 1, arrived: false, greeted: false, photo: false, printed: false, resolved: false, proc: { scanned: false, photo: false, pass: false } }
    slots[station.index] = c
    refocus()
    node.data.window = station.index + 1
    setObjective('Check in the passenger', `A passenger is heading to ${windowName(station)}. Meet them at the check-in desk.`, 1)
    walkTo(node, [station.queueApproach, station.spot], () => {
      node.faceYaw = 0
      c.arrived = true
      c.arrivedAt = time
      if (fear.stage >= 2) fear.tag(node)
      sfx.bell()
      station.setFeed('live', feedRTs[station.index].texture)
      station.paintTerminal({ p: node.data, scanned: false })
    })
    setTimeout(spawnWaiting, 2500)
  }

  function greet(c) {
    const node = c.node
    c.greeted = true
    say(node, node.data.lines.greet, undefined, 'greet')
    if (node.data.killer) killer.onGreet(node)
    if (node.data.survivor) {
      // Off the burning plane: no ID, no booking. A seat number and what you can see.
      refreshDesk()
      return
    }
    if (node.data.anomaly) setTimeout(() => sfx.whisper(), 900)
    else if (node.data.look.sweaty) setTimeout(() => sfx.gulp(node.data.voice, 0.9), 400)
    setTimeout(() => {
      if (slots[c.station.index] !== c || c.resolved) return
      sfx.slide()
      c.station.setCardTexture(cardCanvas(node.data))
      c.station.slideCardIn(() => {
        if (slots[c.station.index] !== c || c.resolved) return
        setStep(2)
      })
    }, 1400)
  }

  const idCanvases = new Map()
  function cardCanvas(p) {
    if (!idCanvases.has(p)) idCanvases.set(p, P.paintIdCard(p, AIRPORT_NAME[0]))
    return idCanvases.get(p)
  }

  // The desk jobs (scan ID, photo, print pass) can be done in any order and every machine also
  // works with nobody at the window. The gate guard checks what was skipped.
  let deskItems = null
  const setStep = () => refreshDesk()
  function refreshDesk() {
    // The status lights of every busy window (a teammate may be working the other one).
    for (const o of slots) if (o && !o.resolved && o !== cur && !o.node.data.survivor) o.station.setLamps({ id: o.proc.scanned, photo: o.proc.photo, pass: o.printed })
    if (!cur || cur.resolved) {
      deskItems = null
      return
    }
    const c = cur
    const p = c.proc
    const w = windowName(c.station)
    if (c.node.data.survivor) {
      deskItems = null
      c.station.setLamps({})
      lastObjective = c.greeted
        ? ['Triage the survivor', `They give seat ${c.node.data.survivor.seat}. Look at them and check the manifest. A real survivor: Send to the Medic at ${w}. Anything else: taser${st.n >= SHIFT.screening.from ? ' or flag it' : ''}.`, 1, 1, false]
        : ['Triage the survivor', `A survivor is coming to ${w}. Meet them at the desk.`, 1, 1, false]
      return
    }
    const T = 'Check in the passenger'
    deskItems = [
      { label: 'Scan ID', done: p.scanned },
      { label: 'Photo', done: p.photo },
      { label: 'Print pass', done: c.printed },
      { label: 'Hand over', done: p.pass },
    ]
    c.station.setLamps({ id: p.scanned, photo: p.photo, pass: c.printed })
    const n = (p.scanned ? 1 : 0) + (p.photo ? 1 : 0) + (c.printed ? 1 : 0) + (p.pass ? 1 : 0)
    const step = Math.min(STEP_TOTAL, 1 + (c.greeted ? 1 : 0) + n)
    if (c.warn) lastObjective = [c.warn.title, c.warn.text, step, STEP_TOTAL, true]
    else if (!c.greeted) lastObjective = [T, `A passenger is heading to ${w}. Meet them at the check-in desk.`, step, STEP_TOTAL, false]
    else {
      const todo = []
      if (!p.scanned) todo.push('scan their ID')
      if (!p.photo) todo.push('take their photo')
      if (!c.printed) todo.push('print the boarding pass')
      const text = todo.length ? `Any order: ${todo.join(', ')}. Then hand the pass over at ${w}. Skip a step and the gate guard fines you.` : `All done. Hand the boarding pass to the passenger at ${w}.`
      lastObjective = [T, text, step, STEP_TOTAL, false]
    }
  }

  // A passenger leaves through the entrance and is removed.
  function sendAway(node, delay = 0) {
    setTimeout(() => {
      if (!node.alive) return
      walkTo(node, [{ x: node.x * 0.5, z: -10.5 }, { x: 0.6, z: -15 }, { x: 0, z: -19 }], () => {
        openEntrance()
        walkTo(node, [DOOR], () => removePassenger(node))
      })
    }, delay)
  }

  // Ends the current passenger: outcome = approved | caught | smuggler | lockdown | wrongTase | wrongLock | skipped | flagged
  function resolve(outcome, c = cur) {
    if (!c || c.resolved) return
    c.resolved = true
    const { node, station } = c
    const anomaly = !!node.data.anomaly
    st.handled++
    st.holding = null
    if (outcome === 'approved') {
      node.data.proc = { ...c.proc }
      if (anomaly) {
        // It got past the desk; the X-ray hall is the last chance to catch it.
        st.letThrough++
        slippedData.push(node.data)
      } else {
        st.checkedIn++
        pay(SHIFT.pay.checkIn, 'Check-in complete')
        sfx.approve()
        burst(glints, 26, O.x + station.x, 1.6, O.z + R.minZ + 0.3, 1.5, 1)
      }
      say(node, node.data.lines.thanks, 2, 'thanks')
      setTimeout(() => security.adopt(node, secKind(node.data)), 1100)
    } else if (outcome === 'medic') {
      // An emergency-landing survivor sent on: landing.js pays, walks them over, and knows what it really was.
      if (!anomaly) st.checkedIn++
    } else if (outcome === 'caught' || outcome === 'lockdown') {
      st.caught++
      pay(outcome === 'caught' ? SHIFT.pay.catch : SHIFT.pay.lockdown, outcome === 'caught' ? 'Anomaly contained!' : 'Anomaly sealed out!')
      addStress(SHIFT.stress.caught)
      reveal(node.data, true)
    } else if (outcome === 'smuggler') {
      // A person on false papers, tased at the window: stopped, but the taser was too much.
      st.caught++
      pay(Math.round(SHIFT.pay.catch / 2), 'Smuggler stopped. The taser was not needed')
      reveal(node.data, true)
      sendAway(node, 1800)
    } else if (outcome === 'flagged') {
      // Sent to the screening room: the verdict (and the pay) comes from there.
      screening.flag(node)
    } else if (outcome === 'skipped') {
      // Crash out: nobody was at the desk (blackoutToll deals with the passenger).
    } else {
      st.mistakes++
      addStress(outcome === 'wrongTase' ? SHIFT.stress.wrongTase : SHIFT.stress.wrongTase * 0.6)
      pay(SHIFT.pay.wrongTase, outcome === 'wrongTase' ? 'You tased an innocent passenger' : 'False alarm')
      reveal(node.data, false)
      sendAway(node, 1800)
    }
    if (node.data.survivor) landing.onResolved(node, outcome)
    station.hideCard()
    station.hidePass()
    station.setLamps({})
    bench[station.index] = newBench()
    deskItems = null
    setTimeout(() => {
      if (slots[station.index]) return // the next passenger is already at this window
      station.setFeed('none')
      station.paintTerminal({})
    }, 1600)
    const done = st.handled >= st.total
    slots[station.index] = null
    freeAt[station.index] = time + 2
    refocus()
    if (cur) {
      // The other window is still busy: its objective stays up (refreshDesk).
    } else if (done) {
      setObjective('Shift almost over', 'That was the last check-in. Finish the X-ray line, then hang tight...', STEP_TOTAL)
    } else {
      setObjective('Check in the passenger', 'Next passenger, please. They will come to the next free window.', 1)
      setTimeout(() => {
        if (!st.over) callNext()
      }, 2200)
    }
  }

  // --- Interactions ---
  const mineAt = (s) => (slots[s.index] && !slots[s.index].resolved ? slots[s.index] : null)
  function enabledTargets() {
    const out = []
    if (!st.inv.taser) out.push({ id: 'dock', mesh: globalHits.dock.mesh, anchor: globalHits.dock.anchor, prompt: 'Take Taser' })
    if (!st.inv.soda) out.push({ id: 'cooler', mesh: globalHits.cooler.mesh, anchor: globalHits.cooler.anchor, prompt: 'Grab Soda (free)' })
    out.push({ id: 'lock', mesh: globalHits.lock.mesh, anchor: globalHits.lock.anchor, prompt: 'Lockdown' })
    out.push({ id: 'cams', mesh: globalHits.cams.mesh, anchor: globalHits.cams.anchor, prompt: 'Watch Cameras' })
    out.push({ id: 'door', mesh: globalHits.door.mesh, anchor: globalHits.door.anchor, prompt: exitDoor.isOpen ? 'Close Door' : 'Open Door' })
    for (const t of security.targets()) out.push(t)
    for (const t of screening.targets()) out.push(t)
    for (const t of coworkers.targets()) out.push(t)
    for (const t of lockdown.targets()) out.push(t)
    for (const t of ghosts.targets()) out.push(t)
    for (const t of landing.targets()) out.push(t)
    for (const t of killer.targets()) out.push(t)
    for (const t of endless.targets()) out.push(t)
    // Every desk machine works on its own, in any order, with or without a passenger.
    for (const s of stations) {
      const add = (id, prompt, extra) => out.push({ id, station: s, mesh: s.hits[id], anchor: toWorld(s.anchors[id], new Vector3()), prompt, ...extra })
      const b = bench[s.index]
      const c = mineAt(s)
      add('bell', 'Ring Bell', { rayOnly: true })
      if (st.n >= SHIFT.screening.from && c && c.arrived) add('flag', screening.busy ? 'Screening room in use' : 'Flag for Screening')
      if (s.cardOnDesk()) add('card', 'Take ID')
      add('scanner', 'Scan ID')
      add('monitor', 'View Screen')
      add('camera', 'Take Photo')
      add('printer', b.printed ? 'Take Pass' : b.printing ? 'Printing...' : 'Print Pass')
      if (c && c.greeted) add('window', c.node.data.survivor ? 'Send to the Medic' : st.holding === 'pass' ? 'Give Pass' : 'Wave Through')
    }
    return out
  }

  function pickTarget() {
    if (hud.isViewOpen() || st.over || fear.busy || cams.open || screening.testOpen) return null
    if (lockdown.hidden) return lockdown.targets()[0] // from inside the locker the only thing to do is leave
    if (ghosts.busy) return null // both hands on the breaker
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

  function voidPass() {
    const cv = P.canvas(512, 200)
    const g = cv.getContext('2d')
    g.fillStyle = '#f4f4f4'
    g.fillRect(0, 0, 512, 200)
    g.fillStyle = '#b3261e'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '900 72px Fredoka, sans-serif'
    g.fillText('VOID', 256, 80)
    g.font = '600 24px Fredoka, sans-serif'
    g.fillText('NO PASSENGER ON FILE', 256, 146)
    return cv
  }

  function printerUse(s) {
    const b = bench[s.index]
    const c = mineAt(s)
    const local = !actor
    if (b.printing) return
    if (!b.printed) {
      b.printing = true
      sfx.printer()
      const data = c?.arrived ? c.node.data : null
      s.printPass(
        (cv) => cv.getContext('2d').drawImage(data ? P.paintBoardingPass(data, AIRPORT_NAME[0]) : voidPass(), 0, 0),
        () => {
          if (bench[s.index] !== b) return
          b.printing = false
          b.printed = true
          b.forData = data
          if (data && slots[s.index] === c && !c.resolved) c.printed = true
          else if (!data && local) hud.toast('Printed a void pass: nobody at this window.', '')
        }
      )
    } else {
      sfx.pickup()
      s.hidePass()
      b.printed = false
      const valid = !!c && b.forData === c.node.data
      hold(valid ? 'pass' : 'void')
      if (local) viewmodel.pass.setCanvas(b.forData ? P.paintBoardingPass(b.forData, AIRPORT_NAME[0]) : voidPass())
      if (valid) c.printed = true
    }
  }

  // The desk intercom: send the passenger at this window to the screening room.
  function flagPassenger(s) {
    const c = mineAt(s)
    s.pressFlag()
    if (!c || !c.arrived) {
      sfx.error()
      hud.toast('Nobody at this window to flag.', '')
      return
    }
    if (screening.busy) {
      sfx.error()
      hud.toast('The screening room is in use. Deal with that suspect first.', 'bad')
      return
    }
    sfx.intercomCall()
    hud.say('Intercom', `${c.node.data.name.split(' ')[0]}, please step into the screening room.`, { hold: 2 })
    hud.toast('Flagged. Meet them in the screening room (right wall).', 'gold')
    resolve('flagged', c)
  }

  // Flagging takes the passenger off the desk for good, so the local press asks first
  // (hud.replies: keys 1 / 2, E = yes, or tap). A relayed press was already confirmed.
  let flagAsk = null // { t, c, until }
  function askFlag(t) {
    const c = mineAt(t.station)
    if (!c || !c.arrived || screening.busy || killer.choosing) return false // nothing to confirm: the press gives its own feedback
    flagAsk = { t, c, until: time + 12 }
    sfx.pickup()
    hud.replies({ title: `Send ${c.node.data.name.split(' ')[0]} to the screening room?`, options: ['Yes, send to Screening', 'Cancel'] })
    return true
  }
  function answerFlag(yes) {
    const a = flagAsk
    if (!a) return
    flagAsk = null
    hud.replies(null)
    if (!yes || a.c.resolved || slots[a.t.station.index] !== a.c) return
    if (shared()) tell('desk', [a.t.station.index, 'flag', st.holding, a.c.node.data.qi ?? -1])
    runTarget('flag', a.t.station)
  }

  function interact() {
    if (!st || st.over || fear.busy || screening.testOpen) return
    if (flagAsk) {
      answerFlag(true)
      return
    }
    if (cams.open) {
      cams.close()
      return
    }
    if (hud.isViewOpen()) {
      hud.closeView()
      return
    }
    const t = target
    if (!t) return
    if (t.id === 'flag' && askFlag(t)) return
    // In a team the press is told to the others first (with what this player was holding), then
    // done here; they replay it through runTarget with `actor` set.
    if (shared()) {
      if (DESK_SHARED.has(t.id)) tell('desk', [t.station.index, t.id, st.holding, mineAt(t.station)?.node.data.qi ?? -1])
      else if (t.id === 'lock') tell('lock')
      else if (t.id === 'scr:clear' || t.id === 'scr:detain') tell('scr', ['press', screening.node?.data.qi ?? -1, t.id])
      else if (t.id.startsWith('sec:')) {
        const c = security.debug().cur
        tell('sec', [t.id, t.id === 'sec:start' && !!c && c.step === 2 && c.stage === 'ready'])
      }
    }
    runTarget(t.id, t.station)
    if (shared() && t.id === 'door') tell('door', exitDoor.isOpen)
  }

  // The desk presses every teammate has to see happen (the rest are personal: taser dock,
  // cooler, View Screen, the camera desk).
  const DESK_SHARED = new Set(['flag', 'card', 'scanner', 'camera', 'printer', 'window', 'bell'])
  function runTarget(id, s) {
    const t = { id }
    if (t.id.startsWith('scr:')) {
      screening.interact(t.id)
      return
    }
    if (t.id.startsWith('cw:')) {
      coworkers.interact(t.id)
      return
    }
    if (t.id.startsWith('ld:')) {
      lockdown.interact(t.id)
      return
    }
    if (t.id.startsWith('gh:')) {
      ghosts.interact(t.id)
      return
    }
    if (t.id.startsWith('ln:')) {
      landing.interact(t.id)
      return
    }
    if (t.id.startsWith('kl:')) {
      killer.interact(t.id)
      return
    }
    if (t.id.startsWith('en:')) {
      endless.interact(t.id)
      return
    }
    switch (t.id) {
      case 'flag':
        flagPassenger(s)
        break
      case 'dock':
        st.inv.taser = true
        dockTaserVisible(false)
        sfx.equip()
        selectSlot('taser', true)
        hud.toast('Taser equipped. Click / TASE to fire.', 'gold')
        break
      case 'cooler':
        // The cooler never runs out: it restocks as soon as you take a can.
        st.inv.soda = true
        sfx.thunk()
        sfx.pickup()
        hud.toast('Grabbed a FIZZ. Press 2 to drink it and calm down. The cooler restocks.', '')
        break
      case 'lock':
        pressLockdown()
        break
      case 'cams':
        if (!lockdown.powered) {
          sfx.error()
          hud.toast('The monitors are dead. Throw the breakers first.', 'bad')
        } else cams.openPanel()
        break
      case 'door':
        exitDoor.toggle()
        break
      case 'bell':
        sfx.bell()
        break
      case 'card': {
        const c = mineAt(s)
        if (!c || !s.cardOnDesk()) break
        sfx.pickup()
        s.hideCard()
        hold('id')
        if (!actor) viewmodel.id.setCanvas(cardCanvas(c.node.data))
        break
      }
      case 'scanner': {
        const c = mineAt(s)
        if (c?.proc.scanned) {
          s.scanIdle(true)
          sfx.beep(true)
          hud.toast('ID already scanned.', '')
        } else if (!c || c.scanBusy || !(held() === 'id' || s.cardOnDesk())) {
          // The machine still runs: it just has nothing to read.
          s.scanIdle(false)
          sfx.scan()
          setTimeout(() => sfx.beep(false), 350)
          hud.toast(c ? 'No ID card to scan yet.' : 'Scanner ready. Nothing to scan.', '')
        } else {
          c.scanBusy = true
          hold(null)
          sfx.scan()
          s.scanCard(() => {
            if (slots[s.index] !== c || c.resolved) return
            c.scanBusy = false
            c.proc.scanned = true
            sfx.beep(true)
            s.paintTerminal({ p: c.node.data, scanned: true, photo: c.proc.photo, status: 'ID READ OK' })
          })
        }
        break
      }
      case 'monitor':
        if (mineAt(s)) {
          tutViewed = mineAt(s)
          openView(s)
        }
        else {
          sfx.error()
          hud.toast('No signal: nobody at this window.', '')
        }
        break
      case 'camera':
        takePhoto(s)
        break
      case 'printer':
        printerUse(s)
        break
      case 'window': {
        const c = mineAt(s)
        if (!c || !c.greeted) break
        if (c.node.data.survivor) {
          resolve('medic', c)
          break
        }
        sfx.slide()
        const gave = held() === 'pass'
        hold(null)
        if (gave) c.proc.pass = true
        else say(c.node, "Um... where's my boarding pass?", 2.2)
        s.givePass(() => {
          if (slots[s.index] === c) resolve('approved', c)
        }, gave)
        break
      }
      default:
        if (t.id.startsWith('sec:')) security.interact(t.id)
    }
  }

  // --- View Screen ---
  function rtToDataUrl(rt, glitch = false, station = null) {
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
      ctx.fillText(`${clockText()}  CAM ${(station?.index ?? 0) + 1}`, 6, h - 5)
      return c.toDataURL('image/png')
    } catch {
      return null
    }
  }

  function openView(s) {
    const c = mineAt(s)
    if (!c) return
    renderFeed(true, s)
    const live = rtToDataUrl(feedRTs[s.index], false, s)
    hud.openView({ p: c.node.data, idImg: cardCanvas(c.node.data).toDataURL('image/png'), liveImg: live, photoImg: c.photoImg ?? null, scanned: c.proc.scanned })
  }

  // --- Camera feed + photo ---
  function aimCam(cam, station) {
    cam.position.copy(station.lensWorld())
    cam.lookAt(station.faceWorld())
  }
  // Is a world-space sphere inside the player's view? Monitors nobody can see are not redrawn.
  const viewFrustum = new Frustum()
  const viewMatrix = new Matrix4()
  const seenTmp = new Vector3()
  let viewFrame = -1
  let frame = 0
  function inView(point, r) {
    if (viewFrame !== frame) {
      viewFrame = frame
      camera.updateMatrixWorld()
      viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert())
      viewFrustum.setFromProjectionMatrix(viewMatrix)
    }
    return viewFrustum.intersectsSphere(sphereTmp.set(point.x, point.y, point.z), r) || camera.position.distanceToSquared(point) < 1
  }
  const sphereTmp = new Sphere()
  const wallScreenAt = new Vector3(O.x - 5.6, O.y + 1.9, O.z + SHIFT.room.maxZ - 0.95)
  // Desk monitors: a live feed is a second pass over the scene, so each window redraws it at the
  // preset's feedHz (not every few frames), and only while its monitor is on screen.
  const feedEvery = 1 / (preset.feedHz ?? 12)
  const feedNext = SHIFT.stations.map(() => 0)
  function renderFeed(force = false, only = null) {
    frame++
    for (const c of slots) {
      const s = c?.station
      if (!s || (only && s !== only) || s.feedMode !== 'live' || s.photoShowing()) continue
      if (!force) {
        if (time < feedNext[s.index]) continue
        if (!inView(toWorld(s.anchors.monitor, seenTmp), 0.7)) continue
        feedNext[s.index] = time + feedEvery
      }
      aimCam(feedCam, s)
      const au = renderer.shadowMap.autoUpdate
      renderer.shadowMap.autoUpdate = false
      const vm = viewmodel.root.visible
      viewmodel.root.visible = false
      lightPool.renderFrom(feedCam.position, () => {
        renderer.setRenderTarget(feedRTs[s.index])
        renderer.render(scene, feedCam)
        renderer.setRenderTarget(null)
      })
      viewmodel.root.visible = vm
      renderer.shadowMap.autoUpdate = au
    }
  }

  // The camera works any time: with a passenger at the window it takes their check-in photo,
  // with nobody there it just photographs the empty window.
  function takePhoto(s) {
    const b = bench[s.index]
    const local = !actor
    if (b.photoBusy) return
    b.photoBusy = true
    const first = mineAt(s)
    const subject = first?.arrived ? first : null
    sfx.shutter()
    setTimeout(() => {
      b.photoBusy = false
      if (!st || st.over || !active) return
      if (subject && mineAt(s) !== subject) return
      // Flash: a bright point light at the lens for the capture and a few frames after.
      flashLight.position.copy(s.lensWorld())
      flashLight.intensity = 4 // gentle for the capture itself...
      s.flash()
      aimCam(photoCam, s)
      const au = renderer.shadowMap.autoUpdate
      renderer.shadowMap.autoUpdate = false
      const vm = viewmodel.root.visible
      viewmodel.root.visible = false
      lightPool.renderFrom(photoCam.position, () => {
        renderer.setRenderTarget(photoRT)
        renderer.render(scene, photoCam)
        renderer.setRenderTarget(null)
      })
      viewmodel.root.visible = vm
      renderer.shadowMap.autoUpdate = au
      flashLight.intensity = 22 // ...then the visible pop in the room
      const lp = s.lensWorld()
      burst(glints, 10, lp.x, lp.y, lp.z, 0.8, 0.3)
      s.setFeed('photo', photoRT.texture, 4)
      if (!subject) {
        s.paintTerminal({ status: 'PHOTO: NO SUBJECT' })
        sfx.beep(false)
        if (local) hud.toast('Click! A photo of an empty window.', '')
      } else {
        const c = subject
        const reveal = !!c.node.data.anomaly?.tells.includes('photo')
        c.photoImg = rtToDataUrl(photoRT, reveal, s)
        c.photo = true
        c.proc.photo = true
        s.paintTerminal({ p: c.node.data, scanned: c.proc.scanned, photo: true, status: reveal ? 'PHOTO ERROR: SUBJECT NOT RECOGNISED' : 'PHOTO CAPTURED' })
        if (reveal) {
          sfx.glitch(1)
          sfx.beep(false)
          if (local) addStress(SHIFT.stress.scare * 0.5)
          c.warn =
            st.n === 1
              ? { title: 'Something is wrong...', text: "That's no passenger. Grab the taser off the right wall and tase it, or slam the LOCKDOWN button." }
              : { title: 'Check in the passenger', text: 'The photo came out... wrong. Decide: print their pass, or deal with them.' }
        }
      }
      setTimeout(() => {
        if (!active) return
        s.setFeed(mineAt(s) ? 'live' : 'none', feedRTs[s.index].texture)
      }, 4000)
    }, 320)
  }

  // --- Lockdown ---
  function pressLockdown() {
    sfx.click()
    sfx.alarm()
    lockT = 1
    const at = slots.filter((c) => c && c.arrived && !c.resolved)
    if (!at.length) {
      hud.toast('Nobody at the windows. The alarm echoes down the hall.', '')
      if (!actor) addStress(2)
      return
    }
    setTimeout(() => sfx.rollerShutter(), 50)
    // The shutters come down on every window with someone at it.
    for (const c of at) {
      const s = c.station
      s.setShutter(true)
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
          resolve('lockdown', c)
        } else {
          say(c.node, 'Hey! What is going on?!', 2)
          resolve('wrongLock', c)
        }
        setTimeout(() => s.setShutter(false), 3500)
      }, 900)
    }
  }

  // --- Taser + soda ---
  function selectSlot(id, silent = false) {
    if (!st || st.over || fear.busy || cams.open) return
    if (flagAsk) {
      // The screening question is up: 1 = yes, 2 = cancel.
      if (id === 'taser') answerFlag(true)
      else if (id === 'soda') answerFlag(false)
      return
    }
    if (killer.choosing) {
      // He is waiting for an answer: 1-3 are what you say.
      const i = ['taser', 'soda', 'crucifix'].indexOf(id)
      if (i >= 0) killer.pick(i)
      return
    }
    const have = st.inv[id]
    if (!have) {
      if (!silent) hud.toast(id === 'taser' ? 'The taser hangs on its dock, right wall.' : id === 'soda' ? 'Grab a soda from the staff cooler.' : id === 'ext' ? 'The extinguisher hangs on the back wall, left of the staff door.' : 'The crucifix hangs on the back wall, by the lockers.', '')
      return
    }
    st.equipped = st.equipped === id ? null : id
    if (st.equipped) {
      viewmodel.raise()
      sfx.equip()
    }
  }

  function use() {
    if (!st || st.over || fear.busy || cams.open || lockdown.hidden || ghosts.busy || screening.testOpen || hud.isViewOpen()) return
    if (st.equipped === 'soda') drink()
    else if (st.equipped === 'taser') fire()
    else if (st.equipped === 'crucifix') ghosts.useCrucifix(time)
    else if (st.equipped === 'ext') landing.spray()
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
    st.taserReadyAt = time + S.taserCooldown()
    viewmodel.kick()
    sfx.taser()
    raycaster.setFromCamera(center, camera)
    raycaster.far = SHIFT.taser.range + 14
    raycaster.layers.set(0)
    const nodes = [...slots.map((c) => c?.node), waiting, screening.node, ...security.nodes(), ...coworkers.nodes(), ...lockdown.nodes()].filter((n) => n && n.alive && n.dissolve <= 0)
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
    tell('tase', [node?.data.qi ?? -1, [from.x, from.y, from.z], [to.x, to.y, to.z]])
    if (node) tased(node)
  }

  // via = 'taser' | 'crucifix' (the only thing a spirit answers to).
  function tased(node, via = 'taser') {
    if (node.data.anomaly?.cls === 'spirit' && via !== 'crucifix') {
      // Nothing there to hit.
      node.jitter = 0.4
      sfx.passThrough()
      addStress(SHIFT.stress.spiritMiss)
      hud.toast('It went straight through. That is not a body.', 'bad')
      return
    }
    node.jitter = 1.1
    if (node.data.killer) killer.onHurt(node) // he is a person, and he will remember it
    const anomaly = !!node.data.anomaly
    const wp = node.g.getWorldPosition(new Vector3())
    if (anomaly) {
      sfx.glitch(1.2)
      staff.alert(node.x, node.z, 'alert')
      setTimeout(() => {
        sfx.dissolve()
        startDissolve(node)
        burst(ash, 70, wp.x, wp.y + 1, wp.z, 1.4, 1.2)
        burst(embers, 40, wp.x, wp.y + 1.2, wp.z, 1.2, 1.4)
      }, 700)
    } else {
      sfx.gasp?.(node.data.voice, 0.9)
      setTimeout(() => say(node, node.data.lines.hurt, 2.4, 'hurt'), 600)
    }
    if (slotOf(node)) resolve(anomaly ? 'caught' : node.data.smuggler ? 'smuggler' : 'wrongTase', slotOf(node))
    else if (screening.node === node) screening.onTased(node, anomaly)
    else if (coworkers.owns(node)) coworkers.onTased(node, anomaly)
    else if (lockdown.owns(node)) lockdown.onTased(node)
    else if (node.sec) {
      // Tased somewhere along the passenger route (corridor, security hall, waiting area).
      if (anomaly) {
        st.caught++
        st.letThrough = Math.max(0, st.letThrough - 1)
        pay(SHIFT.pay.catch, 'Anomaly contained!')
        addStress(SHIFT.stress.caught)
        reveal(node.data, true)
        security.onTased(node)
      } else {
        st.mistakes++
        addStress(SHIFT.stress.wrongTase)
        pay(SHIFT.pay.wrongTase, 'You tased an innocent passenger')
      }
    } else if (waiting === node) {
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
      if (node.data.survivor) landing.onResolved(node, anomaly ? 'caught' : 'wrongTase')
      if (st.handled >= st.total && !liveSlots().length) st.endAt = time + (scare ? 11 : 3)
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
    staff.alert(player.position.x - O.x, player.position.z - O.z, 'scare')
    const look = { ...data.look, face: 'hollow', colors: { ...data.look.colors, glasses: false } }
    scareFig = buildFigure(look)
    const fwd = camera.getWorldDirection(new Vector3())
    fwd.y = 0
    fwd.normalize()
    const pos = camera.getWorldPosition(new Vector3()).addScaledVector(fwd, 0.95)
    scareFig.position.set(pos.x, player.position.y - 0.05, pos.z)
    scareFig.scale.multiplyScalar(1.08)
    if (data.look.stretched) scareFig.scale.y *= 1.22
    setTimeout(() => reveal(data, false), 1300)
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

  // --- Crash out ---
  // Fear hit 100%. The first time on a shift you black out and come round at your post:
  // whoever was waiting has gone, anything that was among them walked straight in, and the
  // shift bonus is lost. The next time ends the shift.
  function crashOut() {
    if (fear.busy || st.over) return
    const final = st.blackouts >= SHIFT.fear.blackouts
    st.blackouts++
    S.recordCrashOut()
    hud.setPrompt(null)
    hud.hideTalk()
    if (hud.isViewOpen()) hud.closeView()
    screening.closeTest()
    cams.close()
    if (lockdown.hidden) lockdown.interact('ld:hide')
    st.equipped = null
    if (final) {
      st.crashed = true
      fear.crash({ final: true, onDark: () => lockdown.abort(), onEnd: () => endShift(true) })
      return
    }
    let toll = null
    fear.crash({
      onDark: () => {
        lockdown.abort()
        landing.abort()
        toll = shared() ? { left: 0, slipped: 0 } : blackoutToll()
        respawn?.()
        st.stress = SHIFT.fear.wake
        lightsOff = 0
      },
      onWake: () => {
        startFlicker(true)
        const { left, slipped } = toll
        hud.toast(left ? `You blacked out. ${left} passenger${left > 1 ? 's' : ''} gave up waiting.` : 'You blacked out.', 'bad')
        for (let i = 0; i < slipped; i++) pay(SHIFT.pay.missed, 'Something walked past your empty desk')
        setTimeout(() => hud.toast('No shift bonus tonight. Crash out again and the shift is over.', 'bad'), 1700)
      },
    })
  }

  // Everyone who had not been checked in yet is gone when you wake. Returns
  // { left: passengers who gave up, slipped: anomalies that got in and are fined right away }.
  function blackoutToll() {
    let left = 0
    let slipped = 0
    let first = null
    const lose = (data, node) => {
      st.handled++
      if (data.anomaly) {
        slipped++
        st.letThrough++
        first ??= data
        if (node) removePassenger(node) // it is simply not there any more
      } else {
        left++
        if (node) {
          node.path = []
          node.onArrive = null
          node.inQueue = false
          sendAway(node, 300)
        }
      }
    }
    // A suspect in the screening room does not wait either (already counted as handled).
    const sd = screening.abandon()
    if (sd) {
      if (sd.anomaly) {
        slipped++
        st.letThrough++
        first ??= sd
      } else left++
    }
    for (const data of st.queue) lose(data, null)
    st.queue.length = 0
    if (waiting) {
      const n = waiting
      waiting = null
      lose(n.data, n)
    }
    const atDesk = liveSlots()
    for (const c of atDesk) {
      const n = c.node
      st.handled-- // resolve() counts this one itself
      lose(n.data, n)
      resolve('skipped', c)
    }
    if (!atDesk.length && st.handled >= st.total) {
      setObjective('Shift almost over', 'Nobody is left at check-in. Finish the X-ray line, then hang tight...', STEP_TOTAL)
    }
    // One of the things that got in comes back for you (the jumpscare charges for that one).
    if (first && !scare) {
      scare = { at: time + 9 + Math.random() * 6, data: first }
      slipped--
    }
    return { left, slipped }
  }

  // --- Shift end ---
  function endShift(crashed) {
    if (st.over) return
    st.over = true
    killer.finish()
    cams.close()
    hud.setPrompt(null)
    hud.hideTalk()
    setTension(0)
    if (crashed) {
      sfx.crashOut()
      hud.flash('red')
      const death = bloxity.showDeathScreen() // Boxity's ads + countdown; the button below waits for it
      hud.openSummary({
        gate: death,
        title: st.endless ? 'RUN OVER' : 'CRASHED OUT',
        sub: st.endless ? `The fear got to you on Endless ${st.n}, shift ${st.run} of your run. Furthest so far: ${S.state.bestEndless || 'none'}.` : `The fear got to you on Shift ${st.n}. Take a breather in the lobby.`,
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
    tutorial.finish(true) // the shift ran to its end: the tutorial is over either way
    const blacked = st.blackouts > 0
    S.tickCoworkers(!blacked && st.mistakes === 0 && st.letThrough === 0)
    const bonus = blacked ? 0 : SHIFT.pay.completeBonus(st.n) * (st.hard ? 2 : 1) * (landing.cleared ? 2 : 1) // a Major Incident seen through doubles it
    const got = bonus ? S.addCash(bonus * st.payMul * S.payScale(st.n) * S.payBonus()) : 0
    st.earned += got
    S.questProgress('catch', st.caught)
    if (!blacked && st.mistakes === 0 && st.letThrough === 0) S.questProgress('clean', 1)
    // Endless keeps its own records and never moves the story on.
    const calls = st.checkedIn + st.caught + st.mistakes + st.letThrough
    const accuracy = calls ? Math.round(((st.checkedIn + st.caught) / calls) * 100) : 100
    const rec = st.endless ? S.recordEndless(st.n, accuracy) : null
    if (!st.endless) S.recordShift(st.n, st.hard)
    sfx.shiftComplete()
    burst(glints, 60, player.position.x, player.position.y + 2.2, player.position.z, 2, 1.5)
    hud.openSummary({
      title: st.endless ? `ENDLESS ${st.n} ${blacked ? 'SURVIVED' : 'COMPLETE'}` : blacked ? `SHIFT ${st.n} SURVIVED` : `SHIFT ${st.n} COMPLETE`,
      bad: blacked,
      sub: blacked ? 'You crashed out on the job. No shift bonus tonight.' : st.letThrough ? 'You made it... but something got through tonight.' : 'Clean shift. The terminal is quiet. For now.',
      rows: [
        ['Passengers checked in', st.checkedIn],
        ['Anomalies caught', st.caught],
        ['Anomalies let through', st.letThrough, st.letThrough ? 'neg' : ''],
        ['Mistakes', st.mistakes, st.mistakes ? 'neg' : ''],
        ['Gate guard fines', st.fines ? `${st.fines} (-$${st.fined})` : 'None', st.fines ? 'neg' : ''],
        blacked ? ['Shift bonus', 'Lost (crashed out)', 'neg'] : ['Shift bonus', `+$${got}`, 'pos'],
        ['Total cash earned', `+$${st.earned}`, 'pos'],
        ['Penalties', `-$${st.lost}`, st.lost ? 'neg' : ''],
        ['Crew', st.size > 1 ? `${st.size} players  ·  pay +${payBonus(st.size)}%` : 'Solo  ·  no crew pay bonus', st.size > 1 ? 'pos' : ''],
        ...(st.endless
          ? [
              ['Accuracy', `${accuracy}%${rec.accuracy ? '  NEW BEST' : ''}`, rec.accuracy ? 'pos' : ''],
              ['Run', `${st.run} shift${st.run > 1 ? 's' : ''}  ·  pay x${endless.payMul().toFixed(1)}`],
              ['Furthest', `Endless ${S.state.bestEndless}${rec.furthest ? '  NEW BEST' : ''}`, rec.furthest ? 'pos' : ''],
            ]
          : [['Rank', rankFor(S.state.bestShift)]]),
      ],
      button: st.endless ? 'Cash Out' : 'Back to the Lobby',
      alt: st.endless ? { label: `Next: Endless ${st.n + 1}`, onClick: () => nextShift() } : null,
    })
  }

  // Endless: straight into the next shift. Half your fear comes with you.
  function nextShift() {
    const next = { run: st.run + 1, carry: st.stress * SHIFT.endless.carry }
    const n = st.n + 1
    exit()
    enter(n, { endless: next })
    respawn?.()
    sfx.nextShift()
    hud.toast(`Shift ${next.run} of your run. Fear carried over: ${Math.round(st.stress)}%.`, 'gold')
  }

  function leave() {
    bloxity.hideDeathScreen() // a no-op unless a crash-out screen is still open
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
  // en = { run, carry } for a shift of an Endless run (run = which shift of the run, carry = fear brought along).
  function enter(n, { hard = false, endless: en = null, team = null } = {}) {
    const size = Math.max(1, Math.min(TEAM.max, team?.size ?? 1))
    resetState(n, hard, !!en, size, team?.seed ?? 0)
    st.team = team
    tutViewed = null
    // Shift 1 of a brand-new player (solo, normal mode): the guided tutorial. Skipped or finished = never again.
    if (n === 1 && !hard && !en && !team && S.needsTutorial()) tutorial.begin()
    else tutorial.end()
    crewNow = size
    st.endless = !!en
    st.run = en?.run ?? 1
    if (en?.carry) st.stress = Math.max(st.stress, Math.min(90, en.carry))
    active = true
    lightPool.register()
    lightPool.reset()
    camera.far = 260 // indoors: a tighter far plane keeps the depth buffer precise (no z-fighting)
    camera.updateProjectionMatrix()
    time = 0
    elapsed = 0
    flagAsk = null
    hud.replies(null)
    slots.fill(null)
    freeAt.fill(0)
    flowq.length = 0
    secq.length = 0
    hostTick = 0
    cur = null
    waiting = null
    scare = null
    lightsOff = 0
    flicker = 0
    nextEvent = 30 + Math.random() * 20
    ledShown = -1
    taserLabelState = ''
    for (const s of stations) s.reset()
    for (let i = 0; i < bench.length; i++) bench[i] = newBench()
    deskItems = null
    exitDoor.reset()
    security.reset()
    staff.reset()
    fear.reset()
    screening.reset()
    screening.setVisible(true)
    cams.reset()
    // The event systems are not shared between teammates yet: a team shift runs without the
    // night crew, hauntings, the landing, the killer and lockdowns (see the update loop).
    coworkers.reset(team ? undefined : n)
    lockdown.reset()
    ghosts.reset(team ? 0 : n)
    landing.reset(team ? 0 : n)
    if (team) killer.reset()
    else killer.begin(n)
    endless.begin(n, !!en)
    slippedData.length = 0
    lockRolled = false
    wasLocked = false
    setSpeed?.(SHIFT.speedScale)
    secObj = null
    lastObjective = null
    shownKey = ''
    // Clear any leftover passengers.
    for (const o of [...root.children]) if (o.userData.passengerNode) root.remove(o)
    dockTaserVisible(true)
    for (const e of emitters) e.setVisible(true)
    scene.add(camera)
    viewmodel.root.visible = true
    hud.setBanner(en ? `Endless ${n}` : `Shift ${n}`, en ? `PAY x${endless.payMul().toFixed(1)}` : hard ? 'HARD MODE' : '')
    hud.setCrew(crewLine(size))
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
    tutorial.end()
    passengerAudio.on = false
    camera.far = CAMERA.far
    camera.updateProjectionMatrix()
    hud.show(false)
    for (const e of emitters) e.setVisible(false)
    scene.remove(camera)
    viewmodel.root.visible = false
    if (scareFig) scene.remove(scareFig)
    for (const l of loops) l?.stop?.()
    loops.length = 0
    for (const o of [...root.children]) if (o.userData.passengerNode) root.remove(o)
    slots.fill(null)
    flowq.length = 0
    secq.length = 0
    cur = null
    waiting = null
    security.reset()
    exitDoor.reset()
    fear.reset()
    screening.reset()
    screening.setVisible(false)
    cams.reset()
    coworkers.reset()
    lockdown.reset()
    ghosts.reset()
    landing.reset()
    killer.reset()
    endless.reset()
    secObj = null
    setTension(0)
  }

  // --- Per frame ---
  const proj = new Vector3()
  function update(dt) {
    updateFrame(dt)
    // After every system has set its lights: hand the strongest ones near the camera to the real pool.
    if (active && st) lightPool.update(dt, camera)
  }
  function updateFrame(dt) {
    if (!active || !st) return
    time += dt
    elapsed += dt

    // A camera feed puts the game's camera on its mount; then fear re-poses it (sway, the
    // fall) before anything aims through it.
    cams.apply(dt)
    lockdown.applyCamera()
    fear.update(dt, { stress: st.stress, over: st.over, firstPerson: isFirstPerson() && !cams.open })

    // Passengers (footsteps and glances use the player's room-local position).
    passengerAudio.on = true
    passengerAudio.px = player.position.x - O.x
    passengerAudio.pz = player.position.z - O.z
    passengerAudio.surfaceAt = (x, z) => room.surfaceAt(x, z)
    camera.getWorldDirection(lookTmp)
    const ll = Math.hypot(lookTmp.x, lookTmp.z) || 1
    // On a monitor you are looking at a screen, not at them: nothing counts as watched.
    passengerAudio.lx = cams.open ? 0 : lookTmp.x / ll
    passengerAudio.lz = cams.open ? 0 : lookTmp.z / ll
    classFx(dt)
    refocus()
    if (shared()) {
      pump(flowq)
      pump(secq)
    }
    // The line keeps itself moving, solo too (the host's client in a team; it also picks the
    // line up when the host role moves here). The timers in callNext / resolve run on the wall
    // clock and the windows free up on game time, so a missed call must not stall the queue.
    hostTick -= dt
    if (hostTick <= 0 && hosting() && !st.over) {
      hostTick = 1
      if (waiting && !waiting.alive) {
        // Gone from the queue without being dealt with: it still counts, or the shift never ends.
        waiting = null
        st.handled++
      } else if (waiting && !waiting.inQueue && !waiting.path.length) {
        waiting.faceYaw = 0
        waiting.inQueue = true // stopped short of the queue mark
      }
      spawnWaiting()
      callNext()
    }
    // The screening question goes away if the passenger does, you walk off, or nobody answers.
    if (flagAsk && (flagAsk.c.resolved || time > flagAsk.until || screening.busy || Math.abs(player.position.x - (O.x + flagAsk.t.station.x)) > 4.5)) answerFlag(false)
    for (const c of slots) if (c?.node) updatePassenger(c.node, dt, time)
    if (waiting) updatePassenger(waiting, dt, time)
    for (const n of leaving()) updatePassenger(n, dt, time)
    coworkers.update(dt, time)
    lockdown.update(dt, time)
    ghosts.update(dt, time)
    landing.update(dt, time)
    killer.update(dt, time)
    endless.update(dt, time)
    // A Major Incident: once enough of the ordinary line is through, the aircraft comes in.
    if (!shared() && !st.over && !fear.busy && !lockdown.active && !screening.testOpen && landing.due(st)) landing.start()
    // A lockdown starts when too much has got through, or by chance late in a shift.
    if (!shared() && !lockdown.done && !landing.active && !st.over && !fear.busy && !screening.testOpen) {
      const L = SHIFT.lockdown
      if (st.letThrough >= L.letThrough) lockdown.start()
      else if (!lockRolled && st.handled >= st.total * 0.7 && st.total > 0) {
        lockRolled = true
        if (st.n >= L.from && Math.random() < L.chance(st.n)) lockdown.start()
      }
    }
    if (wasLocked && !lockdown.active && !st.over) {
      // Lifted: the queue moves again.
      callNext()
      spawnWaiting()
    }
    wasLocked = lockdown.active

    // Greeting: the passenger speaks once you come to the desk.
    // (Any player: a teammate walking up to the other window greets that passenger.)
    for (const c of slots) {
      if (!c || !c.arrived || c.greeted || c.resolved) continue
      const wx = O.x + c.station.x
      const wz = O.z + R.minZ + 1.6
      let d = Math.hypot(player.position.x - wx, player.position.z - wz)
      for (const r of remotePlayers) d = Math.min(d, Math.hypot(r.x - wx, r.z - wz))
      if (d < 3.6) greet(c)
      else if (time - c.arrivedAt > 22 && !lockdown.active) {
        c.arrivedAt = time
        sfx.bell()
        // Away from the desk? Dez tells them to wait (if he is there, and likes you).
        const away = d > 6
        if (!(away && coworkers.covers())) {
          say(c.node, 'Hello? Is anyone working here?', 2)
          addStress(3)
        }
      }
    }

    refreshDesk()
    for (const s of stations) s.update(dt)
    arc.update(dt)
    if (flashLight.intensity > 0) flashLight.intensity = Math.max(0, flashLight.intensity - dt * 120)

    // Stress.
    if (!st.over && !fear.busy) {
      addStress(SHIFT.stress.perSecond * ECONOMY.fearCurve(st.n) * S.fearMul() * (st.hard ? 1.4 : 1) * dt * (cur ? 1 : 0.5))
      if (st.stress >= SHIFT.stress.crash) crashOut()
    }
    setTension(st.stress / 100)

    // Random atmosphere events.
    nextEvent -= dt
    if (nextEvent <= 0 && !st.over && !fear.busy) {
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
    if (scare && time > scare.at && !st.over && !fear.busy) {
      const data = scare.data
      scare = null
      startFlicker(true)
      setTimeout(() => jumpscare(data), 600)
    }
    // Shift end.
    if (!st.endAt && st.handled >= st.total && security.idle && !screening.busy && !lockdown.active && !st.over && !fear.busy) st.endAt = time + (scare ? 11 : 3.2)
    if (st.endAt && time > st.endAt && !scare && !screening.busy && !lockdown.active && !st.over && !fear.busy) endShift(false)

    // Lights: flicker + blackout.
    flicker = Math.max(0, flicker - dt)
    lightsOff = Math.max(0, lightsOff - dt)
    const flickOn = flicker > 0 ? Math.random() > 0.45 : true
    const k = lightsOff > 0 ? 0.03 : flickOn ? 1 : 0.15
    // Fear dims the room (the hall more than the booth) and shifts the fill light.
    const fk = fear.lightK
    const fh = fear.hallK
    for (const l of roomLights) l.light.intensity = l.base * (l.hall ? Math.max(k, 0.4) * fh : k * fk)
    for (const m of room.lightMats) m.color.copy(m.userData.base).multiplyScalar((k > 0.5 ? m.userData.k ?? 2.2 : 0.25) * fk)
    hemi.intensity = 0.55 * (k > 0.5 ? 1 : 0.35) * fk
    sun.intensity = 0.9 * (k > 0.5 ? 1 : 0.2) * fk
    fear.applyLights(hemi, k)
    screening.update(dt, (k > 0.5 ? 1 : 0.15) * fk)
    lockdown.applyLights(hemi, sun, roomLights, room.lightMats)
    ghosts.applyLights(hemi, sun, roomLights, room.lightMats)
    endless.applyLights(hemi, sun, roomLights, room.lightMats)
    cams.applyLights(hemi, sun, roomLights, room.lightMats)
    hud.blackout(lightsOff > 0.3 && !scareFig)
    exitDoor.update(dt, k > 0.5 ? 1 : 0.3)
    const ev = room.entrance.update(dt, time)
    if (ev !== entDir) {
      entDir = ev
      if (ev < 0) sfx.slideDoor()
    }
    room.terminal.clockText = clockText
    room.terminal.update(dt, time, k * ghosts.backK * endless.lightK)
    security.update(dt, time, k * ghosts.backK * endless.lightK)
    staff.update(dt, time)
    // The shadow-casting sun follows the player so the corridor and waiting area get shadows too.
    sun.position.set(player.position.x + 2, 14, player.position.z + 3)
    sun.target.position.set(player.position.x, 0, player.position.z)
    showObjective()
    tutorial.update(dt, tutorialWanted(), hud.isViewOpen() || cams.open || screening.testOpen || lockdown.active || fear.busy)

    // Clock, LED counter, taser label, console blinkers, lockdown button glow.
    st.clockMin += (dt / 2) * endless.clockDir // (it runs backwards while The One Before is at your window)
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
      if (!preset.shadows) {
        // Low presets skip the live wall picture: a still card instead.
        paintCamsCard(room.camScreen.canvas, airport, Math.floor(time * 2) % 2 === 0)
        room.camScreen.tex.needsUpdate = true
      }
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
    viewmodel.set({ equipped: st.equipped, holding: st.holding === 'void' ? 'pass' : st.holding, visible: fp && !st.over && !cams.open })
    const crossCharge = ghosts.charge(time)
    viewmodel.update(dt, Math.hypot(player.velocity.x, player.velocity.z), ready, fear.tremor, fear.lower, crossCharge >= 1, landing.spraying)
    hud.setSlots({ taser: st.inv.taser, soda: st.inv.soda, ext: st.inv.ext, crucifix: st.inv.crucifix, crossCharge, equipped: st.equipped, taserCharge: st.inv.taser ? (ready ? 1 : 1 - (st.taserReadyAt - time) / S.taserCooldown()) : 1 })

    // Interact target + prompt.
    target = pickTarget()
    if (target) {
      proj.copy(target.anchor).project(camera)
      const x = (proj.x * 0.5 + 0.5) * window.innerWidth
      const y = (-proj.y * 0.5 + 0.5) * window.innerHeight
      if (proj.z < 1) hud.setPrompt(target.prompt, x, y)
      else hud.setPrompt(null)
    } else hud.setPrompt(null)

    // Cameras last: reflections, heat and the replay all follow where everyone ended up.
    cams.late(dt)
    hud.update(dt, { stress: st.stress })
  }

  // Passengers walking out after being handled (no longer cur/waiting).
  function leaving() {
    const out = []
    for (const o of root.children) {
      if (!o.userData.passengerNode) continue
      const n = o.userData.passengerNode
      if (!slots.some((c) => c?.node === n) && n !== waiting && n.alive && !n.sec) out.push(n)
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
      return hud.isViewOpen() || screening.testOpen
    },
    // The teammates in the building right now. One fewer than a moment ago = someone left:
    // nobody replaces them (no bots), the crew is told it is short-staffed.
    setRemotePlayers: (list) => {
      remotePlayers = list ?? []
      if (!active || !st?.team) return
      const now = 1 + remotePlayers.length
      if (now < crewNow) {
        sfx.alarm?.()
        hud.toast('A teammate left the shift. Their posts are yours now.', 'bad')
        hud.setCrew({ kind: 'warn', text: `SHORT-STAFFED · ${now}/${st.size} ON SHIFT` })
      } else if (now > crewNow && now >= st.size) hud.setCrew(crewLine(st.size))
      crewNow = Math.max(1, now)
    },
    debug: () => ({ st, cur, waiting, bench, sec: security.debug() }),
    testScare: () => jumpscare(makePassenger(7, { anomaly: true })),
    testFlicker: () => startFlicker(true),
    // Dev: fear. setStress(60) jumps the meter, testWatcher() summons the hallucination,
    // testCrash() fills the meter (crash out), fear() dumps the fear state.
    setStress: (v) => {
      st.stress = Math.max(0, Math.min(100, v))
    },
    testWatcher: (x, z) => fear.testWatcher(x, z), // optional room-local spot
    testCrash: () => {
      st.stress = 100
    },
    fear: () => fear.debug(),
    // Dev: classes. testClass('hollow') makes the next passenger in the queue that class
    // ('mimic' | 'hollow' | 'stretched' | 'smuggler' | 'nervous' | 'prosthetic' | 'elderly').
    testClass: (cls) => {
      if (!CLASSES[cls] || !st.queue.length) return false
      const w = st.queue[0].window
      st.queue[0] = makePassenger(Math.floor(Math.random() * 1e6), { cls, shift: 9 })
      st.queue[0].window = w
      return true
    },
    // Dev: screening. testFlag() flags whoever is at the desk; testScreen('clean'|'anomaly'|<class>, tests?)
    // seats a fresh suspect in the room; screening() dumps its state.
    testFlag: () => (cur?.arrived ? (flagPassenger(cur.station), true) : false),
    testScreen: (kind = 'anomaly', tests = null) => {
      if (screening.busy) return false
      const data = makePassenger(Math.floor(Math.random() * 1e6), { anomaly: kind === 'anomaly', cls: CLASSES[kind] ? kind : null, shift: 9 })
      if (tests) data.tests = { ...data.tests, ...tests }
      const node = spawnPassenger(root, data, { x: 7.7, z: SHIFT.screening.suspectDoorZ })
      return screening.flag(node)
    },
    screening: () => screening.debug(),
    // Dev: Endless. testEndless('blackout'|'storm'|'costume'|'silent'|'inspector'|'door') adds one to
    // an Endless shift; endless() dumps it; nextShift() goes on as the summary button does.
    testEndless: (what) => endless.force(what),
    endless: () => endless.debug(),
    nextShift: () => nextShift(),
    endShiftNow: () => endShift(false), // straight to the summary
    // Dev: the man who remembers. testKiller('visit'|'call'|'note'|'poster') forces one now;
    // killer() dumps his record; setKiller({ met: 2, affinity: -3, next: 0 }) rewrites it.
    testKiller: (what = 'visit') => killer.force(what),
    killer: () => killer.debug(),
    killerFinish: () => killer.finish(), // what endShift does: writes the visit into his record
    setKiller: (patch) => S.setKiller(patch),
    // Dev: the emergency landing. testLanding() starts the approach now (testLanding(true) jumps
    // to the survivors); landing() dumps it; landingSkip(s) runs it forward s seconds.
    testLanding: (skip = false) => {
      const ok = landing.start()
      if (ok && skip) for (let i = 0; i < SHIFT.landing.approach * 10 + 2; i++) landing.update(0.1, time)
      return ok
    },
    landing: () => landing.debug(),
    landingSkip: (s = 5) => {
      for (let i = 0; i < s * 10; i++) landing.update(0.1, time)
    },
    // Dev: hauntings. testGhost('flier'|'crier'|'tape'|'dark') starts one now; ghosts() dumps the state;
    // giveCrucifix() puts one in slot 3 for this shift.
    testGhost: (kind) => ghosts.start(kind),
    ghosts: () => ghosts.debug(),
    ghostAt: (x, z) => ghosts.move(x, z),
    ghostSkip: (s = 5) => {
      for (let i = 0; i < s * 10; i++) ghosts.update(0.1, time)
    },
    giveCrucifix: () => {
      st.inv.crucifix = true
    },
    // Dev: lockdown. testLockdown('breach'|'blackout') starts one now; lockdown() dumps it;
    // lockDoor('staff') toggles a door; lure('hall') rings the PA.
    testLockdown: (kind = 'breach') => lockdown.start(kind),
    lockdown: () => lockdown.debug(),
    lockDoor: (id) => lockdown.panel.toggle(id),
    lure: (room) => lockdown.panel.lure(room),
    // Dev: coworkers. replaceCoworker('mo'|'dez'|'priya') sends one on a break now and a copy
    // comes back; coworkers() dumps the crew; setTrust('dez', 3) sets a trust level.
    replaceCoworker: (id) => coworkers.forceReplace(id),
    coworkers: () => coworkers.debug(),
    setTrust: (id, v) => S.setTrust(id, v),
    // Dev: cameras. openCams(2) sits down at feed 3; cams() dumps the panel state.
    openCams: (i) => {
      cams.openPanel()
      if (i !== undefined) cams.select(i)
    },
    closeCams: () => cams.close(),
    cams: () => cams.debug(),
    screenDo: (id) => screening.interact(`scr:${id}`), // 'eye' | 'print' | 'clear' | 'detain'
    // Dev: give the passenger at the desk a false tell ('stare' | 'grin'); it shows from 50% fear.
    testTell: (kind = 'stare') => {
      if (cur?.node) cur.node.falseTell = { kind, on: false, base: cur.node.tilt }
      return !!cur?.node
    },
    // Dev: send a passenger straight to the X-ray hall (kind: clean | contraband | item | anomaly).
    testSearch: (kind = 'contraband') => {
      const node = spawnPassenger(root, makePassenger(Math.floor(Math.random() * 1e6), { anomaly: kind === 'anomaly' }), { x: -2.8, z: 16.1 })
      security.debugSearch(node, kind)
    },
    testGuard: (proc = { scanned: false, photo: false, pass: false }) => {
      const node = spawnPassenger(root, makePassenger(Math.floor(Math.random() * 1e6), {}), { x: 3.4, z: 16.1 })
      security.debugGuard(node, proc)
    },
    testSecurity: (kind = 'clean', proc = null) => {
      const node = spawnPassenger(root, makePassenger(Math.floor(Math.random() * 1e6), { anomaly: kind === 'anomaly', cls: CLASSES[kind] ? kind : null, shift: 9 }), { x: -11, z: -9.2 })
      if (proc) node.data.proc = proc
      security.adopt(node, kind)
    },
  }
}
