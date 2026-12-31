import test from 'node:test';
import assert from 'node:assert/strict';
import { ARRIVE_AT, STATUE_AT } from '../shared/lore.js';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { openDb } from '../server/db.js';
import { Auth, validName } from '../server/auth.js';
import { World } from '../server/world.js';
import { WorldGen } from '../server/worldgen.js';
import { OBJ, OBJ_BY_ID, T, TILE, CHUNK, occupiedOffsets } from '../shared/catalog.js';
import { makeState, stepPlayer, BTN } from '../shared/sim.js';

function fresh(file = ':memory:') {
  const store = openDb(file);
  return { store, auth: new Auth(store), world: new World(store) };
}

// a wilderness tile far from Riverhub that is dry grass
function wildTile(world) {
  for (let x = 200; x < 1200; x++) {
    let ok = true;
    for (let dx = -1; dx <= 5 && ok; dx++) for (let dy = -6; dy <= 1 && ok; dy++) {
      const t = world.tile(x + dx, -150 + dy);
      if (t.g !== T.grass || t.o || world.coverAt(x + dx, -150 + dy)) ok = false;
    }
    if (ok) return { x, y: -150 };
  }
  throw new Error('no grass found');
}

// building happens on your own plot: claim every chunk a test builds in around (x, y)
function own(world, user, x, y) {
  for (let cx = Math.floor((x - 2) / CHUNK); cx <= Math.floor((x + 6) / CHUNK); cx++)
    for (let cy = Math.floor((y - 7) / CHUNK); cy <= Math.floor((y + 2) / CHUNK); cy++) if (!world.claims.get(`${cx},${cy}`)) world.claim(user, cx, cy, 99);
}

test('world generation is deterministic and Riverhub is walkable with the river to the south', () => {
  const a = new WorldGen(1337), b = new WorldGen(1337);
  const ca = a.generateChunk(3, -2), cb = b.generateChunk(3, -2);
  assert.deepEqual(Array.from(ca.g), Array.from(cb.g));
  assert.deepEqual(Array.from(ca.o), Array.from(cb.o));
  const { world } = fresh();
  assert.equal(world.solid(ARRIVE_AT[0], ARRIVE_AT[1]), false, 'arrival tile is open');
  assert.equal(world.solid(STATUE_AT[0], STATUE_AT[1]), true, 'the statue of Vael stands on the plaza');
  assert.equal(world.tile(0, 0).g, T.cobble);
  let water = false;
  for (let y = 4; y < 30; y++) if (world.tile(5, y).g === T.water || world.tile(5, y).g === T.deep) water = true;
  assert.ok(water, 'river south of the plaza');
  // the bridge crosses it
  for (let y = 4; y < 20; y++) assert.equal(world.solid(0, y), false, `bridge/road open at y=${y}`);
});

test('player can walk from spawn across the bridge (collision vs world)', () => {
  const { world } = fresh();
  const p = makeState(ARRIVE_AT[0] * TILE + 8, ARRIVE_AT[1] * TILE + 16);
  for (let i = 0; i < 30 * 8; i++) stepPlayer(p, BTN.DOWN, world.solid);
  assert.ok(p.y > 20 * TILE, `walked south to y=${(p.y / TILE).toFixed(1)}`);
  const q = makeState(7 * TILE + 16, 3 * TILE + 8);
  for (let i = 0; i < 30 * 4; i++) stepPlayer(q, BTN.DOWN, world.solid);
  const below = world.tile(7, Math.floor(q.y / TILE) + 1).g;
  assert.ok(below === T.water || below === T.deep, `stopped at the shore (next tile terrain ${below})`);
});

test('auth: register, login, guest names, upgrade, sessions', () => {
  const { auth, store } = fresh();
  assert.equal(validName('ab'), false);
  assert.equal(validName('Admin'), false);
  assert.equal(validName('Tom the 2nd'), true);
  const r = auth.register('Tom', 'secret12');
  assert.ok(r.token);
  assert.match(store.st.userByName.get('tom').pass, /^scrypt\$/);
  assert.equal(auth.register('tom', 'whatever1').error, 'That name is taken.');
  assert.ok(auth.login('TOM', 'secret12').token, 'login is case-insensitive on the name');
  assert.ok(auth.login('Tom', 'wrong').error);
  assert.ok(auth.login('Nobody', 'x').error);
  assert.ok(auth.guest('Tom').error, 'guests cannot take an account name');
  const g1 = auth.guest('Wanderer'), g2 = auth.guest('Wanderer');
  assert.equal(g1.user.name, 'Wanderer');
  assert.equal(g2.user.name, 'Wanderer2');
  assert.ok(auth.login('Wanderer', '').error, 'guests have no password login');
  const up = auth.upgrade(g1.user, 'newpass1');
  assert.equal(up.user.guest, 0);
  assert.ok(auth.login('Wanderer', 'newpass1').token);
  assert.equal(auth.resolve(r.token).name, 'Tom');
  assert.equal(auth.resolve('x'.repeat(43)), null);
  auth.logout(r.token);
  assert.equal(auth.resolve(r.token), null);
});

