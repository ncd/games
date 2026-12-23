// Skill icons (D17): coverage, groups, well-formed SVG, distinctness, sizes, states, contrast, badge silhouettes.
//   node tycoon-skills/test/icons.js
'use strict';
const path = require('path');
const I = require(path.join(__dirname, '..', 'icons.js'));
const K = require(path.join(__dirname, '..', 'skills.js'));
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const R = K.REGISTRY, ids = I.ids();

// 1. coverage and groups
ok(ids.length === 25 && new Set(ids).size === 25, '25 unique ids');
ok(JSON.stringify([...ids].sort()) === JSON.stringify([...R.ids].sort()), 'ids equal the registry ids');
for (const d of R.list) {
  ok(I.has(d.id), 'has ' + d.id);
  ok(I.groupOf(d.id) === d.group, `groupOf(${d.id}) = ${I.groupOf(d.id)}, registry ${d.group}`);
  ok(I.info(d.id).num === d.num && I.info(d.id).name === d.name && I.info(d.id).nameVi === d.nameVi, 'info matches registry for ' + d.id);
  ok(I.groupColor(d.id) === I.GROUPS[d.group].color, 'groupColor(id) ' + d.id);
}
ok(!I.has('nope') && !I.has(undefined) && !I.has('toString'), 'has rejects unknown ids');
let threw = false; try { I.svg('nope'); } catch (e) { threw = true; } ok(threw, 'svg throws on an unknown id');
ok(Object.keys(I.GROUPS).join() === '1,2,3,4,5,6', 'GROUPS 1..6');
for (let g = 1; g <= 6; g++) {
  const G = I.GROUPS[g];
  ok(/^#[0-9A-F]{6}$/i.test(G.color) && /^#[0-9A-F]{6}$/i.test(G.dark) && G.name && G.nameVi && I.groupColor(g) === G.color, 'group fields ' + g);
  ok(R.list.some(d => d.group === g), 'group has skills ' + g);
}
ok(I.ids().length === 25 && I.ids() !== I.ids(), 'ids() returns a fresh copy');

// 2. well-formed SVG
const count = (s, re) => (s.match(re) || []).length;
function wellFormed(s, m) {
  ok(s.startsWith('<svg ') && s.endsWith('</svg>') && count(s, /<svg[\s>]/g) === 1 && count(s, /<\/svg>/g) === 1, m + ': one root svg');
  // balanced tags with a small stack parser
  const stack = []; let good = true;
  for (const t of s.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^<>]*?)(\/?)>/g)) {
    if (t[1]) { if (stack.pop() !== t[2]) good = false; } else if (!t[4]) stack.push(t[2]);
  }
  ok(good && stack.length === 0, m + ': balanced tags');
  ok(s.replace(/<(\/?)([a-zA-Z][\w-]*)([^<>]*?)(\/?)>/g, '').replace(/[^<>]/g, '') === '', m + ': no stray angle brackets');
  ok(!/<\s*(script|style|foreignObject|image|use|a|link|iframe)\b/i.test(s), m + ': no script/style/ref elements');
  ok(!/\son[a-z]+\s*=/i.test(s), m + ': no event attributes');
  ok(!/https?:|\/\/|javascript:|href|xlink|url\(/i.test(s), m + ': no references');
  ok(/viewBox="0 0 32 32"/.test(s) && /role="img"/.test(s), m + ': viewBox and role');
  ok(!/NaN|undefined|null/.test(s), m + ': no NaN/undefined');
  for (const q of s.matchAll(/\b(?:d|points)="([^"]*)"/g)) ok(/^[MLHVCQTAZmlhvcqtaz0-9eE.,\s-]+$/.test(q[1]), m + ': path chars');
}
const seen = new Map();
for (const id of ids) {
  const s = I.svg(id); wellFormed(s, id);
  ok(/aria-hidden="true"/.test(s) && !/<title>/.test(s), id + ': hidden without title');
  const t = I.svg(id, { title: true }); wellFormed(t, id + ' title');
  ok(!/aria-hidden/.test(t) && /<title>[^<]+<\/title>/.test(t) && t.includes(I.info(id).nameVi), id + ': title shown');
  ok(!seen.has(s), id + ' differs from ' + seen.get(s)); seen.set(s, id);
  // the glyph alone (everything after the badge path) must be distinct per skill, not just the data-skill attribute
}
const glyphs = new Set(ids.map(id => I.svg(id).replace(/^<svg[^>]*>/, '').replace(/<path d="[^"]*" fill="#[0-9A-F]{6}" stroke="#[0-9A-F]{6}"[^>]*\/>/i, '').replace(/#[0-9A-F]{6}/gi, '#')));
ok(glyphs.size === 25, 'glyph drawings are distinct (' + glyphs.size + ')');

// 3. sizes and states
for (const id of ['sucdia', 'tamhuu']) {
  for (const sz of [16, 20, 32, 48, 64]) ok(new RegExp(`width="${sz}" height="${sz}"`).test(I.svg(id, { size: sz })), `${id} size ${sz}`);
  ok(/width="24" height="24"/.test(I.svg(id)) && /width="24" height="24"/.test(I.svg(id, { size: -3 })) && /width="24"/.test(I.svg(id, { size: 'x' })), 'default size 24');
}
for (const id of ids) {
  const v = Object.fromEntries(['ready', 'used', 'blocked', 'target'].map(st => [st, I.svg(id, { state: st })]));
  ok(new Set(Object.values(v)).size === 4, id + ': four states differ');
  for (const st in v) { wellFormed(v[st], id + '/' + st); ok(v[st].includes(`data-state="${st}"`), id + ' state attr ' + st); }
  ok(v.used.includes('opacity="0.38"') && !v.ready.includes('opacity'), id + ': used is dimmed');
  ok(v.blocked.includes('#6B7280') && !v.blocked.includes(I.groupColor(id)) && /M6\.5 25\.5L25\.5 6\.5/.test(v.blocked), id + ': blocked is grey and crossed');
  ok(/stroke="#D6006B"/.test(v.target) && !/D6006B/.test(v.ready), id + ': target has a ring');
  ok(I.svg(id, { state: 'bogus' }) === v.ready, id + ': unknown state = ready');
}

// 4. contrast (WCAG 2.x) of the glyph on the badge, and of badge/outline against both page backgrounds
const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
for (let g = 1; g <= 6; g++) {
  const G = I.GROUPS[g], r = ratio(G.glyph, G.color);
  ok(r >= 3, `group ${g} glyph ${G.glyph} on ${G.color}: ${r.toFixed(2)} >= 3`);
  const s = I.svg(ids.find(i => I.groupOf(i) === g));
  ok(s.includes(`fill="${G.color}"`) && s.includes(G.glyph), `group ${g}: svg uses its colours`);
  console.log(`group ${g} ${G.nameVi.padEnd(10)} ${G.color} glyph ${G.glyph} contrast ${r.toFixed(2)}  shape ${G.shape}`);
}
ok(ratio('#F3F4F6', '#6B7280') >= 3, 'blocked glyph on grey >= 3');
ok(new Set(Object.values(I.GROUPS).map(G => G.color)).size === 6, 'six distinct colours');
// the six badge colours are far apart in colour-blind simulation too (Machado deuteranopia / protanopia / tritanopia matrices, severity 1)
const SIM = {
  deut: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  prot: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  trit: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
const lin = h => [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
const lab = rgb => { const [r, g, b] = rgb.map(v => Math.min(1, Math.max(0, v)));
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const q = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; return [116 * q(Y) - 16, 500 * (q(X) - q(Y)), 200 * (q(Y) - q(Z))]; };
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
for (const [k, M] of Object.entries(SIM)) {
  let min = 1e9, pair = '';
  for (let a = 1; a <= 6; a++) for (let b = a + 1; b <= 6; b++) {
    const A = lin(I.GROUPS[a].color), B = lin(I.GROUPS[b].color);
    const d = dE(lab(M.map(row => row[0] * A[0] + row[1] * A[1] + row[2] * A[2])), lab(M.map(row => row[0] * B[0] + row[1] * B[1] + row[2] * B[2])));
    if (d < min) { min = d; pair = a + '-' + b; }
  }
  console.log(`colour-blind ${k}: closest pair ${pair}, dE ${min.toFixed(1)}`);
  const need = k === 'trit' ? 12 : 15; // tritanopia is very rare and the silhouettes differ anyway
  ok(min >= need, `${k}: group colours stay distinguishable (dE ${min.toFixed(1)} >= ${need}, pair ${pair})`);
}

// 5. badge silhouettes: one per group, all different
const shapeOf = id => (I.svg(id).match(/^<svg[^>]*>(?:<g[^>]*>)?<path d="([^"]*)"/) || [])[1];
const byGroup = {};
for (const id of ids) { const sh = shapeOf(id); ok(!!sh, id + ': badge path'); (byGroup[I.groupOf(id)] = byGroup[I.groupOf(id)] || new Set()).add(sh); }
for (let g = 1; g <= 6; g++) ok(byGroup[g].size === 1, `group ${g}: one silhouette for every member`);
ok(new Set(Object.values(byGroup).map(s => [...s][0])).size === 6, 'six different silhouettes');
ok(new Set(Object.values(I.GROUPS).map(G => G.shape)).size === 6, 'six different shape names');

console.log(bad ? `${bad} FAILED of ${checks}` : `ok: ${checks} checks`);
process.exit(bad ? 1 : 0);
