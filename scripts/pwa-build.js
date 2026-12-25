// Stamps sw.js with the build version and the precache list. Called at the end of `node tycoon2/build.js` (also runnable alone:
// `node scripts/pwa-build.js`). The version is a SHA-1 over the path + bytes of every file the app is made of (pages, scripts the
// pages load, tycoon-skills / tycoon-bots / tycoon2 scripts, the manifest, icons, sounds, voices), sorted by path: the same inputs
// always give the same stamp, any changed byte gives a new one (and so a new cache name and a new sw.js for the browser).
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const GAMES = ['tycoon', 'tycoon-hex', 'tycoon2'];
const DEV = /^bench|preview|\.test\./;
const rd = d => fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)) : [];
const walk = d => rd(d).flatMap(f => fs.statSync(path.join(root, d, f)).isDirectory() ? walk(d + '/' + f) : [d + '/' + f]);

function files() {
  const core = new Set(['index.html', 'pwa.js', 'analytics.js', 'ws-adapter.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'icon.png', 'favicon-32.png', 'favicon-16.png']);
  for (const g of GAMES) {
    for (const f of ['index.html', 'engine.js', 'icon.png', 'maps.js', 't2.js', 't2-ui.js'])
      if (fs.existsSync(path.join(root, g, f))) core.add(g + '/' + f);
  }
  // runtime scripts only: worker.js (the bot Web Worker) and sandbox.js (lazy-loaded by the skill sandbox) are not <script src> of a page but the games need them.
  // Dev tools (tycoon-bots/bench*.js, balance tools, docs, tests, preview pages) are never precached nor stamped.
  for (const d of ['tycoon-skills', 'tycoon-bots']) for (const f of rd(d)) if (/\.js$/.test(f) && !DEV.test(f)) core.add(d + '/' + f);
  // scripts the pages load that are not covered above
  for (const p of ['index.html', ...GAMES.map(g => g + '/index.html')]) {
    const html = fs.readFileSync(path.join(root, p), 'utf8'), dir = path.posix.dirname(p);
    for (const m of html.matchAll(/<script[^>]*\ssrc="([^"#?]+)"/g)) {
      if (/^(https?:)?\/\//.test(m[1])) continue;
      const f = path.posix.normalize(path.posix.join(dir, m[1]));
      if (fs.existsSync(path.join(root, f))) core.add(f);
    }
  }
  const media = GAMES.flatMap(g => [...walk(g + '/sounds'), ...walk(g + '/voice'), ...walk(g + '/art')]);
  return { precache: [...core].sort(), all: [...new Set([...core, ...media])].sort() };
}

function stamp() {
  const { precache, all } = files();
  const h = crypto.createHash('sha1');
  for (const f of all) { h.update(f + '\0'); h.update(fs.readFileSync(path.join(root, f))); h.update('\0'); }
  const build = h.digest('hex').slice(0, 12);
  const sw = path.join(root, 'sw.js'), src = fs.readFileSync(sw, 'utf8');
  const re = /(\/\/ BEGIN GENERATED[^\n]*\n)[\s\S]*?(\/\/ END GENERATED)/;
  if (!re.test(src)) throw new Error('sw.js: GENERATED markers not found');
  // precache paths are relative to sw.js (which lives at the site root = scope), so a sub-path deploy keeps working. Pages are listed as the folder URL and as .../index.html (the hub links use the latter)
  const block = `const BUILD = '${build}';\nconst PRECACHE = [\n${precache.flatMap(f => /(^|\/)index\.html$/.test(f) ? [f.replace(/index\.html$/, ''), f] : [f]).map(f => `  './${f}',`).join('\n')}\n];\n`;
  const next = src.replace(re, (_, a, b) => a + block + b);
  if (next !== src) fs.writeFileSync(sw, next);
  return { build, precache: precache.length };
}
module.exports = { stamp, files };
if (require.main === module) { const r = stamp(); console.log(`sw.js stamped: build ${r.build}, ${r.precache} precached files`); }
