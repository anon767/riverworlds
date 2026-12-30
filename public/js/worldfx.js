// Monster-side effects: telegraphed danger zones, projectiles, boss leaps/blinks.
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

const PROJ = {
  firebolt: { core: '#fff3a0', glow: '#ff8a3c', size: 5 },
  blood: { core: '#ffb0b0', glow: '#ff2a4a', size: 5 },
  stinger: { core: '#fff6c0', glow: '#ffd23f', size: 3 },
  shadow: { core: '#e8d0ff', glow: '#9a4aff', size: 6 },
  wisp: { core: '#e8fdff', glow: '#5fd8ff', size: 6 },
  thorn: { core: '#d8ffb0', glow: '#4fd08a', size: 4 },
};

export class WorldFx {
  constructor() {
    this.tele = new Map();
    this.proj = new Map();
    this.misc = [];
  }

  on(m, me, r) {
    switch (m.t) {
      case 'tele': this.tele.set(m.id, { ...m, t: 0 }); break;
      case 'boom': {
        const h = this.tele.get(m.id);
        this.tele.delete(m.id);
        const R = m.r || 60;
        this.misc.push({ k: 'boom', x: m.x, y: m.y, r: R, shape: m.shape, h, t: 0, col: m.col });
        if (m.col !== 'warn') {
          for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, d = Math.random() * R; r.particles.push({ kind: 'dust', x: m.x + Math.cos(a) * d, y: m.y + Math.sin(a) * d * 0.6, life: 0.5, max: 0.5 }); }
          if (me && Math.hypot(me.x - m.x, me.y - m.y) < 400) r.shake(3);
        }
        break;
      }
      case 'proj': this.proj.set(m.id, { ...m, t: 0 }); break;
      case 'projEnd': {
        const p = this.proj.get(m.id);
        this.proj.delete(m.id);
        const P = PROJ[p?.k] || PROJ.firebolt;
        for (let i = 0; i < 10; i++) { const a = Math.random() * TAU, sp = rand(40, 140); r.particles.push({ kind: 'spark', x: m.x, y: m.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, max: 0.5, color: P.glow }); }
        break;
      }
      case 'summon': this.misc.push({ k: 'summon', x: m.x, y: m.y, t: 0 }); break;
      case 'blink': this.misc.push({ k: 'blink', x: m.x, y: m.y, t: 0 }); break;
      case 'dash': if (me && Math.hypot(me.x - m.x, me.y - m.y) < 500) r.shake(6); break;
      case 'leap': break;
    }
  }

  draw(r, ctx, dt) {
    // danger zones: outline + a fill that grows until it goes off
    for (const h of this.tele.values()) {
      h.t += dt;
      const k = Math.min(1, h.t / h.d);
      const warn = h.col === 'warn';
      const edge = warn ? 'rgba(255,170,60,0.9)' : 'rgba(255,60,70,0.95)';
      const fill = warn ? 'rgba(255,170,60,' : 'rgba(255,50,60,';
      ctx.save();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = edge;
      if (h.shape === 'circle') {
        ctx.translate(h.x, h.y); ctx.scale(1, 0.7);
        ctx.fillStyle = `${fill}0.14)`;
        ctx.beginPath(); ctx.arc(0, 0, h.r, 0, TAU); if (h.inner) ctx.arc(0, 0, h.inner, 0, TAU, true); ctx.fill('evenodd');
        ctx.fillStyle = `${fill}${0.18 + 0.2 * k})`;
        ctx.beginPath(); ctx.arc(0, 0, Math.max(h.inner || 0, h.r * k), 0, TAU); if (h.inner) ctx.arc(0, 0, h.inner, 0, TAU, true); ctx.fill('evenodd');
        ctx.beginPath(); ctx.arc(0, 0, h.r, 0, TAU); ctx.stroke();
        if (h.inner) { ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(0, 0, h.inner, 0, TAU); ctx.stroke(); }
      } else if (h.shape === 'cone') {
        ctx.translate(h.x, h.y); ctx.rotate(h.ang);
        ctx.fillStyle = `${fill}0.14)`;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, h.len, -h.arc / 2, h.arc / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = `${fill}${0.18 + 0.2 * k})`;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, h.len * k, -h.arc / 2, h.arc / 2); ctx.closePath(); ctx.fill();
      } else if (h.shape === 'line') {
        ctx.translate(h.x, h.y); ctx.rotate(h.ang);
        ctx.fillStyle = `${fill}0.14)`;
        ctx.fillRect(0, -h.w / 2, h.len, h.w); ctx.strokeRect(0, -h.w / 2, h.len, h.w);
        ctx.fillStyle = `${fill}${0.18 + 0.2 * k})`;
        ctx.fillRect(0, -h.w / 2, h.len * k, h.w);
        // chevrons show the direction
        ctx.strokeStyle = `${fill}0.6)`; ctx.lineWidth = 3;
        for (let x = 30; x < h.len; x += 50) { ctx.beginPath(); ctx.moveTo(x, -h.w / 4); ctx.lineTo(x + 12, 0); ctx.lineTo(x, h.w / 4); ctx.stroke(); }
      }
      ctx.restore();
    }
    // projectiles
    for (const [id, p] of this.proj) {
      p.t += dt;
      if (p.t > p.life) { this.proj.delete(id); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      const P = PROJ[p.k] || PROJ.firebolt;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(r.glowSprite(P.glow), p.x - P.size * 4, p.y - P.size * 4, P.size * 8, P.size * 8);
      ctx.globalCompositeOperation = 'source-over';
      if (p.k === 'thorn' || p.k === 'stinger') {
        const a = Math.atan2(p.vy, p.vx);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
        ctx.fillStyle = P.core; ctx.strokeStyle = '#3e2731'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-6, -3); ctx.lineTo(-6, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = P.core; ctx.beginPath(); ctx.arc(p.x, p.y, P.size * 0.7, 0, TAU); ctx.fill();
      }
      if (Math.random() < 0.5) r.particles.push({ kind: 'spark', x: p.x, y: p.y, vx: -p.vx * 0.1, vy: -p.vy * 0.1, life: 0.3, max: 0.4, color: P.glow });
    }
    // bursts
    for (let i = this.misc.length - 1; i >= 0; i--) {
      const e = this.misc[i];
      e.t += dt;
      if (e.k === 'boom') {
        if (e.t > 0.4) { this.misc.splice(i, 1); continue; }
        const k = e.t / 0.4;
        ctx.save(); ctx.translate(e.x, e.y); ctx.scale(1, 0.7);
        ctx.strokeStyle = e.col === 'warn' ? `rgba(255,190,90,${1 - k})` : `rgba(255,120,90,${1 - k})`;
        ctx.lineWidth = 6 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(0, 0, (e.shape === 'circle' ? e.r : 50) * (0.8 + k * 0.3), 0, TAU); ctx.stroke();
        ctx.restore();
      } else if (e.k === 'summon' || e.k === 'blink') {
        if (e.t > 0.6) { this.misc.splice(i, 1); continue; }
        const k = e.t / 0.6, col = e.k === 'blink' ? '#b48cff' : '#ff6a8a';
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1 - k;
        ctx.drawImage(r.glowSprite(col), e.x - 40, e.y - 60, 80, 80);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        if (!e.init) { e.init = true; for (let j = 0; j < 14; j++) r.particles.push({ kind: 'spark', x: e.x + rand(-14, 14), y: e.y + rand(-6, 6), vx: rand(-20, 20), vy: rand(-120, -40), life: 0.6, max: 0.6, color: col }); }
      }
    }
  }
}
