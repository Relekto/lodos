// Oda ve bağlantı. Oyun, odayı kuranın sekmesinde çalışır; diğerleri ona WebRTC ile doğrudan bağlanır.
const Oda = (() => {
  const ID = code => 'lodos-liman-' + code, KEY = 'lodosHost', SOLO = '*solo', DEAD = 40000;
  const clean = (x, n) => String(x ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => 'ABCDEFGHJKMNPRSTUVYZ'[b % 20]).join('');
  const saved = code => { try { const d = JSON.parse(sessionStorage[KEY] || 'null'); return d?.code === code ? d : null; } catch { return null; } };

  // solo: { bots, level, max } verilirse internete hiç çıkmadan botlarla oynanır
  function host(code, who, recv, status, solo) {
    const R = (code && saved(code)) || { code: solo ? SOLO : newCode(), seats: [], G: null, solo };
    if (R.G) R.G.rnd = Math.random;
    const clients = new Set();
    const self = { send: o => { const m = JSON.parse(JSON.stringify(o)); queueMicrotask(() => recv(m)); } };

    function cast(extra) {
      try { sessionStorage[KEY] = JSON.stringify(R); } catch {}
      const seats = R.seats.map(s => ({ name: s.name, bot: s.bot, on: s.bot || [...clients].some(c => c.token === s.token) })), s = R.G && Lodos.view(R.G);
      for (const c of clients) c.send({ room: R.code, solo: !!R.solo, seats, me: R.seats.findIndex(x => x.token === c.token), s, ...extra });
    }
    function leave(c) {
      if (!clients.delete(c)) return;
      if (!R.G && ![...clients].some(x => x.token === c.token)) R.seats = R.seats.filter(s => s.token !== c.token);
      cast();
    }
    function onMsg(c, m) {
      if (m.a === 'join') {
        const token = clean(m.token, 60), name = clean(m.name, 14) || 'Kaptan';
        if (token.length < 8) return;
        if (clients.size > 12) return c.send({ err: 'Oda dolu.' });
        c.token = token; clients.add(c);
        if (!R.G && !R.seats.some(s => s.token === token) && R.seats.length < 4) {
          const same = R.seats.filter(s => s.name.replace(/ \d$/, '') === name).length;
          R.seats.push({ token, name: same ? `${name} ${same + 1}` : name });
        }
        return cast();
      }
      const me = clients.has(c) ? R.seats.findIndex(s => s.token === c.token) : -1;
      if (me < 0) return;
      if (m.a === 'start') {
        if (me !== 0 || (R.G && R.G.phase !== 'over') || R.seats.length < 2) return;
        R.G = Lodos.newGame(R.seats.map(s => s.name), [15, 30, 0].includes(m.max) ? m.max : R.G ? R.G.max : 30);
        R.G.turn = Math.floor(Math.random() * R.seats.length); R.G.log.push(`Oyun başladı. İlk sıra: ${R.seats[R.G.turn].name}.`);
        return cast({ fresh: true });
      }
      if (m.a === 'chat') { const x = clean(m.x, 120); if (x) for (const k of clients) k.send({ chat: { name: R.seats[me].name, x } }); return; }
      if (R.G) play(me, m);
    }
    function play(p, m) {
      if (!Lodos.act(R.G, p, m)) return false;
      if (R.solo && R.G.players[0].out) Lodos.stop(R.G, 'Senin tekne battı.');
      cast({ ev: R.G.ev });
      return true;
    }
    // Ekrandaki animasyon bitince çağrılır; sıra bottaysa oynatır.
    let think;
    function idle() {
      clearTimeout(think);
      const G = R.G;
      if (!G || G.phase === 'over' || !R.seats[G.turn].bot) return;
      think = setTimeout(() => play(G.turn, Bot.decide(G, G.turn, R.solo.level)) || play(G.turn, { a: 'pass' }), 450);
    }
    if (R.solo) {
      if (!R.seats.length) R.seats = [{ token: clean(who.token, 60), name: clean(who.name, 14) || 'Kaptan' }, ...Bot.NAMES.slice(0, R.solo.bots).map(name => ({ token: 'bot-' + name, name, bot: true }))];
      onMsg(self, { a: 'join', ...who });
      if (!R.G) onMsg(self, { a: 'start', max: R.solo.max });
      return { send: m => onMsg(self, m), idle };
    }

    let peer;
    function open() {
      let ok = false;
      status('Oda açılıyor…');
      const p = peer = new Peer(ID(R.code));
      p.on('open', () => { ok = true; status(''); });
      p.on('connection', conn => {
        const c = { seen: Date.now(), send: o => { if (conn.open) conn.send(o); }, close: () => conn.close() };
        conn.on('data', m => { c.seen = Date.now(); if (m && typeof m === 'object' && m.a !== 'ping') onMsg(c, m); });
        conn.on('close', () => leave(c));
        conn.on('error', () => {});
      });
      // Tanıştırma sunucusu kopsa da kurulmuş bağlantılar yaşar; sadece yeniden kaydol.
      p.on('disconnected', () => { if (ok) setTimeout(() => { if (!p.destroyed && p.disconnected) p.reconnect(); }, 2000); });
      p.on('error', e => { if (!ok && p === peer) { peer = null; p.destroy(); setTimeout(open, e.type === 'unavailable-id' ? 3000 : 2000); } });
    }
    open();
    setInterval(() => { for (const c of clients) if (c !== self) { if (Date.now() - c.seen > DEAD) { leave(c); c.close(); } else c.send({ a: 'ping' }); } }, 5000);
    addEventListener('pagehide', () => peer?.destroy());
    onMsg(self, { a: 'join', ...who });
    return { send: m => onMsg(self, m) };
  }

  function guest(code, who, recv, status) {
    let peer, conn, seen = 0, ever = false, stop = false, timer, fails = 0;
    function retry(why) {
      if (stop || timer) return;
      const old = peer; peer = conn = null; old?.destroy();
      if (!ever && (why === 'peer-unavailable' || ++fails > 2)) {
        stop = true; status('');
        return recv({ err: why === 'peer-unavailable' ? 'Oda şu an açık değil. Odayı kuranın sekmesi açık olmalı.' : 'Arkadaşına bağlanılamadı. Biriniz mobil internetten ya da başka bir ağdan deneyin.' });
      }
      status(ever ? 'Bağlantı koptu, yeniden bağlanıyor…' : 'Odaya bağlanılıyor…');
      timer = setTimeout(() => { timer = 0; open(); }, 1500);
    }
    function open() {
      if (!ever) status('Odaya bağlanılıyor…');
      const p = peer = new Peer();
      p.on('error', e => { if (p === peer && !conn?.open) retry(e.type); });
      p.on('open', () => {
        if (p !== peer || conn) return;
        const k = conn = p.connect(ID(code), { reliable: true, serialization: 'json' });
        k.on('open', () => { ever = true; seen = Date.now(); status(''); k.send({ a: 'join', ...who }); });
        k.on('data', m => { seen = Date.now(); if (m && m.a !== 'ping') recv(m); });
        k.on('close', () => { if (k === conn) retry('close'); });
        k.on('error', () => { if (k === conn && !k.open) retry('error'); });
      });
      setTimeout(() => { if (p === peer && !conn?.open) retry('timeout'); }, 12000);
    }
    open();
    setInterval(() => { if (conn?.open) { if (Date.now() - seen > DEAD) retry('dead'); else conn.send({ a: 'ping' }); } }, 5000);
    addEventListener('pagehide', () => { stop = true; peer?.destroy(); });
    return { send: m => { if (conn?.open) conn.send(m); } };
  }
  const forget = () => { try { sessionStorage.removeItem(KEY); } catch {} };
  return { host, guest, saved, forget, SOLO };
})();
