// WebSocket session with the game server: queue, draft, match messages.
// Reconnects automatically; the server resumes an in-progress match by replaying it.
export class Online {
  constructor(api) {
    this.api = api;
    this.handlers = {};
    this.ws = null;
    this.wanted = false;
    this.retry = 0;
    this.rtt = 0;
  }
  on(op, fn) { (this.handlers[op] ||= []).push(fn); return () => { this.handlers[op] = this.handlers[op].filter((f) => f !== fn); }; }
  emit(op, m) { for (const fn of this.handlers[op] || []) fn(m); for (const fn of this.handlers['*'] || []) fn(m); }

  connect() {
    this.wanted = true;
    if (this.ws && this.ws.readyState <= 1) return;
    const ws = new WebSocket(this.api.wsUrl);
    this.ws = ws;
    ws.onopen = () => { ws.send(JSON.stringify({ op: 'auth', token: this.api.token })); };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.op === 'hello') { this.retry = 0; this.connected = true; }
      if (m.op === 'pong') this.rtt = performance.now() - m.t;
      if (m.op === 'error' && (m.code === 'auth' || m.code === 'replaced')) this.wanted = false;
      this.emit(m.op, m);
    };
    ws.onclose = () => {
      this.connected = false;
      if (this.ws !== ws) return;
      this.emit('disconnected', {});
      if (this.wanted) { const d = Math.min(8000, 500 * 2 ** this.retry++); this.reconnectTimer = setTimeout(() => this.connect(), d); }
    };
    ws.onerror = () => {};
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.send({ op: 'ping', t: performance.now() }), 3000);
  }
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  close() { this.wanted = false; clearTimeout(this.reconnectTimer); clearInterval(this.pingTimer); if (this.ws) { const w = this.ws; this.ws = null; w.close(); } }
}
