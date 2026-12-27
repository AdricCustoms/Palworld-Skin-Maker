'use strict';
const $ = (i) => document.getElementById(i),
  H = { 'X-Token': TOKEN },
  APP = 'app' in document.documentElement.dataset;
const say = (t, k = '') => {
  $('msg').textContent = t;
  $('msg').className = k;
};

async function api(op, q = {}, body, as = 'json') {
  const r = await fetch('/api/' + op + '?' + new URLSearchParams(q), {
    method: body === undefined ? 'GET' : 'POST',
    headers: H,
    body,
  });
  if (!r.ok) {
    let m = 'The request failed (' + r.status + ').';
    try {
      m = (await r.json()).error || m;
    } catch {}
    throw Error(m);
  }
  return as === 'json' ? r.json() : as === 'buf' ? r.arrayBuffer() : r.blob();
}

const post = (op, o, q = {}) => api(op, q, JSON.stringify(o));
let busy = 0,
  later = null; // what to show once the current job is done
const guard =
  (f) =>
  async (...a) => {
    if (busy) return;
    busy++;
    try {
      await f(...a);
    } catch (e) {
      say(e.message, 'bad');
    } finally {
      busy--;
      if (!busy && later) {
        const go = later;
        later = null;
        guard(go)();
      }
    }
  };
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
  to64 = (u) => {
    let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  };
const esc = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    ),
  last = (p) => p.split('/').pop(),
  pic = (p) => `/api/icon?${new URLSearchParams({ p, t: TOKEN })}`,
  plain = (s) => s.toLowerCase().replace(/[\s_·]/g, '');
// game space (z up, left-handed) <-> view space (y up)
const swap = (a) => {
  const o = new Float32Array(a.length);
  for (let i = 0; i < a.length; i += 3) {
    o[i] = a[i];
    o[i + 1] = a[i + 2];
    o[i + 2] = a[i + 1];
  }
  return o;
};
const GAME = 'game:Pal-Windows.pak';
let HOME = { mods: [], changes: [], sources: [] },
  PALS = [],
  LOOKS = [],
  list = [],
  src = '',
  M = null;
// what is being made: {type:'replace',title} or {type:'skin',form,saved,meta}
let job = null,
  pal = null,
  bps = null;

// ---------- screens ----------
const SCREENS = ['home', 'models', 'pals', 'form', 'editor'];
let screen = 'home';
function show(s, title) {
  closeMenu();
  screen = s;
  for (const x of SCREENS) $(x).hidden = x !== s;
  $('back').hidden = s === 'home';
  $('options').hidden = s !== 'home';
  $('title').textContent = title || 'Palworld Skin Maker';
  $('details').hidden = !(s === 'editor' && job.type === 'skin');
  if (s === 'editor') draw();
}

async function goHome() {
  HOME = await api('home');
  const w = [];
  if (!HOME.game) w.push('Palworld was not found. Open Options to choose its folder.');
  if (!HOME.oodle) w.push('FModel is not set up yet. Open Options and follow the steps.');
  if (HOME.game && !HOME.schema)
    w.push(
      'PalSchema is not installed. You can make new skins, but Palworld needs PalSchema to show them. Options has a link to it.',
    );
  $('warn').innerHTML = w.map((t) => `<div class="note">${esc(t)}</div>`).join('');
  $('goNew').disabled = $('goReplace').disabled = !HOME.game || !HOME.oodle;
  const btn = (a, t, d) =>
      `<button data-a="${a}" ${Object.entries(d)
        .map(([k, v]) => `data-${k}="${esc(v)}"`)
        .join(' ')}>${t}</button>`,
    inst = (k, n, on) =>
      on
        ? `<span class="tag">Installed</span>${btn('install', 'Update in Palworld', { k, n })}${btn('uninstall', 'Uninstall', { k, n })}`
        : btn('install', 'Install into Palworld', { k, n });
  $('mods').innerHTML =
    (HOME.mods.length || HOME.changes.length ? '<h2>Continue a mod</h2>' : '') +
    HOME.mods
      .map(
        (m) =>
          `<div class="mod"><div><b>${esc(m.mod)}</b>${inst('skin', m.mod, m.installed)}${btn('folder', 'Open folder', { n: m.mod })}</div>${m.skins.map((s) => `<div class="skin"><img src="/api/skinicon?${new URLSearchParams({ mod: m.mod, id: s.id, t: TOKEN, v: Date.now() })}" alt=""><span>${esc(s.name)}<small>New skin for ${esc(s.palName)}</small></span>${btn('edit', 'Edit', { n: m.mod, i: s.id })}${m.skins.length > 1 ? btn('remove', 'Remove', { n: m.mod, i: s.id }) : ''}</div>`).join('')}</div>`,
      )
      .join('') +
    HOME.changes
      .map(
        (c) =>
          `<div class="mod"><div><b>${esc(c.name)}</b><span class="hint" style="margin:0">Changes existing Pals</span>${btn('open', 'Edit', { n: c.id })}${inst('replace', c.name, c.installed)}</div></div>`,
      )
      .join('');
  M = null;
  job = null;
  show('home');
}
$('goReplace').onclick = guard(() => openModels('all'));

// ---------- setup and options ----------
let suState = null,
  suTimer = 0;
const suSay = (t = '') => ($('suMsg').textContent = t);
function drawSetup(s) {
  const was = suState;
  suState = s;
  const tag = (id, ok, no) => {
    $(id).textContent = ok ? 'Ready' : no;
    $(id).classList.toggle('bad', !ok);
  };
  tag('suGameTag', s.game.ok, 'Not found');
  tag('suFmTag', s.fmodel.ok, 'Not set up');
  tag('suPsTag', s.schema, 'Not installed');
  $('suGameHelp').hidden = s.game.ok;
  $('suSteps').hidden = s.fmodel.ok;
  $('suPsHelp').hidden = $('suPsRow').hidden = s.schema;
  $('suZip').hidden = !s.fmodel.zip || s.fmodel.exe;
  $('suCopy').disabled = !s.game.ok;
  $('suWait').textContent = s.fmodel.exe
    ? 'FModel is in place. Now do step 3.'
    : 'This window notices by itself when you are done.';
  // a path being typed is left alone
  if (was?.game.path !== s.game.path) $('suGame').value = s.game.path;
  if (was?.fmodel.path !== s.fmodel.path) $('suFm').value = s.fmodel.path;
  const all = s.game.ok && s.fmodel.ok;
  $('suLead').textContent = all
    ? 'Everything Skin Maker needs is ready.'
    : 'Skin Maker reads the Pals from your own game. It needs to know where two things are.';
  $('suDone').textContent = s.first && all ? 'Start making skins' : 'Close';
  $('suDone').classList.toggle('primary', all);
}

async function openSetup() {
  suState = null;
  suSay();
  const s = await api('setup');
  $('suTitle').textContent = s.first ? 'Welcome to Skin Maker' : 'Options';
  drawSetup(s);
  if (!$('setup').open) $('setup').showModal();
  $('suTitle').focus();
  clearTimeout(suTimer);
  suTimer = setTimeout(watchSetup, 2000);
}

// FModel and Palworld are looked for again while something is missing
async function watchSetup() {
  if (!$('setup').open) return;
  if (!suState.game.ok || !suState.fmodel.ok || !suState.schema)
    try {
      drawSetup(await api('setup'));
    } catch {}
  suTimer = setTimeout(watchSetup, 2000);
}

async function pickFolder(what, p) {
  suSay();
  if (!p) return;
  try {
    const s = await post('setup', { [what]: p });
    drawSetup(s);
    $('suGame').value = s.game.path;
    if (s.fmodel.ok) $('suFm').value = s.fmodel.path;
  } catch (e) {
    suSay(e.message);
  }
}
for (const [what, box, go, title] of [
  ['game', 'suGame', 'suGameGo', 'Where is Palworld?'],
  ['fmodel', 'suFm', 'suFmGo', 'Where is FModel?'],
]) {
  $(box).onchange = () => pickFolder(what, $(box).value.trim());
  // only the program window can show the Windows folder chooser; in a browser the path is typed or pasted
  $(go).hidden = !APP;
  $(go).onclick = () => pickFolder(what, prompt('folder:' + title + '|' + $(box).value));
}
const suDo = (f) => async () => {
  suSay();
  try {
    await f();
  } catch (e) {
    suSay(e.message);
  }
};
for (const b of document.querySelectorAll('[data-link]'))
  b.onclick = suDo(() => post('link', { to: b.dataset.link }));
$('suDrop').onclick = suDo(() => post('folder', { fmodel: true }));
$('suCopy').onclick = suDo(async () => {
  await navigator.clipboard.writeText(suState.game.path);
  $('suCopy').textContent = 'Copied';
  setTimeout(() => ($('suCopy').textContent = "Copy the Palworld folder's path"), 1500);
});
$('suDone').onclick = () => $('setup').close();
$('setup').onclose = guard(async () => {
  clearTimeout(suTimer);
  await post('setup', { done: true });
  PALS = [];
  await goHome();
});
$('options').onclick = guard(openSetup);

let groups = [];
async function openModels(id) {
  $('msrc').innerHTML =
    '<option value="all">Palworld and all mods</option>' +
    [
      ['game', 'The game'],
      ['mine', 'My mods'],
      ['workshop', 'Workshop mods'],
      ['local', 'Other installed mods'],
    ]
      .map(([k, l]) => {
        const a = HOME.sources.filter(
          (x) => x.kind === k && (k !== 'mine' || /_99_P\.pak$/.test(x.id)),
        );
        return a.length
          ? `<optgroup label="${l}">${a.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</optgroup>`
          : '';
      })
      .join('');
  $('msrc').value = id;
  $('mq').value = '';
  list = [];
  groups = [];
  $('mgrid').innerHTML = '';
  show('models');
  say('Loading models…');
  if (id === 'all') groups = await api('allmodels');
  else {
    const s = HOME.sources.find((x) => x.id === id);
    groups = [
      { src: id, name: s?.name || '', kind: s?.kind, models: await api('assets', { s: id }) },
    ];
  }
  list = groups.flatMap((g) => g.models.map((m) => ({ ...m, src: g.src })));
  showModels();
  say('');
}

