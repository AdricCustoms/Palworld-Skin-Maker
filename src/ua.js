const { R } = require('./pak.js');
exports.names = (b) => {
  const r = new R(b);
  const tag = r.u32(),
    leg = r.i32();
  r.i32();
  const v4 = r.i32();
  let v5 = 0;
  if (leg <= -8) v5 = r.i32();
  const lic = r.i32();
  const ncv = r.i32();
  r.skip(ncv * 20);
  const hs = r.u32();
  const folder = r.str();
  const flags = r.u32();
  const nc = r.u32(),
    no = r.u32();
  const at = r.o;
  const q = new R(b);
  q.o = no;
  const n = [];
  for (let i = 0; i < nc; i++) {
    n.push(q.str());
    q.skip(4);
  }
  return { leg, v4, v5, lic, ncv, hs, folder, flags: flags.toString(16), nc, no, at, end: q.o, n };
};
