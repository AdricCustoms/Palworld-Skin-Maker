// edits to cooked packages in memory: rename assets and references, add imports, change material settings.
const { names } = require('./ua.js');
const HEAD = [
  'NameCount',
  'NameOffset',
  'SoftObjCount',
  'SoftObjOffset',
  'GatherCount',
  'GatherOffset',
  'ExportCount',
  'ExportOffset',
  'ImportCount',
  'ImportOffset',
  'DependsOffset',
  'SoftPkgCount',
  'SoftPkgOffset',
  'SearchableOffset',
  'ThumbOffset',
];
const SHIFT = [
  'SoftObjOffset',
  'GatherOffset',
  'ExportOffset',
  'ImportOffset',
  'DependsOffset',
  'SoftPkgOffset',
  'SearchableOffset',
  'ThumbOffset',
  'AssetReg',
  'World',
  'PreOffset',
];
const ENTRY = (s) => {
  const e = Buffer.alloc(4 + s.length + 1 + 4);
  e.writeInt32LE(s.length + 1);
  e.write(s, 4, 'latin1');
  return e;
};
class Header {
  constructor(a) {
    this.a = Buffer.from(a);
    const i = names(a);
    this.n = i.n.slice();
    this.end = i.end;
    const L = (this.L = {});
    let o = i.at - 8;
    for (const k of HEAD) {
      L[k] = o;
      o += 4;
    }
    o += 16;
    const g = a.readInt32LE(o);
    o += 4 + g * 8;
    for (let k = 0; k < 2; k++) {
      o += 10;
      const n = a.readInt32LE(o);
      o += 4 + (n < 0 ? -n * 2 : n);
    }
    o += 4;
    if (a.readInt32LE(o)) throw Error('compressed chunks');
    o += 8;
    if (a.readInt32LE(o)) throw Error('additional packages');
    o += 4;
    L.AssetReg = o;
    o += 4;
    L.Bulk = o;
    o += 8;
    L.World = o;
    o += 4;
    const c = a.readInt32LE(o);
    o += 4 + c * 4;
    L.PreCount = o;
    L.PreOffset = o + 4;
    o += 12;
    L.Payload = o;
    o += 8;
    if (o !== this.v('NameOffset')) throw Error('package header not recognised');
    if (Number(a.readBigInt64LE(L.Payload)) > 0) throw Error('payload table');
    this.hs = -1;
    for (let q = 0; q < 64; q++)
      if (a.readInt32LE(q) === a.length) {
        this.hs = q;
        break;
      }
    if (this.hs < 0) throw Error('header size not found');
  }
  v(k) {
    return this.a.readInt32LE(this.L[k]);
  }
  set(k, v) {
    this.a.writeInt32LE(v, this.L[k]);
  }
  // replace [at,at+del) by b and move everything that starts at or after it (own: the table that owns the edit keeps its start)
  splice(at, del, b, own) {
    const d = b.length - del,
      L = this.L,
      ec = this.v('ExportCount'),
      eo = this.v('ExportOffset');
    for (let i = 0; i < ec; i++) {
      const q = eo + i * 96 + 36;
      this.a.writeBigInt64LE(this.a.readBigInt64LE(q) + BigInt(d), q);
    }
    for (const k of SHIFT)
      if (k !== own) {
        const v = this.v(k);
        if (v > 0 && v >= at + del) this.set(k, v + d);
      }
    this.a.writeBigInt64LE(this.a.readBigInt64LE(L.Bulk) + BigInt(d), L.Bulk);
    this.a.writeInt32LE(this.a.length + d, this.hs);
    this.a = Buffer.concat([this.a.subarray(0, at), b, this.a.subarray(at + del)]);
    if (at < this.end || (at === this.end && own === 'names')) this.end += d;
  }
  nameAt(i) {
    let q = this.v('NameOffset');
    for (let k = 0; k < i; k++) {
      const l = this.a.readInt32LE(q);
      q += 4 + (l < 0 ? -l * 2 : l) + 4;
    }
    return q;
  }
  name(s) {
    const i = this.n.indexOf(s);
    if (i >= 0) return i;
    this.splice(this.end, 0, ENTRY(s), 'names');
    this.n.push(s);
    this.set('NameCount', this.n.length);
    // some headers keep a second copy of the name count for the names the exports use
    const r = this.L.PreOffset + 4,
      k = this.a.readInt32LE(r);
    if (k === this.n.length - 1) this.a.writeInt32LE(k + 1, r);
    return this.n.length - 1;
  }
  rename(i, s) {
    const q = this.nameAt(i),
      l = this.a.readInt32LE(q);
    if (l < 0) throw Error('wide name');
    this.splice(q, 4 + l + 4, ENTRY(s), 'names');
    this.n[i] = s;
  }
  str(q) {
    const i = this.a.readUInt32LE(q),
      y = this.a.readInt32LE(q + 4);
    return this.n[i] + (y ? '_' + (y - 1) : '');
  }
  put(q, s) {
    const i = this.name(s);
    return i;
  }
  imports() {
    const o = this.v('ImportOffset');
    return [...Array(this.v('ImportCount'))].map((_, k) => ({
      q: o + k * 32,
      pkgc: this.str(o + k * 32),
      cls: this.str(o + k * 32 + 8),
      outer: this.a.readInt32LE(o + k * 32 + 16),
      name: this.str(o + k * 32 + 20),
    }));
  }
  exports() {
    const o = this.v('ExportOffset');
    return [...Array(this.v('ExportCount'))].map((_, k) => ({
      q: o + k * 96,
      name: this.str(o + k * 96 + 16),
    }));
  }
  addImport(clsPkg, cls, outer, name) {
    const ix = [clsPkg, cls, name].map((s) => this.name(s)),
      b = Buffer.alloc(32);
    b.writeInt32LE(ix[0], 0);
    b.writeInt32LE(ix[1], 8);
    b.writeInt32LE(outer, 16);
    b.writeInt32LE(ix[2], 20);
    const c = this.v('ImportCount');
    this.splice(this.v('ImportOffset') + c * 32, 0, b, 'ImportOffset');
    this.set('ImportCount', c + 1);
    return -(c + 1);
  }
  // export k needs import r to exist before its data is read
  needs(r, k = 0) {
    const e = this.v('ExportOffset') + k * 96 + 76,
      f = this.a.readInt32LE(e);
    for (let i = 0, c = this.v('ExportCount'); i < c; i++) {
      const q = this.v('ExportOffset') + i * 96 + 76,
        g = this.a.readInt32LE(q);
      if (i !== k && (g > f || (g === f && i > k))) this.a.writeInt32LE(g + 1, q);
    }
    const at = this.v('PreOffset') + (f + this.a.readInt32LE(e + 4)) * 4,
      b = Buffer.alloc(4);
    b.writeInt32LE(r);
    this.splice(at, 0, b, 'PreOffset');
    this.set('PreCount', this.v('PreCount') + 1);
    const z = this.v('ExportOffset') + k * 96 + 84;
    this.a.writeInt32LE(this.a.readInt32LE(z) + 1, z);
    if (this.a.readInt32LE(z) < 1) throw Error('dependency table');
  }
}

