// Hand-held kit: the taser and soda models (for the wall dock and the
// first-person viewmodel), the held ID card / boarding pass, and the taser's
// electric arc (a jagged chain of glowing segments re-rolled every frame).
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { neon } from '../propkit.js'
import { rbox } from '../lobby/kit.js'

const mat = (color, roughness = 0.45, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness })

// Yellow-and-black stun gun, muzzle along -Z (viewmodel convention), ~0.24 m long.
export function buildTaser() {
  const g = new Group()
  const yellow = mat('#ffcf1a', 0.4)
  const black = mat('#15161b', 0.55)
  const add = (geo, m, x, y, z, rx = 0) => {
    const o = new Mesh(geo, m)
    o.position.set(x, y, z)
    o.rotation.x = rx
    o.castShadow = true
    g.add(o)
    return o
  }
  add(rbox(0.06, 0.07, 0.2, 0.02), yellow, 0, 0, 0)
  add(rbox(0.065, 0.03, 0.12, 0.01), black, 0, 0.04, 0.02)
  add(rbox(0.05, 0.12, 0.06, 0.015), black, 0, -0.08, 0.06, -0.25) // grip
  add(rbox(0.055, 0.05, 0.05, 0.01), black, 0, -0.005, -0.115) // cartridge
  for (const x of [-0.014, 0.014]) add(new BoxGeometry(0.006, 0.006, 0.02), mat('#c9ced8', 0.3, 0.9), x, 0.008, -0.145)
  add(new BoxGeometry(0.02, 0.04, 0.01), black, 0, -0.04, 0.0) // trigger guard
  const ledMat = neon('#4dff7a', 3)
  ledMat.userData.unique = true
  add(new BoxGeometry(0.012, 0.004, 0.012), ledMat, 0, 0.057, 0.05)
  g.userData.led = ledMat
  g.userData.muzzle = new Vector3(0, 0.008, -0.16)
  return g
}

export function buildSoda() {
  const g = new Group()
  const body = new Mesh(new CylinderGeometry(0.033, 0.033, 0.12, 20), mat('#e3232f', 0.3, 0.4))
  g.add(body)
  const top = new Mesh(new CylinderGeometry(0.03, 0.033, 0.012, 20), mat('#c9ced8', 0.25, 0.9))
  top.position.y = 0.066
  g.add(top)
  const band = new Mesh(new CylinderGeometry(0.0335, 0.0335, 0.03, 20), mat('#ffffff', 0.4))
  band.position.y = 0.01
  g.add(band)
  return g
}

// A hand-sized wooden crucifix with brass caps, a cord loop and a small stone at the crossing
// that glows while it is ready. Origin at the crossing; ~0.2 m tall.
export function buildCrucifix() {
  const g = new Group()
  const wood = mat('#4a2c18', 0.7)
  const edge = mat('#2a180d', 0.8)
  const brass = mat('#d1a64c', 0.3, 0.9)
  const add = (geo, m, x, y, z) => {
    const o = new Mesh(geo, m)
    o.position.set(x, y, z)
    o.castShadow = true
    g.add(o)
    return o
  }
  add(rbox(0.03, 0.2, 0.018, 0.005), wood, 0, -0.035, 0)
  add(rbox(0.125, 0.03, 0.018, 0.005), wood, 0, 0, 0)
  // A darker inlay down both beams, front and back.
  for (const z of [-0.0095, 0.0095]) {
    add(new BoxGeometry(0.012, 0.17, 0.002), edge, 0, -0.035, z)
    add(new BoxGeometry(0.1, 0.012, 0.002), edge, 0, 0, z)
  }
  // Brass caps on the four ends.
  add(rbox(0.034, 0.014, 0.022, 0.003), brass, 0, 0.066, 0)
  add(rbox(0.034, 0.014, 0.022, 0.003), brass, 0, -0.136, 0)
  add(rbox(0.014, 0.034, 0.022, 0.003), brass, -0.064, 0, 0)
  add(rbox(0.014, 0.034, 0.022, 0.003), brass, 0.064, 0, 0)
  // The boss at the crossing with its stone.
  const boss = add(new CylinderGeometry(0.02, 0.02, 0.024, 16), brass, 0, 0, 0)
  boss.rotation.x = Math.PI / 2
  const gemMat = neon('#ffd98a', 2.4)
  gemMat.userData.unique = true
  for (const z of [-0.013, 0.013]) {
    const gem = add(new CylinderGeometry(0.011, 0.011, 0.004, 12), gemMat, 0, 0, z)
    gem.rotation.x = Math.PI / 2
    gem.castShadow = false
  }
  // A cord loop through the top cap.
  for (const [x, r] of [[-0.012, 0.35], [0.012, -0.35]]) {
    const cord = add(new CylinderGeometry(0.0022, 0.0022, 0.06, 6), mat('#1a1410', 0.9), x, 0.1, 0)
    cord.rotation.z = r
  }
  g.userData.gem = gemMat
  return g
}

