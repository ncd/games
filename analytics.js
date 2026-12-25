// Google Analytics 4 for the whole site: the ONE place that knows the Measurement ID and the ONLY code that talks to gtag.
// Pages load it with <script src="analytics.js" async></script> (../analytics.js in a game folder) and report through
// NcdAnalytics.track(name, params). Privacy by construction: allow-listed event names, allow-listed parameter keys with a type
// each, no names / room codes / free text, off for automation, localhost, the sandbox, Do Not Track. See "Analytics" in DEVELOPMENT.md.
(function () {
  'use strict';
  var GA_ID = 'G-98NGELSZYM';          // <- the only place to change the Measurement ID
  var MAX_EVENTS = 200;                // per page load
  var MAX_ERRORS = 3;                  // js_error per page load
  var STR_MAX = 40;

  // event name -> true. Anything else is dropped (console.debug only).
  var EVENTS = {
    game_open: 1, game_start: 1, game_end: 1, room_create: 1, room_join: 1, skill_pick: 1, skill_use: 1, skill_game: 1,
    char_pick: 1, char_game: 1, screen_blocked: 1, pwa_install: 1, js_error: 1
  };
  // parameter key -> 's' (string <= 40 chars) | 'n' (finite number) | 'b' (boolean). Anything else is dropped.
  var PARAMS = {
    game: 's', board: 's', map: 's', mode: 's', players: 'n', humans: 'n', skills_on: 'b', difficulty: 's', win_goal: 'n',
    skill: 's', group: 's', source: 's', round: 'n', outcome: 's', rounds: 'n', win_type: 's', bankruptcies: 'n',
    result: 's', reason: 's', w: 'n', h: 'n', character: 's', char_mode: 's', message: 's', skill_a: 's', skill_b: 's'
  };

  // page -> game id, derived from the first folder under the site root (sub-path safe: the root is where this script lives). ONE place.
  var GAME_IDS = { 'tycoon': 'tycoon4', 'tycoon-hex': 'tycoon6' };   // every other folder keeps its own name (gomoku, ludo, ...)
  function gameOf() {
    try {
      var cs = document.currentScript, root = new URL('./', cs && cs.src ? cs.src : location.origin + '/').pathname;
      var rel = location.pathname.indexOf(root) === 0 ? location.pathname.slice(root.length) : location.pathname.replace(/^\//, '');
      var seg = rel.split('/')[0];
      if (!seg || /^index\.html?$/.test(seg)) return 'hub';
      if (/^404(\.html?)?$/.test(seg)) return 'not_found';
      return (GAME_IDS[seg] || seg.replace(/\.html?$/, '')).slice(0, STR_MAX);
    } catch (e) { return 'hub'; }
  }
  var GAME = gameOf();

  var q = location.search, has = function (re) { return re.test(q); };
  var host = location.hostname;
  var forced = window.NCD_GA_FORCE === true;   // tests only: skips the automation / localhost switches (the network is stubbed there)
  var off = !forced && (
    navigator.webdriver ||
    host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || /\.local$/.test(host) ||
    has(/[?&](sandbox=1|minscreen=0|nopwa=1|noga=1)(&|#|$)/) ||
    window.NCD_MINSCREEN_OFF === true
  );
  if (!off && (navigator.doNotTrack === '1' || window.doNotTrack === '1')) off = true;
  var debug = has(/[?&]ga_debug=1(&|#|$)/);
  var sent = 0, errors = 0;

  function note() { try { console.debug.apply(console, ['[ga]'].concat([].slice.call(arguments))); } catch (e) {} }

  function clean(params) {
    var out = {}, n = 0;
    if (!params || typeof params !== 'object') return out;
    Object.keys(params).forEach(function (k) {
      var t = PARAMS[k], v = params[k];
      if (!t || !Object.prototype.hasOwnProperty.call(PARAMS, k)) { note('param dropped', k); return; }
      var okv = (t === 's' && typeof v === 'string' && v.length > 0 && v.length <= STR_MAX && !/@/.test(v)) ||
                (t === 'n' && typeof v === 'number' && isFinite(v)) ||
                (t === 'b' && typeof v === 'boolean');
      if (!okv) { note('param dropped (type/length)', k); return; }
      out[k] = v; n++;
    });
    return out;
  }

  var api = { enabled: !off, debug: debug, game: GAME, track: function () {} };

  if (!off) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    try {
      window.gtag('js', new Date());
      var cfg = { send_page_view: true, anonymize_ip: true, allow_google_signals: false, allow_ad_personalization_signals: false };
      if (debug) cfg.debug_mode = true;
      window.gtag('set', { game: GAME, content_group: GAME });   // every later event and the page_view carry both
      window.gtag('config', GA_ID, cfg);
      var s = document.createElement('script');
      s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
      (document.head || document.documentElement).appendChild(s);
    } catch (e) { api.enabled = false; }

    api.track = function (name, params) {
      try {
        if (!api.enabled) return;
        if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(EVENTS, name)) { note('event dropped', name); return; }
        if (sent >= MAX_EVENTS) { note('rate limit'); return; }
        if (name === 'js_error' && ++errors > MAX_ERRORS) return;
        var p = clean(params);
        if (!p.game) p.game = GAME;
        if (debug) p.debug_mode = true;
        sent++;
        window.gtag('event', name, p);
      } catch (e) {}
    };
    try {
      window.addEventListener('error', function (e) {
        var m = String((e && e.message) || 'error').replace(/https?:\/\/\S+/g, '<url>').slice(0, 80);
        api.track('js_error', { message: m });
      });
      window.addEventListener('appinstalled', function () { api.track('pwa_install', {}); });
    } catch (e) {}
  }

  window.NcdAnalytics = api;
  // events a page raised before this async script ran
  try { var qd = window.ncdGaQ; window.ncdGaQ = { push: function (a) { api.track(a[0], a[1]); } }; if (Array.isArray(qd)) qd.slice(0, 50).forEach(function (a) { api.track(a[0], a[1]); }); } catch (e) {}
})();
