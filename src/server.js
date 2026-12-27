// the engine behind the program window: a small web server that only this PC can reach (127.0.0.1), protected by a random token.
const http = require('http'),
  fs = require('fs'),
  path = require('path'),
  cp = require('child_process'),
  crypto = require('crypto'),
  { Studio } = require('./studio.js'),
  { Setup } = require('./setup.js'),
  K = require('./skins.js'),
  D = require('./paldeck.js'),
  G = require('./gltfio.js'),
  L_ = require('./modlib.js'),
  W = require('./worn.js'),
  X = require('./texfmt.js');
function running() {
  try {
    return /^Palworld(\.exe|-Win)/im.test(
      cp.execSync('tasklist', { encoding: 'utf8', windowsHide: true }),
    );
  } catch {
    return false;
  }
}

// pages the setup window can open; the page only sends the name
const LINKS = {
  fmodel: 'https://github.com/4sval/FModel/releases/latest',
  net: 'https://dotnet.microsoft.com/download/dotnet/10.0/runtime',
  schema: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3625280368',
};

function start({ HOME, game: forced, asset, port, open }) {
  const token = crypto.randomBytes(16).toString('hex'),
    app = !!process.env.SKINMAKER_APP,
    setup = new Setup({ HOME, forced }),
    regFile = path.join(HOME, 'studio', 'installed.json');
  let game, studio, modsDir, schemaDir, ready;
  // starts reading again from scratch when Palworld or the Oodle file was found somewhere else
  function refresh() {
    const s = setup.state(),
      g = s.game.path || 'C:/Program Files (x86)/Steam/steamapps/common/Palworld',
      now = [g, s.game.ok, s.fmodel.path].join('|');
    if (now === ready) return s;
    ready = now;
    if (studio) for (const id of [...studio.open_.keys()]) studio.drop(id);
    game = g;
    studio = new Studio({ HOME, game });
    modsDir = path.join(game, 'Pal', 'Content', 'Paks', '~mods');
    schemaDir = path.join(game, 'Mods', 'NativeMods', 'UE4SS', 'Mods', 'PalSchema', 'mods');
    return s;
  }
  refresh();
  const setupState = () => ({ ...refresh(), schema: fs.existsSync(schemaDir) });
  if (app) {
    process.stdin.on('end', () => process.exit(0));
    process.stdin.on('error', () => process.exit(0));
    process.stdin.resume();
  }
  const send = (res, code, v, type = 'application/json') => {
    res.writeHead(code, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(type === 'application/json' ? JSON.stringify(v) : v);
  };
  const big = (req) =>
    new Promise((ok, no) => {
      const c = [];
      let n = 0;
      req.on('data', (d) => {
        n += d.length;
        if (n > 3e8) {
          no(Error('That file is too large.'));
          req.destroy();
        } else c.push(d);
      });
      req.on('end', () => ok(Buffer.concat(c)));
      req.on('error', no);
    });
  const f32 = (b) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)),
    fail = (m) => {
      throw Error(m);
    },
    b64 = (s) =>
      s ? Buffer.from(String(s).replace(/^data:image\/png;base64,/, ''), 'base64') : null;
  const reg = () => {
      try {
        return JSON.parse(fs.readFileSync(regFile, 'utf8'));
      } catch {
        return {};
      }
    },
    setReg = (r) => {
      fs.mkdirSync(studio.dir, { recursive: true });
      fs.writeFileSync(regFile, JSON.stringify(r, null, 1));
    };
  const paint = (e) => ({
      type: 'paint',
      base: String(e.base),
      mats: (e.mats || []).map(String),
      mask: e.mask || null,
      glow: e.glow || null,
      spec: !!e.spec,
      emis: +e.emis,
      basePx: e.basePx,
      maskPx: e.maskPx,
      glowPx: e.glowPx,
    }),
    edits = (L) =>
      (L || []).map((e) =>
        e.type === 'paint'
          ? paint(e)
          : {
              type: e.type === 'mesh' ? 'mesh' : 'tex',
              path: String(e.path),
              pos: e.pos ? f32(Buffer.from(e.pos, 'base64')) : null,
            },
      );
  const posOf = (j) => (j.pos ? f32(Buffer.from(j.pos, 'base64')) : null);
  // files of one import wait here until it is done: from the page, or a path the Windows dialog returned with the files beside it
  let taken = { k: '', files: new Map() };
  const batch = (k) => {
    if (taken.k !== k) taken = { k, files: new Map() };
    return taken;
  };
  function gltf(j) {
    const t = batch(String(j.k));
    if (!t.file) {
      if (j.file) {
        const f = String(j.file);
        if (!app || !path.isAbsolute(f) || !/\.(glb|gltf)$/i.test(f))
          fail('Pick a .glb or .gltf file.');
        if (fs.statSync(f).size > 5e8) fail('That file is too large.');
        const dir = path.dirname(f);
        t.file = fs.readFileSync(f);
        t.near = (u) => {
          const q = path.resolve(dir, u);
          return q.startsWith(dir + path.sep) &&
            !u.includes(':') &&
            fs.existsSync(q) &&
            fs.statSync(q).isFile()
            ? fs.readFileSync(q)
            : null;
        };
      } else {
        const L = [...t.files],
          m = L.filter(([n]) => /\.(glb|gltf)$/i.test(n));
        if (m.length !== 1)
          fail('Pick one .glb file, or a .gltf file together with the files that belong to it.');
        t.file = m[0][1];
        t.near = (u) => t.files.get(path.posix.basename(u).toLowerCase()) || null;
      }
    }
    return t;
  }
  // a model's file name as a player would say it: SK_WeaselDragon_Fire -> Chillet Ignis
  function titled(list) {
    let P;
    try {
      P = new Map(K.pals(studio).map((p) => [p.id.toLowerCase(), p]));
    } catch {
      return list;
    }
    return list
      .map((a) => {
        let n = a.name.toLowerCase(),
          rest = '';
        for (; n;) {
          const p = P.get(n);
          if (p)
            return {
              ...a,
              title:
                p.name +
                (rest
                  ? ' · ' +
                    rest
                      .replace(/_/g, ' ')
                      .replace(/skin0*(\d+)/i, 'skin $1')
                      .trim()
                  : ''),
              icon: p.icon,
            };
          const i = n.lastIndexOf('_');
          if (i < 0) break;
          rest = a.name.slice(i) + '';
          n = n.slice(0, i);
        } // names such as JetDragonGold or Chem_WeaselDragon_Dark: the longest Pal name inside
        const low = a.name.toLowerCase();
        let hit = null;
        for (const [k, p] of P)
          if (
            (!hit || k.length > hit[0].length) &&
            k.length > 3 &&
            new RegExp('(^|_)' + k).test(low)
          )
            hit = [k, p];
        if (hit) {
          const i = low.search(new RegExp('(^|_)' + hit[0])),
            r = (a.name.slice(0, i) + ' ' + a.name.slice(i).replace(/^_/, '').slice(hit[0].length))
              .replace(/_/g, ' ')
              .replace(/([a-z])([A-Z])/g, '$1 $2')
              .trim();
          return { ...a, title: hit[1].name + (r ? ' · ' + r : ''), icon: hit[1].icon };
        }
        return { ...a, title: a.name.replace(/_/g, ' ') };
      })
      .sort((a, b) => !a.icon - !b.icon || a.title.localeCompare(b.title));
  }
  // models of one source, with a mod's own names and pictures where it has them
  function modelsOf(id) {
    if (/^(game|mine):/.test(id)) return titled(studio.assets(id));
    const own = new Map(L_.models(studio, id).map((a) => [a.path, a]));
    return titled([...own.values()].map(({ path, name, dir }) => ({ path, name, dir })))
      .map((a) => {
        const o = own.get(a.path); // a mod with one model and no name for it: the mod's own name says more than a file name
        const raw =
          !o.title &&
          a.title === a.name.replace(/_/g, ' ') &&
          own.size === 1 &&
          (studio.sources().find((x) => x.id === id) || {}).name;
        return { ...a, title: o.title || raw || a.title, pic: !!o.pic };
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }
  function home() {
    const now = setupState(),
      oodle = now.fmodel.ok,
      gameOk = now.game.ok,
      R = reg();
    let names = new Map();
    if (oodle && gameOk)
      try {
        names = new Map(K.pals(studio).map((p) => [p.id, p.name]));
      } catch {}
    const src = studio.sources();
    return {
      oodle,
      game: gameOk,
      schema: now.schema,
      first: now.first,
      dir: studio.dir,
      sources: src.map((s) => ({ id: s.id, name: s.name, kind: s.kind })),
      mods: K.mods(studio).map((m) => ({
        mod: m.mod,
        version: m.version,
        author: m.author,
        installed: !!R[m.mod],
        skins: Object.values(m.skins).map((s) => ({
          id: s.id,
          name: s.name,
          free: s.free,
          deck: s.deck || null,
          pal: s.pal,
          palName: names.get(s.pal) || s.pal,
          model: s.model,
          src: s.src,
          normal: s.rows[0]?.normal,
          boss: s.rows[0]?.boss,
        })),
      })),
      changes: src
        .filter((s) => s.kind === 'mine' && /_99_P\.pak$/.test(s.id))
        .map((s) => ({
          id: s.id,
          name: s.name,
          installed: fs.existsSync(path.join(modsDir, path.basename(s.file))),
        })),
    };
  }
  function install(j) {
    if (running()) fail('Palworld is running. Close it and try again; nothing was changed.');
    if (!fs.existsSync(path.join(game, 'Pal'))) fail('Palworld was not found at ' + game);
    const copy = (a, b) => {
      fs.mkdirSync(path.dirname(b), { recursive: true });
      fs.copyFileSync(a, b);
      if (!fs.readFileSync(b).equals(fs.readFileSync(a)))
        fail('The game copy does not match. Try again.');
    };
    if (j.kind === 'skin') {
      const M = K.readMod(studio, j.name) || fail('Save the skin first.');
      if (!fs.existsSync(schemaDir))
        fail(
          'PalSchema was not found in the game. New skins need it: subscribe to PalSchema in the Steam Workshop and start the game once.',
        );
      const dst = path.join(modsDir, M.mod + '_P.pak'),
        sd = path.join(schemaDir, M.mod),
        R = reg();
      if (!R[M.mod] && (fs.existsSync(dst) || fs.existsSync(sd)))
        fail(
          'Palworld already has another mod named ' +
            M.mod +
            ', so nothing was copied. Save this skin under a different mod name.',
        );
      R[M.mod] = new Date().toISOString();
      setReg(R);
      copy(K.pakFile(studio, M.mod), dst);
      const from = path.join(K.pack(studio, M.mod), 'PalSchema');
      fs.rmSync(sd, { recursive: true, force: true });
      fs.cpSync(from, sd, { recursive: true });
      return { file: dst };
    }
    const f = mine(j.name),
      a = path.join(studio.dir, f);
    if (!fs.existsSync(a)) fail('Save the mod first.');
    copy(a, path.join(modsDir, f));
    return { file: path.join(modsDir, f) };
  }
  function uninstall(j) {
    if (running()) fail('Palworld is running. Close it and try again; nothing was changed.');
    if (j.kind === 'skin') {
      const R = reg();
      if (!/^[A-Za-z][A-Za-z0-9]{1,39}$/.test(j.name || '') || !R[j.name])
        fail(j.name + ' is not installed from here.');
      fs.rmSync(path.join(modsDir, j.name + '_P.pak'), { force: true });
      fs.rmSync(path.join(schemaDir, j.name), { recursive: true, force: true });
      delete R[j.name];
      setReg(R);
      return {};
    }
    const d = path.join(modsDir, mine(j.name));
    if (!fs.existsSync(d)) fail(j.name + ' is not installed.');
    fs.rmSync(d);
    return {};
  }
  const mine = (n) =>
    /^[A-Za-z0-9][A-Za-z0-9_\-]{1,39}$/.test(n || '')
      ? n + '_99_P.pak'
      : fail('Use 2 to 40 letters, numbers, - or _ for the mod name.');
  async function api(req, res, u) {
    const q = (k) => u.searchParams.get(k) || '',
      op = u.pathname.slice(5),
      s = q('s'),
      p = q('p');
    try {
      const give = (v, type, ext) => {
        const f = q('out');
        if (!f) return send(res, 200, v, type);
        if (!app || !path.isAbsolute(f) || path.extname(f).toLowerCase() !== ext)
          fail('Save it as a ' + ext + ' file.');
        fs.writeFileSync(f, v);
        return send(res, 200, { file: f });
      };
      if (req.method === 'GET') {
        if (op === 'home') return send(res, 200, home());
        if (op === 'setup') return send(res, 200, setupState());
        if (op === 'assets') return send(res, 200, modelsOf(s));
        // everything there is, grouped: installed mods first, the game last
        if (op === 'allmodels')
          return send(
            res,
            200,
            studio
              .sources()
              .filter((x) => x.kind !== 'mine')
              .sort(
                (a, b) => (a.kind === 'game') - (b.kind === 'game') || a.name.localeCompare(b.name),
              )
              .map((x) => {
                try {
                  return { src: x.id, name: x.name, kind: x.kind, models: modelsOf(x.id) };
                } catch {
                  return { src: x.id, name: x.name, kind: x.kind, models: [], bad: true };
                }
              })
              .filter((g) => g.models.length || g.bad),
          );
        if (op === 'modicon') {
          const m = L_.models(studio, s).find((a) => a.path === p);
          if (!m || !m.pic) return send(res, 404, {});
          if (m.pic.file) return send(res, 200, fs.readFileSync(m.pic.file), 'image/png');
          const t = studio.texture(s, m.pic.tex, 128);
          return send(res, 200, X.toPng(t.px, t.w, t.h), 'image/png');
        }
        if (op === 'pals') {
          const c = L_.looks(studio);
          return send(
            res,
            200,
            K.pals(studio).map((x) => ({
              ...x,
              mods: c.get(path.posix.dirname(K.gp(x.normal)).toLowerCase()) || 0,
            })),
          );
        }
        // the looks of installed mods, each with the Pal it belongs to
        if (op === 'modlooks') {
          const P = new Map();
          for (const x of K.pals(studio)) {
            const d = path.posix.dirname(K.gp(x.normal)).toLowerCase(),
              o = P.get(d);
            // breeds can share a folder; it is named after the main one
            if (!o || d.endsWith('/' + x.id.toLowerCase())) P.set(d, x);
          }
          return send(
            res,
            200,
            L_.starts(studio).flatMap(({ dir, ...x }) =>
              P.has(dir) ? [{ ...x, pal: P.get(dir).id, palName: P.get(dir).name }] : [],
            ),
          );
        }
        if (op === 'blueprints')
          return send(res, 200, { ...K.blueprints(studio, p), also: K.family(studio, p) });
        if (op === 'deck') {
          let id = q('pal');
          if (!id) {
            const P = new Set(K.pals(studio).map((x) => x.id.toLowerCase()));
            let n = p.split('/').pop().replace(/^SK_/, '');
            while (n && !P.has(n.toLowerCase()) && !D.has(studio, n))
              n = n.includes('_') ? n.slice(0, n.lastIndexOf('_')) : '';
            id = n;
          }
          return send(
            res,
            200,
            (id && D.look(studio, id, { mod: q('mod'), id: q('id') })) || { none: true },
          );
        }
        if (op === 'gltfpic') {
          const t = batch(q('k'));
          if (!t.image) fail('Start the import again.');
          return send(res, 200, t.image(+q('i')), 'application/octet-stream');
        }
        if (op === 'bpmodel') return send(res, 200, { path: K.meshOf(studio, s, p) });
        if (op === 'mesh') return send(res, 200, studio.view(s, p));
        if (op === 'tex') {
          const t = studio.texture(s, p, q('full') ? 0 : 1024),
            h = Buffer.alloc(8);
          h.writeUInt32LE(t.w);
          h.writeUInt32LE(t.h, 4);
          return send(res, 200, Buffer.concat([h, t.px]), 'application/octet-stream');
        }
        if (op === 'png') {
          const t = studio.texture(s, p);
          return give(X.toPng(t.px, t.w, t.h), 'image/png', '.png');
        }
        if (op === 'icon') {
          if (!/\/PalIcon\/Normal\//.test(p)) return send(res, 404, {});
          const t = studio.texture(K.GAME, p, 128);
          res.setHeader('X-Icon', '1');
          return send(res, 200, X.toPng(t.px, t.w, t.h), 'image/png');
        }
        if (op === 'skinicon') {
          const M = K.readMod(studio, q('mod')),
            f =
              M &&
              M.skins[q('id')] &&
              path.join(
                K.pack(studio, M.mod),
                'PalSchema',
                'resources',
                'images',
                `T_${q('id')}_icon.png`,
              );
          return f && fs.existsSync(f)
            ? send(res, 200, fs.readFileSync(f), 'image/png')
            : send(res, 404, {});
        }
        return send(res, 404, {});
      }
      if (req.method !== 'POST') return send(res, 404, {});
      const b = await big(req);
      if (op === 'obj')
        return give(
          studio.obj(s, p, b.length ? f32(b) : null),
          'text/plain; charset=utf-8',
          '.obj',
        );
      if (op === 'readobj') {
        const f = q('file');
        if (f && (!app || !path.isAbsolute(f) || !/\.obj$/i.test(f))) fail('Pick an OBJ file.');
        const r = studio.readObj(s, p, (f ? fs.readFileSync(f) : b).toString('utf8'));
        if (r.same)
          return send(res, 200, { same: true, pos: Buffer.from(r.pos.buffer).toString('base64') });
        studio.stage(s, p, studio.buildMesh(s, p, r));
        return send(res, 200, { same: false });
      }
      if (op === 'puttex') {
        studio.stage(s, p, studio.buildTex(s, p, { png: b }));
        return send(res, 200, {});
      }
      if (op === 'px') {
        studio.hold(q('k'), +q('w'), +q('h'), b);
        return send(res, 200, {});
      }
      if (op === 'gltffile') {
        batch(q('k')).files.set(path.posix.basename(q('n')).toLowerCase(), b);
        return send(res, 200, {});
      }
      if (op === 'reset') {
        studio.forget(s, p);
        return send(res, 200, {});
      }
      const j = JSON.parse(b.toString('utf8') || '{}');
      if (op === 'gltf')
        return give(
          G.write(studio, s, p, { pos: posOf(j), paint: (j.paint || []).map(paint) }),
          'model/gltf-binary',
          '.glb',
        );
      if (op === 'readgltf') {
        const t = gltf(j),
          decoded = new Map(
            (j.have || [])
              .map((i) => [+i, studio.held(j.k + 'pic' + i)])
              .map(([i, h]) => [i, { w: h.w, h: h.h, px: h.d }]),
          ),
          r = G.readIn(studio, s, p, { file: t.file, near: t.near, decoded, moved: posOf(j) });
        if (r.need) {
          t.image = r.image;
          return send(res, 200, { need: r.need });
        }
        for (const i of j.have || []) studio.px.delete(j.k + 'pic' + i);
        taken = { k: '', files: new Map() };
        return send(res, 200, {
          ...r,
          pos: r.pos
            ? Buffer.from(r.pos.buffer, r.pos.byteOffset, r.pos.byteLength).toString('base64')
            : null,
        });
      }
      if (op === 'follow') {
        G.follow(studio, s, p, +j.sec, +j.bone, posOf(j));
        return send(res, 200, {});
      }
      if (op === 'checkform') {
        K.checkForm(j);
        const M = K.readMod(studio, j.mod);
        if (M && M.skins[j.id] && !j.editing)
          fail(`${j.mod} already has a skin with the id ${j.id}. Pick another id.`);
        return send(res, 200, {
          exists: !!M,
          path: j.editing ? null : K.meshOf(studio, j.src || K.GAME, j.normal),
        });
      }
      if (op === 'save') return send(res, 200, studio.save(s, j.name, edits(j.edits), j.model));
      if (op === 'saveskin')
        return send(
          res,
          200,
          studio.saveSkin(s, j.model, j.form || {}, edits(j.edits), {
            icon: b64(j.icon),
            thumb: b64(j.thumb),
          }),
        );
      if (op === 'removeskin')
        return send(res, 200, studio.removeSkin(String(j.mod), String(j.id)));
      if (op === 'worn') {
        const M = K.readMod(studio, String(j.name));
        if (!M) return send(res, 200, { worlds: [], unread: [] });
        const L = Object.values(M.skins).filter((s) => !j.id || s.id === j.id);
        return send(
          res,
          200,
          W.check(
            L.flatMap((s) => s.rows.map((r) => r.pal + '_Skin' + s.id)),
            L.filter((s) => s.deck && s.deck.on).map((s) => D.palId(s.pal, s.id)),
          ),
        );
      }
      if (op === 'install') return send(res, 200, install(j));
      if (op === 'uninstall') return send(res, 200, uninstall(j));
      if (op === 'setup') {
        if (j.game) setup.pickGame(j.game);
        if (j.fmodel) setup.pickFmodel(j.fmodel);
        if (j.done) setup.keep({ done: true });
        return send(res, 200, setupState());
      }
      if (op === 'link') {
        if (!Object.hasOwn(LINKS, j.to)) return send(res, 404, {});
        cp.spawn('explorer.exe', [LINKS[j.to]], { detached: true, stdio: 'ignore' }).unref();
        return send(res, 200, {});
      }
      if (op === 'folder') {
        const M = j.mod && K.readMod(studio, String(j.mod)),
          d = j.fmodel ? setup.drop : M ? K.pack(studio, M.mod) : studio.dir;
        fs.mkdirSync(d, { recursive: true });
        cp.spawn('explorer.exe', [d], { detached: true, stdio: 'ignore' }).unref();
        return send(res, 200, {});
      }
      return send(res, 404, {});
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  }
  const srv = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      if (!/^127\.0\.0\.1:\d+$/.test(req.headers.host || ''))
        return send(res, 403, { error: 'bad host' });
      if (u.pathname === '/') {
        if (u.searchParams.get('t') !== token)
          return send(res, 403, 'Open Skin Maker from Palworld Skin Maker.exe.', 'text/plain');
        studio.staged.clear();
        studio.added.clear();
        studio.px.clear();
        return send(
          res,
          200,
          asset('studio.html')
            .toString('utf8')
            .replace('<html ', app ? '<html data-app ' : '<html ')
            .replaceAll('__TOKEN__', token),
          'text/html; charset=utf-8',
        );
      }
      if (u.pathname === '/studio.js' || u.pathname === '/paint.js')
        return send(
          res,
          200,
          asset(u.pathname.slice(1)).toString('utf8'),
          'text/javascript; charset=utf-8',
        );
      // pictures are loaded by <img>, which cannot send the header
      const pic =
        /^\/api\/(icon|skinicon|modicon)$/.test(u.pathname) && u.searchParams.get('t') === token;
      if (!pic && req.headers['x-token'] !== token) return send(res, 403, { error: 'bad token' });
      return u.pathname.startsWith('/api/') ? await api(req, res, u) : send(res, 404, {});
    } catch (e) {
      send(res, 500, { error: e.message });
    }
  });
  srv.on('listening', () => {
    const url = `http://127.0.0.1:${srv.address().port}/?t=${token}`;
    if (app) return console.log(url);
    console.log(
      'Palworld Skin Maker is open in your web browser. If not, open this address:\n  ' +
        url +
        '\n\nKeep this window open while you use it.',
    );
    if (open)
      cp.spawn('cmd', ['/c', 'start', '', url.replace(/&/g, '^&')], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
  });
  let tried = 0;
  srv.on('error', (e) => {
    if (e.code === 'EADDRINUSE' && !tried++) srv.listen(0, '127.0.0.1');
    else console.log('Could not start: ' + e.message);
  });
  srv.listen(port || 47231, '127.0.0.1');
}

module.exports = { start };
