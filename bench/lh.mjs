import { serve } from './server.mjs'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
const s = serve(8152),
  R = {}
const sh = (c, a) =>
  new Promise(r => {
    const p = spawn(c, a, {
      env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || '/opt/pw-browsers/chromium' },
      stdio: 'ignore',
    })
    p.on('close', r)
  })
const N = +(process.argv[2] || 3)
for (let k = 0; k < N; k++)
  for (const p of (process.argv[3] || 'three,ogee,ogee-worker').split(',')) {
    const f = `bench/out/lh-${p}-${k}.json`
    await sh('bench/node_modules/.bin/lighthouse', [
      `http://localhost:8152/${p}.html`,
      '--only-categories=performance',
      '--output=json',
      `--output-path=${f}`,
      '--chrome-flags=--headless=new --no-sandbox --enable-unsafe-swiftshader',
      '--quiet',
      '--max-wait-for-load=30000',
    ])
    try {
      const j = JSON.parse(readFileSync(f)),
        a = j.audits,
        v = i => Math.round(a[i]?.numericValue ?? -1)
      ;(R[p] ??= []).push({
        score: Math.round(j.categories.performance.score * 100),
        FCP: v('first-contentful-paint'),
        LCP: v('largest-contentful-paint'),
        TBT: v('total-blocking-time'),
        SI: v('speed-index'),
        TTI: v('interactive'),
        bytes: v('total-byte-weight'),
        mainthread: v('mainthread-work-breakdown'),
        err: j.runtimeError?.code,
      })
    } catch (e) {
      ;(R[p] ??= []).push({ fail: e.message.slice(0, 80) })
    }
    console.log(p, JSON.stringify(R[p].at(-1)))
  }
writeFileSync('bench/out/lh.json', JSON.stringify(R, null, 1))
s.close()
