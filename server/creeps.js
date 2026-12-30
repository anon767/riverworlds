// Server-side creatures. Everything a creep is (sprite, speed, habitat, time of
// day, behaviour) comes from CREEPS in shared/catalog.js, so adding a new one
// is data only. Behaviours live in AI below.
import { CREEPS, TILE, T, TERRAIN } from '../shared/catalog.js';

export const CREEP_KINDS = Object.keys(CREEPS);
const SPAWN_MIN = 6, SPAWN_MAX = 15; // tiles from a player
const DESPAWN = 40; // tiles
const PER_PLAYER = 7;
const GLOBAL_CAP = 300;

function rand(a, b) { return a + Math.random() * (b - a); }

export class Creeps {
  constructor(world) {
    this.world = world;
    this.list = new Map();
    this.nextId = 1;
    this.spawnT = 0;
  }

  // movement with tile collision (walkers) or free flight (fliers)
  move(c, dx, dy, def) {
    const nx = c.x + dx, ny = c.y + dy;
    if (def.fly) { c.x = nx; c.y = ny; return true; }
    const blocked = (x, y) => this.world.solid(Math.floor(x / TILE), Math.floor(y / TILE));
    let moved = false;
    if (!blocked(nx, c.y)) { c.x = nx; moved = true; }
    if (!blocked(c.x, ny)) { c.y = ny; moved = true; }
    return moved;
  }

  step(dt, players, isNight) {
    // ---- spawning near players
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.list.size < GLOBAL_CAP) {
      this.spawnT = 0.7;
      for (const p of players) {
        let near = 0;
        for (const c of this.list.values()) if (Math.hypot(c.x - p.s.x, c.y - p.s.y) < SPAWN_MAX * TILE) near++;
        if (near >= PER_PLAYER) continue;
        const a = Math.random() * Math.PI * 2, r = rand(SPAWN_MIN, SPAWN_MAX);
        const tx = Math.floor(p.s.x / TILE + Math.cos(a) * r), ty = Math.floor(p.s.y / TILE + Math.sin(a) * r);
        const g = this.world.tile(tx, ty).g;
        const choices = Object.entries(CREEPS).filter(([, d]) => d.where.includes(TERRAIN[g]?.key) && !(d.night && !isNight) && !(d.day && isNight));
        if (!choices.length) continue;
        const total = choices.reduce((s, [, d]) => s + d.density, 0);
        let pick = Math.random() * total, kind = choices[0][0];
        for (const [k, d] of choices) { pick -= d.density; if (pick <= 0) { kind = k; break; } }
        if (!CREEPS[kind].fly && this.world.solid(tx, ty)) continue;
        if (Math.random() > Math.min(1, total)) continue;
        const id = this.nextId++;
        const x = tx * TILE + TILE / 2, y = ty * TILE + TILE / 2;
        this.list.set(id, { id, kind, x, y, hx: x, hy: y, face: 0, moving: false, t: 0, tx: x, ty: y, hit: -1e9, phase: Math.random() * 10 });
      }
    }
    // ---- behaviour + despawn
    for (const c of this.list.values()) {
      const def = CREEPS[c.kind];
      let nearest = Infinity;
      for (const p of players) nearest = Math.min(nearest, Math.hypot(c.x - p.s.x, c.y - p.s.y));
      if (nearest > DESPAWN * TILE || (def.night && !isNight && Math.random() < dt * 0.2) || (def.day && isNight && Math.random() < dt * 0.2)) {
        this.list.delete(c.id);
        continue;
      }
      // knockback decays first
      if (c.kx || c.ky) {
        this.move(c, c.kx * dt, c.ky * dt, def);
        c.kx *= Math.exp(-dt * 8); c.ky *= Math.exp(-dt * 8);
        if (Math.hypot(c.kx, c.ky) < 5) c.kx = c.ky = 0;
      }
      AI[def.ai](this, c, def, dt);
    }
  }

  // Sword swing from (x, y) facing `face`: knock back creeps in front.
  slash(x, y, face, now) {
    const dirs = [[0, 1], [-1, 0], [1, 0], [0, -1]];
    const [fx, fy] = dirs[face] || dirs[0];
    const hx = x + fx * 22, hy = y - 10 + fy * 22;
    const hits = [];
    for (const c of this.list.values()) {
      if (Math.hypot(c.x - hx, c.y - 10 - hy) > 34) continue;
      const d = Math.hypot(c.x - x, c.y - y) || 1;
      c.kx = ((c.x - x) / d) * 320;
      c.ky = ((c.y - y) / d) * 320;
      c.hit = now;
      c.flee = 2.5;
      hits.push(c.id);
    }
    return hits;
  }

  snapshot(x, y, range) {
    const out = [];
    for (const c of this.list.values()) {
      if (Math.abs(c.x - x) > range || Math.abs(c.y - y) > range) continue;
      out.push([c.id, CREEP_KINDS.indexOf(c.kind), Math.round(c.x * 10) / 10, Math.round(c.y * 10) / 10, c.face, c.moving ? 1 : 0, c.hitAge ?? 0]);
    }
    return out;
  }
}

function faceToward(c, dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) c.face = dx < 0 ? 1 : 2;
  else c.face = dy < 0 ? 3 : 0;
}

const AI = {
  // pause, pick a nearby spot, walk (or hop) there
  wander(m, c, def, dt) {
    c.t -= dt;
    if (c.flee > 0) c.flee -= dt;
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
    // slimes move in little hops
    if (def.hop && Math.sin((c.phase += dt * 6)) < 0) { c.moving = false; return; }
    const sp = def.speed * (c.flee > 0 ? 1.8 : 1) * dt;
    const ok = m.move(c, (dx / d) * sp, (dy / d) * sp, def);
    c.moving = ok;
    faceToward(c, dx, dy);
    if (!ok) c.t = 0;
  },
  // fliers drift in loops around their home
  flutter(m, c, def, dt) {
    c.phase += dt;
    const r = 2.5 * TILE;
    const tx = c.hx + Math.cos(c.phase * 0.7) * r + Math.sin(c.phase * 1.9) * TILE;
    const ty = c.hy + Math.sin(c.phase * 0.9) * r * 0.7;
    const dx = tx - c.x, dy = ty - c.y;
    const d = Math.hypot(dx, dy) || 1;
    const sp = Math.min(d, def.speed * dt);
    m.move(c, (dx / d) * sp, (dy / d) * sp, def);
    c.moving = true;
    faceToward(c, dx, dy);
  },
};

export { T };
