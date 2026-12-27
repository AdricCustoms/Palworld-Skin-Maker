// the models of installed mods, with the names and pictures their makers gave them (from the mods' PalSchema files). Only reads.
const fs = require('fs'),
  path = require('path'),
  S = require('./skins.js');
const last = (p) => p.split('/').pop(),
  key = (s, p) => (s + '|' + p).toLowerCase();
// JSON as mod makers write it: with comments and trailing commas
function loose(t) {
  t = t.replace(/^\uFEFF/, '');
  try {
    return JSON.parse(t);
  } catch {}
  try {
    return JSON.parse(
      t
        .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s || '')
        .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (m, s) => s || ''),
    );
  } catch {
    return null;
  }
}

function walk(d, n, f) {
  let L;
  try {
    L = fs.readdirSync(d, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of L) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) {
      if (n > 0) walk(p, n - 1, f);
    } else f(p, e.name);
  }
}

const schema = (st) => path.join(st.game, 'Mods/NativeMods/UE4SS/Mods/PalSchema/mods'),
  shop = (st) => path.resolve(st.game, '../../workshop/content/1623730'),
  dirs = (d) => {
    try {
      return fs
        .readdirSync(d, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => path.join(d, e.name));
    } catch {
      return [];
    }
  };
// every pak of other mods: Workshop folders, the game's mod folders and paks inside PalSchema mods. The game keeps copies of Workshop paks, so the same file is listed once
function paks(st) {
  const out = [],
    seen = new Set(),
    ids = new Set(),
    add = (file, name, kind) => {
      const b = path.basename(file);
      let z;
      try {
        z = fs.statSync(file).size;
      } catch {
        return;
      }
      const k = b.toLowerCase() + z;
      if (seen.has(k)) return;
      seen.add(k);
      let id = kind + ':' + b;
      for (let n = 2; ids.has(id); n++) id = kind + ':' + n + ':' + b;
      ids.add(id);
      out.push({ id, name, kind, file });
    },
    isPak = (n) => /\.pak$/i.test(n);
  for (const d of dirs(shop(st))) {
    const L = [];
    walk(d, 5, (p, n) => isPak(n) && L.push(p));
    if (!L.length) continue;
    let nm = path.basename(d);
    try {
      const j = loose(fs.readFileSync(path.join(d, 'Info.json'), 'utf8'));
      nm = String(j.ModName || nm)
        .replace(/\s+/g, ' ')
        .trim();
    } catch {}
    for (const f of L) add(f, nm, 'workshop');
  }
  const P = path.join(st.game, 'Pal/Content/Paks'),
    nice = (n) => n.replace(/(_P)?\.pak$/i, '');
  walk(P, 5, (p, n) => {
    if (
      isPak(n) &&
      path.dirname(p) !== P &&
      !/_99_P\.pak$/.test(n) &&
      !(
        /[\\/]~WorkshopMods[\\/]/i.test(p) &&
        out.some((o) => path.basename(o.file).toLowerCase() === n.toLowerCase())
      )
    )
      add(p, nice(n), 'local');
  });
  // directly in Paks lies the game itself; anything else there is a mod
  try {
    for (const n of fs.readdirSync(P))
      if (isPak(n) && !/^(Pal-|global|pakchunk)/i.test(n)) add(path.join(P, n), nice(n), 'local');
  } catch {}
  for (const d of dirs(schema(st)))
    walk(d, 4, (p, n) => isPak(n) && add(p, path.basename(d), 'local'));
  return out;
}

