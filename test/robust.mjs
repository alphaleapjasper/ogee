// node test/robust.mjs — what happens when things go wrong in a real page (needs Playwright + Chromium)
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { html } from '../src/tools.js'
const { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright'),
  R = new URL('..', import.meta.url).pathname
let csp = '',
  wasm404 = false
const srv = createServer((q, r) => {
  const u = q.url.split('?')[0]
  if (csp) r.setHeader('content-security-policy', csp)
  if (u === '/single') {
    r.setHeader('content-type', 'text/html')
    return r.end(html(readFileSync(R + 'examples/town.og', 'utf8'), { opts: { backend: 'cpu', cores: 3 } }).html)
  }
  if (u === '/') {
    r.setHeader('content-type', 'text/html')
    return r.end('<body style="margin:0"><canvas id=c style="width:640px;height:400px;display:block"></canvas>')
  }
  const p = R + u
  if (!existsSync(p) || (wasm404 && u.endsWith('.wasm'))) {
    r.statusCode = 404
    return r.end('<html>not found')
  }
  r.setHeader(
    'content-type',
    p.endsWith('js') ? 'text/javascript' : p.endsWith('wasm') ? 'application/wasm' : 'text/plain',
  )
  r.end(readFileSync(p))
}).listen(8143)
const b = await chromium.launch({
  args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
let bad = 0
const T = (n, c, x) => {
  console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x))
  bad += !c
}
const page = async init => {
  const g = await b.newPage({ viewport: { width: 640, height: 400 } })
  g.errs = []
  g.on('pageerror', e => g.errs.push(e.message))
  if (init) await g.addInitScript(init)
  await g.goto('http://localhost:8143/')
  return g
}
const start = (g, src, o = {}) =>
    g.evaluate(
      async ([src, o]) => {
        try {
          const { ogee } = await import('/dist/ogee.js')
          window.S = await ogee(c, src, o)
          return { be: S.backend }
        } catch (e) {
          return { code: e.code, msg: e.message }
        }
      },
      [src, o],
    ),
  wait = (g, ms) => g.waitForTimeout(ms)
const shot = async g => (await g.screenshot()).toString('base64'),
  scene = 'cam 0 1 5 at 0 0 0\nvar x 0\nb: box 1 #e43 bev .1 rot 0 30+x 0\npln 20 #ddd pos 0 -1 0',
  town = readFileSync(R + 'examples/town.og', 'utf8')
{
  const g = await page(),
    r = await start(g, '/nope.ogb')
  T('missing scene: code fetch', r.code === 'fetch' && /404/.test(r.msg), r)
  const q = await start(g, '/README.md?.ogb')
  T('wrong file is not run', !!q.code || !!q.msg, q)
  await g.close()
}
{
  wasm404 = true
  const g = await page(),
    r = await start(g, scene)
  T('missing wasm: code fetch', r.code === 'fetch', r)
  wasm404 = false
  const q = await start(g, scene, { backend: 'cpu' })
  T('  and a retry works', q.be === 'cpu', q)
  await g.close()
}
{
  csp = "script-src 'self' 'unsafe-inline'"
  const g = await page(),
    r = await start(g, scene)
  T('CSP without wasm-unsafe-eval: code csp', r.code === 'csp', r)
  csp = "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'"
  const h = await page(),
    q = await start(h, scene, { backend: 'cpu' })
  T('  and with it, runs', q.be === 'cpu', q)
  csp = ''
  await g.close()
  await h.close()
}
{
  const g = await page(() => {
      WebAssembly.validate = () => false
    }),
    r = await start(g, scene)
  T('no SIMD: code unsupported', r.code === 'unsupported', r)
  await g.close()
}
{
  const g = await page(),
    r = await start(g, 'sph 1 #zz')
  T('source errors carry line and fix', /"line":1/.test(r.msg), r)
  await g.close()
}
{
  const g = await page(),
    r = await start(g, scene, { backend: 'gpu' })
  await wait(g, 300)
  const a = await shot(g)
  await g.evaluate(() => {
    const e = c.getContext('webgl2').getExtension('WEBGL_lose_context')
    window.E = e
    e.loseContext()
  })
  await wait(g, 200)
  await g.evaluate(() => {
    S.set('x', 5)
    E.restoreContext()
  })
  await wait(g, 400)
  await g.evaluate(() => S.set('x', 0))
  await wait(g, 400)
  const z = await shot(g)
  T('GPU context lost and restored: same picture, no errors', r.be === 'gpu' && a === z && !g.errs.length, g.errs)
  await g.close()
}
{
  const g = await page()
  await start(g, scene, { backend: 'cpu' })
  await wait(g, 300)
  const n = await g.evaluate(async () => {
    const { ogee } = await import('/dist/ogee.js')
    S.stop()
    let live = 0
    const m0 = performance.memory?.usedJSHeapSize
    for (let i = 0; i < 60; i++) {
      const v = document.createElement('canvas')
      v.style.cssText = 'width:64px;height:64px'
      document.body.append(v)
      const s = await ogee(v, 'sph 1 pos sin(t) 0 0', { backend: 'cpu' })
      await new Promise(r => requestAnimationFrame(r))
      s.stop()
      v.remove()
    }
    return live
  })
  T('60 scenes started and stopped', !g.errs.length, g.errs)
  await g.close()
}
{
  const g = await page(() => {
    let n = 0
    const r = requestAnimationFrame
    window.requestAnimationFrame = f => {
      n++
      return r(f)
    }
    window.__raf = () => {
      const k = n
      n = 0
      return k
    }
  })
  await start(g, scene, { backend: 'cpu' })
  await g.evaluate(() => {
    S.on = t => S.set('x', t * 20)
  })
  await wait(g, 1500)
  await g.evaluate(() => __raf())
  const t0 = Date.now()
  await wait(g, 1000)
  const n = await g.evaluate(() => __raf()),
    f = (n / (Date.now() - t0)) * 1000
  T('set() inside on() keeps one loop', f < 75, f)
  await g.evaluate(() => {
    S.on = null
  })
  let q = 1
  for (let i = 0; i < 10 && q; i++) {
    await g.evaluate(() => __raf())
    await wait(g, 500)
    q = await g.evaluate(() => __raf())
  }
  T('  and it sleeps when on() is removed', q === 0, q + ' frames in 500 ms, 5 s later')
  await g.close()
}
{
  const sz = { backend: 'cpu', width: 640, height: 400, adapt: false },
    g = await page()
  await start(g, town, { ...sz, manual: 1 })
  await g.evaluate(() => S.draw(2))
  const one = await shot(g)
  await g.close()
  const h = await page()
  await start(h, town.replace(/\bt\b/g, 'tt').replace(/^/, 'var tt 0\n'), { ...sz, cores: 3 })
  await wait(h, 200)
  for (let i = 0; i < 12; i++) {
    await h.evaluate(i => S.set('tt', 1 + i * 0.05), i)
    await wait(h, 60)
  }
  await h.evaluate(() => S.set('tt', 2))
  await wait(h, 500)
  const k = await h.evaluate(() => S.cores),
    many = await shot(h)
  T('3 cores draw the same picture as 1', k === 3 && one === many, { k, same: one === many })
  const f = await h.evaluate(() => S.stats.frames)
  await wait(h, 500)
  T('  and sleep when nothing moves', (await h.evaluate(() => S.stats.frames)) === f, 'still drawing')
  T('  no errors', !h.errs.length, h.errs)
  await h.close()
}
{
  const g = await page(() => {
    const W = Worker
    window.Worker = function () {
      throw Error('blocked')
    }
  })
  await start(g, town, { backend: 'cpu' })
  await wait(g, 900)
  const r = await g.evaluate(() => [S.cores, S.stats.frames])
  T('workers blocked: falls back to one core', r[0] === 1 && r[1] > 5 && !g.errs.length, [r, g.errs])
  await g.close()
}
{
  const g = await page()
  await start(g, scene.replace(/^/, '') + '\nsph .2 n 9000 pos rnd(6,4,6)', {
    backend: 'cpu',
    cores: 1,
    dpr: 3,
    minScale: 0.3,
  })
  await wait(g, 2500)
  const s1 = await g.evaluate(() => [S.stats.scale, S.stats.frames])
  await wait(g, 800)
  const s2 = await g.evaluate(() => [S.stats.scale, S.stats.frames, c.width])
  T('a slow still scene ends sharp and asleep', s2[1] === s1[1] && s2[2] === 1920, [s1, s2])
  await g.close()
}
{
  const g = await b.newPage({ viewport: { width: 640, height: 400 } })
  g.errs = []
  g.on('pageerror', e => g.errs.push(e.message))
  await g.goto('http://localhost:8143/single')
  await g.waitForFunction('typeof scene !== "undefined" && scene.stats.frames > 0')
  await wait(g, 1500)
  const r = await g.evaluate(() => [
    scene.cores,
    scene.stats.frames,
    scene.signal.aborted,
    scene.stop(),
    scene.signal.aborted,
  ])
  T('one-file page draws on 3 cores', r[0] === 3 && r[1] > 10 && !g.errs.length, [r, g.errs])
  T('  stop() aborts scene.signal', !r[2] && r[4], r)
  await g.close()
}
{
  const g = await page()
  const src =
    'var x 0\ncam 0 1 9 at 0 0 0\nbox 1 #e43 bev .1 n 6000 pos rnd(8,5,8) rot 0 30+x+i 0\npln 20 #ddd pos 0 -3 0'
  await start(g, src, { backend: 'cpu', cores: 3, dpr: 2, minScale: 0.45 })
  await g.evaluate(() => {
    S.on = t => S.set('x', t * 20)
  })
  await wait(g, 3000)
  const moving = await g.evaluate(() => [S.cores, S.stats.scale])
  await g.evaluate(() => {
    S.on = null
  })
  await wait(g, 2500)
  const a = await g.evaluate(() => [S.stats.frames, S.stats.scale])
  await wait(g, 2000)
  const z = await g.evaluate(() => [S.stats.frames, S.stats.scale])
  T(
    'several cores: sharpens once after motion, then sleeps',
    moving[0] === 3 && moving[1] < 1 && z[0] === a[0] && z[1] === 1,
    [moving, a, z],
  )
  await g.close()
}
await b.close()
srv.close()
console.log(bad ? bad + ' failed' : 'all passed')
process.exit(bad ? 1 : 0)
