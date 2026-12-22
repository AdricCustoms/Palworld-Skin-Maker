// glTF export and import for the Model Studio: the model with its skeleton, the materials in their slots and the textures.
// Materials that the Pal does not have (a hat, a sword) become new material slots, each with its own material and textures.
const crypto = require('crypto'),
  G = require('./gltf.js'),
  X = require('./texfmt.js'),
  S = require('./skins.js'),
  { Header, renameAll, editMat } = require('./pkgedit.js'),
  M_ = require('./mesh.js');
const fail = (m) => {
    const e = Error(m);
    e.user = true;
    throw e;
  },
  last = (p) => p.split('/').pop(),
  sha = (b) => crypto.createHash('sha1').update(b).digest('hex'),
  SK = 'Pal/Content/Pal/Model/Character/Monster/SharkKid/',
  TEMPLATE = SK + 'MI_SharkKid_Body',
  PROP = 'Prop_';
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v)),
  toS = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055),
  toL = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const each = (t, f) => {
  const px = Buffer.alloc(t.w * t.h * 4);
  for (let i = 0; i < px.length; i += 4) f(px, i, t.px);
  return { w: t.w, h: t.h, px };
};

// the game keeps green pointing down in its normal maps, glTF up
const flipG = (t) =>
  each(t, (o, i, p) => {
    o[i] = p[i];
    o[i + 1] = 255 - p[i + 1];
    o[i + 2] = p[i + 2];
    o[i + 3] = 255;
  });
// game: red metal, green rough, blue shade, alpha specular. glTF: red shade, green rough, blue metal
const toMR = (t, metal, rough) =>
  each(t, (o, i, p) => {
    o[i] = p[i + 2];
    o[i + 1] = clamp(p[i + 1] + rough * 255);
    o[i + 2] = clamp(p[i] + metal * 255);
    o[i + 3] = 255;
  });
const opaque = (t) =>
  each(t, (o, i, p) => {
    o[i] = p[i];
    o[i + 1] = p[i + 1];
    o[i + 2] = p[i + 2];
    o[i + 3] = 255;
  });
const asPx = (t) => ({ w: t.w, h: t.h, d: t.px });
const keepAlpha = (t, o) => {
  const r = X.resize(o.px, o.w, o.h, t.w, t.h);
  return each(t, (z, i, s) => {
    z[i] = s[i];
    z[i + 1] = s[i + 1];
    z[i + 2] = s[i + 2];
    z[i + 3] = r[i + 3];
  });
};

const normalOf = (m) =>
  (
    m.textures.find((t) => /^normal map$/i.test(t.param)) ||
    m.textures.find((t) => /normal/i.test(t.param) && !/detail/i.test(t.param)) ||
    {}
  ).path || null;

