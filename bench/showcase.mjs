// Runs the real originals (fetched by bench/originals.mjs) and the Ogee scenes in examples/ through one harness.
// The page is not modified: requestAnimationFrame is wrapped from outside, and after each frame a 1-pixel readback forces the GPU driver to finish.
// The browser runs uncapped, so ms = time per finished frame. cpu = CPU time per frame over all browser processes. main = script time on the main thread.
// node bench/showcase.mjs [s=flight,globe] [w=ogee,orig] [r=3] [port=8140] [shot=1] [o=file.json] [sec=4]
import { createServer } from 'node:http'
import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright')
const HERE = fileURLToPath(new URL('.', import.meta.url)),
  ROOT = fileURLToPath(new URL('..', import.meta.url)),
  ORIG = process.env.ORIG || HERE + '.cache/orig/',
  OUT = HERE + 'out/showcase/'
mkdirSync(OUT, { recursive: true })
const A = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))),
  W = +(A.w1 || 1280),
  H = +(A.h1 || 720),
  REP = +(A.r || 1),
  SEC = +(A.sec || 4),
  port = +(A.port || 8140),
  L = JSON.parse(readFileSync(ROOT + 'examples/showcase/showcase.json')).filter(
    e => !A.s || A.s.split(',').includes(e.name),
  ),
  who = (A.w || 'orig,ogee').split(',')
const T = {
    js: 'text/javascript',
    mjs: 'text/javascript',
    wasm: 'application/wasm',
    html: 'text/html',
    css: 'text/css',
    png: 'image/png',
    jpg: 'image/jpeg',
    svg: 'image/svg+xml',
    json: 'application/json',
    glb: 'model/gltf-binary',
    mp3: 'audio/mpeg',
  },
  C = {}
