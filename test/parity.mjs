// node test/parity.mjs [name...] — GPU backend must match the software backend (needs Playwright + Chromium)
// The two antialias differently, so scenes full of pixel-thin lines differ per pixel by design; averaged over 4x4 blocks they must agree
import { createServer } from 'node:http'
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright'),
  R = new URL('..', import.meta.url).pathname
const srv = createServer((q, r) => {
  if (q.url === '/') {
    r.setHeader('content-type', 'text/html')
    return r.end('<body>')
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
}).listen(+process.env.PORT || 8140)
const b = await chromium.launch({
    args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  }),
  g = await b.newPage()
g.on('pageerror', e => console.log(e.message))
await g.goto('http://localhost:' + (process.env.PORT || 8140) + '/')
let bad = 0
const only = process.argv.slice(2)
for (const f of [
  ...readdirSync(R + 'examples'),
  ...readdirSync(R + 'examples/showcase').map(f => 'showcase/' + f),
].filter(f => f.endsWith('.og') && (!only.length || only.some(o => f.includes(o))))) {
  const r = await g.evaluate(
    async ([src, js]) => {
      const { ogee } = await import('/src/ogee.js')
      const px = [],
        W = 640,
        H = 400
      for (const backend of ['cpu', 'gpu']) {
        const c = document.createElement('canvas')
        const s = await ogee(c, src, { backend, width: W, height: H, manual: 1, wasm: '/dist/ogee.wasm', gpuMotion: 4 })
        if (js) (await import(js)).default(s, { demo: 1 })
        s.draw(0)
        s.on?.(1.7, 1 / 60)
        s.draw(1.7)
        const d = document.createElement('canvas')
        d.width = W
        d.height = H
        const x = d.getContext('2d')
        x.drawImage(c, 0, 0)
        px.push(x.getImageData(0, 0, W, H).data)
        ;(window.K ??= {})[backend] = d.toDataURL()
        s.stop()
      }
      let e = 0
      for (let i = 0; i < px[0].length; i++) if (i % 4 !== 3) e += (px[0][i] - px[1][i]) ** 2
      const B = 4
      let q = 0
      for (let y = 0; y < H; y += B)
        for (let x = 0; x < W; x += B)
          for (let k = 0; k < 3; k++) {
            let s = 0
            for (let v = 0; v < B; v++)
              for (let u = 0; u < B; u++) {
                const i = 4 * ((y + v) * W + x + u) + k
                s += px[0][i] - px[1][i]
              }
            q += (s / B / B) ** 2
          }
      return {
        psnr: 10 * Math.log10(255 ** 2 / (e / (W * H * 3) || 1e-9)),
        area: 10 * Math.log10(255 ** 2 / (q / ((W * H * 3) / B / B) || 1e-9)),
        K,
      }
    },
    [
      readFileSync(R + 'examples/' + f, 'utf8'),
      existsSync(R + 'examples/' + f.replace('.og', '.js')) ? '/examples/' + f.replace('.og', '.js') : null,
    ],
  )
  const ok = r.psnr > 24 && r.area > 34
  bad += !ok
  console.log(
    ok ? 'ok  ' : 'FAIL',
    f.padEnd(22),
    `${r.psnr.toFixed(1)} dB per pixel, ${r.area.toFixed(1)} dB per 4x4 block`,
  )
  if (process.env.OUT)
    for (const k in r.K)
      writeFileSync(
        `${process.env.OUT}/par_${f.replace('/', '_')}_${k}.png`,
        Buffer.from(r.K[k].split(',')[1], 'base64'),
      )
}
await b.close()
srv.close()
process.exit(bad ? 1 : 0)
