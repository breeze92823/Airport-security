// The man who remembers (docs/SYSTEM-DESIGN.md §7). One human being, the same one every
// time, in a different disguise: valid papers, clean on every test. What never changes is
// his hands (a gold ring on the right, a scar across the left knuckles), a habit (he taps
// the ring on your counter) and three things he says. He keeps a record of how each visit
// went (S.state.killer) and acts on it between visits: a warning note if you were kind, a
// phone call from somewhere he can see you if you were not. From his third visit a wanted
// notice on the cork board describes the hands, and that notice is evidence enough to
// detain him in the screening room.
import {
  BoxGeometry,
  CanvasTexture,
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
import { makePassenger, removePassenger, spawnPassenger, updatePassenger, walkTo } from './passengers.js'

const C = SHIFT.killer
const R = SHIFT.room
const rnd = (a, b) => a + Math.random() * (b - a)
const one = (a) => a[Math.floor(Math.random() * a.length)]
const clamp01 = (v) => Math.max(0, Math.min(1, v))
const hitMat = new MeshBasicMaterial({ visible: false })

const PHRASES = ['Nice booth.', 'Quiet tonight.', "I'll remember this."]
// What you can say back to each (kind / by the book / rude).
const REPLIES = {
  'Nice booth.': ['Thanks. It is home for the night.', 'Papers, please.', 'It is a booth. Move along.'],
  'Quiet tonight.': ['It is. Safe travels.', 'ID, please.', 'It was, until you spoke.'],
  "I'll remember this.": ['I hope it is a good memory.', 'Next, please.', 'Do not.'],
}
const ANSWERS = {
  kind: ['People are not usually kind to me. I will remember.', 'Thank you. I do not forget a kindness.'],
  calm: ['Of course. Rules.', 'Naturally.'],
  rude: ['...I will remember that too.', 'No need for that. But noted.'],
}
// How he opens, by how the last visit ended.
const MEMORY = {
  kind: 'You were kind to me last time. I remember that.',
  calm: 'You again. Good.',
  rude: 'You were short with me last time. I remember.',
  hurt: 'My shoulder still aches where the taser went in. I remember.',
  caught: 'They never hold me long. Did you miss me?',
  ignored: 'You saw the notice. You let me through anyway. Interesting.',
}
// Where he stands when he phones (one per camera feed), facing the booth.
const CALL_SPOTS = [
  { feed: 'doors', at: [1.6, -19.4] },
  { feed: 'queue', at: [-5.2, -14.6] },
  { feed: 'xray', at: [-3.2, 13.6] },
  { feed: 'gate', at: [15.2, 13.2] },
]
const DESK_Y = 1.0
const NOTE_AT = [0.46, DESK_Y + 0.004, -5.02] // on the centre console, by the keyboard
const PHONE_AT = [-0.5, DESK_Y + 0.1, -5.0] // the desk phone (room.js)
const POSTER_AT = [R.maxX - 0.062, 2.06, 0.24] // on the booth's cork board

function paintPoster() {
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 512
  const g = c.getContext('2d')
  g.fillStyle = '#efe6cf'
  g.fillRect(0, 0, 384, 512)
  g.strokeStyle = '#7a1418'
  g.lineWidth = 8
  g.strokeRect(10, 10, 364, 492)
  g.textAlign = 'center'
  g.fillStyle = '#a3141b'
  g.font = '700 72px Fredoka, sans-serif'
  g.fillText('WANTED', 192, 84)
  g.fillStyle = '#2a2118'
  g.font = '700 22px Fredoka, sans-serif'
  g.fillText('FOR QUESTIONING · AIRPORT POLICE', 192, 116)
  // Two hands: the only thing about him that does not change.
  const hand = (x, flip) => {
    g.save()
    g.translate(x, 228)
    g.scale(flip, 1)
    g.fillStyle = '#d9a77c'
    g.strokeStyle = '#2a2118'
    g.lineWidth = 3
    const rr = (px, py, w, h, r) => {
      g.beginPath()
      g.roundRect(px, py, w, h, r)
      g.fill()
      g.stroke()
    }
    rr(-44, -10, 88, 84, 14) // palm
    for (let i = 0; i < 4; i++) rr(-44 + i * 22, -70 + (i === 0 || i === 3 ? 12 : 0), 20, 66, 9)
    rr(40, 6, 22, 52, 9) // thumb
    g.restore()
  }
  hand(110, 1)
  hand(274, -1)
  // Right hand: the ring.
  g.fillStyle = '#d9a520'
  g.strokeStyle = '#2a2118'
  g.lineWidth = 3
  g.fillRect(274 - 22 - 1, 192, 22, 12)
  g.strokeRect(274 - 22 - 1, 192, 22, 12)
  // Left hand: the scar across the knuckles.
  g.strokeStyle = '#a3141b'
  g.lineWidth = 5
  g.beginPath()
  g.moveTo(66, 212)
  g.lineTo(154, 226)
  g.stroke()
  g.lineWidth = 2
  for (let i = 0; i < 5; i++) {
    g.beginPath()
    g.moveTo(76 + i * 17, 207 + i * 2.8)
    g.lineTo(72 + i * 17, 223 + i * 2.8)
    g.stroke()
  }
  g.fillStyle = '#2a2118'
  g.font = '700 19px Fredoka, sans-serif'
  g.fillText('LEFT: scar on knuckles', 110, 330)
  g.fillText('RIGHT: gold ring', 274, 330)
  g.font = '600 20px Fredoka, sans-serif'
  g.fillText('Changes his face. Never his hands.', 192, 372)
  g.fillText('Taps the ring on the counter.', 192, 400)
  g.font = 'italic 600 19px Fredoka, sans-serif'
  g.fillText('"Nice booth."  "Quiet tonight."', 192, 434)
  g.fillText('"I\'ll remember this."', 192, 458)
  g.fillStyle = '#a3141b'
  g.font = '700 20px Fredoka, sans-serif'
  g.fillText('FLAG FOR SCREENING · DETAIN', 192, 490)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// ctx: { scene, root, O, hud, player, camera, emit(opts), addStress(v), pay(n, why), dip(strong),
//        say(node, text, hold), caller(text, hold), st(), cur(), nodes(), insert(data), upcoming(),
//        fearStage(), blocked(), cams: { open(), feed(), number(id), kick(s) },
//        S: { killerState(), killerVisit(entry, n, gap), setKiller(patch) } }
export function createKiller(ctx) {
  const { scene, root, O, hud } = ctx
  const S = ctx.S
  const group = new Group()
  group.name = 'killer'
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

  // A glint off the ring when it taps the counter.
  const glint = ctx.emit({ count: 30, continuous: false, texture: 'spark', life: [0.25, 0.5], size: [0.03, 0.07], color: '#ffe08a', alpha: 1, gravity: -1, drag: 2, fadeIn: 0.01, fadeOut: 0.5, twinkle: 4 })

  // --- The wanted notice on the cork board ---
  const poster = new Group()
  poster.position.set(POSTER_AT[0], POSTER_AT[1], POSTER_AT[2])
  poster.rotation.set(0, -Math.PI / 2, 0.035)
  poster.visible = false
  group.add(poster)
  add(new PlaneGeometry(0.5, 0.666), new MeshStandardMaterial({ map: paintPoster(), roughness: 0.9 }), 0, 0, 0, poster).castShadow = false
  for (const [x, y] of [[-0.2, 0.3], [0.2, 0.3]]) add(new SphereGeometry(0.014, 10, 8), neon('#ff3a2a', 1.4), x, y, 0.012, poster).castShadow = false
  // A curled corner.
  add(new PlaneGeometry(0.09, 0.09), new MeshStandardMaterial({ color: '#d8cdb0', roughness: 0.9 }), 0.215, -0.295, 0.012, poster, [0.5, -0.5, 0.2]).castShadow = false
  const posterHit = new Mesh(new BoxGeometry(0.3, 0.9, 0.7), hitMat)
  posterHit.position.set(POSTER_AT[0] - 0.15, POSTER_AT[1], POSTER_AT[2])
  group.add(posterHit)
  const posterAnchor = W(POSTER_AT[0] - 0.1, POSTER_AT[1] + 0.45, POSTER_AT[2])

  // --- A folded note on the console ---
  const noteG = new Group()
  noteG.position.set(NOTE_AT[0], NOTE_AT[1], NOTE_AT[2])
  noteG.rotation.y = 0.5
  noteG.visible = false
  group.add(noteG)
  const paperM = new MeshStandardMaterial({ color: '#f1e8d0', roughness: 0.9, side: 2 })
  const leafA = add(new PlaneGeometry(0.16, 0.11), paperM, 0, 0.05, -0.03, noteG)
  const leafB = add(new PlaneGeometry(0.16, 0.11), paperM, 0, 0.05, 0.03, noteG)
  const inkM = new MeshBasicMaterial({ color: '#2a2118' })
  for (let i = 0; i < 3; i++) add(new PlaneGeometry(0.11 - i * 0.02, 0.006), inkM, -0.01, 0.02 - i * 0.022, 0.001, leafB).castShadow = false
  const noteHit = new Mesh(new BoxGeometry(0.34, 0.3, 0.34), hitMat)
  noteHit.position.set(NOTE_AT[0], NOTE_AT[1] + 0.1, NOTE_AT[2])
  group.add(noteHit)
  const noteAnchor = W(NOTE_AT[0], NOTE_AT[1] + 0.3, NOTE_AT[2])

  // --- The desk phone: a lamp that flashes while it rings ---
  const lampM = neon('#ff3a2a', 0.2)
  lampM.userData.unique = true
  add(new SphereGeometry(0.016, 10, 8), lampM, PHONE_AT[0] + 0.07, PHONE_AT[1] - 0.005, PHONE_AT[2] - 0.05).castShadow = false
  const phoneHit = new Mesh(new BoxGeometry(0.4, 0.3, 0.4), hitMat)
  phoneHit.position.set(PHONE_AT[0], PHONE_AT[1], PHONE_AT[2])
  group.add(phoneHit)
  const phoneAnchor = W(PHONE_AT[0], PHONE_AT[1] + 0.25, PHONE_AT[2])
  const phoneLight = new PointLight('#ff3a2a', 0, 2.2, 1.6)
  scene.add(phoneLight)
  W(PHONE_AT[0], PHONE_AT[1] + 0.2, PHONE_AT[2], phoneLight.position)
  const screenLight = new PointLight('#9fd0ff', 0, 3.2, 1.6)
  scene.add(screenLight)

  // --- State ---
  let n = 0
  let K = S.killerState()
  let posterUp = false
  let visit = null // { data, phrase, node, greeted, reply, outcome, logged, askAt, tap }
  let note = null // { kind, read, make() -> hud.note payload, onRead() }
  let call = null // { state, t, ring, feed, node, seen }
  let choosing = false
  let chooseT = 0
  let t = 0
  const tmp = new Vector3()

  // The same man, whatever he is wearing: his build, his skin, his eyes. And his hands.
  function build() {
    let d = null
    for (let i = 0; i < 60; i++) {
      d = makePassenger(9100 + K.met * 131 + n * 17 + i, { shift: 1 })
      const b = d.look.body
      if (d.look.gender === 'm' && !d.look.colors.lashes && (b === 'avg' || b === 'slim' || b === 'stocky' || b === 'tall') && d.look.hairStyle !== 'ponytail') break
    }
    d.killer = true
    d.look.body = 'avg'
    d.look.prop = 'none'
    const c = d.look.colors
    c.skin = '#d2a17a'
    c.eyes = '#5b4a32'
    c.brow = 'thick'
    c.eyeSize = 'normal'
    c.freckles = c.blush = false
    c.watch = c.bracelet = c.satchel = c.backpack = null // nothing in, on or near his hands
    d.persona = 'calm'
    d.voice = 0.78
    d.walk = 0.95
    return d
  }
  // The ring and the scar (the wanted notice draws exactly these).
  const gold = new MeshStandardMaterial({ color: '#f5c62c', roughness: 0.3, metalness: 0.25, emissive: '#7a5200', emissiveIntensity: 0.7 }) // reads as gold under flat office light
  const garnet = new MeshStandardMaterial({ color: '#7a1020', roughness: 0.2, metalness: 0.3 })
  const scarM = new MeshBasicMaterial({ color: '#f6d3c4' })
  const stitchM = new MeshBasicMaterial({ color: '#b98a78' })
  function dress(node) {
    node.kl = true
    const a = node.fig.nodes
    // The hand block is 0.78 wide at (+-0.4, -2.2, -0.4) in the arm's frame; with the arms on
    // the counter its +z face is the back of the hand (facing up at you) and its end faces you.
    if (a.ArmR1) {
      const band = new Mesh(new BoxGeometry(0.84, 0.1, 0.84), gold)
      band.position.set(0.4, -2.24, -0.4)
      const seal = new Mesh(new BoxGeometry(0.36, 0.3, 0.1), gold)
      seal.position.set(0.4, -2.24, 0.04)
      const stone = new Mesh(new BoxGeometry(0.2, 0.16, 0.06), garnet)
      stone.position.set(0.4, -2.24, 0.1)
      a.ArmR1.add(band, seal, stone)
      node.ring = seal
    }
    if (a.ArmL1) {
      // Across the knuckles: over the back of the hand and down its front edge.
      const scar = new Mesh(new BoxGeometry(0.74, 0.08, 0.03), scarM)
      scar.position.set(-0.4, -2.26, 0.0)
      scar.rotation.z = 0.3
      const edge = new Mesh(new BoxGeometry(0.74, 0.03, 0.09), scarM)
      edge.position.set(-0.4, -2.46, -0.2)
      edge.rotation.y = 0.25
      a.ArmL1.add(scar, edge)
      for (let i = 0; i < 4; i++) {
        const st = new Mesh(new BoxGeometry(0.035, 0.2, 0.03), stitchM)
        st.position.set(-0.64 + i * 0.16, -2.26 + (i - 1.5) * 0.048, 0.005)
        a.ArmL1.add(st)
      }
    }
  }
  const lastEntry = () => K.log[K.log.length - 1]

  function startVisit() {
    const data = build()
    const phrase = PHRASES[K.met % PHRASES.length]
    const mem = K.met ? MEMORY[lastEntry()] ?? MEMORY.calm : "I'll remember it."
    data.lines = {
      greet: K.met ? `${phrase} ${mem}` : `${phrase} ${mem}`,
      thanks: one(['Until next time.', 'I will remember this.', 'You will see me again.']),
      hurt: '...That, I will remember.',
    }
    visit = { data, phrase, node: null, greeted: false, reply: null, outcome: null, logged: false, askAt: 0, tap: rnd(3, 5), tapT: 0 }
    ctx.insert(data)
  }
  function pick(i) {
    if (!choosing || !visit) return
    choosing = false
    hud.replies(null)
    visit.reply = ['kind', 'calm', 'rude'][i] ?? 'calm'
    const node = visit.node
    if (!node || !node.alive) return
    setTimeout(() => {
      if (!node.alive || visit?.node !== node) return
      ctx.say(node, one(ANSWERS[visit.reply]), 2.6)
      if (visit.reply === 'rude') sfx.lowLaugh(0.8)
      visit.tap = 0.9
    }, 500)
  }
  // The visit is over (the shift ended): write down how it went.
  function record() {
    if (!visit || visit.logged) return
    visit.logged = true
    if (!visit.greeted) {
      // He never reached your window: he will try again next shift.
      S.setKiller({ next: n + 1 })
      return
    }
    const entry = visit.outcome ?? (posterUp ? 'ignored' : visit.reply ?? 'calm')
    K = S.killerVisit(entry, n, Math.round(rnd(C.gap[0], C.gap[1])))
    if (entry === 'caught' && K.escaped >= C.holdAfter) S.setKiller({ ended: 'caught', letterAt: n + 3, letterRead: false })
    else if (K.met >= C.spareAfter && K.affinity >= C.spareAffinity && !K.log.includes('hurt')) S.setKiller({ ended: 'spared', letterRead: false })
  }

  // --- Notes ---
  function setNote(nt) {
    note = nt
    noteG.visible = !!nt
    leafA.rotation.x = -0.5
    leafB.rotation.x = 0.5
    leafA.position.y = leafB.position.y = 0.05
  }
  const warning = () => {
    const list = ctx.upcoming()
    const i = list.findIndex((d) => d.anomaly)
    return {
      kind: 'note',
      head: '',
      lines: i >= 0 ? [`Number ${i + 1} in your line tonight is not a person.`, `"${list[i].name}", the papers say. Do not believe the papers.`, 'One kindness for another.'] : ['Nothing in your line tonight is wearing a borrowed face.', 'Enjoy the quiet. One kindness for another.'],
      sign: '- the man with the ring',
    }
  }

  // --- The phone call ---
  function ring() {
    call.state = 'ring'
    call.t = C.ringFor
    call.ring = 0
    hud.toast('The desk phone is ringing.', '')
  }
  function answer() {
    call.state = 'talk'
    call.t = 0
    lampM.color.setRGB(1, 0.2, 0.15).multiplyScalar(0.2)
    phoneLight.intensity = 0
    sfx.phonePick()
    const st = ctx.st()
    const mem = MEMORY[lastEntry()] ?? MEMORY.calm
    const now = st?.equipped === 'taser' ? 'Put the taser down. It does not suit your hands.' : st?.equipped === 'soda' ? 'Thirsty? Drink it. I will wait.' : ctx.fearStage() >= 2 ? 'Your hands are shaking. I can see them from here.' : 'You are standing very still. Good. Stay like that.'
    ctx.caller(`${PHRASES[(K.met + 1) % PHRASES.length]} ${mem}`, 3.4)
    setTimeout(() => call?.state === 'talk' && ctx.caller(now, 3.2), 3800)
    setTimeout(() => {
      if (call?.state !== 'talk') return
      // He is somewhere a camera can see.
      const spot = one(CALL_SPOTS)
      const data = build()
      const node = spawnPassenger(group, data, { x: spot.at[0], z: spot.at[1] })
      node.yaw = node.faceYaw = Math.atan2(0 - spot.at[0], 0 - spot.at[1])
      dress(node)
      // The phone at his ear: a lit screen against the side of his head.
      const head = node.fig.userData.head
      if (head) {
        const ph = new Mesh(new BoxGeometry(0.1, 0.62, 0.34), neon('#bfe2ff', 1.6))
        ph.position.set(-0.86, 0.8, 0.1)
        head.add(ph)
      }
      call.state = 'watch'
      call.t = C.callLen
      call.feed = spot.feed
      call.node = node
      call.seen = 0
      ctx.addStress(SHIFT.stress.killerCall)
      hud.toast('He can see you. Find him on the cameras before he hangs up.', 'bad')
    }, 7400)
  }
  function endCall(found) {
    const node = call.node
    call.state = 'done'
    screenLight.intensity = 0
    sfx.phoneDead()
    if (found) {
      ctx.pay(SHIFT.pay.killerFound, `Found him on CAM ${ctx.cams.number(call.feed)}`)
      hud.toast('He looks straight at the lens, hangs up and walks out.', 'good')
      ctx.cams.kick(0.5)
    } else {
      ctx.addStress(SHIFT.stress.killerMiss)
      hud.toast('The line goes dead. He watched you the whole time.', 'bad')
    }
    if (node?.alive) {
      // Out through whatever is nearest.
      const out = node.z < 0 ? [{ x: 0.4, z: -19.8 }, { x: 0, z: -23.5 }] : [{ x: node.x > 9 ? 22 : -11, z: node.z }, { x: node.x > 9 ? 24 : -11.2, z: 20 }]
      node.walkMul = 1.25
      walkTo(node, out, () => removePassenger(node))
    }
  }

  const readPoster = () => hud.note({
    kind: 'poster',
    head: 'WANTED',
    lines: ['For questioning. Seen at check-in desks, always at night.', 'He changes his face. He never changes his hands.', 'RIGHT HAND: a gold ring. LEFT HAND: a scar across the knuckles.', 'He taps the ring on the counter while he waits.', 'He says: "Nice booth."  "Quiet tonight."  "I\'ll remember this."', 'His papers are good and every test reads clean. Flag him for screening and DETAIN: this notice is your evidence.'],
    hold: 20,
  })

  return {
    // Three replies are on screen: keys 1-3 answer him instead of switching items.
    get choosing() {
      return choosing
    },
    pick,
    // Is this passenger the man on the notice, and is the notice up? (screening.js: grounds to detain)
    evidence: (data) => !!data?.killer && posterUp,
    nodes: () => (call?.node?.alive ? [call.node] : []),
    // He has just spoken to you at the window (index.js greet()).
    onGreet(node) {
      if (!visit || visit.data !== node.data) return
      visit.greeted = true
      visit.node = node
      visit.askAt = t + 2.4
      if (K.met > 0) {
        // From the second visit on, the room knows him before you do.
        sfx.killerMotif(0.9)
        ctx.dip(false)
        ctx.addStress(SHIFT.stress.killerHere)
      }
    },
    // The taser went into him (index.js tased()). He is a person: it is still a mistake.
    onHurt(node) {
      if (!visit || visit.data !== node.data) return
      visit.outcome = 'hurt'
      if (choosing) {
        choosing = false
        hud.replies(null)
      }
      setTimeout(() => sfx.lowLaugh(1), 1500)
    },
    // Detained in the screening room on the strength of the notice.
    onWanted(node) {
      if (!visit || visit.data !== node.data) return
      visit.outcome = 'caught'
      ctx.say(node, K.escaped + 1 >= C.holdAfter ? 'Well. You were paying attention after all.' : 'They never hold me long. See you soon.', 3)
      setTimeout(() => sfx.lowLaugh(0.7), 1200)
    },
    begin(shiftNo) {
      n = shiftNo
      K = S.killerState()
      t = 0
      visit = null
      call = null
      choosing = false
      hud.replies(null)
      hud.note(null)
      setNote(null)
      posterUp = K.met >= C.posterFrom && !K.ended
      poster.visible = posterUp
      if (K.ended) {
        // It is over; what is left is the post.
        if (K.ended === 'caught' && !K.letterRead && n >= K.letterAt) {
          setNote({ make: () => ({ kind: 'letter', head: 'From a prison infirmary', lines: ['They took the ring. I find I do not miss it.', 'You watched my hands when everyone else watched my face. Nobody did that before.', 'There is a reward for me, I am told. I asked that it go to the booth.', 'Nice booth. I remember it.'], sign: '- no name given', hold: 24 }), onRead: () => {
            ctx.pay(SHIFT.pay.killerLetter, 'Reward for the wanted man')
            S.setKiller({ letterRead: true })
          } })
        } else if (K.ended === 'spared' && !K.letterRead) {
          setNote({ make: () => ({ kind: 'note', head: '', lines: ['You were kind, every time, and you did not have to be.', 'I am leaving this airport alone. Because of you.', 'Something for the coffee fund is under the keyboard.', 'Watch the janitor.'], sign: '- the man with the ring', hold: 24 }), onRead: () => {
            ctx.pay(SHIFT.pay.killerSpared, 'Left under the keyboard')
            S.setKiller({ letterRead: true })
          } })
        }
        return
      }
      if (n >= C.from && n >= K.next) {
        startVisit()
        if (K.met === 1) setNote({ make: () => ({ kind: 'note', head: '', lines: [`Shift ${n}. Same time.`], sign: '', hold: 12 }) })
      } else if (K.met > 0) {
        if (K.affinity >= C.noteAbove && Math.random() < C.noteChance) setNote({ make: warning })
        else if (K.affinity <= C.callBelow && Math.random() < C.callChance) call = { state: 'wait', t: 0 }
      }
      if (posterUp && !K.posterSeen) {
        S.setKiller({ posterSeen: true })
        setTimeout(() => hud.toast('A new notice is pinned to the cork board.', 'gold'), 4000)
      }
    },
    // The shift is over (finished or crashed out): the visit goes in the record.
    finish() {
      record()
      if (choosing) {
        choosing = false
        hud.replies(null)
      }
    },
    reset() {
      visit = null
      if (call?.node?.alive) removePassenger(call.node)
      call = null
      choosing = false
      hud.replies(null)
      hud.note(null)
      setNote(null)
      phoneLight.intensity = 0
      screenLight.intensity = 0
    },
    targets() {
      const out = []
      if (note && !note.read) out.push({ id: 'kl:note', mesh: noteHit, anchor: noteAnchor, prompt: 'Read the Note' })
      if (posterUp) out.push({ id: 'kl:poster', mesh: posterHit, anchor: posterAnchor, prompt: 'Read the Wanted Notice' })
      if (call?.state === 'ring') out.push({ id: 'kl:phone', mesh: phoneHit, anchor: phoneAnchor, prompt: 'Answer the Phone' })
      return out
    },
    interact(id) {
      if (id === 'kl:note' && note && !note.read) {
        note.read = true
        sfx.paper()
        hud.note(note.make())
        note.onRead?.()
      } else if (id === 'kl:poster') {
        sfx.paper()
        readPoster()
      } else if (id === 'kl:phone' && call?.state === 'ring') answer()
    },
    update(dt, time) {
      t += dt
      // The note: tented until it is read, then it lies open.
      if (note) {
        const want = note.read ? 1.5 : 0.5
        leafA.rotation.x += (-want - leafA.rotation.x) * Math.min(1, dt * 6)
        leafB.rotation.x += (want - leafB.rotation.x) * Math.min(1, dt * 6)
        const y = note.read ? 0.004 : 0.05
        leafA.position.y += (y - leafA.position.y) * Math.min(1, dt * 6)
        leafB.position.y = leafA.position.y
      }

      // --- At your window ---
      if (visit) {
        if (!visit.node) visit.node = ctx.nodes().find((x) => x.data === visit.data) ?? null
        const node = visit.node
        if (node && node.alive) {
          if (!node.kl) dress(node)
          const c = ctx.cur()
          const atDesk = c && c.node === node && c.arrived && !c.resolved
          if (atDesk && node.dissolve <= 0) {
            // Both hands on the counter, where you can see them. He taps the ring while he waits.
            visit.tap -= dt
            if (visit.tap <= 0) {
              visit.tap = rnd(5, 8)
              visit.tapT = 0.7
              const p = ctx.player.position
              sfx.ringTap(0.4 + 0.6 * clamp01(1 - Math.hypot(O.x + node.x - p.x, O.z + node.z - p.z) / 8))
              if (node.ring) {
                node.ring.getWorldPosition(tmp)
                glint.burst(4, (q) => {
                  q.x = tmp.x
                  q.y = tmp.y
                  q.z = tmp.z
                  q.vx = (Math.random() - 0.5) * 0.6
                  q.vy = 0.3 + Math.random() * 0.5
                  q.vz = (Math.random() - 0.5) * 0.6
                })
              }
            }
            visit.tapT = Math.max(0, visit.tapT - dt)
            const tap = visit.tapT > 0 ? Math.abs(Math.sin(visit.tapT * 13)) * 0.16 : 0
            const a = node.fig.nodes
            if (a.ArmR1) a.ArmR1.rotation.set(-1.42 - tap, 0, 0.12)
            if (a.ArmL1) a.ArmL1.rotation.set(-1.38 + Math.sin(t * 0.7) * 0.02, 0, -0.12)
            // Replies come up a moment after he has spoken.
            if (visit.greeted && !visit.reply && !choosing && visit.askAt && t >= visit.askAt && !hud.isViewOpen?.()) {
              choosing = true
              chooseT = C.replyWait
              visit.askAt = 0
              hud.replies({ title: `"${visit.phrase}"   WHAT DO YOU SAY?`, options: REPLIES[visit.phrase] })
            }
          } else if (choosing) {
            // He has left the window: the moment is gone.
            choosing = false
            hud.replies(null)
          }
        }
        if (choosing) {
          chooseT -= dt
          if (chooseT <= 0) pick(1) // silence is an answer too
        }
      }

      // --- The phone ---
      if (call) {
        const st = ctx.st()
        if (call.state === 'wait') {
          if (st && st.total > 0 && st.handled >= Math.ceil(st.total * C.callAt) && !ctx.blocked()) ring()
        } else if (call.state === 'ring') {
          call.t -= dt
          call.ring -= dt
          if (call.ring <= 0) {
            call.ring = 2.3
            const p = ctx.player.position
            sfx.phoneRing(0.35 + 0.65 * clamp01(1 - Math.hypot(O.x + PHONE_AT[0] - p.x, O.z + PHONE_AT[2] - p.z) / 14))
          }
          const on = call.ring > 1.4 && Math.floor(t * 12) % 2 === 0
          lampM.color.setRGB(1, 0.2, 0.15).multiplyScalar(on ? 5 : 0.2)
          phoneLight.intensity = on ? 2.4 : 0
          if (call.t <= 0) {
            call.state = 'done'
            lampM.color.setRGB(1, 0.2, 0.15).multiplyScalar(0.2)
            phoneLight.intensity = 0
            hud.toast('The phone stops ringing.', '')
          }
        } else if (call.state === 'watch') {
          const node = call.node
          if (!updatePassenger(node, dt, time)) call.state = 'done'
          else {
            call.t -= dt
            W(node.x, 1.6, node.z, screenLight.position)
            screenLight.intensity = 1.1 + Math.sin(t * 5) * 0.15
            if (ctx.cams.open() && ctx.cams.feed() === call.feed) {
              call.seen += dt
              if (call.seen >= C.findTime) endCall(true)
            } else if (call.t <= 0) endCall(false)
          }
        } else if (call.state === 'done' && call.node?.alive) {
          updatePassenger(call.node, dt, time)
        }
      }
    },
    // Dev: force('visit' | 'call' | 'note' | 'poster' | 'letter').
    force(what) {
      if (what === 'visit' && !visit) {
        startVisit()
        return true
      }
      if (what === 'call') {
        call = { state: 'wait', t: 0 }
        ring()
        return true
      }
      if (what === 'note') {
        setNote({ make: warning })
        return true
      }
      if (what === 'poster') {
        posterUp = true
        poster.visible = true
        return true
      }
      return false
    },
    debug: () => ({ n, K: { ...K }, posterUp, choosing, visit: visit && { phrase: visit.phrase, greeted: visit.greeted, reply: visit.reply, outcome: visit.outcome, logged: visit.logged, node: !!visit.node, name: visit.data.name }, note: note && { read: !!note.read }, call: call && { state: call.state, t: Math.round(call.t), feed: call.feed, seen: call.seen } }),
  }
}
