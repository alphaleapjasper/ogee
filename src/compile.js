// Ogee compiler: text -> binary. Zero dependencies, runs anywhere. compile(src) => {bin, errs, names, vars}
const OP = {
  K: 1,
  T: 2,
  I: 3,
  N: 4,
  V: 5,
  '+': 6,
  '-': 7,
  '*': 8,
  '/': 9,
  '%': 10,
  '^': 11,
  min: 12,
  max: 13,
  '<': 14,
  step: 15,
  neg: 16,
  sin: 17,
  cos: 18,
  abs: 19,
  floor: 20,
  fract: 21,
  sqrt: 22,
  exp: 23,
  sign: 24,
  hash: 25,
  noise: 26,
  clamp: 27,
  mix: 28,
  smooth: 29,
  sel: 30,
  KEY: 31,
  atan: 32,
  log: 33,
  SET: 34,
  GET: 35,
  fdiv: 36,
}
const AR = {
  min: 2,
  max: 2,
  step: 2,
  sin: 1,
  cos: 1,
  abs: 1,
  floor: 1,
  fract: 1,
  sqrt: 1,
  exp: 1,
  sign: 1,
  hash: 1,
  noise: 1,
  clamp: 3,
  mix: 3,
  smooth: 3,
  atan: 2,
  log: 1,
  mod: 2,
  pow: 2,
  tan: 1,
  ceil: 1,
  round: 1,
}
const EASE = { keyl: 0, key: 1, keyo: 2, keyb: 3, keys: 4, keyh: 5, keyi: 6 }
const VFN = { vec: 3, grid: 4, ring: 1, disc: 1, ball: 1, rnd: 1, helix: 3, hsl: 3, rgb: 3 }
const FN = [...Object.keys(AR), ...Object.keys(EASE), ...Object.keys(VFN), 'if', 'osc', 'tri', 'loop', 'rand']
export const SHAPES = {
  box: 'w [h d] [bev r]',
  sph: 'r',
  cyl: 'r h [r2] [bev r]',
  cone: 'r h [bev r]',
  cap: 'r h',
  tor: 'R r',
  pln: 'w [d]',
  lathe: 'r,y r,y ... [bev r] [smooth]',
  tube: 'x,y,z x,y,z ... rad r [closed]',
  ext: 'x,y x,y ... depth d [bev r] | "svg path" [size s] depth d',
  text: '"STRING" size [rad stroke] [each]',
  blob: '[res n] then lines: + - & sph|box|cap|cyl|tor|ell args [at x y z] [rot x y z] [k blend] [rd r] [mir]',
  mesh: '"file"',
  grp: '',
}
const TOP = { cam: 1, sun: 1, lamp: 1, sky: 1, disc: 1, bg: 1, fog: 1, tone: 1, mat: 1, var: 1, let: 1, def: 1, end: 1 }
const PROPS = { pos: 3, rot: 3, scl: 3, col: 1, a: 1, n: 1, in: 1, host: 0, nosh: 0, hid: 0 }
const LINK = { bev: 1, rad: 1, depth: 1, size: 1, res: 1, smooth: 0, closed: 0, each: 0 }
const PRIM = { sph: 0, box: 1, cap: 2, cyl: 3, tor: 4, ell: 5 }
// monoline font: strokes on a 0-9 grid, cap height 8. '/' sharp polyline, '!' closed curve
const FONT = {
  A: '/003860 /1353',
  B: '/0008 082847452404 043453513000',
  C: '57381704113051',
  D: '/0008 08285764512000',
  E: '/58080050 /0444',
  F: '/580800 /0444',
  G: '57381704113051 /515434',
  H: '/0008 /6068 /0464',
  I: '/0008',
  J: '4845422002',
  K: '/0008 /5803 /2550',
  L: '/080050',
  M: '/0008336860',
  N: '/00086068',
  O: '!3051645738170411',
  P: '/0008 083857553404',
  Q: '!3051645738170411 /4260',
  R: '/0008 083857553404 /3450',
  S: '573817153453513011',
  T: '/0868 /3830',
  U: '080503113051636568',
  V: '/083068',
  W: '/0820466088',
  X: '/0860 /0068',
  Y: '/083468 /3430',
  Z: '/08680060',
  0: '!2030525638280602',
  1: '/062820',
  2: '0617385644000050',
  3: '0728575524 2453512001',
  4: '/40480252',
  5: '58080805053553512001',
  6: '472806022051533403',
  7: '/085820',
  8: '!345557381715 !346361300103',
  9: '113052563807052455',
  '.': '00',
  ',': '/1100',
  '!': '/0803 00',
  '?': '061738564432 30',
  '-': '/0444',
  '+': '/0444 /2226',
  ':': '01 05',
  "'": '/0806',
  '/': '/0058',
  '=': '/0343 /0545',
  '(': '18060210',
  ')': '08160200',
  '%': '/0068 !1726170 5041',
  '*': '/0444 /1335 /1533',
  '>': '/074401',
  '<': '/470441',
  '#': '/1018 /4048 /0353 /0555',
  '&': '60173847150211305163',
  $: '573817153453513011 /3939',
}
const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const near = (s, l) => {
  let b = null,
    bd = 3
  for (const w of l) {
    const d = lev(s, w)
    if (d < bd) {
      bd = d
      b = w
    }
  }
  return b
}
const lev = (a, b) => {
  let p = [...Array(b.length + 1).keys()]
  for (let i = 1; i <= a.length; i++) {
    const q = [i]
    for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]))
    p = q
  }
  return p[b.length]
}
class E extends Error {
  constructor(code, msg, fix) {
    super(msg)
    this.code = code
    this.fix = fix
  }
}
const num = v => ({ k: 'n', v }),
  isN = a => a.k === 'n',
  call = (f, ...a) => ({ k: 'c', f, a })
// ---- expressions
function parseX(s) {
  if (!s)
    throw new E(
      'args',
      'a value is missing on this line',
      'every keyword needs its number or expression right after it',
    )
  const T = []
  const re = /\s*(#[0-9a-fA-F]+|\d*\.?\d+(?:e-?\d+)?|[A-Za-z_]\w*|[-+*\/%^(),<>])/y
  let m
  re.lastIndex = 0
  while (re.lastIndex < s.length && (m = re.exec(s))) T.push(m[1])
  if (T.join('') !== s.replace(/\s/g, ''))
    throw new E('expr', `cannot parse "${s}"`, 'allowed: numbers, names, + - * / % ^ < > ( ) , and functions')
  let p = 0
  const pre = { '<': 1, '>': 1, '+': 2, '-': 2, '*': 3, '/': 3, '%': 3, '^': 5 }
  const un = () => {
    const t = T[p++]
    if (t === undefined) throw new E('expr', `incomplete expression "${s}"`)
    if (t === '-') {
      const a = bin(4)
      return isN(a) ? num(-a.v) : call('neg', a)
    }
    if (t === '+') return bin(4)
    if (t === '(') {
      const a = bin(0)
      if (T[p++] !== ')') throw new E('paren', `missing ) in "${s}"`)
      return a
    }
    if (t[0] === '#') return { k: 'h', v: hex(t) }
    if (/[\d.]/.test(t[0])) return num(+t)
    if (!/[A-Za-z_]/.test(t[0])) throw new E('expr', `unexpected "${t}" in "${s}"`)
    if (T[p] === '(') {
      p++
      const a = []
      if (T[p] !== ')')
        do a.push(bin(0))
        while (T[p] === ',' && ++p)
      if (T[p++] !== ')') throw new E('paren', `missing ) in "${s}"`)
      if (!FN.includes(t))
        throw new E(
          'fn',
          `unknown function ${t}()`,
          near(t, FN) ? `did you mean ${near(t, FN)}()?` : 'functions: ' + FN.join(' '),
        )
      return { k: 'c', f: t, a }
    }
    return { k: 'v', v: t }
  }
  const bin = lv => {
    let a = un()
    for (;;) {
      const o = T[p],
        q = pre[o]
      if (!q || q <= lv) return a
      p++
      const b = bin(o === '^' ? q - 1 : q)
      a = o === '>' ? { k: 'b', o: '<', a: b, b: a } : { k: 'b', o, a, b }
    }
  }
  const a = bin(0)
  if (p < T.length) throw new E('expr', `unexpected "${T[p]}" in "${s}"`)
  return a
}
const hex = t => {
  let h = t.slice(1)
  if (h.length === 3) h = [...h].map(c => c + c).join('')
  if (h.length !== 6) throw new E('color', `bad color ${t}`, 'use #rgb or #rrggbb')
  return [0, 2, 4].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255))
}
const B = (o, a, b) => fold({ k: 'b', o, a, b }),
  C = (f, ...a) => fold(call(f, ...a)),
  I = { k: 'v', v: 'i' },
  NN = { k: 'v', v: 'n' }
