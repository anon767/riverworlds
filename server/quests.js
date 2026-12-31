// Quest engine: advances the main story + side quests, drops quest items,
// enforces the "build a home" gate and works out map markers.
import { MAIN, SIDE, ALL_QUESTS, QUEST_NPCS, QUEST_ITEMS } from '../shared/quests.js';
import { CHUNK, TILE } from '../shared/catalog.js';
import { makeItem, classGear } from '../shared/items.js';
import { CLASSES, CLASS_LEVEL } from '../shared/classes.js';
import { BOSSES } from '../shared/bosses.js';

const MAX_SIDE = 3;

export class Quests {
  constructor(world) {
    this.world = world;
    // resolve NPC spots and visit targets to walkable tiles once
    this.npcPos = {};
    for (const [k, n] of Object.entries(QUEST_NPCS)) this.npcPos[k] = world.findOpen(n.x, n.y);
    this.lairPos = {};
    for (const [k, b] of Object.entries(BOSSES)) { const p = world.findOpen(b.lair[0], b.lair[1]); this.lairPos[k] = { x: p.x / TILE, y: p.y / TILE, label: b.name }; }
    this.visitPos = {};
    for (const q of MAIN) for (const [i, s] of q.steps.entries()) if (s.t === 'visit') {
      const p = world.findOpen(s.x, s.y);
      this.visitPos[`${q.id}:${i}`] = { x: Math.floor(p.x / TILE), y: Math.floor(p.y / TILE), r: s.r, label: s.label };
    }
  }

  // Past the intro quests already? Skip them. Also moves players off the old level-3 home quest
  // (the home quest now comes at level 11, after choosing a class) and frees XP that old gate stored.
  skipIntro(p, game) {
    const q = this.state(p);
    if (q.main?.id === 'm3' && !q.done.includes('m7')) q.main = null;
    const gate = this.gateLevel(p);
    if (p.prog.banked && (!gate || p.prog.level < gate) && game) { const b = p.prog.banked; p.prog.banked = 0; game.giveXp(p, b, 'Stored XP released'); }
    if (p.prog.level < 3 || q.done.includes('m3')) return;
    let skipped = 0;
    for (const id of ['m1', 'm2']) if (!q.done.includes(id)) { q.done.push(id); skipped++; }
    if (q.main && (q.main.id === 'm1' || q.main.id === 'm2')) q.main = null;
    if (skipped && game) { p.inv.coins += 40 * skipped; game.send(p, { t: 'toast', m: 'Old Fen down by the river has been asking for you!' }); game.sendInv(p); }
  }

  state(p) {
    const pr = p.prog;
    // players from before the story existed skip the intro quests they've outgrown
    pr.q ||= { main: null, side: [], done: pr.level > 3 ? ['m1', 'm2'] : [], items: {} };
    pr.q.items ||= {};
    return pr.q;
  }

  // next main quest in the chain (whether or not it's available yet)
  nextMain(p) {
    const q = this.state(p);
    return MAIN.find((m) => !q.done.includes(m.id)) || null;
  }

  // the build-a-home gate: XP is banked while it applies, but only once that quest is the next one
  // (players who skip the story are never stuck behind it)
  gateLevel(p) {
    const next = this.nextMain(p);
    return next?.gate || 0;
  }

  activeList(p) {
    const q = this.state(p);
    return [q.main, ...q.side].filter(Boolean);
  }

  // ---- talking to NPCs -------------------------------------------------------
  // returns a dialog { npc, title, lines, accept?, complete?, reward? }
  talk(p, npc, game) {
    const d = this.talkInner(p, npc, game);
    // trainers also offer their class once you're ready
    const cls = Object.keys(CLASSES).find((k) => CLASSES[k].trainer === npc);
    if (cls && !p.prog.cls && p.prog.level >= CLASS_LEVEL) d.classOffer = cls;
    return d;
  }

  talkInner(p, npc, game) {
    this.skipIntro(p, game);
    const q = this.state(p);
    const name = QUEST_NPCS[npc]?.name;
    // turning in / talk steps first
    for (const a of this.activeList(p)) {
      const def = ALL_QUESTS[a.id];
      const step = def.steps[a.step];
      if (step && step.t === 'talk' && step.npc === npc) {
        const last = a.step === def.steps.length - 1;
        if (last) {
          const reward = this.complete(p, a, game);
          return { npc, name, title: def.title, lines: [def.done], reward };
        }
        a.step++; a.have = 0;
        this.evaluate(p, game);
        return { npc, name, title: def.title, lines: ['Good. Let’s keep going.'] };
      }
    }
    // offer the next main quest
    const next = this.nextMain(p);
    if (!q.main && next && next.giver === npc) {
      if (p.prog.level >= next.level) return { npc, name, title: next.title, chapter: next.chapter, lines: next.intro, accept: next.id, reward: next.reward };
      return { npc, name, title: next.title, lines: [`Come back when you are level ${next.level}. There is more to the story.`] };
    }
    // the story continues with someone else: say so before any side errand
    const nextName = !q.main && next && next.giver !== npc ? QUEST_NPCS[next.giver]?.name : null;
    const pointer = nextName ? [`${nextName} has been asking for you${p.prog.level < next.level ? `. Go and find them once you reach level ${next.level}` : ''}. That’s where your story goes next.`] : [];
    // offer side quests
    const side = SIDE.find((s) => s.giver === npc && p.prog.level >= s.level && (!s.cls || s.cls === p.prog.cls) && !q.side.some((x) => x.id === s.id) && (s.repeat || !q.done.includes(s.id)));
    if (side && q.side.length < MAX_SIDE) return { npc, name, title: side.title, lines: [...pointer, ...(pointer.length ? ['If you have time to spare, though:'] : []), ...side.intro], accept: side.id, reward: this.scaledReward(p, side), side: true };
    // otherwise small talk
    const active = q.main && ALL_QUESTS[q.main.id];
    return { npc, name, title: name, lines: pointer.length ? pointer : [active ? `Good luck with “${active.title}”.` : 'Lovely day for it, isn’t it?'] };
  }

