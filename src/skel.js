// exact reader/writer for cooked UE5.1 skeletal meshes (USkeletalMesh render data). No mappings needed: the property
// block in front is kept as raw bytes, and the start of the binary part is found by parsing it completely.
class Rd {
  constructor(b, o = 0) {
    this.b = b;
    this.o = o;
  }
  need(n) {
    if (n < 0 || this.o + n > this.b.length) throw Error('eof @' + this.o);
  }
  u8() {
    this.need(1);
    return this.b[this.o++];
  }
  u16() {
    this.need(2);
    const v = this.b.readUInt16LE(this.o);
    this.o += 2;
    return v;
  }
  i32() {
    this.need(4);
    const v = this.b.readInt32LE(this.o);
    this.o += 4;
    return v;
  }
  u32() {
    this.need(4);
    const v = this.b.readUInt32LE(this.o);
    this.o += 4;
    return v;
  }
  bool() {
    const v = this.u32();
    if (v > 1) throw Error('bool ' + v + ' @' + (this.o - 4));
    return v;
  }
  raw(n) {
    this.need(n);
    const v = this.b.subarray(this.o, this.o + n);
    this.o += n;
    return v;
  }
  count(max = 5e6) {
    const n = this.i32();
    if (n < 0 || n > max) throw Error('count ' + n + ' @' + (this.o - 4));
    return n;
  }
  bulk(size) {
    const s = this.i32(),
      n = this.count(1e8);
    if (size && s !== size) throw Error('elem size ' + s + ' != ' + size + ' @' + (this.o - 8));
    if (s < 0 || s > 64) throw Error('elem size ' + s);
    return { s, n, d: this.raw(s * n) };
  }
}
class Wr {
  constructor() {
    this.p = [];
  }
  u8(v) {
    this.p.push(Buffer.from([v]));
  }
  u16(v) {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(v);
    this.p.push(b);
  }
  i32(v) {
    const b = Buffer.alloc(4);
    b.writeInt32LE(v);
    this.p.push(b);
  }
  u32(v) {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v >>> 0);
    this.p.push(b);
  }
  raw(b) {
    this.p.push(b);
  }
  bulk(x) {
    this.i32(x.s);
    this.i32(x.n);
    this.raw(x.d);
  }
  done() {
    return Buffer.concat(this.p);
  }
}

function section(r) {
  const s = {};
  s.strip = r.raw(2);
  if (s.strip[0] > 3) throw Error('section strip');
  s.mat = r.u16();
  s.base = r.u32();
  s.tris = r.u32();
  s.recompute = r.bool();
  s.maskCh = r.u8();
  s.shadow = r.bool();
  s.rt = r.bool();
  s.baseVert = r.u32();
  s.cloth = [];
  for (let i = r.count(16); i > 0; i--) s.cloth.push(r.raw(r.count() * 64 + 0));
  s.boneMap = [];
  for (let i = r.count(65536); i > 0; i--) s.boneMap.push(r.u16());
  s.verts = r.i32();
  s.maxInf = r.i32();
  if (s.maxInf < 0 || s.maxInf > 12) throw Error('influences ' + s.maxInf);
  s.clothing = r.raw(2 + 16 + 4);
  s.dup = r.raw(r.count() * 4);
  s.dupIdx = r.raw(r.count() * 8);
  s.disabled = r.bool();
  return s;
}

function wSection(w, s) {
  w.raw(s.strip);
  w.u16(s.mat);
  w.u32(s.base);
  w.u32(s.tris);
  w.u32(s.recompute);
  w.u8(s.maskCh);
  w.u32(s.shadow);
  w.u32(s.rt);
  w.u32(s.baseVert);
  w.i32(s.cloth.length);
  for (const c of s.cloth) {
    w.i32(c.length / 64);
    w.raw(c);
  }
  w.i32(s.boneMap.length);
  for (const b of s.boneMap) w.u16(b);
  w.i32(s.verts);
  w.i32(s.maxInf);
  w.raw(s.clothing);
  w.i32(s.dup.length / 4);
  w.raw(s.dup);
  w.i32(s.dupIdx.length / 8);
  w.raw(s.dupIdx);
  w.u32(s.disabled);
}