// rename every import, export and stored name found in map (whole names only). Names ending in _<number> are stored split, so those get new entries.
// keep: leave stored names alone (a model's material slots are often named after its materials)
function renameAll(a, map, keep) {
  const h = new Header(a),
    used = new Map();
  const rows = () => [
    ...h.imports().map((i) => ({ q: i.q + 20, name: i.name })),
    ...h.exports().map((e) => ({ q: e.q + 16, name: e.name })),
  ];
  for (const r of rows())
    if (h.a.readInt32LE(r.q + 4)) {
      const i = h.a.readUInt32LE(r.q);
      used.set(i, 1);
    }
  if (!keep)
    for (let i = 0, c = h.n.length; i < c; i++) {
      const to = map.get(h.n[i]);
      if (to && to !== h.n[i] && !used.has(i)) {
        if (h.n.includes(to)) throw Error('name already used: ' + to);
        h.rename(i, to);
      }
    }
  for (let k = 0, c = rows().length; k < c; k++) {
    let r = rows()[k];
    const to = map.get(r.name);
    if (!to || to === r.name) continue;
    const i = h.name(to);
    r = rows()[k];
    h.a.writeUInt32LE(i, r.q);
    h.a.writeInt32LE(0, r.q + 4);
  }
  return h.a;
}

// ---------- material instances (unversioned properties): numbers, colours and textures set by name ----------
const GUID = {
  'Roughness Add': '3bd55d08e0e2cb4f8f728a4ed5b3f8c1',
  'Metallic Add': 'efc2834f9480df438cba2ebf87e640ad',
  Specular: 'a6c85fc9d0ba834781661d8d544f9d45',
  'Emissive Texture': 'b12e05ab1faac74ba979d16d61f05267',
  'Emissive Texture Intensity': '46a46b1f4737554e9550782e7a86ffee',
  MetallicRoughnessOcclusionSpecularTexture: 'bdf2d74e03dbdd43bc212a8623c11034',
  'Base Texture': '871b745a18e16a4cbf5ea2bbcdded561',
};

function entry(x, o, n, z) {
  const s = o;
  if (o + 20 > x.length) return null;
  const h = x.readUInt16LE(o);
  if ((h & ~0x80) !== 0x700) return null;
  o += 2;
  let m = 0;
  if (h & 0x80) m = x[o++];
  if (m & 1 || x.readUInt16LE(o) !== 0x700) return null;
  o += 2;
  const i = x.readUInt32LE(o);
  if (i >= n.length || x.readInt32LE(o + 4) < 0) return null;
  const num = x.readInt32LE(o + 4);
  o += 8;
  if (x[o] !== 2 || x.readInt32LE(o + 1) !== -1) return null;
  o += 5;
  const val = m & 2 ? Buffer.alloc(z) : x.subarray(o, (o += z)),
    guid = m & 4 ? Buffer.alloc(16) : x.subarray(o, (o += 16));
  return {
    at: s,
    end: o,
    name: n[i] + (num ? '_' + (num - 1) : ''),
    i,
    num,
    val: Buffer.from(val),
    guid: Buffer.from(guid),
  };
}

