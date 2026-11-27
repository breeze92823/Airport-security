// Screening: flag -> test -> decide. A passenger flagged at the desk intercom is called
// into the screening room (screenroom.js), sits in the bolted chair and waits for you.
// You run tests on them (eye exam, fingerprints: screentests.js), read the evidence screen
// and then CLEAR them, DETAIN them (needs at least one abnormal reading) or tase them.
// This module owns the suspect, the doors, the lamp / scanner / restraint animation, the
// evidence screen and the outcomes; index.js owns cash, fear and the rest of the shift.
import { Color, Vector3 } from 'three'
import { SHIFT } from '../config.js'
import { sfx } from '../audio.js'
import { setNeonColor } from '../propkit.js'
import { removePassenger, sitDown, speak, standUp, startDissolve, walkTo } from './passengers.js'
import { paintBrainIdle, paintEvidence } from './screenroom.js'
import { classOf } from './anomalies.js'
import { createScreenTests } from './screentests.js'

const C = SHIFT.screening
const lerp = (a, b, u) => a + (b - a) * u
const ease = (u) => u * u * (3 - 2 * u)
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const tmpRed = new Color('#ff2010').multiplyScalar(3)

const LINES = {
  called: ['Me? Why?', 'Is something wrong?', 'I have a flight to catch...', 'Fine. Let us get this over with.'],
  calledOdd: ['...of course.', 'I was hoping you would ask.', 'Lead the way.'],
  seated: ['Is this going to take long?', 'Did I do something wrong?', 'I really cannot miss my flight.', 'Can I call someone?'],
  seatedOdd: ['Such a warm little room.', 'You look tired, officer.', 'Is the light for me?'],
  wait: ['Hello? I have a flight!', 'How much longer?', 'This is ridiculous.', 'Are you even allowed to keep me here?'],
  passed: ['See? Nothing.', 'Told you.', 'Can I go now?'],
  failedOdd: ['Do not look so closely.', 'Machines lie.', 'You did not see that.'],
  cleared: ['Finally. Thank you.', 'About time.', 'No hard feelings, officer.'],
  clearedOdd: ['Thank you. I will remember you.', 'So kind.'],
  detained: ['What?! You cannot do this!', 'I have done nothing!', 'I want your badge number!'],
  caught: ['Fine. FINE. It is in the lining of the bag.', 'I want a lawyer.', 'It was a favour for a friend, I swear.'],
  seatedNervous: ['I-is this about the flight? I hate flying.', 'Sorry. I sweat when I am scared.', 'Am I in trouble? Please say no.'],
  seatedHuman: ['Is this necessary? I have a connection.', 'You are making a mistake, officer.', 'I know my rights.'],
}

