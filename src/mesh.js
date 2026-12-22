// maths on a parsed model: points, normals, weights and new geometry (used by studio.js and gltfio.js)
const fail = (m) => {
    const e = Error(m);
    e.user = true;
    throw e;
  },
  F32 = (b) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)),
  f32buf = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const half = (h) => {
  const s = h >> 15 ? -1 : 1,
    e = (h >> 10) & 31,
    m = h & 1023;
  return e ? s * (1 + m / 1024) * 2 ** (e - 15) : s * m * 2 ** -24;
};

function toHalf(v) {
  if (!v) return 0;
  const s = v < 0 ? 0x8000 : 0;
  v = Math.abs(v);
  if (v >= 65504) return s | 0x7bff;
  let e = Math.floor(Math.log2(v));
  if (e < -14) return s | Math.round(v / 2 ** -24);
  let m = Math.round((v / 2 ** e - 1) * 1024);
  if (m === 1024) {
    m = 0;
    e++;
  }
  return s | ((e + 15) << 10) | m;
}

const index = (l) => {
  const a = new Uint32Array(l.idx.n);
  for (let i = 0; i < a.length; i++)
    a[i] = l.idxSize === 2 ? l.idx.d.readUInt16LE(i * 2) : l.idx.d.readUInt32LE(i * 4);
  return a;
};

function sameFaces(F, l, ix) {
  let ok = 0,
    all = 0;
  F.forEach((f, k) => {
    const b = l.sections[k].base,
      S = new Set();
    for (let t = 0; t < f.length; t++) {
      const a = [ix[b + t * 3], ix[b + t * 3 + 1], ix[b + t * 3 + 2]].sort((p, q) => p - q);
      S.add(a.join());
    }
    for (const t of f) {
      all++;
      if (
        S.has(
          t
            .map((c) => c[0])
            .sort((p, q) => p - q)
            .join(),
        )
      )
        ok++;
    }
  });
  return ok === all;
}

function globalWeights(d) {
  const l = d.l,
    n = l.n,
    mi = l.maxInf,
    st = mi * (l.bone16 ? 3 : 2),
    i = new Uint16Array(n * mi),
    w = new Uint8Array(n * mi);
  if (l.varBones || l.w.n !== n * st)
    fail('This model uses a weight layout that is not supported yet.');
  for (const s of l.sections)
    for (let v = s.baseVert; v < s.baseVert + s.verts; v++)
      for (let k = 0; k < mi; k++) {
        const b = l.bone16 ? l.w.d.readUInt16LE(v * st + k * 2) : l.w.d[v * st + k],
          z = l.w.d[v * st + mi * (l.bone16 ? 2 : 1) + k];
        w[v * mi + k] = z;
        i[v * mi + k] = z ? (s.boneMap[b] ?? 0) : 0;
      }
  return { i, w };
}

function globalPose(B) {
  const G = [];
  for (const b of B) {
    const p = G[b.parent],
      L = { q: b.q, t: b.t, s: b.s };
    if (!p) {
      G.push(L);
      continue;
    }
    const r = rot(
      p.q,
      L.t.map((v, k) => v * p.s[k]),
    );
    G.push({ q: qmul(p.q, L.q), t: r.map((v, k) => v + p.t[k]), s: L.s.map((v, k) => v * p.s[k]) });
  }
  return G;
}

const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm = (a) => {
    const l = Math.hypot(...a);
    return l > 1e-12 ? a.map((v) => v / l) : [0, 0, 1];
  };
const rot = (q, v) => {
  const u = [q[0], q[1], q[2]],
    t = cross(u, v).map((x) => 2 * x),
    c = cross(u, t);
  return v.map((x, k) => x + q[3] * t[k] + c[k]);
};

const key = (P, i) =>
  P[i * 3].toFixed(3) + ',' + P[i * 3 + 1].toFixed(3) + ',' + P[i * 3 + 2].toFixed(3);