// ---------- out ----------
// pos: points moved but not saved yet. paint: the same list the save uses, so the pictures show unsaved paint too
function write(st, id, p, { pos, paint = [] }) {
  const d = st.mesh(id, p),
    l = d.l,
    v = st.view(id, p);
  if (pos) {
    if (pos.length !== l.n * 3) fail('The edited model does not match this asset.');
    M_.movePoints(l, pos);
  }
  const P = M_.F32(l.pos.d),
    uv = M_.uvOf(l),
    W = M_.globalWeights(d),
    ix = M_.index(l),
    B = new Map(),
    K = new Map(),
    E = new Map();
  for (const e of paint) {
    if (e.basePx) B.set(e.base, st.held(e.basePx));
    for (const m of e.mats) {
      if (e.maskPx) K.set(m, st.held(e.maskPx));
      if (e.glowPx) E.set(m, [st.held(e.glowPx), e.emis]);
    }
  }
  const images = [],
    have = new Map(),
    pic = (key, name, make) => {
      if (have.has(key)) return have.get(key);
      let t;
      try {
        t = make();
      } catch {
        have.set(key, -1);
        return -1;
      }
      st.sent.set(key, sha(t.px));
      images.push({ name, png: X.toPng(t.px, t.w, t.h) });
      have.set(key, images.length - 1);
      return images.length - 1;
    },
    tex = (q) => {
      const t = st.texture(id, q);
      return { w: t.w, h: t.h, px: t.px };
    },
    hold = (h) => ({ w: h.w, h: h.h, px: h.d }),
    used = new Set();
  const mats = v.mats.map((m, i) => {
    let name = m.name;
    while (used.has(name)) name += '_slot' + i;
    used.add(name);
    const face = m.kind === 'face',
      o = {
        name,
        blend: face,
        base: -1,
        normal: -1,
        mr: -1,
        glow: -1,
        emis: 1,
        metal: m.metal,
        rough: Math.min(1, 0.5 + m.rough),
      },
      n = normalOf(m);
    if (m.base)
      o.base = pic('b|' + m.base, last(m.base), () => {
        const t = B.has(m.base) ? hold(B.get(m.base)) : tex(m.base);
        return face ? t : opaque(t);
      });
    if (n) o.normal = pic('n|' + n, last(n), () => flipG(tex(n)));
    if (K.has(m.mi))
      o.mr = pic('m|' + m.mi, last(m.mask || m.mi) + '_metal_rough', () =>
        toMR(hold(K.get(m.mi)), 0, 0),
      );
    else if (m.can && m.mask)
      o.mr = pic('m|' + m.mi, last(m.mask) + '_metal_rough', () =>
        toMR(tex(m.mask), m.metal, m.rough),
      );
    if (E.has(m.mi)) {
      o.glow = pic('e|' + m.mi, last(m.glow || m.mi) + '_glow', () => opaque(hold(E.get(m.mi)[0])));
      o.emis = E.get(m.mi)[1];
    } else if (m.can && m.glow) {
      o.glow = pic('e|' + m.mi, last(m.glow), () => opaque(tex(m.glow)));
      o.emis = m.emis;
    }
    return o;
  });
  const prims = l.sections.map((s) => {
    const a = s.baseVert,
      n = s.verts,
      N = [];
    for (let i = a; i < a + n; i++)
      for (let k = 0; k < 3; k++) N.push(l.tan.d.readInt8(i * 8 + 4 + k) / 127);
    return {
      mat: s.mat,
      pos: P.subarray(a * 3, (a + n) * 3),
      nrm: N,
      uv: uv.subarray(a * 2, (a + n) * 2),
      joints: W.i.subarray(a * l.maxInf, (a + n) * l.maxInf),
      weights: W.w.subarray(a * l.maxInf, (a + n) * l.maxInf),
      inf: l.maxInf,
      idx: ix.subarray(s.base, s.base + s.tris * 3).map((i) => i - a),
    };
  });
  return G.write({
    name: last(p),
    bones: d.m.bones.map((b) => ({ name: d.nameOf(b), parent: b.parent, t: b.t, q: b.q, s: b.s })),
    prims,
    mats,
    images,
  });
}

// ---------- in ----------
const box = (L) => {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const a of L)
    for (let i = 0; i < a.length; i++) {
      if (a[i] < lo[i % 3]) lo[i % 3] = a[i];
      if (a[i] > hi[i % 3]) hi[i % 3] = a[i];
    }
  return Math.hypot(...hi.map((v, i) => v - lo[i]));
};

const stem = (p) => last(p).replace(/^SK_/, ''),
  bare = (s) => s.replace(/\.\d{3}$/, '');
// the slot a material of the file belongs to, or -1 when the model has no such material
// loose: false for exact names only, or the set of slots that exact names already took
function slotOf(d, p, name, loose = new Set()) {
  const n = bare(name),
    mats = d.m.mats.map((t, i) => ({
      i,
      mi: (d.k.imp(t.ref) || {}).name || '',
      slot: d.k.n[t.name] || '',
    })),
    q = /^s(\d+)_(.*)$/.exec(n);
  if (q && d.l.sections[+q[1]] && mats[d.l.sections[+q[1]].mat]) return d.l.sections[+q[1]].mat;
  const k = /^(.*)_slot(\d+)$/.exec(n);
  if (k && mats[+k[2]]?.mi === k[1]) return +k[2];
  const low = n.toLowerCase(),
    hit = (f) => {
      const a = mats.filter(f);
      return a.length ? a[0].i : -1;
    };
  let i = hit((m) => m.mi.toLowerCase() === low);
  if (i < 0) i = hit((m) => m.slot.toLowerCase() === low);
  if (i < 0) i = hit((m) => m.slot.toLowerCase() === (PROP + cleanName(p, n)).toLowerCase());
  // a skin's materials carry the skin's id at the end
  if (i < 0 && loose && /^MI_/i.test(n)) {
    const a = mats.filter(
      (m) =>
        !loose.has(m.i) &&
        !m.slot.startsWith(PROP) &&
        (m.mi.toLowerCase().startsWith(low + '_') || low.startsWith(m.mi.toLowerCase() + '_')),
    );
    if (a.length === 1) i = a[0].i;
  }
  return i;
}

