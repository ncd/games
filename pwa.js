// PWA glue shared by the hub and the three Cờ Tỷ Phú pages: registers the service worker (sw.js at the site root) and shows
// a small "Có bản mới — bấm để tải lại" chip when a newer build is waiting. Loaded with one <script src="pwa.js"> (../pwa.js in a game folder).
// Registration is skipped (and an old one removed) with ?nopwa=1, in the sandbox (?sandbox=1), with ?minscreen=0 and in automated
// browsers (navigator.webdriver, so Playwright runs are never affected by caching); ?pwa=1 forces it on (tests/pwa.js).
// Needs a secure context: HTTPS, or http://localhost. See "Installable app (PWA)" in DEVELOPMENT.md.
(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  var q = location.search, has = function (re) { return re.test(q); };
  var forced = has(/[?&]pwa=1(&|$)/);
  var off = has(/[?&]nopwa=1(&|$)/) || (!forced && (has(/[?&](sandbox=1|minscreen=0)(&|$)/) || navigator.webdriver));
  var src = document.currentScript && document.currentScript.src;
  var swUrl = new URL('sw.js', src || location.href).href; // sw.js sits next to this file: the site root
  var scope = new URL('./', swUrl).href;

  if (off) { // keep dev / test runs free of any cached copy
    navigator.serviceWorker.getRegistrations().then(function (rs) { rs.forEach(function (r) { r.unregister(); }); }).catch(function () {});
    return;
  }

  var chip = null;
  function showChip(worker) {
    if (chip || !worker) return;
    chip = document.createElement('button');
    chip.type = 'button'; chip.id = 'pwaUpdate'; chip.textContent = 'Có bản mới — bấm để tải lại';
    chip.setAttribute('style', 'position:fixed;top:calc(10px + var(--sat, 0px));right:calc(10px + var(--sar, 0px));z-index:9999;padding:6px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.3);' +
      'background:rgba(4,24,18,.92);color:#fff;font:700 13px/1.4 "Baloo 2",Nunito,system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.4)');
    chip.onclick = function () { chip.disabled = true; worker.postMessage({ type: 'SKIP_WAITING' }); };
    document.body.appendChild(chip);
  }
  function watch(reg) {
    if (reg.waiting && navigator.serviceWorker.controller) showChip(reg.waiting);
    reg.addEventListener('updatefound', function () {
      var w = reg.installing;
      if (w) w.addEventListener('statechange', function () { if (w.state === 'installed' && navigator.serviceWorker.controller) showChip(w); });
    });
  }
  var reloading = false;
  var hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadController) { hadController = true; return; } // first install claiming the page: nothing to reload
    if (reloading) return; reloading = true; location.reload();
  });
  function reg() {
    navigator.serviceWorker.register(swUrl, { scope: scope }).then(function (r) {
      watch(r);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) r.update().catch(function () {}); });
    }).catch(function (e) { console.warn('pwa: service worker not registered', e && e.message); });
  }
  if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
})();
