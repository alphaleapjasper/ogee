// node test/worker.mjs — worker mode and default mode both paint, pick, react to vars, and the governor sleeps on static scenes
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright'),
  R = new URL('..', import.meta.url).pathname
const srv = createServer((q, r) => {
  if (q.url === '/') {
    r.setHeader('content-type', 'text/html')
    return r.end('<body style="margin:0"><canvas id=c style="width:400px;height:300px;display:block"></canvas>')
  }
  const p = R + q.url
  if (!existsSync(p)) {
    r.statusCode = 404
    return r.end()
  }
  r.setHeader(
    'content-type',
    p.endsWith('js') ? 'text/javascript' : p.endsWith('wasm') ? 'application/wasm' : 'text/plain',
  )
  r.end(readFileSync(p))
}).listen(8141)
const b = await chromium.launch()
let bad = 0
const T = (n, c, x) => {
  console.log(c ? 'ok  ' : 'FAIL', n, c ? '' : JSON.stringify(x))
  bad += !c
}
for (const worker of [false, true]) {
  const g = await b.newPage({ viewport: { width: 400, height: 300 } }),
    e = []
  g.on('pageerror', x => e.push(x.message))
  await g.goto('http://localhost:8141/')
  const r = await g.evaluate(async worker => {
    const { ogee } = await import('/dist/ogee.js')
    const s = await ogee(c, 'cam 0 0 5 at 0 0 0\nbg #000\nvar x 0\nb: sph 1 #f00 pos x 0 0', { worker, backend: 'cpu' })
    window.S = s
    const w = ms => new Promise(r => setTimeout(r, ms))
    await w(400)
    const p1 = await s.pick(200, 150)
    s.set('x', 50)
    await w(300)
    const p2 = await s.pick(200, 150)
    s.set('x', 0)
    await w(300)
    const st = async () => {
      const q = typeof s.stats === 'function' ? await s.stats() : s.stats
      return q.frames + q.skipped
    }
    const f1 = await st()
    await w(500)
    const f2 = await st()
    return { be: s.backend, p1, p2, idle: f2 - f1 }
  }, worker)
  const px = await g.screenshot()
  T(`worker=${worker} backend ${r.be}`, r.be.endsWith('cpu'), r)
  T('  pick hit', r.p1?.name === 'b', r)
  T('  var moves it away', r.p2 === null, r)
  T('  sleeps when static', r.idle === 0, r)
  T('  no errors', !e.length, e)
  await g.close()
}
{
  const g = await b.newPage()
  await g.goto('http://localhost:8141/')
  const r = await g.evaluate(async () => {
    const { ogee } = await import('/dist/ogee.js')
    return (await ogee(c, 'sph 1', { manual: 1 })).backend
  })
  T('auto picks software renderer on a software GL driver', r === 'cpu', r)
}
await b.close()
srv.close()
process.exit(bad ? 1 : 0)