function cleanName(p, n) {
  let s = bare(n).replace(/^(MI|ML|M|Mat)_/i, '');
  const t = stem(p);
  if (s.toLowerCase().startsWith(t.toLowerCase() + '_')) s = s.slice(t.length + 1);
  s = s.replace(/[^A-Za-z0-9]+(.)?/g, (m, c) => (c ? c.toUpperCase() : '')).slice(0, 24);
  if (!s || !/^[A-Za-z]/.test(s)) s = ('Part' + s).slice(0, 24);
  return s[0].toUpperCase() + s.slice(1);
}

const isProp = (d, i) => (d.k.n[d.m.mats[i].name] || '').startsWith(PROP);

// file: the bytes. near(uri): a file beside it. decoded: Map picture number -> {w,h,px} for pictures the engine cannot read itself.
// Returns {need:[...]} when the page has to decode pictures first.
function readIn(st, id, p, { file, near, decoded, moved }) {
  const g = G.read(file, near),
    pics = new Map(),
    need = [],
    want = new Set();
  for (const q of new Set(g.prims.map((q) => q.mat)))
    if (q >= 0)
      for (const k of ['base', 'mr', 'ao', 'normal', 'glow'])
        if (g.materials[q][k] >= 0) want.add(g.materials[q][k]);
  for (const i of want) {
    if (decoded.has(i)) {
      pics.set(i, decoded.get(i));
      continue;
    }
    const b = g.image(i);
    let t = null;
    if (b.length > 8 && b.readUInt32BE(0) === 0x89504e47)
      try {
        t = X.fromPng(b);
      } catch {}
    t ? pics.set(i, t) : need.push(i);
  }
  if (need.length) return { need, image: (i) => g.image(i) };
  const key = id + '|' + p,
    raw = st.mesh(id, p, true),
    own = new Map(),
    extra = new Map(),
    nameOf = (q) => g.materials[q.mat]?.name || q.node || 'Part',
    taken = new Set(g.prims.map((q) => slotOf(raw, p, nameOf(q), false)));
  for (const q of g.prims) {
    const m = g.materials[q.mat] || null,
      name = nameOf(q),
      k = slotOf(raw, p, name, taken);
    if (k >= 0) {
      if (!own.has(k)) own.set(k, { mat: m, prims: [] });
      own.get(k).prims.push(q);
    } else {
      const n = cleanName(p, name);
      if (!extra.has(n)) extra.set(n, { name: n, mat: m, prims: [] });
      extra.get(n).prims.push(q);
    }
  }
  // a file with only a prop is added to the model as it is now; a file with the Pal in it replaces the model
  const whole = [...own.keys()].some((k) => !isProp(raw, k)),
    was = st.staged.has(key),
    d = whole ? raw : st.mesh(id, p),
    l = d.l,
    x0 = d.x.length;
  if (!whole && moved) shift(l, moved);
  const O = M_.F32(l.pos.d);
  if (l.bone16 || l.hiTan || d.m.lods.length > 1)
    fail('This model uses a layout that cannot take new parts yet.');
  if (!whole) {
    const twice = [...own.keys()]
      .map((k) => d.k.n[raw.m.mats[k].name].slice(PROP.length))
      .concat([...extra.keys()].filter((n) => slotOf(d, p, PROP + n) >= 0))[0];
    if (twice)
      fail(
        `This Pal already has a part called ${twice}. Export the Pal together with the part to change it, or give its material another name in Blender to add a second one.`,
      );
  }
  const size = box([O]),
    all = [...own.values(), ...extra.values()].flatMap((e) => e.prims),
    ref = whole
      ? box(
          l.sections
            .filter((s) => own.has(s.mat))
            .map((s) => O.subarray(s.baseVert * 3, (s.baseVert + s.verts) * 3)),
        )
      : size * 0.4,
    ext = box(
      whole ? [...own.values()].flatMap((e) => e.prims.map((q) => q.pos)) : all.map((q) => q.pos),
    );
  // files are in metres, but a model that came through an OBJ file is in centimetres
  if (!(ext > 0)) fail('That glTF file has no model in it.');
  const f = Math.abs(Math.log(ref / ext)) <= Math.abs(Math.log(ref / ext / 0.01)) ? 1 : 0.01;
  for (const q of all)
    for (let i = 0; i < q.pos.length; i++) {
      q.pos[i] *= f;
      if (!Number.isFinite(q.pos[i]) || Math.abs(q.pos[i]) > 1e6)
        fail('That glTF file has broken numbers in it.');
    }
  const bones = new Map(d.m.bones.map((b, i) => [d.nameOf(b).toLowerCase(), i])),
    bone = (n) =>
      bones.get(String(n).toLowerCase()) ?? bones.get(bare(String(n)).toLowerCase()) ?? -1;
  // weights of a point as [[bone,share]...], or null when the file has none for it
  const weightOf = (q, i) => {
    if (q.wt) {
      const w = q.wt[i].map(([n, v]) => [bone(n), v]).filter(([b]) => b >= 0);
      return w.length ? w : null;
    }
    if (q.hold === null) return null;
    const b = bone(q.hold);
    return b >= 0 ? [[b, 1]] : null;
  };
  let same = false,
    pos = null;
  if (whole) {
    const noUv = [...own.values()].some((e) => e.prims.some((q) => !q.uv));
    pos = noUv ? null : match(l, own);
    same = !!pos;
    if (!same) {
      if (l.hasMorph)
        fail(
          'This model has facial expressions, which need the original points. You can move points and add new parts with their own material, but not add or delete points on the Pal itself.',
        );
      if (noUv)
        fail('A part of the Pal in that file has no UV map, so its texture could not be placed.');
      const M = { v: [], vt: [], vn: [], vw: [], F: l.sections.map(() => []) };
      l.sections.forEach((s, k) => {
        for (const q of own.get(s.mat)?.prims || []) {
          const at = M.v.length,
            n = q.pos.length / 3;
          for (let i = 0; i < n; i++) {
            M.v.push([...q.pos.subarray(i * 3, i * 3 + 3)]);
            M.vt.push([q.uv[i * 2], q.uv[i * 2 + 1]]);
            if (q.nrm) M.vn[at + i] = [...q.nrm.subarray(i * 3, i * 3 + 3)];
            M.vw[at + i] = weightOf(q, i);
          }
          for (let t = 0; t < q.idx.length; t += 3)
            M.F[k].push(
              [0, 1, 2].map((j) => {
                const v = at + q.idx[t + j];
                return [v, v, q.nrm ? v : -1];
              }),
            );
        }
      });
      M_.rebuild(d, M);
    }
  }
  const files = new Map(),
    added = [],
    changed = [],
    info = [],
    put = (q, L) => files.set(q, Object.fromEntries(L.map(([n, b]) => [n.slice(q.length), b])));
  if (extra.size) {
    if (same) {
      M_.movePoints(l, pos);
      same = false;
    }
    const kids = (i, o = new Set([i])) => {
        d.m.bones.forEach((b, k) => {
          if (o.has(b.parent)) o.add(k);
        });
        return o;
      },
      head = d.m.bones.findIndex((b) => /^(bip\d*[_ ])?head$/i.test(d.nameOf(b))),
      close = M_.nearest(l, M_.F32(l.pos.d)),
      GW = M_.globalWeights(d),
      dir = p.slice(0, p.lastIndexOf('/') + 1),
      parts = [];
    for (const e of extra.values()) {
      const V = { p: [], n: [], t: [], w: [], I: [] },
        sum = new Map();
      for (const q of e.prims) {
        const at = V.w.length,
          n = q.pos.length / 3,
          step = Math.max(1, Math.floor(n / 400)),
          N = q.nrm || M_.flatNormals(q);
        for (let i = 0; i < n; i++) {
          V.p.push(...q.pos.subarray(i * 3, i * 3 + 3));
          V.n.push(...N.subarray(i * 3, i * 3 + 3));
          V.t.push(q.uv ? q.uv[i * 2] : 0, q.uv ? q.uv[i * 2 + 1] : 0);
          const w = weightOf(q, i);
          V.w.push(w);
          if (!w && i % step === 0) {
            const o = close([...q.pos.subarray(i * 3, i * 3 + 3)]);
            for (let k = o * l.maxInf; k < (o + 1) * l.maxInf; k++)
              if (GW.w[k]) sum.set(GW.i[k], (sum.get(GW.i[k]) || 0) + GW.w[k]);
          }
        }
        for (const i of q.idx) V.I.push(at + i);
      }
      // a part without weights is stiff and follows one bone: the one that moves the surface around it, or the head for anything worn on it
      let b = [...sum].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0;
      if (head >= 0) {
        const H = kids(head);
        let a = 0,
          t = 0;
        for (const [k, v] of sum) {
          t += v;
          if (H.has(k)) a += v;
        }
        if (a > t * 0.5) b = head;
      }
      V.w = V.w.map((w) => w || [[b, 1]]);
      const free = (n) =>
        !['MI_' + stem(p) + '_' + n, 'T_' + stem(p) + '_' + n + '_B'].some(
          (q) => st.find(id, dir + q) || (!whole && st.here(id, dir + q)) || files.has(dir + q),
        );
      let name = e.name;
      for (let k = 2; !free(name); k++) name = e.name.slice(0, 22) + k;
      const mi = dir + 'MI_' + stem(p) + '_' + name;
      for (const [q, L] of makeMaterial(st, mi, dir + 'T_' + stem(p) + '_' + name, e.mat, pics)) {
        put(q, L);
        added.push(q);
      }
      parts.push({ slot: PROP + name, mi, ...V });
      info.push({ name, bone: sum.size ? b : -1 });
    }
    addParts(d, parts);
  }
  // pictures of the Pal's own materials that were changed outside
  if (whole) {
    const later = [],
      v = st.view(id, p, true),
      tx = (q) => {
        const t = st.texture(id, q);
        return { w: t.w, h: t.h, px: t.px };
      };
    for (const [k, e] of own) {
      const m = v.mats[k],
        a = e.mat;
      if (!m || !a) continue;
      const swap = (key_, q, pic, now, conv) => {
        if (pic < 0 || !q || files.has(q)) return;
        const t = pics.get(pic),
          go = () => {
            let c;
            try {
              c = now();
            } catch {
              return;
            }
            if (files.has(q) || alike(t, c)) return;
            put(q, st.buildTex(id, q, { px: asPx(conv(t)) }));
            changed.push(q);
          };
        st.sent.get(key_) === sha(t.px) ? later.push(go) : go();
      };
      const n = normalOf(m),
        face = m.kind === 'face';
      swap(
        'b|' + m.base,
        m.base,
        a.base,
        () => (face ? tx(m.base) : opaque(tx(m.base))),
        (t) => (face ? t : keepAlpha(t, tx(m.base))),
      );
      swap('n|' + n, n, a.normal, () => flipG(tx(n)), flipG);
      if (m.can && m.mask)
        swap(
          'm|' + m.mi,
          m.mask,
          a.mr,
          () => toMR(tx(m.mask), m.metal, m.rough),
          (t) => {
            const o = tx(m.mask),
              r = X.resize(o.px, o.w, o.h, t.w, t.h);
            return each(t, (z, i, s) => {
              z[i] = clamp(s[i + 2] - m.metal * 255);
              z[i + 1] = clamp(s[i + 1] - m.rough * 255);
              z[i + 2] = a.ao === a.mr ? s[i] : r[i + 2];
              z[i + 3] = r[i + 3];
            });
          },
        );
      if (m.can && m.glow && m.glow !== m.base)
        swap(
          'e|' + m.mi,
          m.glow,
          a.glow,
          () => opaque(tx(m.glow)),
          (t) => keepAlpha(t, tx(m.glow)),
        );
    }
    // once one picture is taken over, the paint that is on the others has to come along
    if (changed.length) for (const f of later) f();
  }
  const mesh = same ? null : st.buildMesh(id, p, { done: true, x0 }, d);
  // nothing failed: swap an earlier import for this one
  if (whole) {
    for (const q of st.added.get(key) || []) st.unstage(id, q);
    st.added.delete(key);
    st.unstage(id, p);
  }
  for (const [q, b] of files) st.stage(id, q, Object.entries(b), true);
  if (mesh) st.stage(id, p, mesh);
  if (added.length) st.added.set(key, [...(st.added.get(key) || []), ...added]);
  return {
    same,
    pos: same ? pos : null,
    was: was && whole,
    added: st.added.get(key) || [],
    changed,
    parts: info,
    whole,
  };
}

