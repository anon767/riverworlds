import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server/index.js';
import { makeState } from '../shared/sim.js';
import { TILE, OBJ, xpForLevel, maxHpFor } from '../shared/catalog.js';

// Drive the game directly (no sockets): fake players with a capturing ws.
function harness() {
  const app = createServer({ dbFile: ':memory:' });
  const g = app.game;
  const join = (name, opts = {}) => {
    const r = opts.account ? app.auth.register(name, 'secret12') : app.auth.guest(name);
    if (opts.ref) app.store.st.setRef.run(opts.ref, r.user.id);
    const user = app.store.st.userById.get(r.user.id);
    const msgs = [];
    const ws = { readyState: 1, send: (m) => msgs.push(JSON.parse(m)), close() {}, on() {} };
    g.join({ ws }, user, null);
    const p = g.players.get(user.id);
    p.msgs = msgs;
    return p;
  };
  // put players somewhere wild (outside Riverhub, nothing claimed)
  const wild = (p, tx = 200, ty = -150) => { p.s = makeState(tx * TILE + 16, ty * TILE + 16); };
  return { app, g, join, wild };
}

test('sword kills creeps, awards XP with combos, levels up and heals', () => {
  const { app, g, join, wild } = harness();
  const p = join('Fighter');
  wild(p);
  const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
  let lastLevel = 1;
  for (let i = 0; i < 6; i++) {
    const c = g.creeps.spawn('slime', tx + 1, ty, false);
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
  assert.equal(p.maxHp, maxHpFor(p.prog.level));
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
  const { app, g, join, wild } = harness();
  const p = join('Builder', { account: true });
  wild(p);
  const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
  g.onEdit(p, { t: 'edit', list: [[tx + 2, ty, 'o', OBJ.torii.id]] });
  assert.ok(p.msgs.some((m) => m.t === 'toast' && /unlocks at level 10/.test(m.m)));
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

test('parties share XP; PvP needs level 5, wild land, and different parties', () => {
  const { app, g, join, wild } = harness();
  const a = join('Alpha'), b = join('Beta');
  wild(a); wild(b);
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
  assert.ok(b.hp < b.maxHp, 'PvP hit at level 5+ in the wilds');
  app.stop();
});

test('invite-a-friend: starter boost + party, inviter rewarded at friend level 5', () => {
  const { app, g, join } = harness();
  const inviter = join('Inviter', { account: true });
  const friend = join('Newbie', { account: true, ref: inviter.id });
  assert.ok(friend.party && friend.party === inviter.party, 'auto-party with inviter');
  assert.ok(friend.msgs.some((m) => m.t === 'xp' && /starter/.test(m.reason)));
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
