// Shift zones: glowing volumes in front of the terminal. Cyan = open, gold =
// someone is inside and the countdown runs, red = locked (Hard Mode until
// Shift 6). Each has a status plaque ("1/4  STARTING IN 7"), a bobbing arrow
// while empty and rising motes. Only real players count as occupants (the server's
// head count online, see net.zones(); crew NPCs never enter a zone). The plaque's
// strip warns about low head counts (crew.js).
import { AdditiveBlending, BoxGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, PlaneGeometry, MeshBasicMaterial, SRGBColorSpace } from 'three'
import { LOBBY } from '../config.js'
import { neon, setNeonColor } from '../propkit.js'
import { makeZoneBox } from './props.js'
import { paintPlaque } from './paint.js'
import { crewNotice } from './crew.js'

const OPEN = '#19d9ff'
const BUSY = '#ffd21f'
const LOCKED = '#ff3048'
const Z = LOBBY.zoneSize

// A tall additive light column (bright at the base, fading upward) for launches.
let pillarGeo = null
function makePillar() {
  if (!pillarGeo) {
    pillarGeo = new CylinderGeometry(1, 1, 1, 32, 1, true)
    pillarGeo.translate(0, 0.5, 0)
    const p = pillarGeo.attributes.position
    const col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const v = 1 - p.getY(i)
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v * v * v
    }
    pillarGeo.setAttribute('color', new Float32BufferAttribute(col, 3))
  }
  const m = new MeshBasicMaterial({ color: '#ffe68a', vertexColors: true, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const mesh = new Mesh(pillarGeo, m)
  mesh.visible = false
  mesh.userData.dynamic = true
  return mesh
}

export function createZones(root, { createEmitter, isLocked, events }) {
  const zones = LOBBY.zones.map((def, i) => {
    const box = makeZoneBox(Z.w, Z.d, Z.h, OPEN)
    box.position.set(def.x, 0, def.z)
    root.add(box)
    // Plaque above the back edge, facing the plaza.
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 300
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    const m = new MeshBasicMaterial({ map: t, transparent: true })
    m.color.setScalar(1.1)
    const plaque = new Mesh(new PlaneGeometry(4.3, 2.52), m)
    plaque.position.set(def.x + (i % 2 ? 1.9 : -1.9), 4.6, def.z - Z.d / 2 + 0.3)
    root.add(plaque)
    // Post holding it.
    const post = new Mesh(new BoxGeometry(0.12, 3.5, 0.12), new MeshBasicMaterial({ color: '#2a2f3a' }))
    post.position.set(plaque.position.x, 1.7, plaque.position.z - 0.1)
    root.add(post)
    // Arrow.
    const arrow = new Group()
    const am = neon('#1fb6ff', 3)
    const head = new Mesh(new ConeGeometry(0.55, 0.8, 4), am)
    head.rotation.x = Math.PI
    head.position.y = -0.4
    const shaft = new Mesh(new BoxGeometry(0.34, 0.8, 0.34), am)
    shaft.position.y = 0.35
    arrow.add(head, shaft)
    arrow.position.set(def.x, 5, def.z)
    arrow.userData.dynamic = true
    root.add(arrow)
    const pillar = makePillar()
    pillar.position.set(def.x, 0, def.z)
    pillar.scale.set(Z.w * 0.45, 0.1, Z.d * 0.45)
    root.add(pillar)
    const z = {
      def,
      pillar,
      pillarT: -1,
      box,
      plaque,
      canvas: c,
      texture: t,
      arrow,
      count: 0,
      playerInside: false,
      online: false,
      open: false,
      timer: def.countdown,
      phase: 'idle', // idle | counting | launching | cooldown
      phaseT: 0,
      lastShown: '',
      color: OPEN,
    }
    z.motes = createEmitter({ count: 26, texture: 'dot', life: [1.6, 3], size: [0.1, 0.22], color: OPEN, fadeIn: 0.2, fadeOut: 0.5, spawn: (p) => {
      p.x = def.x + (Math.random() - 0.5) * Z.w
      p.y = 0.1
      p.z = def.z + (Math.random() - 0.5) * Z.d
      p.vy = 0.5 + Math.random() * 0.9
      p.vx = (Math.random() - 0.5) * 0.1
    } })
    return z
  })

  const contains = (z, x, zz) => Math.abs(x - z.def.x) < Z.w / 2 && Math.abs(zz - z.def.z) < Z.d / 2
  const zoneAt = (x, zz) => zones.find((z) => contains(z, x, zz)) ?? null

  function setColor(z, c) {
    if (z.color === c) return
    z.color = c
    z.box.setColor(c)
    z.motes.setColor(c)
  }

  // Locked for this player unless someone who has unlocked it is already standing in it.
  const lockedFor = (z) => isLocked(z.def) && !(z.open && z.count > 0)

  function paint(z) {
    const locked = lockedFor(z)
    const notice = crewNotice(z.def, z.count)
    let title
    let sub
    if (locked) {
      title = 'LOCKED'
      sub = `Finish Shift ${z.def.unlockShift}`
    } else {
      title = `${Math.min(z.count, z.def.max)}/${z.def.max}`
      const need = (z.def.min ?? 1) - z.count // a zone that is not full yet does not start: it waits for players
      sub = z.phase === 'launching' ? 'LAUNCHING...' : z.phase === 'counting' ? `STARTING IN ${Math.ceil(z.timer)}` : need > 0 && (z.def.min ?? 1) > 1 ? `WAITING FOR ${need} MORE` : 'WAITING...'
    }
    const key = `${title}|${sub}|${notice.strip}`
    if (key === z.lastShown) return
    z.lastShown = key
    paintPlaque(z.canvas, {
      title,
      sub,
      tag: z.def.label,
      tagColor: locked ? '#d62f45' : z.def.id === 'hard' ? '#d62f45' : z.def.id === 'endless' ? '#8a4dff' : '#2f7cf6',
      locked,
      strip: locked ? null : { text: notice.strip, kind: notice.kind },
    })
    z.texture.needsUpdate = true
  }
  zones.forEach(paint)

  return {
    zones,
    zoneAt,
    lockedFor,
    repaint() {
      for (const z of zones) {
        z.lastShown = ''
        paint(z)
      }
    },
    // `remote` = the server's zone table (net.zones(): id -> { count, phase, left, open }) or null
    // offline. Online the server owns the head count (real players only), the countdown and the
    // launch (net.onLaunch); offline the zone runs a local solo countdown.
    update(dt, t, px, pz, remote = null) {
      for (const z of zones) {
        const rs = remote?.get?.(z.def.id) ?? null
        z.online = !!rs
        z.open = rs ? rs.open : false
        if (rs) z.count = rs.count
        const locked = lockedFor(z)
        const wasInside = z.playerInside
        z.playerInside = contains(z, px, pz)
        if (z.playerInside && !wasInside) events.enter(z, locked)
        if (!z.playerInside && wasInside) events.leave(z)

        if (rs) {
          const ph = rs.phase
          if (ph !== z.phase) {
            if (ph === 'launching' && z.playerInside) events.launching(z)
            if (z.phase === 'launching' && ph === 'cooldown') {
              z.pillarT = 0
              events.launch(z)
            }
            z.phase = ph
          }
          if (ph === 'counting' && rs.left !== z.timer && rs.left > 0 && z.playerInside && rs.left < z.timer) events.tick(z, rs.left)
          z.timer = ph === 'counting' ? rs.left : z.def.countdown
          setColor(z, locked ? LOCKED : ph === 'counting' || ph === 'launching' ? BUSY : OPEN)
        } else {
          z.count = z.playerInside ? 1 : 0
          if (locked) {
            setColor(z, LOCKED)
            z.phase = 'idle'
          } else if (z.phase === 'cooldown') {
            z.phaseT -= dt
            if (z.phaseT <= 0) z.phase = 'idle'
            setColor(z, OPEN)
          } else if (z.phase === 'launching') {
            z.phaseT -= dt
            if (z.phaseT <= 0) {
              z.pillarT = 0
              events.launch(z)
              if (z.playerInside) events.soloLaunch(z)
              z.phase = 'cooldown'
              z.phaseT = 2.5
              z.timer = z.def.countdown
            }
          } else if (z.count >= (z.def.min ?? 1) && z.count > 0) {
            if (z.phase === 'idle') {
              z.phase = 'counting'
              z.timer = z.def.countdown
            }
            const before = Math.ceil(z.timer)
            z.timer -= dt
            const now = Math.ceil(z.timer)
            if (now !== before && now > 0 && z.playerInside) events.tick(z, now)
            if (z.timer <= 0) {
              z.phase = 'launching'
              z.phaseT = 1.1
              if (z.playerInside) events.launching(z)
            }
            setColor(z, BUSY)
          } else {
            z.phase = 'idle'
            z.timer = z.def.countdown
            setColor(z, OPEN)
          }
        }
        paint(z)
        // Arrow: bob over open zones, hidden when busy or locked.
        const showArrow = !locked && z.count === 0
        z.arrow.visible = showArrow
        if (showArrow) {
          z.arrow.position.y = 5.2 + Math.sin(t * 2.4 + z.def.x) * 0.35
          z.arrow.rotation.y = t * 0.8
        }
        // Walls pulse gently, faster as the countdown runs out and hard while launching.
        const urgent = z.phase === 'launching' || (z.phase === 'counting' && z.timer < 3.2)
        const freq = urgent ? 9 : 2
        z.box.userData.wall.opacity = 0.55 + Math.sin(t * freq + z.def.x) * (urgent ? 0.25 : 0.12) + (z.phase !== 'idle' && z.phase !== 'cooldown' ? 0.15 : 0)
        // Launch column: shoots up, then fades.
        if (z.pillarT >= 0) {
          z.pillarT += dt
          const u = z.pillarT / 1.4
          z.pillar.visible = u < 1
          z.pillar.scale.y = 2 + Math.min(1, u * 3) * 26
          z.pillar.material.opacity = 0.75 * (u < 0.15 ? u / 0.15 : Math.max(0, 1 - (u - 0.15) / 0.85))
          if (u >= 1) z.pillarT = -1
        }
      }
    },
  }
}
void setNeonColor
