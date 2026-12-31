// Mesh readers for `mesh "file"`: .glb/.gltf(embedded) .obj .json({pos,idx}). Returns [{pos,idx,nrm,mat?}], split to <=65k vertices.
const split = g => {
  if (g.pos.length / 3 <= 65000) return [g]
  const out = []
  let m = new Map(),
    p = [],
    n = [],
    ix = []
  const flush = () => {
    if (ix.length) out.push({ pos: p, idx: ix, nrm: g.nrm ? n : undefined, mat: g.mat })
    m = new Map()
    p = []
    n = []
    ix = []
  }
  for (let t = 0; t < g.idx.length; t += 3) {
    if (m.size > 64990) flush()
    for (let k = 0; k < 3; k++) {
      const v = g.idx[t + k]
      let q = m.get(v)
      if (q === undefined) {
        q = m.size
        m.set(v, q)
        p.push(g.pos[3 * v], g.pos[3 * v + 1], g.pos[3 * v + 2])
        g.nrm && n.push(g.nrm[3 * v], g.nrm[3 * v + 1], g.nrm[3 * v + 2])
      }
      ix.push(q)
    }
  }
  flush()
  return out
}
const mul = (a, b) => {
  const r = Array(16).fill(0)
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) r[c * 4 + i] += a[k * 4 + i] * b[c * 4 + k]
  return r
}
export function glb(buf) {
  const d = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  let js, bin
  if (d.getUint32(0, true) === 0x46546c67) {
    let o = 12
    while (o < buf.length) {
      const l = d.getUint32(o, true),
        t = d.getUint32(o + 4, true)
      if (t === 0x4e4f534a) js = JSON.parse(new TextDecoder().decode(buf.subarray(o + 8, o + 8 + l)))
      else bin = buf.subarray(o + 8, o + 8 + l)
      o += 8 + l
    }
  } else js = JSON.parse(new TextDecoder().decode(buf))
  if (js.extensionsRequired?.some(e => /draco|meshopt/i.test(e)))
    throw Error('compressed glTF is not supported; export uncompressed')
  const bufs = js.buffers.map(b => (b.uri ? Uint8Array.from(atob(b.uri.split(',')[1]), c => c.charCodeAt()) : bin)),
    CT = {
      5120: Int8Array,
      5121: Uint8Array,
      5122: Int16Array,
      5123: Uint16Array,
      5125: Uint32Array,
      5126: Float32Array,
    },
    NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
  const acc = i => {
    const a = js.accessors[i],
      v = js.bufferViews[a.bufferView],
      T = CT[a.componentType],
      n = NC[a.type],
      b = bufs[v.buffer],
      o = (v.byteOffset || 0) + (a.byteOffset || 0),
      st = v.byteStride || n * T.BYTES_PER_ELEMENT,
      r = new Float64Array(a.count * n),
      dv = new DataView(b.buffer, b.byteOffset + o),
      g = {
        5120: 'getInt8',
        5121: 'getUint8',
        5122: 'getInt16',
        5123: 'getUint16',
        5125: 'getUint32',
        5126: 'getFloat32',
      }[a.componentType],
      q = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 1
    for (let k = 0; k < a.count; k++)
      for (let c = 0; c < n; c++) r[k * n + c] = dv[g](k * st + c * T.BYTES_PER_ELEMENT, true) / q
    return r
  }
  const out = [],
    go = (i, M) => {
      const n = js.nodes[i]
      let L = n.matrix
      if (!L) {
        const [x, y, z, w] = n.rotation || [0, 0, 0, 1],
          [a, b, c] = n.scale || [1, 1, 1],
          t = n.translation || [0, 0, 0]
        L = [
          (1 - 2 * (y * y + z * z)) * a,
          2 * (x * y + z * w) * a,
          2 * (x * z - y * w) * a,
          0,
          2 * (x * y - z * w) * b,
          (1 - 2 * (x * x + z * z)) * b,
          2 * (y * z + x * w) * b,
          0,
          2 * (x * z + y * w) * c,
          2 * (y * z - x * w) * c,
          (1 - 2 * (x * x + y * y)) * c,
          0,
          ...t,
          1,
        ]
      }
      M = mul(M, L)
      if (n.mesh !== undefined)
        for (const p of js.meshes[n.mesh].primitives) {
          if ((p.mode ?? 4) !== 4) continue
          const P = acc(p.attributes.POSITION),
            N = p.attributes.NORMAL !== undefined ? acc(p.attributes.NORMAL) : null,
            pos = new Float64Array(P.length),
            nrm = N && new Float64Array(N.length)
          for (let k = 0; k < P.length; k += 3)
            for (let c = 0; c < 3; c++) {
              pos[k + c] = M[c] * P[k] + M[4 + c] * P[k + 1] + M[8 + c] * P[k + 2] + M[12 + c]
              if (N) nrm[k + c] = M[c] * N[k] + M[4 + c] * N[k + 1] + M[8 + c] * N[k + 2]
            }
          const m = js.materials?.[p.material],
            b = m?.pbrMetallicRoughness || {}
          out.push(
            ...split({
              pos,
              idx: p.indices !== undefined ? acc(p.indices) : [...Array(P.length / 3).keys()],
              nrm,
              mat: m && {
                c: (b.baseColorFactor || [1, 1, 1]).slice(0, 3),
                m: b.metallicFactor ?? 1,
                r: b.roughnessFactor ?? 1,
              },
            }),
          )
        }
      for (const c of n.children || []) go(c, M)
    }
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  for (const i of js.scenes?.[js.scene || 0]?.nodes || js.nodes.map((_, i) => i)) go(i, I)
  return out
}
export function obj(t) {
  const v = [],
    pos = [],
    idx = []
  for (const l of t.split('\n')) {
    const p = l.trim().split(/\s+/)
    if (p[0] === 'v') v.push(+p[1], +p[2], +p[3])
    else if (p[0] === 'f') {
      const f = p.slice(1).map(s => {
        const i = +s.split('/')[0]
        return i < 0 ? v.length / 3 + i : i - 1
      })
      for (let k = 1; k + 1 < f.length; k++) idx.push(f[0], f[k], f[k + 1])
    }
  }
  return split({ pos: v, idx })
}
export function read(name, buf) {
  if (/\.obj$/i.test(name)) return obj(new TextDecoder().decode(buf))
  if (/\.gl(b|tf)$/i.test(name)) return glb(buf)
  const j = JSON.parse(new TextDecoder().decode(buf)),
    a = j.data?.attributes
  return split(a ? { pos: a.position.array, idx: j.data.index.array } : j)
}
