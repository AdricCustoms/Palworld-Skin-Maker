// Model Studio: browse any species in the game or in an installed mod, edit its model and textures, save a new mod pak.
// It never writes to the game's own pak or to a Workshop folder. Replacements go to HOME/studio/<name>_99_P.pak, new skins to HOME/studio/<Mod>/ (skins.js).
const fs = require('fs'),
  path = require('path');
const { openAny, findOodle } = require('./gamepak.js'),
  K = require('./skel.js'),
  X = require('./texfmt.js'),
  { writePak } = require('./packer.js'),
  { names } = require('./ua.js'),
  { renameAll, readMat, editMat } = require('./pkgedit.js'),
  S = require('./skins.js'),
  L_ = require('./modlib.js'),
  {
    index,
    sameFaces,
    globalWeights,
    globalPose,
    movePoints,
    rebuild,
    dupTable,
    sizeOf,
    uvOf,
  } = require('./mesh.js');
const MOUNT = '../../../',
  fail = (m) => {
    const e = Error(m);
    e.user = true;
    throw e;
  };
const F32 = (b) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)),
  f32buf = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);

// ---------- packages ----------
function pkg(a) {
  const i = names(a),
    n = i.n;
  let o = i.at + 16;
  const u = () => {
    o += 4;
    return a.readInt32LE(o - 4);
  };
  const ec = u(),
    eo = u(),
    ic = u(),
    im = u();
  const N = (q) => {
    const k = a.readUInt32LE(q),
      y = a.readInt32LE(q + 4);
    return (n[k] ?? '?') + (y ? '_' + (y - 1) : '');
  };
  const I = [...Array(ic)].map((_, k) => {
    const q = im + k * 32;
    return { cls: N(q + 8), outer: a.readInt32LE(q + 16), name: N(q + 20) };
  });
  for (const v of I) v.pkg = v.outer < 0 && I[-v.outer - 1] ? I[-v.outer - 1].name : null;
  const E = [...Array(ec)].map((_, k) => {
    const q = eo + k * 96;
    return {
      q,
      cls: a.readInt32LE(q),
      name: N(q + 16),
      size: Number(a.readBigInt64LE(q + 28)),
      off: Number(a.readBigInt64LE(q + 36)),
    };
  });
  return { n, I, E, info: i, imp: (r) => (r < 0 ? I[-r - 1] : null) };
}

// after the .uexp grew or shrank by d inside export k: fix the sizes and offsets kept in the .uasset
function resized(a, x0, d, k) {
  if (!d) return a;
  const b = Buffer.from(a),
    p = pkg(a);
  p.E.forEach((e, i) => {
    if (i === k) b.writeBigInt64LE(BigInt(e.size + d), e.q + 28);
    else if (e.off > p.E[k].off) b.writeBigInt64LE(BigInt(e.off + d), e.q + 36);
  });
  const old = BigInt(a.length + x0 - 4);
  let hit = 0;
  for (let o = p.info.at; o < p.info.no - 7; o++)
    if (b.readBigInt64LE(o) === old) {
      b.writeBigInt64LE(old + BigInt(d), o);
      hit++;
      o += 7;
    }
  if (hit !== 1) fail('The package header was not recognised, so nothing was saved.');
  return b;
}