function lod(r, hasCol) {
  const l = { at: r.o };
  l.strip = r.raw(2);
  l.cookedOut = r.bool();
  l.inlined = r.bool();
  l.req = [];
  for (let i = r.count(65536); i > 0; i--) l.req.push(r.u16());
  l.sections = [];
  if (l.strip[0] & 2 || l.cookedOut) return l;
  for (let i = r.count(64); i > 0; i--) l.sections.push(section(r));
  l.active = [];
  for (let i = r.count(65536); i > 0; i--) l.active.push(r.u16());
  l.bufSize = r.u32();
  if (!l.inlined) throw Error('streamed LOD');
  l.sStrip = r.raw(2);
  l.idxSize = r.u8();
  if (l.idxSize !== 2 && l.idxSize !== 4) throw Error('index size ' + l.idxSize);
  l.idx = r.bulk(l.idxSize);
  l.posStride = r.i32();
  l.n = r.i32();
  if (l.posStride !== 12) throw Error('pos stride ' + l.posStride);
  l.pos = r.bulk(12);
  l.vStrip = r.raw(2);
  l.uvs = r.i32();
  if (l.uvs < 1 || l.uvs > 4) throw Error('uv sets ' + l.uvs);
  if (r.i32() !== l.n) throw Error('vert count');
  l.fullUV = r.bool();
  l.hiTan = r.bool();
  l.tan = r.bulk(l.hiTan ? 16 : 8);
  l.uv = r.bulk(l.fullUV ? 8 : 4);
  l.wStrip = r.raw(2);
  l.varBones = r.bool();
  l.maxInf = r.i32();
  l.numBones = r.i32();
  if (r.i32() !== l.n) throw Error('weight verts');
  l.bone16 = r.bool();
  l.w = r.bulk(1);
  l.lStrip = r.raw(2);
  l.lookN = r.i32();
  l.look = r.bulk(4);
  l.hasCol = hasCol;
  if (hasCol) {
    l.cStrip = r.raw(2);
    l.cStride = r.i32();
    l.cN = r.i32();
    if (l.cN > 0) {
      if (l.cN !== l.n) throw Error('colours @' + r.o);
      l.col = r.bulk(4);
    }
  }
  if (l.sections.some((s) => s.cloth.some((c) => c.length))) throw Error('cloth buffer');
  l.extra = [];
  for (let i = 0; i < 2; i++) {
    const c = r.count(1e8);
    if (i === 0 && c) throw Error('skin weight profiles @' + r.o);
    l.extra.push(r.raw(c));
  }
  l.hasMorph = r.bool();
  if (l.hasMorph) {
    const a = r.o;
    r.raw(r.count() * 4);
    const nm = r.count(4096);
    r.raw(nm * 16);
    for (const z of [16, 4, 4]) {
      if (r.count(4096) !== nm) throw Error('morph @' + r.o);
      r.raw(nm * z);
    }
    r.raw(12);
    l.morph = r.b.subarray(a, r.o);
  }
  return l;
}

