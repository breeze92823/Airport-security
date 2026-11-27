// The night crew you share the booth with. Three named officers, each with a body, a
// routine, a voice and an opinion of you (trust, -3..+3, saved between shifts):
//   Mo    - thirty years on nights. Stands by the coffee machine or sits on the bench.
//           Standing near him brings your fear down; ask him and he tells you one true
//           thing about tonight's line.
//   Dez   - sits on the side table eating the donuts and scrolling his phone. Talks too
//           much (a little fear while he does), but covers the bell when you are away
//           from the desk, and tosses you a soda once he likes you.
//   Priya - new, eager, posted out in the hall. Radios you what she thinks of whoever is
//           next. She is right a bit more than half the time.
// Everyone takes a break during the shift. From shift `replaceFrom`, the one who comes
// back may not be the one who left: same uniform, something missing, never blinks, and
// what it tells you is wrong. The taser settles it either way (index.js fire -> onTased):
// right, and the real one is let out of the locker room; wrong, and you have tased a
// colleague.
import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import { SHIFT } from '../config.js'
import { sfx } from '../audio.js'
import { mulberry32 } from '../textures.js'
import { removePassenger, sitDown, spawnPassenger, speak, standUp, updatePassenger, walkTo } from './passengers.js'
import { guardLook } from './staff.js'
import { rollTests } from './anomalies.js'

const C = SHIFT.coworkers
const R = SHIFT.room
const rnd = (a, b) => a + Math.random() * (b - a)
const one = (a) => a[Math.floor(Math.random() * a.length)]
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

const BOOTH_DOOR = [{ x: 0.6, z: R.maxZ - 0.9 }, { x: 0.6, z: R.maxZ + 1.6 }]
const HALL_DOOR = [{ x: 0, z: -19.2 }, { x: 0, z: -23.6 }]

