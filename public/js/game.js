import { DT, TICK_RATE, stepPlayer, makeState, copyState } from '/shared/sim.js';
import { TILE, CHUNK, OBJ_BY_ID, TERRAIN, CLASSIC_BASE } from '/shared/catalog.js';
import { ClientWorld } from './chunks.js';
import { objectIcon, terrainIcon } from './sprites.js';

const BUILD_RANGE = 12;

export class Game {
  constructor({ renderer, net, input, ui, audio, music }) {
    this.music = music;
    this.r = renderer;
    this.net = net;
    this.input = input;
    this.ui = ui;
    this.audio = audio;
    this.world = new ClientWorld();
    this.roster = new Map();
    this.vis = new Map();
    this.snaps = [];
    this.pending = [];
    this.seq = 0;
    this.me = null;
    this.prev = null;
    this.visOff = { x: 0, y: 0 };
    this.acc = 0;
    this.renderTick = null;
    this.claims = new Map();
    this.build = { on: false, sel: { layer: 'o', id: OBJ_BY_ID.find((o) => o && o.key === 'oak').id }, tool: 'paint', size: 1, stroke: new Set(), queue: [] };
    this.rustle = new Map();
    this.running = false;
  }

  // ---- lifecycle -------------------------------------------------------------
  start(w) {
    this.myId = w.id;
    this.myName = w.name;
    this.guest = w.guest;
    this.admin = w.admin;
    this.avatar = w.avatar;
    this.classic = w.classic;
    this.me = makeState(w.x, w.y);
    this.prev = copyState(this.me);
    this.r.follow(w.x, w.y - 8, 0, true);
    this.dayLen = w.day.len;
    this.dayAt = { phase: w.day.phase, t: performance.now() };
    this.setClaims(w.claims);
    this.running = true;
    this.last = performance.now();
    const loop = (t) => { if (!this.running) return; this.frame(t); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  stop() { this.running = false; cancelAnimationFrame(this.raf); this.audio.stopAmbience(); }

  setClaims(list) {
    this.claims = new Map(list.map(([cx, cy, owner]) => [`${cx},${cy}`, owner]));
  }

  claimAt(cx, cy) {
    if (Math.abs(cx + 0.5) <= 1.5 && Math.abs(cy + 0.5) <= 1.5) return 'protected';
    return this.claims.get(`${cx},${cy}`) || null;
  }

  canEdit(tx, ty) {
    if (this.admin) return true;
    const c = this.claimAt(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK));
    return !c || c === this.myName;
  }

  // ---- network ----------------------------------------------------------------
  onMessage(m) {
    switch (m.t) {
      case 'chunk': {
        this.world.setChunk(m.c);
        break;
      }
      case 'tiles': {
        // play a sound / particles for edits by others near us
        this.world.applyTiles(m);
        break;
      }
      case 'roster': {
        const prev = this.roster;
        this.roster = new Map(m.list.map(([id, name, avatar, guest, admin]) => [id, { id, name, avatar, guest: !!guest, admin: !!admin }]));
        const me = this.roster.get(this.myId);
        if (me) this.avatar = me.avatar;
        this.ui.setRoster(this.roster, this.myId);
        void prev;
        break;
      }
      case 'chat': {
        const p = this.roster.get(m.id);
        const v = this.visFor(m.id);
        v.bubble = { text: m.m, age: 0, action: !!m.action };
        this.ui.chat(p ? p.name : '?', m.m, !!m.action, m.id === this.myId);
        this.audio.play('chat');
        break;
      }
      case 'sys': this.ui.sys(m.m); break;
      case 'toast': this.ui.toast(m.m, m.bad); if (m.bad) this.audio.play('error'); break;
      case 'emote': { const v = this.visFor(m.id); v.emote = { e: m.e, age: 0 }; this.audio.play('emote'); break; }
      case 'claims': this.setClaims(m.list); this.ui.updateLocation(); break;
      case 'teleport': {
        this.me.x = m.x; this.me.y = m.y;
        this.prev = copyState(this.me);
        this.pending = [];
        this.visOff.x = this.visOff.y = 0;
        this.r.follow(m.x, m.y - 8, 0, true);
        this.world.dropFar(Math.floor(m.x / TILE / CHUNK), Math.floor(m.y / TILE / CHUNK), 3);
        this.audio.play('whoosh');
        if (m.note) this.ui.toast(m.note);
        break;
      }
      case 'waystones': this.ui.openWaystones(m.list, (w) => this.net.send({ t: 'travel', x: w.x, y: w.y })); break;
      case 'upgraded': this.guest = false; this.ui.setGuest(false); break;
      default:
    }
  }

  onSnapshot(s) {
    const [, tick, ack, me, others] = s;
    const last = this.snaps[this.snaps.length - 1];
    if (last && tick <= last.tick) return;
    const map = new Map();
    for (const o of others) map.set(o[0], o);
    this.snaps.push({ tick, players: map });
    if (this.snaps.length > 60) this.snaps.shift();
    // reconcile own position
    const server = { x: me[0], y: me[1], face: me[2], moving: !!me[3] };
    this.pending = this.pending.filter((p) => p.seq > ack);
    for (const p of this.pending) stepPlayer(server, p.b, this.world.solid);
    const dx = server.x - this.me.x, dy = server.y - this.me.y;
    if (Math.hypot(dx, dy) > 64) {
      this.me = server;
      this.prev = copyState(server);
      this.visOff.x = this.visOff.y = 0;
    } else {
      this.prev.x += dx; this.prev.y += dy;
      this.visOff.x -= dx; this.visOff.y -= dy;
      this.me = server;
    }
  }

  visFor(id) {
    let v = this.vis.get(id);
    if (!v) { v = { walkT: Math.random() * 3, bubble: null, emote: null }; this.vis.set(id, v); }
    return v;
  }

  // ---- loop ---------------------------------------------------------------------
  frame(now) {
    let dt = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    if (dt > 0.25) { dt = DT; this.acc = 0; }
    this.acc += dt;
    let n = 0;
    while (this.acc >= DT && n < 5) { this.fixedStep(); this.acc -= DT; n++; }
    if (n === 5) this.acc = 0;
    const alpha = this.acc / DT;

    if (this.net.offset != null) {
      const target = this.net.serverTick() - this.net.interpDelay();
      if (this.renderTick == null || Math.abs(target - this.renderTick) > 10) this.renderTick = target;
      else this.renderTick += dt * TICK_RATE * (1 + Math.max(-0.1, Math.min(0.1, (target - this.renderTick) * 0.1)));
    }

    // own render position
    const k = Math.exp(-dt * 12);
    this.visOff.x *= k; this.visOff.y *= k;
    const mx = this.prev.x + (this.me.x - this.prev.x) * alpha + this.visOff.x;
    const my = this.prev.y + (this.me.y - this.prev.y) * alpha + this.visOff.y;
    this.myRender = { x: mx, y: my };
    this.r.follow(mx, my - 8, dt);

    const ctx = { cx: Math.floor(mx / TILE / CHUNK), cy: Math.floor(my / TILE / CHUNK) };
    this.world.processQueue(7, ctx);
    if (Math.random() < 0.02) this.world.dropFar(ctx.cx, ctx.cy, 4);

    const players = this.samplePlayers(dt);
    const mev = this.visFor(this.myId);
    mev.walkT += dt * (this.me.moving ? 1 : 0.6);
    players.push({ ...this.playerInfo(this.myId), x: mx, y: my, face: this.me.face, moving: this.me.moving, walkT: mev.walkT, bubble: mev.bubble, emote: mev.emote, isMe: true });
    for (const v of this.vis.values()) {
      if (v.bubble) { v.bubble.age += dt; if (v.bubble.age > 7) v.bubble = null; }
      if (v.emote) { v.emote.age += dt; if (v.emote.age > 2.2) v.emote = null; }
    }
    for (const [key, val] of this.rustle) { const nv = val * Math.exp(-dt * 4); if (Math.abs(nv) < 0.002) this.rustle.delete(key); else this.rustle.set(key, nv); }

    const day = this.dayState();
    const interact = this.findInteract(mx, my);
    const scene = {
      world: this.world, players, night: day.night, dusk: day.dusk, rain: day.rain, rustle: this.rustle,
      build: this.build.on ? this.buildScene(mx, my) : null,
      signPopup: !this.build.on && interact && interact.kind === 'sign' ? interact : null,
      hint: !this.build.on && interact && interact.kind === 'way' ? { x: interact.x * TILE + 8, y: interact.y * TILE - 2, text: `Travel from ${interact.name}` } : null,
    };
    this.interact = interact;
    this.r.draw(scene, dt);

    this.audio.listener(this.world, mx, my, day.night, this.me.moving);
    if (this.music) this.music.setRain(day.rain);
    this.ui.frame({ x: mx, y: my, day, rtt: this.net.rtt, world: this.world });
    this.net.ping();
  }

  playerInfo(id) {
    const r = this.roster.get(id);
    return { name: r ? r.name : '…', avatar: r ? r.avatar : 0, guest: r?.guest, admin: r?.admin };
  }

  samplePlayers(dt) {
    const out = [];
    const snaps = this.snaps;
    if (!snaps.length || this.renderTick == null) return out;
    const rt = this.renderTick;
    let a = null, b = null;
    for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].tick <= rt) { a = snaps[i]; b = snaps[i + 1] || null; break; }
    if (!a) a = snaps[0];
    while (snaps.length > 2 && snaps[1].tick < rt - 20) snaps.shift();
    const t = b ? (rt - a.tick) / (b.tick - a.tick) : 0;
    for (const [id, pa] of a.players) {
      const pb = b ? b.players.get(id) : null;
      const x = pb ? pa[1] + (pb[1] - pa[1]) * t : pa[1];
      const y = pb ? pa[2] + (pb[2] - pa[2]) * t : pa[2];
      const src = pb && t > 0.5 ? pb : pa;
      const v = this.visFor(id);
      v.walkT += dt * (src[4] ? 1 : 0.6);
      if (src[4] && Math.random() < dt * 3) this.rustleAt(x, y);
      out.push({ ...this.playerInfo(id), x, y, face: src[3], moving: !!src[4], walkT: v.walkT, bubble: v.bubble, emote: v.emote, isMe: false });
    }
    return out;
  }

  rustleAt(x, y) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (const [dx, dy] of [[0, 0], [0, -1], [1, 0], [-1, 0]]) {
      const id = this.world.object(tx + dx, ty + dy);
      if (id && OBJ_BY_ID[id]?.sway) this.rustle.set(`${tx + dx},${ty + dy}`, (Math.random() - 0.5) * 0.25);
    }
  }

  fixedStep() {
    this.seq++;
    const b = this.ui.blocking() ? 0 : this.input.buttons();
    this.net.input(this.seq, b);
    this.prev = copyState(this.me, this.prev);
    const wasMoving = this.me.moving;
    stepPlayer(this.me, b, this.world.solid);
    this.pending.push({ seq: this.seq, b });
    if (this.pending.length > 300) this.pending.shift();
    if (this.me.moving) {
      this.stepT = (this.stepT || 0) + DT;
      if (this.stepT > 0.32) { this.stepT = 0; this.audio.footstep(this.world.terrain(Math.floor(this.me.x / TILE), Math.floor(this.me.y / TILE))); this.rustleAt(this.me.x, this.me.y); }
    } else if (wasMoving) this.stepT = 0.25;
    if (this.build.on) this.buildTick();
  }

  dayState() {
    const phase = (this.dayAt.phase + (performance.now() - this.dayAt.t) / this.dayLen) % 1;
    const q = (this.debug ||= new URLSearchParams(location.search));
    const hour = q.has('hour') ? Number(q.get('hour')) : (phase * 24 + 6) % 24; // phase 0 = 06:00
    // night: 20:00–05:00 with hour-long transitions
    let night;
    if (hour >= 21 || hour < 4.5) night = 1;
    else if (hour >= 19 && hour < 21) night = (hour - 19) / 2;
    else if (hour >= 4.5 && hour < 6.5) night = 1 - (hour - 4.5) / 2;
    else night = 0;
    const dusk = Math.max(0, 1 - Math.abs(hour - 19) / 1.5) + Math.max(0, 1 - Math.abs(hour - 6) / 1.5);
    // showers every afternoon and before dawn (same for everyone: derived from the shared clock)
    const shower = (from, to) => (hour < from || hour > to ? 0 : Math.min(1, (hour - from) / 0.6, (to - hour) / 0.6));
    const rain = q.has('rain') ? Number(q.get('rain')) : Math.max(shower(13.5, 16.5), shower(1.5, 4.5));
    return { hour, night, dusk: Math.min(1, dusk), rain };
  }

  findInteract(x, y) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    let best = null, bd = 99;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const id = this.world.object(tx + dx, ty + dy);
      if (!id) continue;
      const def = OBJ_BY_ID[id];
      if (!def.sign && !def.waystone) continue;
      const d = Math.hypot((tx + dx) * TILE + 8 - x, (ty + dy) * TILE + 8 - y);
      if (d < 28 && d < bd) {
        const t = this.world.tile(tx + dx, ty + dy);
        if (def.sign) {
          const s = t.c.signs.find((q) => q[0] === tx + dx && q[1] === ty + dy);
          best = { kind: 'sign', x: tx + dx, y: ty + dy, text: s ? s[2] : '…' };
        } else {
          const w = t.c.ways.find((q) => q[0] === tx + dx && q[1] === ty + dy);
          best = { kind: 'way', x: tx + dx, y: ty + dy, name: w ? w[2] : 'Waystone' };
        }
        bd = d;
      }
    }
    return best;
  }

  interactKey() {
    if (this.interact && this.interact.kind === 'way') this.net.send({ t: 'waystones' });
  }

  emote(e) { this.net.send({ t: 'emote', e }); }

  // ---- building -----------------------------------------------------------------
  toggleBuild(v = !this.build.on) {
    this.build.on = v;
    this.ui.showPalette(v);
    this.audio.play('click');
  }

  select(layer, id) {
    this.build.sel = { layer, id };
    this.build.tool = 'paint';
    this.ui.updatePalette(this.build);
  }

  setTool(tool) { this.build.tool = tool; this.ui.updatePalette(this.build); }
  setSize(s) { this.build.size = Math.max(1, Math.min(3, s)); this.ui.updatePalette(this.build); }

  cursorTile() {
    const m = this.input.mouse;
    if (!m.inside) return null;
    const w = this.r.screenToWorld(m.x, m.y);
    return { tx: Math.floor(w.x / TILE), ty: Math.floor(w.y / TILE) };
  }

  inRange(tx, ty) {
    return this.admin || Math.hypot(tx + 0.5 - this.me.x / TILE, ty + 0.5 - this.me.y / TILE) <= BUILD_RANGE;
  }

  buildScene(mx, my) {
    const b = this.build;
    const c = this.cursorTile();
    let cursor = null;
    if (c && !this.ui.pointerOverUi()) {
      const size = b.sel.layer === 'g' && b.tool === 'paint' ? b.size * 2 - 1 : 1;
      const ok = this.inRange(c.tx, c.ty) && this.canEdit(c.tx, c.ty);
      let icon = null;
      if (b.tool === 'paint') icon = b.sel.layer === 'g' ? terrainIcon(b.sel.id) : objectIcon(OBJ_BY_ID[b.sel.id]);
      cursor = { ...c, size, ok, icon };
    }
    return { cursor, cx: mx, cy: my, range: BUILD_RANGE, me: this.myName, claimAt: (cx, cy) => this.claimAt(cx, cy) };
  }

  pick() {
    const c = this.cursorTile();
    if (!c) return;
    const t = this.world.tile(c.tx, c.ty);
    if (!t) return;
    if (t.o) this.select('o', t.o); else this.select('g', t.g);
    this.ui.updatePalette(this.build, true);
    this.ui.toast(`Picked ${t.o ? OBJ_BY_ID[t.o].name : TERRAIN[t.g].name}`);
  }

  async buildPointer(down) {
    if (!this.build.on) return;
    if (!down) { this.build.stroke.clear(); this.build.last = null; return; }
    const b = this.build;
    const def = b.sel.layer === 'o' ? OBJ_BY_ID[b.sel.id] : null;
    // signs and waystones need text: single placement with a prompt
    if (b.tool === 'paint' && def && (def.sign || def.waystone)) {
      const c = this.cursorTile();
      if (!c || !this.inRange(c.tx, c.ty)) return;
      this.input.mouse.left = false;
      const text = await this.ui.prompt(def.sign ? 'What should the sign say?' : 'Name your waystone', def.sign ? 160 : 24, def.sign ? 'Welcome to my garden!' : 'Tom\'s Mill');
      if (!text) return;
      this.net.send({ t: 'edit', list: [[c.tx, c.ty, 'o', def.id]], text, name: text });
      this.audio.play('place');
      return;
    }
    // apply immediately so quick clicks between ticks still place
    this.buildTick();
  }

  buildTick() {
    const b = this.build;
    const m = this.input.mouse;
    if (this.ui.pointerOverUi() || this.ui.blocking()) return;
    const erase = b.tool === 'erase' || m.right;
    if (!m.left && !m.right) return;
    const def = b.sel.layer === 'o' ? OBJ_BY_ID[b.sel.id] : null;
    if (!erase && def && (def.sign || def.waystone)) return;
    const c = this.cursorTile();
    if (!c) return;
    const size = b.sel.layer === 'g' && !erase ? b.size * 2 - 1 : 1;
    const r = Math.floor(size / 2);
    const edits = [];
    // fill every tile on the line since the last tick so fast drags leave no gaps
    const centers = [];
    const from = b.stroke.size && b.last ? b.last : c;
    const steps = Math.max(Math.abs(c.tx - from.tx), Math.abs(c.ty - from.ty));
    for (let i = 0; i <= steps; i++) {
      const k = steps ? i / steps : 0;
      centers.push({ tx: Math.round(from.tx + (c.tx - from.tx) * k), ty: Math.round(from.ty + (c.ty - from.ty) * k) });
    }
    b.last = c;
    for (const cc of centers) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const tx = cc.tx + dx, ty = cc.ty + dy;
      const k = `${tx},${ty}`;
      if (b.stroke.has(k)) continue;
      if (!this.inRange(tx, ty) || !this.canEdit(tx, ty)) continue;
      const t = this.world.tile(tx, ty);
      if (!t) continue;
      b.stroke.add(k);
      if (erase) {
        if (t.o) edits.push([tx, ty, 'o', 0]);
      } else if (b.sel.layer === 'g') {
        if (t.g !== b.sel.id) edits.push([tx, ty, 'g', b.sel.id]);
      } else if (t.o !== b.sel.id) edits.push([tx, ty, 'o', b.sel.id]);
    }
    if (!edits.length) return;
    for (const [x, y, l, v] of edits) this.world.setTileLocal(x, y, l, v);
    for (let i = 0; i < edits.length; i += 64) this.net.send({ t: 'edit', list: edits.slice(i, i + 64) });
    this.audio.play(erase ? 'erase' : 'place', b.sel.layer === 'g' ? 0.7 : 1);
  }

  undo() { this.net.send({ t: 'undo' }); this.audio.play('erase'); }
}

export { CLASSIC_BASE };
