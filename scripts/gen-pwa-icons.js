// Renders the hub app icons from ONE SVG (SVG below = the single source of the art):
//   icon-192.png, icon-512.png, icon-maskable-512.png (manifest), icon.png (180, apple-touch-icon), favicon-32.png, favicon-16.png,
// and rewrites the SVG favicon <link> in index.html. Uses headless Chrome through playwright-core, which is not a dependency of the repo:
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node scripts/gen-pwa-icons.js
// Art: a gold die (rounded tile with a dark "play" triangle) over a cyan tile tilted behind it, on the page colour. Flat colours, no text,
// so it stays readable at 16 px. "maskable" = the art at 66 % (inside the 80 % safe zone) on a full-bleed square of the page colour.
// The PNGs are committed; re-run only when the art changes, then run `node tycoon2/build.js` so the build stamp follows.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const root = path.join(__dirname, '..');
const BG = '#0d0818';
const SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'>" +
  "<rect width='32' height='32' rx='7' fill='#0d0818'/>" +
  "<g transform='translate(-1 -1)'>" +
  "<rect x='7' y='5' width='17' height='17' rx='4' fill='#38bdf8' transform='rotate(-12 15.5 13.5)'/>" +
  "<rect x='9' y='10' width='19' height='19' rx='4.5' fill='#ffd24a'/>" +
  "<path d='M16 15.2v9.6l8-4.8z' fill='#0d0818' stroke='#0d0818' stroke-width='1.6' stroke-linejoin='round'/>" +
  '</g></svg>';

(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const uri = 'data:image/svg+xml;base64,' + Buffer.from(SVG).toString('base64');
  const shot = async (size, inner, file) => {
    const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const pad = Math.round(size * (1 - inner) / 2);
    await p.setContent(`<body style="margin:0;overflow:hidden;background:${inner < 1 ? BG : 'transparent'}"><img src="${uri}" style="position:absolute;left:${pad}px;top:${pad}px;width:${size - 2 * pad}px;height:${size - 2 * pad}px"></body>`);
    await p.evaluate(() => document.querySelector('img').decode());
    fs.writeFileSync(path.join(root, file), await p.screenshot({ omitBackground: inner === 1 }));
    await p.close();
  };
  await shot(192, 1, 'icon-192.png');
  await shot(512, 1, 'icon-512.png');
  await shot(512, 0.66, 'icon-maskable-512.png');
  await shot(180, 0.84, 'icon.png'); // apple-touch: iOS rounds it itself and fills transparency with black, so the page colour is behind
  await shot(32, 1, 'favicon-32.png');
  await shot(16, 1, 'favicon-16.png');
  await b.close();
  const f = path.join(root, 'index.html'), html = fs.readFileSync(f, 'utf8');
  const re = /<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,[^"]+">/;
  if (!re.test(html)) throw new Error('hub: no SVG favicon link');
  const link = '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,' + encodeURIComponent(SVG).replace(/%27/g, "'").replace(/%3D/g, '=').replace(/%2F/g, '/').replace(/%20/g, ' ').replace(/%3A/g, ':').replace(/%2C/g, ',') + '">';
  fs.writeFileSync(f, html.replace(re, () => link));
  console.log('icons written, favicon link updated');
})();
