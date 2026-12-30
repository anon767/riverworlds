// Server-side creatures. What a creep is (sprite, stats, habitat, time of day,
// temperament) comes from CREEPS in shared/catalog.js; behaviour is a small
// state machine: wander → chase → windup (telegraph) → strike → recover,
// with a leash back home. Adding a creature is data only.
import { CREEPS, TILE, TERRAIN, creepLevelAt } from '../shared/catalog.js';

export const CREEP_KINDS = Object.keys(CREEPS);
const SPAWN_MIN = 6, SPAWN_MAX = 15; // tiles from a player
const DESPAWN = 40; // tiles
const PER_PLAYER = 13;
const GLOBAL_CAP = 450;
const LEASH = 14; // tiles from home before giving up a chase
const WINDUP = 0.45; // seconds of telegraph before a strike
const RECOVER = 0.9;

function rand(a, b) { return a + Math.random() * (b - a); }

export class Creeps {
  constructor(world, isSafe) {
    this.world = world;
    this.isSafe = isSafe; // (tx, ty) => true inside Riverhub / claimed land
    this.list = new Map();
    this.nextId = 1;
    this.spawnT = 0;
  }

  move(c, dx, dy, def) {
    const nx = c.x + dx, ny = c.y + dy;
    if (def.fly) { c.x = nx; c.y = ny; return true; }
    const blocked = (x, y) => this.world.solid(Math.floor(x / TILE), Math.floor(y / TILE)) || this.isSafe(Math.floor(x / TILE), Math.floor(y / TILE));
    let moved = false;
    if (!blocked(nx, c.y)) { c.x = nx; moved = true; }
    if (!blocked(c.x, ny)) { c.y = ny; moved = true; }
    return moved;
  }

  spawn(kind, tx, ty, night) {
    const def = CREEPS[kind];
    const level = Math.min(30, creepLevelAt(tx, ty) + (night ? 1 : 0));
    const elite = Math.random() < (night ? 0.07 : 0.04);
    const mul = 1 + (level - 1) * 0.35;
    const id = this.nextId++;
    const x = tx * TILE + TILE / 2, y = ty * TILE + TILE / 2;
    const c = {
      id, kind, level, elite, x, y, hx: x, hy: y, face: 0, moving: false,
      maxHp: Math.round(def.hp * mul * (elite ? 3 : 1)), dmg: Math.round(def.dmg * (1 + (level - 1) * 0.25) * (elite ? 1.5 : 1)),
      xp: Math.round(def.xp * (1 + (level - 1) * 0.4) * (elite ? 4 : 1)),
      state: 'wander', t: 0, tx: x, ty: y, target: 0, hit: -1e9, phase: Math.random() * 10, angry: false, kx: 0, ky: 0,
    };
    c.hp = c.maxHp;
    this.list.set(id, c);
    return c;
  }