// ---------- names and pictures ----------
// what the PalSchema files say: blueprint path -> {name, icon, root}
function said(st) {
  if (st.saidAt && Date.now() - st.saidAt < 3e4) return st.said;
  const out = new Map(),
    roots = [...dirs(shop(st)).map((d) => path.join(d, 'PalSchema')), ...dirs(schema(st))];
  for (const root of roots) {
    const files = [],
      pal = new Map(),
      get = (k) => pal.get(k) || pal.set(k, {}).get(k),
      bpOf = (v) => {
        const m = /\/Game\/[^.'"]+/.exec(typeof v === 'string' ? v : JSON.stringify(v) || '');
        return m && S.gp(m[0]);
      },
      put = (bp, name, icon) => {
        if (!bp) return;
        const k = bp.toLowerCase(),
          o = out.get(k) || {};
        out.set(k, { name: o.name || name, icon: o.icon || icon, root: o.icon ? o.root : root });
      },
      str = (v) =>
        typeof v === 'string'
          ? v
          : v && typeof v === 'object'
            ? Object.values(v).map(str).find(Boolean) || ''
            : '';
    walk(root, 5, (p, n) => /\.jsonc?$/i.test(n) && files.push(p));
    const go = (v, k, table, d) => {
      if (!v || d > 6) return;
      const m = /^PAL_NAME_(.+)$/i.exec(k);
      if (m) {
        const s = str(v);
        if (s) get(m[1].toLowerCase()).name = s;
        return;
      }
      if (typeof v !== 'object') return;
      if (v.NormalCharacterClass) {
        const nm = str(v.Name);
        put(bpOf(v.NormalCharacterClass), nm, str(v.IconTexture));
        put(bpOf(v.BossCharacterClass), nm && nm + ' (alpha)', str(v.IconTexture));
        return;
      }
      if (v.BlueprintAssetPath) {
        const o = get(k.toLowerCase());
        o.bp = bpOf(v.BlueprintAssetPath);
        o.name = o.name || str(v.Name);
        if (v.IconAssetPath) o.icon = str(v.IconAssetPath);
      }
      if (/BPClass/i.test(table) && v.BPClass) get(k.toLowerCase()).bp = bpOf(v.BPClass);
      if (/CharacterIcon/i.test(table) && v.Icon) get(k.toLowerCase()).icon = str(v.Icon);
      for (const [a, b] of Object.entries(v)) go(b, a, /^DT_/.test(a) ? a : table, d + 1);
    };
    for (const f of files)
      try {
        if (fs.statSync(f).size < 4e6) go(loose(fs.readFileSync(f, 'utf8')), '', '', 0);
      } catch {}
    for (const o of pal.values()) if (o.bp) put(o.bp, o.name, o.icon);
  }
  st.saidAt = Date.now();
  return (st.said = out);
}

const nameOf = (st, bp) => said(st).get(bp.toLowerCase()) || null;
// a model's picture: a PNG of the mod, or a texture from its pak or the game
function picture(st, s, w) {
  if (!w || !w.icon) return null;
  const m = /^\$resource\/[^/]+\/([^/\\]+)$/i.exec(w.icon);
  if (m) {
    let hit = null;
    walk(path.join(w.root, 'resources'), 3, (p, n) => {
      if (!hit && n.toLowerCase() === m[1].toLowerCase() + '.png') hit = p;
    });
    return hit && { file: hit };
  }
  const g = /\/Game\/[^.'"]+/.exec(w.icon),
    p = g && S.gp(g[0]);
  return p && st.find(s, p) ? { tex: p } : null;
}

// all models of one mod: [{path,name,title,pic}]
function models(st, s) {
  const c = (st.modList = st.modList || new Map()),
    k = st.pak(s),
    stamp = k.m + '|' + k.z;
  let r = c.get(s);
  if (r && r.stamp === stamp && r.at === st.saidAt) return r.list;
  const by = new Map(),
    A = st.assets(s),
    have = new Set(A.map((a) => a.path.toLowerCase()));
  said(st);
  for (const { path: bp } of bps(st, s)) {
    const w = nameOf(st, bp);
    if (!w) continue;
    let m;
    try {
      m = S.meshOf(st, s, bp).toLowerCase();
    } catch {
      continue;
    }
    const o = by.get(m);
    if (have.has(m) && (!o || / \(alpha\)$/.test(o.name || ''))) by.set(m, w);
  }
  const icons = new Map();
  for (const n of k.map.keys()) {
    const m = /\/T_([^/]+)_icon_normal\.uasset$/i.exec(n);
    if (m) icons.set(m[1].toLowerCase(), n.slice(0, -7));
  }
  const ownIcon = (a) =>
    icons.has(a.name.toLowerCase()) ? { tex: icons.get(a.name.toLowerCase()) } : null;
  const list = A.map((a) => {
    const w = by.get(a.path.toLowerCase());
    return { ...a, title: (w && w.name) || null, pic: picture(st, s, w) || ownIcon(a) };
  });
  c.set(s, { stamp, at: st.saidAt, list });
  return list;
}

// the Pal blueprints in a mod, and the game folder of the Pal each belongs to. A mod may keep them in a folder of its own; then the class they build on tells
function bps(st, s) {
  const c = (st.modBps = st.modBps || new Map()),
    k = st.pak(s),
    stamp = k.m + '|' + k.z,
    r = c.get(s);
  if (r && r.stamp === stamp) return r.list;
  const list = [],
    home = /^Pal\/Content\/Pal\/Blueprint\/Character\/Monster\/PalActorBP\//;
  for (const n of k.map.keys()) {
    if (!/\/BP_[^/]+\.uasset$/.test(n) || /PartBase|Shooter|Summon|Otomo|Funnel/i.test(last(n)))
      continue;
    const p = n.slice(0, -7);
    if (home.test(p)) {
      list.push({ path: p, dir: path.posix.dirname(p) });
      continue;
    }
    try {
      let q = p;
      for (let i = 0; i < 6 && q && !home.test(q); i++) q = S.parentOf(st, s, q);
      if (q && home.test(q)) list.push({ path: p, dir: path.posix.dirname(q) });
    } catch {}
  }
  c.set(s, { stamp, list });
  return list;
}

// how many looks from other mods each Pal folder has
function looks(st) {
  const c = new Map();
  for (const s of st.sources())
    if (s.kind === 'workshop' || s.kind === 'local')
      try {
        for (const b of bps(st, s.id))
          if (!/boss/i.test(last(b.path))) {
            const d = b.dir.toLowerCase();
            c.set(d, (c.get(d) || 0) + 1);
          }
      } catch {}
  return c;
}

// what a new skin can start from, one entry for each model of a mod: [{src, from, kind, bp, dir, path, title, pic}]
function starts(st) {
  const out = [];
  for (const s of st.sources()) {
    if (s.kind !== 'workshop' && s.kind !== 'local') continue;
    try {
      const own = new Map(models(st, s.id).map((m) => [m.path.toLowerCase(), m])),
        seen = new Set(),
        // the plain version of a look has the shortest name
        L = bps(st, s.id)
          .filter((b) => !/boss/i.test(last(b.path)))
          .sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path));
      for (const b of L) {
        let mesh;
        try {
          mesh = S.meshOf(st, s.id, b.path);
        } catch {
          continue;
        }
        const m = own.get(mesh.toLowerCase()),
          w = nameOf(st, b.path);
        // a look on the game's own model differs only in its colors, so each of those counts
        const k = b.dir.toLowerCase() + '|' + (m ? mesh : (w && w.name) || b.path).toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({
          src: s.id,
          from: s.name,
          kind: s.kind,
          bp: b.path,
          dir: b.dir.toLowerCase(),
          path: mesh,
          title:
            (w && w.name) ||
            (m && m.title) ||
            last(b.path).replace(/^BP_/, '').replace(/_/g, ' '),
          pic: m && m.pic ? s.id : null, // the mod that has the picture
        });
      }
    } catch {}
  }
  // a mod can use the model of another mod: then that mod's picture fits
  for (const o of out)
    if (!o.pic) o.pic = (out.find((q) => q.pic && q.path === o.path) || o).pic;
  return out.sort((a, b) => a.from.localeCompare(b.from) || a.title.localeCompare(b.title));
}

module.exports = { starts, bps, looks, paks, models, nameOf, loose, key };
