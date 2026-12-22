// Palworld Skin Maker engine: started hidden by "Palworld Skin Maker.exe", or with "gui" to use a web browser instead.
const fs = require('fs'),
  path = require('path'),
  cp = require('child_process');
const VERSION = '2.3.2';
let sea = null;
try {
  sea = require('node:sea');
  if (!sea.isSea()) sea = null;
} catch {
  sea = null;
}
const HOME =
    process.env.SKINMAKER_HOME ||
    (sea ? path.dirname(process.execPath) : path.resolve(__dirname, '..')),
  asset = (n) =>
    sea ? Buffer.from(sea.getAsset(n)) : fs.readFileSync(path.join(__dirname, 'assets', n));
const HELP = `Palworld Skin Maker ${VERSION}\n\n  SkinMakerEngine          open the program window\n  SkinMakerEngine gui      use your web browser instead\n\nOptions: --game <Palworld folder>  --port <number>  --no-open`;
const a = process.argv.slice(2),
  opt = (k) => {
    const i = a.indexOf('--' + k);
    return i < 0 ? null : a[i + 1];
  },
  cmd = a[0] && !a[0].startsWith('--') ? a[0] : null,
  win = path.join(path.dirname(process.execPath), 'Palworld Skin Maker.exe');
if (cmd === 'help' || a.includes('--help')) console.log(HELP);
else if (!cmd && sea && fs.existsSync(win))
  cp.spawn(win, { detached: true, stdio: 'ignore' }).unref();
else if (!cmd || cmd === 'gui')
  require('./server.js').start({
    HOME,
    asset,
    game: opt('game') || 'C:/Program Files (x86)/Steam/steamapps/common/Palworld',
    port: +opt('port') || 0,
    open: !a.includes('--no-open'),
  });
else {
  console.log('Unknown command "' + cmd + '".\n\n' + HELP);
  process.exitCode = 1;
}
