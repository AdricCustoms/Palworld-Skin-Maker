// Paldeck numbers, texts and stats: read from the game's own tables, and written as a PalSchema Pal when a skin gets its own entry.
// The tables have no field names inside, so the order below is the game's own. Every table must read exactly to its last byte, or it is refused.
const fs = require('fs'),
  path = require('path');
const fail = (m) => {
    const e = Error(m);
    e.user = true;
    throw e;
  },
  GAME = 'game:Pal-Windows.pak',
  T = 'Pal/Content/Pal/DataTable/',
  EN = 'Pal/Content/L10N/en/Pal/DataTable/Text/',
  LETTERS = 'BCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
// n name, i whole number, f number, b yes/no, s text, v three numbers, r rotation, e8/e16 a named choice, [x] a list, {} a group
const e8 = (n) => ({ e: n, z: 1 }),
  e16 = (n) => ({ e: n, z: 2 }),
  K = { Key: 'n' };
const STATS = {
  OverrideNameTextID: 'n',
  NamePrefixID: 'n',
  OverridePartnerSkillNameTextID: 'n',
  OverridePartnerSkillDescTextID: 'n',
  IsPal: 'b',
  Tribe: e16('EPalTribeID'),
  BPClass: 'n',
  ZukanIndex: 'i',
  ZukanIndexSuffix: 's',
  Size: e8('EPalSizeType'),
  Rarity: 'i',
  ElementType1: e8('EPalElementType'),
  ElementType2: e8('EPalElementType'),
  GenusCategory: e8('EPalGenusCategoryType'),
  Organization: e8('EPalOrganizationType'),
  Weapon: e8('EPalWeaponType'),
  WeaponEquip: 'b',
  HP: 'i',
  MeleeAttack: 'i',
  ShotAttack: 'i',
  Defense: 'i',
  Support: 'i',
  CraftSpeed: 'i',
  Friendship_HP: 'f',
  Friendship_ShotAttack: 'f',
  Friendship_Defense: 'f',
  Friendship_CraftSpeed: 'f',
  EnemyMaxHPRate: 'f',
  EnemyReceiveDamageRate: 'f',
  EnemyInflictDamageRate: 'f',
  EnemyWazaCoolTimeRate: 'f',
  CaptureRateCorrect: 'f',
  ExpRatio: 'f',
  Price: 'f',
  StatusResistUpRate: 'f',
  AIResponse: 'n',
  AISightResponse: 'n',
  SlowWalkSpeed: 'i',
  WalkSpeed: 'i',
  RunSpeed: 'i',
  RideSprintSpeed: 'i',
  TransportSpeed: 'i',
  SwimSpeed: 'i',
  SwimDashSpeed: 'i',
  IsBoss: 'b',
  IsTowerBoss: 'b',
  IsRaidBoss: 'b',
  UseBossHPGauge: 'b',
  BattleBGM: e8('EPalBattleBGMType'),
  IgnoreLeanBack: 'b',
  IgnoreBlowAway: 'b',
  IgnoreStun: 'b',
  MaxFullStomach: 'i',
  FullStomachDecreaseRate: 'f',
  FoodAmount: 'i',
  ViewingDistance: 'i',
  ViewingAngle: 'i',
  HearingRate: 'f',
  NooseTrap: 'b',
  Nocturnal: 'b',
  BiologicalGrade: 'i',
  Predator: 'b',
  Edible: 'b',
  Stamina: 'i',
  MaleProbability: 'i',
  CombiRank: 'i',
  CombiDuplicatePriority: 'i',
  IgnoreCombi: 'b',
  MeshCapsuleHalfHeight: 'f',
  MeshCapsuleRadius: 'f',
  MeshRelativeLocation: 'v',
  BestWorkSuitability: e8('EPalWorkSuitability'),
  ...Object.fromEntries(
    'EmitFlame Watering Seeding GenerateElectricity Handcraft Collection Deforest Mining OilExtraction ProductMedicine Cool Transport MonsterFarm'
      .split(' ')
      .map((k) => ['WorkSuitability_' + k, 'i']),
  ),
  PassiveSkill1: 'n',
  PassiveSkill2: 'n',
  PassiveSkill3: 'n',
  PassiveSkill4: 'n',
  FirstDefeatRewardItemID: 'n',
  IsUncapturable: 'b',
};
const SKILL = {
  RestrictionItems: [K],
  ActiveSkill: {
    SkillName: 'n',
    WazaID: e16('EPalWazaID'),
    bIdlelCostDecreaseEveryFrame: 'b',
    bIsExecSkillContinuation: 'b',
    bIsOneShotRideAction: 'b',
    bCanExecuteAdvanceAbort: 'b',
    AdvanceAbortMinimalProcTime: 'f',
    ActiveSkill_MainValue_Overview_EditorOnly: 'n',
    IsRidingActiveSkillNotWeapon: 'b',
    RidingActiveSkillNotWeaponCondition: e8('EPalRidingActiveSkillNotWeaponCondition'),
    bIsToggleRidingActiveSkillNotWeapon: 'b',
    ActiveSkill_MainValueByRank: ['f'],
    ActiveSkill_OverWriteCoolTimeByRank: ['f'],
    ActiveSkill_OverWriteEffectTimeByRank: ['f'],
  },
  PassiveSkills: [
    {
      SkillAndParametersArray: [
        {
          SkillName: K,
          Parameters: {
            DelayTime: 'f',
            WorkType: e8('EPalWorkType'),
            bAssignPassiveIgnoreCurrentWorkType: 'b',
            MapObjectId: [K],
            ItemId: [K],
            AssignOthers: 'b',
            TargetElementType: e8('EPalElementType'),
            PalTribeIds: [e16('EPalTribeID')],
            bNotAssignSelf: 'b',
            TriggerParam: { TargetTribeIds: [e16('EPalTribeID')] },
            ItemParam: {
              ItemTypeA: e8('EPalItemTypeA'),
              ItemTypeB: e8('EPalItemTypeB'),
              ItemIds: [K],
              ExcludedItemIds: [K],
              bIsContainNoItemId: 'b',
              WeaponType: e8('EPalWeaponType'),
              WeaponTypes: [e8('EPalWeaponType')],
              bMeleeOnly: 'b',
              bUseMeleeWeaponRule: 'b',
            },
            RegeneParam: { Interval: 'i' },
            OtherOtomoConditionParam: {
              TargetElementType: e8('EPalElementType'),
              TargetElementTypes: [e8('EPalElementType')],
              PalTribeIds: [e16('EPalTribeID')],
            },
            FloatValue1: 'f',
          },
        },
      ],
    },
  ],
  TextReferencePassiveSkills: [{ PassiveSkillIds: [K] }],
  bIsFunnelPal_ForUI: 'b',
  bHasBaseCampEffect_ForUI: 'b',
  bIsRideable_ForUI: 'b',
};
const ICON = {
    TextureID_8_2B2F889C43EB586246BDB981B6462ACA: 'i',
    IsSquare_5_116F13E54A95BA260E4C56848C50332E: 'b',
  },
  CAMERA = {
    LocationOffset: 'v',
    Rotator: 'r',
    PointLightOffset_1: 'v',
    PointLightIntensity_1: 'f',
    PointLightSize_1: 'f',
    PointLightOffset_2: 'v',
    PointLightIntensity_2: 'f',
    PointLightSize_2: 'f',
    RectLightOffset: 'v',
    RectLightRotator: 'r',
    RectLightIntensity: 'f',
    RectLightSize: 'f',
  };