const tile = (i, t, url, sub) =>
  `<button class="tile" data-i="${i}">${url ? `<img loading="lazy" src="${esc(url)}" alt="">` : '<i></i>'}${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
const modPic = (x) =>
  x.pic
    ? `/api/modicon?${new URLSearchParams({ s: x.src, p: x.path, t: TOKEN })}`
    : x.icon
      ? pic(x.icon)
      : '';
function showModels() {
  const q = plain($('mq').value);
  let i = 0,
    o = '';
  for (const g of groups) {
    const own = plain(g.name).includes(q) && g.kind !== 'game';
    let t = '',
      n = 0;
    for (const x of g.models) {
      const k = i++;
      if (own || plain(x.title + x.name).includes(q)) {
        t += tile(k, x.title, modPic({ ...x, src: g.src }));
        n++;
      }
    }
    if (g.bad && (!q || own)) t = '<p class="hint">This mod could not be read.</p>';
    if (t)
      o +=
        (groups.length > 1
          ? `<h3 class="ghead">${esc(g.kind === 'game' ? 'Palworld' : g.name)}<small>${g.kind === 'workshop' ? 'Workshop mod, ' : g.kind === 'local' ? 'Installed mod, ' : ''}${n} ${n === 1 ? 'model' : 'models'}</small></h3>`
          : '') + t;
  }
  $('mgrid').innerHTML =
    o || `<p class="hint">${list.length ? 'No model matches.' : 'This mod has no models.'}</p>`;
}
$('mq').oninput = showModels;
$('msrc').onchange = guard(() => openModels($('msrc').value));
$('mgrid').onclick = (e) => {
  const b = e.target.closest('[data-i]');
  if (b)
    guard(async () => {
      const x = list[b.dataset.i];
      src = x.src;
      job = { type: 'replace' };
      if (src.startsWith('mine:')) $('mod').value = src.slice(5).replace(/_99_P\.pak$/, '');
      await edit(x.path, x.title);
    })();
};
$('goNew').onclick = guard(async () => {
  say('Loading Pals…');
  // read again every time: mods can be added while Skin Maker is open
  [HOME, PALS, LOOKS] = await Promise.all([api('home'), api('pals'), api('modlooks')]);
  $('pq').value = '';
  showPals();
  show('pals');
  say('');
});

function showPals() {
  const q = plain($('pq').value);
  // looks from mods come after the Pals, and only in a search
  const by = new Map();
  if (q)
    LOOKS.forEach((x, i) => {
      if (!plain(x.from).includes(q) && !plain(x.title + last(x.bp)).includes(q)) return;
      const own =
          PALS.find((p) => 'SK_' + p.id === last(x.path)) || PALS.find((p) => p.id === x.pal),
        url = x.pic ? modPic({ ...x, src: x.pic }) : own?.icon && pic(own.icon),
        t = tile('m' + i, x.title, url, 'for ' + x.palName);
      (by.get(x.src) || by.set(x.src, []).get(x.src)).push(t);
    });
  const mods = [...by]
    .map(([k, a]) => {
      const x = LOOKS.find((l) => l.src === k);
      return `<h3 class="ghead">${esc(x.from)}<small>${x.kind === 'workshop' ? 'Workshop mod, ' : 'Installed mod, '}${a.length} ${a.length === 1 ? 'look' : 'looks'}</small></h3>${a.join('')}`;
    })
    .join('');
  const pals =
    PALS.map((x, i) =>
      plain(x.name + x.id).includes(q)
        ? tile(
            i,
            x.name,
            x.icon && pic(x.icon),
            x.mods ? x.mods + (x.mods > 1 ? ' mod looks' : ' mod look') : '',
          )
        : '',
    ).join('');
  // a mod that was found but has nothing to start from: say so
  const none = HOME.sources.filter(
    (s) =>
      q.length > 2 &&
      /^(workshop|local)$/.test(s.kind) &&
      plain(s.name).includes(q) &&
      !LOOKS.some((x) => x.src === s.id),
  );
  const note = none.length
    ? `<p class="hint">${none.map((s) => esc(s.name)).join(', ')}: installed, but with no look a new skin can start from. To edit a model from a mod like this, go back and choose "Change an existing Pal".</p>`
    : '';
  $('pgrid').innerHTML = pals + mods + note || '<p class="hint">No Pal or mod matches.</p>';
}
$('pq').oninput = showPals;
$('pgrid').onclick = (e) => {
  const b = e.target.closest('[data-i]');
  if (!b) return;
  const k = b.dataset.i,
    x = k[0] === 'm' ? LOOKS[k.slice(1)] : null;
  guard(() => newForm(x ? PALS.find((p) => p.id === x.pal) : PALS[k], x))();
};

// ---------- skin form ----------
const nice = (n, p) => {
  const k = n.replace(/^BP_/, ''),
    own = last(p.normal).replace(/^BP_/, '');
  if (k === own) return 'Normal look';
  if (p.boss && k === last(p.boss).replace(/^BP_/, '')) return 'Alpha (boss) look';
  return (
    k
      .replace(new RegExp('^' + p.id + '_?', 'i'), '')
      .replace(/Skin0*(\d+)/i, 'official skin $1')
      .replace(/_/g, ' ') || k
  );
};

const bare = (n) => plain(n.replace(/_?(MiddleBoss|BOSS|GYM)\d*/i, '').replace(/_Normal$/, ''));
let idTouched = false;
// x: the look of a mod to start from, else the Pal's normal look
async function newForm(p, x) {
  say('Loading blueprints…');
  pal = p;
  bps = await api('blueprints', { p: p.id });
  job = { type: 'skin', form: null, saved: false, deck: undefined };
  fillForm({});
  if (x && bps.list.some((b) => b.path === x.bp)) {
    $('fBp').value = x.bp;
    matchBoss();
  }
  say('');
}

function options(L) {
  const by = new Map();
  L.forEach((b) => {
    const k = b.kind === 'game' ? 'From the game' : 'From ' + b.from;
    (by.get(k) || by.set(k, []).get(k)).push(b);
  });
  return [...by]
    .map(
      ([k, a]) =>
        `<optgroup label="${esc(k)}">${a.map((b) => `<option value="${esc(b.path)}">${esc(b.title || nice(b.name, pal))} (${esc(b.name)})</option>`).join('')}</optgroup>`,
    )
    .join('');
}

// lock: details of a skin that is already being edited, so its blueprint and id stay as they are
function fillForm(f, lock) {
  const v = (k, x) => ($(k).value = x ?? '');
  $('fIcon').src = pal.icon ? pic(pal.icon) : '';
  $('fIcon').hidden = !pal.icon;
  $('fPal').textContent = pal.name;
  $('fBps').hidden = !!lock;
  v('fName', f.name);
  v('fId', f.id);
  idTouched = !!f.id;
  $('fId').disabled = !!lock;
  v('fMod', f.mod ?? (HOME.mods.at(-1)?.mod || ''));
  $('fMod').disabled = !!(lock && job.saved);
  v('fAuthor', f.author ?? (HOME.mods.at(-1)?.author || ''));
  v('fVer', f.version || '1.0.0');
  $('fFree').checked = f.free !== false;
  $('fMods').innerHTML = HOME.mods.map((m) => `<option value="${esc(m.mod)}">`).join('');
  if (!lock) {
    $('fBp').innerHTML = options(bps.list.filter((b) => !b.boss));
    $('fBoss').innerHTML =
      '<option value="">Same as the normal version</option>' +
      options(bps.list.filter((b) => b.boss));
    $('fBp').value = bps.normal;
    if ($('fBp').selectedIndex < 0) $('fBp').selectedIndex = 0;
    matchBoss();
    $('fAlsoBox').hidden = !bps.also.length;
    $('fAlso').innerHTML = bps.also
      .map(
        (a) =>
          `<label class="c"><input type="checkbox" value="${esc(a.id)}">${esc(a.name)}</label>`,
      )
      .join('');
  }
  $('fGo').textContent = lock ? 'Back to editing' : 'Start editing';
  show('form', lock ? 'Skin details' : 'New skin for ' + pal.name);
  $('fName').focus();
}

function matchBoss() {
  const n = $('fBp').value,
    k = bare(last(n));
  $('fBoss').value =
    n === bps.normal && bps.boss
      ? bps.boss
      : (
          bps.list.find(
            (b) => b.boss && bare(b.name) === k && !/predator|raid|oilrig|gym/i.test(b.name),
          ) || { path: '' }
        ).path;
  if ($('fBoss').selectedIndex < 0) $('fBoss').value = '';
  const b = bps.list.find((b) => b.path === n);
  $('fBpHint').textContent =
    b && b.kind !== 'game'
      ? `Your skin will share some files with ${b.from}, so that mod must stay installed. Ask its author before you publish.`
      : 'Your skin begins as a copy of this look, with the same moves and animations.';
}
$('fBp').onchange = matchBoss;
$('fId').oninput = () => (idTouched = true);
$('fName').oninput = () => {
  if (idTouched) return;
  const w = $('fName')
    .value.normalize('NFD')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(' ')
    .filter((x) => x && x.toLowerCase() !== pal.name.toLowerCase());
  let id = w
    .map((x) => x[0].toUpperCase() + x.slice(1))
    .join('')
    .slice(0, 24);
  if (id && !/^[A-Z]/.test(id)) id = ('Skin' + id).slice(0, 24);
  $('fId').value = id.length === 1 ? id + '1' : id;
};

const readForm = () => ({
  ...(job.form || {
    pal: pal.id,
    normal: $('fBp').value,
    boss: $('fBoss').value,
    src: bps.list.find((b) => b.path === $('fBp').value)?.src || GAME,
    also: [...$('fAlso').querySelectorAll(':checked')].map((x) => x.value),
  }),
  name: $('fName').value.trim(),
  id: $('fId').value.trim(),
  free: $('fFree').checked,
  mod: $('fMod').value.trim(),
  author: $('fAuthor').value.trim(),
  version: $('fVer').value.trim(),
});
$('fGo').onclick = guard(async () => {
  const f = readForm(),
    r = await api('checkform', {}, JSON.stringify({ ...f, editing: job.saved }));
  say('');
  if (job.form) {
    job.meta = job.meta || JSON.stringify(f) !== JSON.stringify(job.form);
    job.form = f;
    show('editor', heading());
    status();
    return;
  }
  job.form = f;
  src = f.src;
  autoIcon = true;
  await edit(r.path);
});
$('details').onclick = () => {
  if (!busy) fillForm(job.form, true);
};

const heading = () =>
  job.type === 'skin' ? `${job.form.name} · new skin for ${pal.name}` : job.title;
$('back').onclick = guard(async () => {
  if (screen === 'form') {
    say('');
    if (job.form) return show('editor', heading());
    return show('pals');
  }
  if (screen !== 'editor') {
    await goHome();
    return say('');
  }
  if (!okLeave()) return;
  await dropChanges();
  await goHome();
  say('');
});
$('mods').onclick = (e) => {
  const b = e.target.closest('[data-a]');
  if (b)
    guard(async () => {
      const { a, n, i, k } = b.dataset;
      if (a === 'folder') return post('folder', { mod: n });
      if (a === 'open') return openModels(n);
      if (a === 'install' || a === 'uninstall') return installs(a, k, n);
      const m = HOME.mods.find((x) => x.mod === n),
        s = m.skins.find((x) => x.id === i);
      if (a === 'remove') {
        const w = await wornText(n, i);
        if (
          !confirm(
            (w ? w + '\n\n' : '') +
              `Remove "${s.name}" from ${n}? This cannot be undone from here.`,
          )
        )
          return;
        await post('removeskin', { mod: n, id: i });
        await goHome();
        return say('Removed ' + s.name, 'good');
      }
      if (!PALS.length) PALS = await api('pals');
      pal = PALS.find((p) => p.id === s.pal) || { id: s.pal, name: s.palName, normal: s.normal };
      job = {
        type: 'skin',
        saved: true,
        deck: s.deck || { on: false },
        form: {
          pal: s.pal,
          normal: s.normal,
          boss: s.boss,
          src: s.src,
          also: [],
          name: s.name,
          id: s.id,
          free: s.free,
          mod: m.mod,
          author: m.author,
          version: m.version,
        },
      };
      src = 'mine:' + n + '_P.pak';
      autoIcon = false;
      await edit(s.model);
      $('icon').src =
        `/api/skinicon?${new URLSearchParams({ mod: n, id: i, t: TOKEN, v: Date.now() })}`;
    })();
};

// Pals in a save keep the name of the skin they wear. Without the mod they lose their icon, so say so before it is taken out
const pals_ = (n) => (n === 1 ? '1 Pal' : n + ' Pals');
async function wornText(name, id) {
  say('Checking your worlds…');
  const r = await post('worn', { name, id });
  say('');
  const L = r.worlds.map(
      (w) =>
        `  ${w.name}: ${[w.skins && pals_(w.skins) + (w.skins === 1 ? ' wears' : ' wear') + ' this skin', w.pals && pals_(w.pals) + ' added by this mod'].filter(Boolean).join(', ')}`,
    ),
    o = [];
  if (L.length) o.push('Still used in your saved worlds:\n' + L.join('\n'));
  if (r.worlds.some((w) => w.skins))
    o.push(
      'A Pal that still wears a removed skin has no icon. In the game, first set it back to its normal look at the Pal Dressing Facility, then save and quit.',
    );
  if (r.worlds.some((w) => w.pals))
    o.push('Release the Pals this mod added first, or the save can have problems.');
  if (r.unread.length) o.push('Could not be checked: ' + r.unread.join(', ') + '.');
  return o.join('\n\n');
}

async function installs(op, kind, name) {
  const own =
    kind === 'skin' && HOME.mods.find((m) => m.mod === name)?.skins.some((s) => s.deck?.on);
  if (op === 'uninstall' && kind === 'skin') {
    const w = await wornText(name);
    if (w) {
      if (!confirm(w + `\n\nUninstall ${name} anyway?`)) return;
    } else if (
      own &&
      !confirm(
        name +
          ' adds its own Pal to the game. None were found in the worlds on this computer. If you caught any on a server, release them first. Uninstall now?',
      )
    )
      return;
  }
  if (op === 'install' && !confirm(`Copy ${name} into Palworld's mod folders?`)) return;
  await post(op, { kind, name });
  if (screen === 'home') await goHome();
  say(
    op === 'install'
      ? name + ' is installed. Start Palworld to see it.'
      : name + ' was removed from Palworld.',
    'good',
  );
}

// ---------- 3D view ----------
const cv = $('cv'),
  gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
let pr,
  U,
  vao,
  B = {},
  painter;
const sh = (t, s) => {
  const x = gl.createShader(t);
  gl.shaderSource(x, s);
  gl.compileShader(x);
  if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
  return x;
};

function initGL() {
  if (!gl) throw Error('This PC has no WebGL 2, so models cannot be shown.');
  painter = new Painter(gl);
  pr = gl.createProgram();
  gl.attachShader(
    pr,
    sh(
      gl.VERTEX_SHADER,
      `#version 300 es
in vec3 p;in vec3 n;in vec2 t;in float w;uniform mat4 m;uniform mat4 v;out vec3 N,Q;out vec2 T;out float W;void main(){gl_Position=m*vec4(p,1.);N=mat3(v)*n;Q=(v*vec4(p,1.)).xyz;T=t;W=w;}`,
    ),
  );
  gl.attachShader(
    pr,
    sh(
      gl.FRAGMENT_SHADER,
      `#version 300 es
precision highp float;in vec3 N,Q;in vec2 T;in float W;uniform sampler2D s,sm,se;uniform bool has,fx,line,cut;uniform float emis,spm,hl;out vec4 o;
void main(){if(line){o=vec4(.05,.06,.1,1);return;}vec3 c=has?texture(s,T).rgb:vec3(.62,.65,.72);vec3 n=normalize(N),V=normalize(-Q),L=normalize(vec3(.35,.6,.7)),H=normalize(L+V);if(dot(n,V)<0.)n=-n;float d=.5+.5*dot(n,L);vec3 r=c*(.45+.7*d*d);
if(fx){vec4 m=texture(sm,T);float ro=clamp(m.g,.05,1.),a=ro*ro,nh=max(dot(n,H),0.),q=nh*nh*(a*a-1.)+1.,D=min(a*a/(3.1416*q*q),60.),f=pow(1.-max(dot(n,V),0.),5.);vec3 R=reflect(-V,n);
 float sky=mix(smoothstep(-.35,.75,R.y)*.95+.12+.9*smoothstep(.86,.97,dot(R,L)),.62,ro*ro);vec3 F=mix(vec3(.08*m.a*spm),c,m.r);vec3 F1=F+(max(vec3(1.-ro),F)-F)*f;vec3 sp=F1*(sky*(m.r>0.?1.:.8)+D*.22*max(dot(n,L),0.));r=mix(r,sp+c*.12,m.r)+sp*(1.-m.r)*.8;}
if(emis>0.){vec3 e=pow(texture(se,T).rgb,vec3(2.2))*emis;r=pow(pow(max(r,0.),vec3(2.2))+e*1.2,vec3(1./2.2));}
r=mix(r,vec3(.35,.85,1.),hl*.6*smoothstep(.25,.75,W));float al=cut&&has?texture(s,T).a:1.;if(al<.02)discard;o=vec4(clamp(r,0.,1.)*al,al);}`,
    ),
  );
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr));
  U = Object.fromEntries(
    ['m', 'v', 's', 'sm', 'se', 'has', 'fx', 'line', 'cut', 'emis', 'spm', 'hl'].map((k) => [
      k,
      gl.getUniformLocation(pr, k),
    ]),
  );
  vao = gl.createVertexArray();
  for (const k of ['p', 'n', 't', 'w', 'i', 'l']) B[k] = gl.createBuffer();
}
let tool = 'orbit',
  wire = false,
  undo = [],
  redo = [],
  replaced = new Set(),
  added = [],
  baked = new Set(),
  deckInfo = null,
  meshStaged = false,
  moved = false,
  boneBase = null,
  drag = null,
  layers = [],
  cur = -1,
  hl = 0,
  autoIcon = true,
  iconNew = false,
  thumb = null;
const cam = { y: 0.6, x: 0.15, d: 300, t: [0, 0, 0] };
let shotCam = cam;
const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      for (let k = 0; k < 4; k++) o[i * 4 + j] += a[k * 4 + j] * b[i * 4 + k];
  return o;
};

function mats(k = cam, w = cv.clientWidth || 1, h = cv.clientHeight || 1) {
  const cy = Math.cos(k.y),
    sy = Math.sin(k.y),
    cx = Math.cos(k.x),
    sx = Math.sin(k.x),
    z = [sy * cx, sx, cy * cx],
    x = [cy, 0, -sy],
    y = [-sy * sx, cx, -cy * sx],
    e = z.map((v, i) => v * k.d + k.t[i]),
    dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const V = new Float32Array([
      x[0],
      y[0],
      z[0],
      0,
      x[1],
      y[1],
      z[1],
      0,
      x[2],
      y[2],
      z[2],
      0,
      -dt(x, e),
      -dt(y, e),
      -dt(z, e),
      1,
    ]),
    f = 1 / Math.tan(0.35),
    n = k.d / 100,
    r = k.d * 20;
  return {
    V,
    M: mul(
      new Float32Array([
        (f * h) / w,
        0,
        0,
        0,
        0,
        f,
        0,
        0,
        0,
        0,
        (r + n) / (n - r),
        -1,
        0,
        0,
        (2 * r * n) / (n - r),
        0,
      ]),
      V,
    ),
    x,
    y,
    z,
    e,
    f,
    w,
    h,
  };
}
let queued = false,
  stale = false;
const draw = () => {
  if (!queued) {
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (screen === 'editor')
        try {
          if (stale && M) {
            stale = false;
            painter.preview(layers);
          }
          paint();
        } catch (e) {
          say(e.message, 'bad');
        }
    });
  }
};

const repaint = () => {
  stale = true;
  draw();
};

