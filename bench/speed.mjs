// Frame cost without a GPU: same scene, same pixels, headless Chromium (software GL = what a GPU-less device gets).
// Reports wall ms/frame and CPU ms/frame summed over every Chromium process (energy proxy).
import { createServer } from 'node:http'
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright')
const A = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))),
  W = +(A.w || 1280),
  H = +(A.h || 720),
  N = +(A.n || 60),
  scenes = (A.s || 'hero,widget,cubes,suzanne').split(','),
  libs = (A.l || 'three,ogee-cpu,ogee-gpu').split(','),
  port = +(A.port || 8130)
const T = { js: 'text/javascript', wasm: 'application/wasm', ogb: 'application/octet-stream' }
const srv = createServer((q, r) => {
  const p = new URL('out', import.meta.url).pathname + q.url
  if (q.url === '/') {
    r.setHeader('content-type', 'text/html')
    return r.end(
      `<body style="margin:0"><canvas id=c width=${W} height=${H} style="width:${W}px;height:${H}px"></canvas>`,
    )
  }
  if (!existsSync(p)) {
    r.statusCode = 404
    return r.end()
  }
  r.setHeader('content-type', T[p.split('.').pop()])
  r.end(readFileSync(p))
}).listen(port)
const tree = root => {
  const kids = {},
    cpu = {}
  for (const d of readdirSync('/proc'))
    if (/^\d+$/.test(d))
      try {
        const s = readFileSync(`/proc/${d}/stat`, 'utf8'),
          f = s.slice(s.lastIndexOf(')') + 2).split(' ')
        ;(kids[f[1]] ??= []).push(d)
        cpu[d] = (+f[11] + +f[12]) * 10
      } catch {}
  let t = 0
  const go = p => {
    t += cpu[p] || 0
    ;(kids[p] || []).forEach(go)
  }
  go(root)
  return t
}
const REP = +(A.r || 1),
  out = []
for (const sc of scenes)
  for (let rep = 0; rep < REP; rep++)
    for (const l of libs) {
      const srvb = await chromium.launchServer({
          args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
        }),
        b = await chromium.connect(srvb.wsEndpoint()),
        pid = srvb.process().pid
      const g = await b.newPage({ viewport: { width: W, height: H } })
      g.on('pageerror', e => console.error(e.message))
      await g.goto(`http://localhost:${port}/`)
      const init = await g.evaluate(
        async ([l, sc, W, H]) => {
          const cv = document.getElementById('c'),
            t0 = performance.now()
          if (l.startsWith('three')) {
            const m = await import('/three.js')
            const s = m.start(cv, sc === 'cubes' && l === 'three-naive' ? 'cubesNaive' : sc, W, H)
            const px = new Uint8Array(4),
              gl = s.gl
            window.fr = t => {
              s.draw(t)
              const j = performance.now()
              gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
              return j
            }
            window.dc = () => s.info.render.calls
          } else {
            const m = await import('/ogee.js')
            const s = await m.ogee(cv, `/${sc}.ogb`, {
              backend: l.slice(5),
              width: W,
              height: H,
              manual: 1,
              wasm: '/ogee.wasm',
            })
            const gl = s.backend === 'gpu' ? cv.getContext('webgl2') : null,
              px = new Uint8Array(4)
            window.S = s
            window.fr = t => {
              s.draw(t)
              const j = performance.now()
              gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
              return j
            }
            window.dc = () => s.stats.draws
          }
          window.fr(0)
          return performance.now() - t0
        },
        [l, sc, W, H],
      )
      const run = n =>
        g.evaluate(async n => {
          let js = 0,
            wl = 0
          for (let i = 0; i < n; i++) {
            const a = performance.now()
            js += window.fr(1 + i / 60) - a
            wl += performance.now() - a
            await new Promise(r => setTimeout(r))
          }
          return { js: js / n, wall: wl / n, dc: window.dc() }
        }, n)
      await run(Math.min(30, N))
      const c0 = tree(pid),
        r = await run(N),
        c1 = tree(pid)
      const o = {
        scene: sc,
        lib: l,
        init: +init.toFixed(0),
        wall: +r.wall.toFixed(2),
        fps: +(1000 / r.wall).toFixed(1),
        js: +r.js.toFixed(2),
        cpu: +((c1 - c0) / N).toFixed(1),
        draws: r.dc,
      }
      out.push(o)
      console.log(JSON.stringify(o))
      if (A.shot) await g.screenshot({ path: `bench/out/${sc}-${l}.png` })
      await b.close()
      await srvb.close()
    }
const med = a => a.sort((x, y) => x - y)[a.length >> 1],
  M = []
for (const sc of scenes)
  for (const l of libs) {
    const q = out.filter(o => o.scene === sc && o.lib === l),
      m = { scene: sc, lib: l, runs: q.length }
    for (const k of ['init', 'wall', 'js', 'cpu', 'draws']) m[k] = med(q.map(o => o[k]))
    M.push(m)
  }
if (REP > 1) {
  console.log('median of ' + REP)
  M.forEach(m => console.log(JSON.stringify(m)))
  out.length = 0
  out.push(...M)
}
srv.close()
if (A.o) writeFileSync(A.o, JSON.stringify(out, null, 1))
