// Headless Ogee: same kernel, no browser, no GPU.
import { readFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
export * from './compile.js'
let mod
const M = () => (mod ??= new WebAssembly.Module(readFileSync(new URL('../dist/ogee.wasm', import.meta.url))))
export function open(bin, w = 640, h = 400) {
  const x = new WebAssembly.Instance(M(), {}).exports,
    p = x.alloc(bin.length + 16)
  new Uint8Array(x.memory.buffer).set(bin, p)
  if (x.load(p, bin.length) < 0) throw Error('bad binary')
  let fb = x.size(w, h)
  return {
    x,
    get w() {
      return w
    },
    get h() {
      return h
    },
    size(a, b) {
      w = a
      h = b
      fb = x.size(a, b)
    },
    frame(t) {
      const r = x.tick(t)
      const d = r ? x.draw() : 0
      return d ? [...new Int32Array(x.memory.buffer, d, 4)] : [0, 0, 0, 0]
    },
    pixels() {
      return new Uint8Array(x.memory.buffer, fb, w * h * 4)
    },
    ids(px = -1, py = 0) {
      const q = x.ids(px, py)
      return px >= 0 ? new Uint32Array(x.memory.buffer, q, 1)[0] - 1 : new Uint32Array(x.memory.buffer, q, w * h)
    },
    stats() {
      return [...new Uint32Array(x.memory.buffer, x.info(9), 6)]
    },
    own() {
      return new Uint16Array(x.memory.buffer, x.info(11), x.info(5))
    },
  }
}
export function png(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1)
  }
  const ch = (t, d) => {
    const b = Buffer.alloc(12 + d.length)
    b.writeUInt32BE(d.length)
    b.write(t, 4, 'latin1')
    d.copy(b, 8)
    b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length)
    return b
  }
  const hd = Buffer.alloc(13)
  hd.writeUInt32BE(w)
  hd.writeUInt32BE(h, 4)
  hd[8] = 8
  hd[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    ch('IHDR', hd),
    ch('IDAT', deflateSync(raw, { level: 6 })),
    ch('IEND', Buffer.alloc(0)),
  ])
}