const MOVES = { PalID: 'n', WazaID: e16('EPalWazaID'), Level: 'i' },
  COMBI = {
    ParentTribeA: e16('EPalTribeID'),
    ParentGenderA: e8('EPalGenderType'),
    ParentTribeB: e16('EPalTribeID'),
    ParentGenderB: e8('EPalGenderType'),
    ChildCharacterID: 'n',
  };
const DROPS = { CharacterID: 'n', Level: 'i' };
for (let k = 1; k <= 10; k++)
  Object.assign(DROPS, {
    ['ItemId' + k]: 'n',
    ['Rate' + k]: 'f',
    ['min' + k]: 'i',
    ['Max' + k]: 'i',
  });
DROPS.AreaType = e8('EPalDropAreaType');
for (let k = 1; k <= 10; k++)
  Object.assign(DROPS, {
    ['AreaItemId' + k]: 'n',
    ['AreaRate' + k]: 'f',
    ['AreaMin' + k]: 'i',
    ['AreaMax' + k]: 'i',
  });

// ---------- reading ----------
class In {
  constructor(x, o, n) {
    this.x = x;
    this.o = o;
    this.n = n;
  }
  name() {
    const i = this.x.readUInt32LE(this.o),
      k = this.x.readInt32LE(this.o + 4);
    this.o += 8;
    if (i >= this.n.length || k < 0 || k > 1e6) throw Error('name');
    return this.n[i] + (k ? '_' + (k - 1) : '');
  }
  val(t) {
    const x = this.x,
      o = this.o;
    if (t === 'n') return this.name();
    if (t === 'i') {
      this.o += 4;
      return x.readInt32LE(o);
    }
    if (t === 'f') {
      this.o += 4;
      return +x.readFloatLE(o).toFixed(6);
    }
    if (t === 'b') {
      this.o++;
      if (x[o] > 1) throw Error('bool');
      return !!x[o];
    }
    if (t === 's') {
      const n = x.readInt32LE(o);
      if (Math.abs(n) > 4e3) throw Error('text');
      this.o += 4 + (n < 0 ? -n * 2 : n);
      return n < 0
        ? x.toString('utf16le', o + 4, o + 2 - n * 2)
        : x.toString('latin1', o + 4, o + 3 + Math.max(1, n));
    }
    if (t === 'v' || t === 'r') {
      this.o += 24;
      const v = [0, 8, 16].map((k) => +x.readDoubleLE(o + k).toFixed(6));
      if (!v.every(Number.isFinite)) throw Error('number');
      return t === 'v' ? { X: v[0], Y: v[1], Z: v[2] } : { Pitch: v[0], Yaw: v[1], Roll: v[2] };
    }
    if (Array.isArray(t)) {
      const n = x.readInt32LE(o);
      if (n < 0 || n > 5000) throw Error('list');
      this.o += 4;
      return Array.from({ length: n }, () =>
        t[0].e ? { e: t[0].e, w: this.name().replace(/^.*::/, '') } : this.val(t[0]),
      );
    }
    if (t.e) {
      this.o += t.z;
      return { e: t.e, v: t.z === 2 ? x.readUInt16LE(o) : x[o] };
    }
    return this.group(t);
  }
  // only fields that differ from the default are stored; a list of runs says which, and a bit mask which of those are plain zero
  group(S) {
    const x = this.x,
      F = Object.keys(S),
      run = [];
    let k = 0,
      zeros = 0;
    for (;;) {
      const h = x.readUInt16LE(this.o);
      this.o += 2;
      k += h & 127;
      const c = h >> 9,
        z = !!(h & 128);
      if (k + c > F.length) throw Error('field');
      for (let i = 0; i < c; i++) run.push([F[k++], z]);
      if (z) zeros += c;
      if (h & 256) break;
    }
    const at = this.o;
    if (zeros) this.o += zeros <= 8 ? 1 : zeros <= 16 ? 2 : Math.ceil(zeros / 32) * 4;
    let q = 0;
    const out = {};
    for (const [f, z] of run) {
      let zero = false;
      if (z) {
        zero = !!((x[at + (q >> 3)] >> (q & 7)) & 1);
        q++;
      }
      out[f] = zero ? null : this.val(S[f]);
    }
    return out;
  }
}

