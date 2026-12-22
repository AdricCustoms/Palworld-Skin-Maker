// new skins: lists the game's Pals and blueprints, and builds a mod that adds a skin next to the original look.
// A skin is a renamed copy of the blueprint chain, the model and whatever materials and textures were changed, plus a PalSchema row.
const fs = require('fs'),
  path = require('path');
const { renameAll } = require('./pkgedit.js'),
  { writePak } = require('./packer.js');
const GAME = 'game:Pal-Windows.pak',
  MON = 'Pal/Content/Pal/Model/Character/Monster/',
  BPS = 'Pal/Content/Pal/Blueprint/Character/Monster/PalActorBP/';
const fail = (m) => {
    const e = Error(m);
    e.user = true;
    throw e;
  },
  gp = (q) => (q && q.startsWith('/Game/') ? 'Pal/Content/' + q.slice(6) : null),
  ug = (p) => '/Game/' + p.slice(12),
  last = (p) => p.split('/').pop();

// the game's names ignore upper and lower case
class NameMap extends Map {
  get(k) {
    return super.get(k.toLowerCase());
  }
  has(k) {
    return super.has(k.toLowerCase());
  }
  set(k, v) {
    return super.set(k.toLowerCase(), v);
  }
}

// ---------- game tables ----------
function fstr(x, o) {
  const n = x.readInt32LE(o);
  return n >= 0
    ? [x.toString('latin1', o + 4, o + 4 + Math.max(0, n - 1)), o + 4 + n]
    : [x.toString('utf16le', o + 4, o + 4 - n * 2 - 2), o + 4 - n * 2];
}

function rowsAt(x, n) {
  for (let o = 8; o < 40; o++) {
    const c = x.readInt32LE(o);
    if (
      c > 20 &&
      c < 20000 &&
      x.readUInt32LE(o + 4) < n &&
      x.readUInt32LE(o + 8) < 1e6 &&
      (x.readUInt16LE(o + 12) & 0xff7f) === 0x0300
    )
      return [o + 4, c];
  }
  fail('The game tables have changed layout, so new skins cannot be made with this game version.');
}

function nameTable(d) {
  const x = d.x,
    out = new Map();
  let [o, c] = rowsAt(x, d.k.n.length);
  for (; c > 0; c--) {
    const y = x.readInt32LE(o + 4),
      k = d.k.n[x.readUInt32LE(o)] + (y ? '_' + (y - 1) : '');
    o += 8;
    const h = x.readUInt16LE(o);
    o += 2;
    if (h & 0x80) {
      o++;
      continue;
    }
    o += 4;
    const t = x.readInt8(o++);
    let s = '';
    if (t === 0) {
      let q;
      [q, o] = fstr(x, o);
      [q, o] = fstr(x, o);
      [s, o] = fstr(x, o);
    } else if (t === -1) {
      if (x.readInt32LE(o)) {
        [s, o] = fstr(x, o + 4);
      } else o += 4;
    } else break;
    out.set(k, s.trim());
  }
  return out;
}

function classTable(d) {
  const x = d.x,
    n = d.k.n,
    out = new Map();
  let [o, c] = rowsAt(x, n.length);
  const nm = (q) => {
    const y = x.readInt32LE(q + 4);
    return n[x.readUInt32LE(q)] + (y ? '_' + (y - 1) : '');
  };
  for (; c > 0 && o + 10 <= x.length; c--) {
    const k = nm(o);
    o += 8;
    const h = x.readUInt16LE(o);
    o += 2;
    if (h & 0x80) {
      o++;
      continue;
    }
    const p = nm(o);
    o += 16;
    const l = x.readInt32LE(o);
    o += 4 + Math.max(0, l);
    out.set(k, p);
  }
  return out;
}

function tables(st) {
  if (st.tab) return st.tab;
  const T = 'Pal/Content/Pal/DataTable/',
    en =
      st.load(GAME, 'Pal/Content/L10N/en/Pal/DataTable/Text/DT_PalNameText_Common') ||
      st.load(GAME, T + 'Text/DT_PalNameText_Common'),
    bp = st.load(GAME, T + 'Character/DT_PalBPClass_Common');
  if (!en || !bp) fail('The game tables were not found in Palworld.');
  return (st.tab = { names: nameTable(en), cls: classTable(bp) });
}

