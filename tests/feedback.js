// Feedback validation (cloudflare/feedback.js): node tests/feedback.js
import('../cloudflare/feedback.js').then(({ validate, MAX_TEXT, MAX_TARGET }) => {
  let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
  const v = b => validate(b);
  ok(v({ game: 'tycoon-hex', kind: 'skill', target: 'Thu Phí', problem: 'x' }).ok, 'skill with a target is accepted');
  ok(v({ game: 'tycoon', kind: 'gameplay', target: 'ignored', idea: 'y' }).entry.target === '', 'target is dropped for gameplay');
  ok(v({ game: 'tycoon2', kind: 'other', idea: 'y' }).ok, 'other needs no target');
  ok(v({ game: 'tycoon2', kind: 'char', problem: 'x' }).error === 'target', 'character without a target is refused');
  ok(v({ game: 'poker', kind: 'other', idea: 'y' }).error === 'game', 'unknown game refused');
  ok(v({ game: 'tycoon', kind: 'nope', idea: 'y' }).error === 'kind', 'unknown kind refused');
  ok(v({ game: 'tycoon', kind: 'other', problem: '  ', idea: '' }).error === 'empty', 'empty text refused');
  ok(v({ game: 'tycoon', kind: 'other', idea: 'a'.repeat(5000) }).entry.idea.length === MAX_TEXT, 'text is cut at ' + MAX_TEXT);
  ok(v({ game: 'tycoon', kind: 'char', target: 'b'.repeat(200), idea: 'y' }).entry.target.length === MAX_TARGET, 'target is cut at ' + MAX_TARGET);
  ok(v(null).error === 'bad' && v('x').error === 'bad' && v({ game: {}, kind: [] }).ok === false, 'garbage refused');
  ok(!/[\u0000-\u0008]/.test(v({ game: 'tycoon', kind: 'other', idea: 'a\u0000b' }).entry.idea), 'control characters removed');
  console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
});
