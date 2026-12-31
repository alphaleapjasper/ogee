// The film pass: mist, bloom, light shafts and grading, drawn by this page on Ogee's own canvas after each frame.
// Ogee has no post-processing. It leaves its picture and depth in the canvas, so a page can add passes of its own.
const VS = `#version 300 es
out vec2 u;uniform float z;void main(){u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;gl_Position=vec4(u*2.-1.,z,1.);}`
const HEAD = `#version 300 es
precision highp float;precision highp sampler3D;in vec2 u;out vec4 o;`
// one sheet of mist at a fixed distance. Depth testing against the scene gives the occlusion
const MIST = `${HEAD}
uniform vec3 cam,R,U,F,sun,cs,cm;uniform vec2 iv;uniform float D,dD,t,amt,base,fall,veil;uniform sampler3D n;
void main(){vec2 q=u*2.-1.;vec3 d=F+q.x*iv.x*R+q.y*iv.y*U,p=cam+d*D;
if(veil>0.){vec3 e=normalize(d);float g=max(dot(e,sun),0.),x=e.y*(e.y>0.?7.5:16.),v=exp(-x*x)*veil;o=vec4(mix(cm,cs,.05+.3*pow(g,5.)+.6*pow(g,40.))*v,v);return;}
float h=exp(-max(p.y-base,0.)*fall);
if(h<.004||p.y<base-30.)discard;vec3 w=vec3(t*.9,-t*.12,t*.35);
float a=texture(n,(p+w)*vec3(.011,.021,.011)).r,b=texture(n,(p+w*1.7)*vec3(.043,.07,.043)+a*.25).r;
float k=smoothstep(.36,.82,a*.68+b*.32)*h*amt,s=max(dot(normalize(d),sun),0.);
float al=(1.-exp(-k*dD*length(d)))*clamp((p.y-base+.6)/(abs(d.y)*dD+.6),0.,1.);vec3 c=mix(cm,cs,.04+.22*s*s*s+.5*pow(s,24.));o=vec4(c*al,al);}`
const BRIGHT = `${HEAD}
uniform sampler2D s;uniform vec2 px;
vec3 g(vec2 v){vec3 c=texture(s,v).rgb;c*=c;float l=max(c.r,max(c.g,c.b));return c*(smoothstep(.42,1.,l)*3.2);}
void main(){vec3 c=(g(u+px*vec2(-1,-1))+g(u+px*vec2(1,-1))+g(u+px*vec2(-1,1))+g(u+px*vec2(1,1)))*.25;o=vec4(c/(1.+.12*max(c.r,max(c.g,c.b))),1);}`
const DOWN = `${HEAD}
uniform sampler2D s;uniform vec2 px;void main(){vec3 c=texture(s,u).rgb*4.;
c+=(texture(s,u+px*vec2(-1,-1)).rgb+texture(s,u+px*vec2(1,-1)).rgb+texture(s,u+px*vec2(-1,1)).rgb+texture(s,u+px*vec2(1,1)).rgb);o=vec4(c/8.,1);}`
const UP = `${HEAD}
uniform sampler2D s;uniform vec2 px;uniform float k;void main(){vec3 c=vec3(0);
c+=texture(s,u+px*vec2(-2,0)).rgb+texture(s,u+px*vec2(2,0)).rgb+texture(s,u+px*vec2(0,-2)).rgb+texture(s,u+px*vec2(0,2)).rgb;
c+=2.*(texture(s,u+px*vec2(-1,-1)).rgb+texture(s,u+px*vec2(1,-1)).rgb+texture(s,u+px*vec2(-1,1)).rgb+texture(s,u+px*vec2(1,1)).rgb);o=vec4(c/12.*k,1);}`
// light shafts: smear what is bright around the sun away from it. Three passes of 8 samples make 512
const RAYS = `${HEAD}
uniform sampler2D s;uniform vec2 sp;uniform float st;void main(){vec2 d=(sp-u)*st;vec3 c=vec3(0);float w=0.;
for(int i=0;i<8;i++){float f=1.-float(i)*.045;c+=texture(s,u+d*float(i)).rgb*f;w+=f;}o=vec4(c/w,1);}`
const MASK = `${HEAD}
uniform sampler2D s;uniform vec2 sp;uniform float asp;void main(){vec3 c=texture(s,u).rgb;c*=c;float l=dot(c,vec3(.3,.5,.2));vec2 d=(u-sp)*vec2(asp,1);
o=vec4(c*smoothstep(.16,.75,l)*exp(-dot(d,d)*3.2),1);}`
const GRADE = `${HEAD}
uniform sampler2D s,b,r;uniform float t,asp,kb,kr,wh,on;uniform vec3 rc;
float h(vec2 p){p=fract(p*vec2(443.897,441.423));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
void main(){vec2 q=u-.5;vec3 c=texture(s,u).rgb;c*=c;
vec3 g=texture(b,u).rgb;c+=g*kb;c+=texture(r,u).rgb*rc*kr;
c=1.-exp(-c*1.18);float l=dot(c,vec3(.22,.7,.08));
c=mix(vec3(l),c,1.1);c=mix(c*vec3(.90,.99,1.10),c*vec3(1.05,1.,.93),smoothstep(.02,.5,l));
c*=1.-dot(q*vec2(min(asp,1.6)*.72,1.),q*vec2(min(asp,1.6)*.72,1.))*.95;c=sqrt(max(c,0.));
c=mix(c,c*c*(3.-2.*c),.34);c+=(h(u*vec2(1.7,1.3)+fract(t*7.13))-.5)*.022;
c=mix(c,vec3(.894,.918,.910),wh);o=vec4(c,1);}`

