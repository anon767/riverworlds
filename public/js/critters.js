// Harmless critters: chickens pecking in the gardens, sparrows hopping about the plazas that
// flutter off when you come close and come back later. Purely decorative and client-side.
import { TILE } from '/shared/catalog.js';

const rand = (a, b) => a + Math.random() * (b - a);

export class Critters {
  constructor() { this.list = []; this.made = false; }

  // places (in tiles): Riverhub's garden and plaza, and each town's
  init(towns) {
    this.made = true;
    const add = (kind, area, n) => {
      for (let i = 0; i < n; i++) {
        const x = rand(area[0], area[2]) * TILE, y = rand(area[1], area[3]) * TILE;
        this.list.push({ kind, area, x, y, hx: x, hy: y, tx: x, ty: y, face: Math.random() < 0.5 ? -1 : 1, t: rand(0, 4), state: 'idle', peck: 0, seed: Math.random() * 10, alpha: 1, z: 0 });
      }
    };
    add('chicken', [-11.3, 3, -6.7, 6.6], 4); // Riverhub's fenced vegetable garden
    add('bird', [-6, -4, 6, 0.4], 5); // the plaza
    add('bird', [-3, 3.6, 3, 5], 2);
    for (const t of towns || []) {
      add('chicken', [t.x - 8.6, t.y + 4.4, t.x - 5.4, t.y + 7.8], 2); // a town's meadow patch
      add('bird', [t.x - 4, t.y - 3, t.x + 4, t.y + 1], 3);
    }
  }

  step(dt, me) {
    for (const c of this.list) {
      c.t -= dt;
      const near = Math.hypot(me.x - c.x, me.y - c.y);
      if (c.kind === 'chicken') {
        if (near < 34 && c.state !== 'run') { // startled: scurry away
          const a = Math.atan2(c.y - me.y, c.x - me.x);
          c.tx = Math.min(c.area[2] * TILE, Math.max(c.area[0] * TILE, c.x + Math.cos(a) * 46));
          c.ty = Math.min(c.area[3] * TILE, Math.max(c.area[1] * TILE, c.y + Math.sin(a) * 46));
          c.state = 'run'; c.t = 0.8;
        }
        if (c.t <= 0) {
          if (Math.random() < 0.55) { c.state = 'peck'; c.t = rand(1, 2.6); }
          else { c.state = 'walk'; c.t = rand(1.2, 3); c.tx = rand(c.area[0], c.area[2]) * TILE; c.ty = rand(c.area[1], c.area[3]) * TILE; }
        }
        if (c.state === 'walk' || c.state === 'run') {
          const dx = c.tx - c.x, dy = c.ty - c.y, d = Math.hypot(dx, dy), sp = (c.state === 'run' ? 70 : 16) * dt;
          if (d > 1) { c.x += (dx / d) * Math.min(d, sp); c.y += (dy / d) * Math.min(d, sp); if (Math.abs(dx) > 0.5) c.face = dx < 0 ? -1 : 1; } else if (c.state === 'run') { c.state = 'idle'; c.t = rand(0.5, 1.5); }
        }
      } else {
        if (c.state === 'fly') {
          c.x += c.vx * dt; c.y += c.vy * dt; c.z += 34 * dt; c.alpha = Math.max(0, c.alpha - dt * 0.8);
          if (c.alpha <= 0) { c.state = 'gone'; c.t = rand(15, 35); }
          continue;
        }
        if (c.state === 'gone') {
          if (c.t <= 0 && near > 260) { c.x = rand(c.area[0], c.area[2]) * TILE; c.y = rand(c.area[1], c.area[3]) * TILE; c.z = 0; c.alpha = 1; c.state = 'idle'; c.t = rand(1, 3); }
          continue;
        }
        if (near < 64) { // flutter off, away from you
          const a = Math.atan2(c.y - me.y, c.x - me.x) + rand(-0.6, 0.6);
          c.vx = Math.cos(a) * 90; c.vy = Math.sin(a) * 60 - 30; c.face = c.vx < 0 ? -1 : 1; c.state = 'fly';
          continue;
        }
        if (c.t <= 0) {
          if (Math.random() < 0.5) { c.state = 'hop'; c.t = 0.35; c.hopFrom = [c.x, c.y]; const a = rand(0, Math.PI * 2); c.tx = c.x + Math.cos(a) * 10; c.ty = c.y + Math.sin(a) * 6; c.face = c.tx < c.x ? -1 : 1; }
          else { c.state = Math.random() < 0.5 ? 'peck' : 'idle'; c.t = rand(0.8, 2.4); }
        }
        if (c.state === 'hop') { const k = 1 - Math.max(0, c.t) / 0.35; c.x = c.hopFrom[0] + (c.tx - c.hopFrom[0]) * k; c.y = c.hopFrom[1] + (c.ty - c.hopFrom[1]) * k; c.z = Math.sin(k * Math.PI) * 4; if (c.t <= 0) { c.z = 0; c.state = 'idle'; c.t = rand(0.5, 2); } }
      }
    }
  }
}

// pixel-art critters, drawn in world pixels (feet at x, y)
export function drawCritter(ctx, c, t) {
  if (c.state === 'gone') return;
  const P = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(Math.round(c.x + (c.face < 0 ? -x - w : x)), Math.round(c.y - c.z + y), w, h); };
  ctx.save();
  ctx.globalAlpha = c.alpha;
  ctx.fillStyle = 'rgba(30,20,40,0.22)'; ctx.beginPath(); ctx.ellipse(c.x, c.y + 1, c.kind === 'chicken' ? 6 : 3, 1.6, 0, 0, Math.PI * 2); ctx.fill();
  if (c.kind === 'chicken') {
    const peck = c.state === 'peck' && Math.sin(t * 14 + c.seed) > 0 ? 3 : 0, step = (c.state === 'walk' || c.state === 'run') && Math.sin(t * 16 + c.seed) > 0 ? 1 : 0;
    P(-2, -2, 1, 2, '#e0a030'); P(1, -2, 1, 2 - step, '#e0a030'); // legs
    P(-6, -9, 9, 7, '#f6f2ea'); P(-7, -8, 2, 4, '#e8e0d0'); P(-5, -3, 7, 1, '#d8cfbc'); // body + tail
    P(-3, -8, 4, 3, '#e4dccb'); // wing
    P(2, -12 + peck, 4, 4, '#f6f2ea'); P(3, -13 + peck, 2, 1, '#d23a2a'); P(6, -10 + peck, 2, 1, '#f0b23a'); P(4, -11 + peck, 1, 1, '#1a1410'); P(5, -9 + peck, 1, 1, '#d23a2a'); // head, comb, beak, eye, wattle
  } else {
    const flap = c.state === 'fly' ? (Math.sin(t * 40 + c.seed) > 0 ? -3 : 1) : 0, peck = c.state === 'peck' && Math.sin(t * 10 + c.seed) > 0 ? 1 : 0;
    if (c.state !== 'fly') { P(-1, -1, 1, 1, '#4a3424'); P(1, -1, 1, 1, '#4a3424'); }
    P(-3, -5, 6, 4, '#8a6040'); P(-2, -3, 4, 2, '#d8c0a0'); P(-4, -5, 2, 2, '#6a4a30'); // body, belly, tail
    P(1, -7 + peck, 3, 3, '#7a5236'); P(4, -6 + peck, 1, 1, '#e0b040'); P(2, -6 + peck, 1, 1, '#1a1410'); // head, beak, eye
    P(-2, -6 + flap, 4, 2, '#6a4a30'); // wing
  }
  ctx.restore();
}
