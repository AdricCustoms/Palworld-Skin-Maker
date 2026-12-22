// Paints textures by body part on the graphics card. A layer covers a set of body parts (by
// the bones that move each point) or a list of brush strokes, and is drawn into texture space, so what the 3D view shows is exactly
// what gets saved. An erasing layer brings back the texture as it was loaded.
const HEX = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const NEW_LAYER = {
  style: 'none',
  a: '#4f8dff',
  b: '#c05bff',
  c: '#12142a',
  detail: 1,
  amount: 1,
  axis: 2,
  hue: 0,
  sat: 1,
  lig: 1,
  stars: 1,
  scale: 1,
  seed: 1,
  soft: 0.5,
  key: null,
  tol: 0.25,
  metal: -1,
  shine: -1,
  spec: -1,
  glow: -1,
  glowCol: null,
  face: false,
  parts: null,
  strokes: null,
  erase: false,
  uid: 0,
};

// brush strokes by id: {r, lim, segs:[ax,ay,az, bx,by,bz, nx,ny,nz, ...]} in the same space as the painter's points; layers only hold the ids
const STROKES = new Map();
const QUAD = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;
const COMPOSE = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D pB,pM,pE,oB,oM,oE,geo,msk;uniform highp usampler2D near;uniform int mode,axis;uniform bool useKey,hasM,hasE;
uniform vec3 A,B,C,key,gCol;uniform float detail,amount,hue,sat,lig,stars,cloud,seed,e0,e1,tol,metal,shine,spec,glow,ref,lo,hi,eK,gK;uniform vec3 adds;uniform vec2 size;
layout(location=0)out vec4 rB;layout(location=1)out vec4 rM;layout(location=2)out vec4 rE;
float h3(ivec3 p,int s){uint h=uint(p.x)*374761393u^uint(p.y)*668265263u^uint(p.z)*2147483647u^uint(s)*1274126177u;h=(h^(h>>13))*1274126177u;h=(h^(h>>16))*2246822519u;return float((h^(h>>15))>>8)/16777216.;}
float vn(vec3 p,int s){vec3 f=floor(p);ivec3 i=ivec3(f);vec3 t=p-f;t=t*t*t*(t*(t*6.-15.)+10.);float r=0.;for(int k=0;k<8;k++){ivec3 c=ivec3(k&1,(k>>1)&1,k>>2);vec3 w=mix(1.-t,t,vec3(c));r+=h3(i+c,s)*w.x*w.y*w.z;}return r;}
float fbm(vec3 p,int s,int n){float a=.5,t=0.,q=0.;for(int i=0;i<n;i++){t+=a*vn(p,s+i);q+=a;a*=.5;p=p*2.03+vec3(7.1,3.7,1.9);}return t/q;}
float star(vec3 p,float cell,float prob,float r0,float r1,int s){float best=0.;ivec3 b=ivec3(floor(p/cell));for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)for(int k=-1;k<2;k++){ivec3 c=b+ivec3(i,j,k);if(h3(c,s)>prob)continue;vec3 q=p-(vec3(c)+vec3(h3(c,s+1),h3(c,s+2),h3(c,s+3)))*cell;float z=h3(c,s+4),r=r0+(r1-r0)*z*z*z,d=length(q);if(d<r*1.6)best=max(best,(1.-smoothstep(r*.6,r*1.6,d))*(.7+.3*h3(c,s+5)));}return best;}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
vec4 orM(vec2 uv){vec4 m=hasM?texture(oM,uv):vec4(0.,.5,1.,1.);return vec4(clamp(m.r+adds.x,0.,1.),clamp(m.g+adds.y,0.,1.),m.b,clamp(m.a*adds.z,0.,1.));}
vec4 orE(vec2 uv){return hasE?vec4(texture(oE,uv).rgb*eK,1.):vec4(0.,0.,0.,1.);}
void main(){ivec2 px=ivec2(gl_FragCoord.xy);vec2 uv=gl_FragCoord.xy/size;
 if(mode<0){rB=texture(oB,uv);rM=orM(uv);rE=orE(uv);return;}
 vec4 b=texelFetch(pB,px,0),m=texelFetch(pM,px,0),e=texelFetch(pE,px,0);rB=b;rM=m;rE=e;
 // just outside a face the nearest face's paint is continued, so no old color shows at the seams, also from far away
 uvec2 nr=texelFetch(near,px,0).rg;if(nr.x==65535u)return;ivec2 at=ivec2(nr);vec4 g=texelFetch(geo,at,0);
 float w=texelFetch(msk,at,0).r;w=smoothstep(e0,e1,w);if(w<=0.)return;vec3 o=texture(oB,uv).rgb;if(useKey)w*=1.-smoothstep(tol*.6,tol,distance(o,key));if(w<=.002)return;
 if(mode==5){rB=mix(b,texture(oB,uv),w);rM=mix(m,orM(uv),w);rE=mix(e,orE(uv),w);return;}
 vec3 c=b.rgb;float st=0.;bool gal=false;float k=lum(o)/ref;
 if(mode==1||mode==2){vec3 t=A;if(mode==2)t=mix(A,B,clamp((g[axis]-lo)/max(hi-lo,1e-4),0.,1.));float q=mix(1.,k,detail);c=q<=1.?t*q:mix(t,vec3(1.),min(.75,(q-1.)*.45));}
 else if(mode==3){gal=true;vec3 q=g.xyz*480.;q.x=abs(q.x);vec3 p=q/(60.*cloud);int s=int(seed)*1000;vec3 wp=vec3(fbm(p,11+s,3),fbm(p,31+s,3),fbm(p,51+s,3))-.5;float n=fbm(p+wp*2.2,71+s,6),hu=fbm(p*.8+vec3(5.+wp.y,wp.z,wp.x),91+s,4),fi=fbm(p*4.,111+s,4);
  float d=smoothstep(.41,.66,n)*(.65+.7*(fi-.2)),core=smoothstep(.56,.68,n);vec3 pink=mix(mix(A,B,.5),vec3(1.),.35),cl=mix(A,B,smoothstep(.40,.58,hu));cl=mix(cl,pink,core*smoothstep(.44,.64,hu)*.7);c=mix(C,mix(C,A,.35),smoothstep(.36,.54,n)*.8);c=mix(c,cl,clamp(d,0.,1.));
  if(stars>0.)st=max(star(q,3.6,.5*stars,.4,.8,201+s),star(q,10.5,.5*stars,.8,1.9,301+s));c=mix(c,vec3(.95,.95,1.),st*.85);}
 else if(mode==4){float x=cos(hue),z=.57735*sin(hue),y=(1.-x)/3.;c=vec3(c.r*(x+y)+c.g*(y-z)+c.b*(y+z),c.r*(y+z)+c.g*(x+y)+c.b*(y-z),c.r*(y-z)+c.g*(y+z)+c.b*(x+y));float L=lum(c);c=(L+(c-L)*sat)*lig;}
 c=clamp(c,0.,1.);if(mode>0)rB=vec4(mix(b.rgb,c,w*amount),b.a);else c=b.rgb;
 if(metal>=0.)rM.r=mix(m.r,metal,w);if(shine>=0.)rM.g=mix(m.g,1.-shine,w);if(spec>=0.)rM.a=mix(m.a,spec,w);
 if(glow>=0.){vec3 z=gCol.r>=0.?gCol:gal?pow(c,vec3(1.3))*.75+st*.4:c;rE=vec4(mix(e.rgb,clamp(z*glow*gK,0.,1.),w),1.);}}`;
// for each pixel the closest one that a face covers, found by jumping (steps halve each pass)
const JUMP = `#version 300 es
precision highp float;precision highp int;uniform sampler2D geo;uniform highp usampler2D near;uniform int step_,lim;uniform ivec2 size;out uvec2 o;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);if(step_==0){o=texelFetch(geo,p,0).a>.5?uvec2(p):uvec2(65535u);return;}uvec2 b=uvec2(65535u);float d=float(lim*lim)+.5;
 for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec2 q=p+ivec2(x,y)*step_;if(q.x<0||q.y<0||q.x>=size.x||q.y>=size.y)continue;uvec2 n=texelFetch(near,q,0).rg;if(n.x==65535u)continue;vec2 v=vec2(ivec2(n)-p);float e=dot(v,v);if(e<d){d=e;b=n;}}o=b;}`;
class Painter {
  constructor(gl) {
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float'))
      throw Error('This graphics card cannot paint models (no float textures).');
    const sh = (t, s) => {
        const x = gl.createShader(t);
        gl.shaderSource(x, s);
        gl.compileShader(x);
        if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
        return x;
      },
      pr = (v, f, at) => {
        const p = gl.createProgram();
        gl.attachShader(p, sh(gl.VERTEX_SHADER, v));
        gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f));
        (at || []).forEach((n, i) => gl.bindAttribLocation(p, i, n));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
        const u = {};
        for (let i = 0, c = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < c; i++) {
          const n = gl.getActiveUniform(p, i).name;
          u[n] = gl.getUniformLocation(p, n);
        }
        return { p, u };
      };
    const V = `#version 300 es
