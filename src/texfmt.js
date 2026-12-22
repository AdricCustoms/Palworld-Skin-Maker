// cooked UE5.1 Texture2D: locate every mip, decode to RGBA8, encode back in place (same size and format)
const zlib = require('zlib');
const BPB = { PF_DXT1: 8, PF_DXT5: 16, PF_BC5: 16, PF_B8G8R8A8: 0 };
function parseTex(x, ub) {
  const s = x.toString('latin1'),
    m = /PF_[A-Za-z0-9_]+\0/.exec(s);
  if (!m) throw Error('not a cooked texture');
  const fmt = m[0].slice(0, -1);
  let o = m.index + m[0].length;
  const first = x.readInt32LE(o),
    n = x.readInt32LE(o + 4);
  o += 8;
  if (first !== 0 || n < 1 || n > 16) throw Error('unexpected mip table');
  const mips = [];
  for (let i = 0; i < n; i++) {
    const fl = x.readUInt32LE(o),
      len = x.readInt32LE(o + 8),
      off = Number(x.readBigInt64LE(o + 12));
    o += 20;
    let buf, at;
    if (fl & 0x40) {
      buf = 'uexp';
      at = o;
      o += len;
    } else if (fl & 0x100) {
      buf = 'ubulk';
      at = off;
      if (!ub || at < 0 || at + len > ub.length) throw Error('mip ' + i + ' is outside the .ubulk');
    } else throw Error('mip storage 0x' + fl.toString(16));
    const w = x.readInt32LE(o),
      h = x.readInt32LE(o + 4);
    o += 12;
    const e = expect(fmt, w, h);
    if (e !== null && e !== len) throw Error(`mip ${i} size ${len}, expected ${e}`);
    mips.push({ w, h, buf, at, len });
  }
  return { fmt, mips, ok: fmt in BPB };
}

const expect = (f, w, h) =>
  !(f in BPB)
    ? null
    : BPB[f]
      ? Math.max(1, Math.ceil(w / 4)) * Math.max(1, Math.ceil(h / 4)) * BPB[f]
      : w * h * 4;
const mipData = (t, i, x, ub) => {
  const m = t.mips[i];
  return (m.buf === 'uexp' ? x : ub).subarray(m.at, m.at + m.len);
};

function color(d, o, out, four) {
  const a = d[o] | (d[o + 1] << 8),
    b = d[o + 2] | (d[o + 3] << 8);
  const e = (v, k) => {
    const r = v >> 11,
      g = (v >> 5) & 63,
      l = v & 31;
    out[k] = (r << 3) | (r >> 2);
    out[k + 1] = (g << 2) | (g >> 4);
    out[k + 2] = (l << 3) | (l >> 2);
    out[k + 3] = 255;
  };
  e(a, 0);
  e(b, 4);
  for (let c = 0; c < 3; c++)
    if (a > b || four) {
      out[8 + c] = ((2 * out[c] + out[4 + c] + 1) / 3) | 0;
      out[12 + c] = ((out[c] + 2 * out[4 + c] + 1) / 3) | 0;
    } else {
      out[8 + c] = (out[c] + out[4 + c]) >> 1;
      out[12 + c] = 0;
    }
  out[11] = 255;
  out[15] = a > b || four ? 255 : 0;
}

function ramp(a, b, out) {
  out[0] = a;
  out[1] = b;
  if (a > b) for (let i = 1; i < 7; i++) out[i + 1] = (((7 - i) * a + i * b + 3) / 7) | 0;
  else {
    for (let i = 1; i < 5; i++) out[i + 1] = (((5 - i) * a + i * b + 2) / 5) | 0;
    out[6] = 0;
    out[7] = 255;
  }
}