// shot: draw a square picture of that many pixels from shotCam, on a clear background
function paint(shot) {
  const r = Math.min(2, devicePixelRatio || 1),
    W = shot || Math.round(cv.clientWidth * r),
    HH = shot || Math.round(cv.clientHeight * r);
  if (cv.width !== W || cv.height !== HH) {
    cv.width = W;
    cv.height = HH;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, HH);
  if (shot) gl.clearColor(0, 0, 0, 0);
  else gl.clearColor(0.165, 0.2, 0.267, 1);
  gl.enable(gl.DEPTH_TEST);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (!M) return;
  gl.useProgram(pr);
  const c = shot ? mats(shotCam, 1, 1) : mats();
  gl.uniformMatrix4fv(U.m, false, c.M);
  gl.uniformMatrix4fv(U.v, false, c.V);
  gl.uniform1i(U.s, 0);
  gl.uniform1i(U.sm, 1);
  gl.uniform1i(U.se, 2);
  gl.uniform1f(U.hl, shot ? 0 : hl);
  gl.bindVertexArray(vao);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1, 1);
  // eyes and mouths are see-through cards on top of the body, so they come last
  const face = (s) => M.mats[s.mat]?.kind === 'face',
    one = (s, i) => {
      if (M.hide.has(i)) return;
      const m = M.mats[s.mat],
        g = m && painter.groups.find((g) => g.base === m.base),
        t = g && g.show;
      gl.uniform1i(U.has, t && t.b ? 1 : 0);
      gl.uniform1i(U.fx, t && t.m ? 1 : 0);
      gl.uniform1f(U.emis, t && t.e ? t.emis : 0);
      gl.uniform1f(U.spm, (t && t.spec) || 1);
      gl.uniform1i(U.line, 0);
      if (t)
        [t.b, t.m, t.e].forEach((x, k) => {
          gl.activeTexture(gl.TEXTURE0 + k);
          gl.bindTexture(gl.TEXTURE_2D, x || t.b);
        });
      gl.activeTexture(gl.TEXTURE0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.i);
      gl.drawElements(gl.TRIANGLES, s.tris * 3, gl.UNSIGNED_INT, s.base * 4);
      if (wire && !shot) {
        gl.uniform1i(U.line, 1);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.l);
        gl.drawElements(gl.LINES, s.tris * 6, gl.UNSIGNED_INT, s.base * 8);
      }
    };
  gl.disable(gl.BLEND);
  gl.uniform1i(U.cut, 0);
  M.sections.forEach((s, i) => face(s) || one(s, i));
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform1i(U.cut, 1);
  M.sections.forEach((s, i) => face(s) && one(s, i));
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
}

function buf(b, name, a, n) {
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW);
  const l = gl.getAttribLocation(pr, name);
  gl.enableVertexAttribArray(l);
  gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
}

function smoothN(P, I, W) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2],
      x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (let j = 0; j < 3; j++) {
      const w = W[I[t + j]] * 3;
      N[w] += x;
      N[w + 1] += y;
      N[w + 2] += z;
    }
  }
  for (let i = 0; i < W.length; i++)
    if (W[i] === i) {
      const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
      N[i * 3] /= l;
      N[i * 3 + 1] /= l;
      N[i * 3 + 2] /= l;
    }
  for (let i = 0; i < W.length; i++)
    if (W[i] !== i) for (let j = 0; j < 3; j++) N[i * 3 + j] = N[W[i] * 3 + j];
  return N;
}

function upload() {
  M.sn = smoothN(M.P, M.I, M.W);
  const n = new Float32Array(M.P.length);
  for (let i = 0; i < n.length; i++) n[i] = M.N0[i] + M.sn[i] - M.sn0[i];
  buf(B.p, 'p', M.P, 3);
  buf(B.n, 'n', n, 3);
  draw();
}

// ---------- loading ----------
const dirty = () =>
  !!job &&
  !!M &&
  (moved ||
    meshStaged ||
    replaced.size > 0 ||
    layers.length > 0 ||
    iconNew ||
    !!job.meta ||
    !!job.deckMeta ||
    (job.type === 'skin' && !job.saved));
const okLeave = () => !dirty() || confirm('Discard the changes you have not saved?');
const clean = () => {
  moved = meshStaged = iconNew = false;
  layers = [];
  cur = -1;
  STROKES.clear();
  replaced = new Set();
  added = [];
  baked = new Set();
  undo = [];
  redo = [];
  boneBase = null;
  open_ = false;
  if (job) job.meta = job.deckMeta = false;
};

async function dropChanges() {
  if (M)
    for (const p of [...replaced, ...(meshStaged ? [M.path] : [])])
      await api('reset', { s: src, p }, '');
  clean();
}

async function edit(path, title) {
  const from = screen,
    old = $('title').textContent;
  if (title) job.title = title;
  M = null;
  deckInfo = null;
  thumb = null;
  clean();
  sel.clear();
  $('iconBox').hidden = job.type !== 'skin';
  $('modBox').hidden = job.type === 'skin';
  $('shareHint').textContent =
    job.type === 'skin'
      ? 'The folder is ready to upload to the Steam Workshop. Try the skin in your own game first.'
      : 'The folder holds the .pak file to share.';
  show('editor', heading());
  setTab('paint');
  try {
    await openModel(path);
  } catch (e) {
    M = null;
    if (from === 'form') job.form = null;
    show(from, old);
    throw e;
  }
}

async function getTex(p, full) {
  const b = await api('tex', { s: src, p, ...(full ? { full: 1 } : {}) }, undefined, 'buf'),
    h = new Uint32Array(b, 0, 2);
  return { w: h[0], h: h[1], px: new Uint8Array(b, 8) };
}

async function loadGroup(g) {
  const G = (p) => p && getTex(p).catch(() => null);
  const [b, m, e] = await Promise.all([
    getTex(g.base),
    g.can ? G(g.mask) : null,
    g.can ? G(g.glow) : null,
  ]);
  g.src = b;
  painter.setTextures(g, b, m, e);
  repaint();
}

// keep: the model was swapped for an imported one; paint and the camera stay
async function openModel(p, keep) {
  say('Loading the model…');
  const v = await api('mesh', { s: src, p }),
    P = swap(new Float32Array(b64(v.pos).buffer)),
    nb = new Int8Array(b64(v.nrm).buffer),
    N0 = new Float32Array(P.length);
  for (let i = 0; i < v.verts; i++) {
    N0[i * 3] = nb[i * 3] / 127;
    N0[i * 3 + 1] = nb[i * 3 + 2] / 127;
    N0[i * 3 + 2] = nb[i * 3 + 1] / 127;
  }
  const ib = b64(v.idx).buffer,
    I = Uint32Array.from(v.idxSize === 2 ? new Uint16Array(ib) : new Uint32Array(ib)),
    W = new Uint32Array(v.verts),
    k = new Map();
  for (let i = 0; i < v.verts; i++) {
    const q = P[i * 3].toFixed(3) + ',' + P[i * 3 + 1].toFixed(3) + ',' + P[i * 3 + 2].toFixed(3);
    if (!k.has(q)) k.set(q, i);
    W[i] = k.get(q);
  }
  const old = M;
  M = {
    ...v,
    P,
    P0: P.slice(),
    N0,
    I,
    W,
    hide: new Set(),
    bi: new Uint16Array(b64(v.bi).buffer),
    bw: b64(v.bw),
    uv: new Float32Array(b64(v.uv).buffer),
  };
  M.props = [];
  M.sections.forEach((s, i) => {
    const m = M.mats[s.mat];
    if (!m?.prop || !s.tris) return;
    const b = M.bones.length,
      V = new Set(I.subarray(s.base, s.base + s.tris * 3)),
      c = [0, 0, 0];
    for (const v of V) {
      for (let j = 0; j < 3; j++) c[j] += P[v * 3 + j] / V.size;
      M.bw.fill(0, v * M.inf, (v + 1) * M.inf);
      M.bw[v * M.inf] = 255;
      M.bi[v * M.inf] = b;
    }
    M.bones.push({ name: m.slot.slice(5), parent: -1, pos: [c[0], c[2], c[1]], prop: true });
    M.props.push({ b, sec: i, follows: s.bone });
  });
  // turn windings so computed normals face the same way as the stored ones
  let sg = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      u = [0, 1, 2].map((j) => P[b + j] - P[a + j]),
      w = [0, 1, 2].map((j) => P[c + j] - P[a + j]);
    sg +=
      (u[1] * w[2] - u[2] * w[1]) * N0[a] +
      (u[2] * w[0] - u[0] * w[2]) * N0[a + 1] +
      (u[0] * w[1] - u[1] * w[0]) * N0[a + 2];
  }
  if (sg < 0)
    for (let t = 0; t < I.length; t += 3) {
      const x = I[t + 1];
      I[t + 1] = I[t + 2];
      I[t + 2] = x;
    }
  M.sn0 = smoothN(P, I, W);
  const adj = new Map(),
    link = (a, b) => {
      let s = adj.get(a);
      if (!s) adj.set(a, (s = new Set()));
      s.add(b);
    };
  for (let t = 0; t < I.length; t += 3)
    for (let j = 0; j < 3; j++) {
      const a = W[I[t + j]],
        b = W[I[t + ((j + 1) % 3)]];
      if (a !== b) {
        link(a, b);
        link(b, a);
      }
    }
  M.adj = adj;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], P[i]);
    hi[i % 3] = Math.max(hi[i % 3], P[i]);
  }
  M.size = Math.hypot(...hi.map((v, i) => v - lo[i]));
  M.mid = lo.map((v, i) => (v + hi[i]) / 2);
  if (keep && old) {
    M.size = old.size;
    M.mid = old.mid;
  }
  hov = null;
  hush = '';
  hl = 0;
  buf(B.w, 'w', new Float32Array(M.verts), 1);
  buf(B.t, 't', M.uv, 2);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.i);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
  const L = new Uint32Array(I.length * 2);
  for (let t = 0; t < I.length; t += 3)
    L.set([I[t], I[t + 1], I[t + 1], I[t + 2], I[t + 2], I[t]], t * 2);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.l);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, L, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  undo = [];
  redo = [];
  moved = false;
  boneBase = null;
  if (!keep) {
    clean();
    fit();
  }
  painter.setModel(M);
  upload();
  panel();
  const bad = [];
  await Promise.all(painter.groups.map((g) => loadGroup(g).catch((e) => bad.push(e.message))));
  syncPaint();
  bad.length ? say('One texture cannot be shown: ' + bad[0], 'bad') : say('');
  draw();
}

function fit() {
  cam.t = [...M.mid];
  cam.d = M.size * 1.6;
  cam.y = 0.6;
  cam.x = 0.12;
  draw();
}

// ---------- dropdown lists ----------
// Windows draws a normal dropdown as a separate window, which can fail to open and is missing in recordings, so the list is
// drawn in the page. The <select> stays: it holds the value and shows the current choice.
let menu = null;
function closeMenu(focus) {
  if (!menu) return;
  const m = menu;
  menu = null;
  m.box.remove();
  m.sel.removeAttribute('aria-expanded');
  if (focus) m.sel.focus();
}

function openMenu(sel) {
  closeMenu();
  if (sel.disabled || !sel.options.length) return;
  const box = document.createElement('div'),
    opts = [...sel.options];
  box.className = 'menu';
  box.innerHTML =
    (opts.length > 12
      ? '<input type="search" placeholder="Search" aria-label="Search this list">'
      : '') + '<div role="listbox" tabindex="-1"></div>';
  const lst = box.lastChild,
    q = opts.length > 12 ? box.firstChild : null;
  let at = -1,
    rows = [];
  const mark = (i, scroll) => {
    rows[at]?.classList.remove('at');
    at = i;
    const e = rows[i];
    if (!e) return;
    e.classList.add('at');
    if (scroll) e.scrollIntoView({ block: 'nearest' });
  };
  const fill = () => {
    const f = q ? plain(q.value) : '';
    let grp = null,
      o = '';
    opts.forEach((x, i) => {
      if (f && !plain(x.textContent).includes(f)) return;
      const p = x.parentNode.label || null;
      if (p !== grp) {
        grp = p;
        if (p) o += `<b>${esc(p)}</b>`;
      }
      o += `<div role="option" data-i="${i}" aria-selected="${i === sel.selectedIndex}">${esc(f ? x.textContent.trim() : x.textContent)}</div>`;
    });
    lst.innerHTML = o || '<p class="hint">Nothing matches.</p>';
    rows = [...lst.querySelectorAll('[data-i]')];
    at = -1;
  };
  const choose = (e) => {
    const i = +e.dataset.i,
      ch = i !== sel.selectedIndex;
    closeMenu(true);
    if (ch) {
      sel.selectedIndex = i;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };
  lst.onclick = (e) => {
    const x = e.target.closest('[data-i]');
    if (x) choose(x);
  };
  lst.onpointermove = (e) => {
    const x = e.target.closest('[data-i]');
    if (x && !x.classList.contains('at')) mark(rows.indexOf(x));
  };
  if (q)
    q.oninput = () => {
      fill();
      mark(0, true);
    };
  box.onkeydown = (e) => {
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      if (rows.length)
        mark(Math.max(0, Math.min(rows.length - 1, at + (k === 'ArrowDown' ? 1 : -1))), true);
    } else if (k === 'Enter') {
      e.preventDefault();
      if (rows[at]) choose(rows[at]);
    } else if (k === 'Escape' || k === 'Tab') {
      e.preventDefault();
      closeMenu(true);
    }
    e.stopPropagation();
  };
  const b = sel.getBoundingClientRect(),
    down = innerHeight - b.bottom - 12,
    up = b.top - 12,
    flip = down < 260 && up > down;
  Object.assign(box.style, {
    left: b.left + 'px',
    width: b.width + 'px',
    maxHeight: Math.min(520, flip ? up : down) + 'px',
    ...(flip ? { bottom: innerHeight - b.top + 4 + 'px' } : { top: b.bottom + 4 + 'px' }),
  });
  menu = { sel, box };
  sel.setAttribute('aria-expanded', 'true');
  document.body.append(box);
  fill();
  (q || lst).focus({ preventScroll: true });
  const now = rows.findIndex((e) => +e.dataset.i === sel.selectedIndex);
  mark(now, false);
  rows[now]?.scrollIntoView({ block: 'center' });
}

function dropdown(s) {
  s.addEventListener('mousedown', (e) => {
    e.preventDefault();
    if (e.button) return;
    const mine = menu && menu.sel === s;
    mine ? closeMenu(true) : openMenu(s);
  });
  s.addEventListener('keydown', (e) => {
    if (
      e.key === ' ' ||
      e.key === 'Enter' ||
      e.key === 'F4' ||
      (e.altKey && /^Arrow(Up|Down)$/.test(e.key))
    ) {
      e.preventDefault();
      openMenu(s);
    }
  });
}
document.querySelectorAll('select').forEach(dropdown);
addEventListener(
  'pointerdown',
  (e) => {
    if (menu && !menu.box.contains(e.target) && e.target !== menu.sel) closeMenu();
  },
  true,
);
addEventListener('resize', () => closeMenu());
addEventListener(
  'wheel',
  (e) => {
    if (menu && !menu.box.contains(e.target)) closeMenu();
  },
  { capture: true, passive: true },
);

// ---------- body parts ----------
const WORDS = {
  pelvis: 'hips',
  clavicle: 'shoulder',
  upperarm: 'upper arm',
  lowerarm: 'forearm',
  calf: 'shin',
  ball: 'toes',
  spine: 'body',
  upperleg: 'thigh',
  lowerleg: 'shin',
  upperjaw: 'upper jaw',
  lowerjaw: 'lower jaw',
  jow: 'jaw',
  tale: 'tail',
};

function partName(n) {
  let s = n
      .replace(/^(Bip\d*|b|bn|jnt|j)[_ ]/i, '')
      .replace(/_?dummy_?/i, '')
      .replace(/([a-z0-9])([LR])$/, '$1_$2'),
    side = '';
  s = s.replace(/(^|[_. ])([lr])(?=$|[_. ])/i, (m, a, c) => {
    side = /l/i.test(c) ? ' (left)' : ' (right)';
    return a;
  });
  s = s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-z])(\d)/gi, '$1 $2')
    .replace(/[_.]+/g, ' ')
    .replace(/\b0+(\d)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  s = s
    .split(' ')
    .map((w) => WORDS[w] || w)
    .join(' ');
  return s ? s[0].toUpperCase() + s.slice(1) + side : n;
}