// smooth normals shared by every vertex at the same place (weld taken from W, so it stays the same before and after a move)
function smooth(P, ix, W) {
  const N = new Float64Array(P.length);
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]],
      g = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
      A = g(a),
      n = cross(
        g(b).map((v, k) => v - A[k]),
        g(c).map((v, k) => v - A[k]),
      );
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) N[W[i] * 3 + k] += n[k];
  }
  return (i) => norm([N[W[i] * 3], N[W[i] * 3 + 1], N[W[i] * 3 + 2]]);
}

function weld(P) {
  const m = new Map(),
    W = new Uint32Array(P.length / 3);
  for (let i = 0; i < W.length; i++) {
    const k = key(P, i);
    if (!m.has(k)) m.set(k, i);
    W[i] = m.get(k);
  }
  return W;
}

const s8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
// move points: turn each stored normal and tangent by the same rotation as the surface around it, so hard edges survive
function movePoints(l, P) {
  if (l.hiTan) fail('High-precision normals are not supported yet.');
  const O = F32(l.pos.d),
    ix = index(l),
    W = weld(O),
    a = smooth(O, ix, W),
    b = smooth(P, ix, W),
    T = Buffer.from(l.tan.d);
  const moved = new Uint8Array(l.n);
  for (let i = 0; i < l.n; i++)
    if (
      Math.abs(O[i * 3] - P[i * 3]) +
        Math.abs(O[i * 3 + 1] - P[i * 3 + 1]) +
        Math.abs(O[i * 3 + 2] - P[i * 3 + 2]) >
      1e-5
    )
      moved[W[i]] = 1;
  const near = new Uint8Array(l.n);
  for (let t = 0; t < ix.length; t += 3)
    if ([0, 1, 2].some((k) => moved[W[ix[t + k]]]))
      for (let k = 0; k < 3; k++) near[W[ix[t + k]]] = 1;
  for (let i = 0; i < l.n; i++) {
    if (!near[W[i]]) continue;
    const u = a(i),
      v = b(i),
      c = dot(u, v);
    if (c > 0.99999) continue;
    const q0 = c < -0.9999 ? [1, 0, 0, 0] : [...cross(u, v), 1 + c],
      L = Math.hypot(...q0),
      q = q0.map((z) => z / L);
    for (const o of [0, 4]) {
      const r = norm(
        rot(
          q,
          [0, 1, 2].map((k) => T.readInt8(i * 8 + o + k) / 127),
        ),
      );
      for (let k = 0; k < 3; k++) T.writeInt8(s8(r[k]), i * 8 + o + k);
    }
  }
  l.tan = { ...l.tan, d: T };
  l.pos = { ...l.pos, d: f32buf(P) };
}

// duplicated-vertex table: for each vertex the other vertices of the section at the same position
function dupTable(P, base, n) {
  const g = new Map();
  for (let i = 0; i < n; i++) {
    const k = [0, 1, 2].map((c) => P[(base + i) * 3 + c]).join();
    (g.get(k) || g.set(k, []).get(k)).push(i);
  }
  const data = [],
    idx = Buffer.alloc(n * 8);
  for (let i = 0; i < n; i++) {
    const q = g.get([0, 1, 2].map((c) => P[(base + i) * 3 + c]).join());
    if (q.length > 1) {
      idx.writeUInt32LE(q.length - 1, i * 8);
      idx.writeUInt32LE(data.length, i * 8 + 4);
      for (const j of q) if (j !== i) data.push(j);
    }
  }
  if (!data.length) data.push(0);
  const D = Buffer.alloc(data.length * 4);
  data.forEach((v, i) => D.writeUInt32LE(v, i * 4));
  return { dup: D, dupIdx: idx };
}