function decode(fmt, d, w, h) {
  const o = Buffer.alloc(w * h * 4);
  if (fmt === 'PF_B8G8R8A8') {
    for (let i = 0; i < w * h * 4; i += 4) {
      o[i] = d[i + 2];
      o[i + 1] = d[i + 1];
      o[i + 2] = d[i];
      o[i + 3] = d[i + 3];
    }
    return o;
  }
  const bs = BPB[fmt];
  if (!bs) throw Error('texture format ' + fmt + ' cannot be shown yet');
  const P = new Uint8Array(16),
    A = new Uint8Array(8),
    B = new Uint8Array(8);
  let q = 0;
  const six = (k, i) => {
    const bit = i * 3,
      by = k + 2 + (bit >> 3),
      v = (d[by] | (bit >> 3 < 5 ? d[by + 1] << 8 : 0)) >> (bit & 7);
    return v & 7;
  };
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4, q += bs) {
      if (fmt === 'PF_BC5') {
        ramp(d[q], d[q + 1], A);
        ramp(d[q + 8], d[q + 9], B);
      } else {
        color(d, q + (bs === 16 ? 8 : 0), P, bs === 16);
        if (bs === 16) ramp(d[q], d[q + 1], A);
      }
      for (let j = 0; j < 4 && y + j < h; j++)
        for (let i = 0; i < 4 && x + i < w; i++) {
          const k = j * 4 + i,
            t = ((y + j) * w + x + i) * 4;
          if (fmt === 'PF_BC5') {
            const r = A[six(q, k)],
              g = B[six(q + 8, k)],
              nx = r / 127.5 - 1,
              ny = g / 127.5 - 1;
            o[t] = r;
            o[t + 1] = g;
            o[t + 2] = Math.round((Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) + 1) * 127.5);
            o[t + 3] = 255;
          } else {
            const c = ((d[q + (bs === 16 ? 12 : 4) + j] >> (i * 2)) & 3) * 4;
            o[t] = P[c];
            o[t + 1] = P[c + 1];
            o[t + 2] = P[c + 2];
            o[t + 3] = bs === 16 ? A[six(q, k)] : P[c + 3];
          }
        }
    }
  return o;
}

const R5 = (v) => ((v * 31) / 255 + 0.5) | 0,
  R6 = (v) => ((v * 63) / 255 + 0.5) | 0;
function encColor(px, out, o) {
  let mr = 0,
    mg = 0,
    mb = 0;
  for (let i = 0; i < 64; i += 4) {
    mr += px[i];
    mg += px[i + 1];
    mb += px[i + 2];
  }
  mr /= 16;
  mg /= 16;
  mb /= 16;
  let rr = 0,
    rg = 0,
    rb = 0,
    gg = 0,
    gb = 0,
    bb = 0;
  for (let i = 0; i < 64; i += 4) {
    const r = px[i] - mr,
      g = px[i + 1] - mg,
      b = px[i + 2] - mb;
    rr += r * r;
    rg += r * g;
    rb += r * b;
    gg += g * g;
    gb += g * b;
    bb += b * b;
  }
  let ax = rr >= gg && rr >= bb ? [rr, rg, rb] : gg >= bb ? [rg, gg, gb] : [rb, gb, bb],
    [x, y, z] = ax;
  for (let k = 0; k < 4; k++) {
    const l = Math.hypot(x, y, z) || 1;
    x /= l;
    y /= l;
    z /= l;
    const a = rr * x + rg * y + rb * z,
      b = rg * x + gg * y + gb * z,
      c = rb * x + gb * y + bb * z;
    x = a;
    y = b;
    z = c;
  }
  const l = Math.hypot(x, y, z);
  if (l) {
    x /= l;
    y /= l;
    z /= l;
  }
  let lo = 1e9,
    hi = -1e9;
  for (let i = 0; i < 64; i += 4) {
    const t = (px[i] - mr) * x + (px[i + 1] - mg) * y + (px[i + 2] - mb) * z;
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  let e = [mr + x * hi, mg + y * hi, mb + z * hi, mr + x * lo, mg + y * lo, mb + z * lo];
  let best = 1e18,
    ba = 0,
    bc = 0,
    bi = 0;
  const c8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v),
    P = new Uint8Array(16),
    t = new Uint8Array(4),
    W = [1, 0, 2 / 3, 1 / 3];
  for (let it = 0; it < 3; it++) {
    let a = (R5(c8(e[0])) << 11) | (R6(c8(e[1])) << 5) | R5(c8(e[2])),
      b = (R5(c8(e[3])) << 11) | (R6(c8(e[4])) << 5) | R5(c8(e[5]));
    if (a < b) [a, b] = [b, a];
    t[0] = a;
    t[1] = a >> 8;
    t[2] = b;
    t[3] = b >> 8;
    color(t, 0, P, true);
    let err = 0,
      idx = 0,
      A = 0,
      B = 0,
      C = 0;
    const X = [0, 0, 0],
      Y = [0, 0, 0];
    for (let i = 0; i < 16; i++) {
      const r = px[i * 4],
        g = px[i * 4 + 1],
        bl = px[i * 4 + 2];
      let bd = 1e9,
        s = 0;
      for (let k = 0; k < (a === b ? 1 : 4); k++) {
        const p = k * 4,
          d = (r - P[p]) ** 2 + (g - P[p + 1]) ** 2 + (bl - P[p + 2]) ** 2;
        if (d < bd) {
          bd = d;
          s = k;
        }
      }
      err += bd;
      idx |= s << (i * 2);
      const w = W[s],
        v = 1 - w;
      A += w * w;
      B += w * v;
      C += v * v;
      X[0] += w * r;
      X[1] += w * g;
      X[2] += w * bl;
      Y[0] += v * r;
      Y[1] += v * g;
      Y[2] += v * bl;
    }
    if (err < best) {
      best = err;
      ba = a;
      bc = b;
      bi = idx >>> 0;
    } else break;
    const D = A * C - B * B;
    if (Math.abs(D) < 1e-9 || !err) break;
    e = [0, 1, 2]
      .map((k) => (C * X[k] - B * Y[k]) / D)
      .concat([0, 1, 2].map((k) => (A * Y[k] - B * X[k]) / D));
  }
  out.writeUInt16LE(ba, o);
  out.writeUInt16LE(bc, o + 2);
  out.writeUInt32LE(bi, o + 4);
}

