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

// Golden creeps roll a champion modifier.
export const CHAMPS = [
  { key: 'swift', name: 'Swift', speed: 1.5 },
  { key: 'brutal', name: 'Brutal', dmg: 1.5 },
  { key: 'armored', name: 'Armored', hp: 2 },
  { key: 'vampiric', name: 'Vampiric', drain: 0.6 },
  { key: 'explosive', name: 'Explosive' },
];

// Is point (px, py) inside a hazard shape?
export function inHazard(h, px, py) {
  const dx = px - h.x, dy = py - h.y, d = Math.hypot(dx, dy);
  if (h.shape === 'circle') return d <= h.r && d >= (h.inner || 0);
  const ux = Math.cos(h.ang), uy = Math.sin(h.ang);
  const along = dx * ux + dy * uy, side = Math.abs(dx * uy - dy * ux);
  if (h.shape === 'line') return along >= -10 && along <= h.len && side <= h.w / 2;
  if (h.shape === 'cone') return d <= h.len && (d < 10 || Math.acos(Math.max(-1, Math.min(1, along / d))) <= h.arc / 2);
  return false;
}

export class Creeps {
  constructor(world, isSafe) {
    this.world = world;
    this.isSafe = isSafe; // (tx, ty) => true inside Riverhub / claimed land
    this.list = new Map();
    this.nextId = 1;
    this.spawnT = 0;
    this.hazards = [];      // telegraphed ground attacks
    this.projectiles = new Map();
    this.nextFx = 1;
    this.fx = [];           // outgoing visual events for the game to broadcast
    this.brain = null;      // world boss AI (server/bosses.js)
  }

  // ---- telegraphs & projectiles ---------------------------------------------------
  hazard(h) {
    const now = Date.now();
    h.id = this.nextFx++;
    h.at = now + h.delay * 1000;
    this.hazards.push(h);
    this.fx.push({ t: 'tele', id: h.id, shape: h.shape, x: Math.round(h.x), y: Math.round(h.y), r: h.r, inner: h.inner, ang: h.ang, arc: h.arc, len: h.len, w: h.w, d: h.delay, col: h.col });
    return h;
  }

  shoot(x, y, ang, speed, kind, dmg, src, cid, opts = {}) {
    const id = this.nextFx++;
    const life = opts.life || 2.2;
    const p = { id, kind, x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, life, dmg, src, cid, drain: opts.drain };
    this.projectiles.set(id, p);
    this.fx.push({ t: 'proj', id, k: kind, x: Math.round(x), y: Math.round(y), vx: Math.round(p.vx), vy: Math.round(p.vy), life });
  }

