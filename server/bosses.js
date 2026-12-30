// World bosses: lair spawning/respawning, phase-based ability AI, shared credit.
import { BOSSES } from '../shared/bosses.js';
import { TILE } from '../shared/catalog.js';

const rand = (a, b) => a + Math.random() * (b - a);
const now = () => Date.now();

export class Bosses {
  constructor(game) {
    this.game = game;
    this.state = {}; // key → { cid, respawnAt, lair: {x, y} }
    for (const [k, b] of Object.entries(BOSSES)) {
      const p = game.world.findOpen(b.lair[0], b.lair[1]);
      this.state[k] = { cid: 0, respawnAt: 0, lair: { x: p.x, y: p.y } };
    }
    game.creeps.brain = (c, dt, players, events) => this.think(c, dt, players, events);
  }

  list() {
    return Object.entries(BOSSES).map(([k, b]) => {
      const s = this.state[k];
      return { key: k, name: b.name, short: b.short, level: b.level, zone: b.zone, x: s.lair.x / TILE, y: s.lair.y / TILE, alive: !!s.cid, respawnIn: s.cid ? 0 : Math.max(0, Math.round((s.respawnAt - now()) / 1000)) };
    });
  }

  // spawn bosses whose lair has a player nearby and whose timer is up
  step() {
    const t = now();
    for (const [k, b] of Object.entries(BOSSES)) {
      const s = this.state[k];
      if (s.cid && !this.game.creeps.list.has(s.cid)) s.cid = 0; // died elsewhere
      if (s.cid || t < s.respawnAt) continue;
      let near = 0;
      for (const p of this.game.players.values()) if (Math.hypot(p.s.x - s.lair.x, p.s.y - s.lair.y) < 30 * TILE) near++;
      if (!near) continue;
      const c = this.game.creeps.spawn(k, Math.floor(s.lair.x / TILE), Math.floor(s.lair.y / TILE), false);
      c.x = s.lair.x; c.y = s.lair.y; c.hx = c.x; c.hy = c.y;
      c.bossKey = k; c.phase = 0; c.abilityT = 2.5; c.contrib = new Map(); c.engaged = false;
      s.cid = c.id;
      this.game.broadcastAll({ t: 'sys', m: `☠️ ${b.name} stirs in ${b.zone}!` });
      this.game.broadcastAll({ t: 'bosses', list: this.list() });
    }
  }

  scaleFor(c, players) {
    // more fighters → more health (keeps big fights epic)
    const n = Math.max(1, players.filter((p) => !p.dead && Math.hypot(p.s.x - c.x, p.s.y - c.y) < 20 * TILE).length);
    const want = Math.round(BOSSES[c.bossKey].hp * (1 + 0.7 * (n - 1)));
    if (want > c.maxHp) { c.hp += want - c.maxHp; c.maxHp = want; }
  }