const pack = (e) => {
  const zv = e.val.every((b) => !b),
    zg = e.guid.every((b) => !b),
    h = Buffer.alloc(2);
  h.writeUInt16LE(0x700 | (zv || zg ? 0x80 : 0));
  const m = Buffer.alloc(15);
  m.writeUInt16LE(0x700);
  m.writeUInt32LE(e.i, 2);
  m.writeInt32LE(e.num, 6);
  m[10] = 2;
  m.writeInt32LE(-1, 11);
  return Buffer.concat([
    h,
    zv || zg ? Buffer.from([(zv ? 2 : 0) | (zg ? 4 : 0)]) : Buffer.alloc(0),
    m,
    zv ? Buffer.alloc(0) : e.val,
    zg ? Buffer.alloc(0) : e.guid,
  ]);
};

function run(x, o, n, z) {
  const c = x.readInt32LE(o);
  if (c < 1 || c > 200) return null;
  const L = [];
  let q = o + 4;
  for (let i = 0; i < c; i++) {
    const e = entry(x, q, n, z);
    if (!e) return null;
    L.push(e);
    q = e.end;
  }
  return { at: o, end: q, list: L, z };
}

// the value lists in file order; the one holding references to textures is "tex"
function lists(x, n, isTex) {
  const out = [];
  let o = 0;
  for (; o < Math.min(2000, x.length - 24); o++) {
    const r = run(x, o, n, 4);
    if (r) {
      out.push(r);
      break;
    }
  }
  if (!out.length) return null;
  for (;;) {
    const q = out[out.length - 1].end;
    if (q + 24 > x.length) break;
    const r4 = run(x, q, n, 4),
      r =
        r4 && r4.list.every((e) => !e.val.readInt32LE() || isTex(e.val.readInt32LE()))
          ? r4
          : run(x, q, n, 16);
    if (!r) break;
    out.push(r);
  }
  const tex = out.find(
    (r) => r.z === 4 && r !== out[0] && r.list.some((e) => isTex(e.val.readInt32LE())),
  );
  const num = out[0].list.some((e) => isTex(e.val.readInt32LE())) ? null : out[0];
  return { num, tex: tex || (num ? null : out[0]), vec: out.find((r) => r.z === 16) || null };
}

const flagsOk = (a) => !!(parseInt(names(a).flags, 16) & 0x2000);
function readMat(a, x) {
  if (!flagsOk(a)) return null;
  const h = new Header(a),
    I = h.imports(),
    L = lists(x, h.n, (v) => v < 0 && -v <= I.length && /^Texture/.test(I[-v - 1].cls));
  if (!L) return null;
  const num = {},
    tex = {};
  if (L.num) for (const e of L.num.list) num[e.name] = e.val.readFloatLE();
  if (L.tex)
    for (const e of L.tex.list) {
      const v = e.val.readInt32LE();
      if (v < 0) {
        const i = I[-v - 1];
        tex[e.name] = i.outer < 0 ? I[-i.outer - 1].name : null;
      }
    }
  return { num, tex, ok: !!(L.num && L.tex && h.v('ExportCount') === 1) };
}

// set {num:{name:value}, tex:{name:'/Game/...'}} on a material instance; adds the ones it does not have yet
function editMat(a, x, { num = {}, tex = {} }) {
  const h = new Header(a),
    isT = () => {
      const I = h.imports();
      return (v) => v < 0 && -v <= I.length && /^Texture/.test(I[-v - 1].cls);
    };
  const put = (which, name, val) => {
    const i = h.name(name),
      L = lists(x, h.n, isT()),
      r = L && L[which];
    if (!r) throw Error('This material cannot take that setting.');
    let e = r.list.find((e) => e.name === name);
    if (e) e.val = val;
    else {
      if (!GUID[name]) throw Error('unknown setting ' + name);
      r.list.push({ i, num: 0, val, guid: Buffer.from(GUID[name], 'hex') });
    }
    const c = Buffer.alloc(4);
    c.writeInt32LE(r.list.length);
    x = Buffer.concat([x.subarray(0, r.at), c, ...r.list.map(pack), x.subarray(r.end)]);
  };
  for (const [k, p] of Object.entries(tex)) {
    const nm = p.split('/').pop(),
      I = h.imports();
    let k0 = I.findIndex(
        (i) => i.cls === 'Texture2D' && i.name === nm && i.outer < 0 && I[-i.outer - 1].name === p,
      ),
      ref = -(k0 + 1);
    if (k0 < 0) {
      const o = h.addImport('/Script/CoreUObject', 'Package', 0, p);
      ref = h.addImport('/Script/Engine', 'Texture2D', o, nm);
      h.needs(ref);
    }
    const b = Buffer.alloc(4);
    b.writeInt32LE(ref);
    put('tex', k, b);
  }
  for (const [k, v] of Object.entries(num)) {
    const b = Buffer.alloc(4);
    b.writeFloatLE(v);
    put('num', k, b);
  }
  return { a: h.a, x };
}

module.exports = { Header, renameAll, readMat, editMat };
