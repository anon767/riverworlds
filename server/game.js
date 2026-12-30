import { TICK_RATE, BTN_MASK, makeState, stepPlayer } from '../shared/sim.js';
import { CHUNK, TILE, OBJ_BY_ID, sanitizeLook } from '../shared/catalog.js';
import { BUILD_RANGE, cleanText } from './world.js';
import { Creeps } from './creeps.js';

const VIEW_CHUNKS = 2; // chunk radius streamed around each player
const AOI = 46 * TILE; // players within this distance are in your snapshots
const MAX_QUEUED = 30;
const CATCHUP = 4;
const STARVE_PAUSE = 10;
export const DAY_MS = 24 * 60 * 1000; // one in-game day = 24 real minutes
export const MAX_PLAYERS = 64;

const ckey = (cx, cy) => `${cx},${cy}`;

function bucket(rate, burst) { return { t: burst, rate, burst, last: Date.now() }; }
function take(b, n = 1) {
  const now = Date.now();
  b.t = Math.min(b.burst, b.t + ((now - b.last) / 1000) * b.rate);
  b.last = now;
  if (b.t < n) return false;
  b.t -= n;
  return true;
}

export class Game {
  constructor({ world, auth, store, classic = false, admins = [] }) {
    this.world = world;
    this.auth = auth;
    this.s = store.st;
    this.classic = classic;
    this.admins = new Set(admins.map((a) => a.toLowerCase()));
    this.players = new Map(); // userId -> player
    this.tick = 0;
    this.rosterDirty = false;
    this.epoch = Date.now();
    this.creeps = new Creeps(world);
  }

  dayHour() {
    const phase = ((Date.now() - this.epoch) % DAY_MS) / DAY_MS;
    return (phase * 24 + 6) % 24;
  }

  isNight() { const h = this.dayHour(); return h >= 20.5 || h < 5; }

  lookFor(user, raw) {
    let saved = null;
    try { saved = user.look ? JSON.parse(user.look) : null; } catch {}
    return sanitizeLook(raw || saved, { classic: this.classic });
  }

  // ---- connection lifecycle ---------------------------------------------
  attach(ws) {
    const conn = { ws, player: null, strikes: 0, msgs: bucket(90, 180) };
    ws.on('message', (data, isBinary) => {
      if (!take(conn.msgs)) { ws.close(1008, 'rate limit'); return; }
      if (isBinary) return this.bad(conn);
      let msg;
      try { msg = JSON.parse(data.toString()); } catch { return this.bad(conn); }
      try { this.onMessage(conn, msg); } catch (e) { console.error('message handler error', e); this.bad(conn); }
    });
    ws.on('close', () => { if (conn.player) this.leave(conn.player); conn.player = null; });
    ws.on('error', () => {});
  }

  bad(conn) {
    if (++conn.strikes > 25) conn.ws.close(1008, 'protocol violation');
  }

  send(p, obj) {
    if (p.ws && p.ws.readyState === 1) p.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
  }

  join(conn, user, rawLook) {
    if (this.players.size >= MAX_PLAYERS && !this.players.has(user.id)) {
      conn.ws.send(JSON.stringify({ t: 'error', reason: 'Riverworlds is full right now. Try again soon!' }));
      conn.ws.close();
      return;
    }
    const old = this.players.get(user.id);
    if (old) {
      this.send(old, { t: 'error', reason: 'You logged in somewhere else.' });
      old.ws.close();
      this.leave(old, true);
    }
    if (!user.guest && this.admins.has(user.name.toLowerCase()) && !user.admin) { this.s.setAdmin.run(1, user.id); user.admin = 1; }
    const look = this.lookFor(user, rawLook);
    let pos;
    if (user.x != null && !this.world.solid(Math.floor(user.x / TILE), Math.floor(user.y / TILE))) pos = { x: user.x, y: user.y };
    else pos = this.world.findOpen(0, 1);
    const p = {
      id: user.id, user, ws: conn.ws, name: user.name, look, slashAt: 0,
      s: makeState(pos.x, pos.y), inputs: [], lastSeq: 0, starved: 0, lastB: 0,
      subs: new Set(), chunkKey: null, undone: new Set(),
      edits: bucket(25, 60), chat: bucket(0.8, 4), emotes: bucket(1, 3), travelAt: 0,
    };
    conn.player = p;
    this.players.set(user.id, p);
    this.send(p, {
      t: 'welcome', id: p.id, name: p.name, guest: !!user.guest, admin: !!user.admin, look,
      x: p.s.x, y: p.s.y, tick: this.tick, tickRate: TICK_RATE, classic: this.classic,
      day: { len: DAY_MS, phase: ((Date.now() - this.epoch) % DAY_MS) / DAY_MS },
      claims: this.world.claimsList(),
    });
    this.updateSubscriptions(p, true);
    this.rosterDirty = true;
    this.system(`${p.name} arrived${user.guest ? ' (guest)' : ''}.`);
    console.log(`[join] ${p.name}${user.guest ? ' (guest)' : ''} — ${this.players.size} online`);
  }

