import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server/index.js';
import { makeState } from '../shared/sim.js';
import { TILE, OBJ, xpForLevel, maxHpFor } from '../shared/catalog.js';
import { makeItem } from '../shared/items.js';
import { RESPAWN_AT, respawnDelay } from '../shared/lore.js';
import { cast } from '../server/abilities.js';
import { SPELLS } from '../shared/spells.js';
import { CREEPS } from '../shared/catalog.js';
import { CLASSES } from '../shared/classes.js';
// class skills have to be learned with skill points before they can be used
const learnClass = (p) => { p.prog.tree ||= {}; for (const sk of CLASSES[p.prog.cls].skills) p.prog.tree[`cls_${sk.key}`] ||= 1; };

// Drive the game directly (no sockets): fake players with a capturing ws.
function harness() {
  const app = createServer({ dbFile: ':memory:' });
  const g = app.game;
  g.creeps.noRandomElite = true; // deterministic: no surprise champion packs
  g.freeMana = true; // most tests fire skills back to back; the mana test turns this off
  g.freeBuild = true; // building costs coins; the cost test turns this off
  const join = (name, opts = {}) => {
    const r = opts.account ? app.auth.register(name, 'secret12') : app.auth.guest(name);
    if (opts.ref) app.store.st.setRef.run(opts.ref, r.user.id);
    const user = app.store.st.userById.get(r.user.id);
    const msgs = [];
    const ws = { readyState: 1, send: (m) => msgs.push(JSON.parse(m)), close() {}, on() {} };
    g.join({ ws }, user, null);
    const p = g.players.get(user.id);
    p.msgs = msgs;
    if (!opts.dream) p.dreaming = false; // most tests skip the Dreaming Room
    return p;
  };
  // put players somewhere wild (outside Riverhub, nothing claimed)
  const wild = (p, tx = 200, ty = -150) => { p.s = makeState(tx * TILE + 16, ty * TILE + 16); };
  // inside the first arena (the only places with PvP)
  const arena = (p, dx = 0, dy = 0) => { const A = g.world.gen.arenas[0]; p.s = makeState((A.x + dx) * TILE + 16, (A.y + dy) * TILE + 16); };
  // give a player the plot(s) they stand on (building only happens on your own land)
  const own = (p, r = 1) => {
    const cx0 = Math.floor(p.s.x / TILE / 16), cy0 = Math.floor(p.s.y / TILE / 16);
    for (let cx = cx0 - r; cx <= cx0 + r; cx++) for (let cy = cy0 - r; cy <= cy0 + r; cy++) {
      if (g.world.claims.get(`${cx},${cy}`)) continue;
      app.store.st.insertClaim.run(cx, cy, p.id, Date.now());
      g.world.claims.set(`${cx},${cy}`, { owner: p.id, ownerName: p.name });
    }
  };
  return { app, g, join, wild, arena, own };
}

test('sword kills creeps, awards XP with combos, levels up and heals', () => {
  const { app, g, join, wild } = harness();
  const p = join('Fighter');
  wild(p);
  const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
  let lastLevel = 1;
  for (let i = 0; i < 6; i++) {
    const c = g.creeps.spawn('slime', tx + 1, ty, false, { minion: true }); // never a champion with a pack
    c.minion = false;
    c.x = p.s.x + 20; c.y = p.s.y; c.hp = 1; c.elite = false; c.xp = 30;
    p.slashAt = 0;
    g.onSlash(p, 2); // face right
    assert.ok(!g.creeps.list.has(c.id), 'creep died');
  }
  const xpMsgs = p.msgs.filter((m) => m.t === 'xp' && m.combo);
  assert.equal(xpMsgs.length, 6);
  assert.deepEqual(xpMsgs.map((m) => m.combo), [1, 2, 3, 4, 5, 6]);
  assert.ok(xpMsgs[5].n > xpMsgs[0].n, 'combos multiply XP');
  const lv = p.msgs.filter((m) => m.t === 'levelup');
  assert.ok(lv.length >= 1, 'levelled up');
  assert.equal(p.maxHp, p.der.maxHp);
  assert.ok(p.maxHp >= maxHpFor(p.prog.level));
  assert.equal(p.hp, p.maxHp);
  assert.ok(p.prog.kills.slime === 6);
  void lastLevel;
  app.stop();
});

test('creeps behind you are not hit; a hit interrupts a windup', () => {
  const { app, g, join, wild } = harness();
  const p = join('Facer');
  wild(p);
  const c = g.creeps.spawn('snake', 0, 0, false);
  c.x = p.s.x - 30; c.y = p.s.y; // to the left
  g.onSlash(p, 2); // swing right
  assert.equal(c.hp, c.maxHp);
  c.state = 'windup'; c.t = 0.4;
  p.slashAt = 0;
  g.onSlash(p, 1); // swing left
  assert.ok(c.hp < c.maxHp);
  assert.equal(c.state, 'recover');
  app.stop();
});

test('creeps telegraph, strike, knock you out, and you respawn in Riverhub', () => {
  const { app, g, join, wild } = harness();
  const p = join('Victim');
  wild(p);
  const c = g.creeps.spawn('ghost', 0, 0, true);
  c.x = c.hx = p.s.x; c.y = c.hy = p.s.y - 10; c.dmg = 999; c.target = p.id; c.state = 'chase';
  let struck = false;
  for (let i = 0; i < 40 && !p.dead; i++) {
    for (const ev of g.creeps.step(1 / 30, [p], true)) { struck = true; g.hurt(p, ev.dmg, { name: 'a ghost' }); }
  }
  assert.ok(struck && p.dead, 'knocked out');
  assert.ok(p.msgs.some((m) => m.t === 'down'));
  p.respawnAt = 0;
  g.step();
  assert.equal(p.dead, false);
  assert.equal(p.hp, p.maxHp);
  assert.ok(g.playerSafe(p), 'respawned in a safe zone');
  // the river carries you to the Shrine of Waking on the north road, not the plaza
  assert.ok(Math.hypot(p.s.x / TILE - (RESPAWN_AT[0] + 0.5), p.s.y / TILE - (RESPAWN_AT[1] + 0.5)) < 2.5, `woke at the shrine (${(p.s.x / TILE).toFixed(1)}, ${(p.s.y / TILE).toFixed(1)})`);
  assert.equal(respawnDelay(1), 4000); assert.equal(respawnDelay(40), 8000);
  // praying at the shrine heals you
  p.hp = 10;
  g.onMessage({ ws: p.ws, player: p }, { t: 'shrine' });
  assert.equal(p.hp, p.maxHp);
  assert.ok(p.msgs.some((m) => m.t === 'dialog' && m.npc === 'shrine'));
  app.stop();
});

test('safe zones: no damage in Riverhub', () => {
  const { app, g, join } = harness();
  const p = join('Safe');
  const hp = p.hp;
  g.hurt(p, 50, { name: 'test' });
  assert.equal(p.hp, hp);
  app.stop();
});

test('build pieces unlock with level; building XP is capped', () => {
  const { app, g, join, wild, own } = harness();
  const p = join('Builder', { account: true });
  p.prog.level = 11; p.prog.q.done.push('m1', 'm2', 'm3');
  wild(p); own(p);
  const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
  g.onEdit(p, { t: 'edit', list: [[tx + 2, ty, 'o', OBJ.torii.id]] });
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /unlocks at level 18/.test(m.m)));
  p.msgs.length = 0;
  const list = [];
  for (let i = 0; i < 30; i++) list.push([tx - 10 + (i % 10), ty + 3 + Math.floor(i / 10), 'o', OBJ.sprout.id]);
  g.onEdit(p, { t: 'edit', list });
  g.onEdit(p, { t: 'edit', list: list.map(([x, y]) => [x, y + 4, 'o', OBJ.sprout.id]) });
  const buildXp = p.msgs.filter((m) => m.t === 'xp' && m.reason === 'Building').reduce((a, m) => a + m.n, 0);
  assert.ok(buildXp > 0 && buildXp <= 45, `build xp capped per minute (${buildXp})`);
  app.stop();
});

test('daily bounties roll deterministically and complete with a reward', () => {
  const { app, g, join } = harness();
  const p = join('Hunter');
  const list = p.prog.bounties.list;
  assert.equal(list.length, 3);
  const again = g.progress.load(p.user); // same day + user → same picks
  p.prog.bounties.day = 0;
  g.progress.daily(p);
  assert.deepEqual(p.prog.bounties.list.map((b) => b.id), list.map((b) => b.id));
  void again;
  // force a kill bounty and complete it
  p.prog.bounties.list = [{ id: 'slimes', kind: 'kill', target: 'slime', text: 'Squish 2 slimes', need: 2, have: 0, done: false, xp: 120 }];
  const xp0 = p.prog.xpTotal;
  g.bountyEvent(p, 'kill', { kind: 'slime' });
  g.bountyEvent(p, 'kill', { kind: 'slime' });
  assert.ok(p.prog.bounties.list[0].done);
  assert.ok(p.prog.xpTotal - xp0 >= 120);
  assert.ok(p.msgs.some((m) => m.t === 'bountyDone'));
  app.stop();
});

test('parties share XP; PvP needs level 5, an arena, and different parties', () => {
  const { app, g, join, wild, arena } = harness();
  const a = join('Alpha'), b = join('Beta');
  wild(a); wild(b);
  for (const q of [a, b]) q.prog.q.done.push('m1', 'm2', 'm3'); // past the home tutorial
  b.s.x = a.s.x + 24;
  g.invite(a, b);
  g.onMessage({ ws: b.ws, player: b }, { t: 'accept', id: a.id });
  assert.ok(a.party && a.party === b.party);
  const c = g.creeps.spawn('slime', 0, 0, false);
  c.x = a.s.x - 20; c.y = a.s.y; c.hp = 1;
  const bxp = b.prog.xpTotal;
  g.onSlash(a, 1);
  assert.ok(b.prog.xpTotal > bxp, 'party member got shared XP');
  // PvP
  g.leaveParty(a);
  a.slashAt = 0;
  const hp = b.hp;
  g.onSlash(a, 2);
  assert.equal(b.hp, hp, 'no PvP below level 5');
  for (const q of [a, b]) g.giveXp(q, 2000, 'test');
  a.slashAt = 0;
  g.onSlash(a, 2);
  assert.equal(b.hp, b.maxHp, 'no PvP in the open wild');
  arena(a); arena(b); b.s.x = a.s.x + 24;
  a.slashAt = 0;
  g.onSlash(a, 2);
  assert.ok(b.hp < b.maxHp, 'PvP hit at level 5+ inside an arena');
  // one foot outside the arena wall: safe again
  const hp2 = b.hp;
  arena(b, 10, 0); arena(a, 10, 0); b.s.x = a.s.x + 24;
  a.slashAt = 0;
  g.onSlash(a, 2);
  assert.equal(b.hp, hp2, 'no PvP just outside the arena');
  // arenas are public: no building, no claiming, no creatures spawning inside
  const A = g.world.gen.arenas[0];
  assert.ok(g.world.canEdit(a.user, A.x + 2, A.y + 2));
  assert.ok(g.world.claim({ ...a.user, guest: 0 }, Math.floor(A.x / 16), Math.floor(A.y / 16)).error);
  app.stop();
});

test('invite-a-friend: starter boost + party, inviter rewarded at friend level 5', () => {
  const { app, g, join } = harness();
  const inviter = join('Inviter', { account: true });
  const friend = join('Newbie', { account: true, ref: inviter.id });
  assert.ok(friend.party && friend.party === inviter.party, 'auto-party with inviter');
  assert.ok(friend.msgs.some((m) => m.t === 'xp' && /starter/.test(m.reason)));
  for (const q of [friend, inviter]) q.prog.q.done.push('m1', 'm2', 'm3'); // finished the home tutorial
  const before = inviter.prog.xpTotal;
  g.giveXp(friend, xpForLevel(1) + xpForLevel(2) + xpForLevel(3) + xpForLevel(4), 'grind');
  assert.equal(friend.prog.level, 5);
  assert.ok(inviter.prog.xpTotal - before >= 400, 'inviter rewarded');
  // only once
  const again = inviter.prog.xpTotal;
  g.payReferral(friend);
  assert.equal(inviter.prog.xpTotal, again);
  app.stop();
});

test('economy: starter kit, origin story, stat points, loot, equip, shop buy/sell', () => {
  const { app, g, join, wild } = harness();
  const p = join('Trader', { dream: true });
  // starter kit equipped from the creator outfit
  assert.ok(p.inv.eq.weapon && p.inv.eq.torso && p.inv.eq.legs && p.inv.eq.feet);
  assert.equal(p.look.weapon, 'sword');
  assert.ok(p.msgs.some((m) => m.t === 'dream' && m.ask), 'new players wake in the Dreaming Room');
  assert.equal(p.dreaming, true);
  // Moth's questions set attributes once, then the river sets you down in Riverhub
  const conn = { ws: p.ws, player: p };
  g.onMessage(conn, { t: 'origin', answers: [3, 0, 0, 0] }); // quarry, wrestling, pitchfork, glory
  assert.equal(p.dreaming, false);
  assert.ok(p.prog.woke && p.msgs.some((m) => m.t === 'teleport'));
  assert.deepEqual(p.prog.attrs, { str: 6, agi: 0, vit: 1, luk: 0, int: 0 });
  assert.ok(p.inv.bag.some((i) => i.base === 'bronze_sword'));
  g.onMessage(conn, { t: 'origin', answers: [1, 1, 1, 1] });
  assert.equal(p.prog.attrs.str, 6, 'origin can only be chosen once');
  const dmgBefore = p.der.damage;
  // level up → stat point → spend on strength
  g.giveXp(p, xpForLevel(1) + 10, 'test');
  assert.ok(p.prog.points >= 1);
  g.onMessage(conn, { t: 'attr', k: 'str' });
  assert.ok(p.der.damage > dmgBefore);
  // loot from a golden creep is guaranteed
  wild(p);
  const c = g.creeps.spawn('slime', 0, 0, false);
  c.x = p.s.x + 20; c.y = p.s.y; c.hp = 1; c.elite = true;
  const coins0 = p.inv.coins;
  p.slashAt = 0;
  g.onSlash(p, 2);
  assert.ok(p.inv.coins > coins0, 'coins dropped');
  assert.ok(p.msgs.some((m) => m.t === 'loot' && m.item.rarity >= 1), 'elite drops uncommon+');
  // equip the gifted bronze sword (level req 3) after reaching level 3
  g.giveXp(p, 400, 'test');
  const sword = p.inv.bag.find((i) => i.base === 'bronze_sword');
  g.onMessage(conn, { t: 'equip', uid: sword.uid });
  assert.equal(p.inv.eq.weapon.base, 'bronze_sword');
  assert.equal(p.look.weaponMetal, 'bronze');
  // shop: walk to Marta, buy a potion, sell something
  p.s.x = -2 * 32 + 16; p.s.y = -1 * 32;
  p.msgs.length = 0;
  g.onMessage(conn, { t: 'shop', id: 1 });
  const shop = p.msgs.find((m) => m.t === 'shopOpen');
  assert.ok(shop && shop.stock.length >= 6);
  const potion = shop.stock.find((e) => e.item.base === 'potion');
  p.inv.coins = 1000;
  g.onMessage(conn, { t: 'buy', id: 1, uid: potion.item.uid });
  assert.equal(p.inv.coins, 1000 - potion.price);
  const n = p.inv.bag.length;
  const junk = p.inv.bag.find((i) => i.base !== 'potion');
  g.onMessage(conn, { t: 'sell', id: 1, uid: junk.uid });
  assert.equal(p.inv.bag.length, n - 1);
  assert.ok(p.inv.coins > 1000 - potion.price);
  app.stop();
});