// ---------- sources ----------
const full = (mount, n) => path.posix.normalize(mount + n).replace(/^(\.\.\/)+/, '');
class Studio {
  constructor({ HOME, game }) {
    this.dir = path.join(HOME, 'studio');
    this.game = game;
    this.open_ = new Map();
    this.staged = new Map();
    this.added = new Map();
    this.sent = new Map();
    this.px = new Map();
    this.resized = resized;
    this.pkg = pkg;
  }
  sources() {
    const out = [],
      G = this.game,
      add = (file, name, kind, id) => {
        if (fs.existsSync(file))
          out.push({ id: id || kind + ':' + path.basename(file), name, kind, file });
      };
    add(path.join(G, 'Pal/Content/Paks/Pal-Windows.pak'), 'Palworld (base game)', 'game');
    if (fs.existsSync(this.dir))
      for (const f of fs.readdirSync(this.dir))
        if (/_99_P\.pak$/.test(f)) add(path.join(this.dir, f), f.replace('_99_P.pak', ''), 'mine');
    for (const m of S.mods(this)) add(S.pakFile(this, m.mod), m.mod, 'mine');
    // looking through the mod folders takes a moment, so the result is kept for a few seconds
    if (!this.others || Date.now() - this.othersAt > 5e3) {
      this.others = L_.paks(this);
      this.othersAt = Date.now();
    }
    const mine = new Set(out.map((s) => path.basename(s.file).toLowerCase()));
    for (const s of this.others)
      if (!(s.kind === 'local' && mine.has(path.basename(s.file).toLowerCase())))
        add(s.file, s.name, s.kind, s.id);
    return out;
  }
  pak(id) {
    const s = this.sources().find((s) => s.id === id);
    if (!s) fail('That mod is no longer there.');
    const st = fs.statSync(s.file),
      c = this.open_.get(id);
    if (c && c.m === st.mtimeMs && c.z === st.size) return c;
    if (c)
      try {
        c.p.close();
      } catch {}
    const p = openAny(s.file),
      map = new Map();
    const low = new Map();
    for (const n of p.files.keys()) {
      const f = full(p.info.mount, n);
      map.set(f, n);
      low.set(f.toLowerCase(), n);
    }
    const r = {
      ...s,
      p,
      map,
      m: st.mtimeMs,
      z: st.size,
      read: (n) => {
        const k = map.get(n) ?? low.get(n.toLowerCase());
        return k === undefined ? null : p.read(k);
      },
      has: (n) => map.has(n) || low.has(n.toLowerCase()),
    };
    this.open_.set(id, r);
    return r;
  }
  drop(id) {
    const c = this.open_.get(id);
    if (c) {
      c.p.close();
      this.open_.delete(id);
    }
  }
  assets(id) {
    const s = this.pak(id),
      base = id.startsWith('game:');
    const out = [];
    for (const n of s.map.keys()) {
      if (
        !n.endsWith('.uasset') ||
        (base && !n.startsWith('Pal/Content/Pal/Model/Character/Monster/'))
      )
        continue;
      const f = path.posix.basename(n, '.uasset');
      if (/^SK_/.test(f) && !/_Skeleton$|_PhysicsAsset$/.test(f))
        out.push({
          path: n.slice(0, -7),
          name: f.replace(/^SK_/, ''),
          dir: path.posix.basename(path.posix.dirname(n)),
        });
    }
    for (const n of Object.keys(this.origins(id)))
      if (/\/SK_[^/]+$/.test(n) && !s.has(n + '.uasset'))
        out.push({
          path: n,
          name: path.posix.basename(n).replace(/^SK_/, ''),
          dir: path.posix.basename(path.posix.dirname(n)),
        });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  // where each asset of one of our own paks was copied from, kept in <name>_99_P.json next to it
  origins(id) {
    if (!id.startsWith('mine:')) return {};
    if (!/_99_P\.pak$/.test(id)) {
      const m = S.readMod(this, id.slice(5).replace(/_P\.pak$/, ''));
      return m ? Object.fromEntries(Object.values(m.skins).map((k) => [k.model, k.src])) : {};
    }
    try {
      return JSON.parse(
        fs.readFileSync(
          path.join(this.dir, path.basename(id.slice(5)).replace(/\.pak$/, '.json')),
          'utf8',
        ),
      );
    } catch {
      return {};
    }
  }
  // an asset a mod refers to may live in the mod, in the base game or in another installed mod
  find(id, p) {
    const near = [id, ...Object.values(this.origins(id)), 'game:Pal-Windows.pak'];
    return (
      this.findIn(new Set(near), p) ||
      this.findIn(
        this.sources()
          .filter((s) => s.kind !== 'mine' && !near.includes(s.id))
          .map((s) => s.id),
        p,
      )
    );
  }
  findIn(ids, p) {
    for (const i of ids) {
      let s;
      try {
        s = this.pak(i);
      } catch {
        continue;
      }
      if (s.has(p + '.uasset')) return s;
    }
    return null;
  }
  // raw: as it was last saved, without anything imported since. New files exist only in staged until they are saved
  load(id, p, raw) {
    const g = raw ? null : this.staged.get(id + '|' + p);
    if (g)
      return {
        a: g['.uasset'],
        x: g['.uexp'],
        ub: g['.ubulk'] || null,
        src: id,
        k: pkg(g['.uasset']),
      };
    const s = this.find(id, p);
    if (!s) return null;
    const rd = (e) => s.read(p + e),
      a = rd('.uasset'),
      x = rd('.uexp');
    if (!a || !x) return null;
    return { a, x, ub: rd('.ubulk'), src: s.id, k: pkg(a) };
  }

  // ---------- mesh ----------
  mesh(id, p, raw) {
    const d = this.load(id, p, raw);
    if (!d) fail('Model not found: ' + p);
    const m = K.parse(d.x, d.k.info.nc, d.k.I.length);
    return {
      ...d,
      m,
      l: m.lods[0],
      nameOf: (b) => d.k.n[b.name] + (b.num ? '_' + (b.num - 1) : ''),
    };
  }
  textures(id, ref, depth = 0) {
    const gp = (s) => (s && s.startsWith('/Game/') ? 'Pal/Content/' + s.slice(6) : null);
    const q = gp(ref);
    if (!q || depth > 6) return {};
    const d = this.load(id, q);
    if (!d) return {};
    const out = {},
      x = d.x;
    if (!(parseInt(d.k.info.flags, 16) & 0x2000))
      tagged(d, (k, v) => {
        const t = v && /Texture/.test(v.cls) && gp(v.pkg);
        if (t) out[k] = t;
      });
    else
      for (let o = 0; o + 17 < Math.min(x.length, 8000); o++)
        if (
          x[o + 8] === 2 &&
          x.readInt32LE(o + 9) === -1 &&
          x.readInt32LE(o + 4) === 0 &&
          x.readUInt32LE(o) < d.k.n.length
        ) {
          const v = d.k.imp(x.readInt32LE(o + 13));
          if (v && /Texture/.test(v.cls) && v.pkg) {
            const t = gp(v.pkg);
            if (t) out[d.k.n[x.readUInt32LE(o)]] = t;
          }
        }
    if (!Object.keys(out).some((k) => /base.*tex|diffuse|albedo/i.test(k))) {
      const par = d.k.I.find((v) => v.cls === 'MaterialInstanceConstant' && v.pkg && v.pkg !== ref);
      if (par) return { ...this.textures(id, par.pkg, depth + 1), ...out };
    }
    return out;
  }
  // number settings of a material, with the ones it inherits
  params(id, p, depth = 0) {
    const d = p && depth < 6 ? this.load(id, p) : null;
    if (!d) return {};
    let m = null;
    try {
      m = readMat(d.a, d.x);
    } catch {}
    const q = d.k.I.find(
      (v) =>
        v.cls === 'MaterialInstanceConstant' &&
        v.pkg &&
        v.pkg.startsWith('/Game/') &&
        'Pal/Content/' + v.pkg.slice(6) !== p,
    );
    return {
      ...(q ? this.params(id, 'Pal/Content/' + q.pkg.slice(6), depth + 1) : {}),
      ...(m ? m.num : {}),
    };
  }
  here(id, p) {
    return this.staged.has(id + '|' + p) ? { id } : this.find(id, p);
  }
  view(id, p, raw) {
    const d = this.mesh(id, p, raw),
      { m, l } = d,
      n = l.n,
      mi = l.maxInf;
    const mats = m.mats.map((t, i) => {
      const im = d.k.imp(t.ref),
        tx = im && im.pkg ? this.textures(id, im.pkg) : {};
      const key =
        Object.keys(tx).find((k) => /^base texture$/i.test(k)) ||
        Object.keys(tx).find((k) => /base.*tex|diffuse|albedo/i.test(k)) ||
        Object.keys(tx).find((k) => /_B$/.test(tx[k]));
      const mp =
          im && im.pkg && im.pkg.startsWith('/Game/') ? 'Pal/Content/' + im.pkg.slice(6) : null,
        md = mp && this.load(id, mp);
      let set = null;
      if (md)
        try {
          set = readMat(md.a, md.x);
        } catch {}
      const par = md
          ? (
              md.k.I.find(
                (v) => /^Material(InstanceConstant)?$/.test(v.cls) && v.pkg && v.pkg !== im.pkg,
              ) || {}
            ).name || ''
          : '',
        P = this.params(id, mp),
        has = (q) => (q && this.here(id, q) ? q : null);
      return {
        name: im ? im.name : '(none)',
        slot: d.k.n[t.name],
        prop: (d.k.n[t.name] || '').startsWith('Prop_'),
        mi: mp,
        kind:
          /EyeBase/.test(par) || /_(eyes?|mouth|brow)(_|$)/i.test(im ? im.name : '')
            ? 'face'
            : /PalLit/.test(par)
              ? 'body'
              : 'effect',
        can: !!(set && set.ok && /PalLit/.test(par)),
        mask: has(tx.MetallicRoughnessOcclusionSpecularTexture),
        glow: has(tx['Emissive Texture']),
        emis: P['Emissive Texture Intensity'] ?? 1,
        rough: P['Roughness Add'] ?? 0,
        metal: P['Metallic Add'] ?? 0,
        spec: P.Specular ?? 1,
        base: key ? tx[key] : null,
        textures: Object.entries(tx)
          .map(([k, v]) => {
            const s = this.here(id, v);
            return { param: k, path: v, from: s ? s.id : null };
          })
          .filter((t) => t.from),
      };
    });
    const nm = Buffer.alloc(n * 3);
    for (let i = 0; i < n; i++) l.tan.d.copy(nm, i * 3, i * 8 + 4, i * 8 + 7);
    const uv = uvOf(l);
    const B = globalWeights(d);
    const G = globalPose(m.bones);
    return {
      path: p,
      source: d.src,
      verts: n,
      tris: l.idx.n / 3,
      mats,
      sections: l.sections.map((s) => ({
        mat: s.mat,
        base: s.base,
        tris: s.tris,
        bone: s.boneMap.length === 1 ? s.boneMap[0] : -1,
      })),
      bones: m.bones.map((b, i) => ({ name: d.nameOf(b), parent: b.parent, pos: G[i].t })),
      inf: mi,
      morphs: !!l.hasMorph,
      uvSets: l.uvs,
      pos: l.pos.d.toString('base64'),
      nrm: nm.toString('base64'),
      uv: f32buf(uv).toString('base64'),
      idx: l.idx.d.toString('base64'),
      idxSize: l.idxSize,
      bi: Buffer.from(B.i.buffer).toString('base64'),
      bw: Buffer.from(B.w).toString('base64'),
    };
  }
  texture(id, p, max) {
    const d = this.load(id, p);
    if (!d) fail('Texture not found: ' + p);
    const t = X.parseTex(d.x, d.ub);
    let i = 0;
    if (max) while (i + 1 < t.mips.length && t.mips[i].w > max) i++;
    const M = t.mips[i];
    return {
      w: M.w,
      h: M.h,
      fmt: t.fmt,
      px: X.decode(t.fmt, X.mipData(t, i, d.x, d.ub), M.w, M.h),
      d,
      t,
    };
  }

  // ---------- OBJ out / in (y-up, x mirrored to right-handed; one "v" per game vertex, so an unchanged count maps 1:1) ----------
  obj(id, p, pos) {
    const d = this.mesh(id, p),
      { l, m } = d,
      P = pos || F32(l.pos.d),
      v = this.view(id, p),
      uv = F32(Buffer.from(v.uv, 'base64')),
      nr = l.tan.d,
      f = (x) => +x.toFixed(6),
      o = [
        '# Palworld Skin Maker model. Keep the material names. Keep the vertex order to only move points.',
        'o ' + path.posix.basename(p),
      ];
    for (let i = 0; i < l.n; i++) o.push(`v ${f(P[i * 3])} ${f(P[i * 3 + 2])} ${f(P[i * 3 + 1])}`);
    for (let i = 0; i < l.n; i++) o.push(`vt ${f(uv[i * 2])} ${f(1 - uv[i * 2 + 1])}`);
    for (let i = 0; i < l.n; i++)
      o.push(
        `vn ${f(nr.readInt8(i * 8 + 4) / 127)} ${f(nr.readInt8(i * 8 + 6) / 127)} ${f(nr.readInt8(i * 8 + 5) / 127)}`,
      );
    const ix = index(l);
    l.sections.forEach((s, k) => {
      o.push(`usemtl s${k}_${v.mats[s.mat]?.name || 'mat'}`, 's 1');
      for (let t = 0; t < s.tris; t++) {
        const a = [0, 1, 2].map((j) => ix[s.base + t * 3 + j] + 1);
        o.push('f ' + a.map((q) => `${q}/${q}/${q}`).join(' '));
      }
    });
    return o.join('\n') + '\n';
  }
  // returns {pos} when only points moved, or {mesh} for a different topology
  readObj(id, p, text) {
    const d = this.mesh(id, p),
      l = d.l,
      v = [],
      vt = [],
      vn = [],
      F = l.sections.map(() => []);
    let cur = 0,
      named = 0;
    for (const line of text.split(/\r?\n/)) {
      const q = line.trim().split(/\s+/);
      if (q[0] === 'v') v.push([+q[1], +q[3], +q[2]]);
      else if (q[0] === 'vt') vt.push([+q[1], 1 - +q[2]]);
      else if (q[0] === 'vn') vn.push([+q[1], +q[3], +q[2]]);
      else if (q[0] === 'usemtl') {
        const k = /^s(\d+)_/.exec(q[1] || '');
        if (k && +k[1] < F.length) {
          cur = +k[1];
          named++;
        } else
          fail(
            `The material "${q[1]}" in that OBJ file is not one of this model's. Keep the material names from the exported file (they start with s0_, s1_ and so on).`,
          );
      } else if (q[0] === 'f') {
        const c = q.slice(1).map((s) => {
          const a = s.split('/').map(Number);
          return [
            a[0] < 0 ? v.length + a[0] : a[0] - 1,
            a[1] ? (a[1] < 0 ? vt.length + a[1] : a[1] - 1) : -1,
            a[2] ? (a[2] < 0 ? vn.length + a[2] : a[2] - 1) : -1,
          ];
        });
        for (let i = 2; i < c.length; i++) F[cur].push([c[0], c[i - 1], c[i]]);
      }
    }
    if (!v.length || !F.some((f) => f.length)) fail('That OBJ file has no model in it.');
    if (!named && F.length > 1)
      fail(
        "That OBJ file has no material names, so the parts could not be told apart. In Blender's OBJ export, keep Materials > Export ticked.",
      );
    if (v.some((a) => a.some((n) => !Number.isFinite(n))))
      fail('That OBJ file has broken numbers in it.');
    for (const f of F)
      for (const t of f)
        for (const c of t)
          if (!v[c[0]] || c[1] >= vt.length || c[2] >= vn.length)
            fail('That OBJ file has faces that point to missing vertices.');
    const ix = index(l),
      same =
        v.length === l.n &&
        F.every((f, k) => f.length === l.sections[k].tris) &&
        sameFaces(F, l, ix);
    if (same) {
      const pos = new Float32Array(v.length * 3);
      v.forEach((a, i) => pos.set(a, i * 3));
      return { same: true, pos };
    }
    if (l.hasMorph)
      fail(
        'This model has facial blendshapes, which need the original vertices. Move points only; do not add or delete any.',
      );
    if (!vt.length)
      fail('That OBJ file has no UVs, so textures could not be placed. Export it with UVs.');
    return { same: false, mesh: { v, vt, vn, F } };
  }
  // hold a rebuilt asset in memory until it is saved, so the page can show it
  stage(id, p, files, short) {
    this.staged.set(
      id + '|' + p,
      Object.fromEntries(files.map(([n, b]) => [short ? n : n.slice(p.length), b])),
    );
  }
  unstage(id, p) {
    this.staged.delete(id + '|' + p);
  }
  // also what an import added for a model
  forget(id, p) {
    const k = id + '|' + p;
    for (const q of this.added.get(k) || []) this.unstage(id, q);
    this.added.delete(k);
    this.unstage(id, p);
  }
  // ---------- saving ----------
  buildMesh(id, p, edit, d = this.mesh(id, p)) {
    const x = d.x,
      x0 = edit.x0 ?? x.length;
    if (edit.done) {
    } else if (edit.pos) {
      if (edit.pos.length !== d.l.n * 3 || edit.pos.some((v) => !Number.isFinite(v)))
        fail('The edited model does not match this asset.');
      movePoints(d.l, edit.pos);
    } else rebuild(d, edit.mesh);
    if (d.m.lods.length > 1)
      fail('This model has several detail levels, which is not supported yet.');
    let nx = K.serialize(x, d.m);
    const P = F32(d.l.pos.d),
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < P.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], P[i]);
      hi[i % 3] = Math.max(hi[i % 3], P[i]);
    }
    nx = Buffer.from(nx);
    const b = d.m.bounds,
      gl = [0, 1, 2].map((k) => Math.min(b[k] - b[3 + k], lo[k])),
      gh = [0, 1, 2].map((k) => Math.max(b[k] + b[3 + k], hi[k])),
      nb = [...gl.map((v, k) => (v + gh[k]) / 2), ...gl.map((v, k) => (gh[k] - v) / 2)];
    if ([0, 1, 2].some((k) => gl[k] < b[k] - b[3 + k] - 1e-3 || gh[k] > b[k] + b[3 + k] + 1e-3)) {
      nb.push(Math.hypot(nb[3], nb[4], nb[5]));
      nb.forEach((v, k) => nx.writeDoubleLE(v, d.m.at + 2 + k * 8));
    }
    const k = d.k.E.findIndex((e) => {
      const s = e.off - d.a.length;
      return d.m.at >= s && d.m.at < s + e.size;
    });
    if (k < 0) fail('Could not find the model inside its package.');
    const a = resized(d.a, x0, nx.length - x0, k),
      ak = pkg(a),
      chk = K.parse(nx, ak.info.nc, ak.I.length);
    if (chk.lods[0].n !== d.l.n) fail('internal check: the rebuilt model did not read back');
    return [
      [p + '.uasset', a],
      [p + '.uexp', nx],
    ];
  }
  buildTex(id, p, edit) {
    const t = this.texture(id, p);
    let px = t.px,
      w = t.w,
      h = t.h;
    if (edit.png) {
      const g = X.fromPng(edit.png);
      px = g.px;
      w = g.w;
      h = g.h;
    }
    if (edit.px) {
      px = edit.px.d;
      w = edit.px.w;
      h = edit.px.h;
    }
    const r = X.replace(t.t, t.d.x, t.d.ub, px, w, h),
      out = [
        [p + '.uasset', t.d.a],
        [p + '.uexp', r.uexp],
      ];
    if (r.ubulk) out.push([p + '.ubulk', r.ubulk]);
    return out;
  }
  // painted pixels wait here between the upload and the save
  held(k) {
    return this.px.get(k) || fail('The painted texture was lost. Try again.');
  }
  hold(k, w, h, d) {
    if (!(w > 0 && h > 0 && w <= 8192 && h <= 8192) || d.length !== w * h * 4)
      fail('The painted texture arrived incomplete. Try saving again.');
    this.px.set(k, { w, h, d });
  }
  // a new texture, made from one of the game's own of the right kind
  newTex(kind, p, px) {
    const T =
        'Pal/Content/Pal/Model/Character/Monster/' +
        {
          glow: 'BlackGriffon/T_BlackGriffon_Body_EM',
          mask: 'Anubis/T_Anubis_Body_M',
          base: 'SharkKid/T_SharkKid_Body_B',
          normal: 'SharkKid/T_SharkKid_Body_N',
        }[kind],
      g = S.GAME,
      f = Object.fromEntries(this.buildTex(g, T, { px }).map(([n, b]) => [n.slice(T.length), b]));
    f['.uasset'] = renameAll(
      f['.uasset'],
      new Map([
        [S.ug(T), S.ug(p)],
        [T.split('/').pop(), p.split('/').pop()],
      ]),
    );
    return f;
  }
  // edits -> Map path -> {'.uasset','.uexp','.ubulk'}
  apply(id, edits) {
    const out = new Map(),
      put = (p, L) => out.set(p, Object.fromEntries(L.map(([n, b]) => [n.slice(p.length), b]))),
      st = (p) => {
        const g = this.staged.get(id + '|' + p);
        return g && Object.entries(g).map(([e, b]) => [p + e, b]);
      },
      px = (k) =>
        k ? this.px.get(k) || fail('The painted texture was lost. Try saving again.') : null;
    for (const e of edits) {
      if (e.type === 'mesh')
        put(
          e.path,
          e.pos
            ? this.buildMesh(id, e.path, e)
            : st(e.path) || fail('Nothing changed in ' + e.path),
        );
      else if (e.type === 'tex') put(e.path, st(e.path) || fail('Nothing changed in ' + e.path));
      else if (e.type === 'paint') {
        const B = px(e.basePx),
          K = px(e.maskPx),
          G = px(e.glowPx),
          num = {},
          tex = {},
          stem = e.base.replace(/_B$/i, '');
        if (B) put(e.base, this.buildTex(id, e.base, { px: B }));
        if (K) {
          if (e.mask && !e.spec) put(e.mask, this.buildTex(id, e.mask, { px: K }));
          else {
            const p = e.mask || stem + '_MetalMap';
            out.set(p, this.newTex('mask', p, K));
            if (!e.mask) tex.MetallicRoughnessOcclusionSpecularTexture = S.ug(p);
          }
          num['Roughness Add'] = 0;
          num['Metallic Add'] = 0;
          if (e.spec) num.Specular = 1;
        }
        if (G) {
          if (e.glow && e.glow !== e.base) put(e.glow, this.buildTex(id, e.glow, { px: G }));
          else {
            const p = stem + '_GlowMap';
            out.set(p, this.newTex('glow', p, G));
            tex['Emissive Texture'] = S.ug(p);
          }
          num['Emissive Texture Intensity'] = Math.max(0, Math.min(50, +e.emis || 0));
        }
        for (const m of K || G ? e.mats : []) {
          const d = this.load(id, m);
          if (!d) fail('Material not found: ' + m);
          const r = readMat(d.a, d.x),
            n = { ...num },
            cur = this.params(id, m);
          for (const k of ['Roughness Add', 'Metallic Add']) if (k in n && !cur[k]) delete n[k];
          if (!r || !r.ok)
            fail('The material ' + m.split('/').pop() + ' cannot take metal or glow.');
          const q = editMat(d.a, d.x, { num: n, tex });
          put(m, [
            [m + '.uasset', resized(q.a, d.x.length, q.x.length - d.x.length, 0)],
            [m + '.uexp', q.x],
          ]);
        }
      }
    }
    // a material may only name textures that exist or are being saved
    for (const [p, f] of out)
      if (/\/M[Il]_/.test(p)) {
        const m = readMat(f['.uasset'], f['.uexp']),
          o = this.staged.has(id + '|' + p) ? null : this.load(id, p),
          was = new Set(Object.values((o && readMat(o.a, o.x)?.tex) || {}));
        if (!m) fail('internal check: the material did not read back');
        for (const t of Object.values(m.tex))
          if (t && !was.has(t) && !out.has(S.gp(t)) && !(S.gp(t) && this.find(id, S.gp(t))))
            fail('internal check: missing texture ' + t);
      }
    return out;
  }
  finish(id, edits) {
    for (const e of edits)
      if (e.path) this.forget(id, e.path);
      else for (const k of [e.basePx, e.maskPx, e.glowPx]) this.px.delete(k);
  }
  // replace the look of existing Pals: adds to the pak when it already exists
  save(id, name, edits, model) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_\-]{1,39}$/.test(name))
      fail('Use 2 to 40 letters, numbers, - or _ for the mod name.');
    if (!edits.length) fail('Nothing has been changed yet.');
    if (S.readMod(this, name)) fail(name + ' is one of your new-skin mods. Pick another mod name.');
    const add = this.apply(id, edits);
    fs.mkdirSync(this.dir, { recursive: true });
    const out = path.join(this.dir, name + '_99_P.pak'),
      oid = 'mine:' + path.basename(out),
      files = new Map(),
      org = this.origins(oid),
      from = this.origins(id);
    for (const q of [...add.keys(), model].filter(Boolean))
      if (id !== oid) org[q] = id.startsWith('mine:') ? from[q] || S.GAME : id;
    if (fs.existsSync(out)) {
      const s = this.pak(oid);
      for (const n of s.map.keys()) files.set(n, s.read(n));
      this.drop(oid);
      fs.copyFileSync(out, out + '.bak');
    }
    for (const [p, f] of add) for (const [e, b] of Object.entries(f)) files.set(p + e, b);
    const r = writePak([...files], out, footer(), MOUNT);
    fs.writeFileSync(out.replace(/\.pak$/, '.json'), JSON.stringify(org, null, 1));
    this.finish(id, edits);
    return { file: out, id: oid, model, files: r.files, bytes: r.bytes, changed: [...add.keys()] };
  }
  saveSkin(id, model, form, edits, img) {
    S.checkForm(form);
    const r = S.saveSkin(this, id, model, form, this.apply(id, edits), {
      ...img,
      footer: footer(),
    });
    this.finish(id, edits);
    return r;
  }
  removeSkin(mod, sid) {
    return S.removeSkin(this, mod, sid, footer());
  }
}