function encAlpha(px, c, out, o) {
  let lo = 255,
    hi = 0;
  for (let i = c; i < 64; i += 4) {
    if (px[i] < lo) lo = px[i];
    if (px[i] > hi) hi = px[i];
  }
  out[o] = hi;
  out[o + 1] = lo;
  const P = new Uint8Array(8);
  ramp(hi, lo, P);
  let v = 0n;
  for (let i = 0; i < 16; i++) {
    let b = 0,
      bd = 999;
    if (hi > lo)
      for (let k = 0; k < 8; k++) {
        const d = Math.abs(px[i * 4 + c] - P[k]);
        if (d < bd) {
          bd = d;
          b = k;
        }
      }
    v |= BigInt(b) << BigInt(i * 3);
  }
  for (let k = 0; k < 6; k++) out[o + 2 + k] = Number((v >> BigInt(k * 8)) & 255n);
}

function encode(fmt, p, w, h) {
  if (fmt === 'PF_B8G8R8A8') {
    const o = Buffer.alloc(w * h * 4);
    for (let i = 0; i < o.length; i += 4) {
      o[i] = p[i + 2];
      o[i + 1] = p[i + 1];
      o[i + 2] = p[i];
      o[i + 3] = p[i + 3];
    }
    return o;
  }
  const bs = BPB[fmt],
    o = Buffer.alloc(expect(fmt, w, h)),
    b = new Uint8Array(64);
  let q = 0;
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4, q += bs) {
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++) {
          const s = (Math.min(y + j, h - 1) * w + Math.min(x + i, w - 1)) * 4,
            t = (j * 4 + i) * 4;
          b[t] = p[s];
          b[t + 1] = p[s + 1];
          b[t + 2] = p[s + 2];
          b[t + 3] = p[s + 3];
        }
      if (fmt === 'PF_DXT1') encColor(b, o, q);
      else if (fmt === 'PF_DXT5') {
        encAlpha(b, 3, o, q);
        encColor(b, o, q + 8);
      } else {
        encAlpha(b, 0, o, q);
        encAlpha(b, 1, o, q + 8);
      }
    }
  return o;
}

function resize(p, w, h, W, H) {
  if (w === W && h === H) return p;
  const o = Buffer.alloc(W * H * 4);
  if (W <= w && H <= h) {
    for (let y = 0; y < H; y++) {
      const y0 = Math.floor((y * h) / H),
        y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / H));
      for (let x = 0; x < W; x++) {
        const x0 = Math.floor((x * w) / W),
          x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / W)),
          s = [0, 0, 0, 0];
        let n = 0;
        for (let j = y0; j < y1; j++)
          for (let i = x0; i < x1; i++) {
            const k = (j * w + i) * 4;
            for (let c = 0; c < 4; c++) s[c] += p[k + c];
            n++;
          }
        for (let c = 0; c < 4; c++) o[(y * W + x) * 4 + c] = s[c] / n + 0.5;
      }
    }
    return o;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(w - 1, ((x + 0.5) * w) / W - 0.5)),
        fy = Math.max(0, Math.min(h - 1, ((y + 0.5) * h) / H - 0.5)),
        x0 = fx | 0,
        y0 = fy | 0,
        x1 = Math.min(w - 1, x0 + 1),
        y1 = Math.min(h - 1, y0 + 1),
        u = fx - x0,
        v = fy - y0;
      for (let c = 0; c < 4; c++)
        o[(y * W + x) * 4 + c] =
          (p[(y0 * w + x0) * 4 + c] * (1 - u) + p[(y0 * w + x1) * 4 + c] * u) * (1 - v) +
          (p[(y1 * w + x0) * 4 + c] * (1 - u) + p[(y1 * w + x1) * 4 + c] * u) * v +
          0.5;
    }
  return o;
}