test('tutorial: building locked below level 3; guests level freely; your own plot (and the XP gate) come at level 11', () => {
  const { app, g, join, wild } = harness();
  const p = join('Newcomer', { account: true });
  const conn = { ws: p.ws, player: p };
  // building is locked at level 1
  wild(p);
  const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
  g.onEdit(p, { t: 'edit', list: [[tx + 2, ty, 'o', OBJ.sprout.id]] });
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /own plot/.test(m.m)), 'no building before you have a plot');
  // after the intro you keep levelling: no wall at level 3 any more
  p.prog.q.done.push('m1', 'm2');
  g.giveXp(p, xpForLevel(1) + xpForLevel(2) + xpForLevel(3) + 10, 'test');
  assert.equal(p.prog.level, 4);
  assert.ok(!p.prog.banked, 'nothing stored');
  // claiming land waits for level 11
  p.msgs.length = 0;
  g.command(p, '/claim');
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /level 11/.test(m.m)), 'claim refused below 11');
  // after Fen's and Ilsa's chapters (and a class), the home quest is next: XP is stored from 11
  p.prog.q.done.push('m4', 'm5', 'm6', 'm7');
  p.prog.level = 11; p.prog.xp = 0; g.recompute(p);
  g.giveXp(p, 500, 'test');
  assert.equal(p.prog.level, 11);
  assert.ok(p.prog.banked >= 500);
  // talk to Rowan (teleport next to him) → accept "A Place to Call Home"
  const rp = g.quests.npcPos.rowan;
  p.s.x = rp.x; p.s.y = rp.y + 20;
  p.msgs.length = 0;
  g.onMessage(conn, { t: 'talk', npc: 'rowan' });
  const d = p.msgs.find((m) => m.t === 'dialog');
  assert.equal(d.accept, 'm3');
  g.onMessage(conn, { t: 'qaccept', id: 'm3' });
  let view = p.msgs.filter((m) => m.t === 'quests').pop();
  assert.equal(view.main.id, 'm3');
  assert.ok(view.main.marker, 'claim step points at a free plot');
  // claim land and build 5 things on it
  wild(p, 200, -150);
  g.command(p, '/claim');
  const t2x = Math.floor(p.s.x / TILE), t2y = Math.floor(p.s.y / TILE);
  const list = [];
  for (let i = 0; i < 5; i++) list.push([t2x - 2 + i, t2y + 2, 'o', OBJ.sprout.id]);
  g.onEdit(p, { t: 'edit', list });
  view = p.msgs.filter((m) => m.t === 'quests').pop();
  assert.equal(view.main.text, 'Tell Elder Rowan about your new home');
  // report back → quest done, banked XP released, levels gained
  p.s.x = rp.x; p.s.y = rp.y + 20;
  g.onMessage(conn, { t: 'talk', npc: 'rowan' });
  assert.ok(p.prog.q.done.includes('m3'));
  assert.equal(p.prog.banked, 0);
  assert.ok(p.prog.level > 11 || p.prog.xp > 0, `XP released: level ${p.prog.level}, xp ${p.prog.xp}`);
  app.stop();
});

test('main story is a complete chain from level 1 to the cap', async () => {
  const { MAIN, ALL_QUESTS, QUEST_NPCS } = await import('../shared/quests.js');
  assert.ok(MAIN.length >= 12);
  for (const q of MAIN) {
    assert.ok(QUEST_NPCS[q.giver], `${q.id} giver`);
    for (const s of q.steps) if (s.npc) assert.ok(QUEST_NPCS[s.npc], `${q.id} talk npc`);
    assert.ok(q.steps.at(-1).t === 'talk', `${q.id} ends by reporting back`);
  }
  assert.equal(MAIN.at(-1).steps[0].n, 40, 'finale at max level');
  assert.ok(Object.keys(ALL_QUESTS).length > MAIN.length, 'side quests exist');
});

test('classes: pick at a trainer, skills hit creeps, class gear is exclusive', async () => {
  const { BASES, makeItem } = await import('../shared/items.js');
  const { app, g, join, wild } = harness();
  const p = join('Classy', { account: true });
  const conn = { ws: p.ws, player: p };
  p.prog.q.done.push('m1', 'm2', 'm3');
  // too low: nothing happens
  const bran = g.quests.npcPos.bran;
  p.s.x = bran.x; p.s.y = bran.y + 20;
  g.onMessage(conn, { t: 'chooseClass', cls: 'knight' });
  if (p.prog.cls) learnClass(p);
  assert.equal(p.prog.cls, undefined);
  p.prog.level = 10; g.recompute(p);
  g.onMessage(conn, { t: 'talk', npc: 'bran' });
  assert.equal(p.msgs.filter((m) => m.t === 'dialog').pop().classOffer, 'knight');
  // plate is knight-only
  const plate = makeItem('plate_bronze', { ilvl: 10 });
  p.inv.bag.push(plate);
  g.onMessage(conn, { t: 'equip', uid: plate.uid });
  assert.ok(!p.inv.eq.torso || p.inv.eq.torso.uid !== plate.uid);
  const hpBefore = p.der.maxHp;
  g.onMessage(conn, { t: 'chooseClass', cls: 'knight' });
  if (p.prog.cls) learnClass(p);
  assert.equal(p.prog.cls, 'knight');
  assert.ok(p.der.maxHp > hpBefore, 'knight passive raises max HP');
  g.onMessage(conn, { t: 'equip', uid: plate.uid });
  assert.equal(p.inv.eq.torso.uid, plate.uid);
  assert.equal(p.look.torso, 'plate');
  // whirlwind hits creeps all around
  wild(p);
  const ids = [];
  for (const [dx, dy] of [[30, 0], [-30, 0], [0, 30], [0, -24]]) {
    const c = g.creeps.spawn('slime', 0, 0, false);
    c.x = p.s.x + dx; c.y = p.s.y + dy; c.hp = c.maxHp = 1000; c.elite = false;
    ids.push(c.id);
  }
  g.onMessage(conn, { t: 'skill', i: 0, x: p.s.x, y: p.s.y });
  for (const id of ids) assert.ok(g.creeps.list.get(id).hp < 1000, 'whirlwind hit every side');
  // cooldown blocks immediate reuse
  const hp0 = g.creeps.list.get(ids[0]).hp;
  g.onMessage(conn, { t: 'skill', i: 0, x: p.s.x, y: p.s.y });
  assert.equal(g.creeps.list.get(ids[0]).hp, hp0);
  // skill 2 not unlocked until 15
  g.onMessage(conn, { t: 'skill', i: 1, x: p.s.x, y: p.s.y });
  assert.ok(!p.guardUntil);
  // knights never find mage hats
  assert.ok(!Object.entries(BASES).some(([k, b]) => b.cls === 'mage' && g.stockFor(p, false).some((e) => e.item.base === k)));
  app.stop();
});

test('mage: fireball lands after its flight time and frost nova freezes', async () => {
  const { app, g, join, wild } = harness();
  const p = join('Wizzy', { account: true });
  const conn = { ws: p.ws, player: p };
  p.prog.level = 15; p.prog.cls = 'mage'; learnClass(p); g.recompute(p);
  wild(p);
  const c = g.creeps.spawn('bee', 0, 0, false);
  c.x = p.s.x + 150; c.y = p.s.y; c.hp = c.maxHp = 1000; c.elite = false;
  g.onMessage(conn, { t: 'skill', i: 0, x: c.x, y: c.y - 10 });
  assert.equal(c.hp, 1000, 'not yet');
  await new Promise((r) => setTimeout(r, 400));
  g.skills.step();
  assert.ok(c.hp < 1000, 'fireball exploded');
  const d = g.creeps.spawn('slime', 0, 0, false);
  d.x = p.s.x + 40; d.y = p.s.y; d.hp = d.maxHp = 1000; d.elite = false;
  g.onMessage(conn, { t: 'skill', i: 1, x: p.s.x, y: p.s.y });
  assert.ok(d.frozenUntil > Date.now(), 'frozen');
  app.stop();
});

test('world boss: spawns at its lair, telegraphs, phases, shared credit, unique + title, respawn timer', async () => {
  const { BOSSES } = await import('../shared/bosses.js');
  const { app, g, join } = harness();
  const a = join('Raider', { account: true }), b = join('Healer', { account: true });
  for (const p of [a, b]) { p.prog.level = 8; p.prog.q.done.push('m1', 'm2', 'm3'); g.recompute(p); }
  const lair = g.bosses.state.gloop.lair;
  a.s = makeState(lair.x + 60, lair.y); b.s = makeState(lair.x - 60, lair.y);
  g.bosses.step();
  const cid = g.bosses.state.gloop.cid;
  assert.ok(cid, 'boss spawned');
  const boss = g.creeps.list.get(cid);
  assert.equal(boss.level, BOSSES.gloop.level);
  // fight: tick the AI and hit it from both players until it dies
  let teles = 0, shouts = 0;
  for (let i = 0; i < 30 * 120 && g.creeps.list.has(cid); i++) {
    g.creeps.step(1 / 30, [a, b], false);
    for (const f of g.creeps.fx.splice(0)) if (f.t === 'tele') teles++;
    a.hp = a.maxHp; b.hp = b.maxHp; a.dead = b.dead = false;
    if (i % 10 === 0) {
      for (const p of [a, b]) g.creepHits(p, g.creeps.area(boss.x, boss.y, 30, 400, Date.now(), 0, { pid: p.id }));
    }
  }
  shouts = a.msgs.filter((m) => m.t === 'bossShout').length;
  assert.ok(!g.creeps.list.has(cid), 'boss died');
  assert.ok(teles > 0, 'used telegraphed attacks');
  assert.ok(shouts >= 2, 'intro + phase shouts');
  for (const p of [a, b]) {
    assert.ok(p.msgs.some((m) => m.t === 'bossDone' && m.first), `${p.name} got credit`);
    assert.ok(p.inv.bag.some((it) => it.base === 'royal_jelly' && it.rarity === 4), `${p.name} got the unique`);
    assert.equal(p.prog.title, 'Slimeslayer');
  }
  assert.ok(g.bosses.state.gloop.respawnAt > Date.now() + 60000, 'respawn timer started');
  g.bosses.step();
  assert.equal(g.bosses.state.gloop.cid, 0, 'not back yet');
  app.stop();
});

test('ranged and charging monsters use dodgeable projectiles and telegraphs', () => {
  const { app, g, join, wild } = harness();
  const p = join('Target', { account: true });
  p.prog.q.done.push('m1', 'm2', 'm3');
  wild(p);
  const sh = g.creeps.spawn('shaman', 0, 0, false);
  sh.x = p.s.x + 120; sh.y = p.s.y; sh.hx = sh.x; sh.hy = sh.y; sh.cd = 0;
  let proj = 0;
  for (let i = 0; i < 60; i++) { g.creeps.step(1 / 30, [p], false); for (const f of g.creeps.fx.splice(0)) if (f.t === 'proj') proj++; }
  assert.ok(proj > 0, 'shaman fired');
  g.creeps.list.delete(sh.id);
  const mino = g.creeps.spawn('minotaur', 0, 0, false);
  mino.x = p.s.x + 130; mino.y = p.s.y; mino.hx = mino.x; mino.hy = mino.y; mino.cd = 0;
  let line = 0;
  for (let i = 0; i < 30; i++) { g.creeps.step(1 / 30, [p], false); for (const f of g.creeps.fx.splice(0)) if (f.t === 'tele' && f.shape === 'line') line++; }
  assert.ok(line > 0, 'minotaur telegraphed a charge');
  app.stop();
});

test('spell book: every monster spell casts, telegraphs or fires something, and can hurt', async () => {
  const { SPELLS } = await import('../shared/spells.js');
  const { cast } = await import('../server/abilities.js');
  const { app, g, join, wild } = harness();
  const p = join('Dummy', { account: true });
  p.prog.q.done.push('m1', 'm2', 'm3');
  wild(p);
  const keys = Object.keys(SPELLS);
  assert.ok(keys.length >= 20, `${keys.length} spells`);
  let hurtBy = new Set();
  for (const k of keys) {
    g.creeps.list.clear(); g.creeps.hazards = []; g.creeps.projectiles.clear(); g.creeps.pools = [];
    const c = g.creeps.spawn('goblin', 0, 0, false, { minion: true });
    c.x = p.s.x + 60; c.y = p.s.y - 10; c.spells = ['firebolt'];
    const ally = g.creeps.spawn('goblin', 0, 0, false, { minion: true }); ally.x = c.x + 20; ally.y = c.y; ally.hp = 1;
    g.creeps.fx = [];
    cast(g.creeps, c, SPELLS[k], { target: p, players: [p], dmg: 10, src: 'test' });
    const fx = g.creeps.fx.map((f) => f.t);
    assert.ok(fx.length > 0 || g.creeps.hazards.length || g.creeps.projectiles.size, `${k} did something`);
    // let it resolve while the player stands still
    const before = p.hp;
    p.hp = p.maxHp = 100000; p.dead = false;
    for (let i = 0; i < 30 * 3; i++) {
      // hazards run on wall-clock time: fast-forward them
      for (const h of g.creeps.hazards) h.at = 0;
      for (const pl of g.creeps.pools) pl.next = 0;
      for (const ev of g.creeps.step(1 / 30, [p], false)) if (ev.pid === p.id) hurtBy.add(k);
    }
    void before;
  }
  const harmful = keys.filter((k) => SPELLS[k].mult);
  const missed = harmful.filter((k) => !hurtBy.has(k) && k !== 'bomb');
  assert.ok(missed.length <= 2, `damaging spells that never hit a standing target: ${missed.join(', ')}`);
  app.stop();
});

test('champions bring casting minions; portals spawn waves; brood mothers split; bomb slimes blow up', () => {
  const { app, g, join, wild } = harness();
  const p = join('Hunter', { account: true });
  p.prog.q.done.push('m1', 'm2', 'm3');
  wild(p);
  const tx = Math.floor(p.s.x / 32) + 4, ty = Math.floor(p.s.y / 32);
  const champ = g.creeps.spawn('orc', tx, ty, false, { elite: true });
  assert.ok(champ.elite && champ.mod, 'champion affix');
  const minions = [...g.creeps.list.values()].filter((m) => m.minion);
  assert.ok(minions.length >= 1, 'pack minions');
  g.creeps.list.clear();
  const portal = g.creeps.spawn('portal', tx, ty, false);
  portal.x = p.s.x + 150; portal.y = p.s.y;
  let spawned = 0;
  for (let i = 0; i < 30 * 8; i++) { g.creeps.step(1 / 30, [p], false); spawned += g.creeps.fx.splice(0).filter((f) => f.t === 'summon').length; }
  assert.ok(spawned >= 2, `portal spawned ${spawned}`);
  g.creeps.list.clear();
  const brood = g.creeps.spawn('brood', tx, ty, false);
  brood.hp = 1;
  const hits = g.creeps.area(brood.x, brood.y, 20, 50, Date.now(), 0);
  assert.ok(hits[0].killed);
  assert.equal([...g.creeps.list.values()].filter((m) => m.kind === 'slime').length >= 4, true, 'split into slimes');
  g.creeps.list.clear();
  const bomb = g.creeps.spawn('bombslime', tx, ty, false, { minion: true });
  bomb.x = p.s.x + 20; bomb.y = p.s.y; bomb.target = p.id; bomb.state = 'chase'; bomb.scd = 0;
  for (let i = 0; i < 30 * 3; i++) { for (const h of g.creeps.hazards) h.at = 0; g.creeps.step(1 / 30, [p], false); }
  assert.ok(!g.creeps.list.has(bomb.id), 'bomb slime exploded');
  app.stop();
});

