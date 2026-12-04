// Account API client + persisted server URL / session token.
const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage unavailable */ } return null; };

// A sensible default: when the page itself is served by a Legends server, use it.
function defaultServer() {
  const { protocol, host, hostname } = location;
  if (!/^https?:$/.test(protocol)) return '';
  if (hostname === 'appassets.androidplatform.net' || /claude\.ai|claudeusercontent/.test(hostname)) return '';
  return `${protocol}//${host}`;
}

export class Api {
  constructor() {
    this.server = LS('loe_server') || defaultServer();
    this.token = LS('loe_token') || '';
    this.user = null;
  }
  setServer(url) {
    url = String(url || '').trim().replace(/\/+$/, '');
    if (url && !/^https?:\/\//.test(url)) url = (location.protocol === 'https:' ? 'https://' : 'http://') + url;
    this.server = url; LS('loe_server', url || null);
  }
  setToken(t) { this.token = t || ''; LS('loe_token', t || null); }
  get wsUrl() { return this.server.replace(/^http/, 'ws') + '/ws'; }

  async req(path, body) {
    if (!this.server) throw new Error('Enter a server address first.');
    let r;
    try {
      r = await fetch(this.server + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: 'Bearer ' + this.token } : {}) },
        body: body ? JSON.stringify(body) : undefined });
    } catch { throw new Error(`Cannot reach ${this.server}. Is the server running?`); }
    let j = {};
    try { j = await r.json(); } catch { /* not JSON */ }
    if (!r.ok) { const e = new Error(j.error || `Server error (${r.status})`); e.status = r.status; throw e; }
    return j;
  }
  async health() { return this.req('/api/health'); }
  async auth(kind, username, password) {
    const j = await this.req('/api/' + kind, kind === 'guest' ? {} : { username, password });
    this.setToken(j.token); this.user = j.user; return j.user;
  }
  async me() { const j = await this.req('/api/me'); this.user = j.user; return j; }
  async logout() { try { await this.req('/api/logout', {}); } catch { /* ignore */ } this.setToken(''); this.user = null; }
  leaderboard() { return this.req('/api/leaderboard'); }
  profile(name) { return this.req('/api/profile/' + encodeURIComponent(name)); }
}