  think(c, dt, players, events) {
    const b = BOSSES[c.bossKey];
    const s = this.state[c.bossKey];
    const g = this.game;
    const alive = players.filter((p) => !p.dead && !g.playerSafe(p) && Math.hypot(p.s.x - s.lair.x, p.s.y - s.lair.y) < b.leash * TILE * 1.6);
    // reset if everyone left or died
    if (!alive.length) {
      if (c.engaged) {
        c.engaged = false; c.hp = c.maxHp = b.hp; c.phase = 0; c.contrib.clear();
        g.broadcastNear({ s: { x: c.x, y: c.y } }, { t: 'bossShout', id: c.id, name: b.short, m: 'Hmph. Cowards.' });
      }
      const dx = s.lair.x - c.x, dy = s.lair.y - c.y, d = Math.hypot(dx, dy);
      c.moving = d > 6;
      if (c.moving) g.creeps.move(c, (dx / d) * b.speed * dt, (dy / d) * b.speed * dt, { fly: true });
      return;
    }
    if (!c.engaged) {
      const close = alive.find((p) => Math.hypot(p.s.x - c.x, p.s.y - c.y) < 9 * TILE) || (c.hit > now() - 1000 ? alive[0] : null);
      if (!close) { c.moving = false; return; }
      c.engaged = true;
      g.broadcastNear({ s: { x: c.x, y: c.y } }, { t: 'bossShout', id: c.id, name: b.short, m: b.intro });
    }
    this.scaleFor(c, alive);
    // phases
    const frac = c.hp / c.maxHp;
    let ph = 0;
    b.phases.forEach((P, i) => { if (frac <= P.at) ph = i; });
    if (ph > c.phase) {
      c.phase = ph;
      c.abilityT = 1;
      g.broadcastNear({ s: { x: c.x, y: c.y } }, { t: 'bossShout', id: c.id, name: b.short, m: b.phases[ph].shout, phase: ph });
    }
    const P = b.phases[c.phase];
    const speed = b.speed * (P.speed || 1);
    // target: whoever hurt it most recently, else nearest
    let target = alive.find((p) => p.id === c.target);
    if (!target) target = alive.reduce((a, p) => (Math.hypot(p.s.x - c.x, p.s.y - c.y) < Math.hypot(a.s.x - c.x, a.s.y - c.y) ? p : a));
    c.target = target.id;
    const dx = target.s.x - c.x, dy = target.s.y - 8 - c.y, d = Math.hypot(dx, dy) || 1;
    if (Math.abs(dx) > Math.abs(dy)) c.face = dx < 0 ? 1 : 2; else c.face = dy < 0 ? 3 : 0;
    if (c.busy > now()) { c.moving = false; return; }
    // abilities on a timer
    c.abilityT -= dt;
    if (c.abilityT <= 0) {
      c.abilityT = P.cd * rand(0.85, 1.15);
      const a = P.abilities[Math.floor(Math.random() * P.abilities.length)];
      this.use(c, b, a, target, alive);
      return;
    }
    // otherwise walk in and swing
    const reach = 30 + 12 * (b.look.scale || 1);
    if (d > reach * 0.8) { c.moving = g.creeps.move(c, (dx / d) * speed * dt, (dy / d) * speed * dt, { fly: !!b.fly }); }
    else {
      c.moving = false;
      c.swingT = (c.swingT || 0) - dt;
      if (c.swingT <= 0) {
        c.swingT = 1.4 / (P.speed || 1);
        g.creeps.hazard({ shape: 'circle', x: c.x + (dx / d) * reach * 0.6, y: c.y + (dy / d) * reach * 0.6, r: reach * 0.75, delay: 0.5, dmg: b.dmg, cid: c.id, src: b.short });
        c.casting = now() + 500;
      }
    }
    // stay in the lair
    if (Math.hypot(c.x - s.lair.x, c.y - s.lair.y) > b.leash * TILE) {
      const hx = s.lair.x - c.x, hy = s.lair.y - c.y, hd = Math.hypot(hx, hy);
      g.creeps.move(c, (hx / hd) * speed * 2 * dt, (hy / hd) * speed * 2 * dt, { fly: true });
    }
  }

