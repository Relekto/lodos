// Lodos - oyun kuralları. Ağdan habersiz: act() bir hamleyi uygular, G.ev içine animasyon olaylarını yazar.
const Lodos = (() => {
const REGIONS = ['Karadeniz', 'Marmara', 'Kuzey Ege', 'Güney Ege', 'Muğla', 'Akdeniz'];
const port = (n, r, c) => ({ t: 'port', n, r, c });
const light = n => ({ t: 'light', n, c: 150 });
const TILES = [
  { t: 'start', n: 'Ana Liman' }, port('Rize', 0, 60), port('Trabzon', 0, 70), { t: 'bottle', n: 'Şişe' }, port('Sinop', 0, 80),
  light('Şile Feneri'), port('Mudanya', 1, 100), port('Erdek', 1, 100), { t: 'storm', n: 'Lodos' }, port('Şarköy', 1, 120),
  port('Assos', 2, 140), port('Ayvalık', 2, 140), { t: 'fest', n: 'Şenlik' }, port('Foça', 2, 160), light('Polente Feneri'),
  port('Çeşme', 3, 180), { t: 'bottle', n: 'Şişe' }, port('Kuşadası', 3, 190), port('Didim', 3, 200), { t: 'wind', n: 'Rüzgâr' },
  port('Bodrum', 4, 240), port('Datça', 4, 220), light('Gelidonya Feneri'), port('Marmaris', 4, 240), { t: 'tax', n: 'Gümrük' },
  port('Fethiye', 5, 280), port('Kaş', 5, 300), port('Alanya', 5, 320),
];
const N = TILES.length, STORM = 8, WIND = 19, SALARY = 200, ESCAPE = 100, NEED = 3;
const BUILD = [0, 0.5, 0.7, 1.0], RENT = [0.25, 0.9, 1.9, 3.4], LRENT = [0, 50, 130, 280];
const LEVELS = ['İskele', 'Depo', 'Çarşı', 'Büyük Liman'];
const r5 = x => Math.round(x / 5) * 5;

const invested = (i, l) => { let s = TILES[i].c; for (let k = 1; k <= l; k++) s += r5(TILES[i].c * BUILD[k]); return s; };
const group = r => TILES.map((t, i) => i).filter(i => TILES[i].r === r);
const fullBy = (G, r) => { const o = group(r).map(i => G.own[i]?.o); return o[0] != null && o.every(x => x === o[0]) ? o[0] : null; };
const fullCount = (G, p) => REGIONS.filter((_, r) => fullBy(G, r) === p).length;
const saleValue = (G, i) => r5(invested(i, G.own[i].l) * 0.6);
const mine = (G, p) => TILES.map((_, i) => i).filter(i => G.own[i]?.o === p);
const worth = (G, p) => G.players[p].cash + mine(G, p).reduce((s, i) => s + invested(i, G.own[i].l), 0);
const buyout = (G, i) => invested(i, G.own[i].l) * 2;

function rent(G, i) {
  const w = G.own[i], t = TILES[i];
  if (!w) return 0;
  if (t.t === 'light') return LRENT[mine(G, w.o).filter(k => TILES[k].t === 'light').length];
  let x = r5(t.c * RENT[w.l]);
  if (fullBy(G, t.r) === w.o) x *= 2;
  if (G.fest?.i === i) x *= G.fest.m;
  return x;
}

function newGame(names, max = 30, rnd = Math.random) {
  return {
    phase: 'roll', turn: 0, round: 1, max, doubles: 0, dice: [1, 1], own: TILES.map(() => null), fest: null, festN: 1,
    pend: null, winner: null, why: '', log: [], ev: [], rnd,
    players: names.map(name => ({ name, pos: 0, cash: 1500, out: false, stuck: 0, shield: 0 })),
  };
}

const say = (G, x) => { G.log.push(x); if (G.log.length > 60) G.log.shift(); };
function cash(G, p, n) { if (!n) return; G.players[p].cash += n; G.ev.push({ t: 'cash', p, n }); }

function finish(G, w, why) { G.phase = 'over'; G.winner = w; G.why = why; G.pend = null; say(G, `${G.players[w].name} kazandı! ${why}`); }

function checkWin(G, p) {
  if (fullCount(G, p) >= NEED) { finish(G, p, `${NEED} kıyının tamamını topladı.`); return true; }
  return false;
}

function nextTurn(G) {
  if (G.phase === 'over') return;
  G.pend = null; G.doubles = 0;
  const from = G.turn;
  do {
    G.turn = (G.turn + 1) % G.players.length;
    if (G.turn === 0) G.round++;
  } while (G.players[G.turn].out && G.turn !== from);
  if (G.max && G.round > G.max) {
    const alive = G.players.map((_, i) => i).filter(i => !G.players[i].out).sort((a, b) => worth(G, b) - worth(G, a));
    return finish(G, alive[0], `Süre doldu, en zengin kaptan: ${worth(G, alive[0])} altın.`);
  }
  G.phase = 'roll';
}

function endStep(G) {
  if (G.phase === 'over') return;
  const p = G.players[G.turn];
  G.pend = null;
  if (G.doubles && !p.stuck && !p.out) { G.phase = 'roll'; say(G, `${p.name} çift attı, bir daha atıyor.`); } else nextTurn(G);
}

function bankrupt(G, p, to) {
  const P = G.players[p];
  let left = Math.max(0, P.cash);
  for (const i of mine(G, p)) { left += saleValue(G, i); G.own[i] = null; if (G.fest?.i === i) G.fest = null; }
  if (P.cash) cash(G, p, -P.cash);
  if (to != null) cash(G, to, left);
  P.out = true; P.stuck = 0;
  say(G, `${P.name} battı.`);
  G.ev.push({ t: 'sink', p });
  const alive = G.players.map((_, i) => i).filter(i => !G.players[i].out);
  if (alive.length === 1) return finish(G, alive[0], 'Denizde tek o kaldı.');
  if (p === G.turn) nextTurn(G);
}

// Borç öde. Nakit yetmezse mülk satma aşamasına geçer; next: ödeme sonrası devam.
function pay(G, p, to, amt, next) {
  const P = G.players[p];
  if (P.cash >= amt) {
    cash(G, p, -amt); if (to != null) cash(G, to, amt);
    return next === 'takeover' ? offerTakeover(G) : endStep(G);
  }
  const all = P.cash + mine(G, p).reduce((s, i) => s + saleValue(G, i), 0);
  if (all < amt) return bankrupt(G, p, to);
  G.phase = 'debt'; G.pend = { amt, to, next };
}

function offerTakeover(G) {
  const p = G.turn, i = G.players[p].pos, w = G.own[i];
  if (w && w.o !== p && w.l < 3 && G.players[p].cash >= buyout(G, i)) { G.phase = 'takeover'; G.pend = { i, cost: buyout(G, i) }; } else endStep(G);
}

function go(G, n) {
  const p = G.players[G.turn], from = p.pos;
  p.pos = (from + n + N) % N;
  G.ev.push({ t: 'go', p: G.turn, from, n });
  if (n > 0 && from + n >= N) { cash(G, G.turn, SALARY); say(G, `${p.name} Ana Liman'dan ${SALARY} altın aldı.`); }
}

function toStorm(G) {
  const p = G.players[G.turn];
  if (p.pos !== STORM) { G.ev.push({ t: 'jump', p: G.turn, to: STORM }); p.pos = STORM; }
  p.stuck = 2; G.doubles = 0;
  say(G, `${p.name} lodosa yakalandı, demir attı.`);
  endStep(G);
}

const CARDS = [
  ['Batıktan bir sandık çıktı. 200 altın senin.', G => { cash(G, G.turn, 200); endStep(G); }],
  ['Balık bereketli. 120 altın kazandın.', G => { cash(G, G.turn, 120); endStep(G); }],
  ['Yelken yırtıldı. Tamiri 100 altın.', G => pay(G, G.turn, null, 100)],
  ['Doğum günün! Her kaptan sana 60 altın verir.', G => {
    G.players.forEach((q, i) => { if (i !== G.turn && !q.out) { const x = Math.min(60, q.cash); cash(G, i, -x); cash(G, G.turn, x); } }); endStep(G);
  }],
  ['Hava bozdu. Doğruca Lodos\'a.', toStorm],
  ['Arkandan güzel esiyor. Rüzgâr\'a git, rotanı kendin seç.', G => { go(G, (WIND - G.players[G.turn].pos + N) % N); land(G); }],
  ['Akıntı seni geri attı. 3 kare geri git.', G => { go(G, -3); land(G); }],
  ['Eve dönüş vakti. Ana Liman\'a git.', G => { go(G, N - G.players[G.turn].pos); land(G); }],
  ['Kaçak bayrak buldun. Sonraki kirayı ödemezsin.', G => { G.players[G.turn].shield++; endStep(G); }],
  ['Ustalar indirimde. Bir limanın bedavaya bir kat büyür.', G => {
    const c = mine(G, G.turn).filter(i => TILES[i].t === 'port' && G.own[i].l < 3);
    if (c.length) { const i = c[Math.floor(G.rnd() * c.length)]; G.own[i].l++; G.ev.push({ t: 'build', i }); say(G, `${TILES[i].n} büyüdü: ${LEVELS[G.own[i].l]}.`); } else cash(G, G.turn, 80);
    endStep(G);
  }],
  ['Fırtına rakibi vurdu. En değerli rakip liman bir kat küçülür.', G => {
    const c = TILES.map((_, i) => i).filter(i => G.own[i] && G.own[i].o !== G.turn && G.own[i].l > 0).sort((a, b) => rent(G, b) - rent(G, a));
    if (c.length) { G.own[c[0]].l--; G.ev.push({ t: 'build', i: c[0] }); say(G, `${TILES[c[0]].n} hasar gördü.`); }
    endStep(G);
  }],
];

function land(G) {
  const p = G.turn, P = G.players[p], i = P.pos, t = TILES[i], w = G.own[i];
  G.pend = null;
  if (t.t === 'start') return endStep(G);
  if (t.t === 'storm') return toStorm(G);
  if (t.t === 'bottle') {
    const c = CARDS[Math.floor(G.rnd() * CARDS.length)];
    G.ev.push({ t: 'card', p, x: c[0] }); say(G, `${P.name} şişe buldu: ${c[0]}`);
    return c[1](G);
  }
  if (t.t === 'wind') { G.phase = 'wind'; return; }
  if (t.t === 'fest') { if (mine(G, p).some(k => TILES[k].t === 'port')) G.phase = 'fest'; else endStep(G); return; }
  if (t.t === 'tax') { const x = r5(worth(G, p) * 0.1); say(G, `${P.name} gümrükte ${x} altın ödedi.`); return pay(G, p, null, x); }
  if (!w) {
    if (P.cash < t.c) { say(G, `${P.name} ${t.n} için para yetiremedi.`); return endStep(G); }
    G.phase = 'buy'; G.pend = { i, opts: options(P.cash, i, -1) }; return;
  }
  if (w.o === p) {
    const opts = t.t === 'port' ? options(P.cash, i, w.l) : [];
    if (!opts.length) return endStep(G);
    G.phase = 'build'; G.pend = { i, opts }; return;
  }
  if (P.shield) { P.shield--; say(G, `${P.name} kaçak bayrakla ${t.n} kirasından kurtuldu.`); return offerTakeover(G); }
  const x = rent(G, i);
  say(G, `${P.name} ${t.n} için ${G.players[w.o].name} kaptana ${x} altın kira borçlu.`);
  pay(G, p, w.o, x, 'takeover');
}

// Seçilebilir katlar. Büyük Liman ancak Çarşı'ya tekrar uğrayınca kurulur.
function options(money, i, l) {
  const base = l < 0 ? 0 : invested(i, l), top = TILES[i].t === 'light' ? 0 : l === 2 ? 3 : l === 3 ? -1 : 2, out = [];
  for (let k = l + 1; k <= top; k++) { const cost = invested(i, k) - base; if (cost <= money) out.push({ l: k, cost }); }
  return out;
}

function act(G, p, m) {
  if (G.phase === 'over') return false;
  if (m.a === 'quit') {
    if (G.players[p].out) return false;
    G.ev = []; say(G, `${G.players[p].name} pes etti.`); bankrupt(G, p, null); return true;
  }
  if (p !== G.turn) return false;
  const P = G.players[p], ph = G.phase;
  if (ph === 'roll' && m.a === 'roll') {
    G.ev = [];
    const d = G.dice = [1 + Math.floor(G.rnd() * 6), 1 + Math.floor(G.rnd() * 6)], dbl = d[0] === d[1];
    G.ev.push({ t: 'dice', d, p });
    if (P.stuck) {
      G.doubles = 0;
      if (dbl) { P.stuck = 0; say(G, `${P.name} çift attı, lodostan kurtuldu.`); } else { P.stuck--; say(G, P.stuck ? `${P.name} hâlâ demirli.` : `Lodos dindi, ${P.name} sonraki tur yola çıkar.`); nextTurn(G); return true; }
    } else {
      G.doubles = dbl ? G.doubles + 1 : 0;
      if (G.doubles === 3) { say(G, `${P.name} üçüncü kez çift attı.`); toStorm(G); return true; }
    }
    go(G, d[0] + d[1]); land(G); return true;
  }
  if (ph === 'roll' && m.a === 'escape' && P.stuck && P.cash >= ESCAPE) { G.ev = []; cash(G, p, -ESCAPE); P.stuck = 0; say(G, `${P.name} römorkör tuttu, yola çıkıyor.`); return true; }
  if ((ph === 'buy' || ph === 'build') && m.a === 'buy') {
    const o = G.pend.opts.find(o => o.l === m.l); if (!o) return false;
    const i = G.pend.i;
    G.ev = []; cash(G, p, -o.cost); G.own[i] = { o: p, l: o.l }; G.ev.push({ t: 'build', i });
    say(G, ph === 'buy' ? `${P.name} ${TILES[i].n} aldı (${o.cost}).` : `${P.name} ${TILES[i].n} limanını büyüttü: ${LEVELS[o.l]}.`);
    if (!checkWin(G, p)) endStep(G);
    return true;
  }
  if (ph === 'takeover' && m.a === 'take') {
    const { i, cost } = G.pend, old = G.own[i].o;
    G.ev = []; cash(G, p, -cost); cash(G, old, cost); G.own[i].o = p; G.ev.push({ t: 'build', i });
    say(G, `${P.name} ${TILES[i].n} limanını ${G.players[old].name} kaptandan devraldı (${cost}).`);
    if (!checkWin(G, p)) endStep(G);
    return true;
  }
  if (['buy', 'build', 'takeover'].includes(ph) && m.a === 'pass') { G.ev = []; endStep(G); return true; }
  if (ph === 'wind' && m.a === 'pick') {
    if (!Number.isInteger(m.i) || m.i < 0 || m.i >= N || m.i === P.pos) return false;
    G.ev = []; say(G, `${P.name} rüzgârı aldı: ${TILES[m.i].n}.`); go(G, (m.i - P.pos + N) % N); land(G); return true;
  }
  if (ph === 'fest' && m.a === 'pick') {
    if (!Number.isInteger(m.i) || G.own[m.i]?.o !== p || TILES[m.i].t !== 'port') return false;
    G.ev = []; G.festN = Math.min(5, G.festN + 1); G.fest = { i: m.i, m: G.festN }; G.ev.push({ t: 'build', i: m.i });
    say(G, `Şenlik ${TILES[m.i].n} limanında! Kira ${G.festN} katı.`); endStep(G); return true;
  }
  if (ph === 'debt' && m.a === 'sell') {
    if (!Number.isInteger(m.i) || G.own[m.i]?.o !== p) return false;
    const d = G.pend; G.ev = []; const v = saleValue(G, m.i); G.own[m.i] = null; if (G.fest?.i === m.i) G.fest = null;
    cash(G, p, v); say(G, `${P.name} ${TILES[m.i].n} sattı (${v}).`);
    if (P.cash >= d.amt) { G.pend = null; pay(G, p, d.to, d.amt, d.next); }
    return true;
  }
  return false;
}

// İstemciye gidecek görünüm
const view = G => ({
  phase: G.phase, turn: G.turn, round: G.round, max: G.max, dice: G.dice, own: G.own, fest: G.fest, pend: G.pend, winner: G.winner, why: G.why, log: G.log.slice(-40),
  players: G.players.map((p, i) => ({ ...p, worth: worth(G, i), full: fullCount(G, i), ports: mine(G, i).length })),
  rent: TILES.map((_, i) => rent(G, i)), sale: TILES.map((_, i) => (G.own[i] ? saleValue(G, i) : 0)),
});

const INFO = {
  tiles: TILES.map((t, i) => t.c ? { ...t, rents: t.t === 'port' ? RENT.map(x => r5(t.c * x)) : LRENT.slice(1), costs: t.t === 'port' ? BUILD.map((b, k) => k ? r5(t.c * b) : t.c) : [t.c] } : t),
  regions: REGIONS, levels: LEVELS, salary: SALARY, escape: ESCAPE, need: NEED,
};

// Solo oyunda insan batınca maçı bitir
const stop = (G, why) => { const alive = G.players.map((_, i) => i).filter(i => !G.players[i].out).sort((a, b) => worth(G, b) - worth(G, a)); if (G.phase !== 'over') finish(G, alive[0], why); };

return { newGame, act, view, stop, INFO, TILES, worth, kit: { TILES, rent, worth, mine, group, fullBy, saleValue } };
})();
if (typeof module !== 'undefined') module.exports = Lodos;