// A red dry-powder extinguisher: tank, valve block with a squeeze lever and gauge, and a
// short hose to a black horn. The horn points along -Z; origin at the middle of the tank.
export function buildExtinguisher() {
  const g = new Group()
  const red = mat('#d3222a', 0.35, 0.3)
  const black = mat('#141518', 0.6)
  const steel = mat('#c9ced8', 0.3, 0.9)
  const add = (geo, m, x, y, z, rx = 0, rz = 0) => {
    const o = new Mesh(geo, m)
    o.position.set(x, y, z)
    o.rotation.set(rx, 0, rz)
    o.castShadow = true
    g.add(o)
    return o
  }
  add(new CylinderGeometry(0.055, 0.055, 0.3, 20), red, 0, 0, 0)
  add(new CylinderGeometry(0.03, 0.055, 0.04, 20), red, 0, 0.17, 0) // shoulder
  add(new CylinderGeometry(0.058, 0.058, 0.02, 20), black, 0, -0.15, 0) // foot ring
  add(new CylinderGeometry(0.0565, 0.0565, 0.09, 20), mat('#f4f1e6', 0.5), 0, 0.02, 0) // label band
  add(new BoxGeometry(0.06, 0.03, 0.002), mat('#ffcf1a', 0.5), 0, 0.03, 0.0566)
  add(new BoxGeometry(0.06, 0.012, 0.002), black, 0, 0.0, 0.0566)
  add(new CylinderGeometry(0.02, 0.022, 0.05, 12), steel, 0, 0.215, 0) // valve block
  add(new BoxGeometry(0.018, 0.012, 0.13), black, 0, 0.25, 0.03, -0.12) // carry handle
  add(new BoxGeometry(0.016, 0.01, 0.12), red, 0, 0.275, 0.03, -0.3) // squeeze lever
  const gauge = add(new CylinderGeometry(0.016, 0.016, 0.012, 14), steel, 0.026, 0.215, 0, 0, Math.PI / 2)
  gauge.castShadow = false
  add(new CylinderGeometry(0.012, 0.012, 0.003, 12), neon('#4dff7a', 1.6), 0.033, 0.215, 0, 0, Math.PI / 2).castShadow = false
  // Hose: out of the valve, down the side, forward to the horn.
  add(new CylinderGeometry(0.008, 0.008, 0.05, 8), black, -0.03, 0.2, -0.01, 0, Math.PI / 2.4)
  add(new CylinderGeometry(0.008, 0.008, 0.16, 8), black, -0.062, 0.12, -0.02, 0.15, 0)
  add(new CylinderGeometry(0.008, 0.008, 0.1, 8), black, -0.062, 0.04, -0.07, Math.PI / 2.2, 0)
  const horn = add(new CylinderGeometry(0.03, 0.012, 0.11, 14, 1, true), black, -0.062, 0.03, -0.17, Math.PI / 2, 0)
  horn.material = horn.material.clone()
  horn.material.side = 2
  g.userData.nozzle = new Vector3(-0.062, 0.03, -0.23)
  return g
}

// A flat card in the hand showing `canvas`.
export function buildHeldPaper(w, h) {
  const t = new CanvasTexture(document.createElement('canvas'))
  t.colorSpace = SRGBColorSpace
  const m = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: t, roughness: 0.5 }))
  return {
    mesh: m,
    setCanvas(c) {
      m.material.map.dispose()
      const nt = new CanvasTexture(c)
      nt.colorSpace = SRGBColorSpace
      m.material.map = nt
      m.material.needsUpdate = true
    },
  }
}