function wLod(w, l) {
  w.raw(l.strip);
  w.u32(l.cookedOut);
  w.u32(l.inlined);
  w.i32(l.req.length);
  for (const b of l.req) w.u16(b);
  if (l.strip[0] & 2 || l.cookedOut) return;
  w.i32(l.sections.length);
  for (const s of l.sections) wSection(w, s);
  w.i32(l.active.length);
  for (const b of l.active) w.u16(b);
  w.u32(l.bufSize);
  w.raw(l.sStrip);
  w.u8(l.idxSize);
  w.bulk(l.idx);
  w.i32(l.posStride);
  w.i32(l.n);
  w.bulk(l.pos);
  w.raw(l.vStrip);
  w.i32(l.uvs);
  w.i32(l.n);
  w.u32(l.fullUV);
  w.u32(l.hiTan);
  w.bulk(l.tan);
  w.bulk(l.uv);
  w.raw(l.wStrip);
  w.u32(l.varBones);
  w.i32(l.maxInf);
  w.i32(l.numBones);
  w.i32(l.n);
  w.u32(l.bone16);
  w.bulk(l.w);
  w.raw(l.lStrip);
  w.i32(l.lookN);
  w.bulk(l.look);
  if (l.hasCol) {
    w.raw(l.cStrip);
    w.i32(l.cStride);
    w.i32(l.cN);
    if (l.cN > 0) w.bulk(l.col);
  }
  for (const e of l.extra) {
    w.i32(e.length);
    w.raw(e);
  }
  w.u32(l.hasMorph);
  if (l.hasMorph) w.raw(l.morph);
}

// d: {x: uexp buffer, names: name map, imports: count}
function bodyAt(x, at, nNames, nImp, hasCol) {
  const r = new Rd(x, at),
    m = { at };
  m.strip = r.raw(2);
  m.bounds = [...Array(7)].map(() => {
    r.need(8);
    const v = x.readDoubleLE(r.o);
    r.o += 8;
    return v;
  });
  m.mats = [];
  for (let i = r.count(64); i > 0; i--) {
    const o = r.o,
      ref = r.i32(),
      nm = r.u32(),
      num = r.i32();
    r.bool();
    r.bool();
    r.bool();
    r.raw(16);
    if (ref > 0 || -ref > nImp || nm >= nNames) throw Error('material');
    m.mats.push({ ref, name: nm, num, at: o });
  }
  m.bones = [];
  const nb = r.count(4096);
  if (!nb) throw Error('no bones');
  for (let i = 0; i < nb; i++) {
    const name = r.u32(),
      num = r.i32(),
      parent = r.i32();
    if (name >= nNames || (parent >= i && i) || parent < -1) throw Error('bone ' + i);
    m.bones.push({ name, num, parent });
  }
  if (r.count(4096) !== nb) throw Error('pose');
  for (let i = 0; i < nb; i++) {
    r.need(80);
    const v = [...Array(10)].map((_, k) => x.readDoubleLE(r.o + k * 8));
    r.o += 80;
    Object.assign(m.bones[i], { q: v.slice(0, 4), t: v.slice(4, 7), s: v.slice(7) });
  }
  if (r.count(4096) !== nb) throw Error('name map');
  r.raw(nb * 12);
  if (!r.bool()) throw Error('not cooked');
  m.lodAt = r.o;
  m.lods = [];
  for (let i = r.count(16); i > 0; i--) m.lods.push(lod(r, hasCol));
  m.tail = r.o;
  r.need(10);
  for (const k of [0, 1]) if (x[m.tail + k] > m.lods.length) throw Error('tail @' + m.tail);
  if (!x[m.tail]) throw Error('tail @' + m.tail);
  return m;
}

function parse(x, nNames, nImp) {
  let err = null,
    far = -1;
  for (let o = 0; o < Math.min(x.length - 300, 200000); o++) {
    if (x[o] > 3 || x[o + 1] > 3) continue;
    const n = x.readInt32LE(o + 58);
    if (n < 0 || n > 64) continue;
    for (const hc of [false, true])
      try {
        const m = bodyAt(x, o, nNames, nImp, hc);
        if (m.lods.length) return m;
      } catch (e) {
        const k = +(/@(\d+)/.exec(e.message) || [0, 0])[1];
        if (k - o > far) {
          far = k - o;
          err = e.message + ' (body ' + o + ')';
        }
      }
  }
  throw Error('no skeletal mesh data: ' + err);
}

function serialize(x, m) {
  const w = new Wr();
  w.raw(x.subarray(0, m.lodAt));
  w.i32(m.lods.length);
  for (const l of m.lods) wLod(w, l);
  w.raw(x.subarray(m.tail));
  return w.done();
}

module.exports = { parse, serialize, Rd, Wr };
