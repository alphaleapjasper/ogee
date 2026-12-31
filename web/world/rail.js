// The camera's path through the valley. Stops with an id belong to a section of the page; the others lie between them.
/** @typedef {{id?:string, cam:number[], at:number[], fov:number, hr?:number, white?:number, look?:number, reach?:number, pearl?:{c:number[], r:number[]}}} Stop */

/** @type {Stop[]} */
export const STOPS = [
  { id: 'top', cam: [0, 3.4, 36], at: [0, 17, -40], fov: 46, reach: 92, pearl: { c: [4, 42, -74], r: [46, 11, 38] } },
  { cam: [-8.4, 2.7, 27], at: [-15, 2.2, 6], fov: 44 },
  { id: 'army', cam: [-32, 15, 44], at: [6, 3, -30], fov: 46, reach: 62, pearl: { c: [-2, 17, -26], r: [38, 5, 26] } },
  { cam: [16, 24, 18], at: [14, 34, -70], fov: 50 },
  { id: 'dragon', cam: [36, 38, -34], at: [0, 40, -96], fov: 46, look: 0.86, reach: 70, pearl: { c: [-6, 42, -96], r: [34, 8, 26] } },
  { id: 'light', cam: [-46, 40, 70], at: [14, 26, -120], fov: 50, hr: -1, reach: 130, pearl: { c: [20, 62, -110], r: [52, 12, 44] } },
  { id: 'twin', cam: [-24, 8, 46], at: [2, 25, -90], fov: 50, hr: 1, reach: 110, pearl: { c: [6, 48, -88], r: [50, 10, 40] } },
  { id: 'source', cam: [-6, 7, 44], at: [44, 20, -104], fov: 50, reach: 110, pearl: { c: [-22, 52, -110], r: [36, 12, 40] } },
  { cam: [0, 8, -20], at: [0, 28, -150], fov: 52, pearl: { c: [0, 40, -170], r: [22, 8, 30] } },
  { id: 'gate', cam: [0, 9, -92], at: [0, 33, -190], fov: 56, pearl: { c: [0, 34, -196], r: [12, 7, 34] } },
  { cam: [0, 15, -176], at: [0, 21, -270], fov: 60, white: 0.45, pearl: { c: [0, 30, -330], r: [20, 6, 30] } },
  { id: 'docs', cam: [0, 18, -214], at: [0, 20, -300], fov: 60, white: 1, pearl: { c: [0, 30, -330], r: [20, 6, 30] } },
] // prettier-ignore

const DEFAULTS = { hr: 0, white: 0, look: 0, reach: 90, pearl: { c: [0, 50, -96], r: [50, 12, 40] } }
const lerp = (a, b, u) => a + (b - a) * u
const lerp3 = (a, b, u) => a.map((v, k) => lerp(v, b[k], u))
// Catmull-Rom, so the camera does not turn a corner at a stop
const curve = (a, b, c, d, u) =>
  b.map((v, k) => {
    const p = a[k], q = c[k], r = d[k] // prettier-ignore
    return 0.5 * (2 * v + (q - p) * u + (2 * p - 5 * v + 4 * q - r) * u * u + (3 * v - p - 3 * q + r) * u ** 3)
  })

/** everything the stage needs to know at position p, 0 .. STOPS.length-1 */
export function rail(p) {
  const n = STOPS.length - 1,
    q = Math.min(n, Math.max(0, p)),
    i = Math.min(n - 1, Math.floor(q)),
    u = q - i,
    S = k => ({ ...DEFAULTS, ...STOPS[Math.min(n, Math.max(0, k))] }),
    [z, a, b, c] = [S(i - 1), S(i), S(i + 1), S(i + 2)]
  return {
    cam: curve(z.cam, a.cam, b.cam, c.cam, u),
    at: curve(z.at, a.at, b.at, c.at, u),
    fov: lerp(a.fov, b.fov, u),
    hr: lerp(a.hr, b.hr, u),
    white: lerp(a.white, b.white, u) ** 2,
    look: lerp(a.look, b.look, u),
    reach: lerp(a.reach, b.reach, u),
    pearl: { c: lerp3(a.pearl.c, b.pearl.c, u), r: lerp3(a.pearl.r, b.pearl.r, u) },
  }
}

/**
 * Turns the scroll position into a place on the rail.
 * @param {{id:string, y:number}[]} marks where each section is centred, in page order
 * @param {number} y current scroll position
 */
export function place(marks, y) {
  const at = marks.map(m => ({ y: m.y, p: STOPS.findIndex(s => s.id === m.id) })).filter(m => m.p >= 0)
  if (!at.length) return 0
  if (y <= at[0].y) return at[0].p
  for (let i = 0; i + 1 < at.length; i++) {
    const a = at[i],
      b = at[i + 1]
    if (y > b.y) continue
    const u = Math.min(1, Math.max(0, ((y - a.y) / Math.max(1, b.y - a.y) - 0.12) / 0.76))
    return lerp(a.p, b.p, u * u * (3 - 2 * u))
  }
  return at[at.length - 1].p
}

/** direction of the sun for an hour between -1 (day) and 1 (night, when it is the moon) */
export const sunAt = hr =>
  hr < 0 ? [-hr * 0.62, lerp(0.155, 0.8, -hr), lerp(-1, -0.55, -hr)] : [-0.38 * hr, lerp(0.155, 0.44, hr), -1]
/** light on the mist, and the mist itself */
export const airAt = hr => {
  const d = Math.max(0, -hr),
    n = Math.max(0, hr),
    m = (a, b, c) => lerp3(lerp3(a, b, n), c, d)
  return {
    sunCol: m([1, 0.72, 0.42], [0.5, 0.62, 0.9], [1, 0.95, 0.86]),
    mist: m([0.27, 0.225, 0.215], [0.05, 0.08, 0.15], [0.62, 0.69, 0.73]),
  }
}
