// glTF 2.0 in and out: .glb files, and .gltf files with their .bin and pictures next to them.
// glTF is y-up, right-handed and in metres; the game is z-up, left-handed and in centimetres.
const fail = (m) => {
  const e = Error(m);
  e.user = true;
  throw e;
};
const COMP = {
    5120: ['readInt8', 1, 127],
    5121: ['readUInt8', 1, 255],
    5122: ['readInt16LE', 2, 32767],
    5123: ['readUInt16LE', 2, 65535],
    5125: ['readUInt32LE', 4, 1],
    5126: ['readFloatLE', 4, 1],
  },
  SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

// ---------- 4x4 matrices, column by column ----------
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a, b) => {
  const o = Array(16).fill(0);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      for (let k = 0; k < 4; k++) o[i * 4 + j] += a[k * 4 + j] * b[i * 4 + k];
  return o;
};

const trs = (t = [0, 0, 0], [x, y, z, w] = [0, 0, 0, 1], s = [1, 1, 1]) => [
  (1 - 2 * (y * y + z * z)) * s[0],
  2 * (x * y + z * w) * s[0],
  2 * (x * z - y * w) * s[0],
  0,
  2 * (x * y - z * w) * s[1],
  (1 - 2 * (x * x + z * z)) * s[1],
  2 * (y * z + x * w) * s[1],
  0,
  2 * (x * z + y * w) * s[2],
  2 * (y * z - x * w) * s[2],
  (1 - 2 * (x * x + y * y)) * s[2],
  0,
  ...t,
  1,
];
const det3 = (m) =>
  m[0] * (m[5] * m[10] - m[6] * m[9]) -
  m[4] * (m[1] * m[10] - m[2] * m[9]) +
  m[8] * (m[1] * m[6] - m[2] * m[5]);
// the matrix that turns normals: rows of the inverse of the 3x3 part
const cof = (m) => [
  m[5] * m[10] - m[6] * m[9],
  m[6] * m[8] - m[4] * m[10],
  m[4] * m[9] - m[5] * m[8],
  m[2] * m[9] - m[1] * m[10],
  m[0] * m[10] - m[2] * m[8],
  m[1] * m[8] - m[0] * m[9],
  m[1] * m[6] - m[2] * m[5],
  m[2] * m[4] - m[0] * m[6],
  m[0] * m[5] - m[1] * m[4],
];
const inv = (m) => {
  const d = det3(m) || 1e-30,
    c = cof(m).map((v) => v / d),
    r = [c[0], c[3], c[6], 0, c[1], c[4], c[7], 0, c[2], c[5], c[8], 0];
  const t = [m[12], m[13], m[14]];
  return [
    ...r,
    -(r[0] * t[0] + r[4] * t[1] + r[8] * t[2]),
    -(r[1] * t[0] + r[5] * t[1] + r[9] * t[2]),
    -(r[2] * t[0] + r[6] * t[1] + r[10] * t[2]),
    1,
  ];
};

const nrm = (v) => {
  const l = Math.hypot(...v);
  return l > 1e-12 ? v.map((x) => x / l) : [0, 1, 0];
};

