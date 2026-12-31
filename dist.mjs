// dev-only: minify the runtime into dist/. Uses esbuild from bench/node_modules; the library itself has no dependencies.
import { createRequire } from 'node:module'
const { buildSync } = createRequire(new URL('./bench/', import.meta.url))('esbuild')
import { readFileSync } from 'node:fs'
import { gzipSync, brotliCompressSync } from 'node:zlib'
const b = (i, o, x = {}) =>
  buildSync({
    entryPoints: ['src/' + i],
    outfile: 'dist/' + o,
    bundle: true,
    minify: true,
    format: 'esm',
    legalComments: 'none',
    logLevel: 'error',
    target: 'es2022',
    ...x,
  })
b('ogee.js', 'ogee.js', { external: ['./compile.js'] })
b('compile.js', 'compile.js')
b('ogee.js', 'ogee.iife.js', {
  format: 'iife',
  globalName: 'Ogee',
  external: ['./compile.js'],
  define: { 'import.meta.url': 'location.href' },
})
for (const f of ['ogee.js', 'ogee.wasm', 'compile.js'])
  console.log(
    f.padEnd(12),
    readFileSync('dist/' + f).length,
    'gz',
    gzipSync(readFileSync('dist/' + f), { level: 9 }).length,
    'br',
    brotliCompressSync(readFileSync('dist/' + f)).length,
  )
