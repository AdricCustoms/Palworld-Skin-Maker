// builds SkinMakerEngine.exe (the engine) and "Palworld Skin Maker.exe" (the program window, src/app/App.cs).
// Engine: bundles src/*.js into one script and wraps it as a Node single executable
const fs = require('fs'),
  path = require('path'),
  cp = require('child_process');
const src = path.join(__dirname, 'src'),
  dist = path.join(__dirname, 'dist');
fs.mkdirSync(dist, { recursive: true });
const mods = fs.readdirSync(src).filter((f) => f.endsWith('.js'));
let b =
  '"use strict";const __m={},__c={};function __req(n){const k=n.replace(/^\\.\\//,"").replace(/\\.js$/,"")+".js";if(!(k in __m))return require(n);if(!__c[k]){const module={exports:{}};__c[k]=module;__m[k](module,module.exports,__req);}return __c[k].exports}\n';
for (const f of mods)
  b += `__m[${JSON.stringify(f)}]=function(module,exports,require){${fs.readFileSync(path.join(src, f), 'utf8').replace(/^#!.*\n/, '')}\n};\n`;
b += '__req("./main.js");\n';
fs.writeFileSync(path.join(dist, 'bundle.js'), b);
const assets = {};
for (const f of fs.readdirSync(path.join(src, 'assets'))) assets[f] = path.join(src, 'assets', f);
fs.writeFileSync(
  path.join(dist, 'sea-config.json'),
  JSON.stringify(
    {
      main: path.join(dist, 'bundle.js'),
      output: path.join(__dirname, 'SkinMakerEngine.exe'),
      disableExperimentalSEAWarning: true,
      useCodeCache: false,
      assets,
    },
    null,
    2,
  ),
);
const r = cp.spawnSync(process.execPath, ['--build-sea', path.join(dist, 'sea-config.json')], {
  stdio: 'inherit',
});
if (r.status) process.exit(r.status);
console.log(
  'built',
  path.join(__dirname, 'SkinMakerEngine.exe'),
  fs.statSync(path.join(__dirname, 'SkinMakerEngine.exe')).size,
  'bytes',
);
// ---- the program window: an icon from fallback_icon.png, then the C# compiler that comes with Windows ----
const X = require('./src/texfmt.js'),
  img = X.fromPng(fs.readFileSync(path.join(src, 'assets', 'fallback_icon.png'))),
  parts = [16, 24, 32, 48, 64, 128].map((n) => {
    const p = X.resize(img.px, img.w, img.h, n, n),
      m = Math.ceil(n / 32) * 4,
      h = Buffer.alloc(40 + n * n * 4 + m * n);
    h.writeUInt32LE(40);
    h.writeInt32LE(n, 4);
    h.writeInt32LE(n * 2, 8);
    h.writeUInt16LE(1, 12);
    h.writeUInt16LE(32, 14);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const s = ((n - 1 - y) * n + x) * 4,
          d = 40 + (y * n + x) * 4;
        h[d] = p[s + 2];
        h[d + 1] = p[s + 1];
        h[d + 2] = p[s];
        h[d + 3] = p[s + 3];
      }
    return { n, h };
  });
let at = 6 + parts.length * 16;
const dir = Buffer.alloc(at);
dir.writeUInt16LE(1, 2);
dir.writeUInt16LE(parts.length, 4);
parts.forEach(({ n, h }, i) => {
  const o = 6 + i * 16;
  dir[o] = dir[o + 1] = n;
  dir.writeUInt16LE(1, o + 4);
  dir.writeUInt16LE(32, o + 6);
  dir.writeUInt32LE(h.length, o + 8);
  dir.writeUInt32LE(at, o + 12);
  at += h.length;
});
const ico = path.join(dist, 'app.ico');
fs.writeFileSync(ico, Buffer.concat([dir, ...parts.map((p) => p.h)]));
const A = path.join(src, 'app'),
  out = path.join(__dirname, 'Palworld Skin Maker.exe'),
  c = cp.spawnSync(
    path.join(process.env.WINDIR || 'C:/Windows', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),
    [
      '/nologo',
      '/target:winexe',
      '/platform:x64',
      '/optimize+',
      '/codepage:65001',
      '/out:' + out,
      '/win32icon:' + ico,
      '/win32manifest:' + path.join(A, 'app.manifest'),
      '/resource:' + path.join(A, 'WebView2Loader.dll') + ',loader',
      '/r:System.Windows.Forms.dll',
      '/r:System.Drawing.dll',
      path.join(A, 'App.cs'),
    ],
    { stdio: 'inherit' },
  );
if (c.status !== 0) process.exit(1);
console.log('built', out, fs.statSync(out).size, 'bytes');
