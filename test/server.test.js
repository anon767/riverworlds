import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServer } from '../server/index.js';
import { stepPlayer, BTN } from '../shared/sim.js';
import { CHUNK, TILE, terrainWalkable } from '../shared/catalog.js';
import { computeMasks } from '../shared/stamps.js';

let app, port;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test.before(async () => {
  app = createServer({ dbFile: ':memory:', admins: ['Boss'] });
  app.start();
  await new Promise((r) => app.server.listen(0, r));
  port = app.server.address().port;
});
test.after(() => app.stop());

const post = (route, body) => fetch(`http://localhost:${port}/api/${route}`, { method: 'POST', body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));

async function connect(token, opts = {}) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  ws.msgs = [];
  ws.on('message', (d) => {
    const m = JSON.parse(d.toString());
    if (opts.delay) setTimeout(() => (opts.onMsg ? opts.onMsg(m) : ws.msgs.push(m)), opts.delay);
    else ws.msgs.push(m);
  });
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'hello', token }));
  return ws;
}
const waitFor = async (ws, pred, ms = 3000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const m = ws.msgs.find(pred); if (m) return m; await sleep(10); }
  throw new Error('timeout');
};

test('auth API and session hello', async () => {
  const r = await post('register', { name: 'Walker', pass: 'secret12', avatar: 4 });
  assert.equal(r.status, 200);
  const bad = await post('login', { name: 'Walker', pass: 'nope' });
  assert.equal(bad.status, 400);
  const ws = await connect(r.token);
  const w = await waitFor(ws, (m) => m.t === 'welcome');
  assert.equal(w.name, 'Walker');
  assert.equal(w.look.bt, 'male');
  await waitFor(ws, (m) => m.t === 'chunk');
  const chunks = ws.msgs.filter((m) => m.t === 'chunk');
  await sleep(200);
  assert.equal(ws.msgs.filter((m) => m.t === 'chunk').length, 25, '5×5 chunks streamed');
  assert.ok(chunks.length > 0);
  // bad token
  const ws2 = await connect('not-a-real-token-at-all-xxxxxxxx');
  const e = await waitFor(ws2, (m) => m.t === 'error');
  assert.equal(e.auth, true);
  ws.close();
});

test('logging in elsewhere replaces the old connection', async () => {
  const r = await post('register', { name: 'Twice', pass: 'secret12' });
  const a = await connect(r.token);
  await waitFor(a, (m) => m.t === 'welcome');
  const b = await connect(r.token);
  await waitFor(b, (m) => m.t === 'welcome');
  await waitFor(a, (m) => m.t === 'error');
  assert.equal([...app.game.players.values()].filter((p) => p.name === 'Twice').length, 1);
  b.close();
});

test('admins come from ADMINS, but never for guests', async () => {
  const g = await post('guest', { name: 'Boss' });
  const gw = await connect(g.token);
  const w1 = await waitFor(gw, (m) => m.t === 'welcome');
  assert.equal(w1.admin, false);
  gw.close();
  await sleep(50);
  // the guest holds the name, so an account can't be registered with it
  assert.equal((await post('register', { name: 'Boss', pass: 'secret12' })).status, 400);
  const r = await post('register', { name: 'Chief', pass: 'secret12' });
  const s = await connect(r.token);
  assert.equal((await waitFor(s, (m) => m.t === 'welcome')).admin, false);
  s.close();
});

test('edits broadcast to everyone nearby; rejected edits are corrected for the sender', async () => {
  const a = await post('guest', { name: 'Painter' });
  const b = await post('guest', { name: 'Watcher' });
  const wa = await connect(a.token), wb = await connect(b.token);
  await waitFor(wa, (m) => m.t === 'welcome');
  await waitFor(wb, (m) => m.t === 'welcome');
  for (const q of app.game.players.values()) { q.prog.level = 11; q.prog.q.done.push('m1', 'm2', 'm3'); q.inv.coins = 1000; }
  // Riverhub is protected for guests
  wa.send(JSON.stringify({ t: 'edit', list: [[1, 1, 'o', 1]] }));
  const fix = await waitFor(wa, (m) => m.t === 'tiles');
  assert.deepEqual(fix.list[0].slice(0, 2), [1, 1]);
  await waitFor(wa, (m) => m.t === 'toast' && /protected/.test(m.m));
  // too far away
  wa.send(JSON.stringify({ t: 'edit', list: [[300, 300, 'o', 1]] }));
  await waitFor(wa, (m) => m.t === 'toast' && /far/.test(m.m));
  // admin-free broadcast check: teleport the painter into the wilderness via server state
  let tx = 0, ty = -150;
  for (let x = 200; x < 900; x++) { const t = app.world.tile(x, ty); if (t.g === 0 && !t.o) { tx = x; break; } }
  assert.ok(tx, 'found grass');
  const pp = [...app.game.players.values()].find((p) => p.name === 'Painter');
  const pw = [...app.game.players.values()].find((p) => p.name === 'Watcher');
  pp.s.x = pw.s.x = tx * TILE + TILE / 2; pp.s.y = pw.s.y = ty * TILE + TILE / 2;
  // building happens on your own plot: give the painter this one
  const cx = Math.floor(tx / 16), cy = Math.floor(ty / 16);
  app.store.st.insertClaim.run(cx, cy, pp.id, Date.now());
  app.world.claims.set(`${cx},${cy}`, { owner: pp.id, ownerName: 'Painter' });
  app.game.updateSubscriptions(pp, true);
  app.game.updateSubscriptions(pw, true);
  await sleep(100);
  wb.msgs.length = 0;
  wa.send(JSON.stringify({ t: 'edit', list: [[tx, ty, 'g', 3]] })); // grass -> sand
  const seen = await waitFor(wb, (m) => m.t === 'tiles');
  assert.deepEqual(seen.list[0].slice(0, 3), [tx, ty, 3]);
  wa.close(); wb.close();
});