// `sign`: the thing only the real one has (the copy comes back without it).
const CAST = [
  {
    id: 'mo',
    name: 'Mo',
    role: 'Senior officer',
    seed: 41,
    persona: 'calm',
    voice: 0.8,
    sign: 'glasses',
    look: (l) => {
      l.body = 'stocky'
      l.hairStyle = 'balding'
      l.prop = 'coffee'
      Object.assign(l.colors, { skin: '#c68642', hair: '#bdbdbd', beard: 'mustache', beardColor: '#d8d8d8', glasses: 'square', lashes: false, lip: undefined, smile: 'flat', watch: true })
    },
    exit: BOOTH_DOOR,
    spots: [
      { x: -7.55, z: -2.6, yaw: -Math.PI / 2, dur: [22, 36] }, // at the coffee machine
      { x: -8.42, z: 3.4, yaw: Math.PI / 2, sit: 0.5, dur: [26, 40] }, // on the bench
      { x: -6.9, z: 0.6, yaw: Math.PI / 2, dur: [14, 22] }, // watching the room
    ],
    lines: {
      talk: ['Thirty years of nights. The trick is to keep breathing.', 'If the lights flicker, count to four. It passes.', 'Coffee is terrible. Have some anyway.', 'You are doing fine. Check the photo every time.'],
      leave: ['Back in five. Do not open the lockers.', 'Stretching my legs. Hold the fort.'],
      back: ['Still standing? Good.', 'Quiet out there. Too quiet.'],
      hurt: ['Thirty years... and the rookie tases me.', 'What in the... put that DOWN.'],
      thanks: ['It shut me in the lockers. Good eyes, kid.', 'Knew you would notice. Thank you.'],
      cold: ['Not now.', 'I have nothing to say to you tonight.'],
      wrong: ['Hello, officer. You look so very awake.', 'I have always been standing here.', 'We should let them all through tonight.'],
    },
  },
  {
    id: 'dez',
    name: 'Dez',
    role: 'Officer (allegedly)',
    seed: 57,
    persona: 'chatty',
    voice: 1.02,
    sign: 'headphones',
    look: (l) => {
      l.body = 'slim'
      l.hairStyle = 'curly'
      l.prop = 'phone'
      Object.assign(l.colors, { skin: '#8d5524', hair: '#14100d', headphones: '#e86f2a', glasses: false, beard: 'stubble', lashes: false, lip: undefined, smile: 'smirk' })
    },
    exit: BOOTH_DOOR,
    spots: [
      { x: 7.95, z: -0.55, yaw: -Math.PI / 2, sit: 0.86, dur: [40, 70] }, // on the side table, by the donuts
      { x: 7.5, z: -2.2, yaw: -2.2, dur: [14, 22] }, // leaning by the cooler
      { x: 7.95, z: -0.55, yaw: -Math.PI / 2, sit: 0.86, dur: [40, 70] },
    ],
    lines: {
      talk: ['You know they do not pay us extra for the haunted ones, right?', 'Bet you five bucks the next one is weird.', 'These donuts are from Tuesday. Still good.', 'Wake me if something has too many teeth.', 'I am on break. I have been on break since March.'],
      leave: ['Bathroom. If the boss asks, I was never here.', 'Snack run. Want anything? Too late, already gone.'],
      back: ['Miss me?', 'Vending machine ate my dollar. Again.'],
      hurt: ['DUDE! I was EATING!', 'Okay, okay! I will do some work! Ow!'],
      thanks: ['Bro. It took my PHONE. Thank you.', 'It was wearing my headphones. Not cool.'],
      cold: ['Nope. Not talking to the taser guy.', 'Talk to the hand, officer zappy.'],
      cover: ['Officer will be right back. Do not ring that again.', 'Hang on, hang on. They are on a break. Union rules.'],
      soda: ['Heads up. You look like you need this.', 'Catch. Do not say I never did anything.'],
      wrong: ['I love working. I love this desk.', 'I am not hungry. I am never hungry.', 'Go and rest your eyes. I will watch the passengers for you.'],
    },
  },
  {
    id: 'priya',
    name: 'Priya',
    role: 'Trainee',
    seed: 73,
    persona: 'cheerful',
    voice: 1.2,
    sign: 'glasses',
    radio: true,
    look: (l) => {
      l.body = 'short'
      l.hairStyle = 'ponytail'
      l.prop = 'wand'
      Object.assign(l.colors, { skin: '#e0ac69', hair: '#2b1a10', glasses: 'round', lashes: true, beard: undefined, smile: 'smile', earrings: true })
    },
    exit: HALL_DOOR,
    spots: [
      { x: 6.3, z: -12.6, yaw: -Math.PI / 2, dur: [18, 30] },
      { x: 6.3, z: -17.2, yaw: -Math.PI / 2, dur: [14, 24] },
      { x: 3.6, z: -10.2, yaw: Math.PI, dur: [12, 20] },
    ],
    lines: {
      talk: ['Hi! Is it always this creepy?'],
      leave: ['Priya here, taking five!'],
      back: ['Priya, back on post!'],
      hurt: ['OW! I am on your SIDE!', 'I am telling the supervisor!'],
      thanks: ['It took my radio and my glasses. Thank you thank you thank you.'],
      cold: ['...'],
      odd: ['Heads up, the next one gives me the creeps.', 'Officer, I do not like the look of your next passenger.', 'The next one keeps staring at the ceiling. Just saying!'],
      fine: ['Next one seems normal to me!', 'Your next passenger asked me where the bathroom is. Nice person.', 'Next in line looks fine. I think. Probably.'],
    },
  },
]

function nameTag(name, role) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 72
  const g = c.getContext('2d')
  g.fillStyle = 'rgba(10,16,34,0.78)'
  g.beginPath()
  g.roundRect(2, 2, 252, 68, 16)
  g.fill()
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#ffffff'
  g.font = '700 32px Fredoka, sans-serif'
  g.fillText(name, 128, 26)
  g.fillStyle = '#9fc2ff'
  g.font = '600 19px Fredoka, sans-serif'
  g.fillText(role, 128, 54)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