// finds the original point closest to a place, in one section or in the whole model
function nearest(l, O, s) {
  const a0 = s ? s.baseVert : 0,
    a1 = s ? s.baseVert + s.verts : l.n;
  let ext = 0;
  for (let i = 0; i < O.length; i++) ext = Math.max(ext, Math.abs(O[i]));
  const cell = Math.max(ext / 20, 1e-3),
    grid = new Map(),
    gk = (a, b, c) => a + ',' + b + ',' + c;
  for (let i = a0; i < a1; i++) {
    const q = gk(...[0, 1, 2].map((c) => Math.floor(O[i * 3 + c] / cell)));
    (grid.get(q) || grid.set(q, []).get(q)).push(i);
  }
  return (p) => {
    const c = p.map((v) => Math.floor(v / cell));
    let bd = Infinity,
      bi = -1;
    for (let r = 0; r < 60; r++) {
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let e = -r; e <= r; e++) {
            if (Math.max(Math.abs(a), Math.abs(b), Math.abs(e)) !== r) continue;
            const g = grid.get(gk(c[0] + a, c[1] + b, c[2] + e));
            if (g)
              for (const i of g) {
                const q =
                  (O[i * 3] - p[0]) ** 2 + (O[i * 3 + 1] - p[1]) ** 2 + (O[i * 3 + 2] - p[2]) ** 2;
                if (q < bd) {
                  bd = q;
                  bi = i;
                }
              }
          }
      if (bi >= 0 && bd <= (r * cell) ** 2) break;
    }
    if (bi < 0) {
      for (let i = a0; i < a1; i++) {
        const q = (O[i * 3] - p[0]) ** 2 + (O[i * 3 + 1] - p[1]) ** 2 + (O[i * 3 + 2] - p[2]) ** 2;
        if (q < bd) {
          bd = q;
          bi = i;
        }
      }
    }
    return bi;
  };
}

// shares as whole numbers that add up to 255, strongest first
function bytes(w, mi) {
  const s = new Map();
  for (const [b, v] of w) if (v > 0) s.set(b, (s.get(b) || 0) + v);
  const L = [...s].sort((a, b) => b[1] - a[1]).slice(0, mi),
    t = L.reduce((a, e) => a + e[1], 0) || 1,
    o = L.map(([b, v]) => [b, Math.round((v / t) * 255)]);
  if (o.length) o[0][1] += 255 - o.reduce((a, e) => a + e[1], 0);
  return o;
}

// the lists of bones a model needs, with everything they hang on
function addBones(d, l, more) {
  for (const L of [l.req, l.active])
    for (let b of more)
      for (; b >= 0; b = d.m.bones[b].parent)
        if (!L.includes(b)) {
          L.push(b);
          L.sort((x, y) => x - y);
        }
}

const uvOf = (l) => {
  const uv = new Float32Array(l.n * 2);
  for (let i = 0; i < uv.length; i++)
    uv[i] = l.fullUV
      ? l.uv.d.readFloatLE((i >> 1) * 8 * l.uvs + (i & 1) * 4)
      : half(l.uv.d.readUInt16LE((i >> 1) * 4 * l.uvs + (i & 1) * 2));
  return uv;
};

function flatNormals(q) {
  const N = new Float64Array(q.pos.length),
    g = (i) => [...q.pos.subarray(i * 3, i * 3 + 3)];
  for (let t = 0; t < q.idx.length; t += 3) {
    const T = [q.idx[t], q.idx[t + 1], q.idx[t + 2]],
      [a, b, c] = T,
      n = cross(sub(g(c), g(a)), sub(g(b), g(a)));
    for (const i of T) for (let k = 0; k < 3; k++) N[i * 3 + k] += n[k];
  }
  for (let i = 0; i < N.length; i += 3) {
    const n = norm([N[i], N[i + 1], N[i + 2]]);
    for (let k = 0; k < 3; k++) N[i + k] = n[k];
  }
  return N;
}