test('chat, commands and hostile traffic', async () => {
  const r = await post('guest', { name: 'Chatter' });
  const ws = await connect(r.token);
  await waitFor(ws, (m) => m.t === 'welcome');
  ws.send(JSON.stringify({ t: 'chat', m: 'hi\u0007 <b>there</b>' + 'x'.repeat(400) }));
  const c = await waitFor(ws, (m) => m.t === 'chat');
  assert.ok(c.m.startsWith('hi <b>there</b>'), 'stored as text (client renders with textContent)');
  assert.ok([...c.m].length <= 200);
  ws.send(JSON.stringify({ t: 'chat', m: '/rollback Somebody 5' }));
  await waitFor(ws, (m) => m.t === 'toast' && /Admins only/.test(m.m));
  for (const g of ['nope', '{', '[1]', '[1,2,3]', '{"t":"edit","list":"x"}', '{"t":"edit","list":[[1,2,"o"]]}', '{"t":"travel","x":"a"}', '{"t":"avatar","a":9999}', '{"__proto__":{}}', '[1.5,2]', '["a",1]']) ws.send(g);
  ws.send('x'.repeat(10000));
  await sleep(200);
  const again = await post('guest', { name: 'StillUp' });
  const w2 = await connect(again.token);
  await waitFor(w2, (m) => m.t === 'welcome');
  w2.close();
});

test('auth endpoints are rate limited per IP', async () => {
  let limited = false;
  for (let i = 0; i < 20; i++) {
    const r = await post('login', { name: 'x', pass: 'y' });
    if (r.status === 429) { limited = true; break; }
  }
  assert.ok(limited);
});

test('client prediction matches the server exactly under 60 ms latency', async () => {
  // fresh server so the auth rate limiter from the previous test doesn't interfere
  const app2 = createServer({ dbFile: ':memory:' });
  app2.start();
  await new Promise((r) => app2.server.listen(0, r));
  const p2 = app2.server.address().port;
  const g = await fetch(`http://localhost:${p2}/api/guest`, { method: 'POST', body: JSON.stringify({ name: 'Predictor' }) }).then((r) => r.json());
  const LAT = 60;
  const chunks = new Map();
  // same collision the browser uses: terrain + footprint masks of multi-tile objects
  const masks = new Map();
  const solid = (x, y) => {
    const k = `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`;
    const c = chunks.get(k);
    if (!c) return true;
    if (!masks.has(k)) masks.set(k, computeMasks(c.cx, c.cy, (a, b2) => chunks.get(`${a},${b2}`)?.o || null));
    const i = (y - c.cy * CHUNK) * CHUNK + (x - c.cx * CHUNK);
    return !terrainWalkable(c.g[i]) || masks.get(k).block[i] === 1;
  };
  let me = null, pending = [], seq = 0, ack = 0;
  const corrections = [];
  const ws = new WebSocket(`ws://localhost:${p2}/ws`);
  ws.on('message', (d) => setTimeout(() => {
    const m = JSON.parse(d.toString());
    if (m.t === 'chunk') { chunks.set(`${m.c.cx},${m.c.cy}`, m.c); masks.clear(); }
    if (m.t === 'welcome') { me = { x: m.x, y: m.y, face: 0, moving: false }; ws.send(JSON.stringify({ t: 'origin', answers: [0, 0, 0, 0] })); } // leave the Dreaming Room first
    if (Array.isArray(m) && me) {
      ack = m[2];
      const s = { x: m[3][0], y: m[3][1], face: m[3][2], moving: !!m[3][3] };
      pending = pending.filter((p) => p.seq > ack);
      for (const p of pending) stepPlayer(s, p.b, solid);
      corrections.push(Math.hypot(s.x - me.x, s.y - me.y));
      me = s;
    }
  }, LAT));
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'hello', token: g.token }));
  await sleep(500);
  const script = (i) => [BTN.RIGHT, BTN.DOWN | BTN.RIGHT, BTN.DOWN, BTN.LEFT | BTN.SPRINT, BTN.UP, BTN.UP | BTN.LEFT, 0][Math.floor(i / 20) % 7];
  const loop = setInterval(() => {
    seq++;
    const b = script(seq);
    const msg = `[${seq},${b}]`; // build now: seq changes before the delayed send fires
    setTimeout(() => ws.readyState === 1 && ws.send(msg), LAT);
    if (me) { stepPlayer(me, b, solid); pending.push({ seq, b }); }
  }, 1000 / 30);
  await sleep(5000);
  clearInterval(loop);
  ws.close();
  app2.stop();
  const sorted = corrections.slice(5).sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  console.log(`# corrections n=${sorted.length} p95=${p95.toFixed(3)}px max=${sorted[sorted.length - 1].toFixed(3)}px ack=${ack}/${seq}`);
  assert.ok(sorted.length > 80);
  assert.ok(p95 < 0.5, `p95 ${p95}`);
});
