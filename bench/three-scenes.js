// The same scenes written the way an experienced three.js developer would, best-case settings (instancing, no env map).
import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Color,
  HemisphereLight,
  DirectionalLight,
  Mesh,
  InstancedMesh,
  MeshStandardMaterial,
  PlaneGeometry,
  TorusGeometry,
  SphereGeometry,
  BoxGeometry,
  Object3D,
  NeutralToneMapping,
  PCFShadowMap,
  BufferGeometryLoader,
  DynamicDrawUsage,
  SRGBColorSpace,
  Matrix4,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import suz from './scenes/suzanne.json'
const D = Math.PI / 180
const base = (cam, at, fov, bg, sh, sunv, hemi = ['#cfe0ff', '#998877']) => {
  const s = new Scene()
  s.background = new Color(bg)
  const c = new PerspectiveCamera(fov, 1, 0.1, 100)
  c.position.set(...cam)
  c.lookAt(...at)
  s.add(new HemisphereLight(hemi[0], hemi[1], Math.PI))
  const l = new DirectionalLight('#fff', 3)
  l.position.set(...sunv)
  if (sh) {
    l.castShadow = true
    l.shadow.mapSize.set(1024, 1024)
    const q = l.shadow.camera
    q.left = q.bottom = -4
    q.right = q.top = 4
    l.shadow.normalBias = 0.02
  }
  s.add(l)
  return { s, c }
}
const std = (color, roughness) => new MeshStandardMaterial({ color, roughness })
const obj = (s, g, m, x, y, z, sh = 1) => {
  const o = new Mesh(g, m)
  o.position.set(x, y, z)
  if (sh) {
    o.castShadow = true
    o.receiveShadow = true
  }
  s.add(o)
  return o
}
export const scenes = {
  hero() {
    const { s, c } = base([3, 2, 5], [0, 0.6, 0], 40, '#20242c', 1, [3, 5, 2])
    const p = obj(s, new PlaneGeometry(30, 30), std('#ddd', 0.9), 0, 0, 0)
    p.rotation.x = -Math.PI / 2
    p.castShadow = false
    const a = obj(s, new TorusGeometry(0.7, 0.28, 32, 96), std('#f52', 0.35), 0, 1, 0)
    obj(s, new SphereGeometry(0.4, 48, 24), std('#28f', 0.2), 1.4, 0.4, 0.5)
    const b = obj(s, new RoundedBoxGeometry(0.8, 0.8, 0.8, 4, 0.1), std('#3c7', 0.5), -1.5, 0.4, 0.3)
    a.rotation.order = 'YXZ'
    return {
      s,
      c,
      sh: 1,
      up(t) {
        a.rotation.set(Math.PI / 2 + t * 30 * D, t * 50 * D, 0)
        b.rotation.y = t * 20 * D
      },
    }
  },
  cubes(inst = 1) {
    const { s, c } = base([0, 14, 26], [0, 0, 0], 40, '#20242c', 0, [3, 5, 2])
    const g = new BoxGeometry(0.3, 0.3, 0.3),
      m = std('#fff', 0.5),
      N = 10000,
      col = new Color(),
      d = new Object3D()
    let M,
      L = []
    if (inst) {
      M = new InstancedMesh(g, m, N)
      M.instanceMatrix.setUsage(DynamicDrawUsage)
      for (let i = 0; i < N; i++) M.setColorAt(i, col.setHSL(i / N, 0.7, 0.6, SRGBColorSpace))
      s.add(M)
    } else
      for (let i = 0; i < N; i++) {
        const o = new Mesh(g, std(col.setHSL(i / N, 0.7, 0.6, SRGBColorSpace), 0.5))
        s.add(o)
        L.push(o)
      }
    return {
      s,
      c,
      up(t) {
        for (let i = 0; i < N; i++) {
          const o = inst ? d : L[i]
          o.position.set(((i % 100) - 49.5) * 0.4, Math.sin(t + i * 0.01), (Math.floor(i / 100) - 49.5) * 0.4)
          o.rotation.x = (t * 50 + i) * D
          if (inst) {
            d.updateMatrix()
            M.setMatrixAt(i, d.matrix)
          }
        }
        if (inst) M.instanceMatrix.needsUpdate = true
      },
    }
  },
  cubesNaive() {
    return scenes.cubes(0)
  },
  suzanne() {
    const { s, c } = base([0, 0, 18], [0, 0, 0], 60, '#fff', 0, [1, 2, 3], ['#fff', '#888'])
    const g = new BufferGeometryLoader().parse(suz)
    g.computeVertexNormals()
    const N = 1000,
      M = new InstancedMesh(g, std('#fff', 0.6), N),
      col = new Color(),
      d = new Object3D(),
      R = []
    let q = 1
    const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < N; i++) {
      R.push([rnd() * 40 - 20, rnd() * 40 - 20, rnd() * 40 - 20, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd()])
      M.setColorAt(i, col.setHSL(rnd(), 0.7, 0.6, SRGBColorSpace))
    }
    s.add(M)
    M.frustumCulled = false
    return {
      s,
      c,
      up(t) {
        for (let i = 0; i < N; i++) {
          const r = R[i]
          d.position.set(r[0], r[1], r[2])
          d.rotation.set(r[3], r[4] + t * 20 * D, r[5])
          d.scale.setScalar(r[6])
          d.updateMatrix()
          M.setMatrixAt(i, d.matrix)
        }
        M.instanceMatrix.needsUpdate = true
      },
    }
  },
  widget() {
    const { s, c } = base([0, 1.6, 5], [0, 0.55, 0], 35, '#f4f1ea', 1, [3, 5, 2])
    const p = obj(s, new PlaneGeometry(20, 20), std('#f4f1ea', 0.9), 0, 0, 0)
    p.rotation.x = -Math.PI / 2
    p.castShadow = false
    obj(s, new RoundedBoxGeometry(1.6, 1, 0.5, 4, 0.08), std('#234', 0.4), 0, 0.5, 0)
    const a = obj(s, new SphereGeometry(0.16, 32, 16), std('#f52', 0.3), 1.2, 0.16, 0)
    return {
      s,
      c,
      sh: 1,
      up(t) {
        a.position.y = 0.16 + Math.abs(Math.sin(t * 3)) * 0.4
      },
    }
  },
}
export function start(cv, name, w, h, dpr = 1) {
  const r = new WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'low-power' })
  r.setPixelRatio(dpr)
  r.setSize(w, h, false)
  r.toneMapping = NeutralToneMapping
  const q = scenes[name]()
  if (q.sh) {
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFShadowMap
  }
  q.c.aspect = w / h
  q.c.updateProjectionMatrix()
  return {
    r,
    draw(t) {
      q.up(t)
      r.render(q.s, q.c)
    },
    info: r.info,
    gl: r.getContext(),
  }
}
