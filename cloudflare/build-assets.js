// Copies the static site (what server.js serves) into cloudflare/public, leaving out the repo's tooling, tests, docs and the Balance Lab.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(__dirname, 'public');
const SKIP_TOP = new Set(['.git', '.github', '.claude', '.playwright-mcp', 'node_modules', 'balance', 'tests', 'docs', 'scripts', 'engines', 'cloudflare', 'backup']);
const SKIP_FILE = /^(screenshot-.*\.png|server\.js|hub\.js|package(-lock)?\.json|railway\.(toml|json)|.*\.md|\.gitignore|\.DS_Store)$/;
const SKIP_DIR = new Set(['node_modules', 'test', 'tests', '.git']);
let n = 0;
function copy(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) { fs.mkdirSync(dst, { recursive: true }); for (const e of fs.readdirSync(src)) if (!SKIP_DIR.has(e)) copy(path.join(src, e), path.join(dst, e)); }
  else { fs.copyFileSync(src, dst); n++; }
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const e of fs.readdirSync(ROOT)) {
  if (SKIP_TOP.has(e) || SKIP_FILE.test(e)) continue;
  copy(path.join(ROOT, e), path.join(OUT, e));
}
console.log(`cloudflare/public: ${n} files`);