function table(st, p, S) {
  st.deckTab = st.deckTab || new Map();
  if (st.deckTab.has(p)) return st.deckTab.get(p);
  const d = st.load(GAME, p);
  if (!d) throw Error('missing ' + p);
  const x = d.x,
    n = d.k.n;
  for (let o = 4; o < 48; o++) {
    const c = x.readInt32LE(o);
    if (c < 1 || c > 50000 || x.readUInt32LE(o + 4) >= n.length) continue;
    try {
      const r = new In(x, o + 4, n),
        out = new Map();
      for (let i = 0; i < c; i++) {
        const k = r.name();
        out.set(k, r.group(S));
      }
      if (r.o === x.length - 4) {
        st.deckTab.set(p, out);
        return out;
      }
    } catch {}
  }
  throw Error('The table ' + p.split('/').pop() + ' has a new layout.');
}

// a missing field has the default; for lists and groups that is "nothing"
const zero = (t) =>
  t === 'n'
    ? 'None'
    : t === 's'
      ? ''
      : t === 'b'
        ? false
        : t === 'i' || t === 'f'
          ? 0
          : t === 'v'
            ? { X: 0, Y: 0, Z: 0 }
            : t === 'r'
              ? { Pitch: 0, Yaw: 0, Roll: 0 }
              : Array.isArray(t)
                ? []
                : t.e
                  ? { e: t.e, v: 0 }
                  : {};
