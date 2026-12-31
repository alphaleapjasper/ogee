// WebGL2 backend. One uber-program, one instance buffer. Motion bytecode is translated to a transform-feedback program: evaluated once per instance on the GPU.
const LIB = `precision highp float;precision highp int;
uniform vec4 G[35];
#define cam G[0].xyz
#define EI G[6].y
vec3 g3(int i){return vec3(G[i/4][i%4],G[(i+1)/4][(i+1)%4],G[(i+2)/4][(i+2)%4]);}
vec3 env(vec3 d,float ro){float ay=min(abs(d.y),1.),i=1.-ay,a=mix(1.-i*i,.45,ro*.6),t=smoothstep(0.,1.,d.y/(ro*.7+.04)*.5+.5);vec3 h=g3(19),c=mix(mix(h,g3(22),a),mix(h,g3(16),a),t)*EI;float w=ro*ro*.8+.006;
#if DSC
for(int k=0;k<DSC;k++){vec4 g=G[11+2*k];float z=1.-g.w,s=smoothstep(0.,1.,(dot(d,g.xyz)-g.w)/w*.5+.5);c+=G[12+2*k].xyz*s*z/(z+w*.5);}
#endif
return c;}
vec3 sr(vec3 c){c=clamp(c,0.,1.);return mix(1.055*pow(c,vec3(1./2.4))-.055,c*12.92,vec3(lessThan(c,vec3(.0031308))));}
vec3 fin(vec3 c){c*=G[9].y;
#if TONE==1
{float x=min(c.r,min(c.g,c.b));c-=x<.08?x-6.25*x*x:.04;float p=max(c.r,max(c.g,c.b));if(p>=.76){float n=1.-.0576/(p-.52);c=mix(c*n/p,vec3(n),1.-1./(.15*(p-n)+1.));}}
#elif TONE==2
c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
#endif
return sr(c);}
`
const DT = `float dit(){ivec2 p=ivec2(gl_FragCoord.xy)&3;int b=(((p.x^p.y)&1)<<3|(p.y&1)<<2|((p.x^p.y)&2)|(p.y&2)>>1);return(float(b)-7.5)/16./255.;}`
const VS = n =>
  LIB +
  `layout(location=0)in vec3 p;layout(location=1)in uint n;layout(location=2)in vec4 r0;layout(location=3)in vec4 r1;layout(location=4)in vec4 r2;layout(location=5)in vec4 c;
uniform vec4 V[3];uniform float nr;uniform mat4 SM;uniform int sh;uniform vec4 M[${n * 3}];
out vec3 N,P;flat out vec4 A;flat out vec4 B;flat out vec2 al;
#if PAT
flat out vec4 C2;out vec3 O,On;
#endif

void main(){vec4 q=vec4(p,1);P=vec3(dot(r0,q),dot(r1,q),dot(r2,q));if(sh==1){gl_Position=SM*vec4(P,1);gl_Position.z=max(gl_Position.z,-.999);return;}
vec2 e=vec2(n&4095u,n>>12&4095u)/4095.*2.-1.;vec3 m=vec3(e,1.-abs(e.x)-abs(e.y));if(m.z<0.)m.xy=(1.-abs(m.yx))*vec2(m.x<0.?-1.:1.,m.y<0.?-1.:1.);
vec3 a=vec3(r0.x,r1.x,r2.x),b=vec3(r0.y,r1.y,r2.y),d=vec3(r0.z,r1.z,r2.z);N=normalize(cross(b,d)*m.x+cross(d,a)*m.y+cross(a,b)*m.z);
int k=int(c.w*.5);al=vec2(c.w-2.*float(k),float(n>>24)/255.);vec4 m0=M[3*k],m1=M[3*k+1],m2=M[3*k+2];float me=m0.w;A=vec4(c.rgb,m1.x);B=vec4(me,m1.yz,m1.w);
#if PAT
C2=vec4(m2.xyz,0);On=normalize(m);O=vec3(dot(P-vec3(r0.w,r1.w,r2.w),normalize(a)),dot(P-vec3(r0.w,r1.w,r2.w),normalize(b)),dot(P-vec3(r0.w,r1.w,r2.w),normalize(d)));
#endif
vec3 v=P-cam;float w=dot(V[2].xyz,v);gl_Position=vec4(dot(V[0].xyz,v),dot(V[1].xyz,v),w-2.*nr,w);if(al.x<=.03)gl_Position=vec4(2,2,2,1);}`
const FS =
  LIB +
  DT +
  `precision highp sampler2DShadow;in vec3 N,P;flat in vec4 A;flat in vec4 B;flat in vec2 al;out vec4 o;uniform mat4 SM;uniform int sh;uniform sampler2DShadow st;uniform vec4 sb;

#if PAT
flat in vec4 C2;in vec3 O,On;
float h3(ivec3 p){uint u=uint(p.x*73856093)^uint(p.y*19349663)^uint(p.z*83492791);u=(u^u>>16)*0x45d9f3bu;u=(u^u>>16)*0x45d9f3bu;u^=u>>16;return float(u>>8)/16777216.;}
float vn(vec3 p){ivec3 i=ivec3(floor(p));vec3 f=fract(p);f=f*f*(3.-2.*f);
#define H(a,b,c) h3(i+ivec3(a,b,c))
return mix(mix(mix(H(0,0,0),H(1,0,0),f.x),mix(H(0,1,0),H(1,1,0),f.x),f.y),mix(mix(H(0,0,1),H(1,0,1),f.x),mix(H(0,1,1),H(1,1,1),f.x),f.y),f.z);}
#define TR(x) abs(fract((x)*.5)-.5)
float pat(vec3 n){int k=int(B.z);vec3 q=O/B.w,d=fwidth(q)+1e-4;vec3 an=abs(On);q-=On*.004/B.w;
if(k==1){vec3 h=.5*d,c=2.*(TR(q-h)-TR(q+h))/d;return .5-.5*c.x*c.y*c.z;}if(k==2){float x=q.x+q.y,w=fwidth(x)+1e-4;return .5+(TR(x-.5*w)-TR(x+.5*w))/w;}
if(k==3){vec3 e=abs(q-floor(q+.5)),c=clamp((.02-e)/d+.5,0.,1.)*min(vec3(1),.04/d)*vec3(lessThan(an,vec3(.9)));return max(c.x,max(c.y,c.z));}
float a=0.,m=.5;for(int j=0;j<4;j++){a+=m*vn(q);m*=.5;q=q*2.+7.3;}return smoothstep(0.,1.,(a-.3)*2.4);}
#endif

#if NAO
uniform vec4 OC[NAO*3];
#endif
vec3 Ld,Ls,F0;vec3 E,Nn;float nv,a2;
void light(vec3 L,vec3 c){float nl=dot(Nn,L);if(nl<=0.)return;vec3 H=normalize(L+E);float nh=dot(Nn,H),vh=dot(E,H),t=1.-nh*nh*(1.-a2),D=a2/(3.14159265*t*t),V=.5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)),y=1.-clamp(vh,0.,1.),y5=y*y*y*y*y;Ld+=c*nl/3.14159265;Ls+=c*nl*D*V*(F0+(1.-F0)*y5);}
void main(){if(sh==1)return;Nn=normalize(N);vec3 v=cam-P;float dl=length(v);E=v/dl;nv=max(dot(Nn,E),1e-3);vec3 base=A.rgb;
#if PAT
if(B.z>0.)base=mix(base,C2.xyz,pat(Nn));
#endif
float me=B.x,ro=max(A.w,.045),em=B.y;vec3 al3=base*(1.-me);F0=mix(vec3(.04),base,me);a2=ro*ro*ro*ro;Ld=Ls=vec3(0);
vec3 L=normalize(g3(8)),sc=g3(11);float s=1.;
#if SHD
if(dot(Nn,L)>0.){vec4 q=SM*vec4(P+Nn*sb.x+L*sb.x*.4,1);vec3 u=q.xyz*.5+.5;if(all(greaterThan(u.xy,vec2(0)))&&all(lessThan(u.xy,vec2(1)))){float h=sb.y*.5;s=(texture(st,vec3(u.xy+vec2(-h,-h),u.z))+texture(st,vec3(u.xy+vec2(h,-h),u.z))+texture(st,vec3(u.xy+vec2(-h,h),u.z))+texture(st,vec3(u.xy+vec2(h,h),u.z)))*.25;}s=1.-G[3].z*(1.-s);}
#endif
light(L,sc*s);
#if LMP
for(int k=0;k<LMP;k++){vec4 g=G[19+2*k];vec3 d=g.xyz-P;float d2=dot(d,d)+1e-4,x=d2/(g.w*g.w),w=clamp(1.-x*x,0.,1.);if(w>0.)light(d/sqrt(d2),G[20+2*k].xyz*w*w/d2);}
#endif
vec3 I=mix(mix(g3(22),g3(16),Nn.y*.5+.5),g3(19),G[10].y*.35*(1.-Nn.y*Nn.y))*EI;
#if DSC
for(int k=0;k<DSC;k++){vec4 g=G[11+2*k];I+=G[12+2*k].xyz*(1.-g.w*g.w)*max(dot(Nn,g.xyz),0.);}
#endif
float ao=al.y;
#if NAO
for(int k=0;k<NAO;k++){vec4 a=OC[3*k],b=OC[3*k+1],d=OC[3*k+2];vec3 q=vec3(dot(a.xyz,P)+a.w,dot(b.xyz,P)+b.w,dot(d.xyz,P)+d.w);float l=dot(q,q);if(l<9.)ao*=1.-G[10].z*clamp(-dot(Nn,normalize(q.x*a.xyz+q.y*b.xyz+q.z*d.xyz)),0.,1.)*clamp((1./max(l,1.)-1./9.)*1.125,0.,1.);}
#endif
vec3 R=env(reflect(-E,Nn),ro);vec4 r=ro*vec4(-1,-.0275,-.572,.022)+vec4(1,.0425,1.04,-.04);float a4=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y;vec2 AB=vec2(-1.04,1.04)*a4+r.zw;AB.y*=EI;AB*=ao;
vec3 c=al3*(Ld+I*ao+em)+Ls+R*(F0*AB.x+AB.y);
#if FOG
{float t=dl*G[9].x;c=mix(g3(33),c,exp(-t*t));}
#endif
o=vec4(fin(c)+dit(),al.x);}`
const BV = LIB + `out vec2 u;void main(){u=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(u,1.,1.);}`
const BF =
  LIB +
  DT +
  `in vec2 u;out vec4 o;uniform vec4 V[3];uniform vec2 iv;void main(){int m=int(G[8].x);if(m==3){o=vec4(0);return;}vec3 c=m==1?sr(g3(26)):m==2?mix(sr(g3(26)),sr(g3(29)),.5-.5*u.y):fin(env(normalize(V[2].xyz+u.x*iv.x*normalize(V[0].xyz)+u.y*iv.y*normalize(V[1].xyz)),.25));o=vec4(c+dit(),1);}`
