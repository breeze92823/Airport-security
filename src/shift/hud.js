// The counter-room HUD: shift banner, objective card (supervisor portrait,
// title, instructions, step counter), the player card (rank, cash, stress
// meter), the passenger dialogue box with a typewriter voice, the hotbar,
// the screen-anchored interact prompt, toasts, stress vignette and flashes,
// the View Screen window (ID card vs terminal record vs camera photo) and the
// end-of-shift summary. Pointer events everywhere; every action has a tap path.
import './shift.css'
import { SHIFT } from '../config.js'
import * as S from '../game/state.js'
import { sfx } from '../audio.js'
import * as bloxity from '../bloxity.js'

const PLANE = '<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>'
const ICONS = {
  taser: '<svg viewBox="0 0 48 48"><path d="M6 16h26l6 4v6l-6 4H22l-4 12h-8l3-12H6z" fill="#ffd21f" stroke="#111" stroke-width="2.5" stroke-linejoin="round"/><path d="M38 20h5M38 26h5" stroke="#9fe8ff" stroke-width="2.5"/><rect x="9" y="19" width="16" height="5" fill="#111"/></svg>',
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

export function createShiftHud({ thumbs, onInteract, onSlot, onUse, onCloseView, onLeave }) {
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
  root.append(vignette, black, dot)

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
  const objTitle = obj.querySelector('h3')
  const objText = obj.querySelector('p')
  const objStep = obj.querySelector('.sh-step')

  // Player card.
  const card = el('div', 'sh-card', `
    <div class="sh-card-pic"></div>
    <div class="sh-card-rank">Trainee</div>
    <div class="sh-card-cash">$0</div>
    <div class="sh-meter"><i></i><b>0%</b></div>
    <div class="sh-card-label">STRESS</div>`)
  root.appendChild(card)
  const cardPic = card.querySelector('.sh-card-pic')
  const cardRank = card.querySelector('.sh-card-rank')
  const cardCash = card.querySelector('.sh-card-cash')
  const meter = card.querySelector('.sh-meter')
  const meterFill = meter.querySelector('i')
  const meterText = meter.querySelector('b')

  // Dialogue box.
  const talk = el('div', 'sh-talk', `<div class="sh-talk-tag">${PLANE}<span>Passenger</span></div><div class="sh-talk-box"><span></span></div>`)
  root.appendChild(talk)
  const talkName = talk.querySelector('.sh-talk-tag span')
  const talkText = talk.querySelector('.sh-talk-box span')

  // Hotbar.
  const bar = el('div', 'sh-bar')
  root.appendChild(bar)
  const slots = ['taser', 'soda'].map((id, i) => {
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

  const use = el('button', 'sh-use', 'USE')
  use.type = 'button'
  use.addEventListener('pointerdown', (e) => {
    e.stopPropagation()
    e.preventDefault()
    onUse()
  })
  root.appendChild(use)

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
    setSlots({ taser, soda, equipped, taserCharge }) {
      for (const s of slots) {
        const have = s.id === 'taser' ? taser : soda
        s.b.classList.toggle('empty', !have)
        s.b.classList.toggle('on', equipped === s.id)
        s.cd.style.height = s.id === 'taser' && have ? `${Math.round((1 - taserCharge) * 100)}%` : '0'
      }
      use.classList.toggle('on', !!equipped)
      use.textContent = equipped === 'taser' ? 'TASE' : equipped === 'soda' ? 'DRINK' : 'USE'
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
    openSummary({ title, sub, bad, rows, button }) {
      veil.dataset.kind = 'sum'
      veil.innerHTML = ''
      const win = el('div', 'sh-win sh-sum', `<h1 class="${bad ? 'bad' : ''}">${title}</h1><p class="sub">${sub}</p><ul>${rows.map(([k, v, cls]) => `<li><span>${k}</span><b class="${cls ?? ''}">${v}</b></li>`).join('')}</ul><button class="sh-btn green" type="button">${button}</button>`)
      win.querySelector('button').addEventListener('click', (e) => {
        e.stopPropagation()
        sfx.click()
        veil.classList.remove('on')
        onLeave?.()
      })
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