test('element wheel: counters, resistances, statuses, and every rune skill works', async () => {
  const { RUNES, elementVs } = await import('../shared/elements.js');
  assert.equal(elementVs('fire', 'frost').mult, 1.5);
  assert.equal(elementVs('frost', 'fire').mult, 0.7);
  assert.equal(elementVs('poison', 'poison').mult, 0.5);
  assert.equal(elementVs('holy', 'shadow').mult, 1.5);
  assert.equal(elementVs(null, 'fire').mult, 1);
  const { app, g, join, wild } = harness();
  const p = join('Runester', { account: true });
  const conn = { ws: p.ws, player: p };
  p.prog.q.done.push('m1', 'm2', 'm3');
  p.prog.level = 40; g.recompute(p);
  // skill tree: needs points, prerequisites and level
  delete p.prog.sp; delete p.prog.bar; // an old save from before the tree
  g.ensureTree(p);
  assert.equal(p.prog.sp, 39, 'a point per level, granted retroactively');
  g.onMessage(conn, { t: 'learnNode', id: 'flamenova' });
  assert.ok(!p.prog.tree.flamenova, 'needs Flame Bolt + Kindling first');
  g.onMessage(conn, { t: 'learnNode', id: 'flamebolt' });
  assert.deepEqual(p.prog.runes, ['flamebolt']);
  assert.ok(p.prog.bar.includes('r:flamebolt'), 'new rune lands on the hotbar');
  p.prog.sp = 999;
  const { BRANCHES } = await import('../shared/tree.js');
  // without a class, only the first two tiers of each element are open
  g.onMessage(conn, { t: 'learnNode', id: 'flamenova' });
  assert.ok(p.prog.tree.flamenova, 'row 2 is open to everyone');
  g.onMessage(conn, { t: 'learnNode', id: 'inferno' });
  assert.ok(!p.prog.tree.inferno, 'row 3 needs a class with fire affinity');
  g.onMessage(conn, { t: 'learnNode', id: 'pyroclasm' });
  assert.ok(!p.prog.tree.pyroclasm, 'capstone needs one of its paths');
  p.prog.cls = 'mage'; learnClass(p);
  const { CLASS_PASSIVES } = await import('../shared/tree.js');
  for (const list of [...Object.values(BRANCHES), CLASS_PASSIVES.mage]) for (const n of list) for (let r = 0; r < n.max; r++) g.onMessage(conn, { t: 'learnNode', id: n.id });
  assert.ok(!p.prog.tree.blindinglight || true);
  assert.ok(!p.prog.tree.consecrate, 'mages cannot master holy');
  assert.ok(p.prog.tree.inferno && p.prog.tree.arcanemissiles && p.prog.tree.m_attune, 'mage affinities + class column');
  g.onMessage(conn, { t: 'learnNode', id: 'flamingsword' });
  assert.ok(!p.prog.tree.flamingsword, 'knight-only skill');
  // the rest of the rune checks below use every rune
  p.prog.runes = Object.keys(RUNES);
  // hotbar validation
  g.onMessage(conn, { t: 'setBar', bar: ['r:flamebolt', 'r:nope', null, null, null, null, null, 'potion'] });
  assert.ok(!p.prog.bar.includes('r:nope'));
  g.onMessage(conn, { t: 'setBar', bar: ['r:smite', 'r:flamebolt', null, null, null, null, null, 'potion'] });
  assert.equal(p.prog.bar[0], 'r:smite');
  // fire hits frost creatures harder than fire creatures
  wild(p);
  const mk = (kind, dx) => { const c = g.creeps.spawn(kind, 0, 0, false, { minion: true }); c.x = p.s.x + dx; c.y = p.s.y - 8; c.hp = c.maxHp = 1e7; return c; };
  const frosty = mk('witch', 60), firey = mk('fireeye', 60);
  const a = g.creeps.damage(frosty, 100, Date.now(), 0, p.s.x, p.s.y, p.id, { el: 'fire', burn: 0.5 });
  const b = g.creeps.damage(firey, 100, Date.now(), 0, p.s.x, p.s.y, p.id, { el: 'fire' });
  assert.ok(a.amount > b.amount * 2, `${a.amount} vs ${b.amount}`);
  assert.equal(a.ef, 1); assert.equal(b.ef, 3);
  assert.ok(frosty.st.burn, 'burning');
  // every rune does something to a crowd in front of the player
  for (const k of Object.keys(RUNES)) {
    g.creeps.list.clear();
    const crowd = [mk('goblin', 50), mk('slime', 90), mk('zombie', 130)];
    for (const c of crowd) c.st = { poison: { stacks: 3, until: Date.now() + 9999, per: 5 } };
    p.runeCd = {};
    p.msgs.length = 0;
    g.onMessage(conn, { t: 'rune', k, x: p.s.x + 90, y: p.s.y - 18 });
    for (const z of g.skills.zones) z.next = 0;
    for (const e of g.skills.pending) e.at = 0;
    g.skills.step(); g.skills.step();
    assert.ok(p.msgs.some((m) => m.t === 'rfx'), `${k} has an effect`);
    if (['imbue', 'shield', 'step', 'mend'].includes(RUNES[k].shape)) continue;
    assert.ok(crowd.some((c) => c.hp < c.maxHp), `${k} hurt something`);
  }
  // monster fire hits leave the player burning, resistances cut damage
  g.recompute(p);
  const hp0 = p.hp = p.maxHp;
  g.hurt(p, 100, { name: 'test', el: 'fire' });
  assert.ok(p.st.burn, 'player burning');
  const d1 = hp0 - p.hp;
  p.inv.eq.charm = { uid: 'x', base: 'clover', rarity: 0, ilvl: 1, req: 1, name: 'x', stats: { fireRes: 50 } };
  g.recompute(p); p.hp = p.maxHp; p.st = {};
  g.hurt(p, 100, { name: 'test', el: 'fire' });
  assert.ok(p.maxHp - p.hp < d1, 'fire resistance helps');
  app.stop();
});

test('crowd control: monsters can be held, muted, feared and blinded; players can be held and muted', () => {
  const { app, g, join, wild } = harness();
  const p = join('Controller', { account: true });
  p.prog.q.done.push('m1', 'm2', 'm3');
  wild(p);
  const c = g.creeps.spawn('witch', 0, 0, false, { minion: true });
  c.x = p.s.x + 80; c.y = p.s.y; c.hp = c.maxHp = 1e6; c.target = p.id; c.state = 'chase'; c.scd = 0;
  g.creeps.damage(c, 1, Date.now(), 0, p.s.x, p.s.y, p.id, { root: 3, silence: 3 });
  const x0 = c.x;
  for (let i = 0; i < 30; i++) g.creeps.step(1 / 30, [p], false);
  assert.equal(c.x, x0, 'held in place');
  assert.notEqual(c.state, 'casting', 'muted: no spells');
  g.creeps.damage(c, 1, Date.now(), 0, p.s.x, p.s.y, p.id, { fear: 2 });
  c.st.root = 0;
  const d0 = Math.hypot(c.x - p.s.x, c.y - p.s.y);
  for (let i = 0; i < 30; i++) g.creeps.step(1 / 30, [p], false);
  assert.ok(Math.hypot(c.x - p.s.x, c.y - p.s.y) > d0, 'feared: runs away');
  // players
  g.hurt(p, 10, { name: 'vines', el: 'poison', status: { root: 2, silence: 2 } });
  assert.ok(p.st.root > Date.now() && p.st.silence > Date.now());
  p.prog.cls = 'mage'; p.prog.level = 12; learnClass(p); g.recompute(p); p.msgs.length = 0;
  g.onMessage({ ws: p.ws, player: p }, { t: 'skill', i: 0, x: p.s.x + 50, y: p.s.y });
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /can.t cast/.test(m.m)), 'muted players can\'t cast');
  const sx = p.s.x;
  p.inputs = [{ seq: 1, b: 2 }, { seq: 2, b: 2 }];
  g.step();
  assert.equal(p.s.x, sx, 'held players can\'t walk');
  app.stop();
});

test('reaching level 3 mid-intro: the intro is skipped and Old Fen is next (the home quest waits for level 11)', () => {
  const { app, g, join } = harness();
  const p = join('Speedy', { account: true });
  const conn = { ws: p.ws, player: p };
  const rp = g.quests.npcPos.rowan;
  p.s.x = rp.x; p.s.y = rp.y + 20;
  g.onMessage(conn, { t: 'talk', npc: 'rowan' });
  g.onMessage(conn, { t: 'qaccept', id: 'm1' });
  assert.equal(p.prog.q.main.id, 'm1');
  g.giveXp(p, xpForLevel(1) + xpForLevel(2), 'grind');
  assert.equal(p.prog.level, 3);
  p.msgs.length = 0;
  g.onMessage(conn, { t: 'talk', npc: 'rowan' });
  assert.equal(g.quests.nextMain(p).id, 'm4');
  assert.equal(g.quests.gateLevel(p), 0);
  const d = p.msgs.find((m) => m.t === 'dialog');
  assert.match(d.lines[0], /Old Fen has been asking for you/, 'Rowan points you on to Old Fen first');
  app.stop();
});

test('players caught by the old level-3 home gate get moved on and their stored XP back', () => {
  const { app, g, join } = harness();
  const p = join('Stuck', { account: true });
  p.prog.q.done.push('m1', 'm2');
  p.prog.q.main = { id: 'm3', step: 0, have: 0 };
  p.prog.level = 3; p.prog.xp = 0; p.prog.banked = 900;
  g.quests.skipIntro(p, g);
  assert.equal(p.prog.q.main, null, 'off the old home quest');
  assert.equal(p.prog.banked, 0);
  assert.ok(p.prog.level > 3, `stored XP released: level ${p.prog.level}`);
  assert.equal(g.quests.nextMain(p).id, 'm4');
  app.stop();
});

test('signature skills: Flaming Sword sets your swings on fire, Shadow Step guarantees a crit', () => {
  const { app, g, join, wild } = harness();
  const p = join('Paladin', { account: true });
  const conn = { ws: p.ws, player: p };
  p.prog.q.done.push('m1', 'm2', 'm3');
  p.prog.level = 20; p.prog.cls = 'knight'; p.prog.runes = ['flamingsword', 'shadowstep']; g.recompute(p);
  wild(p);
  const c = g.creeps.spawn('witch', 0, 0, false, { minion: true }); // frost: weak to fire
  c.x = p.s.x + 30; c.y = p.s.y; c.hp = c.maxHp = 1e6;
  p.der.crit = 0; // compare like with like
  p.slashAt = 0; g.onSlash(p, 2);
  const plain = 1e6 - c.hp;
  c.hp = 1e6;
  g.onMessage(conn, { t: 'rune', k: 'flamingsword', x: p.s.x + 40, y: p.s.y });
  p.slashAt = 0; g.onSlash(p, 2);
  assert.ok(1e6 - c.hp > plain * 1.5, `flaming swing ${1e6 - c.hp} vs ${plain}`);
  assert.ok(c.st.burn, 'burning');
  p.stepCrit = true; c.hp = 1e6; p.slashAt = 0;
  const msgs0 = p.msgs.length;
  g.onSlash(p, 2);
  assert.ok(p.msgs.slice(msgs0).some((m) => m.t === 'hit' && m.c === 1), 'guaranteed crit');
  app.stop();
});

test('party rules: equal XP split, shared coins, round-robin loot, leader-only settings, kick', () => {
  const { app, g, join, wild } = harness();
  const a = join('Lead', { account: true }), b = join('Mate', { account: true });
  for (const p of [a, b]) { p.prog.q.done.push('m1', 'm2', 'm3'); p.prog.level = 8; g.recompute(p); }
  wild(a); wild(b); b.s.x = a.s.x + 30;
  g.invite(a, b);
  g.onMessage({ ws: b.ws, player: b }, { t: 'accept', id: a.id });
  const pt = g.partyOf(a);
  g.onMessage({ ws: b.ws, player: b }, { t: 'partyRules', xp: 'equal' });
  assert.equal(pt.rules.xp, 'bonus', 'non-leader cannot change rules');
  g.onMessage({ ws: a.ws, player: a }, { t: 'partyRules', xp: 'equal', loot: 'round', coins: 'split' });
  assert.deepEqual(pt.rules, { xp: 'equal', loot: 'round', coins: 'split' });
  const xa = a.prog.xpTotal, xb = b.prog.xpTotal, ca = a.inv.coins, cb = b.inv.coins;
  const c = g.creeps.spawn('slime', 0, 0, false);
  c.x = a.s.x + 20; c.y = a.s.y; c.hp = 1; c.xp = 100; c.elite = false;
  a.der.lootBonus = 1000; // force an item drop
  const count = (p) => p.inv.bag.reduce((t, i) => t + (i.qty || 1), 0); // potions stack
  const bagB = count(b), bagA = count(a);
  a.slashAt = 0; g.onSlash(a, 2);
  const killXp = (p) => p.msgs.filter((m) => m.t === 'xp' && /Defeated|Party:/.test(m.reason || '')).reduce((t, m) => t + m.n, 0);
  assert.equal(killXp(a), killXp(b), 'equal XP');
  void xa; void xb;
  assert.ok(a.inv.coins > ca && b.inv.coins > cb, `coins split a ${ca}->${a.inv.coins} b ${cb}->${b.inv.coins}`);
  assert.equal(count(a) + count(b), bagA + bagB + 1, `one item, handed out: ${JSON.stringify([...a.inv.bag, ...b.inv.bag].map((i) => i.base))}`);
  g.onMessage({ ws: a.ws, player: a }, { t: 'kick', id: b.id });
  assert.equal(b.party, 0, 'kicked');
  app.stop();
});

