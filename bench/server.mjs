import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const T = { js: 'text/javascript', wasm: 'application/wasm', ogb: 'application/octet-stream', html: 'text/html' },
  C = {}
export const serve = (port, dir = process.env.OUTDIR || new URL('./out', import.meta.url).pathname) =>
  createServer((q, r) => {
    const p = dir + q.url.split('?')[0]
    if (!existsSync(p) || q.url === '/') {
      r.statusCode = 404
      return r.end()
    }
    const b = (C[p] ??= gzipSync(readFileSync(p), { level: 9 }))
    r.setHeader('content-type', T[p.split('.').pop()] || 'text/plain')
    r.setHeader('content-encoding', 'gzip')
    r.setHeader('cache-control', 'max-age=3600')
    r.end(b)
  }).listen(port)
if (process.argv[1] === new URL(import.meta.url).pathname) serve(+process.argv[2] || 8150)
