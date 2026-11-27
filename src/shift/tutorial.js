// The first-shift tutorial for brand-new players. index.js decides which step the
// player is on (from the real desk state) and hands it to update(); this file draws it:
//  - a pulsing 3D highlight box (+ outline) around the object that needs E,
//  - 3D chevron arrows laid on the floor from the player towards it (+ a "stand here" pad),
//  - a bouncing "E" badge over the object and a look-left / look-right hint,
//  - the coach card (title, text, progress pips) with a Skip tutorial button.
// Finishing or skipping calls S.setTutorialDone(): saved locally and on the server, so a
// player who has seen it (or skipped it) never gets it again. Pointer events + a key (K) skip.
import {
  Box3,
  BoxGeometry,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three'
import * as S from '../game/state.js'
import { sfx } from '../audio.js'

export const STEP_IDS = ['walk', 'card', 'scan', 'view', 'photo', 'print', 'take', 'give', 'taser']

const COLOR = '#ffd21f'
const ARROWS = 10
const SPACING = 1.0
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

// Copy for every step. `press` = "Press E" on a keyboard, "Tap" on touch.
function copy(id, { win = 'your window', printing = false, holdingId = false } = {}) {
  const press = coarse() ? 'Tap' : 'Press E'
  switch (id) {
    case 'walk':
      return ['Go to your check-in desk', `Follow the arrows to ${win} and wait for the passenger to step up.`]
    case 'card':
      return ['Take their ID', `${press} on the ID card on the desk to pick it up.`]
    case 'scan':
      return ['Scan the ID', holdingId ? `${press} at the scanner to read the card you are holding.` : `${press} at the scanner.`]
    case 'view':
      return ['Check the screen', `${press} on the monitor to open View Screen. Compare the ID, the booking and the live camera, then ${coarse() ? 'tap' : 'press E'} again to close it.`]
    case 'photo':
      return ['Take their photo', `${press} on the camera to snap the passenger.`]
    case 'print':
      return printing ? ['Printing...', 'Hang on, the boarding pass is coming out.'] : ['Print the boarding pass', `${press} on the printer.`]
    case 'take':
      return ['Take the boarding pass', `${press} on the printer again to pick up the pass.`]
    case 'give':
      return ['Hand over the pass', `${press} at the service window to give the passenger their pass.`]
    case 'taser':
      return ['Grab the taser', `Something is off about the next passenger. ${press} on the taser dock (right wall), then use it with ${coarse() ? 'the TASE button' : 'click / F'} if they look wrong.`]
    default:
      return ['', '']
  }
}

function chevron() {
  const s = new Shape()
  s.moveTo(0.45, 0)
  s.lineTo(-0.05, 0.5)
  s.lineTo(-0.35, 0.5)
  s.lineTo(0.1, 0)
  s.lineTo(-0.35, -0.5)
  s.lineTo(-0.05, -0.5)
  s.closePath()
  return new ShapeGeometry(s)
}

// ctx: { parent (shift root group), origin (Vector3 the root sits at), hudRoot, camera, player, toast, onStepDone(pos) }
export function createTutorial(ctx) {
  const { parent, origin, hudRoot, camera, player } = ctx
  let active = false
  let stepId = ''
  let lastDone = 0 // pips already completed (for the step-done chime)
  let time = 0

  // --- 3D: highlight, arrows, pad ---
  const g = new Group()
  g.visible = false
  parent.add(g)
  const hiFill = new Mesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.35, depthTest: false, depthWrite: false, toneMapped: false })
  )
  const hiEdges = new LineSegments(new EdgesGeometry(new BoxGeometry(1, 1, 1)), new LineBasicMaterial({ color: '#fff3a0', depthTest: false, transparent: true, toneMapped: false }))
  hiFill.renderOrder = hiEdges.renderOrder = 998
  hiFill.frustumCulled = hiEdges.frustumCulled = false
  g.add(hiFill, hiEdges)

  const arrowGeo = chevron()
  const arrows = []
  for (let i = 0; i < ARROWS; i++) {
    const holder = new Group()
    const mat = new MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.8, side: DoubleSide, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const m = new Mesh(arrowGeo, mat)
    m.rotation.x = -Math.PI / 2
    m.scale.setScalar(0.8)
    m.renderOrder = 5
    holder.add(m)
    holder.visible = false
    g.add(holder)
    arrows.push({ holder, mat })
  }
  const pad = new Mesh(
    new RingGeometry(0.5, 0.68, 40),
    new MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0.8, side: DoubleSide, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  )
  pad.rotation.x = -Math.PI / 2
  pad.renderOrder = 5
  pad.visible = false
  g.add(pad)

  // --- DOM: coach card + badge ---
  const card = document.createElement('div')
  card.className = 'sh-tut'
  card.innerHTML = `
    <div class="sh-tut-top"><span class="sh-tut-tag">TUTORIAL</span><span class="sh-tut-pips"></span><button type="button" class="sh-tut-skip">Skip tutorial${coarse() ? '' : ' <kbd>K</kbd>'}</button></div>
    <h3></h3><p></p><div class="sh-tut-look"></div>`
  const mark = document.createElement('div')
  mark.className = 'sh-tut-mark'
  mark.innerHTML = `<span class="sh-tut-e">${coarse() ? 'TAP' : 'E'}</span><i></i>`
  hudRoot.append(card, mark)
  const pips = card.querySelector('.sh-tut-pips')
  pips.innerHTML = STEP_IDS.map(() => '<b></b>').join('')
  const pipEls = [...pips.children]
  const titleEl = card.querySelector('h3')
  const textEl = card.querySelector('p')
  const lookEl = card.querySelector('.sh-tut-look')
  let shownKey = ''

  function stopEvent(e) {
    e.stopPropagation()
  }
  card.addEventListener('pointerdown', stopEvent)
  card.querySelector('.sh-tut-skip').addEventListener('click', (e) => {
    e.stopPropagation()
    sfx.click?.()
    skip()
  })
  const onKey = (e) => {
    if (active && e.code === 'KeyK' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) skip()
  }
  window.addEventListener('keydown', onKey)

  function skip() {
    if (!active) return
    S.setTutorialDone()
    ctx.toast?.('Tutorial skipped. Good luck out there!', '')
    end()
  }
  // The tutorial ran to its last step (or the shift ended with it still up).
  function finish(quiet = false) {
    if (!active) return
    S.setTutorialDone()
    if (!quiet) {
      sfx.approve?.()
      ctx.toast?.('Tutorial complete! You know the job now.', 'gold')
    }
    end()
  }

  function begin() {
    active = true
    stepId = ''
    lastDone = 0
    shownKey = ''
    time = 0
    card.classList.remove('on')
    mark.classList.remove('on')
  }
  function end() {
    active = false
    g.visible = false
    card.classList.remove('on')
    mark.classList.remove('on')
  }

  const box = new Box3()
  const vA = new Vector3()
  const vB = new Vector3()
  const dir = new Vector3()
  const fwd = new Vector3()
  const proj = new Vector3()

  // wanted = { id, target: { mesh?, anchor (world) }, stop?: m, win?, printing?, holdingId? } | null
  // hidden = something else owns the screen right now (View Screen, cameras, a minigame, game over).
  function update(dt, wanted, hidden = false) {
    if (!active) return
    time += dt
    if (!wanted || hidden) {
      g.visible = false
      card.classList.toggle('on', false)
      mark.classList.remove('on')
      return
    }

    // Step change: chime + sparkles at the last object when a step is passed.
    if (wanted.id !== stepId) {
      const idx = STEP_IDS.indexOf(wanted.id)
      if (stepId && idx > lastDone - 1 && idx >= 0) {
        sfx.beep?.(true)
        ctx.onStepDone?.(vA.copy(wanted.target.anchor))
      }
      lastDone = Math.max(lastDone, idx)
      stepId = wanted.id
    }
    const idx = Math.max(0, STEP_IDS.indexOf(stepId))
    for (let i = 0; i < pipEls.length; i++) {
      pipEls[i].className = i < idx ? 'done' : i === idx ? 'now' : ''
    }
    const [title, text] = copy(stepId, wanted)
    const key = `${stepId}|${title}|${text}`
    if (key !== shownKey) {
      shownKey = key
      titleEl.textContent = title
      textEl.textContent = text
      card.classList.remove('pop')
      void card.offsetWidth
      card.classList.add('pop')
    }
    card.classList.add('on')

    // --- highlight box ---
    const a = wanted.target.anchor // world
    g.visible = true
    const mesh = wanted.target.mesh
    if (mesh) {
      mesh.updateWorldMatrix(true, false)
      box.setFromObject(mesh)
      box.getCenter(vA)
      box.getSize(vB)
      hiFill.position.copy(vA).sub(origin)
      hiFill.scale.copy(vB).addScalar(0.1 + Math.sin(time * 5) * 0.025)
      hiEdges.position.copy(hiFill.position)
      hiEdges.scale.copy(hiFill.scale)
      hiFill.visible = hiEdges.visible = true
      hiFill.material.opacity = 0.22 + (Math.sin(time * 5) * 0.5 + 0.5) * 0.28
    } else hiFill.visible = hiEdges.visible = false

    // --- floor arrows from the player to the object (stop `stop` m short of it) ---
    const stop = wanted.stop ?? 2.0
    const px = player.position.x
    const pz = player.position.z
    const dx = a.x - px
    const dz = a.z - pz
    const dist = Math.hypot(dx, dz)
    const floorY = origin.y + 0.045
    if (dist > stop + 0.9) {
      dir.set(dx / dist, 0, dz / dist)
      const phi = Math.atan2(-dir.z, dir.x)
      const room = dist - stop - 1.0
      const n = Math.max(0, Math.min(ARROWS, Math.floor(room / SPACING) + 1))
      for (let i = 0; i < ARROWS; i++) {
        const ar = arrows[i]
        ar.holder.visible = i < n
        if (i >= n) continue
        const d = 1.1 + i * SPACING
        ar.holder.position.set(px + dir.x * d - origin.x, floorY - origin.y, pz + dir.z * d - origin.z)
        ar.holder.rotation.y = phi
        // a wave of light running towards the goal
        const w = Math.max(0, Math.sin(time * 5 - i * 0.8))
        ar.mat.opacity = 0.28 + w * 0.72
        ar.holder.children[0].scale.setScalar(0.72 + w * 0.2)
      }
      pad.visible = true
      pad.position.set(a.x - dir.x * stop - origin.x, floorY - origin.y, a.z - dir.z * stop - origin.z)
      const pulse = 1 + Math.sin(time * 4) * 0.08
      pad.scale.setScalar(pulse)
      pad.material.opacity = 0.5 + Math.sin(time * 4) * 0.25
    } else {
      for (const ar of arrows) ar.holder.visible = false
      pad.visible = false
    }

    // --- screen badge + look hint ---
    proj.set(a.x, a.y + 0.42 + Math.abs(Math.sin(time * 4)) * 0.1, a.z).project(camera)
    const onScreen = proj.z < 1 && Math.abs(proj.x) < 0.92 && Math.abs(proj.y) < 0.9
    if (onScreen && dist <= 14) {
      mark.style.left = `${(proj.x * 0.5 + 0.5) * window.innerWidth}px`
      mark.style.top = `${(-proj.y * 0.5 + 0.5) * window.innerHeight}px`
      mark.classList.add('on')
      lookEl.textContent = ''
    } else {
      mark.classList.remove('on')
      camera.getWorldDirection(fwd)
      vA.copy(a).sub(camera.position)
      const ahead = vA.x * fwd.x + vA.z * fwd.z
      const right = vA.x * -fwd.z + vA.z * fwd.x // fwd x up: > 0 = the target is to the player's right
      lookEl.textContent = ahead < 0 && Math.abs(right) < Math.abs(ahead) ? 'Turn around' : right > 0 ? 'Look right >' : '< Look left'
    }
  }

  return {
    get active() {
      return active
    },
    begin,
    end,
    skip,
    finish,
    update,
    dispose() {
      window.removeEventListener('keydown', onKey)
      card.remove()
      mark.remove()
      parent.remove(g)
    },
  }
}