// First-person viewmodel parented to the camera: the equipped item bobs with
// the walk and kicks back when used; held paperwork sits low on the left.
export function createViewmodel(camera) {
  const root = new Group()
  root.name = 'viewmodel'
  camera.add(root)
  const taser = buildTaser()
  taser.scale.setScalar(0.62)
  taser.position.set(0.17, -0.15, -0.36)
  taser.rotation.set(0.05, 0.08, 0)
  root.add(taser)
  const soda = buildSoda()
  soda.scale.setScalar(0.8)
  soda.position.set(0.17, -0.15, -0.36)
  soda.rotation.set(0.15, 0, -0.1)
  root.add(soda)
  const id = buildHeldPaper(0.16, 0.1)
  id.mesh.position.set(-0.2, -0.18, -0.4)
  id.mesh.rotation.set(-0.6, 0.35, 0.1)
  root.add(id.mesh)
  const pass = buildHeldPaper(0.2, 0.08)
  pass.mesh.position.set(-0.19, -0.17, -0.4)
  pass.mesh.rotation.set(-0.55, 0.3, 0.08)
  root.add(pass.mesh)
  const cross = buildCrucifix()
  cross.scale.setScalar(0.72)
  cross.position.set(0.17, -0.105, -0.36)
  cross.rotation.set(-0.12, -0.25, 0.05)
  root.add(cross)
  const ext = buildExtinguisher()
  ext.scale.setScalar(0.42)
  ext.position.set(0.19, -0.15, -0.42)
  ext.rotation.set(0.1, 0.25, 0)
  root.add(ext)
  for (const o of [taser, soda, cross, ext, id.mesh, pass.mesh]) o.visible = false
  const rest = { taser: taser.position.clone(), soda: soda.position.clone(), cross: cross.position.clone(), ext: ext.position.clone() }
  let glow = 1
  let bob = 0
  let shakeT = 0
  let kick = 0
  let raise = 0
  let drink = 0
  return {
    root,
    taser,
    id,
    pass,
    muzzleWorld(out) {
      return taser.localToWorld(out.copy(taser.userData.muzzle))
    },
    nozzleWorld(out) {
      return ext.localToWorld(out.copy(ext.userData.nozzle))
    },
    set({ equipped, holding, visible }) {
      root.visible = visible
      taser.visible = equipped === 'taser'
      soda.visible = equipped === 'soda'
      cross.visible = equipped === 'crucifix'
      ext.visible = equipped === 'ext'
      id.mesh.visible = holding === 'id'
      pass.mesh.visible = holding === 'pass'
    },
    kick() {
      kick = 1
    },
    drink() {
      drink = 1
    },
    // Swap-in: items rise from below the frame.
    raise() {
      raise = 1
    },
    // tremor 0..1: shaking hands (fear); lower 0..1: the hands drop out of frame (collapse).
    update(dt, speed, ready, tremor = 0, lower = 0, crossReady = true, spraying = false) {
      bob += dt * (2 + speed * 1.2)
      shakeT += dt
      const amp = Math.min(1, speed / 5) * 0.012
      kick = Math.max(0, kick - dt * 5)
      raise = Math.max(0, raise - dt * 4)
      drink = Math.max(0, drink - dt * 0.7)
      // Two detuned sines per axis: an uneven, human tremble rather than a buzz.
      const tx = (Math.sin(shakeT * 31) * 0.6 + Math.sin(shakeT * 47.3 + 1.3) * 0.4) * tremor * 0.0055
      const ty = (Math.sin(shakeT * 37.1 + 0.7) * 0.6 + Math.sin(shakeT * 53.9) * 0.4) * tremor * 0.0045
      const by = Math.abs(Math.sin(bob)) * amp - raise * 0.25 + ty - lower * 0.5
      const bx = Math.cos(bob) * amp + tx
      taser.position.set(rest.taser.x + bx, rest.taser.y + by + kick * 0.03, rest.taser.z + kick * 0.06)
      taser.rotation.x = 0.05 + kick * 0.5
      const d = drink > 0 ? Math.sin(Math.min(1, (1 - drink) * 1.6) * Math.PI) : 0
      soda.position.set(rest.soda.x + bx - d * 0.16, rest.soda.y + by + d * 0.16, rest.soda.z + d * 0.18)
      soda.rotation.set(0.15 + d * 1.3, 0, -0.1 + d * 0.4)
      taser.userData.led.color.set(ready ? '#4dff7a' : '#ff8a1e').multiplyScalar(3)
      // The crucifix is thrust up and forward when used; its stone is dark while it recovers.
      const th = Math.sin(Math.min(1, kick) * Math.PI * 0.5)
      cross.position.set(rest.cross.x + bx - th * 0.06, rest.cross.y + by + th * 0.1, rest.cross.z - th * 0.1)
      cross.rotation.set(-0.12 - th * 0.35, -0.25 + th * 0.2, 0.05 + Math.sin(bob * 0.5) * 0.02)
      // The extinguisher bucks in the hands while it is going.
      const sp = spraying ? 1 : 0
      ext.position.set(rest.ext.x + bx + sp * Math.sin(shakeT * 61) * 0.004, rest.ext.y + by + sp * (0.03 + Math.sin(shakeT * 47) * 0.004), rest.ext.z + sp * 0.03)
      ext.rotation.set(0.1 - sp * 0.12, 0.25, sp * Math.sin(shakeT * 53) * 0.02)
      glow += ((crossReady ? 1 : 0.08) - glow) * Math.min(1, dt * 6)
      cross.userData.gem.color.setRGB(1, 0.82, 0.5).multiplyScalar((2.2 + Math.sin(shakeT * 3) * 0.5 + th * 6) * glow)
    },
  }
}

