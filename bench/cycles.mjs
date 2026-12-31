// The Blender side of the showcase: exports each scene from the Ogee kernel, renders it in Cycles, renders the same moment in Ogee.
// BLENDER_PY=path/to/python-with-bpy node bench/cycles.mjs [names] [samples]     needs `pip install bpy`. -> bench/out/cycles/
// With `compose` as third argument the renders in bench/out/cycles/*-raw.png are reused.
import { execFileSync as run } from 'node:child_process'
import { readFileSync as rd, writeFileSync as wr, mkdirSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const R = fileURLToPath(new URL('..', import.meta.url)),
  O = R + 'bench/out/cycles/',
  [names = 'donut,rings,bloom,starship', spp = '32', mode] = process.argv.slice(2),
  T = 6
mkdirSync(O, { recursive: true })
const times = existsSync(O + 'times.json') ? JSON.parse(rd(O + 'times.json')) : {},
  { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright'),
  b = await chromium.launch(),
  g = await b.newPage({ viewport: { width: 1280, height: 720 } }),
  uri = f => 'data:image/png;base64,' + rd(f).toString('base64'),
  node = (...a) => run(process.execPath, a, { cwd: R })
for (const n of names.split(',')) {
  const f = `${R}examples/showcase/${n}.og`
  if (mode !== 'compose') {
    node('bench/dump.mjs', f, T, O + n + '.json')
    const l = run(process.env.BLENDER_PY, [R + 'bench/blender_scene.py', O + n + '.json', spp, O + n + '-raw.png'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 1e8,
    })
    times[n] = JSON.parse(l.match(/RESULT (.*)/)[1])
    wr(O + 'times.json', JSON.stringify(times, null, 1))
    console.log(n, JSON.stringify(times[n]))
  }
  // Cycles renders on transparent film; the page background is the scene's own
  wr(
    O + 'bg.og',
    rd(f, 'utf8')
      .split('\n')
      .filter(l => /^(cam|bg|tone|let|var)\b/.test(l))
      .join('\n') + '\nsph .0001 #000 pos 0 -900 0\n',
  )
  node('bin/ogee.js', 'shot', O + 'bg.og', '-t', T, '-s', '1280x720', '-o', O + 'bg.png')
  node('bin/ogee.js', 'shot', f, '-t', T, '-s', '1280x720', '-o', O + n + '-ogee.png')
  await g.setContent(
    `<body style="margin:0;background:url(${uri(O + 'bg.png')})"><img src="${uri(O + n + '-raw.png')}" style="display:block">`,
  )
  await g.waitForFunction(() => document.images[0].complete)
  await g.screenshot({ path: O + n + '-cycles.png' })
}
await b.close()