in vec2 t;in vec3 p;in float w;out vec3 P;out float W;void main(){P=p;W=w;gl_Position=vec4(t*2.-1.,0.,1.);}`;
    this.pGeo = pr(
      V,
      `#version 300 es
precision highp float;in vec3 P;in float W;out vec4 o;void main(){o=vec4(P,1.);}`,
      ['t', 'p', 'w'],
    );
    this.pMask = pr(
      V,
      `#version 300 es
precision highp float;in vec3 P;in float W;out vec4 o;void main(){o=vec4(W);}`,
      ['t', 'p', 'w'],
    );
    this.pMix = pr(QUAD, COMPOSE);
    this.pJump = pr(QUAD, JUMP);
    this.pStroke = pr(
      `#version 300 es
in vec2 t;in vec3 p;in float w;in vec3 n;out vec3 P,N;out float W;void main(){P=p;W=w;N=n;gl_Position=vec4(t*2.-1.,0.,1.);}`,
      `#version 300 es
precision highp float;in vec3 P,N;in float W;uniform vec4 a[16];uniform vec3 b[16],d[16];uniform int count;uniform float soft;out vec4 o;
void main(){vec3 n=normalize(N+1e-9);float v=0.;for(int i=0;i<count;i++){vec3 q=P-a[i].xyz,s=b[i]-a[i].xyz;float h=clamp(dot(q,s)/max(dot(s,s),1e-12),0.,1.);
 // the far side of a thin part, such as an ear, faces away from the stroke and stays clean
 v=max(v,clamp((1.-length(q-s*h)/a[i].w)/soft,0.,1.)*smoothstep(-.15,.2,dot(n,d[i])));}o=vec4(v*smoothstep(.2,.33,W));}`,
      ['t', 'p', 'w', 'n'],
    );
    this.eb = gl.createBuffer();
    this.empty = gl.createVertexArray();
    this.fb = gl.createFramebuffer();
    this.groups = [];
    this.M = null;
  }
  tex(w, h, int, fmt, type, data = null, filter) {
    const gl = this.gl,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, int, w, h, 0, fmt, type, data);
    const f = filter || gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f === gl.NEAREST ? f : gl.LINEAR);
    return t;
  }
  rgba(w, h, data, mip) {
    const gl = this.gl,
      t = this.tex(
        w,
        h,
        gl.RGBA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
        mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
      );
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  target(list) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    for (let i = 0; i < 3; i++)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0 + i,
        gl.TEXTURE_2D,
        list[i] || null,
        0,
      );
    gl.drawBuffers(list.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('The graphics card ran out of room for this texture.');
  }
  done() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
  clear() {
    const gl = this.gl;
    for (const g of this.groups) {
      this.freeWork(g.work);
      for (const t of [g.b, g.m, g.e]) if (t) gl.deleteTexture(t);
      for (const b of g.bufs) gl.deleteBuffer(b);
      gl.deleteVertexArray(g.vao);
    }
    this.groups = [];
    this.M = null;
  }
  freeWork(w) {
    if (!w) return;
    const gl = this.gl;
    for (const t of [
      w.geo,
      w.near,
      ...w.A,
      ...w.B,
      ...(w.C || []),
      ...w.masks.values(),
      ...[...w.strokes.values()].map((s) => s.tex),
    ])
      gl.deleteTexture(t);
  }
  // M: the open model, with P0 (its original points). One group for each color texture.
  setModel(M) {
    this.clear();
    this.M = M;
    const by = new Map();
    M.sections.forEach((s, i) => {
      const m = M.mats[s.mat];
      if (!m || !m.base) return;
      const g =
        by.get(m.base) ||
        by
          .set(m.base, {
            base: m.base,
            mats: new Set(),
            kinds: new Set(),
            can: true,
            mask: null,
            glow: null,
            emis: 1,
            adds: [0, 0, 1],
            secs: [],
          })
          .get(m.base);
      g.secs.push(i);
      if (m.mi) g.mats.add(m.mi);
      g.kinds.add(m.kind);
      if (!m.can) g.can = false;
      if (!g.mask && m.mask) {
        g.mask = m.mask;
      }
      if (!g.glow && m.glow) {
        g.glow = m.glow;
        g.emis = m.emis;
      }
      if (m.can) g.adds = [m.metal || 0, m.rough || 0, m.spec ?? 1];
    });
    const gl = this.gl;
    for (const g of by.values()) {
      const T = [],
        P = [],
        V = [],
        Nr = [],
        thin = [];
      for (const s of g.secs.map((i) => M.sections[i]))
        for (let t = s.base; t < s.base + s.tris * 3; t += 3) {
          const v = [M.I[t], M.I[t + 1], M.I[t + 2]];
          // textures repeat: move the face into the 0..1 square, and draw it again on the other side where it sticks out
          const at = [0, 1].map((j) => {
            const u = v.map((i) => M.uv[i * 2 + j]),
              d = Math.floor((u[0] + u[1] + u[2]) / 3),
              q = [-d];
            if (Math.min(...u) - d < -1e-4) q.push(1 - d);
            if (Math.max(...u) - d > 1.0001) q.push(-1 - d);
            return q;
          });
          const e = [0, 1, 2].map((j) => [
              M.uv[v[(j + 1) % 3] * 2] - M.uv[v[j] * 2],
              M.uv[v[(j + 1) % 3] * 2 + 1] - M.uv[v[j] * 2 + 1],
            ]),
            sliver =
              Math.abs(e[0][0] * e[1][1] - e[0][1] * e[1][0]) <
              (Math.max(...e.map((q) => Math.hypot(...q))) * 1.5) / 1024;
          for (const du of at[0])
            for (const dv of at[1]) {
              const o = V.length;
              if (sliver) thin.push(o, o + 1, o + 1, o + 2, o + 2, o);
              for (const i of v) {
                T.push(M.uv[i * 2] + du, M.uv[i * 2 + 1] + dv);
                for (let j = 0; j < 3; j++) {
                  P.push((M.P0[i * 3 + j] - (j ? M.mid[j] : 0)) / M.size);
                  Nr.push(M.sn0[i * 3 + j]);
                }
                V.push(i);
              }
            }
        }
      const n = V.length;
      g.n = n;
      g.V = Uint32Array.from(V);
      g.mats = [...g.mats];
      g.face = g.kinds.has('face') && !g.kinds.has('body');
      g.vao = gl.createVertexArray();
      gl.bindVertexArray(g.vao);
      g.bufs = [
        new Float32Array(T),
        new Float32Array(P),
        new Float32Array(n),
        new Float32Array(Nr),
      ].map((a, i) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, a, i === 2 ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, [2, 3, 1, 3][i], gl.FLOAT, false, 0, 0);
        return b;
      });
      g.nt = thin.length;
      g.thin = thin;
      g.P = P;
      const tb = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tb);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint32Array.from(thin), gl.STATIC_DRAW);
      g.bufs.push(tb);
      gl.bindVertexArray(null);
      this.groups.push(g);
    }
    this.cacheW = new Map();
    this.partOf = null;
    return this.groups;
  }
  // {w,h,px} for the color, metal and glow textures of a group (null when it has none)
  setTextures(g, b, m, e) {
    const gl = this.gl;
    for (const t of [g.b, g.m, g.e]) if (t) gl.deleteTexture(t);
    this.freeWork(g.work);
    g.work = null;
    g.b = this.rgba(b.w, b.h, b.px, true);
    g.m = m && this.rgba(m.w, m.h, m.px, true);
    g.e = e && this.rgba(e.w, e.h, e.px, true);
    g.w = b.w;
    g.h = b.h;
    const M = this.M,
      L = g.lum || (g.lum = new Float32Array(M.verts));
    L.fill(-1);
    for (const i of g.V) {
      if (L[i] >= 0) continue;
      const f = (v) => v - Math.floor(v),
        x = Math.min(b.w - 1, (f(M.uv[i * 2]) * b.w) | 0),
        y = Math.min(b.h - 1, (f(M.uv[i * 2 + 1]) * b.h) | 0),
        q = (y * b.w + x) * 4;
      L[i] = (b.px[q] * 0.299 + b.px[q + 1] * 0.587 + b.px[q + 2] * 0.114) / 255;
    }
  }
  // how strongly each point follows a bone or anything attached to it
  weights(bone) {
    let w = this.cacheW.get(bone);
    if (w) return w;
    const M = this.M,
      inn = new Uint8Array(M.bones.length);
    inn[bone] = 1;
    M.bones.forEach((b, i) => {
      if (b.parent >= 0 && inn[b.parent]) inn[i] = 1;
    });
    w = new Float32Array(M.verts);
    for (let i = 0; i < M.verts; i++) {
      let s = 0;
      for (let k = i * M.inf; k < (i + 1) * M.inf; k++) if (M.bw[k] && inn[M.bi[k]]) s += M.bw[k];
      w[i] = Math.min(1, s / 254);
    }
    this.cacheW.set(bone, w);
    return w;
  }
  // how strongly each point belongs to a set of body parts (null = all). partOf gives the part each bone counts for. The strongest part
  // outside the set competes with the set as a whole, so neighbouring areas meet without leaving unpainted points between them.
  // raw: the plain share of movement, for reshaping
  area(parts, raw) {
    const id = (raw ? 'r' : 'a') + (parts ? parts.join() : '');
    let w = this.cacheW.get(id);
    if (w) return w;
    const M = this.M,
      inn = parts && new Set(parts);
    w = new Float32Array(M.verts);
    const s = new Map();
    for (let i = 0; i < M.verts; i++) {
      if (!inn) {
        w[i] = 1;
        continue;
      }
      s.clear();
      let u = 0,
        v = 0;
      for (let k = i * M.inf; k < (i + 1) * M.inf; k++)
        if (M.bw[k]) {
          const p = this.partOf[M.bi[k]];
          if (inn.has(p)) u += M.bw[k];
          else {
            const q = (s.get(p) || 0) + M.bw[k];
            s.set(p, q);
            if (q > v) v = q;
          }
        }
      w[i] = raw ? Math.min(1, u / 254) : u ? u / (u + v) : 0;
    }
    if (this.cacheW.size > 400) this.cacheW.clear();
    this.cacheW.set(id, w);
    return w;
  }
  covers(g, L) {
    return (
      (!g.face || L.face) &&
      (L.erase ||
        L.style !== 'none' ||
        (g.can && (L.metal >= 0 || L.shine >= 0 || L.spec >= 0 || L.glow >= 0)))
    );
  }
  // what a set of layers would change in a group
  uses(g, layers) {
    const L = layers.filter((l) => this.covers(g, l) && this.reach(g, l)),
      fx = (k) => g.can && L.some((l) => !l.erase && l[k] >= 0);
    return {
      L,
      base: L.some((l) => !l.erase && l.style !== 'none'),
      mask: fx('metal') || fx('shine') || fx('spec'),
      spec: fx('spec'),
      glow: fx('glow'),
    };
  }
  // the faces close enough to a run of stroke segments to be touched
  close(g, st, from, to) {
    if (!g.tc) {
      g.tc = new Float32Array((g.n / 3) * 4);
      for (let t = 0; t < g.n / 3; t++) {
        const q = t * 9,
          c = [0, 1, 2].map((j) => (g.P[q + j] + g.P[q + 3 + j] + g.P[q + 6 + j]) / 3);
        g.tc.set(
          [
            ...c,
            Math.max(
              ...[0, 3, 6].map((k) =>
                Math.hypot(g.P[q + k] - c[0], g.P[q + k + 1] - c[1], g.P[q + k + 2] - c[2]),
              ),
            ),
          ],
          t * 4,
        );
      }
    }
    const lo = [9, 9, 9],
      hi = [-9, -9, -9];
    for (let i = from; i < to; i++)
      for (let j = 0; j < 6; j++) {
        const v = st.segs[i * 9 + j],
          k = j % 3;
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    const c = lo.map((v, i) => (v + hi[i]) / 2),
      R = Math.hypot(...hi.map((v, i) => v - c[i])) + st.r,
      T = g.tc,
      o = [];
    for (let t = 0; t < T.length; t += 4) {
      const x = T[t] - c[0],
        y = T[t + 1] - c[1],
        z = T[t + 2] - c[2],
        d = R + T[t + 3];
      if (x * x + y * y + z * z < d * d) o.push(t / 4);
    }
    return o;
  }
  touches(g, st) {
    const n = st.segs.length / 9,
      h = st.hit || (st.hit = new Map()),
      k = h.get(g) || { n: 0, yes: false };
    if (!k.yes && k.n < n) {
      k.yes = this.close(g, st, Math.max(0, k.n), n).length > 0;
      k.n = n;
      h.set(g, k);
    }
    return k.yes;
  }
  reach(g, L) {
    if (L.strokes) return L.strokes.some((i) => this.touches(g, STROKES.get(i)));
    const w = this.area(L.parts);
    for (const i of g.V) if (w[i] > 0.02) return true;
    return false;
  }
  // faces thinner than a pixel are missed by the graphics card, so those are drawn as lines first
  faces(g) {
    const gl = this.gl;
    if (g.nt) gl.drawElements(gl.LINES, g.nt, gl.UNSIGNED_INT, 0);
    gl.drawArrays(gl.TRIANGLES, 0, g.n);
  }
  work(w, h, g) {
    const gl = this.gl,
      big = w * h > 2048 * 2048,
      r = {
        w,
        h,
        masks: new Map(),
        strokes: new Map(),
        A: [0, 1, 2].map(() => this.rgba(w, h, null)),
        B: [0, 1, 2].map(() => this.rgba(w, h, null)),
        geo: this.tex(w, h, big ? gl.RGBA16F : gl.RGBA32F, gl.RGBA, big ? gl.HALF_FLOAT : gl.FLOAT),
      };
    this.target([r.geo]);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.pGeo.p);
    gl.bindVertexArray(g.vao);
    this.faces(g);
    r.near = this.nearest(r);
    return r;
  }
  nearest(W) {
    const gl = this.gl,
      p = this.pJump,
      mk = () => this.tex(W.w, W.h, gl.RG16UI, gl.RG_INTEGER, gl.UNSIGNED_SHORT),
      lim = Math.max(8, Math.ceil(W.w / 32));
    let a = mk(),
      b = mk();
    const go = (s) => {
      this.target([b]);
      gl.useProgram(p.p);
      gl.bindVertexArray(this.empty);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, W.geo);
      gl.uniform1i(p.u.geo, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, a);
      gl.uniform1i(p.u.near, 1);
      gl.uniform1i(p.u.step_, s);
      gl.uniform1i(p.u.lim, lim);
      gl.uniform2i(p.u.size, W.w, W.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [a, b] = [b, a];
    };
    go(0);
    for (let s = 2 ** Math.floor(Math.log2(lim)); s >= 1; s /= 2) go(s);
    go(1);
    gl.deleteTexture(b);
    gl.activeTexture(gl.TEXTURE0);
    return a;
  }
  // strokes are added to their mask as they grow; anything else (undo, a new softness) draws it again
  strokeMask(W, g, L) {
    const gl = this.gl,
      soft = Math.max(0.08, L.soft);
    let m = W.strokes.get(L.uid);
    if (
      m &&
      (m.soft !== soft ||
        m.done.length > L.strokes.length ||
        m.done.some(([i, n], k) => L.strokes[k] !== i || STROKES.get(i).segs.length / 9 < n))
    ) {
      gl.deleteTexture(m.tex);
      W.strokes.delete(L.uid);
      m = null;
    }
    if (!m) {
      if (W.strokes.size >= 40) {
        const [k, o] = W.strokes.entries().next().value;
        gl.deleteTexture(o.tex);
        W.strokes.delete(k);
      }
      m = { tex: this.tex(W.w, W.h, gl.R8, gl.RED, gl.UNSIGNED_BYTE), soft, done: [] };
      W.strokes.set(L.uid, m);
      this.target([m.tex]);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    L.strokes.forEach((id, k) => {
      const st = STROKES.get(id),
        n = st.segs.length / 9,
        at = m.done[k]?.[1] || 0;
      if (at >= n) return;
      m.done[k] = [id, n];
      if (!this.touches(g, st)) return;
      const w = this.area(st.lim),
        a = new Float32Array(g.n);
      for (let i = 0; i < g.n; i++) a[i] = w[g.V[i]];
      gl.bindBuffer(gl.ARRAY_BUFFER, g.bufs[2]);
      gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
      this.target([m.tex]);
      gl.viewport(0, 0, W.w, W.h);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      const p = this.pStroke;
      gl.useProgram(p.p);
      gl.uniform1f(p.u.soft, soft);
      gl.bindVertexArray(g.vao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.eb);
      for (let i = at; i < n; i += 16) {
        const e = Math.min(n, i + 16),
          T = this.close(g, st, i, e);
        if (!T.length) continue;
        const A = [],
          B = [],
          D = [],
          near = new Set(T),
          I = [],
          Z = [];
        for (let q = i; q < e; q++) {
          const s = st.segs.slice(q * 9, q * 9 + 9);
          A.push(s[0], s[1], s[2], st.r);
          B.push(s[3], s[4], s[5]);
          D.push(s[6], s[7], s[8]);
        }
        for (const f of T) I.push(f * 3, f * 3 + 1, f * 3 + 2);
        for (let q = 0; q < g.thin.length; q += 6)
          if (near.has((g.thin[q] / 3) | 0)) for (let j = 0; j < 6; j++) Z.push(g.thin[q + j]);
        gl.uniform1i(p.u.count, e - i);
        gl.uniform4fv(p.u['a[0]'], A);
        gl.uniform3fv(p.u['b[0]'], B);
        gl.uniform3fv(p.u['d[0]'], D);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint32Array.from([...Z, ...I]), gl.DYNAMIC_DRAW);
        if (Z.length) gl.drawElements(gl.LINES, Z.length, gl.UNSIGNED_INT, 0);
        gl.drawElements(gl.TRIANGLES, I.length, gl.UNSIGNED_INT, Z.length * 4);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.bufs[4]);
      gl.disable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
    });
    return m.tex;
  }
  mask(W, g, L) {
    if (L.strokes) return this.strokeMask(W, g, L);
    const id = L.parts ? L.parts.join() : '';
    let t = W.masks.get(id);
    if (t) return t;
    const gl = this.gl,
      w = this.area(L.parts),
      a = new Float32Array(g.n);
    for (let i = 0; i < g.n; i++) a[i] = w[g.V[i]];
    gl.bindBuffer(gl.ARRAY_BUFFER, g.bufs[2]);
    gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
    t = this.tex(W.w, W.h, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
    this.target([t]);
    gl.viewport(0, 0, W.w, W.h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    // left and right often share texture space: the stronger of the two wins
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.pMask.p);
    gl.bindVertexArray(g.vao);
    this.faces(g);
    gl.disable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    if (W.masks.size > 40) {
      const [k, o] = W.masks.entries().next().value;
      gl.deleteTexture(o);
      W.masks.delete(k);
    }
    W.masks.set(id, t);
    return t;
  }
  // the glow strength written to the material, and how texture values are scaled to fit it
  emisOf(g, u) {
    return g.glow ? (u.glow && g.emis < 1.5 ? 1.5 : g.emis) : 1.5;
  }
  compose(g, layers, W) {
    const gl = this.gl,
      u = this.uses(g, layers),
      E = this.emisOf(g, u),
      p = this.pMix,
      bind = (n, k, t) => {
        gl.activeTexture(gl.TEXTURE0 + k);
        gl.bindTexture(gl.TEXTURE_2D, t || g.b);
        gl.uniform1i(p.u[n], k);
      },
      F = (k, v) => gl.uniform1f(p.u[k], v),
      V = (k, h) => gl.uniform3f(p.u[k], ...(typeof h === 'string' ? HEX(h) : h));
    let src = W.A,
      dst = W.B;
    const run = () => {
      gl.viewport(0, 0, W.w, W.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const begin = () => {
      this.target(dst);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(p.p);
      gl.bindVertexArray(this.empty);
      gl.uniform2f(p.u.size, W.w, W.h);
    };
    let spare = W.B;
    const low =
        !W.live || !u.L.length
          ? null
          : JSON.stringify([
              u.L.slice(0, -1).map((l) => [
                l,
                l.strokes && STROKES.get(l.strokes[l.strokes.length - 1]).segs.length,
              ]),
              E,
              u.spec,
            ]),
      keep = !!low && W.ck === low;
    begin();
    gl.uniform1i(p.u.mode, -1);
    bind('pB', 0, g.b);
    bind('pM', 1, g.b);
    bind('pE', 2, g.b);
    bind('oB', 3, g.b);
    bind('geo', 4, W.geo);
    bind('msk', 5, g.b);
    bind('oM', 6, g.m);
    bind('oE', 7, g.e);
    bind('near', 8, W.near);
    gl.uniform1i(p.u.hasM, g.m ? 1 : 0);
    gl.uniform1i(p.u.hasE, g.e ? 1 : 0);
    gl.uniform3f(p.u.adds, g.adds[0], g.adds[1], u.spec ? g.adds[2] : 1);
    F('eK', g.glow ? Math.pow(g.emis / E, 1 / 2.2) : 1);
    if (!keep) {
      run();
      [src, dst] = [dst, src];
    }
    for (const L of keep ? u.L.slice(-1) : u.L) {
      if (low && L === u.L[u.L.length - 1]) {
        if (keep) {
          src = W.C;
          dst = W.A;
        } else {
          spare = W.C || [0, 1, 2].map(() => this.rgba(W.w, W.h, null));
          W.C = src;
          W.ck = low;
        }
      }
      const m = this.mask(W, g, L),
        r = this.range(g, L);
      begin();
      gl.uniform1i(
        p.u.mode,
        L.erase ? 5 : { none: 0, color: 1, fade: 2, galaxy: 3, shift: 4 }[L.style],
      );
      bind('pB', 0, src[0]);
      bind('pM', 1, src[1]);
      bind('pE', 2, src[2]);
      bind('oB', 3, g.b);
      bind('geo', 4, W.geo);
      bind('near', 8, W.near);
      bind('msk', 5, m);
      gl.uniform1i(p.u.axis, L.axis);
      gl.uniform1i(p.u.useKey, L.key ? 1 : 0);
      V('key', L.key || '#000000');
      V('A', L.a);
      V('B', L.b);
      V('C', L.c);
      V('gCol', L.glowCol || [-1, 0, 0]);
      for (const k of ['detail', 'amount', 'sat', 'lig', 'stars', 'seed', 'tol']) F(k, L[k]);
      F('cloud', L.scale);
      {
        const [a, b] = this.edge(L);
        F('e0', a);
        F('e1', b);
      }
      F('hue', (L.hue * Math.PI) / 180);
      for (const k of ['metal', 'shine', 'spec', 'glow']) F(k, g.can ? L[k] : -1);
      F('ref', r.ref);
      F('lo', r.lo);
      F('hi', r.hi);
      F('gK', Math.pow(Math.min(1, 1.5 / E), 1 / 2.2));
      run();
      [src, dst] = [dst, src];
    }
    W.A = src;
    W.B = low ? spare : dst;
    this.done();
    return { u, out: src, emis: E };
  }
  // Where three areas meet inside one face each reaches at least a third, so a paint that covers starts there and neighbouring fills overlap
  // instead of leaving a thin line. See-through paint must not overlap: there the two fades add up to one.
  edge(L) {
    if (L.strokes) return [0, 1];
    const s = Math.max(0.02, L.soft);
    return !L.erase && (L.style === 'shift' || (L.style !== 'none' && L.amount < 1))
      ? [0.5 - 0.5 * s, 0.5 + 0.5 * s]
      : [0.33 - 0.29 * s, 0.33];
  }
  // average brightness and extent of the painted area, over every texture it covers
  range(g, L) {
    const w = this.area(L.strokes ? null : L.parts),
      M = this.M,
      k = [L.axis],
      key = L.key && HEX(L.key);
    let s = 0,
      n = 0,
      lo = 1e9,
      hi = -1e9;
    for (let i = 0; i < M.verts; i++) {
      if (w[i] < 0.3) continue;
      const v = (M.P0[i * 3 + k[0]] - (k[0] ? M.mid[k[0]] : 0)) / M.size;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      if (g.lum[i] >= 0) {
        s += g.lum[i] * w[i];
        n += w[i];
      }
    }
    let ref = n ? s / n : 0.55;
    if (key) ref = key[0] * 0.299 + key[1] * 0.587 + key[2] * 0.114;
    return { ref: Math.max(0.06, ref), lo, hi };
  }
  // textures for the 3D view; mipmapped copies so the model does not shimmer
  preview(layers) {
    const gl = this.gl;
    for (const g of this.groups) {
      if (!g.b) continue;
      const u = this.uses(g, layers);
      if (!u.L.length && !g.can) {
        g.show = { b: g.b };
        continue;
      }
      if (!g.work) {
        g.work = this.work(g.w, g.h, g);
        g.work.live = true;
      }
      const r = this.compose(g, layers, g.work);
      for (const t of r.out) {
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      g.show = {
        b: r.out[0],
        m: r.out[1],
        e: g.glow === g.base && !u.glow ? r.out[0] : r.out[2],
        emis: g.glow || u.glow ? r.emis : 0,
        spec: u.spec ? 1 : g.adds[2],
      };
    }
  }
  // full-size pixels of one result: 0 color, 1 metal, 2 glow. full = {b,m,e} at their own sizes
  render(g, layers, full, which) {
    const keep = { b: g.b, m: g.m, e: g.e },
      s = [full.b, full.m, full.e][which] || full.b,
      cap = which ? Math.min(2048, s.w) : s.w,
      w = cap,
      h = Math.round((s.h * cap) / s.w),
      gl = this.gl,
      mk = (t) => t && this.rgba(t.w, t.h, t.px, t.w > w);
    const tmp = { b: mk(full.b), m: mk(full.m), e: mk(full.e) };
    Object.assign(g, tmp);
    let W = null;
    try {
      W = this.work(w, h, g);
      const r = this.compose(g, layers, W),
        px = new Uint8Array(w * h * 4);
      this.target([r.out[which]]);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const e = gl.getError();
      if (e) throw Error('The graphics card could not finish the texture (' + e + ').');
      return { w, h, px, emis: r.emis };
    } finally {
      this.done();
      this.freeWork(W);
      for (const t of Object.values(tmp)) if (t) gl.deleteTexture(t);
      Object.assign(g, keep);
    }
  }
}