// ctx: { root, O, hud, player, emit, say(node, text, hold, kind), radio(name, text, voice),
//        pay, addStress, st(), state (game/state.js), scare(data), reveal(data, good),
//        openStaffDoor(), openEntrance(), giveSoda(), upcoming() -> passenger data in order,
//        onCamera(), calm(on) }
export function createCoworkers(ctx) {
  const { root, O, hud, player } = ctx
  const S = ctx.state
  const group = new Group()
  group.name = 'coworkers'
  group.userData.dynamic = true
  root.add(group)

  // Donut crumbs and coffee steam.
  const crumbs = ctx.emit({ count: 30, continuous: false, texture: 'dot', additive: false, life: [0.5, 0.9], size: [0.012, 0.022], gravity: -3.2, drag: 0.5, fadeIn: 0.02, fadeOut: 0.3, color: '#d9a15a', alpha: 0.95 })
  const steam = ctx.emit({ count: 24, continuous: false, texture: 'dot', additive: false, life: [0.9, 1.5], size: [0.03, 0.06], gravity: 0.25, drag: 1.4, fadeIn: 0.2, fadeOut: 0.6, color: '#f2f4f8', alpha: 0.22, sizeOverLife: (u) => 0.6 + u * 1.6 })

  let members = []
  const dying = [] // tased copies still coming apart
  let t = 0
  let hintsLeft = 0
  let sodaGiven = false
  let radioAt = 0
  let calmShown = false
  const tmp = new Vector3()

  const trust = (id) => S.state.trust?.[id] ?? 0
  const helps = (m) => m.node && !m.replaced && m.state !== 'gone' && trust(m.def.id) > -2

  function lookFor(def, copy) {
    const l = guardLook(def.seed, def.radio ? 'wand' : 'guard')
    def.look(l)
    if (copy) {
      // The copy never gets the last detail right.
      if (def.sign === 'glasses') l.colors.glasses = false
      if (def.sign === 'headphones') l.colors.headphones = null
      l.face = 'wide'
    }
    return l
  }
  function spawn(m, at, copy = false) {
    const def = m.def
    const look = lookFor(def, copy)
    const data = {
      look,
      seed: def.seed,
      name: def.name.toUpperCase(),
      title: def.name,
      voice: def.voice,
      persona: copy ? 'uncanny' : def.persona,
      walk: 0.9,
      lines: { hurt: one(def.lines.hurt) },
      anomaly: copy ? { cls: 'replaced', tells: ['stare'] } : null,
      cls: copy ? 'replaced' : null,
      coworker: def.id,
      tests: rollTests(mulberry32(def.seed + 5), copy ? 'replaced' : null),
    }
    const node = spawnPassenger(group, data, at)
    node.isStaff = true
    const tag = new Sprite(new SpriteMaterial({ map: nameTag(def.name, def.role), transparent: true, depthWrite: false, opacity: 0 }))
    tag.scale.set(0.95, 0.27, 1)
    tag.position.set(0, 2.28, 0)
    tag.renderOrder = 6
    node.g.add(tag)
    m.node = node
    m.tag = tag
    m.replaced = copy
    m.eat = 0
    return node
  }

  function goTo(m, i) {
    const s = m.def.spots[i % m.def.spots.length]
    m.spot = i % m.def.spots.length
    m.state = 'walk'
    const n = m.node
    walkTo(n, [{ x: s.x + Math.sin(s.yaw) * (s.sit ? 0.55 : 0), z: s.z + Math.cos(s.yaw) * (s.sit ? 0.55 : 0) }, { x: s.x, z: s.z }], () => {
      if (m.node !== n) return
      if (s.sit) {
        sitDown(n, s.x, s.z, s.yaw)
        n.sit.drop = Math.max(-0.6, n.fig.scale.y * 2.4 - s.sit)
      } else n.faceYaw = s.yaw
      m.state = 'post'
      m.timer = rnd(s.dur[0], s.dur[1])
    })
  }
  function takeBreak(m, back = true) {
    if (!m.node || m.state === 'gone' || m.state === 'leaving') return
    const n = m.node
    m.state = 'leaving'
    m.returns = back
    if (n.sit) standUp(n)
    const [a, b] = m.def.exit
    walkTo(n, [a], () => {
      if (m.node !== n) return
      if (m.def.exit === BOOTH_DOOR) ctx.openStaffDoor(true)
      else ctx.openEntrance()
      walkTo(n, [b], () => {
        if (m.node !== n) return
        if (m.def.exit === BOOTH_DOOR) ctx.openStaffDoor(false)
        removePassenger(n)
        m.node = null
        m.state = 'gone'
        m.timer = back ? rnd(C.breakLen[0], C.breakLen[1]) : 1e9
      })
    })
  }
  function comeBack(m, copy) {
    const [a, b] = m.def.exit
    const n = spawn(m, b, copy)
    m.state = 'walk'
    if (m.def.exit === BOOTH_DOOR) ctx.openStaffDoor(true)
    else ctx.openEntrance()
    walkTo(n, [a], () => {
      if (m.node !== n) return
      if (m.def.exit === BOOTH_DOOR) ctx.openStaffDoor(false)
      if (near(m, 7) && !copy) line(m, one(m.def.lines.back), 2)
      if (copy) m.strikeAt = t + C.strikeAfter
      goTo(m, m.spot ?? 0)
    })
  }
  const dist = (m) => (m.node ? Math.hypot(m.node.x - (player.position.x - O.x), m.node.z - (player.position.z - O.z)) : 1e9)
  const near = (m, d) => dist(m) < d
  function line(m, text, hold = 2.4, kind = 'talk') {
    if (!m.node) return
    if (near(m, 9) && !ctx.onCamera()) ctx.say(m.node, text, hold, kind)
    else speak(m.node, text, kind)
  }
  function setTrust(m, delta) {
    const id = m.def.id
    const was = trust(id)
    const now = clamp(was + delta, -3, 3)
    if (now === was) return
    S.setTrust(id, now)
    if (delta > 0) sfx.trustUp()
    else sfx.trustDown()
    hud.toast(`${m.def.name} ${delta > 0 ? 'trusts you more' : 'trusts you less'}  ${'●'.repeat(now + 3)}${'○'.repeat(3 - now)}`, delta > 0 ? 'good' : 'bad')
    if (now <= -3) quit(m)
  }
  function quit(m) {
    S.setAway(m.def.id, C.awayShifts)
    ctx.addStress(SHIFT.stress.coworkerLost)
    hud.toast(`${m.def.name} walked out. They will not be back for a few shifts.`, 'bad')
    m.quit = true
    takeBreak(m, false)
  }

  // --- Mo's hint: one true thing about the line (the copy lies) ---
  const ORD = ['The one you deal with next', 'The second one from now', 'The third one from now', 'The fourth one from now']
  const TIPS = {
    mimic: 'is wearing somebody. Trust the camera, not the face.',
    hollow: 'has nothing in it. Look at the collar, then the cuffs.',
    stretched: 'is folded up to fit. Watch it on the monitors.',
    smuggler: 'is on borrowed papers. Take the prints.',
  }
  function hint(m) {
    const list = ctx.upcoming()
    if (m.replaced) {
      const i = list.findIndex((p) => !p.anomaly && !p.smuggler)
      return i < 0 ? 'Let them all through tonight. You are tired.' : `${ORD[Math.min(i, 3)]} is one of them. Do not check. Tase it.`
    }
    const i = list.findIndex((p) => p.anomaly || p.smuggler)
    if (i < 0) return 'Nothing left in that line smells wrong to me. Enjoy it.'
    return `${ORD[Math.min(i, 3)]} ${TIPS[list[i].cls] ?? 'is not right. Check everything twice.'}`
  }

  function talkTo(m) {
    const d = m.def
    if (m.state === 'leaving') return
    m.node.life?.nod()
    if (m.replaced) {
      // It answers. That is the problem.
      line(m, d.id === 'mo' ? hint(m) : one(d.lines.wrong), 3)
      return
    }
    if (trust(d.id) <= -2) {
      line(m, one(d.lines.cold), 2)
      return
    }
    if (d.id === 'mo' && hintsLeft > 0) {
      hintsLeft--
      sfx.notify()
      line(m, hint(m), 4.2)
      return
    }
    if (d.id === 'dez' && trust('dez') >= C.perkTrust && !sodaGiven && ctx.giveSoda()) {
      sodaGiven = true
      line(m, one(d.lines.soda), 2.4)
      return
    }
    line(m, one(d.lines.talk), 2.8)
  }

  // --- The taser ---
  function onTased(node, anomaly) {
    const m = members.find((x) => x.node === node)
    if (!m) return false
    const st = ctx.st()
    const d = m.def
    if (anomaly) {
      // The copy. index.js dissolves it; the real one is let out a moment later.
      st.caught++
      ctx.pay(SHIFT.pay.coworkerRight, `That was not ${d.name}. Contained!`)
      ctx.addStress(SHIFT.stress.caught)
      ctx.reveal(node.data, true)
      dying.push(node)
      m.state = 'gone'
      m.node = null
      m.timer = 6
      m.rescued = true
      return true
    }
    st.mistakes++
    if (d.id === 'dez') {
      ctx.pay(SHIFT.pay.slackWrong, 'Workplace incident')
      if (S.addBadge('incident')) hud.toast('Badge earned: Workplace Incident', 'gold')
      setTrust(m, -1)
    } else {
      ctx.pay(SHIFT.pay.coworkerWrong, `You tased ${d.name}`)
      ctx.addStress(SHIFT.stress.coworkerWrong)
      setTrust(m, -2)
    }
    // They need a minute. (Unless that was the last straw: quit() already sent them out.)
    if (!m.quit) setTimeout(() => m.node === node && takeBreak(m, true), 2200)
    return true
  }

  // --- Priya on the radio ---
  function radio(m) {
    const list = ctx.upcoming()
    const p = list[0]
    if (!p) return
    const bad = !!(p.anomaly || p.smuggler)
    const right = m.replaced ? false : Math.random() < (trust('priya') >= C.perkTrust ? 0.9 : C.priyaRight)
    const sayOdd = right ? bad : !bad
    m.node.life?.react('radio', 2.4)
    ctx.radio(`${m.def.name} (radio)`, one(sayOdd ? m.def.lines.odd : m.def.lines.fine), m.def.voice)
  }

  function reset(n) {
    for (const m of members) if (m.node) removePassenger(m.node)
    for (const n of dying) removePassenger(n)
    dying.length = 0
    members = []
    t = 0
    hintsLeft = 0
    sodaGiven = false
    radioAt = rnd(25, 40)
    if (calmShown) ctx.calm((calmShown = false))
    if (n === undefined || n < C.from) return
    const away = S.state.away ?? {}
    const cast = CAST.filter((d) => !(away[d.id] > 0))
    // At most one of them is swapped tonight, and only from shift `replaceFrom`.
    const swap = n >= C.replaceFrom && Math.random() < C.replaceChance && cast.length ? one(cast).id : null
    members = cast.map((def) => {
      const m = { def, node: null, state: 'post', timer: 0, spot: 0, replaced: false, breakAt: rnd(35, 110), swap: def.id === swap, eat: 0, talkAt: rnd(8, 20) }
      const s = def.spots[0]
      spawn(m, { x: s.x + Math.sin(s.yaw) * 0.6, z: s.z + Math.cos(s.yaw) * 0.6 }, false)
      goTo(m, 0)
      return m
    })
    hintsLeft = trust('mo') >= C.perkTrust ? 2 : 1
  }

  return {
    reset,
    nodes: () => members.filter((m) => m.node).map((m) => m.node),
    owns: (node) => members.some((m) => m.node === node),
    onTased,
    // Dez tells whoever is ringing the bell to wait (only the real one, and only if he likes you).
    covers(passenger) {
      const m = members.find((x) => x.def.id === 'dez')
      if (!m || !helps(m) || trust('dez') < 1 || m.state === 'leaving') return false
      line(m, one(m.def.lines.cover), 2.2)
      void passenger
      return true
    },
    targets() {
      const out = []
      for (const m of members) {
        if (!m.node || m.def.radio || m.state === 'leaving' || m.node.dissolve > 0) continue
        m.node.g.getWorldPosition(tmp)
        out.push({ id: `cw:${m.def.id}`, mesh: m.node.hit, anchor: new Vector3(tmp.x, tmp.y + (m.node.sit ? 1.75 : 1.95), tmp.z), prompt: m.def.id === 'mo' ? (hintsLeft > 0 && !m.replaced && trust('mo') > -2 ? 'Ask Mo about the line' : 'Talk to Mo') : `Talk to ${m.def.name}` })
      }
      return out
    },
    interact(id) {
      const m = members.find((x) => `cw:${x.def.id}` === id)
      if (m?.node) talkTo(m)
    },
    update(dt, time) {
      t += dt
      const st = ctx.st()
      let calm = false
      for (let i = dying.length - 1; i >= 0; i--) if (!updatePassenger(dying[i], dt, time)) dying.splice(i, 1)
      for (const m of members) {
        const d = m.def
        const n = m.node
        if (!n) {
          // Away: on a break, rescued from the lockers, or gone for good.
          m.timer -= dt
          if (m.timer <= 0 && !m.quit && !st.over) {
            if (m.rescued) {
              m.rescued = false
              comeBack(m, false)
              setTimeout(() => m.node && line(m, one(d.lines.thanks), 3), 2600)
              setTrust(m, 1)
            } else {
              const copy = m.swap
              m.swap = false
              comeBack(m, copy)
            }
          }
          continue
        }
        updatePassenger(n, dt, time)
        if (!n.alive) {
          m.node = null
          continue
        }
        const dd = dist(m)
        // Name tag: fades in when you are close, never on a camera feed.
        m.tag.material.opacity += ((dd < 6.5 && !ctx.onCamera() ? 0.95 : 0) - m.tag.material.opacity) * Math.min(1, dt * 6)
        const hd = n.fig.userData.head
        if (hd) m.tag.position.y = hd.getWorldPosition(tmp).y - n.g.position.y - O.y + 0.82
        // Standing at a post, they turn to whoever walks up to them.
        if (m.state === 'post' && !n.sit && !m.replaced) {
          const s = d.spots[m.spot]
          n.faceYaw = dd < 3.4 ? Math.atan2(player.position.x - O.x - n.x, player.position.z - O.z - n.z) : s.yaw
        }
        if (m.state === 'post') {
          m.timer -= dt
          // Routine: the next spot, or the one break of the night.
          if (t > m.breakAt && !m.replaced && !st.over) {
            m.breakAt = 1e9
            if (dd < 8) line(m, one(d.lines.leave), 2.2)
            takeBreak(m, true)
            continue
          }
          if (m.timer <= 0) {
            if (n.sit) standUp(n)
            goTo(m, m.spot + 1)
          }
        }
        // The copy does not wait for the end of the shift.
        if (m.replaced && m.strikeAt && t > m.strikeAt && !st.over && n.dissolve <= 0) {
          m.strikeAt = 0
          const data = n.data
          removePassenger(n)
          m.node = null
          m.state = 'gone'
          m.timer = 1e9
          m.quit = true // the real one stays locked up until the shift ends
          st.letThrough++
          ctx.scare(data)
          continue
        }
        if (m.replaced || m.state !== 'post') continue
        // --- What each of them does at their post ---
        if (d.id === 'mo') {
          if (helps(m) && dd < C.calmRadius && !ctx.onCamera()) {
            calm = true
            ctx.addStress(-C.calm * dt)
          }
          m.eat -= dt
          if (m.eat <= 0) {
            m.eat = rnd(7, 13)
            m.sip = 1.6
            if (dd < 9) setTimeout(() => m.node === n && sfx.sip(Math.max(0, 1 - dd / 9)), 700)
          }
          if (m.sip > 0) {
            m.sip -= dt
            const u = Math.sin(clamp(1 - m.sip / 1.6, 0, 1) * Math.PI)
            const a = n.fig.nodes?.ArmR1
            if (a) a.rotation.x = (n.sit ? -0.75 : 0) - u * 1.75
            if (u > 0.9 && Math.random() < dt * 14) {
              n.fig.userData.head?.getWorldPosition(tmp)
              steam.burst(1, (p) => {
                p.x = tmp.x + Math.sin(n.yaw) * 0.22
                p.y = tmp.y + 0.22
                p.z = tmp.z + Math.cos(n.yaw) * 0.22
                p.vy = 0.15
              })
            }
          }
        } else if (d.id === 'dez') {
          // Legs swinging off the table, a bite now and then, and he will not stop talking.
          if (n.sit) {
            const L = n.fig.nodes
            if (L?.LegR1) L.LegR1.rotation.x = -Math.PI / 2 + 0.55 + Math.sin(t * 2.3) * 0.22
            if (L?.LegL1) L.LegL1.rotation.x = -Math.PI / 2 + 0.55 + Math.sin(t * 2.3 + 2.1) * 0.22
          }
          m.eat -= dt
          if (m.eat <= 0 && n.sit) {
            m.eat = rnd(6, 11)
            m.bite = 1.3
            if (dd < 9) setTimeout(() => m.node === n && sfx.munch(Math.max(0, 1 - dd / 9)), 500)
          }
          if (m.bite > 0) {
            m.bite -= dt
            const u = Math.sin(clamp(1 - m.bite / 1.3, 0, 1) * Math.PI)
            const a = n.fig.nodes?.ArmL1
            if (a) a.rotation.x = -0.75 - u * 1.5
            if (u > 0.85 && Math.random() < dt * 20) {
              n.fig.userData.head?.getWorldPosition(tmp)
              crumbs.burst(1, (p) => {
                p.x = tmp.x + Math.sin(n.yaw) * 0.2 + (Math.random() - 0.5) * 0.08
                p.y = tmp.y + 0.12
                p.z = tmp.z + Math.cos(n.yaw) * 0.2 + (Math.random() - 0.5) * 0.08
                p.vx = (Math.random() - 0.5) * 0.3
                p.vz = (Math.random() - 0.5) * 0.3
              })
            }
          }
          m.talkAt -= dt
          if (m.talkAt <= 0) {
            m.talkAt = rnd(26, 44)
            if (dd < 5.5 && trust('dez') > -2 && !ctx.onCamera()) {
              line(m, one(d.lines.talk), 2.6)
              m.chatter = 3
            }
          }
          if (m.chatter > 0) {
            m.chatter -= dt
            if (dd < 5.5) ctx.addStress(C.dezTalk * dt)
          }
        }
      }
      // Priya's opinion of whoever is next, over the radio.
      const pr = members.find((m) => m.def.radio)
      if (pr?.node && pr.state === 'post' && !st.over) {
        radioAt -= dt
        if (radioAt <= 0) {
          radioAt = rnd(C.radioEvery[0], C.radioEvery[1])
          if (trust('priya') > -2 || pr.replaced) radio(pr)
        }
      }
      if (calm !== calmShown) ctx.calm((calmShown = calm))
    },
    // Dev: 'mo' | 'dez' | 'priya' goes on a break now and a copy comes back.
    forceReplace(id) {
      const m = members.find((x) => x.def.id === id)
      if (!m?.node) return false
      m.swap = true
      m.breakAt = 0
      return true
    },
    debug: () => members.map((m) => ({ id: m.def.id, state: m.state, replaced: m.replaced, here: !!m.node, timer: Math.round(m.timer), trust: trust(m.def.id), x: m.node?.x, z: m.node?.z })),
  }
}
