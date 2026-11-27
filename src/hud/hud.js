// The lobby HUD: Rewards / Shop / Classes buttons (Boxity draws invite, chat
// and the menu itself, top-left), the cash counter, the zone hint, the
// walk-up prompt (E or tap), toasts, the cash-only pass offer, and the
// Shop, Classes, Rewards, Quests and crate-opening windows. Everything costs
// cash; nothing is ever sold for premium currency.
import './hud.css'
import { CLASSES, CLASSES_ENABLED, CRATES, ECONOMY, GEAR, GEAR_BONUS, GEAR_STATS, LOBBY, PLAYTIME_REWARDS, RARITIES, SHIFT, SHOP, UPGRADES } from '../config.js'

const SHIFT_TASER = SHIFT.taser.cooldown
const SHIFT_SODAS = SHIFT.sodaPerShift
import * as S from '../game/state.js'
import { sfx, isMuted, setMuted } from '../audio.js'
import * as bloxity from '../bloxity.js'
import * as net from '../net.js'

const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`
const fmtTime = (s) => {
  s = Math.max(0, Math.ceil(s))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

const ICON = {
  gift: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-2-4-6-4-6-1s4 1 6 1zM12 8c2-4 6-4 6-1s-4 1-6 1z"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.5 11h10L20 7H7"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6z"/><path d="M15 4.8a3.4 3.4 0 0 1 0 6.4M17.5 14.2c2.4.6 4 2.6 4 5.8"/></svg>',
  quests: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg>',
}
// Gear icons (stroke + fill accents, coloured by rarity).
function gearIcon(kind, color = '#fff') {
  const s = `stroke="${color}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"`
  const f = `fill="${color}"`
  const shapes = {
    flashlight: `<path ${s} d="M4 10h9l3-2v8l-3-2H4z"/><path ${f} opacity=".5" d="M16 8l5-3v14l-5-3z"/>`,
    whistle: `<circle ${s} cx="9" cy="14" r="5"/><path ${s} d="M12 9h9v4h-6"/><circle ${f} cx="9" cy="14" r="1.6"/>`,
    baton: `<path ${s} d="M5 19L18 6"/><path ${s} d="M8 16l2 2"/><circle ${f} cx="18.5" cy="5.5" r="1.8"/>`,
    wand: `<rect ${s} x="10" y="3" width="4" height="18" rx="2"/><path ${s} d="M8 7h8"/><circle ${f} cx="12" cy="5" r="1"/>`,
    radio: `<rect ${s} x="6" y="7" width="12" height="14" rx="2"/><path ${s} d="M9 7V2M9 11h6M9 14h6"/><circle ${f} cx="12" cy="18" r="1.5"/>`,
    scanner: `<rect ${s} x="4" y="5" width="12" height="14" rx="2"/><path ${s} d="M16 9h4v6h-4"/><path ${f} opacity=".6" d="M6 8h8v5H6z"/>`,
    camera: `<rect ${s} x="4" y="7" width="16" height="11" rx="2"/><circle ${s} cx="12" cy="12.5" r="3"/><circle ${f} cx="17" cy="9.5" r="1"/>`,
    goggles: `<rect ${s} x="3" y="9" width="8" height="6" rx="3"/><rect ${s} x="13" y="9" width="8" height="6" rx="3"/><path ${s} d="M11 12h2"/>`,
    blaster: `<path ${s} d="M3 9h14l3 2-3 2H9l-2 6H4l1-6H3z"/><path ${f} opacity=".6" d="M6 10h10v1.5H6z"/>`,
    lance: `<path ${s} d="M4 20L17 7"/><path ${f} d="M15 4l5 0 0 5-2-2-2 2-2-2 2-2z"/><path ${s} d="M7 13l4 4"/>`,
  }
  return `<svg viewBox="0 0 24 24">${shapes[kind] ?? shapes.scanner}</svg>`
}

function el(tag, cls, html = '') {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  e.innerHTML = html
  return e
}
// Click/tap handler with a UI click sound (pointerup so scroll drags in lists are not taps).
function tap(node, fn, sound = true) {
  node.addEventListener('click', (e) => {
    e.stopPropagation()
    if (sound) sfx.click()
    fn(e)
  })
  return node
}

export function createHud({ fx, thumbs, onInteract }) {
  const root = el('div', 'hud')
  document.body.appendChild(root)

  // --- Side buttons ---
  const side = el('div', 'hud-side')
  const btn = (icon, text, fn) => {
    const b = el('button', 'side-btn', `${ICON[icon]}<span>${text}</span><i class="badge"></i>`)
    b.type = 'button'
    tap(b, fn)
    b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && sfx.hover())
    side.appendChild(b)
    return b
  }
  const bRewards = btn('gift', 'REWARDS', () => open('rewards'))
  const bQuests = btn('quests', 'QUESTS', () => open('quests'))
  btn('cart', 'SHOP', () => open('shop'))
  const bClasses = btn('people', 'CLASSES', () => open('classes'))
  bClasses.appendChild(el('i', 'ribbon', 'NEW'))
  if (!CLASSES_ENABLED) bClasses.style.display = 'none'
  const bSound = el('button', 'side-btn small', isMuted() ? ICON.mute : ICON.sound)
  bSound.type = 'button'
  bSound.setAttribute('aria-label', 'Sound')
  tap(bSound, () => {
    setMuted(!isMuted())
    bSound.innerHTML = isMuted() ? ICON.mute : ICON.sound
  })
  side.appendChild(bSound)
  root.appendChild(side)

  // --- Cash ---
  const cash = el('div', 'hud-cash', '<div class="cash-coin">$</div><div class="cash-amount"></div>')
  const plus = el('button', 'cash-plus', '+')
  plus.type = 'button'
  plus.setAttribute('aria-label', 'Ways to earn cash')
  tap(plus, () => open('rewards'))
  cash.appendChild(plus)
  root.appendChild(cash)
  const amount = cash.querySelector('.cash-amount')
  let shownCash = S.state.cash
  amount.textContent = money(shownCash)

  // --- Hint, prompt, toasts, offer, launch overlay, flash ---
  root.appendChild(el('div', 'hud-hint', 'STEP INTO A <b>ZONE</b> TO START A SHIFT'))
  // Head-count notice while standing in a shift zone (crew.js): amber = harder, green = full crew.
  const crew = el('div', 'hud-crew', '<i aria-hidden="true"></i><div><h4></h4><p></p></div>')
  crew.setAttribute('role', 'status')
  root.appendChild(crew)
  let crewKey = ''
  const prompt = el('button', 'hud-prompt', '<kbd>E</kbd><span></span>')
  prompt.type = 'button'
  tap(prompt, () => onInteract())
  root.appendChild(prompt)
  const toasts = el('div', 'hud-toasts')
  root.appendChild(toasts)
  const flash = el('div', 'hud-flash')
  root.appendChild(flash)

  const marshal = CLASSES.find((c) => c.id === 'marshal')
  const offer = el('div', 'hud-offer', `
    <div class="offer-pic"></div>
    <div class="offer-text"><h3>AIR MARSHAL</h3><p>${marshal.perk}</p></div>
    <div class="offer-buy">KEEP IT FOREVER<button class="btn" type="button"><span class="coin">$</span>${money(marshal.price).slice(1)}</button></div>
    <button class="offer-x" type="button" aria-label="Close">X</button>`)
  root.appendChild(offer)
  tap(offer.querySelector('.offer-x'), () => offer.classList.remove('on'))
  tap(offer.querySelector('.btn'), () => {
    offer.classList.remove('on')
    open('classes', { focus: 'marshal' })
  })

  const launch = el('div', 'hud-launch', '<h1></h1><p class="l1"></p><p class="l0"></p><div class="launch-bar"><i></i></div><p class="l2"></p><button class="btn blue" type="button">Back to the lobby</button>')
  root.appendChild(launch)

  // Boxity's toolbar is top-left; if it reaches the screen centre (narrow
  // phones), push the centred top elements below it.
  bloxity.onReservedAreas((areas) => {
    const w = window.innerWidth
    let topSafe = 0
    let leftSafe = 0
    let reservedRight = 0
    let reservedBottom = 0
    let toolbarSafe = 0
    for (const a of areas) {
      if (a.left < w / 2 + 160 && a.left + a.width > w / 2 - 160) topSafe = Math.max(topSafe, a.top + a.height)
      if (a.left < 120) leftSafe = Math.max(leftSafe, a.top + a.height)
      reservedRight = Math.max(reservedRight, a.left + a.width)
      reservedBottom = Math.max(reservedBottom, a.top + a.height)
      if (a.id === 'toolbar' && a.left < w / 2 + 120 && a.left + a.width > w / 2 - 120) toolbarSafe = Math.max(toolbarSafe, a.top + a.height)
    }
    root.style.setProperty('--toolbar-safe', `${toolbarSafe}px`)
    root.style.setProperty('--top-safe', `${topSafe}px`)
    root.style.setProperty('--top-left-safe', `${leftSafe}px`)
    // Top-centre banners (offer, toasts): beside Boxity's corner on wide
    // screens, below it on narrow ones.
    const bannerW = Math.min(w * 0.94, 600)
    const sideW = 130
    const free = w - sideW - reservedRight - 16
    if (free >= bannerW) {
      root.style.setProperty('--center-x', `${Math.max(w / 2, reservedRight + 16 + bannerW / 2)}px`)
      root.style.setProperty('--center-top', '0px')
    } else {
      root.style.setProperty('--center-x', '50%')
      root.style.setProperty('--center-top', `${reservedBottom}px`)
    }
  })

  // --- Windows ---
  const veil = el('div', 'hud-veil')
  root.appendChild(veil)
  const win = el('div', 'win', '<div class="win-head"><h2></h2><span class="sub"></span><button class="win-x" type="button" aria-label="Close">X</button></div><div class="win-body"></div>')
  root.appendChild(win)
  const winTitle = win.querySelector('h2')
  const winSub = win.querySelector('.sub')
  const body = win.querySelector('.win-body')
  tap(win.querySelector('.win-x'), () => close())
  tap(veil, () => close())
  let current = null
  let opts = {}
  let busy = false // a crate is spinning: the window cannot close yet

  function open(name, o = {}) {
    if (busy) return
    if (name === 'classes' && !CLASSES_ENABLED) return
    if (current !== name) sfx.open()
    current = name
    opts = o
    if (document.pointerLockElement) document.exitPointerLock?.()
    veil.classList.add('on')
    win.classList.add('on')
    bloxity.adScreen('panel') // Boxity puts banners around full-screen panels
    render()
  }
  function close() {
    if (!current || busy) return
    current = null
    sfx.close()
    veil.classList.remove('on')
    win.classList.remove('on')
    bloxity.adScreen('gameplay')
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Escape' && current) {
        e.stopImmediatePropagation()
        e.preventDefault()
        close()
      }
    },
    { capture: true },
  )

  function render() {
    body.innerHTML = ''
    winSub.textContent = ''
    if (current === 'shop') renderShop()
    else if (current === 'classes') renderClasses()
    else if (current === 'rewards') renderRewards()
    else if (current === 'quests') renderQuests()
    else if (current === 'crate') renderCrate()
  }

  // Shop: cash items + the player's gear.
  function renderShop() {
    winTitle.textContent = 'SHOP'
    winSub.textContent = 'Everything is bought with cash'
    // Upgrades: level by level, each one stronger and dearer than the last.
    body.appendChild(el('div', 'section-title', 'Upgrades'))
    const ups = el('div', 'grid')
    for (const u of UPGRADES) {
      const lv = S.upgradeLevel(u.id)
      const price = S.upgradePrice(u.id)
      const pips = u.prices.map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')
      const c = el('div', `card up ${price == null ? 'maxed' : ''}`, `<div class="ico">${gearIcon(u.icon, '#7ef0ff')}</div><h4>${u.name}</h4><div class="pips" aria-label="Level ${lv} of ${u.prices.length}">${pips}</div><p>${u.desc}<br><b>${upgradeNow(u, lv)}</b></p>`)
      const b = el('button', `btn ${price == null ? 'gray' : ''}`, price == null ? 'MAX' : `Level ${lv + 1} <span class="coin">$</span>${money(price).slice(1)}`)
      b.type = 'button'
      b.disabled = price == null
      tap(b, () => {
        const r = S.buyUpgrade(u.id)
        if (r.result === 'ok') {
          sfx.buy()
          sfx.equip()
          fx.coins('#7ef0ff')
          fx.beam()
          if (r.max) fx.confetti()
          toast(r.max ? `${u.name} is at MAX level!` : `${u.name} is now level ${r.level}!`, r.max ? 'gold' : 'good')
        } else handleResult(r.result, u.name)
        render()
      }, false)
      c.appendChild(b)
      ups.appendChild(c)
    }
    body.appendChild(ups)
    body.appendChild(el('div', 'section-title', 'Passes, perks & crates'))
    const grid = el('div', 'grid')
    for (const item of SHOP) {
      if (item.kind === 'class' && !CLASSES_ENABLED) continue // classes are switched off
      const owned = (item.kind === 'class' && S.state.owned.includes(item.id)) || (item.kind === 'perk' && S.state.perks.includes(item.id))
      const iconKind = item.kind === 'crate' || item.id === 'printscan' || item.id === 'polygraph' || item.id === 'brainscan' || item.id === 'camrewind' || item.id === 'camthermal' ? 'scanner' : item.id === 'crucifix' ? 'whistle' : item.id === 'nightvision' ? 'goggles' : item.id === 'luckybadge' ? 'whistle' : item.id === 'doublepay' ? 'radio' : 'blaster'
      const color = item.kind === 'crate' ? CRATES.find((c) => c.id === item.id).color : '#ffd23d'
      const c = el('div', 'card', `${item.badge ? `<span class="tagline">${item.badge}</span>` : ''}<div class="ico">${item.kind === 'class' && thumbs.marshal ? `<img src="${thumbs.marshal}" style="height:100%" alt="">` : gearIcon(iconKind, color)}</div><h4>${item.name}</h4><p>${item.desc}</p>`)
      const b = el('button', `btn ${owned ? 'gray' : ''}`, owned ? 'Owned' : `<span class="coin">$</span>${money(S.shopPrice(item)).slice(1)}`)
      b.type = 'button'
      b.disabled = owned
      tap(b, () => {
        if (item.kind === 'crate') return openCrate(item.id)
        const r = S.buyShopItem(item.id)
        handleResult(r.result, item.name)
        render()
      }, false)
      c.appendChild(b)
      grid.appendChild(c)
    }
    body.appendChild(grid)
    if (S.boostActive()) body.appendChild(el('p', 'empty', `Double Pay active: ${fmtTime((S.state.boostUntil - Date.now()) / 1000)} left`))
    body.appendChild(el('div', 'section-title', 'Your gear'))
    const inv = el('div', 'inv')
    const ids = Object.keys(S.state.gear).filter((id) => GEAR.some((x) => x.id === id))
    ids.sort((a, b) => GEAR.find((x) => x.id === b).rarity - GEAR.find((x) => x.id === a).rarity)
    if (!ids.length) inv.appendChild(el('span', 'empty', 'No gear yet. Open a crate at the Gear Depot!'))
    else body.appendChild(el('p', 'empty', 'Tap a gear item to equip it. One item at a time; its bonus works on every shift.'))
    const worn = S.equippedGear()?.id
    for (const id of ids) {
      const g = GEAR.find((x) => x.id === id)
      const r = RARITIES[g.rarity]
      const it = el('button', `inv-item ${worn === id ? 'on' : ''}`, `${gearIcon(g.icon, r.color)}<span>${g.name}${S.state.gear[id] > 1 ? ` x${S.state.gear[id]}` : ''}<em>${Math.round(GEAR_BONUS[g.rarity] * 100)}% ${GEAR_STATS[g.stat]}</em></span>${worn === id ? '<b class="worn">EQUIPPED</b>' : ''}`)
      it.type = 'button'
      it.style.setProperty('--rc', r.color)
      tap(it, () => {
        const now = S.equipGear(id)
        sfx.equip()
        if (now === id) {
          fx.beam()
          toast(`Equipped ${g.name}: ${Math.round(GEAR_BONUS[g.rarity] * 100)}% ${GEAR_STATS[g.stat]}`, 'good')
        } else toast(`Took off ${g.name}`, '')
        render()
      }, false)
      inv.appendChild(it)
    }
    body.appendChild(inv)
  }

  // What an upgrade gives at this level, and what the next level brings.
  function upgradeNow(u, lv) {
    const max = lv >= u.prices.length
    const at = (l) =>
      u.id === 'nerves' ? `${Math.round((1 - Math.pow(1 - u.step, l)) * 100)}% slower fear`
      : u.id === 'overtime' ? `+${Math.round(u.step * l * 100)}% pay`
      : u.id === 'capacitor' ? `${(SHIFT_TASER - u.step * l).toFixed(1)} s recharge`
      : `${SHIFT_SODAS + u.step * l} sodas a shift`
    return max ? at(lv) : `${at(lv)} → ${at(lv + 1)}`
  }

  function handleResult(result, name) {
    if (result === 'ok') {
      sfx.buy()
      fx.coins()
      toast(`Purchased ${name}!`, 'good')
    } else if (result === 'poor') {
      sfx.error()
      toast('Not enough cash. Collect payroll and finish quests!', 'bad')
    } else if (result === 'owned') toast('You already own that.', '')
  }

  // Classes: preview on the left, all classes on the right.
  function renderClasses() {
    winTitle.textContent = 'CLASSES'
    winSub.textContent = 'Choose your role'
    const focus = CLASSES.find((c) => c.id === (opts.focus ?? S.state.equipped)) ?? CLASSES[0]
    const wrap = el('div', 'classes')
    const owned = S.state.owned.includes(focus.id)
    const equipped = S.state.equipped === focus.id
    const prev = el('div', 'class-preview', `<img class="thumb" src="${thumbs[focus.id] ?? ''}" alt=""><h3>${focus.name}</h3><p>${focus.perk}</p>`)
    const action = el('button', `btn ${equipped ? 'gray' : owned ? 'blue' : ''}`, equipped ? 'Equipped' : owned ? 'Equip' : `Buy <span class="coin">$</span>${money(focus.price).slice(1)}`)
    action.type = 'button'
    action.disabled = equipped
    tap(action, () => {
      if (owned) {
        if (S.equipClass(focus.id)) {
          sfx.equip()
          fx.beam()
          toast(`Equipped ${focus.name}`, 'good')
        }
      } else {
        const r = S.buyClass(focus.id)
        handleResult(r, focus.name)
        if (r === 'ok') {
          fx.confetti()
          sfx.equip()
        }
      }
      render()
    }, false)
    prev.appendChild(action)
    wrap.appendChild(prev)
    const list = el('div', 'class-list')
    for (const c of CLASSES) {
      const has = S.state.owned.includes(c.id)
      const card = el('div', `card ${c.id === focus.id ? 'sel' : ''}`, `<img class="thumb" src="${thumbs[c.id] ?? ''}" alt=""><h4>${c.name}</h4><div class="price ${has ? 'own' : ''}">${S.state.equipped === c.id ? 'EQUIPPED' : has ? 'OWNED' : c.price ? money(c.price) : 'FREE'}</div>`)
      tap(card, () => {
        opts.focus = c.id
        render()
      })
      list.appendChild(card)
    }
    wrap.appendChild(list)
    body.appendChild(wrap)
  }

  // Rewards: payroll vault status + playtime gifts.
  let rewardRows = []
  function renderRewards() {
    winTitle.textContent = 'REWARDS'
    winSub.textContent = 'Free cash for staying on duty'
    const vault = el('div', 'row', '<div class="grow"><h4>Payroll Vault</h4><div class="meta"></div></div><div class="reward-chip"></div>')
    body.appendChild(el('div', 'section-title', 'Payroll'))
    body.appendChild(vault)
    if (bloxity.adsAvailable()) {
      body.appendChild(el('div', 'section-title', 'Bonus'))
      const ad = el('div', 'row', `<div class="grow"><h4>Double Pay: ${ECONOMY.adBoostMinutes} min</h4><div class="meta">Watch a short ad. Every payout is doubled while it lasts.</div></div>`)
      const watch = el('button', 'btn gold', 'Watch ad')
      watch.type = 'button'
      tap(watch, async () => {
        watch.disabled = true
        const r = await net.watchAdForBoost()
        if (r.ok) {
          sfx.reward()
          toast(`Double Pay on for ${ECONOMY.adBoostMinutes} min!`, 'gold')
        } else if (r.reason === 'denied') toast('Too soon for another ad. Try again later.', 'bad')
        else if (r.reason === 'skipped') toast('Watch the whole ad to get the reward.', 'bad')
        else toast('No ad available right now. Try again later.', 'bad')
        if (current === 'rewards') render()
      }, false)
      ad.appendChild(watch)
      body.appendChild(ad)
    }
    body.appendChild(el('div', 'section-title', 'Playtime gifts'))
    const grid = el('div', 'grid')
    rewardRows = []
    for (const r of S.playtimeRewards()) {
      const what = r.cash ? money(r.cash) : r.crate ? CRATES.find((c) => c.id === r.crate).name : GEAR.find((g) => g.id === r.gear).name
      const c = el('div', `card gift ${r.ready && !r.claimed ? 'ready' : ''}`, `<div class="giftbox">${r.claimed ? '✅' : '🎁'}</div><h4>${what}</h4><div class="bar"><i></i></div><p class="meta"></p>`)
      const b = el('button', `btn ${r.ready && !r.claimed ? 'gold' : 'gray'}`, r.claimed ? 'Claimed' : 'Claim')
      b.type = 'button'
      b.disabled = !r.ready || r.claimed
      tap(b, () => {
        const got = S.claimPlaytime(r.i)
        if (!got) return
        sfx.reward()
        fx.confetti()
        if (got.kind === 'cash') toast(`+${money(got.amount)}`, 'good')
        else if (got.kind === 'crate') showCrateResult(got)
        else toast(`New gear: ${got.gear.name}!`, 'gold')
        if (current === 'rewards') render()
      }, false)
      c.appendChild(b)
      grid.appendChild(c)
      rewardRows.push({ r, bar: c.querySelector('.bar i'), meta: c.querySelector('.meta') })
    }
    body.appendChild(grid)
    rewardRows.vault = vault
    refreshRewards()
  }
  function refreshRewards() {
    if (current !== 'rewards' || !rewardRows.vault) return
    const left = S.vaultReadyIn()
    rewardRows.vault.querySelector('.meta').textContent = left > 0 ? `Next pay in ${fmtTime(left)}. Walk up to the vault to collect.` : 'Pay is ready! Walk up to the Payroll Vault to collect.'
    rewardRows.vault.querySelector('.reward-chip').textContent = left > 0 ? fmtTime(left) : 'READY'
    for (const row of rewardRows) {
      const p = Math.min(1, S.session.seconds / row.r.at)
      row.bar.style.width = `${p * 100}%`
      row.meta.textContent = S.giftClaimed(row.r.i) ? 'Claimed' : p >= 1 ? 'Ready!' : `in ${fmtTime(row.r.at - S.session.seconds)}`
      if (p >= 1 && !row.r.ready) {
        row.r.ready = true
        render()
        return
      }
    }
  }

  function renderQuests() {
    winTitle.textContent = 'DAILY QUESTS'
    winSub.textContent = `Resets in ${fmtTime(S.secondsToMidnight())}`
    const rows = el('div', 'rows')
    for (const q of S.questList()) {
      const r = el('div', 'row', `<div class="grow"><h4>${q.text}</h4><div class="bar ${q.done ? 'done' : ''}"><i style="width:${q.progress * 100}%"></i></div><div class="meta">${q.status}</div></div><div class="reward-chip">${q.done ? '✓ ' : ''}${money(q.cash)}</div>`)
      rows.appendChild(r)
    }
    body.appendChild(rows)
    body.appendChild(el('p', 'empty', 'Quest cash is paid out the moment a quest completes.'))
  }

  // --- Crate opening ---
  let crateState = null
  function openCrate(id) {
    if (busy) return
    const crate = CRATES.find((c) => c.id === id)
    if (S.state.cash < crate.price) {
      sfx.error()
      toast(`You need ${money(crate.price)} for the ${crate.name}.`, 'bad')
      return
    }
    const r = S.openCrate(id)
    if (r.result !== 'ok') return
    crateState = r
    open('crate')
  }
  function showCrateResult(r) {
    crateState = r
    open('crate')
  }
  function renderCrate() {
    const r = crateState
    winTitle.textContent = r.crate.name.toUpperCase()
    const wrap = el('div', 'reel-wrap', '<div class="reel-marker"></div>')
    const reel = el('div', 'reel')
    // Filler cards weighted like the crate, the prize at index 34.
    const cards = []
    const pool = GEAR.filter((g) => r.crate.odds[g.rarity] > 0)
    for (let i = 0; i < 42; i++) {
      const g = i === 34 ? r.gear : pool[Math.floor(Math.random() * pool.length)]
      const rc = RARITIES[g.rarity].color
      const card = el('div', 'reel-card', `${gearIcon(g.icon, rc)}<span>${g.name}</span>`)
      card.style.setProperty('--rc', rc)
      reel.appendChild(card)
      cards.push(card)
    }
    wrap.appendChild(reel)
    body.appendChild(wrap)
    const result = el('div', 'reel-result')
    body.appendChild(result)
    busy = true
    sfx.crateShake()
    const cardW = 120
    const jitter = (Math.random() - 0.5) * 80
    const start = performance.now()
    const dur = 4300
    let lastIdx = -1
    const step = (now) => {
      const u = Math.min(1, (now - start) / dur)
      const e = 1 - Math.pow(1 - u, 4)
      const target = 34 * cardW + 55 + jitter - wrap.clientWidth / 2
      const x = e * target
      reel.style.transform = `translateX(${-x}px)`
      const idx = Math.floor((x + wrap.clientWidth / 2) / cardW)
      if (idx !== lastIdx) {
        lastIdx = idx
        sfx.hover()
      }
      if (u < 1) requestAnimationFrame(step)
      else finish()
    }
    requestAnimationFrame(step)
    function finish() {
      busy = false
      const rar = RARITIES[r.rarity]
      sfx.crateOpen(r.rarity)
      if (r.rarity >= 2) fx.confetti()
      fx.coins(rar.color)
      result.innerHTML = `<div class="big" style="color:${rar.color};text-shadow:0 2px 0 #0b1640">${rar.name}: ${r.gear.name}!</div>${r.duplicate ? `<div>Duplicate: +${money(r.refund)} cash</div>` : ''}`
      const again = el('button', 'btn', `Open another <span class="coin">$</span>${money(r.crate.price).slice(1)}`)
      again.type = 'button'
      tap(again, () => openCrate(r.crate.id), false)
      const done = el('button', 'btn blue', 'Nice!')
      done.type = 'button'
      tap(done, () => close())
      const rowEl = el('div', '')
      rowEl.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center'
      rowEl.append(done, again)
      result.appendChild(rowEl)
    }
  }

  // --- Toasts, cash, badges ---
  function toast(text, kind = '') {
    const t = el('div', `toast ${kind}`, text)
    toasts.appendChild(t)
    while (toasts.children.length > 4) toasts.firstChild.remove()
    setTimeout(() => t.remove(), 3100)
  }
  S.on('cash', ({ amount }) => {
    const f = el('div', `cash-float ${amount < 0 ? 'neg' : ''}`, `${amount < 0 ? '-' : '+'}${money(Math.abs(amount))}`)
    cash.appendChild(f)
    setTimeout(() => f.remove(), 1300)
    amount > 0 ? sfx.coin(Math.min(6, 1 + Math.floor(amount / 150))) : null
  })
  S.on('questComplete', ({ def, got }) => {
    sfx.questComplete()
    fx.confetti()
    toast(`Quest complete: ${def.text}  +${money(got)}`, 'gold')
    if (current === 'quests') render()
  })
  S.on('quests', () => current === 'quests' && render())
  S.on('equip', () => current === 'classes' && render())

  let badgeAcc = 0
  function setPrompt(it) {
    if (!it || current) {
      prompt.classList.remove('on')
      return
    }
    prompt.querySelector('span').textContent = it.promptText ?? it.prompt
    prompt.classList.add('on')
  }

  // Shows the shift launch sequence; `done` runs after the player is back.
  function launchSequence(zone, done, { n = Math.max(1, S.state.bestShift + 1), title = '', crew: line = null, names = [] } = {}) {
    sfx.launch()
    flash.classList.remove('go')
    void flash.offsetWidth
    flash.classList.add('go')
    launch.querySelector('h1').textContent = title || `SHIFT ${n}`
    const l0 = launch.querySelector('.l0')
    l0.className = `l0 ${line?.kind ?? ''}`
    l0.textContent = line ? `${line.kind === 'warn' ? '⚠ ' : ''}${line.text}${names.length > 1 ? `  ·  ${names.join(', ')}` : ''}` : ''
    launch.querySelector('.l1').textContent = `${zone.def.label} • Clocking in...`
    launch.querySelector('.l2').textContent = ''
    const bar = launch.querySelector('.launch-bar i')
    const back = launch.querySelector('button')
    back.style.display = 'none'
    bar.style.transition = 'none'
    bar.style.width = '0'
    launch.classList.add('on')
    if (document.pointerLockElement) document.exitPointerLock?.()
    requestAnimationFrame(() => {
      bar.style.transition = 'width 2.4s ease-in-out'
      bar.style.width = '100%'
    })
    // The bar fills, then the shift takes over (done() swaps the scene in).
    setTimeout(() => {
      launch.querySelector('.l2').textContent = 'Report to the check-in counter.'
      sfx.notify()
    }, 1700)
    setTimeout(() => {
      done()
      launch.classList.remove('on')
    }, 2700)
    back.onclick = null
  }

  return {
    open,
    close,
    toast,
    openCrate,
    setPrompt,
    launchSequence,
    // The zone head-count notice: { kind: 'warn' | 'good', title, text } or null to hide it.
    setCrew(n) {
      const key = n?.title ? `${n.kind}|${n.title}|${n.text}` : ''
      if (key === crewKey) return
      const was = crewKey
      crewKey = key
      crew.classList.toggle('on', !!key)
      if (!key) return
      crew.classList.toggle('warn', n.kind === 'warn')
      crew.classList.toggle('good', n.kind !== 'warn')
      crew.querySelector('i').textContent = n.kind === 'warn' ? '⚠' : '✔'
      crew.querySelector('h4').textContent = n.title
      crew.querySelector('p').textContent = n.text
      if (was) {
        crew.classList.remove('pop')
        void crew.offsetWidth
        crew.classList.add('pop')
        n.kind === 'warn' ? sfx.notify() : sfx.reward?.()
      }
    },
    // Hidden while a shift is running (the shift has its own HUD).
    setVisible(on) {
      root.style.display = on ? '' : 'none'
      if (!on) close()
    },
    isOpen: () => !!current || launch.classList.contains('on'),
    // The pass offer slides in at most once a day (and never once owned).
    showOffer() {
      let last = 0
      try {
        last = Number(localStorage.getItem('airport-security-offer')) || 0
      } catch {
        // Storage blocked: show it.
      }
      if (Date.now() - last < 864e5) return
      try {
        localStorage.setItem('airport-security-offer', String(Date.now()))
      } catch {
        // Ignore.
      }
      if (CLASSES_ENABLED && !S.state.owned.includes('marshal')) {
        if (thumbs.marshal) offer.querySelector('.offer-pic').innerHTML = `<img src="${thumbs.marshal}" alt="">`
        offer.classList.add('on')
        sfx.notify()
      }
    },
    update(dt) {
      if (shownCash !== S.state.cash) {
        const diff = S.state.cash - shownCash
        shownCash += Math.sign(diff) * Math.max(1, Math.abs(diff) * Math.min(1, dt * 8))
        if (Math.abs(S.state.cash - shownCash) < 1) shownCash = S.state.cash
        amount.textContent = money(shownCash)
      }
      badgeAcc += dt
      if (badgeAcc > 0.5) {
        badgeAcc = 0
        const gifts = S.readyGifts() + (S.vaultReadyIn() <= 0 ? 1 : 0)
        const b = bRewards.querySelector('.badge')
        b.textContent = gifts
        b.classList.toggle('on', gifts > 0)
        const q = S.questList().filter((x) => !x.done).length
        const qb = bQuests.querySelector('.badge')
        qb.textContent = q
        qb.classList.toggle('on', false)
        refreshRewards()
        if (current === 'quests') winSub.textContent = `Resets in ${fmtTime(S.secondsToMidnight())}`
      }
    },
  }
}
void LOBBY
void PLAYTIME_REWARDS