const file = u => {
  u = decodeURIComponent(u.split(/[?#]/)[0])
  if (u.endsWith('/')) u += 'index.html'
  if (u.startsWith('/orig/')) return ORIG + u.slice(6)
  const f = ROOT + u.slice(1)
  return !existsSync(f) && cur?.orig?.root ? ORIG + cur.orig.root + u : f
}
let cur = null
const gz = p =>
  (C[p] ??= (b => (/\.(png|jpe?g|mp3|woff2?)$/.test(p) ? [b, 0] : [gzipSync(b, { level: 9 }), 1]))(readFileSync(p)))
const srv = createServer((q, r) => {
  const p = file(q.url)
  if (!existsSync(p) || statSync(p).isDirectory()) {
    r.statusCode = 404
    return r.end()
  }
  const [b, z] = gz(p)
  r.setHeader('content-type', T[p.split('.').pop()] || 'application/octet-stream')
  if (z) r.setHeader('content-encoding', 'gzip')
  r.setHeader('content-length', b.length)
  r.setHeader('accept-ranges', 'none')
  r.setHeader('cache-control', 'max-age=600')
  r.end(b)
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
const hook = () => {
  const F = (window.__f = []),
    raf = window.requestAnimationFrame.bind(window),
    gls = [],
    px = new Uint8Array(4)
  window.__draws = 0
  const G = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (k, ...a) {
    const c = G.call(this, k, ...a)
    if (c && /webgl/.test(k) && !gls.includes(c) && this.width * this.height > 1000) gls.push(c)
    return c
  }
  for (const P of [WebGLRenderingContext, WebGL2RenderingContext])
    for (const m of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'])
      if (P.prototype[m]) {
        const f = P.prototype[m]
        P.prototype[m] = function (...a) {
          window.__draws++
          return f.apply(this, a)
        }
      }
  const put = CanvasRenderingContext2D.prototype.putImageData
  CanvasRenderingContext2D.prototype.putImageData = function (...a) {
    window.__draws++
    window.__first ??= performance.now()
    return put.apply(this, a)
  }
  window.requestAnimationFrame = cb =>
    raf(now => {
      const d0 = window.__draws,
        a = performance.now()
      cb(now)
      const j = performance.now()
      if (window.__draws > d0) {
        for (const g of gls) {
          g.bindFramebuffer(g.FRAMEBUFFER, null)
          g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px)
        }
        const e = performance.now()
        F.push([e - a, j - a, window.__draws - d0])
        window.__first ??= e
      }
    })
}
const args = [
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-frame-rate-limit',
    '--disable-gpu-vsync',
    '--autoplay-policy=no-user-gesture-required',
  ],
  med = a => [...a].sort((x, y) => x - y)[a.length >> 1],
  out = []
for (const e of L)
  for (let rep = 0; rep < REP; rep++)
    for (const k of who) {
      if (k === 'orig' && !e.orig) continue
      cur = e
      const sb = await chromium.launchServer({ args }),
        b = await chromium.connect(sb.wsEndpoint()),
        pid = sb.process().pid,
        pg = await b.newPage({ viewport: { width: W, height: H } })
      let bytes = 0,
        reqs = 0,
        last = 0
      const seen = new Set()
      const t0 = Date.now(),
        by = {}
      pg.on('pageerror', x => A.v && console.error(k, e.name, x.message.slice(0, 300)))
      if (A.v) pg.on('console', m => console.error('console', m.text().slice(0, 200)))
      await pg.route('**/*', async r => {
        const u = r.request().url()
        if (u.startsWith(`http://localhost:${port}/`) || /^(data|blob):/.test(u)) return r.continue()
        const m = (e.orig.route || []).find(([s]) => u.includes(s))
        return m ? r.fulfill({ path: ORIG + m[1], contentType: 'text/javascript' }) : r.abort()
      })
      pg.on('response', r => {
        const u = r.url()
        if (r.status() !== 200 || /^(data|blob):/.test(u) || seen.has(u)) return
        seen.add(u)
        reqs++
        last = Date.now() - t0
        const p = u.startsWith('http://localhost')
            ? file(new URL(u).pathname)
            : ORIG + (e.orig.route || []).find(([s]) => u.includes(s))[1],
          n = gz(p)[0].length
        if (/favicon/.test(u)) return
        bytes += n
        const x = p.split('.').pop()
        by[x] = (by[x] || 0) + n
      })
      await pg.addInitScript(hook)
      const url =
        k === 'orig' ? `/orig/${e.orig.page}` : `/bench/ogee.html?${e.name}${A.cores ? '&cores=' + A.cores : ''}`
      await pg.goto(`http://localhost:${port}${url}`, { waitUntil: 'load', timeout: 60000 })
      await pg.waitForFunction(() => (window.S?.stats.frames ?? window.__f.length) > 3, null, { timeout: 90000 })
      if (k === 'orig' && e.orig.wait) await pg.waitForTimeout(e.orig.wait)
      if (k === 'orig' && e.orig.js) await pg.evaluate(e.orig.js)
      await pg.waitForTimeout(k === 'orig' ? (e.orig.settle ?? 1500) : 600)
      const cnt = () =>
          pg.evaluate(() => [window.S?.stats.frames ?? window.__f.length, performance.now(), window.__f.length]),
        c0 = tree(pid),
        [n0, s0, k0] = await cnt()
      await pg.waitForTimeout(SEC * 1000)
      const [n1, s1] = await cnt(),
        c1 = tree(pid),
        N = n1 - n0,
        f = await pg.evaluate(n => window.__f.slice(n), k0)
      const o = {
        name: e.name,
        who: k,
        ms: +((s1 - s0) / N).toFixed(1),
        main: +(f.reduce((s, x) => s + x[1], 0) / N).toFixed(2),
        cpu: +((c1 - c0) / N).toFixed(1),
        frames: N,
        fps: +((N / (s1 - s0)) * 1000).toFixed(1),
        draws: med(f.map(x => x[2])),
        first: +(await pg.evaluate(() => window.__first)).toFixed(0),
        kb: +(bytes / 1000).toFixed(1),
        reqs,
        by,
      }
      if (A.shot && !rep) await pg.screenshot({ path: `${OUT}${e.name}-${k}.png` })
      out.push(o)
      console.log(JSON.stringify(o))
      await b.close()
      await sb.close()
    }
if (REP > 1) {
  const M = []
  for (const e of L)
    for (const k of who) {
      const q = out.filter(o => o.name === e.name && o.who === k)
      if (q.length)
        M.push({
          ...q[0],
          runs: q.length,
          ...Object.fromEntries(['ms', 'main', 'cpu', 'fps', 'draws', 'first'].map(x => [x, med(q.map(o => o[x]))])),
        })
    }
  out.length = 0
  out.push(...M)
  console.log('median of ' + REP)
  M.forEach(m => console.log(JSON.stringify(m)))
}
srv.close()
if (A.o) writeFileSync(A.o, JSON.stringify(out, null, 1))