// bones that move nothing, or exactly what their parent moves, are left out
function parts() {
  const out = [],
    S = M.bones.map((_, i) => painter.weights(i).reduce((a, v) => a + v, 0));
  M.bones.forEach((b, i) => {
    if (b.prop) return out.push({ i, up: out[0].i, depth: 1, name: partName(b.name), prop: true });
    let p = b.parent;
    while (p >= 0 && !out.some((o) => o.i === p)) p = M.bones[p].parent;
    const up = out.find((o) => o.i === p);
    if (S[i] < 0.5 || (up && S[i] > S[p] * 0.999)) return;
    out.push({
      i,
      up: up ? up.i : -1,
      depth: up ? up.depth + 1 : 0,
      name: out.length ? partName(b.name) : 'Whole body',
    });
  });
  return out;
}

const part = (i) =>
  M.parts.find((p) => p.i === i) || { name: partName(M.bones[i]?.name || '?'), up: -1 };
function near(i) {
  while (i >= 0 && !M.parts.some((p) => p.i === i)) i = M.bones[i].parent;
  return i < 0 ? M.parts[0].i : i;
}

// what hangs on a part: straight through the trunk, so the body lists head, arms, legs and tail
const TRUNK = /\b(body|hips|chest|waist|torso|neck)\b/i,
  LIMB = [
    [/^(shoulder|upper arm|arm)\b/i, 'Arm'],
    [/^leg\b.*\bfront\b/i, 'Front leg'],
    [/^leg\b.*\bback\b/i, 'Back leg'],
    [/^(thigh|leg)\b/i, 'Leg'],
    [/^neck\b/i, 'Head and neck'],
    [/^tail\b/i, 'Tail'],
  ];
function attached(i) {
  const out = [],
    trunk = TRUNK.test(part(i).name),
    head = (u) => M.parts.some((p) => p.up === u && (/\bhead\b/i.test(p.name) || head(p.i))),
    walk = (u) => {
      for (const p of M.parts)
        if (p.up === u) {
          if (p.prop) out.push({ i: p.i, own: p.name, name: p.name });
          else if (trunk && TRUNK.test(p.name) && (!/^neck\b/i.test(p.name) || head(p.i)))
            walk(p.i);
          else {
            const l =
              trunk &&
              LIMB.find(
                (l) =>
                  l[0].test(p.name) &&
                  (l[1] !== 'Head and neck' || !M.parts.some((q) => /\bhead\b/i.test(q.name))),
              );
            out.push({
              i: p.i,
              own: p.name,
              name: l ? l[1] + (p.name.match(/ \((left|right)\)$/) || [''])[0] : p.name,
            });
          }
        }
    };
  walk(i);
  return out.map((o) => ({
    i: o.i,
    name: out.filter((q) => q.name === o.name).length > 1 ? o.own : o.name,
  }));
}

// Areas are lists of part numbers. A limb is everything hanging on one attachment (Head, Arm, Tail…); what is left over is the body.
const sel = new Set();
let unit = 'limb';
const all = () => M.parts.map((p) => p.i),
  same = (a, b) => (a || all()).join() === (b || all()).join(),
  order = (a) => all().filter((i) => a.includes(i)),
  chosen = () => (sel.size ? order([...sel]) : null);
function limbs() {
  const under = (i) => [i, ...M.parts.filter((p) => p.up === i).flatMap((p) => under(p.i))],
    L = attached(M.parts[0].i).map((p) => ({ name: p.name, parts: order(under(p.i)) })),
    used = new Set(L.flatMap((l) => l.parts)),
    rest = all().filter((i) => !used.has(i));
  return [{ name: 'Body', parts: rest }, ...L];
}

const unitOf = (i) =>
  unit === 'all' ? all() : unit === 'limb' ? M.limbs.find((l) => l.parts.includes(i)).parts : [i];
function areaName(a) {
  if (!a || a.length === M.parts.length) return 'Whole Pal';
  const s = new Set(a),
    n = [];
  for (const l of M.limbs)
    if (l.parts.every((i) => s.has(i))) {
      n.push(l.name);
      l.parts.forEach((i) => s.delete(i));
    }
  for (const i of s) n.push(i === M.parts[0].i ? 'Base' : part(i).name);
  return n.length > 4
    ? n.slice(0, 3).join(', ') + ' and ' + (n.length - 3) + ' more'
    : n.join(', ');
}

// a saved skin's materials end in its id, such as MI_PinkCat_Body_TopHat
function sectionName(s, i) {
  const p = M.props.find((p) => p.sec === i);
  if (p) return part(p.b).name;
  let n = M.mats[s.mat]?.name || 'part ' + (i + 1);
  const end = job.type === 'skin' ? '_' + job.form.id : '';
  if (end && n.endsWith(end)) n = n.slice(0, -end.length);
  return partName(
    n
      .replace(/^M[Il]_/, '')
      .replace(/^.*_(?=(eye|mouth|body|brow|extra|parts|fur|wing|jewel|weapon))/i, ''),
  );
}

function panel() {
  $('info').textContent = `${M.verts.toLocaleString()} points, ${M.tris.toLocaleString()} faces`;
  M.parts = parts();
  M.limbs = limbs();
  painter.partOf = M.bones.map((_, i) => near(i));
  painter.cacheW.clear();
  for (const i of [...sel]) if (!M.parts.some((p) => p.i === i)) sel.delete(i);
  bone100();
  $('parts').innerHTML = M.sections
    .map(
      (s, i) =>
        `<label class="c"><input type="checkbox" data-s="${i}" checked>${esc(sectionName(s, i))}</label>`,
    )
    .join('');
  $('blendHint').textContent =
    (M.morphs
      ? 'This model has facial expressions, so on the Pal itself only move points. You can add new parts.'
      : "You can move, add or delete geometry. Keep the Pal's material names.") +
    ' A new part such as a hat needs its own material; it then gets its own material slot and textures.';
  const seen = new Map();
  M.mats.forEach((m) =>
    m.textures.forEach((t) => {
      if (!seen.has(t.path))
        seen.set(t.path, { ...t, base: M.mats.some((x) => x.base === t.path) });
    }),
  );
  const what = (t) =>
    t.base
      ? 'Color'
      : /metallic/i.test(t.param)
        ? 'Metal and shine'
        : /emissive/i.test(t.param)
          ? 'Glow'
          : /normal/i.test(t.param)
            ? 'Surface bumps'
            : t.param;
  $('texs').innerHTML =
    [...seen.values()]
      .sort((a, b) => b.base - a.base)
      .map(
        (t) =>
          `<div class="tex" data-p="${esc(t.path)}"><b>${esc(last(t.path))}</b><small>${esc(what(t))}</small><div class="row"><button data-a="png">Export PNG</button><button data-a="put">Replace</button></div></div>`,
      )
      .join('') || '<p class="hint">No textures found.</p>';
  propList();
  light();
  status();
}

function status() {
  if (!job) return;
  const c = [],
    n = replaced.size;
  if (moved || meshStaged) c.push('model shape');
  if (layers.length)
    c.push(layers.length + (layers.length > 1 ? ' painted parts' : ' painted part'));
  if (n) c.push(n + (n > 1 ? ' replaced textures' : ' replaced texture'));
  if (iconNew) c.push('icon');
  if (job.meta) c.push('skin details');
  if (job.deckMeta) c.push('Paldeck entry');
  const any = c.length || (job.type === 'skin' && !job.saved);
  $('chg').textContent = c.length
    ? 'Not saved yet: ' + c.join(', ') + '.'
    : any
      ? 'This skin has not been saved yet.'
      : 'Everything is saved.';
  $('undo').disabled = !undo.length;
  $('redo').disabled = !redo.length;
  $('save').disabled = !any;
  $('reset').disabled = !c.length;
  const d = job.type === 'skin' && job.deck;
  $('deckLine').hidden = !d;
  if (d)
    $('deckLine').textContent = d.on
      ? `Paldeck entry: ${numOf(d.no, d.suffix)} ${d.name || job.form.name}${d.partner ? '' : ', without a way to hatch it yet'}. Change it in the Paldeck tab.`
      : 'No Paldeck entry of its own. You can add one in the Paldeck tab.';
  $('save').textContent = job.type === 'skin' ? 'Save skin' : 'Save mod';
}

// ---------- undo: the shape and the paint together ----------
const snap = () => ({ P: M.P, L: JSON.stringify(layers), cur, moved }),
  push = () => {
    undo.push(snap());
    if (undo.length > 60) undo.shift();
    redo = [];
  };
function step(a, b) {
  if (!a.length || drag || busy || !M) return;
  b.push(snap());
  const s = a.pop(),
    sh = s.P !== M.P;
  M.P = s.P;
  moved = s.moved;
  layers = JSON.parse(s.L);
  cur = layers[s.cur] ? s.cur : -1;
  open_ = false;
  bone100();
  if (sh) upload();
  light();
  syncPaint();
  repaint();
  status();
}

// back to how the model was opened or last saved. Paint and shape changes stay in the undo list; imported files cannot
async function resetModel() {
  if (!M) return;
  const p = M.path;
  if (!replaced.size && !meshStaged) {
    if (!moved && !layers.length) return say('This model has no unsaved changes.');
    push();
    layers = [];
    cur = -1;
    open_ = false;
    const sh = moved;
    M.P = M.P0.slice();
    moved = false;
    bone100();
    if (sh) upload();
    syncPaint();
    light();
    repaint();
    status();
    return say('The model is reset. Undo brings your changes back.', 'good');
  }
  if (
    !confirm(
      'Reset the model? This also removes the model and textures you imported since the last save, and cannot be undone.',
    )
  )
    return;
  const k = { m: job.meta, d: job.deckMeta, i: iconNew };
  await dropChanges();
  await openModel(p);
  job.meta = k.m;
  job.deckMeta = k.d;
  iconNew = k.i;
  status();
  say('The model is reset.', 'good');
}
$('resetModel').onclick = guard(resetModel);
$('undo').onclick = () => step(undo, redo);
$('redo').onclick = () => step(redo, undo);

// ---------- paint panel ----------
const SL = {
    amount: ['Strength', 0, 1, 0.01],
    detail: ['Keep texture detail', 0, 1, 0.01],
    soft: ['Edge softness', 0.02, 1, 0.01],
    tol: ['How close the color must be', 0.05, 0.8, 0.01],
    hue: ['Change hue', -180, 180, 1],
    sat: ['Color strength', 0, 2, 0.01],
    lig: ['Brightness', 0.2, 2, 0.01],
    stars: ['Stars', 0, 2, 0.05],
    scale: ['Cloud size', 0.3, 3, 0.05],
    seed: ['Pattern', 0, 50, 1],
  },
  FX = {
    metal: ['Metal', 'matte', 'polished metal'],
    shine: ['Shine', 'rough', 'mirror'],
    spec: ['Specular', 'soft', 'strong'],
    glow: ['Glow', 'off', 'bright'],
  };
const pct = (k, v) =>
  k === 'hue'
    ? v + '°'
    : k === 'seed'
      ? v
      : k === 'scale'
        ? (+v).toFixed(1) + 'x'
        : Math.round(v * 100) + '%';
const slider = (k, l, v, a, b, s) =>
  `<div class="sl"><span>${l}<output>${pct(k, v)}</output></span><input type="range" data-k="${k}" min="${a}" max="${b}" step="${s}" value="${v}" aria-label="${l}"></div>`;
let target = 'a',
  hsv = [0.6, 0.7, 1],
  open_ = false;
// The settings on the panel belong to the next fill or stroke, or to a layer opened from "Painted parts" (cur). Brushes and fills
// remember their own softness and texture detail, because a stroke should look like the chosen color and a fill like the Pal's skin.
const pen = { ...NEW_LAYER, style: 'color' },
  own = { fill: { detail: 1, soft: 0.5 }, brush: { detail: 0.3, soft: 0.4 }, erase: { soft: 0.4 } };
let uid = 1,
  eraseBy = 'brush';
const kind = () => (tool === 'brush' || tool === 'erase' ? tool : 'fill'),
  fresh = () => ({ ...pen, ...own[kind()] }),
  L0 = () => layers[cur] || fresh();
const FXK = ['metal', 'shine', 'spec', 'glow'],
  paints = (l) => l.erase || l.style !== 'none' || FXK.some((k) => l[k] >= 0);
// what a new layer hides completely is dropped, so the list stays short
function covered(o, n) {
  if (n.key || (!o.erase && n.amount < 1 && !n.erase) || (o.face && !n.face)) return false;
  const a = n.parts && new Set(n.parts),
    all_ = !a || a.size === M.parts.length;
  if (!all_ && (o.strokes || !o.parts || o.parts.some((i) => !a.has(i)))) return false;
  if (n.erase) return true;
  return (
    !o.erase &&
    (o.style === 'none' || (n.style !== 'none' && n.style !== 'shift')) &&
    FXK.every((k) => o[k] < 0 || n[k] >= 0)
  );
}

function lay(n) {
  layers = layers.filter((o) => !covered(o, n));
  layers.push(n);
  while (layers[0]?.erase) layers.shift();
  cur = -1;
}

function fill(parts, erase) {
  if (!M) return;
  if (erase && !layers.length) return say('There is no new paint to erase yet.');
  const n = {
    ...fresh(),
    ...(erase ? { ...NEW_LAYER, erase: true, face: true, soft: own.fill.soft } : {}),
    parts: parts.length === M.parts.length ? null : parts,
    strokes: null,
    uid: uid++,
  };
  if (!paints(n)) return say('Choose a color style or tick a surface setting first.', 'bad');
  push();
  open_ = false;
  lay(n);
  say(`${erase ? 'Erased' : 'Painted'}: ${areaName(n.parts)}`);
  repaint();
  syncPaint();
  status();
}

const sets = (l) => JSON.stringify({ ...l, parts: 0, strokes: 0, uid: 0 });
let live = null;
// the brush: points are kept on the original model, so reshaping or saving at full size does not move the paint
function restAt(h) {
  const w = [1 - h.u - h.v, h.u, h.v],
    p = [0, 0, 0],
    n = [0, 0, 0];
  for (let j = 0; j < 3; j++) {
    const i = M.I[h.t + j] * 3;
    for (let k = 0; k < 3; k++) {
      p[k] += ((M.P0[i + k] - (k ? M.mid[k] : 0)) / M.size) * w[j];
      n[k] += M.sn0[i + k] * w[j];
    }
  }
  const l = Math.hypot(...n) || 1;
  return { p, n: n.map((v) => v / l) };
}

function startStroke(h) {
  const erase = tool === 'erase';
  if (erase && !layers.length) {
    say('There is no new paint to erase yet.');
    return false;
  }
  const n = {
    ...fresh(),
    ...(erase ? { ...NEW_LAYER, erase: true, face: true, soft: own.erase.soft } : {}),
    parts: null,
    strokes: [],
  };
  if (!paints(n)) {
    say('Choose a color style or tick a surface setting first.', 'bad');
    return false;
  }
  push();
  open_ = false;
  cur = -1;
  const top = layers[layers.length - 1],
    ids = [];
  for (let k = 0; k < ($('bmirror').checked ? 2 : 1); k++) {
    const id = uid++;
    STROKES.set(id, { r: $('bsize').value / 200, lim: chosen(), segs: [] });
    ids.push(id);
  }
  if (top && top.strokes && sets(top) === sets(n)) top.strokes = [...top.strokes, ...ids];
  else layers.push({ ...n, uid: uid++, strokes: ids });
  live = { ids, at: null };
  if (!erase) say('');
  addPoint(h, 0);
  return true;
}