const J = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '%': (a, b) => a - b * Math.floor(a / b),
  '^': (a, b) => a ** b,
  '<': (a, b) => +(a < b),
}
const smooth = (a, b, x) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return x * x * (3 - 2 * x)
}
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer)
const hash = x => {
  f32[0] = x
  let u = u32[0]
  u = Math.imul(u ^ (u >>> 16), 0x45d9f3b)
  u = Math.imul(u ^ (u >>> 16), 0x45d9f3b)
  u ^= u >>> 16
  return (u >>> 8) / 16777216
}
const JF = {
  neg: a => -a,
  min: Math.min,
  max: Math.max,
  step: (a, b) => +(b >= a),
  sin: Math.sin,
  cos: Math.cos,
  abs: Math.abs,
  floor: Math.floor,
  fract: x => x - Math.floor(x),
  sqrt: x => Math.sqrt(Math.max(0, x)),
  exp: Math.exp,
  log: Math.log,
  sign: Math.sign,
  hash,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
  mix: (a, b, x) => a + (b - a) * x,
  smooth,
  atan: Math.atan2,
  fdiv: (a, b) => Math.floor(a / b),
  sel: (x, a, b) => (x > 0 ? a : b),
}
function fold(e) {
  if (e.k === 'c' && e.f === 'floor' && e.a[0].k === 'b' && e.a[0].o === '/')
    e = { k: 'c', f: 'fdiv', a: [e.a[0].a, e.a[0].b] }
  if (e.k === 'b') {
    const { a, b, o } = e
    if (isN(a) && isN(b)) return num(J[o](a.v, b.v))
    if (o === '*' && ((isN(a) && a.v === 0) || (isN(b) && b.v === 0))) return num(0)
    if (((o === '*' || o === '/') && isN(b) && b.v === 1) || ((o === '+' || o === '-') && isN(b) && b.v === 0)) return a
    if ((o === '*' && isN(a) && a.v === 1) || (o === '+' && isN(a) && a.v === 0)) return b
  } else if (e.k === 'c' && JF[e.f] && e.a.every(isN)) return num(JF[e.f](...e.a.map(x => x.v)))
  return e
}
// lower to scalar component c (0..2) in scope S: S.let, S.vars, S.pk (instances per parent)
function low(e, c, S) {
  const L = x => low(x, c, S)
  if (e.k === 'n') return e
  if (e.k === 'h') return num(e.v[c])
  if (e.k === 'v') {
    const v = e.v
    if (v === 't') {
      return { k: 'o', o: 'T' }
    }
    if (v === 'i') return S.pn > 1 ? (S.pk > 1 ? B('%', { k: 'o', o: 'I' }, num(S.pk)) : num(0)) : { k: 'o', o: 'I' }
    if (v === 'n') return S.pn > 1 ? num(S.pk) : S.cn != null ? num(S.cn) : { k: 'o', o: 'N' }
    if (v === 'p')
      return S.pn > 1 ? (S.pk > 1 ? C('floor', B('/', { k: 'o', o: 'I' }, num(S.pk))) : { k: 'o', o: 'I' }) : num(0)
    if (v === 'pi') return num(Math.PI)
    if (v === 'tau') return num(2 * Math.PI)
    if (S.arg && v in S.arg) return low(S.arg[v][0], c, S.arg[v][1])
    if (v in S.lets) {
      if (S.d > 40) throw new E('cycle', `let ${v} refers to itself`)
      const k = `${v} ${c} ${S.pn} ${S.pk} ${S.cn}`
      return (S.memo[k] ??= low(S.lets[v], c, { ...S, arg: null, d: (S.d || 0) + 1 }))
    }
    if (v in S.vars) return { k: 'o', o: 'V', i: S.vars[v].i }
    if (BUILTIN.includes(v)) {
      S.vars[v] = { i: S.nv.n++, v: 0 }
      return { k: 'o', o: 'V', i: S.vars[v].i }
    }
    const nm = [...Object.keys(S.lets), ...Object.keys(S.vars), 't', 'i', 'n', 'p', 'pi', 'tau', ...BUILTIN]
    throw new E(
      'name',
      `unknown name "${v}"`,
      near(v, nm) ? `did you mean ${near(v, nm)}?` : `declare it: var ${v} 0   or   let ${v} <expr>`,
    )
  }
  if (e.k === 'b') return fold({ k: 'b', o: e.o, a: L(e.a), b: L(e.b) })
  const f = e.f,
    a = e.a,
    q = a.length,
    need = n => {
      if (q < n) throw new E('args', `${f}() needs ${n} arguments, got ${q}`)
    }
  if (f in EASE) {
    if (q < 5 || q % 2 === 0)
      throw new E('args', `${f}(x, t0,v0, t1,v1, ...) needs x plus at least two time,value pairs`)
    const ks = a.slice(1).map(L)
    for (const k of ks)
      if (!isN(k))
        throw new E(
          'const',
          `${f}() times and values must be constants`,
          'animate the first argument, or multiply the result',
        )
    for (let i = 2; i < ks.length; i += 2)
      if (ks[i].v <= ks[i - 2].v) throw new E('order', `${f}() times must increase`)
    const x = L(a[0])
    return { k: 'key', m: EASE[f], x, ks: ks.map(k => k.v) }
  }
  switch (f) {
    case 'vec':
      need(3)
      return low(a[c], 0, S)
    case 'rgb':
      need(3)
      {
        const x = low(a[c], 0, S)
        return isN(x) ? num(lin(x.v)) : B('*', x, x)
      }
    case 'hsl': {
      need(3)
      const h = low(a[0], 0, S),
        s = low(a[1], 0, S),
        l = low(a[2], 0, S),
        k = B('%', B('+', num([0, 8, 4][c]), B('*', h, num(12))), num(12))
      const x = B(
        '-',
        l,
        B(
          '*',
          B('*', s, C('min', l, B('-', num(1), l))),
          C('max', num(-1), C('min', C('min', B('-', k, num(3)), B('-', num(9), k)), num(1))),
        ),
      )
      return isN(x) ? num(lin(x.v)) : B('*', x, x)
    }
    case 'grid': {
      need(4)
      const [x, y, z, g] = a.map(v => low(v, 0, S)),
        i = L(I)
      const q =
        c === 0
          ? B('%', i, x)
          : c === 1
            ? B('%', C('floor', B('/', i, B('*', x, z))), y)
            : B('%', C('floor', B('/', i, x)), z)
      return B('*', B('-', q, B('*', B('-', [x, y, z][c], num(1)), num(0.5))), g)
    }
    case 'ring': {
      need(1)
      if (c === 1) return num(0)
      const r = low(a[0], 0, S),
        ph = B('+', B('/', B('*', L(I), num(2 * Math.PI)), L(NN)), q > 1 ? low(a[1], 0, S) : num(0))
      return B('*', r, C(c ? 'sin' : 'cos', ph))
    }
    case 'helix': {
      need(3)
      const [r, h, tn] = a.map(v => low(v, 0, S)),
        u = B('/', L(I), L(NN))
      return c === 1
        ? B('*', B('-', u, num(0.5)), h)
        : B('*', r, C(c ? 'sin' : 'cos', B('*', B('*', u, tn), num(2 * Math.PI))))
    }
    case 'disc': {
      need(1)
      if (c === 1) return num(0)
      const r = low(a[0], 0, S)
      return B(
        '*',
        B('*', r, C('sqrt', B('/', B('+', L(I), num(0.5)), L(NN)))),
        C(c ? 'sin' : 'cos', B('*', L(I), num(2.3999632))),
      )
    }
    case 'ball': {
      need(1)
      const r = low(a[0], 0, S),
        y = B('-', num(1), B('/', B('+', B('*', L(I), num(2)), num(1)), L(NN)))
      return c === 1
        ? B('*', r, y)
        : B('*', B('*', r, C('sqrt', B('-', num(1), B('*', y, y)))), C(c ? 'sin' : 'cos', B('*', L(I), num(2.3999632))))
    }
    case 'rnd': {
      need(1)
      const s = low(q >= 3 ? a[c] : a[0], 0, S),
        sd = q === 2 || q > 3 ? low(a[q - 1], 0, S) : num(0)
      return B(
        '*',
        B('-', C('hash', B('+', B('+', B('*', L(I), num(3)), num(c + 1)), B('*', sd, num(97)))), num(0.5)),
        s,
      )
    }
    case 'rand': {
      need(1)
      const sd = q > 1 ? low(a[1], 0, S) : num(0)
      return C('hash', B('+', B('*', L(a[0]), num(7)), B('+', num(0.37), sd)))
    }
    case 'if':
      need(3)
      return C('sel', L(a[0]), L(a[1]), L(a[2]))
    case 'osc':
      need(1)
      return B('+', num(0.5), B('*', num(0.5), C('sin', B('*', L(a[0]), num(2 * Math.PI)))))
    case 'tri':
      need(1)
      return C('abs', B('-', B('*', C('fract', L(a[0])), num(2)), num(1)))
    case 'loop':
    case 'mod':
      need(2)
      return B('%', L(a[0]), L(a[1]))
    case 'pow':
      need(2)
      return B('^', L(a[0]), L(a[1]))
    case 'tan': {
      need(1)
      const x = L(a[0])
      return B('/', C('sin', x), C('cos', x))
    }
    case 'ceil':
      need(1)
      return C('neg', C('floor', C('neg', L(a[0]))))
    case 'round':
      need(1)
      return C('floor', B('+', L(a[0]), num(0.5)))
  }
  need(AR[f])
  if (q > AR[f]) throw new E('args', `${f}() takes ${AR[f]} arguments, got ${q}`)
  return C(f, ...a.map(L))
}
const BUILTIN = ['mx', 'my', 'dn', 'sc', 'asp']
// ---- binary writer
class W {
  constructor() {
    this.b = []
  }
  u(v) {
    v >>>= 0
    while (v > 127) {
      this.b.push((v & 127) | 128)
      v >>>= 7
    }
    this.b.push(v)
    return this
  }
  num(v) {
    if (!(Math.abs(v) < 1e18))
      throw new E('nan', 'a number on this line is infinite or too large', 'keep every value below 1e18')
    const m = Math.round(v * 1000)
    if (Math.abs(m) < 2 ** 26 && Math.abs(m / 1000 - v) <= Math.abs(v) * 2e-4)
      this.big((((m << 1) ^ (m >> 31)) >>> 0) * 2)
    else {
      this.b.push(1)
      f32[0] = v
      this.b.push(...new Uint8Array(f32.buffer))
    }
    return this
  }
  big(v) {
    while (v > 127) {
      this.b.push((v % 128) | 128)
      v = Math.floor(v / 128)
    }
    this.b.push(v)
  }
  cst(e) {
    const m = Math.round(e.v * 1000)
    if (Math.abs(m) < 2 ** 26 && Math.abs(m / 1000 - e.v) <= Math.abs(e.v) * 2e-4)
      this.big((((m << 1) ^ (m >> 31)) >>> 0) * 4)
    else this.num(e.v)
  }
  // write several channels of one node. A repeated subexpression is computed once, kept in a register and reused by the later channels
  // Shared values live in 32 registers. A value read by several channels keeps its register for the whole node (so equal code always means
  // equal values, which the kernel relies on when it copies a channel); a value read inside one channel gives it back after its last use.
  chans(es, I) {
    const uses = new Map(),
      home = new Map(),
      reg = new Map(),
      seen = new Set()
    es.forEach((e, c) => {
      const walk = r => {
        uses.set(r, (uses.get(r) || 0) + 1)
        if (!home.has(r)) {
          home.set(r, c)
          r.a.forEach(walk)
        } else if (home.get(r) !== c) home.set(r, -1)
      }
      isN(e) || walk(I(e))
    })
    ;[...uses]
      .filter(([r, n]) => n > 1 && r.z > 2 && home.get(r) < 0)
      .sort((a, b) => b[0].z * (b[1] - 1) - a[0].z * (a[1] - 1))
      .slice(0, 20)
      .forEach(([r], i) => reg.set(r, i))
    for (const e of es) {
      if (isN(e)) {
        this.cst(e)
        continue
      }
      const w = new W(),
        free = [],
        live = new Map()
      for (let i = 31; i >= reg.size; i--) free.push(i)
      let n = 0
      const put = r => {
          n++
          if (seen.has(r)) {
            w.b.push(OP.GET, reg.get(r))
            return 1
          }
          const l = live.get(r)
          if (l) {
            w.b.push(OP.GET, l.i)
            if (!--l.n) {
              live.delete(r)
              free.push(l.i)
            }
            return 1
          }
          const e = r.e
          let d = 1
          r.a.forEach((x, i) => {
            d = Math.max(d, put(x) + i)
          })
          if (n > 1e5) return d
          if (e.k === 'n') {
            w.b.push(OP.K)
            w.num(e.v)
          } else if (e.k === 'o') {
            w.b.push(OP[e.o])
            if (e.o === 'V') w.b.push(e.i)
          } else if (e.k === 'key') {
            w.b.push(OP.KEY, e.m)
            w.u(e.ks.length / 2)
            e.ks.forEach(v => w.num(v))
            n += e.ks.length / 2
          } else w.b.push(OP[e.o ?? e.f])
          if (reg.has(r)) {
            w.b.push(OP.SET, reg.get(r))
            seen.add(r)
            n++
          } else if (uses.get(r) > 1 && r.z > 2 && free.length) {
            const i = free.pop()
            w.b.push(OP.SET, i)
            live.set(r, { i, n: uses.get(r) - 1 })
            n++
          }
          return d
        },
        d = put(I(e))
      if (n > 4000 || d > 24)
        throw new E(
          'limit',
          d > 24
            ? 'expression is nested too deeply (24 levels)'
            : `expression is too long (${n} operations, the limit is 4000)`,
          'split it over several nodes, or drive it from JS with a var',
        )
      this.u((w.b.length << 2) | 2)
      for (const x of w.b) this.b.push(x)
    }
    return this
  }
}
// structural identity: equal expressions map to one record {e, a: operands, z: size}
const interner = () => {
  const by = new Map(),
    ob = new Map()
  let id = 0
  const I = e => {
    let r = ob.get(e)
    if (r) return r
    const a = (e.k === 'b' ? [e.a, e.b] : e.k === 'c' ? e.a : e.k === 'key' ? [e.x] : []).map(I),
      k =
        e.k +
        (e.k === 'n' ? e.v : e.k === 'o' ? e.o + (e.i ?? '') : e.k === 'key' ? e.m + ':' + e.ks : (e.o ?? e.f)) +
        '|' +
        a.map(r => r.id)
    r = by.get(k)
    if (!r) by.set(k, (r = { e, a, id: id++, z: Math.min(1e300, 1 + a.reduce((s, r) => s + r.z, 0)) }))
    ob.set(e, r)
    return r
  }
  return I
}
const toks = s => {
  const o = []
  let d = 0,
    q = 0,
    c = ''
  for (const h of s) {
    if (h === '"') q ^= 1
    if (!q) {
      if (h === '(') d++
      if (h === ')') d--
      if (/\s/.test(h) && !d) {
        if (c) o.push(c)
        c = ''
        continue
      }
    }
    c += h
  }
  if (c) o.push(c)
  if (d) throw new E('paren', 'unbalanced parentheses')
  if (q) throw new E('quote', 'unterminated string')
  return o
}
const isX = t => /^[-+(.\d#]/.test(t) || /[(*+\/%^<>-]/.test(t)
// ---- svg path -> polygons
function svg(d, tol = 10) {
  const out = []
  let cur = [],
    x = 0,
    y = 0,
    sx = 0,
    sy = 0,
    px = 0,
    py = 0,
    pc = ''
  const T = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) || []
  let i = 0,
    c = ''
  const P = (a, b) => {
      const l = cur.length
      if (!l || Math.hypot(cur[l - 2] - a, cur[l - 1] - b) > 1e-6) cur.push(a, b)
      x = a
      y = b
    },
    n = () => +T[i++]
  const cub = (a, b, e, f, g, h) => {
    const x0 = x,
      y0 = y
    for (let k = 1; k <= tol; k++) {
      const u = k / tol,
        v = 1 - u
      P(
        v * v * v * x0 + 3 * v * v * u * a + 3 * v * u * u * e + u * u * u * g,
        v * v * v * y0 + 3 * v * v * u * b + 3 * v * u * u * f + u * u * u * h,
      )
    }
    px = e
    py = f
  }
  const arc = (rx, ry, ph, la, sw, X, Y) => {
    ph *= Math.PI / 180
    const co = Math.cos(ph),
      si = Math.sin(ph),
      dx = (x - X) / 2,
      dy = (y - Y) / 2,
      a = co * dx + si * dy,
      b = -si * dx + co * dy
    rx = Math.abs(rx)
    ry = Math.abs(ry)
    const l = (a * a) / rx / rx + (b * b) / ry / ry
    if (l > 1) {
      rx *= Math.sqrt(l)
      ry *= Math.sqrt(l)
    }
    const k =
        (la === sw ? -1 : 1) *
        Math.sqrt(
          Math.max(0, (rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a) / (rx * rx * b * b + ry * ry * a * a)),
        ),
      cx = (k * rx * b) / ry,
      cy = (-k * ry * a) / rx,
      t0 = Math.atan2((b - cy) / ry, (a - cx) / rx)
    let dt = Math.atan2((-b - cy) / ry, (-a - cx) / rx) - t0
    if (sw && dt < 0) dt += 2 * Math.PI
    if (!sw && dt > 0) dt -= 2 * Math.PI
    const N = Math.max(2, Math.ceil((Math.abs(dt) / (Math.PI / 2)) * tol)),
      mx = (x + X) / 2,
      my = (y + Y) / 2
    for (let s = 1; s <= N; s++) {
      const t = t0 + (dt * s) / N,
        u = rx * Math.cos(t) + cx,
        v = ry * Math.sin(t) + cy
      P(co * u - si * v + mx, si * u + co * v + my)
    }
  }
  while (i < T.length) {
    if (/[a-zA-Z]/.test(T[i])) c = T[i++]
    else if (c === 'z' || c === 'Z')
      throw new E('svg', `number ${T[i]} after z in path`, 'start the next part with a command such as M') // z takes none: this would never end
    const r = c === c.toLowerCase(),
      C = c.toUpperCase(),
      ox = r ? x : 0,
      oy = r ? y : 0
    if (C === 'M') {
      if (cur.length > 4) out.push(cur)
      cur = []
      P(ox + n(), oy + n())
      sx = x
      sy = y
      c = r ? 'l' : 'L'
    } else if (C === 'L') P(ox + n(), oy + n())
    else if (C === 'H') P(ox + n(), y)
    else if (C === 'V') P(x, oy + n())
    else if (C === 'C') cub(ox + n(), oy + n(), ox + n(), oy + n(), ox + n(), oy + n())
    else if (C === 'S') {
      const a = /[CS]/i.test(pc) ? 2 * x - px : x,
        b = /[CS]/i.test(pc) ? 2 * y - py : y
      cub(a, b, ox + n(), oy + n(), ox + n(), oy + n())
    } else if (C === 'Q' || C === 'T') {
      let a, b
      if (C === 'Q') {
        a = ox + n()
        b = oy + n()
      } else {
        a = /[QT]/i.test(pc) ? 2 * x - px : x
        b = /[QT]/i.test(pc) ? 2 * y - py : y
      }
      const X = ox + n(),
        Y = oy + n(),
        x0 = x,
        y0 = y
      for (let k = 1; k <= tol; k++) {
        const u = k / tol,
          v = 1 - u
        P(v * v * x0 + 2 * v * u * a + u * u * X, v * v * y0 + 2 * v * u * b + u * u * Y)
      }
      px = a
      py = b
    } else if (C === 'A') arc(n(), n(), n(), n(), n(), ox + n(), oy + n())
    else if (C === 'Z') {
      if (cur.length > 4) out.push(cur)
      cur = []
      x = sx
      y = sy
      cur = [x, y]
    } else throw new E('svg', `bad path command ${c}`)
    pc = C
  }
  if (cur.length > 4) out.push(cur)
  return out.map(p => {
    const l = p.length
    return Math.hypot(p[0] - p[l - 2], p[1] - p[l - 1]) < 1e-6 ? p.slice(0, l - 2) : p
  })
}
export function glyph(ch, s) {
  const g = FONT[ch] || FONT[ch.toUpperCase()]
  if (!g) return null
  let w = 0
  const st = g.split(' ').map(q => {
    const sh = q[0] === '/',
      cl = q[0] === '!'
    if (sh || cl) q = q.slice(1)
    const p = []
    for (let i = 0; i + 1 < q.length; i += 2) {
      const x = +q[i],
        y = +q[i + 1]
      w = Math.max(w, x)
      const a = [(x * s) / 8, (y * s) / 8 - s / 2, 0]
      p.push(a)
      if (sh && i > 0 && i + 3 < q.length) p.push(a)
    }
    return { p, cl }
  })
  return { st, w: (w * s) / 8 }
}
// ---- main
export function compile(src, opt = {}) {
  const errs = [],
    lets = {},
    vars = {},
    nv = { n: 0 },
    mats = [],
    mi = {},
    geos = [],
    gk = {},
    nodes = [],
    lab = {},
    glob = {},
    defs = {}
  let ngl = 0,
    nla = 0,
    blob = null,
    line = 0,
    ctx = ''
  const memo = {},
    I0 = interner(),
    S0 = { lets, vars, nv, memo },
    r3 = v => Math.round(v * 1e4) / 1e4
  const wrap = fn => {
    try {
      fn()
    } catch (e) {
      if (e instanceof RangeError)
        e = new E(
          'limit',
          'expression is too long or nested too deeply',
          'split it over several nodes, or drive it from JS with a var',
        )
      if (!(e instanceof E))
        e = new E(
          'internal',
          'compiler bug: ' + (e?.message ?? e),
          'please report this line; try writing it differently',
        )
      errs.push({ line, code: e.code, msg: e.message, ...(e.fix ? { fix: e.fix } : {}) })
    }
  }
  const lines = []
  src.split('\n').forEach((s, k) => {
    let q = 0,
      o = '',
      st = []
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '"') q ^= 1
      if (!q && s[i] === '/' && s[i + 1] === '/') break
      if (!q && s[i] === ';') {
        st.push(o)
        o = ''
        continue
      }
      o += s[i]
    }
    st.push(o)
    st.forEach(x => x.trim() && lines.push([x.trim(), k + 1]))
  })
  const mat = (col, o = {}) => {
    const m = { c: col, m: 0, r: 0.5, e: 0, pk: 0, ps: 1, pc: [0, 0, 0], ...o },
      k = JSON.stringify(m)
    if (k in mi) return mi[k]
    if (mats.length >= 64) throw new E('limit', 'more than 64 materials', 'use per-node col instead')
    mats.push(m)
    return (mi[k] = mats.length - 1)
  }
  const named = {},
    cst = (t, S) => {
      const e = low(parseX(t), 0, S)
      if (!isN(e))
        throw new E(
          'const',
          `"${t}" must be constant here`,
          'shape arguments are baked; animate pos rot scl col a instead',
        )
      if (!isFinite(e.v)) throw new E('nan', `"${t}" is not a finite number`, 'look for a division by zero')
      return e.v
    }
  const ccol = (t, S) =>
    [0, 1, 2].map(c => {
      const e = low(parseX(t), c, S)
      if (!isN(e)) throw new E('const', 'material color must be constant', 'animate with: col <expr> on the node')
      return e.v
    })
  const geom = (kind, fl, a) => {
    if (!a.every(isFinite))
      throw new E('nan', 'shape has a size that is not a finite number', 'check for zero radius or division by zero')
    if (a.length > 4000)
      throw new E(
        'limit',
        `shape has ${a.length} numbers, the limit is 4000`,
        'use fewer points, or split it into several shapes',
      )
    const k = kind + '|' + fl + '|' + a.join()
    if (k in gk) return gk[k]
    geos.push({ kind, fl, a: [...a] })
    return (gk[k] = geos.length)
  }
  const g3 = (at, args, S, def) => {
    if (!args.length) throw new E('args', 'missing value')
    for (let c = 0; c < 3; c++) {
      const t = args.length === 1 ? args[0] : (args[c] ?? def)
      if (t === undefined) throw new E('args', `needs 3 values, got ${args.length}`)
      glob[at + c] = low(parseX(t), args.length === 1 ? c : 0, S)
    }
  }
  const scale3 = (at, k) => {
    for (let c = 0; c < 3; c++) glob[at + c] = B('*', glob[at + c], k)
  }
  // split "a b key c d" into positional + keyed
  const split = (T, keys) => {
    const pos = [],
      kv = {}
    let k = null
    for (const t of T) {
      if (t in keys) {
        k = t
        kv[k] = []
      } else if (k && kv[k].length < keys[k]) kv[k].push(t)
      else if (k === null) pos.push(t)
      else throw new E('extra', `unexpected "${t}" after ${k}`, `keys here: ${Object.keys(keys).join(' ')}`)
    }
    return [pos, kv]
  }
  const one = (kv, k, S, d) => (kv[k] ? low(parseX(kv[k][0] ?? '0'), 0, S) : num(d))
  const run = (L, S, pre, par, pn) => {
    for (let li = 0; li < L.length; li++) {
      const [s, ln] = L[li]
      line = ln
      if (errs.length > 40) return
      if (/^def\b/.test(s)) {
        const T = s.split(/\s+/),
          b = []
        let j = li + 1
        while (j < L.length && !/^end\b/.test(L[j][0])) b.push(L[j++])
        wrap(() => {
          if (j >= L.length) throw new E('end', `def ${T[1]} has no end`, 'add a line: end')
        })
        wrap(() => {
          for (const k of T.slice(1))
            if (k in PROPS || k in LINK || k in SHAPES || k in TOP || k === 't' || k === 'i' || k === 'p')
              throw new E('reserved', `"${k}" is a reserved word`, 'rename it')
        })
        defs[T[1]] = { p: T.slice(2), b }
        li = j
        continue
      }
      const bad = errs.length
      wrap(() => stmt(s, S, pre, par, pn))
      if (errs.length > bad && /^(\w+:\s*)?blob\b/.test(s)) blob = []
    }
  } // a broken blob line must not turn its parts into errors too
  const stmt = (s, S, pre, par, pn) => {
    let m,
      name = null
    if ((m = /^([A-Za-z_]\w*):\s*/.exec(s))) {
      name = m[1]
      s = s.slice(m[0].length)
      if (name in PROPS || name in LINK || name in SHAPES || name in TOP)
        throw new E(
          'reserved',
          `label "${name}" is a reserved word`,
          `rename it, e.g. ${name}1:, here and in every "in ${name}"`,
        )
    }
    let T = toks(s),
      h = T.shift()
    if (!h) throw new E('args', `label "${name}" has no shape after it`, `${name}: grp   or   ${name}: sph 1 ...`)
    if (h && /^[+&-]./.test(h) && PRIM[h.slice(1)] !== undefined) {
      T.unshift(h.slice(1))
      h = h[0]
    }
    if (h === '+' || h === '-' || h === '&') {
      if (!blob) throw new E('blob', `"${h}" line must follow a blob`, 'start with: blob res 48')
      const sh = T.shift()
      if (!(sh in PRIM)) throw new E('prim', `unknown blob primitive "${sh}"`, `use ${Object.keys(PRIM).join(' ')}`)
      const [a, kv] = split(T, { at: 3, rot: 3, k: 1, rd: 1, mir: 0 }),
        v = a.map(t => cst(t, S)),
        V = k => (kv[k] || []).map(t => cst(t, S)),
        at = V('at'),
        ro = V('rot')
      let q = [v[0] ?? 1, v[1] ?? 0, v[2] ?? 0]
      if (sh === 'box') q = [v[0] / 2, (v[1] ?? v[0]) / 2, (v[2] ?? v[0]) / 2]
      if (sh === 'cap' || sh === 'cyl') q = [v[0], v[1] / 2, 0]
      if (sh === 'ell') q = [v[0], v[1] ?? v[0], v[2] ?? v[0]]
      blob.push([
        { '+': 0, '-': 1, '&': 2 }[h],
        PRIM[sh] + (kv.mir ? 16 : 0),
        ...q,
        V('k')[0] ?? 0,
        V('rd')[0] ?? 0,
        at[0] ?? 0,
        at[1] ?? 0,
        at[2] ?? 0,
        ro[0] ?? 0,
        ro[1] ?? 0,
        ro[2] ?? 0,
        0,
      ])
      return
    }
    if (blob) {
      blob = null
    }
    switch (h) {
      case 'cam': {
        const [a, kv] = split(T, { at: 3, fov: 1, roll: 1 })
        if (a.length) g3(0, a, S)
        if (kv.at) g3(3, kv.at, S)
        if (kv.fov) glob[6] = one(kv, 'fov', S)
        if (kv.roll) glob[7] = one(kv, 'roll', S)
        return
      }
      case 'sun': {
        const [a, kv] = split(T, { col: 1, i: 1, sh: 1, soft: 1 })
        if (a.length) g3(8, a, S)
        g3(11, kv.col || ['#fff'], S)
        scale3(11, one(kv, 'i', S, 3))
        if (kv.sh) glob[14] = one(kv, 'sh', S)
        if (kv.soft) glob[15] = one(kv, 'soft', S)
        return
      }
      case 'lamp': {
        if (nla >= 8) throw new E('limit', 'more than 8 lamps', 'use disc, or e (emission) on a mat')
        const o = 76 + 8 * nla++,
          [a, kv] = split(T, { col: 1, i: 1, r: 1 })
        g3(o, a, S)
        glob[o + 3] = one(kv, 'r', S, 20)
        g3(o + 4, kv.col || ['#fff'], S)
        scale3(o + 4, one(kv, 'i', S, 10))
        glob[40] = num(nla)
        return
      }
      case 'sky': {
        const [a, kv] = split(T, { i: 1, ao: 1 })
        if (kv.ao) glob[42] = one(kv, 'ao', S)
        if (a.length === 1) throw new E('args', 'sky needs top [horizon] ground colors')
        if (a.length) {
          g3(16, [a[0]], S)
          g3(22, [a[a.length - 1]], S)
        }
        if (a.length > 2) g3(19, [a[1]], S)
        else if (a.length) {
          for (let c = 0; c < 3; c++) glob[19 + c] = B('*', B('+', glob[16 + c], glob[22 + c]), num(0.5))
          glob[41] = num(0)
        }
        if (kv.i) glob[25] = one(kv, 'i', S)
        return
      }
      case 'disc': {
        if (ngl >= 4) throw new E('limit', 'more than 4 discs')
        const o = 44 + 8 * ngl++,
          [a, kv] = split(T, { size: 1, col: 1, i: 1 })
        g3(o, a, S)
        const v = [0, 1, 2].map(c => glob[o + c])
        const l = C('sqrt', B('+', B('*', v[0], v[0]), B('+', B('*', v[1], v[1]), B('*', v[2], v[2]))))
        v.forEach((x, c) => (glob[o + c] = B('/', x, l)))
        glob[o + 3] = C('cos', B('*', one(kv, 'size', S, 25), num(Math.PI / 180)))
        g3(o + 4, kv.col || ['#fff'], S)
        scale3(o + 4, one(kv, 'i', S, 3))
        glob[39] = num(ngl)
        return
      }
      case 'bg': {
        if (T[0] === 'none') glob[32] = num(3)
        else if (T[0] === 'sky') glob[32] = num(0)
        else {
          g3(26, [T[0] ?? '#000'], S)
          if (T[1]) g3(29, [T[1]], S)
          glob[32] = num(T[1] ? 2 : 1)
        }
        return
      }
      case 'fog':
        g3(33, [T[0]], S)
        glob[36] = low(parseX(T[1] ?? '.05'), 0, S)
        return
      case 'tone': {
        const [a, kv] = split(T, { exp: 1 }),
          q = { none: 0, soft: 1, film: 2 }[a[0] ?? 'soft']
        if (q === undefined) throw new E('tone', `unknown tone "${a[0]}"`, 'soft | film | none')
        glob[38] = num(q)
        if (kv.exp) glob[37] = one(kv, 'exp', S)
        return
      }
      case 'mat': {
        const n = T.shift()
        if (!n || isX(n)) throw new E('args', 'mat needs a name', 'mat gold #fc6 m 1 r .2')
        if (n in PROPS || n in LINK || n in SHAPES)
          throw new E('reserved', `"${n}" is a reserved word`, 'pick another material name')
        const [a, kv] = split(T, { m: 1, r: 1, e: 1, chk: 2, str: 2, grd: 2, noi: 2 }),
          o = {}
        for (const k of ['m', 'r', 'e']) if (kv[k]) o[k] = cst(kv[k][0], S)
        ;['chk', 'str', 'grd', 'noi'].forEach((k, q) => {
          if (kv[k]) {
            o.pk = q + 1
            o.ps = cst(kv[k][0] ?? '1', S)
            o.pc = ccol(kv[k][1] ?? '#000', S)
          }
        })
        named[n] = mat(ccol(a[0] ?? '#ccc', S), o)
        return
      }
      case 'var':
        if (/^([tinp]|pi|tau)$/.test(T[0]) || T[0] in PROPS || T[0] in LINK)
          throw new E('reserved', `"${T[0]}" is a reserved word`, 'pick another name for the var')
        if (nv.n >= 64) throw new E('limit', 'more than 64 vars')
        vars[T[0]] = { i: nv.n++, v: cst(T[1] ?? '0', S) }
        return
      case 'let':
        if (/^([tinp]|pi|tau)$/.test(T[0]) || T[0] in PROPS || T[0] in LINK)
          throw new E('reserved', `"${T[0]}" is a reserved word`, 'pick another name for the let')
        for (const k in memo) delete memo[k]
        lets[T[0]] = parseX(T.slice(T[1] === '=' ? 2 : 1).join(' '))
        return
      case 'end':
        throw new E('end', 'end without def')
    }
    // prefab
    if (h in defs) {
      const d = defs[h],
        a = []
      while (T.length && !(T[0] in PROPS)) a.push(T.shift())
      if (a.length > d.p.length)
        throw new E('args', `${h} takes ${d.p.length} arguments (${d.p.join(' ')}), got ${a.length}`)
      const sc = { ...S, arg: {} }
      d.p.forEach((k, q) => (sc.arg[k] = [parseX(a[q] ?? '0'), S]))
      if ((S.dep || 0) > 8) throw new E('cycle', `def ${h} includes itself`)
      const id = node('grp', T, S, name, pre, par, pn),
        g = nodes[id - 1]
      const at = line
      run(d.b, { ...sc, dep: (S.dep || 0) + 1 }, (name || h + id) + '.', id, g.n)
      line = at
      return
    }
    if (!(h in SHAPES)) {
      const all = [...Object.keys(SHAPES), ...Object.keys(TOP), ...Object.keys(defs)],
        q = near(h, all)
      throw new E('stmt', `unknown statement "${h}"`, q ? `did you mean ${q}?` : `statements: ${all.join(' ')}`)
    }
    node(h, T, S, name, pre, par, pn)
  }
  const node = (h, T, S, name, pre, par, pn) => {
    const a = [],
      o = {},
      P = {}
    let ma = null,
      k = null
    for (let q = 0; q < T.length; q++) {
      const t = T[q]
      if (t in PROPS) {
        const c = PROPS[t],
          v = []
        while (v.length < c && q + 1 < T.length && !(T[q + 1] in PROPS) && !(T[q + 1] in named) && !(T[q + 1] in LINK))
          v.push(T[++q])
        if (c && !v.length) throw new E('args', `${t} needs a value`)
        if (t === 'pos' || t === 'rot') {
          if (v.length === 2) throw new E('args', `${t} needs 3 values or 1 vector expression, got 2`)
        }
        if (t === 'scl' && v.length === 2) throw new E('args', 'scl needs 1 or 3 values')
        P[t] = v
      } else if (t in LINK && h !== 'grp') {
        o[t] = LINK[t] ? cst(T[++q] ?? '0', S) : 1
      } else if (t in named) ma = named[t]
      else if (/^#[0-9a-fA-F]{3,6}$/.test(t)) ma = mat(hex(t))
      else if (t[0] === '"') a.push(t.slice(1, -1))
      else if (/,/.test(t) && t[0] !== '(' && !/^[a-z]+\(/i.test(t)) a.push(t.split(',').map(x => cst(x, S)))
      else if (isX(t) || t in lets || (S.arg && t in S.arg))
        a.push(h === 'ext' && /^(star|ngon)\(/.test(t) ? shape2(t, S) : cst(t, S))
      else if (['t', 'i', 'p'].includes(t) || t in vars || BUILTIN.includes(t))
        throw new E(
          'const',
          `"${t}" varies, but ${h} arguments are baked at compile time`,
          'animate pos rot scl col a instead, e.g. scl 1+.2*sin(t)',
        )
      else {
        const q = near(t, [...Object.keys(named), ...Object.keys(PROPS), ...Object.keys(LINK)])
        throw new E('token', `unknown "${t}" in ${h}`, q ? `did you mean ${q}?` : `define it: mat ${t} #888`)
      }
    }
    if (ma === null) ma = mat([0.6, 0.6, 0.6])
    const n = P.n ? Math.round(cst(P.n[0], S)) : 1
    if (!(n >= 1 && n <= 1e6)) throw new E('range', `n must be 1..1000000, got ${n}`)
    let pa = par
    if (P.in) {
      const id = lab[pre + P.in[0]] ?? lab[P.in[0]]
      if (!id)
        throw new E(
          'parent',
          `unknown parent "${P.in[0]}"`,
          near(P.in[0], Object.keys(lab))
            ? `did you mean ${near(P.in[0], Object.keys(lab))}?`
            : 'define the parent before its children, with a label: name: grp ...',
        )
      pa = id
      pn = nodes[id - 1].n
    }
    const N = n * (pn || 1),
      A = a.filter(x => typeof x === 'number'),
      need = (c, u) => {
        if (A.length < c) throw new E('args', `${h} needs ${c} numbers, got ${A.length}`, `${h} ${u || SHAPES[h]}`)
      }
    const fl = (P.host ? 2 : 0) | (P.nosh ? 4 : 0) | (P.hid ? 16 : 0)
    if (P.host && name === null) throw new E('host', 'host nodes need a label', 'name: ' + h + ' ... host')
    const add = (geo, bs, x = {}) => {
      if (nodes.length >= 65000) throw new E('limit', 'too many nodes')
      const sc = { ...S, pn: pn || 1, pk: n, cn: x.cn },
        ch = [],
        v3 = (at, v, d) => {
          if (!v) return
          if (at === 6 && v.length === 1) {
            const e = [0, 1, 2].map(c => low(parseX(v[0]), c, sc))
            if (I0(e[0]) === I0(e[1]) && I0(e[0]) === I0(e[2])) {
              ch[6] = e[0]
              ch.u = 1
            } else e.forEach((q, c) => (ch[6 + c] = q))
            return
          }
          for (let c = 0; c < 3; c++) ch[at + c] = low(parseX(v.length === 1 ? v[0] : v[c]), v.length === 1 ? c : 0, sc)
        }
      v3(0, P.pos)
      v3(3, P.rot)
      v3(6, P.scl)
      v3(9, P.col)
      if (P.a) ch[12] = low(parseX(P.a[0]), 0, sc)
      if (x.dx) ch[0] = B('+', ch[0] || num(0), num(x.dx))
      for (const c of [0, 1, 2, 3, 4, 5]) if (ch[c] && isN(ch[c]) && ch[c].v === 0) delete ch[c]
      for (const c of [6, 7, 8, 12]) if (ch[c] && isN(ch[c]) && ch[c].v === 1 && !(c === 6 && ch.u && 0)) delete ch[c]
      if (ch.u && !ch[6]) ch.u = 0
      nodes.push({
        geo,
        mat: ma,
        par: pa || 0,
        n: N,
        i0: x.i0 || 0,
        nn: x.nn || n,
        fl,
        bs,
        ch,
        line,
        name: name ? pre + name : null,
        kind: h,
      })
      return nodes.length
    }
    let id
    switch (h) {
      case 'grp':
        id = add(0)
        break
      case 'box': {
        need(1)
        const w = A[0],
          b = A[1] ?? w,
          d = A[2] ?? w
        id = o.bev
          ? add(geom(0, 0, [w, b, d, Math.min(o.bev, w / 2, b / 2, d / 2)]))
          : add(geom(0, 0, [1, 1, 1, 0]), [w, b, d])
        break
      }
      case 'sph':
        need(1)
        id = add(geom(1, 1, []), [A[0], A[0], A[0]])
        break
      case 'pln':
        need(1)
        id = add(geom(9, 0, []), [A[0], 1, A[1] ?? A[0]])
        break
      case 'cyl':
      case 'cone': {
        need(2)
        const r = A[0],
          H = A[1],
          r2 = h === 'cone' ? 0 : (A[2] ?? r),
          pr = (R, Q, H) => [0, -H / 2, R, -H / 2, ...(Q > 0 ? [Q, H / 2] : []), 0, H / 2]
        id = o.bev
          ? add(geom(2, 0, [o.bev, ...pr(r, r2, H)]))
          : add(geom(2, 0, [0, ...pr(1, r3(r2 / r), 1)]), [r, H, r])
        break
      }
      case 'cap':
        need(2)
        id = add(geom(3, 1, [1, r3(A[1] / A[0])]), [A[0], A[0], A[0]])
        break
      case 'tor':
        need(2)
        id = add(geom(4, 1, [r3(A[1] / A[0])]), [A[0], A[0], A[0]])
        break
      case 'lathe': {
        const p = a.filter(Array.isArray).flat()
        if (p.length < 4) throw new E('args', 'lathe needs at least 2 r,y points', 'lathe 0,0 .5,0 .3,1 0,1')
        id = add(geom(2, o.smooth ? 1 : 0, [o.bev || 0, ...p]))
        break
      }
      case 'tube': {
        const p = a.filter(Array.isArray).map(q => [q[0], q[1], q[2] ?? 0])
        if (p.length < 2) throw new E('args', 'tube needs at least 2 x,y,z points', SHAPES.tube)
        if (p.length > 127) throw new E('limit', 'tube has more than 127 points')
        id = add(geom(5, 1, [o.rad ?? 0.05, p.length + (o.closed ? 128 : 0), ...p.flat()]))
        break
      }
      case 'ext': {
        const H = o.depth ?? 0.2
        let ps = []
        const st = a.find(x => typeof x === 'string')
        if (st) {
          ps = svg(st)
          if (!ps.length) throw new E('svg', 'path has no closed area')
          let b = [1e9, 1e9, -1e9, -1e9]
          ps.flat().forEach((v, q) => {
            b[q & 1] = Math.min(b[q & 1], v)
            b[2 + (q & 1)] = Math.max(b[2 + (q & 1)], v)
          })
          const k = (o.size ?? 1) / (b[3] - b[1] || 1)
          ps = ps.map(p => p.map((v, q) => r3(q & 1 ? -(v - (b[1] + b[3]) / 2) * k : (v - (b[0] + b[2]) / 2) * k)))
        } else ps = [a.filter(Array.isArray).flat()]
        for (const p of ps) {
          if (p.length < 6) throw new E('args', 'ext needs at least 3 x,y points', SHAPES.ext)
          id = add(geom(6, 0, [H, o.bev || 0, ...p]))
        }
        break
      }
      case 'text': {
        const st = a.find(x => typeof x === 'string'),
          sz = A[0] ?? 1,
          w = o.rad ?? sz * 0.07
        if (!st) throw new E('args', 'text needs a "string"', SHAPES.text)
        const gl = []
        let x = 0
        for (const c of st) {
          if (c === ' ') {
            x += sz * 0.6
            continue
          }
          const g = glyph(c, sz)
          if (!g)
            throw new E(
              'glyph',
              `no glyph for "${c}"`,
              'supported: A-Z 0-9 ' +
                Object.keys(FONT)
                  .filter(c => /\W/.test(c))
                  .join(''),
            )
          gl.push({ g, x: x + w })
          x += g.w + w * 2 + sz * 0.13
        }
        const W2 = (x - sz * 0.13) / 2,
          enc = (g, dx) =>
            g.st.flatMap(({ p, cl }) => [p.length + (cl ? 128 : 0), ...p.flatMap(q => [r3(q[0] + dx), r3(q[1]), 0])])
        if (o.each)
          gl.forEach((q, z) => {
            id = add(geom(5, 1, [w, ...enc(q.g, -q.g.w / 2)]), null, {
              dx: r3(q.x + q.g.w / 2 - W2),
              i0: z,
              nn: gl.length,
              cn: gl.length,
            })
          })
        else id = add(geom(5, 1, [w, ...gl.flatMap(q => enc(q.g, q.x - W2))]))
        break
      }
      case 'blob':
        blob = []
        id = add(-1)
        nodes[id - 1].blob = blob
        nodes[id - 1].res = o.res ?? 48
        break
      case 'mesh': {
        const f = a.find(x => typeof x === 'string'),
          q = opt.mesh?.(f)
        if (!q)
          throw new E('mesh', `cannot load mesh "${f}"`, 'compile with the CLI, or pass opt.mesh = name => {pos,idx}')
        const own = ma,
          ex = T.some(t => t in named || t[0] === '#')
        for (const g of [].concat(q)) {
          geos.push({ kind: 8, fl: 0, raw: packMesh(g, opt.bits || 12) })
          ma = !ex && g.mat ? mat(g.mat.c, { m: g.mat.m, r: g.mat.r }) : own
          id = add(geos.length)
        }
        break
      }
    }
    if (name !== null) lab[pre + name] = id
    return id
  }
  run(lines, S0, '', 0, 1)
  for (const d of nodes)
    if (d.blob) {
      line = d.line
      wrap(() => {
        if (!d.blob.length) throw new E('blob', 'blob has no primitives', 'add lines like: + sph .5 at 0 0 0 k .1')
        if (d.blob.length > 64)
          throw new E('limit', `blob has ${d.blob.length} parts, the limit is 64`, 'split it into two blobs')
        const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]
        for (const p of d.blob) {
          if (p[0]) continue
          const q = p[1] & 15,
            r =
              q === 0
                ? p[2]
                : q === 1
                  ? Math.hypot(p[2], p[3], p[4])
                  : q === 4
                    ? p[2] + p[3]
                    : q === 5
                      ? Math.max(p[2], p[3], p[4])
                      : p[2] + p[3],
            ro = p[10] || p[11] || p[12],
            e =
              q === 1 && !ro
                ? [p[2], p[3], p[4]]
                : (q === 2 || q === 3) && !ro
                  ? [p[2], p[3] + (q === 2 ? p[2] : 0), p[2]]
                  : q === 5 && !ro
                    ? [p[2], p[3], p[4]]
                    : [r, r, r]
          for (let c = 0; c < 3; c++)
            for (const s of c === 0 && p[1] & 16 ? [1, -1] : [1]) {
              const x = p[7 + c] * s
              b[c] = Math.min(b[c], x - e[c] - p[5] * 0.25)
              b[3 + c] = Math.max(b[3 + c], x + e[c] + p[5] * 0.25)
            }
        }
        if (b[0] > b[3]) throw new E('blob', 'first primitive must be +')
        d.geo = geom(7, 1, [Math.min(d.res, 96), ...b.map(r3), ...d.blob.flat()])
      })
    }
  if (!nodes.length && !errs.length)
    errs.push({ line: 0, code: 'empty', msg: 'scene has no shapes', fix: 'add e.g.: sph 1 #f60' })
  if (errs.length) return { errs, bin: null, names: {}, vars: {} }
  const w = new W()
  w.b.push(79, 71, 2)
  const vl = Object.values(vars).sort((a, b) => a.i - b.i)
  w.u(nv.n)
  vl.forEach(v => w.num(v.v))
  const gs = Object.keys(glob)
  w.u(gs.length)
  gs.forEach(k => {
    w.b.push(+k)
    w.chans([glob[k]], I0)
  })
  w.u(mats.length)
  mats.forEach(m => {
    ;[...m.c, m.m, m.r, m.e, m.pk].forEach(v => w.num(v))
    if (m.pk) [m.ps, ...m.pc, 0].forEach(v => w.num(v))
  })
  w.u(geos.length)
  geos.forEach(g => {
    w.b.push(g.kind, g.fl)
    if (g.raw) for (const x of g.raw) w.b.push(x)
    else {
      w.u(g.a.length)
      g.a.forEach(v => w.num(v))
    }
  })
  w.u(nodes.length)
  nodes.forEach(d => {
    const bs = d.bs && d.bs.some(v => v !== 1)
    w.u(d.geo)
      .u(d.mat)
      .u(d.par)
      .u(d.n)
      .u(d.i0)
      .u(d.nn)
      .u(d.fl | (bs ? 256 : 0))
    if (bs) d.bs.forEach(v => w.num(v))
    let m = 0
    for (let c = 0; c < 13; c++) if (d.ch[c]) m |= 1 << c
    if (d.ch.u) m |= 8192
    w.u(m)
    line = d.line
    wrap(() => {
      const on = [...Array(13).keys()].filter(c => d.ch[c]),
        f = q =>
          w.chans(
            on.filter(q).map(c => d.ch[c]),
            I0,
          )
      if (d.fl & 2) {
        f(c => c < 9)
        f(c => c > 8)
      } else f(() => 1)
    })
  })
  if (errs.length) return { errs, bin: null, names: {}, vars: {} }
  const te = new TextEncoder(),
    nm = l => {
      w.u(l.length)
      l.forEach(([s, i]) => {
        const b = te.encode(s)
        w.u(i).u(b.length)
        b.forEach(x => w.b.push(x))
      })
    }
  const pub = opt.names
    ? nodes.map((d, i) => [d.name, i]).filter(x => x[0])
    : nodes
        .map((d, i) => [d.name, i])
        .filter(([s, i]) => s && (nodes[i].kind !== 'grp' || nodes[i].fl & 2) && !s.includes('.'))
  nm(pub)
  nm(Object.entries(vars).map(([k, v]) => [k, v.i]))
  return {
    bin: Uint8Array.from(w.b),
    errs,
    names: lab,
    vars,
    nodes,
    info: {
      nodes: nodes.length,
      instances: nodes.reduce((s, d) => s + d.n, 0),
      geometries: geos.length,
      materials: mats.length,
    },
  }
}
// ---- mesh packer: weld, reorder, quantise, delta-varint. {pos:Float32Array xyz, idx, nrm?} -> bytes
export function packMesh({ pos, idx, nrm }, bits = 12) {
  const nv0 = pos.length / 3,
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9]
  for (let i = 0; i < pos.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], pos[i])
    hi[i % 3] = Math.max(hi[i % 3], pos[i])
  }
  const Q = (1 << bits) - 1,
    q = new Int32Array(pos.length)
  for (let i = 0; i < pos.length; i++) q[i] = Math.round(((pos[i] - lo[i % 3]) / (hi[i % 3] - lo[i % 3] || 1)) * Q)
  const key = new Map(),
    re = new Int32Array(nv0)
  for (let i = 0; i < nv0; i++) {
    const k =
      q[3 * i] +
      ',' +
      q[3 * i + 1] +
      ',' +
      q[3 * i + 2] +
      (nrm ? ',' + [0, 1, 2].map(c => Math.round(nrm[3 * i + c] * 3)).join() : '')
    if (!key.has(k)) key.set(k, i)
    re[i] = key.get(k)
  }
  let tr = []
  const ix = idx || [...Array(nv0).keys()]
  for (let i = 0; i < ix.length; i += 3) {
    const a = re[ix[i]],
      b = re[ix[i + 1]],
      c = re[ix[i + 2]]
    if (a !== b && b !== c && a !== c) tr.push([a, b, c])
  }
  // greedy edge-walk so most new vertices are predicted from the shared edge
  const em = new Map(),
    ek = (a, b) => a * nv0 + b
  tr.forEach((t, i) => {
    for (let k = 0; k < 3; k++) em.set(ek(t[k], t[(k + 1) % 3]), i)
  })
  const used = new Uint8Array(tr.length),
    ord = []
  let scan = 0
  const stack = []
  while (ord.length < tr.length) {
    let t = -1,
      e = null
    while (stack.length) {
      const [a, b] = stack.pop(),
        j = em.get(ek(b, a))
      if (j !== undefined && !used[j]) {
        t = j
        e = [b, a]
        break
      }
    }
    if (t < 0) {
      while (used[scan]) scan++
      t = scan
      e = [tr[t][0], tr[t][1]]
    }
    used[t] = 1
    const T = tr[t]
    let r = 0
    while (T[r] !== e[0]) r++
    const v = [T[r], T[(r + 1) % 3], T[(r + 2) % 3]]
    ord.push(v)
    stack.push([v[2], v[0]], [v[1], v[2]])
  }
  const w = new W(),
    mp = new Map()
  let hw = 0,
    last = [0, 0, 0]
  const body = new W()
  for (const v of ord)
    v.forEach((x, k) => {
      if (mp.has(x)) {
        body.u(hw - mp.get(x))
        return
      }
      mp.set(x, hw++)
      body.u(0)
      if (k === 2) last = [0, 1, 2].map(c => (q[3 * v[0] + c] + q[3 * v[1] + c]) >> 1)
      for (let c = 0; c < 3; c++) {
        const d = q[3 * x + c] - last[c]
        body.u(((d << 1) ^ (d >> 31)) >>> 0)
        last[c] = q[3 * x + c]
      }
    })
  if (hw > 65500) throw new E('limit', 'mesh part exceeds 65500 vertices', 'split the mesh')
  w.u(hw).u(ord.length).u(bits)
  ;[...lo, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]].forEach(v => {
    w.b.push(1)
    f32[0] = v
    w.b.push(...new Uint8Array(f32.buffer))
  })
  return w.b.concat(body.b)
}
