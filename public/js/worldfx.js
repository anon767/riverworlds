// Monster-side effects: cast circles, telegraphed zones, projectiles, lingering
// pools, lightning, buffs, champion auras, death bursts and loot beams.
import { ELEMENTS, CHAMPS } from '/shared/spells.js';
import { CREEPS } from '/shared/catalog.js';
import { AURAS, auraRadius } from '/shared/tree.js';
import { drawFlame } from './flames.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const elc = (el) => ELEMENTS[el] || null;
const RED = { color: '#ff3c46', light: '#ffb0b0' };

const PROJ = {
  firebolt: { el: 'fire', size: 5 }, fireball: { el: 'fire', size: 8 },
  blood: { el: 'blood', size: 5 }, stinger: { el: 'holy', size: 3, dart: true },
  shadow: { el: 'shadow', size: 6 }, wisp: { el: 'frost', size: 6 },
  thorn: { el: 'poison', size: 4, dart: true }, ice: { el: 'frost', size: 5, dart: true },
  spark: { el: 'shock', size: 6, spark: true }, poison: { el: 'poison', size: 5 }, web: { el: 'frost', size: 6, web: true },
  // physical shots: no glow, their own shapes
  arrow: { phys: 'arrow', shaft: '#8a5a32', tip: '#d8d8e0', fl: '#e8e0d0' }, bonearrow: { phys: 'arrow', shaft: '#e8e2cc', tip: '#f4f0e0', fl: '#6a6060' },
  spear: { phys: 'spear' }, rock: { phys: 'rock' }, bolt: { phys: 'bolt' },
  acid: { el: 'poison', size: 5, acid: true }, holybolt: { el: 'holy', size: 4 }, icearrow: { el: 'frost', size: 3, phys: 'arrow', glow: true, shaft: '#bfefff', tip: '#ffffff', fl: '#7fe7ff' },
};
const RARE = ['#fff', '#5fe06a', '#4fa8ff', '#c37bff', '#ffb02e'];

function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }

function lightningPath(ctx, x0, y0, x1, y1, jag) {
  const n = Math.max(3, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 16));
  ctx.beginPath(); ctx.moveTo(x0, y0);
  for (let i = 1; i < n; i++) {
    const k = i / n;
    ctx.lineTo(x0 + (x1 - x0) * k + rand(-jag, jag), y0 + (y1 - y0) * k + rand(-jag, jag));
  }
  ctx.lineTo(x1, y1);
}

export class WorldFx {
  constructor() {
    this.tele = new Map();
    this.proj = new Map();
    this.misc = [];
    this.casts = new Map(); // creep id → cast circle
    this.pools = [];
    this.imbues = new Map();
    this.shields = new Map();
  }