function addPoint(h, step) {
  const { p, n } = restAt(h),
    a = live.at,
    r = STROKES.get(live.ids[0]).r,
    d = a ? Math.hypot(...p.map((v, i) => v - a.p[i])) : 0;
  if (a && d < r * 0.12) return;
  const from = a && d < r * 1.5 + step * 3 ? a : { p, n };
  live.ids.forEach((id, k) => {
    const s = k ? -1 : 1;
    STROKES.get(id).segs.push(
      from.p[0] * s,
      from.p[1],
      from.p[2],
      p[0] * s,
      p[1],
      p[2],
      ((n[0] + from.n[0]) * s) / 2,
      (n[1] + from.n[1]) / 2,
      (n[2] + from.n[2]) / 2,
    );
  });
  live.at = { p, n };
  repaint();
}

// everything between a press and a release makes one undo step
const change = (f, end) => {
  if (!M) return;
  fl++;
  hl = 0;
  if (cur < 0) {
    const o = fresh();
    f(o);
    const w = own[kind()];
    for (const k in o)
      if (k in w) w[k] = o[k];
      else if (k in pen) pen[k] = o[k];
    return;
  }
  if (!open_) {
    push();
    open_ = true;
  }
  f(layers[cur]);
  repaint();
  status();
  if (end) open_ = false;
};

const finish = () => {
  open_ = false;
  const L = layers[cur];
  if (L && !paints(L)) {
    layers.splice(cur, 1);
    cur = -1;
    repaint();
    syncPaint();
  }
  layerList();
  status();
};

const toHsv = ([r, g, b]) => {
    const m = Math.max(r, g, b),
      d = m - Math.min(r, g, b),
      h = !d
        ? hsv[0]
        : m === r
          ? (((g - b) / d + 6) % 6) / 6
          : m === g
            ? ((b - r) / d + 2) / 6
            : ((r - g) / d + 4) / 6;
    return [h, m ? d / m : 0, m];
  },
  toRgb = ([h, s, v]) =>
    [5, 3, 1].map((n) => {
      const k = (n + h * 6) % 6;
      return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    }),
  hex = (c) =>
    '#' +
    c
      .map((v) =>
        Math.round(Math.max(0, Math.min(1, v)) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
function drawWheel() {
  const c = $('wheel').getContext('2d'),
    n = 336,
    d = c.createImageData(n, n),
    R = n / 2;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = x + 0.5 - R,
        b = y + 0.5 - R,
        r = Math.hypot(a, b) / R,
        i = (y * n + x) * 4;
      if (r > 1) continue;
      const k = toRgb([(Math.atan2(-b, a) / 6.28318 + 1) % 1, r, 1]);
      for (let j = 0; j < 3; j++) d.data[i + j] = k[j] * 255;
      d.data[i + 3] = Math.min(255, (1 - r) * R * 255);
    }
  c.putImageData(d, 0, 0);
}

const TARGETS = (L) => [
  ...(L.style === 'color'
    ? [['a', 'Color']]
    : L.style === 'fade'
      ? [
          ['a', 'From'],
          ['b', 'To'],
        ]
      : L.style === 'galaxy'
        ? [
            ['a', 'Clouds'],
            ['b', 'More clouds'],
            ['c', 'Background'],
          ]
        : []),
  ...(L.glow >= 0 ? [['glowCol', 'Glow']] : []),
];
const auto = (L) => (L.style === 'none' || L.style === 'shift' ? '#ffffff' : L.a);
function wheelUI() {
  const a = hsv[0] * 6.28318,
    r = hsv[1] * 84;
  $('dot').style.left = 84 + Math.cos(a) * r + 'px';
  $('dot').style.top = 84 - Math.sin(a) * r + 'px';
  $('dot').style.background = hex(toRgb(hsv));
  $('H').value = hsv[0] * 360;
  $('S').value = hsv[1] * 100;
  $('V').value = hsv[2] * 100;
  $('oH').textContent = Math.round(hsv[0] * 360) + '°';
  $('oS').textContent = Math.round(hsv[1] * 100) + '%';
  $('oV').textContent = Math.round(hsv[2] * 100) + '%';
}

function swatches() {
  const L = L0(),
    T = TARGETS(L);
  if (!T.some((t) => t[0] === target)) target = T[0]?.[0] || 'a';
  const c = L[target] || auto(L);
  $('sw').innerHTML =
    T.map(
      ([k, n]) =>
        `<button data-c="${k}" class="${k === target ? 'on' : ''}"><i style="background:${L[k] || auto(L)}"></i>${n}${k === 'glowCol' && !L[k] ? ' (same)' : ''}</button>`,
    ).join('') +
    `<input type="text" id="hexIn" value="${c}" maxlength="7" aria-label="Color code">`;
  $('hexIn').onchange = (e) => {
    const t = e.target.value.trim(),
      v = (t[0] === '#' ? '' : '#') + t;
    if (/^#[0-9a-f]{6}$/i.test(v)) {
      hsv = toHsv(HEX(v));
      setCol();
      finish();
    } else e.target.value = c;
  };
}

function setCol() {
  const h = hex(toRgb(hsv));
  change((L) => {
    L[target] = h;
  });
  wheelUI();
  swatches();
}

function syncPaint() {
  if (!M) return;
  const L = L0(),
    T = TARGETS(L),
    erasing = cur >= 0 ? L.erase : tool === 'erase',
    fx = painter.groups.some(
      (g) => g.can && (!g.face || L.face) && (cur < 0 || painter.reach(g, L)),
    );
  $('penBox').hidden = erasing;
  for (const b of $('style').children) b.classList.toggle('on', b.dataset.v === L.style);
  $('cBox').hidden = !T.length;
  if (T.length) {
    swatches();
    hsv = toHsv(HEX(L[target] || auto(L)));
    wheelUI();
  }
  const list = {
    none: [],
    color: ['detail', 'amount'],
    fade: ['detail', 'amount'],
    galaxy: ['stars', 'scale', 'seed', 'amount'],
    shift: ['hue', 'sat', 'lig', 'amount'],
  }[L.style];
  $('sliders').innerHTML =
    list.map((k) => slider(k, SL[k][0], L[k], ...SL[k].slice(1))).join('') +
    slider('soft', SL.soft[0], L.soft, ...SL.soft.slice(1));
  $('eSoft').innerHTML = erasing ? slider('soft', SL.soft[0], L.soft, ...SL.soft.slice(1)) : '';
  $('fadeDir').hidden = L.style !== 'fade';
  for (const b of $('axis').children) b.classList.toggle('on', +b.dataset.v === L.axis);
  $('useKey').checked = !!L.key;
  $('keyRow').hidden = !L.key;
  $('keySw').style.background = L.key || '';
  $('keyTol')?.remove();
  if (L.key) {
    const d = document.createElement('div');
    d.id = 'keyTol';
    d.innerHTML = slider('tol', SL.tol[0], L.tol, ...SL.tol.slice(1));
    $('keyBox').append(d);
  }
  $('fxHint').textContent = fx
    ? 'Leave one unticked to keep how the Pal already looks.'
    : (cur < 0 ? 'This Pal' : 'This part') +
      ' uses a special effect material, so metal and glow cannot be changed.';
  $('surface').innerHTML = Object.entries(FX)
    .map(
      ([k, [n, a, b]]) =>
        `<div class="sl"><span><label class="c" style="margin:0"><input type="checkbox" data-on="${k}" ${L[k] >= 0 ? 'checked' : ''} ${fx ? '' : 'disabled'}>${n}</label><output>${L[k] >= 0 ? pct(k, L[k]) : 'as it is'}</output></span>${L[k] >= 0 ? `<input type="range" data-k="${k}" min="0" max="1" step=".01" value="${L[k]}" aria-label="${n}, from ${a} to ${b}">` : ''}</div>`,
    )
    .join('');
  $('face').checked = L.face;
  selUI();
  layerList();
}

function selUI() {
  if (!M) return;
  const n = sel.size;
  for (const b of $('unit').children) b.classList.toggle('on', b.dataset.v === unit);
  $('selTxt').textContent = n
    ? 'Selected: ' + areaName(chosen()) + '.'
    : $('tab-shape').hidden
      ? 'Nothing selected, so you can paint anywhere.'
      : 'Nothing selected, so the brushes work everywhere.';
  $('selNone').disabled = !n;
  $('selFlip').disabled = !n;
  $('selFill').disabled = !n;
  $('unitBox').hidden =
    tool === 'brush' || (tool === 'erase' && eraseBy === 'brush') || SCULPT.includes(tool);
  $('brushBox').hidden = !(tool === 'brush' || (tool === 'erase' && eraseBy === 'brush'));
  $('eraseBox').hidden = tool !== 'erase';
  for (const b of $('eraseBy').children) b.classList.toggle('on', b.dataset.v === eraseBy);
  $('toolHint').textContent =
    {
      orbit: 'Pick a tool above the Pal to start.',
      select:
        'Click parts to add them, and click again to take them out. The other tools then stay inside the selection.',
      fill: n
        ? 'Click the selection to fill all of it.'
        : 'Choose a color, then click a part of the Pal to fill it.',
      brush: 'Hold the left button and draw on the Pal.',
      erase: 'Takes off paint you added since the last save.',
      key: 'Click the color on the Pal that you want to change.',
    }[tool] || '';
  $('bs').disabled = !n;
  $('bsHint').textContent = n
    ? 'Resizes the selection.'
    : 'Pick the Select tool and click what you want to resize. With a selection, the brushes only change that part too.';
}

const pickSel = (a) => {
  sel.clear();
  a.forEach((i) => sel.add(i));
  bone100();
  selUI();
  light();
};
$('unit').onclick = (e) => {
  const v = e.target.dataset.v;
  if (v) {
    unit = v;
    hov = null;
    selUI();
    light();
  }
};
$('selAll').onclick = () => pickSel(all());
$('selNone').onclick = () => pickSel([]);
$('selFlip').onclick = () => pickSel(all().filter((i) => !sel.has(i)));
$('selFill').onclick = () => fill(chosen());
$('eraseBy').onclick = (e) => {
  const v = e.target.dataset.v;
  if (v) {
    eraseBy = v;
    hov = null;
    syncPaint();
    light();
  }
};

const swatch = (l) =>
  l.erase
    ? 'repeating-linear-gradient(45deg,#fff 0 3px,#c9cde0 3px 6px)'
    : l.style === 'fade' || l.style === 'galaxy'
      ? `linear-gradient(90deg,${l.a},${l.b})`
      : l.style === 'color'
        ? l.a
        : 'repeating-linear-gradient(45deg,#8a90b0 0 3px,#4a5070 3px 6px)';
const layName = (l) =>
  l.strokes
    ? l.erase
      ? 'Eraser strokes'
      : 'Brush strokes'
    : (l.erase ? 'Erased: ' : '') + areaName(l.parts);
function layerList() {
  $('layers').innerHTML =
    (layers.length > 1
      ? '<p class="hint">The top one covers the ones below it. Click one to change it.</p>'
      : layers.length
        ? '<p class="hint">Click it to change its color or settings.</p>'
        : '') +
    layers
      .map(
        (l, i) =>
          `<div class="lay"><button data-i="${i}" class="${i === cur ? 'on' : ''}"><i style="background:${swatch(l)}"></i><span>${esc(layName(l))}</span></button><button data-x="${i}" aria-label="Remove: ${esc(layName(l))}">Remove</button></div>`,
      )
      .reverse()
      .join('');
  if (!layers.length) $('layers').innerHTML = '<p class="hint">Nothing painted yet.</p>';
  $('editBox').hidden = cur < 0;
  if (cur >= 0) {
    $('editTxt').textContent = 'Changing: ' + layName(layers[cur]);
    $('toFront').disabled = cur === layers.length - 1;
    $('toBack').disabled = !cur;
  }
}

function openLayer(i) {
  cur = i;
  open_ = false;
  target = 'a';
  syncPaint();
  light();
  const L = layers[cur];
  if (L && !L.strokes) {
    buf(B.w, 'w', painter.area(L.parts), 1);
    flash();
  }
}
$('editDone').onclick = () => openLayer(-1);
const shift = (d) => {
  push();
  open_ = false;
  const [L] = layers.splice(cur, 1);
  cur = d > 0 ? layers.length : 0;
  layers.splice(cur, 0, L);
  repaint();
  syncPaint();
  status();
};
$('toFront').onclick = () => shift(1);
$('toBack').onclick = () => shift(-1);
// what is lit up: the selection while selecting, and whatever the next click would act on
let hov = null,
  hush = '';
const clicks = () =>
  tool === 'select' || tool === 'fill' || (tool === 'erase' && eraseBy === 'part');
const target_ = (i) => (tool !== 'select' && sel.size ? (sel.has(i) ? chosen() : []) : unitOf(i));
function light() {
  if (!M) return;
  fl++;
  const h = clicks() && hov !== null ? target_(hov) : null,
    s = tool === 'select' && sel.size ? chosen() : null,
    quiet = h && h.join() === hush;
  if (h && !quiet) hush = '';
  if (!s && (!h || !h.length || quiet)) {
    hl = 0;
    draw();
    return;
  }
  const a = s && painter.area(s),
    b = h && h.length && !quiet && painter.area(h),
    w = new Float32Array(M.verts);
  for (let i = 0; i < w.length; i++)
    w[i] = Math.max(a ? a[i] : 0, b ? b[i] * (s ? 0.55 : 0.62) : 0);
  hl = 1;
  buf(B.w, 'w', w, 1);
  draw();
}
let hovQ = null;
function hover(x, y) {
  if (!clicks() || !M) {
    tip();
    return;
  }
  if (!hovQ)
    requestAnimationFrame(() => {
      const [a, b] = hovQ;
      hovQ = null;
      if (!M || drag || !clicks()) return tip();
      const h = hitTri(a, b),
        i = h ? boneAt(h) : null;
      if (i !== hov) {
        hov = i;
        light();
      }
      if (i === null) return tip();
      const t = target_(i);
      tip(
        a,
        b,
        !t.length
          ? 'Not in your selection'
          : (tool === 'select'
              ? t.every((p) => sel.has(p))
                ? 'Take out: '
                : 'Select: '
              : tool === 'erase'
                ? 'Erase: '
                : 'Fill: ') + areaName(t),
      );
    });
  hovQ = [x, y];
}

function tip(x, y, t) {
  const e = $('tip');
  e.hidden = !t;
  if (t) {
    e.textContent = t;
    e.style.left = Math.min(x + 16, cv.clientWidth - e.offsetWidth - 8) + 'px';
    e.style.top = y + 18 + 'px';
  }
}

function clickPart(i) {
  const t = target_(i);
  if (tool === 'select') {
    const off = t.every((p) => sel.has(p));
    t.forEach((p) => (off ? sel.delete(p) : sel.add(p)));
    bone100();
    selUI();
    light();
    return;
  }
  if (!t.length) return say('That part is not in your selection.');
  fill(t, tool === 'erase');
  hush = t.join();
  light();
}
let fl = 0;
function flash() {
  const t = performance.now(),
    id = ++fl,
    f = () => {
      if (id !== fl) return;
      const k = (performance.now() - t) / 1100;
      hl = Math.max(0, 1 - k);
      draw();
      if (k < 1) requestAnimationFrame(f);
    };
  f();
}
$('style').onclick = (e) => {
  const v = e.target.dataset.v;
  if (!v || !M) return;
  change((L) => (L.style = v));
  finish();
  target = 'a';
  syncPaint();
};
$('axis').onclick = (e) => {
  const v = e.target.dataset.v;
  if (v) {
    change((L) => (L.axis = +v));
    finish();
    syncPaint();
  }
};
$('sw').onclick = (e) => {
  const b = e.target.closest('[data-c]');
  if (b) {
    target = b.dataset.c;
    syncPaint();
  }
};

const wheelAt = (e) => {
  const r = $('wheel').getBoundingClientRect(),
    a = e.clientX - r.left - r.width / 2,
    b = e.clientY - r.top - r.height / 2;
  hsv = [
    (Math.atan2(-b, a) / 6.28318 + 1) % 1,
    Math.min(1, Math.hypot(a, b) / (r.width / 2)),
    hsv[2] || 1,
  ];
  setCol();
};
$('wheel').onpointerdown = (e) => {
  try {
    $('wheel').setPointerCapture(e.pointerId);
  } catch {}
  wheelAt(e);
  $('wheel').onpointermove = wheelAt;
};
$('wheel').onpointerup = $('wheel').onpointercancel = () => {
  if ($('wheel').onpointermove) {
    $('wheel').onpointermove = null;
    finish();
  }
};
['H', 'S', 'V'].forEach((k, i) => {
  $(k).oninput = () => {
    hsv[i] = i ? $(k).value / 100 : Math.min(0.9999, $(k).value / 360);
    setCol();
  };
  $(k).onchange = finish;
});
for (const id of ['sliders', 'surface', 'keyBox', 'eSoft']) {
  $(id).addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    change((L) => (L[k] = +e.target.value));
    e.target.closest('.sl').querySelector('output').textContent = pct(k, +e.target.value);
  });
  $(id).addEventListener('change', (e) => {
    if (e.target.dataset.k) finish();
  });
}
$('surface').addEventListener('change', (e) => {
  const k = e.target.dataset.on;
  if (!k) return;
  change((L) => (L[k] = e.target.checked ? { metal: 1, shine: 0.7, spec: 0.6, glow: 0.6 }[k] : -1));
  finish();
  syncPaint();
});
$('face').onchange = () => {
  change((L) => (L.face = $('face').checked));
  finish();
  syncPaint();
};
let toolWas = 'fill';
const askKey = () => {
  if (tool !== 'key') toolWas = tool;
  setTool('key');
  say('Click the color on the Pal that you want to change.');
};
$('useKey').onchange = () => {
  const on = $('useKey').checked;
  change((L) => (L.key = on ? avgCol(L) : null));
  finish();
  syncPaint();
  if (on) askKey();
  else {
    if (tool === 'key') setTool(toolWas);
    say('');
  }
};
$('keyPick').onclick = askKey;
$('layers').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.x !== undefined) {
    const x = +b.dataset.x;
    push();
    open_ = false;
    layers.splice(x, 1);
    while (layers[0]?.erase) layers.shift();
    cur = -1;
    repaint();
    syncPaint();
    status();
  } else openLayer(+b.dataset.i === cur ? -1 : +b.dataset.i);
};

