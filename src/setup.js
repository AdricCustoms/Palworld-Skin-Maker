// what Skin Maker needs on this computer: where Palworld is, and FModel's copy of oodle-data-shared.dll.
// Both are looked for in the usual places; what the player chose instead is kept in studio/settings.json.
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  cp = require('child_process'),
  { useOodle } = require('./gamepak.js');
const DLL = 'oodle-data-shared.dll',
  PAK = 'Pal/Content/Paks/Pal-Windows.pak';
const isFile = (f) => {
    try {
      return fs.statSync(f).isFile();
    } catch {
      return false;
    }
  },
  dirs = (d) => {
    try {
      return fs
        .readdirSync(d, { withFileTypes: true })
        .filter((x) => x.isDirectory())
        .map((x) => path.join(d, x.name));
    } catch {
      return [];
    }
  };
const query = (key, name) => {
  try {
    const t = cp.execFileSync('reg', ['query', key, '/v', name], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const m = /REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(t);
    return m && m[1].replace(/%([^%]+)%/g, (a, k) => process.env[k] || a);
  } catch {
    return null;
  }
};
// registry answers do not change while the program runs
const kept = new Map(),
  reg = (key, name) => {
    const k = key + '|' + name;
    if (!kept.has(k)) kept.set(k, query(key, name));
    return kept.get(k);
  };

// ---------- Palworld ----------
const hasGame = (d) => isFile(path.join(d, PAK));
function steamGame() {
  const main = [
    reg('HKCU\\Software\\Valve\\Steam', 'SteamPath'),
    reg('HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'InstallPath'),
    'C:/Program Files (x86)/Steam',
  ].filter(Boolean);
  const libs = [...main];
  for (const s of main)
    try {
      const t = fs.readFileSync(path.join(s, 'steamapps/libraryfolders.vdf'), 'utf8');
      for (const m of t.matchAll(/"path"\s+"([^"]+)"/g)) libs.push(m[1].replace(/\\\\/g, '\\'));
    } catch {}
  const g = libs.map((l) => path.join(l, 'steamapps/common/Palworld')).find(hasGame);
  return g ? fs.realpathSync.native(g) : null; // Steam writes its own path in small letters
}
// the player may pick the Palworld folder, a folder inside it, or the Steam library it is in
function gameFrom(p) {
  const near = ['', 'Palworld', 'common/Palworld', 'steamapps/common/Palworld'];
  near.push('SteamLibrary/steamapps/common/Palworld');
  for (const n of near) if (hasGame(path.join(p, n))) return path.join(p, n);
  for (let d = p; path.dirname(d) !== d; d = path.dirname(d)) if (hasGame(d)) return d;
  return null;
}

// ---------- FModel ----------
// calls test for every file with this name in the places FModel uses, in a folder and a few levels below it
function look(dir, name, test, depth = 3) {
  for (const n of ['', '.data', 'Output/.data']) {
    const f = path.join(dir, n, name);
    if (isFile(f) && test(f)) return f;
  }
  if (depth)
    for (const d of dirs(dir))
      if (!/^(exports|backups|logs|node_modules)$/i.test(path.basename(d))) {
        const f = look(d, name, test, depth - 1);
        if (f) return f;
      }
  return null;
}
const yes = () => true;
// FModel writes down where its Output folder is
function fmodelOutput() {
  try {
    const f = path.join(process.env.APPDATA || '', 'FModel', 'AppSettings.json');
    return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')).OutputDirectory || null;
  } catch {
    return null;
  }
}
function usual() {
  const K = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders',
    h = os.homedir(),
    roots = [
      reg(K, 'Desktop') || path.join(h, 'Desktop'),
      reg(K, '{374DE290-123F-4565-9164-39C4925E467B}') || path.join(h, 'Downloads'),
      reg(K, 'Personal') || path.join(h, 'Documents'),
    ];
  return roots
    .flatMap((r) => [...dirs(r), ...dirs(r).flatMap(dirs)])
    .filter((d) => /fmodel/i.test(path.basename(d)));
}

class Setup {
  // forced: a Palworld folder given on the command line
  constructor({ HOME, forced }) {
    this.file = path.join(HOME, 'studio', 'settings.json');
    this.drop = path.join(HOME, 'FModel');
    this.forced = forced;
    try {
      this.set = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      this.set = {};
    }
    try {
      fs.mkdirSync(this.drop, { recursive: true });
    } catch {}
    this.oodle = null;
    this.game = null;
  }
  keep(v) {
    Object.assign(this.set, v);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.set, null, 1));
  }
  // looks again for whatever is still missing
  check() {
    if (!this.game || !hasGame(this.game))
      this.game = this.forced
        ? path.resolve(this.forced)
        : this.set.game && hasGame(this.set.game)
          ? this.set.game
          : steamGame();
    if (!this.oodle) {
      const out = fmodelOutput(),
        at = (d) => d && look(d, DLL, useOodle);
      this.oodle =
        (process.env.OODLE_DLL && useOodle(process.env.OODLE_DLL) && process.env.OODLE_DLL) ||
        at(this.set.fmodel) ||
        at(this.drop) ||
        (out && look(out, DLL, useOodle, 0)) ||
        usual().reduce((f, d) => f || at(d), null);
    }
    return this;
  }
  state() {
    this.check();
    const there = (n) => !this.oodle && !!look(this.drop, n, yes, 2);
    return {
      first: !this.set.done,
      game: { ok: !!this.game && hasGame(this.game), path: this.game || this.set.game || '' },
      fmodel: {
        ok: !!this.oodle,
        path: this.oodle ? path.dirname(this.oodle) : '',
        folder: this.drop,
        exe:
          there('FModel.exe') ||
          (!this.oodle && !!this.set.fmodel && !!look(this.set.fmodel, 'FModel.exe', yes, 2)),
        zip: there('FModel.zip'),
      },
    };
  }
  pickGame(p) {
    const g = gameFrom(clean(p));
    if (!g)
      throw Error(
        'Palworld is not in that folder. In Steam, right-click Palworld and choose Manage > Browse local files to see where it is.',
      );
    this.game = g;
    this.keep({ game: g });
  }
  pickFmodel(p) {
    let d = clean(p);
    if (isFile(d)) d = path.dirname(d);
    const f = look(d, DLL, useOodle);
    if (!f && !look(d, 'FModel.exe', yes, 2))
      throw Error('FModel is not in that folder. Pick the folder that has FModel.exe in it.');
    if (f) this.oodle = f;
    this.keep({ fmodel: d });
  }
}
const clean = (p) => {
  const t = String(p || '')
    .trim()
    .replace(/^"|"$/g, '');
  if (!path.isAbsolute(t)) throw Error('Pick a folder on this computer.');
  return path.resolve(t);
};

module.exports = { Setup, gameFrom, look };