const DEF = { MeshRelativeLocation: null };
// choices are stored as numbers; their names are read from the game program, so they fit the installed version
function choices(st, name) {
  st.deckEnum = st.deckEnum || new Map();
  if (st.deckEnum.has(name)) return st.deckEnum.get(name);
  if (!st.deckExe) {
    const f = path.join(st.game, 'Pal/Binaries/Win64/Palworld-Win64-Shipping.exe');
    if (!fs.existsSync(f)) throw Error('no game program');
    st.deckExe = fs.readFileSync(f);
    clearTimeout(st.deckT);
    st.deckT = setTimeout(() => (st.deckExe = null), 6e4);
    st.deckT.unref?.();
  }
  const b = st.deckExe,
    k = Buffer.from('\0' + name + '::'),
    out = [];
  for (let i = b.indexOf(k); i >= 0; i = b.indexOf(k, i + 1)) {
    let j = i + k.length;
    while (b[j] > 32 && b[j] < 127 && j - i < 200) j++;
    const s = b.toString('latin1', i + k.length, j);
    if (b[j] === 0 && !out.includes(s)) out.push(s);
  }
  st.deckEnum.set(name, out);
  return out;
}

// a choice in a list is stored by its name instead
const word = (st, v) => v.w ?? choices(st, v.e)[v.v] ?? null;
const low = (m, k) => {
    if (m.has(k)) return m.get(k);
    const q = k.toLowerCase();
    for (const [a, b] of m) if (a.toLowerCase() === q) return b;
    return null;
  },
  keyOf = (m, k) => {
    if (m.has(k)) return k;
    const q = k.toLowerCase();
    for (const a of m.keys()) if (a.toLowerCase() === q) return a;
    return null;
  };
const stats = (st) => table(st, T + 'Character/DT_PalMonsterParameter_Common', STATS),
  rowOf = (st, id) => {
    const r = low(stats(st), id);
    if (!r) return null;
    const o = {};
    for (const [k, t] of Object.entries(STATS)) {
      let v = r[k];
      if (v === undefined || v === null) v = zero(t);
      o[k] = v && v.e ? word(st, v) : v;
    }
    return o;
  };
function texts(st, n) {
  st.deckText = st.deckText || new Map();
  if (st.deckText.has(n)) return st.deckText.get(n);
  const S = require('./skins.js'),
    d = st.load(GAME, EN + n) || st.load(GAME, T + 'Text/' + n),
    m = d ? S.nameTable(d) : new Map(),
    o = new Map([...m].map(([k, v]) => [k.toLowerCase(), v]));
  st.deckText.set(n, o);
  return o;
}

