// Legends of Eternity online server.
//   HTTP  /api/*      accounts, profiles, leaderboard (JSON, CORS-enabled, bearer tokens)
//   WS    /ws         matchmaking, draft and lockstep matches
//   HTTP  /*          serves the built web client (web/dist) so one deploy = whole game
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Store } from './db.js';
import { Auth, HttpError } from './auth.js';
import { eloDeltas, rankOf, BOT_MMR } from './ranked.js';
import { Match } from './match.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(here, '..', 'data', f), 'utf8'));

export function createServer(o = {}) {
  const opts = {
    port: Number(o.port ?? process.env.PORT ?? 8080),
    dbFile: o.dbFile !== undefined ? o.dbFile : (process.env.LOE_DB || path.join(here, 'data', 'db.json')),
    staticDir: o.staticDir ?? process.env.LOE_STATIC ?? path.join(here, '..', 'web', 'dist'),
    fillCasual: Number(o.fillCasual ?? process.env.LOE_FILL_CASUAL ?? 15), // seconds before bots fill a casual lobby
    fillRanked: Number(o.fillRanked ?? process.env.LOE_FILL_RANKED ?? 45),
    draftSecs: Number(o.draftSecs ?? process.env.LOE_DRAFT_SECS ?? 30),
    loadSecs: Number(o.loadSecs ?? process.env.LOE_LOAD_SECS ?? 25),
    surrenderAfter: Number(o.surrenderAfter ?? process.env.LOE_SURRENDER_AFTER ?? 300),
    speed: Number(o.speed ?? 1), // simulation speed multiplier — tests only
    log: o.log ?? true,
  };
  const log = (...a) => opts.log && console.log(new Date().toISOString(), ...a);
  const store = new Store(opts.dbFile);
  const auth = new Auth(store);
  const data = { heroesData: readJson('heroes.json'), itemsData: readJson('items.json'), balance: readJson('balance.json') };
  const queues = { ranked: [], casual: [] };
  const matches = new Set();
  const activeMatch = new Map(); // user key -> Match
  const online = new Map(); // user key -> Conn
  const hits = new Map(); // ip -> [timestamps] for auth rate limiting

  const server = {
    data, auth, store, activeMatch, opts,
    removeMatch(m) { matches.delete(m); },
    recordResult(m, reason) {
      if (!m.sim || m.sim.winner < 0) return [];
      const g = m.sim;
      const ranked = m.mode === 'ranked';
      const ps = m.slots.map((s) => ({ team: s.team, bot: s.bot, mmr: s.bot ? BOT_MMR[m.difficulty] ?? 950 : s.user.mmr, games: s.bot ? 0 : s.user.ranked.games }));
      const deltas = ranked ? eloDeltas(ps, g.winner) : ps.map(() => 0);
      const rec = { id: m.id, mode: m.mode, at: Date.now(), duration: Math.round(g.time), winner: g.winner, reason, kills: g.kills,
        players: m.slots.map((s, i) => { const h = g.heroes[i]; return { name: s.name, bot: s.bot, team: s.team, hero: s.hero, k: h.kills, d: h.deaths, a: h.assists, gold: Math.round(h.goldEarned), delta: deltas[i] }; }) };
      store.data.matches.push(rec);
      if (store.data.matches.length > 2000) store.data.matches.splice(0, store.data.matches.length - 2000);
      const out = [];
      m.slots.forEach((s, i) => {
        if (s.bot) return;
        const u = s.user, won = s.team === g.winner;
        const before = { mmr: u.mmr, rank: rankOf(u.mmr, u.ranked.games) };
        const bucket = ranked ? u.ranked : u.casual;
        bucket.games++; if (won) bucket.wins++;
        if (ranked) { u.mmr += deltas[i]; u.peak = Math.max(u.peak, u.mmr); }
        u.heroes[s.hero] = (u.heroes[s.hero] || 0) + 1;
        u.history.unshift(m.id); u.history.length = Math.min(u.history.length, 20);
        out.push({ name: s.name, team: s.team, won, delta: deltas[i], before: before.rank, after: rankOf(u.mmr, u.ranked.games), mmr: ranked ? u.mmr : undefined });
      });
      store.save();
      log(`match ${m.id} ${m.mode} ended: winner=${g.winner} (${reason}) t=${Math.round(g.time)}s`);
      return out;
    },
  };

  // -------------------------------------------------------------- HTTP
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors }); res.end(JSON.stringify(body)); };
  const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const readBody = (req) => new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > 16384) { reject(new HttpError(413, 'Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new HttpError(400, 'Invalid JSON')); } });
    req.on('error', reject);
  });
  const limited = (req) => {
    const ip = req.socket.remoteAddress || '?', now = Date.now();
    const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
    arr.push(now); hits.set(ip, arr);
    return arr.length > 20;
  };

  async function api(req, res, url) {
    const p = url.pathname;
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    if (p === '/api/health') return json(res, 200, { ok: true, online: online.size, matches: matches.size, queued: { ranked: queues.ranked.length, casual: queues.casual.length } });
    if (req.method === 'POST' && ['/api/register', '/api/login', '/api/guest'].includes(p)) {
      if (limited(req)) throw new HttpError(429, 'Too many attempts — wait a minute');
      const b = p === '/api/guest' ? {} : await readBody(req);
      const r = p === '/api/register' ? await auth.register(b.username, b.password) : p === '/api/login' ? await auth.login(b.username, b.password) : auth.guest();
      log(`${p.slice(5)} ${r.user.name}`);
      return json(res, 200, r);
    }
    if (req.method === 'POST' && p === '/api/logout') { auth.logout(bearer(req)); return json(res, 200, { ok: true }); }
    if (p === '/api/me') {
      const u = auth.fromToken(bearer(req));
      if (!u) throw new HttpError(401, 'Not signed in');
      return json(res, 200, { user: auth.publicUser(u, true), inMatch: activeMatch.has(u.name.toLowerCase()) });
    }
    if (p === '/api/leaderboard') {
      const list = Object.values(auth.users).filter((u) => !u.guest && u.ranked.games > 0).sort((a, b) => b.mmr - a.mmr).slice(0, 100)
        .map((u, i) => ({ pos: i + 1, name: u.name, rank: rankOf(u.mmr, u.ranked.games), games: u.ranked.games, wins: u.ranked.wins }));
      return json(res, 200, { list });
    }
    const m = p.match(/^\/api\/profile\/([A-Za-z0-9_]{3,16})$/);
    if (m) {
      const u = auth.users[m[1].toLowerCase()];
      if (!u) throw new HttpError(404, 'No such player');
      const byId = new Map(store.data.matches.map((x) => [x.id, x]));
      return json(res, 200, { user: auth.publicUser(u), matches: u.history.map((id) => byId.get(id)).filter(Boolean) });
    }
    throw new HttpError(404, 'Not found');
  }

  function serveStatic(req, res, url) {
    if (!opts.staticDir || !fs.existsSync(opts.staticDir)) { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('Legends of Eternity server is running. Build the client (cd web && npm run build) to serve it here.'); return; }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(opts.staticDir, rel));
    if (!file.startsWith(path.resolve(opts.staticDir))) { res.writeHead(403); res.end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
      const ext = path.extname(file);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size,
        'Cache-Control': rel.includes('/bundle/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
      fs.createReadStream(file).pipe(res);
    });
  }

  const httpServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
      else { res.writeHead(405); res.end(); }
    } catch (e) {
      if (e instanceof HttpError) json(res, e.status, { error: e.message });
      else { console.error(e); json(res, 500, { error: 'Server error' }); }
    }
  });

  // -------------------------------------------------------------- WebSocket
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  httpServer.on('upgrade', (req, sock, head) => {
    if (new URL(req.url, 'http://x').pathname !== '/ws') { sock.destroy(); return; }
    wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws, req));
  });

  class Conn {
    constructor(ws) {
      this.ws = ws; this.user = null; this.key = null; this.match = null; this.alive = true;
      ws.on('pong', () => { this.alive = true; });
      ws.on('message', (buf) => { let msg; try { msg = JSON.parse(buf); } catch { return; } try { this.onMessage(msg); } catch (e) { console.error('[ws]', e); } });
      ws.on('close', () => this.onClose());
      this.authTimer = setTimeout(() => { if (!this.user) ws.close(4001, 'auth timeout'); }, 8000);
    }
    sendRaw(s) { if (this.ws.readyState === 1) this.ws.send(s); }
    send(m) { this.sendRaw(JSON.stringify(m)); }
    slot() { return this.match?.slots.find((s) => !s.bot && s.key === this.key) || null; }

    onMessage(m) {
      if (!this.user) {
        if (m.op !== 'auth') return;
        const u = auth.fromToken(m.token);
        if (!u) { this.send({ op: 'error', code: 'auth', text: 'Session expired — please sign in again.' }); this.ws.close(4001, 'bad token'); return; }
        clearTimeout(this.authTimer);
        this.user = u; this.key = u.name.toLowerCase();
        const prev = online.get(this.key);
        if (prev && prev !== this) { prev.replaced = true; prev.send({ op: 'error', code: 'replaced', text: 'Signed in from another window.' }); prev.ws.close(4002, 'replaced'); prev.leaveQueues(); }
        online.set(this.key, this);
        this.send({ op: 'hello', user: auth.publicUser(u, true), protocol: 1 });
        const am = activeMatch.get(this.key);
        if (am) { const s = am.slots.find((x) => !x.bot && x.key === this.key); if (s) am.reconnected(s, this); }
        return;
      }
      const s = this.slot();
      switch (m.op) {
        case 'ping': this.send({ op: 'pong', t: m.t }); break;
        case 'queue': this.queue(m.mode); break;
        case 'unqueue': this.leaveQueues(); this.send({ op: 'queue', status: 'idle' }); break;
        case 'pick': if (s) this.match.pick(s, m.hero, m.spell, !!m.lock); break;
        case 'ready': if (s) this.match.ready(s); break;
        case 'cmd': if (s) this.match.command(s, m.c); break;
        case 'hash': if (s && Number.isInteger(m.k)) this.match.hash(s, m.k, m.h); break;
        case 'resync': if (s && this.match.phase === 'live') this.match.sendReplay(s, 'request'); break;
        case 'chat': if (s) this.match.chat(s, m.text); break;
        case 'surrender': if (s) this.match.surrender(s); break;
        case 'leave': if (s && this.match.phase === 'ended') this.match = null; break;
      }
    }

    queue(mode) {
      if (mode !== 'ranked' && mode !== 'casual') return;
      if (activeMatch.has(this.key)) { this.send({ op: 'error', code: 'inmatch', text: 'You are already in a match.' }); return; }
      if (mode === 'ranked' && this.user.guest) { this.send({ op: 'error', code: 'guest', text: 'Ranked needs a registered account (guests can play Casual).' }); return; }
      this.leaveQueues();
      queues[mode].push({ conn: this, user: this.user, since: Date.now() });
      this.send({ op: 'queue', status: 'searching', mode, size: queues[mode].length });
    }
    leaveQueues() { for (const q of Object.values(queues)) { const i = q.findIndex((e) => e.conn === this); if (i >= 0) q.splice(i, 1); } }
    onClose() {
      clearTimeout(this.authTimer);
      this.leaveQueues();
      if (this.key && online.get(this.key) === this) online.delete(this.key);
      const am = this.key && activeMatch.get(this.key);
      if (am && !this.replaced) { const s = am.slots.find((x) => !x.bot && x.key === this.key); if (s && s.conn === this) am.disconnected(s); }
    }
  }
  wss.on('connection', (ws) => new Conn(ws));

  // -------------------------------------------------------------- matchmaking
  function matchmake() {
    const now = Date.now();
    for (const mode of ['casual', 'ranked']) {
      const q = queues[mode];
      for (let guard = 0; q.length && guard < 20; guard++) {
        q.sort((a, b) => a.since - b.since);
        const first = q[0];
        const wait = (now - first.since) / 1000;
        const win = mode === 'ranked' ? 150 + wait * 15 : Infinity;
        const cands = q.filter((e) => Math.abs(e.user.mmr - first.user.mmr) <= win).slice(0, 10);
        const fill = mode === 'ranked' ? opts.fillRanked : opts.fillCasual;
        if (cands.length < 10 && wait < fill) break;
        for (const e of cands) q.splice(q.indexOf(e), 1);
        const m = new Match(server, { mode, entries: cands, opts });
        matches.add(m);
        log(`match ${m.id} ${mode}: ${cands.map((e) => e.user.name).join(', ')} + ${10 - cands.length} bots`);
      }
      // queue status for everyone still waiting
      for (const e of q) e.conn.send({ op: 'queue', status: 'searching', mode, size: q.length, wait: Math.round((now - e.since) / 1000), fillIn: Math.max(0, Math.round((mode === 'ranked' ? opts.fillRanked : opts.fillCasual) - (now - q[0].since) / 1000)) });
    }
  }

  let mmTimer, loopTimer, pingTimer;
  function start() {
    return new Promise((resolve) => httpServer.listen(opts.port, () => {
      mmTimer = setInterval(matchmake, 1000);
      loopTimer = setInterval(() => { const now = performance.now(); for (const m of matches) { try { m.advance(now); } catch (e) { console.error('[match]', m.id, e); m.abort('server error'); } } }, 15);
      pingTimer = setInterval(() => { for (const ws of wss.clients) { const c = [...online.values()].find((x) => x.ws === ws); if (c && !c.alive) { ws.terminate(); continue; } if (c) c.alive = false; ws.ping(); } auth.prune(); }, 20000);
      log(`Legends of Eternity server on :${httpServer.address().port} (static: ${opts.staticDir})`);
      resolve(httpServer.address().port);
    }));
  }
  function stop() {
    clearInterval(mmTimer); clearInterval(loopTimer); clearInterval(pingTimer);
    for (const ws of wss.clients) ws.terminate();
    store.close();
    return new Promise((r) => httpServer.close(() => r()));
  }
  return { start, stop, server, matches, queues, opts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = createServer();
  s.start();
  const bye = () => { s.stop().then(() => process.exit(0)); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
}
