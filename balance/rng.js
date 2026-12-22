// Seeded random source for the Balance Lab, plugged into the rules with T.setRng(makeRng(seed)).
// One independent stream per tag ('setup', 'dice', 'deck', 'proc', 'bot', …), so changing how often one kind of
// random is used (e.g. a new chance in a candidate config) does not shift the dice of the rest of the game.
'use strict';

// 32-bit string hash (FNV-1a) → stream seed
function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
// splitmix32: expands one 32-bit seed into the four words sfc32 needs
function splitmix32(a) {
  return () => {
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16); t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15; t = Math.imul(t, 0x735a2d97);
    return ((t ^ (t >>> 15)) >>> 0);
  };
}
// sfc32: small fast generator, 32-bit output
function sfc32(seed) {
  const sm = splitmix32(seed);
  let a = sm(), b = sm(), c = sm(), d = sm();
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) next(); // warm up
  return next;
}

// makeRng(seed) → { random(tag), u8(tag), u32s(n, tag), seed } with the interface the rules expect (see RNG_DEFAULT in tycoon-hex/engine.js)
function makeRng(seed) {
  const streams = new Map();
  const stream = tag => {
    const k = tag || 'misc';
    let g = streams.get(k);
    if (!g) { g = sfc32(hash32(String(seed) + '/' + k)); streams.set(k, g); }
    return g;
  };
  return {
    seed,
    random: tag => stream(tag)() / 4294967296,
    u8: tag => stream(tag)() & 0xff,
    u32s: (n, tag) => { const g = stream(tag), r = new Uint32Array(n); for (let i = 0; i < n; i++) r[i] = g(); return r; },
  };
}

module.exports = { makeRng, hash32 };
