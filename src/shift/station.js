// One check-in window's working kit (room-local metres, window centre `sx`):
// the live camera monitor, the tripod photo camera, the ID card, the card
// scanner, the boarding-pass printer (the pass slides out of it), the
// terminal monitor, the service bell on the hall ledge and the roller shutter
// that the lockdown button drops. Every moving part sits under a dynamic group
// so the static bake leaves it alone; `hits` are invisible boxes the
// interaction ray tests against.
import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { SHIFT } from '../config.js'
import { neon } from '../propkit.js'
import { rbox } from '../lobby/kit.js'
import { decal, monitor } from './room.js'
import * as P from './paint.js'

const mat = (color, roughness = 0.5, metalness = 0, extra = {}) => new MeshStandardMaterial({ color, roughness, metalness, ...extra })
const hitMat = new MeshBasicMaterial({ visible: false })

export function createStation(root, index, { M, deskY, ledgeY, airport }) {
  const R = SHIFT.room
  const sx = SHIFT.stations[index]
  const g = new Group()
  g.userData.dynamic = true
  root.add(g)
  const add = (geo, material, x, y, z, { parent = g, rx = 0, ry = 0, rz = 0, shadow = true } = {}) => {
    const m = new Mesh(geo, material)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    m.castShadow = shadow
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  const box = (w, h, d, material, x, y, z, opts = {}) => add(opts.r ? rbox(w, h, d, opts.r) : new BoxGeometry(w, h, d), material, x, y, z, opts)
  const grey = mat('#c4c8d2', 0.42, 0.1)
  const greyDark = mat('#9aa0ad', 0.45, 0.15)
  const black = M.black

  // --- Camera monitor (live feed / photo / no signal) ---
  const noSignalC = P.canvas(256, 160)
  P.paintNoSignal(noSignalC)
  const noSignalTex = new CanvasTexture(noSignalC)
  noSignalTex.colorSpace = SRGBColorSpace
  const feedMat = new MeshBasicMaterial({ map: noSignalTex })
  const monA = monitor(g, sx - 1.9, deskY, R.minZ + 0.5, 0.78, 0.5, 0.35, M, add, box, feedMat)
  // Keyboard + mouse in front of it.
  box(0.48, 0.022, 0.16, black, sx - 1.72, deskY + 0.011, R.minZ + 1.0, { ry: 0.2 })
  for (let r = 0; r < 4; r++) for (let k = 0; k < 11; k++) {
    const key = box(0.034, 0.012, 0.028, M.plastic, 0, 0, 0, { shadow: false })
    key.position.set(sx - 1.72 - 0.2 + k * 0.04 + r * 0.008, deskY + 0.027, R.minZ + 0.95 + r * 0.035)
    key.rotation.y = 0.2
  }
  box(0.07, 0.03, 0.11, black, sx - 1.32, deskY + 0.015, R.minZ + 1.0, { r: 0.012 })

  // --- Tripod photo camera, aimed at the passenger's face ---
  const camBase = new Vector3(sx - 0.95, deskY, R.minZ + 0.32)
  const tripod = new Group()
  tripod.position.copy(camBase)
  g.add(tripod)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4
    const leg = add(new CylinderGeometry(0.012, 0.014, 0.5, 8), black, Math.cos(a) * 0.1, 0.22, Math.sin(a) * 0.1, { parent: tripod })
    leg.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4)
  }
  add(new CylinderGeometry(0.02, 0.02, 0.18, 8), black, 0, 0.5, 0, { parent: tripod })
  const camHead = new Group()
  camHead.position.set(0, 0.62, 0)
  tripod.add(camHead)
  box(0.2, 0.13, 0.1, mat('#16171c', 0.35, 0.3), 0, 0, 0, { parent: camHead, r: 0.02 })
  box(0.07, 0.05, 0.08, mat('#16171c', 0.35, 0.3), -0.04, 0.085, 0, { parent: camHead, r: 0.01 }) // prism hump
  add(new CylinderGeometry(0.048, 0.052, 0.14, 20), mat('#0d0e12', 0.3, 0.4), 0.02, 0, 0.11, { parent: camHead, rx: Math.PI / 2 })
  add(new CylinderGeometry(0.05, 0.05, 0.02, 20), mat('#2a2c33', 0.25, 0.6), 0.02, 0, 0.18, { parent: camHead, rx: Math.PI / 2 })
  const lensGlass = add(new CylinderGeometry(0.04, 0.04, 0.005, 20), mat('#1a2a55', 0.05, 0.9, { envMapIntensity: 2 }), 0.02, 0, 0.192, { parent: camHead, rx: Math.PI / 2, shadow: false })
  void lensGlass
  const flashMat = neon('#ffffff', 0.4)
  flashMat.userData.unique = true
  box(0.06, 0.03, 0.04, flashMat, 0.06, 0.09, 0.02, { parent: camHead })
  const passengerFace = new Vector3(sx, 1.62, -8.15)
  const tmp = new Vector3()
  root.updateMatrixWorld(true)
  camHead.lookAt(root.localToWorld(tmp.copy(passengerFace)))
  const lensWorld = new Vector3()
  const faceWorld = new Vector3()

  // --- The ID card (slides in through the slot, lies on the desk, goes in the scanner) ---
  const cardMat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.05 })
  const card = new Group()
  const cardMesh = add(new BoxGeometry(0.27, 0.006, 0.17), [mat('#e8ecf2'), mat('#e8ecf2'), cardMat, mat('#d9dee8'), mat('#e8ecf2'), mat('#e8ecf2')], 0, 0, 0, { parent: card })
  void cardMesh
  card.visible = false
  g.add(card)
  const cardSpots = {
    hand: new Vector3(sx + 0.15, 1.15, -7.75),
    slot: new Vector3(sx + 0.15, deskY + 0.08, R.minZ - 0.15),
    desk: new Vector3(sx + 0.15, deskY + 0.004, R.minZ + 0.42),
    scanner: new Vector3(sx + 0.98, deskY + 0.2, R.minZ + 0.42),
  }

  // --- Card scanner ---
  const scanner = new Group()
  scanner.position.set(sx + 0.98, deskY, R.minZ + 0.42)
  g.add(scanner)
  box(0.34, 0.15, 0.36, grey, 0, 0.075, 0, { parent: scanner, r: 0.03 })
  box(0.3, 0.02, 0.025, black, 0, 0.152, 0, { parent: scanner })
  const scanScreenMat = neon('#3dff6e', 1.2)
  scanScreenMat.userData.unique = true
  add(new PlaneGeometry(0.14, 0.05), decal(scanScreenMat), 0, 0.1, 0.185, { parent: scanner, shadow: false })
  // A white arrow decal pointing at the slot (like the real kit's "insert" mark).
  add(new PlaneGeometry(0.05, 0.02), M.white, -0.09, 0.156, 0.08, { parent: scanner, rx: -Math.PI / 2, shadow: false })

  // --- Pass printer ---
  const printer = new Group()
  printer.position.set(sx + 1.6, deskY, R.minZ + 0.42)
  g.add(printer)
  box(0.44, 0.22, 0.42, greyDark, 0, 0.11, 0, { parent: printer, r: 0.035 })
  box(0.42, 0.05, 0.3, grey, 0, 0.235, -0.05, { parent: printer, r: 0.02 })
  box(0.3, 0.02, 0.02, black, 0, 0.12, 0.212, { parent: printer }) // paper exit
  const printLed = neon('#3dff6e', 2.5)
  printLed.userData.unique = true
  add(new PlaneGeometry(0.02, 0.02), printLed, 0.17, 0.18, 0.216, { parent: printer, shadow: false })
  const passCanvas = P.canvas(512, 200)
  const passTex = new CanvasTexture(passCanvas)
  passTex.colorSpace = SRGBColorSpace
  const pass = new Group()
  pass.visible = false
  g.add(pass)
  add(new BoxGeometry(0.28, 0.003, 0.11), [M.white, M.white, new MeshStandardMaterial({ map: passTex, roughness: 0.6 }), M.white, M.white, M.white], 0, 0, 0, { parent: pass })
  const passSpots = {
    inside: new Vector3(sx + 1.6, deskY + 0.12, R.minZ + 0.5),
    out: new Vector3(sx + 1.6, deskY + 0.11, R.minZ + 0.72),
    slot: new Vector3(sx + 0.15, deskY + 0.08, R.minZ - 0.15),
    hand: new Vector3(sx + 0.15, 1.15, -7.75),
  }

  // --- Terminal monitor ---
  const termC = P.canvas(512, 320)
  P.paintTerminal(termC, { airport })
  const termTex = new CanvasTexture(termC)
  termTex.colorSpace = SRGBColorSpace
  const termMat = new MeshBasicMaterial({ map: termTex })
  monitor(g, sx + 2.35, deskY, R.minZ + 0.55, 0.62, 0.42, -0.5, M, add, box, termMat)

  // --- Service bell on the passenger ledge ---
  const bell = new Group()
  bell.position.set(sx + 0.75, ledgeY, R.minZ - 0.3 - 0.22)
  g.add(bell)
  add(new CylinderGeometry(0.07, 0.08, 0.025, 20), mat('#1a1a1f', 0.5), 0, 0.012, 0, { parent: bell })
  const dome = add(new SphereGeometry(0.065, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#d9dde6', 0.15, 1), 0, 0.025, 0, { parent: bell })
  void dome
  add(new CylinderGeometry(0.008, 0.008, 0.03, 8), mat('#d9dde6', 0.15, 1), 0, 0.1, 0, { parent: bell })

  // --- Roller shutter (room side of the glass), hidden in the header until lockdown ---
  const shutC = P.canvas(64, 256)
  const sctx = shutC.getContext('2d')
  for (let y = 0; y < 256; y += 16) {
    const gr = sctx.createLinearGradient(0, y, 0, y + 16)
    gr.addColorStop(0, '#c2c7d1')
    gr.addColorStop(0.5, '#8e95a3')
    gr.addColorStop(1, '#5d6472')
    sctx.fillStyle = gr
    sctx.fillRect(0, y, 64, 16)
  }
  const shutTex = new CanvasTexture(shutC)
  shutTex.colorSpace = SRGBColorSpace
  shutTex.wrapT = 1000 // RepeatWrapping
  shutTex.repeat.set(1, 6)
  const shutGeo = new BoxGeometry(2.62, 1.72, 0.04)
  shutGeo.translate(0, -0.86, 0)
  const shutter = add(shutGeo, mat('#ffffff', 0.4, 0.6, { map: shutTex }), sx, 2.77, R.minZ + 0.09)
  shutter.scale.y = 0.001
  shutter.visible = false
  const shutterBar = box(2.66, 0.06, 0.07, M.steelDark, sx, 2.776, R.minZ + 0.1)
  shutterBar.visible = false

  // --- Interaction hit boxes ---
  const hits = {}
  const hit = (id, w, h, d, x, y, z) => {
    const m = new Mesh(new BoxGeometry(w, h, d), hitMat)
    m.position.set(x, y, z)
    m.userData.hitId = id
    m.userData.station = index
    g.add(m)
    hits[id] = m
    return m
  }
  hit('card', 0.42, 0.14, 0.34, cardSpots.desk.x, deskY + 0.05, cardSpots.desk.z)
  hit('scanner', 0.42, 0.3, 0.44, scanner.position.x, deskY + 0.12, scanner.position.z)
  hit('printer', 0.5, 0.36, 0.6, printer.position.x, deskY + 0.15, printer.position.z + 0.08)
  hit('monitor', 0.9, 0.62, 0.3, monA.position.x, deskY + 0.32, monA.position.z)
  hit('camera', 0.4, 0.4, 0.4, camBase.x, deskY + 0.6, camBase.z)
  hit('window', 1.7, 1.5, 0.3, sx, 1.85, R.minZ + 0.05)
  hit('bell', 0.4, 0.3, 0.4, bell.position.x, deskY + 0.08, bell.position.z)

  // --- Animations ---
  const anims = [] // { t, dur, fn(u), done }
  const animate = (dur, fn, done) => anims.push({ t: 0, dur, fn, done })
  const lerpPath = (obj, pts, u) => {
    const n = pts.length - 1
    const f = Math.min(n - 1e-6, u * n)
    const i = Math.floor(f)
    obj.position.lerpVectors(pts[i], pts[i + 1], f - i)
  }
  let shutterTarget = 0
  let shutterK = 0
  let feedMode = 'none' // none | live | photo
  let photoUntil = 0
  let time = 0
  const flashBase = flashMat.userData.base.clone()

  const station = {
    index,
    x: sx,
    hits,
    spot: { x: sx, z: -8.15 },
    queueApproach: { x: sx * 0.55, z: -10.2 },
    deskCenter: new Vector3(sx, deskY, R.minZ + 0.9),
    feedMat,
    noSignalTex,
    noSignalC,
    termC,
    termTex,
    printLed,
    scanScreenMat,
    shutter,
    // World-space lens position + face target for the feed and photo cameras.
    lensWorld() {
      return camHead.localToWorld(lensWorld.set(0.02, 0, 0.2))
    },
    faceWorld() {
      return root.localToWorld(faceWorld.copy(passengerFace))
    },
    anchors: {
      card: cardSpots.desk.clone().setY(deskY + 0.15),
      scanner: scanner.position.clone().setY(deskY + 0.32),
      printer: printer.position.clone().setY(deskY + 0.36),
      monitor: monA.position.clone().setY(deskY + 0.7),
      camera: camBase.clone().setY(deskY + 0.85),
      window: new Vector3(sx, 2.0, R.minZ + 0.1),
      bell: bell.position.clone().setY(deskY + 0.2),
    },
    setCardTexture(c) {
      cardMat.map?.dispose()
      const t = new CanvasTexture(c)
      t.colorSpace = SRGBColorSpace
      t.anisotropy = 8
      cardMat.map = t
      cardMat.needsUpdate = true
    },
    // Card: passenger slides it through the slot onto the desk.
    slideCardIn(done) {
      card.visible = true
      card.rotation.set(0, 0, 0)
      const pts = [cardSpots.hand, cardSpots.slot, cardSpots.desk]
      animate(0.9, (u) => lerpPath(card, pts, u * u * (3 - 2 * u)), done)
    },
    hideCard() {
      card.visible = false
    },
    // Into the scanner slot (stands upright), the screen pulses, then it pops back up.
    scanCard(done) {
      card.visible = true
      card.rotation.set(Math.PI / 2, 0, 0)
      const top = cardSpots.scanner.clone().setY(deskY + 0.32)
      animate(0.35, (u) => card.position.lerpVectors(top, cardSpots.scanner, u))
      let pulse = 0
      animate(1.0, (u) => {
        pulse = u
        scanScreenMat.userData.base.set(u < 0.9 ? (Math.floor(u * 10) % 2 ? '#3dff6e' : '#c8ffd6') : '#3dff6e')
        scanScreenMat.color.copy(scanScreenMat.userData.base).multiplyScalar(2)
      }, () => {
        animate(0.3, (u) => card.position.lerpVectors(cardSpots.scanner, top, u * 0.6), done)
      })
      void pulse
    },
    // Printer: LED blinks, the pass feeds out over ~1.2 s.
    printPass(canvasPaint, done) {
      canvasPaint(passCanvas)
      passTex.needsUpdate = true
      pass.visible = true
      pass.rotation.set(0, 0, 0)
      animate(1.2, (u) => {
        pass.position.lerpVectors(passSpots.inside, passSpots.out, u)
        printLed.color.set(Math.floor(u * 12) % 2 ? '#ffcf3d' : '#3dff6e').multiplyScalar(2)
      }, () => {
        printLed.color.set('#3dff6e').multiplyScalar(2)
        done?.()
      })
    },
    hidePass() {
      pass.visible = false
    },
    // Player hands the pass (and the ID) back through the slot.
    givePass(done) {
      pass.visible = true
      card.visible = true
      card.rotation.set(0, 0, 0)
      const pp = [passSpots.out.clone().setX(sx + 0.3).setZ(R.minZ + 0.6), passSpots.slot, passSpots.hand]
      const cp = [cardSpots.desk, cardSpots.slot, cardSpots.hand]
      animate(0.9, (u) => {
        const e = u * u * (3 - 2 * u)
        lerpPath(pass, pp, e)
        lerpPath(card, cp, e)
      }, () => {
        pass.visible = false
        card.visible = false
        done?.()
      })
    },
    // Camera flash: the flash cube blazes for a moment.
    flash() {
      animate(0.35, (u) => {
        const k = u < 0.15 ? 12 : 12 * (1 - (u - 0.15) / 0.85)
        flashMat.color.copy(flashBase).multiplyScalar(0.4 + k)
      })
    },
    setShutter(down) {
      shutterTarget = down ? 1 : 0
      shutter.visible = true
      shutterBar.visible = true
    },
    shutterDown: () => shutterK > 0.95,
    setFeed(mode, rtTexture = null, seconds = 0) {
      feedMode = mode
      if (mode === 'none') feedMat.map = noSignalTex
      else feedMat.map = rtTexture
      if (mode === 'photo') photoUntil = time + seconds
      feedMat.needsUpdate = true
    },
    get feedMode() {
      return feedMode
    },
    photoShowing: () => feedMode === 'photo' && time < photoUntil,
    reset() {
      card.visible = false
      pass.visible = false
      shutterTarget = 0
      shutterK = 0
      shutter.scale.y = 0.001
      shutter.visible = false
      shutterBar.visible = false
      station.setFeed('none')
      P.paintTerminal(termC, { airport })
      termTex.needsUpdate = true
      anims.length = 0
    },
    paintTerminal(opts) {
      P.paintTerminal(termC, { airport, ...opts })
      termTex.needsUpdate = true
    },
    update(dt) {
      time += dt
      for (let i = anims.length - 1; i >= 0; i--) {
        const a = anims[i]
        a.t += dt
        const u = Math.min(1, a.t / a.dur)
        a.fn(u)
        if (u >= 1) {
          anims.splice(i, 1)
          a.done?.()
        }
      }
      // Shutter rolls down fast with a little bounce, up slower.
      const speed = shutterTarget > shutterK ? 2.2 : 0.7
      shutterK += Math.sign(shutterTarget - shutterK) * Math.min(Math.abs(shutterTarget - shutterK), speed * dt)
      shutter.scale.y = Math.max(0.001, shutterK)
      shutterBar.position.y = 2.776 - 1.72 * shutterK
      if (shutterK <= 0.001 && shutterTarget === 0) {
        shutter.visible = false
        shutterBar.visible = false
      }
      // Static scroll on the no-signal card.
      if (feedMode === 'none' && Math.floor(time * 8) !== Math.floor((time - dt) * 8)) {
        P.paintNoSignal(noSignalC, time)
        noSignalTex.needsUpdate = true
      }
    },
  }
  return station
}