// per point: tangent x y z, side, normal x y z, as signed bytes
function tangents(P, N, U, I) {
  const n = P.length / 3,
    tx = new Float64Array(n * 3),
    bx = new Float64Array(n * 3),
    g = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  for (let t = 0; t < I.length; t += 3) {
    const T = [I[t], I[t + 1], I[t + 2]],
      [a, b, c] = T,
      e1 = sub(g(b), g(a)),
      e2 = sub(g(c), g(a)),
      u1 = U[b * 2] - U[a * 2],
      v1 = U[b * 2 + 1] - U[a * 2 + 1],
      u2 = U[c * 2] - U[a * 2],
      v2 = U[c * 2 + 1] - U[a * 2 + 1],
      r = u1 * v2 - u2 * v1;
    if (Math.abs(r) < 1e-14) continue;
    for (const i of T)
      for (let k = 0; k < 3; k++) {
        tx[i * 3 + k] += (e1[k] * v2 - e2[k] * v1) / r;
        bx[i * 3 + k] += (e2[k] * u1 - e1[k] * u2) / r;
      }
  }
  return Array.from({ length: n }, (_, i) => {
    const w = norm([N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]);
    let t = [tx[i * 3], tx[i * 3 + 1], tx[i * 3 + 2]];
    const c = dot(t, w);
    t = sub(
      t,
      w.map((z) => z * c),
    );
    if (Math.hypot(...t) < 1e-9) t = cross(w, Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
    t = norm(t);
    return [
      ...t.map(s8),
      dot(cross(w, t), [bx[i * 3], bx[i * 3 + 1], bx[i * 3 + 2]]) < 0 ? -127 : 127,
      ...w.map(s8),
    ];
  });
}

// new topology: weights, extra UVs and colours come from the nearest original vertex of the same section
function rebuild(d, M) {
  const l = d.l,
    mi = l.maxInf;
  if (l.bone16 || l.hiTan) fail('This model uses a layout that cannot take new vertices yet.');
  const O = F32(l.pos.d),
    GW = globalWeights(d),
    us = l.fullUV ? 8 : 4,
    V = [],
    I = [],
    secs = [];
  const size0 = sizeOf(l);
  l.sections.forEach((s, k) => {
    const near = nearest(l, O, s);
    const seen = new Map(),
      baseVert = V.length,
      base = I.length;
    let F = M.F[k];
    if (!F.length) {
      const a = O.slice(s.baseVert * 3, s.baseVert * 3 + 3);
      V.push({ p: [...a], n: [0, 0, 1], t: [0, 0], o: s.baseVert });
      I.push(baseVert, baseVert, baseVert);
    }
    for (const t of F) {
      const g = norm(cross(sub(M.v[t[2][0]], M.v[t[0][0]]), sub(M.v[t[1][0]], M.v[t[0][0]])));
      for (const c of t) {
        const q = c.join();
        let i = seen.get(q);
        if (i === undefined) {
          i = V.length;
          seen.set(q, i);
          V.push({
            p: M.v[c[0]],
            n: c[2] >= 0 ? norm(M.vn[c[2]]) : g,
            t: c[1] >= 0 ? M.vt[c[1]] : [0, 0],
            o: near(M.v[c[0]]),
            w: M.vw && M.vw[c[0]] ? bytes(M.vw[c[0]], mi) : null,
          });
        }
        I.push(i);
      }
    }
    secs.push({ baseVert, base, verts: V.length - baseVert, tris: (I.length - base) / 3 });
  });
  const n = V.length;
  if (n > 65535) fail(`The model has ${n} vertices after splitting at seams; the limit is 65,535.`);
  const P = new Float32Array(n * 3),
    T = Buffer.alloc(n * 8),
    U = Buffer.alloc(n * l.uvs * us),
    w = Buffer.alloc(n * mi * 2),
    C = l.col ? Buffer.alloc(n * 4) : null;
  V.forEach((v, i) => P.set(v.p, i * 3));
  const tx = new Float64Array(n * 3),
    bx = new Float64Array(n * 3);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [V[I[t]], V[I[t + 1]], V[I[t + 2]]],
      e1 = sub(b.p, a.p),
      e2 = sub(c.p, a.p),
      u1 = b.t[0] - a.t[0],
      v1 = b.t[1] - a.t[1],
      u2 = c.t[0] - a.t[0],
      v2 = c.t[1] - a.t[1],
      r = u1 * v2 - u2 * v1;
    if (Math.abs(r) < 1e-14) continue;
    for (let k = 0; k < 3; k++)
      for (let j = 0; j < 3; j++) {
        tx[I[t + j] * 3 + k] += (e1[k] * v2 - e2[k] * v1) / r;
        bx[I[t + j] * 3 + k] += (e2[k] * u1 - e1[k] * u2) / r;
      }
  }
  secs.forEach((q, k) => {
    const s = l.sections[k],
      map = [],
      mp = new Map();
    for (let i = q.baseVert; i < q.baseVert + q.verts; i++) {
      const o = V[i].o,
        X = V[i].w;
      for (let j = 0; j < mi; j++) {
        const z = X ? (X[j] || [0, 0])[1] : GW.w[o * mi + j];
        w[i * mi * 2 + mi + j] = z;
        if (!z) continue;
        const b = X ? X[j][0] : GW.i[o * mi + j];
        if (!mp.has(b)) {
          mp.set(b, map.length);
          map.push(b);
        }
        w[i * mi * 2 + j] = mp.get(b);
      }
    }
    const D = dupTable(P, q.baseVert, q.verts);
    if (map.length > 255) fail('One part of the model follows too many bones.');
    Object.assign(s, q, D, { boneMap: map });
    addBones(d, l, map);
  });
  V.forEach((v, i) => {
    const N = v.n;
    let t = [tx[i * 3], tx[i * 3 + 1], tx[i * 3 + 2]];
    const c = dot(t, N);
    t = sub(
      t,
      N.map((z) => z * c),
    );
    if (Math.hypot(...t) < 1e-9) t = cross(N, Math.abs(N[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
    t = norm(t);
    const sg = dot(cross(N, t), [bx[i * 3], bx[i * 3 + 1], bx[i * 3 + 2]]) < 0 ? -127 : 127;
    for (let k = 0; k < 3; k++) {
      T.writeInt8(s8(t[k]), i * 8 + k);
      T.writeInt8(s8(N[k]), i * 8 + 4 + k);
    }
    T.writeInt8(l.tan.d.readInt8(3), i * 8 + 3);
    T.writeInt8(sg, i * 8 + 7);
    l.uv.d.copy(U, i * l.uvs * us, v.o * l.uvs * us, (v.o + 1) * l.uvs * us);
    for (let k = 0; k < 2; k++)
      if (l.fullUV) U.writeFloatLE(v.t[k], i * l.uvs * us + k * 4);
      else U.writeUInt16LE(toHalf(v.t[k]), i * l.uvs * us + k * 2);
    if (C) l.col.d.copy(C, i * 4, v.o * 4, v.o * 4 + 4);
  });
  const ib = Buffer.alloc(I.length * l.idxSize);
  I.forEach((v, i) => (l.idxSize === 2 ? ib.writeUInt16LE(v, i * 2) : ib.writeUInt32LE(v, i * 4)));
  l.idx = { s: l.idxSize, n: I.length, d: ib };
  l.n = n;
  l.pos = { s: 12, n, d: f32buf(P) };
  l.tan = { s: 8, n, d: T };
  l.uv = { s: us, n: n * l.uvs, d: U };
  l.w = { s: 1, n: w.length, d: w };
  l.numBones = n * mi;
  if (C) {
    l.col = { s: 4, n, d: C };
    l.cN = n;
  }
  l.bufSize += sizeOf(l) - size0;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  sizeOf = (l) =>
    l.idx.d.length +
    l.pos.d.length +
    l.tan.d.length +
    l.uv.d.length +
    l.w.d.length +
    (l.col ? l.col.d.length : 0);
module.exports = {
  F32,
  f32buf,
  half,
  toHalf,
  index,
  sameFaces,
  globalWeights,
  globalPose,
  movePoints,
  rebuild,
  dupTable,
  sizeOf,
  nearest,
  bytes,
  addBones,
  uvOf,
  flatNormals,
  tangents,
};
