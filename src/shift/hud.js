// The counter-room HUD: shift banner, objective card (supervisor portrait,
// title, instructions, step counter), the player card (rank, cash, stress
// meter), the passenger dialogue box with a typewriter voice, the hotbar,
// the screen-anchored interact prompt, toasts, stress vignette and flashes,
// the View Screen window (ID card vs terminal record vs camera photo) and the
// end-of-shift summary. Pointer events everywhere; every action has a tap path.
import './shift.css'
import './desk.css'
import { SHIFT } from '../config.js'
import * as S from '../game/state.js'
import { sfx } from '../audio.js'
import * as bloxity from '../bloxity.js'

const PLANE = '<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>'
const ICONS = {
  taser: '<svg viewBox="0 0 48 48"><path d="M6 16h26l6 4v6l-6 4H22l-4 12h-8l3-12H6z" fill="#ffd21f" stroke="#111" stroke-width="2.5" stroke-linejoin="round"/><path d="M38 20h5M38 26h5" stroke="#9fe8ff" stroke-width="2.5"/><rect x="9" y="19" width="16" height="5" fill="#111"/></svg>',
  ext: '<svg viewBox="0 0 48 48"><rect x="16" y="16" width="16" height="27" rx="5" fill="#d3222a" stroke="#111" stroke-width="2.5"/><rect x="20" y="9" width="8" height="8" rx="1.5" fill="#c9ced8" stroke="#111" stroke-width="2"/><path d="M16 12h14M14 14c-5 2-6 8-6 12" stroke="#111" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="18" y="24" width="12" height="7" fill="#f4f1e6"/></svg>',
  crucifix: '<svg viewBox="0 0 48 48"><path d="M20 5h8v11h11v8H28v19h-8V24H9v-8h11z" fill="#8a5a2e" stroke="#111" stroke-width="2.5" stroke-linejoin="round"/><circle cx="24" cy="20" r="4" fill="#ffd98a" stroke="#111" stroke-width="2"/></svg>',
  soda: '<svg viewBox="0 0 48 48"><rect x="14" y="8" width="20" height="34" rx="4" fill="#e3232f" stroke="#111" stroke-width="2.5"/><rect x="16" y="5" width="16" height="4" rx="2" fill="#c9ced8" stroke="#111" stroke-width="2"/><path d="M14 22c6-4 14 4 20 0" stroke="#fff" stroke-width="3" fill="none"/><text x="24" y="34" font-size="8" text-anchor="middle" fill="#fff" font-family="Fredoka" font-weight="700">FIZZ</text></svg>',
}