// ---------- writing ----------
// m: {name, bones:[{name,parent,t,q,s}] in game space, prims:[{pos,nrm,uv,joints,weights,inf,idx,mat}], mats:[{name,base,normal,mr,glow,emis,rough,metal,blend}], images:[{name,png}]}
function write(m) {
  const parts = [],
    views = [],
    acc = [];
  let len = 0;
  const view = (b, target) => {
      const pad = (4 - (len % 4)) % 4;
      if (pad) {
        parts.push(Buffer.alloc(pad));
        len += pad;
      }
      views.push({
        buffer: 0,
        byteOffset: len,
        byteLength: b.length,
        ...(target ? { target } : {}),
      });
      parts.push(b);
      len += b.length;
      return views.length - 1;
    },
    buf = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength),
    put = (a, type, componentType, target, more = {}) => {
      acc.push({
        bufferView: view(buf(a), target),
        componentType,
        count: a.length / SIZE[type],
        type,
        ...more,
      });
      return acc.length - 1;
    };
  const nb = m.bones.length,
    nodes = m.bones.map((b, i) => {
      const [x, y, z, w] = b.q,
        l = Math.hypot(x, y, z, w) || 1,
        k = m.bones.flatMap((c, j) => (c.parent === i ? [j] : []));
      return {
        name: b.name,
        translation: [b.t[0] / 100, b.t[2] / 100, b.t[1] / 100],
        rotation: [-x / l, -z / l, -y / l, w / l],
        scale: [b.s[0], b.s[2], b.s[1]],
        ...(k.length ? { children: k } : {}),
      };
    });
  const G = [];
  nodes.forEach((n, i) => {
    const L = trs(n.translation, n.rotation, n.scale),
      p = m.bones[i].parent;
    G.push(p >= 0 ? mul(G[p], L) : L);
  });
  const ibm = put(Float32Array.from(G.flatMap(inv)), 'MAT4', 5126);
  const primitives = m.prims.map((p) => {
    const n = p.pos.length / 3,
      P = new Float32Array(n * 3),
      N = new Float32Array(n * 3),
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) {
      const v = [p.pos[i * 3] / 100, p.pos[i * 3 + 2] / 100, p.pos[i * 3 + 1] / 100],
        u = nrm([p.nrm[i * 3], p.nrm[i * 3 + 2], p.nrm[i * 3 + 1]]);
      for (let k = 0; k < 3; k++) {
        P[i * 3 + k] = v[k];
        N[i * 3 + k] = u[k];
        lo[k] = Math.min(lo[k], P[i * 3 + k]);
        hi[k] = Math.max(hi[k], P[i * 3 + k]);
      }
    }
    const attributes = {
      POSITION: put(P, 'VEC3', 5126, 34962, { min: lo, max: hi }),
      NORMAL: put(N, 'VEC3', 5126, 34962),
      TEXCOORD_0: put(Float32Array.from(p.uv), 'VEC2', 5126, 34962),
    };
    for (let s = 0; s * 4 < p.inf; s++) {
      const J = new Uint16Array(n * 4),
        W = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        let t = 0;
        for (let k = 0; k < p.inf; k++) t += p.weights[i * p.inf + k];
        for (let k = 0; k < 4 && s * 4 + k < p.inf; k++) {
          const q = i * p.inf + s * 4 + k,
            w = p.weights[q] / (t || 1);
          W[i * 4 + k] = w;
          J[i * 4 + k] = w ? p.joints[q] : 0;
        }
      }
      attributes['JOINTS_' + s] = put(J, 'VEC4', 5123, 34962);
      attributes['WEIGHTS_' + s] = put(W, 'VEC4', 5126, 34962);
    }
    return {
      attributes,
      indices: put(Uint32Array.from(p.idx), 'SCALAR', 5125, 34963),
      material: p.mat,
      mode: 4,
    };
  });
  const images = m.images.map((i) => ({
      name: i.name,
      mimeType: 'image/png',
      bufferView: view(i.png),
    })),
    tx = (i) => (i >= 0 ? { index: i } : null),
    uses = new Set();
  const materials = m.mats.map((k, slot) => {
    const o = {
      name: k.name,
      extras: { slot },
      pbrMetallicRoughness: {
        metallicFactor: k.mr >= 0 ? 1 : k.metal || 0,
        roughnessFactor: k.mr >= 0 ? 1 : (k.rough ?? 0.6),
      },
    };
    if (k.base >= 0) o.pbrMetallicRoughness.baseColorTexture = tx(k.base);
    if (k.mr >= 0) {
      o.pbrMetallicRoughness.metallicRoughnessTexture = tx(k.mr);
      o.occlusionTexture = tx(k.mr);
    }
    if (k.normal >= 0) o.normalTexture = tx(k.normal);
    if (k.glow >= 0) {
      o.emissiveTexture = tx(k.glow);
      o.emissiveFactor = [1, 1, 1];
      if (k.emis > 1) {
        o.extensions = { KHR_materials_emissive_strength: { emissiveStrength: k.emis } };
        uses.add('KHR_materials_emissive_strength');
      }
    }
    if (k.blend) o.alphaMode = 'BLEND';
    return o;
  });
  nodes.push({ name: m.name, mesh: 0, skin: 0 });
  const json = {
    asset: { version: '2.0', generator: 'Palworld Skin Maker' },
    ...(uses.size ? { extensionsUsed: [...uses] } : {}),
    scene: 0,
    scenes: [
      { name: m.name, nodes: [nb, ...m.bones.flatMap((b, i) => (b.parent < 0 ? [i] : []))] },
    ],
    nodes,
    meshes: [{ name: m.name, primitives }],
    skins: [{ name: m.name, joints: m.bones.map((_, i) => i), inverseBindMatrices: ibm }],
    materials,
    ...(images.length
      ? {
          textures: images.map((_, i) => ({ source: i, sampler: 0 })),
          samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
          images,
        }
      : {}),
    accessors: acc,
    bufferViews: views,
    buffers: [{ byteLength: 0 }],
  };
  if (len % 4) {
    const p = Buffer.alloc(4 - (len % 4));
    parts.push(p);
    len += p.length;
  }
  json.buffers[0].byteLength = len;
  let j = Buffer.from(JSON.stringify(json));
  if (j.length % 4) j = Buffer.concat([j, Buffer.alloc(4 - (j.length % 4), 32)]);
  const h = Buffer.alloc(20);
  h.write('glTF');
  h.writeUInt32LE(2, 4);
  h.writeUInt32LE(28 + j.length + len, 8);
  h.writeUInt32LE(j.length, 12);
  h.write('JSON', 16);
  const h2 = Buffer.alloc(8);
  h2.writeUInt32LE(len);
  h2.write('BIN\0', 4, 'latin1');
  return Buffer.concat([h, j, h2, ...parts]);
}

