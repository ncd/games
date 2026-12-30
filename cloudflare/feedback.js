// Feedback of the three Cờ Tỷ Phú games: the one place that decides what a stored entry looks like (used by the Worker, tested by tests/feedback.js).
export const GAMES = { tycoon: 'Cờ Tỷ Phú', 'tycoon-hex': 'Cờ Tỷ Phú Lục Giác', tycoon2: 'Cờ Tỷ Phú 2' };
export const KINDS = { char: 'Nhân vật', gameplay: 'Gameplay', skill: 'Kỹ năng', other: 'Khác' };
export const MAX_TEXT = 1000, MAX_TARGET = 60;
const clean = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

// -> { ok: true, entry } or { ok: false, error }; the target only counts for a character or a skill, anything else a client sends is dropped
export function validate(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'bad' };
  const game = String(body.game), kind = String(body.kind);
  if (!Object.hasOwn(GAMES, game)) return { ok: false, error: 'game' };
  if (!Object.hasOwn(KINDS, kind)) return { ok: false, error: 'kind' };
  const target = kind === 'char' || kind === 'skill' ? clean(body.target, MAX_TARGET) : '';
  if ((kind === 'char' || kind === 'skill') && !target) return { ok: false, error: 'target' };
  const problem = clean(body.problem, MAX_TEXT), idea = clean(body.idea, MAX_TEXT);
  if (!problem && !idea) return { ok: false, error: 'empty' };
  return { ok: true, entry: { game, kind, target, problem, idea } };
}