  // Returns events: [{ type: 'strike', pid, dmg, cid }]
  step(dt, players, night) {
    const events = [];
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.list.size < GLOBAL_CAP) {
      this.spawnT = 0.35;
      for (const p of players) {
        if (p.dead) continue;
        let near = 0;
        for (const c of this.list.values()) if (Math.hypot(c.x - p.s.x, c.y - p.s.y) < SPAWN_MAX * TILE) near++;
        if (near >= PER_PLAYER) continue;
        const a = Math.random() * Math.PI * 2, r = rand(SPAWN_MIN, SPAWN_MAX);
        const tx = Math.floor(p.s.x / TILE + Math.cos(a) * r), ty = Math.floor(p.s.y / TILE + Math.sin(a) * r);
        if (this.isSafe(tx, ty)) continue;
        const g = this.world.tile(tx, ty).g;
        const choices = Object.entries(CREEPS).filter(([, d]) => d.where.includes(TERRAIN[g]?.key) && !(d.night && !night) && !(d.day && night));
        if (!choices.length) continue;
        const total = choices.reduce((s, [, d]) => s + d.density, 0);
        if (Math.random() > Math.min(1, total)) continue;
        let pick = Math.random() * total, kind = choices[0][0];
        for (const [k, d] of choices) { pick -= d.density; if (pick <= 0) { kind = k; break; } }
        if (!CREEPS[kind].fly && this.world.solid(tx, ty)) continue;
        this.spawn(kind, tx, ty, night);
      }
    }
    const byId = new Map(players.map((p) => [p.id, p]));
    for (const c of this.list.values()) {
      const def = CREEPS[c.kind];
      let nearest = Infinity;
      for (const p of players) nearest = Math.min(nearest, Math.hypot(c.x - p.s.x, c.y - p.s.y));
      if (nearest > DESPAWN * TILE || (def.night && !night && Math.random() < dt * 0.15) || (def.day && night && Math.random() < dt * 0.15)) {
        this.list.delete(c.id);
        continue;
      }
      if (c.kx || c.ky) {
        this.move(c, c.kx * dt, c.ky * dt, def);
        c.kx *= Math.exp(-dt * 9); c.ky *= Math.exp(-dt * 9);
        if (Math.hypot(c.kx, c.ky) < 5) c.kx = c.ky = 0;
      }
      if (c.frozenUntil > Date.now()) { c.moving = false; if (c.state === 'windup') { c.state = 'recover'; c.t = RECOVER; } continue; }
      const ev = this.think(c, def, dt, players, byId);
      if (ev) events.push(ev);
    }
    return events;
  }

  playerSafe(p) { return this.isSafe(Math.floor(p.s.x / TILE), Math.floor(p.s.y / TILE)); }

  think(c, def, dt, players, byId) {
    const home = Math.hypot(c.x - c.hx, c.y - c.hy) / TILE;
    let target = c.target ? byId.get(c.target) : null;
    if (target && (target.dead || this.playerSafe(target) || home > LEASH)) { c.target = 0; target = null; c.state = 'return'; c.angry = false; }
    // aggressive creeps notice nearby players
    if (!target && c.state !== 'return' && def.aggro > 0) {
      let best = null, bd = def.aggro * TILE;
      for (const p of players) {
        if (p.dead || this.playerSafe(p)) continue;
        const d = Math.hypot(p.s.x - c.x, p.s.y - c.y);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) { c.target = best.id; target = best; c.state = 'chase'; }
    }
    switch (c.state) {
      case 'chase': {
        if (!target) { c.state = 'wander'; break; }
        const dx = target.s.x - c.x, dy = target.s.y - 6 - c.y;
        const d = Math.hypot(dx, dy) || 1;
        faceToward(c, dx, dy);
        if (d < def.reach) { c.state = 'windup'; c.t = WINDUP; c.moving = false; break; }
        if (!def.chase) { c.moving = false; if (d > def.aggro * TILE * 1.5) { c.target = 0; c.state = 'wander'; } break; }
        c.moving = this.move(c, (dx / d) * def.chase * dt, (dy / d) * def.chase * dt, def);
        break;
      }
      case 'windup': {
        c.t -= dt;
        if (c.t > 0) break;
        c.state = 'recover';
        c.t = RECOVER;
        if (target && !target.dead && !this.playerSafe(target)) {
          const d = Math.hypot(target.s.x - c.x, target.s.y - 6 - c.y);
          // lunge a little toward the target as the strike lands
          const dx = target.s.x - c.x, dy = target.s.y - c.y, dd = Math.hypot(dx, dy) || 1;
          c.kx = (dx / dd) * 160; c.ky = (dy / dd) * 160;
          if (d < def.reach + 14) return { type: 'strike', pid: target.id, dmg: c.dmg, cid: c.id };
        }
        break;
      }
      case 'recover':
        c.t -= dt;
        c.moving = false;
        if (c.t <= 0) c.state = target ? 'chase' : 'wander';
        break;
      case 'return': {
        const dx = c.hx - c.x, dy = c.hy - c.y, d = Math.hypot(dx, dy);
        if (d < 8) { c.state = 'wander'; c.hp = c.maxHp; break; }
        faceToward(c, dx, dy);
        c.moving = this.move(c, (dx / d) * def.speed * 1.4 * dt, (dy / d) * def.speed * 1.4 * dt, def);
        if (!c.moving) { c.hx = c.x; c.hy = c.y; c.state = 'wander'; }
        break;
      }
      default:
        AI[def.ai](this, c, def, dt);
    }
    return null;
  }

  // A sword swing from player p: hits creeps in a cone in front. Returns hits.
  damage(c, dmg, now, critChance, fromX, fromY, pid, opts = {}) {
    const crit = Math.random() < critChance;
    const amount = Math.round(dmg * (crit ? 2 : 1) * (0.9 + Math.random() * 0.2));
    c.hp -= amount;
    c.hit = now;
    const kd = Math.hypot(c.x - fromX, c.y - fromY) || 1;
    const kb = opts.knock ?? (crit ? 420 : 300);
    c.kx = ((c.x - fromX) / kd) * kb;
    c.ky = ((c.y - fromY) / kd) * kb;
    if (opts.freeze) { c.frozenUntil = now + opts.freeze * 1000; c.kx = c.ky = 0; }
    if (opts.stun) c.frozenUntil = Math.max(c.frozenUntil || 0, now + opts.stun * 1000);
    c.target = pid;
    c.angry = true;
    if (c.state === 'wander' || c.state === 'return') c.state = 'chase';
    if (c.state === 'windup') { c.state = 'recover'; c.t = RECOVER * 0.6; }
    const killed = c.hp <= 0;
    if (killed) this.list.delete(c.id);
    return { id: c.id, x: c.x, y: c.y, amount, crit, killed, kind: c.kind, level: c.level, elite: c.elite, xp: c.xp };
  }

  area(x, y, r, dmg, now, critChance, opts = {}) {
    const hits = [];
    for (const c of [...this.list.values()]) {
      if (Math.hypot(c.x - x, c.y - 8 - y) > r) continue;
      hits.push(this.damage(c, dmg, now, critChance, x, y, opts.pid, opts));
    }
    return hits;
  }

  firstOnRay(x, y, ux, uy, range) {
    let best = null;
    for (const c of this.list.values()) {
      const rx = c.x - x, ry = c.y - 10 - y;
      const along = rx * ux + ry * uy;
      if (along < 0 || along > range) continue;
      if (Math.abs(rx * uy - ry * ux) > 16) continue;
      if (!best || along < best.dist) best = { c, dist: along };
    }
    return best;
  }

  ray(x, y, ux, uy, range, dmg, now, critChance) {
    const f = this.firstOnRay(x, y, ux, uy, range);
    if (!f) return null;
    const h = this.damage(f.c, dmg, now, critChance, x, y, null, { knock: 220 });
    h.dist = f.dist;
    return h;
  }

  slash(p, face, dmg, now, critChance = 0.15) {
    const dirs = [[0, 1], [-1, 0], [1, 0], [0, -1]];
    const [fx, fy] = dirs[face] || dirs[0];
    const ox = p.s.x, oy = p.s.y - 14;
    const hits = [];
    for (const c of this.list.values()) {
      const dx = c.x - ox, dy = c.y - 8 - oy;
      const d = Math.hypot(dx, dy);
      if (d > 58) continue;
      if (d > 14 && (dx * fx + dy * fy) / d < 0.15) continue; // behind you
      const crit = Math.random() < critChance;
      const amount = Math.round(dmg * (crit ? 2 : 1) * (0.9 + Math.random() * 0.2));
      c.hp -= amount;
      c.hit = now;
      const kd = Math.hypot(c.x - p.s.x, c.y - p.s.y) || 1;
      c.kx = ((c.x - p.s.x) / kd) * (crit ? 420 : 300);
      c.ky = ((c.y - p.s.y) / kd) * (crit ? 420 : 300);
      c.target = p.id;
      c.angry = true;
      if (c.state === 'wander' || c.state === 'return') c.state = 'chase';
      if (c.state === 'windup') { c.state = 'recover'; c.t = RECOVER * 0.6; } // a hit interrupts the attack
      const killed = c.hp <= 0;
      hits.push({ id: c.id, x: c.x, y: c.y, amount, crit, killed, kind: c.kind, level: c.level, elite: c.elite, xp: c.xp });
      if (killed) this.list.delete(c.id);
    }
    return hits;
  }

  snapshot(x, y, range, now) {
    const out = [];
    for (const c of this.list.values()) {
      if (Math.abs(c.x - x) > range || Math.abs(c.y - y) > range) continue;
      const flags = (now - c.hit < 220 ? 1 : 0) | (c.state === 'windup' ? 2 : 0) | (c.elite ? 4 : 0) | (c.target ? 8 : 0) | (c.frozenUntil > now ? 16 : 0);
      out.push([c.id, CREEP_KINDS.indexOf(c.kind), Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10, c.face, c.moving ? 1 : 0, flags, c.level, Math.round((c.hp / c.maxHp) * 100)]);
    }
    return out;
  }
}