  stepHazards(dt, players, events) {
    const now = Date.now();
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (now < h.at) continue;
      this.hazards.splice(i, 1);
      for (const p of players) {
        if (p.dead || this.playerSafe(p)) continue;
        if (inHazard(h, p.s.x, p.s.y - 10)) events.push({ type: 'strike', pid: p.id, dmg: h.dmg, cid: h.cid, src: h.src });
      }
      this.fx.push({ t: 'boom', id: h.id, x: Math.round(h.x), y: Math.round(h.y), shape: h.shape, r: h.r, col: h.col });
      if (h.after) h.after();
    }
    for (const [id, pr] of this.projectiles) {
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
      let done = pr.life <= 0;
      if (!done && this.isSafe(Math.floor(pr.x / TILE), Math.floor(pr.y / TILE))) done = true;
      if (!done) for (const p of players) {
        if (p.dead || this.playerSafe(p)) continue;
        if (Math.hypot(p.s.x - pr.x, p.s.y - 18 - pr.y) < 17) {
          events.push({ type: 'strike', pid: p.id, dmg: pr.dmg, cid: pr.cid, src: pr.src });
          if (pr.drain) { const c = this.list.get(pr.cid); if (c) c.hp = Math.min(c.maxHp, c.hp + pr.dmg * pr.drain); }
          done = true;
          this.fx.push({ t: 'projEnd', id, x: Math.round(pr.x), y: Math.round(pr.y) });
          break;
        }
      }
      if (done) this.projectiles.delete(id);
    }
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
    const level = def.worldBoss ? def.level : Math.min(40, creepLevelAt(tx, ty) + (night ? 1 : 0));
    const elite = !def.worldBoss && Math.random() < (night ? 0.07 : 0.04);
    const mod = elite ? CHAMPS[Math.floor(Math.random() * CHAMPS.length)] : null;
    const mul = def.worldBoss ? 1 : 1 + (level - 1) * 0.35;
    const id = this.nextId++;
    const x = tx * TILE + TILE / 2, y = ty * TILE + TILE / 2;
    const c = {
      id, kind, level, elite, x, y, hx: x, hy: y, face: 0, moving: false,
      maxHp: Math.round(def.hp * mul * (elite ? 3 : 1) * (mod?.hp || 1)), dmg: Math.round(def.dmg * (def.worldBoss ? 1 : 1 + (level - 1) * 0.25) * (elite ? 1.5 : 1) * (mod?.dmg || 1)),
      xp: Math.round(def.xp * (def.worldBoss ? 1 : 1 + (level - 1) * 0.4) * (elite ? 4 : 1)), mod: mod ? mod.key : null, spd: mod?.speed || 1, cd: rand(0.5, 2),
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
        const lvlHere = creepLevelAt(tx, ty) + (night ? 1 : 0);
        const choices = Object.entries(CREEPS).filter(([, d]) => !d.noSpawn && d.where.includes(TERRAIN[g]?.key) && !(d.night && !night) && !(d.day && night) && (!d.minLvl || lvlHere >= d.minLvl));
        if (!choices.length) continue;
        const total = choices.reduce((s, [, d]) => s + d.density, 0);
        if (Math.random() > Math.min(1, total)) continue;
        let pick = Math.random() * total, kind = choices[0][0];
        for (const [k, d] of choices) { pick -= d.density; if (pick <= 0) { kind = k; break; } }
        if (!CREEPS[kind].fly && this.world.solid(tx, ty)) continue;
        const first = this.spawn(kind, tx, ty, night);
        const pk = CREEPS[kind].pack;
        if (pk) {
          const extra = Math.floor(rand(pk[0], pk[1] + 1)) - 1;
          for (let k = 0; k < extra; k++) {
            const ex = tx + Math.floor(rand(-2, 3)), ey = ty + Math.floor(rand(-2, 3));
            if (!this.world.solid(ex, ey) && !this.isSafe(ex, ey)) { const m = this.spawn(kind, ex, ey, night); m.hx = first.hx; m.hy = first.hy; }
          }
        }
      }
    }
    const byId = new Map(players.map((p) => [p.id, p]));
    this.stepHazards(dt, players, events);
    for (const c of this.list.values()) {
      const def = CREEPS[c.kind];
      let nearest = Infinity;
      for (const p of players) nearest = Math.min(nearest, Math.hypot(c.x - p.s.x, c.y - p.s.y));
      if (def.worldBoss) { if (this.brain) this.brain(c, dt, players, events); continue; }
      if (def.regen && Date.now() - c.hit > 3000) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * def.regen * dt);
      c.cd -= dt;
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
        if (def.ranged) {
          const R = def.ranged;
          if (d <= R.range) {
            c.moving = false;
            if (c.cd <= 0) { c.state = 'windup'; c.t = 0.55; c.shoot = true; c.cd = R.cd; }
            else if (d < R.range * 0.45) c.moving = this.move(c, (-dx / d) * def.speed * dt, (-dy / d) * def.speed * dt, def);
            break;
          }
        }
        if (def.charge && c.cd <= 0 && d > 70 && d < def.charge.range) {
          const ang = Math.atan2(dy, dx);
          c.state = 'chargeWind'; c.t = 0.75; c.moving = false; c.cang = ang; c.cd = def.charge.cd;
          this.hazard({ shape: 'line', x: c.x, y: c.y, ang, len: def.charge.range + 30, w: 34 * (def.scale || 1), delay: 0.75, dmg: 0, cid: c.id, src: CREEPS[c.kind].name, col: 'warn' });
          break;
        }
        if (d < def.reach) { c.state = 'windup'; c.t = WINDUP; c.moving = false; break; }
        if (!def.chase) { c.moving = false; if (d > def.aggro * TILE * 1.5) { c.target = 0; c.state = 'wander'; } break; }
        c.moving = this.move(c, (dx / d) * def.chase * c.spd * dt, (dy / d) * def.chase * c.spd * dt, def);
        break;
      }
      case 'chargeWind':
        c.t -= dt;
        if (c.t <= 0) { c.state = 'charging'; c.t = def.charge.range / def.charge.speed; c.hitP = new Set(); }
        break;
      case 'charging': {
        c.t -= dt;
        const ux = Math.cos(c.cang), uy = Math.sin(c.cang);
        faceToward(c, ux, uy);
        c.moving = this.move(c, ux * def.charge.speed * dt, uy * def.charge.speed * dt, def);
        for (const p of players) {
          if (p.dead || c.hitP.has(p.id) || this.playerSafe(p)) continue;
          if (Math.hypot(p.s.x - c.x, p.s.y - c.y) < 26 * (def.scale || 1)) { c.hitP.add(p.id); return { type: 'strike', pid: p.id, dmg: Math.round(c.dmg * 1.6), cid: c.id }; }
        }
        if (c.t <= 0 || !c.moving) { c.state = 'recover'; c.t = RECOVER * 1.3; }
        break;
      }
      case 'windup': {
        c.t -= dt;
        if (c.t > 0) break;
        c.state = 'recover';
        c.t = RECOVER;
        if (c.shoot) {
          c.shoot = false;
          if (target && !target.dead) {
            const R = def.ranged;
            const ang = Math.atan2(target.s.y - 18 - (c.y - 20), target.s.x - c.x);
            this.shoot(c.x, c.y - 20, ang, R.speed, R.kind, c.dmg, def.name, c.id, { drain: R.drain, life: (R.range * 1.4) / R.speed });
          }
          break;
        }
        if (target && !target.dead && !this.playerSafe(target)) {
          const d = Math.hypot(target.s.x - c.x, target.s.y - 6 - c.y);
          // lunge a little toward the target as the strike lands
          const dx = target.s.x - c.x, dy = target.s.y - c.y, dd = Math.hypot(dx, dy) || 1;
          c.kx = (dx / dd) * 160; c.ky = (dy / dd) * 160;
          if (d < def.reach + 14) {
            if (c.mod === 'vampiric') c.hp = Math.min(c.maxHp, c.hp + c.dmg * 0.6);
            return { type: 'strike', pid: target.id, dmg: c.dmg, cid: c.id };
          }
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
    const big = CREEPS[c.kind].worldBoss;
    const kb = big ? 0 : (opts.knock ?? (crit ? 420 : 300)) / (CREEPS[c.kind].scale || 1);
    c.kx = ((c.x - fromX) / kd) * kb;
    c.ky = ((c.y - fromY) / kd) * kb;
    if (big) { opts = { ...opts, freeze: 0, stun: 0 }; }
    if (opts.freeze) { c.frozenUntil = now + opts.freeze * 1000; c.kx = c.ky = 0; }
    if (opts.stun) c.frozenUntil = Math.max(c.frozenUntil || 0, now + opts.stun * 1000);
    if (pid) c.target = pid;
    c.angry = true;
    if (c.state === 'wander' || c.state === 'return') c.state = 'chase';
    if (c.state === 'windup' && !big) { c.state = 'recover'; c.t = RECOVER * 0.6; }
    const killed = c.hp <= 0;
    if (killed) {
      this.list.delete(c.id);
      if (c.mod === 'explosive') this.hazard({ shape: 'circle', x: c.x, y: c.y, r: 70, delay: 0.9, dmg: c.dmg * 1.4, cid: c.id, src: `an exploding ${CREEPS[c.kind].name}` });
    }
    return { id: c.id, x: c.x, y: c.y, amount, crit, killed, kind: c.kind, level: c.level, elite: c.elite, xp: c.xp, mod: c.mod, ref: c };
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
      const flags = (now - c.hit < 220 ? 1 : 0) | (c.state === 'windup' || c.state === 'chargeWind' || c.casting > now ? 2 : 0) | (c.elite ? 4 : 0) | (c.target ? 8 : 0) | (c.frozenUntil > now ? 16 : 0);
      out.push([c.id, CREEP_KINDS.indexOf(c.kind), Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10, c.face, c.moving ? 1 : 0, flags, c.level, Math.round((c.hp / c.maxHp) * 1000) / 10, c.mod ? CHAMPS.findIndex((m) => m.key === c.mod) + 1 : 0]);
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