const text = (st, n, k) => texts(st, n).get(k.toLowerCase()) || '';
// the game's texts hold tags such as <characterName id=|SharkKid|/>
function tidy(st, s) {
  return s
    .replace(/<img [^>]*>/g, '')
    .replace(/\{Reference\w*\}/g, '')
    .replace(/\{\w+\}/g, '…')
    .replace(/<(\w+) id=\|([^|]*)\|[^>]*\/>/g, (m, k, id) =>
      /character/i.test(k)
        ? text(st, 'DT_PalNameText_Common', 'PAL_NAME_' + id) || id
        : /item/i.test(k)
          ? text(st, 'DT_ItemNameText_Common', 'ITEM_NAME_' + id) || id
          : /mapobject/i.test(k)
            ? text(st, 'DT_MapObjectNameText_Common', 'MAPOBJECT_NAME_' + id) || id
            : /skill|waza/i.test(k)
              ? text(st, 'DT_SkillNameText_Common', 'ACTION_SKILL_' + id) || id
              : /common/i.test(k)
                ? text(st, 'DT_UI_Common_Text_Common', id) || id.split('_').pop()
                : id,
    )
    .replace(/<[^>]*>/g, '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const moveName = (st, w) =>
    text(st, 'DT_SkillNameText_Common', 'ACTION_SKILL_' + w) ||
    w.replace(/^Unique_/, '').replace(/_/g, ' '),
  itemName = (st, i) => text(st, 'DT_ItemNameText_Common', 'ITEM_NAME_' + i) || i;
const moves = (st, id) =>
  [...table(st, T + 'Waza/DT_WazaMasterLevel_Common', MOVES).values()]
    .filter((r) => r.PalID?.toLowerCase() === id.toLowerCase() && r.WazaID)
    .map((r) => ({ id: word(st, r.WazaID), level: r.Level || 0 }))
    .filter((r) => r.id && r.id !== 'None')
    .sort((a, b) => a.level - b.level);
function drops(st, id) {
  const L = [...table(st, T + 'Character/DT_PalDropItem_Common', DROPS).values()]
      .filter((r) => r.CharacterID?.toLowerCase() === id.toLowerCase())
      .sort((a, b) => (a.Level || 0) - (b.Level || 0))[0],
    o = [];
  if (L)
    for (let k = 1; k <= 10; k++)
      if (L['ItemId' + k] && L['ItemId' + k] !== 'None' && L['Rate' + k] > 0)
        o.push({
          id: L['ItemId' + k],
          rate: L['Rate' + k],
          min: L['min' + k] || 0,
          max: L['Max' + k] || 0,
        });
  return o;
}

// ---------- which numbers are taken ----------
// Pals added by other mods: any PalSchema file with a Pal that has a Paldeck number
function modded(st) {
  const out = [],
    dirs = [path.join(st.game, 'Mods/NativeMods/UE4SS/Mods/PalSchema/mods')],
    ws = path.resolve(st.game, '../../workshop/content/1623730');
  try {
    for (const d of fs.readdirSync(ws)) dirs.push(path.join(ws, d));
  } catch {}
  const file = (f, mod) => {
    let t;
    try {
      if (fs.statSync(f).size > 3e6) return;
      t = fs.readFileSync(f, 'utf8');
    } catch {
      return;
    }
    if (!t.includes('ZukanIndex')) return;
    let j;
    try {
      j = JSON.parse(t.replace(/^\uFEFF/, ''));
    } catch {
      try {
        j = JSON.parse(
          t
            .replace(/^\uFEFF/, '')
            .replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s || '')
            .replace(/,(\s*[}\]])/g, '$1'),
        );
      } catch {
        return;
      }
    }
    const go = (v, k, d) => {
      if (!v || typeof v !== 'object' || d > 5) return;
      if (Number.isInteger(v.ZukanIndex) && v.ZukanIndex > 0)
        out.push({
          id: k,
          no: v.ZukanIndex,
          suffix: String(v.ZukanIndexSuffix || '').toUpperCase(),
          name: typeof v.Name === 'string' ? v.Name : k,
          mod,
        });
      else for (const [a, b] of Object.entries(v)) go(b, a, d + 1);
    };
    go(j, '', 0);
  };
  const walk = (d, mod, n) => {
    let L;
    try {
      L = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of L) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (n < 5) walk(p, mod || e.name, n + 1);
      } else if (/\.jsonc?$/i.test(e.name)) file(p, mod);
    }
  };
  walk(dirs[0], null, 0);
  for (const d of dirs.slice(1)) {
    let nm = path.basename(d);
    try {
      nm =
        JSON.parse(fs.readFileSync(path.join(d, 'Info.json'), 'utf8').replace(/^\uFEFF/, ''))
          .PackageName || nm;
    } catch {}
    walk(d, nm, 0);
  }
  return out;
}

// except: {mod,id} of the skin being edited, which may keep its own number
function taken(st, except = {}) {
  const S = require('./skins.js'),
    out = [];
  for (const [id, r] of stats(st))
    if (
      r.ZukanIndex > 0 &&
      r.IsPal &&
      !r.IsBoss &&
      !/^(BOSS|GYM|RAID|PREDATOR|SUMMON|QUEST)_/i.test(id)
    ) {
      const name = text(st, 'DT_PalNameText_Common', 'PAL_NAME_' + id);
      if (name)
        out.push({
          id,
          no: r.ZukanIndex,
          suffix: (r.ZukanIndexSuffix || '').toUpperCase(),
          name,
          mod: null,
        });
    }
  const mine = S.mods(st),
    own = new Set(mine.map((m) => m.mod));
  for (const e of modded(st))
    if (!own.has(e.mod) && !out.some((o) => o.id.toLowerCase() === e.id.toLowerCase())) out.push(e);
  for (const m of mine)
    for (const s of Object.values(m.skins))
      if (s.deck && s.deck.on && !(m.mod === except.mod && s.id === except.id))
        out.push({
          id: palId(s.pal, s.id),
          no: s.deck.no,
          suffix: s.deck.suffix,
          name: s.deck.name || s.name,
          mod: m.mod,
        });
  return out;
}

const palId = (pal, skin) => pal + skin;

