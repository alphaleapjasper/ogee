// node bench/dump.mjs scene t out.json — the exact scene the kernel draws (meshes, instances, materials, camera, sky) for bench/blender_scene.py
import { open } from '../src/node.js'
import { compile } from '../src/compile.js'
import { readFileSync, writeFileSync } from 'node:fs'
const [f, t = '2', out = '/dev/stdout'] = process.argv.slice(2),
  r = compile(readFileSync(f, 'utf8'))
if (r.errs.length) throw Error(JSON.stringify(r.errs))
const o = open(r.bin, 1280, 720),
  x = o.x
x.tick(+t)
x.tick(+t)
const B = x.memory.buffer,
  U = (p, n) => [...new Uint32Array(B, p, n)],
  F = (p, n) => [...new Float32Array(B, p, n)],
  I = x.info,
  NS = I(12),
  GS = I(13),
  G = F(I(0), 140),
  rd = v => +v.toPrecision(6),
  meshes = [],
  objs = [],
  mk = {}
for (let k = 0; k < I(6); k++) {
  const d = U(I(1) + k * NS, NS / 4),
    [geo, mat, , n, base, fl] = d.slice(42, 48)
  if (!geo || fl & 16) continue
  if (!(geo in mk)) {
    const m = U(I(3) + (geo - 1) * GS, 5),
      P = F(m[0], m[3] * 4),
      flags = U(I(3) + (geo - 1) * GS, GS / 4)
    mk[geo] = meshes.push({ v: P.filter((_, i) => i % 4 < 3).map(rd), i: [...new Uint16Array(B, m[2], m[4])] }) - 1
  }
  for (let i = base; i < base + n; i++) {
    const q = F(I(2) + i * 64, 16)
    if (Math.hypot(q[0], q[4], q[8]) < 1e-5) continue
    objs.push([mk[geo], mat, ...q.slice(0, 12).map(rd), ...q.slice(12, 15).map(rd)])
  }
}
const M = []
for (let i = 0; i < I(8); i++) M.push(F(I(4) + i * 48, 12).map(rd))
writeFileSync(out, JSON.stringify({ meshes, objs, mats: M, G: G.map(rd), fx: F(I(23), 1)[0] }))
console.error(f, 'meshes', meshes.length, 'objects', objs.length)