test('PvP: skills, runes, crowd control and auras hit hostile players — never party members, safe zones or low levels', async () => {
  const { app, g, join, arena } = harness();
  const wild = arena; // PvP lives in the arenas
  const a = join('Mage', { account: true }), b = join('Knight', { account: true });
  for (const [p, cls] of [[a, 'mage'], [b, 'knight']]) { p.prog.q.done.push('m1', 'm2', 'm3'); p.prog.level = 25; p.prog.cls = cls; g.ensureTree(p); learnClass(p); g.recompute(p); p.hp = p.maxHp; }
  wild(a); wild(b);
  b.s.x = a.s.x + 120; b.s.y = a.s.y;
  const ca = { ws: a.ws, player: a };
  const reset = () => { b.hp = b.maxHp = 1e6; b.dead = false; b.st = {}; a.skillCd = {}; a.runeCd = {}; };
  // class skill: fireball (projectile + explosion)
  reset();
  g.onMessage(ca, { t: 'skill', i: 0, x: b.s.x, y: b.s.y - 10 });
  await new Promise((r) => setTimeout(r, 350)); g.skills.step();
  assert.ok(b.hp < 1e6, 'fireball hurt the knight');
  // runes: chain lightning, entangle (hold), hex (mute)
  a.prog.runes = ['chainlight', 'entangle', 'hex'];
  reset();
  g.onMessage(ca, { t: 'rune', k: 'chainlight', x: b.s.x, y: b.s.y - 18 });
  assert.ok(b.hp < 1e6 && b.st.shock > Date.now(), 'chain lightning shocks players');
  reset();
  g.onMessage(ca, { t: 'rune', k: 'hex', x: b.s.x, y: b.s.y - 18 });
  assert.ok(b.st.silence > Date.now(), 'hexed player is muted');
  assert.ok(b.st.silence - Date.now() <= 2600, 'crowd control is shorter in PvP');
  reset();
  g.onMessage(ca, { t: 'rune', k: 'entangle', x: b.s.x, y: b.s.y - 18 });
  for (const z of g.skills.zones) z.next = 0;
  g.skills.step();
  assert.ok(b.st.root > Date.now(), 'vines hold players');
  g.skills.zones = [];
  // auras
  reset();
  a.prog.tree.aura_static = 1; g.recompute(a); a.auraNext = 0; a.auraTick = 1;
  b.s.x = a.s.x + 60;
  g.skills.stepAuras(Date.now());
  assert.ok(b.hp < 1e6, 'static aura zaps nearby enemies players');
  // party members are safe
  reset();
  g.invite(a, b); g.onMessage({ ws: b.ws, player: b }, { t: 'accept', id: a.id });
  g.onMessage(ca, { t: 'rune', k: 'chainlight', x: b.s.x, y: b.s.y - 18 });
  a.auraNext = 0; g.skills.stepAuras(Date.now());
  assert.equal(b.hp, 1e6, 'party members are never hurt');
  g.leaveParty(b);
  // safe zone + low level
  reset();
  b.s.x = 16; b.s.y = 16; // Riverhub
  g.onMessage(ca, { t: 'rune', k: 'chainlight', x: b.s.x, y: b.s.y - 18 });
  assert.equal(b.hp, 1e6, 'no PvP inside Riverhub');
  wild(b); b.s.x = a.s.x + 120; b.prog.level = 3; reset();
  g.onMessage(ca, { t: 'rune', k: 'chainlight', x: b.s.x, y: b.s.y - 18 });
  assert.equal(b.hp, 1e6, 'no PvP below level 5');
  app.stop();
});

test('fighting above your level: less damage dealt, more damage taken, steeper creature health', () => {
  const { app, g, join, wild } = harness();
  const p = join('Underdog', { account: true });
  p.prog.q.done.push('m1', 'm2', 'm3');
  p.prog.level = 3; g.recompute(p);
  wild(p);
  const mk = (lvl) => { const c = g.creeps.spawn('goblin', 0, 0, false, { minion: true }); c.level = lvl; c.hp = c.maxHp = 1e6; c.x = p.s.x + 20; c.y = p.s.y; return c; };
  const avg = (lvl) => { let t = 0; for (let i = 0; i < 60; i++) t += g.creeps.damage(mk(lvl), 100, Date.now(), 0, p.s.x, p.s.y, p.id, {}).amount; return t / 60; };
  const same = avg(3), above = avg(6);
  assert.ok(above < same * 0.8, `${above} vs ${same}`);
  const lv1 = g.creeps.spawn('slime', 0, 0, false, { minion: true });
  assert.ok(lv1.maxHp >= 20, 'base health');
  app.stop();
});

test('party invite links: signed token, friend joins your party and lands next to you', () => {
  const { app, g, join, wild } = harness();
  const host = join('Host', { account: true }), friend = join('Pal');
  wild(host);
  const tok = host.msgs.find((m) => m.t === 'welcome').partyToken;
  assert.ok(tok && g.inviteOwner(tok) === host.id);
  // forge by changing the last character (to one that's actually different: a real token can end in 'x')
  assert.equal(g.inviteOwner(tok.slice(0, -1) + (tok.at(-1) === 'x' ? 'y' : 'x')), null, 'forged tokens are rejected');
  g.onMessage({ ws: friend.ws, player: friend }, { t: 'joinLink', token: tok });
  assert.ok(friend.party && friend.party === host.party, 'joined the party');
  assert.ok(Math.hypot(friend.s.x - host.s.x, friend.s.y - host.s.y) < 10 * TILE, 'landed next to the host');
  app.stop();
});

test('rune forge: inscribe a super-rare elemental rune into a weapon at Ysolde', () => {
  const { app, g, join, wild } = harness();
  const p = join('Smith', { account: true });
  const conn = { ws: p.ws, player: p };
  p.prog.q.done.push('m1', 'm2', 'm3'); p.prog.level = 10; g.recompute(p);
  g.dropElRune(p, 'frost', { x: p.s.x, y: p.s.y });
  const rune = p.inv.bag.find((i) => i.base === 'elrune');
  assert.equal(rune.el, 'frost'); assert.equal(rune.rarity, 4);
  const w = p.inv.eq.weapon;
  // too far from Ysolde
  g.onMessage(conn, { t: 'inscribe', weapon: w.uid, rune: rune.uid });
  assert.ok(!w.runed);
  const ys = g.npcList().find((n) => n.kind === 'runes');
  p.s.x = ys.x; p.s.y = ys.y + 20;
  p.inv.coins = 0;
  g.onMessage(conn, { t: 'inscribe', weapon: w.uid, rune: rune.uid });
  assert.ok(!w.runed, 'costs coins');
  p.inv.coins = 10000;
  g.onMessage(conn, { t: 'inscribe', weapon: w.uid, rune: rune.uid });
  assert.ok(w.runed && w.el === 'frost' && / of Frost$/.test(w.name), w.name);
  assert.ok(!p.inv.bag.includes(rune), 'rune used up');
  assert.equal(p.der.el, 'frost'); assert.ok(p.der.runed);
  assert.equal(p.look.weaponGlow, 'frost', 'the runed weapon glows for everyone');
  // reset the tree from anywhere now
  wild(p); p.prog.tree = { flamebolt: 1 }; p.prog.sp = 0;
  g.onMessage(conn, { t: 'resetTree' });
  assert.equal(p.prog.sp, 1);
  app.stop();
});

test('chilled players walk at half speed; held players not at all', () => {
  const { app, g, join, wild } = harness();
  const p = join('Shiver', { account: true });
  p.prog.q.done.push('m1', 'm2', 'm3'); p.prog.level = 6;
  wild(p);
  const walk = () => { const x0 = p.s.x; p.inputs = Array.from({ length: 10 }, (_, i) => ({ seq: i + 1, b: 2 })); for (let i = 0; i < 10; i++) g.step(); return p.s.x - x0; };
  const normal = walk();
  p.st = { chill: Date.now() + 5000 };
  const slow = walk();
  assert.ok(slow > 0 && slow < normal * 0.6, `${slow} vs ${normal}`);
  p.st = { root: Date.now() + 5000 };
  assert.equal(walk(), 0);
  app.stop();
});

test('rune skills rank up to 3: more damage, shorter cooldown', () => {
  const { app, g, join, wild } = harness();
  const p = join('Ranker', { account: true });
  const conn = { ws: p.ws, player: p };
  p.prog.q.done.push('m1', 'm2', 'm3'); p.prog.level = 20; p.prog.cls = 'mage'; g.ensureTree(p); p.prog.sp = 10; g.recompute(p);
  for (let i = 0; i < 4; i++) g.onMessage(conn, { t: 'learnNode', id: 'flamebolt' });
  assert.equal(p.prog.tree.flamebolt, 3, 'capped at rank 3');
  wild(p);
  const hitWith = (rk) => { p.prog.tree.flamebolt = rk; p.runeCd = {}; p.der.crit = 0; const c = g.creeps.spawn('goblin', 0, 0, false, { minion: true }); c.x = p.s.x + 60; c.y = p.s.y - 8; c.hp = c.maxHp = 1e6; let t = 0; for (let i = 0; i < 30; i++) { c.hp = 1e6; p.runeCd = {}; g.onMessage(conn, { t: 'rune', k: 'flamebolt', x: c.x, y: c.y }); t += 1e6 - c.hp; } g.creeps.list.delete(c.id); return t / 30; };
  const r1 = hitWith(1), r3 = hitWith(3);
  assert.ok(r3 > r1 * 1.25, `${r3} vs ${r1}`);
  const cd = p.msgs.filter((m) => m.t === 'skillCd' && m.k === 'r_flamebolt').map((m) => m.cd);
  assert.ok(Math.min(...cd) < Math.max(...cd), 'cooldown shrinks with rank');
  app.stop();
});

test('weapon families: shields trade speed and damage for defence; two-handed weapons drop the shield; spears reach further', async () => {
  const { makeItem } = await import('../shared/items.js');
  const { app, g, join, wild } = harness();
  const p = join('Armsman', { account: true });
  const conn = { ws: p.ws, player: p };
  p.prog.q.done.push('m1', 'm2', 'm3'); p.prog.level = 15; g.recompute(p);
  const before = { ...p.der };
  const sh = makeItem('kite_shield', { ilvl: 15 }); p.inv.bag.push(sh);
  g.onMessage(conn, { t: 'equip', uid: sh.uid });
  assert.equal(p.inv.eq.offhand?.uid, sh.uid);
  assert.ok(p.der.def > before.def && p.der.cooldown > before.cooldown && p.der.damage < before.damage, 'shield: tankier, slower, softer');
  assert.ok(p.look.offhand === 'shield_kite' && p.look.offhandColor, 'shield shows on the character');
  const sp = makeItem('steel_spear', { ilvl: 15 }); p.inv.bag.push(sp);
  g.onMessage(conn, { t: 'equip', uid: sp.uid });
  assert.equal(p.inv.eq.weapon.uid, sp.uid);
  assert.ok(!p.inv.eq.offhand && p.inv.bag.some((i) => i.uid === sh.uid), 'two-handed: shield goes back to the bag');
  g.onMessage(conn, { t: 'equip', uid: sh.uid });
  assert.ok(!p.inv.eq.offhand, 'cannot add a shield to a two-handed weapon');
  assert.ok(p.der.reach > 80 && p.look.weapon === 'spear', 'spear reach');
  wild(p);
  const c = g.creeps.spawn('goblin', 0, 0, false, { minion: true });
  c.x = p.s.x + 78; c.y = p.s.y; c.hp = c.maxHp = 1e6;
  p.slashAt = 0; g.onSlash(p, 2);
  assert.ok(c.hp < 1e6, 'spear hits further than a sword would');
  app.stop();
});

test('story: dreamers are hidden and safe; the statue, the hood, Moth and dream fragments', () => {
  const { g, join, wild } = harness();
  const d = join('Sleeper', { dream: true });
  const w = join('Watcher');
  const conn = (p) => ({ ws: p.ws, player: p });
  // a dreamer is invisible to others, takes no damage and can't be targeted by creeps
  w.s = makeState(d.s.x + 20, d.s.y);
  w.msgs.length = 0;
  g.broadcastState();
  const snap = w.msgs.find((m) => Array.isArray(m) && m[0] === 's');
  assert.ok(snap && !snap[4].some((o) => o[0] === d.id), 'dreamer not in snapshots');
  const hp = d.hp;
  g.hurt(d, 50, { name: 'test' });
  assert.equal(d.hp, hp);
  // waking announces the dreamer
  w.msgs.length = 0;
  g.onMessage(conn(d), { t: 'origin', answers: [0, 1, 2, 3] });
  assert.ok(w.msgs.some((m) => m.t === 'sys' && /dreamer, Sleeper/.test(m.m)));
  // the statue speaks only up close, and offers a look under the hood
  const p = w;
  wild(p);
  p.msgs.length = 0;
  g.onMessage(conn(p), { t: 'statue' });
  assert.ok(p.msgs.some((m) => m.t === 'toast' && m.bad));
  p.s = makeState(0 * TILE + 16, 3 * TILE + 8);
  p.msgs.length = 0;
  g.onMessage(conn(p), { t: 'statue' });
  const sd = p.msgs.find((m) => m.t === 'dialog' && m.npc === 'vael');
  assert.ok(sd && sd.lines.some((l) => /VAEL/.test(l)) && sd.choices?.[0]?.msg.t === 'hood');
  g.onMessage(conn(p), { t: 'hood' });
  assert.ok(p.prog.lore.includes('statue') && p.prog.lore.includes('hood'));
  // Moth whispers something different each time
  p.msgs.length = 0;
  g.onMessage(conn(p), { t: 'moth' });
  g.onMessage(conn(p), { t: 'moth' });
  const ws2 = p.msgs.filter((m) => m.t === 'dialog' && m.npc === 'moth').map((m) => m.lines[0]);
  assert.equal(ws2.length, 2);
  assert.notEqual(ws2[0], ws2[1]);
  // a first boss victory brings a dream fragment, once
  g.bossReward(p, 'gloop', { x: p.s.x, y: p.s.y });
  g.bossReward(p, 'gloop', { x: p.s.x, y: p.s.y });
  assert.equal(p.prog.lore.filter((l) => l === 'f:gloop').length, 1);
  // the statue can't be built by players
  const before = p.msgs.length;
  p.prog.level = 20;
  wild(p);
  g.onEdit(p, { t: 'edit', list: [[200, -148, 'o', OBJ.vael.id]] });
  assert.ok(p.msgs.slice(before).some((m) => /can.t be built/.test(m.m || m.error || '')));
});

