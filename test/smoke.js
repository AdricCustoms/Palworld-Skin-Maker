// Starts the built engine without the game, and checks that it opens and only answers with its secret key.
const cp = require('child_process'),
  path = require('path');
const exe = path.join(
  path.resolve(process.argv[2] || path.join(__dirname, '..')),
  'SkinMakerEngine.exe',
);
const engine = cp.spawn(exe, [
  'gui',
  '--no-open',
  '--port',
  '0',
  '--game',
  path.join(__dirname, 'no-game-here'),
]);
const end = (code, text) => {
  console.log(text);
  engine.kill();
  process.exit(code);
};
setTimeout(() => end(1, 'FAILED: the engine did not start in 40 seconds.\n' + log), 40000);
let log = '',
  busy = false;
const got = async (d) => {
  log += d;
  const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=([0-9a-f]+)/.exec(log);
  if (!m || busy) return;
  busy = true;
  try {
    const base = new URL(m[0]).origin,
      get = (p, headers) => fetch(base + p, { headers });
    const check = (name, ok) => {
      if (!ok) throw Error(name);
      console.log('ok: ' + name);
    };
    const page = await get('/?t=' + m[1]);
    check(
      'the editor opens',
      page.status === 200 && (await page.text()).includes('Palworld Skin Maker'),
    );
    check(
      'its scripts load',
      (await get('/studio.js')).status === 200 && (await get('/paint.js')).status === 200,
    );
    check(
      'a visitor without the key is refused',
      (await get('/')).status === 403 && (await get('/api/home')).status === 403,
    );
    const home = await get('/api/home', { 'x-token': m[1] });
    check(
      'it reports that the game is missing',
      home.status === 200 && (await home.json()).game === false,
    );
    const setup = await get('/api/setup', { 'x-token': m[1] });
    check(
      'a first start asks for the setup',
      setup.status === 200 && (await setup.json()).game.ok === false,
    );
    end(0, 'All checks passed.');
  } catch (e) {
    end(1, 'FAILED: ' + e.message);
  }
};
engine.stdout.on('data', got);
engine.stderr.on('data', got);
engine.on('error', (e) => end(1, 'FAILED: ' + e.message));
engine.on('exit', (c) => {
  if (!busy) end(1, 'FAILED: the engine stopped (' + c + ').\n' + log);
});