// ---------- for the page ----------
const SHOWN = [
    'HP',
    'MeleeAttack',
    'ShotAttack',
    'Defense',
    'Support',
    'CraftSpeed',
    'WalkSpeed',
    'RunSpeed',
    'RideSprintSpeed',
    'SwimSpeed',
    'Stamina',
    'FoodAmount',
    'Rarity',
    'Price',
  ],
  WORKS = Object.keys(STATS).filter((k) => k.startsWith('WorkSuitability_')),
  RANGE = {
    HP: [1, 2000],
    MeleeAttack: [1, 2000],
    ShotAttack: [1, 2000],
    Defense: [1, 2000],
    Support: [1, 2000],
    CraftSpeed: [1, 2000],
    WalkSpeed: [1, 10000],
    RunSpeed: [1, 10000],
    RideSprintSpeed: [1, 10000],
    SwimSpeed: [1, 10000],
    Stamina: [1, 5000],
    FoodAmount: [1, 10],
    Rarity: [1, 20],
    Price: [1, 1e6],
  };
function look(st, id, except) {
  let r;
  try {
    r = rowOf(st, id);
  } catch (e) {
    fail(
      'The Paldeck information could not be read from this version of the game. Painting and shaping still work.',
    );
  }
  if (!r) return null;
  const key = keyOf(stats(st), id),
    no = r.ZukanIndex > 0 ? r.ZukanIndex : null,
    all = taken(st, except),
    same = no ? all.filter((t) => t.no === no) : [],
    sfx = (r.ZukanIndexSuffix || '').toUpperCase(),
    free = no
      ? LETTERS.slice(sfx ? LETTERS.indexOf(sfx) + 1 : 0)
          .concat(LETTERS)
          .find((l) => !same.some((t) => t.suffix === l)) || ''
      : '',
    pn =
      r.OverridePartnerSkillNameTextID !== 'None'
        ? r.OverridePartnerSkillNameTextID
        : 'PARTNERSKILL_' + key,
    pd =
      r.OverridePartnerSkillDescTextID !== 'None'
        ? r.OverridePartnerSkillDescTextID
        : 'PAL_FIRST_SPAWN_DESC_' + key;
  return {
    id: key,
    name: text(st, 'DT_PalNameText_Common', 'PAL_NAME_' + key) || key,
    no,
    suffix: sfx,
    next: free,
    taken: all.map((t) => ({ no: t.no, suffix: t.suffix, name: t.name, mod: t.mod })),
    size: r.Size,
    elements: [r.ElementType1, r.ElementType2].filter((e) => e && e !== 'None'),
    stats: Object.fromEntries(SHOWN.map((k) => [k, r[k]])),
    work: Object.fromEntries(WORKS.map((k) => [k.slice(16), r[k]])),
    range: RANGE,
    nocturnal: r.Nocturnal,
    male: r.MaleProbability,
    desc: tidy(st, text(st, 'DT_PalLongDescriptionText', 'PAL_LONG_DESC_' + key)),
    skill: {
      name: tidy(st, text(st, 'DT_SkillNameText_Common', pn)),
      desc: tidy(st, text(st, 'DT_PalFirstActivatedInfoText', pd)),
    },
    moves: moves(st, key).map((m) => ({ name: moveName(st, m.id), level: m.level })),
    drops: drops(st, key).map((d) => ({ ...d, name: itemName(st, d.id) })),
    elementList: choices(st, 'EPalElementType').filter((e) => !/^(MAX|EPal)/.test(e)),
  };
}