test('permissions: Riverhub protected, the wilderness is not for building, claims exclusive', () => {
  const { auth, world } = fresh();
  const guest = auth.guest('Guesty').user;
  const alice = auth.register('Alice', 'secret12').user;
  const bob = auth.register('Bob', 'secret12').user;
  assert.match(world.edit(guest, 3, 3, 'o', OBJ.stump.id).error, /protected/);
  const w = wildTile(world);
  assert.match(world.edit(guest, w.x, w.y, 'o', OBJ.stump.id).error, /own plot/, 'no building on unclaimed land');
  assert.match(world.edit(bob, w.x, w.y, 'o', OBJ.stump.id).error, /own plot/);
  const cx = Math.floor(w.x / CHUNK), cy = Math.floor(w.y / CHUNK);
  assert.match(world.claim(guest, cx, cy).error, /account/);
  assert.ok(world.claim(alice, cx, cy).ok);
  assert.ok(world.edit(alice, w.x, w.y, 'o', OBJ.stump.id).ok);
  assert.equal(world.tile(w.x, w.y).o, OBJ.stump.id);
  assert.match(world.claim(bob, cx, cy).error, /Alice/);
  assert.match(world.edit(bob, w.x, w.y, 'o', 0).error, /Alice/);
  assert.match(world.edit(guest, w.x + 1, w.y, 'g', T.sand).error, /Alice/);
  assert.ok(world.edit(alice, w.x, w.y, 'o', OBJ.barrel.id).ok);
  assert.match(world.claim(alice, 0, 0).error, /Riverhub/);
  for (let i = 1; i < 4; i++) assert.ok(world.claim(alice, cx + i * 3, cy).ok);
  assert.match(world.claim(alice, cx + 20, cy).error, /4 plots/);
  assert.match(world.unclaim(bob, cx, cy).error, /Not your/);
  assert.ok(world.unclaim(alice, cx, cy).ok);
  assert.match(world.edit(bob, w.x, w.y, 'o', 0).error, /own plot/, 'unclaimed land is nobody\u2019s to change');
});

test('edit validation: bad ids, water rules, signs and waystones', () => {
  const { auth, world } = fresh();
  const u = auth.register('Builder', 'secret12').user;
  const g = auth.guest('Guest Person').user;
  const w = wildTile(world);
  own(world, u, w.x, w.y);
  assert.ok(world.edit(u, w.x, w.y, 'o', 99999).error);
  assert.ok(world.edit(u, w.x, w.y, 'g', 77).error);
  assert.ok(world.edit(u, w.x, w.y, 'x', 1).error);
  assert.ok(world.edit(u, 1.5, w.y, 'o', 1).error);
  assert.ok(world.edit(u, 5000, 5000, 'o', 1).error, 'outside the world');
  // water swallows land objects; lily pads only on water
  world.edit(u, w.x, w.y, 'o', OBJ.stump.id);
  assert.match(world.edit(u, w.x, w.y, 'g', T.water).error, /Remove the stump/);
  world.edit(u, w.x, w.y, 'o', 0);
  assert.ok(world.edit(u, w.x, w.y, 'g', T.water).ok);
  assert.match(world.edit(u, w.x, w.y, 'o', OBJ.barrel.id).error, /solid ground/);
  assert.ok(world.edit(u, w.x, w.y, 'o', OBJ.lily.id).ok);
  assert.match(world.edit(u, w.x + 1, w.y, 'o', OBJ.lily.id).error, /water/);
  // signs need text (sanitised), waystones need an account + name
  assert.match(world.edit(u, w.x + 2, w.y, 'o', OBJ.sign.id, {}).error, /text/);
  assert.ok(world.edit(u, w.x + 2, w.y, 'o', OBJ.sign.id, { text: 'Hello‮  world\u0000' }).ok);
  const c = world.tile(w.x + 2, w.y).c;
  assert.deepEqual(c.signs.find((s) => s[0] === w.x + 2), [w.x + 2, w.y, 'Hello world']);
  assert.match(world.edit(g, w.x + 3, w.y, 'o', OBJ.waystone.id, { name: 'Mine' }).error, /account|Builder/);
  assert.ok(world.edit(u, w.x + 3, w.y, 'o', OBJ.waystone.id, { name: 'Mill' }).ok);
  assert.ok(world.waystones().some((x) => x.name === 'Mill' && x.owner === 'Builder'));
  world.edit(u, w.x + 3, w.y, 'o', 0);
  assert.ok(!world.waystones().some((x) => x.name === 'Mill'), 'removing the stone removes the waystone');
});