function faceToward(c, dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) c.face = dx < 0 ? 1 : 2;
  else c.face = dy < 0 ? 3 : 0;
}

const AI = {
  // rooted ambushers just wait
  root(m, c) { c.moving = false; },
  wander(m, c, def, dt) {
    c.t -= dt;
    const dx = c.tx - c.x, dy = c.ty - c.y;
    const d = Math.hypot(dx, dy);
    if (d < 3 || c.t <= 0) {
      c.moving = false;
      if (c.t <= 0) {
        const r = rand(1, 5) * TILE, a = Math.random() * Math.PI * 2;
        c.tx = c.hx + Math.cos(a) * r; c.ty = c.hy + Math.sin(a) * r;
        c.t = rand(2, 5);
      }
      return;
    }
    if (def.hop && Math.sin((c.phase += dt * 6)) < 0) { c.moving = false; return; }
    const sp = def.speed * dt;
    const ok = m.move(c, (dx / d) * sp, (dy / d) * sp, def);
    c.moving = ok;
    faceToward(c, dx, dy);
    if (!ok) c.t = 0;
  },
  flutter(m, c, def, dt) {
    c.phase += dt;
    const r = 2.5 * TILE;
    const tx = c.hx + Math.cos(c.phase * 0.7) * r + Math.sin(c.phase * 1.9) * TILE;
    const ty = c.hy + Math.sin(c.phase * 0.9) * r * 0.7;
    const dx = tx - c.x, dy = ty - c.y;
    const d = Math.hypot(dx, dy) || 1;
    m.move(c, (dx / d) * Math.min(d, def.speed * dt), (dy / d) * Math.min(d, def.speed * dt), def);
    c.moving = true;
    faceToward(c, dx, dy);
  },
};
