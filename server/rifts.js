// Dream Rifts, the server side. A run: Moth's intro (each member watches it on their own screen),
// then FLOORS random floors (fight / chase / circle / siege) and a boss, in a private arena in the
// Dreaming. Fallen members stay down until the floor is cleared; if everyone falls, the run ends.
import { TILE, CREEPS } from '../shared/catalog.js';
import { riftFee, RIFT_LEVEL, RIFT_R, FLOORS, FLOOR_TYPES, RIFT_FACTIONS, slotCentre } from '../shared/rifts.js';
import { makeItem, randomBase } from '../shared/items.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const TYPES = ['fight', 'chase', 'circle', 'siege'];

export class Rifts {
  constructor(game) {
    this.g = game;
    this.runs = new Map(); // id -> run
    this.nextId = 1;
  }

  riftstones() { return this.g.world.gen.village.extras.riftstones || []; }
  stoneNear(p, r = 4.5) { return this.riftstones().find((s) => Math.hypot(p.s.x / TILE - (s.x + 1), p.s.y / TILE - (s.y + 0.5)) < r); }

  // ---- entering -------------------------------------------------------------------------------
  enter(p) {
    const g = this.g;
    if (p.rift) return;
    const stone = this.stoneNear(p);
    if (!stone) return g.send(p, { t: 'toast', m: 'Walk up to the Riftstone.', bad: true });
    if (p.prog.level < RIFT_LEVEL) return g.send(p, { t: 'toast', m: `The Riftstone ignores you. Come back at level ${RIFT_LEVEL}.`, bad: true });
    if (p.dead) return;
    if (p.inv.coins < riftFee(p.prog.level)) return g.send(p, { t: 'toast', m: `The Riftstone wants ${riftFee(p.prog.level)} coins to let you dream.`, bad: true });
    // the party members standing with you come along (if they can pay their own way)
    const members = [p];
    if (p.party) for (const q of g.players.values()) {
      if (q === p || q.party !== p.party || q.rift || q.dead || q.prog.level < RIFT_LEVEL) continue;
      if (Math.hypot(q.s.x - p.s.x, q.s.y - p.s.y) >= 8 * TILE) continue;
      if (q.inv.coins < riftFee(q.prog.level)) { g.send(q, { t: 'toast', m: `You can’t pay the Riftstone (${riftFee(q.prog.level)} coins): your party dreams without you.`, bad: true }); continue; }
      members.push(q);
    }
    for (const m of members) { const fee = riftFee(m.prog.level); m.inv.coins -= fee; g.sendInv(m); g.send(m, { t: 'toast', m: `🪙 −${fee} coins: the Riftstone takes its due.` }); }
    let slot = 0;
    const used = new Set([...this.runs.values()].map((r) => r.slot));
    while (used.has(slot)) slot++;
    const faction = pick(Object.keys(RIFT_FACTIONS));
    const floors = [];
    for (let i = 0; i < FLOORS; i++) { let t; do t = pick(TYPES); while (i > 0 && t === floors[i - 1]); floors.push(t); }
    floors.push('boss');
    const run = {
      id: this.nextId++, slot, c: slotCentre(slot), stone, faction, floors, floor: -1, phase: 'intro', t: 0, start: Date.now(),
      members: new Set(members.map((m) => m.id)), ready: new Set(), creeps: new Set(), level: Math.round(members.reduce((a, m) => a + m.prog.level, 0) / members.length),
    };
    this.runs.set(run.id, run);
    for (const m of members) {
      m.rift = run.id;
      const first = !m.prog.riftSeen;
      m.prog.riftSeen = true;
      g.send(m, { t: 'riftIntro', first, faction: RIFT_FACTIONS[faction].name, floors: floors.length });
    }
    run.t = 45; // at most this long for everyone to finish Moth's words
  }

  // a member finished the intro on their screen
  ready(p) {
    const run = this.runs.get(p.rift);
    if (!run || run.phase !== 'intro') return;
    run.ready.add(p.id);
    if ([...run.members].every((id) => run.ready.has(id) || !this.g.players.has(id))) run.t = 0;
  }

  // ---- the loop ---------------------------------------------------------------------------------
  step(dt) {
    for (const run of this.runs.values()) {
      const members = [...run.members].map((id) => this.g.players.get(id)).filter(Boolean);
      if (!members.length) { this.cleanup(run); continue; }
      run.t -= dt;
      if (run.phase === 'intro') { if (run.t <= 0) this.begin(run, members); continue; }
      for (const id of run.creeps) if (!this.g.creeps.list.has(id)) run.creeps.delete(id);
      if (run.phase === 'between') { if (run.t <= 0) this.nextFloor(run, members); this.broadcast(run, members); continue; }
      if (run.phase !== 'floor') continue;
      if (members.every((m) => m.dead)) { this.end(run, members, false, 'Everyone fell. The dream lets you go.'); continue; }
      this[`step_${run.type}`](run, members, dt);
      if (!this.runs.has(run.id)) continue; // that floor ended the run: no more status for it
      this.broadcast(run, members, dt);
    }
  }