// Electric arc between two world points: 12 jagged segments with a bright core
// and a soft additive glow, plus a blue point light at the impact.
export function createArc(scene) {
  const group = new Group()
  group.visible = false
  scene.add(group)
  const coreMat = new MeshBasicMaterial({ color: '#e8fbff', transparent: true, blending: AdditiveBlending, depthWrite: false })
  const glowMat = new MeshBasicMaterial({ color: '#3fb6ff', transparent: true, opacity: 0.45, blending: AdditiveBlending, depthWrite: false })
  const unit = new BoxGeometry(1, 1, 1)
  unit.translate(0, 0, 0.5)
  const N = 12
  const segs = []
  for (let i = 0; i < N; i++) {
    const core = new Mesh(unit, coreMat)
    const glowM = new Mesh(unit, glowMat)
    group.add(core, glowM)
    segs.push({ core, glow: glowM })
  }
  const light = new PointLight('#6fd0ff', 0, 6, 2)
  scene.add(light)
  const a = new Vector3()
  const b = new Vector3()
  const pts = Array.from({ length: N + 1 }, () => new Vector3())
  const dir = new Vector3()
  const side = new Vector3()
  const up = new Vector3()
  let life = 0
  return {
    fire(from, to) {
      a.copy(from)
      b.copy(to)
      life = 0.28
      group.visible = true
    },
    update(dt) {
      if (life <= 0) {
        light.intensity = 0
        return
      }
      life -= dt
      if (life <= 0) {
        group.visible = false
        light.intensity = 0
        return
      }
      dir.subVectors(b, a)
      const len = dir.length()
      dir.normalize()
      side.set(-dir.z, 0, dir.x).normalize()
      up.crossVectors(dir, side)
      const jag = Math.min(0.12, len * 0.03)
      for (let i = 0; i <= N; i++) {
        const u = i / N
        pts[i].copy(a).addScaledVector(dir, len * u)
        if (i > 0 && i < N) {
          const k = Math.sin(u * Math.PI)
          pts[i].addScaledVector(side, (Math.random() - 0.5) * 2 * jag * k).addScaledVector(up, (Math.random() - 0.5) * 2 * jag * k)
        }
      }
      const flick = 0.6 + Math.random() * 0.4
      for (let i = 0; i < N; i++) {
        const s = segs[i]
        const l = pts[i].distanceTo(pts[i + 1])
        for (const [m, w] of [[s.core, 0.006], [s.glow, 0.028]]) {
          m.position.copy(pts[i])
          m.lookAt(pts[i + 1])
          m.scale.set(w, w, l)
        }
      }
      coreMat.opacity = flick
      glowMat.opacity = 0.45 * flick
      light.position.copy(b)
      light.intensity = 6 * flick
    },
  }
}