  // player rune skills
  // Inferno: the ground itself burns: scorched glow, a field of flame tongues, a burning rim, embers and sparks
  drawInferno(ctx, p, fade, t, dt, r) {
    const R = p.r;
    p.seeds ||= Array.from({ length: Math.round(R / 3.2) }, () => { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * R * 0.92; return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.6, s: Math.random() * 10, h: 0.6 + Math.random() * 0.8 }; });
    // scorched, glowing ground
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.6);
    const g = ctx.createRadialGradient(0, 0, R * 0.05, 0, 0, R);
    g.addColorStop(0, `rgba(40,10,0,${0.35 * fade})`); g.addColorStop(0.7, `rgba(70,20,5,${0.3 * fade})`); g.addColorStop(1, 'rgba(70,20,5,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    const heat = ctx.createRadialGradient(0, 0, R * 0.1, 0, 0, R);
    heat.addColorStop(0, `rgba(255,170,60,${0.4 * fade})`); heat.addColorStop(0.75, `rgba(255,90,20,${(0.28 + 0.08 * Math.sin(t * 8)) * fade})`); heat.addColorStop(1, 'rgba(255,60,10,0)');
    ctx.fillStyle = heat; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    // a burning rim
    ctx.strokeStyle = `rgba(255,140,40,${0.6 * fade})`; ctx.lineWidth = 3; ctx.setLineDash([10, 6]); ctx.lineDashOffset = -t * 40;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.98, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
    // pixel flames, back to front
    ctx.save();
    const seeds = [...p.seeds].sort((a, b) => a.y - b.y);
    ctx.restore();
    for (const s of seeds) drawFlame(ctx, 'fire', p.x + s.x, p.y + s.y + 2, t, s.s, (0.75 + 0.6 * s.h) * (0.5 + 0.5 * fade), Math.min(1, fade * 1.4));
    // embers, sparks and the odd puff of smoke
    for (let k = 0; k < Math.ceil(dt * 70 * fade); k++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * R;
      r.particles.push({ kind: 'spark', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.6 - 4, vx: rand(-14, 14), vy: rand(-110, -50), life: rand(0.4, 0.9), max: 0.9, color: Math.random() < 0.4 ? '#fff0a0' : Math.random() < 0.5 ? '#ffb347' : '#ff6a2a' });
    }
    if (Math.random() < dt * 4 * fade) r.particles.push({ kind: 'smoke', x: p.x + rand(-R * 0.6, R * 0.6), y: p.y - 10, life: 2.5, max: 2.5, seed: Math.random() * 10 });
  }

  // Holy Fire: a ring of flickering golden flames around the knight, embers rising
  drawHolyFire(ctx, pl, R, t, dt, r) {
    // light for the night pass (picked up by lights() next frame)
    (this.auraLightsNext ||= []).push({ x: pl.x, y: pl.y - 10, r: R + 40, c: '#ffb050', fire: true, seed: pl.id || 1 });
    // warm glow and a slowly turning rune circle on the ground
    ctx.save(); ctx.translate(pl.x, pl.y); ctx.scale(1, 0.5);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, R * 0.15, 0, 0, R * 1.1);
    g.addColorStop(0, 'rgba(255,200,90,0.06)'); g.addColorStop(0.8, `rgba(255,150,40,${0.2 + 0.05 * Math.sin(t * 6)})`); g.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R * 1.1, 0, TAU); ctx.fill();
    ctx.rotate(t * 0.35);
    ctx.strokeStyle = 'rgba(255,215,120,0.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.62, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, R * 0.52, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,230,150,0.6)';
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; ctx.save(); ctx.rotate(a); ctx.translate(R * 0.57, 0); ctx.rotate(Math.PI / 4); ctx.fillRect(-2.5, -2.5, 5, 5); ctx.restore(); }
    ctx.restore();
    // pixel flames standing on the ring, back half first so the front ones overlap
    const n = Math.max(16, Math.round(R / 3.6));
    const ring = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + t * 0.35; ring.push({ x: pl.x + Math.cos(a) * R, y: pl.y + Math.sin(a) * R * 0.5, i }); }
    ring.sort((a, b) => a.y - b.y);
    for (const f of ring) {
      const k = 0.36 + 0.12 * (0.5 + 0.5 * Math.sin(t * 3 + f.i * 1.9)); // small flames: a ring of fire, not a bonfire
      drawFlame(ctx, f.i % 3 === 0 ? 'fire' : 'holy', f.x, f.y + 1, t, f.i, k, 0.95);
    }
    // embers drifting up
    if (Math.random() < dt * 26) {
      const a = Math.random() * TAU;
      r.particles.push({ kind: 'spark', x: pl.x + Math.cos(a) * R, y: pl.y + Math.sin(a) * R * 0.5 - 14, vx: rand(-10, 10), vy: rand(-80, -40), life: rand(0.5, 1), max: 1, color: Math.random() < 0.5 ? '#ffd96a' : '#fff0a8' });
    }
  }

  // arrows, spears, rocks and bolts: solid things with a shadow on the ground
  drawPhysShot(ctx, p, P, E, r) {
    const a = Math.atan2(p.vy, p.vx);
    const k = Math.min(1, p.t / Math.max(0.01, p.life));
    const lob = P.phys === 'rock' ? Math.sin(k * Math.PI) * 18 : 0; // rocks fly in an arc
    ctx.fillStyle = 'rgba(30,20,40,0.25)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 14, P.phys === 'spear' ? 9 : 5, 2, 0, 0, TAU); ctx.fill();
    if (P.glow) { ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(r.glowSprite(E.color), p.x - 14, p.y - 14, 28, 28); ctx.globalCompositeOperation = 'source-over'; }
    ctx.save(); ctx.translate(p.x, p.y - lob);
    if (P.phys === 'rock') {
      ctx.rotate(p.t * 12);
      ctx.fillStyle = '#8a8478'; ctx.strokeStyle = '#3e3a34'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-5, -2); ctx.lineTo(-2, -5); ctx.lineTo(4, -4); ctx.lineTo(5, 2); ctx.lineTo(1, 5); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      ctx.rotate(a);
      if (P.phys === 'spear') {
        ctx.strokeStyle = '#6a4630'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(8, 0); ctx.stroke();
        ctx.fillStyle = '#d8d8e0'; ctx.strokeStyle = '#3e2731'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(7, -3.5); ctx.lineTo(7, 3.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (P.phys === 'bolt') {
        ctx.strokeStyle = '#3e2a20'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(6, 0); ctx.stroke();
        ctx.fillStyle = '#b8b8c8'; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(5, -3); ctx.lineTo(5, 3); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-9, 0); ctx.stroke(); // speed streak
      } else {
        ctx.strokeStyle = P.shaft; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(7, 0); ctx.stroke();
        ctx.fillStyle = P.tip; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(6, -2.5); ctx.lineTo(6, 2.5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = P.fl; ctx.fillRect(-11, -3, 4, 2); ctx.fillRect(-11, 1, 4, 2);
      }
    }
    ctx.restore();
    if (P.glow && Math.random() < 0.5) r.particles.push({ kind: 'spark', x: p.x, y: p.y, vx: -p.vx * 0.1, vy: -p.vy * 0.1, life: 0.3, max: 0.3, color: E.light });
  }

  rune(m, r) {
    const E = elc(m.el) || ELEMENTS.arcane;
    const e = { ...m, t: 0, E, k: `r_${m.s}` };
    if (m.s === 'ground') { this.pools.push({ x: m.ax, y: m.ay, r: m.r, dur: m.dur, t: 0, col: m.el, E, follow: m.key === 'consecrate' || m.k === 'consecrate' ? m.id : null, rune: m.k }); return; }
    if (m.s === 'imbue') { this.imbues.set(m.id, { until: performance.now() + m.dur * 1000, E }); return; }
    if (m.s === 'shield') { this.shields.set(m.id, { until: performance.now() + m.dur * 1000, E, t: 0 }); return; }
    if (m.s === 'strike') { this.misc.push({ k: 'fall', kind: 'bolt', x: m.x, y: m.y, d: 0.05, t: 0, E }); return; }
    this.misc.push(e);
    if (m.s === 'nova' || m.s === 'field' || m.s === 'vortex') r.shake(3);
  }

  on(m, me, r) {
    const near = me && Math.hypot(me.x - m.x, me.y - m.y) < 450;
    switch (m.t) {
      case 'tele': this.tele.set(m.id, { ...m, t: 0 }); break;
      case 'cast': this.casts.set(m.id, { ...m, t: 0 }); break;
      case 'boom': {
        const h = this.tele.get(m.id);
        this.tele.delete(m.id);
        const R = m.r || 60, E = elc(m.col) || RED;
        this.misc.push({ k: 'boom', x: m.x, y: m.y, r: R, shape: m.shape, h, t: 0, col: m.col, E, spike: m.spike });
        if (m.col !== 'warn') {
          for (let i = 0; i < (m.spike ? 6 : 16); i++) { const a = Math.random() * TAU, d = Math.random() * R; r.particles.push({ kind: 'spark', x: m.x + Math.cos(a) * d, y: m.y + Math.sin(a) * d * 0.6, vx: rand(-30, 30), vy: rand(-140, -40), life: rand(0.3, 0.7), max: 0.7, color: Math.random() < 0.5 ? E.color : E.light }); }
          if (near) r.shake(m.spike ? 1.5 : 3.5);
        }
        break;
      }
      case 'proj': this.proj.set(m.id, { ...m, t: 0 }); break;
      case 'projEnd': {
        const p = this.proj.get(m.id);
        this.proj.delete(m.id);
        const E = elc(PROJ[p?.k]?.el) || RED;
        for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, sp = rand(40, 160); r.particles.push({ kind: 'spark', x: m.x, y: m.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, max: 0.5, color: E.color }); }
        break;
      }
      case 'pool': this.pools.push({ ...m, t: 0, E: elc(m.col) || ELEMENTS.fire }); break;
      case 'zap': this.misc.push({ k: 'zap', pts: m.pts, t: 0, x: m.x, y: m.y }); if (near) r.shake(3); break;
      case 'fall': this.misc.push({ k: 'fall', kind: m.k, x: m.x, y: m.y, d: m.d, t: 0, E: elc(m.col) || ELEMENTS.fire }); break;
      case 'beamfx': this.misc.push({ k: 'beam', id: m.id, pid: m.pid, x: m.x, y: m.y, d: m.d, t: 0, E: elc(m.col) || ELEMENTS.blood }); break;
      case 'buff': this.misc.push({ k: 'buff', kind: m.k, id: m.id, ids: m.ids, x: m.x, y: m.y, t: 0, E: elc(m.col) || ELEMENTS.holy }); break;
      case 'novafx': this.misc.push({ k: 'nova', x: m.x, y: m.y, t: 0, E: elc(m.col) || ELEMENTS.frost }); break;
      case 'summon': this.misc.push({ k: 'summon', x: m.x, y: m.y, t: 0, E: elc(m.col) || ELEMENTS.shadow }); break;
      case 'blink': this.misc.push({ k: 'blink', x: m.x, y: m.y, t: 0, E: elc(m.col) || ELEMENTS.arcane }); break;
      case 'die': {
        const E = m.m ? elc(CHAMPS[m.m - 1]?.aura) : null;
        const col = E ? E.color : m.e ? '#ffd23f' : '#ffffff';
        const n = m.big ? 60 : m.e ? 36 : 14;
        for (let i = 0; i < n; i++) { const a = Math.random() * TAU, sp = rand(60, m.big ? 320 : m.e ? 240 : 150); r.particles.push({ kind: 'spark', x: m.x, y: m.y - 14, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: rand(0.4, 0.9), max: 1, color: Math.random() < 0.3 ? '#ffffff' : col }); }
        this.misc.push({ k: 'die', x: m.x, y: m.y - 14, t: 0, col, big: m.big || m.e });
        if (m.big && near) r.shake(8);
        break;
      }
      case 'lootbeam': this.misc.push({ k: 'loot', x: m.x, y: m.y, t: 0, col: RARE[m.r] || '#fff' }); break;
      case 'dash': if (near) r.shake(6); break;
    }
  }

  // dynamic lights for the night pass
  lights() {
    const out = [];
    const T = 32;
    for (const p of this.proj.values()) { if (PROJ[p.k]?.phys && !PROJ[p.k].glow) continue; const E = elc(PROJ[p.k]?.el) || RED; out.push({ x: p.x, y: p.y, r: 2.2 * T, c: E.color }); }
    for (const p of this.pools) out.push({ x: p.x, y: p.y, r: (p.r / T + 1.2) * T, c: p.E.color, fire: true, seed: p.x });
    for (const l of this.auraLights || []) out.push(l);
    for (const c of this.casts.values()) out.push({ x: c.x, y: c.y - 20, r: 2.4 * T, c: (elc(c.el) || ELEMENTS.arcane).color });
    for (const h of this.tele.values()) if (h.col && h.col !== 'warn') out.push({ x: h.x, y: h.y, r: Math.min(5, (h.r || 60) / T + 0.6) * T, c: (elc(h.col) || RED).color, soft: true });
    for (const e of this.misc) {
      if (e.k === 'boom' && e.t < 0.3) out.push({ x: e.x, y: e.y, r: (e.r / T + 2) * T, c: e.E.color });
      else if (e.k === 'zap' || (e.k === 'fall' && e.kind === 'bolt' && e.t >= e.d - 0.05)) out.push({ x: e.x, y: e.y, r: 6 * T, c: '#fff27a' });
      else if (e.k === 'fall' && e.kind === 'meteor') out.push({ x: e.x, y: e.y, r: 3 * T, c: '#ff6a2a' });
      else if (e.k === 'loot') out.push({ x: e.x, y: e.y - 20, r: 2.5 * T, c: e.col });
      else if (e.k === 'die' && e.t < 0.3) out.push({ x: e.x, y: e.y, r: (e.big ? 5 : 2.5) * T, c: e.col });
    }
    return out.slice(0, 60);
  }

  // world-space, after entities. creeps: list from the scene (for anchored effects)
  draw(r, ctx, dt, scene) {
    const byId = new Map((scene.creeps || []).map((c) => [c.id, c]));
    const players = new Map((scene.players || []).map((p) => [p.id, p]));
    const t0 = r.time || 0;

    // lingering pools
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i];
      p.t += dt;
      if (p.follow) { const pl = players.get(p.follow); if (pl) { p.x = pl.x; p.y = pl.y + 2; } }
      if (p.rune === 'consecrate') { ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.55); ctx.rotate(p.t); ctx.strokeStyle = rgba('#ffe680', 0.7); ctx.lineWidth = 2; ctx.beginPath(); for (let j = 0; j <= 5; j++) { const a = (j * 2 / 5) * TAU; ctx.lineTo(Math.cos(a) * p.r * 0.8, Math.sin(a) * p.r * 0.8); } ctx.stroke(); ctx.restore(); }
      if (p.t > p.dur) { this.pools.splice(i, 1); continue; }
      const fade = Math.min(1, p.t / 0.3, (p.dur - p.t) / 0.5);
      if (p.rune === 'inferno') { this.drawInferno(ctx, p, fade, t0, dt, r); continue; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.scale(1, 0.7);
      const g = ctx.createRadialGradient(0, 0, p.r * 0.1, 0, 0, p.r);
      g.addColorStop(0, rgba(p.E.light, 0.45 * fade)); g.addColorStop(0.6, rgba(p.E.color, 0.35 * fade)); g.addColorStop(1, rgba(p.E.color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, TAU); ctx.fill();
      ctx.restore();
      if (Math.random() < dt * 30) {
        const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * p.r;
        const fire = p.col === 'fire';
        r.particles.push({ kind: 'spark', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.7, vx: rand(-8, 8), vy: fire ? rand(-90, -40) : rand(-30, -10), life: fire ? 0.6 : 0.9, max: 1, color: Math.random() < 0.5 ? p.E.color : p.E.light });
      }
    }

    // empowered creatures (War Cry, Frenzy, Arcane Ward): a red-gold ring and rising chevrons
    for (const c of scene.creeps || []) {
      if (!c.buffed) continue;
      const sc = CREEPS[c.kind]?.scale || 1;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.save(); ctx.translate(c.x, c.y); ctx.scale(1, 0.45);
      ctx.strokeStyle = rgba('#ff6a3a', 0.5 + 0.25 * Math.sin(t0 * 8 + c.id)); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, 18 * sc, 0, TAU); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = rgba('#ffd06a', 0.85); ctx.lineWidth = 2;
      for (let k = 0; k < 2; k++) {
        const ph = (t0 * 1.2 + k * 0.5 + c.id * 0.13) % 1, y = c.y - 30 * sc - ph * 18;
        ctx.globalAlpha = 1 - ph;
        ctx.beginPath(); ctx.moveTo(c.x - 5, y + 3); ctx.lineTo(c.x, y - 2); ctx.lineTo(c.x + 5, y + 3); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // champion auras + minion shimmer
    for (const c of scene.creeps || []) {
      if (!c.mod && !c.elite) continue;
      const E = c.mod ? elc(CHAMPS[c.mod - 1]?.aura) : ELEMENTS.holy;
      if (!E) continue;
      const sc = CREEPS[c.kind]?.scale || 1;
      ctx.save(); ctx.translate(c.x, c.y); ctx.scale(1, 0.45);
      ctx.strokeStyle = rgba(E.color, 0.55 + Math.sin(t0 * 5 + c.id) * 0.2); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 20 * sc + Math.sin(t0 * 3 + c.id) * 2, 0, TAU); ctx.stroke();
      ctx.rotate(t0 * 2);
      for (let k = 0; k < 3; k++) { ctx.rotate(TAU / 3); ctx.fillStyle = E.light; ctx.fillRect(20 * sc - 2, -2, 4, 4); }
      ctx.restore();
      if (Math.random() < dt * 14) r.particles.push({ kind: 'spark', x: c.x + rand(-14, 14) * sc, y: c.y - rand(0, 36) * sc, vx: rand(-10, 10), vy: rand(-60, -20), life: 0.6, max: 0.7, color: Math.random() < 0.6 ? E.color : E.light });
    }

    // passive auras on players
    this.auraLights = this.auraLightsNext || []; this.auraLightsNext = [];
    for (const pl of scene.players || []) {
      if (!pl.auras?.length || pl.dead) continue;
      pl.auras.forEach(([k, rk], j) => {
        const A = AURAS[k];
        if (!A) return;
        const E = elc(A.el), R = auraRadius(k, +rk || 1);
        if (k === 'aura_holyfire') { this.drawHolyFire(ctx, pl, R, t0, dt, r); return; }
        ctx.save(); ctx.translate(pl.x, pl.y); ctx.scale(1, 0.5);
        ctx.globalCompositeOperation = 'lighter';
        const g2 = ctx.createRadialGradient(0, 0, R * 0.5, 0, 0, R);
        g2.addColorStop(0, rgba(E.color, 0)); g2.addColorStop(0.85, rgba(E.color, 0.12)); g2.addColorStop(1, rgba(E.color, 0));
        ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
        ctx.rotate(t0 * (j % 2 ? -0.6 : 0.6));
        ctx.strokeStyle = rgba(E.color, 0.45); ctx.lineWidth = 2; ctx.setLineDash([6, 10]);
        ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
        ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
        if (Math.random() < dt * 10) {
          const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * R;
          const fire = A.el === 'fire', snow = A.el === 'frost';
          r.particles.push({ kind: 'spark', x: pl.x + Math.cos(a) * d, y: pl.y + Math.sin(a) * d * 0.5, vx: rand(-8, 8), vy: snow ? 20 : fire ? -60 : -25, life: 0.8, max: 0.8, color: Math.random() < 0.5 ? E.color : E.light });
        }
      });
    }

    // weapon imbues (flaming sword...) and shields
    const tnow = performance.now();
    for (const [id, im] of this.imbues) {
      if (tnow > im.until) { this.imbues.delete(id); continue; }
      const pl = players.get(id);
      if (!pl || pl.dead) continue;
      const side = [0, -1, 1, 0][pl.face ?? 0], hx = pl.x + side * 14 + (pl.face === 0 ? 10 : pl.face === 3 ? -10 : 0), hy = pl.y - 26;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(r.glowSprite(im.E.color), hx - 22, hy - 26, 44, 44);
      ctx.globalCompositeOperation = 'source-over';
      for (let j = 0; j < 3; j++) r.particles.push({ kind: 'spark', x: hx + rand(-6, 6), y: hy + rand(-14, 6), vx: rand(-15, 15), vy: rand(-90, -40), life: 0.4, max: 0.5, color: Math.random() < 0.5 ? im.E.color : im.E.light });
    }
    for (const [id, sh] of this.shields) {
      if (tnow > sh.until) { this.shields.delete(id); continue; }
      const pl = players.get(id);
      if (!pl || pl.dead) continue;
      sh.t += dt;
      ctx.save(); ctx.globalAlpha = 0.35 + Math.sin(sh.t * 6) * 0.08;
      ctx.fillStyle = rgba(sh.E.color, 0.25); ctx.strokeStyle = sh.E.light; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(pl.x, pl.y - 22, 22, 30, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // status effects on creatures and players
    for (const c of [...(scene.creeps || []), ...(scene.players || [])]) {
      if (!(c.burn || c.chill || c.shock || c.poison || c.curse || c.root || c.silence || c.fear || c.blind || c.frozenSt) || c.dead) continue;
      const sc = (c.kind && CREEPS[c.kind]?.scale) || 1, h = 30 * sc;
      if (c.root) drawEntangled(ctx, c.x, c.y, sc, t0 + (c.id || 0));
      if (c.frozenSt) {
        ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = '#bff4ff'; ctx.strokeStyle = '#5fc8e8'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(c.x - 14, c.y + 2); ctx.lineTo(c.x - 16, c.y - 44); ctx.lineTo(c.x - 4, c.y - 54); ctx.lineTo(c.x + 14, c.y - 46); ctx.lineTo(c.x + 15, c.y + 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      if (c.silence || c.fear) {
        ctx.font = '16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(c.silence ? '🔇' : '😱', c.x + (c.fear ? Math.sin(t0 * 30) * 2 : 0), c.y - h - 26 + Math.sin(t0 * 4) * 2);
      }
      if (c.blind) {
        ctx.save(); ctx.globalAlpha = 0.5;
        for (let k = 0; k < 3; k++) ctx.drawImage(r.glowSprite('#c8c0d8'), c.x - 18 + Math.sin(t0 * 2 + k * 2) * 8, c.y - h - 10 + k * 4, 36, 18);
        ctx.restore();
      }
      if (c.burn && Math.random() < dt * 25) r.particles.push({ kind: 'spark', x: c.x + rand(-10, 10) * sc, y: c.y - rand(0, h), vx: rand(-10, 10), vy: rand(-90, -40), life: 0.5, max: 0.6, color: Math.random() < 0.5 ? '#ff8a3c' : '#ffe08a' });
      if (c.poison && Math.random() < dt * 10) r.particles.push({ kind: 'spark', x: c.x + rand(-10, 10) * sc, y: c.y - rand(0, h), vx: 0, vy: -25, life: 0.8, max: 0.8, color: '#7cff5a' });
      if (c.chill) {
        ctx.save(); ctx.translate(c.x, c.y); ctx.scale(1, 0.4);
        ctx.strokeStyle = 'rgba(160,230,255,0.8)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 16 * sc, 0, TAU); ctx.stroke(); ctx.restore();
        if (Math.random() < dt * 8) r.particles.push({ kind: 'spark', x: c.x + rand(-12, 12) * sc, y: c.y - h - 6, vx: rand(-6, 6), vy: 30, life: 0.8, max: 0.8, color: '#ffffff' });
      }
      if (c.shock && Math.random() < dt * 10) { ctx.strokeStyle = 'rgba(255,245,150,0.95)'; ctx.lineWidth = 1.5; const x0 = c.x + rand(-12, 12) * sc, y0 = c.y - rand(0, h); lightningPath(ctx, x0, y0, x0 + rand(-14, 14), y0 + rand(-14, 14), 4); ctx.stroke(); }
      if (c.curse) { ctx.save(); ctx.translate(c.x, c.y - h - 14); ctx.rotate(t0 * 3); ctx.fillStyle = 'rgba(165,90,255,0.85)'; for (let k = 0; k < 3; k++) { ctx.rotate(TAU / 3); ctx.beginPath(); ctx.arc(6, 0, 2.5, 0, TAU); ctx.fill(); } ctx.restore(); }
    }

    // cast circles under casters
    for (const [id, c] of this.casts) {
      c.t += dt;
      const cr = byId.get(id);
      if (cr) { c.x = cr.x; c.y = cr.y; }
      if (c.t > c.d + 0.25) { this.casts.delete(id); continue; }
      const E = elc(c.el) || ELEMENTS.arcane;
      const k = Math.min(1, c.t / c.d), R = (c.big ? 34 : 26) * (cr ? CREEPS[cr.kind]?.scale || 1 : 1);
      ctx.save(); ctx.translate(c.x, c.y + 2); ctx.scale(1, 0.5);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(E.color, 0.9); ctx.lineWidth = 2.5;
      ctx.rotate(c.t * 4);
      ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU * k); ctx.stroke();
      ctx.rotate(-c.t * 8);
      ctx.strokeStyle = rgba(E.light, 0.8); ctx.lineWidth = 1.5;
      ctx.beginPath(); for (let j = 0; j < 6; j++) { const a = (j / 6) * TAU; ctx.lineTo(Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7); } ctx.closePath(); ctx.stroke();
      ctx.restore();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.6 + k * 0.4;
      ctx.drawImage(r.glowSprite(E.color), c.x - 18 - k * 10, c.y - 46 - k * 10, 36 + k * 20, 36 + k * 20);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      if (Math.random() < dt * 40) { const a = Math.random() * TAU; r.particles.push({ kind: 'spark', x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R * 0.5, vx: -Math.cos(a) * 30, vy: -50, life: 0.5, max: 0.5, color: E.light }); }
      if (c.big && c.t < 1.2) {
        const s = r.worldToScreen(c.x, c.y - 62);
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.font = '700 13px Pixelify, monospace'; ctx.textAlign = 'center';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20,10,20,.85)'; ctx.strokeText(c.n, s.x, s.y);
        ctx.fillStyle = E.color; ctx.fillText(c.n, s.x, s.y);
        ctx.restore();
      }
    }

    // danger zones: outline + fill that grows until it goes off
    for (const h of this.tele.values()) {
      h.t += dt;
      const k = Math.min(1, h.t / h.d);
      const warn = h.col === 'warn';
      const E = warn ? { color: '#ffaa3c' } : elc(h.col) || RED;
      const fill = (a) => rgba(E.color, a);
      ctx.save();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = fill(0.95);
      if (h.shape === 'circle') {
        ctx.translate(h.x, h.y); ctx.scale(1, 0.7);
        ctx.fillStyle = fill(0.13);
        ctx.beginPath(); ctx.arc(0, 0, h.r, 0, TAU); if (h.inner) ctx.arc(0, 0, h.inner, 0, TAU, true); ctx.fill('evenodd');
        ctx.fillStyle = fill(0.2 + 0.22 * k);
        ctx.beginPath(); ctx.arc(0, 0, Math.max(h.inner || 0, h.r * k), 0, TAU); if (h.inner) ctx.arc(0, 0, h.inner, 0, TAU, true); ctx.fill('evenodd');
        ctx.beginPath(); ctx.arc(0, 0, h.r, 0, TAU); ctx.stroke();
        if (h.inner) { ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(0, 0, h.inner, 0, TAU); ctx.stroke(); }
      } else if (h.shape === 'cone') {
        ctx.translate(h.x, h.y); ctx.rotate(h.ang);
        ctx.fillStyle = fill(0.13);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, h.len, -h.arc / 2, h.arc / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = fill(0.2 + 0.22 * k);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, h.len * k, -h.arc / 2, h.arc / 2); ctx.closePath(); ctx.fill();
      } else if (h.shape === 'line') {
        ctx.translate(h.x, h.y); ctx.rotate(h.ang);
        ctx.fillStyle = fill(0.13);
        ctx.fillRect(0, -h.w / 2, h.len, h.w); ctx.strokeRect(0, -h.w / 2, h.len, h.w);
        ctx.fillStyle = fill(0.2 + 0.22 * k);
        ctx.fillRect(0, -h.w / 2, h.len * k, h.w);
        ctx.strokeStyle = fill(0.6); ctx.lineWidth = 3;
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
      const E = elc(P.el) || RED;
      if (P.phys) { this.drawPhysShot(ctx, p, P, E, r); continue; }
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(r.glowSprite(E.color), p.x - P.size * 4, p.y - P.size * 4, P.size * 8, P.size * 8);
      ctx.globalCompositeOperation = 'source-over';
      if (P.acid) {
        ctx.fillStyle = '#a8ff6a'; ctx.strokeStyle = '#2f6a1e'; ctx.lineWidth = 1.5;
        const wob = Math.sin(p.t * 30) * 1.2;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 5 + wob, 4 - wob * 0.5, Math.atan2(p.vy, p.vx), 0, TAU); ctx.fill(); ctx.stroke();
        if (Math.random() < 0.4) r.particles.push({ kind: 'spark', x: p.x, y: p.y, vx: rand(-10, 10), vy: 30, life: 0.4, max: 0.4, color: '#7cff5a' });
        continue;
      }
      if (P.dart) {
        const a = Math.atan2(p.vy, p.vx);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
        ctx.fillStyle = E.light; ctx.strokeStyle = '#3e2731'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-7, -3.5); ctx.lineTo(-7, 3.5); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      } else if (P.web) {
        ctx.strokeStyle = 'rgba(245,245,255,0.9)'; ctx.lineWidth = 1;
        for (let j = 0; j < 4; j++) { const a2 = j * Math.PI / 4; ctx.beginPath(); ctx.moveTo(p.x - Math.cos(a2) * 7, p.y - Math.sin(a2) * 7); ctx.lineTo(p.x + Math.cos(a2) * 7, p.y + Math.sin(a2) * 7); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.stroke();
      } else if (P.spark) {
        ctx.strokeStyle = E.light; ctx.lineWidth = 1.5;
        for (let j = 0; j < 3; j++) { lightningPath(ctx, p.x, p.y, p.x + rand(-12, 12), p.y + rand(-12, 12), 3); ctx.stroke(); }
      } else {
        ctx.fillStyle = E.light; ctx.beginPath(); ctx.arc(p.x, p.y, P.size * 0.7, 0, TAU); ctx.fill();
      }
      if (Math.random() < 0.7) r.particles.push({ kind: 'spark', x: p.x, y: p.y, vx: -p.vx * 0.12 + rand(-15, 15), vy: -p.vy * 0.12 + rand(-15, 15), life: 0.35, max: 0.45, color: Math.random() < 0.5 ? E.color : E.light });
    }

    // bursts and the rest
    for (let i = this.misc.length - 1; i >= 0; i--) {
      const e = this.misc[i];
      e.t += dt;
      switch (e.k) {
        case 'boom': {
          if (e.t > 0.45) { this.misc.splice(i, 1); break; }
          const k = e.t / 0.45, E = e.E;
          if (e.spike) {
            // ice spike / stalagmite
            ctx.fillStyle = rgba(E.light, 1 - k); ctx.strokeStyle = rgba(E.color, 1 - k); ctx.lineWidth = 2;
            const h = 34 * Math.min(1, e.t * 10);
            ctx.beginPath(); ctx.moveTo(e.x - 9, e.y); ctx.lineTo(e.x, e.y - h); ctx.lineTo(e.x + 9, e.y); ctx.closePath(); ctx.fill(); ctx.stroke();
            break;
          }
          ctx.save(); ctx.translate(e.x, e.y); ctx.scale(1, 0.7);
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = rgba(E.color, 0.35 * (1 - k));
          ctx.beginPath(); ctx.arc(0, 0, (e.shape === 'circle' ? e.r : 50) * (0.6 + k * 0.4), 0, TAU); ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = rgba(E.light, 1 - k); ctx.lineWidth = 6 * (1 - k) + 1;
          ctx.beginPath(); ctx.arc(0, 0, (e.shape === 'circle' ? e.r : 50) * (0.8 + k * 0.35), 0, TAU); ctx.stroke();
          ctx.restore();
          break;
        }
        case 'zap': {
          if (e.t > 0.35) { this.misc.splice(i, 1); break; }
          ctx.globalCompositeOperation = 'lighter';
          for (let w = 0; w < 2; w++) {
            ctx.strokeStyle = w ? 'rgba(255,255,255,.95)' : 'rgba(255,240,120,.7)'; ctx.lineWidth = w ? 1.5 : 5;
            for (let j = 1; j < e.pts.length; j++) { lightningPath(ctx, e.pts[j - 1][0], e.pts[j - 1][1], e.pts[j][0], e.pts[j][1], 10); ctx.stroke(); }
          }
          for (const [x, y] of e.pts) ctx.drawImage(r.glowSprite('#fff27a'), x - 30, y - 30, 60, 60);
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'fall': {
          if (e.t > e.d + 0.35) { this.misc.splice(i, 1); break; }
          if (e.kind === 'meteor' && e.t < e.d) {
            const k = e.t / e.d, x = e.x + (1 - k) * 200, y = e.y - (1 - k) * 380;
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(r.glowSprite('#ff6a2a'), x - 40, y - 40, 80, 80);
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = '#5a3a30'; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
            ctx.fillStyle = '#ffcf6a'; ctx.beginPath(); ctx.arc(x - 2, y + 2, 5, 0, TAU); ctx.fill();
            r.particles.push({ kind: 'spark', x: x + rand(-5, 5), y: y + rand(-5, 5), vx: rand(30, 80), vy: rand(-120, -60), life: 0.4, max: 0.5, color: '#ff9a3c' });
          } else if (e.kind === 'bolt' && e.t >= e.d - 0.05 && e.t < e.d + 0.25) {
            ctx.globalCompositeOperation = 'lighter';
            for (let w = 0; w < 2; w++) { ctx.strokeStyle = w ? '#ffffff' : 'rgba(255,240,120,.8)'; ctx.lineWidth = w ? 2 : 7; lightningPath(ctx, e.x + rand(-30, 30), e.y - 420, e.x, e.y, 16); ctx.stroke(); }
            ctx.drawImage(r.glowSprite('#fff27a'), e.x - 70, e.y - 50, 140, 100);
            ctx.globalCompositeOperation = 'source-over';
            if (!e.flashed) { e.flashed = true; r.shake(5); r.flash = 0.15; }
          }
          break;
        }
        case 'beam': {
          if (e.t > e.d) { this.misc.splice(i, 1); break; }
          const src = byId.get(e.id), dst = players.get(e.pid);
          if (!src || !dst) break;
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = rgba(e.E.color, 0.8); ctx.lineWidth = 5 + Math.sin(e.t * 30) * 2;
          ctx.beginPath(); ctx.moveTo(dst.x, dst.y - 22);
          ctx.quadraticCurveTo((src.x + dst.x) / 2 + Math.sin(e.t * 12) * 20, (src.y + dst.y) / 2 - 40, src.x, src.y - 24); ctx.stroke();
          ctx.strokeStyle = rgba(e.E.light, 0.9); ctx.lineWidth = 1.5; ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          if (Math.random() < 0.6) { const k = Math.random(); r.particles.push({ kind: 'spark', x: dst.x + (src.x - dst.x) * k, y: dst.y - 22 + (src.y - dst.y) * k - Math.sin(k * Math.PI) * 30, vx: (src.x - dst.x) * 0.6, vy: (src.y - dst.y) * 0.6, life: 0.3, max: 0.3, color: e.E.color }); }
          break;
        }
        case 'buff': {
          if (e.t > 0.8) { this.misc.splice(i, 1); break; }
          const k = e.t / 0.8;
          const src = byId.get(e.id) || e;
          ctx.globalCompositeOperation = 'lighter';
          for (const id of e.ids) {
            const m = byId.get(id);
            if (!m) continue;
            ctx.strokeStyle = rgba(e.E.color, 1 - k); ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(src.x, src.y - 24); ctx.lineTo(m.x, m.y - 20); ctx.stroke();
            ctx.globalAlpha = 1 - k;
            ctx.drawImage(r.glowSprite(e.E.color), m.x - 24, m.y - 44, 48, 48);
            ctx.globalAlpha = 1;
            if (Math.random() < 0.4) r.particles.push({ kind: 'spark', x: m.x + rand(-10, 10), y: m.y - rand(0, 30), vx: 0, vy: -70, life: 0.6, max: 0.6, color: e.kind === 'heal' ? '#7cff8a' : e.E.light });
          }
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'nova': {
          if (e.t > 0.5) { this.misc.splice(i, 1); break; }
          const k = e.t / 0.5;
          ctx.save(); ctx.translate(e.x, e.y); ctx.scale(1, 0.6);
          ctx.strokeStyle = rgba(e.E.light, 1 - k); ctx.lineWidth = 8 * (1 - k) + 1;
          ctx.beginPath(); ctx.arc(0, 0, 20 + k * 140, 0, TAU); ctx.stroke();
          ctx.restore();
          break;
        }
        case 'summon': case 'blink': {
          if (e.t > 0.7) { this.misc.splice(i, 1); break; }
          const k = e.t / 0.7;
          if (e.k === 'summon') {
            ctx.save(); ctx.translate(e.x, e.y); ctx.scale(1, 0.45); ctx.rotate(e.t * 6);
            ctx.strokeStyle = rgba(e.E.color, 1 - k); ctx.lineWidth = 3;
            ctx.beginPath(); for (let j = 0; j <= 5; j++) { const a = (j * 2 / 5) * TAU; ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 26); } ctx.stroke();
            ctx.restore();
          }
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 1 - k;
          ctx.drawImage(r.glowSprite(e.E.color), e.x - 40, e.y - 64, 80, 80);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          if (!e.init) { e.init = true; for (let j = 0; j < 18; j++) r.particles.push({ kind: 'spark', x: e.x + rand(-14, 14), y: e.y + rand(-6, 6), vx: rand(-25, 25), vy: rand(-150, -40), life: 0.7, max: 0.7, color: Math.random() < 0.5 ? e.E.color : e.E.light }); }
          break;
        }
        case 'die': {
          if (e.t > 0.5) { this.misc.splice(i, 1); break; }
          const k = e.t / 0.5;
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 1 - k;
          const s = e.big ? 140 : 70;
          ctx.drawImage(r.glowSprite(e.col), e.x - s / 2, e.y - s / 2, s, s);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = rgba(e.col.length === 7 ? e.col : '#ffffff', 1 - k); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(e.x, e.y, 8 + k * (e.big ? 70 : 34), 0, TAU); ctx.stroke();
          break;
        }
        case 'loot': {
          if (e.t > 4) { this.misc.splice(i, 1); break; }
          const fade = Math.min(1, (4 - e.t) / 0.8, e.t / 0.15);
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createLinearGradient(e.x, e.y - 260, e.x, e.y);
          g.addColorStop(0, rgba(e.col, 0)); g.addColorStop(1, rgba(e.col, 0.7 * fade));
          ctx.fillStyle = g;
          const w = 10 + Math.sin(e.t * 8) * 2;
          ctx.fillRect(e.x - w / 2, e.y - 260, w, 260);
          ctx.globalAlpha = fade;
          ctx.drawImage(r.glowSprite(e.col), e.x - 30, e.y - 24, 60, 40);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          if (Math.random() < 0.3) r.particles.push({ kind: 'spark', x: e.x + rand(-6, 6), y: e.y - rand(0, 40), vx: 0, vy: -90, life: 0.8, max: 0.8, color: e.col });
          break;
        }
        case 'r_bolt': case 'r_pierce': {
          const len = Math.hypot(e.ax - e.x, e.ay - e.y) || 1;
          const sp = e.k === 'r_pierce' ? 950 : 720, fly = len / sp;
          if (e.t < fly) {
            const k = e.t / fly, x = e.x + (e.ax - e.x) * k, y = e.y + (e.ay - e.y) * k;
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(r.glowSprite(e.E.color), x - 22, y - 22, 44, 44);
            ctx.globalCompositeOperation = 'source-over';
            const a = Math.atan2(e.ay - e.y, e.ax - e.x);
            ctx.save(); ctx.translate(x, y); ctx.rotate(a);
            ctx.fillStyle = e.E.light;
            if (e.k === 'r_pierce') { ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-10, -4); ctx.lineTo(-10, 4); ctx.closePath(); ctx.fill(); }
            else { ctx.beginPath(); ctx.ellipse(0, 0, 8, 4, 0, 0, TAU); ctx.fill(); }
            ctx.restore();
            for (let j = 0; j < 2; j++) r.particles.push({ kind: 'spark', x: x + rand(-3, 3), y: y + rand(-3, 3), vx: -Math.cos(a) * 60 + rand(-20, 20), vy: -Math.sin(a) * 60 + rand(-20, 20), life: 0.35, max: 0.4, color: Math.random() < 0.5 ? e.E.color : e.E.light });
          } else if (!e.done) {
            e.done = true;
            if (e.hit !== 0) for (let j = 0; j < 16; j++) { const a = Math.random() * TAU, sp2 = rand(60, 200); r.particles.push({ kind: 'spark', x: e.ax, y: e.ay, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2, life: 0.4, max: 0.5, color: e.E.color }); }
          } else if (e.t > fly + 0.1) this.misc.splice(i, 1);
          break;
        }
        case 'r_chain': {
          if (e.t > 0.4) { this.misc.splice(i, 1); break; }
          ctx.globalCompositeOperation = 'lighter';
          for (let w = 0; w < 2; w++) {
            ctx.strokeStyle = w ? '#ffffff' : rgba(e.E.color, 0.8); ctx.lineWidth = w ? 1.5 : 6;
            for (let j = 1; j < e.pts.length; j++) { lightningPath(ctx, e.pts[j - 1][0], e.pts[j - 1][1], e.pts[j][0], e.pts[j][1], 12); ctx.stroke(); }
          }
          for (const [x, y] of e.pts) ctx.drawImage(r.glowSprite(e.E.color), x - 26, y - 26, 52, 52);
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'r_vortex': {
          // spiral arms swirling into the centre, particles sucked inward
          const D = 0.9;
          if (e.t > D) { this.misc.splice(i, 1); break; }
          const k = e.t / D, cx = e.tx ?? e.x, cy = (e.ty ?? e.y) + 6;
          ctx.save(); ctx.translate(cx, cy); ctx.scale(1, 0.6);
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = rgba(e.E.color, 0.9 * (1 - k * 0.6)); ctx.lineWidth = 4;
          for (let arm = 0; arm < 4; arm++) {
            ctx.beginPath();
            for (let s = 0; s <= 24; s++) {
              const f = s / 24, rr = e.r * (1 - k * 0.7) * (1 - f), a = arm * (TAU / 4) + f * 5 + e.t * 9;
              if (s === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
            }
            ctx.stroke();
          }
          ctx.drawImage(r.glowSprite(e.E.color), -30, -30, 60, 60);
          ctx.restore();
          for (let j = 0; j < 5; j++) { const a = Math.random() * TAU, rr = e.r * (0.6 + Math.random() * 0.4); r.particles.push({ kind: 'spark', x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr * 0.6, vx: -Math.cos(a) * rr * 1.6, vy: -Math.sin(a) * rr, life: 0.5, max: 0.5, color: Math.random() < 0.5 ? e.E.color : e.E.light }); }
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'r_mend': { // a golden ring spreading out, and a glow rising from everyone it heals
          const D = 0.9;
          if (e.t > D) { this.misc.splice(i, 1); break; }
          const k = e.t / D;
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          ctx.translate(e.x, e.y + 10); ctx.scale(1, 0.6);
          ctx.strokeStyle = rgba('#ffe27a', (1 - k) * 0.9); ctx.lineWidth = 6 * (1 - k) + 2;
          ctx.beginPath(); ctx.arc(0, 0, e.r * (0.15 + k * 0.85), 0, TAU); ctx.stroke();
          ctx.restore(); ctx.save(); ctx.globalCompositeOperation = 'lighter';
          for (const id of e.ids || []) {
            const pl = players.get(id); if (!pl) continue;
            ctx.globalAlpha = 1 - k;
            ctx.drawImage(r.glowSprite('#fff0a0'), pl.x - 26, pl.y - 48, 52, 52);
            if (Math.random() < 0.5) r.particles.push({ kind: 'spark', x: pl.x + rand(-12, 12), y: pl.y - rand(0, 30), vx: 0, vy: -80, life: 0.7, max: 0.7, color: Math.random() < 0.5 ? '#7cff8a' : '#ffe27a' });
          }
          ctx.restore();
          break;
        }
        case 'r_nova': case 'r_field': {
          const D = 0.55;
          if (e.t > D) { this.misc.splice(i, 1); break; }
          const k = e.t / D, inward = e.k === 'r_field';
          const R = inward ? e.r * (1 - k * 0.8) : e.r * (0.2 + k * 0.8);
          ctx.save(); ctx.translate(e.x, e.y + 10); ctx.scale(1, 0.6);
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = rgba(e.E.color, 1 - k); ctx.lineWidth = 12 * (1 - k) + 2;
          if (inward) { lightningPath(ctx, -R, 0, R, 0, 0); for (let j = 0; j < 10; j++) { const a = (j / 10) * TAU; lightningPath(ctx, Math.cos(a) * R, Math.sin(a) * R, Math.cos(a + 0.6) * R, Math.sin(a + 0.6) * R, 6); ctx.stroke(); } }
          else { ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke(); }
          ctx.restore();
          if (!inward) for (let j = 0; j < 6; j++) { const a = Math.random() * TAU; r.particles.push({ kind: 'spark', x: e.x + Math.cos(a) * R, y: e.y + 10 + Math.sin(a) * R * 0.6, vx: Math.cos(a) * 40, vy: -60, life: 0.5, max: 0.5, color: Math.random() < 0.5 ? e.E.color : e.E.light }); }
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'r_line': {
          const D = 0.9;
          if (e.t > D) { this.misc.splice(i, 1); break; }
          for (let j = 1; j <= e.n; j++) {
            const appear = j * 0.04;
            if (e.t < appear) continue;
            const kk = Math.min(1, (e.t - appear) * 8), fade = Math.max(0, 1 - (e.t - appear - 0.35) / 0.4);
            const x = e.x + (e.ax - e.x) * (j / e.n), y = e.y + 10 + (e.ay - e.y - 10) * (j / e.n);
            const hgt = 38 * kk;
            ctx.fillStyle = rgba(e.E.light, fade); ctx.strokeStyle = rgba(e.E.color, fade); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.lineTo(x - 2, y - hgt); ctx.lineTo(x + 3, y - hgt * 0.6); ctx.lineTo(x + 10, y); ctx.closePath(); ctx.fill(); ctx.stroke();
            if (!e[`s${j}`]) { e[`s${j}`] = 1; for (let q = 0; q < 4; q++) r.particles.push({ kind: 'spark', x, y, vx: rand(-60, 60), vy: rand(-120, -40), life: 0.4, max: 0.5, color: e.E.light }); }
          }
          break;
        }
        case 'r_smite': {
          const D = 0.7;
          if (e.t > D) { this.misc.splice(i, 1); break; }
          const k = e.t / D;
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createLinearGradient(e.ax, e.ay - 400, e.ax, e.ay);
          g.addColorStop(0, rgba(e.E.light, 0)); g.addColorStop(1, rgba(e.E.light, 0.9 * (1 - k)));
          ctx.fillStyle = g;
          const w = e.r * (k < 0.3 ? k / 0.3 : 1) * 0.9;
          ctx.fillRect(e.ax - w / 2, e.ay - 400, w, 400);
          ctx.drawImage(r.glowSprite(e.E.color), e.ax - e.r * 1.6, e.ay - e.r, e.r * 3.2, e.r * 2);
          ctx.globalCompositeOperation = 'source-over';
          if (!e.boomed && e.t > 0.25) { e.boomed = true; r.shake(5); for (let j = 0; j < 30; j++) { const a = Math.random() * TAU, sp2 = rand(60, 220); r.particles.push({ kind: 'spark', x: e.ax, y: e.ay, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2 * 0.6 - 40, life: 0.6, max: 0.7, color: Math.random() < 0.5 ? '#fff6c0' : '#ffd23f' }); } }
          break;
        }
        case 'r_beam': {
          if (e.t > 0.6) { this.misc.splice(i, 1); break; }
          const src = players.get(e.id) || { x: e.x, y: e.y + 18 }, dst = byId.get(e.cid) || players.get(e.pid2) || { x: e.ax, y: e.ay + 16 };
          const k = e.t / 0.6;
          ctx.globalCompositeOperation = 'lighter';
          for (let w = 0; w < 2; w++) {
            ctx.strokeStyle = w ? rgba(e.E.light, 1 - k) : rgba(e.E.color, 0.8 * (1 - k)); ctx.lineWidth = w ? 2 : 8;
            ctx.beginPath(); ctx.moveTo(dst.x, dst.y - 16);
            ctx.bezierCurveTo(dst.x, dst.y - 60, src.x, src.y - 70, src.x, src.y - 22); ctx.stroke();
          }
          ctx.globalCompositeOperation = 'source-over';
          for (let j = 0; j < 2; j++) { const q = Math.random(); r.particles.push({ kind: 'spark', x: dst.x + (src.x - dst.x) * q, y: dst.y - 16 + (src.y - dst.y) * q - Math.sin(q * Math.PI) * 40, vx: (src.x - dst.x), vy: (src.y - dst.y), life: 0.25, max: 0.3, color: '#ff4f9a' }); }
          break;
        }
        case 'r_detonate': {
          if (e.t > 0.6) { this.misc.splice(i, 1); break; }
          const k = e.t / 0.6;
          ctx.globalCompositeOperation = 'lighter';
          for (const [x, y, n] of e.pops || []) {
            const R = 30 + n * 10;
            ctx.globalAlpha = 1 - k;
            ctx.drawImage(r.glowSprite('#7cff5a'), x - R * 1.4, y - R * 1.4, R * 2.8, R * 2.8);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = rgba('#d8ffb0', 1 - k); ctx.lineWidth = 4;
            ctx.beginPath(); ctx.arc(x, y, R * (0.4 + k), 0, TAU); ctx.stroke();
            if (!e.init) for (let j = 0; j < 14 + n * 4; j++) { const a = Math.random() * TAU, sp2 = rand(60, 200); r.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2, life: 0.6, max: 0.6, color: Math.random() < 0.5 ? '#7cff5a' : '#2a8a36' }); }
          }
          e.init = true;
          ctx.globalCompositeOperation = 'source-over';
          if (k < 0.05) r.shake(4);
          break;
        }
        case 'r_orb': {
          if (e.t > e.dur) { this.misc.splice(i, 1); break; }
          const k = e.t / e.dur, x = e.x + (e.ax - e.x) * k, y = e.y + (e.ay - e.y) * k;
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(r.glowSprite(e.E.color), x - 40, y - 40, 80, 80);
          ctx.globalCompositeOperation = 'source-over';
          ctx.save(); ctx.translate(x, y); ctx.rotate(e.t * 8);
          ctx.fillStyle = e.E.light; ctx.strokeStyle = e.E.color; ctx.lineWidth = 2;
          ctx.beginPath(); for (let j = 0; j < 8; j++) { const a = (j / 8) * TAU, rr = j % 2 ? 6 : 13; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.restore();
          for (let j = 0; j < 3; j++) { const a = Math.random() * TAU; r.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, life: 0.3, max: 0.3, color: Math.random() < 0.5 ? e.E.light : '#ffffff' }); }
          break;
        }
        case 'r_step': {
          if (e.t > 0.5) { this.misc.splice(i, 1); break; }
          const k = e.t / 0.5;
          ctx.globalCompositeOperation = 'lighter';
          for (const [x, y] of [[e.x, e.y + 18], [e.ax, e.ay]]) { ctx.globalAlpha = 1 - k; ctx.drawImage(r.glowSprite('#a55aff'), x - 34, y - 54, 68, 68); }
          ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
          if (!e.init) { e.init = true; for (let j = 0; j < 24; j++) { const q = Math.random(); r.particles.push({ kind: 'spark', x: e.x + (e.ax - e.x) * q, y: e.y + 18 + (e.ay - e.y - 18) * q - 20, vx: rand(-20, 20), vy: rand(-60, -10), life: 0.6, max: 0.6, color: Math.random() < 0.5 ? '#a55aff' : '#2a1040' }); } }
          break;
        }
        case 'r_missiles': {
          if (e.t > 0.9) { this.misc.splice(i, 1); break; }
          e.pts.forEach(([x, y], j) => {
            const k = Math.min(1, Math.max(0, (e.t - j * 0.07) / 0.3));
            if (k <= 0 || k >= 1) return;
            const side = (j % 2 ? 1 : -1) * (40 + j * 8);
            const mx = (e.x + x) / 2 - (y - e.y) * side / 300, my = (e.y + y) / 2 + (x - e.x) * side / 300 - 40;
            const px = (1 - k) * (1 - k) * e.x + 2 * (1 - k) * k * mx + k * k * x, py = (1 - k) * (1 - k) * e.y + 2 * (1 - k) * k * my + k * k * y;
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(r.glowSprite('#ff5ad8'), px - 14, py - 14, 28, 28);
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = '#ffe0f8'; ctx.beginPath(); ctx.arc(px, py, 3, 0, TAU); ctx.fill();
            r.particles.push({ kind: 'spark', x: px, y: py, vx: 0, vy: 0, life: 0.25, max: 0.25, color: '#ff5ad8' });
          });
          break;
        }
        case 'r_storm': {
          const D = 0.2 + e.n * 0.15 + 0.4;
          if (e.t > D) { this.misc.splice(i, 1); break; }
          ctx.save(); ctx.translate(e.ax, e.ay); ctx.scale(1, 0.6);
          ctx.strokeStyle = rgba(e.E.color, 0.8); ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.lineDashOffset = -e.t * 60;
          ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.stroke();
          ctx.fillStyle = rgba('#2a2a4a', 0.25); ctx.beginPath(); ctx.arc(0, 0, e.r, 0, TAU); ctx.fill();
          ctx.restore();
          break;
        }
        default: this.misc.splice(i, 1);
      }
    }
  }
}

// Entangled: thick pixel vines burst out of cracked earth and coil up around the legs; the part of
// each coil behind the legs is darker, so they read as wrapped around. Trembles as you struggle.
function drawEntangled(ctx, x, y, sc, t) {
  const B = Math.max(2, Math.round(2 * sc)); // chunky pixels
  const px = (X, Y, col, w = B, h = B) => { ctx.fillStyle = col; ctx.fillRect(Math.round(X), Math.round(Y), w, h); };
  const shake = Math.sin(t * 38) * 0.8;
  ctx.save();
  ctx.translate(x + shake, y);
  // cracked earth under the feet
  ctx.fillStyle = 'rgba(58,40,24,0.85)'; ctx.beginPath(); ctx.ellipse(0, 1, 17 * sc, 5.5 * sc, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(96,70,42,0.9)'; ctx.beginPath(); ctx.ellipse(0, 0, 12 * sc, 3.5 * sc, 0, 0, Math.PI * 2); ctx.fill();
  for (let k = 0; k < 6; k++) { const a = k * 1.05 + 0.3; px(Math.cos(a) * 15 * sc, Math.sin(a) * 5 * sc, '#2a1c10', B, 1); px(Math.cos(a) * 18 * sc, Math.sin(a) * 6 * sc + 1, '#2a1c10', 1, 1); }
  // the vines: each starts at the edge of the patch and spirals up around the legs
  const V = 5;
  for (let pass = 0; pass < 2; pass++) { // 0 = the parts behind the legs, 1 = in front
    for (let k = 0; k < V; k++) {
      const a0 = (k / V) * Math.PI * 2 + 0.4, H = (16 + (k % 3) * 5) * sc, turns = 1.15 + (k % 2) * 0.3;
      for (let i = 0; i <= 22; i++) {
        const s = i / 22, a = a0 + s * turns * Math.PI * 2 + Math.sin(t * 2 + k) * 0.08;
        const R = (13 - s * 6) * sc, front = Math.sin(a) > 0;
        if ((pass === 1) !== front) continue;
        const vx = Math.cos(a) * R, vy = Math.sin(a) * R * 0.32 - s * H;
        px(vx - B / 2, vy - B / 2, front ? (i % 4 < 2 ? '#3f8a2a' : '#4f9e30') : '#24501a');
        if (front && i % 4 === 0) px(vx - B / 2, vy - B / 2 - 1, '#7cd65a', B, 1); // light catching the stem
        if (front && i % 7 === 3) { // a leaf, fluttering
          const lf = Math.sin(t * 6 + k * 2 + i) > 0 ? 1 : 0;
          px(vx + (Math.cos(a) > 0 ? B : -2 * B), vy - B - lf, '#6cc84a', B * 2, B);
          px(vx + (Math.cos(a) > 0 ? B : -2 * B), vy - lf, '#3f8a2a', B, 1);
        }
        if (front && i === 22) px(vx - 1, vy - B - 1, '#a8e070', 2, 2); // curled tip
      }
    }
  }
  ctx.restore();
}