// a picture that only went through another program differs by rounding; an edited one differs a lot somewhere
function alike(a, b) {
  const q = X.resize(b.px, b.w, b.h, a.w, a.h);
  let n = 0;
  for (let i = 0; i < q.length; i += 4)
    if (
      Math.max(
        Math.abs(q[i] - a.px[i]),
        Math.abs(q[i + 1] - a.px[i + 1]),
        Math.abs(q[i + 2] - a.px[i + 2]),
      ) > 28
    )
      n++;
  return n <= a.w * a.h * 0.0002;
}

// moved points only? Then every original point is found again by its place on the texture, and every face is still there
function match(l, own) {
  const O = M_.F32(l.pos.d),
    uv = M_.uvOf(l),
    ix = M_.index(l),
    out = new Float32Array(O);
  for (const s of l.sections) {
    const e = own.get(s.mat);
    if (!e || e.prims.reduce((a, q) => a + q.idx.length / 3, 0) !== s.tris) return null;
    const grid = new Map(),
      C = 2048,
      tris = new Set(),
      ids = new Map(),
      A = [];
    const idOf = (p) => {
        const k = p.map((v) => v.toFixed(2)).join();
        let i = ids.get(k);
        if (i === undefined) ids.set(k, (i = ids.size));
        return i;
      },
      tri = (t) => t.sort((a, b) => a - b).join();
    for (const q of e.prims) {
      const at = A.length;
      for (let i = 0; i < q.pos.length / 3; i++) {
        const c = { p: [...q.pos.subarray(i * 3, i * 3 + 3)], u: q.uv[i * 2], v: q.uv[i * 2 + 1] };
        c.id = idOf(c.p);
        A.push(c);
        const k = Math.floor(c.u * C) + ',' + Math.floor(c.v * C);
        (grid.get(k) || grid.set(k, []).get(k)).push(c);
      }
      for (let t = 0; t < q.idx.length; t += 3)
        tris.add(tri([0, 1, 2].map((j) => A[at + q.idx[t + j]].id)));
    }
    const got = new Map();
    for (let i = s.baseVert; i < s.baseVert + s.verts; i++) {
      const u = uv[i * 2],
        v = uv[i * 2 + 1],
        a = Math.floor(u * C),
        b = Math.floor(v * C);
      let bd = 1e18,
        bc = null;
      for (let x = a - 1; x <= a + 1; x++)
        for (let y = b - 1; y <= b + 1; y++)
          for (const c of grid.get(x + ',' + y) || []) {
            if (Math.abs(c.u - u) > 2e-4 || Math.abs(c.v - v) > 2e-4) continue;
            const q =
              (c.p[0] - O[i * 3]) ** 2 +
              (c.p[1] - O[i * 3 + 1]) ** 2 +
              (c.p[2] - O[i * 3 + 2]) ** 2;
            if (q < bd) {
              bd = q;
              bc = c;
            }
          }
      if (!bc) return null;
      got.set(i, bc);
      if (bd > 4e-6) for (let k = 0; k < 3; k++) out[i * 3 + k] = bc.p[k];
    }
    for (let t = s.base; t < s.base + s.tris * 3; t += 3)
      if (!tris.has(tri([0, 1, 2].map((j) => got.get(ix[t + j]).id)))) return null;
  }
  return out;
}

