import { TICK_RATE } from '/shared/sim.js';

export class Net {
  constructor(handlers) {
    this.h = handlers;
    this.ws = null;
    this.offset = null;
    this.jitter = 1;
    this.rtt = 0;
    this.lastPing = 0;
  }

  connect(token, avatar) {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', token, avatar }));
      this.ping(true);
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      const now = performance.now();
      if (Array.isArray(m)) {
        if (m[0] === 's') { this.observe(m[1], now); this.h.snapshot(m); }
        return;
      }
      if (m.t === 'pong') { const r = now - m.c; this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r; return; }
      if (m.t === 'welcome') this.observe(m.tick, now, true);
      this.h.message(m);
    };
    ws.onclose = (e) => this.h.close(e.reason);
  }

  observe(tick, now, reset = false) {
    const sample = tick - (now * TICK_RATE) / 1000;
    if (this.offset == null || reset) { this.offset = sample; return; }
    const d = sample - this.offset;
    this.jitter = this.jitter * 0.95 + Math.abs(d) * 0.05;
    this.offset += d > 0 ? d * 0.25 : d * 0.02;
  }

  serverTick(now = performance.now()) { return (now * TICK_RATE) / 1000 + (this.offset ?? 0); }
  interpDelay() { return Math.max(2.5, Math.min(8, 2 + this.jitter * 2.5)); }

  input(seq, b) { if (this.ws && this.ws.readyState === 1) this.ws.send(`[${seq},${b}]`); }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }

  ping(force = false) {
    const now = performance.now();
    if (!force && now - this.lastPing < 2500) return;
    this.lastPing = now;
    this.send({ t: 'ping', c: now });
  }

  close() {
    if (!this.ws) return;
    this.ws.onclose = null;
    this.ws.close();
    this.ws = null;
  }
}