// materials cooked with named properties: each texture parameter is a Name followed by a ParameterValue object
function tagged(d, cb) {
  const x = d.x,
    n = d.k.n,
    id = (s) => n.indexOf(s),
    [N, NP, V, OP] = ['Name', 'NameProperty', 'ParameterValue', 'ObjectProperty'].map(id);
  if (N < 0 || V < 0 || OP < 0) return;
  let last = null;
  for (let o = 0; o + 33 <= x.length; o++) {
    const a = x.readUInt32LE(o);
    if (a === N && x.readUInt32LE(o + 8) === NP && x.readInt32LE(o + 16) === 8 && !x[o + 24]) {
      last = n[x.readUInt32LE(o + 25)];
      o += 32;
    } else if (
      a === V &&
      x.readUInt32LE(o + 8) === OP &&
      x.readInt32LE(o + 16) === 4 &&
      !x[o + 24]
    ) {
      const v = d.k.imp(x.readInt32LE(o + 25));
      if (last && v && v.pkg) cb(last, v);
      last = null;
      o += 28;
    }
  }
}

function footer() {
  const f = Buffer.alloc(221);
  f.writeUInt32LE(0x5a6f12e1, 17);
  f.writeUInt32LE(11, 21);
  return f;
}

module.exports = { resized, Studio, pkg, dupTable, sizeOf, globalPose, F32, findOodle };