const HS = `float hash(float x){uint u=floatBitsToUint(x+0.);u=(u^u>>16)*0x45d9f3bu;u=(u^u>>16)*0x45d9f3bu;u^=u>>16;return float(u>>8)/16777216.;}
float noise(float x){float i=floor(x),f=x-i;f=f*f*(3.-2.*f);return mix(hash(i),hash(i+1.),f)*2.-1.;}
float fdiv(float a,float b){float q=floor(a/b),r=a-b*q;return b>0.?q+(r>=b?1.:0.)-(r<0.?1.:0.):q;}
float mod_(float a,float b){return a-b*fdiv(a,b);}
float ez(float u,int m){float i=1.-u;if(m==1)return u*u*u*(u*(u*6.-15.)+10.);if(m==2)return 1.-i*i*i*i;if(m==3)return 1.+i*i*(1.70158-2.70158*i);if(m==4)return 1.-i*i*i*cos(u*14.1371669);if(m==5)return step(1.,u);if(m==6)return u*u*u*u;return u;}
`
export function gpu(cv, x, o, auto) {
  const mem = x.memory,
    info = x.info,
    F = (p, n) => new Float32Array(mem.buffer, p, n),
    U = (p, n) => new Uint32Array(mem.buffer, p, n),
    GP = info(0),
    alpha = F(GP, 33)[32] === 3
  const gl = cv.getContext('webgl2', {
    antialias: o.aa ?? true,
    alpha,
    depth: true,
    stencil: false,
    powerPreference: o.power ?? 'low-power',
    failIfMajorPerformanceCaveat: auto,
    desynchronized: !!o.desync,
  })
  if (!gl) return null
  const sh = (t, s) => {
      const q = gl.createShader(t)
      gl.shaderSource(q, s)
      gl.compileShader(q)
      return q
    },
    prog = (v, f, tf) => {
      const p = gl.createProgram()
      for (const [t, s] of [
        [gl.VERTEX_SHADER, v],
        [gl.FRAGMENT_SHADER, f],
      ])
        gl.attachShader(p, sh(t, s))
      if (tf) gl.transformFeedbackVaryings(p, tf, gl.INTERLEAVED_ATTRIBS)
      gl.linkProgram(p)
      return p
    }
  const chk = p => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw Error(
        'ogee gl: ' +
          gl.getProgramInfoLog(p) +
          gl
            .getAttachedShaders(p)
            .map(s => gl.getShaderInfoLog(s))
            .join(),
      )
    const u = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) {
      const k = gl.getActiveUniform(p, i).name
      u[k.replace('[0]', '')] = gl.getUniformLocation(p, k)
    }
    return u
  }
  const use = i => {
      const g = U(info(25) + i * 12, 3)
      return g[1] || g[2] || F(GP, i + 1)[i] > 0
    },
    cst = i => Math.round(F(GP, i + 1)[i]),
    nm = info(8),
    pk = [...Array(nm).keys()].some(i => F(info(4) + i * 48, 7)[6]),
    NAO = use(42) ? info(27) : 0
  const DEF = `#version 300 es
#define PAT ${+pk}
#define SHD ${+!!use(14)}
#define FOG ${+!!use(36)}
#define TONE ${cst(38)}
#define DSC ${cst(39)}
#define LMP ${cst(40)}
#define NAO ${NAO}
`
  const nn = info(6),
    ni = info(5),
    NP = info(1),
    NS = info(12),
    node = i => U(NP + i * NS, NS / 4)
  const P = prog(DEF + VS(nm), DEF + FS),
    Q = prog(DEF + BV, DEF + BF),
    pars = new Set()
  for (let i = 0; i < nn; i++) pars.add(node(i)[44])
  // motion -> GLSL. Channel = {f32 k; Ins* code; u32 dyn}, Ins = {u32 op; f32 k}
  const lit = v => {
    v = Math.fround(v)
    const s = String(v)
    return /[.e]/.test(s) ? s : s + '.'
  }
  const chan = (a, id, reg) => {
    const code = U(a + 4, 1)[0]
    if (!code) return ['', lit(F(a, 1)[0])]
    let s = '',
      k = 0
    const st = [],
      put = e => {
        const v = `v${id}_${k++}`
        s += `float ${v}=${e};`
        st.push(v)
      },
      op = ['+', '-', '*', '/']
    for (let q = code; ; q += 8) {
      const w = U(q, 1)[0],
        f = F(q + 4, 1)[0],
        c = w & 255
      if (!c) break
      const p = () => st.pop()
      if (c === 1) st.push(f < 0 ? `(${lit(f)})` : lit(f))
      else if (c === 2) st.push('T')
      else if (c === 3) st.push('I')
      else if (c === 4) st.push('NN')
      else if (c === 5) st.push(`VR[${f >> 2}][${f & 3}]`)
      else if (c <= 9) {
        const b = p(),
          a = p()
        put(a + op[c - 6] + b)
      } else if (c <= 15 || c === 32) {
        const b = p(),
          a = p()
        put(
          [
            `mod_(${a},${b})`,
            `(${a}>0.?pow(${a},${b}):0.)`,
            `min(${a},${b})`,
            `max(${a},${b})`,
            `(${a}<${b}?1.:0.)`,
            `step(${a},${b})`,
          ][c - 10] ?? `atan(${a},${b})`,
        )
      } else if (c <= 26 || c === 33) {
        const a = p()
        put(
          [
            '-' + a,
            `sin(${a})`,
            `cos(${a})`,
            `abs(${a})`,
            `floor(${a})`,
            `fract(${a})`,
            `sqrt(max(${a},0.))`,
            `exp(${a})`,
            `sign(${a})`,
            `hash(${a})`,
            `noise(${a})`,
          ][c - 16] ?? `log(${a})`,
        )
      } else if (c <= 30) {
        const z = p(),
          b = p(),
          a = p()
        put(
          [
            `clamp(${a},${b},${z})`,
            `mix(${a},${b},${z})`,
            `smoothstep(0.,1.,(${z}-${a})/(${b}-${a}))`,
            `(${a}>0.?${b}:${z})`,
          ][c - 27],
        )
      } else if (c === 34) reg[f] = st.at(-1)
      else if (c === 35) st.push(reg[f])
      else if (c === 36) {
        const b = p(),
          a = p()
        put(`fdiv(${a},${b})`)
      } else {
        const m = (w >> 8) & 255,
          n = w >>> 16,
          K = F(q + 8, n * 2),
          a = p()
        let e = lit(K[1])
        for (let i = 0; i + 1 < n; i++)
          e +=
            `+${lit(K[2 * i + 3] - K[2 * i + 1])}*ez(clamp((${a}-${lit(K[2 * i])})/${lit(Math.max(K[2 * i + 2] - K[2 * i], 1e-6))},0.,1.),${m})`.replace(
              '+-',
              '-',
            )
        put(e)
        q += n * 8
      }
    }
    return [s, st[0]]
  }
  const motion = i => {
    const d = node(i),
      a = NP + i * NS,
      bs = F(a + 156, 3),
      reg = [],
      c = [...Array(13).keys()].map(k => chan(a + k * 12, k, reg)),
      m = F(info(4) + d[43] * 48, 3),
      col = d[47] & 32 ? [9, 10, 11].map(k => c[k][1]) : [...m].map(lin => lit(lin)),
      e = k => c[k][1],
      rad = k => `(${e(k)})*.0174532925`
    return `#version 300 es
precision highp float;precision highp int;uniform float T;uniform vec4 VR[16];uniform vec4 P0,P1,P2;out vec4 o0,o1,o2,o3;const float NN=${lit(d[49])};
${HS}void main(){float I=float(gl_VertexID+${d[48]});${c.map(q => q[0]).join('\n')}
vec3 r=vec3(${rad(3)},${rad(4)},${rad(5)}),s=sin(r),q=cos(r),z=vec3(${[0, 1, 2].map(k => `(${e(6 + k)})*${lit(bs[k])}`)}),p=vec3(${[0, 1, 2].map(e)});
mat3 R=mat3(q.y*q.z+s.y*s.x*s.z,q.x*s.z,q.y*s.x*s.z-s.y*q.z,s.y*s.x*q.z-q.y*s.z,q.x*q.z,s.y*s.z+q.y*s.x*q.z,s.y*q.x,-s.x,q.y*q.x);R[0]*=z.x;R[1]*=z.y;R[2]*=z.z;mat4 m=mat4(vec4(R[0],0),vec4(R[1],0),vec4(R[2],0),vec4(p,1));
o0=P0*m;o1=P1*m;o2=P2*m;o3=vec4(max(vec3(${col}),0.),${lit(d[43] * 2)}+clamp(${e(12)},0.,1.));gl_Position=vec4(0);}`
  }
  const TF = []
  for (let i = 0; i < nn; i++) {
    const d = node(i),
      pa = d[44]
    if (
      d[47] & 1 &&
      !(d[47] & 2) &&
      d[42] &&
      d[45] >= (o.gpuMotion ?? 128) &&
      !pars.has(i + 1) &&
      (!pa || node(pa - 1)[45] === 1)
    ) {
      d[47] |= 8
      TF.push({
        i,
        n: d[45],
        base: d[46],
        pa,
        p: prog(motion(i), '#version 300 es\nvoid main(){}', ['o0', 'o1', 'o2', 'o3']),
      })
    }
  }
  const up = chk(P),
    uq = chk(Q)
  for (const t of TF) t.u = chk(t.p)
  const buf = (t, d, u) => {
    const b = gl.createBuffer()
    gl.bindBuffer(t, b)
    gl.bufferData(t, d, u)
    return b
  }
  const IB = buf(gl.ARRAY_BUFFER, new Uint8Array(mem.buffer, info(2), ni * 64), gl.DYNAMIC_DRAW),
    VA = {},
    GS = info(13)
  const vao = (g, l) =>
    (VA[g * 4 + l] ??= (() => {
      const m = U(info(3) + g * GS + l * 20, 5),
        v = gl.createVertexArray()
      gl.bindVertexArray(v)
      buf(gl.ARRAY_BUFFER, new Uint8Array(mem.buffer, m[0], m[3] * 16), gl.STATIC_DRAW)
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0)
      gl.enableVertexAttribArray(1)
      gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 16, 12)
      buf(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mem.buffer, m[2], m[4]), gl.STATIC_DRAW)
      for (let i = 2; i < 6; i++) {
        gl.enableVertexAttribArray(i)
        gl.vertexAttribDivisor(i, 1)
      }
      return { v, ni: m[4] }
    })())
  const SZ = use(14) ? (o.shadow ?? 1024) : 1
  let ST = null,
    SF,
    S0 = -1
  const mk = () => {
    ST = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, ST)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SZ, SZ)
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v)
    SF = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, SF)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, ST, 0)
    gl.drawBuffers([gl.NONE])
    gl.readBuffer(gl.NONE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  mk()
  let any = 0
  for (let i = 0; i < nn; i++) any |= node(i)[47]
  const M = new Float32Array(nm * 12)
  {
    const s = F(info(4), nm * 12)
    for (let i = 0; i < nm; i++) {
      const a = 12 * i
      M.set(
        [
          s[a],
          s[a + 1],
          s[a + 2],
          s[a + 3],
          s[a + 4],
          s[a + 5],
          s[a + 6],
          s[a + 7],
          s[a + 8] * (1 - s[a + 3]),
          s[a + 9] * (1 - s[a + 3]),
          s[a + 10] * (1 - s[a + 3]),
          0,
        ],
        a,
      )
    }
  }
  gl.useProgram(P)
  gl.uniform4fv(up.M, M)
  gl.uniform1i(up.st, 0)
  const E = gl.createVertexArray(),
    tf = gl.createTransformFeedback()
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.CULL_FACE)
  gl.depthFunc(gl.LEQUAL)
  let first = 1
  const runs = (s, cnt) => {
    const p = x.runs(s),
      n = U(p, 1)[0],
      r = U(p + 4, n * 4).slice()
    for (let i = 0; i < n; i++) {
      const v = vao(r[4 * i], r[4 * i + 1])
      gl.bindVertexArray(v.v)
      gl.bindBuffer(gl.ARRAY_BUFFER, IB)
      const b = r[4 * i + 2] * 64
      for (let k = 0; k < 4; k++) gl.vertexAttribPointer(2 + k, 4, gl.FLOAT, false, 64, b + 16 * k)
      gl.drawElementsInstanced(gl.TRIANGLES, v.ni, gl.UNSIGNED_SHORT, 0, r[4 * i + 3])
    }
    return n
  }
  return {
    gl,
    pause(on) {
      for (const t of TF) {
        const d = node(t.i)
        d[47] = on ? d[47] & ~8 : d[47] | 8
      }
      return TF.length
    },
    free() {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
    draw(t, W, H) {
      let dc = 0
      // upload only what the CPU moved
      const cg = new Uint8Array(mem.buffer, info(10), ni)
      gl.bindBuffer(gl.ARRAY_BUFFER, IB)
      let mv = first
      for (let i = 0; i < nn; i++) {
        const d = node(i)
        if (!(d[47] & 1) || d[47] & 8 || !d[42]) continue
        let c = 0
        for (let k = d[46], e = k + d[45]; k < e; k++)
          if (cg[k]) {
            c = 1
            break
          }
        if (c) {
          mv = 1
          gl.bufferSubData(gl.ARRAY_BUFFER, d[46] * 64, new Uint8Array(mem.buffer, info(2) + d[46] * 64, d[45] * 64))
        }
      }
      if (TF.length) {
        mv = 1
        gl.enable(gl.RASTERIZER_DISCARD)
        gl.bindVertexArray(E)
        gl.bindBuffer(gl.ARRAY_BUFFER, null)
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf)
        const vr = F(x.vars(), 64)
        for (const q of TF) {
          gl.useProgram(q.p)
          gl.uniform1f(q.u.T, t)
          if (q.u.VR) gl.uniform4fv(q.u.VR, vr)
          const m = q.pa ? F(info(2) + node(q.pa - 1)[46] * 64, 12).slice() : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
          if (q.pa) {
            const b = F(NP + (q.pa - 1) * NS + 156, 3)
            for (let i = 0; i < 12; i++) if (i % 4 < 3) m[i] /= b[i % 4]
          }
          gl.uniform4f(q.u.P0, m[0], m[1], m[2], m[3])
          gl.uniform4f(q.u.P1, m[4], m[5], m[6], m[7])
          gl.uniform4f(q.u.P2, m[8], m[9], m[10], m[11])
          gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, 0, IB, q.base * 64, q.n * 64)
          gl.beginTransformFeedback(gl.POINTS)
          gl.drawArrays(gl.POINTS, 0, q.n)
          gl.endTransformFeedback()
        }
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null)
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null)
        gl.disable(gl.RASTERIZER_DISCARD)
      }
      const g = F(GP, 140),
        R = F(info(20), 3),
        Up = F(info(21), 3),
        Fw = F(info(22), 3),
        fx = F(info(23), 1)[0],
        a = (2 * fx) / W,
        b = (2 * fx) / H,
        V = [R[0] * a, R[1] * a, R[2] * a, 0, Up[0] * b, Up[1] * b, Up[2] * b, 0, Fw[0], Fw[1], Fw[2], 0],
        nr = Math.max(0.02, 0.02 * Math.hypot(g[3] - g[0], g[4] - g[1], g[5] - g[2]))
      gl.useProgram(P)
      gl.uniform4fv(up.G, g)
      gl.uniform4fv(up.V, V)
      gl.uniform1f(up.nr, nr)
      if (NAO) gl.uniform4fv(up.OC, F(info(26), NAO * 12))
      if (SZ > 1) {
        const sk = g[8] * 3 + g[9] * 7 + g[10] * 13
        let r = null
        if (mv || sk !== S0) {
          S0 = sk
          x.runs(1)
          r = 1
        }
        const f = F(info(14), 3),
          u = F(info(15), 3),
          v = F(info(16), 3),
          l = F(info(17), 3),
          k = 1 / f[2],
          z = 1 / (f[2] * 8),
          h0 = g[3] * l[0] + g[4] * l[1] + g[5] * l[2]
        const m = [
          u[0] * k,
          v[0] * k,
          -l[0] * z,
          0,
          u[1] * k,
          v[1] * k,
          -l[1] * z,
          0,
          u[2] * k,
          v[2] * k,
          -l[2] * z,
          0,
          -f[0] * k,
          -f[1] * k,
          h0 * z,
          1,
        ]
        gl.uniformMatrix4fv(up.SM, false, m)
        gl.uniform4f(up.sb, ((2 * f[2]) / SZ) * 1.6, 1 / SZ, 0, 0)
        if (r) {
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, null)
          gl.bindFramebuffer(gl.FRAMEBUFFER, SF)
          gl.viewport(0, 0, SZ, SZ)
          gl.clear(gl.DEPTH_BUFFER_BIT)
          gl.uniform1i(up.sh, 1)
          dc += runs(1)
          gl.uniform1i(up.sh, 0)
          gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        }
      }
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, ST)
      gl.viewport(0, 0, W, H)
      const bm = g[32]
      gl.clearColor(0, 0, 0, bm === 3 ? 0 : 1)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      if (any & 64) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      dc += runs(0)
      if (any & 64) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      if (bm !== 3) {
        gl.useProgram(Q)
        gl.uniform4fv(uq.G, g)
        gl.uniform4fv(uq.V, V)
        if (uq.iv) gl.uniform2f(uq.iv, 1 / a, 1 / b)
        gl.bindVertexArray(E)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        dc++
      }
      x.clr()
      first = 0
      return dc
    },
  }
}
