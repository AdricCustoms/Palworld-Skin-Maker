// read-only access to any Palworld pak: v11 (game and most mods, Oodle/Zlib/none) and the older v3 layout. Returns the
// same interface as pak.js plus read() that understands Oodle. Oodle comes from a DLL already on this PC (FModel's copy).
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  zlib = require('zlib'),
  pak = require('./pak.js');
const { R } = pak;
let dll = null,
  fn = null;
const candidates = () => {
  const h = os.homedir(),
    c = [
      process.env.OODLE_DLL,
      path.join(h, 'Desktop/Palworld Modding/Fmodel/Output/.data/oodle-data-shared.dll'),
      path.join(h, 'Desktop/FModel/Output/.data/oodle-data-shared.dll'),
      path.join(h, 'Downloads/FModel/Output/.data/oodle-data-shared.dll'),
    ];
  return c.filter(Boolean);
};

const findOodle = () => dll || (dll = candidates().find((f) => fs.existsSync(f)) || null);
function oodle(src, n) {
  if (!fn) {
    const f = findOodle();
    if (!f)
      throw Error(
        'This pak is Oodle-compressed and oodle-data-shared.dll was not found. Run FModel once, or set OODLE_DLL to the file.',
      );
    const ffi = require('node:ffi');
    const lib = ffi.dlopen(f, {
      OodleLZ_Decompress: {
        return: 'int64',
        arguments: [
          'pointer',
          'int64',
          'pointer',
          'int64',
          'int32',
          'int32',
          'int32',
          'pointer',
          'int64',
          'pointer',
          'pointer',
          'pointer',
          'int64',
          'int32',
        ],
      },
    });
    const g = lib.functions.OodleLZ_Decompress;
    fn = (s, n) => {
      const out = Buffer.alloc(n),
        b = Buffer.from(s);
      const k = Number(
        g(
          ffi.getRawPointer(b),
          BigInt(b.length),
          ffi.getRawPointer(out),
          BigInt(n),
          1,
          0,
          0,
          0n,
          0n,
          0n,
          0n,
          0n,
          0n,
          3,
        ),
      );
      if (k !== n) throw Error('Oodle returned ' + k + ' of ' + n + ' bytes');
      return out;
    };
  }
  return fn(src, n);
}

const footerVersion = (p) => {
  const fd = fs.openSync(p, 'r');
  try {
    const z = fs.fstatSync(fd).size,
      b = Buffer.alloc(221);
    fs.readSync(fd, b, 0, 221, Math.max(0, z - 221));
    if (b.readUInt32LE(17) === 0x5a6f12e1) return b.readUInt32LE(21);
    if (b.readUInt32LE(221 - 44) === 0x5a6f12e1) return b.readUInt32LE(221 - 40);
    return 0;
  } finally {
    fs.closeSync(fd);
  }
};

function openOld(p) {
  const b = fs.readFileSync(p),
    f = b.length - 44;
  const io = Number(b.readBigUInt64LE(f + 8)),
    r = new R(b);
  r.o = io;
  const mount = r.str(),
    count = r.u32(),
    files = new Map();
  for (let i = 0; i < count; i++) {
    const n = r.str(),
      e = { offset: r.u64(), csize: r.u64(), usize: r.u64(), cm: r.u32() };
    r.skip(20);
    e.blocks = [];
    if (e.cm) for (let k = r.u32(); k > 0; k--) e.blocks.push([r.u64(), r.u64()]);
    e.en = r.u8();
    e.bs = r.u32();
    files.set(n, e);
  }
  return {
    info: { ver: 3, mount, count, size: b.length },
    files,
    close() {},
    read(n) {
      const e = files.get(n);
      if (!e) return null;
      if (e.en) throw Error('encrypted file ' + n);
      if (!e.cm) return b.subarray(e.offset + 53, e.offset + 53 + e.usize);
      if (e.cm !== 1) throw Error('compression ' + e.cm);
      return Buffer.concat(e.blocks.map(([a, z]) => zlib.inflateSync(b.subarray(a, z))));
    },
  };
}

function openAny(p) {
  const v = footerVersion(p);
  if (v === 3) return openOld(p);
  if (v !== 11) throw Error('pak version ' + (v || 'unknown') + ' is not supported');
  const k = pak.open(p),
    raw = k.read;
  if (k.info.enc) throw Error('the pak index is encrypted');
  k.read = (n) => {
    if (!k.files.has(n)) return null;
    const e = k.entry(k.files.get(n));
    if (e.en) throw Error('encrypted file ' + n);
    if (!e.cm) return raw(n);
    const inf =
      e.method === 'Oodle' ? oodle : e.method === 'Zlib' ? (s) => zlib.inflateSync(s) : null;
    if (!inf) throw Error('compression ' + e.method);
    const bs = e.bs || e.usize;
    let left = e.usize;
    return Buffer.concat(
      k.raw(e).map((z) => {
        const m = Math.min(left, bs);
        left -= m;
        return inf(z, m);
      }),
    );
  };
  return k;
}

module.exports = { openAny, findOodle, oodle };