  accept(p, id, game) {
    const q = this.state(p);
    const def = ALL_QUESTS[id];
    if (!def || p.prog.level < def.level) return false;
    if (def.chapter) {
      if (q.main || this.nextMain(p)?.id !== id) return false;
      q.main = { id, step: 0, have: 0 };
    } else {
      if (q.side.length >= MAX_SIDE || q.side.some((x) => x.id === id)) return false;
      q.side.push({ id, step: 0, have: 0 });
    }
    this.evaluate(p, game);
    return true;
  }

  scaledReward(p, def) {
    const r = { ...def.reward };
    if (def.scale) { const k = 1 + p.prog.level * 0.15; r.xp = Math.round(r.xp * k); r.coins = Math.round((r.coins || 0) * k); }
    return r;
  }

  complete(p, a, game) {
    const q = this.state(p);
    const def = ALL_QUESTS[a.id];
    if (def.chapter) q.main = null; else q.side = q.side.filter((x) => x !== a);
    if (!q.done.includes(def.id)) q.done.push(def.id);
    // quest items used up
    for (const s of def.steps) if (s.t === 'collect') q.items[s.item] = Math.max(0, (q.items[s.item] || 0) - s.n);
    const r = this.scaledReward(p, def);
    if (r.coins) p.inv.coins += r.coins;
    if (r.item?.classGear) r.item = { ...r.item, base: classGear(p.prog.cls, r.item.classGear, p.prog.level) };
    if (r.item) game.giveItem(p, makeItem(r.item.base, { rarity: r.item.rarity || 0, ilvl: Math.max(p.prog.level, 1) }), 'a quest reward');
    if (r.title) { p.prog.title = r.title; game.rosterDirty = true; }
    game.send(p, { t: 'questDone', title: def.title, chapter: def.chapter || 0, reward: r });
    if (r.xp) game.giveXp(p, r.xp, `Quest: ${def.title}`);
    // the home gate just opened: release banked XP
    if (def.gate && p.prog.banked) { const b = p.prog.banked; p.prog.banked = 0; game.giveXp(p, b, 'Stored XP released'); }
    if (def.chapter) game.broadcastAll({ t: 'sys', m: `📜 ${p.name} completed “${def.title}”.` });
    game.sendInv(p);
    return r;
  }

  // ---- progress -----------------------------------------------------------------
  // Generic event (kill/build/sell/buy/explore/place). data: { kind, night, elite, boss, n, key, onClaim }
  event(p, type, data, game) {
    let changed = false;
    for (const a of this.activeList(p)) {
      const def = ALL_QUESTS[a.id];
      const s = def.steps[a.step];
      if (!s) continue;
      let inc = 0;
      if (type === 'kill' && s.t === 'kill') {
        if ((!s.kind || s.kind === data.kind) && (!s.night || data.night) && (!s.elite || data.elite) && (!s.boss || data.boss) && (!s.worldBoss || data.worldBoss)) inc = 1;
      } else if (type === 'kill' && s.t === 'collect' && s.from.includes(data.kind) && Math.random() < s.chance) {
        const q = this.state(p);
        q.items[s.item] = (q.items[s.item] || 0) + 1;
        game.send(p, { t: 'questItem', item: QUEST_ITEMS[s.item], have: Math.min(s.n, q.items[s.item]), need: s.n, x: data.x, y: data.y });
        changed = true;
      } else if (type === s.t && ['build', 'sell', 'buy', 'explore'].includes(type)) {
        if (s.t !== 'build' || !s.onClaim || data.onClaim) inc = data.n || 1;
      } else if (type === 'place' && s.t === 'place' && s.key === data.key && data.onClaim) inc = 1;
      if (inc) { a.have = (a.have || 0) + inc; changed = true; }
    }
    if (changed) this.evaluate(p, game);
  }

  // Check completion of state-based steps and advance; then push state to the client.
  evaluate(p, game) {
    this.skipIntro(p, game);
    const q = this.state(p);
    for (const a of this.activeList(p)) {
      const def = ALL_QUESTS[a.id];
      for (let guard = 0; guard < 10; guard++) {
        const s = def.steps[a.step];
        if (!s || !this.stepDone(p, s, a, def)) break;
        a.step++; a.have = 0;
        game.send(p, { t: 'questStep', title: def.title, text: s.text });
      }
    }
    game.send(p, { t: 'quests', ...this.view(p) });
  }