  leave(p, replaced = false) {
    if (this.players.get(p.id) !== p) return;
    this.players.delete(p.id);
    this.s.savePos.run(p.s.x, p.s.y, JSON.stringify(p.look), Date.now(), p.id);
    this.rosterDirty = true;
    if (!replaced) this.system(`${p.name} left.`);
    console.log(`[leave] ${p.name} — ${this.players.size} online`);
  }

  // ---- messages ----------------------------------------------------------
  onMessage(conn, msg) {
    const p = conn.player;
    if (Array.isArray(msg)) {
      if (!p || msg.length !== 2) return this.bad(conn);
      const [seq, b] = msg;
      if (!Number.isInteger(seq) || !Number.isInteger(b)) return this.bad(conn);
      if (seq <= p.lastSeq || (p.inputs.length && seq <= p.inputs[p.inputs.length - 1].seq)) return;
      p.inputs.push({ seq, b: b & BTN_MASK });
      if (p.inputs.length > MAX_QUEUED) p.inputs.splice(0, p.inputs.length - 4);
      return;
    }
    if (!msg || typeof msg !== 'object') return this.bad(conn);
    if (msg.t === 'hello') {
      if (p) return this.bad(conn);
      const user = this.auth.resolve(msg.token);
      if (!user) {
        conn.ws.send(JSON.stringify({ t: 'error', reason: 'Session expired — please log in again.', auth: true }));
        conn.ws.close();
        return;
      }
      this.join(conn, user, msg.look);
      return;
    }
    if (msg.t === 'ping') {
      if (Number.isFinite(msg.c)) conn.ws.send(JSON.stringify({ t: 'pong', c: msg.c }));
      return;
    }
    if (!p) return this.bad(conn);
    switch (msg.t) {
      case 'edit': return this.onEdit(p, msg);
      case 'undo': return this.onUndo(p);
      case 'chat': return this.onChat(p, msg.m);
      case 'emote':
        if (Number.isInteger(msg.e) && msg.e >= 0 && msg.e < 8 && take(p.emotes)) this.broadcastNear(p, { t: 'emote', id: p.id, e: msg.e });
        return;
      case 'look':
        p.look = this.lookFor(p.user, msg.look);
        this.s.savePos.run(p.s.x, p.s.y, JSON.stringify(p.look), Date.now(), p.id);
        this.rosterDirty = true;
        return;
      case 'act': {
        // sword swing: cosmetic for players, knocks creeps back
        const now = Date.now();
        if (msg.a !== 'slash' || !p.look.weapon || now - p.slashAt < 450) return;
        p.slashAt = now;
        this.creeps.slash(p.s.x, p.s.y, p.s.face, now);
        this.broadcastNear(p, { t: 'act', id: p.id, a: 'slash', f: p.s.face });
        return;
      }
      case 'travel': return this.onTravel(p, msg);
      case 'waystones': this.send(p, { t: 'waystones', list: this.world.waystones() }); return;
      case 'upgrade': {
        const r = this.auth.upgrade(p.user, msg.pass);
        if (r.error) this.send(p, { t: 'toast', m: r.error, bad: true });
        else { p.user = r.user; this.send(p, { t: 'upgraded' }); this.send(p, { t: 'toast', m: 'Account created — your progress is saved. Welcome!' }); this.rosterDirty = true; }
        return;
      }
      default: return this.bad(conn);
    }
  }

