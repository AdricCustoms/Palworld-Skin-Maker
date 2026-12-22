// write an uncompressed UE5 pak (v11) from [name, buffer] pairs; names are relative to Pal/Content/Pal/. Footer copied from an existing pak.
const fs = require('fs'),
  crypto = require('crypto'),
  path = require('path'),
  { open } = require('./pak.js');
const sha = (b) => crypto.createHash('sha1').update(b).digest();
function writePak(files, OUT, templateFooter, mount = '../../../Pal/Content/Pal/') {
  const F = [...files].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const TF = templateFooter;
  const seed = crypto.randomBytes(4).readUInt32LE(0);
  const fnv = (s) => {
    let h = (0xcbf29ce484222325n + BigInt(seed)) & 0xffffffffffffffffn;
    for (const c of Buffer.from(s.toLowerCase(), 'utf16le')) {
      h ^= BigInt(c);
      h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
    }
    return h;
  };
  const fstr = (s) => {
    const b = Buffer.alloc(4 + s.length + 1);
    b.writeInt32LE(s.length + 1);
    b.write(s, 4, 'latin1');
    return b;
  };
  const u32 = (v) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v);
    return b;
  };
  const parts = [],
    enc = [];
  let pos = 0;
  for (const [n, d] of F) {
    const h = Buffer.alloc(53);
    h.writeBigUInt64LE(BigInt(d.length), 8);
    h.writeBigUInt64LE(BigInt(d.length), 16);
    sha(d).copy(h, 28);
    parts.push(h, d);
    const e = Buffer.alloc(12);
    e.writeUInt32LE((0b111 << 29) >>> 0, 0);
    e.writeUInt32LE(pos, 4);
    e.writeUInt32LE(d.length, 8);
    enc.push(e);
    pos += 53 + d.length;
    if (pos > 0xffffffff) throw Error('pak too big');
  }
  const io = pos,
    E = Buffer.concat(enc);
  const phiB = Buffer.concat([
    u32(F.length),
    ...F.map(([n], i) => {
      const b = Buffer.alloc(12);
      b.writeBigUInt64LE(fnv(n));
      b.writeInt32LE(i * 12, 8);
      return b;
    }),
    Buffer.alloc(4),
  ]);
  const dirs = new Map([['/', []]]);
  F.forEach(([n], i) => {
    const p = n.split('/');
    for (let k = 1; k < p.length; k++) {
      const dn = p.slice(0, k).join('/') + '/';
      if (!dirs.has(dn)) dirs.set(dn, []);
    }
    const dn = p.length > 1 ? p.slice(0, -1).join('/') + '/' : '/';
    dirs.get(dn).push([p[p.length - 1], i * 12]);
  });
  const fdiB = Buffer.concat([
    u32(dirs.size),
    ...[...dirs].flatMap(([dn, fl]) => [
      fstr(dn),
      u32(fl.length),
      ...fl.flatMap(([fn, off]) => {
        const b = Buffer.alloc(4);
        b.writeInt32LE(off);
        return [fstr(fn), b];
      }),
    ]),
  ]);
  const pre = Buffer.concat([
    fstr(mount),
    Buffer.alloc(12),
    Buffer.alloc(40),
    Buffer.alloc(40),
    Buffer.alloc(4),
    E,
    Buffer.alloc(4),
  ]);
  let o = fstr(mount).length;
  pre.writeUInt32LE(F.length, o);
  pre.writeBigUInt64LE(BigInt(seed), o + 4);
  o += 12;
  const phiOff = io + pre.length,
    fdiOff = phiOff + phiB.length;
  pre.writeUInt32LE(1, o);
  pre.writeBigUInt64LE(BigInt(phiOff), o + 4);
  pre.writeBigUInt64LE(BigInt(phiB.length), o + 12);
  sha(phiB).copy(pre, o + 20);
  o += 40;
  pre.writeUInt32LE(1, o);
  pre.writeBigUInt64LE(BigInt(fdiOff), o + 4);
  pre.writeBigUInt64LE(BigInt(fdiB.length), o + 12);
  sha(fdiB).copy(pre, o + 20);
  o += 40;
  pre.writeUInt32LE(E.length, o);
  const ft = Buffer.from(TF);
  if (ft.readUInt32LE(17) !== 0x5a6f12e1 || ft.readUInt32LE(21) !== 11) throw Error('pak footer');
  ft.writeBigUInt64LE(BigInt(io), 25);
  ft.writeBigUInt64LE(BigInt(pre.length), 33);
  sha(pre).copy(ft, 41);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const tmp = OUT + '.new';
  fs.writeFileSync(tmp, Buffer.concat([...parts, pre, phiB, fdiB, ft]));
  // check every file reads back the same before replacing the old pak
  const p = open(tmp);
  let ok = p.info.mount === mount && p.files.size === F.length;
  for (const [n, d] of F) {
    if (!ok) break;
    const r = p.read(n);
    ok = !!r && r.equals(d);
  }
  p.close();
  if (!ok) {
    fs.rmSync(tmp);
    throw Error('the new pak did not verify; the old pak was kept');
  }
  fs.renameSync(tmp, OUT);
  return { files: F.length, dirs: dirs.size, bytes: fs.statSync(OUT).size };
}

module.exports = { writePak };
