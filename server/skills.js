// Class skills: validated + resolved on the server; clients only draw the effects.
import { CLASSES, skillsFor, cooldownOf } from '../shared/classes.js';

const now = () => Date.now();

export class Skills {
  constructor(game) {
    this.game = game;
    this.pending = []; // delayed effects: { at, fn }
  }

  buffs(p) {
    const t = now(), b = {};
    if (p.guardUntil > t) b.guard = p.guardAmt || 0.4;
    if (p.markUntil > t) { b.crit = 0.5; b.speed = 0.3; }
    return b;
  }

  // called every tick
  step() {
    const t = now();
    if (this.pending.length) {
      const due = this.pending.filter((e) => e.at <= t);
      this.pending = this.pending.filter((e) => e.at > t);
      for (const e of due) { const p = this.game.players.get(e.pid); if (p && !p.dead) e.fn(p); }
    }
    for (const p of this.game.players.values()) {
      if (p.buffEnd && t >= p.buffEnd) { p.buffEnd = 0; this.game.gearChanged(p); }
    }
  }

  use(p, idx, ax, ay) {
    const g = this.game;
    if (p.dead || !p.prog.cls) return;
    const list = skillsFor(p.prog.cls, p.prog.level);
    const s = CLASSES[p.prog.cls].skills[idx];
    if (!s || !list.includes(s)) return;
    p.skillCd ||= {};
    const t = now();
    if ((p.skillCd[s.key] || 0) > t + 80) return;
    if (g.playerSafe(p) && !['rally', 'mark'].includes(s.key)) return g.send(p, { t: 'toast', m: 'No fighting in the village.', bad: true });
    const cd = cooldownOf(p.prog.cls, s) * 1000;
    p.skillCd[s.key] = t + cd;
    g.send(p, { t: 'skillCd', k: s.key, cd });
    // aim: clamp to range
    const ox = p.s.x, oy = p.s.y - 18;
    let dx = (Number(ax) || ox) - ox, dy = (Number(ay) || oy) - oy;
    let dist = Math.hypot(dx, dy) || 1;
    if (Math.abs(dx) > Math.abs(dy)) p.s.face = dx < 0 ? 1 : 2; else p.s.face = dy < 0 ? 3 : 0;
    const range = s.range || 0;
    if (range && dist > range) { dx *= range / dist; dy *= range / dist; dist = range; }
    const tx = ox + dx, ty = oy + dy;
    const dmg = p.der.damage * (s.mult || 1) * p.der.skillMult;
    const crit = p.der.crit;
    const fx = (extra) => g.broadcastNear(p, { t: 'fx', k: s.key, id: p.id, x: ox, y: oy, f: p.s.face, ...extra });
    const area = (x, y, r, opts = {}) => g.creepHits(p, g.creeps.area(x, y, r, dmg, t, crit, opts));
    switch (s.key) {
      case 'whirlwind': fx({ r: s.radius }); area(ox, oy + 4, s.radius); break;
      case 'quake': fx({ r: s.radius }); area(ox, oy + 10, s.radius, { stun: s.stun }); break;
      case 'nova': fx({ r: s.radius }); area(ox, oy + 8, s.radius, { freeze: s.freeze }); break;
      case 'rally': {
        const allies = [p, ...g.partyMembers(p).filter((q) => q !== p && !q.dead && Math.hypot(q.s.x - ox, q.s.y - p.s.y) < s.radius)];
        for (const q of allies) {
          q.hp = Math.min(q.maxHp, q.hp + q.maxHp * s.heal);
          q.guardUntil = t + s.dur * 1000; q.guardAmt = s.guard; q.buffEnd = Math.max(q.buffEnd || 0, q.guardUntil);
          g.gearChanged(q);
          g.broadcastNear(q, { t: 'fx', k: 'guard', id: q.id, x: q.s.x, y: q.s.y, dur: s.dur });
        }
        fx({ r: s.radius, n: allies.length });
        break;
      }
      case 'mark':
        p.markUntil = t + s.dur * 1000; p.buffEnd = Math.max(p.buffEnd || 0, p.markUntil);
        g.gearChanged(p);
        fx({ dur: s.dur });
        break;
      case 'volley': {
        const base = Math.atan2(dy, dx);
        const shots = [];
        for (let i = 0; i < s.arrows; i++) {
          const a = base + (i - (s.arrows - 1) / 2) * (s.spread / (s.arrows - 1));
          const hit = g.creeps.ray(ox, oy, Math.cos(a), Math.sin(a), s.range, dmg, t, crit);
          shots.push([Math.round(Math.cos(a) * 1000) / 1000, Math.round(Math.sin(a) * 1000) / 1000, hit ? Math.round(hit.dist) : s.range]);
          if (hit) g.creepHits(p, [hit]);
        }
        fx({ shots });
        break;
      }
      case 'fireball': {
        // flies to the aim point, or the first creep in the way
        const ux = dx / dist, uy = dy / dist;
        const first = g.creeps.firstOnRay(ox, oy, ux, uy, dist);
        const len = first ? first.dist : dist;
        const ex = ox + ux * len, ey = oy + uy * len;
        const at = t + (len / 520) * 1000;
        fx({ ax: ex, ay: ey, r: s.radius });
        this.pending.push({ at, pid: p.id, fn: (q) => g.creepHits(q, g.creeps.area(ex, ey, s.radius, dmg, now(), crit)) });
        break;
      }
      case 'meteor':
        fx({ ax: tx, ay: ty, r: s.radius, d: s.delay });
        this.pending.push({ at: t + s.delay * 1000, pid: p.id, fn: (q) => g.creepHits(q, g.creeps.area(tx, ty, s.radius, dmg, now(), crit, { stun: 1 })) });
        break;
      case 'judgement': {
        const ang = Math.atan2(dy, dx);
        fx({ ang, len: s.len, arc: s.arc });
        const hits = [];
        for (const c of [...g.creeps.list.values()]) {
          const rx = c.x - ox, ry = c.y - 8 - oy, d = Math.hypot(rx, ry);
          if (d > s.len) continue;
          if (d > 16 && Math.acos(Math.max(-1, Math.min(1, (rx * Math.cos(ang) + ry * Math.sin(ang)) / d))) > s.arc / 2) continue;
          hits.push(g.creeps.damage(c, dmg, t, crit, ox, oy, p.id, { stun: s.stun }));
        }
        g.creepHits(p, hits);
        break;
      }
      case 'storm': {
        const shots = [];
        for (let w = 0; w < 2; w++) for (let i = 0; i < s.arrows; i++) {
          const a = (i / s.arrows) * Math.PI * 2 + w * (Math.PI / s.arrows);
          const ux = Math.cos(a), uy = Math.sin(a);
          if (w === 0) { const hit = g.creeps.ray(ox, oy, ux, uy, s.range, dmg, t, crit); shots.push([Math.round(ux * 1000) / 1000, Math.round(uy * 1000) / 1000, hit ? Math.round(hit.dist) : s.range]); if (hit) g.creepHits(p, [hit]); }
          else this.pending.push({ at: t + 350, pid: p.id, fn: (q) => { const hit = g.creeps.ray(q.s.x, q.s.y - 18, ux, uy, s.range, dmg, now(), crit); if (hit) g.creepHits(q, [hit]); } });
        }
        fx({ shots, twice: 1 });
        break;
      }
      case 'blizzard':
        fx({ ax: tx, ay: ty, r: s.radius, n: s.waves });
        for (let i = 0; i < s.waves; i++) this.pending.push({ at: t + 300 + i * 380, pid: p.id, fn: (q) => g.creepHits(q, g.creeps.area(tx, ty, s.radius, dmg, now(), crit, { freeze: s.freeze })) });
        break;
      case 'rain':
        fx({ ax: tx, ay: ty, r: s.radius, n: s.waves });
        for (let i = 0; i < s.waves; i++) this.pending.push({ at: t + 250 + i * 320, pid: p.id, fn: (q) => g.creepHits(q, g.creeps.area(tx, ty, s.radius, dmg, now(), crit)) });
        break;
    }
  }
}
