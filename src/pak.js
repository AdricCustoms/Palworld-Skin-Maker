const fs = require('fs'),
  zlib = require('zlib'),
  path = require('path');
class R {
  constructor(b) {
    this.b = b;
    this.o = 0;
  }
  u8() {
    return this.b[this.o++];
  }
  u32() {
    const v = this.b.readUInt32LE(this.o);
    this.o += 4;
    return v;
  }
  i32() {
    const v = this.b.readInt32LE(this.o);
    this.o += 4;
    return v;
  }
  u64() {
    const v = Number(this.b.readBigUInt64LE(this.o));
    this.o += 8;
    return v;
  }
  skip(n) {
    this.o += n;
  }
  str() {
    const n = this.i32();
    if (n >= 0) {
      const s = this.b.toString('latin1', this.o, this.o + n - 1);
      this.o += n;
      return n ? s : '';
    }
    const s = this.b.toString('utf16le', this.o, this.o - n * 2 - 2);
    this.o += -n * 2;
    return s;
  }
}

function open(p) {
  const fd = fs.openSync(p, 'r'),
    size = fs.fstatSync(fd).size;
  const rd = (o, n) => {
    const b = Buffer.alloc(n);
    let g = 0;
    while (g < n) {
      const k = fs.readSync(fd, b, g, Math.min(n - g, 1 << 30), o + g);
      if (!k) throw Error('eof');
      g += k;
    }
    return b;
  };
  const f = new R(rd(size - 221, 221));
  f.skip(16);
  const enc = f.u8(),
    magic = f.u32(),
    ver = f.u32(),
    io = f.u64(),
    is = f.u64();
  f.skip(20);
  const comp = [];
  for (let i = 0; i < 5; i++) {
    comp.push(f.b.toString('latin1', f.o, f.o + 32).replace(/\0.*$/s, ''));
    f.o += 32;
  }
  const info = { size, enc, magic: magic.toString(16), ver, io, is, comp };
  if (enc) return { info };
  const r = new R(rd(io, is));
  info.mount = r.str();
  info.count = r.u32();
  info.seed = r.u64();
  let o, s;
  if (r.u32()) {
    r.skip(8 + 8 + 20);
  }
  const hasDir = r.u32();
  o = r.u64();
  s = r.u64();
  r.skip(20);
  const es = r.u32();
  const ent = r.b.subarray(r.o, r.o + es);
  const d = new R(rd(o, s));
  const files = new Map();
  const nd = d.u32();
  for (let i = 0; i < nd; i++) {
    const dn = d.str();
    const nf = d.u32();
    for (let j = 0; j < nf; j++) {
      const fn = d.str();
      files.set((dn === '/' ? '' : dn) + fn, d.i32());
    }
  }
  function entry(off) {
    const e = new R(ent);
    e.o = off;
    const fl = e.u32();
    let bs = fl & 0x3f;
    bs = bs === 0x3f ? e.u32() : bs << 11;
    const bc = (fl >>> 6) & 0xffff,
      en = (fl >>> 22) & 1,
      cm = (fl >>> 23) & 0x3f;
    const g = (b) => ((fl >>> b) & 1 ? e.u32() : e.u64());
    const offset = g(31),
      usize = g(30),
      csize = cm ? g(29) : usize;
    const hdr = 48 + 4 + 1 + (cm ? 4 + 16 * bc : 0) + 0;
    const blocks = [];
    if (cm && bc) {
      let start = 8 + 8 + 8 + 4 + 20 + 4 + 16 * bc + 1 + 4;
      if (bc === 1 && !en) blocks.push([start, start + csize]);
      else
        for (let i = 0; i < bc; i++) {
          const z = e.u32();
          blocks.push([start, start + z]);
          start += en ? (z + 15) & ~15 : z;
        }
    }
    return { offset, usize, csize, cm, method: cm ? comp[cm - 1] : 'None', en, bs, blocks };
  }
  function raw(en) {
    if (!en.cm) return [rd(en.offset + 53, en.usize)];
    return en.blocks.map(([a, b]) => rd(en.offset + a, b - a));
  }
  function read(n) {
    const en = entry(files.get(n));
    const bl = raw(en);
    if (!en.cm) return bl[0];
    if (en.method === 'Zlib') return Buffer.concat(bl.map((b) => zlib.inflateSync(b)));
    throw Error('compressed ' + en.method);
  }
  return { info, files, entry, raw, read, close: () => fs.closeSync(fd) };
}

module.exports = { open, R };