// tileable value noise, four octaves, in a small 3D texture
const noise3 = N => {
  const g = new Uint8Array(N ** 3),
    lat = [4, 8, 16, 32].map(p => ({ p, v: Float32Array.from({ length: p ** 3 }, Math.random) })),
    S = f => f * f * (3 - 2 * f)
  for (let z = 0, k = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++, k++) {
        let a = 0,
          m = 0.53
        for (const { p, v } of lat) {
          const X = (x / N) * p,
            Y = (y / N) * p,
            Z = (z / N) * p,
            i = X | 0,
            j = Y | 0,
            l = Z | 0,
            u = S(X - i),
            w = S(Y - j),
            q = S(Z - l),
            i1 = (i + 1) % p,
            j1 = ((j + 1) % p) * p,
            l1 = ((l + 1) % p) * p * p,
            j0 = j * p,
            l0 = l * p * p
          const e = (b, c) => v[i + b + c] * (1 - u) + v[i1 + b + c] * u
          a += m * ((e(j0, l0) * (1 - w) + e(j1, l0) * w) * (1 - q) + (e(j0, l1) * (1 - w) + e(j1, l1) * w) * q)
          m *= 0.5
        }
        g[k] = Math.min(255, a * 256)
      }
  return g
}

/**
 * Wraps scene.draw so that every frame Ogee draws is finished by the film pass.
 * @param {object} S scene from ogee(), on the GPU backend
 * @param {() => {cam:number[], at:number[], fov:number, sun:number[], sunCol:number[], mist:number[], amount:number, base:number, fall:number, white:number, rays:number, bloom:number}} look
 */