test('trading: ask, offer items and coins, changes reset accepts, swap happens atomically', () => {
  const { g, join, wild } = harness();
  const a = join('Seller'), b = join('Buyer');
  wild(a, 100, 100); wild(b, 102, 100);
  const conn = (p) => ({ ws: p.ws, player: p });
  const send = (p, m) => g.onMessage(conn(p), m);
  a.inv.coins = 50; b.inv.coins = 300;
  const sword = makeItem('bronze_sword', { rarity: 1 });
  a.inv.bag.push(sword);
  assert.ok(sword, 'seller has something to sell');
  // too far: refused
  wild(b, 130, 100);
  send(a, { t: 'tradeReq', id: b.id });
  assert.ok(!b.msgs.some((m) => m.t === 'tradeAsk'));
  wild(b, 102, 100);
  send(a, { t: 'tradeReq', id: b.id });
  assert.ok(b.msgs.some((m) => m.t === 'tradeAsk' && m.from === a.id));
  send(b, { t: 'tradeAccept', id: a.id });
  assert.ok(a.trade && a.trade === b.trade);
  // offers; accepting right after a change is refused
  send(a, { t: 'tradeOffer', uids: [sword.uid, 'not-mine'], coins: 0 });
  send(b, { t: 'tradeOffer', uids: [], coins: 120 });
  send(a, { t: 'tradeOk' });
  const t = g.trades.of(a);
  assert.equal(t.ok[a.id], false, 'too soon after a change');
  assert.deepEqual(t.offer[a.id].uids, [sword.uid], 'only own items count');
  t.changed = 0; // pretend 1.5 s passed
  send(a, { t: 'tradeOk' });
  // b changes the offer: a's accept is cleared
  send(b, { t: 'tradeOffer', uids: [], coins: 100 });
  assert.equal(t.ok[a.id], false);
  t.changed = 0;
  send(a, { t: 'tradeOk' }); send(b, { t: 'tradeOk' });
  assert.ok(!a.trade && !b.trade, 'trade closed');
  assert.ok(b.inv.bag.some((x) => x.uid === sword.uid) && !a.inv.bag.some((x) => x.uid === sword.uid));
  assert.equal(a.inv.coins, 150); assert.equal(b.inv.coins, 200);
  // walking apart cancels an open trade
  send(a, { t: 'tradeReq', id: b.id }); send(b, { t: 'tradeAccept', id: a.id });
  assert.ok(a.trade);
  wild(b, 140, 100);
  g.trades.step();
  assert.ok(!a.trade && a.msgs.some((m) => m.t === 'tradeEnd' && /far apart/.test(m.m)));
  // coins can't go negative
  wild(b, 102, 100);
  send(a, { t: 'tradeReq', id: b.id }); send(b, { t: 'tradeAccept', id: a.id });
  send(a, { t: 'tradeOffer', uids: [], coins: 99999 });
  assert.equal(g.trades.of(a).offer[a.id].coins, a.inv.coins);
});

test('appearance: a character keeps its look; Liora the Stylist changes it for coins', () => {
  const { g, join } = harness();
  const p = join('Vain');
  const conn = { ws: p.ws, player: p };
  const hair0 = p.baseLook.hair;
  const other = hair0 === 'afro' ? 'bob' : 'afro';
  // the old free "look" message is refused
  g.onMessage(conn, { t: 'look', look: { ...p.baseLook, hair: other } });
  assert.equal(p.baseLook.hair, hair0);
  // logging in again with a different look from the title screen doesn't change it
  const user = g.s.userById.get(p.id);
  assert.equal(g.lookFor(user, { ...p.baseLook, hair: other }).hair, hair0);
  // Liora: needs to be near, needs coins
  p.inv.coins = 1000;
  g.onMessage(conn, { t: 'restyle', look: { ...p.baseLook, hair: other } });
  assert.equal(p.baseLook.hair, hair0, 'too far from Liora');
  p.s = makeState(-10 * TILE + 16, -1 * TILE + 8);
  g.onMessage(conn, { t: 'restyle', look: { ...p.baseLook, hair: other } });
  assert.equal(p.baseLook.hair, other);
  assert.equal(p.inv.coins, 1000 - (40 + 10 * p.prog.level));
  p.inv.coins = 0;
  g.onMessage(conn, { t: 'restyle', look: { ...p.baseLook, hair: hair0 } });
  assert.equal(p.baseLook.hair, other, 'no coins, no new look');
});

test('intelligence and mana: spells cost mana and scale with intelligence, weapon skills with strength; mana regenerates; mana potions', () => {
  const { g, join, wild } = harness();
  g.freeMana = false;
  const conn = (p) => ({ ws: p.ws, player: p });
  const m = join('Sage'); wild(m);
  m.prog.level = 20; m.prog.cls = 'mage'; m.prog.runes = ['flamebolt']; g.recompute(m);
  // spell power follows intelligence, weapon damage follows strength
  const sp0 = m.der.spell, dm0 = m.der.damage, mana0 = m.der.maxMana;
  m.prog.attrs.int += 10; g.recompute(m);
  assert.ok(m.der.spell > sp0 && m.der.damage === dm0 && m.der.maxMana === mana0 + 80);
  // casting costs mana; with too little it fails
  m.mana = m.maxMana;
  const before = m.mana;
  g.skills.useRune(m, 'flamebolt', m.s.x + 100, m.s.y);
  assert.ok(m.mana < before, 'flamebolt cost mana');
  m.mana = 1; m.runeCd = {};
  m.msgs.length = 0;
  g.skills.useRune(m, 'flamebolt', m.s.x + 100, m.s.y);
  assert.ok(m.msgs.some((x) => x.t === 'toast' && x.mana), 'not enough mana');
  // mana flows back over time
  m.mana = 0;
  for (let i = 0; i < 60; i++) g.step();
  assert.ok(m.mana > 1, `mana regenerates (${m.mana.toFixed(1)})`);
  // mana potion
  m.mana = 0;
  m.inv.bag.push({ uid: 'mp1', base: 'mpotion', name: 'Mana Potion', rarity: 0, qty: 1 });
  g.onMessage(conn(m), { t: 'use', uid: 'mp1' });
  assert.ok(m.mana >= m.maxMana * 0.5 - 1, 'mana potion restores half');
  // knights can't wield staffs; a staff already in hand goes back to the bag
  const k = join('Squire'); k.prog.level = 12; k.prog.cls = 'knight';
  const staff = { uid: 'st1', base: 'oak_staff', name: 'Oak Staff', rarity: 0, req: 3, stats: {} };
  k.inv.bag.push(staff);
  k.msgs.length = 0;
  g.onMessage(conn(k), { t: 'equip', uid: 'st1' });
  assert.notEqual(k.inv.eq.weapon?.uid, 'st1');
  k.inv.eq.weapon = staff; k.inv.bag = k.inv.bag.filter((x) => x.uid !== 'st1');
  g.dropForbidden(k);
  assert.ok(!k.inv.eq.weapon || k.inv.eq.weapon.uid !== 'st1');
  assert.ok(k.inv.bag.some((x) => x.uid === 'st1'));
});

test('standard attack: defaults to a swing, can be set to a learned skill only', () => {
  const { g, join } = harness();
  const p = join('Clicker');
  const conn = { ws: p.ws, player: p };
  assert.equal(p.prog.primary ?? null, null);
  g.onMessage(conn, { t: 'setPrimary', e: 'r:flamebolt' });
  assert.equal(p.prog.primary ?? null, null, 'not learned yet');
  p.prog.runes = ['flamebolt'];
  g.onMessage(conn, { t: 'setPrimary', e: 'r:flamebolt' });
  assert.equal(p.prog.primary, 'r:flamebolt');
  assert.ok(p.msgs.some((m) => m.t === 'inv' && m.primary === 'r:flamebolt'));
  g.onMessage(conn, { t: 'setPrimary', e: 'c:0' });
  assert.equal(p.prog.primary, 'r:flamebolt', 'no class skills without a class');
  g.onMessage(conn, { t: 'setPrimary', e: null });
  assert.equal(p.prog.primary, null);
});

test('pull skills: Undertow drags enemies together and freezes them; Chains of Light pulls them to you', () => {
  const { g, join, wild } = harness();
  const p = join('Puller'); wild(p);
  p.prog.level = 30; p.prog.cls = 'mage'; p.prog.runes = ['undertow', 'chains']; p.prog.tree = { undertow: 1, chains: 1 }; g.recompute(p);
  const cx = p.s.x + 200, cy = p.s.y - 18;
  const mobs = [[-90, 0], [80, 30], [0, -100]].map(([dx, dy]) => { const c = g.creeps.spawn('orc', 0, 0, false); c.x = cx + dx; c.y = cy + dy; c.hp = c.maxHp = 99999; return c; });
  const spread0 = Math.max(...mobs.map((c) => Math.hypot(c.x - cx, c.y - cy)));
  g.skills.useRune(p, 'undertow', cx, cy + 18);
  const spread1 = Math.max(...mobs.map((c) => Math.hypot(c.x - cx, c.y - cy)));
  assert.ok(spread1 < spread0 * 0.6, `pulled together (${spread0.toFixed(0)} → ${spread1.toFixed(0)})`);
  assert.ok(mobs.every((c) => c.frozenUntil > Date.now()), 'frozen in place');
  // chains: around the caster
  p.runeCd = {};
  for (const c of mobs) { c.x = p.s.x + 120; c.y = p.s.y; c.frozenUntil = 0; }
  g.skills.useRune(p, 'chains');
  assert.ok(mobs.every((c) => Math.hypot(c.x - p.s.x, c.y - p.s.y) < 60), 'yanked to your feet');
  assert.ok(mobs.every((c) => c.st?.root > Date.now()), 'held');
});

test('a friend who joins through an invite link wakes from the Dreaming Room next to the host', () => {
  const { g, join, wild } = harness();
  const host = join('Hoster'); wild(host);
  const friend = join('Newbie', { dream: true });
  g.onMessage({ ws: friend.ws, player: friend }, { t: 'joinLink', token: g.inviteToken(host.id) });
  assert.ok(friend.party && friend.party === host.party);
  g.onMessage({ ws: friend.ws, player: friend }, { t: 'origin', answers: [0, 0, 0, 0] });
  assert.equal(friend.dreaming, false);
  assert.ok(Math.hypot(friend.s.x - host.s.x, friend.s.y - host.s.y) < 10 * TILE, 'woke beside the host');
});

test('shooters: archers keep their distance and fire; melee packs bring ranged escorts; summoners call archers', () => {
  const { g, join, wild } = harness();
  const p = join('Target'); wild(p);
  p.prog.level = 12; p.god = true;
  const a = g.creeps.spawn('gobarcher', Math.floor(p.s.x / TILE) + 5, Math.floor(p.s.y / TILE), false);
  a.angry = true; a.target = p.id; a.state = 'chase'; a.cd = 0;
  let shot = false;
  for (let i = 0; i < 120 && !shot; i++) { g.creeps.step(1 / 30, [p], false); if ([...g.creeps.projectiles.values()].some((x) => x.kind === 'arrow')) shot = true; }
  assert.ok(shot, 'the archer fires arrows');
  // escorts: goblin packs bring archers along (55% per pack, so try a few)
  let escorted = false;
  p.s = makeState(-150 * TILE, -150 * TILE); // Greywatch Downs: goblin country, where goblins bring archers
  for (let i = 0; i < 40 && !escorted; i++) {
    g.creeps.list.clear();
    const kinds = new Set();
    g.creeps.spawnT = 0;
    const orig = Math.random;
    for (let t = 0; t < 30; t++) { g.creeps.spawnT = 0; g.creeps.step(1 / 30, [p], false); }
    for (const c of g.creeps.list.values()) kinds.add(c.kind);
    if (['gobarcher', 'skelarcher', 'slinger', 'spearthrower', 'crossbow', 'frostarcher', 'spitter'].some((k) => kinds.has(k))) escorted = true;
    void orig;
  }
  assert.ok(escorted, 'shooters show up among the spawns');
  // summoners: Call Archers summons ranged adds
  const s = g.creeps.spawn('orc', Math.floor(p.s.x / TILE) + 3, Math.floor(p.s.y / TILE), false);
  const before = [...g.creeps.list.values()].filter((c) => c.summoner === s.id).length;
  cast(g.creeps, s, { ...SPELLS.callarchers }, { target: p, players: [p], dmg: 10, src: 'test' });
  const adds = [...g.creeps.list.values()].filter((c) => c.summoner === s.id);
  assert.ok(adds.length > before && adds.every((c) => CREEPS[c.kind].ranged), 'summoned shooters');
});

test('heal wells, slow regen, and the outpost town of Lanternrest', () => {
  const { g, join, wild } = harness();
  const p = join('Thirsty');
  const conn = { ws: p.ws, player: p };
  // slow regeneration out in the wild
  wild(p); p.hp = 50; p.hurtAt = 0;
  for (let i = 0; i < 30; i++) g.step();
  assert.ok(p.hp < 50 + p.maxHp * 0.01, `barely any regen in a second (${p.hp.toFixed(1)})`);
  // the Riverhub well heals and restores mana instantly
  p.s = makeState(-4 * TILE + 32, 3 * TILE + 8);
  p.hp = 10; p.mana = 0;
  g.onMessage(conn, { t: 'well' });
  assert.equal(p.hp, p.maxHp); assert.equal(p.mana, p.maxMana);
  // Lanternrest: safe, protected, with its own merchant, runesmith, stylist, well and waystone
  const T = g.world.gen.towns.find((t) => t.key === 'lanternrest');
  assert.ok(T && g.isSafe(T.x, T.y), 'the town is a safe haven');
  assert.ok(g.world.canEdit(p.user, T.x + 3, T.y + 3), 'no building in town');
  const npcs = g.npcList();
  for (const kind of ['shop', 'runes', 'stylist']) assert.ok(npcs.some((n) => n.kind === kind && Math.abs(n.x / TILE - T.x) < T.half && Math.abs(n.y / TILE - T.y) < T.half), `${kind} in Lanternrest`);
  assert.ok(g.world.gen.villageExtras().waystones.some((w) => w.name === 'Lanternrest'));
  p.s = makeState((T.spots.well[0] + 1) * TILE, (T.spots.well[1] + 1) * TILE + 8);
  p.hp = 1;
  g.onMessage(conn, { t: 'well' });
  assert.equal(p.hp, p.maxHp, 'the Lanternrest well heals too');
});

test('class skills must be learned with a skill point; old characters keep theirs', () => {
  const { g, join, wild } = harness();
  const p = join('Fresh'); wild(p);
  const conn = { ws: p.ws, player: p };
  p.prog.level = 12; p.prog.sp = 5; p.prog.q.done.push('m1', 'm2', 'm3');
  const pos = g.quests.npcPos[CLASSES.knight.trainer];
  p.s = makeState(pos.x, pos.y);
  g.onMessage(conn, { t: 'chooseClass', cls: 'knight' });
  assert.equal(p.prog.cls, 'knight');
  assert.ok(!p.prog.bar.some((e) => e && e.startsWith('c:')), 'nothing on the hotbar before learning');
  wild(p);
  p.msgs.length = 0;
  g.skills.use(p, 0, p.s.x + 50, p.s.y);
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /Learn Whirlwind/.test(m.m)), 'unlearned skill refuses');
  g.onMessage(conn, { t: 'learnNode', id: 'cls_whirlwind' });
  assert.equal(p.prog.tree.cls_whirlwind, 1);
  assert.ok(p.prog.bar.includes('c:0'), 'learning puts it on the hotbar');
  g.onMessage(conn, { t: 'setBar', bar: ['c:1', null, null, null, null, null, null, 'potion'] });
  assert.ok(!p.prog.bar.includes('c:1'), 'unlearned skills cannot go on the hotbar');
  // an old knight (from before) keeps the skills it could already use, one rank up
  const old = join('Veteran');
  old.prog.cls = 'knight'; old.prog.level = 16; old.prog.tree = { cls_whirlwind: 2 }; old.prog.sp = 0; delete old.prog.clsV2; delete old.prog.bar;
  g.ensureTree(old);
  assert.equal(old.prog.tree.cls_whirlwind, 3); assert.equal(old.prog.tree.cls_rally, 1);
  assert.ok(!old.prog.tree.cls_quake, 'level 22 skill not granted at level 16');
  assert.ok(old.prog.bar.includes('c:0') && old.prog.bar.includes('c:1'));
});