function el(tag, cls, html = '') {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.innerHTML = html
  return e
}
const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`

export function rankFor(best) {
  let r = SHIFT.ranks[0].name
  for (const k of SHIFT.ranks) if (best >= k.at) r = k.name
  return r
}

export function createShiftHud({ thumbs, onInteract, onSlot, onUse, onCloseView, onLeave, onReply }) {
  const root = el('div', 'sh')
  document.body.appendChild(root)
  // Keep clear of Boxity's toolbar + chat (top-left): the centred banner drops
  // below the toolbar on narrow screens, the touch objective card below the chat.
  bloxity.onReservedAreas((areas) => {
    const w = window.innerWidth
    let toolbarSafe = 0
    let leftSafe = 0
    for (const a of areas) {
      if (a.id === 'toolbar' && a.left < w / 2 + 160 && a.left + a.width > w / 2 - 160) toolbarSafe = Math.max(toolbarSafe, a.top + a.height)
      if (a.left < 120) leftSafe = Math.max(leftSafe, a.top + a.height)
    }
    root.style.setProperty('--toolbar-safe', `${toolbarSafe}px`)
    root.style.setProperty('--top-left-safe', `${leftSafe}px`)
  })

  const vignette = el('div', 'sh-vignette')
  const black = el('div', 'sh-black')
  const flash = el('div', 'sh-flash')
  const dot = el('div', 'sh-dot')
  // Fear (driven by fear.js through setFear): a pulse at the edge of sight on every
  // heartbeat, a tunnel when something holds your eyes, eyelids and the crash-out title.
  const veins = el('div', 'sh-veins')
  const tunnel = el('div', 'sh-tunnel')
  const lidTop = el('div', 'sh-lid top')
  const lidBot = el('div', 'sh-lid bot')
  const crash = el('div', 'sh-crash', '<h1></h1><p></p>')
  root.append(vignette, veins, tunnel, black, dot)

  // Banner.
  const banner = el('div', 'sh-banner', 'Shift 1')
  root.appendChild(banner)

  // Objective card.
  const obj = el('div', 'sh-obj', `
    <div class="sh-obj-head">${PLANE}<span>NEXT OBJECTIVE</span></div>
    <div class="sh-obj-body">
      <div class="sh-obj-pic">${thumbs?.marshal ? `<img src="${thumbs.marshal}" alt="">` : ''}</div>
      <div class="sh-obj-text"><h3></h3><p></p><div class="sh-step">Step 1/6</div></div>
    </div>`)
  root.appendChild(obj)
  // The flight manifest, inside the objective card during an emergency landing.
  const man = el('div', 'sh-man', '<b></b><p></p><div class="sh-man-seats"></div><em></em>')
  obj.appendChild(man)
  const manHead = man.querySelector('b')
  const manInfo = man.querySelector('p')
  const manSeats = man.querySelector('.sh-man-seats')
  const manAlert = man.querySelector('em')
  let manKey = ''
  const smokeEl = el('div', 'sh-smoke')
  root.prepend(smokeEl)
  const objTitle = obj.querySelector('h3')
  const objText = obj.querySelector('p')
  const objStep = obj.querySelector('.sh-step')
  // Any-order checklist under the objective text (check-in desk tasks).
  const chk = el('div', 'sh-chk')
  obj.appendChild(chk)
  let chkKey = ''
  const fine = el('div', 'sh-fine')
  root.appendChild(fine)
  let fineTimer = 0
  // Lockdown banner (title, clock, how many are loose, what to do) and the view from inside a locker.
  const ld = el('div', 'sh-ld', '<b></b><em></em><i></i><p></p>')
  root.appendChild(ld)
  const ldTitle = ld.querySelector('b')
  const ldTime = ld.querySelector('em')
  const ldCount = ld.querySelector('i')
  const ldText = ld.querySelector('p')
  const hideEl = el('div', 'sh-hide', '<div class="sh-slats"></div><button type="button">LEAVE THE LOCKER</button>')
  root.appendChild(hideEl)
  hideEl.querySelector('button').addEventListener('click', (e) => {
    e.stopPropagation()
    onInteract()
  })
  // The case card: what that passenger really was, shown once it is settled.
  const caseEl = el('div', 'sh-case')
  root.appendChild(caseEl)
  let caseTimer = 0

  // Player card.
  const card = el('div', 'sh-card', `
    <div class="sh-card-pic"></div>
    <div class="sh-card-rank">Trainee</div>
    <div class="sh-card-cash">$0</div>
    <div class="sh-meter"><i></i><b>0%</b></div>
    <div class="sh-card-label">FEAR <em class="sh-stage">CALM</em></div>`)
  root.appendChild(card)
  const cardPic = card.querySelector('.sh-card-pic')
  const cardRank = card.querySelector('.sh-card-rank')
  const cardCash = card.querySelector('.sh-card-cash')
  const meter = card.querySelector('.sh-meter')
  const meterFill = meter.querySelector('i')
  const meterText = meter.querySelector('b')
  const stageEl = card.querySelector('.sh-stage')
  let fearStage = 0
  let veinsShown = 0
  let tunnelShown = 0
  let lidsShown = 0

  // Dialogue box.
  const talk = el('div', 'sh-talk', `<div class="sh-talk-tag">${PLANE}<span>Passenger</span></div><div class="sh-talk-box"><span></span></div>`)
  root.appendChild(talk)
  const talkName = talk.querySelector('.sh-talk-tag span')
  const talkText = talk.querySelector('.sh-talk-box span')

  // Hotbar.
  const bar = el('div', 'sh-bar')
  root.appendChild(bar)
  const slots = ['taser', 'soda', 'crucifix', 'ext'].map((id, i) => {
    const b = el('button', 'sh-slot empty', `<span>${i + 1}</span>${ICONS[id]}<i class="cd"></i>`)
    b.type = 'button'
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      onSlot(id)
    })
    bar.appendChild(b)
    return { id, b, cd: b.querySelector('.cd') }
  })

  // Prompt (anchored to the target on screen; tap = interact).
  const prompt = el('button', 'sh-prompt', '<kbd><b>E</b></kbd><span></span>')
  prompt.type = 'button'
  prompt.addEventListener('click', (e) => {
    e.stopPropagation()
    onInteract()
  })
  root.appendChild(prompt)
  const promptText = prompt.querySelector('span')

  const toasts = el('div', 'sh-toasts')
  root.appendChild(toasts)
  const crewEl = el('div', 'sh-crew')
  root.appendChild(crewEl)
  const modsEl = el('div', 'sh-mods')
  root.appendChild(modsEl)
  // Three things you can say back (keys 1-3, or tap), and a paper note held up to read.
  const replyEl = el('div', 'sh-replies', '<b></b><div></div>')
  root.appendChild(replyEl)
  const replyHead = replyEl.querySelector('b')
  const replyList = replyEl.querySelector('div')
  const noteEl = el('div', 'sh-note', '<h4></h4><div class="sh-note-body"></div><i></i><button type="button">PUT IT DOWN</button>')
  root.appendChild(noteEl)
  const noteHead = noteEl.querySelector('h4')
  const noteBody = noteEl.querySelector('.sh-note-body')
  const noteSign = noteEl.querySelector('i')
  let noteTimer = 0
  const closeNote = () => {
    clearTimeout(noteTimer)
    noteEl.classList.remove('on')
  }
  noteEl.querySelector('button').addEventListener('click', (e) => {
    e.stopPropagation()
    closeNote()
  })
  // Frost at the edge of the screen (something cold is near) and a hold-progress bar.
  const chillEl = el('div', 'sh-chill')
  root.prepend(chillEl)
  const holdEl = el('div', 'sh-hold', '<span></span><div><i></i></div>')
  root.appendChild(holdEl)
  const holdText = holdEl.querySelector('span')
  const holdFill = holdEl.querySelector('i')

  const use = el('button', 'sh-use', 'USE')
  use.type = 'button'
  use.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    e.preventDefault()
    onUse()
  })
  root.appendChild(use)

  // Eyelids and the crash-out title sit over the whole HUD, under the windows.
  root.append(lidTop, lidBot, crash)

  // Windows.
  const veil = el('div', 'sh-veil')
  root.appendChild(veil)
  root.appendChild(flash)
  veil.addEventListener('click', (e) => {
    if (e.target === veil && veil.dataset.kind === 'view') closeView()
  })

  // --- Typewriter ---
  let typing = null // { text, i, acc, voice, rough }
  let talkHide = 0
  function say(name, text, { voice = 1, rough = false, hold = 3.2 } = {}) {
    talkName.textContent = name
    talkText.textContent = ''
    talk.classList.add('on')
    talk.classList.toggle('glitch', rough)
    typing = { text, i: 0, acc: 0, voice, rough }
    talkHide = hold + text.length * 0.035
  }

  let curStep = 0
  let lastCash = -1
  let stressShown = 0
  let viewOpen = false

  function closeView() {
    if (!viewOpen) return
    viewOpen = false
    veil.classList.remove('on')
    veil.innerHTML = ''
    sfx.close()
    onCloseView?.()
  }

  return {
    root,
    show(on) {
      root.classList.toggle('on', on)
      if (!on) {
        veil.classList.remove('on')
        viewOpen = false
        talk.classList.remove('on')
        prompt.classList.remove('on')
      }
    },
    setBanner(text, sub = '') {
      banner.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`
    },
    // The crew chip under the banner: { kind: 'warn' | 'good', text } (crew.js). Solo and
    // short-staffed crews are amber, a full crew green.
    setCrew(c) {
      crewEl.className = `sh-crew ${c ? `on ${c.kind}` : ''}`
      crewEl.textContent = c ? `${c.kind === 'warn' ? '⚠ ' : ''}${c.text}` : ''
    },
    // Tonight's modifiers as chips under the banner: [{ name, tip, color }] (empty = none).
    setMods(list) {
      modsEl.innerHTML = ''
      modsEl.classList.toggle('on', list.length > 0)
      for (const m of list) {
        const c = el('span', '', '')
        c.textContent = m.name
        c.title = m.tip ?? ''
        if (m.color) c.style.setProperty('--c', m.color)
        modsEl.appendChild(c)
      }
    },
    setPlayer({ thumb, rank }) {
      cardPic.innerHTML = thumb ? `<img src="${thumb}" alt="">` : ''
      cardRank.textContent = rank
    },
    setObjective(title, text, step, total = 6, warn = false, label = '') {
      const changed = objTitle.textContent !== title || objText.textContent !== text
      objTitle.textContent = title
      objText.textContent = text
      objText.classList.toggle('warn', warn)
      objStep.textContent = label || `Step ${step}/${total}`
      if (changed) {
        obj.classList.remove('pop')
        void obj.offsetWidth
        obj.classList.add('pop')
        if (step !== curStep) sfx.notify()
      }
      curStep = step
    },
    // items: [{ label, done, warn }] or null to hide. Chips pop when they flip to done.
    setChecklist(items) {
      const key = items ? items.map((i) => `${i.label}${i.done ? 1 : 0}${i.warn ? 'w' : ''}`).join('|') : ''
      if (key === chkKey) return
      const prev = chkKey
      chkKey = key
      chk.classList.toggle('on', !!items)
      if (!items) return
      chk.innerHTML = items.map((i) => `<span class="${i.done ? 'done' : ''} ${i.warn ? 'warn' : ''}"><i>${i.done ? '&#10003;' : '&#9675;'}</i>${i.label}</span>`).join('')
      if (prev) {
        const was = prev.split('|')
        items.forEach((i, n) => {
          if (i.done && was[n] && /0$/.test(was[n].replace('w', '')) && chk.children[n]) {
            chk.children[n].classList.add('pop')
            sfx.notify()
          }
        })
      }
    },
    // The guard's ticket: a stamped fine card with an itemised list. lines: [[reason, amount]]
    fineCard({ title, lines, total }) {
      fine.innerHTML = `<div class="sh-fine-in"><div class="sh-fine-head"><b>${title}</b><em>OFFICIAL NOTICE</em></div><ul>${lines.map(([k, v]) => `<li><span>${k}</span><b>-$${v}</b></li>`).join('')}</ul><div class="sh-fine-total"><span>DEDUCTED FROM YOUR PAY</span><b>-$${total}</b></div><div class="sh-stamp">FINED</div></div>`
      fine.classList.remove('on')
      void fine.offsetWidth
      fine.classList.add('on')
      clearTimeout(fineTimer)
      fineTimer = setTimeout(() => fine.classList.remove('on'), 4600)
    },
    // { title, text, fails, kind: 'anomaly'|'human'|'innocent', good }
    caseCard({ title, text, fails, kind, good }) {
      const tag = kind === 'innocent' ? 'INNOCENT' : kind === 'human' ? 'CASE CLOSED' : 'ANOMALY'
      caseEl.className = `sh-case ${good ? 'good' : 'bad'} ${kind}`
      caseEl.innerHTML = `<div class="sh-case-in"><em>${good ? tag : kind === 'innocent' ? 'YOUR MISTAKE' : 'IT GOT PAST YOU'}</em><b>${title}</b><p>${text}</p><small>Shows on: ${fails}</small></div>`
      void caseEl.offsetWidth
      caseEl.classList.add('on')
      clearTimeout(caseTimer)
      caseTimer = setTimeout(() => caseEl.classList.remove('on'), 6200)
    },
    say,
    hideTalk() {
      talk.classList.remove('on')
      typing = null
    },
    setPrompt(text, x, y) {
      if (!text) {
        prompt.classList.remove('on')
        dot.classList.remove('hot')
        return
      }
      promptText.textContent = text
      prompt.style.left = `${x}px`
      prompt.style.top = `${y}px`
      prompt.classList.add('on')
      dot.classList.add('hot')
    },
    setSlots({ taser, soda, crucifix = false, ext = false, equipped, taserCharge, crossCharge = 1 }) {
      for (const s of slots) {
        const have = s.id === 'taser' ? taser : s.id === 'soda' ? soda : s.id === 'ext' ? ext : crucifix
        if (s.id === 'ext') s.b.style.display = ext ? '' : 'none' // only there once you have taken it
        s.b.classList.toggle('empty', !have)
        s.b.classList.toggle('on', equipped === s.id)
        const charge = s.id === 'taser' ? taserCharge : s.id === 'crucifix' ? crossCharge : 1
        s.cd.style.height = have ? `${Math.round((1 - charge) * 100)}%` : '0'
      }
      use.classList.toggle('on', !!equipped)
      use.textContent = equipped === 'taser' ? 'TASE' : equipped === 'soda' ? 'DRINK' : equipped === 'crucifix' ? 'BANISH' : equipped === 'ext' ? 'SPRAY' : 'USE'
      use.classList.toggle('small', equipped === 'crucifix')
    },
    // { title, options: [text, text, text] } or null. The pick comes back through onReply(index).
    replies(r) {
      replyEl.classList.toggle('on', !!r)
      if (!r) return
      replyHead.textContent = r.title
      replyList.innerHTML = ''
      r.options.forEach((text, i) => {
        const b = el('button', '', `<kbd>${i + 1}</kbd><span></span>`)
        b.type = 'button'
        b.querySelector('span').textContent = text
        b.addEventListener('click', (e) => {
          e.stopPropagation()
          onReply?.(i)
        })
        replyList.appendChild(b)
      })
    },
    // A sheet of paper: { head, lines: [..], sign, kind: 'note' | 'poster' | 'letter', hold (s) } or null.
    note(n) {
      if (!n) return closeNote()
      noteEl.className = `sh-note on ${n.kind ?? 'note'}`
      noteHead.textContent = n.head ?? ''
      noteBody.innerHTML = ''
      for (const line of n.lines) noteBody.appendChild(el('p', '', '')).textContent = line
      noteSign.textContent = n.sign ?? ''
      clearTimeout(noteTimer)
      noteTimer = setTimeout(closeNote, (n.hold ?? 14) * 1000)
    },
    get noteOpen() {
      return noteEl.classList.contains('on')
    },
    // The manifest block on the objective card: null hides it.
    // { head, info, seats: [{ s, bad }], alert }
    manifest(m) {
      const key = m ? `${m.head}|${m.info}|${m.rule ?? ''}|${m.seats.map((x) => x.s + (x.bad ? '!' : '')).join(',')}|${m.alert ?? ''}` : ''
      if (key === manKey) return
      manKey = key
      man.classList.toggle('on', !!m)
      if (!m) return
      manHead.textContent = m.head
      manInfo.innerHTML = `${m.info}<small> ${m.rule ?? ''}</small>` // the rule drops away on small screens
      manSeats.innerHTML = m.seats.map((x) => `<i class="${x.bad ? 'bad' : ''}">${x.s}</i>`).join('')
      manAlert.textContent = m.alert ?? ''
      manAlert.style.display = m.alert ? '' : 'none'
    },
    // 0..1: smoke hanging in the air.
    smoke(k) {
      smokeEl.style.opacity = String(k)
    },
    // 0..1: frost creeping in from the edges.
    chill(k) {
      chillEl.style.opacity = String(k)
    },
    // A labelled progress bar in the middle of the screen (label = null hides it).
    hold(label, k = 0) {
      holdEl.classList.toggle('on', !!label)
      if (!label) return
      holdText.textContent = label
      holdFill.style.width = `${Math.round(Math.max(0, Math.min(1, k)) * 100)}%`
    },
    toast(text, kind = '') {
      const t = el('div', `sh-toast ${kind}`, text)
      toasts.appendChild(t)
      while (toasts.children.length > 3) toasts.firstChild.remove()
      setTimeout(() => t.remove(), 3000)
    },
    flash(kind = 'white') {
      flash.className = 'sh-flash'
      void flash.offsetWidth
      flash.className = `sh-flash ${kind}`
    },
    shake() {
      root.classList.remove('shake')
      void root.offsetWidth
      root.classList.add('shake')
    },
    blackout(on) {
      black.classList.toggle('on', on)
    },
    // Every frame: stage 0..3 and its name, beat 0..1 (the heart), gaze 0..1 (an anomaly
    // holding your eyes), lids 0..1 (1 = shut), panic 0..1.
    setFear({ stage, name, beat, gaze, lids, panic }) {
      if (stage !== fearStage) {
        fearStage = stage
        root.dataset.fear = String(stage)
        stageEl.textContent = name
      }
      const v = stage ? Math.min(1, beat * (0.12 + stage * 0.14) + panic * 0.2) : 0
      if (Math.abs(v - veinsShown) > 0.01) {
        veinsShown = v
        veins.style.opacity = v.toFixed(2)
      }
      if (Math.abs(gaze - tunnelShown) > 0.01) {
        tunnelShown = gaze
        tunnel.style.opacity = (gaze * 0.9).toFixed(2)
      }
      if (Math.abs(lids - lidsShown) > 0.002 || (lids === 0 && lidsShown !== 0)) {
        lidsShown = lids
        const h = `${(lids * 52).toFixed(1)}%`
        lidTop.style.height = h
        lidBot.style.height = h
        lidTop.classList.toggle('on', lids > 0)
        lidBot.classList.toggle('on', lids > 0)
        lidTop.classList.toggle('shut', lids > 0.97)
        lidBot.classList.toggle('shut', lids > 0.97)
      }
    },
    // { on, title, text, time (s, 0 = no clock), count, clear }
    lockdown({ on, title = '', text = '', time = 0, count = '', clear = false }) {
      ld.classList.toggle('on', !!on)
      root.classList.toggle('locked', !!on && !clear)
      if (!on) return
      ld.classList.toggle('clear', clear)
      ldTitle.textContent = title
      ldTime.textContent = time > 0 ? `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}` : ''
      ldCount.textContent = count
      ldText.textContent = text
    },
    // Inside the locker: the room through the vent slats, and a way back out.
    hide(on) {
      hideEl.classList.toggle('on', on)
      root.classList.toggle('hiding', on)
    },
    // Standing with Mo: the meter shows it is coming down.
    setCalm(on) {
      card.classList.toggle('calm', on)
    },
    // The stage chip on the player card pops when the stage changes.
    fearPop(stage, name, up) {
      stageEl.textContent = name
      card.classList.remove('fear-up', 'fear-down')
      void card.offsetWidth
      card.classList.add(up ? 'fear-up' : 'fear-down')
    },
    crashText(on, title = '', sub = '') {
      if (on) {
        crash.querySelector('h1').textContent = title
        crash.querySelector('p').textContent = sub
      }
      crash.classList.toggle('on', on)
    },
    isViewOpen: () => viewOpen || veil.classList.contains('on'),
    // ID card on the left, the terminal record + camera feed/photo on the right.
    openView({ p, idImg, liveImg, photoImg, scanned }) {
      viewOpen = true
      veil.dataset.kind = 'view'
      veil.innerHTML = ''
      const win = el('div', 'sh-win', `
        <h2>CHECK-IN TERMINAL <small>Window ${p.window}</small></h2>
        <button class="sh-x" type="button" aria-label="Close">X</button>
        <div class="sh-view">
          <div class="sh-pane"><h4>PASSENGER ID</h4><img alt="ID card"></div>
          <div class="sh-pane"><h4>BOOKING RECORD</h4>
            <dl class="sh-rows">
              <dt>Name</dt><dd>${scanned ? p.bookingName : '—'}</dd>
              <dt>Flight</dt><dd>${scanned ? `${p.flight} → ${p.dest}` : '—'}</dd>
              <dt>Seat / Gate</dt><dd>${scanned ? `${p.seat} / ${p.gate}` : '—'}</dd>
              <dt>Notes</dt><dd>${scanned ? p.note || 'None' : '—'}</dd>
            </dl>
            <div class="sh-photos">
              <figure><div class="ph live">${liveImg ? '<img alt="">' : 'NO SIGNAL'}</div><figcaption>LIVE CAMERA</figcaption></figure>
              <figure><div class="ph shot">${photoImg ? '<img alt="">' : 'PHOTO PENDING'}</div><figcaption>CHECK-IN PHOTO</figcaption></figure>
            </div>
          </div>
        </div>
        <p class="sh-tip">Compare the ID with the booking, the live camera and the photo. Anything wrong? Tase them or hit LOCKDOWN.</p>`)
      win.querySelector('.sh-view img').src = idImg
      if (liveImg) win.querySelector('.ph.live img').src = liveImg
      if (photoImg) win.querySelector('.ph.shot img').src = photoImg
      win.querySelector('.sh-x').addEventListener('click', (e) => {
        e.stopPropagation()
        closeView()
      })
      veil.appendChild(win)
      veil.classList.add('on')
      if (document.pointerLockElement) document.exitPointerLock?.()
      sfx.open()
    },
    closeView,
    // End of shift (completed or crashed out).
    // `gate` (Boxity's death screen, crash-outs only): the button counts down and only leaves once gate.respawn() allows it.
    openSummary({ title, sub, bad, rows, button, gate, alt }) {
      veil.dataset.kind = 'sum'
      veil.innerHTML = ''
      const win = el('div', 'sh-win sh-sum', `<h1 class="${bad ? 'bad' : ''}">${title}</h1><p class="sub">${sub}</p><ul>${rows.map(([k, v, cls]) => `<li><span>${k}</span><b class="${cls ?? ''}">${v}</b></li>`).join('')}</ul><button class="sh-btn green" type="button">${button}</button>`)
      const leaveBtn = win.querySelector('button')
      let offCount = () => {}
      if (gate) {
        leaveBtn.disabled = true
        offCount = gate.onCountdown((n) => {
          leaveBtn.disabled = n > 0
          leaveBtn.textContent = n > 0 ? String(n) : button
        })
      } else bloxity.adScreen('results') // Boxity banners around the end-of-shift screen
      leaveBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        if (gate && !gate.respawn()) return // the countdown is still running
        offCount?.()
        sfx.click()
        veil.classList.remove('on')
        onLeave?.()
      })
      // alt = { label, onClick }: a second way out (Endless: on to the next shift).
      if (alt) {
        const b = el('button', 'sh-btn', alt.label)
        b.type = 'button'
        b.addEventListener('click', (e) => {
          e.stopPropagation()
          offCount?.()
          sfx.click()
          veil.classList.remove('on')
          alt.onClick()
        })
        const row = el('div', 'sh-sum-btns')
        leaveBtn.replaceWith(row)
        row.append(b, leaveBtn)
        leaveBtn.classList.remove('green')
        b.classList.add('green')
      }
      veil.appendChild(win)
      veil.classList.add('on')
      if (document.pointerLockElement) document.exitPointerLock?.()
    },
    update(dt, { stress }) {
      // Typewriter: ~32 chars/s, a voice blip every other letter.
      if (typing) {
        typing.acc += dt * 32
        while (typing.acc >= 1 && typing.i < typing.text.length) {
          typing.acc -= 1
          typing.i++
          const ch = typing.text[typing.i - 1]
          if (typing.i % 2 === 0 && /[a-z0-9]/i.test(ch)) sfx.blip(typing.voice, typing.rough)
        }
        talkText.textContent = typing.text.slice(0, typing.i)
        if (typing.i >= typing.text.length) typing = null
      } else if (talkHide > 0) {
        talkHide -= dt
        if (talkHide <= 0) talk.classList.remove('on')
      }
      if (S.state.cash !== lastCash) {
        if (lastCash >= 0) {
          cardCash.classList.remove('bump')
          void cardCash.offsetWidth
          cardCash.classList.add('bump')
        }
        lastCash = S.state.cash
        cardCash.textContent = money(lastCash)
      }
      stressShown += (stress - stressShown) * Math.min(1, dt * 6)
      const pct = Math.round(stressShown)
      meterFill.style.width = `${Math.min(93, (pct / 100) * 93)}%`
      meterFill.style.setProperty('--fill-w', `${(100 / Math.max(1, pct)) * 100}%`)
      meterText.textContent = `${pct}%`
      meter.classList.toggle('hot', pct >= 70)
      vignette.style.opacity = String(Math.max(0, (stressShown - 45) / 55) * 0.9)
    },
  }
}
