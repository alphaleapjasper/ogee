// Karst pillars, grown at load: a column whose radius is pushed in and out by joints, strata and noise.
// Ogee asks for them by name: mesh "pillar-1". Nothing is downloaded.
const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const ease = f => f * f * (3 - 2 * f)
// value noise that wraps around the column after px cells
const noise = (x, y, px, s) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = ease(x - i),
    v = ease(y - j),
    w = k => ((k % px) + px) % px,
    a = hash(w(i), j, s),
    b = hash(w(i + 1), j, s),
    c = hash(w(i), j + 1, s),
    d = hash(w(i + 1), j + 1, s)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const ridge = (x, y, px, s) => 1 - Math.abs(noise(x, y, px, s) * 2 - 1)

/** height 1, base at y 0, radius about .16. around x up quads */
export function pillar(seed, around = 150, up = 210) {
  const pos = [],
    idx = [],
    ledges = Array.from({ length: 15 }, (_, k) => (k + 0.2 + 0.7 * hash(k, 1, seed)) / 15)
  for (let j = 0; j <= up; j++) {
    const v = j / up
    // strata: the wall steps back a little above every ledge
    let step = 0,
      cut = 0
    for (const l of ledges) {
      step += ease(Math.min(1, Math.max(0, (v - l) / 0.006)))
      cut += Math.exp(-(((v - l + 0.006) / 0.005) ** 2))
    }
    for (let i = 0; i <= around; i++) {
      const u = i / around,
        a = u * Math.PI * 2
      const bend = noise(u * 5, v * 4, 5, seed + 3) * 0.9,
        bulk = 0.72 + 0.62 * noise(u * 4, v * 1.7, 4, seed),
        joint = ridge(u * 9 + bend, v * 1.3, 9, seed + 5) ** 3,
        flute = ridge(u * 26 + bend * 2, v * 3.5, 26, seed + 7) ** 2,
        block = Math.round(noise(u * 13, v * 17, 13, seed + 11) * 4) / 4,
        grain = noise(u * 48, v * 60, 48, seed + 13)
      let r = bulk * (1.16 - 0.034 * step) + 0.2 * (block - 0.5) + 0.07 * (grain - 0.5)
      r -= 0.42 * joint + 0.13 * flute + 0.09 * cut * noise(u * 7, v * 40, 7, seed + 17)
      r += 0.55 * Math.exp(-v * 16)
      const top = 0.86 + 0.13 * noise(u * 6, 3, 6, seed + 19)
      r *= v > top ? Math.sqrt(Math.max(0, 1 - ((v - top) / (1.0001 - top)) ** 2)) : 1
      r = Math.max(j === up ? 0 : 0.02, r) * 0.15
      const lean = 0.035 * Math.sin(v * 2.4 + seed)
      pos.push(Math.cos(a) * r + lean, v, -Math.sin(a) * r + lean * 0.6)
    }
  }
  const w = around + 1
  for (let j = 0; j < up; j++)
    for (let i = 0; i < around; i++) {
      const a = j * w + i,
        b = a + w
      idx.push(a, a + 1, b + 1, a, b + 1, b)
    }
  return { pos, idx }
}
export const mesh = name => {
  const m = /^pillar-(\d+)$/.exec(name)
  return m ? pillar(+m[1]) : null
}