  use(c, b, a, target, players) {
    const cr = this.game.creeps;
    const dmg = b.dmg * (a.mult || 1);
    const base = { cid: c.id, src: b.short };
    const tx = target.s.x, ty = target.s.y - 10;
    const ang = Math.atan2(ty - c.y, tx - c.x);
    c.casting = now() + 700;
    switch (a.t) {
      case 'slam': cr.hazard({ ...base, shape: 'circle', x: tx, y: ty, r: a.r, delay: a.delay, dmg }); break;
      case 'ring': cr.hazard({ ...base, shape: 'circle', x: c.x, y: c.y, r: a.r, inner: a.inner || 0, delay: a.delay, dmg }); c.busy = now() + a.delay * 1000; break;
      case 'cone': cr.hazard({ ...base, shape: 'cone', x: c.x, y: c.y, ang, arc: a.arc, len: a.len, delay: a.delay, dmg }); c.busy = now() + a.delay * 1000; break;
      case 'rain': {
        const spots = players.map((p) => [p.s.x, p.s.y - 10]);
        while (spots.length < a.n) spots.push([tx + rand(-160, 160), ty + rand(-120, 120)]);
        for (const [x, y] of spots.slice(0, a.n)) cr.hazard({ ...base, shape: 'circle', x: x + rand(-20, 20), y: y + rand(-14, 14), r: a.r, delay: a.delay + rand(0, 0.4), dmg });
        break;
      }
      case 'leap': {
        const h = cr.hazard({ ...base, shape: 'circle', x: tx, y: ty, r: a.r, delay: a.delay, dmg });
        c.busy = now() + a.delay * 1000 + 300;
        h.after = () => { if (cr.list.has(c.id)) { c.x = h.x; c.y = h.y + 10; } };
        this.game.creeps.fx.push({ t: 'leap', id: c.id, x: Math.round(tx), y: Math.round(ty), d: a.delay });
        break;
      }
      case 'charge': {
        const h = cr.hazard({ ...base, shape: 'line', x: c.x, y: c.y, ang, len: a.len, w: a.w, delay: a.delay, dmg });
        c.busy = now() + a.delay * 1000 + 350;
        h.after = () => {
          if (!cr.list.has(c.id)) return;
          // dash to the end of the line (stopping at walls unless flying)
          const steps = 20, ux = Math.cos(ang) * a.len / steps, uy = Math.sin(ang) * a.len / steps;
          for (let i = 0; i < steps; i++) if (!cr.move(c, ux, uy, { fly: !!b.fly })) break;
          cr.fx.push({ t: 'dash', id: c.id, x: Math.round(c.x), y: Math.round(c.y) });
        };
        break;
      }
      case 'volley':
        for (let i = 0; i < a.n; i++) {
          const an = ang + (i - (a.n - 1) / 2) * (a.spread / Math.max(1, a.n - 1));
          cr.shoot(c.x, c.y - 24, an, a.speed, a.kind, dmg, b.short, c.id);
        }
        break;
      case 'spiral': {
        const waves = 6, per = Math.ceil(a.n / waves), off = Math.random() * Math.PI;
        for (let w = 0; w < waves; w++) {
          setTimeout(() => {
            if (!cr.list.has(c.id)) return;
            for (let i = 0; i < per; i++) cr.shoot(c.x, c.y - 24, off + w * 0.35 + (i / per) * Math.PI * 2, a.speed, a.kind, dmg, b.short, c.id, { life: 2.6 });
          }, (w / waves) * a.dur * 1000);
        }
        c.busy = now() + a.dur * 700;
        break;
      }
      case 'summon': {
        let n = 0;
        for (const m of cr.list.values()) if (m.summoner === c.id) n++;
        for (let i = 0; i < Math.min(a.n, 10 - n); i++) {
          const an = Math.random() * Math.PI * 2, r = rand(40, 90);
          const m = cr.spawn(a.kind, Math.floor((c.x + Math.cos(an) * r) / TILE), Math.floor((c.y + Math.sin(an) * r) / TILE), false);
          m.x = c.x + Math.cos(an) * r; m.y = c.y + Math.sin(an) * r; m.hx = m.x; m.hy = m.y;
          m.summoner = c.id; m.target = target.id; m.state = 'chase'; m.angry = true; m.xp = Math.round(m.xp * 0.3);
          cr.fx.push({ t: 'summon', x: Math.round(m.x), y: Math.round(m.y) });
        }
        c.busy = now() + 600;
        break;
      }
      case 'blink': {
        const an = Math.random() * Math.PI * 2;
        cr.fx.push({ t: 'blink', x: Math.round(c.x), y: Math.round(c.y) });
        c.x = target.s.x + Math.cos(an) * 110; c.y = target.s.y + Math.sin(an) * 80;
        cr.fx.push({ t: 'blink', x: Math.round(c.x), y: Math.round(c.y) });
        c.abilityT = 0.6;
        break;
      }
    }
  }

  // a boss died: reward everyone who fought, start the respawn timer
  killed(h) {
    const k = h.kind;
    const b = BOSSES[k];
    const s = this.state[k];
    s.cid = 0;
    s.respawnAt = now() + b.respawn * 60000;
    const g = this.game;
    const fighters = [...(h.ref.contrib?.keys() || [])].map((id) => g.players.get(id)).filter(Boolean);
    for (const p of fighters) g.bossReward(p, k, h);
    g.broadcastAll({ t: 'sys', m: `🏆 ${b.name} was defeated by ${fighters.map((p) => p.name).join(', ') || 'someone'}!` });
    g.broadcastAll({ t: 'bosses', list: this.list() });
    // clean up its minions
    for (const m of [...g.creeps.list.values()]) if (m.summoner === h.id) g.creeps.list.delete(m.id);
  }
}
