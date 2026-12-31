// compiles every showcase scene to bench/out/ogb/*.ogb
import { compile } from '../src/compile.js'
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
const R = new URL('..', import.meta.url).pathname,
  D = R + 'examples/showcase/',
  O = R + 'bench/out/ogb/'
mkdirSync(O, { recursive: true })
for (const f of readdirSync(D).filter(f => f.endsWith('.og'))) {
  const r = compile(readFileSync(D + f, 'utf8'))
  if (r.errs.length) {
    console.error(f, JSON.stringify(r.errs))
    process.exitCode = 1
  } else writeFileSync(O + f.slice(0, -3) + '.ogb', r.bin)
}