// one new material with its textures. gm: the material as the file describes it, or null
function makeMaterial(st, mi, tex, gm, pics) {
  const out = [],
    g = gm || {
      base: -1,
      color: [0.7, 0.7, 0.7, 1],
      mr: -1,
      metal: 0,
      rough: 0.6,
      ao: -1,
      aoK: 1,
      normal: -1,
      glow: -1,
      glowCol: [0, 0, 0],
      glowK: 1,
    },
    flat = (...c) => ({ w: 4, h: 4, px: Buffer.from([].concat(...Array(16).fill(c.map(clamp)))) }),
    add = (kind, q, t) =>
      out.push([q, Object.entries(st.newTex(kind, q, asPx(t))).map(([e, b]) => [q + e, b])]);
  const col = g.color.slice(0, 3);
  let base;
  if (g.base < 0) base = flat(...col.map(toS), 255);
  else if (col.every((v) => v === 1)) base = opaque(pics.get(g.base));
  else {
    const L = col.map((k) =>
      Uint8Array.from({ length: 256 }, (_, v) => clamp(toS(Math.min(1, toL(v) * k)))),
    );
    base = each(pics.get(g.base), (o, i, p) => {
      for (let j = 0; j < 3; j++) o[i + j] = L[j][p[i + j]];
      o[i + 3] = 255;
    });
  }
  add('base', tex + '_B', base);
  const R = g.mr >= 0 ? pics.get(g.mr) : null,
    A = g.ao >= 0 ? pics.get(g.ao) : null,
    b = R || A || flat(255, 255, 255, 255),
    ao = A && X.resize(A.px, A.w, A.h, b.w, b.h);
  add(
    'mask',
    tex + '_M',
    each(b, (o, i) => {
      o[i] = clamp((R ? R.px[i + 2] : 255) * g.metal);
      o[i + 1] = clamp((R ? R.px[i + 1] : 255) * g.rough);
      o[i + 2] = ao ? clamp(255 - (255 - ao[i]) * g.aoK) : 255;
      o[i + 3] = 255;
    }),
  );
  add('normal', tex + '_N', g.normal >= 0 ? flipG(pics.get(g.normal)) : flat(128, 128, 255, 255));
  const glows = g.glow >= 0 || g.glowCol.some((v) => v > 0),
    k = Math.max(...g.glowCol, 1e-6),
    c = g.glowCol.map((v) => v / k);
  if (glows)
    add(
      'glow',
      tex + '_E',
      g.glow < 0
        ? flat(...c.map(toS), 255)
        : each(pics.get(g.glow), (o, i, p) => {
            for (let j = 0; j < 3; j++) o[i + j] = clamp(toS(toL(p[i + j]) * c[j]));
            o[i + 3] = 255;
          }),
    );
  const d = st.load(S.GAME, TEMPLATE);
  if (!d) fail('A game file that new materials are made from is missing: ' + last(TEMPLATE));
  const map = new Map([
    [S.ug(TEMPLATE), S.ug(mi)],
    [last(TEMPLATE), last(mi)],
  ]);
  for (const e of ['B', 'M', 'N']) {
    map.set(S.ug(SK + 'T_SharkKid_Body_' + e), S.ug(tex + '_' + e));
    map.set('T_SharkKid_Body_' + e, last(tex) + '_' + e);
  }
  const q = editMat(renameAll(d.a, map), d.x, {
    num: {
      'Roughness Add': 0,
      ...(glows ? { 'Emissive Texture Intensity': Math.max(0.1, Math.min(50, k * g.glowK)) } : {}),
    },
    tex: glows ? { 'Emissive Texture': S.ug(tex + '_E') } : {},
  });
  out.push([
    mi,
    [
      [mi + '.uasset', st.resized(q.a, d.x.length, q.x.length - d.x.length, 0)],
      [mi + '.uexp', q.x],
    ],
  ]);
  return out;
}