  onEdit(p, msg) {
    if (!Array.isArray(msg.list) || msg.list.length === 0 || msg.list.length > 64) return;
    const ptx = p.s.x / TILE, pty = p.s.y / TILE;
    const byChunk = new Map();
    const rejected = [];
    let err = null;
    for (const e of msg.list) {
      if (!Array.isArray(e) || e.length !== 4) continue;
      const [x, y, layer, v] = e;
      if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) > 4096 || Math.abs(y) > 4096) continue;
      if (!take(p.edits)) { err = 'Slow down a little!'; rejected.push([x, y]); continue; }
      if (Math.hypot(x + 0.5 - ptx, y + 0.5 - pty) > BUILD_RANGE + 1 && !p.user.admin) { err = 'Too far away — walk closer to build.'; rejected.push([x, y]); continue; }
      const r = this.world.edit(p.user, x, y, layer, v, { text: msg.text, name: msg.name });
      if (r.error) { err = r.error; rejected.push([x, y]); continue; }
      this.collect(byChunk, r.changes);
    }
    for (const { c, list } of byChunk.values()) this.broadcastTiles(c, list);
    // undo the sender's optimistic local edits that the server refused
    const fix = new Map();
    for (const [x, y] of rejected) {
      if (Math.abs(x) >= 2047 || Math.abs(y) >= 2047) continue;
      const { c, g, o } = this.world.tile(x, y);
      const k = ckey(c.cx, c.cy);
      if (!fix.has(k)) fix.set(k, { c, list: [] });
      fix.get(k).list.push([x, y, g, o]);
    }
    for (const { c, list } of fix.values()) this.send(p, { t: 'tiles', cx: c.cx, cy: c.cy, list, signs: c.signs, ways: c.ways });
    if (err) this.send(p, { t: 'toast', m: err, bad: true });
  }

  onUndo(p) {
    const since = Date.now() - 30 * 60 * 1000;
    const edits = this.s.editsByUserSince.all(p.id, since);
    const e = edits.find((x) => !p.undone.has(x.id));
    if (!e) { this.send(p, { t: 'toast', m: 'Nothing to undo.' }); return; }
    p.undone.add(e.id);
    const { g, o } = this.world.tile(e.x, e.y);
    const cur = e.layer === 'g' ? g : o;
    if (cur !== e.after) { this.send(p, { t: 'toast', m: 'Someone changed that tile since.' }); return; }
    const before = e.layer === 'g' ? (e.before ?? 0) : (e.before ?? 0);
    const extra = {};
    if (e.layer === 'o' && OBJ_BY_ID[before]?.sign) extra.text = '…';
    if (e.layer === 'o' && OBJ_BY_ID[before]?.waystone) extra.name = 'Waystone';
    const r = this.world.edit(p.user, e.x, e.y, e.layer, before, extra);
    if (r.error) { this.send(p, { t: 'toast', m: r.error, bad: true }); return; }
    // the undo itself is logged as an edit; mark it so repeated undo walks further back
    const latest = this.s.editsByUserSince.all(p.id, since)[0];
    if (latest) p.undone.add(latest.id);
    const by = new Map();
    this.collect(by, r.changes);
    for (const { c, list } of by.values()) this.broadcastTiles(c, list);
  }

  onTravel(p, msg) {
    const now = Date.now();
    if (now - p.travelAt < 3000) return;
    // must stand next to a waystone
    const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
      const { o } = this.world.tile(tx + dx, ty + dy);
      if (OBJ_BY_ID[o]?.waystone) { near = true; break; }
    }
    if (!near && !p.user.admin) { this.send(p, { t: 'toast', m: 'Stand next to a waystone to travel.', bad: true }); return; }
    const target = this.world.waystones().find((w) => w.x === msg.x && w.y === msg.y);
    if (!target) { this.send(p, { t: 'toast', m: 'That waystone is gone.', bad: true }); return; }
    p.travelAt = now;
    this.teleport(p, target.x, target.y + 1, `Travelled to ${target.name}`);
  }

  teleport(p, tx, ty, note) {
    const pos = this.world.findOpen(tx, ty);
    p.s.x = pos.x; p.s.y = pos.y;
    p.inputs.length = 0;
    this.updateSubscriptions(p, true);
    this.send(p, { t: 'teleport', x: pos.x, y: pos.y, note });
  }

  onChat(p, raw) {
    const text = cleanText(raw, 200);
    if (!text || !take(p.chat)) return;
    if (text.startsWith('/')) return this.command(p, text);
    this.broadcastAll({ t: 'chat', id: p.id, m: text });
  }

  command(p, text) {
    const [cmd, ...args] = text.slice(1).split(' ');
    const reply = (m, bad = false) => this.send(p, { t: 'toast', m, bad });
    const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    switch (cmd.toLowerCase()) {
      case 'help':
        return reply('/who · /claim · /unclaim · /claims · /spawn · /me <action>' + (p.user.admin ? ' · admin: /tp <name> · /rollback <name> <minutes>' : ''));
      case 'who':
        return reply([...this.players.values()].map((q) => q.name + (q.user.guest ? '*' : '')).join(', '));
      case 'claim': {
        const r = this.world.claim(p.user, cx, cy);
        if (r.error) return reply(r.error, true);
        this.broadcastAll({ t: 'claims', list: this.world.claimsList() });
        return reply('This plot is yours! Only you can build here now.');
      }
      case 'unclaim': {
        const r = this.world.unclaim(p.user, cx, cy);
        if (r.error) return reply(r.error, true);
        this.broadcastAll({ t: 'claims', list: this.world.claimsList() });
        return reply('Plot released.');
      }
      case 'claims': {
        const mine = this.s.claimsOf.all(p.id);
        return reply(mine.length ? `Your plots: ${mine.map((c) => `(${c.cx * CHUNK}, ${c.cy * CHUNK})`).join(' ')}` : 'You have no plots. Stand somewhere and type /claim.');
      }
      case 'spawn':
        if (Date.now() - p.travelAt < 10000) return reply('Wait a moment before travelling again.', true);
        p.travelAt = Date.now();
        return this.teleport(p, 0, 1, 'Back in Riverhub');
      case 'me':
        if (args.length) this.broadcastAll({ t: 'chat', id: p.id, m: args.join(' '), action: true });
        return;
      case 'tp': {
        if (!p.user.admin) return reply('Admins only.', true);
        const q = [...this.players.values()].find((x) => x.name.toLowerCase() === args.join(' ').toLowerCase());
        if (!q) return reply('No such player online.', true);
        return this.teleport(p, Math.floor(q.s.x / TILE), Math.floor(q.s.y / TILE), `Teleported to ${q.name}`);
      }
      case 'rollback': {
        if (!p.user.admin) return reply('Admins only.', true);
        const minutes = Number(args[args.length - 1]);
        const name = args.slice(0, -1).join(' ');
        const u = this.s.userByName.get(name);
        if (!u || !Number.isFinite(minutes)) return reply('Usage: /rollback <name> <minutes>', true);
        const changed = this.world.rollback(u.id, Date.now() - minutes * 60000);
        const by = new Map();
        for (const { c, change } of changed) {
          const k = ckey(c.cx, c.cy);
          if (!by.has(k)) by.set(k, { c, list: [] });
          by.get(k).list.push(change);
        }
        for (const { c, list } of by.values()) this.broadcastTiles(c, list);
        return reply(`Rolled back ${changed.length} tiles by ${u.name}.`);
      }
      default:
        return reply('Unknown command. Try /help', true);
    }
  }

  system(m) { this.broadcastAll({ t: 'sys', m }); }

  broadcastAll(obj) {
    const m = JSON.stringify(obj);
    for (const p of this.players.values()) this.send(p, m);
  }

  broadcastNear(src, obj) {
    const m = JSON.stringify(obj);
    for (const p of this.players.values()) if (Math.hypot(p.s.x - src.s.x, p.s.y - src.s.y) < AOI * 1.5) this.send(p, m);
  }

  collect(byChunk, changes) {
    for (const ch of changes || []) {
      const c = this.world.tile(ch[0], ch[1]).c;
      const k = ckey(c.cx, c.cy);
      if (!byChunk.has(k)) byChunk.set(k, { c, list: [] });
      byChunk.get(k).list.push(ch);
    }
  }

  broadcastTiles(c, list) {
    const k = ckey(c.cx, c.cy);
    const m = JSON.stringify({ t: 'tiles', cx: c.cx, cy: c.cy, list, signs: c.signs, ways: c.ways });
    for (const p of this.players.values()) if (p.subs.has(k)) this.send(p, m);
  }

  // ---- chunk streaming -----------------------------------------------------
  updateSubscriptions(p, force = false) {
    const cx = Math.floor(p.s.x / TILE / CHUNK), cy = Math.floor(p.s.y / TILE / CHUNK);
    const k = ckey(cx, cy);
    if (!force && k === p.chunkKey) return;
    p.chunkKey = k;
    const want = new Set();
    for (let dy = -VIEW_CHUNKS; dy <= VIEW_CHUNKS; dy++) for (let dx = -VIEW_CHUNKS; dx <= VIEW_CHUNKS; dx++) want.add(ckey(cx + dx, cy + dy));
    const fresh = [];
    for (const w of want) if (!p.subs.has(w)) fresh.push(w);
    // keep one ring of hysteresis so walking along a border doesn't thrash
    for (const s of p.subs) {
      const [sx, sy] = s.split(',').map(Number);
      if (Math.abs(sx - cx) > VIEW_CHUNKS + 1 || Math.abs(sy - cy) > VIEW_CHUNKS + 1) p.subs.delete(s);
    }
    // nearest first
    fresh.sort((a, b) => {
      const [ax, ay] = a.split(',').map(Number), [bx, by] = b.split(',').map(Number);
      return Math.hypot(ax - cx, ay - cy) - Math.hypot(bx - cx, by - cy);
    });
    for (const f of fresh) {
      const [fx, fy] = f.split(',').map(Number);
      p.subs.add(f);
      this.send(p, { t: 'chunk', c: this.world.serializeChunk(this.world.chunk(fx, fy)) });
    }
  }

  // ---- simulation loop -------------------------------------------------------
  step() {
    this.tick++;
    for (const p of this.players.values()) {
      const runs = p.inputs.length > CATCHUP ? 2 : 1;
      for (let r = 0; r < runs; r++) {
        const inp = p.inputs.shift();
        if (inp) {
          p.lastSeq = inp.seq;
          p.lastB = inp.b;
          p.starved = 0;
          stepPlayer(p.s, inp.b, this.world.solid);
        } else {
          // late packet: pause rather than guess (keeps prediction exact);
          // a silent client (hidden tab) just stands still
          p.starved++;
          if (p.starved > STARVE_PAUSE) p.s.moving = false;
          break;
        }
      }
      this.updateSubscriptions(p);
    }
    this.creeps.step(1 / TICK_RATE, [...this.players.values()], this.isNight());
    this.broadcastState();
  }

  broadcastState() {
    if (this.rosterDirty) {
      this.rosterDirty = false;
      this.broadcastAll({ t: 'roster', list: [...this.players.values()].map((p) => [p.id, p.name, p.look, p.user.guest ? 1 : 0, p.user.admin ? 1 : 0]) });
    }
    const all = [...this.players.values()];
    for (const p of all) {
      const others = [];
      for (const q of all) {
        if (q === p) continue;
        if (Math.abs(q.s.x - p.s.x) > AOI || Math.abs(q.s.y - p.s.y) > AOI) continue;
        others.push([q.id, Math.round(q.s.x * 10) / 10, Math.round(q.s.y * 10) / 10, q.s.face, q.s.moving ? 1 : 0]);
      }
      const now = Date.now();
      const creeps = this.creeps.snapshot(p.s.x, p.s.y, AOI).map((c) => { const cr = this.creeps.list.get(c[0]); c[6] = now - cr.hit < 300 ? 1 : 0; return c; });
      this.send(p, JSON.stringify(['s', this.tick, p.lastSeq, [p.s.x, p.s.y, p.s.face, p.s.moving ? 1 : 0], others, creeps]));
    }
  }

  saveAll() {
    for (const p of this.players.values()) this.s.savePos.run(p.s.x, p.s.y, JSON.stringify(p.look), Date.now(), p.id);
  }

  keepChunks() {
    const keep = new Set();
    for (const p of this.players.values()) for (const k of p.subs) keep.add(k);
    return keep;
  }
}