  begin(run, members) {
    for (const m of members) { this.g.teleport(m, run.c.x, run.c.y + 2, 'You fall into the dream…'); this.g.send(m, { t: 'riftIn' }); }
    run.phase = 'between'; run.t = 3;
  }

  nextFloor(run, members) {
    run.floor++;
    run.type = run.floors[run.floor];
    run.phase = 'floor';
    run.wave = 0; run.t = 0; run.spawnT = 0; run.ring = null; run.lantern = null; run.thief = null;
    const F = FLOOR_TYPES[run.type];
    const label = `${run.floor === run.floors.length - 1 ? 'The last floor' : `Floor ${run.floor + 1} of ${run.floors.length}`} · ${F.name}`;
    for (const m of members) this.g.send(m, { t: 'riftFloor', floor: run.floor, of: run.floors.length, type: run.type, label, text: F.text });
    if (run.type === 'fight') { run.waves = 3; this.wave(run, members); }
    if (run.type === 'chase') {
      run.t = 40;
      const th = this.spawn(run, 'bandit', RIFT_R - 4, { thief: true });
      th.maxHp = th.hp = Math.round(th.maxHp * 1.6); th.thief = true; run.thief = th.id;
      for (let i = 0; i < 2 + members.length; i++) this.spawn(run, pick(RIFT_FACTIONS[run.faction].kinds), RIFT_R - 3);
    }
    if (run.type === 'circle') { run.t = 40; run.ring = { r0: RIFT_R - 2, r: RIFT_R - 2 }; }
    if (run.type === 'siege') { run.t = 60; run.lantern = { hp: 100 }; }
    if (run.type === 'boss') {
      const F2 = RIFT_FACTIONS[run.faction];
      const b = this.spawn(run, F2.boss, 7, { elite: true, boss: true });
      b.maxHp = b.hp = Math.round(b.maxHp * (3 + members.length * 1.5)); b.riftBoss = true; run.boss = b.id;
      run.spawnT = 12;
    }
  }

  // a creature of this run, somewhere near the edge of the arena, coming for the players
  spawn(run, kind, dist = RIFT_R - 3, opts = {}) {
    const a = Math.random() * Math.PI * 2;
    const tx = Math.round(run.c.x + Math.cos(a) * dist), ty = Math.round(run.c.y + Math.sin(a) * dist);
    const c = this.g.creeps.spawn(kind, tx, ty, true, { level: run.level + (opts.boss ? 2 : 0), elite: !!opts.elite });
    c.rift = run.id;
    c.hx = run.c.x * TILE; c.hy = run.c.y * TILE; // their home is the middle of the arena
    const target = [...run.members].map((id) => this.g.players.get(id)).filter((q) => q && !q.dead);
    if (run.type === 'siege' && !opts.thief && Math.random() < 0.75) { c.siege = true; c.target = 0; c.state = 'wander'; } // for the lantern
    else if (target.length && !opts.thief) { c.target = pick(target).id; c.state = 'chase'; c.angry = true; }
    run.creeps.add(c.id);
    return c;
  }

  wave(run, members) {
    run.wave++;
    const n = 3 + members.length * 2 + run.floor;
    for (let i = 0; i < n; i++) this.spawn(run, pick(RIFT_FACTIONS[run.faction].kinds));
  }

  // ---- floors -------------------------------------------------------------------------------------
  step_fight(run, members) {
    if (run.creeps.size) return;
    if (run.wave < run.waves) this.wave(run, members); else this.cleared(run, members);
  }