// ---------- reading ----------
// near(uri): a file next to the .gltf, or null. Returns {prims, materials, images}: every triangle of the scene in game space and centimetres (taking the file to be in metres).
function read(file, near) {
  let J,
    bin = null;
  if (file.length > 20 && file.toString('latin1', 0, 4) === 'glTF') {
    if (file.readUInt32LE(4) !== 2)
      fail('That is an old kind of glTF file. Export it again as glTF 2.0.');
    let o = 12;
    while (o + 8 <= file.length) {
      const l = file.readUInt32LE(o),
        t = file.readUInt32LE(o + 4),
        d = file.subarray(o + 8, o + 8 + l);
      if (t === 0x4e4f534a) J = d.toString('utf8');
      else if (t === 0x4e4942 && !bin) bin = d;
      o += 8 + l;
    }
  } else J = file.toString('utf8');
  try {
    J = JSON.parse(J.replace(/^\uFEFF/, ''));
  } catch {
    fail('That is not a glTF file.');
  }
  if (!J.asset || !Array.isArray(J.nodes) || !Array.isArray(J.meshes))
    fail('That glTF file has no model in it.');
  for (const e of J.extensionsRequired || [])
    if (!/^KHR_(texture_transform|materials_|mesh_quantization|lights_punctual)/.test(e))
      fail(
        /draco|meshopt/i.test(e)
          ? 'That glTF file is compressed. Export it again with "Compression" turned off.'
          : 'That glTF file needs a feature that is not supported (' + e + ').',
      );
  const uri = (u, what) => {
    if (/^data:/.test(u))
      return Buffer.from(
        u.slice(u.indexOf(',') + 1),
        /;base64,/.test(u.slice(0, 80)) ? 'base64' : 'utf8',
      );
    const b = near && near(decodeURIComponent(u));
    if (!b)
      fail(
        `The file "${decodeURIComponent(u)}" that belongs to this glTF is missing${what || ''}. Exporting as .glb puts everything in one file.`,
      );
    return b;
  };
  const bufs = (J.buffers || []).map((b, i) =>
    b.uri ? uri(b.uri) : i === 0 && bin ? bin : fail('That glTF file is not complete.'),
  );
  const bv = (i) => {
    const v = (J.bufferViews || [])[i];
    if (!v) fail('That glTF file is damaged.');
    const b = bufs[v.buffer],
      o = v.byteOffset || 0;
    if (!b || o + v.byteLength > b.length) fail('That glTF file is damaged.');
    return { d: b.subarray(o, o + v.byteLength), stride: v.byteStride || 0 };
  };
  const get = (i, want) => {
    const a = (J.accessors || [])[i],
      C = a && COMP[a.componentType],
      n = a && SIZE[a.type];
    if (!C || !n || (want && !want.includes(a.type))) fail('That glTF file is damaged.');
    if (a.count > 4e6) fail('That model is far too detailed.');
    const out = new Float64Array(a.count * n);
    const fill = (view, off, count, to) => {
      const { d, stride } = bv(view),
        st = stride || n * C[1],
        k = a.normalized && C[2] > 1 ? 1 / C[2] : 1;
      if (off + (count - 1) * st + n * C[1] > d.length) fail('That glTF file is damaged.');
      for (let q = 0; q < count; q++)
        for (let c = 0; c < n; c++) out[to(q) * n + c] = d[C[0]](off + q * st + c * C[1]) * k;
    };
    if (a.bufferView !== undefined && a.count)
      fill(a.bufferView, a.byteOffset || 0, a.count, (q) => q);
    if (a.sparse) {
      const s = a.sparse,
        D = COMP[s.indices.componentType],
        v = bv(s.indices.bufferView).d,
        at = [...Array(s.count)].map((_, q) => v[D[0]]((s.indices.byteOffset || 0) + q * D[1]));
      fill(s.values.bufferView, s.values.byteOffset || 0, s.count, (q) => at[q]);
    }
    return out;
  };
  const N = J.nodes,
    up = N.map(() => -1);
  N.forEach((n, i) => (n.children || []).forEach((c) => (up[c] = i)));
  const G = [],
    glob = (i, d = 0) => {
      if (G[i]) return G[i];
      if (d > 500) fail('That glTF file is damaged.');
      const n = N[i],
        L = n.matrix || trs(n.translation, n.rotation, n.scale);
      return (G[i] = up[i] >= 0 ? mul(glob(up[i], d + 1), L) : L);
    };
  const live = new Set(),
    walk = (i) => {
      if (live.has(i) || !N[i]) return;
      live.add(i);
      (N[i].children || []).forEach(walk);
    };
  const sc = (J.scenes || [])[J.scene ?? 0];
  (sc ? sc.nodes || [] : N.map((_, i) => i).filter((i) => up[i] < 0)).forEach(walk);
  const joints = new Set((J.skins || []).flatMap((s) => s.joints || []));
  const prims = [];
  for (const i of live) {
    const nd = N[i];
    if (nd.mesh === undefined) continue;
    const sk = nd.skin !== undefined ? (J.skins || [])[nd.skin] : null,
      W = glob(i);
    let hold = null;
    for (let q = up[i]; q >= 0 && !hold; q = up[q]) if (joints.has(q)) hold = N[q].name || null;
    const pal = sk && sk.joints.map((j, k) => k),
      ib =
        sk && sk.inverseBindMatrices !== undefined ? get(sk.inverseBindMatrices, ['MAT4']) : null,
      JM =
        sk &&
        pal.map((k) =>
          ib ? mul(glob(sk.joints[k]), [...ib.subarray(k * 16, k * 16 + 16)]) : glob(sk.joints[k]),
        );
    for (const p of J.meshes[nd.mesh]?.primitives || []) {
      const A = p.attributes || {},
        mode = p.mode ?? 4;
      if (mode < 4 || A.POSITION === undefined) continue;
      const mat = (J.materials || [])[p.material] || null,
        set = mat?.pbrMetallicRoughness?.baseColorTexture?.texCoord || 0,
        pos = get(A.POSITION, ['VEC3']),
        n = pos.length / 3,
        nr = A.NORMAL !== undefined ? get(A.NORMAL, ['VEC3']) : null,
        uv =
          A['TEXCOORD_' + set] !== undefined
            ? get(A['TEXCOORD_' + set], ['VEC2'])
            : A.TEXCOORD_0 !== undefined
              ? get(A.TEXCOORD_0, ['VEC2'])
              : null;
      const T = mat?.pbrMetallicRoughness?.baseColorTexture?.extensions?.KHR_texture_transform;
      if (uv && T) {
        const [ox, oy] = T.offset || [0, 0],
          [sx, sy] = T.scale || [1, 1],
          c = Math.cos(T.rotation || 0),
          s = Math.sin(T.rotation || 0);
        for (let k = 0; k < n; k++) {
          const u = uv[k * 2] * sx,
            v = uv[k * 2 + 1] * sy;
          uv[k * 2] = c * u + s * v + ox;
          uv[k * 2 + 1] = -s * u + c * v + oy;
        }
      }
      const JW = [];
      if (sk)
        for (let s = 0; A['JOINTS_' + s] !== undefined && A['WEIGHTS_' + s] !== undefined; s++)
          JW.push([get(A['JOINTS_' + s], ['VEC4']), get(A['WEIGHTS_' + s], ['VEC4'])]);
      const P = new Float64Array(n * 3),
        Q = nr ? new Float64Array(n * 3) : null,
        wt = JW.length ? [] : null;
      for (let v = 0; v < n; v++) {
        let M = W;
        if (wt) {
          const l = [];
          let t = 0;
          for (const [j, w] of JW)
            for (let k = 0; k < 4; k++)
              if (w[v * 4 + k] > 0) {
                l.push([j[v * 4 + k], w[v * 4 + k]]);
                t += w[v * 4 + k];
              }
          if (t > 0) {
            M = Array(16).fill(0);
            for (const [j, w] of l) {
              if (!JM[j]) fail('That glTF file is damaged.');
              for (let k = 0; k < 16; k++) M[k] += (JM[j][k] * w) / t;
            }
            wt.push(l.map(([j, w]) => [N[sk.joints[j]].name || '', w / t]));
          } else {
            wt.push([]);
            M = JM[0] || W;
          }
        }
        const x = pos[v * 3],
          y = pos[v * 3 + 1],
          z = pos[v * 3 + 2],
          o = [0, 1, 2].map((k) => M[k] * x + M[4 + k] * y + M[8 + k] * z + M[12 + k]);
        P[v * 3] = o[0] * 100;
        P[v * 3 + 1] = o[2] * 100;
        P[v * 3 + 2] = o[1] * 100;
        if (Q) {
          const c = cof(M),
            s = det3(M) < 0 ? -1 : 1,
            a = nr[v * 3],
            b = nr[v * 3 + 1],
            d = nr[v * 3 + 2],
            u = nrm(
              [
                c[0] * a + c[3] * b + c[6] * d,
                c[1] * a + c[4] * b + c[7] * d,
                c[2] * a + c[5] * b + c[8] * d,
              ].map((q) => q * s),
            );
          Q[v * 3] = u[0];
          Q[v * 3 + 1] = u[2];
          Q[v * 3 + 2] = u[1];
        }
      }
      const raw =
          p.indices !== undefined
            ? get(p.indices, ['SCALAR'])
            : Float64Array.from({ length: n }, (_, k) => k),
        ix = [];
      for (const k of raw) if (k >= n) fail('That glTF file is damaged.');
      if (mode === 4)
        for (let k = 0; k + 2 < raw.length; k += 3) ix.push(raw[k], raw[k + 1], raw[k + 2]);
      else
        for (let k = 2; k < raw.length; k++)
          mode === 5
            ? ix.push(raw[k - 2], raw[k - 1 + (k % 2)], raw[k - (k % 2)])
            : ix.push(raw[0], raw[k - 1], raw[k]);
      if (!wt && det3(W) < 0)
        for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
      if (ix.length)
        prims.push({
          node: nd.name || '',
          mat: p.material ?? -1,
          pos: P,
          nrm: Q,
          uv,
          wt,
          hold,
          idx: ix,
        });
    }
  }
  if (!prims.length) fail('That glTF file has no model in it.');
  const img = (i) => {
      const t = (J.textures || [])[i],
        s = t && (t.source ?? t.extensions?.EXT_texture_webp?.source);
      return s === undefined || !(J.images || [])[s] ? -1 : s;
    },
    ref = (t) => (t ? img(t.index) : -1);
  const materials = (J.materials || []).map((m, i) => {
    const p = m.pbrMetallicRoughness || {},
      sg = m.extensions?.KHR_materials_pbrSpecularGlossiness;
    return {
      name: m.name || 'Material' + (i + 1),
      base: ref(p.baseColorTexture || sg?.diffuseTexture),
      color: p.baseColorFactor || sg?.diffuseFactor || [1, 1, 1, 1],
      mr: ref(p.metallicRoughnessTexture),
      metal: p.metallicFactor ?? (sg ? 0 : 1),
      rough: p.roughnessFactor ?? (sg ? 1 - (sg.glossinessFactor ?? 1) : 1),
      ao: ref(m.occlusionTexture),
      aoK: m.occlusionTexture?.strength ?? 1,
      normal: ref(m.normalTexture),
      normalK: m.normalTexture?.scale ?? 1,
      glow: ref(m.emissiveTexture),
      glowCol: m.emissiveFactor || [0, 0, 0],
      glowK: m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1,
    };
  });
  return {
    prims,
    materials,
    image: (i) => {
      const m = J.images[i];
      return m.uri ? uri(m.uri, ' (a picture)') : bv(m.bufferView).d;
    },
    imageName: (i) => J.images[i].name || J.images[i].uri || 'picture ' + (i + 1),
  };
}

module.exports = { read, write };
