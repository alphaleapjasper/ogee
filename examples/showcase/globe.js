// land mask: Natural Earth (public domain), run lengths over rows of equal-area dots
const LAND =
  't212o8a1i2154181l11741u21336b14341e14156c145l51345e12b229272111435a27i7c331236954s2j2225b6251o111k23335262131y1212i5242d31F14k4262d41D113641f5271e4111B121b15e45i121122A161ke45i1512C153a1ah17i1323C172m11g18h32L161qh18j21P141sn31lR1C1k1123jU1D1opf152y1E1o11p616261A1G1nq62215532A122E1ns521121422232y1L1nt441512a2v11161H1nu471221a2u3251J1mx1125a11E13132M1ly18cF13123P1jz1abH142T1iA1d234I1v2b1132A1u1A1x211772z1o171A1B2781y1q174x1E25I1r27216r11E2572z1s2b5pL11s44251x1t2a793811P11s44191uu29875712P27F1v127a66781M2113F1v126c4711671Q25C1x113f3a761T22D1y1j3a114x3254uy122f2e371W211119sB1f1f1b1X2crA1i1a1c3Y2eq62qu272y3fA1mt12163y3gA1lv111153y3hA1kw13352221V2j11w1ky1235111142T2mv1iA1234126113O2pthB12917631H2rsfE11i51121G2qsfF13d411L2psgM11d161D2otfR1151N2mtg51K1331N2lth41H111432N2ksg33F1823N2ise43F1dN2guc52E1fL2guc43B1iJ2fv1c42A1kH2dx1a52A1kG2by19H1lE2by18H1kD2az17H1jB2az16H171aA2ay15H1558z27v37y27v35b1P17w31d1N15J31M13v31a1N13X21a1L13z31L13L43G43C4231v41Xd'
const D = 180 / Math.PI,
  at = (la, lo) => [Math.cos(la / D) * Math.sin(lo / D), Math.sin(la / D), Math.cos(la / D) * Math.cos(lo / D)]
// put instance i of a host node at unit vector v, standing upright on the sphere
const stand = (h, i, v, r = 1, s = 1) => {
  h.x[i] = v[0] * r
  h.y[i] = v[1] * r
  h.z[i] = v[2] * r
  h.rx[i] = Math.acos(v[1]) * D
  h.ry[i] = Math.atan2(v[0], v[2]) * D
  h.sx[i] = h.sy[i] = h.sz[i] = s
}
const HUBS = [
  [37.8, -122.4],
  [40.7, -74],
  [51.5, 0],
  [48.9, 2.3],
  [52.5, 13.4],
  [55.8, 37.6],
  [41, 29],
  [30, 31.2],
  [6.5, 3.4],
  [-1.3, 36.8],
  [-26.2, 28],
  [25.2, 55.3],
  [19.1, 72.9],
  [13.1, 80.3],
  [1.35, 103.8],
  [22.3, 114.2],
  [31.2, 121.5],
  [35.7, 139.7],
  [37.6, 127],
  [-33.9, 151.2],
  [-23.5, -46.6],
  [-34.6, -58.4],
  [19.4, -99.1],
  [43.7, -79.4],
]
export const connect = (s, pairs) => {
  const h = s.host('links')
  h.sx.fill(0)
  h.sy.fill(0)
  h.sz.fill(0)
  pairs.slice(0, h.n).forEach(([a, b], i) => {
    const A = at(...a),
      B = at(...b),
      m = A.map((v, k) => v + B[k]),
      l = Math.hypot(...m) || 1,
      k = l / 2,
      H = 1 + 0.42 * Math.sqrt(1 - k * k) + 0.02
    // the circle through both cities and the peak H above their midpoint
    const d = (H * H - 1) / (2 * (H - k)),
      r = H - d,
      n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]],
      q = Math.hypot(...n) || 1
    stand(
      h,
      i,
      n.map(v => v / q),
      0,
      r,
    )
    ;[h.x[i], h.y[i], h.z[i]] = m.map(v => (v / l) * d)
  })
}
export default s => {
  const dots = s.host('land'),
    A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ',
    ST = 1.7
  let p = 0,
    on = 0,
    left = 0,
    n = 0
  const next = () => {
    let v = 0,
      m = 1,
      c
    do {
      c = A.indexOf(LAND[p++])
      v += (c % 31) * m
      m *= 31
    } while (c >= 31)
    return v
  }
  left = next()
  for (let la = 84; la >= -60; la -= ST) {
    const m = Math.round((360 / ST) * Math.cos(la / D))
    for (let i = 0; i < m; i++) {
      while (!left) {
        on ^= 1
        left = next()
      }
      left--
      if (on) stand(dots, n++, at(la, ((i + 0.5) / m) * 360 - 180), 1.004)
    }
  }
  const hubs = s.host('hubs')
  HUBS.forEach((h, i) => stand(hubs, i, at(...h), 1.008))
  connect(
    s,
    Array.from({ length: 22 }, (_, i) => [HUBS[i], HUBS[(i * 7 + 9) % 24]]),
  )
}
