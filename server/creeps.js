// Server-side creatures. What a creep is (sprite, stats, habitat, time of day,
// temperament) comes from CREEPS in shared/catalog.js; behaviour is a small
// state machine: wander → chase → windup (telegraph) → strike → recover,
// with a leash back home. Adding a creature is data only.
import { CREEPS, TILE, TERRAIN, creepLevelAt } from '../shared/catalog.js';
import { familyAt, inFamily } from '../shared/regions.js';
import { CHAMPS, SPELLS } from '../shared/spells.js';
import { cast, pickSpell } from './abilities.js';
import { elementVs, WHEEL } from '../shared/elements.js';

export const CREEP_KINDS = Object.keys(CREEPS);
// animals mind their own business until you hit them; everything else notices you a little later than it used to
const PASSIVE = new Set(['rat', 'snake', 'boar', 'bear', 'polarbear', 'lion', 'beetle_fire', 'beetle_poison', 'beetle_ice', 'beetle_black', 'shroom', 'sandworm', 'bee', 'worm']);
const AGGRO_RANGE = 0.65;
const SPAWN_MIN = 6, SPAWN_MAX = 15; // tiles from a player
const DESPAWN = 40; // tiles
const PER_PLAYER = 16;
const GLOBAL_CAP = 450;
const LEASH = 18; // tiles from home before giving up a chase
const WINDUP = 0.45; // seconds of telegraph before a strike
const RECOVER = 0.9;

function rand(a, b) { return a + Math.random() * (b - a); }

