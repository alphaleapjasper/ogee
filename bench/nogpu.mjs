// Stock headless Chromium, no flags, no GPU: does the page show anything?
import { serve } from './server.mjs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright')
const s = serve(8151),
  b = await chromium.launch({
    args: process.argv[2] === 'off' ? ['--disable-gpu', '--disable-software-rasterizer'] : [],
  })
console.log(b.version())
for (const p of ['three', 'ogee']) {
  const g = await b.newPage({ viewport: { width: 390, height: 700 } }),
    e = []
  g.on('pageerror', x => e.push(x.message))
  await g.goto(`http://localhost:8151/${p}.html`)
  await g.waitForTimeout(1500)
  const im = await g.screenshot({ path: `bench/out/nogpu-${p}.png` })
  console.log(
    JSON.stringify({
      page: p,
      pngBytes: im.length,
      errors: e.slice(0, 2),
      webgl2: await g.evaluate(() => {
        const x = document.createElement('canvas').getContext('webgl2')
        return x
          ? x.getParameter(x.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? x.RENDERER)
          : null
      }),
    }),
  )
}
await b.close()
s.close()
