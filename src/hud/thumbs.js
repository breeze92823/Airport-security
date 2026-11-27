// Class portraits for the HUD: each class figure rendered once into a data URL
// with a throwaway renderer (disposed afterwards), so the windows show the
// real 3D outfits without shipping images.
import { ACESFilmicToneMapping, AmbientLight, DirectionalLight, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { CLASSES } from '../config.js'
import { buildFigure } from '../lobby/figure.js'

export function renderClassThumbs(w = 200, h = 250) {
  const out = {}
  let r = null
  try {
    r = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    r.setSize(w, h, false)
    r.setPixelRatio(1)
    r.outputColorSpace = SRGBColorSpace
    r.toneMapping = ACESFilmicToneMapping
    r.toneMappingExposure = 1.1
    const cam = new PerspectiveCamera(30, w / h, 0.1, 50)
    cam.position.set(1.5, 1.4, 4.7)
    cam.lookAt(0, 0.92, 0)
    for (const c of CLASSES) {
      const scene = new Scene()
      scene.add(new AmbientLight('#b8c8ff', 1.4))
      const key = new DirectionalLight('#ffffff', 2.6)
      key.position.set(2, 4, 5)
      const rim = new DirectionalLight('#5fd8ff', 2)
      rim.position.set(-3, 2, -3)
      scene.add(key, rim)
      const fig = buildFigure(c)
      fig.rotation.y = 0.35
      scene.add(fig)
      if (fig.userData.dog) {
        fig.userData.dog.position.set(0.7, 0, 0.5)
        fig.userData.dog.rotation.y = 0.5
        scene.add(fig.userData.dog)
      }
      r.render(scene, cam)
      out[c.id] = r.domElement.toDataURL('image/png')
    }
  } catch (err) {
    console.warn('[thumbs] could not render class portraits', err)
  } finally {
    r?.dispose()
    r?.forceContextLoss?.()
  }
  return out
}
