// Q1: banker win rate of one run dir against its fair share (mean of 1/players over the games with a banker seat), Wilson 99% interval.
//   node docs/design/b2/q1-fair.js <run dir> [<run dir> ...]
const fs = require('fs'), path = require('path');
const { wilson, isFinished, hasWinner } = require('../../../balance/metrics.js');
const Z = 2.576;
for (const d of process.argv.slice(2)) {
  const recs = fs.readFileSync(path.join(d, 'games.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).filter(r => isFinished(r) && hasWinner(r));
  let n = 0, w = 0, fair = 0;
  for (const r of recs) { const s = r.chars.indexOf('banker'); if (s < 0) continue; n++; fair += 1 / r.players; if (r.winner === s) w++; }
  const ci = wilson(w, n, Z), f = fair / n, p = w / n;
  const verdict = ci[1] < f ? 'BELOW fair (significant)' : ci[0] > f ? 'ABOVE fair (significant)' : 'inside the interval of fair';
  console.log(`${path.basename(d)}: banker games ${n}, wins ${w}, rate ${(100 * p).toFixed(1)}% [${(100 * ci[0]).toFixed(1)}, ${(100 * ci[1]).toFixed(1)}] 99%, fair ${(100 * f).toFixed(1)}%, excess ${(100 * (p - f)).toFixed(1)} pp -> ${verdict}`);
}