function pals(st) {
  if (st.palList) return st.palList;
  const { names, cls } = tables(st),
    g = st.pak(GAME),
    low = new Map([...cls].map(([k, v]) => [k.toLowerCase(), [k, v]])),
    icon = new Map();
  for (const n of g.map.keys()) {
    const m = /^Pal\/Content\/Pal\/Texture\/PalIcon\/Normal\/T_(.+)_icon_normal\.uasset$/i.exec(n);
    if (m) icon.set(m[1].toLowerCase(), n.slice(0, -7));
  }
  const out = [];
  for (const [k, name] of names) {
    const m = /^PAL_NAME_(.+)$/.exec(k);
    if (!m || !name || /^(en[_ ]text|-|test)/i.test(name)) continue;
    const r = low.get(m[1].toLowerCase());
    if (!r || !/\/PalActorBP\//.test(r[1]) || !g.has(gp(r[1]) + '.uasset')) continue;
    const b = low.get('boss_' + m[1].toLowerCase()),
      boss = b && g.has(gp(b[1]) + '.uasset') ? b[1] : null;
    out.push({ id: r[0], name, normal: r[1], boss, icon: icon.get(r[0].toLowerCase()) || null });
  }
  const seen = new Set();
  return (st.palList = out
    .filter((p) => !seen.has(p.id) && seen.add(p.id) && (p.icon || ready(st, p)))
    .sort((a, b) => a.name.localeCompare(b.name)));
}

// a few Pals are listed but not finished: no picture and no model
function ready(st, p) {
  try {
    return !!st.load(GAME, meshOf(st, GAME, gp(p.normal)));
  } catch {
    return false;
  }
}

// ---------- blueprints ----------
function info(st, id, p) {
  const d = st.load(id, p);
  if (!d) return null;
  const c = d.k.E.find((e) => /_C$/.test(e.name) && !/^Default__/.test(e.name));
  if (!c) return null;
  const sup = d.k.imp(d.a.readInt32LE(c.q + 4)),
    refs = d.k.I.map((i, k) => ({ i, r: -(k + 1) })).filter(
      (q) => q.i.cls === 'SkeletalMesh' && q.i.pkg,
    );
  let mesh = null;
  const m = d.k.E.find((e) => e.name === 'CharacterMesh0');
  if (m && refs.length) {
    const s = d.x.subarray(m.off - d.a.length, m.off - d.a.length + m.size);
    for (let o = 0; o + 4 <= s.length && !mesh; o++) {
      const v = s.readInt32LE(o),
        h = refs.find((q) => q.r === v);
      if (h) mesh = h.i.pkg;
    }
  }
  return {
    path: p,
    src: d.src,
    cls: c.name,
    parent:
      sup && sup.pkg && (/\/PalActorBP\//.test(sup.pkg) || /^\/Game\/(?!Pal\/)/.test(sup.pkg))
        ? gp(sup.pkg)
        : null,
    mesh: mesh && gp(mesh),
    d,
  };
}

// from a blueprint up to the parent that owns the model
function chain(st, id, p) {
  const out = [];
  for (let q = p; q && out.length < 8;) {
    const i = info(st, id, q);
    if (!i) break;
    out.push(i);
    if (i.mesh) return out;
    q = i.parent;
  }
  fail('No model was found for the blueprint ' + last(p) + '.');
}

const parentOf = (st, id, p) => (info(st, id, p) || {}).parent || null;
const meshOf = (st, id, p) => {
  const c = chain(st, id, p);
  return c[c.length - 1].mesh;
};

const skeleton = (st, id, p) => {
  const d = st.load(id, p),
    s = d && d.k.I.find((i) => i.cls === 'Skeleton');
  return s ? s.pkg : null;
};

// everything the blueprint menu can offer for one Pal: its own folder in the game, and blueprints in installed or saved mods from the same folder
function blueprints(st, palId) {
  const p = pals(st).find((q) => q.id === palId);
  if (!p) fail('That Pal was not found.');
  const dir = path.posix.dirname(gp(p.normal)) + '/',
    own = last(p.normal),
    out = [];
  const add = (s, kind) => {
    let k;
    try {
      k = st.pak(s.id);
    } catch {
      return;
    }
    const names =
      kind === 'game'
        ? [...k.map.keys()]
            .filter(
              (n) =>
                n.startsWith(dir) &&
                /\/BP_[^/]+\.uasset$/.test(n) &&
                !/PartBase|Shooter|Summon|Otomo|Funnel/i.test(n),
            )
            .map((n) => n.slice(0, -7))
        : require('./modlib.js')
            .bps(st, s.id)
            .filter((b) => b.dir + '/' === dir)
            .map((b) => b.path);
    for (const p of names) {
      const b = last(p);
      out.push({
        src: s.id,
        from: s.name,
        kind,
        path: p,
        name: b,
        boss: /boss/i.test(b),
        title: kind === 'game' ? null : (require('./modlib.js').nameOf(st, p) || {}).name || null,
      });
    }
  };
  for (const s of st.sources()) add(s, s.kind);
  const seen = new Set();
  return {
    pal: p,
    normal: gp(p.normal),
    boss: p.boss ? gp(p.boss) : null,
    list: out
      .filter((b) => {
        const k = b.path;
        return !seen.has(k) && seen.add(k);
      })
      .sort(
        (a, b) =>
          (b.name === own) - (a.name === own) ||
          (b.kind === 'game') - (a.kind === 'game') ||
          a.name.localeCompare(b.name),
      ),
  };
}

// other breeds built on the same skeleton can offer the same look
function family(st, palId) {
  const L = pals(st),
    p = L.find((q) => q.id === palId);
  if (!p) return [];
  const dir = path.posix.dirname(p.normal),
    sk = skeleton(st, GAME, meshOf(st, GAME, gp(p.normal)));
  return L.filter((q) => q.id !== palId && path.posix.dirname(q.normal) === dir)
    .filter((q) => {
      try {
        return skeleton(st, GAME, meshOf(st, GAME, gp(q.normal))) === sk;
      } catch {
        return false;
      }
    })
    .map((q) => ({ id: q.id, name: q.name }));
}

// ---------- checks on the form ----------
const RESERVED =
  /^(skin\d*|boss|normal|gym|dark|fire|ice|water|ground|electric|grass|neutral|dragon|gold|predator|oilrig|quest|raid|body|eye|mouth|brow|extra|parts)$/i;
function checkForm(f) {
  const t = (v, n) =>
      String(v ?? '')
        .trim()
        .slice(0, n),
    o = {
      pal: t(f.pal, 60),
      name: t(f.name, 41),
      id: t(f.id, 30),
      normal: t(f.normal, 300),
      boss: t(f.boss, 300),
      src: t(f.src, 200) || GAME,
      free: f.free !== false,
      mod: t(f.mod, 60),
      author: t(f.author, 41),
      version: t(f.version, 20) || '1.0.0',
      also: Array.isArray(f.also) ? f.also.map(String).slice(0, 20) : [],
    };
  if (!o.name || o.name.length > 40) fail('Give the skin a name of up to 40 characters.');
  if (!/^[A-Z][A-Za-z0-9]{1,23}$/.test(o.id))
    fail(
      'The skin id must start with a capital letter and use only letters and numbers, 2 to 24 long.',
    );
  if (RESERVED.test(o.id))
    fail('The game already uses "' + o.id + '" in its own file names. Pick another skin id.');
  if (!/^[A-Za-z][A-Za-z0-9]{1,39}$/.test(o.mod))
    fail('The mod name must start with a letter and use only letters and numbers, 2 to 40 long.');
  if (!/^\d+\.\d+\.\d+$/.test(o.version)) fail('Write the version like 1.0.0.');
  for (const b of [o.normal, o.boss])
    if (b && (!/^Pal\/Content\/[^:*?"<>|\\]+\/BP_[^/]+$/.test(b) || b.includes('..')))
      fail('Pick a blueprint from the list.');
  if (!o.normal) fail('Pick a blueprint.');
  return o;
}

// ---------- mod folders: studio/<Mod>/skin-maker.json and studio/<Mod>/Workshop package ----------
const root = (st, mod) => path.join(st.dir, mod),
  pack = (st, mod) => path.join(root(st, mod), 'Workshop package'),
  pakFile = (st, mod) => path.join(pack(st, mod), 'Paks', mod + '_P.pak'),
  pid = (mod) => 'mine:' + mod + '_P.pak';
const readMod = (st, mod) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root(st, mod), 'skin-maker.json'), 'utf8'));
  } catch {
    return null;
  }
};

