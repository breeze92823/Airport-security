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
  for (const o of [taser, soda, id.mesh, pass.mesh]) o.visible = false
  const rest = { taser: taser.position.clone(), soda: soda.position.clone() }
  let bob = 0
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
    set({ equipped, holding, visible }) {
      root.visible = visible
      taser.visible = equipped === 'taser'
      soda.visible = equipped === 'soda'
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
    update(dt, speed, ready) {
      bob += dt * (2 + speed * 1.2)
      const amp = Math.min(1, speed / 5) * 0.012
      kick = Math.max(0, kick - dt * 5)
      raise = Math.max(0, raise - dt * 4)
      drink = Math.max(0, drink - dt * 0.7)
      const by = Math.abs(Math.sin(bob)) * amp - raise * 0.25
      const bx = Math.cos(bob) * amp
      taser.position.set(rest.taser.x + bx, rest.taser.y + by + kick * 0.03, rest.taser.z + kick * 0.06)
      taser.rotation.x = 0.05 + kick * 0.5
      const d = drink > 0 ? Math.sin(Math.min(1, (1 - drink) * 1.6) * Math.PI) : 0
      soda.position.set(rest.soda.x + bx - d * 0.16, rest.soda.y + by + d * 0.16, rest.soda.z + d * 0.18)
      soda.rotation.set(0.15 + d * 1.3, 0, -0.1 + d * 0.4)
      taser.userData.led.color.set(ready ? '#4dff7a' : '#ff8a1e').multiplyScalar(3)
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
