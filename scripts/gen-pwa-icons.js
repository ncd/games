// Renders icon-192.png, icon-512.png and icon-maskable-512.png of the hub (the only installable app) from the SVG favicon in its <head>
// (the existing art, no new image). Uses headless Chrome through playwright-core, which is not a dependency of the repo:
//   PLAYWRIGHT_CORE=/path/to/node_modules/playwright-core node scripts/gen-pwa-icons.js
// "maskable" = the art at 66 % (inside the 80 % safe zone) on a full-bleed square of the page colour, so Android may crop it to any shape.
// The PNGs are committed; re-run only when the favicon art changes, then run `node tycoon2/build.js` so the build stamp follows.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const root = path.join(__dirname, '..');
const PAGES = [{ dir: '', bg: '#0d0818' }];

(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (const g of PAGES) {
    const html = fs.readFileSync(path.join(root, g.dir, 'index.html'), 'utf8');
    const m = /<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,([^"]+)"/.exec(html);
    if (!m) throw new Error((g.dir || 'hub') + ': no SVG favicon');
    const svg = decodeURIComponent(m[1]);
    const uri = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
    const shot = async (size, inner, file) => {
      const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
      const pad = Math.round(size * (1 - inner) / 2);
      await p.setContent(`<body style="margin:0;overflow:hidden;background:${inner < 1 ? g.bg : 'transparent'}"><img src="${uri}" style="position:absolute;left:${pad}px;top:${pad}px;width:${size - 2 * pad}px;height:${size - 2 * pad}px"></body>`);
      await p.evaluate(() => document.querySelector('img').decode());
      fs.writeFileSync(path.join(root, g.dir, file), await p.screenshot({ omitBackground: inner === 1 }));
      await p.close();
    };
    await shot(192, 1, 'icon-192.png');
    await shot(512, 1, 'icon-512.png');
    await shot(512, 0.66, 'icon-maskable-512.png');
    console.log('icons: ' + (g.dir || 'hub'));
  }
  await b.close();
})();