function mods(st) {
  if (!fs.existsSync(st.dir)) return [];
  return fs
    .readdirSync(st.dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => readMod(st, d.name))
    .filter(Boolean);
}

const wj = (f, v) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.new', JSON.stringify(v, null, 4));
  fs.renameSync(f + '.new', f);
};

const obj = (p) => ug(p) + '.' + last(p),
  clsRef = (p) => obj(p) + '_C';
// every PalSchema and Info file is written again from skin-maker.json, so they always agree with the pak
function writeSchema(st, M) {
  const P = pack(st, M.mod),
    rows = {},
    cap = [];
  for (const s of Object.values(M.skins)) {
    for (const r of s.rows)
      rows[r.pal + '_Skin' + s.id] = {
        Name: s.name,
        NormalCharacterClass: clsRef(r.normal),
        BossCharacterClass: clsRef(r.boss),
        SkinType: 'EPalSkinType::Pal',
        TargetPalName: r.pal,
        bAutoGetItem: s.free,
        IconTexture: `$resource/${M.mod}/T_${s.id}_icon`,
      };
    cap.push(...(s.capture || []).map(([k, v]) => ({ Key: obj(k), Value: obj(v) })));
  }
  wj(path.join(P, 'PalSchema', 'skins', M.mod.toLowerCase() + '_skins.json'), rows);
  const cf = path.join(
    P,
    'PalSchema',
    'blueprints',
    M.mod.toLowerCase() + '_preview_materials.json',
  );
  if (cap.length)
    wj(cf, {
      '/Game/Pal/Blueprint/UI/SceneCaptureWidget/BP_PalMonsterCaptureSet.BP_PalMonsterCaptureSet_C':
        { OverrideMaterialMap: cap },
    });
  else fs.rmSync(cf, { force: true });
  const own = require('./paldeck.js').files(st, M);
  for (const [d, n, k] of [
    ['enums', '_tribes', 'enums'],
    ['pals', '_pals', 'pals'],
    ['raw', '_tables', 'raw'],
  ]) {
    const f = path.join(P, 'PalSchema', d, M.mod.toLowerCase() + n + '.json');
    if (own) wj(f, own[k]);
    else fs.rmSync(f, { force: true });
  }
  const rule = (Type, d, s) => ({
    Type,
    ...(s ? { IsServer: true } : {}),
    Targets: ['./' + d + '/'],
  });
  let old = {};
  try {
    old = JSON.parse(fs.readFileSync(path.join(P, 'Info.json'), 'utf8'));
  } catch {}
  wj(path.join(P, 'Info.json'), {
    ModName: M.title || M.mod,
    PackageName: M.mod,
    Thumbnail: 'thumbnail.png',
    Version: M.version,
    DebugMode: false,
    MinRevision: old.MinRevision ?? 82182,
    Author: M.author || '',
    Dependencies: ['PalSchema', 'UE4SSExperimentalPW'],
    Tags: ['PalSchema', 'UE4SS', 'Gameplay'],
    InstallRule: [
      rule('Paks', 'Paks'),
      rule('PalSchema', 'PalSchema'),
      rule('Paks', 'Paks', 1),
      rule('PalSchema', 'PalSchema', 1),
    ],
  });
  wj(path.join(root(st, M.mod), 'skin-maker.json'), M);
}

