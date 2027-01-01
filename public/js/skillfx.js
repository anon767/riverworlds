// Visual effects for class skills. Pure drawing: the server already resolved damage.
// Each effect: { k, x, y, ax, ay, r, t, ... } in world space; returns false when finished.
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

export const SKILL_ICONS = { whirlwind: '🌀', rally: '📯', quake: '💥', judgement: '⚔️', volley: '🏹', mark: '🎯', rain: '🌧️', storm: '🌪️', fireball: '🔥', nova: '❄️', meteor: '☄️', blizzard: '🌨️' };

function glow(r, ctx, color, x, y, size, alpha = 1) {
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.drawImage(r.glowSprite(color), x - size / 2, y - size / 2, size, size);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function sparks(r, x, y, n, color, speed = 160, up = 40) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, sp = rand(speed * 0.3, speed);
    r.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - up, life: rand(0.4, 0.9), max: 1, color });
  }
}

function explosion(r, ctx, e, k, big) {
  // fireball / meteor burst: hot core, flame ring, smoke
  const R = e.r * (big ? 1.1 : 1);
  if (!e.boomed) {
    e.boomed = true;
    sparks(r, e.ax, e.ay, big ? 60 : 30, '#ffb347', big ? 320 : 220);
    sparks(r, e.ax, e.ay, big ? 30 : 14, '#fff3a0', big ? 200 : 140);
    r.shake(big ? 9 : 4);
    if (r.onBoom) r.onBoom(big);
  }
  glow(r, ctx, '#ff8a3c', e.ax, e.ay, R * 2.6 * (1 - k * 0.5), 1 - k);
  ctx.strokeStyle = `rgba(255,${180 - k * 120},60,${1 - k})`;
  ctx.lineWidth = 6 * (1 - k) + 1;
  ctx.beginPath(); ctx.ellipse(e.ax, e.ay, R * (0.3 + k), R * (0.3 + k) * 0.62, 0, 0, TAU); ctx.stroke();
  ctx.fillStyle = `rgba(60,40,40,${0.25 * (1 - k)})`;
  ctx.beginPath(); ctx.ellipse(e.ax, e.ay + 4, R * 0.9, R * 0.5, 0, 0, TAU); ctx.fill();
}

function arrow(ctx, x, y, ux, uy, len = 16) {
  ctx.strokeStyle = '#5a3a24'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - ux * len, y - uy * len); ctx.lineTo(x, y); ctx.stroke();
  ctx.fillStyle = '#e0e4ea';
  ctx.beginPath(); ctx.moveTo(x + ux * 4, y + uy * 4); ctx.lineTo(x - uy * 3, y + ux * 3); ctx.lineTo(x + uy * 3, y - ux * 3); ctx.fill();
  ctx.strokeStyle = '#f2f2f2'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - ux * len, y - uy * len); ctx.lineTo(x - ux * (len - 4) - uy * 3, y - uy * (len - 4) + ux * 3); ctx.stroke();
}

function targetRing(ctx, x, y, R, t, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.62);
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 40;
  ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.18 + Math.sin(t * 14) * 0.08;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
  ctx.restore();
}

// follow a player (buff auras) if we know where they are
function anchor(e, scene) {
  const p = scene.players.find((q) => q.id === e.id || (q.isMe && e.me));
  if (p) { e.x = p.x; e.y = p.y - 18; }
}

export function drawSkillFx(r, ctx, list, dt, scene) {
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    e.t += dt;
    if (!draw(r, ctx, e, scene)) list.splice(i, 1);
  }
}