export function film(S, look) {
  const gl = S.cv.getContext('webgl2')
  if (!gl) return null
  let half, P, tex3, vao, scene, W = 0, H = 0, chain = [], ray = [] // prettier-ignore
  const prog = f => {
    const p = gl.createProgram()
    for (const [t, s] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const q = gl.createShader(t)
      gl.shaderSource(q, s)
      gl.compileShader(q)
      gl.attachShader(p, q)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
      throw Error('film: ' + gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)))
    const u = { p }
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const k = gl.getActiveUniform(p, i).name
      u[k] = gl.getUniformLocation(p, k)
    }
    return u
  }
  const tidy = () => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }
  const target = (w, h) => {
    const t = gl.createTexture(),
      f = gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, 1, half ? gl.RGBA16F : gl.RGBA8, w, h)
    tidy()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    return { t, f, w, h }
  }
  const drop = a => a.forEach(q => (gl.deleteTexture(q.t), gl.deleteFramebuffer(q.f)))
  const init = () => {
    half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    P = Object.fromEntries(
      Object.entries({ MIST, BRIGHT, DOWN, UP, RAYS, MASK, GRADE }).map(([k, f]) => [k.toLowerCase(), prog(f)]),
    )
    vao = gl.createVertexArray()
    tex3 = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_3D, tex3)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, 48, 48, 48)
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, 48, 48, 48, gl.RED, gl.UNSIGNED_BYTE, noise3(48))
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.REPEAT],
      [gl.TEXTURE_WRAP_T, gl.REPEAT],
      [gl.TEXTURE_WRAP_R, gl.REPEAT],
    ])
      gl.texParameteri(gl.TEXTURE_3D, k, v)
    gl.bindTexture(gl.TEXTURE_3D, null)
    W = H = 0
    chain = []
    ray = []
  }
  const fit = (w, h) => {
    if (w === W && h === H) return
    W = w
    H = h
    if (scene) gl.deleteTexture(scene)
    scene = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, scene)
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, w, h, 0)
    tidy()
    drop(chain)
    drop(ray)
    chain = []
    // bloom works at a fixed size, so its cost does not grow with the screen
    let q = Math.min(1, 720 / h) / (h > 720 ? 1 : 2)
    for (let i = 0; i < 6; i++, q /= 2)
      chain.push(target(Math.max(4, Math.round(w * q)), Math.max(4, Math.round(h * q))))
    ray = [0, 1].map(() => target(chain[1].w, chain[1].h))
  }
  const tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3)
  const bind = (t, k = 0) => {
    gl.activeTexture(gl.TEXTURE0 + k)
    gl.bindTexture(gl.TEXTURE_2D, t)
  }
  const into = (p, d, s) => {
    gl.useProgram(p.p)
    gl.bindFramebuffer(gl.FRAMEBUFFER, d.f)
    gl.viewport(0, 0, d.w, d.h)
    if (s) {
      bind(s.t)
      if (p.px) gl.uniform2f(p.px, 1 / s.w, 1 / s.h)
    }
    if (p.s) gl.uniform1i(p.s, 0)
    if (p.z) gl.uniform1f(p.z, 0)
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    norm = a => {
      const l = Math.hypot(...a) || 1
      return a.map(v => v / l)
    }
  const pass = t => {
    const L = look(),
      w = S.cv.width,
      h = S.cv.height
    // the same camera Ogee builds from cam, at and fov
    const F = L.at.map((v, i) => v - L.cam[i]),
      dist = Math.hypot(...F),
      f = norm(F),
      R = norm([-f[2], 0, f[0]]),
      U = [R[1] * f[2] - R[2] * f[1], R[2] * f[0] - R[0] * f[2], R[0] * f[1] - R[1] * f[0]],
      tan = Math.tan((L.fov * Math.PI) / 360) / Math.min(w, h),
      iv = [w * tan, h * tan],
      sun = norm(L.sun),
      near = Math.max(0.02, 0.02 * dist)
    gl.bindVertexArray(vao)
    gl.disable(gl.CULL_FACE)
    // ---- mist, far to near, tested against Ogee's depth
    if (L.amount > 0) {
      const p = P.mist,
        n = L.sheets ?? 18
      gl.useProgram(p.p)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, null)
      gl.bindTexture(gl.TEXTURE_3D, tex3)
      gl.uniform1i(p.n, 0)
      gl.uniform3fv(p.cam, L.cam)
      gl.uniform3fv(p.R, R)
      gl.uniform3fv(p.U, U)
      gl.uniform3fv(p.F, f)
      gl.uniform3fv(p.sun, sun)
      gl.uniform3fv(p.cs, L.sunCol)
      gl.uniform3fv(p.cm, L.mist)
      gl.uniform2fv(p.iv, iv)
      gl.uniform1f(p.t, t)
      gl.uniform1f(p.amt, L.amount)
      gl.uniform1f(p.base, L.base)
      gl.uniform1f(p.fall, L.fall)
      // the horizon: melts the far edge of the ground into the sky
      gl.uniform1f(p.veil, L.veil ?? 0.92)
      gl.uniform1f(p.z, 1 - (2 * near) / 540)
      tri()
      gl.uniform1f(p.veil, 0)
      const a = 5,
        z = 420,
        at = i => a * (z / a) ** (i / (n - 1))
      for (let i = n - 1; i >= 0; i--) {
        const D = at(i)
        gl.uniform1f(p.D, D)
        gl.uniform1f(p.dD, at(i + 0.5) - at(i - 0.5))
        gl.uniform1f(p.z, 1 - (2 * near) / D)
        tri()
      }
      gl.bindTexture(gl.TEXTURE_3D, null)
      gl.disable(gl.BLEND)
      gl.depthMask(true)
    }
    gl.disable(gl.DEPTH_TEST)
    // ---- take the picture
    gl.activeTexture(gl.TEXTURE0)
    fit(w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    bind(scene)
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h)
    // ---- bloom
    into(P.bright, chain[0], { t: scene, w, h })
    tri()
    for (let i = 1; i < 6; i++) {
      into(P.down, chain[i], chain[i - 1])
      tri()
    }
    // ---- light shafts, only when the sun is in front
    const sz = dot(sun, f),
      sp = [0.5 + (0.5 * dot(sun, R)) / (sz * iv[0]), 0.5 + (0.5 * dot(sun, U)) / (sz * iv[1])],
      away = Math.max(Math.abs(sp[0] - 0.5), Math.abs(sp[1] - 0.5)),
      kr = sz > 0.05 ? L.rays * Math.max(0, Math.min(1, (1.5 - away) / 0.8)) : 0
    if (kr > 0) {
      into(P.mask, ray[0], { t: scene, w, h })
      gl.uniform2fv(P.mask.sp, sp)
      gl.uniform1f(P.mask.asp, w / h)
      tri()
      for (const [i, st] of [
        [0, 1 / 8.5],
        [1, 1 / 60],
        [0, 1 / 420],
      ]) {
        // prettier-ignore
        into(P.rays, ray[1 - i], ray[i])
        gl.uniform2fv(P.rays.sp, sp)
        gl.uniform1f(P.rays.st, st)
        tri()
      }
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = 5; i > 0; i--) {
      into(P.up, chain[i - 1], chain[i])
      gl.uniform1f(P.up.k, 0.85)
      tri()
    }
    gl.disable(gl.BLEND)
    // ---- grade, back onto the canvas
    into(P.grade, { f: null, w, h })
    bind(scene, 0)
    bind(chain[0].t, 1)
    bind(ray[1].t, 2)
    gl.uniform1i(P.grade.b, 1)
    gl.uniform1i(P.grade.r, 2)
    gl.uniform1f(P.grade.t, t % 61)
    gl.uniform1f(P.grade.asp, w / h)
    gl.uniform1f(P.grade.kb, L.bloom)
    gl.uniform1f(P.grade.kr, kr)
    gl.uniform3fv(P.grade.rc, L.sunCol)
    gl.uniform1f(P.grade.wh, L.white)
    tri()
    // ---- leave the context as Ogee expects it
    bind(null, 2)
    bind(null, 1)
    bind(null, 0)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
    gl.bindVertexArray(null)
  }
  init()
  S.cv.addEventListener('webglcontextrestored', init, { signal: S.signal })
  const draw = S.draw
  const api = { on: true }
  S.draw = t => {
    const n = S.stats.frames,
      r = draw(t)
    // count frames, not milliseconds: some browsers round a fast frame down to 0 ms
    if (S.stats.frames !== n && api.on && !gl.isContextLost()) pass(S.t)
    return r
  }
  return api
}
