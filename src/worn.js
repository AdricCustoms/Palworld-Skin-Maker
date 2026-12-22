// which Pals in the player's worlds still wear a skin (or are a Pal) from a mod. Palworld keeps that name in the save, so after the
// mod is gone such a Pal has no icon. Only reads the saves.
const fs = require('fs'),
  path = require('path'),
  zlib = require('zlib'),
  { oodle } = require('./gamepak.js');
const saves = () =>
  process.env.SKINMAKER_SAVES || path.join(process.env.LOCALAPPDATA || '', 'Pal/Saved/SaveGames');
function open(f) {
  const b = fs.readFileSync(f),
    n = b.readUInt32LE(0),
    z = b.readUInt32LE(4),
    g = b.toString('latin1', 8, 11);
  if (g === 'PlM') return oodle(b.subarray(12, 12 + z), n);
  if (g === 'PlZ') {
    const d = zlib.inflateSync(b.subarray(12));
    return b[11] === 0x32 ? zlib.inflateSync(d) : d;
  }
  throw Error('unknown save format');
}

const str = (s) => {
  const b = Buffer.alloc(s.length + 5);
  b.writeInt32LE(s.length + 1);
  b.write(s, 4, 'latin1');
  return b;
};

// how often the name property `prop` has this value. Names ignore upper and lower case
function count(d, prop, values) {
  const want = new Set(values.map((v) => v.toLowerCase())),
    key = Buffer.concat([str(prop), str('NameProperty')]);
  let n = 0;
  for (let i = d.indexOf(key); i >= 0; i = d.indexOf(key, i + 1)) {
    const at = i + key.length + 9;
    if (at + 4 > d.length) break;
    const l = d.readInt32LE(at);
    if (
      l > 1 &&
      l < 256 &&
      at + 4 + l <= d.length &&
      want.has(d.toString('latin1', at + 4, at + 3 + l).toLowerCase())
    )
      n++;
  }
  return n;
}

function worldName(dir) {
  try {
    const d = open(path.join(dir, 'LevelMeta.sav')),
      k = Buffer.concat([str('WorldName'), str('StrProperty')]),
      i = d.indexOf(k);
    if (i < 0) return null;
    const at = i + k.length + 9,
      l = d.readInt32LE(at);
    if (l > 0 && l < 200) return d.toString('utf8', at + 4, at + 3 + l) || null;
    if (l < 0 && l > -200) return d.toString('utf16le', at + 4, at + 2 - l * 2) || null;
  } catch {}
  return null;
}

// {worlds:[{name,skins,pals}], unread:[name]}
function check(skins, pals) {
  const out = { worlds: [], unread: [] },
    root = saves();
  const dirs = (d) => {
    try {
      return fs
        .readdirSync(d, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => path.join(d, e.name));
    } catch {
      return [];
    }
  };
  const one = (f, name) => {
    if (!fs.existsSync(f)) return;
    try {
      const d = open(f),
        s = count(d, 'SkinName', skins),
        p = pals.length
          ? count(
              d,
              'CharacterID',
              pals.flatMap((x) => [x, 'BOSS_' + x]),
            )
          : 0;
      if (s || p) out.worlds.push({ name, skins: s, pals: p });
    } catch {
      out.unread.push(name);
    }
  };
  for (const user of dirs(root)) {
    for (const w of dirs(user)) one(path.join(w, 'Level.sav'), worldName(w) || path.basename(w));
    one(path.join(user, 'GlobalPalStorage.sav'), 'Global Palbox');
  }
  return out;
}

module.exports = { check, count, open };