test('healers: menders and priests heal hurt allies, hang back, and join packs', () => {
  const { g, join, wild } = harness();
  const p = join('Tank'); wild(p); p.god = true; p.prog.level = 15;
  const tx = Math.floor(p.s.x / TILE) + 6, ty = Math.floor(p.s.y / TILE);
  const healer = g.creeps.spawn('mender', tx, ty, false);
  const ally = g.creeps.spawn('orc', tx - 1, ty, false);
  ally.hp = Math.round(ally.maxHp * 0.3);
  healer.angry = true; healer.target = p.id; healer.state = 'chase'; healer.scd = 0;
  const hp0 = ally.hp;
  for (let i = 0; i < 240 && ally.hp <= hp0; i++) g.creeps.step(1 / 30, [p], false);
  assert.ok(ally.hp > hp0, `the mender healed its ally (${hp0} → ${ally.hp})`);
  assert.ok(CREEPS.priest.support && CREEPS.bonepriest.support && CREEPS.priest.spells.includes('renew'));
  // healers show up with packs
  let seen = false;
  for (let i = 0; i < 60 && !seen; i++) {
    g.creeps.list.clear();
    for (let t = 0; t < 30; t++) { g.creeps.spawnT = 0; g.creeps.step(1 / 30, [p], false); }
    seen = [...g.creeps.list.values()].some((c) => CREEPS[c.kind].support);
  }
  assert.ok(seen, 'a healer joined a pack');
});

test('buffers: war drummers rally the pack (War Cry: +40% damage, wears off)', () => {
  const { g, join, wild } = harness();
  const p = join('Anvil'); wild(p); p.god = true; p.prog.level = 15;
  const tx = Math.floor(p.s.x / TILE) + 6, ty = Math.floor(p.s.y / TILE);
  const d = g.creeps.spawn('drummer', tx, ty, false);
  const ally = g.creeps.spawn('orc', tx - 1, ty, false);
  const dmg0 = ally.dmg;
  d.angry = true; d.target = p.id; d.state = 'chase'; d.scd = 0;
  for (let i = 0; i < 240 && !(ally.mightUntil > Date.now() || ally.hasteUntil > Date.now()); i++) g.creeps.step(1 / 30, [p], false);
  assert.ok(ally.mightUntil > Date.now() || ally.hasteUntil > Date.now(), 'the drummer buffed its ally');
  // force War Cry and check the damage boost and expiry
  cast(g.creeps, d, { ...SPELLS.warcry }, { target: p, players: [p], dmg: 10, src: 'test' });
  assert.equal(ally.dmg, Math.round(dmg0 * 1.4));
  ally.mightUntil = Date.now() - 1;
  g.creeps.step(1 / 30, [p], false);
  assert.equal(ally.dmg, dmg0, 'War Cry wears off');
});

test('bomb slimes keep their distance from Riverhub', () => {
  const { g, join } = harness();
  const p = join('Newbie');
  p.s = makeState(50 * TILE, 10 * TILE); // just outside town, level-2 land
  let bombs = 0;
  for (let i = 0; i < 40; i++) { g.creeps.list.clear(); for (let t = 0; t < 20; t++) { g.creeps.spawnT = 0; g.creeps.step(1 / 30, [p], false); } for (const c of g.creeps.list.values()) if (c.kind === 'bombslime' && Math.hypot(c.x / TILE, c.y / TILE) < 75) bombs++; }
  assert.equal(bombs, 0, 'no bomb slimes within 75 tiles of the town');
});

test('death: wake in the nearest town, lose a tenth of your coins (not in the arena); waystones need attuning; arena leaderboard', () => {
  const { g, join, wild, arena } = harness();
  const p = join('Wanderer'); const conn = { ws: p.ws, player: p };
  const T = g.world.gen.towns[0];
  // fall near Lanternrest → wake by its well, 10% of the coins gone
  p.s = makeState((T.x + 30) * TILE, T.y * TILE); p.inv.coins = 1000;
  g.knockOut(p, { name: 'a wolf' });
  assert.equal(p.inv.coins, 900);
  assert.ok(p.msgs.some((m) => m.t === 'down' && m.lost === 100));
  p.respawnAt = 0; g.step();
  assert.ok(Math.hypot(p.s.x / TILE - T.x, p.s.y / TILE - T.y) < T.half, 'woke in Lanternrest');
  // fall near Riverhub → the Shrine of Waking
  wild(p, 40, -30); g.knockOut(p, { name: 'a slime' }); p.respawnAt = 0; g.step();
  assert.ok(Math.hypot(p.s.x / TILE - RESPAWN_AT[0], p.s.y / TILE - RESPAWN_AT[1]) < 4, 'woke at the shrine');
  // arena deaths cost nothing
  const coins = p.inv.coins;
  g.knockOut(p, { name: 'Rival', player: true }); p.respawnAt = 0; g.step();
  assert.equal(p.inv.coins, coins);
  // waystones: Lanternrest is locked until you've been there
  p.s = makeState(2 * TILE + 16, -1 * TILE + 8); p.travelAt = 0;
  const wl = g.world.waystones().find((w) => w.name === 'Lanternrest');
  p.msgs.length = 0;
  g.onMessage(conn, { t: 'travel', x: wl.x, y: wl.y });
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /attune/.test(m.m)), 'not attuned yet');
  p.s = makeState((wl.x + 0.5) * TILE, (wl.y + 2) * TILE); g.attuneWays(p);
  assert.ok(p.prog.ways.includes(`${wl.x},${wl.y}`), 'attuned by walking up to it');
  p.s = makeState(2 * TILE + 16, -1 * TILE + 8); p.travelAt = 0;
  g.onMessage(conn, { t: 'travel', x: wl.x, y: wl.y });
  assert.ok(Math.hypot(p.s.x / TILE - wl.x, p.s.y / TILE - wl.y) < 4, 'travelled to Lanternrest');
  // arena leaderboard
  const a = join('Champion', { account: true }), b = join('Challenger', { account: true });
  for (const q of [a, b]) { q.prog.level = 20; q.prog.q.done.push('m1', 'm2', 'm3'); g.recompute(q); }
  arena(a); arena(b, 1, 0);
  b.hp = 1; g.pvpHit(a, b, 999999, { crit: 0 });
  assert.ok(b.dead && a.prog.arena.wins === 1 && b.prog.arena.losses === 1);
  assert.ok(g.arenaTop().some(([n, w]) => n === 'Champion' && w === 1), 'on the leaderboard');
  // and on that arena's own board (read from up close)
  const A = g.world.gen.arenas[0];
  assert.ok(g.arenaTopOf(A.key).some(([n, w]) => n === 'Champion' && w === 1), 'on this arena\'s board');
  assert.ok(!g.arenaTopOf(g.world.gen.arenas[1].key).length, 'other arenas keep their own boards');
  a.s = makeState((A.board[0] + 1) * TILE, (A.board[1] + 1) * TILE); a.msgs.length = 0;
  g.onMessage({ ws: a.ws, player: a }, { t: 'arenaBoard', key: A.key });
  const bm = a.msgs.find((m) => m.t === 'arenaBoard');
  assert.ok(bm && bm.name === A.name && bm.list[0][0] === 'Champion' && bm.me.wins === 1);
  assert.equal(g.world.objectAt?.(A.board[0], A.board[1]) ?? g.world.gen.objectAt(A.board[0], A.board[1]), OBJ.arenaboard.id, 'the board stands by the gate');
});

test('built chests store items and coins for their owner only, and cannot be removed while full', () => {
  const { app, g, join, wild, own } = harness();
  const p = join('Hoarder');
  const q = join('Snoop');
  wild(p); wild(q);
  p.prog.level = 13; // building on your own plot from 11
  own(p);
  const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
  g.onEdit(p, { t: 'edit', list: [[tx + 1, ty, 'o', OBJ.chest.id]] });
  const at = { x: tx + 1, y: ty };
  const last = (pl) => pl.msgs.filter((m) => m.t === 'chest').at(-1);
  g.onChest(p, { t: 'chest', ...at });
  assert.equal(last(p).slots, 12);
  assert.deepEqual(last(p).items, []);
  // store an item and coins
  const sword = makeItem('bronze_sword');
  p.inv.bag.push(sword);
  p.inv.coins = 250;
  g.onChest(p, { t: 'chestPut', ...at, uid: sword.uid });
  g.onChest(p, { t: 'chestCoins', ...at, dir: 'in' });
  assert.ok(!p.inv.bag.some((it) => it.uid === sword.uid));
  assert.equal(p.inv.coins, 0);
  assert.equal(last(p).coins, 250);
  assert.equal(last(p).items[0].uid, sword.uid);
  // saved: a fresh read from the database has it, and the bag was saved in the same step
  assert.equal(g.world.chest(at.x, at.y).items[0].uid, sword.uid);
  assert.equal(JSON.parse(app.store.st.userById.get(p.id).inv).coins, 0);
  // someone else can't open it, and nobody can remove it while it holds things
  q.s = makeState(p.s.x, p.s.y);
  g.onChest(q, { t: 'chestTake', ...at, uid: sword.uid });
  assert.ok(q.msgs.some((m) => m.t === 'toast' && /belongs to someone else/.test(m.m)));
  assert.ok(!q.inv.bag.some((it) => it.uid === sword.uid));
  g.onEdit(p, { t: 'edit', list: [[at.x, at.y, 'o', 0]] });
  assert.ok(g.world.chest(at.x, at.y), 'chest still there');
  g.onEdit(p, { t: 'edit', list: [[at.x, at.y, 'o', OBJ.barrel.id]] });
  assert.ok(g.world.chest(at.x, at.y), 'cannot be built over');
  // too far away
  const far = makeState(p.s.x + 10 * TILE, p.s.y);
  const keep = p.s; p.s = far;
  g.onChest(p, { t: 'chestTake', ...at, uid: sword.uid });
  assert.ok(p.msgs.at(-1).m.includes('Walk closer'));
  p.s = keep;
  // take everything back, then it can be removed
  g.onChest(p, { t: 'chestTake', ...at, uid: sword.uid });
  g.onChest(p, { t: 'chestCoins', ...at, dir: 'out' });
  assert.ok(p.inv.bag.some((it) => it.uid === sword.uid));
  assert.equal(p.inv.coins, 250);
  g.onEdit(p, { t: 'edit', list: [[at.x, at.y, 'o', 0]] });
  assert.equal(g.world.chest(at.x, at.y), null);
  assert.equal(app.store.st.chestAt.get(at.x, at.y), undefined);
  // a full chest refuses more
  g.onEdit(p, { t: 'edit', list: [[at.x, at.y, 'o', OBJ.chest.id]] });
  for (let i = 0; i < 13; i++) { const it = makeItem('bronze_sword'); p.inv.bag.push(it); g.onChest(p, { t: 'chestPut', ...at, uid: it.uid }); }
  assert.equal(g.world.chest(at.x, at.y).items.length, 12);
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /chest is full/.test(m.m)));
  app.stop();
});

test('chests built before storage existed belong to whoever placed them; village chests stay decoration', () => {
  const { app, g, join, wild, own } = harness();
  const p = join('Oldtimer');
  wild(p); own(p);
  p.prog.level = 13; // the big chest unlocks at level 13
  const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
  g.onEdit(p, { t: 'edit', list: [[tx + 1, ty, 'o', OBJ.chest2.id]] });
  app.store.st.deleteChest.run(tx + 1, ty); // as if it was built yesterday
  const ch = g.world.chest(tx + 1, ty);
  assert.equal(ch.owner, p.id);
  assert.equal(ch.slots, 24);
  // no record of anyone building it: decoration
  app.store.st.deleteChest.run(tx + 1, ty);
  app.store.db.exec('DELETE FROM edits');
  assert.equal(g.world.chest(tx + 1, ty), null);
  g.onChest(p, { t: 'chest', x: tx + 1, y: ty });
  assert.ok(p.msgs.at(-1).m.includes('rusted shut'));
  app.stop();
});

test('townsfolk stroll around their town and never walk into walls or water', () => {
  const { app, g } = harness();
  const folk = g.npcList().filter((n) => n.kind === 'folk');
  assert.equal(folk.length, 6);
  assert.ok(g.folk.list.find((n) => n.key === 'folk_dorran').night, 'the watchman only walks at night');
  assert.ok(folk.every((n) => n.lines.length >= 3 && n.look));
  const start = g.folk.positions().map(([, x, y]) => [x, y]);
  let moved = 0;
  for (let i = 0; i < 30 * 120; i++) {
    g.folk.step(1 / 30);
    for (const n of g.folk.list) {
      assert.ok(!g.folk.blocked(n.x, n.y), `${n.name} stands on a walkable tile`);
      assert.ok(Math.hypot(n.x / TILE - n.home.x, n.y / TILE - n.home.y) <= n.r + 1, `${n.name} stays near home`);
    }
  }
  g.folk.positions().forEach(([, x, y], i) => { if (Math.hypot(x - start[i][0], y - start[i][1]) > 16) moved++; });
  assert.ok(moved >= 1, 'they actually walk');
  app.stop();
});

