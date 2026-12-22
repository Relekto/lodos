// Bot kaptanlar. decide(G, p, level) sıradaki botun hamlesini verir; level: 'kolay' | 'orta' | 'zor'.
const Bot = (() => {
  const { TILES, rent, worth, mine, group, fullBy, saleValue } = (typeof Lodos !== 'undefined' ? Lodos : require('./oyun.js')).kit;
  const N = TILES.length, ODDS = [0, 0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1];
  const NAMES = ['Poyraz', 'Yosun', 'Martı'];
  const others = i => group(TILES[i].r).filter(k => k !== i);
  const completes = (G, p, i) => TILES[i].t === 'port' && others(i).every(k => G.own[k]?.o === p);
  const blocks = (G, p, i) => { if (TILES[i].t !== 'port') return false; const o = others(i).map(k => G.own[k]?.o); return o[0] != null && o[0] !== p && o.every(x => x === o[0]); };

  // Önündeki 2-12 karede ödeyebileceği kiraya göre kenarda tutacağı para
  function reserve(G, p) {
    let avg = 0, max = 0;
    for (let d = 2; d <= 12; d++) { const i = (G.players[p].pos + d) % N; if (G.own[i] && G.own[i].o !== p) { const r = rent(G, i); avg += r * ODDS[d] / 36; max = Math.max(max, r); } }
    return Math.min(700, Math.max(60, avg * 1.5 + max * 0.35));
  }

  function invest(G, p, level) {
    const hard = level === 'zor', easy = level === 'kolay'; // kolay bot tek kat alır, sık sık da pas geçer
    const cash = G.players[p].cash, { i, opts } = G.pend, keep = hard ? reserve(G, p) : 250;
    let o = opts.filter(o => o.cost <= cash - keep && (!easy || o === opts[0])).pop();
    if (hard && !o && (completes(G, p, i) || blocks(G, p, i)) && opts[0].cost <= cash - 40) o = opts[0];
    if (!hard && o && G.rnd() < (easy ? 0.35 : 0.25)) o = null;
    return o ? { a: 'buy', l: o.l } : { a: 'pass' };
  }

  function takeover(G, p) {
    const { i, cost } = G.pend, left = G.players[p].cash - cost, keep = reserve(G, p), owner = G.own[i].o;
    const good = completes(G, p, i) || (TILES[i].t === 'port' && fullBy(G, TILES[i].r) === owner);
    return { a: left >= (good ? keep * 0.7 : keep + 700) ? 'take' : 'pass' };
  }

  // Rüzgâr'dan gidilecek karenin değeri
  function value(G, p, i) {
    const P = G.players[p], t = TILES[i], w = G.own[i], home = i < P.pos ? 200 : 0;
    if (t.t === 'start') return 200;
    if (t.t === 'storm') return home - 180;
    if (t.t === 'bottle') return home + 25;
    if (t.t === 'tax') return home - worth(G, p) * 0.1;
    if (t.t === 'fest') return home + Math.max(0, ...mine(G, p).filter(k => TILES[k].t === 'port').map(k => rent(G, k))) * 0.5;
    if (!w) return P.cash + home < t.c ? home : home + t.c * 0.5 + (completes(G, p, i) ? 350 : 0) + (blocks(G, p, i) ? 200 : 0);
    if (w.o === p) return home + (t.t === 'port' && w.l < 3 && P.cash > t.c ? t.c * 0.8 + (fullBy(G, t.r) === p ? 120 : 0) : 0);
    return home - rent(G, i);
  }
  const best = (list, f) => list.reduce((a, b) => (f(b) > f(a) ? b : a));

  function decide(G, p, level) {
    const hard = level === 'zor', P = G.players[p], any = list => list[Math.floor(G.rnd() * list.length)];
    const ports = mine(G, p).filter(i => TILES[i].t === 'port');
    switch (G.phase) {
      case 'roll': // Boş liman çokken demirde bekleme, sonlara doğru lodos güvenli
        return { a: hard && P.stuck && P.cash > 100 + reserve(G, p) && TILES.filter((t, i) => t.c && !G.own[i]).length > 5 ? 'escape' : 'roll' };
      case 'buy': case 'build': return invest(G, p, level);
      case 'takeover': return hard ? takeover(G, p) : { a: 'pass' };
      case 'wind': { const all = TILES.map((_, i) => i).filter(i => i !== P.pos); return { a: 'pick', i: hard ? best(all, i => value(G, p, i)) : any(all.filter(i => !G.own[i] || G.own[i].o === p)) }; }
      case 'fest': return { a: 'pick', i: hard ? best(ports, i => rent(G, i) / (G.fest?.i === i ? G.fest.m : 1)) : any(ports) };
      case 'debt': { // Borcu tek satışta kapatan en ucuz mülk; yoksa en pahalısından başla. Tam kıyıları bozmamaya çalış.
        const need = G.pend.amt - P.cash, own = mine(G, p), loose = own.filter(i => TILES[i].t !== 'port' || fullBy(G, TILES[i].r) !== p);
        for (const set of [loose, own]) { const ok = set.filter(i => saleValue(G, i) >= need); if (ok.length) return { a: 'sell', i: best(ok, i => -saleValue(G, i)) }; }
        return { a: 'sell', i: best(loose.length ? loose : own, i => saleValue(G, i)) };
      }
    }
  }
  return { decide, NAMES };
})();
if (typeof module !== 'undefined') module.exports = Bot;