function draw(r, ctx, e, scene) {
  const t = e.t;
  switch (e.k) {
    case 'whirlwind': {
      const D = 0.45;
      if (t > D) return false;
      const k = t / D;
      if (!e.init) { e.init = true; sparks(r, e.x, e.y, 16, '#e8f4ff', 200, 10); }
      for (let j = 0; j < 3; j++) {
        const a0 = k * TAU * 2.2 - j * 0.5;
        ctx.strokeStyle = `rgba(235,245,255,${(1 - k) * (0.9 - j * 0.25)})`;
        ctx.lineWidth = 6 - j * 1.5;
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 4, e.r * (0.7 + 0.3 * k), e.r * 0.5 * (0.7 + 0.3 * k), 0, a0, a0 + 1.6); ctx.stroke();
      }
      glow(r, ctx, '#bfe4ff', e.x, e.y, e.r * 1.6, 0.5 * (1 - k));
      return true;
    }
    case 'quake': {
      const D = 0.9;
      if (t > D) return false;
      if (!e.init) {
        e.init = true; r.shake(10);
        e.cracks = Array.from({ length: 9 }, (_, j) => ({ a: (j / 9) * TAU + rand(-0.2, 0.2), l: rand(0.6, 1) }));
        for (let j = 0; j < 26; j++) { const a = Math.random() * TAU, d = rand(10, e.r); r.particles.push({ kind: 'dust', x: e.x + Math.cos(a) * d, y: e.y + 12 + Math.sin(a) * d * 0.6, life: rand(0.4, 0.8), max: 0.8 }); }
        sparks(r, e.x, e.y + 10, 20, '#c8a070', 220, 120);
      }
      const k = t / D;
      for (const ring of [0, 0.18]) {
        const kk = Math.max(0, Math.min(1, (t - ring) / (D * 0.6)));
        if (kk <= 0 || kk >= 1) continue;
        ctx.strokeStyle = `rgba(255,190,110,${1 - kk})`;
        ctx.lineWidth = 7 * (1 - kk) + 1;
        ctx.beginPath(); ctx.ellipse(e.x, e.y + 12, e.r * kk, e.r * kk * 0.6, 0, 0, TAU); ctx.stroke();
      }
      ctx.strokeStyle = `rgba(50,30,20,${0.8 * (1 - k)})`;
      ctx.lineWidth = 3;
      for (const c of e.cracks) {
        const len = e.r * c.l * Math.min(1, t * 5);
        ctx.beginPath(); ctx.moveTo(e.x, e.y + 12);
        ctx.lineTo(e.x + Math.cos(c.a) * len * 0.5 + 6, e.y + 12 + Math.sin(c.a) * len * 0.3);
        ctx.lineTo(e.x + Math.cos(c.a) * len, e.y + 12 + Math.sin(c.a) * len * 0.6);
        ctx.stroke();
      }
      return true;
    }
    case 'nova': {
      const D = 1.1;
      if (t > D) return false;
      if (!e.init) {
        e.init = true;
        e.shards = Array.from({ length: 14 }, (_, j) => ({ a: (j / 14) * TAU, d: rand(0.55, 1) }));
        sparks(r, e.x, e.y + 8, 30, '#bff4ff', 260, 20);
      }
      const k = Math.min(1, t / 0.35);
      const fade = t > 0.6 ? 1 - (t - 0.6) / 0.5 : 1;
      glow(r, ctx, '#7fe7ff', e.x, e.y + 8, e.r * 2.4 * k, 0.6 * fade);
      ctx.strokeStyle = `rgba(200,250,255,${fade})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(e.x, e.y + 8, e.r * k, e.r * k * 0.6, 0, 0, TAU); ctx.stroke();
      for (const s of e.shards) {
        const d = e.r * s.d * k;
        const x = e.x + Math.cos(s.a) * d, y = e.y + 8 + Math.sin(s.a) * d * 0.6;
        ctx.globalAlpha = fade;
        ctx.fillStyle = '#e8fdff'; ctx.strokeStyle = '#5fc8e8'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 2); ctx.lineTo(x - 4, y); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      return true;
    }
    case 'rally': {
      const D = 1.0;
      if (t > D) return false;
      if (!e.init) { e.init = true; for (let j = 0; j < 14; j++) r.particles.push({ kind: 'spark', x: e.x + rand(-20, 20), y: e.y + rand(-10, 20), vx: rand(-10, 10), vy: rand(-90, -50), life: rand(0.6, 1), max: 1, color: '#ffe680' }); }
      const k = t / D;
      ctx.strokeStyle = `rgba(255,215,90,${1 - k})`;
      ctx.lineWidth = 5 * (1 - k) + 1;
      ctx.beginPath(); ctx.ellipse(e.x, e.y + 18, e.r * k, e.r * k * 0.6, 0, 0, TAU); ctx.stroke();
      glow(r, ctx, '#ffd23f', e.x, e.y, 120, 0.7 * (1 - k));
      return true;
    }
    case 'guard': {
      anchor(e, scene);
      if (t > e.dur) return false;
      const fade = Math.min(1, (e.dur - t) / 0.4, t / 0.2);
      ctx.save();
      ctx.globalAlpha = 0.35 * fade + Math.sin(t * 6) * 0.05;
      ctx.strokeStyle = '#ffe680'; ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(255,230,120,0.18)';
      ctx.beginPath(); ctx.ellipse(e.x, e.y - 2, 22, 30, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.restore();
      return true;
    }
    case 'mark': {
      anchor(e, scene);
      if (t > e.dur) return false;
      const fade = Math.min(1, (e.dur - t) / 0.4, t / 0.2);
      ctx.save();
      ctx.translate(e.x, e.y + 20);
      ctx.scale(1, 0.6);
      ctx.rotate(t * 2);
      ctx.globalAlpha = fade;
      ctx.strokeStyle = '#ff5d5d'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.stroke();
      for (let j = 0; j < 4; j++) { ctx.rotate(TAU / 4); ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(30, 0); ctx.stroke(); }
      ctx.restore();
      if (Math.random() < 0.3) r.particles.push({ kind: 'spark', x: e.x + rand(-12, 12), y: e.y + rand(-6, 20), vx: 0, vy: -50, life: 0.5, max: 0.5, color: '#ff7a7a' });
      return true;
    }
    case 'judgement': {
      const D = 0.8;
      if (t > D) return false;
      if (!e.init) { e.init = true; r.shake(8); for (let j = 0; j < 30; j++) { const a = e.ang + (Math.random() - 0.5) * e.arc, d = Math.random() * e.len; r.particles.push({ kind: 'spark', x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d, vx: 0, vy: -60, life: 0.7, max: 0.8, color: '#ffe680' }); } }
      const k = Math.min(1, t / 0.18), fade = 1 - Math.max(0, (t - 0.18) / (D - 0.18));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.len * k);
      g.addColorStop(0, `rgba(255,255,220,${0.9 * fade})`); g.addColorStop(1, `rgba(255,200,60,${0.1 * fade})`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.arc(e.x, e.y, e.len * k, e.ang - e.arc / 2, e.ang + e.arc / 2); ctx.closePath(); ctx.fill();
      ctx.restore();
      return true;
    }
    case 'storm': {
      const SPEED = 760;
      let alive = false;
      for (const wave of [0, 0.35]) {
        const tt = t - wave;
        if (tt < 0) { alive = true; continue; }
        for (const [ux, uy, len] of e.shots) {
          const d = Math.min(e.shots[0] && wave ? 300 : len, tt * SPEED);
          if (tt * SPEED > len + 60) continue;
          alive = true;
          const a = wave ? Math.PI / e.shots.length : 0;
          const vx = ux * Math.cos(a) - uy * Math.sin(a), vy = ux * Math.sin(a) + uy * Math.cos(a);
          arrow(ctx, e.x + vx * d, e.y + vy * d, vx, vy);
        }
      }
      if (t < 0.6) glow(r, ctx, '#9fffa0', e.x, e.y, 120, 0.5 * (1 - t / 0.6));
      return alive && t < 1.5;
    }
    case 'blizzard': {
      const D = 0.3 + e.n * 0.38 + 0.4;
      if (t > D) return false;
      targetRing(ctx, e.ax, e.ay + 10, e.r, t, 'rgba(160,230,255,0.95)');
      glow(r, ctx, '#bff4ff', e.ax, e.ay, e.r * 2.2, 0.35);
      for (let j = 0; j < 6; j++) {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * e.r;
        r.particles.push({ kind: 'spark', x: e.ax + Math.cos(a) * d + 40, y: e.ay + Math.sin(a) * d * 0.6 - 90, vx: -60, vy: 150, life: 0.6, max: 0.6, color: Math.random() < 0.5 ? '#ffffff' : '#bff4ff' });
      }
      const wave = Math.floor((t - 0.3) / 0.38);
      if (wave >= 0 && wave !== e.lastWave && wave < e.n) { e.lastWave = wave; r.shake(3); sparks(r, e.ax, e.ay + 10, 14, '#e8fdff', 160, 10); }
      return true;
    }
    case 'arrowshot': // a bow, crossbow or slingshot's basic shot (one arrow, bolt or stone)
    case 'volley': {
      const SPEED = e.k === 'arrowshot' && e.bolt === 1 ? 900 : 760;
      let alive = false;
      for (const [ux, uy, len] of e.shots) {
        const d = Math.min(len, t * SPEED);
        if (t * SPEED < len + 80) alive = true;
        if (t * SPEED > len + 80) continue;
        if (e.bolt === 2) { ctx.fillStyle = '#8a8a8a'; ctx.fillRect(Math.round(e.x + ux * d) - 2, Math.round(e.y + uy * d) - 2, 4, 4); }
        else arrow(ctx, e.x + ux * d, e.y + uy * d, ux, uy);
        if (d >= len && !e[`hit${len}${ux}`]) { e[`hit${len}${ux}`] = 1; sparks(r, e.x + ux * d, e.y + uy * d, 5, '#fff', 90); }
      }
      return alive;
    }
    case 'rain': {
      const D = 0.25 + e.n * 0.32 + 0.3;
      if (t > D) return false;
      targetRing(ctx, e.ax, e.ay + 10, e.r, t, 'rgba(140,255,140,0.9)');
      e.drops ||= [];
      while (e.drops.length < Math.min(e.n * 10, Math.floor(t * 40))) {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * e.r;
        e.drops.push({ x: e.ax + Math.cos(a) * d, y: e.ay + 10 + Math.sin(a) * d * 0.6, t: 0 });
      }
      for (const dr of e.drops) {
        dr.t += 1 / 60;
        const fall = Math.max(0, 1 - dr.t * 4);
        if (fall > 0) arrow(ctx, dr.x + fall * 60, dr.y - fall * 160, -0.35, 0.94, 14);
        else if (!dr.hit) { dr.hit = 1; r.particles.push({ kind: 'dust', x: dr.x, y: dr.y, life: 0.3, max: 0.3 }); }
      }
      return true;
    }
    case 'fireball': {
      const len = Math.hypot(e.ax - e.x, e.ay - e.y);
      const fly = len / 520;
      if (t < fly) {
        const k = t / fly;
        const x = e.x + (e.ax - e.x) * k, y = e.y + (e.ay - e.y) * k - Math.sin(k * Math.PI) * 18;
        glow(r, ctx, '#ff8a3c', x, y, 56);
        ctx.fillStyle = '#fff3a0'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff7a2a'; ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
        r.particles.push({ kind: 'spark', x: x + rand(-3, 3), y: y + rand(-3, 3), vx: rand(-20, 20), vy: rand(-30, 0), life: 0.35, max: 0.5, color: Math.random() < 0.5 ? '#ffb347' : '#ff5d2a' });
        return true;
      }
      const k = (t - fly) / 0.55;
      if (k > 1) return false;
      explosion(r, ctx, e, k, false);
      return true;
    }
    case 'meteor': {
      if (t < e.d) {
        targetRing(ctx, e.ax, e.ay + 10, e.r, t, 'rgba(255,90,60,0.95)');
        const k = t / e.d;
        const x = e.ax + (1 - k) * 220, y = e.ay - (1 - k) * 420;
        glow(r, ctx, '#ff6a2a', x, y, 90);
        ctx.fillStyle = '#5a3a30'; ctx.beginPath(); ctx.arc(x, y, 11, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffcf6a'; ctx.beginPath(); ctx.arc(x - 3, y + 3, 6, 0, TAU); ctx.fill();
        for (let j = 0; j < 3; j++) r.particles.push({ kind: 'spark', x: x + rand(-6, 6), y: y + rand(-6, 6), vx: rand(30, 80), vy: rand(-140, -80), life: 0.4, max: 0.5, color: '#ff9a3c' });
        return true;
      }
      const k = (t - e.d) / 0.8;
      if (k > 1) return false;
      explosion(r, ctx, e, k, true);
      return true;
    }
  }
  return false;
}
