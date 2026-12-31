// Geometry synthesis: everything is generated from parameters at load. LODs cost zero payload bytes.
typedef struct {
  V *P;
  V *N;
  u16 *ix;
  u32 nv, ni;
} Mesh; // P=(x,y,z,packed normal+ao) N=(nx,ny,nz,ao)
typedef struct {
  Mesh l[4];
  V cen, ext;
  f32 rad;
  u32 kind, flags, nl;
  f32 fine;
} Geo; // flags:1 smooth(no creases) 2 ao
enum { G_BOX, G_SPH, G_LATHE, G_CAP, G_TOR, G_TUBE, G_EXT, G_SDF, G_MESH, G_PLN };
static Mesh mb;
static u32 mxv, mxi;
static void mbeg(u32 v, u32 i) {
  mxv = v;
  mxi = i;
  mb.P = AL(V, v);
  mb.N = AL(V, v);
  mb.ix = AL(u16, i);
  mb.nv = mb.ni = 0;
}
static NI u32 vtx(f32 x, f32 y, f32 z, f32 a, f32 b, f32 c) {
  if (mb.nv >= mxv || mb.nv > 65534) return 0;
  mb.P[mb.nv] = F4(x, y, z, 0);
  mb.N[mb.nv] = F4(a, b, c, 1);
  return mb.nv++;
}
static NI void tri(u32 a, u32 b, u32 c) {
  if (a == b || b == c || a == c || mb.ni + 3 > mxi) return;
  u16 *i = mb.ix + mb.ni;
  i[0] = a;
  i[1] = b;
  i[2] = c;
  mb.ni += 3;
}
static NI void quad(u32 a, u32 b, u32 c, u32 d) {
  tri(a, b, c);
  tri(a, c, d);
}
// oct-encode normal 12+12 bits, ao 8 bits
static NI u32 octp(V n) {
  f32 x = L0(n, 0), y = L0(n, 1), z = L0(n, 2), s = fabsf(x) + fabsf(y) + fabsf(z) + 1e-20f;
  x /= s;
  y /= s;
  if (z < 0) {
    f32 a = (1 - fabsf(y)) * (x < 0 ? -1 : 1), b = (1 - fabsf(x)) * (y < 0 ? -1 : 1);
    x = a;
    y = b;
  }
  return (u32)((x * .5f + .5f) * 4095 + .5f) | (u32)((y * .5f + .5f) * 4095 + .5f) << 12 |
         (u32)(clampf(L0(n, 3), 0, 1) * 255) << 24;
}
static COLD Mesh mend() { // normalize, pack, compact
  for (u32 i = 0; i < mb.nv; i++) {
    mb.P[i] = wasm_v128_andnot(mb.P[i], HUGE_(mb.P[i]));
    mb.N[i] = wasm_v128_andnot(mb.N[i], HUGE_(mb.N[i]));
    V n = mb.N[i], d = mul(n, n);
    f32 l = sqrtf(L0(d, 0) + L0(d, 1) + L0(d, 2));
    f32 a = L0(n, 3);
    n = l > 1e-12f ? dvd(n, S(l)) : F4(0, 1, 0, 0);
    n = wasm_f32x4_replace_lane(n, 3, a);
    mb.N[i] = n;
    mb.P[i] = wasm_i32x4_replace_lane(mb.P[i], 3, octp(n));
  }
  V *N = mb.P + mb.nv;
  __builtin_memmove(N, mb.N, mb.nv * 16);
  u16 *ix = (u16 *)(N + mb.nv);
  __builtin_memmove(ix, mb.ix, mb.ni * 2);
  mb.N = N;
  mb.ix = ix;
  hp = ((u32)(ix + mb.ni) + 15) & ~15u;
  return mb;
}
static f32 cs[130], sn[130];
static void circ(u32 n) {
  for (u32 i = 0; i <= n; i++) {
    f32 a = 2 * PI * (i % n) / n;
    cs[i] = cosf_(a);
    sn[i] = sinf_(a);
  }
}
// ---- revolve a profile of (r,y,nr,ny)
typedef struct {
  f32 x, y, a, b;
} Pt;
static COLD void revolve(Pt *p, u32 np, u32 seg) {
  circ(seg);
  mbeg((seg + 1) * np, seg * np * 6);
  for (u32 j = 0; j < np; j++)
    for (u32 i = 0; i <= seg; i++)
      vtx(p[j].x * cs[i], p[j].y, -p[j].x * sn[i], p[j].a * cs[i], p[j].b, -p[j].a * sn[i]);
  for (u32 j = 0; j + 1 < np; j++) {
    if (fabsf(p[j].x - p[j + 1].x) + fabsf(p[j].y - p[j + 1].y) < 1e-7f) continue;
    for (u32 i = 0; i < seg; i++) {
      u32 a = j * (seg + 1) + i, b = a + seg + 1;
      if (p[j + 1].x > 1e-7f) tri(a, b, b + 1);
      if (p[j].x > 1e-7f) tri(a, b + 1, a + 1);
    }
  }
}
static Pt pf[1200];
static u32 npf;
static NI void pp(f32 x, f32 y, f32 a, f32 b) {
  if (npf < 1200) { pf[npf++] = (Pt){x, y, a, b}; }
}
// polyline -> shaded profile: creases split, optional rounded corners, optional spline smoothing
static COLD void profile(f32 *q, u32 n, f32 bev, u32 smooth, u32 lod, u32 closed) {
  static f32 t[2400];
  f32 ar = 0;
  npf = 0;
  for (u32 i = 0; i + 1 < n; i++) ar += q[2 * i] * q[2 * i + 3] - q[2 * i + 2] * q[2 * i + 1];
  if (closed) ar += q[2 * n - 2] * q[1] - q[0] * q[2 * n - 1];
  if (ar > 0)
    for (u32 i = 0; i < n / 2; i++)
      for (u32 k = 0; k < 2; k++) {
        f32 s = q[2 * i + k];
        q[2 * i + k] = q[2 * (n - 1 - i) + k];
        q[2 * (n - 1 - i) + k] = s;
      }
  if (smooth) {
    u32 ss = lod == 0 ? 8 : lod == 1 ? 5 : lod == 2 ? 3 : 1, m = 0;
    for (u32 i = 0; i + 1 < n; i++)
      for (u32 s = 0; s < ss + (i + 2 == n); s++) {
        f32 u = (f32)s / ss;
        for (u32 k = 0; k < 2; k++) {
          f32 b = q[2 * i + k], c = q[2 * i + 2 + k], a = i ? q[2 * i - 2 + k] : b,
              d = i + 2 < n ? q[2 * i + 4 + k] : c;
          f32 v =
              .5f * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
          t[2 * m + k] = k ? v : fmx(v, 0);
        }
        if (m < 1199) m++;
      }
    q = t;
    n = m;
  }
  for (u32 i = 0; i < n; i++) {
    f32 x = q[2 * i], y = q[2 * i + 1];
    u32 h0 = i > 0 || closed, h1 = i + 1 < n || closed;
    u32 pi = i ? i - 1 : n - 1, ni = i + 1 < n ? i + 1 : 0;
    f32 ax = x - q[2 * pi], ay = y - q[2 * pi + 1], bx = q[2 * ni] - x, by = q[2 * ni + 1] - y,
        al_ = sqrtf(ax * ax + ay * ay) + 1e-12f, bl = sqrtf(bx * bx + by * by) + 1e-12f;
    ax /= al_;
    ay /= al_;
    bx /= bl;
    by /= bl;
    if (!h0) {
      ax = bx;
      ay = by;
    }
    if (!h1) {
      bx = ax;
      by = ay;
    }
    f32 c = ax * bx + ay * by;
    if (c > .8f || (smooth && c > .2f)) {
      if (x < 1e-6f && smooth)
        pp(x, y, 0, (ay + by) > 0 ? -1 : 1) /*pole*/;
      else
        pp(x, y, -(ay + by), ax + bx);
    } else if (bev > 0 && h0 && h1) {
      f32 d = fmn(bev, fmn(al_, bl) * .499f);
      u32 s = lod == 0 ? 5 : lod == 1 ? 3 : lod == 2 ? 2 : 1;
      for (u32 j = 0; j <= s; j++) {
        f32 u = (f32)j / s, v = 1 - u; // quadratic fillet
        pp(x - ax * d * v * v + bx * d * u * u, y - ay * d * v * v + by * d * u * u, -(ay * v + by * u),
           ax * v + bx * u);
      }
    } else {
      pp(x, y, -ay, ax);
      pp(x, y, -by, bx);
    }
  }
  if (closed) pf[npf < 1200 ? npf++ : npf - 1] = pf[0];
}
static const u8 SEG[4] = {96, 48, 28, 16};
static COLD void gbox(f32 w, f32 h, f32 d, f32 r, u32 k) {
  f32 H[3] = {w / 2, h / 2, d / 2};
  r = fmn(r, fmn(w, fmn(h, d)) * .5f);
  u32 m = r > 0 ? 2 * (k + 1) : 2;
  f32 c[14], o[14];
  for (u32 i = 0; i < m; i++) {
    if (r > 0) {
      u32 hi = i > k;
      f32 a = hi ? (f32)(i - k - 1) / k : -(1 - (f32)i / k);
      c[i] = hi ? 1 : -1;
      o[i] = sinf_(a * PI / 4) / cosf_(a * PI / 4);
    } else {
      c[i] = i ? 1 : -1;
      o[i] = 0;
    }
  }
  mbeg(6 * m * m, 36 * (m - 1) * (m - 1));
  for (u32 f = 0; f < 6; f++) {
    u32 A = f / 2, B = (A + 1) % 3, C = (A + 2) % 3;
    f32 s = f & 1 ? -1 : 1;
    u32 b0 = mb.nv;
    for (u32 j = 0; j < m; j++)
      for (u32 i = 0; i < m; i++) {
        f32 n[3], p[3];
        n[A] = s;
        n[B] = o[i];
        n[C] = o[j];
        f32 l = 1 / sqrtf(1 + o[i] * o[i] + o[j] * o[j]);
        p[A] = s * (H[A] - r) + n[A] * l * r;
        p[B] = c[i] * (H[B] - r) + n[B] * l * r;
        p[C] = c[j] * (H[C] - r) + n[C] * l * r;
        vtx(p[0], p[1], p[2], n[0], n[1], n[2]);
      }
    for (u32 j = 0; j + 1 < m; j++)
      for (u32 i = 0; i + 1 < m; i++) {
        u32 a = b0 + j * m + i;
        if (s > 0)
          quad(a, a + 1, a + m + 1, a + m);
        else
          quad(a, a + m, a + m + 1, a + 1);
      }
  }
}
// ---- tube: strokes of points swept by a circle, round joints and caps. data: [nPts|closed<<7, xyz...]*
static COLD void gtube(f32 *d, u32 cnt, f32 rad, u32 lod) {
  static f32 pt[4096][3];
  const u32 M[4] = {16, 10, 7, 4}, SS[4] = {10, 6, 4, 2};
  u32 m = M[lod], ss = SS[lod], tot = 0;
  for (u32 i = 0; i < cnt;) {
    u32 n = (u32)d[i] & 127;
    tot += n;
    i += 1 + n * 3;
  }
  u32 est = tot * (ss + 8) + cnt * 2 + 64;
  if (est * (m + 1) > 65000) est = 65000 / (m + 1);
  circ(m);
  mbeg(est * (m + 1), est * m * 6);
  for (u32 q = 0; q < cnt;) {
    u32 n = (u32)d[q] & 127, cl = ((u32)d[q] & 128) != 0, k = 0;
    f32 *p = d + q + 1;
    q += 1 + n * 3;
    if (n < 1) continue;
    u32 segs = cl ? n : n - 1;
    for (u32 i = 0; i < segs || (i == 0 && !segs); i++)
      for (u32 s = 0; s < ss; s++) {
        f32 u = (f32)s / ss;
        if (k > 4090) break;
        f32 *b = p + 3 * (i % n), *c = p + 3 * ((i + 1) % n), *a = i || cl ? p + 3 * ((i + n - 1) % n) : b,
            *e = i + 2 < n || cl ? p + 3 * ((i + 2) % n) : c;
        f32 o[3];
        if (fabsf(b[0] - c[0]) + fabsf(b[1] - c[1]) + fabsf(b[2] - c[2]) < 1e-7f && n > 1)
          break; // doubled point = sharp corner
        for (u32 x = 0; x < 3; x++)
          o[x] = .5f * (2 * b[x] + (c[x] - a[x]) * u + (2 * a[x] - 5 * b[x] + 4 * c[x] - e[x]) * u * u +
                        (3 * b[x] - a[x] - 3 * c[x] + e[x]) * u * u * u);
        if (k) {
          f32 e2 = 0;
          for (u32 x = 0; x < 3; x++) e2 += (o[x] - pt[k - 1][x]) * (o[x] - pt[k - 1][x]);
          if (e2 < rad * rad * 1e-3f) continue;
        }
        cpy(pt[k++], o, 12);
      }
    if (!cl && k < 4095 && n > 1) {
      cpy(pt[k], p + 3 * (n - 1), 12);
      k++;
    }
    if (k < 2) {
      cpy(pt[1], pt[0], 12);
      pt[1][0] += rad * 1e-2f;
      k = 2;
    }
    f32 U[3] = {0, 0, 0}, T0[3];
    u32 first = mb.nv, rings = 0;
#define RING(C, T, R, NZ)                                                                                              \
  {                                                                                                                    \
    f32 dd = U[0] * T[0] + U[1] * T[1] + U[2] * T[2];                                                                  \
    for (u32 x = 0; x < 3; x++) U[x] -= T[x] * dd;                                                                     \
    f32 l = 1 / sqrtf(U[0] * U[0] + U[1] * U[1] + U[2] * U[2] + 1e-20f);                                               \
    for (u32 x = 0; x < 3; x++) U[x] *= l;                                                                             \
    f32 W[3] = {T[1] * U[2] - T[2] * U[1], T[2] * U[0] - T[0] * U[2], T[0] * U[1] - T[1] * U[0]};                      \
    for (u32 i = 0; i <= m; i++) {                                                                                     \
      f32 N[3];                                                                                                        \
      for (u32 x = 0; x < 3; x++) N[x] = (U[x] * cs[i] + W[x] * sn[i]);                                                \
      f32 sr = sqrtf(fmx(0, 1 - NZ * NZ));                                                                             \
      vtx(C[0] + N[0] * R, C[1] + N[1] * R, C[2] + N[2] * R, N[0] * sr + T[0] * NZ, N[1] * sr + T[1] * NZ,             \
          N[2] * sr + T[2] * NZ);                                                                                      \
    }                                                                                                                  \
    if (rings++)                                                                                                       \
      for (u32 i = 0; i < m; i++) {                                                                                    \
        u32 b = mb.nv - (m + 1) + i, a = b - (m + 1);                                                                  \
        quad(a, a + 1, b + 1, b);                                                                                      \
      }                                                                                                                \
  }
    u32 kk = cl ? k + 1 : k, ncap = lod < 2 ? 4 : lod == 2 ? 2 : 1;
    for (u32 i = 0; i < kk; i++) {
      f32 *c = pt[i % k], *b = pt[(i + 1) % k], *a = pt[(i + k - 1) % k], T1[3], T2[3];
      if (!cl && i == 0) a = 0;
      if (!cl && i == k - 1) b = 0;
      f32 l1 = 1e-20f, l2 = 1e-20f;
      for (u32 x = 0; x < 3; x++) {
        T1[x] = a ? c[x] - a[x] : b[x] - c[x];
        T2[x] = b ? b[x] - c[x] : c[x] - a[x];
        l1 += T1[x] * T1[x];
        l2 += T2[x] * T2[x];
      }
      l1 = 1 / sqrtf(l1);
      l2 = 1 / sqrtf(l2);
      f32 dt = 0, Tm[3], lm = 1e-20f;
      for (u32 x = 0; x < 3; x++) {
        T1[x] *= l1;
        T2[x] *= l2;
        dt += T1[x] * T2[x];
        Tm[x] = T1[x] + T2[x];
        lm += Tm[x] * Tm[x];
      }
      lm = 1 / sqrtf(lm);
      for (u32 x = 0; x < 3; x++) Tm[x] *= lm;
      if (!i) {
        u32 mn =
            fabsf(T2[0]) < fabsf(T2[1]) ? (fabsf(T2[0]) < fabsf(T2[2]) ? 0 : 2) : (fabsf(T2[1]) < fabsf(T2[2]) ? 1 : 2);
        if (fabsf(T2[2]) < .9f) mn = 2;
        U[0] = U[1] = U[2] = 0;
        U[mn] = 1;
        cpy(T0, T2, 12);
        if (!cl)
          for (u32 j = 0; j < ncap; j++) {
            f32 th = PI / 2 * j / ncap, co = cosf_(th), si = sinf_(th), C[3];
            for (u32 x = 0; x < 3; x++) C[x] = c[x] - T2[x] * co * rad;
            f32 nz = -co;
            RING(C, T2, (si * rad), nz)
          }
      }
      if (dt > .85f) RING(c, Tm, rad, 0.f) else {
          u32 ns = lod < 2 ? 6 : 3;
          f32 th = PI * .5f - (dt < -.999f ? -PI * .5f : ({
                     f32 q = dt / sqrtf(1 - dt * dt + 1e-9f);
                     f32 aa = L0(atan4_(S(q), S(1)), 0);
                     aa;
                   })),
              is_ = 1 / fmx(sinf_(th), 1e-3f);
          for (u32 j = 0; j <= ns; j++) {
            f32 u = (f32)j / ns, w1 = sinf_((1 - u) * th) * is_, w2 = sinf_(u * th) * is_, Tj[3];
            for (u32 x = 0; x < 3; x++) Tj[x] = T1[x] * w1 + T2[x] * w2;
            f32 l = 0;
            for (u32 x = 0; x < 3; x++) l += Tj[x] * Tj[x];
            l = 1 / sqrtf(l + 1e-20f);
            for (u32 x = 0; x < 3; x++) Tj[x] *= l;
            RING(c, Tj, rad, 0.f)
          }
        }
      if (!cl && i == k - 1)
        for (u32 j = ncap; j--;) {
          f32 th = PI / 2 * j / ncap, co = cosf_(th), si = sinf_(th), C[3];
          for (u32 x = 0; x < 3; x++) C[x] = c[x] + T1[x] * co * rad;
          RING(C, T1, (si * rad), co)
        }
    }
  }
}
// ---- extrude polygon (ear clipping caps, filleted edges)
static f32 crs(f32 *p, u32 a, u32 b, u32 c) {
  return (p[2 * b] - p[2 * a]) * (p[2 * c + 1] - p[2 * a + 1]) - (p[2 * c] - p[2 * a]) * (p[2 * b + 1] - p[2 * a + 1]);
}
static COLD void gext(f32 *q, u32 n, f32 h, f32 bev, u32 lod) {
  static u16 L[1024];
  if (n > 1000) n = 1000;
  f32 ar = 0;
  for (u32 i = 0, j = n - 1; i < n; j = i++) ar += q[2 * j] * q[2 * i + 1] - q[2 * i] * q[2 * j + 1];
  if (ar < 0)
    for (u32 i = 0; i < n / 2; i++)
      for (u32 k = 0; k < 2; k++) {
        f32 s = q[2 * i + k];
        q[2 * i + k] = q[2 * (n - 1 - i) + k];
        q[2 * (n - 1 - i) + k] = s;
      }
  u32 R = bev > 0 ? (lod == 0 ? 4 : lod == 1 ? 3 : lod == 2 ? 2 : 1) : 0;
  bev = fmn(bev, h * .5f);
  u32 nr = 2 * (R + 1);
  mbeg(2 * n * nr + 2 * n, (n * nr * 6 + n * 6));
  f32 *in = AL(f32, n * 2);
  for (u32 i = 0; i < n; i++) {
    u32 a = (i + n - 1) % n, b = (i + 1) % n;
    f32 ax = q[2 * i] - q[2 * a], ay = q[2 * i + 1] - q[2 * a + 1], bx = q[2 * b] - q[2 * i],
        by = q[2 * b + 1] - q[2 * i + 1];
    f32 la = 1 / sqrtf(ax * ax + ay * ay + 1e-20f), lb = 1 / sqrtf(bx * bx + by * by + 1e-20f);
    f32 n0x = ay * la, n0y = -ax * la, n1x = by * lb, n1y = -bx * lb;
    f32 mx = n0x + n1x, my = n0y + n1y, ml = 2 / fmx(mx * mx + my * my, .35f);
    mx *= ml;
    my *= ml;
    in[2 * i] = q[2 * i] - mx * bev;
    in[2 * i + 1] = q[2 * i + 1] - my * bev;
    u32 sm = n0x * n1x + n0y * n1y > .75f;
    for (u32 s = 0; s < 2; s++) {
      f32 nx = sm  ? n0x + n1x
               : s ? n1x
                   : n0x,
          ny = sm  ? n0y + n1y
               : s ? n1y
                   : n0y,
          l = 1 / sqrtf(nx * nx + ny * ny + 1e-20f);
      nx *= l;
      ny *= l;
      for (u32 r = 0; r < nr; r++) {
        u32 bk = r > R;
        f32 th = R ? PI / 2 * (bk ? r - R - 1 : R - r) / R : 0, c = cosf_(th), si = sinf_(th), ins = bev * (1 - c),
            z = (h / 2 - bev + bev * si) * (bk ? -1 : 1);
        vtx(q[2 * i] - mx * ins, q[2 * i + 1] - my * ins, z, nx * c, ny * c, bk ? -si : si);
      }
    }
  }
  for (u32 i = 0; i < n; i++)
    for (u32 r = 0; r + 1 < nr; r++) {
      u32 a = (2 * i + 1) * nr + r, b = ((2 * i + 2) % (2 * n)) * nr + r;
      quad(a, a + 1, b + 1, b);
    }
  f32 *c = R ? in : q;
  u32 f = mb.nv;
  for (u32 s = 0; s < 2; s++)
    for (u32 i = 0; i < n; i++) vtx(c[2 * i], c[2 * i + 1], s ? -h / 2 : h / 2, 0, 0, s ? -1 : 1);
  u32 m = n;
  for (u32 i = 0; i < n; i++) L[i] = i;
  for (u32 g = 0; m > 2 && g < n * n;) {
    u32 cut = 0;
    for (u32 i = 0; i < m && m > 2; i++, g++) {
      u32 a = L[(i + m - 1) % m], b = L[i], e = L[(i + 1) % m];
      f32 A = crs(c, a, b, e);
      if (A <= 0 && g < n * n / 2 + n * 2) {
        if (A < -1e-9f) continue;
      }
      u32 ok = 1;
      if (A > 0)
        for (u32 k = 0; k < m && ok; k++) {
          u32 v = L[k];
          if (v == a || v == b || v == e) continue;
          if (crs(c, a, b, v) >= 0 && crs(c, b, e, v) >= 0 && crs(c, e, a, v) >= 0 &&
              crs(c, a, b, v) + crs(c, b, e, v) + crs(c, e, a, v) > 0)
            ok = 0;
        }
      if (ok) {
        if (A > 0) {
          tri(f + a, f + b, f + e);
          tri(f + n + a, f + n + e, f + n + b);
        }
        for (u32 k = i; k + 1 < m; k++) L[k] = L[k + 1];
        m--;
        cut = 1;
      }
    }
    if (!cut) break;
  }
}
// ---- implicit modelling: smooth/hard CSG over primitives -> surface nets
typedef struct {
  u32 op, sh, mir;
  f32 a, b, c, k, rd;
  f32 R[9], p[3];
} Prim; // op 0 union 1 subtract 2 intersect; sh 0 sph 1 box 2 cap 3 cyl 4 tor 5 ellipsoid
static Prim pr[64];
static u32 npr;
static V field(V x, V y, V z) {
  V d = S(1e6f);
  for (u32 i = 0; i < npr; i++) {
    Prim *q = pr + i;
    V X = x, e;
    if (q->mir) X = vabs(X);
    V px = sub(X, S(q->p[0])), py = sub(y, S(q->p[1])), pz = sub(z, S(q->p[2]));
    f32 *R = q->R;
    V u = mad(px, S(R[0]), mad(py, S(R[3]), mul(pz, S(R[6])))),
      v = mad(px, S(R[1]), mad(py, S(R[4]), mul(pz, S(R[7])))),
      w = mad(px, S(R[2]), mad(py, S(R[5]), mul(pz, S(R[8]))));
    V a = S(q->a), b = S(q->b), o = S(0);
#define LEN2(A, B)    vsqrt(mad(A, A, mul(B, B)))
#define LEN3(A, B, C) vsqrt(mad(A, A, mad(B, B, mul(C, C))))
    if (q->sh == 0)
      e = sub(LEN3(u, v, w), a);
    else if (q->sh == 1) {
      V r = S(q->rd), X_ = add(sub(vabs(u), a), r), Y = add(sub(vabs(v), b), r), Z = add(sub(vabs(w), S(q->c)), r);
      e = sub(add(LEN3(vmax(X_, o), vmax(Y, o), vmax(Z, o)), vmin(vmax(X_, vmax(Y, Z)), o)), r);
    } else if (q->sh == 2) {
      V t = sub(v, clamp4(v, vneg(b), b));
      e = sub(LEN3(u, t, w), a);
    } else if (q->sh == 3) {
      V r = S(q->rd), X_ = add(sub(LEN2(u, w), a), r), Y = add(sub(vabs(v), b), r);
      e = sub(add(LEN2(vmax(X_, o), vmax(Y, o)), vmin(vmax(X_, Y), o)), r);
    } else if (q->sh == 4) {
      V t = sub(LEN2(u, w), a);
      e = sub(LEN2(t, v), b);
    } else {
      V A = dvd(u, a), B = dvd(v, b), C = dvd(w, S(q->c));
      V k0 = LEN3(A, B, C), A2 = dvd(A, a), B2 = dvd(B, b), C2 = dvd(C, S(q->c));
      e = dvd(mul(k0, sub(k0, S(1))), add(LEN3(A2, B2, C2), S(1e-6f)));
    }
    if (q->op == 1) e = vneg(e);
    V k = S(fmx(q->k, 1e-5f)), s = S(q->op ? -1.f : 1.f);
    V D = mul(d, s), E = mul(e, s); // smooth min / max
    V h = sat(mad(dvd(sub(E, D), k), S(.5f), S(.5f)));
    D = sub(mix4(E, D, h), mul(mul(k, h), sub(S(1), h)));
    d = mul(D, s);
  }
  return d;
}
INL f32 f1(f32 x, f32 y, f32 z) { return L0(field(S(x), S(y), S(z)), 0); }
static COLD void gsdf(f32 *bb, u32 res) {
  if (res > 96) res = 96;
  for (u32 i = 0; i < 3; i++) bb[3 + i] = fmx(bb[3 + i], bb[i] + 1e-3f);
  f32 ex = fmx(bb[3] - bb[0], fmx(bb[4] - bb[1], bb[5] - bb[2])), h = ex / res;
  u32 n[3];
  f32 o[3];
  for (u32 i = 0; i < 3; i++) {
    n[i] = (u32)ceilf((bb[3 + i] - bb[i]) / h) + 4;
    o[i] = (bb[i] + bb[3 + i] - h * (n[i] - 1)) / 2;
  }
  u32 X = (n[0] + 3) & ~3u, Y = n[1], Z = n[2];
  mbeg(65535, 65535 * 6);
  u32 save = hp;
  f32 *g = AL(f32, X * Y * Z);
  i32 *id = AL(i32, X * Y * 2);
  for (u32 z = 0; z < Z; z++)
    for (u32 y = 0; y < Y; y++)
      for (u32 x = 0; x < X; x += 4) {
        f32 fx = o[0] + h * x;
        *(V *)(g + x + X * (y + Y * z)) =
            field(F4(fx, fx + h, fx + 2 * h, fx + 3 * h), S(o[1] + h * y), S(o[2] + h * z));
      }
  u32 st[3] = {1, X, X * Y};
  for (u32 z = 0; z + 1 < Z; z++) {
    i32 *cur = id + (z & 1) * X * Y, *prv = id + (~z & 1) * X * Y;
    for (u32 y = 0; y + 1 < Y; y++)
      for (u32 x = 0; x + 1 < X; x++) {
        f32 *c = g + x + X * (y + Y * z);
        u32 m = 0;
        for (u32 k = 0; k < 8; k++) m |= (c[(k & 1) + (k >> 1 & 1) * X + (k >> 2) * X * Y] < 0) << k;
        cur[x + X * y] = -1;
        if (m == 0 || m == 255) continue;
        f32 s[3] = {0, 0, 0};
        u32 e = 0;
        for (u32 a = 0; a < 3; a++)
          for (u32 k = 0; k < 8; k++) {
            if (k >> a & 1) continue;
            u32 l = k | 1 << a;
            if ((m >> k ^ m >> l) & 1) {
              f32 A = c[(k & 1) + (k >> 1 & 1) * X + (k >> 2) * X * Y],
                  B = c[(l & 1) + (l >> 1 & 1) * X + (l >> 2) * X * Y], t = A / (A - B);
              s[0] += (k & 1);
              s[1] += (k >> 1 & 1);
              s[2] += k >> 2;
              s[a] += t;
              e++;
            }
          }
        f32 p[3] = {o[0] + h * (x + s[0] / e), o[1] + h * (y + s[1] / e), o[2] + h * (z + s[2] / e)}, G[3],
            w = h * .12f;
        for (u32 it = 0; it < 3; it++) {
          V f = field(F4(p[0] + w, p[0] - w, p[0], p[0]), F4(p[1], p[1], p[1] + w, p[1] - w), S(p[2])),
            f2 = field(S(p[0]), S(p[1]), F4(p[2] + w, p[2] - w, p[2], p[2]));
          G[0] = (L0(f, 0) - L0(f, 1)) / (2 * w);
          G[1] = (L0(f, 2) - L0(f, 3)) / (2 * w);
          G[2] = (L0(f2, 0) - L0(f2, 1)) / (2 * w);
          f32 l = G[0] * G[0] + G[1] * G[1] + G[2] * G[2] + 1e-9f, d = L0(f2, 2) / l;
          if (it < 2)
            for (u32 a = 0; a < 3; a++) p[a] -= clampf(d * G[a], -h * .5f, h * .5f);
        }
        f32 l = 1 / sqrtf(G[0] * G[0] + G[1] * G[1] + G[2] * G[2] + 1e-20f);
        u32 v = vtx(p[0], p[1], p[2], G[0] * l, G[1] * l, G[2] * l);
        cur[x + X * y] = v;
        f32 q[4] = {ex * .03f, ex * .07f, ex * .13f, ex * .2f};
        V qv = wasm_v128_load(q);
        V fa = field(mad(qv, S(G[0] * l), S(p[0])), mad(qv, S(G[1] * l), S(p[1])), mad(qv, S(G[2] * l), S(p[2])));
        V occ = sat(sub(S(1), dvd(fa, qv))); // baked AO, 4 taps
        mb.N[v] = wasm_f32x4_replace_lane(
            mb.N[v], 3,
            1 - clampf((L0(occ, 0) * .4f + L0(occ, 1) * .3f + L0(occ, 2) * .2f + L0(occ, 3) * .1f) * 1.1f, 0, .95f));
        for (u32 a = 0; a < 3; a++) { // quad on edge leaving corner 0 along a
          u32 b = (a + 1) % 3, d = (a + 2) % 3;
          u32 q3[3] = {x, y, z};
          if (!q3[b] || !q3[d]) continue;
          if ((c[0] < 0) == (c[st[a]] < 0)) continue;
#define AT(sb, sd)                                                                                                     \
  ({                                                                                                                   \
    u32 r[3] = {x, y, z};                                                                                              \
    r[b] -= sb;                                                                                                        \
    r[d] -= sd;                                                                                                        \
    (r[2] == z ? cur : prv)[r[0] + X * r[1]];                                                                          \
  })
          i32 A = v, B = AT(1, 0), C = AT(1, 1), D = AT(0, 1);
          if (B < 0 || C < 0 || D < 0) continue;
          if (c[0] < 0)
            quad(A, B, C, D);
          else
            quad(A, D, C, B);
        }
      }
  }
  hp = save;
}
// ---- LOD by vertex clustering
static COLD void cluster(Mesh *s, f32 c0, f32 c1, f32 c2, f32 r, u32 g) {
  mbeg(s->nv, s->ni);
  u32 save = hp, H = 1;
  while (H < s->nv * 2) H <<= 1;
  u32 *key = AL(u32, H), *val = AL(u32, H), *mp = AL(u32, s->nv);
  zero(key, H * 4);
  f32 *w = AL(f32, s->nv);
  V o = F4(c0 - r, c1 - r, c2 - r, 0), k = S(g / (2 * r));
  for (u32 i = 0; i < s->nv; i++) {
    V q = wasm_i32x4_trunc_sat_f32x4(mul(sub(s->P[i], o), k));
    V n = s->N[i]; // split cells by dominant normal side so thin walls survive
    f32 nx = L0(n, 0), ny = L0(n, 1), nz = L0(n, 2);
    u32 sd = fabsf(nx) > fabsf(ny) ? (fabsf(nx) > fabsf(nz) ? nx > 0 : 4 + (nz > 0))
                                   : (fabsf(ny) > fabsf(nz) ? 2 + (ny > 0) : 4 + (nz > 0));
    u32 K = 1 + (LI(q, 0) & 255) + ((LI(q, 1) & 255) << 8) + ((LI(q, 2) & 255) << 16) + (sd << 25),
        h = (K * 2654435761u) & (H - 1);
    while (key[h] && key[h] != K) h = (h + 1) & (H - 1);
    if (!key[h]) {
      key[h] = K;
      val[h] = vtx(0, 0, 0, 0, 0, 0);
      mb.N[val[h]] = S(0);
      w[val[h]] = 0;
    }
    u32 v = val[h];
    mp[i] = v;
    mb.P[v] = add(mb.P[v], s->P[i]);
    mb.N[v] = add(mb.N[v], n);
    w[v]++;
  }
  for (u32 i = 0; i < mb.nv; i++) {
    mb.P[i] = dvd(mb.P[i], S(w[i]));
    mb.N[i] = wasm_f32x4_replace_lane(mb.N[i], 3, L0(mb.N[i], 3) / w[i]);
  }
  for (u32 i = 0; i + 2 < s->ni; i += 3) tri(mp[s->ix[i]], mp[s->ix[i + 1]], mp[s->ix[i + 2]]);
  hp = save;
}
static COLD void bounds(Geo *g) {
  Mesh *m = &g->l[0];
  V a = S(1e9f), b = S(-1e9f);
  for (u32 i = 0; i < m->nv; i++) {
    a = vmin(a, m->P[i]);
    b = vmax(b, m->P[i]);
  }
  // packed lane may hold NaN bits: rebuild clean
  V c = mul(add(a, b), S(.5f));
  f32 cx = L0(c, 0), cy = L0(c, 1), cz = L0(c, 2), r = 0;
  for (u32 i = 0; i < m->nv; i++) {
    V d = sub(m->P[i], c);
    d = mul(d, d);
    r = fmx(r, L0(d, 0) + L0(d, 1) + L0(d, 2));
  }
  g->cen = F4(cx, cy, cz, 1);
  g->ext = vmax(mul(sub(b, a), S(.5f)), S(1e-4f));
  g->rad = sqrtf(r) * 1.0001f + 1e-9f;
}