// ctx: { root, O, room (buildScreenRoom's handles), hud, player, camera, fear, lights: { exam },
//        emit, burst, emitters: { scanMotes, ash, embers, sparks }, say, pay, addStress, dip,
//        freeze, st(), adopt(node), sendAway(node, delay), scare(data), hasPerk, buyPerk,
//        setFlagLamp(free), staffAlert(x, z), tell(kind, data), hosting() }
// In a team (index.js "Shared shift") the room is one room for everybody: whoever runs a test
// plays the minigame alone and its start and reading are told to the others (`remote` below);
// CLEAR / DETAIN presses are relayed; the host alone decides when a waiting anomaly is gone.
export function createScreening(ctx) {
  const { root, O, room, hud, player, fear } = ctx
  const R = SHIFT.room
  const IR = C.room
  // The equipment. `gear` = what the locked device is called; `lead` = s of in-world lead-in.
  const TESTS = [
    { id: 'eye', label: 'Eye exam', prompt: 'Eye Exam', lead: 1.0 },
    { id: 'print', label: 'Fingerprints', prompt: 'Scan Fingerprints', gear: 'Fingerprint scanner', lead: 1.5 },
    { id: 'lie', label: 'Lie detector', prompt: 'Lie Detector', gear: 'Lie detector', lead: 1.5 },
    { id: 'brain', label: 'Brain scan', prompt: 'Brain Scan', gear: 'Brain scanner', lead: 2.0 },
  ]
  const TEST = Object.fromEntries(TESTS.map((t) => [t.id, t]))

  const tests = createScreenTests({ onDone: (r) => onResult(r) })

  // Dust hanging in the pendant lamp's cone.
  const P0 = { x: O.x + room.lightAt.x, y: room.lightAt.y, z: O.z + room.lightAt.z }
  const motes = ctx.emit({ count: 46, texture: 'dot', life: [4, 8], size: [0.012, 0.03], color: '#ffe9c0', alpha: 0.55, fadeIn: 0.3, fadeOut: 0.3, twinkle: 0.2, spawn: (p) => {
    const y = 0.3 + Math.random() * 1.9
    const rr = Math.sqrt(Math.random()) * (0.25 + (P0.y - y) * 0.45)
    const a = Math.random() * Math.PI * 2
    p.x = P0.x + Math.cos(a) * rr
    p.y = y
    p.z = P0.z + Math.sin(a) * rr
    p.vx = (Math.random() - 0.5) * 0.03
    p.vy = (Math.random() - 0.5) * 0.02
    p.vz = (Math.random() - 0.5) * 0.03
  } })
  motes.setVisible(false)

  // --- State ---
  // idle | walk (on the way in) | seated | anim (a test's lead-in) | test | mate (a teammate is
  // running a test) | out (leaving / dissolving)
  let state = 'idle'
  let mateT = 0
  const tell = (d) => ctx.tell?.('scr', d)
  const qiOf = () => sus?.data.qi ?? -1
  let sus = null // { node, data, results: {id: {reading, detail, shaky}}, tries: {id: n}, seatedT, nextWait, acted }
  let t = 0
  let animT = 0
  let animKind = ''
  let lampK = 0 // 0 = parked, 1 = on the suspect's face
  let lampWant = 0
  let scanK = 0 // 0..1 the suspect's hand is on the pad
  let scanWant = 0
  let scanT = 0
  let polyWant = 0 // the lie detector is running
  let polyK = 0
  let haloWant = 0 // the brain scanner's halo is down over the head
  let haloK = 0
  let haloY = room.halo.restY
  let screenAcc = 0
  let cuffWant = 0
  let alarm = 0 // red pulse after a decision
  let evAcc = 0
  let evBlink = true
  let outT = 0
  const doorLock = { staff: null, suspect: null } // 'closed' | 'open' | null (automatic): the lockdown overrides the sensors
  let pendKick = 0
  const tmp = new Vector3()

  const local = () => ({ x: player.position.x - O.x, z: player.position.z - O.z })
  const inRoom = () => {
    const p = local()
    return p.x > R.maxX + 0.25 && p.z > IR.minZ && p.z < IR.maxZ
  }
  // What the suspect says in the room only reaches the dialogue box if you are in there.
  const talk = (node, text, hold, kind = 'talk') => {
    if (inRoom()) ctx.say(node, text, hold, kind)
    else speak(node, text, kind)
  }
  // Each device beyond the exam lamp is bought once (lobby shop, or right here).
  const owned = (id) => !C.tests[id].perk || ctx.hasPerk(C.tests[id].perk)
  const price = (id) => ctx.perkPrice(C.tests[id].perk)
  const fails = () => (sus ? Object.values(sus.results).filter((r) => r.reading === 'fail').length : 0)
  // Tests still allowed on this suspect (a retry of an UNCLEAR one is free).
  const testsLeft = () => (sus ? Math.max(0, C.maxTests - Object.keys(sus.results).length) : 0)
  const canRun = (id) => {
    if (!sus || state !== 'seated') return false
    const r = sus.results[id]
    if (!r) return testsLeft() > 0
    return r.reading === 'unclear' && (sus.tries[id] ?? 0) <= C.retry
  }

  function repaint() {
    const c = room.evidence.canvas
    if (!sus) paintEvidence(c, null, evBlink)
    else {
      paintEvidence(c, {
        name: sus.data.idName ?? sus.data.name,
        idNo: sus.data.idNo ?? '',
        tests: TESTS.map((tt) => {
          const r = sus.results[tt.id]
          if (!owned(tt.id) && !r) return { label: tt.label, state: 'locked', note: `Not installed ($${price(tt.id)})` }
          return r ? { label: tt.label, state: r.reading, note: r.detail, shaky: r.shaky } : { label: tt.label, state: 'pending', note: testsLeft() ? 'Ready' : 'Test limit reached' }
        }),
        left: `Tests left: ${testsLeft()}`,
        status: state === 'walk' ? 'SUSPECT ON THE WAY' : state === 'out' ? sus.verdict ?? '' : fails() ? 'ABNORMAL READING  ·  DETAIN OR TASE' : 'RUN TESTS, THEN DECIDE',
        statusColor: state === 'out' ? (sus.verdictColor ?? '#ffcf3d') : fails() ? '#ff4d4d' : '#ffcf3d',
      }, evBlink)
    }
    room.evidence.tex.needsUpdate = true
  }

  function setDoorLamp(d, open) {
    setNeonColor(d.lamp, open ? '#3dff6e' : '#ff3a2a')
  }

  // --- Flag: take the passenger from the desk ---
  function flag(node) {
    if (state !== 'idle') return false
    const data = node.data
    sus = { node, data, results: {}, tries: {}, seatedT: 0, nextWait: 38, acted: false }
    node.flagged = true
    node.inQueue = false
    state = 'walk'
    ctx.setFlagLamp(false)
    const odd = !!data.anomaly
    setTimeout(() => {
      if (sus?.node === node && state === 'walk') ctx.say(node, pick(odd ? LINES.calledOdd : LINES.called), 2, odd ? 'talk' : 'hurt')
    }, 900)
    // Out of the queue lane, along the hall, through the suspects' door, to the chair.
    const dz = C.suspectDoorZ
    walkTo(node, [{ x: node.x, z: -9.3 }, { x: 7.2, z: -9.3 }, { x: 7.7, z: dz }, { x: IR.minX + 0.7, z: dz }, { x: C.chair.x - 0.75, z: C.chair.z - 0.45 }, { x: C.chair.x - 0.62, z: C.chair.z }], () => {
      if (sus?.node !== node) return
      sitDown(node, C.chair.x, C.chair.z, 0)
      state = 'seated'
      sfx.chairSit()
      pendKick = 1
      repaint()
      setTimeout(() => {
        if (sus?.node === node && state === 'seated') talk(node, pick(odd ? LINES.seatedOdd : data.smuggler ? LINES.seatedHuman : data.innocent === 'nervous' ? LINES.seatedNervous : LINES.seated), 2.4)
      }, 700)
      if (!inRoom()) hud.toast('The suspect is waiting in the screening room.', '')
    })
    repaint()
    return true
  }

  // --- Tests ---
  function startTest(id) {
    if (!canRun(id)) return
    if (!owned(id)) {
      const r = ctx.buyPerk(C.tests[id].perk)
      if (r === 'ok') {
        sfx.approve()
        hud.toast(`${TEST[id].gear} installed.`, 'good')
        gearLamps()
        repaint()
      } else {
        sfx.error()
        hud.toast(`The ${TEST[id].gear.toLowerCase()} costs $${price(id)}.`, 'bad')
      }
      return
    }
    state = 'anim'
    animKind = id
    animT = TEST[id].lead
    ctx.freeze(true)
    ctx.addStress(SHIFT.stress.testRun)
    hud.setPrompt(null)
    tell(['start', qiOf(), id])
    leadIn(id)
  }
  // The device comes alive on the suspect (for whoever runs the test, and for the others watching).
  function leadIn(id) {
    sus.tries[id] = (sus.tries[id] ?? 0) + 1
    if (id === 'eye') {
      lampWant = 1
      sfx.lampClick()
      if (!sus.data.anomaly) sus.node.life?.react('flinch', 0.9)
    } else if (id === 'print') {
      scanWant = 1
      scanT = 0
      sfx.scanSweep()
    } else if (id === 'lie') {
      polyWant = 1
      sfx.polyStart()
    } else {
      haloWant = 1
      sfx.brainSpin()
    }
  }
  // Status lights on the devices: amber = not installed, green = ready.
  function gearLamps() {
    setNeonColor(room.scanner.led, owned('print') ? '#3dff6e' : '#ffb23d')
    setNeonColor(room.poly.led, owned('lie') ? '#3dff6e' : '#ffb23d')
    brainScreen()
  }
  function brainScreen() {
    const sc = room.halo.screen
    const on = haloWant > 0
    paintBrainIdle(sc.canvas, t, on ? 'SCANNING' : !owned('brain') ? 'NOT INSTALLED' : sus && state === 'seated' ? 'READY' : 'STANDBY', on ? '#3dff8e' : owned('brain') ? '#39e0ff' : '#ffb23d')
    sc.tex.needsUpdate = true
  }
  function openTest() {
    const id = animKind
    state = 'test'
    const cfg = C.tests[id]
    // Fear: less time from "uneasy", shaking hands, and at panic the machine may misread.
    tests.start(id, {
      ...cfg,
      data: sus.data,
      time: cfg.time * (fear.stage >= 1 ? 0.9 : 1),
      tremor: fear.tremor,
      corrupt: fear.stage >= 3 && Math.random() < C.wrongReading,
    })
  }
  function onResult(r) {
    if (!sus) return
    ctx.freeze(false)
    tell(['res', qiOf(), { kind: r.kind, reading: r.reading, detail: r.detail, shaky: r.shaky }])
    applyResult(r, true)
  }
  // `mine` = this player ran the test (the fear cost of an abnormal reading is theirs).
  function applyResult(r, mine) {
    lampWant = 0
    scanWant = 0
    polyWant = 0
    haloWant = 0
    state = 'seated'
    sus.results[r.kind] = r
    const node = sus.node
    const odd = !!sus.data.anomaly
    if (r.reading === 'fail') {
      if (mine) ctx.addStress(SHIFT.stress.testFail)
      alarm = 0.6
      if (odd) {
        // It did not like being read.
        node.jitter = 0.35
        sfx.glitch(0.8)
        ctx.dip(false)
        setTimeout(() => {
          if (sus?.node === node && state === 'seated') talk(node, pick(LINES.failedOdd), 2.2)
        }, 500)
      }
    } else if (r.reading === 'pass' && !odd && Math.random() < 0.7) {
      setTimeout(() => {
        if (sus?.node === node && state === 'seated') talk(node, pick(LINES.passed), 1.8)
      }, 300)
    }
    repaint()
  }

  // --- Decisions ---
  function leave(node, then) {
    standUp(node)
    const dz = C.suspectDoorZ
    walkTo(node, [{ x: C.chair.x - 0.75, z: C.chair.z - 0.4 }, { x: IR.minX + 0.7, z: dz }, { x: 8.0, z: dz }, { x: 7.2, z: -9.3 }], () => {
      node.flagged = false
      then(node)
      if (sus?.node === node) end()
    })
  }
  function end() {
    sus = null
    state = 'idle'
    cuffWant = 0
    lampWant = 0
    scanWant = 0
    polyWant = 0
    haloWant = 0
    ctx.setFlagLamp(true)
    repaint()
  }
  // Correct call backed by two different abnormal readings.
  function perfectRead() {
    if (fails() < 2) return
    ctx.pay(SHIFT.pay.perfectRead, 'Perfect read')
    ctx.addStress(SHIFT.stress.perfectRead)
  }
  function press(id) {
    const b = room.buttons[id]
    b.press = 1
    sfx.bigButton()
  }
  function clear() {
    if (!sus || state !== 'seated') return
    press('clear')
    const { node, data } = sus
    const st = ctx.st()
    state = 'out'
    outT = 0
    sus.verdict = 'CLEARED'
    sus.verdictColor = '#3dff8e'
    sfx.approve()
    if (data.anomaly) {
      // It walks out with your blessing; the X-ray hall is the last chance to catch it.
      st.letThrough++
      talk(node, pick(LINES.clearedOdd), 2.2)
    } else if (data.smuggler) {
      // Nothing paid: they walk on with the bag, and the X-ray belt gets one more look at it.
      talk(node, 'Appreciate it, officer.', 2)
    } else {
      st.checkedIn++
      ctx.pay(SHIFT.pay.checkIn, 'Passenger cleared')
      talk(node, pick(LINES.cleared), 2)
    }
    node.data.proc = { scanned: true, photo: true, pass: true } // escorted: paperwork is waived
    repaint()
    setTimeout(() => {
      if (sus?.node === node) leave(node, (n) => ctx.adopt(n))
    }, 900)
  }
  function detain() {
    if (!sus || state !== 'seated') return
    // Every reading on a wanted man is clean: the notice on the cork board is the evidence.
    if (!fails() && !ctx.evidence?.(sus.data)) {
      sfx.error()
      hud.toast('No evidence. Get an abnormal reading before you detain.', 'bad')
      return
    }
    press('detain')
    const { node, data } = sus
    const st = ctx.st()
    state = 'out'
    outT = 0
    cuffWant = 1
    alarm = 1.4
    sfx.cuffs()
    hud.shake()
    if (data.anomaly) {
      sus.verdict = 'DETAINED  ·  ANOMALY CONTAINED'
      sus.verdictColor = '#ff4d4d'
      st.caught++
      ctx.pay(SHIFT.pay.detain, 'Anomaly detained!')
      ctx.addStress(SHIFT.stress.caught)
      perfectRead()
      ctx.reveal(data, true)
      // It fights the restraints, then comes apart.
      setTimeout(() => {
        if (sus?.node !== node) return
        node.jitter = 1.1
        sfx.glitch(1.3)
        ctx.dip(true)
        ctx.staffAlert?.(node.x, node.z)
      }, 350)
      setTimeout(() => {
        if (sus?.node !== node) return
        const wp = node.g.getWorldPosition(tmp)
        sfx.dissolve()
        startDissolve(node)
        ctx.burst(ctx.emitters.ash, 80, wp.x, wp.y + 0.9, wp.z, 1.4, 1.2)
        ctx.burst(ctx.emitters.embers, 46, wp.x, wp.y + 1.1, wp.z, 1.2, 1.4)
      }, 1500)
      setTimeout(() => {
        if (sus?.node === node) end()
      }, 3300)
    } else if (data.smuggler) {
      // A person, so no ash: the restraints hold, they talk, and a guard takes them out.
      sus.verdict = 'DETAINED  ·  SMUGGLER'
      sus.verdictColor = '#3dff8e'
      st.caught++
      ctx.pay(SHIFT.pay.detain, 'Smuggler detained!')
      ctx.addStress(SHIFT.stress.caught)
      perfectRead()
      ctx.reveal(data, true)
      talk(node, pick(LINES.caught), 2.6, 'hurt')
      setTimeout(() => {
        if (sus?.node !== node) return
        cuffWant = 0
        sfx.cuffs(true)
        leave(node, (n) => ctx.sendAway(n, 0))
      }, 2800)
    } else if (ctx.evidence?.(data)) {
      // The man on the wanted notice. He does not struggle.
      sus.verdict = 'DETAINED  ·  WANTED MAN'
      sus.verdictColor = '#3dff8e'
      st.caught++
      ctx.pay(SHIFT.pay.killerCaught, 'Wanted man detained!')
      ctx.addStress(SHIFT.stress.caught)
      ctx.onWanted?.(node)
      setTimeout(() => {
        if (sus?.node !== node) return
        cuffWant = 0
        sfx.cuffs(true)
        leave(node, (n) => ctx.sendAway(n, 0))
      }, 3600)
    } else {
      sus.verdict = 'DETAINED IN ERROR'
      sus.verdictColor = '#ffcf3d'
      st.mistakes++
      ctx.pay(SHIFT.pay.innocentDetained, 'You detained an innocent passenger')
      ctx.addStress(SHIFT.stress.innocentDetained)
      ctx.reveal(data, false)
      talk(node, pick(LINES.detained), 2.4, 'hurt')
      setTimeout(() => {
        if (sus?.node !== node) return
        cuffWant = 0
        sfx.cuffs(true)
        leave(node, (n) => ctx.sendAway(n, 0))
      }, 2600)
    }
    repaint()
  }
  // The taser hit the suspect (index.js has already played the hit).
  function onTased(node, anomaly) {
    if (!sus || sus.node !== node) return false
    const st = ctx.st()
    if (tests.open) tests.cancel()
    ctx.freeze(false)
    lampWant = 0
    scanWant = 0
    polyWant = 0
    haloWant = 0
    state = 'out'
    outT = 0
    if (anomaly) {
      sus.verdict = 'ANOMALY CONTAINED'
      sus.verdictColor = '#ff4d4d'
      st.caught++
      ctx.pay(SHIFT.pay.catch, 'Anomaly contained!')
      ctx.addStress(SHIFT.stress.caught)
      perfectRead()
      ctx.reveal(sus.data, true)
      setTimeout(() => {
        if (sus?.node === node) end()
      }, 2400)
    } else if (sus.data.smuggler) {
      sus.verdict = 'SMUGGLER STOPPED'
      sus.verdictColor = '#3dff8e'
      st.caught++
      ctx.pay(Math.round(SHIFT.pay.catch / 2), 'Smuggler stopped. The taser was not needed')
      ctx.reveal(sus.data, true)
      setTimeout(() => {
        if (sus?.node === node) leave(node, (n) => ctx.sendAway(n, 0))
      }, 2200)
    } else {
      ctx.reveal(sus.data, false)
      sus.verdict = 'TASED IN ERROR'
      sus.verdictColor = '#ffcf3d'
      st.mistakes++
      ctx.addStress(SHIFT.stress.wrongTase)
      ctx.pay(SHIFT.pay.wrongTase, 'You tased an innocent passenger')
      setTimeout(() => {
        if (sus?.node === node) leave(node, (n) => ctx.sendAway(n, 0))
      }, 2200)
    }
    repaint()
    return true
  }
  // Too long in the chair: people complain, the other kind does not stay.
  function patience(dt) {
    sus.seatedT += dt
    if (sus.data.anomaly) {
      if ((sus.seatedT > C.patience || sus.gone) && !sus.acted) {
        // In a team the host's clock decides; the others are told.
        if (!sus.gone && ctx.hosting && !ctx.hosting()) return
        if (!sus.gone) tell(['gone', qiOf()])
        sus.acted = true
        const { node, data } = sus
        const wp = node.g.getWorldPosition(tmp)
        ctx.dip(true)
        sfx.dissolve()
        ctx.burst(ctx.emitters.ash, 60, wp.x, wp.y + 0.9, wp.z, 1.0, 0.8)
        removePassenger(node)
        ctx.st().letThrough++
        ctx.reveal(data, false)
        ctx.scare(data)
        hud.toast('The chair in the screening room is empty.', 'bad')
        end()
      }
    } else if (sus.seatedT > sus.nextWait) {
      sus.nextWait = sus.seatedT + 32
      talk(sus.node, pick(LINES.wait), 2.2, 'hurt')
      ctx.addStress(SHIFT.stress.suspectWait)
    }
  }

  // --- Doors ---
  function doors(dt) {
    const p = local()
    const D = room.doors
    D.staff.want = doorLock.staff === 'closed' ? 0 : doorLock.staff === 'open' ? 1 : Math.abs(p.z - C.staffDoorZ) < 1.5 && Math.abs(p.x - (R.maxX + 0.15)) < 2.1 ? 1 : 0
    const n = sus?.node
    D.suspect.want = doorLock.suspect === 'closed' ? 0 : doorLock.suspect === 'open' ? 1 : n && n.alive && n.speed > 0.05 && Math.hypot(n.x - (R.maxX + 0.15), n.z - C.suspectDoorZ) < 1.9 ? 1 : 0
    for (const d of [D.staff, D.suspect]) {
      const was = d.open
      d.open += (d.want - d.open) * Math.min(1, dt * 5.5)
      if (Math.abs(d.want - d.open) < 0.002) d.open = d.want
      if (d.want !== d.last) {
        d.last = d.want
        const dx = O.x + R.maxX - player.position.x
        const dzz = O.z + d.z - player.position.z
        const vol = Math.max(0, 1 - Math.hypot(dx, dzz) / 14)
        if (vol > 0.05) sfx.secDoor(!!d.want, vol)
        setDoorLamp(d, !!d.want)
        if (!d.want) pendKick = Math.max(pendKick, 0.5)
      }
      if (was !== d.open) d.g.position.z = d.z - ease(d.open) * d.slide
    }
  }

  function reset() {
    if (tests.open) tests.cancel()
    sus = null
    state = 'idle'
    t = 0
    lampK = lampWant = scanK = scanWant = cuffWant = alarm = 0
    polyK = polyWant = haloK = haloWant = 0
    haloY = room.halo.restY
    for (const d of [room.doors.staff, room.doors.suspect]) {
      d.open = d.want = 0
      d.last = 0
      d.g.position.z = d.z
      setDoorLamp(d, false)
    }
    gearLamps()
    ctx.setFlagLamp(true)
    ctx.lights.exam.intensity = 0
    repaint()
  }

  return {
    get busy() {
      return state !== 'idle'
    },
    get node() {
      return sus?.node ?? null
    },
    get testOpen() {
      return tests.open
    },
    flag,
    onTased,
    reset,
    // 'staff' | 'suspect' door: 'closed', 'open' or null (back to automatic).
    setDoorLock(id, v) {
      doorLock[id] = v
    },
    // Crash out mid-test: the window closes with no reading (fear.js owns the freeze).
    closeTest() {
      if (state !== 'test' && state !== 'anim') return
      tell(['cancel', qiOf()])
      if (tests.open) tests.cancel()
      state = 'seated'
      lampWant = 0
      scanWant = 0
      polyWant = 0
      haloWant = 0
    },
    setVisible(on) {
      motes.setVisible(on)
    },
    // A teammate's action in this room, relayed: ['start', qi, test] | ['res', qi, result] |
    // ['cancel', qi] | ['press', qi, 'scr:clear' | 'scr:detain'] | ['gone', qi]. Returns false
    // when it cannot be applied yet (the suspect is still walking in here): the caller retries.
    remote(d) {
      const [what, qi, arg] = Array.isArray(d) ? d : []
      if (!sus || sus.data.qi !== qi) return true // not this suspect (any more)
      if (state === 'walk') return false
      if (what === 'start') {
        if (state !== 'seated' || !TEST[arg]) return true
        state = 'mate'
        mateT = 70
        animKind = arg
        leadIn(arg)
      } else if (what === 'res') {
        if (state !== 'mate' && state !== 'seated') return true
        if (arg && TEST[arg.kind] && ['pass', 'fail', 'unclear'].includes(arg.reading)) applyResult({ kind: arg.kind, reading: arg.reading, detail: String(arg.detail ?? '').slice(0, 80), shaky: !!arg.shaky }, false)
      } else if (what === 'cancel') {
        if (state === 'mate') {
          state = 'seated'
          lampWant = scanWant = polyWant = haloWant = 0
        }
      } else if (what === 'press') {
        if (state === 'mate') return false
        if (arg === 'scr:clear') clear()
        else if (arg === 'scr:detain') detain()
      } else if (what === 'gone') {
        if (state === 'seated' || state === 'mate') {
          state = 'seated'
          lampWant = scanWant = polyWant = haloWant = 0
          sus.gone = true
          patience(0)
        }
      }
      return true
    },
    // Interact targets while you are in the room with a seated suspect.
    targets() {
      if (state !== 'seated' || !sus) return []
      const H = room.hits
      const out = []
      for (const tt of TESTS) {
        if (!canRun(tt.id)) continue
        const again = !!sus.results[tt.id]
        out.push({ id: `scr:${tt.id}`, mesh: H[tt.id].mesh, anchor: H[tt.id].anchor, prompt: !owned(tt.id) ? `Install ${tt.gear} ($${price(tt.id)})` : again ? `${tt.prompt} (retry)` : tt.prompt })
      }
      out.push({ id: 'scr:clear', mesh: H.clear.mesh, anchor: H.clear.anchor, prompt: 'Clear Suspect' })
      out.push({ id: 'scr:detain', mesh: H.detain.mesh, anchor: H.detain.anchor, prompt: fails() ? 'Detain Suspect' : ctx.evidence?.(sus.data) ? 'Detain (wanted notice)' : 'Detain (no evidence)' })
      return out
    },
    interact(id) {
      if (id === 'scr:eye') startTest('eye')
      else if (id === 'scr:print') startTest('print')
      else if (id === 'scr:lie') startTest('lie')
      else if (id === 'scr:brain') startTest('brain')
      else if (id === 'scr:clear') clear()
      else if (id === 'scr:detain') detain()
    },
    // The objective card + checklist while you stand in the room.
    objective() {
      if (!inRoom()) return null
      if (!sus) return ['Screening room', 'Nobody is here. Flag a passenger with the SCREENING intercom on your desk.', 1, 3, false, 'Empty']
      if (state === 'walk') return ['Screening room', 'The suspect is on the way in. Wait for them to sit down.', 1, 3, false, 'Step 1/3']
      if (state === 'out') return ['Screening room', 'Done. Back to your desk.', 3, 3, false, 'Step 3/3']
      const n = Object.keys(sus.results).length
      if (!n) return ['Test the suspect', `Exam lamp and fingerprint pad on the table, lie detector on the cart, brain scanner on the stand. You get ${C.maxTests} tests.`, 2, 3, false, 'Step 2/3']
      return fails()
        ? ['Decide', 'Abnormal reading. DETAIN or tase them. Two abnormal readings pay a bonus.', 3, 3, true, 'Step 3/3']
        : ['Decide', testsLeft() ? 'Nothing abnormal so far. Run another test, or CLEAR them and get back to the desk.' : 'No tests left and nothing abnormal. CLEAR them, or trust your gut.', 3, 3, false, 'Step 3/3']
    },
    checklist() {
      if (!inRoom() || !sus || state === 'walk') return null
      const out = TESTS.filter((tt) => sus.results[tt.id]).map((tt) => {
        const r = sus.results[tt.id]
        return { label: `${tt.label}: ${r.reading === 'pass' ? 'normal' : r.reading === 'fail' ? 'ABNORMAL' : 'unclear'}${r.shaky ? ' ?' : ''}`, done: r.reading !== 'unclear', warn: r.reading === 'fail' }
      })
      out.push({ label: `Tests left: ${testsLeft()}`, done: false, warn: false })
      return out
    },
    // Crash out: the suspect does not wait for you. Returns the passenger data or null.
    abandon() {
      if (!sus) return null
      const { node, data } = sus
      if (tests.open) tests.cancel()
      node.flagged = false
      if (data.anomaly) removePassenger(node)
      else if (state === 'walk') {
        node.path = []
        node.onArrive = null
        ctx.sendAway(node, 300)
      } else leave(node, (n) => ctx.sendAway(n, 0))
      const keep = !data.anomaly && state !== 'walk'
      if (!keep) end()
      else {
        state = 'out'
        cuffWant = 0
      }
      return data
    },
    update(dt, k) {
      t += dt
      doors(dt)
      tests.update(dt)
      if (state === 'seated') patience(dt)
      if (state === 'mate') {
        // A teammate is on the machine; if they never report back, the room frees itself.
        mateT -= dt
        if (mateT <= 0) {
          state = 'seated'
          lampWant = scanWant = polyWant = haloWant = 0
        }
      }
      if (state === 'anim') {
        animT -= dt
        if (animT <= 0) openTest()
      }

      // Exam lamp: swings from its parked pose to the suspect's face and lights up.
      lampK += (lampWant - lampK) * Math.min(1, dt * 4.5)
      const L = room.lamp
      const e = ease(lampK)
      L.base.rotation.y = lerp(2.5, -2.55, e)
      L.arm.rotation.x = lerp(-0.25, 0.22, e)
      L.elbow.rotation.x = lerp(1.7, 0.9, e)
      L.head.rotation.x = lerp(0.6, -1.36, e)
      const on = lampK > 0.6 ? 1 : 0
      L.lens.color.copy(L.lens.userData.base).multiplyScalar(on ? 3 : 0.15)
      L.beam.opacity = on * 0.16 * k
      ctx.lights.exam.intensity = on * 1.6 * k

      // Fingerprint pad: the suspect's right hand comes forward, the bar sweeps, motes rise.
      scanK += (scanWant - scanK) * Math.min(1, dt * 5)
      const S = room.scanner
      const scanning = scanWant > 0 && (state === 'anim' || state === 'mate')
      S.pad.material.emissiveIntensity = scanK * (0.35 + Math.sin(t * 20) * 0.1)
      S.bar.visible = scanning
      if (scanning) {
        scanT += dt
        S.bar.position.z = -0.03 + Math.sin(scanT * 6) * 0.065
        if (Math.random() < dt * 40) {
          const pa = room.padAt
          ctx.emitters.scanMotes.burst(1, (p) => {
            p.x = O.x + pa.x + (Math.random() - 0.5) * 0.22
            p.y = pa.y
            p.z = O.z + pa.z + (Math.random() - 0.5) * 0.12
            p.vx = (Math.random() - 0.5) * 0.1
            p.vy = 0.25 + Math.random() * 0.3
            p.vz = (Math.random() - 0.5) * 0.1
          })
        }
      }
      const n = sus?.node
      if (n && n.sit && scanK > 0.01) {
        const arm = n.fig.nodes?.ArmR1
        if (arm) {
          arm.rotation.x = lerp(-0.75, -1.32, ease(scanK))
          arm.rotation.z = lerp(0, 0.2, ease(scanK))
        }
      }

      // Lie detector: paper runs, the three pens write, the dial swings, the clip lights up.
      polyK += (polyWant - polyK) * Math.min(1, dt * 5)
      const PG = room.poly
      if (polyK > 0.01) {
        PG.chart.offset.x -= dt * 0.45 * polyK
        const odd = !!sus?.data.anomaly
        PG.pens.forEach((pen, i) => {
          const w = i === 0 ? Math.sin(t * 2.1) * 0.12 : i === 1 ? (odd ? 0 : Math.max(0, Math.sin(t * 7.5)) ** 6 * 0.3) : Math.sin(t * 1.3) * 0.05 + Math.sin(t * 9) * 0.02
          pen.rotation.y = w * polyK
        })
        PG.needle.rotation.y = Math.sin(t * 3.1) * 0.6 * polyK
      }
      PG.clip.color.copy(PG.clip.userData.base).multiplyScalar(polyK > 0.5 ? (Math.sin(t * 9) > 0 ? 2.6 : 1) : 0.25)

      // Brain scanner: the halo comes down over the head, spins up and glows.
      haloK += (haloWant - haloK) * Math.min(1, dt * 2.6)
      const HL = room.halo
      let wantY = HL.restY
      const hn = sus?.node
      if (haloWant && hn?.fig.userData.head) wantY = Math.min(HL.restY, hn.fig.userData.head.getWorldPosition(tmp).y - O.y + 0.51)
      haloY += (wantY - haloY) * Math.min(1, dt * 3.2)
      HL.g.position.y = haloY
      HL.ring.rotation.y += dt * (0.25 + haloK * 9)
      HL.glow.color.copy(HL.glow.userData.base).multiplyScalar(0.3 + haloK * (2.6 + Math.sin(t * 16) * 0.5))
      HL.beam.opacity = haloK * 0.11 * k
      if (haloK > 0.4 && Math.random() < dt * 30) {
        const a = Math.random() * Math.PI * 2
        ctx.emitters.scanMotes.burst(1, (p) => {
          p.x = O.x + HL.g.position.x + Math.cos(a) * 0.32
          p.y = haloY - 0.3
          p.z = O.z + HL.g.position.z + Math.sin(a) * 0.32
          p.vx = -Math.sin(a) * 0.5
          p.vy = -0.25 - Math.random() * 0.3
          p.vz = Math.cos(a) * 0.5
        })
      }
      screenAcc += dt
      if (screenAcc > (haloK > 0.05 ? 0.1 : 1.2)) {
        screenAcc = 0
        brainScreen()
      }

      // Restraints snap over the wrists.
      for (const c of room.cuffs) {
        c.k += (cuffWant - c.k) * Math.min(1, dt * (cuffWant ? 22 : 6))
        c.hinge.rotation.z = c.sx * lerp(1.9, 0, c.k)
      }
      // Buttons: dip when pressed; DETAIN glows once there is evidence.
      for (const id in room.buttons) {
        const b = room.buttons[id]
        b.press = Math.max(0, b.press - dt * 3.5)
        b.cap.position.y = b.y - Math.sin(b.press * Math.PI) * 0.012
        const live = state === 'seated' && (id === 'clear' || fails() > 0)
        b.mat.emissiveIntensity = (live ? 0.7 + Math.sin(t * 4 + (id === 'clear' ? 0 : 1.5)) * 0.25 : 0.1) + b.press * 2
      }
      // Recorder, camera and screen lights; the tape turns while someone is in the chair.
      const rec = !!sus
      const blink = Math.sin(t * 4.2) > 0
      room.rec.led.color.copy(room.rec.led.userData.base).multiplyScalar(rec && blink ? 2.6 : 0.2)
      room.cam.led.color.copy(room.cam.led.userData.base).multiplyScalar(Math.sin(t * 2.1) > 0.3 ? 2.6 : 0.25)
      if (rec) for (const r of room.rec.reels) r.rotation.y += dt * 2.2
      evAcc += dt
      if (sus && evAcc > 0.6) {
        evAcc = 0
        evBlink = !evBlink
        repaint()
      }
      // Pendant lamp: a slow sway, kicked by doors and chairs; red wash after a decision.
      pendKick = Math.max(0, pendKick - dt * 0.6)
      const P = room.pend
      P.g.rotation.z = Math.sin(t * 1.1) * (0.012 + pendKick * 0.05)
      P.g.rotation.x = Math.cos(t * 0.8) * (0.008 + pendKick * 0.03)
      alarm = Math.max(0, alarm - dt)
      const red = alarm > 0 ? 0.5 + Math.sin(t * 22) * 0.5 : 0
      P.bulb.color.copy(P.bulb.userData.base).multiplyScalar((P.bulb.userData.k ?? 3) * k)
      if (red) P.bulb.color.lerp(tmpRed, red * 0.8)
      P.cone.opacity = 0.02 * k
      P.pool.opacity = 0.16 * k
      ctx.lights.lampColor(red)
      if (state === 'out') outT += dt
    },
    debug: () => ({ state, results: sus?.results, anomaly: sus ? !!sus.data.anomaly : null, cls: sus?.data.cls ?? null, name: sus ? (classOf(sus.data)?.name ?? 'Passenger') : null, tests: sus?.data.tests, seatedT: sus?.seatedT }),
  }
}