// put new pixels (any size) into a copy of the texture, every mip
function replace(t, x, ub, p, w, h) {
  const ux = Buffer.from(x),
    u2 = ub ? Buffer.from(ub) : null;
  let cur = resize(p, w, h, t.mips[0].w, t.mips[0].h),
    cw = t.mips[0].w,
    ch = t.mips[0].h;
  for (const m of t.mips) {
    cur = resize(cur, cw, ch, m.w, m.h);
    cw = m.w;
    ch = m.h;
    encode(t.fmt, cur, cw, ch).copy(m.buf === 'uexp' ? ux : u2, m.at);
  }
  return { uexp: ux, ubulk: u2 };
}
const T = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

const chunk = (t, d) => {
  const b = Buffer.alloc(d.length + 12);
  b.writeUInt32BE(d.length);
  b.write(t, 4, 'latin1');
  d.copy(b, 8);
  let c = -1;
  for (let i = 4; i < d.length + 8; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8);
  b.writeUInt32BE((c ^ -1) >>> 0, d.length + 8);
  return b;
};

function toPng(p, w, h) {
  const r = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) p.copy(r, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const H = Buffer.alloc(13);
  H.writeUInt32BE(w);
  H.writeUInt32BE(h, 4);
  H[8] = 8;
  H[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', H),
    chunk('IDAT', zlib.deflateSync(r, { level: 4 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function fromPng(b) {
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) throw Error('That is not a PNG file.');
  let o = 8,
    id = [],
    w,
    h,
    ct,
    pal,
    trn;
  while (o + 8 <= b.length) {
    const l = b.readUInt32BE(o),
      t = b.toString('latin1', o + 4, o + 8),
      d = b.subarray(o + 8, o + 8 + l);
    if (t === 'IHDR') {
      w = d.readUInt32BE(0);
      h = d.readUInt32BE(4);
      ct = d[9];
      if (d[8] !== 8 || d[12]) throw Error('Save the PNG as 8 bits per channel, not interlaced.');
      if (w > 8192 || h > 8192) throw Error('The PNG is larger than 8192 pixels.');
    } else if (t === 'PLTE') pal = d;
    else if (t === 'tRNS') trn = d;
    else if (t === 'IDAT') id.push(d);
    o += 12 + l;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct],
    r = zlib.inflateSync(Buffer.concat(id)),
    st = w * ch,
    out = Buffer.alloc(w * h * 4);
  if (r.length < (st + 1) * h) throw Error('The PNG is damaged.');
  for (let y = 0; y < h; y++) {
    const a = y * (st + 1) + 1,
      f = r[a - 1],
      up = a - st - 1;
    for (let i = 0; i < st; i++) {
      const L = i >= ch ? r[a + i - ch] : 0,
        U = y ? r[up + i] : 0,
        C = y && i >= ch ? r[up + i - ch] : 0;
      let p = 0;
      if (f === 1) p = L;
      else if (f === 2) p = U;
      else if (f === 3) p = (L + U) >> 1;
      else if (f === 4) {
        const q = L + U - C,
          pa = Math.abs(q - L),
          pb = Math.abs(q - U),
          pc = Math.abs(q - C);
        p = pa <= pb && pa <= pc ? L : pb <= pc ? U : C;
      }
      r[a + i] = r[a + i] + p;
    }
    for (let x = 0; x < w; x++) {
      const s = a + x * ch,
        t = (y * w + x) * 4;
      if (ct === 3) {
        const k = r[s];
        out[t] = pal[k * 3];
        out[t + 1] = pal[k * 3 + 1];
        out[t + 2] = pal[k * 3 + 2];
        out[t + 3] = trn && k < trn.length ? trn[k] : 255;
      } else if (ch < 3) {
        out[t] = out[t + 1] = out[t + 2] = r[s];
        out[t + 3] = ch === 2 ? r[s + 1] : 255;
      } else {
        out[t] = r[s];
        out[t + 1] = r[s + 1];
        out[t + 2] = r[s + 2];
        out[t + 3] = ch === 4 ? r[s + 3] : 255;
      }
    }
  }
  return { w, h, px: out };
}

module.exports = { parseTex, mipData, decode, encode, replace, resize, toPng, fromPng };