const isPng = (b) => Buffer.isBuffer(b) && b.length > 60 && b.readUInt32BE(0) === 0x89504e47;

// ---------- build ----------
// files: Map path -> {'.uasset','.uexp','.ubulk'} of what was edited, still under the original names. Returns the mod and its new source id.
function saveSkin(st, id, model, form, files, { icon, thumb, footer }) {
  const F = checkForm(form),
    M = readMod(st, F.mod) || {
      mod: F.mod,
      title: F.mod,
      version: F.version,
      author: F.author,
      skins: {},
    },
    old = M.skins[F.id],
    editing = !!old && id === pid(F.mod) && old.model === model;
  if (fs.existsSync(root(st, F.mod)) && !readMod(st, F.mod))
    fail(
      'A folder named ' +
        F.mod +
        ' is already in the studio folder and was not made here. Pick another mod name.',
    );
  if (old && !editing)
    fail(
      `${F.mod} already has a skin with the id ${F.id}. Pick another id, or open that skin from "Continue a mod".`,
    );
  for (const m of mods(st))
    if (m.mod !== F.mod && m.mod.toLowerCase() === F.mod.toLowerCase())
      fail('Your mod is called ' + m.mod + '. Type it the same way.');
  if (!old && !isPng(icon)) fail('The skin needs an icon.');
  const deck =
    form.deck === undefined
      ? old?.deck || null
      : require('./paldeck.js').check(
          st,
          { pal: editing ? old.pal : F.pal, id: F.id, mod: F.mod },
          form.deck,
        );
  const own = new Set(editing ? old.files : []),
    map = new NameMap(),
    out = new Map(),
    dir = editing
      ? path.posix.dirname(old.model) + '/'
      : MON + last(path.posix.dirname(model)) + '_' + F.id + '/',
    get = (p) =>
      files.get(p) ||
      out.get(p) ||
      ((d) => d && { '.uasset': d.a, '.uexp': d.x, ...(d.ub ? { '.ubulk': d.ub } : {}) })(
        st.load(id, p),
      ),
    to = (p) => (own.has(p) ? p : (ug(p), map.has(ug(p)) ? gp(map.get(ug(p))) : null));
  // one of the game's models is stored under a different name than its file, so the stored name is looked up
  const inner = (p, s = id) => {
    const f = files.get(p),
      d = f ? { k: st.pkg(f['.uasset']) } : st.load(s, p),
      E = d ? d.k.E : [];
    return E.some((e) => e.name.toLowerCase() === last(p).toLowerCase()) || E.length !== 1
      ? last(p)
      : E[0].name;
  };
  const link = (p, q, a = last(p), b = last(q)) => {
      map.set(ug(p), ug(q));
      map.set(last(p), last(q));
      if (a !== last(p) || b !== last(q)) map.set(a, b);
    },
    ren = (p, bp) => {
      if (own.has(p) || map.has(ug(p))) return;
      const n = last(p) + '_' + F.id,
        q = (bp ? path.posix.dirname(p) + '/' : dir) + n;
      if (st.pak(GAME).has(q + '.uasset'))
        fail('The game already has a file named ' + n + '. Pick another skin id.');
      link(p, q, ...(bp ? [] : [inner(p), inner(p) + '_' + F.id]));
      if (bp) {
        map.set(last(p) + '_C', n + '_C');
        map.set('Default__' + last(p) + '_C', 'Default__' + n + '_C');
        map.set(clsRef(p), clsRef(q));
      }
    };
  const pk = (p) => {
    const f = get(p);
    if (!f) fail('A file is missing: ' + p);
    return { f, k: st.pkg(f['.uasset']) };
  };
  // 1. changed textures, then every material that shows one of them
  for (const p of files.keys()) if (!/\/SK_/.test(p)) ren(p);
  const mk = pk(model).k,
    hit = new Map(),
    mats = [
      ...new Set(
        mk.I.filter(
          (i) =>
            /^Material(InstanceConstant)?$/.test(i.cls) &&
            i.pkg &&
            /^\/Game\//.test(i.pkg) &&
            !/\/Material\/Character\/Common\//.test(i.pkg),
        ).map((i) => gp(i.pkg)),
      ),
    ];
  const touched = (p, depth = 0) => {
    if (hit.has(p)) return hit.get(p);
    hit.set(p, false);
    if (depth > 6 || !get(p)) return false;
    const I = pk(p).k.I.filter((i) => i.pkg && i.pkg !== ug(p));
    let t = files.has(p) || I.some((i) => /^Texture/.test(i.cls) && map.has(i.pkg));
    for (const i of I)
      if (
        i.cls === 'MaterialInstanceConstant' &&
        !/\/Common\//.test(i.pkg) &&
        touched(gp(i.pkg), depth + 1)
      )
        t = true;
    hit.set(p, t);
    if (t) ren(p);
    return t;
  };
  for (const m of mats) touched(m);
  // 2. see-through materials have a second version that the menus use
  const cs = st.load(
      GAME,
      'Pal/Content/Pal/Blueprint/UI/SceneCaptureWidget/BP_PalMonsterCaptureSet',
    ),
    capN = cs ? cs.k.n.filter((n) => /^\/Game\/.*_forUI(Capture)?$/i.test(n)) : [],
    capture = [];
  for (const m of mats)
    if (hit.get(m)) {
      const b = last(m).toLowerCase(),
        v = capN.find(
          (n) =>
            last(n)
              .toLowerCase()
              .replace(/_forui(capture)?$/, '') === b,
        );
      if (!v || !get(gp(v))) continue;
      const V = gp(v),
        t = touched(V);
      capture.push([m, V, t]);
    }
  // 3. blueprints
  ren(model);
  const newModel = to(model),
    rows = [];
  if (!editing) {
    const L = pals(st),
      want = [{ pal: F.pal, normal: F.normal, boss: F.boss, src: F.src }];
    if (!L.some((q) => q.id === F.pal)) fail('Pick a Pal.');
    for (const a of F.also) {
      const q = L.find((z) => z.id === a);
      if (!q || a === F.pal) continue;
      want.push({ pal: a, normal: gp(q.normal), boss: q.boss ? gp(q.boss) : '', src: GAME });
    }
    const sk = skeleton(st, id, model),
      bps = new Map();
    for (const w of want) {
      const add = (p) => {
        const c = chain(st, w.src, p),
          m = c[c.length - 1].mesh;
        if (m !== model && skeleton(st, w.src, m) !== sk)
          fail(last(p) + ' uses a different skeleton, so it cannot show this model.');
        for (const i of c) {
          ren(i.path, true);
          bps.set(i.path, i);
          if (i.mesh && i.mesh !== model)
            link(i.mesh, newModel, inner(i.mesh, w.src), inner(model) + '_' + F.id);
        }
        return p;
      };
      add(w.normal);
      let boss = w.boss || w.normal;
      if (w.boss)
        try {
          add(w.boss);
        } catch (e) {
          if (!e.user) throw e;
          boss = w.normal;
        }
      rows.push({ pal: w.pal, normal: w.normal, boss });
    }
    if (meshOf(st, F.src, F.normal) !== model)
      fail('The open model does not belong to the blueprint ' + last(F.normal) + '.');
    for (const [p, i] of bps) out.set(p, { '.uasset': i.d.a, '.uexp': i.d.x });
  }
  // 4. write everything under its new name
  const done = new Map(),
    need = new Set([
      ...files.keys(),
      ...[...hit].filter((e) => e[1]).map((e) => e[0]),
      ...out.keys(),
      model,
    ]);
  for (const p of need) {
    const f = get(p),
      q = to(p);
    if (!f || !q) fail('internal check: ' + p + ' has no new name');
    done.set(q, { ...f, '.uasset': renameAll(f['.uasset'], map, /\/SK_/.test(p)) });
  }
  // 5. check: every file reads back, points only at files that exist, and nothing would replace an original
  const pakId = pid(F.mod),
    have = (p) => done.has(p) || own.has(p) || !!st.find(id, p) || !!st.find(F.src, p);
  for (const [q, f] of done) {
    const k = st.pkg(f['.uasset']);
    if (!editing && !last(q).endsWith('_' + F.id))
      fail('internal check: ' + q + ' was not renamed');
    if (!k.E.some((e) => own.has(q) || new RegExp('_' + F.id + '(_C)?$', 'i').test(e.name)))
      fail('internal check: ' + last(q) + ' does not contain itself');
    for (const i of k.I) {
      if (i.cls === 'Package' && map.has(i.name) && i.name !== map.get(i.name))
        fail('internal check: ' + last(q) + ' still uses ' + i.name);
      const u = i.cls === 'Package' && gp(i.name);
      if (u && /_[A-Z][A-Za-z0-9]*$/.test(u) && u.endsWith('_' + F.id) && !have(u))
        fail('internal check: ' + last(q) + ' needs the missing file ' + i.name);
    }
  }
  const R = editing
    ? old.rows
    : rows.map((r) => ({ pal: r.pal, normal: to(r.normal), boss: to(r.boss) }));
  for (const r of R)
    for (const b of [r.normal, r.boss])
      if (!done.has(b) && !own.has(b))
        fail('internal check: the skin row points at a missing blueprint');
  // 6. save
  const file = pakFile(st, F.mod),
    all = new Map();
  if (fs.existsSync(file)) {
    const s = st.pak(pakId);
    for (const n of s.map.keys()) all.set(n, s.read(n));
    st.drop(pakId);
    fs.copyFileSync(file, path.join(root(st, F.mod), 'last version.pak.bak'));
  }
  for (const [q, f] of done)
    for (const e of ['.uasset', '.uexp', '.ubulk']) if (f[e]) all.set(q + e, f[e]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = writePak([...all], file, footer, '../../../');
  const img = path.join(pack(st, F.mod), 'PalSchema', 'resources', 'images');
  fs.mkdirSync(img, { recursive: true });
  if (isPng(icon)) fs.writeFileSync(path.join(img, `T_${F.id}_icon.png`), icon);
  const tf = path.join(pack(st, F.mod), 'thumbnail.png');
  if (isPng(thumb) && (!fs.existsSync(tf) || Object.keys(M.skins)[0] === F.id))
    fs.writeFileSync(tf, thumb);
  const cap = capture.map(([m, V, t]) => [to(m), t ? to(V) : V]);
  M.version = F.version;
  M.author = F.author;
  M.skins[F.id] = {
    ...old,
    id: F.id,
    name: F.name,
    free: F.free,
    pal: editing ? old.pal : F.pal,
    src: editing ? old.src : F.src,
    model: newModel,
    rows: R,
    deck,
    capture: [...new Map([...(old?.capture || []), ...cap]).entries()],
    files: [...new Set([...own, ...done.keys()])].sort(),
    saved: new Date().toISOString(),
  };
  writeSchema(st, M);
  return {
    file,
    id: pakId,
    model: newModel,
    mod: F.mod,
    skin: F.id,
    files: r.files,
    bytes: r.bytes,
    folder: pack(st, F.mod),
  };
}

function removeSkin(st, mod, sid, footer) {
  const M = readMod(st, mod);
  if (!M || !M.skins[sid]) fail('That skin is no longer there.');
  const s = M.skins[sid],
    file = pakFile(st, mod),
    keepBy = new Set(
      Object.values(M.skins)
        .filter((q) => q.id !== sid)
        .flatMap((q) => q.files),
    ),
    gone = new Set(s.files.filter((f) => !keepBy.has(f))),
    k = st.pak(pid(mod)),
    keep = [...k.map.keys()]
      .filter((n) => !gone.has(n.replace(/\.[a-z]+$/, '')))
      .map((n) => [n, k.read(n)]);
  if (!keep.length)
    fail(
      'This is the only skin in ' +
        mod +
        '. Delete the folder studio\\' +
        mod +
        ' to remove the whole mod.',
    );
  st.drop(pid(mod));
  fs.copyFileSync(file, path.join(root(st, mod), 'last version.pak.bak'));
  writePak(keep, file, footer, '../../../');
  fs.rmSync(path.join(pack(st, mod), 'PalSchema', 'resources', 'images', `T_${sid}_icon.png`), {
    force: true,
  });
  delete M.skins[sid];
  writeSchema(st, M);
  return { left: Object.keys(M.skins).length };
}

module.exports = {
  parentOf,
  nameTable,
  pals,
  blueprints,
  family,
  chain,
  meshOf,
  checkForm,
  saveSkin,
  removeSkin,
  mods,
  readMod,
  pack,
  pakFile,
  pid,
  tables,
  GAME,
  gp,
  ug,
};