  stepDone(p, s, a, def) {
    const q = this.state(p);
    switch (s.t) {
      case 'level': return p.prog.level >= s.n;
      case 'account': return !p.user.guest;
      case 'claim': return this.world.claimsList().some(([, , owner]) => owner === p.name);
      case 'visit': {
        const v = this.visitPos[`${def.id}:${a.step}`];
        return v && Math.hypot(p.s.x / TILE - v.x, p.s.y / TILE - v.y) <= v.r;
      }
      case 'collect': return (q.items[s.item] || 0) >= s.n;
      case 'talk': return false;
      default: return (a.have || 0) >= (s.n || 1);
    }
  }

  // where the current objective is (tiles), for map markers
  marker(p, a) {
    const def = ALL_QUESTS[a.id];
    const s = def.steps[a.step];
    if (!s) return null;
    if (s.t === 'talk') { const n = this.npcPos[s.npc]; return { x: n.x / TILE, y: n.y / TILE, label: QUEST_NPCS[s.npc].name, npc: s.npc }; }
    if (s.t === 'kill' && this.lairPos[s.kind]) return this.lairPos[s.kind];
    if (s.t === 'visit') { const v = this.visitPos[`${def.id}:${a.step}`]; return v && { x: v.x, y: v.y, label: v.label }; }
    if (s.t === 'claim') {
      // suggest the nearest free plot outside Riverhub
      const pcx = Math.floor(p.s.x / TILE / CHUNK), pcy = Math.floor(p.s.y / TILE / CHUNK);
      for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cx = pcx + dx, cy = pcy + dy;
        if (Math.abs(cx + 0.5) <= 2.5 && Math.abs(cy + 0.5) <= 2.5) continue;
        if (this.world.claims.has(`${cx},${cy}`)) continue;
        return { x: cx * CHUNK + CHUNK / 2, y: cy * CHUNK + CHUNK / 2, label: 'A free plot to claim' };
      }
    }
    if ((s.t === 'build' && s.onClaim) || s.t === 'place') {
      const mine = this.world.claimsList().find(([, , o]) => o === p.name);
      if (mine) return { x: mine[0] * CHUNK + CHUNK / 2, y: mine[1] * CHUNK + CHUNK / 2, label: 'Your land' };
    }
    return null;
  }

  view(p) {
    const q = this.state(p);
    const fmt = (a) => {
      const def = ALL_QUESTS[a.id];
      const s = def.steps[a.step] || {};
      let have = a.have || 0, need = s.n || 0;
      if (s.t === 'collect') { have = Math.min(s.n, q.items[s.item] || 0); need = s.n; }
      if (s.t === 'level') { have = p.prog.level; need = s.n; }
      return { id: def.id, title: def.title, chapter: def.chapter || 0, step: a.step, steps: def.steps.length, text: s.text, have, need, marker: this.marker(p, a) };
    };
    const lore = p.prog.lore || [];
    const next = this.nextMain(p);
    // ! = has something for you, ? = waiting for you to report back
    const npcMarks = {};
    for (const a of this.activeList(p)) { const s = ALL_QUESTS[a.id].steps[a.step]; if (s && s.t === 'talk') npcMarks[s.npc] = '?'; }
    if (!q.main && next && p.prog.level >= next.level && !npcMarks[next.giver]) npcMarks[next.giver] = '!';
    for (const [k, c] of Object.entries(CLASSES)) {
      if (npcMarks[c.trainer]) continue;
      if (!p.prog.cls && p.prog.level >= CLASS_LEVEL) npcMarks[c.trainer] = '!';
      else if (p.prog.cls === k && q.side.length < MAX_SIDE && SIDE.some((s) => s.cls === k && p.prog.level >= s.level && !q.done.includes(s.id) && !q.side.some((x) => x.id === s.id))) npcMarks[c.trainer] = '!';
    }
    const nextMarker = !q.main && next ? { x: this.npcPos[next.giver].x / TILE, y: this.npcPos[next.giver].y / TILE, label: QUEST_NPCS[next.giver].name, npc: next.giver } : null;
    return {
      main: q.main ? fmt(q.main) : null,
      side: q.side.map(fmt),
      next: !q.main && next ? { title: next.title, giver: QUEST_NPCS[next.giver].name, level: next.level, marker: p.prog.level >= next.level ? nextMarker : null } : null,
      npcMarks, cls: p.prog.cls || null, classReady: !p.prog.cls && p.prog.level >= CLASS_LEVEL, gate: this.gateLevel(p), banked: p.prog.banked || 0, chapter: next?.chapter || 9, done: q.done.length, doneIds: q.done, lore,
    };
  }

  npcs() {
    return Object.entries(QUEST_NPCS).map(([key, n], i) => ({ id: 100 + i, key, kind: 'quest', name: n.name, x: this.npcPos[key].x, y: this.npcPos[key].y, look: n.look, face: 0 }));
  }
}
