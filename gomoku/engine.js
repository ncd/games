// Shared gomoku rules (browser + Node). Board is N×N, cells: 0 empty, 1 X, 2 O.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GomokuRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const N = 30, NN = N * N;
  // Winning line (array of cells) through q, or null. Five or more in a row wins unless blocked at both ends.
  function lineThrough(cells, q) {
    const p = cells[q], r = Math.floor(q / N), c = q % N;
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const line = [q];
      for (const s of [1, -1]) {
        let rr = r + dr * s, cc = c + dc * s;
        while (rr >= 0 && rr < N && cc >= 0 && cc < N && cells[rr * N + cc] === p) {
          s > 0 ? line.push(rr * N + cc) : line.unshift(rr * N + cc);
          rr += dr * s; cc += dc * s;
        }
      }
      if (line.length < 5) continue;
      const opp = (t, s) => {
        const rr = Math.floor(t / N) + dr * s, cc = t % N + dc * s;
        return rr >= 0 && rr < N && cc >= 0 && cc < N && cells[rr * N + cc] !== 0 && cells[rr * N + cc] !== p;
      };
      if (opp(line[0], -1) && opp(line[line.length - 1], 1)) continue;
      return line;
    }
    return null;
  }
  const validMoves = a => Array.isArray(a) && a.length <= NN && new Set(a).size === a.length && a.every(q => Number.isInteger(q) && q >= 0 && q < NN);
  return { N, NN, lineThrough, validMoves };
});
