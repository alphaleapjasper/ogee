// The moving picture at the top of the README, and the social preview card. Every pixel of the scenes is drawn by Ogee.
// node bench/hero.mjs   -> docs/hero.webp, docs/social.png   (needs Playwright and ffmpeg)
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright')
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FRAMES = ROOT + 'bench/out/hero/'
const FPS = 12
const COUNT = 48
const CARD_ONLY = process.argv[2] === 'card' // reuse the frames in bench/out/hero
const ORDER = 'drive voxels donut flight starship globe crossing bloom waves rings mosaic pick'.split(' ')
const TYPE = { js: 'text/javascript', html: 'text/html', wasm: 'application/wasm' }

if (!CARD_ONLY) rmSync(FRAMES, { recursive: true, force: true })
mkdirSync(FRAMES, { recursive: true })
mkdirSync(ROOT + 'docs', { recursive: true })

const server = createServer((req, res) => {
  const path = ROOT + req.url.slice(1)
  if (req.url === '/') return (res.setHeader('content-type', 'text/html'), res.end('<body>'))
  if (!existsSync(path)) return ((res.statusCode = 404), res.end())
  res.setHeader('content-type', TYPE[path.split('.').pop()] || 'text/plain')
  res.end(readFileSync(path))
}).listen(8149)

const browser = await chromium.launch()
if (!CARD_ONLY) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 504 }, deviceScaleFactor: 1 })
  await page.goto('http://localhost:8149/')
  await page.evaluate(async order => {
    document.body.style.cssText = 'margin:0;display:grid;grid-template-columns:repeat(4,300px);background:#000'
    const { ogee } = await import('/dist/ogee.js')
    window.scenes = []
    for (const name of order) {
      const canvas = document.createElement('canvas')
      canvas.style.cssText = 'width:300px;height:168px;display:block'
      document.body.append(canvas)
      const src = await (await fetch(`/examples/showcase/${name}.og`)).text()
      // drawn at twice the size and scaled down
      const s = await ogee(canvas, src, { backend: 'cpu', manual: true, width: 600, height: 336 })
      const script = await import(`/examples/showcase/${name}.js`).catch(() => null)
      script?.default(s, { demo: 1 })
      scenes.push(s)
    }
    window.at = t => {
      for (const s of scenes) {
        s.on?.(t, 1 / 60)
        s.draw(t)
      }
    }
    for (let i = 0; i < 240; i++) for (const s of scenes) s.on?.(i / 60, 1 / 60) // let the scripted scenes get going
  }, ORDER)
  for (let i = 0; i < COUNT; i++) {
    await page.evaluate(
      ([i, fps]) => {
        const from = 4 + i / fps
        for (let k = 0; k < 60 / fps; k++) for (const s of scenes) s.on?.(from + k / 60, 1 / 60)
        at(from + 1 / fps)
      },
      [i, FPS],
    )
    await page.screenshot({ path: `${FRAMES}${String(i).padStart(3, '0')}.png` })
  }
}
const mosaic = readFileSync(FRAMES + '010.png').toString('base64')
if (!CARD_ONLY)
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-y', '-framerate', FPS, '-i', FRAMES + '%03d.png'],
    ...['-c:v', 'libwebp', '-quality', '62', '-compression_level', '6', '-loop', '0', ROOT + 'docs/hero.webp'],
  ])

const card = await browser.newPage({ viewport: { width: 1280, height: 640 } })
await card.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600&family=Figtree:wght@500&display=swap">
<style>body{margin:0;width:1280px;height:640px;background:#ffd166;color:#14213d;font:500 29px/1.3 Figtree,sans-serif;overflow:hidden}
h1{font:600 128px/1 Fredoka,sans-serif;margin:0;padding:30px 0 0 56px}p{margin:0;padding:6px 56px 0}img{position:absolute;left:0;bottom:-130px;width:1280px;display:block}</style>
<h1>Ogee</h1><p>3D and games for the browser, made for AI agents. Under 50 KB. No GPU needed.</p>
<img src="data:image/png;base64,${mosaic}">`)
await card.evaluate(() => document.fonts.ready)
await card.waitForTimeout(500)
await card.screenshot({ path: ROOT + 'docs/social.png' })
await browser.close()
server.close()
for (const f of ['hero.webp', 'social.png']) console.log(f, Math.round(statSync(ROOT + 'docs/' + f).size / 1000), 'KB')
