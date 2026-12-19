// Accounts, friends and the leaderboard over plain HTTP + JSON. Run by server.js.
// shortcut: one JSON file, saved on every change, and the client reports its own wins/kills/level; move to Postgres and server-side results before real players.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { useStore, memoryStore, signSession, readSession } from './accounts.js';
import { CHAR_DEFS } from '../src/shared/characters.js';

const NAME = /^[\p{L}\p{N}_-]{3,16}$/u, ONLINE_MS = 60_000;
const STATS = ['kills', 'heads', 'wins', 'matches', 'hunts'];   // lifetime counts behind the prizes
const KILL_GAP_MS = 3000;     // nobody is back on their feet in under 4 s, so faster "kills" are made up
const key = (n) => String(n).toLowerCase();
// what @colyseus/auth calls its failures -> status and what the player reads
const ERRORS = {
  email_already_in_use: [409, 'الإيميل ده متسجل قبل كده'], name_taken: [409, 'الاسم ده مأخود'],
  invalid_credentials: [401, 'الإيميل أو كلمة السر غلط'], email_malformed: [400, 'اكتب إيميل صحيح'],
};

export function makeApi(file, { ttlMs = 30 * 24 * 3600_000, brain, store = memoryStore() } = {}) {
  const accounts = useStore(store);
  let db = { users: {}, requests: [], revoked: {} };     // game data only: e-mails and passwords are in the store
  try { db = { ...db, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first run */ }
  db.users = Object.assign(Object.create(null), db.users);   // a player called "constructor" is just a player
  const save = () => fs.writeFileSync(file, JSON.stringify(db));
  const view = (u) => ({ name: u.name, level: u.level, wins: u.wins, kills: u.kills ?? 0 });
  const tries = new Map();                                   // failed logins per name in the last minute
  const signups = new Map();                                 // accounts made per address in the last hour

  // the game record of an account, made the first time it is seen
  const player = (name) => db.users[key(name)] ??= { name, level: 1, wins: 0, kills: 0, friends: [], seen: 0 };
  const enter = async (name) => {
    const u = player(name), now = Date.now();
    for (const [id, exp] of Object.entries(db.revoked)) if (exp * 1000 < now) delete db.revoked[id];
    save(); return { token: await signSession(u.name, ttlMs), user: view(u) };
  };
  const session = async (token) => { const s = await readSession(token); return s?.name && !db.revoked[s.jti] ? s : null; };
  const fail = (code, msg) => Object.assign(new Error(msg), { code });

  const routes = {
    'POST /register': async (b, me, req) => {
      const ip = req.socket.remoteAddress, now = Date.now(), recent = (signups.get(ip) ?? []).filter((t) => now - t < 3600_000);
      if (recent.length >= 5) throw fail(429, 'حسابات كتير من نفس الجهاز، جرّب بعد شوية');
      if (!NAME.test(b.name ?? '')) throw fail(400, 'اسم المستخدم من 3 لـ16 حرف أو رقم');
      if (typeof b.pass !== 'string' || b.pass.length < 6 || b.pass.length > 72) throw fail(400, 'كلمة السر لازم تكون 6 حروف على الأقل');
      if (typeof b.email !== 'string' || b.email.length > 254) throw fail(400, ERRORS.email_malformed[1]);
      await accounts.register(b.email, b.pass, b.name).catch(refused);
      signups.set(ip, [...recent, now]);
      return enter(b.name);
    },
    'POST /login': async (b) => {
      const k = key(b.email ?? ''), now = Date.now(), recent = (tries.get(k) ?? []).filter((t) => now - t < 60_000);
      if (recent.length >= 10) throw fail(429, 'محاولات كتير، جرّب بعد دقيقة');
      if (typeof b.email !== 'string' || typeof b.pass !== 'string' || b.pass.length > 72) throw fail(401, ERRORS.invalid_credentials[1]);
      const { user } = await accounts.login(b.email, b.pass).catch((e) => { tries.set(k, [...recent, now]); return refused(e); });
      return enter(user.name);
    },
    'GET /me': (b, me) => view(me),
    'POST /bot-brain': (b) => { if (!brain) throw fail(503, 'bot brain off'); return brain(b.summary); },   // signed-in only: it costs money
    'GET /progress': (b, me) => ({ progress: me.progress ?? null }),
    'POST /progress': (b, me) => {                          // coins, xp, owned items: last write wins, shape checked
      const p = b.progress, int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
      const list = (v) => Array.isArray(v) && v.length <= 50 && v.every((i) => int(i, 0, 99));
      const ids = (v, max) => v === undefined || (Array.isArray(v) && v.length <= max && v.every((i) => typeof i === 'string' && i.length > 0 && i.length <= 32));
      const mapOk = (v) => v === undefined || (v !== null && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).length <= 30 && Object.entries(v).every(([k, n]) => k.length > 0 && k.length <= 32 && int(n, 0, 1000)));
      const ok = p && int(p.level, 1, 999) && int(p.xp, 0, 99) && int(p.coins, 0, 10_000_000) && Number.isFinite(p.updated)
        && p.loadout && ['char', 'outfit', 'weapon'].every((k) => int(p.loadout[k], 0, 99))
        && p.owned && ['char', 'outfit', 'weapon'].every((k) => list(p.owned[k]))
        && Array.isArray(p.missions) && p.missions.length === 3 && p.missions.every((v) => int(v, 0, 1000))
        && mapOk(p.missionProgress)
        && ids(p.missionsClaimed, 10) && ids(p.awardsClaimed, 50)
        && (p.welcomed === undefined || typeof p.welcomed === 'boolean')
        && int(p.claimed ?? 1, 1, 999) && int(p.streak ?? 0, 0, 100_000) && STATS.every((k) => int(p.stats?.[k] ?? 0, 0, 10_000_000));
      if (!ok) throw fail(400, 'تقدّم غلط');
      if (me.progress && me.progress.updated > p.updated) return { progress: me.progress };   // a newer save already won
      const mp = p.missionProgress ? Object.fromEntries(Object.entries(p.missionProgress)) : {};
      const owned = { ...p.owned, char: me.progress?.owned.char ?? [0] };   // characters are only added by POST /char
      const loadout = { ...p.loadout, char: owned.char.includes(p.loadout.char) ? p.loadout.char : me.progress?.loadout.char ?? 0 };
      me.progress = { level: p.level, xp: p.xp, coins: p.coins, updated: p.updated, day: typeof p.day === 'string' ? p.day.slice(0, 10) : '', loadout, owned, missions: p.missions,
        missionProgress: mp, missionsClaimed: p.missionsClaimed ?? [], awardsClaimed: p.awardsClaimed ?? [], welcomed: Boolean(p.welcomed),
        claimed: p.claimed ?? 1, streak: p.streak ?? 0, daily: typeof p.daily === 'string' ? p.daily.slice(0, 10) : '', stats: Object.fromEntries(STATS.map((k) => [k, p.stats?.[k] ?? 0])) };
      me.level = p.level; save();
      return { progress: me.progress };
    },
    'POST /char': (b, me) => {                              // the only way a character is bought or put on
      const p = me.progress;
      if (!Number.isInteger(b.i) || !CHAR_DEFS[b.i]) throw fail(400, 'شخصية غلط');
      if (!p) throw fail(409, 'احفظ تقدّمك الأول');
      if (!p.owned.char.includes(b.i)) {
        if (p.coins < CHAR_DEFS[b.i].price) throw fail(402, 'عملات مش كفاية');
        p.coins -= CHAR_DEFS[b.i].price; p.owned.char.push(b.i);
      }
      if (b.equip !== false) p.loadout.char = b.i;
      p.updated++;    // beats the copy the device already has; its next save is newer again
      save();
      return { progress: p };
    },
    'POST /logout':async (b, me, req) => { const s = await readSession(bearer(req)); db.revoked[s.jti] = s.exp; save(); return { ok: true }; },
    'POST /sync': (b, me) => {                              // heartbeat: level, plus +1 win when a match was won, +1 kill per takedown
      if (Number.isInteger(b.level) && b.level >= 1 && b.level <= 999) me.level = b.level;
      if (b.won === true) me.wins++;
      if (b.kill === true && Date.now() - (me.killAt ?? 0) >= KILL_GAP_MS) { me.kills = (me.kills ?? 0) + 1; me.killAt = Date.now(); }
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
    'POST /unfriend': (b, me) => {
      const k = key(me.name), f = key(b.name ?? '');
      if (!me.friends.includes(f)) throw fail(404, 'مش في أصحابك');
      for (const [a, c] of [[k, f], [f, k]]) if (db.users[a]) db.users[a].friends = db.users[a].friends.filter((x) => x !== c);
      save(); return { ok: true };
    },
    'GET /top': (b, me) => {
      const all = Object.values(db.users).sort((x, y) => (y.kills ?? 0) - (x.kills ?? 0) || y.wins - x.wins || y.level - x.level || x.name.localeCompare(y.name));
      return { top: all.slice(0, 10).map(view), me: { rank: all.indexOf(me) + 1, ...view(me) } };
    },
  };
  function refused(e) {
    const said = String(e.body?.error ?? e.body?.message);       // body checks arrive as "[body.email] email_malformed"
    const known = ERRORS[Object.keys(ERRORS).find((k) => said.includes(k))];
    if (!known) console.error('accounts:', e.body ?? e.message);
    const [code, msg] = known ?? [503, 'تعذر الوصول لقاعدة البيانات'];
    throw fail(code, msg);
  }
  function drop(match) { const n = db.requests.length; db.requests = db.requests.filter((r) => !match(r)); if (db.requests.length === n) throw fail(404, 'الطلب مش موجود'); save(); return { ok: true }; }
  const PUBLIC = new Set(['POST /register', 'POST /login']);
  const bearer = (req) => (req.headers.authorization ?? '').replace(/^Bearer /, '');

  const server = http.createServer((req, res) => {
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
          const s = await session(bearer(req));
          me = s && player(s.name);
          if (!me) throw fail(401, 'سجّل دخول تاني');
        }
        send(200, await h(body, me, req));
      } catch (e) { send(e.code ?? 500, { error: e.code ? e.message : 'خطأ في السيرفر' }); }
    });
  });
  return Object.assign(server, { session });             // the duel room asks the same question
}
