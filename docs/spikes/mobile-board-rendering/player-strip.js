// THROWAWAY SPIKE PROTOTYPE — player cards for the hex board on phone portrait (goes with mobile-proto2.js).
// Injected from outside (no edits to index.html / engine.js). The square board keeps its own 4 cards, so
// this only runs when NS > 4.
// Layout: board in the middle; players in play order starting after me, first half in a row ABOVE the board,
// second half BELOW it (me last, bottom right).
//   - my card and the card of whoever's turn it is are big: cash, net worth, rank, the 4 win goals
//     (colour groups, whole side, tourist spots, landmarks as icon + n/max) and status badges
//   - everyone else is a small chip: face, name, cash; a red "1 bước nữa" flag when one goal is 1 away
//   - a row that does not fit scrolls sideways and follows whoever's turn it is
//   - tap a card / chip → the game's player sheet
(function playerRows() {
  if (window.__playerRows) return; window.__playerRows = true;
  if (typeof NS === 'undefined' || NS <= 4) return;
  const css = document.createElement('style');
  css.textContent = `
    html.pr-on #players { display: none !important; }
    /* both rows the same height (the big card's), the top one a bit below the title bar */
    .pr-row { display: none; flex: 0 0 auto; height: 96px; box-sizing: border-box; gap: 6px; align-items: stretch; overflow-x: auto; scrollbar-width: none; padding: 6px; }
    #prTop { margin-top: 8px; }
    .pr-row::-webkit-scrollbar { display: none; }
    html.pr-on .pr-row { display: flex; }
    .pr-c { position: relative; flex: 0 0 auto; box-sizing: border-box; cursor: pointer; color: #fff; font: 700 12px 'Baloo 2', system-ui, sans-serif;
      background: linear-gradient(160deg, rgba(30,62,82,.94), rgba(8,24,34,.96)); border: 2px solid rgba(255,255,255,.14); border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,.35); }
    .pr-c::before { content: ''; position: absolute; left: -2px; top: 8px; bottom: 8px; width: 4px; border-radius: 0 3px 3px 0; background: var(--c); }
    .pr-ava { width: 24px; height: 24px; border-radius: 50%; overflow: hidden; background: rgba(255,255,255,.12); flex: 0 0 auto; }
    .pr-ava svg { width: 100%; height: 100%; display: block; }
    .pr-nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pr-rk { min-width: 17px; height: 17px; border-radius: 9px; background: #3a4a58; color: #cfd9e5; font-size: 10.5px; line-height: 17px; text-align: center; flex: 0 0 auto; }
    .pr-rk.r1 { background: #ffd23f; color: #3b2a00; } .pr-rk.r2 { background: #d9dee5; color: #2d3645; } .pr-rk.r3 { background: #d08a4a; color: #3b2210; }
    .cash { color: #4ade80; font-weight: 800; } .worth { color: #ffd23f; }
    /* small chip */
    .pr-s { width: 92px; padding: 6px 6px 6px 9px; display: flex; flex-direction: column; justify-content: center; gap: 2px; }
    .pr-s .pr-ava { width: 32px; height: 32px; } .pr-s .pr-nm { font-size: 13px; line-height: 1.15; } .pr-s .cash { font-size: 14px; line-height: 1.15; }
    .pr-s .pr-rk { position: absolute; top: 5px; right: 5px; min-width: 20px; height: 20px; line-height: 20px; font-size: 11.5px; }
    .pr-near { position: absolute; left: 50%; bottom: -5px; transform: translateX(-50%); white-space: nowrap; font-size: 9.5px; font-weight: 900; line-height: 13px; padding: 0 5px;
      border-radius: 7px; background: #e8323c; color: #fff; animation: prnear 1.2s ease-in-out 6; }
    @keyframes prnear { 50% { opacity: .55; } }
    /* big card: me / whoever's turn it is */
    .pr-b { width: 168px; padding: 5px 7px 6px 9px; display: grid; gap: 3px; }
    .pr-b .r1 { display: flex; align-items: center; gap: 5px; } .pr-b .pr-nm { flex: 1; font-size: 12.5px; }
    .pr-b .r2 { display: flex; gap: 8px; align-items: baseline; white-space: nowrap; } .pr-b .cash { font-size: 14px; } .pr-b .worth { font-size: 12px; }
    .pr-goals { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3px; }
    .pr-goals span { display: flex; align-items: center; justify-content: center; gap: 2px; font-size: 10.5px; font-weight: 800; line-height: 16px; border-radius: 6px; background: rgba(0,0,0,.3); color: #cfd9e5; }
    .pr-goals span.near { background: #b91c1c; color: #fff; } .pr-goals span.won { background: #2e9d4f; color: #fff; }
    .pr-bd { display: flex; gap: 3px; flex-wrap: wrap; } .pr-bd:empty { display: none; }
    .pr-bd span { font-size: 10px; font-weight: 800; border-radius: 999px; padding: 0 6px; background: rgba(255,210,63,.2); color: #ffd23f; white-space: nowrap; }
    .pr-bd span.loan { background: rgba(248,113,113,.22); color: #fca5a5; }
    .pr-c.turn { border-color: color-mix(in srgb, var(--c) 60%, #fff); box-shadow: 0 0 0 2px var(--c), 0 0 12px var(--c); }
    .pr-c.turn .pr-nm { color: #ffd23f; }
    .pr-c.me .pr-nm::after { content: ' · bạn'; color: rgba(255,255,255,.55); font-weight: 600; }
    .pr-c.out { opacity: .38; filter: grayscale(1); }`;
  document.head.appendChild(css);
  const wrap = document.querySelector('.board-wrap');
  const top = document.createElement('div'), bot = document.createElement('div');
  top.className = bot.className = 'pr-row'; top.id = 'prTop'; bot.id = 'prBot';
  wrap.parentNode.insertBefore(top, wrap); wrap.parentNode.insertBefore(bot, wrap.nextSibling);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const ava = s => { const a = el('div', 'pr-ava'); a.appendChild(chibiSvg(G.pl[s].char, true)); return a; };
  const worthOf = s => (typeof shownWorth === 'function' ? shownWorth(s) : netWorth(G, s));
  function big(s, rank, cls) {
    const P = G.pl[s], c = el('div', 'pr-c pr-b' + cls);
    const r1 = el('div', 'r1'); r1.append(ava(s), el('span', 'pr-nm', G.seats[s].name || '?')); if (rank) r1.append(el('span', 'pr-rk r' + rank, rank));
    const r2 = el('div', 'r2');
    if (P.out) r2.append(el('span', '', 'phá sản')); else r2.append(el('span', 'cash', fmt(P.cash)), el('span', 'worth', '🏠 ' + fmt(worthOf(s))));
    c.append(r1, r2);
    if (!P.out) {
      const gs = el('div', 'pr-goals');
      for (const g of goalsOf(G, s)) {
        const x = el('span', g.n >= g.max ? 'won' : g.max - g.n === 1 ? 'near' : '', `${g.ico}${g.n}/${g.max}`);
        x.title = g.name; gs.appendChild(x);
      }
      const bd = el('div', 'pr-bd');
      if (P.loan) bd.append(el('span', 'loan', '🏦 nợ ' + fmt(loanOwed(P.loan, G.round))));
      if (P.jail) bd.append(el('span', '', '🏝️ Côn Đảo'));
      if (P.bus) bd.append(el('span', '', '🚌 đi xe'));
      c.append(gs, bd);
    }
    return c;
  }
  function small(s, rank, cls) {
    const P = G.pl[s], c = el('div', 'pr-c pr-s' + cls);
    c.append(ava(s), el('span', 'pr-nm', G.seats[s].name || '?'), el('span', 'cash', P.out ? 'phá sản' : fmt(P.cash)));
    if (rank) c.append(el('span', 'pr-rk r' + rank, rank));
    const near = !P.out && goalsOf(G, s).find(g => g.max - g.n === 1);
    if (near) c.append(el('span', 'pr-near', `${near.ico} 1 bước nữa`));
    return c;
  }
  let lastKey = '', lastTurn = -1;
  function render() {
    const on = !!window.__mpPhone && G && G.phase !== 'lobby';
    const was = document.documentElement.classList.contains('pr-on');
    document.documentElement.classList.toggle('pr-on', on);
    if (on !== was) fit(); // the board area changed size
    if (!on) return;
    const live = SEATS.filter(s => G.seats[s] && !G.pl[s].out).sort((a, b) => worthOf(b) - worthOf(a));
    const turn = typeof shownTurn === 'function' ? shownTurn() : G.turn;
    const m = SEATS.findIndex(k => G.seats[k] && isMine(k));
    const key = JSON.stringify([turn, m, G.props.map(p => p && [p.owner, p.lv]), SEATS.map(s => G.seats[s] && [G.pl[s].cash, G.pl[s].out, G.pl[s].jail, G.pl[s].bus, G.pl[s].char, colIdx(s), G.pl[s].loan && G.pl[s].loan.amt, worthOf(s)])]);
    if (key === lastKey) return; lastKey = key;
    const seq = SEATS.map(k => (Math.max(m, 0) + 1 + k) % NS).filter(k => G.seats[k]), half = Math.ceil(seq.length / 2);
    let turnEl = null;
    for (const [row, list] of [[top, seq.slice(0, half)], [bot, seq.slice(half)]]) {
      row.innerHTML = '';
      for (const s of list) {
        const rank = G.pl[s].out ? 0 : live.indexOf(s) + 1, cls = (s === turn ? ' turn' : '') + (s === m ? ' me' : '') + (G.pl[s].out ? ' out' : '');
        const c = (s === turn || s === m ? big : small)(s, rank, cls);
        c.style.setProperty('--c', col(s).main);
        c.onclick = () => openPlayer(s);
        row.appendChild(c);
        if (s === turn) turnEl = [row, c];
      }
    }
    // keep the turn card in view; the other row goes back to its start
    if (turn !== lastTurn) for (const row of [top, bot]) {
      const t = turnEl && turnEl[0] === row ? turnEl[1] : null;
      row.scrollTo({ left: t ? Math.max(0, t.offsetLeft - row.offsetLeft - 6) : 0, behavior: 'smooth' });
    }
    lastTurn = turn;
  }
  setInterval(render, 300); render();
})();