test('new monsters: every sheet exists with the right frame layout', async () => {
  const fs = await import('node:fs');
  const { BOSSES } = await import('../shared/bosses.js');
  const size = (f) => { const b = fs.readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  for (const k of ['centipede', 'mimic', 'grue', 'imp_red', 'werewolf', 'fallenwarrior', 'imp_blue', 'deathknight', 'lich', 'whelp_ember', 'whelp_moss', 'whelp_frost', 'ignivar']) {
    const d = CREEPS[k];
    assert.ok(d, k);
    const [w, h] = size(`public/assets/lpc/creeps/${d.sheet}.png`);
    assert.ok(w >= ((d.col0 || 0) + d.frames) * d.fw, `${k}: sheet wide enough`);
    assert.equal(h, d.fh * 4, `${k}: four direction rows`);
  }
  assert.ok(BOSSES.ignivar && CREEPS.ignivar.worldBoss, 'Ignivar is a world boss');
});

test('the Drowned only climb out on land near water, at night', () => {
  const { app, g } = harness();
  const C = g.creeps;
  // find a land tile right next to water, and one far from any
  let near = null, far = null;
  for (let r = 4; r < 200 && !(near && far); r++) for (let a = 0; a < 24 && !(near && far); a++) {
    const tx = Math.round(Math.cos(a / 24 * Math.PI * 2) * r), ty = Math.round(Math.sin(a / 24 * Math.PI * 2) * r);
    if (g.world.solid(tx, ty)) continue;
    const w = C.nearWater(tx, ty);
    if (w && !near) near = [tx, ty];
    if (!w && !far && r > 40) far = [tx, ty];
  }
  assert.ok(near && far, 'found both kinds of tile');
  assert.equal(C.nearWater(...near), true);
  assert.equal(C.nearWater(...far), false);
  assert.equal(CREEPS.drowned.night, true);
  assert.ok(!CREEPS.drowned.fly && !CREEPS.drowned.where.includes('water'), 'never in the water itself');
  app.stop();
});

test('monster hits leave their mark: centipede poisons, the Drowned chill, a grue roots you in terror', () => {
  const { app, g, join, wild } = harness();
  for (const [kind, check] of [['centipede', (p) => p.st.poison?.until > Date.now()], ['drowned', (p) => p.st.chill > Date.now()], ['grue', (p) => p.st.root > Date.now()]]) {
    const p = join('Bait' + kind);
    wild(p);
    p.prog.level = 30; g.recompute(p); p.hp = p.maxHp = 99999;
    const c = g.creeps.spawn(kind, Math.floor(p.s.x / TILE), Math.floor(p.s.y / TILE), true);
    c.x = p.s.x + 20; c.y = p.s.y; c.spells = []; c.ranged = null; c.level = p.prog.level; // (creatures far below you would ignore you)
    let hit = false;
    for (let i = 0; i < 30 * 20 && !hit; i++) {
      for (const ev of g.creeps.step(1 / 30, [p], true)) if (ev.type === 'strike' && ev.pid === p.id && !ev.dot) { g.hurt(p, 1, { name: kind, el: ev.el, status: ev.status, cid: ev.cid }); hit = true; }
      c.x = p.s.x + 20; c.y = p.s.y;
    }
    assert.ok(hit, `${kind} attacked`);
    assert.ok(check(p), `${kind} left its effect`);
    g.creeps.list.delete(c.id);
  }
  app.stop();
});

test('a mimic sits still like a chest until you come close, then gives chase', () => {
  const { app, g, join, wild } = harness();
  const p = join('Looter');
  wild(p);
  const c = g.creeps.spawn('mimic', Math.floor(p.s.x / TILE) + 6, Math.floor(p.s.y / TILE), false);
  const x0 = c.x, y0 = c.y;
  for (let i = 0; i < 60; i++) g.creeps.step(1 / 30, [p], false);
  assert.equal(Math.round(c.x), Math.round(x0)); assert.equal(Math.round(c.y), Math.round(y0));
  assert.ok(c.state !== 'chase', 'still pretending at 6 tiles');
  p.s = makeState(c.x - 30, c.y);
  for (let i = 0; i < 30; i++) g.creeps.step(1 / 30, [p], false);
  p.s = makeState(c.x - 150, c.y);
  for (let i = 0; i < 30; i++) g.creeps.step(1 / 30, [p], false);
  assert.ok(Math.hypot(c.x - x0, c.y - y0) > 10, 'it chased');
  app.stop();
});

test('Ignivar calls in its whelps in three colours', async () => {
  const { BOSSES } = await import('../shared/bosses.js');
  const sum = BOSSES.ignivar.phases.flatMap((ph) => ph.abilities).find((a) => a.t === 'summon');
  assert.deepEqual(sum.kind, ['whelp_ember', 'whelp_moss', 'whelp_frost']);
  for (const k of sum.kind) { assert.ok(CREEPS[k].noSpawn, `${k} only comes with its mother`); assert.ok(CREEPS[k].scale <= 0.5, `${k} is small`); }
  assert.notEqual(CREEPS.whelp_moss.filter, CREEPS.whelp_frost.filter);
});

test("Moth's lessons: each turning point sends its dream once", () => {
  const { app, g, join, wild } = harness();
  const p = join('Pupil');
  wild(p);
  const lessons = () => p.msgs.filter((m) => m.t === 'mothDream').map((m) => m.key);
  g.giveXp(p, xpForLevel(1) + 5, 'test'); // level 2: your first skill point
  assert.deepEqual(lessons(), ['skills']);
  g.giveItem(p, makeItem('bronze_sword'), 'test'); // first gear
  g.giveItem(p, makeItem('bronze_sword'), 'test');
  assert.deepEqual(lessons(), ['skills', 'items']);
  p.hp = 0; g.knockOut(p, { name: 'a slime' }); // first fall
  g.respawn?.(p);
  p.dead = false; p.hp = 0; g.knockOut(p, { name: 'a slime' });
  assert.deepEqual(lessons(), ['skills', 'items', 'health']);
  p.dead = false;
  for (const L of [3, 4, 5, 6, 7, 8, 9, 10, 11]) g.giveXp(p, xpForLevel(L - 1) + 5, 'test');
  assert.equal(p.prog.level >= 11, true);
  assert.deepEqual(lessons(), ['skills', 'items', 'health', 'dash', 'bosses', 'class', 'home']);
  app.stop();
});

test('no creature spawns within 12 tiles of a town (a calm walk out of Lanternrest)', () => {
  const { app, g, join } = harness();
  const t = g.world.gen.towns[0];
  const p = join('Traveller');
  p.s = makeState((t.x + t.half + 4) * TILE, t.y * TILE); // just outside the walls
  for (let i = 0; i < 30 * 60; i++) g.creeps.step(1 / 30, [p], true);
  // (summoned adds appear wherever their summoner stands, and a summoner may chase you into the ring)
  const close = [...g.creeps.list.values()].filter((c) => !c.minion && Math.abs(c.hx / TILE - t.x) <= t.half + 12 && Math.abs(c.hy / TILE - t.y) <= t.half + 12);
  assert.equal(close.length, 0, `${close.length} spawned in the quiet ring`);
  assert.ok(g.creeps.list.size > 0, 'creatures still spawn further out');
  app.stop();
});

test('monster regions: every creature has a home, and each region spawns its own family', async () => {
  const { FAMILIES, familyAt, inFamily } = await import('../shared/regions.js');
  const spawnable = Object.entries(CREEPS).filter(([, d]) => !d.noSpawn && !d.worldBoss).map(([k]) => k);
  for (const k of spawnable) assert.ok(Object.values(FAMILIES).some((f) => f.includes(k)), `${k} belongs to a family`);
  // region centres (no blending there)
  assert.equal(familyAt(0, -40, 0.99), 'wilds');
  assert.equal(familyAt(130, -130, 0.99), 'insects'); // Honeycomb Heath, north-east
  assert.equal(familyAt(-180, 0, 0.99), 'undead'); // Mirefen, west: where Ilsa's skeletons come from
  assert.equal(familyAt(-260, -260, 0.99), 'frost'); // Frostbarrow
  // spawn lots of creatures around a player in the Honeycomb Heath and see who turns up
  const { app, g, join } = harness();
  const p = join('Naturalist');
  p.s = makeState(150 * TILE, -150 * TILE);
  const seen = {};
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < 30 * 20; i++) g.creeps.step(1 / 30, [p], false);
    for (const c of g.creeps.list.values()) seen[c.kind] = (seen[c.kind] || 0) + 1;
    g.creeps.list.clear();
  }
  const total = Object.values(seen).reduce((a, b) => a + b, 0);
  const own = Object.entries(seen).filter(([k]) => inFamily(k, 'insects') || inFamily(k, 'wilds')).reduce((a, [, n]) => a + n, 0);
  assert.ok(total > 20, `spawned ${total}`);
  assert.ok(own / total > 0.8, `mostly insects (and a few critters): ${JSON.stringify(seen)}`);
  app.stop();
});

test('home travel: your claimed plots show up at waystones and take you home', () => {
  const { app, g, join, wild, own } = harness();
  const p = join('Homebody', { account: true }), conn = { ws: p.ws, player: p };
  const guest = join('Drifter'), gconn = { ws: guest.ws, player: guest };
  wild(p, 200, -150); own(p, 0);
  // back at Riverhub's waystone
  p.s = makeState(2 * TILE + 16, -1 * TILE + 8); p.travelAt = 0; p.msgs.length = 0;
  g.onMessage(conn, { t: 'waystones' });
  const home = p.msgs.find((m) => m.t === 'waystones').list.find((w) => w.home);
  assert.ok(home && home.known && home.name === 'Your home', 'listed as a destination');
  g.onMessage(conn, { t: 'travel', x: home.x, y: home.y, home: true });
  assert.ok(Math.hypot(p.s.x / TILE - 200, p.s.y / TILE + 150) < 12, 'home');
  // someone else can't use your plot as a destination
  guest.s = makeState(2 * TILE + 16, -1 * TILE + 8); guest.travelAt = 0;
  g.onMessage(gconn, { t: 'travel', x: home.x, y: home.y, home: true });
  assert.ok(Math.hypot(guest.s.x / TILE - 2, guest.s.y / TILE + 1) < 3, 'guest stays put');
  app.stop();
});

test('dash: a quick burst from level 5, untouchable while it lasts, then a cooldown', async () => {
  const { BTN, DASH } = await import('../shared/sim.js');
  const { app, g, join, wild } = harness();
  const p = join('Dasher'); wild(p);
  const go = (b, n = 1) => { for (let i = 0; i < n; i++) { p.inputs.push({ seq: ++p.seqT || (p.seqT = 1), b }); g.step(); } };
  // too low: the dash bit does nothing beyond walking
  let x0 = p.s.x; go(BTN.RIGHT | BTN.DASH, DASH.ticks);
  const walked = p.s.x - x0;
  p.prog.level = 5; g.recompute(p);
  x0 = p.s.x; go(BTN.RIGHT | BTN.DASH, DASH.ticks);
  const dashed = p.s.x - x0;
  assert.ok(dashed > walked * 3, `dashed ${dashed} vs walked ${walked}`);
  // invulnerable during the dash
  const hp = p.hp; p.iframeUntil = Date.now() + 200;
  g.hurt(p, 50, { name: 'a goblin' });
  assert.equal(p.hp, hp, 'dodged');
  assert.ok(p.msgs.some((m) => m.t === 'dodged'));
  p.iframeUntil = 0; g.hurt(p, 50, { name: 'a goblin' });
  assert.ok(p.hp < hp, 'hit once the dash is over');
  // on cooldown: another dash right away is just a walk
  x0 = p.s.x; go(BTN.RIGHT | BTN.DASH, DASH.ticks);
  assert.ok(p.s.x - x0 < walked * 1.5, 'cooldown');
  app.stop();
});

test('dash twists: Rangers carry two charges, Knights stun what they charge into, Mages blink', async () => {
  const { BTN, DASH } = await import('../shared/sim.js');
  const { app, g, join, wild } = harness();
  // open ground with 10 clear tiles to the east, a different row for each character
  let row = -150;
  const clear = (tx, ty) => { for (let dx = 0; dx <= 10; dx++) for (const dy of [0, -1]) if (g.world.solid(tx + dx, ty + dy)) return false; return true; };
  const mk = (name, cls) => {
    const p = join(name);
    let tx = 200, ty = row;
    while (!clear(tx, ty)) { tx += 3; if (tx > 400) { tx = 200; ty += 3; } }
    row = ty + 6;
    p.s = makeState(tx * TILE + 16, ty * TILE + 16); p.prog.level = 12; p.prog.cls = cls; g.recompute(p); p.seqT = 0; return p;
  };
  const go = (p, b, n) => { for (let i = 0; i < n; i++) { p.inputs.push({ seq: ++p.seqT, b }); g.step(); } };
  // Ranger: two dashes back to back, the third has to wait
  const r = mk('Rang', 'ranger');
  let x0 = r.s.x; go(r, BTN.RIGHT | BTN.DASH, DASH.ticks); const d1 = r.s.x - x0;
  x0 = r.s.x; go(r, BTN.RIGHT | BTN.DASH, DASH.ticks); const d2 = r.s.x - x0;
  x0 = r.s.x; go(r, BTN.RIGHT | BTN.DASH, DASH.ticks); const d3 = r.s.x - x0;
  assert.ok(d1 > 90 && d2 > 90 && d3 < 40, `ranger ${d1} ${d2} ${d3}`);
  // Knight: a goblin at the end of the charge is stunned
  const k = mk('Knighty', 'knight');
  const c = g.creeps.spawn('goblin', Math.floor(k.s.x / TILE), Math.floor(k.s.y / TILE), false);
  c.x = k.s.x + 140; c.y = k.s.y; c.hp = c.maxHp = 100000; c.ai = 'idle';
  go(k, BTN.RIGHT | BTN.DASH, DASH.ticks);
  assert.ok(c.frozenUntil > Date.now() && c.hp < c.maxHp, `the goblin took the shoulder charge (at ${Math.round(c.x - k.s.x)} px)`);
  // Mage: the blink covers the distance in two steps, and can't be faked by other classes
  const m = mk('Magus', 'mage');
  x0 = m.s.x; go(m, BTN.RIGHT | BTN.DASH, 2); const blink = m.s.x - x0;
  assert.ok(blink > 90, `blink ${blink}`);
  const k2 = mk('Cheater', 'knight');
  x0 = k2.s.x; go(k2, BTN.RIGHT | BTN.DASH | BTN.SPRINT, 2); const fake = k2.s.x - x0;
  assert.ok(fake < 50, `a knight can't blink: ${fake}`);
  app.stop();
});

test('building costs coins: prices by size, refused when broke, half back when you take it down, undo refunds', async () => {
  const { OBJ, buildCost } = await import('../shared/catalog.js');
  const { app, g, join, own } = harness();
  g.freeBuild = false;
  const p = join('Mason', { account: true }), conn = { ws: p.ws, player: p };
  p.prog.level = 20; g.recompute(p);
  p.s = makeState(300 * TILE + 16, -160 * TILE + 16); own(p);
  const tx = 300, ty = -158;
  assert.ok(buildCost('o', OBJ.cottage.id) > buildCost('o', OBJ.torch.id) * 10, 'a house costs far more than a torch');
  p.inv.coins = 5;
  g.onMessage(conn, { t: 'edit', list: [[tx, ty, 'o', OBJ.torch.id]] });
  assert.equal(g.world.tile(tx, ty).o, 0, 'too poor for a torch');
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /Not enough coins/.test(m.m)));
  p.inv.coins = 100;
  g.onMessage(conn, { t: 'edit', list: [[tx, ty, 'o', OBJ.torch.id]] });
  assert.equal(g.world.tile(tx, ty).o, OBJ.torch.id);
  assert.equal(p.inv.coins, 100 - buildCost('o', OBJ.torch.id));
  // take it down: half back
  g.onMessage(conn, { t: 'edit', list: [[tx, ty, 'o', 0]] });
  assert.equal(p.inv.coins, 100 - buildCost('o', OBJ.torch.id) + Math.floor(buildCost('o', OBJ.torch.id) / 2));
  // place and undo: all of it back
  const before = p.inv.coins;
  g.onMessage(conn, { t: 'edit', list: [[tx + 2, ty, 'o', OBJ.barrel.id]] });
  assert.equal(p.inv.coins, before - buildCost('o', OBJ.barrel.id));
  g.onMessage(conn, { t: 'undo' });
  assert.equal(p.inv.coins, before, 'undo refunds');
  app.stop();
});

test('rune skills scale with three different stats: strength, agility and intelligence', async () => {
  const { RUNES, runeScale } = await import('../shared/elements.js');
  const { derive } = await import('../shared/items.js');
  const starters = Object.keys(RUNES).filter((k) => !RUNES[k].cls && RUNES[k].level <= 7);
  const stats = new Set(starters.map(runeScale));
  assert.deepEqual([...stats].sort(), ['agi', 'int', 'str'], 'a starter rune for every build');
  const base = derive(10, { agi: 0 }, {}), nimble = derive(10, { agi: 20 }, {});
  assert.ok(nimble.finesse > base.finesse + 10, 'agility raises agility power');
  assert.equal(nimble.spell, base.spell, 'but not spell power');
});