const texel = (t, u, v) => {
  const x = Math.min(t.w - 1, ((u - Math.floor(u)) * t.w) | 0),
    y = Math.min(t.h - 1, ((v - Math.floor(v)) * t.h) | 0),
    q = (y * t.w + x) * 4;
  return [t.px[q], t.px[q + 1], t.px[q + 2]];
};

// the part's own average color
function avgCol(L) {
  const w = painter.area(cur >= 0 && !L.strokes ? L.parts : chosen()),
    c = [0, 0, 0];
  let n = 0;
  for (const g of painter.groups)
    if (!g.face && g.src)
      for (const i of g.V)
        if (w[i] > 0.5) {
          const k = texel(g.src, M.uv[i * 2], M.uv[i * 2 + 1]);
          for (let j = 0; j < 3; j++) c[j] += k[j];
          n++;
        }
  return n ? hex(c.map((v) => v / n / 255)) : '#808080';
}
$('suggest').onclick = () => {
  if (!M) return;
  const r = Math.random,
    h = r(),
    c = (a, s, v) => hex(toRgb([((a % 1) + 1) % 1, s, v])),
    k = r(),
    L = { glow: -1 };
  if (k < 0.35) Object.assign(L, { style: 'color', a: c(h, 0.45 + r() * 0.4, 0.75 + r() * 0.25) });
  else if (k < 0.65)
    Object.assign(L, {
      style: 'fade',
      a: c(h, 0.6 + r() * 0.3, 0.95),
      b: c(h + (0.14 + r() * 0.25) * (r() < 0.5 ? -1 : 1), 0.6 + r() * 0.3, 0.7 + r() * 0.3),
      axis: [2, 1][(r() * 2) | 0],
    });
  else {
    const d = (0.08 + r() * 0.14) * (r() < 0.5 ? -1 : 1);
    Object.assign(L, {
      style: 'galaxy',
      a: c(h, 0.55, 1),
      b: c(h + d, 0.55, 1),
      c: c(h, 0.55, 0.16),
      stars: +(0.4 + r() * 1.2).toFixed(2),
      scale: +(0.8 + r() * 1.2).toFixed(1),
      seed: (r() * 50) | 0,
      glow: painter.groups.some((g) => g.can) ? 0.6 : -1,
    });
  }
  change((o) => Object.assign(o, L));
  finish();
  target = 'a';
  syncPaint();
};

// ---------- tools ----------
function ray(x, y) {
  const c = mats(),
    a = (((x / c.w) * 2 - 1) * c.w) / c.h / c.f,
    b = (1 - (y / c.h) * 2) / c.f,
    d = [0, 1, 2].map((i) => c.x[i] * a + c.y[i] * b - c.z[i]),
    l = Math.hypot(...d);
  return { o: c.e, d: d.map((v) => v / l) };
}

function hitTri(x, y) {
  const { o, d } = ray(x, y),
    P = M.P,
    I = M.I;
  let best = 1e18,
    at = null;
  M.sections.forEach((s, k) => {
    if (M.hide.has(k)) return;
    for (let t = s.base; t < s.base + s.tris * 3; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3,
        ax = P[b] - P[a],
        ay = P[b + 1] - P[a + 1],
        az = P[b + 2] - P[a + 2],
        bx = P[c] - P[a],
        by = P[c + 1] - P[a + 1],
        bz = P[c + 2] - P[a + 2],
        px = d[1] * bz - d[2] * by,
        py = d[2] * bx - d[0] * bz,
        pz = d[0] * by - d[1] * bx,
        det = ax * px + ay * py + az * pz;
      if (Math.abs(det) < 1e-12) continue;
      const tx = o[0] - P[a],
        ty = o[1] - P[a + 1],
        tz = o[2] - P[a + 2],
        u = (tx * px + ty * py + tz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = ty * az - tz * ay,
        qy = tz * ax - tx * az,
        qz = tx * ay - ty * ax,
        v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const r = (bx * qx + by * qy + bz * qz) / det;
      if (r > 0 && r < best) {
        best = r;
        at = { t, u, v, k };
      }
    }
  });
  return at ? { ...at, p: d.map((v, i) => o[i] + v * best) } : null;
}

function boneAt(h) {
  const w = [1 - h.u - h.v, h.u, h.v],
    s = new Map();
  for (let j = 0; j < 3; j++) {
    const i = M.I[h.t + j];
    for (let k = i * M.inf; k < (i + 1) * M.inf; k++)
      if (M.bw[k]) s.set(M.bi[k], (s.get(M.bi[k]) || 0) + M.bw[k] * w[j]);
  }
  return near([...s].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0);
}

function keyAt(h) {
  const g = painter.groups.find((g) => g.base === M.mats[M.sections[h.k].mat]?.base);
  if (!g || !g.src) return;
  const w = [1 - h.u - h.v, h.u, h.v],
    c = [0, 0, 0];
  let u = 0,
    v = 0;
  for (let j = 0; j < 3; j++) {
    const i = M.I[h.t + j];
    u += M.uv[i * 2] * w[j];
    v += M.uv[i * 2 + 1] * w[j];
  }
  for (let y = -2; y < 3; y++)
    for (let x = -2; x < 3; x++) {
      const k = texel(g.src, u + x / g.src.w, v + y / g.src.h);
      for (let j = 0; j < 3; j++) c[j] += k[j] / 25;
    }
  change((L) => (L.key = hex(c.map((x) => x / 255))), true);
  setTool(toolWas);
  say('');
  syncPaint();
}

const rad = () => (M.size * $('size').value) / 200;
function brush(c) {
  const lim = sel.size ? painter.area(chosen()) : null,
    R = rad(),
    P = M.P,
    o = [],
    hid = new Uint8Array(M.verts);
  M.sections.forEach((s, k) => {
    if (M.hide.has(k)) for (let t = s.base; t < s.base + s.tris * 3; t++) hid[M.I[t]] = 1;
  });
  for (let i = 0; i < M.verts; i++) {
    if (hid[i]) continue;
    const d = Math.hypot(P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]) / R,
      k = lim ? lim[i] : 1;
    if (d < 1 && k > 0.01) o.push([i, (1 - d * d) ** 2 * k]);
  }
  return o;
}

function dab(c) {
  const k = $('str').value / 100,
    cs = $('mirror').checked ? [c, [-c[0], c[1], c[2]]] : [c],
    n = M.P.slice(),
    W = new Map();
  for (const q of cs) for (const [i, w] of brush(q)) W.set(i, Math.max(w, W.get(i) || 0));
  for (const [i, w] of W) {
    const f = w * k;
    if (tool === 'smooth') {
      const a = M.adj.get(M.W[i]);
      if (!a) continue;
      for (let j = 0; j < 3; j++) {
        let s = 0;
        for (const b of a) s += M.P[b * 3 + j];
        n[i * 3 + j] += (s / a.size - M.P[i * 3 + j]) * f * 0.6;
      }
    } else {
      const g = (tool === 'inflate' ? 1 : -1) * rad() * 0.06 * f;
      for (let j = 0; j < 3; j++) n[i * 3 + j] += M.sn[i * 3 + j] * g;
    }
  }
  M.P = n;
  upload();
}

const shape = () => {
  push();
  M.P = M.P.slice();
  moved = true;
};
cv.addEventListener('contextmenu', (e) => e.preventDefault());
// the middle button turns the view in every tool, the right button moves it; the left button uses the tool, or turns when it starts beside the Pal
const drawing = () => tool === 'brush' || (tool === 'erase' && eraseBy === 'brush');
cv.addEventListener('mousedown', (e) => {
  if (e.button === 1) e.preventDefault();
});
cv.onpointerdown = (e) => {
  if (!M || drag || busy) return;
  try {
    cv.setPointerCapture(e.pointerId);
  } catch {}
  const x = e.offsetX,
    y = e.offsetY,
    left = e.button === 0 && !e.shiftKey;
  tip();
  if (left && SCULPT.includes(tool)) {
    const c = hitTri(x, y)?.p;
    if (c) {
      bone100();
      shape();
      drag = { k: tool, x, y, c };
      if (tool === 'grab') {
        drag.base = M.P.slice();
        drag.w = brush(c);
        drag.w2 = $('mirror').checked ? brush([-c[0], c[1], c[2]]) : [];
      } else dab(c);
      return;
    }
  }
  if (left && drawing()) {
    const h = hitTri(x, y);
    if (h) {
      if (startStroke(h)) drag = { k: 'draw', x, y };
      return;
    }
  }
  drag = {
    k: e.button === 2 || (e.button === 0 && e.shiftKey) ? 'pan' : 'orbit',
    x,
    y,
    sx: x,
    sy: y,
    click: left && (clicks() || tool === 'key'),
  };
};
cv.onpointermove = (e) => {
  const x = e.offsetX,
    y = e.offsetY;
  ring(x, y);
  if (!drag) return hover(x, y);
  if (drag.click) {
    if (Math.hypot(x - drag.sx, y - drag.sy) < 5) return;
    drag.click = false;
  }
  const dx = x - drag.x,
    dy = y - drag.y,
    c = mats();
  if (drag.k === 'orbit') {
    cam.y -= dx * 0.008;
    cam.x = Math.max(-1.5, Math.min(1.5, cam.x + dy * 0.008));
    drag.x = x;
    drag.y = y;
    draw();
  } else if (drag.k === 'pan') {
    const s = (2 * cam.d) / c.f / c.h;
    cam.t = cam.t.map((v, i) => v - c.x[i] * dx * s + c.y[i] * dy * s);
    drag.x = x;
    drag.y = y;
    draw();
  } else if (drag.k === 'draw') {
    let pts = (e.getCoalescedEvents?.() || []).map((q) => [q.offsetX, q.offsetY]).slice(-6);
    if (!pts.length) pts = [[x, y]];
    const px = (2 * cam.d) / c.f / c.h / M.size,
      gap = Math.max(3, ($('bsize').value / 200 / px) * 0.5);
    let budget = 24;
    for (const [u, v] of pts) {
      const l = Math.hypot(u - drag.x, v - drag.y);
      if (l < 1) continue;
      const n = Math.max(1, Math.min(budget, Math.ceil(l / gap)));
      for (let i = 1; i <= n; i++) {
        const h = hitTri(drag.x + ((u - drag.x) * i) / n, drag.y + ((v - drag.y) * i) / n);
        if (h) addPoint(h, (l / n) * px);
        else live.at = null;
      }
      budget = Math.max(1, budget - n);
      drag.x = u;
      drag.y = v;
    }
  } else if (drag.k === 'grab') {
    const dep = [0, 1, 2].reduce((s, i) => s + (c.e[i] - drag.c[i]) * c.z[i], 0),
      s = (2 * dep) / c.f / c.h,
      D = [0, 1, 2].map((i) => c.x[i] * dx * s - c.y[i] * dy * s),
      n = drag.base.slice();
    for (const [i, w] of drag.w) for (let j = 0; j < 3; j++) n[i * 3 + j] += D[j] * w;
    for (const [i, w] of drag.w2)
      for (let j = 0; j < 3; j++) n[i * 3 + j] += (j ? D[j] : -D[0]) * w;
    M.P = n;
    upload();
  } else {
    const p = hitTri(x, y)?.p;
    if (p) dab(p);
  }
};
cv.onpointerup = cv.onpointercancel = (e) => {
  const d = drag;
  drag = null;
  if (!d) return;
  if (d.click && e.type === 'pointerup') {
    const h = hitTri(d.sx, d.sy);
    if (h) tool === 'key' ? keyAt(h) : clickPart(boneAt(h));
  } else if (d.k === 'draw') {
    live = null;
    syncPaint();
    status();
  } else if (SCULPT.includes(d.k)) status();
};
cv.onpointerleave = () => {
  $('ring').style.display = 'none';
  tip();
  if (hov !== null && !drag) {
    hov = null;
    light();
  }
};
cv.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    if (!M) return;
    cam.d = Math.max(M.size * 0.05, Math.min(M.size * 12, cam.d * Math.exp(e.deltaY * 0.001)));
    draw();
    ring(e.offsetX, e.offsetY);
  },
  { passive: false },
);
const SCULPT = ['grab', 'inflate', 'deflate', 'smooth'];
function ring(x, y) {
  const r = $('ring');
  const d = drawing();
  if ((!SCULPT.includes(tool) && !d) || !M) return (r.style.display = 'none');
  const c = mats(),
    px = ((d ? (M.size * $('bsize').value) / 200 : rad()) / cam.d) * c.f * c.h;
  Object.assign(r.style, {
    display: 'block',
    left: x + 'px',
    top: y + 'px',
    width: px + 'px',
    height: px + 'px',
  });
}

