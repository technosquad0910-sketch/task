// Headless test client that speaks the real protocol and runs the real lockstep code.
import WebSocket from 'ws';
import fs from 'node:fs';
import { Lockstep } from '../../web/src/net/lockstep.js';

const D = (f) => JSON.parse(fs.readFileSync(new URL('../../data/' + f, import.meta.url)));
export const data = { heroesData: D('heroes.json'), itemsData: D('items.json'), balance: D('balance.json') };

export async function api(base, path, body, token) {
  const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
}

export class TestClient {
  constructor(base, token, name, { hero, act = true } = {}) {
    this.base = base; this.token = token; this.name = name; this.hero = hero; this.act = act;
    this.msgs = []; this.ls = null; this.hashesSent = 0; this.replays = 0; this.end = null; this.desyncCmds = 0;
    this.waiters = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.base.replace('http', 'ws') + '/ws');
      this.ws.on('open', () => this.send({ op: 'auth', token: this.token }));
      this.ws.on('message', (b) => this.onMsg(JSON.parse(b)));
      this.ws.on('error', reject);
      this.ws.on('close', () => { this.closed = true; });
      this.wait((m) => m.op === 'hello').then(resolve);
    });
  }
  send(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  wait(pred, ms = 60000) {
    return new Promise((resolve, reject) => {
      const hit = this.msgs.find(pred); if (hit) return resolve(hit);
      const w = { pred, resolve }; this.waiters.push(w);
      setTimeout(() => { if (this.waiters.includes(w)) { this.waiters.splice(this.waiters.indexOf(w), 1); reject(new Error(`${this.name}: timeout waiting`)); } }, ms).unref();
    });
  }
  async onMsg(m) {
    if (m.op !== 't') { this.msgs.push(m); if (this.msgs.length > 200) this.msgs.shift(); }
    for (const w of this.waiters.slice()) if (w.pred(m)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(m); }
    if (m.op === 'draft' && this.hero && !m.slots[m.you].locked) {
      const taken = new Set(m.slots.filter((s, i) => i !== m.you && s.hero).map((s) => s.hero));
      const pick = [this.hero, ...data.heroesData.heroes.map((h) => h.id)].find((h) => !taken.has(h));
      if (m.slots[m.you].hero !== pick) this.send({ op: 'pick', hero: pick, spell: 'flash', lock: true });
    }
    if (m.op === 'start') {
      this.ls = new Lockstep(data, m, { onHash: (k, h) => { this.hashesSent++; this.send({ op: 'hash', k, h }); } });
      if (!m.resume) this.send({ op: 'ready' });
    }
    if (m.op === 'replay') {
      this.replays++;
      this.replaying = true;
      await this.ls.replay(m.log, m.upto);
      this.replaying = false;
      this.drain();
      if (!m.live) this.send({ op: 'ready' });
    }
    if (m.op === 't' && this.ls) { this.ls.push(m.k, m.c); if (!this.replaying) this.drain(); }
    if (m.op === 'end') this.end = m;
  }
  drain() {
    while (this.ls.backlog) {
      const k = this.ls.stepOne();
      if (this.act && k % 45 === 0) this.play(k);
    }
  }
  // crude bot-like input so commands actually flow through the server
  play(k) {
    const g = this.ls.game, h = g.player;
    if (k === 45) this.send({ op: 'cmd', c: { t: 'autoskill', on: true } });
    const r = (k / 45) % 6;
    if (r === 0) this.send({ op: 'cmd', c: { t: 'go', x: h.team ? 30 : -30, z: h.team ? -30 : 30 } });
    else if (r === 1) this.send({ op: 'cmd', c: { t: 'cast', i: 0 } });
    else if (r === 2) this.send({ op: 'cmd', c: { t: 'mv', x: 0.7, z: -0.7 } });
    else if (r === 3) this.send({ op: 'cmd', c: { t: 'mv', x: 0, z: 0 } });
    else if (r === 4) { const it = g.itemsData.builds[h.role].find((id) => !h.items.includes(id)); if (it) this.send({ op: 'cmd', c: { t: 'buy', id: it } }); }
    else if (k > 30 * 120 && !h.autoPilot) this.send({ op: 'cmd', c: { t: 'auto', on: true } }); // after 2 min let the AI drive so the match ends
  }
  close() { this.ws.close(); }
}