// checks and tidies what the page sends. Returns null when the skin has no entry of its own
function check(st, F, deck) {
  if (!deck || !deck.on) return null;
  const t = (v, n) =>
      String(v ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, n),
    no = Number(deck.no),
    suffix = t(deck.suffix, 3).toUpperCase(),
    base = look(st, F.pal, { mod: F.mod, id: F.id });
  if (!base) fail('This Pal has no stats in the game, so it cannot get a Paldeck entry.');
  if (!Number.isInteger(no) || no < 1 || no > 9999)
    fail('The Paldeck number must be a whole number from 1 to 9999.');
  if (!/^[A-Z]{0,2}$/.test(suffix))
    fail('The letter after the Paldeck number can be empty or A to Z.');
  const hit = base.taken.find((q) => q.no === no && q.suffix === suffix);
  if (hit)
    fail(
      `Paldeck number ${no}${suffix} is already used by ${hit.name}${hit.mod ? ' (' + hit.mod + ')' : ''}. Pick another number or letter.`,
    );
  const num = (v, b, lo, hi, what) => {
      const q = v === undefined || v === null || v === '' ? b : Number(v);
      if (!Number.isFinite(q) || (q !== b && (q < lo || q > hi)))
        fail(`${what} must be a number from ${lo} to ${hi}.`);
      return Math.round(q);
    },
    o = {
      on: true,
      no,
      suffix,
      name: t(deck.name, 40),
      short: t(deck.short, 120),
      long: t(deck.long, 600),
      stats: {},
      work: {},
      elements: [],
      partner: t(deck.partner, 60) || null,
    };
  for (const k of SHOWN) {
    const v = num((deck.stats || {})[k], base.stats[k], RANGE[k][0], RANGE[k][1], k);
    if (v !== base.stats[k]) o.stats[k] = v;
  }
  for (const k of Object.keys(base.work)) {
    const v = num((deck.work || {})[k], base.work[k], 0, 10, k);
    if (v !== base.work[k]) o.work[k] = v;
  }
  const E = (Array.isArray(deck.elements) ? deck.elements : [])
    .map(String)
    .filter((e) => e && e !== 'None');
  if (E.some((e) => !base.elementList.includes(e))) fail('Pick an element from the list.');
  o.elements = (E.length ? [...new Set(E)] : base.elements).slice(0, 2);
  const id = palId(F.pal, F.id);
  if (keyOf(stats(st), id))
    fail('The game already has a Pal called ' + id + '. Pick another skin id.');
  if (modded(st).some((m) => m.id.toLowerCase() === id.toLowerCase() && m.mod !== F.mod))
    fail('Another mod already has a Pal called ' + id + '. Pick another skin id.');
  if (o.partner) {
    const q = low(stats(st), o.partner);
    if (!q || q.IsPal === undefined) fail('Pick a Pal to breed with from the list.');
    o.partner = keyOf(stats(st), o.partner);
    if (o.partner === base.id)
      fail(
        'Pick a different Pal to breed with. Two of the same Pal would always hatch the new one instead of their own kind.',
      );
    const a = rowOf(st, base.id).Tribe,
      b = rowOf(st, o.partner).Tribe,
      c = [...table(st, T + 'Character/DT_PalCombiUnique', COMBI).values()].find((r) => {
        const x = r.ParentTribeA && word(st, r.ParentTribeA),
          y = r.ParentTribeB && word(st, r.ParentTribeB);
        return (x === a && y === b) || (x === b && y === a);
      });
    if (c)
      fail(
        `Those two parents already hatch ${text(st, 'DT_PalNameText_Common', 'PAL_NAME_' + c.ChildCharacterID) || c.ChildCharacterID} in the game. Pick another Pal to breed with.`,
      );
  }
  return o;
}

// ---------- the PalSchema files ----------
// the fields a working mod fills in, in the game's order
const SKIP = new Set([
  'OverrideNameTextID',
  'NamePrefixID',
  'IsPal',
  'AISightResponse',
  'FirstDefeatRewardItemID',
  'ZukanIndexSuffix',
]);
const plainOut = (st, v, S) => {
    const o = {};
    for (const [k, t] of Object.entries(S)) {
      const q = v[k];
      if (q === undefined) continue;
      o[k] = out(st, q === null ? zero(t) : q, t);
    }
    return o;
  },
  out = (st, v, t) =>
    Array.isArray(t)
      ? v.map((q) => out(st, q, t[0]))
      : t.e
        ? t.e +
          '::' +
          (word(st, v) ?? fail('A value in the game tables is not known: ' + t.e + ' ' + v.v))
        : typeof t === 'object'
          ? plainOut(st, v, t)
          : v;
