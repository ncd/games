// Service worker of the whole site (scope "/": hub, /tycoon/, /tycoon-hex/, /tycoon2/, shared scripts). Registered by pwa.js.
//  - HTML / JS / JSON / manifests: NETWORK FIRST, the cache is only used when the network fails (offline).
//  - icons, images, audio, fonts: CACHE FIRST.
//  - never touched: non-GET, other origins (except Google Fonts), /api, /ice.json, anything with an Upgrade header
//    (WebSocket handshakes do not reach a service worker anyway; the guard is belt and braces). Room traffic stays live.
// The BUILD stamp and the precache list between the markers are written by `node tycoon2/build.js` (scripts/pwa-build.js):
// a hash of every file listed there, so each build changes this file and the browser installs it as a new version.
'use strict';
// BEGIN GENERATED (scripts/pwa-build.js) — do not edit
const BUILD = '87e984742f98';
const PRECACHE = [
  './analytics.js',
  './favicon-16.png',
  './favicon-32.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './icon.png',
  './',
  './index.html',
  './manifest.webmanifest',
  './mobile.js',
  './pwa.js',
  './tycoon-bots/async.js',
  './tycoon-bots/board-model.js',
  './tycoon-bots/strategic.js',
  './tycoon-bots/worker.js',
  './tycoon-hex/engine.js',
  './tycoon-hex/icon.png',
  './tycoon-hex/',
  './tycoon-hex/index.html',
  './tycoon-skills/anim.js',
  './tycoon-skills/icons.js',
  './tycoon-skills/sandbox.js',
  './tycoon-skills/skills.js',
  './tycoon-skills/texts.js',
  './tycoon/engine.js',
  './tycoon/icon.png',
  './tycoon/',
  './tycoon/index.html',
  './tycoon2/engine.js',
  './tycoon2/icon.png',
  './tycoon2/',
  './tycoon2/index.html',
  './tycoon2/maps.js',
  './tycoon2/t2-ui.js',
  './tycoon2/t2.js',
  './ws-adapter.js',
];
// END GENERATED
const CACHE = 'ncd-games-' + BUILD;     // one cache per build: deleted on activate when the build changes
const FONTS = 'ncd-fonts-v1';           // Google Fonts files survive builds
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const BASE = new URL('./', self.location).pathname;   // '/' at the site root, '/sub/' when deployed under a sub-path
const NEVER = new RegExp('^' + BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(api|ws|ice\\.json)(/|$)');

// cache key = path only, so ?map=… / ?minscreen=… variants of a page share one entry
const keyOf = url => { const u = new URL(url); return u.origin + u.pathname; };
const isStatic = p => /\.(png|svg|ico|webp|jpe?g|gif|mp3|ogg|wav|woff2?|ttf)$/i.test(p);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(PRECACHE.map(u =>
    fetch(u, { cache: 'reload' }).then(r => r.ok && c.put(keyOf(new URL(u, self.location).href), r)).catch(() => {})))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('ncd-') && k !== CACHE && k !== FONTS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

const networkFirst = async (req, name) => {
  const c = await caches.open(name), key = keyOf(req.url);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(key, r.clone());
    return r;
  } catch (err) {
    const hit = await c.match(key);
    if (hit) return hit;
    throw err;
  }
};
const cacheFirst = async (req, name) => {
  const c = await caches.open(name), key = FONT_HOSTS.includes(new URL(req.url).hostname) ? req.url : keyOf(req.url);
  const hit = await c.match(key);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') c.put(key, r.clone());
  return r;
};

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.get('upgrade')) return;
  const url = new URL(req.url);
  if (FONT_HOSTS.includes(url.hostname)) { e.respondWith(cacheFirst(req, FONTS)); return; }
  if (url.origin !== self.location.origin || NEVER.test(url.pathname)) return;
  if (req.headers.has('range')) return; // audio seeking: let the network answer
  e.respondWith(isStatic(url.pathname) ? cacheFirst(req, CACHE) : networkFirst(req, CACHE));
});