test('edits persist across restarts; rollback reverts a griefer', () => {
  const file = path.join(os.tmpdir(), `rw-test-${process.pid}.db`);
  for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
  let s = fresh(file);
  const u = s.auth.register('Keeper', 'secret12').user;
  const griefer = s.auth.register('Griefer', 'secret12').user;
  const w = wildTile(s.world);
  own(s.world, u, w.x, w.y);
  s.world.edit(u, w.x, w.y, 'o', OBJ.torch.id);
  s.world.edit(u, w.x + 1, w.y, 'g', T.cobble);
  // the keeper gives the plot up; a griefer claims it and wrecks it
  for (const [k] of [...s.world.claims.entries()]) { const [cx, cy] = k.split(',').map(Number); s.world.unclaim(u, cx, cy); }
  own(s.world, griefer, w.x, w.y);
  s.world.edit(griefer, w.x, w.y, 'o', 0);
  s.world.edit(griefer, w.x + 1, w.y, 'g', T.deep);
  s.store.db.close();
  s = fresh(file);
  assert.equal(s.world.tile(w.x, w.y).o, 0);
  assert.equal(s.world.tile(w.x + 1, w.y).g, T.deep);
  const changed = s.world.rollback(griefer.id, 0);
  assert.equal(changed.length, 2);
  assert.equal(s.world.tile(w.x, w.y).o, OBJ.torch.id);
  assert.equal(s.world.tile(w.x + 1, w.y).g, T.cobble);
  s.store.db.close();
  for (const f of [file, `${file}-wal`, `${file}-shm`]) fs.rmSync(f, { force: true });
});

test('multi-tile stamps: footprint blocks, canopy does not, any tile erases the whole object', () => {
  const { auth, world } = fresh();
  const u = auth.register('Mason', 'secret12').user;
  const w = wildTile(world);
  const house = OBJ.cottage;
  own(world, u, w.x, w.y);
  assert.ok(world.edit(u, w.x, w.y, 'o', house.id).ok);
  for (const [dx, du] of house.foot) assert.equal(world.solid(w.x + dx, w.y - du), true, `footprint ${dx},${du}`);
  assert.equal(world.solid(w.x + 1, w.y - 4), false, 'roof is walk-behind, not solid');
  // overlapping placement is refused
  assert.match(world.edit(u, w.x + 1, w.y - 1, 'o', OBJ.barrel.id).error, /in the way/);
  assert.match(world.edit(u, w.x + 2, w.y, 'o', house.id).error, /in the way/);
  // clicking a wall tile removes the whole house
  const r = world.edit(u, w.x + 2, w.y - 1, 'o', 0);
  assert.deepEqual(r.changes[0].slice(0, 2), [w.x, w.y]);
  for (const [dx, du] of house.foot) assert.equal(world.solid(w.x + dx, w.y - du), false);
});

test('generated stamps never overlap footprints, also across chunk borders', () => {
  const { world } = fresh();
  const seen = new Map();
  for (let cy = -4; cy < 4; cy++) for (let cx = -4; cx < 4; cx++) {
    const c = world.chunk(cx, cy);
    for (let i = 0; i < c.o.length; i++) {
      if (!c.o[i]) continue;
      const ax = cx * CHUNK + (i % CHUNK), ay = cy * CHUNK + Math.floor(i / CHUNK);
      const def = OBJ_BY_ID[c.o[i]];
      for (const [dx, du] of occupiedOffsets(def)) {
        const k = `${ax + dx},${ay - du}`;
        assert.ok(!seen.has(k), `${def.key}@${ax},${ay} overlaps ${seen.get(k)} at ${k}`);
        seen.set(k, `${def.key}@${ax},${ay}`);
      }
    }
  }
  assert.ok(seen.size > 300);
});

test('everyone and everything important can be walked to from the plaza (no blocked gates)', async () => {
  const { world } = fresh();
  const { QUEST_NPCS } = await import('../shared/quests.js');
  const { RESPAWN_AT } = await import('../shared/lore.js');
  const reach = (tx, ty, lim = 260) => {
    const seen = new Set(['0,3']); const q = [[0, 3]];
    while (q.length) {
      const [x, y] = q.shift();
      if (Math.abs(x - tx) <= 1 && Math.abs(y - ty) <= 1) return true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
        if (seen.has(k) || Math.abs(nx) > lim || Math.abs(ny) > lim) continue;
        seen.add(k); if (!world.solid(nx, ny)) q.push([nx, ny]);
      }
    }
    return false;
  };
  for (const [k, n] of Object.entries(QUEST_NPCS)) { const p = world.findOpen(n.x, n.y); assert.ok(reach(Math.floor(p.x / TILE), Math.floor(p.y / TILE)), `${k} is reachable`); }
  assert.ok(reach(RESPAWN_AT[0], RESPAWN_AT[1]), 'the Shrine of Waking is reachable');
  // the east and west gates are open
  for (const x of [-26, 26]) assert.ok([-1, 0].some((y) => !world.solid(x, y)), `gate at x=${x} is open`);
  for (const a of world.gen.arenas.slice(0, 3)) assert.ok(reach(a.x, a.y - 9), `${a.name} is reachable`);
  for (const t of world.gen.towns) assert.ok(reach(t.x, t.y, 520), `${t.name} can be walked to from Riverhub`);
});