  step_chase(run, members, dt) {
    const th = this.g.creeps.list.get(run.thief);
    if (!th) return this.cleared(run, members, { caught: true }); // caught!
    // the thief runs away from the nearest dreamer, round and round the arena
    let near = null, nd = Infinity;
    for (const m of members) { if (m.dead) continue; const d = Math.hypot(m.s.x - th.x, m.s.y - th.y); if (d < nd) { nd = d; near = m; } }
    if (near) {
      const cx = run.c.x * TILE, cy = run.c.y * TILE;
      // every few seconds it stumbles for a moment: that's your chance
      th.trip = (th.trip ?? 3.5 + Math.random() * 2) - dt;
      if (th.trip < 0) { if (th.trip < -0.6) th.trip = 3.5 + Math.random() * 2.5; th.moving = false; th.target = 0; th.state = 'flee'; }
      else {
        // away from you, and sideways around the arena rather than into a wall
        let ax = th.x - near.s.x, ay = th.y - near.s.y;
        const La = Math.hypot(ax, ay) || 1; ax /= La; ay /= La;
        const rx = th.x - cx, ry = th.y - cy, fromC = Math.hypot(rx, ry) || 1;
        th.spin ||= Math.random() < 0.5 ? 1 : -1;
        const edge = Math.max(0, (fromC - (RIFT_R - 5) * TILE) / (2 * TILE)) * (nd < 2.5 * TILE ? 0.5 : 1); // 0 inside, 1+ near the stones
        ax = ax * (1 - Math.min(1, edge)) + (-ry / fromC) * th.spin * Math.min(1, edge) - (rx / fromC) * edge * 0.6;
        ay = ay * (1 - Math.min(1, edge)) + (rx / fromC) * th.spin * Math.min(1, edge) - (ry / fromC) * edge * 0.6;
        const L = Math.hypot(ax, ay) || 1, sp = (nd < 3 * TILE ? 205 : nd < 6 * TILE ? 175 : 95) * dt; // faster than walking (150), slower than sprinting (240)
        // blocked (a standing stone, the edge)? try veering off at wider and wider angles
        let ok = false;
        for (const rot of [0, 0.6 * th.spin, -0.6 * th.spin, 1.3 * th.spin, -1.3 * th.spin, 2.2 * th.spin]) {
          const ux = (ax / L) * Math.cos(rot) - (ay / L) * Math.sin(rot), uy = (ax / L) * Math.sin(rot) + (ay / L) * Math.cos(rot);
          const x0 = th.x, y0 = th.y;
          if (this.g.creeps.move(th, ux * sp, uy * sp, CREEPS[th.kind]) && Math.hypot(th.x - x0, th.y - y0) > sp * 0.7) { ok = true; ax = ux; ay = uy; break; }
        }
        if (!ok) th.spin = -th.spin;
        th.moving = true; th.face = Math.abs(ax) > Math.abs(ay) ? (ax < 0 ? 1 : 2) : (ay < 0 ? 3 : 0);
        th.target = 0; th.state = 'flee';
      }
    }
    if (run.t <= 0) { this.g.creeps.list.delete(th.id); this.cleared(run, members, { caught: false }); }
  }

  step_circle(run, members, dt) {
    const k = Math.max(0, run.t / 40);
    run.ring.r = 3 + (run.ring.r0 - 3) * k;
    run.spawnT -= dt;
    if (run.spawnT <= 0) { run.spawnT = 4.5; for (let i = 0; i < 1 + Math.floor(members.length / 2); i++) this.spawn(run, pick(RIFT_FACTIONS[run.faction].kinds)); }
    // outside the light, the dream bites
    for (const m of members) {
      if (m.dead) continue;
      const d = Math.hypot(m.s.x / TILE - run.c.x, m.s.y / TILE - run.c.y);
      if (d > run.ring.r) { m.riftBite = (m.riftBite || 0) + dt; if (m.riftBite > 0.5) { m.riftBite = 0; this.g.hurt(m, Math.max(4, m.maxHp * 0.05), { name: 'the dark', dot: true }); } }
    }
    if (run.t <= 0) { for (const id of run.creeps) this.g.creeps.list.delete(id); run.creeps.clear(); this.cleared(run, members); }
  }