function setTool(t) {
  tool = t;
  if (t !== 'key') {
    hov = null;
    hush = '';
  }
  tip();
  for (const b of document.querySelectorAll('[data-t]'))
    b.classList.toggle('on', b.dataset.t === t);
  cv.style.cursor =
    t === 'orbit' ? 'grab' : t === 'fill' || t === 'select' ? 'pointer' : 'crosshair';
  if (M) {
    syncPaint();
    light();
  }
}
for (const b of document.querySelectorAll('[data-t]')) b.onclick = () => setTool(b.dataset.t);
function setTab(t) {
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === t);
  later = null;
  if (t === 'deck') {
    if (busy) {
      $('tab-deck').innerHTML = '<p class="hint">Loading…</p>';
      later = () => M && showDeck();
    } else guard(showDeck)();
  }
  for (const x of ['paint', 'shape', 'files', 'deck', 'save']) $('tab-' + x).hidden = x !== t;
  $('tPaint').hidden = t !== 'paint';
  $('tShape').hidden = t !== 'shape';
  $('selBox').hidden = t !== 'paint' && t !== 'shape';
  $('selFill').hidden = t !== 'paint';
  selUI();
  if (t === 'shape') $('resizeAt').append($('selBox'));
  else if (t === 'paint') $('selAt').append($('selBox'));
  cur = -1;
  setTool(t === 'paint' ? 'fill' : 'orbit');
  if (t === 'save') {
    const icon = () => M && job.type === 'skin' && autoIcon && makeIcon(true);
    if (busy) later = icon;
    else icon();
    status();
    if (job.type === 'skin' && !deckInfo) loadDeck().then(status, () => {});
  }
}
$('tabs').onclick = (e) => {
  const t = e.target.dataset.tab;
  if (t) setTab(t);
};
$('wire').onclick = () => {
  wire = !wire;
  $('wire').classList.toggle('on', wire);
  draw();
};
$('fit').onclick = () => M && fit();
const outs = () => {
  $('sizeO').textContent = $('size').value + '%';
  $('strO').textContent = $('str').value + '%';
};
$('size').oninput = $('str').oninput = outs;
outs();
const bs_ = () =>
  ($('bsizeO').textContent = (+$('bsize').value).toFixed(1).replace('.0', '') + '%');
$('bsize').oninput = bs_;
bs_();
const bone100 = () => {
  boneBase = null;
  $('bs').value = 100;
  $('bsO').textContent = '100%';
}; // every selected area grows from its own joint; pieces that hang together share the topmost one
function pivots() {
  const m = new Map(),
    upOf = (i) => {
      const p = M.props.find((p) => p.b === i);
      return p && p.follows >= 0 ? near(p.follows) : part(i).up;
    };
  for (const i of sel) {
    let r = i,
      u = upOf(r);
    while (u >= 0 && sel.has(u)) {
      r = u;
      u = upOf(r);
    }
    (m.get(r) || m.set(r, []).get(r)).push(i);
  }
  const P = M.P;
  return [...m].map(([r, a]) => {
    const w = painter.area(order(a), true);
    let c;
    if (r === M.parts[0].i && sel.size < M.parts.length) {
      c = [0, 0, 0];
      let s = 0;
      for (let i = 0; i < M.verts; i++) {
        s += w[i];
        for (let j = 0; j < 3; j++) c[j] += P[i * 3 + j] * w[i];
      }
      c = c.map((v) => v / (s || 1));
    } else {
      const p = M.bones[r].pos;
      c = [p[0], p[2], p[1]];
    }
    return { w, c };
  });
}
$('bs').oninput = () => {
  if (!M || !sel.size) return;
  const v = $('bs').value;
  if (!boneBase) {
    shape();
    boneBase = { P: M.P.slice(), a: pivots() };
  }
  const s = v / 100,
    b = boneBase,
    n = b.P.slice();
  $('bsO').textContent = v + '%';
  for (const { w, c } of b.a)
    for (let i = 0; i < M.verts; i++)
      if (w[i])
        for (let j = 0; j < 3; j++) n[i * 3 + j] += (b.P[i * 3 + j] - c[j]) * (s - 1) * w[i];
  M.P = n;
  upload();
  status();
};
$('parts').onchange = (e) => {
  const i = +e.target.dataset.s;
  e.target.checked ? M.hide.delete(i) : M.hide.add(i);
  draw();
};
addEventListener('keydown', (e) => {
  if (
    screen === 'editor' &&
    /^[[\]]$/.test(e.key) &&
    !/^(text|search|number|textarea)$/.test(e.target.type)
  ) {
    const s = $(SCULPT.includes(tool) ? 'size' : 'bsize');
    s.value = +s.value * (e.key === ']' ? 1.2 : 1 / 1.2) + (e.key === ']' ? 0.25 : -0.25);
    s.oninput();
  }
});
addEventListener('keydown', (e) => {
  if (!e.ctrlKey || screen !== 'editor' || /^(text|search|number|textarea)$/.test(e.target.type))
    return;
  const k = e.key.toLowerCase();
  if (k === 'z') {
    e.preventDefault();
    e.shiftKey ? step(redo, undo) : step(undo, redo);
  } else if (k === 'y') {
    e.preventDefault();
    step(redo, undo);
  }
});

// ---------- icon ----------
function shot(n, c) {
  shotCam = c;
  stale = false;
  painter.preview(layers);
  paint(512);
  const o = document.createElement('canvas');
  o.width = o.height = n;
  const x = o.getContext('2d');
  x.imageSmoothingQuality = 'high';
  if (n < 200) {
    const m = document.createElement('canvas');
    m.width = m.height = 256;
    const y = m.getContext('2d');
    y.imageSmoothingQuality = 'high';
    y.drawImage(cv, 0, 0, 256, 256);
    x.drawImage(m, 0, 0, n, n);
  } else x.drawImage(cv, 0, 0, n, n);
  draw();
  return o.toDataURL('image/png');
}

function makeIcon(front) {
  let c = { ...cam, t: [...cam.t] };
  if (front) {
    let h = M.bones.findIndex((b) => /^head$/i.test(b.name)),
      lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      n = 0;
    if (h < 0) h = 0;
    const w = painter.weights(h).slice();
    for (const p of M.props)
      if (M.bones[p.follows] && (p.follows === h || part(p.follows).up === h))
        painter.weights(p.b).forEach((v, i) => {
          if (v > w[i]) w[i] = v;
        });
    for (let i = 0; i < M.verts; i++)
      if (w[i] > 0.5) {
        n++;
        for (let j = 0; j < 3; j++) {
          const v = M.P[i * 3 + j];
          if (v < lo[j]) lo[j] = v;
          if (v > hi[j]) hi[j] = v;
        }
      }
    if (n < 20) {
      lo = M.mid.map((v) => v - M.size / 3);
      hi = M.mid.map((v) => v + M.size / 3);
    }
    c = {
      y: 0.5,
      x: 0.08,
      d: Math.max(M.size * 0.3, Math.hypot(...hi.map((v, j) => v - lo[j])) * 1.45),
      t: lo.map((v, j) => (v + hi[j]) / 2),
    };
  }
  thumb = shot(512, c);
  $('icon').src = shot(128, c);
}
$('iconView').onclick = () => {
  if (!M) return;
  autoIcon = false;
  iconNew = true;
  makeIcon(false);
  status();
};
$('iconPng').onclick = () =>
  file('fPng', async (f) => {
    const b = await createImageBitmap(f),
      k = Math.min(b.width, b.height);
    for (const n of [512, 128]) {
      const o = document.createElement('canvas');
      o.width = o.height = n;
      const x = o.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(b, (b.width - k) / 2, (b.height - k) / 2, k, k, 0, 0, n, n);
      if (n === 512) thumb = o.toDataURL('image/png');
      else $('icon').src = o.toDataURL('image/png');
    }
    autoIcon = false;
    iconNew = true;
    status();
  });

// ---------- Paldeck ----------
const LAB = {
    HP: 'HP',
    MeleeAttack: 'Melee attack',
    ShotAttack: 'Attack',
    Defense: 'Defense',
    Support: 'Support',
    CraftSpeed: 'Work speed',
    WalkSpeed: 'Walking speed',
    RunSpeed: 'Running speed',
    RideSprintSpeed: 'Riding speed',
    SwimSpeed: 'Swimming speed',
    Stamina: 'Stamina',
    FoodAmount: 'Food needed',
    Rarity: 'Rarity',
    Price: 'Price',
  },
  WORK = {
    EmitFlame: 'Kindling',
    Watering: 'Watering',
    Seeding: 'Planting',
    GenerateElectricity: 'Electricity',
    Handcraft: 'Handiwork',
    Collection: 'Gathering',
    Deforest: 'Lumbering',
    Mining: 'Mining',
    OilExtraction: 'Oil extraction',
    ProductMedicine: 'Medicine',
    Cool: 'Cooling',
    Transport: 'Transporting',
    MonsterFarm: 'Farming',
  },
  ELEM = {
    Normal: 'Neutral',
    Fire: 'Fire',
    Water: 'Water',
    Leaf: 'Grass',
    Electricity: 'Electric',
    Ice: 'Ice',
    Earth: 'Ground',
    Dark: 'Dark',
    Dragon: 'Dragon',
  };
const numOf = (n, s) => (n ? '#' + String(n).padStart(3, '0') + (s || '') : 'No number'),
  deckPal = () => (job.type === 'skin' ? job.form.pal : '');
async function loadDeck() {
  if (!deckInfo) {
    const q =
      job.type === 'skin'
        ? { pal: deckPal(), mod: job.form.mod, id: job.saved ? job.form.id : '' }
        : { p: M.path };
    deckInfo = await api('deck', q);
  }
  const D = deckInfo;
  if (job.type === 'skin' && !D.none && (!job.deck || job.deck.no === undefined))
    job.deck = {
      on: !!job.deck?.on,
      no: D.no || '',
      suffix: D.next || '',
      name: '',
      short: '',
      long: '',
      elements: [...D.elements],
      stats: {},
      work: {},
      partner: null,
    };
  return D;
}

// undefined: nothing about the entry was looked at, so the saved one stays
const deckSend = () => job.deck;
const facts = (D) =>
  `<div class="nums">${Object.keys(LAB)
    .map((k) => `<div>${LAB[k]}<b>${D.stats[k].toLocaleString()}</b></div>`)
    .join('')}</div><h3>Work</h3><div class="nums">${
    Object.entries(D.work)
      .filter((e) => e[1] > 0)
      .map(([k, v]) => `<div>${WORK[k]}<b>Level ${v}</b></div>`)
      .join('') || '<p class="hint">Does no work.</p>'
  }</div>`;
const extras = (D) =>
  `<h3>Partner skill</h3><p style="margin:0"><b>${esc(D.skill.name || 'None')}</b></p><p class="hint">${esc(D.skill.desc)}</p><h3>Active skills</h3><div class="nums">${D.moves.map((m) => `<div>${esc(m.name)}<b>Lv. ${m.level}</b></div>`).join('') || '<p class="hint">None.</p>'}</div><h3>Drops</h3><div class="nums">${D.drops.map((d) => `<div>${esc(d.name)} ${d.min === d.max ? d.min : d.min + '-' + d.max}<b>${d.rate}%</b></div>`).join('') || '<p class="hint">None.</p>'}</div>`;
async function showDeck() {
  const T = $('tab-deck');
  if (!deckInfo) T.innerHTML = '<p class="hint">Loading the Paldeck…</p>';
  let D;
  try {
    D = await loadDeck();
  } catch (e) {
    T.innerHTML = `<p class="hint">${esc(e.message)}</p>`;
    return;
  }
  if (D.none) {
    T.innerHTML = '<p class="hint">The game has no Paldeck entry for this model.</p>';
    return;
  }
  const head = `<div class="big">${esc(numOf(D.no, D.suffix))} ${esc(D.name)}</div><p class="hint">${D.elements.map((e) => ELEM[e] || e).join(', ')} · Size ${esc(D.size)}${D.nocturnal ? ' · Active at night' : ''} · ${D.male}% male</p>`;
  if (job.type !== 'skin') {
    T.innerHTML =
      head +
      `<p>${esc(D.desc)}</p><h3>Stats</h3>${facts(D)}${extras(D)}<p class="hint">These are the game's own values. Changing a Pal's look does not change them.</p>`;
    return;
  }
  if (!PALS.length) PALS = await api('pals');
  const d = job.deck,
    el = (i) =>
      `<select data-e="${i}" aria-label="Element ${i + 1}">${i ? '<option value="">None</option>' : ''}${Object.entries(
        ELEM,
      )
        .filter(([k]) => D.elementList.includes(k))
        .map(
          ([k, n]) => `<option value="${k}" ${d.elements[i] === k ? 'selected' : ''}>${n}</option>`,
        )
        .join('')}</select>`;
  T.innerHTML = `<label class="c"><input type="checkbox" id="dOn" ${d.on ? 'checked' : ''}><b>Give it its own Paldeck entry</b></label><p class="hint">Leave this off for a skin that is only a new look. With it, the game counts it as a new kind of Pal, next to ${esc(D.name)}: everyone who plays together needs the mod, and these Pals should be released before the mod is removed.</p><div id="dForm" ${d.on ? '' : 'hidden'}>
 <div class="deckno"><div class="field"><label for="dNo">Number</label><input type="number" id="dNo" min="1" max="9999" value="${esc(d.no)}"></div><div class="field"><label for="dSfx">Letter</label><input type="text" id="dSfx" maxlength="2" value="${esc(d.suffix)}"></div></div><p class="hint" id="dHint"></p>
 <div class="field"><label for="dName">Name</label><input type="text" id="dName" maxlength="40" value="${esc(d.name)}" placeholder="${esc(job.form.name)}"></div><div class="field"><label for="dLong">Paldeck text</label><textarea id="dLong" maxlength="600" placeholder="${esc(D.desc)}">${esc(d.long)}</textarea><p class="hint">Left empty, it uses ${esc(D.name)}'s text.</p></div>
 <div class="field"><label for="dPar">Hatches from ${esc(D.name)} and</label><select id="dPar"><option value="">Nothing yet</option>${PALS.filter(
   (p) => p.id !== D.id,
 )
   .map(
     (p) =>
       `<option value="${esc(p.id)}" ${d.partner === p.id ? 'selected' : ''}>${esc(p.name)}</option>`,
   )
   .join('')}</select><p class="hint" id="dParHint"></p></div>
 <h3>Elements</h3><div class="deckno">${el(0)}${el(1)}</div><h3>Stats</h3><div class="nums">${Object.keys(
   LAB,
 )
   .map(
     (k) =>
       `<label>${LAB[k]}<input type="number" data-s="${k}" min="${Math.min(D.range[k][0], D.stats[k])}" max="${Math.max(D.range[k][1], D.stats[k])}" value="${d.stats[k] ?? D.stats[k]}"></label>`,
   )
   .join('')}</div><h3>Work levels</h3><div class="nums">${Object.keys(WORK)
   .map(
     (k) =>
       `<label>${WORK[k]}<input type="number" data-w="${k}" min="0" max="10" value="${d.work[k] ?? D.work[k]}"></label>`,
   )
   .join(
     '',
   )}</div><div class="row"><button id="dBack">Use ${esc(D.name)}'s values</button></div><p class="hint">Partner skill, active skills and drops are the same as ${esc(D.name)}'s.</p></div>
 <details style="margin-top:16px"><summary>${esc(D.name)}'s own entry</summary>${head}<p>${esc(D.desc)}</p>${facts(D)}${extras(D)}</details>`;
  T.querySelectorAll('select').forEach(dropdown);
  deckHint();
}