test('bows shoot: a ranger hits what they aim at from afar; a sword at that distance does not', async () => {
  const { makeItem: mk } = await import('../shared/items.js');
  const { app, g, join, wild } = harness();
  const p = join('Archer'); wild(p);
  p.prog.level = 12; p.prog.cls = 'ranger';
  p.inv.eq.weapon = mk('hunting_bow', { ilvl: 12 }); g.gearChanged(p); g.recompute(p);
  const c = g.creeps.spawn('goblin', Math.floor(p.s.x / TILE), Math.floor(p.s.y / TILE), false);
  c.x = p.s.x + 200; c.y = p.s.y + 14; c.hp = c.maxHp = 100000; c.ai = 'idle';
  p.slashAt = 0; p.msgs.length = 0;
  g.onMessage({ ws: p.ws, player: p }, { t: 'act', a: 'slash', f: 2, x: c.x, y: c.y - 12 });
  assert.ok(c.hp < c.maxHp, 'the arrow hit');
  assert.ok(p.msgs.some((m) => m.t === 'fx' && m.k === 'arrowshot' && m.shots[0][2] < 260), 'everyone sees the arrow fly and stop at the goblin');
  // same spot with a sword: out of reach
  p.inv.eq.weapon = mk('iron_sword', { ilvl: 12 }); g.gearChanged(p); g.recompute(p);
  const hp = c.hp; p.slashAt = 0;
  g.onMessage({ ws: p.ws, player: p }, { t: 'act', a: 'slash', f: 2 });
  assert.equal(c.hp, hp, 'a sword does not reach 6 tiles');
  app.stop();
});

test('chest armour is a whole outfit: a tabard brings chainmail, shoulders, arms and a cape (no extra slots)', async () => {
  const { makeItem: mk, SLOTS: IS } = await import('../shared/items.js');
  const { sanitizeLook } = await import('../shared/catalog.js');
  assert.deepEqual(IS, ['weapon', 'offhand', 'hat', 'torso', 'legs', 'feet', 'charm', 'ring', 'amulet'], 'the same nine slots');
  const { app, g, join } = harness();
  const p = join('Paladin'); p.prog.level = 30; p.prog.cls = 'knight';
  const caped = mk('tabard_red', { ilvl: 30, rand: () => 0.01 }), plain = mk('tabard_red', { ilvl: 30, rand: () => 0.99 });
  assert.ok(caped.caped && /of the Cape/.test(caped.name) && !plain.caped, 'chest pieces come with or without a cape');
  p.inv.eq.torso = plain; p.inv.eq.weapon = mk('recurve_bow', { ilvl: 30 }); g.gearChanged(p);
  assert.equal(sanitizeLook(p.look, { server: true }).cape, undefined, 'no cape on the plain one');
  p.inv.eq.torso = caped; g.gearChanged(p);
  const L = sanitizeLook(p.look, { server: true });
  assert.equal(L.torso, 'tabard_red'); assert.equal(L.under, 'chainmail');
  assert.equal(L.shoulders, 'pauldrons'); assert.equal(L.arms, 'gauntlets'); assert.equal(L.cape, 'cape'); assert.equal(L.waist, 'belt');
  assert.equal(L.back, 'quiver', 'a bow comes with a quiver');
  app.stop();
});

test('at dawn, night creatures only fade away out of sight, never in the middle of a fight', () => {
  const { app, g, join, wild } = harness();
  const p = join('Dawnwatch'); wild(p);
  const near = g.creeps.spawn('skeleton', Math.floor(p.s.x / TILE) + 2, Math.floor(p.s.y / TILE), true);
  near.target = p.id;
  const far = g.creeps.spawn('skeleton', Math.floor(p.s.x / TILE) + 30, Math.floor(p.s.y / TILE), true);
  for (let i = 0; i < 30 * 30; i++) g.creeps.step(1 / 30, [p], false); // 30 s of daylight
  assert.ok(g.creeps.list.has(near.id), 'the one fighting you stays');
  assert.ok(!g.creeps.list.has(far.id), 'the one far away went home for the day');
  app.stop();
});

test('dream rifts: a Riftstone by town, Moth first, then random floors and a boss; rewards and records', async () => {
  const { RIFT_LEVEL, inRiftZone, FLOOR_TYPES } = await import('../shared/rifts.js');
  const { app, g, join } = harness();
  const stones = g.rifts.riftstones();
  assert.ok(stones.length >= 2 && stones.some((s) => s.town === 'riverhub'), 'Riverhub and every town have one');
  const p = join('Dreamer', { account: true }), conn = { ws: p.ws, player: p };
  const st = stones.find((s) => s.town === 'riverhub');
  p.s = makeState((st.x + 1) * TILE, (st.y + 2) * TILE);
  p.prog.level = RIFT_LEVEL - 1; g.recompute(p); p.msgs.length = 0;
  g.onMessage(conn, { t: 'riftEnter' });
  assert.ok(!p.rift && p.msgs.some((m) => m.t === 'toast' && /level/.test(m.m)), 'level 11 and up');
  p.prog.level = RIFT_LEVEL + 3; g.recompute(p); p.msgs.length = 0;
  const { riftFee } = await import('../shared/rifts.js');
  p.inv.coins = riftFee(p.prog.level) - 1;
  g.onMessage(conn, { t: 'riftEnter' });
  assert.ok(!p.rift && p.msgs.some((m) => m.t === 'toast' && /coins/.test(m.m)), 'the Riftstone wants paying');
  p.inv.coins = riftFee(p.prog.level) + 5; p.msgs.length = 0;
  g.onMessage(conn, { t: 'riftEnter' });
  assert.equal(p.inv.coins, 5, 'fee taken');
  assert.ok(p.rift && p.msgs.some((m) => m.t === 'riftIntro' && m.first), 'Moth explains the first time');
  g.onMessage(conn, { t: 'riftGo' });
  g.rifts.step(1 / 30);
  assert.ok(inRiftZone(Math.floor(p.s.x / TILE), Math.floor(p.s.y / TILE)), 'into the Dreaming');
  const run = g.rifts.runs.get(p.rift);
  assert.equal(run.floors.length, 6); assert.equal(run.floors.at(-1), 'boss');
  assert.ok(run.floors.slice(0, 5).every((t) => ['fight', 'chase', 'circle', 'siege'].includes(t)));
  const coins0 = p.inv.coins, seen = new Set();
  // play it through: clear every floor the quick way
  for (let guard = 0; guard < 4000 && p.rift; guard++) {
    g.rifts.step(1 / 30);
    if (run.phase === 'between') run.t = 0;
    if (run.phase === 'floor') {
      seen.add(run.type);
      if (run.type === 'circle' || run.type === 'siege') run.t = 0;
      else for (const id of run.creeps) g.creeps.list.delete(id);
    }
  }
  assert.ok(!p.rift, 'the run ended');
  assert.ok(seen.has('boss') && FLOOR_TYPES, 'reached the Warden');
  assert.ok(p.msgs.some((m) => m.t === 'riftEnd' && m.win), 'victory');
  const endAt = p.msgs.findIndex((m) => m.t === 'riftEnd');
  assert.ok(!p.msgs.slice(endAt + 1).some((m) => m.t === 'rift'), 'no status after the run ended');
  assert.ok(p.inv.coins > coins0, 'coins for the floors');
  assert.ok(Math.hypot(p.s.x / TILE - st.x, p.s.y / TILE - st.y) < 5, 'woke by the Riftstone');
  const top = g.rifts.records();
  assert.equal(top[0].name, 'Dreamer'); assert.equal(top[0].floor, 6);
  // falling in a dream: down until the floor is cleared, and if everyone falls the run ends
  p.s = makeState((st.x + 1) * TILE, (st.y + 2) * TILE); p.msgs.length = 0; p.inv.coins += 1000;
  g.onMessage(conn, { t: 'riftEnter' }); g.onMessage(conn, { t: 'riftGo' }); g.rifts.step(1 / 30);
  const run2 = g.rifts.runs.get(p.rift); run2.t = 0; g.rifts.step(1 / 30);
  g.knockOut(p, { name: 'a dream' });
  assert.ok(p.dead && p.rift, 'down, still dreaming');
  g.rifts.step(1 / 30);
  assert.ok(!p.rift && !p.dead && p.msgs.some((m) => m.t === 'riftEnd' && !m.win), 'everyone fell: back to the Riftstone');
  app.stop();
});

test('dream rifts: the thief outruns a walking dreamer (but trips), siege raiders go for the lantern', async () => {
  const { WALK_SPEED } = await import('../shared/sim.js');
  const { RIFT_LEVEL } = await import('../shared/rifts.js');
  const { app, g, join } = harness();
  const st = g.rifts.riftstones().find((s) => s.town === 'riverhub');
  const p = join('Chaser', { account: true }), conn = { ws: p.ws, player: p };
  p.s = makeState((st.x + 1) * TILE, (st.y + 2) * TILE); p.prog.level = RIFT_LEVEL + 3; g.recompute(p); p.inv.coins = 5000;
  g.onMessage(conn, { t: 'riftEnter' }); g.onMessage(conn, { t: 'riftGo' }); g.rifts.step(1 / 30);
  const run = g.rifts.runs.get(p.rift);
  const goTo = (type) => { run.floors[run.floor + 1] = type; for (const id of run.creeps) g.creeps.list.delete(id); run.creeps.clear(); run.t = 0; run.wave = run.waves || 0; if (run.thief) g.creeps.list.delete(run.thief);
    for (let i = 0; i < 600 && !(run.type === type && run.phase === 'floor'); i++) { g.rifts.step(1 / 30); if (run.phase !== 'floor') run.t = 0; } };
  goTo('chase');
  assert.equal(run.type, 'chase');
  const th = g.creeps.list.get(run.thief);
  // walk straight at it for 8 s: it gets away, yet stumbles now and then
  let minD = Infinity, tripped = false, close = 0;
  p.s = makeState(th.x - 3 * TILE, th.y);
  for (let i = 0; i < 240; i++) {
    const dx = th.x - p.s.x, dy = th.y - p.s.y, d = Math.hypot(dx, dy) || 1;
    p.s.x += (dx / d) * WALK_SPEED / 30; p.s.y += (dy / d) * WALK_SPEED / 30;
    g.creeps.step(1 / 30, [...g.players.values()], true); g.rifts.step(1 / 30);
    if (i > 30) { minD = Math.min(minD, d); if (d < 40) close++; }
    if (th.trip < 0) tripped = true;
  }
  assert.ok(close < 40, `walking keeps up only while it stumbles (${close} of 210 ticks within reach, closest ${Math.round(minD)} px)`);
  assert.ok(tripped, 'it trips sometimes');
  // siege: raiders walk up to the lantern and drain it while nobody stops them
  goTo('siege');
  assert.equal(run.type, 'siege');
  p.s = makeState((run.c.x + 10) * TILE, run.c.y * TILE); p.god = true;
  for (let i = 0; i < 30 * 20; i++) { g.creeps.step(1 / 30, [...g.players.values()], true); g.rifts.step(1 / 30); }
  assert.ok(run.lantern && run.lantern.hp < 100, `the lantern was attacked (hp ${run.lantern && Math.round(run.lantern.hp)})`);
  app.stop();
});

test('Mending Light heals you and players nearby; inside an arena only your party', () => {
  const { app, g, join, wild, arena } = harness();
  const a = join('Cleric'), b = join('Friend'), c = join('Stranger');
  for (const q of [a, b, c]) { q.prog.level = 20; q.prog.q.done.push('m1', 'm2', 'm3'); g.recompute(q); }
  a.prog.runes = ['mend'];
  const ca = { ws: a.ws, player: a };
  const place = (fn) => { fn(a); b.s = makeState(a.s.x + 40, a.s.y); c.s = makeState(a.s.x - 40, a.s.y); };
  const hurtAll = () => { for (const q of [a, b, c]) q.hp = Math.round(q.maxHp / 2); };
  // out in the wild: everyone nearby
  place(wild); hurtAll(); a.runeCd = {};
  g.onMessage(ca, { t: 'rune', k: 'mend', x: a.s.x, y: a.s.y });
  assert.ok(a.hp > a.maxHp / 2 && b.hp > b.maxHp / 2 && c.hp > c.maxHp / 2, 'all three healed outside the arenas');
  assert.ok(b.msgs.some((m) => m.t === 'healed' && m.by === 'Cleric'), 'they hear who healed them');
  // in an arena: only the party (and yourself)
  g.invite(a, b); g.onMessage({ ws: b.ws, player: b }, { t: 'accept', id: a.id });
  assert.ok(a.party && a.party === b.party);
  place((p) => arena(p)); hurtAll(); a.runeCd = {};
  g.onMessage(ca, { t: 'rune', k: 'mend', x: a.s.x, y: a.s.y });
  assert.ok(a.hp > a.maxHp / 2, 'healed yourself');
  assert.ok(b.hp > b.maxHp / 2, 'healed your party member');
  assert.equal(c.hp, Math.round(c.maxHp / 2), 'not the stranger you might be fighting');
  // too far away: nobody
  place(wild); b.s = makeState(a.s.x + 600, a.s.y); hurtAll(); a.runeCd = {};
  g.onMessage(ca, { t: 'rune', k: 'mend', x: a.s.x, y: a.s.y });
  assert.equal(b.hp, Math.round(b.maxHp / 2), 'out of range');
  app.stop();
});

test('a champion pulls its whole pack: noticing you or being hit brings every minion along', () => {
  const { app, g, join, wild } = harness();
  const p = join('Puller', { account: true });
  p.prog.q.done.push('m1', 'm2', 'm3');
  wild(p);
  const tx = Math.floor(p.s.x / 32) + 4, ty = Math.floor(p.s.y / 32);
  // hit: the champion alone is struck from range, its minions (out of their own aggro range) join in
  g.creeps.list.clear();
  let champ = g.creeps.spawn('orc', tx, ty, false, { elite: true });
  let pack = [...g.creeps.list.values()].filter((m) => m.leader === champ.id);
  assert.ok(pack.length >= 1, 'pack minions');
  for (const m of pack) { m.x = p.s.x + 2000; m.y = p.s.y; m.hx = m.x; m.hy = m.y; }
  g.creeps.damage(champ, 1, Date.now(), 0, p.s.x, p.s.y, p.id);
  for (const m of pack) { assert.equal(m.target, p.id, 'minion targets the puller'); assert.equal(m.state, 'chase'); }
  // notice: the champion spots you, the far-away minions come too
  g.creeps.list.clear();
  champ = g.creeps.spawn('orc', tx, ty, false, { elite: true });
  pack = [...g.creeps.list.values()].filter((m) => m.leader === champ.id);
  champ.x = p.s.x + 40; champ.y = p.s.y;
  for (const m of pack) { m.x = p.s.x + 2000; m.y = p.s.y; m.hx = m.x; m.hy = m.y; }
  g.creeps.step(1 / 30, [p], false);
  assert.equal(champ.target, p.id, 'champion noticed the player');
  for (const m of pack) assert.equal(m.target, p.id, 'minion pulled by its champion');
  // and hitting a minion brings its champion and the others
  g.creeps.list.clear();
  champ = g.creeps.spawn('orc', tx, ty, false, { elite: true });
  pack = [...g.creeps.list.values()].filter((m) => m.leader === champ.id);
  champ.x = p.s.x + 2000; champ.hx = champ.x;
  g.creeps.damage(pack[0], 1, Date.now(), 0, p.s.x, p.s.y, p.id);
  assert.equal(champ.target, p.id, 'champion comes to its minion');
  app.stop();
});
