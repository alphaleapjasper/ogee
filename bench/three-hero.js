// smallest honest three.js page for the hero scene (named imports, tree-shaken, minified)
import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Color,
  HemisphereLight,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  TorusGeometry,
  SphereGeometry,
  NeutralToneMapping,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
const cv = document.getElementById('c'),
  r = new WebGLRenderer({ canvas: cv, antialias: true }),
  s = new Scene(),
  c = new PerspectiveCamera(40, 1, 0.1, 100),
  D = Math.PI / 180
r.setPixelRatio(Math.min(devicePixelRatio, 2))
r.toneMapping = NeutralToneMapping
r.shadowMap.enabled = true
s.background = new Color('#20242c')
s.add(new HemisphereLight('#cfe0ff', '#998877', Math.PI))
const l = new DirectionalLight('#fff', 3)
l.position.set(3, 5, 2)
l.castShadow = true
l.shadow.mapSize.set(1024, 1024)
Object.assign(l.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 })
l.shadow.normalBias = 0.02
s.add(l)
c.position.set(3, 2, 5)
c.lookAt(0, 0.6, 0)
const add = (g, color, roughness, x, y, z) => {
  const m = new Mesh(g, new MeshStandardMaterial({ color, roughness }))
  m.position.set(x, y, z)
  m.castShadow = m.receiveShadow = true
  s.add(m)
  return m
}
const p = add(new PlaneGeometry(30, 30), '#ddd', 0.9, 0, 0, 0)
p.rotation.x = -Math.PI / 2
p.castShadow = false
const a = add(new TorusGeometry(0.7, 0.28, 32, 96), '#f52', 0.35, 0, 1, 0)
add(new SphereGeometry(0.4, 48, 24), '#28f', 0.2, 1.4, 0.4, 0.5)
const b = add(new RoundedBoxGeometry(0.8, 0.8, 0.8, 4, 0.1), '#3c7', 0.5, -1.5, 0.4, 0.3)
const fit = () => {
  const w = cv.clientWidth,
    h = cv.clientHeight
  r.setSize(w, h, false)
  c.aspect = w / h
  c.updateProjectionMatrix()
}
addEventListener('resize', fit)
fit()
r.setAnimationLoop(ms => {
  const t = ms / 1000
  a.rotation.set(Math.PI / 2 + t * 30 * D, t * 50 * D, 0, 'YXZ')
  b.rotation.y = t * 20 * D
  r.render(s, c)
})