const freeFor = (no, D) =>
  'BCDEFGHIJKLMNOPQRSTUVWXYZ'
    .split('')
    .find((l) => !D.taken.some((t) => t.no === no && t.suffix === l)) || '';
function deckHint() {
  const D = deckInfo,
    d = job.deck,
    no = +d.no,
    hit = D.taken.find((t) => t.no === no && t.suffix === d.suffix),
    h = $('dHint');
  h.className = 'hint' + (hit ? ' warn' : '');
  h.textContent = !no
    ? 'Pick a number. The game gives ' + D.name + ' none.'
    : hit
      ? `${numOf(no, d.suffix)} is already ${hit.name}${hit.mod ? ' (' + hit.mod + ')' : ''}. ${freeFor(no, D) ? 'Free: ' + numOf(no, freeFor(no, D)) + '.' : ''}`
      : no === D.no && d.suffix === D.next
        ? `Recommended: the next free letter after ${D.name}.`
        : numOf(no, d.suffix) + ' is free.';
  $('dParHint').textContent = d.partner
    ? 'Two of the new Pal also hatch another one.'
    : 'Pick a second parent, or players have no way to get this Pal.';
}
$('tab-deck').addEventListener('input', (e) => {
  const t = e.target,
    d = job.deck,
    D = deckInfo;
  if (!d || !D || t.tagName === 'SELECT') return;
  if (t.id === 'dOn') {
    d.on = t.checked;
    $('dForm').hidden = !d.on;
  } else if (t.id === 'dNo') d.no = t.value === '' ? '' : +t.value;
  else if (t.id === 'dSfx') {
    d.suffix = t.value = t.value.toUpperCase().replace(/[^A-Z]/g, '');
  } else if (t.id === 'dName') d.name = t.value;
  else if (t.id === 'dLong') d.long = t.value;
  else if (t.dataset.s || t.dataset.w) {
    const k = t.dataset.s || t.dataset.w,
      o = t.dataset.s ? d.stats : d.work;
    t.value === '' ? delete o[k] : (o[k] = +t.value);
  } else return;
  job.deckMeta = true;
  deckHint();
  status();
});
$('tab-deck').addEventListener('change', (e) => {
  const t = e.target,
    d = job.deck,
    D = deckInfo;
  if (!d || !D) return;
  if (t.id === 'dPar') d.partner = t.value || null;
  else if (t.dataset.e !== undefined) {
    const E = [...$('tab-deck').querySelectorAll('[data-e]')].map((s) => s.value);
    d.elements = [...new Set(E.filter(Boolean))];
  } else if (t.dataset.s || t.dataset.w) {
    const k = t.dataset.s || t.dataset.w,
      o = t.dataset.s ? d.stats : d.work,
      b = (t.dataset.s ? D.stats : D.work)[k],
      v = t.value === '' ? b : Math.round(Math.max(+t.min, Math.min(+t.max, +t.value)));
    t.value = v;
    v === b ? delete o[k] : (o[k] = v);
    return;
  } else return;
  job.deckMeta = true;
  deckHint();
  status();
});
$('tab-deck').addEventListener('click', (e) => {
  if (e.target.id !== 'dBack') return;
  Object.assign(job.deck, { stats: {}, work: {}, elements: [...deckInfo.elements] });
  job.deckMeta = true;
  status();
  showDeck();
});

// ---------- files ----------
// in the program window: a Windows Save dialog (App.cs answers this prompt) and the engine writes the file; in a browser: a download
async function saveAs(name, op, q, body) {
  if (APP) {
    const out = prompt('saveas:' + name);
    if (!out) return false;
    await api(op, { ...q, out }, body);
    return true;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await api(op, q, body, 'blob'));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5e3);
  return true;
}

const file = (id, cb) => {
  const f = $(id);
  f.value = '';
  f.onchange = () => f.files[0] && guard(cb)(f.files[0]);
  f.click();
};
$('exp').onclick = guard(async () => {
  if (await saveAs(last(M.path) + '.obj', 'obj', { s: src, p: M.path }, swap(M.P)))
    say('Exported', 'good');
});

const shapeNow = () => (moved ? to64(new Uint8Array(swap(M.P).buffer)) : null);
$('expG').onclick = guard(async () => {
  const n = last(M.path) + '.glb',
    paint = await paintEdits();
  say('Writing ' + n + '…');
  if (await saveAs(n, 'gltf', { s: src, p: M.path }, JSON.stringify({ pos: shapeNow(), paint }))) {
    baked = new Set(layers.map((l) => l.uid));
    say(
      'Exported the model with ' +
        M.mats.length +
        (M.mats.length > 1 ? ' materials' : ' material') +
        ' and its textures',
      'good',
    );
  } else say('');
});

// pictures the engine cannot read itself (JPEG, WebP) are decoded by the page
async function decode(b) {
  const i = await createImageBitmap(new Blob([b]), {
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    }),
    k = Math.min(1, 4096 / Math.max(i.width, i.height)),
    c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(i.width * k));
  c.height = Math.max(1, Math.round(i.height * k));
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(i, 0, 0, c.width, c.height);
  return { w: c.width, h: c.height, px: x.getImageData(0, 0, c.width, c.height).data };
}

// from: a path from the Windows dialog, or the chosen files
async function importGltf(from) {
  const k = RUN + 'g' + uid++,
    p = M.path,
    q = { k, pos: shapeNow() };
  say('Reading the model…');
  if (typeof from === 'string') q.file = from;
  else for (const f of from) await api('gltffile', { k, n: f.name }, f);
  let r = await post('readgltf', q, { s: src, p });
  if (r.need) {
    say('Reading the textures…');
    for (const i of r.need) {
      let d;
      try {
        d = await decode(await api('gltfpic', { k, i }, undefined, 'buf'));
      } catch {
        throw Error(
          'A texture in that file is in a format that cannot be read. Save it as PNG in Blender and export again.',
        );
      }
      await api('px', { k: k + 'pic' + i, w: d.w, h: d.h }, d.px);
    }
    r = await post('readgltf', { ...q, have: r.need }, { s: src, p });
  }
  if (r.need) throw Error('The textures in that file could not be read.');
  added = r.added;
  r.changed.forEach((t) => replaced.add(t));
  // paint that is part of the returned pictures now; its metal and glow stay on top
  if (r.changed.length && baked.size) {
    layers = layers
      .map((l) =>
        !baked.has(l.uid) || l.erase
          ? l
          : { ...l, glowCol: l.glow >= 0 ? l.glowCol || auto(l) : l.glowCol, style: 'none' },
      )
      .filter(paints);
    while (layers[0]?.erase) layers.shift();
    cur = -1;
  }
  if (r.same && !r.was && !r.changed.length) {
    shape();
    M.P = swap(new Float32Array(b64(r.pos).buffer));
    bone100();
    upload();
    status();
    return say('Imported: same points and materials', 'good');
  }
  meshStaged = !r.same;
  await openModel(p, true);
  if (r.same) {
    shape();
    M.P = swap(new Float32Array(b64(r.pos).buffer));
    bone100();
    upload();
  }
  syncPaint();
  repaint();
  status();
  const n = r.parts.map((x) => partName(x.name));
  say(
    n.length
      ? `Imported. New material slot${n.length > 1 ? 's' : ''}: ${n.join(', ')}. See "Added parts" in the Files tab.`
      : 'Imported' +
          (r.changed.length
            ? ' with ' +
              r.changed.length +
              (r.changed.length > 1 ? ' changed textures' : ' changed texture')
            : '') +
          (r.same ? '' : ', ' + M.verts.toLocaleString() + ' points'),
    'good',
  );
}

function propList() {
  $('propBox').hidden = !M.props.length;
  $('props').innerHTML = M.props
    .map(
      (p) =>
        `<div class="card"><b>${esc(part(p.b).name)}</b><small class="hint" style="display:block">Slot ${M.sections[p.sec].mat + 1}: ${esc(M.mats[M.sections[p.sec].mat].name)}</small><label class="hint" style="display:block">Follows<select data-sec="${p.sec}">${p.follows < 0 ? '<option value="-1" selected>Several parts (from the file)</option>' : ''}${M.parts
          .filter((x) => !x.prop)
          .map(
            (x) =>
              `<option value="${x.i}" ${p.follows >= 0 && near(p.follows) === x.i ? 'selected' : ''}>${esc('  '.repeat(x.depth) + (x.depth ? x.name : 'Base'))}</option>`,
          )
          .join('')}</select></label></div>`,
    )
    .join('');
  $('props').querySelectorAll('select').forEach(dropdown);
}
$('props').onchange = (e) => {
  const s = e.target.dataset.sec,
    b = +e.target.value;
  if (s === undefined || b < 0) return;
  guard(async () => {
    try {
      await post('follow', { sec: +s, bone: b, pos: shapeNow() }, { s: src, p: M.path });
    } catch (x) {
      propList();
      throw x;
    }
    meshStaged = true;
    await openModel(M.path, true);
    syncPaint();
    repaint();
    status();
    say('It now follows: ' + part(b).name, 'good');
  })();
};

async function importObj(f) {
  const path = typeof f === 'string';
  say('Reading ' + (path ? 'the model' : f.name) + '…');
  const r = await api(
    'readobj',
    { s: src, p: M.path, ...(path ? { file: f } : {}) },
    path ? '' : f,
  );
  if (r.same) {
    shape();
    M.P = swap(new Float32Array(b64(r.pos).buffer));
    bone100();
    upload();
    status();
    say('Imported: same points, new positions', 'good');
  } else {
    meshStaged = true;
    await openModel(M.path, true);
    status();
    say('Imported a new shape with ' + M.verts.toLocaleString() + ' points', 'good');
  }
}
$('imp').onclick = () => {
  if (!M || busy) return;
  const go = (L) => {
    const o = L.length === 1 && /\.obj$/i.test(L[0].name || L[0]);
    return o ? importObj(L[0]) : importGltf(typeof L[0] === 'string' ? L[0] : L);
  };
  if (APP) {
    const f = prompt('open:');
    if (f) guard(go)([f]);
    return;
  }
  const f = $('fObj');
  f.value = '';
  f.onchange = () => f.files.length && guard(go)([...f.files]);
  f.click();
};

async function putTex(p, f) {
  const n = last(p);
  say('Reading ' + (f.name || n) + '…');
  await api('puttex', { s: src, p }, f);
  replaced.add(p);
  for (const g of painter.groups) if ([g.base, g.mask, g.glow].includes(p)) await loadGroup(g);
  syncPaint();
  status();
  say('Replaced ' + n, 'good');
}
$('texs').onclick = (e) => {
  const a = e.target.dataset.a;
  if (!a) return;
  const p = e.target.closest('.tex').dataset.p,
    n = last(p);
  if (a === 'png')
    guard(async () => {
      if (await saveAs(n + '.png', 'png', { s: src, p })) say('Exported ' + n, 'good');
    })();
  else file('fPng', (f) => putTex(p, f));
};
const RUN = Math.random().toString(36).slice(2);
// full-size paint for every texture the layers touch
async function paintEdits() {
  const out = [];
  for (const g of painter.groups) {
    const u = painter.uses(g, layers);
    if (!(u.base || u.mask || u.glow)) continue;
    say('Painting ' + last(g.base) + '…');
    const G = (p) => (p ? getTex(p, true) : null),
      full = {
        b: await G(g.base),
        m: u.mask && g.mask ? await G(g.mask) : null,
        e: u.glow && g.glow ? await G(g.glow) : null,
      },
      e = {
        type: 'paint',
        base: g.base,
        mats: g.mats,
        mask: g.mask,
        glow: g.glow,
        spec: u.spec,
        emis: painter.emisOf(g, u),
      };
    for (const [k, i, on] of [
      ['basePx', 0, u.base],
      ['maskPx', 1, u.mask],
      ['glowPx', 2, u.glow],
    ])
      if (on) {
        const r = painter.render(g, layers, full, i);
        e[k] = RUN + out.length + k;
        await api('px', { k: e[k], w: r.w, h: r.h }, r.px);
      }
    out.push(e);
  }
  return out;
}

async function save() {
  const edits = [],
    p = M.path;
  if (moved || meshStaged)
    edits.push({
      type: 'mesh',
      path: p,
      pos: moved ? to64(new Uint8Array(swap(M.P).buffer)) : undefined,
    });
  for (const t of new Set([...added, ...replaced])) edits.push({ type: 'tex', path: t });
  edits.push(...(await paintEdits()));
  let r;
  if (job.type === 'skin') {
    if (!job.deck) await loadDeck().catch(() => {});
    if (!job.saved && (autoIcon || !thumb)) makeIcon(true);
    const send = !job.saved || iconNew;
    say('Saving…');
    r = await post(
      'saveskin',
      {
        model: p,
        form: { ...job.form, deck: deckSend() },
        edits,
        icon: send ? $('icon').src : null,
        thumb: send ? thumb : null,
      },
      { s: src },
    );
    job.saved = true;
    autoIcon = false;
    deckInfo = null;
  } else {
    say('Saving…');
    r = await post('save', { name: $('mod').value.trim(), edits, model: p }, { s: src });
  }
  clean();
  src = r.id;
  const keep = { ...cam, t: [...cam.t] };
  HOME = await api('home');
  await openModel(r.model);
  Object.assign(cam, keep);
  syncPaint();
  light();
  status();
  say(`Saved ${last(r.file.replace(/\\/g, '/'))} (${(r.bytes / 1048576).toFixed(1)} MB)`, 'good');
  return r;
}
$('save').onclick = guard(async () => {
  $('save').disabled = true;
  try {
    await save();
  } finally {
    status();
  }
});
$('reset').onclick = guard(async () => {
  if (!confirm('Discard the changes you have not saved?')) return;
  const p = M.path;
  await dropChanges();
  if (job.type === 'skin') {
    job.deck = job.saved
      ? HOME.mods.find((m) => m.mod === job.form.mod)?.skins.find((s) => s.id === job.form.id)
          ?.deck || { on: false }
      : undefined;
    deckInfo = null;
  }
  await openModel(p);
  status();
  say('Changes discarded');
});

const nameNow = () => (job.type === 'skin' ? job.form.mod : $('mod').value.trim());
const inst = (op) =>
  guard(async () => {
    if (op === 'install' && dirty()) return say('Save first, then install.', 'bad');
    await installs(op, job.type, nameNow());
  });
$('inst').onclick = inst('install');
$('uninst').onclick = inst('uninstall');
$('folder').onclick = guard(() => post('folder', { mod: job.type === 'skin' ? nameNow() : '' }));
window.closeWarning = () => (dirty() ? 'You have changes that are not saved. Close anyway?' : '');
for (const t of ['dragover', 'drop']) addEventListener(t, (e) => e.preventDefault());
addEventListener('beforeunload', (e) => {
  if (dirty()) e.preventDefault();
});
new ResizeObserver(draw).observe($('view'));
guard(async () => {
  initGL();
  drawWheel();
  await goHome();
  if (HOME.first || !HOME.game || !HOME.oodle) await openSetup();
})();