function files(st, M) {
  const L = Object.values(M.skins).filter((s) => s.deck && s.deck.on);
  if (!L.length) return null;
  const pals = {},
    raw = {
      DT_PalCharacterIconDataTable: {},
      DT_PartnerSkillParameter: {},
      DT_PalCombiUnique: {},
      DT_partnerSkillIconDataTable: {},
      DT_PalUICaptureCameraOffsetData: {},
    },
    tribes = [];
  for (const s of L) {
    const D = s.deck,
      row = low(stats(st), s.pal),
      base = rowOf(st, s.pal),
      key = keyOf(stats(st), s.pal),
      id = palId(s.pal, s.id),
      bp = s.rows.find((r) => r.pal === s.pal) || s.rows[0],
      g = (q) => '/Game/' + q.slice(12) + '.' + q.split('/').pop() + '_C',
      tribe = (q) => 'EPalTribeID::' + q;
    if (!row) fail('The game has no stats for ' + s.pal + '.');
    tribes.push(id);
    const o = {};
    for (const [k, t] of Object.entries(STATS)) {
      if (SKIP.has(k)) continue;
      const v = row[k];
      o[k] =
        v === undefined && k === 'MeshRelativeLocation'
          ? undefined
          : out(st, v === undefined || v === null ? zero(t) : v, t);
      if (o[k] === undefined) delete o[k];
      if (k === 'ZukanIndex') {
        o[k] = D.no;
        o.ZukanIndexSuffix = D.suffix;
      }
    }
    Object.assign(o, D.stats);
    for (const [k, v] of Object.entries(D.work)) o['WorkSuitability_' + k] = v;
    const W = WORKS.reduce((a, k) => (o[k] > (o[a] || 0) ? k : a), '');
    if (Object.keys(D.work).length)
      o.BestWorkSuitability = 'EPalWorkSuitability::' + (W ? W.slice(16) : 'None');
    o.ElementType1 = 'EPalElementType::' + (D.elements[0] || 'None');
    o.ElementType2 = 'EPalElementType::' + (D.elements[1] || 'None');
    o.Tribe = tribe(id);
    o.BPClass = id;
    if (base.OverridePartnerSkillNameTextID === 'None')
      o.OverridePartnerSkillNameTextID = 'PARTNERSKILL_' + key;
    if (base.OverridePartnerSkillDescTextID === 'None')
      o.OverridePartnerSkillDescTextID = 'PAL_FIRST_SPAWN_DESC_' + key;
    o.IsBoss = o.IsTowerBoss = o.IsRaidBoss = o.UseBossHPGauge = false;
    // only the breeding set here may hatch it, so ordinary breeding results stay as they are
    o.IgnoreCombi = true;
    const name = D.name || s.name;
    Object.assign(o, {
      BlueprintAssetPath: g(bp.normal),
      Name: name,
      ShortDescription: D.short || name,
      LongDescription:
        D.long || tidy(st, text(st, 'DT_PalLongDescriptionText', 'PAL_LONG_DESC_' + key)) || name,
      AbilitiesByLevel: moves(st, key).map((m) => ({
        WazaID: 'EPalWazaID::' + m.id,
        Level: m.level,
      })),
      Loot: drops(st, key).map((d) => ({
        ItemId: d.id,
        DropChance: d.rate,
        Min: d.min,
        Max: d.max,
      })),
    });
    pals[id] = o;
    raw.DT_PalCharacterIconDataTable[id] = { Icon: `$resource/${M.mod}/T_${s.id}_icon` };
    for (const [n, p, S] of [
      ['DT_PartnerSkillParameter', 'PassiveSkill/DT_PartnerSkillParameter', SKILL],
      ['DT_partnerSkillIconDataTable', 'PartnerSkill/DT_partnerSkillIconDataTable', ICON],
      ['DT_PalUICaptureCameraOffsetData', 'UI/DT_PalUICaptureCameraOffsetData', CAMERA],
    ]) {
      const r = low(table(st, T + p, S), key);
      if (r) raw[n][id] = plainOut(st, r, S);
    }
    const pair = (a, b, c) => {
      raw.DT_PalCombiUnique[`${M.mod}_${a}_${b}`] = {
        ParentTribeA: tribe(a),
        ParentGenderA: 'EPalGenderType::None',
        ParentTribeB: tribe(b),
        ParentGenderB: 'EPalGenderType::None',
        ChildCharacterID: c,
      };
    };
    pair(id, id, id);
    if (D.partner) {
      const a = base.Tribe,
        b = rowOf(st, D.partner).Tribe;
      for (const [x, y] of [
        [a, b],
        [b, a],
        [id, b],
        [b, id],
      ])
        pair(x, y, id);
    }
  }
  for (const k of Object.keys(raw)) if (!Object.keys(raw[k]).length) delete raw[k];
  return { enums: { EPalTribeID: tribes }, pals, raw };
}

module.exports = {
  has: (st, id) => {
    try {
      return !!keyOf(stats(st), id);
    } catch {
      return false;
    }
  },
  look,
  check,
  files,
  palId,
  rowOf,
  table,
  stats,
  choices,
  taken,
  S: { STATS, SKILL, ICON, CAMERA, MOVES, COMBI, DROPS },
  T,
};
