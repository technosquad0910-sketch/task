// Accounts: scrypt password hashes, random bearer tokens (stored hashed), guest accounts.
import crypto from 'node:crypto';
import { START_MMR, rankOf } from './ranked.js';

const TOKEN_TTL = 30 * 24 * 3600 * 1000;
const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k.toString('hex')))));

export class Auth {
  constructor(store) { this.store = store; }
  get users() { return this.store.data.users; }

  newUser(name, extra = {}) {
    return { name, created: Date.now(), guest: false, mmr: START_MMR, peak: START_MMR,
      ranked: { games: 0, wins: 0 }, casual: { games: 0, wins: 0 }, heroes: {}, history: [], ...extra };
  }

  async register(name, password) {
    name = String(name || '').trim();
    if (!NAME_RE.test(name)) throw new HttpError(400, 'Username must be 3–16 letters, digits or _');
    if (typeof password !== 'string' || password.length < 6 || password.length > 72) throw new HttpError(400, 'Password must be 6–72 characters');
    const key = name.toLowerCase();
    if (this.users[key]) throw new HttpError(409, 'That username is taken');
    const salt = crypto.randomBytes(16).toString('hex');
    const u = this.newUser(name, { salt, hash: await scrypt(password, salt) });
    this.users[key] = u;
    this.store.save();
    return this.issueToken(u);
  }

  async login(name, password) {
    const u = this.users[String(name || '').trim().toLowerCase()];
    // always run scrypt so timing does not reveal whether the user exists
    const salt = u?.salt || 'x'.repeat(32);
    const h = await scrypt(String(password || ''), salt);
    if (!u || u.guest || !crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(u.hash, 'hex'))) throw new HttpError(401, 'Wrong username or password');
    return this.issueToken(u);
  }

  guest() {
    let name;
    do { name = 'Guest' + crypto.randomInt(1000, 99999); } while (this.users[name.toLowerCase()]);
    const u = this.newUser(name, { guest: true });
    this.users[name.toLowerCase()] = u;
    this.store.save();
    return this.issueToken(u);
  }

  issueToken(u) {
    const token = crypto.randomBytes(32).toString('base64url');
    this.store.data.sessions[sha(token)] = { user: u.name.toLowerCase(), exp: Date.now() + TOKEN_TTL };
    this.store.save();
    return { token, user: this.publicUser(u, true) };
  }

  fromToken(token) {
    if (!token || typeof token !== 'string') return null;
    const s = this.store.data.sessions[sha(token)];
    if (!s || s.exp < Date.now()) return null;
    return this.users[s.user] || null;
  }

  logout(token) { delete this.store.data.sessions[sha(String(token || ''))]; this.store.save(); }

  prune() {
    const now = Date.now();
    for (const [k, s] of Object.entries(this.store.data.sessions)) if (s.exp < now) delete this.store.data.sessions[k];
  }

  publicUser(u, self = false) {
    const out = { name: u.name, guest: !!u.guest, created: u.created, rank: rankOf(u.mmr, u.ranked.games), ranked: u.ranked, casual: u.casual,
      heroes: u.heroes, peakRank: rankOf(u.peak, u.ranked.games) };
    if (self) out.mmr = u.mmr;
    return out;
  }
}

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