export { CHAMPS };
const PROJ_EL = { holybolt: 'holy', acid: 'poison', icearrow: 'frost', web: 'poison', firebolt: 'fire', fireball: 'fire', ice: 'frost', wisp: 'frost', spark: 'shock', poison: 'poison', thorn: 'poison', stinger: 'poison', shadow: 'shadow', blood: 'blood' };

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
  constructor(world, isSafe, noSpawn = isSafe) {
    this.world = world;
    this.isSafe = isSafe; // (tx, ty) => true inside Riverhub / claimed land
    this.noSpawn = noSpawn; // isSafe plus a quiet ring around towns
    this.list = new Map();
    this.nextId = 1;
    this.spawnT = 0;
    this.hazards = [];      // telegraphed ground attacks
    this.projectiles = new Map();
    this.nextFx = 1;
    this.fx = [];           // outgoing visual events for the game to broadcast
    this.brain = null;      // world boss AI (server/bosses.js)
    this.pools = [];        // lingering ground effects
    this.pendingStrikes = []; // chain lightning bounces etc.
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
    const p = { id, kind, x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, life, dmg, src, cid, drain: opts.drain, explode: opts.explode, col: opts.col, status: opts.status };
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
        if (inHazard(h, p.s.x, p.s.y - 10)) events.push({ type: 'strike', pid: p.id, dmg: h.dmg, cid: h.cid, src: h.src, el: h.col, status: h.status });
      }
      this.fx.push({ t: 'boom', id: h.id, x: Math.round(h.x), y: Math.round(h.y), shape: h.shape, r: h.r, col: h.col, spike: h.spike });
      if (h.dur) {
        this.pools.push({ x: h.x, y: h.y, r: h.r, until: now + h.dur * 1000, next: now + 500, dmg: h.dmg, cid: h.cid, src: h.src, el: h.col });
        this.fx.push({ t: 'pool', x: Math.round(h.x), y: Math.round(h.y), r: h.r, dur: h.dur, col: h.col });
      }
      if (h.after) h.after();
    }
    for (const s of this.pendingStrikes.splice(0)) events.push({ type: 'strike', ...s });
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const pl = this.pools[i];
      if (now > pl.until) { this.pools.splice(i, 1); continue; }
      if (now < pl.next) continue;
      pl.next = now + 500;
      for (const p of players) if (!p.dead && !this.playerSafe(p) && Math.hypot(p.s.x - pl.x, (p.s.y - 10 - pl.y) / 0.7) < pl.r) events.push({ type: 'strike', pid: p.id, dmg: pl.dmg, cid: pl.cid, src: pl.src, dot: 1, el: pl.el });
    }
    for (const [id, pr] of this.projectiles) {
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
      let done = pr.life <= 0;
      if (!done && this.isSafe(Math.floor(pr.x / TILE), Math.floor(pr.y / TILE))) done = true;
      if (!done) for (const p of players) {
        if (p.dead || this.playerSafe(p)) continue;
        if (Math.hypot(p.s.x - pr.x, p.s.y - 18 - pr.y) < 17) {
          if (!pr.explode) events.push({ type: 'strike', pid: p.id, dmg: pr.dmg, cid: pr.cid, src: pr.src, el: pr.col || PROJ_EL[pr.kind], status: pr.status });
          if (pr.drain) { const c = this.list.get(pr.cid); if (c) c.hp = Math.min(c.maxHp, c.hp + pr.dmg * pr.drain); }
          done = true;
          this.fx.push({ t: 'projEnd', id, x: Math.round(pr.x), y: Math.round(pr.y) });
          break;
        }
      }
      if (done) {
        this.projectiles.delete(id);
        if (pr.explode) {
          for (const p of players) if (!p.dead && !this.playerSafe(p) && Math.hypot(p.s.x - pr.x, p.s.y - 14 - pr.y) < pr.explode) events.push({ type: 'strike', pid: p.id, dmg: pr.dmg, cid: pr.cid, src: pr.src, el: pr.col || 'fire' });
          this.fx.push({ t: 'boom', id: 0, x: Math.round(pr.x), y: Math.round(pr.y), shape: 'circle', r: pr.explode, col: pr.col || 'fire' });
        }
      }
    }
  }

  move(c, dx, dy, def) {
    if (c.st?.root > Date.now()) return false;
    const nx = c.x + dx, ny = c.y + dy;
    if (def.fly) { c.x = nx; c.y = ny; return true; }
    const blocked = (x, y) => this.world.solid(Math.floor(x / TILE), Math.floor(y / TILE)) || this.isSafe(Math.floor(x / TILE), Math.floor(y / TILE));
    let moved = false;
    if (!blocked(nx, c.y)) { c.x = nx; moved = true; }
    if (!blocked(c.x, ny)) { c.y = ny; moved = true; }
    return moved;
  }

  spawn(kind, tx, ty, night, opts = {}) {
    const def = CREEPS[kind];
    const level = def.worldBoss ? def.level : opts.level ?? Math.min(40, creepLevelAt(tx, ty) + (night ? 1 : 0)); // rifts set their own level
    const elite = !def.worldBoss && !opts.minion && !def.noElite && (opts.elite || (!this.noRandomElite && Math.random() < (night ? 0.08 : 0.05) + Math.min(0.06, level * 0.0015)));
    const mod = elite ? CHAMPS[Math.floor(Math.random() * CHAMPS.length)] : null;
    // health grows a little faster than linearly so creatures keep up with gear and skill points
    // early creatures get extra health (x2 at level 1, fading out by level 10) so new players can't one-shot everything
    const early = 1 + Math.max(0, 10 - level) / 9;
    const mul = def.worldBoss ? 1 : (1 + (level - 1) * 0.4 + 0.006 * (level - 1) ** 2) * early;
    const id = this.nextId++;
    const x = tx * TILE + TILE / 2, y = ty * TILE + TILE / 2;
    const c = {
      id, kind, level, elite, x, y, hx: x, hy: y, face: 0, moving: false,
      maxHp: Math.round(def.hp * mul * (elite ? 3 : 1) * (mod?.hp || 1)), dmg: Math.round(def.dmg * (def.worldBoss ? 1 : 1 + (level - 1) * 0.25) * (elite ? 1.5 : 1) * (mod?.dmg || 1)),
      // creature XP: 0.6× early, easing to 0.3× from level 15 (levels should take minutes, not seconds)
      xp: Math.round(def.xp * (def.worldBoss ? 1 : (0.6 - 0.03 * Math.min(10, Math.max(0, level - 5))) * (1 + (level - 1) * 0.4)) * (elite ? 3 : 1)), mod: mod ? mod.key : null, spd: mod?.speed || 1, cd: rand(0.5, 2),
      state: 'wander', t: 0, tx: x, ty: y, target: 0, hit: -1e9, phase: Math.random() * 10, angry: false, kx: 0, ky: 0,
    };
    c.hp = c.maxHp;
    c.spells = [...(def.spells || []), ...(mod?.spells || [])];
    c.el = mod && WHEEL.includes(mod.aura) ? mod.aura : def.el || null;
    c.st = {};
    c.scd = rand(1, 3);
    if (opts.minion) { c.minion = true; c.maxHp = c.hp = Math.round(c.maxHp * 0.7); }
    this.list.set(id, c);
    // champions bring a pack of minions that share a taste of their magic
    if (elite && !def.spawner) {
      const n = Math.floor(rand(2, 4));
      for (let i = 0; i < n; i++) {
        const ex = tx + Math.floor(rand(-2, 3)), ey = ty + Math.floor(rand(-2, 3));
        if (this.world.solid(ex, ey) && !def.fly) continue;
        const m = this.spawn(kind, ex, ey, night, { minion: true });
        m.hx = c.hx; m.hy = c.hy; m.leader = c.id;
        if (mod?.spells && Math.random() < 0.5) m.spells.push(mod.spells[0]);
      }
    }
    return c;
  }

  // on land, but within a few tiles of a river or lake (where the Drowned climb out)
  nearWater(tx, ty) {
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const k = TERRAIN[this.world.tile(tx + dx, ty + dy).g]?.key; if (k === 'water' || k === 'deep') return true; }
    return false;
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
        if (this.noSpawn(tx, ty) || this.world.gen?.arenaAt(tx, ty)) continue; // no creatures in town, on claims or in arenas
        const g = this.world.tile(tx, ty).g;
        const lvlHere = creepLevelAt(tx, ty) + (night ? 1 : 0);
        const choices = Object.entries(CREEPS).filter(([, d]) => !d.noSpawn && d.where.includes(TERRAIN[g]?.key) && !(d.night && !night) && !(d.day && night) && (!d.minLvl || lvlHere >= d.minLvl) && (!d.minDist || Math.hypot(tx, ty) >= d.minDist) && (!d.nearWater || this.nearWater(tx, ty)));
        // each region has its own family of creatures (shared/regions.js); if none of them fits here
        // (terrain, time of day), the gentle wild critters fill in, more sparsely
        const fam = familyAt(tx, ty);
        let pool = choices.filter(([k]) => inFamily(k, fam)), thin = 1;
        if (!pool.length) { pool = choices.filter(([k]) => inFamily(k, 'wilds')); thin = 0.5; }
        if (!pool.length) continue;
        // level banding: creatures near their tier show up most, outlevelled ones fade away
        const weight = (d) => { const over = lvlHere - (d.minLvl || 1); return thin * d.density * (over > 14 ? 0.08 : over > 9 ? 0.35 : over < 6 ? 1.6 : 1); };
        const total = pool.reduce((s, [, d]) => s + weight(d), 0);
        if (Math.random() > Math.min(1, total)) continue;
        let pick = Math.random() * total, kind = pool[0][0];
        for (const [k, d] of pool) { pick -= weight(d); if (pick <= 0) { kind = k; break; } }
        if (!CREEPS[kind].fly && this.world.solid(tx, ty)) continue;
        const first = this.spawn(kind, tx, ty, night);
        // Diablo-style adds: bigger packs deeper in; from level 15 most creatures roam in groups
        const pk = CREEPS[kind].pack || (lvlHere >= 15 && !CREEPS[kind].spawner && !CREEPS[kind].boss ? [1, 2] : null);
        if (pk) {
          const extra = Math.floor(rand(pk[0], pk[1] + 1)) - 1 + Math.floor(Math.max(0, lvlHere - 8) / 9);
          for (let k = 0; k < extra; k++) {
            const ex = tx + Math.floor(rand(-2, 3)), ey = ty + Math.floor(rand(-2, 3));
            if (!this.world.solid(ex, ey) && !this.noSpawn(ex, ey)) { const m = this.spawn(kind, ex, ey, night); m.hx = first.hx; m.hy = first.hy; }
          }
        }
        // a healer tags along with some packs (about 30% from level 4): kill it first
        if (!CREEPS[kind].support && (pk || CREEPS[kind].escort) && lvlHere >= 4 && Math.random() < 0.3) {
          const opts = ['mender', ...(lvlHere >= 8 ? ['drummer'] : []), ...(night && lvlHere >= 9 ? ['bonepriest', 'bonepriest'] : []), ...(lvlHere >= 13 ? ['priest'] : []), ...(lvlHere >= 16 ? ['witchdoctor'] : [])];
          const hk = opts[Math.floor(Math.random() * opts.length)];
          const ex = tx + Math.floor(rand(-3, 4)), ey = ty + Math.floor(rand(-3, 4));
          if (!this.world.solid(ex, ey) && !this.noSpawn(ex, ey) && !this.world.gen?.arenaAt(ex, ey)) { const m = this.spawn(hk, ex, ey, night); m.hx = first.hx; m.hy = first.hy; }
        }
        // shooters escort melee creatures: they hang back while the others close in
        const esc = CREEPS[kind].escort;
        if (esc && Math.random() < 0.55) {
          const ek = esc[Math.floor(Math.random() * esc.length)];
          const n = 1 + (lvlHere >= 14 && Math.random() < 0.5 ? 1 : 0);
          for (let k = 0; k < n; k++) {
            const ex = tx + Math.floor(rand(-3, 4)), ey = ty + Math.floor(rand(-3, 4));
            if (!this.world.solid(ex, ey) && !this.noSpawn(ex, ey) && !this.world.gen?.arenaAt(ex, ey)) { const m = this.spawn(ek, ex, ey, night); m.hx = first.hx; m.hy = first.hy; }
          }
        }
      }
    }
    const byId = new Map(players.map((p) => [p.id, p]));
    this.stepHazards(dt, players, events);
    for (const c of this.list.values()) {
      const def = CREEPS[c.kind];
      if (c.mightUntil && Date.now() > c.mightUntil) { c.dmg = c.baseDmg; c.mightUntil = 0; } // War Cry wore off
      let nearest = Infinity;
      for (const p of players) nearest = Math.min(nearest, Math.hypot(c.x - p.s.x, c.y - p.s.y));
      if (def.worldBoss) { if (this.brain) this.brain(c, dt, players, events); continue; }
      if (def.spawner) this.stepSpawner(c, def, dt, players);
      if (c.st && (c.st.burn || c.st.poison)) this.stepDots(c, events);
      if (def.regen && Date.now() - c.hit > 3000) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * def.regen * dt);
      c.cd -= dt;
      c.scd -= dt;
      // night creatures leave at dawn (and day creatures at dusk), but only out of sight and never mid-fight
      const offstage = !c.target && nearest > 20 * TILE;
      if (nearest > DESPAWN * TILE || (offstage && def.night && !night && Math.random() < dt * 0.15) || (offstage && def.day && night && Math.random() < dt * 0.15)) {
        this.list.delete(c.id);
        continue;
      }
      if (c.kx || c.ky) {
        this.move(c, c.kx * dt, c.ky * dt, def);
        c.kx *= Math.exp(-dt * 9); c.ky *= Math.exp(-dt * 9);
        if (Math.hypot(c.kx, c.ky) < 5) c.kx = c.ky = 0;
      }
      if (c.frozenUntil > Date.now()) { c.moving = false; if (c.state === 'windup') { c.state = 'recover'; c.t = RECOVER; } continue; }
      if (c.thief) continue; // the dream thief is steered by its rift
      if (c.siege && !c.target) continue; // so are siege raiders heading for the lantern (until someone hits them)
      const ev = this.think(c, def, dt, players, byId);
      if (ev) events.push(ev);
    }
    return events;
  }

  // a champion and its minions fight as one: pulling any of them (being noticed or hit) brings the
  // whole pack onto that player, so an elite can't be peeled away from its adds
  pullPack(c, pid) {
    const lead = c.leader || (c.elite ? c.id : 0);
    if (!lead || !pid) return;
    for (const k of this.list.values()) {
      if (k === c || (k.id !== lead && k.leader !== lead) || k.hp <= 0) continue;
      if (k.target && k.state !== 'wander' && k.state !== 'return') continue; // already fighting someone
      k.target = pid; k.state = 'chase'; k.angry = true;
    }
  }

  playerSafe(p) { return this.isSafe(Math.floor(p.s.x / TILE), Math.floor(p.s.y / TILE)); }

  think(c, def, dt, players, byId) {
    if (c.st?.fear > Date.now()) {
      // run away from the nearest player
      let near = null, nd = 1e9;
      for (const p of players) { const d = Math.hypot(p.s.x - c.x, p.s.y - c.y); if (d < nd) { nd = d; near = p; } }
      if (near) { const dx = c.x - near.s.x, dy = c.y - near.s.y, d = Math.hypot(dx, dy) || 1; faceToward(c, dx, dy); c.moving = this.move(c, (dx / d) * def.speed * 1.3 * dt, (dy / d) * def.speed * 1.3 * dt, def); }
      if (c.state === 'windup' || c.state === 'casting') c.state = 'recover';
      return null;
    }
    const home = Math.hypot(c.x - c.hx, c.y - c.hy) / TILE;
    let target = c.target ? byId.get(c.target) : null;
    if (target && (target.dead || this.playerSafe(target) || home > LEASH)) { c.target = 0; target = null; c.state = 'return'; c.angry = false; }
    // aggressive creeps notice nearby players
    if (!target && c.state !== 'return' && def.aggro > 0 && !PASSIVE.has(c.kind)) {
      let best = null, bd = def.aggro * TILE * AGGRO_RANGE;
      for (const p of players) {
        if (p.dead || this.playerSafe(p)) continue;
        if (this.levelOf && c.level + 7 <= (this.levelOf(p.id) || 0)) continue; // far below you: not worth their while
        const d = Math.hypot(p.s.x - c.x, p.s.y - c.y);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) { c.target = best.id; target = best; c.state = 'chase'; this.pullPack(c, best.id); }
    }
    switch (c.state) {
      case 'chase': {
        if (!target) { c.state = 'wander'; break; }
        const dx = target.s.x - c.x, dy = target.s.y - 6 - c.y;
        const d = Math.hypot(dx, dy) || 1;
        faceToward(c, dx, dy);
        const sk = pickSpell(this, c, target, d);
        if (sk) {
          const S = SPELLS[sk];
          c.state = 'casting'; c.t = S.cast; c.spell = sk; c.moving = false;
          c.scd = S.cd * rand(0.8, 1.2) / (c.elite ? 1.4 : 1);
          this.fx.push({ t: 'cast', id: c.id, x: Math.round(c.x), y: Math.round(c.y), el: S.el, d: S.cast, n: S.name, big: c.elite ? 1 : 0 });
          break;
        }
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
        const hs = (c.hasteUntil > Date.now() ? 1.6 : 1) * (c.st?.chill > Date.now() ? 0.6 : 1);
        c.moving = this.move(c, (dx / d) * def.chase * c.spd * hs * dt, (dy / d) * def.chase * c.spd * hs * dt, def);
        break;
      }
      case 'casting': {
        c.t -= dt;
        if (target) faceToward(c, target.s.x - c.x, target.s.y - c.y);
        if (c.t > 0) break;
        const S = SPELLS[c.spell];
        const busy = cast(this, c, S, { target, players, dmg: c.dmg * 0.75 * (c.st?.curse > Date.now() ? 0.75 : 1), src: `${c.elite ? 'a champion ' : 'a '}${def.name}'s ${S.name}`, fly: def.fly });
        c.state = 'recover'; c.t = Math.max(0.35, busy / 1000);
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
            this.shoot(c.x, c.y - 20, ang, R.speed, R.kind, c.dmg, def.name, c.id, { drain: R.drain, life: (R.range * 1.4) / R.speed, status: R.status });
          }
          break;
        }
        if (target && !target.dead && !this.playerSafe(target)) {
          const d = Math.hypot(target.s.x - c.x, target.s.y - 6 - c.y);
          // lunge a little toward the target as the strike lands
          const dx = target.s.x - c.x, dy = target.s.y - c.y, dd = Math.hypot(dx, dy) || 1;
          c.kx = (dx / dd) * 160; c.ky = (dy / dd) * 160;
          if (d < def.reach + 14) {
            if (c.st?.blind > Date.now() && Math.random() < 0.5) { this.fx.push({ t: 'miss', x: Math.round(target.s.x), y: Math.round(target.s.y - 40) }); break; }
            if (c.mod === 'vampiric') c.hp = Math.min(c.maxHp, c.hp + c.dmg * 0.6);
            return { type: 'strike', pid: target.id, dmg: c.dmg * (c.st?.curse > Date.now() ? 0.75 : 1), cid: c.id, status: def.hitStatus, el: def.hitEl };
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
    const ev = elementVs(opts.el, c.el);
    // fighting above your level: -10% damage per level the creature is above you (down to half)
    const atk = pid && this.levelOf ? this.levelOf(pid) : null;
    const gap = atk ? Math.max(0.5, 1 - 0.1 * Math.max(0, c.level - atk)) : 1;
    c.st ||= {};
    const shockAmp = c.st.shock > now ? (c.st.overload ? 1.5 : 1.25) : 1;
    const shat = opts.shatter && (c.frozenUntil > now || c.st.chill > now) ? 1.4 : 1;
    const armor = 1 - (CREEPS[c.kind].armor || 0); // a carried shield blocks part of every blow
    const amount = Math.round(dmg * (crit ? 2 : 1) * (0.9 + Math.random() * 0.2) * (c.shieldUntil > now ? 0.5 : 1) * ev.mult * shockAmp * shat * gap * armor);
    // statuses
    if (pid) c.st.src = pid;
    if (opts.burn) c.st.burn = { until: now + 3000, dps: Math.max(c.st.burn?.until > now ? c.st.burn.dps : 0, (dmg * opts.burn) * ev.mult) };
    if (opts.chill) c.st.chill = Math.max(c.st.chill || 0, now + opts.chill * 1000);
    if (opts.shock) { c.st.shock = Math.max(c.st.shock || 0, now + opts.shock * 1000); c.st.overload = !!opts.overload; }
    if (opts.curse) c.st.curse = Math.max(c.st.curse || 0, now + opts.curse * 1000);
    const boss = CREEPS[c.kind].worldBoss;
    for (const k of ['root', 'silence', 'fear', 'blind']) if (opts[k]) c.st[k] = Math.max(c.st[k] || 0, now + opts[k] * 1000 * (boss ? 0.25 : 1));
    if (opts.poison) { const st = c.st.poison?.until > now ? c.st.poison.stacks : 0; c.st.poison = { stacks: Math.min(opts.maxStacks || 5, st + opts.poison), until: now + 4000, per: Math.max(c.st.poison?.per || 0, dmg * 0.22 * ev.mult) }; }
    c.hp -= amount;
    c.hit = now;
    const kd = Math.hypot(c.x - fromX, c.y - fromY) || 1;
    const big = CREEPS[c.kind].worldBoss || CREEPS[c.kind].speed === 0;
    const kb = big ? 0 : (opts.knock ?? (crit ? 420 : 300)) / (CREEPS[c.kind].scale || 1);
    c.kx = ((c.x - fromX) / kd) * kb;
    c.ky = ((c.y - fromY) / kd) * kb;
    if (big) { opts = { ...opts, freeze: 0, stun: 0 }; }
    if (opts.freeze) { c.frozenUntil = now + opts.freeze * 1000; c.kx = c.ky = 0; }
    if (opts.stun) c.frozenUntil = Math.max(c.frozenUntil || 0, now + opts.stun * 1000);
    if (pid) { c.target = pid; this.pullPack(c, pid); }
    c.angry = true;
    if (c.state === 'wander' || c.state === 'return') c.state = 'chase';
    if (c.state === 'windup' && !big) { c.state = 'recover'; c.t = RECOVER * 0.6; }
    const killed = c.hp <= 0;
    if (killed) {
      this.list.delete(c.id);
      const sp = CREEPS[c.kind].split;
      if (sp) for (let i = 0; i < sp.n; i++) {
        const k = this.spawn(sp.kind, Math.floor(c.x / TILE), Math.floor(c.y / TILE), false, { minion: true });
        const an = (i / sp.n) * Math.PI * 2;
        k.x = c.x + Math.cos(an) * 20; k.y = c.y + Math.sin(an) * 14; k.hx = k.x; k.hy = k.y; k.kx = Math.cos(an) * 260; k.ky = Math.sin(an) * 260;
        k.target = pid || c.target; k.state = 'chase'; k.angry = true;
      }
      if (c.mod === 'explosive') this.hazard({ shape: 'circle', x: c.x, y: c.y, r: 70, delay: 0.9, dmg: c.dmg * 1.4, cid: c.id, src: `an exploding ${CREEPS[c.kind].name}` });
    }
    return { id: c.id, x: c.x, y: c.y, amount, crit, killed, kind: c.kind, level: c.level, elite: c.elite, xp: c.xp, mod: c.mod, ref: c, ef: ev.ef, el: opts.el };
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

  ray(x, y, ux, uy, range, dmg, now, critChance, opts = {}) {
    const f = this.firstOnRay(x, y, ux, uy, range);
    if (!f) return null;
    const h = this.damage(f.c, dmg, now, critChance, x, y, opts.pid || null, { knock: 220, ...opts });
    h.dist = f.dist;
    return h;
  }

  slash(p, face, dmg, now, critChance = 0.15, opts = {}) {
    const dirs = [[0, 1], [-1, 0], [1, 0], [0, -1]];
    const [fx, fy] = dirs[face] || dirs[0];
    const ox = p.s.x, oy = p.s.y - 14;
    const hits = [];
    for (const c of this.list.values()) {
      const dx = c.x - ox, dy = c.y - 8 - oy;
      const d = Math.hypot(dx, dy);
      if (d > (opts.reach || 58)) continue;
      if (d > 14 && (dx * fx + dy * fy) / d < 0.15) continue; // behind you
      hits.push(this.damage(c, dmg, now, critChance, p.s.x, p.s.y, p.id, opts));
    }
    return hits;
  }

  // burning and poison tick twice a second; kills are credited to whoever applied them
  stepDots(c, events) {
    const now = Date.now();
    if ((c.nextDot || 0) > now) return;
    c.nextDot = now + 500;
    let dmg = 0;
    if (c.st.burn) { if (c.st.burn.until > now) dmg += c.st.burn.dps * 0.5; else delete c.st.burn; }
    if (c.st.poison) { if (c.st.poison.until > now) dmg += c.st.poison.per * c.st.poison.stacks * 0.5; else delete c.st.poison; }
    if (dmg <= 0) return;
    const amount = Math.max(1, Math.round(dmg * (c.st.shock > now ? 1.25 : 1)));
    c.hp -= amount;
    const killed = c.hp <= 0;
    if (killed) this.list.delete(c.id);
    events.push({ type: 'dot', pid: c.st.src, hits: [{ id: c.id, x: c.x, y: c.y, amount, crit: false, killed, kind: c.kind, level: c.level, elite: c.elite, xp: c.xp, mod: c.mod, ref: c, dot: c.st.burn ? 'fire' : 'poison' }] });
  }

  // nests and portals keep spawning while players are near
  stepSpawner(c, def, dt, players) {
    const S = def.spawner;
    const near = players.some((p) => !p.dead && Math.hypot(p.s.x - c.x, p.s.y - c.y) < 13 * TILE);
    if (!near) return;
    c.spT = (c.spT ?? 1) - dt;
    if (c.spT > 0) return;
    c.spT = S.every * rand(0.8, 1.2);
    let n = 0;
    for (const m of this.list.values()) if (m.summoner === c.id) n++;
    if (n >= S.max) return;
    const pool = S.kinds.filter((k) => !CREEPS[k].minLvl || CREEPS[k].minLvl <= c.level + 1);
    const kind = pool[Math.floor(Math.random() * pool.length)] || 'slime';
    const an = Math.random() * Math.PI * 2, r = rand(30, 60);
    const m = this.spawn(kind, Math.floor(c.x / TILE), Math.floor(c.y / TILE), false, { minion: true });
    m.x = c.x + Math.cos(an) * r; m.y = c.y + Math.sin(an) * r * 0.7; m.hx = c.x; m.hy = c.y;
    m.summoner = c.id; m.angry = true; m.xp = Math.round(m.xp * 0.5);
    if (S.casters && Math.random() < S.casters) { const keys = ['firebolt', 'frostbolt', 'chain', 'poisonpool', 'shadowbolt', 'lightning', 'firepool', 'icespikes']; m.spells.push(keys[Math.floor(Math.random() * keys.length)]); }
    const tgt = players.find((p) => !p.dead && Math.hypot(p.s.x - c.x, p.s.y - c.y) < 13 * TILE && !this.playerSafe(p));
    if (tgt) { m.target = tgt.id; m.state = 'chase'; }
    this.fx.push({ t: 'summon', x: Math.round(m.x), y: Math.round(m.y), col: def.spawner.col || 'shadow' });
  }

  snapshot(x, y, range, now) {
    const out = [];
    for (const c of this.list.values()) {
      if (Math.abs(c.x - x) > range || Math.abs(c.y - y) > range) continue;
      const flags = (now - c.hit < 220 ? 1 : 0) | (c.state === 'windup' || c.state === 'chargeWind' || c.state === 'casting' || c.casting > now ? 2 : 0) | (c.minion ? 32 : 0) | (c.state === 'casting' || c.casting > now ? 64 : 0) | (c.st?.burn?.until > now ? 128 : 0) | (c.st?.chill > now ? 256 : 0) | (c.st?.shock > now ? 512 : 0) | (c.st?.poison?.until > now ? 1024 : 0) | (c.st?.curse > now ? 2048 : 0) | (c.st?.root > now ? 4096 : 0) | (c.st?.silence > now ? 8192 : 0) | (c.st?.fear > now ? 16384 : 0) | (c.st?.blind > now ? 32768 : 0) | (c.elite ? 4 : 0) | (c.target ? 8 : 0) | (c.frozenUntil > now ? 16 : 0) | (c.mightUntil > now || c.hasteUntil > now || c.shieldUntil > now ? 65536 : 0);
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
