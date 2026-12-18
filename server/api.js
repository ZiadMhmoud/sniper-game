// Accounts, friends and the leaderboard over plain HTTP + JSON. Run by server.js.
// shortcut: one JSON file, saved on every change, and the client reports its own wins/level; move to Postgres and server-side results before real players.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';

const NAME = /^[\p{L}\p{N}_-]{3,16}$/u, ONLINE_MS = 60_000;
const key = (n) => String(n).toLowerCase();

export function makeApi(file, { ttlMs = 30 * 24 * 3600_000, brain } = {}) {
  let db = { users: {}, requests: [], tokens: {} };
  try { db = { ...db, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first run */ }
  const save = () => fs.writeFileSync(file, JSON.stringify(db));
  const hash = (pass, salt) => crypto.scryptSync(pass, salt, 32).toString('hex');
  const view = (u) => ({ name: u.name, level: u.level, wins: u.wins });
  const tries = new Map();                                   // failed logins per name in the last minute
  const signups = new Map();                                 // accounts made per address in the last hour

  const login = (u) => {
    const now = Date.now(), t = crypto.randomBytes(24).toString('hex');
    for (const [k, v] of Object.entries(db.tokens)) if (typeof v === 'string' || v.exp < now) delete db.tokens[k];   // drop expired (and pre-expiry format) tokens
    db.tokens[t] = { key: key(u.name), exp: now + ttlMs };
    save(); return { token: t, user: view(u) };
  };
  const fail = (code, msg) => Object.assign(new Error(msg), { code });

  const routes = {
    'POST /register': (b, me, req) => {
      const ip = req.socket.remoteAddress, now = Date.now(), recent = (signups.get(ip) ?? []).filter((t) => now - t < 3600_000);
      if (recent.length >= 5) throw fail(429, 'حسابات كتير من نفس الجهاز، جرّب بعد شوية');
      if (!NAME.test(b.name ?? '')) throw fail(400, 'اسم المستخدم من 3 لـ16 حرف أو رقم');
      if (typeof b.pass !== 'string' || b.pass.length < 6 || b.pass.length > 72) throw fail(400, 'كلمة السر لازم تكون 6 حروف على الأقل');
      if (db.users[key(b.name)]) throw fail(409, 'الاسم ده مأخود');
      const salt = crypto.randomBytes(16).toString('hex');
      const u = db.users[key(b.name)] = { name: b.name, salt, hash: hash(b.pass, salt), level: 1, wins: 0, friends: [], seen: 0 };
      signups.set(ip, [...recent, now]);
      return login(u);
    },
    'POST /login': (b) => {
      const k = key(b.name ?? ''), now = Date.now(), recent = (tries.get(k) ?? []).filter((t) => now - t < 60_000);
      if (recent.length >= 10) throw fail(429, 'محاولات كتير، جرّب بعد دقيقة');
      const u = db.users[k];
      const ok = u && typeof b.pass === 'string' && crypto.timingSafeEqual(Buffer.from(hash(b.pass, u.salt)), Buffer.from(u.hash));
      if (!ok) { tries.set(k, [...recent, now]); throw fail(401, 'الاسم أو كلمة السر غلط'); }
      return login(u);
    },
    'GET /me': (b, me) => view(me),
    'POST /bot-brain': (b) => { if (!brain) throw fail(503, 'bot brain off'); return brain(b.summary); },   // signed-in only: it costs money
    'GET /progress': (b, me) => ({ progress: me.progress ?? null }),
    'POST /progress': (b, me) => {                          // coins, xp, owned items: last write wins, shape checked
      const p = b.progress, int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
      const list = (v) => Array.isArray(v) && v.length <= 50 && v.every((i) => int(i, 0, 99));
      const ok = p && int(p.level, 1, 999) && int(p.xp, 0, 99) && int(p.coins, 0, 10_000_000) && Number.isFinite(p.updated)
        && p.loadout && ['char', 'outfit', 'weapon'].every((k) => int(p.loadout[k], 0, 99))
        && p.owned && ['char', 'outfit', 'weapon'].every((k) => list(p.owned[k]))
        && Array.isArray(p.missions) && p.missions.length === 3 && p.missions.every((v) => int(v, 0, 1000));
      if (!ok) throw fail(400, 'تقدّم غلط');
      if (me.progress && me.progress.updated > p.updated) return { progress: me.progress };   // a newer save already won
      me.progress = { level: p.level, xp: p.xp, coins: p.coins, updated: p.updated, day: typeof p.day === 'string' ? p.day.slice(0, 10) : '', loadout: p.loadout, owned: p.owned, missions: p.missions };
      me.level = p.level; save();
      return { progress: me.progress };
    },
    'POST /logout': (b, me, req) => { delete db.tokens[bearer(req)]; save(); return { ok: true }; },
    'POST /sync': (b, me) => {                              // heartbeat: level, plus +1 win when a match was won
      if (Number.isInteger(b.level) && b.level >= 1 && b.level <= 999) me.level = b.level;
      if (b.won === true) me.wins++;
      me.seen = Date.now(); save();
      return view(me);
    },
    'GET /friends': (b, me) => me.friends.map((k) => db.users[k]).filter(Boolean)
      .map((u) => ({ name: u.name, level: u.level, online: Date.now() - u.seen < ONLINE_MS })),
    'GET /requests': (b, me) => {
      const k = key(me.name), name = (x) => db.users[x]?.name ?? x;
      return {
        incoming: db.requests.filter((r) => r.to === k).map((r) => ({ name: name(r.from), level: db.users[r.from]?.level ?? 1 })),
        outgoing: db.requests.filter((r) => r.from === k).map((r) => ({ name: name(r.to) })),
      };
    },
    'POST /request': (b, me) => {
      const k = key(me.name), t = key(b.name ?? ''), other = db.users[t];
      if (!other) throw fail(404, 'مفيش لاعب بالاسم ده');
      if (t === k) throw fail(400, 'مينفعش تضيف نفسك');
      if (me.friends.includes(t)) throw fail(409, 'هو صاحبك فعلاً');
      if (db.requests.some((r) => r.from === k && r.to === t)) throw fail(409, 'الطلب مبعوت قبل كده');
      if (db.requests.some((r) => r.from === t && r.to === k)) return routes['POST /accept']({ name: other.name }, me);   // both asked: just be friends
      db.requests.push({ from: k, to: t }); save();
      return { ok: true };
    },
    'POST /accept': (b, me) => {
      const k = key(me.name), f = key(b.name ?? ''), i = db.requests.findIndex((r) => r.from === f && r.to === k);
      if (i < 0) throw fail(404, 'مفيش طلب من اللاعب ده');
      db.requests.splice(i, 1);
      for (const [a, c] of [[k, f], [f, k]]) if (!db.users[a].friends.includes(c)) db.users[a].friends.push(c);
      save(); return { ok: true };
    },
    'POST /decline': (b, me) => drop((r) => r.from === key(b.name ?? '') && r.to === key(me.name)),
    'POST /cancel': (b, me) => drop((r) => r.to === key(b.name ?? '') && r.from === key(me.name)),
    'GET /top': (b, me) => {
      const all = Object.values(db.users).sort((x, y) => y.wins - x.wins || y.level - x.level || x.name.localeCompare(y.name));
      return { top: all.slice(0, 10).map(view), me: { rank: all.indexOf(me) + 1, ...view(me) } };
    },
  };
  function drop(match) { const n = db.requests.length; db.requests = db.requests.filter((r) => !match(r)); if (db.requests.length === n) throw fail(404, 'الطلب مش موجود'); save(); return { ok: true }; }
  const PUBLIC = new Set(['POST /register', 'POST /login']);
  const bearer = (req) => (req.headers.authorization ?? '').replace(/^Bearer /, '');

  return http.createServer((req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' }); res.end(JSON.stringify(body)); };
    if (req.method === 'OPTIONS') return send(204, {});
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 4096) req.destroy(); });
    req.on('end', async () => {
      try {
        const route = `${req.method} ${req.url.split('?')[0]}`, h = routes[route];
        if (!h) throw fail(404, 'مش موجود');
        let body = {};
        if (raw) try { body = JSON.parse(raw); } catch { throw fail(400, 'طلب غلط'); }
        let me = null;
        if (!PUBLIC.has(route)) {
          const t = db.tokens[bearer(req)];
          me = t && t.exp > Date.now() ? db.users[t.key] : null;
          if (!me) throw fail(401, 'سجّل دخول تاني');
        }
        send(200, await h(body, me, req));
      } catch (e) { send(e.code ?? 500, { error: e.code ? e.message : 'خطأ في السيرفر' }); }
    });
  });
}