// adds sections, points and material slots behind the ones the model has. Everything that was there keeps its place
function addParts(d, parts) {
  const l = d.l,
    m = d.m,
    h = new Header(d.a),
    mi = l.maxInf,
    us = l.fullUV ? 8 : 4,
    old = l.n,
    n = old + parts.reduce((a, p) => a + p.w.length, 0),
    E = d.k.E.findIndex((e) => m.at >= e.off - d.a.length && m.at < e.off - d.a.length + e.size),
    size0 = M_.sizeOf(l);
  if (n > 65535)
    fail(
      `With the new parts the model has ${n.toLocaleString('en-US')} points; the limit is 65,535. Simplify the new parts in Blender first, for example with the Decimate modifier.`,
    );
  if (m.mats.length + parts.length > 60) fail('That is too many materials.');
  const P = Buffer.alloc(n * 12),
    T = Buffer.alloc(n * 8),
    U = Buffer.alloc(n * l.uvs * us),
    w = Buffer.alloc(n * mi * 2),
    C = l.col ? Buffer.alloc(n * 4, 255) : null,
    I = [M_.index(l)],
    slots = [],
    need = new Set();
  l.pos.d.copy(P);
  l.tan.d.copy(T);
  l.uv.d.copy(U);
  l.w.d.copy(w);
  if (C) l.col.d.copy(C);
  let at = old,
    base = l.idx.n;
  const proto = l.sections[0],
    e0 = Buffer.from(d.x.subarray(m.mats[0].at, m.mats[0].at + 40));
  for (const p of parts) {
    const k = p.w.length,
      pkg = h.addImport('/Script/CoreUObject', 'Package', 0, S.ug(p.mi)),
      ref = h.addImport('/Script/Engine', 'MaterialInstanceConstant', pkg, last(p.mi));
    h.needs(ref, E);
    const e = Buffer.from(e0);
    e.writeInt32LE(ref);
    e.writeUInt32LE(h.name(p.slot), 4);
    e.writeInt32LE(0, 8);
    slots.push(e);
    const tan = M_.tangents(p.p, p.n, p.t, p.I),
      map = [],
      mp = new Map();
    for (let i = 0; i < k; i++) {
      const v = at + i;
      for (let j = 0; j < 3; j++) {
        P.writeFloatLE(p.p[i * 3 + j], v * 12 + j * 4);
        T.writeInt8(tan[i][j], v * 8 + j);
        T.writeInt8(tan[i][4 + j], v * 8 + 4 + j);
      }
      T.writeInt8(l.tan.d.readInt8(3), v * 8 + 3);
      T.writeInt8(tan[i][3], v * 8 + 7);
      for (let s = 0; s < l.uvs; s++)
        for (let j = 0; j < 2; j++) {
          const q = v * l.uvs * us + s * us + (j * us) / 2;
          l.fullUV
            ? U.writeFloatLE(p.t[i * 2 + j], q)
            : U.writeUInt16LE(M_.toHalf(p.t[i * 2 + j]), q);
        }
      M_.bytes(p.w[i], mi).forEach(([b, z], j) => {
        if (!z) return;
        if (!mp.has(b)) {
          mp.set(b, map.length);
          map.push(b);
          need.add(b);
        }
        w[v * mi * 2 + j] = mp.get(b);
        w[v * mi * 2 + mi + j] = z;
      });
    }
    if (map.length > 255) fail('A new part follows too many bones.');
    I.push(Uint32Array.from(p.I, (i) => at + i));
    l.sections.push({
      ...proto,
      mat: m.mats.length + slots.length - 1,
      base,
      tris: p.I.length / 3,
      baseVert: at,
      verts: k,
      boneMap: map,
      cloth: proto.cloth.map(() => Buffer.alloc(0)),
      ...M_.dupTable(Float32Array.from(p.p), 0, k),
    });
    at += k;
    base += p.I.length;
  }
  M_.addBones(d, l, need);
  const ib = Buffer.alloc(base * l.idxSize);
  let o = 0;
  for (const a of I)
    for (const v of a) {
      l.idxSize === 2 ? ib.writeUInt16LE(v, o) : ib.writeUInt32LE(v, o);
      o += l.idxSize;
    }
  l.idx = { ...l.idx, n: base, d: ib };
  l.n = n;
  l.pos = { ...l.pos, n, d: P };
  l.tan = { ...l.tan, n, d: T };
  l.uv = { ...l.uv, n: n * l.uvs, d: U };
  l.w = { ...l.w, n: w.length, d: w };
  l.numBones = n * mi;
  if (C) {
    l.col = { ...l.col, n, d: C };
    l.cN = n;
  }
  l.bufSize += M_.sizeOf(l) - size0;
  const x = d.x,
    end = m.mats[m.mats.length - 1].at + 40,
    more = Buffer.concat(slots);
  d.x = Buffer.concat([x.subarray(0, end), more, x.subarray(end)]);
  d.x.writeInt32LE(m.mats.length + slots.length, m.at + 58);
  m.lodAt += more.length;
  m.tail += more.length;
  d.a = h.a;
}

// makes a whole added part follow one bone
const shift = (l, pos) => {
  if (pos.length !== l.n * 3 || pos.some((v) => !Number.isFinite(v)))
    fail('The edited model does not match this asset.');
  M_.movePoints(l, pos);
};

function follow(st, id, p, sec, bone, moved) {
  const d = st.mesh(id, p),
    l = d.l,
    s = l.sections[sec],
    mi = l.maxInf;
  if (moved) shift(l, moved);
  if (!s || !isProp(d, s.mat)) fail('Only parts you added can be moved to another body part.');
  if (!d.m.bones[bone] || l.bone16) fail('That body part was not found.');
  const w = Buffer.from(l.w.d);
  w.fill(0, s.baseVert * mi * 2, (s.baseVert + s.verts) * mi * 2);
  for (let v = s.baseVert; v < s.baseVert + s.verts; v++) w[v * mi * 2 + mi] = 255;
  l.w = { ...l.w, d: w };
  s.boneMap = [bone];
  M_.addBones(d, l, [bone]);
  st.stage(id, p, st.buildMesh(id, p, { done: true }, d));
}

module.exports = { write, readIn, follow };