  step_siege(run, members, dt) {
    run.spawnT -= dt;
    if (run.spawnT <= 0 && run.t > 8) { run.spawnT = 7; this.wave(run, members); }
    // creatures that reach the lantern gnaw at it
    const lx = run.c.x * TILE + 16, ly = run.c.y * TILE + 16;
    let gnaw = 0;
    for (const id of run.creeps) {
      const c = this.g.creeps.list.get(id); if (!c) continue;
      const d = Math.hypot(c.x - lx, c.y - ly);
      if (c.siege && !c.target) {
        if (d > 40) { const sp = (CREEPS[c.kind].chase || CREEPS[c.kind].speed || 60) * 0.8 * dt, dx = (lx - c.x) / d, dy = (ly - c.y) / d; this.g.creeps.move(c, dx * sp, dy * sp, CREEPS[c.kind]); c.moving = true; c.face = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0); }
        else { c.moving = false; c.face = ly < c.y ? 3 : 0; }
      }
      if (d < 56) gnaw++;
    }
    run.lantern.hp = Math.max(0, run.lantern.hp - Math.min(5, gnaw) * 0.9 * dt); // at most ~4.5/s: a lost lantern takes 20+ s of nobody defending
    if (run.lantern.hp <= 0) return this.end(run, members, false, 'The lantern went out. The dream closes around you…');
    if (run.t <= 0) { for (const id of run.creeps) this.g.creeps.list.delete(id); run.creeps.clear(); this.cleared(run, members); }
  }

  step_boss(run, members, dt) {
    if (!this.g.creeps.list.has(run.boss)) return this.end(run, members, true, 'The Warden falls. The dream gives something back.');
    run.spawnT -= dt;
    if (run.spawnT <= 0) { run.spawnT = 14; for (let i = 0; i < 2 + members.length; i++) this.spawn(run, pick(RIFT_FACTIONS[run.faction].kinds)); }
  }

  // ---- results -----------------------------------------------------------------------------------
  cleared(run, members, extra = {}) {
    run.phase = 'between'; run.t = 4;
    const g = this.g;
    for (const m of members) {
      if (m.dead) { m.dead = false; m.hp = Math.round(m.maxHp * 0.5); g.teleport(m, run.c.x, run.c.y + 1, 'The dream lets you stand again.'); g.stats(m); }
      const xp = 40 + run.floor * 25 + run.level * 6;
      const coins = Math.round((8 + run.level * 2) * (run.floor + 1) * (extra.caught === false ? 0.5 : 1));
      m.inv.coins += coins; g.sendInv(m);
      g.giveXp(m, xp, 'Dream floor cleared');
      if (extra.caught) g.giveItem(m, makeItem(randomBase(m.prog.level, Math.random, undefined, m.prog.cls), { rarity: 1 + (Math.random() < 0.35 ? 1 : 0), ilvl: m.prog.level }), 'the dream thief');
      g.send(m, { t: 'riftCleared', floor: run.floor, coins, caught: extra.caught });
    }
  }

  end(run, members, win, line) {
    const g = this.g;
    const time = Math.round((Date.now() - run.start) / 1000);
    const floors = win ? run.floors.length : Math.max(0, run.floor);
    for (const m of members) {
      if (win) g.giveItem(m, makeItem(randomBase(m.prog.level + 2, Math.random, undefined, m.prog.cls), { rarity: 2 + (Math.random() < 0.3 ? 1 : 0), ilvl: m.prog.level + 2 }), 'the Warden');
      if (m.user && !m.user.guest) g.s.riftRecord.run(m.id, m.name, floors, win ? time : null, Date.now());
      m.rift = null;
      if (m.dead) { m.dead = false; m.hp = Math.round(m.maxHp * 0.5); g.stats(m); }
      g.teleport(m, run.stone.x + 1, run.stone.y + 2, win ? 'You wake by the Riftstone, clutching something real.' : 'You wake by the Riftstone, gasping.');
      g.send(m, { t: 'riftEnd', win, floors, of: run.floors.length, time, line });
    }
    if (win) g.addNews?.(`${members.map((m) => m.name).join(' and ')} cleared a dream rift (${RIFT_FACTIONS[run.faction].name})`, members[0]);
    this.cleanup(run);
  }

  cleanup(run) {
    for (const id of run.creeps) this.g.creeps.list.delete(id);
    for (const id of run.members) { const q = this.g.players.get(id); if (q && q.rift === run.id) q.rift = null; }
    this.runs.delete(run.id);
  }

  // a member fell: they stay down until the floor is cleared
  down(p) {
    p.dead = true; p.respawnAt = Infinity; p.hp = 0;
    this.g.send(p, { t: 'riftDown' });
    this.g.stats(p);
  }

  // a member left the game (or the rift some other way)
  leave(p) {
    const run = this.runs.get(p.rift);
    if (!run) return;
    run.members.delete(p.id);
    p.rift = null;
    if (p.dead) { p.dead = false; p.hp = Math.round(p.maxHp * 0.5); }
    if (p.ws) this.g.teleport(p, run.stone.x + 1, run.stone.y + 2, 'You slip out of the dream.');
  }

  broadcast(run, members, dt = 0.5) {
    run.sendT = (run.sendT || 0) - dt;
    if (run.sendT > 0) return;
    run.sendT = 0.25;
    const th = run.thief && this.g.creeps.list.get(run.thief);
    const msg = { t: 'rift', floor: run.floor, of: run.floors.length, type: run.type, phase: run.phase, left: Math.max(0, Math.ceil(run.t)), foes: run.creeps.size, wave: run.wave, waves: run.waves,
      c: [run.c.x, run.c.y], ring: run.ring ? Math.round(run.ring.r * 10) / 10 : null, lantern: run.lantern ? Math.round(run.lantern.hp) : null, thief: th ? [Math.round(th.x), Math.round(th.y)] : null };
    const m = JSON.stringify(msg);
    for (const q of members) this.g.send(q, m);
  }

  records() { return this.g.s.riftTop.all(); }
}
