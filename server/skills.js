// Class skills: validated + resolved on the server; clients only draw the effects.
import { CLASSES, skillsFor, cooldownOf, classScale, skillMana } from '../shared/classes.js';
import { RUNES, SKILL_EL, runeMana, runeScale } from '../shared/elements.js';
import { MASTERY, rank, AURAS, auraRadius } from '../shared/tree.js';

// tree passives that shape every elemental hit a player makes
export function treeOpts(p, el, base = {}) {
  const o = { ...base };
  if (o.burn) o.burn *= 1 + 0.25 * rank(p.prog, 'kindling');
  if (o.chill) o.chill += rank(p.prog, 'deepchill');
  if (o.poison) o.maxStacks = 5 + rank(p.prog, 'virulence');
  if (rank(p.prog, 'shatter')) o.shatter = true;
  if (o.shock && rank(p.prog, 'overload')) o.overload = true;
  return o;
}
export const masteryMult = (p, el) => (1 + 0.08 * rank(p.prog, MASTERY[el])) * (el ? 1 + 0.06 * rank(p.prog, 'm_attune') : 1);
import { TILE, CREEPS } from '../shared/catalog.js';

const now = () => Date.now();

export class Skills {
  constructor(game) {
    this.game = game;
    this.pending = []; // delayed effects: { at, fn }
    this.zones = []; // lingering player rune zones
  }

  buffs(p) {
    const t = now(), b = {};
    if (p.guardUntil > t) b.guard = p.guardAmt || 0.4;
    if (p.markUntil > t) { b.crit = 0.5; b.speed = 0.3; }
    if (p.st?.chill > t) b.speed = (b.speed || 0) - 0.4;
    if (p.st?.curse > t) b.curse = 0.25;
    return b;
  }

  // Targeting that includes hostile players (PvP) wherever an attack lands on creeps.
  targets(p) {
    const g = this.game, cr = g.creeps;
    return {
      list: cr.list, world: cr.world,
      firstOnRay: (...a) => cr.firstOnRay(...a),
      damage: (...a) => cr.damage(...a),
      area: (x, y, r, dmg, now, crit, opts = {}) => { g.pvpArea(p, x, y, r, dmg, { ...opts, crit }); return cr.area(x, y, r, dmg, now, crit, opts); },
      ray: (x, y, ux, uy, range, dmg, now, crit, opts = {}) => {
        const f = cr.firstOnRay(x, y, ux, uy, range);
        const pd = g.pvpRay(p, x, y, ux, uy, range, dmg, { ...opts, crit }, { maxDist: f ? f.dist : Infinity });
        return pd != null && (!f || pd < f.dist) ? null : cr.ray(x, y, ux, uy, range, dmg, now, crit, opts);
      },
    };
  }

  // nearest hostile player along a ray (no damage), for single-target shapes
  playerOnRay(p, x, y, ux, uy, range, width = 18) {
    let best = null;
    for (const q of this.game.hostilesOf(p)) {
      const rx = q.s.x - x, ry = q.s.y - 18 - y, along = rx * ux + ry * uy;
      if (along < 0 || along > range || Math.abs(rx * uy - ry * ux) > width) continue;
      if (!best || along < best.dist) best = { q, dist: along };
    }
    return best;
  }

  // ---- rune skills (elemental, any class) ------------------------------------------
  useRune(p, key, ax, ay) {
    const g = this.game;
    const R = RUNES[key];
    if (!R || p.dead || !(p.prog.runes || []).includes(key) || p.prog.level < R.level) return;
    if (p.st?.silence > now() || p.st?.freeze > now()) return this.game.send(p, { t: 'toast', m: 'You can\u2019t cast right now!', bad: true });
    p.runeCd ||= {};
    const t = now();
    if ((p.runeCd[key] || 0) > t + 80) return;
    if (g.playerSafe(p)) return g.send(p, { t: 'toast', m: 'No fighting in the village.', bad: true });
    const cost = g.freeMana ? 0 : runeMana(key); // freeMana: test harness only
    if ((p.mana || 0) < cost) return g.send(p, { t: 'toast', m: `Not enough mana (${R.name} needs ${cost}).`, bad: true, mana: 1 });
    p.mana -= cost;
    g.stats(p);
    const rr = Math.max(1, rank(p.prog, key)); // rune rank 1–3
    const cd = R.cd * 1000 * (p.prog.cls === 'mage' ? 0.85 : 1) * (1 - 0.06 * rank(p.prog, 'm_flow')) * (1 - 0.08 * (rr - 1));
    p.runeCd[key] = t + cd;
    g.send(p, { t: 'skillCd', k: `r_${key}`, cd });
    const ox = p.s.x, oy = p.s.y - 18;
    let dx = (Number(ax) || ox) - ox, dy = (Number(ay) || oy) - oy;
    let dist = Math.hypot(dx, dy) || 1;
    if (Math.abs(dx) > Math.abs(dy)) p.s.face = dx < 0 ? 1 : 2; else p.s.face = dy < 0 ? 3 : 0;
    const ux = dx / dist, uy = dy / dist;
    if (R.range && dist > R.range) { dist = R.range; }
    const tx = ox + ux * dist, ty = oy + uy * dist;
    const sc = runeScale(key);
    const dmg = (sc === 'str' ? p.der.damage : sc === 'agi' ? (p.der.finesse ?? p.der.damage) : p.der.spell) * (R.mult || 1) * p.der.skillMult * masteryMult(p, R.el) * (1 + 0.2 * (rr - 1));
    const crit = p.der.crit;
    const st = treeOpts(p, R.el, { el: R.el, pid: p.id, burn: R.burn, chill: R.chill, shock: R.shock, poison: R.poison, curse: R.curse, freeze: R.freeze, root: R.root, silence: R.silence, fear: R.fear, blind: R.blind });
    const hit = (list) => g.creepHits(p, list);
    const fx = (extra) => g.broadcastNear(p, { t: 'rfx', k: key, s: R.shape, el: R.el, id: p.id, x: Math.round(ox), y: Math.round(oy), f: p.s.face, ...extra });
    const cr = this.targets(p);
    const pv = (q, d, extra = {}) => g.pvpHit(p, q, d, { ...st, crit, ...extra });
    switch (R.shape) {
      case 'bolt': {
        const f = cr.firstOnRay(ox, oy, ux, uy, R.range);
        const pq = this.playerOnRay(p, ox, oy, ux, uy, R.range);
        const usePlayer = pq && (!f || pq.dist < f.dist);
        const len = usePlayer ? pq.dist : f ? f.dist : R.range;
        fx({ ax: Math.round(ox + ux * len), ay: Math.round(oy + uy * len), hit: f || pq ? 1 : 0 });
        if (usePlayer) pv(pq.q, dmg);
        else if (f) hit([cr.damage(f.c, dmg, t, crit, ox, oy, p.id, { knock: 160, ...st })]);
        break;
      }
      case 'pierce': {
        const hits = [];
        for (const c of [...cr.list.values()]) {
          const rx = c.x - ox, ry = c.y - 10 - oy, along = rx * ux + ry * uy;
          if (along < 0 || along > R.range || Math.abs(rx * uy - ry * ux) > 20) continue;
          hits.push(cr.damage(c, dmg, t, crit, ox, oy, p.id, { knock: 120, ...st }));
        }
        g.pvpRay(p, ox, oy, ux, uy, R.range, dmg, { ...st, crit }, { pierce: true, width: 20 });
        fx({ ax: Math.round(ox + ux * R.range), ay: Math.round(oy + uy * R.range) });
        hit(hits);
        break;
      }
      case 'chain': {
        // creeps and hostile players are all fair game for the bolt to jump to
        const all = () => [...[...cr.list.values()].map((c) => ({ x: c.x, y: c.y - 14, c })), ...g.hostilesOf(p).map((q) => ({ x: q.s.x, y: q.s.y - 20, q }))];
        const key2 = (o) => (o.c ? `c${o.c.id}` : `p${o.q.id}`);
        const f = cr.firstOnRay(ox, oy, ux, uy, R.range), pq = this.playerOnRay(p, ox, oy, ux, uy, R.range);
        let cur = pq && (!f || pq.dist < f.dist) ? { x: pq.q.s.x, y: pq.q.s.y - 20, q: pq.q } : f ? { x: f.c.x, y: f.c.y - 14, c: f.c } : null;
        if (!cur) { let bd = 90; for (const o of all()) { const d = Math.hypot(o.x - tx, o.y - ty); if (d < bd) { bd = d; cur = o; } } }
        const pts = [[Math.round(ox), Math.round(oy)]];
        const seen = new Set();
        let m = 1;
        const hits = [];
        const jumps = R.jumps + rank(p.prog, 'conductor');
        for (let j = 0; cur && j <= jumps; j++) {
          seen.add(key2(cur));
          pts.push([Math.round(cur.x), Math.round(cur.y)]);
          if (cur.c) hits.push(cr.damage(cur.c, dmg * m, t, crit, ox, oy, p.id, { knock: 60, ...st }));
          else pv(cur.q, dmg * m);
          m *= 0.85;
          let next = null, bd = 170;
          for (const o of all()) { if (seen.has(key2(o))) continue; const d = Math.hypot(o.x - cur.x, o.y - cur.y); if (d < bd) { bd = d; next = o; } }
          cur = next;
        }
        if (pts.length === 1) pts.push([Math.round(tx), Math.round(ty)]);
        fx({ pts });
        hit(hits);
        break;
      }
      case 'vortex': {
        // drag everything in range into one spot, then freeze / hold it there
        const cx = R.self ? ox : tx, cy = R.self ? oy + 8 : ty;
        const cr2 = g.creeps;
        for (const c of cr2.list.values()) {
          if (CREEPS[c.kind]?.worldBoss || Math.hypot(c.x - cx, c.y - cy) > R.r) continue;
          const def = CREEPS[c.kind];
          const steps = 12;
          for (let i = 0; i < steps; i++) {
            const dx = cx - c.x, dy = cy - c.y, d = Math.hypot(dx, dy);
            if (d < 22) break;
            if (!cr2.move(c, (dx / d) * (d - 18) / (steps - i), (dy / d) * (d - 18) / (steps - i), { ...def, fly: def.fly })) break;
          }
          c.angry = true;
        }
        fx({ r: R.r, tx: Math.round(cx), ty: Math.round(cy) });
        hit(cr.area(cx, cy, 70, dmg, t, crit, st));
        break;
      }
      case 'nova':
        fx({ r: R.r });
        hit(cr.area(ox, oy + 8, R.r, dmg, t, crit, st));
        break;
      case 'mend': {
        // you and the players around you; inside an arena (where players fight) only your party
        const pvp = g.inArena(p);
        const healed = [];
        for (const q of g.players.values()) {
          if (q.dead || q.rift !== p.rift || Math.hypot(q.s.x - ox, q.s.y - oy) > R.r) continue;
          if (q !== p && (pvp || g.inArena(q)) && !(p.party && q.party === p.party)) continue;
          const amt = Math.round(q.maxHp * R.pct + dmg);
          const before = q.hp; q.hp = Math.min(q.maxHp, q.hp + amt);
          if (q.hp > before) { healed.push(q.id); g.stats(q); g.send(q, { t: 'healed', n: Math.round(q.hp - before), by: q === p ? null : p.name }); }
        }
        fx({ r: R.r, ids: healed });
        break;
      }
      case 'field': {
        const hits = [];
        for (const c of [...cr.list.values()]) {
          if (Math.hypot(c.x - ox, c.y - 8 - oy) > R.r) continue;
          const pct = c.bossKey ? R.bossPct : R.pct;
          hits.push(cr.damage(c, c.hp * pct, t, 0, ox, oy, p.id, { knock: 0, shock: R.shock }));
        }
        for (const q of g.hostilesOf(p)) if (Math.hypot(q.s.x - ox, q.s.y - 10 - oy) <= R.r) g.pvpHit(p, q, q.hp * 0.2 / 0.6 * 0.6, { shock: R.shock, crit: 0 });
        fx({ r: R.r });
        hit(hits);
        break;
      }
      case 'line': {
        const seen = new Map();
        const n = Math.round(R.len / 36);
        for (let j = 1; j <= n; j++) {
          const sx = ox + ux * j * 36, sy = oy + 10 + uy * j * 36;
          for (const c of cr.list.values()) if (!seen.has(c.id) && Math.hypot(c.x - sx, c.y - 8 - sy) < 34) seen.set(c.id, c);
        }
        fx({ ax: Math.round(ox + ux * R.len), ay: Math.round(oy + 10 + uy * R.len), n });
        hit([...seen.values()].map((c) => cr.damage(c, dmg, t, crit, ox, oy, p.id, st)));
        for (const q of g.hostilesOf(p)) for (let j = 1; j <= n; j++) if (Math.hypot(q.s.x - (ox + ux * j * 36), q.s.y - 10 - (oy + 10 + uy * j * 36)) < 34) { pv(q, dmg); break; }
        break;
      }
      case 'smite':
        fx({ ax: Math.round(tx), ay: Math.round(ty + 10), r: R.r });
        this.pending.push({ at: t + 250, pid: p.id, fn: (q) => hit(cr.area(tx, ty + 10, R.r, dmg, now(), crit, { ...st, stun: 0.6 })) });
        if (rank(p.prog, 'wrath')) {
          const near = [...cr.list.values()].filter((c) => Math.hypot(c.x - tx, c.y - ty) < 220 && Math.hypot(c.x - tx, c.y - ty) > R.r).slice(0, 2);
          for (const c of near) {
            g.broadcastNear(p, { t: 'rfx', k: key, s: 'smite', el: 'holy', id: p.id, x: Math.round(ox), y: Math.round(oy), ax: Math.round(c.x), ay: Math.round(c.y), r: R.r });
            this.pending.push({ at: t + 400, pid: p.id, fn: () => hit(cr.area(c.x, c.y, R.r, dmg * 0.8, now(), crit, st)) });
          }
        }
        break;
      case 'beam': {
        let tgt = cr.firstOnRay(ox, oy, ux, uy, R.range)?.c;
        const pq = this.playerOnRay(p, ox, oy, ux, uy, R.range);
        if (pq && (!tgt || pq.dist < Math.hypot(tgt.x - ox, tgt.y - oy))) {
          fx({ pid2: pq.q.id, ax: Math.round(pq.q.s.x), ay: Math.round(pq.q.s.y - 20) });
          const r2 = pv(pq.q, dmg);
          if (r2) { p.hp = Math.min(p.maxHp, p.hp + r2.amount * R.heal); g.stats(p); }
          break;
        }
        if (!tgt) { let bd = 100; for (const c of cr.list.values()) { const d = Math.hypot(c.x - tx, c.y - ty); if (d < bd) { bd = d; tgt = c; } } }
        if (!tgt) { fx({ ax: Math.round(tx), ay: Math.round(ty), miss: 1 }); break; }
        fx({ cid: tgt.id, ax: Math.round(tgt.x), ay: Math.round(tgt.y - 16) });
        const h = cr.damage(tgt, dmg, t, crit, ox, oy, p.id, { knock: 0, ...st });
        p.hp = Math.min(p.maxHp, p.hp + h.amount * R.heal);
        g.stats(p);
        hit([h]);
        break;
      }
      case 'detonate': {
        const hits = [], pops = [];
        for (const c of [...cr.list.values()]) {
          if (Math.hypot(c.x - ox, c.y - oy) > R.r || !(c.st?.poison?.until > t)) continue;
          const stacks = c.st.poison.stacks;
          delete c.st.poison;
          pops.push([Math.round(c.x), Math.round(c.y - 12), stacks]);
          for (const o of [...cr.list.values()]) if (Math.hypot(o.x - c.x, o.y - c.y) < 50 + stacks * 8) hits.push(cr.damage(o, dmg * (0.6 + stacks * 0.5), t, crit, c.x, c.y, p.id, { el: 'poison', poison: o === c ? 0 : 1 }));
        }
        for (const q of g.hostilesOf(p)) {
          if (Math.hypot(q.s.x - ox, q.s.y - oy) > R.r || !(q.st?.poison?.until > t)) continue;
          const stacks = q.st.poison.stacks; delete q.st.poison; g.sendStatus(q);
          pops.push([Math.round(q.s.x), Math.round(q.s.y - 20), stacks]);
          pv(q, dmg * (0.6 + stacks * 0.5), { el: 'poison' });
        }
        fx({ pops });
        hit(hits);
        break;
      }
      case 'ground': {
        const cx = R.self ? ox : tx, cy = R.self ? oy + 10 : ty + 10;
        fx({ ax: Math.round(cx), ay: Math.round(cy), r: R.r, dur: R.dur });
        this.zones.push({ pid: p.id, x: cx, y: cy, r: R.r, until: t + R.dur * 1000, next: t + 200, every: 500, dmg, st, heal: R.heal, follow: R.self });
        break;
      }
      case 'orb':
        fx({ ax: Math.round(tx), ay: Math.round(ty), dur: R.dur, r: R.r });
        this.zones.push({ pid: p.id, x: ox, y: oy, from: [ox, oy], to: [tx, ty], start: t, r: R.r, until: t + R.dur * 1000, next: t, every: 200, dmg, st });
        break;
      case 'imbue':
        p.imbue = { el: R.el, until: t + R.dur * 1000, mult: R.mult, burn: R.burn, poison: R.poison };
        fx({ dur: R.dur });
        break;
      case 'shield':
        p.guardUntil = t + R.dur * 1000; p.guardAmt = R.guard; p.buffEnd = Math.max(p.buffEnd || 0, p.guardUntil);
        if (R.chillBack) p.frostArmorUntil = p.guardUntil;
        g.gearChanged(p);
        fx({ dur: R.dur });
        break;
      case 'step': {
        const sx = ox + ux * Math.min(dist, R.range), sy = p.s.y + uy * Math.min(dist, R.range);
        if (g.world.solid(Math.floor(sx / TILE), Math.floor(sy / TILE))) return g.send(p, { t: 'toast', m: 'Can\u2019t step there.', bad: true });
        fx({ ax: Math.round(sx), ay: Math.round(sy) });
        p.s.x = sx; p.s.y = sy;
        p.stepCrit = true;
        g.send(p, { t: 'teleport', x: sx, y: sy });
        break;
      }
      case 'missiles': {
        const targets = [...[...cr.list.values()], ...g.hostilesOf(p).map((q) => ({ x: q.s.x, y: q.s.y - 6, q, id: `p${q.id}` }))].filter((c) => Math.hypot(c.x - ox, c.y - oy) < R.range).sort((a, b) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(b.x - tx, b.y - ty)).slice(0, R.n);
        const pts = [];
        for (let j = 0; j < R.n; j++) {
          const c = targets[j % Math.max(1, targets.length)];
          if (!c) { pts.push([Math.round(tx + (Math.random() - 0.5) * 60), Math.round(ty + (Math.random() - 0.5) * 60)]); continue; }
          pts.push([Math.round(c.x), Math.round(c.y - 14)]);
          this.pending.push({ at: t + 250 + j * 70, pid: p.id, fn: (q) => { if (c.q) g.pvpHit(q, c.q, dmg, { crit, el: 'arcane' }); else if (cr.list.has(c.id)) hit([cr.damage(c, dmg, now(), crit, ox, oy, q.id, { knock: 80 })]); } });
        }
        fx({ pts });
        break;
      }
      case 'storm': {
        fx({ ax: Math.round(tx), ay: Math.round(ty + 10), r: R.r, n: R.strikes });
        for (let j = 0; j < R.strikes; j++) this.pending.push({ at: t + 200 + j * 150, pid: p.id, fn: (q) => {
          const inside = [...[...cr.list.values()], ...g.hostilesOf(q).map((h) => ({ x: h.s.x, y: h.s.y }))].filter((c) => Math.hypot(c.x - tx, c.y - ty - 10) < R.r);
          const c = inside[Math.floor(Math.random() * inside.length)];
          const sx = c ? c.x : tx + (Math.random() - 0.5) * R.r, sy = c ? c.y : ty + 10 + (Math.random() - 0.5) * R.r;
          g.broadcastNear(q, { t: 'rfx', k: key, s: 'strike', el: 'shock', x: Math.round(sx), y: Math.round(sy) });
          hit(cr.area(sx, sy, 40, dmg, now(), crit, st));
        } });
        break;
      }
    }
  }

  // passive auras tick twice a second
  stepAuras(t) {
    const g = this.game, cr = g.creeps;
    for (const p of g.players.values()) {
      if (p.dead || !p.auras?.length || g.playerSafe(p) || (p.auraNext || 0) > t) continue;
      // aura damage is quiet: no hit sound or screen shake for the owner
      const quietHits = (list) => g.creepHits(p, list.map((h) => { if (h) h.quiet = 1; return h; }));
      p.auraNext = t + 500;
      p.auraTick = (p.auraTick || 0) + 1;
      for (const k of p.auras) {
        const rk = rank(p.prog, k), R = auraRadius(k, rk);
        const near = [...cr.list.values()].filter((c) => Math.hypot(c.x - p.s.x, c.y - 8 - (p.s.y - 8)) < R);
        const foes = g.hostilesOf(p).filter((q) => Math.hypot(q.s.x - p.s.x, q.s.y - p.s.y) < R);
        const base = p.der.damage;
        if (foes.length) {
          if (k === 'aura_holyfire') for (const q of foes) g.pvpHit(p, q, base * (0.12 + 0.06 * rk), { el: 'fire', burn: 0.3, crit: 0, dot: true });
          else if (k === 'aura_venom' && p.auraTick % 3 === 0) for (const q of foes) g.pvpHit(p, q, base * 0.05, { el: 'poison', poison: 1, crit: 0, dot: true });
          else if (k === 'aura_veil' || k === 'aura_frost') for (const q of foes) { q.st ||= {}; const key3 = k === 'aura_veil' ? 'blind' : 'chill'; const had = q.st[key3] > t; q.st[key3] = Math.max(q.st[key3] || 0, t + 1200); if (!had) { if (key3 === 'chill') g.recompute(q); g.sendStatus(q); } }
          else if (k === 'aura_static' && p.auraTick % 2 === 0 && !near.length) {
            const q = foes[Math.floor(Math.random() * foes.length)];
            g.broadcastNear(p, { t: 'rfx', k: 'aura_static', s: 'chain', el: 'shock', id: p.id, x: Math.round(p.s.x), y: Math.round(p.s.y - 20), pts: [[Math.round(p.s.x), Math.round(p.s.y - 20)], [Math.round(q.s.x), Math.round(q.s.y - 20)]] });
            g.pvpHit(p, q, base * (0.4 + 0.2 * rk), { el: 'shock', shock: 2, crit: p.der.crit });
          }
        }
        if (!near.length) continue;
        if (k === 'aura_holyfire') quietHits(near.map((c) => cr.damage(c, base * (0.12 + 0.06 * rk), t, 0, p.s.x, p.s.y, p.id, { el: 'fire', burn: 0.3, knock: 0 })));
        else if (k === 'aura_venom' && p.auraTick % 3 === 0) quietHits(near.map((c) => cr.damage(c, base * 0.05, t, 0, p.s.x, p.s.y, p.id, { el: 'poison', poison: rk, maxStacks: 5 + rank(p.prog, 'virulence'), knock: 0 })));
        else if (k === 'aura_veil') for (const c of near) { c.st ||= {}; c.st.blind = Math.max(c.st.blind || 0, t + 1200); }
        else if (k === 'aura_frost') for (const c of near) { c.st ||= {}; c.st.chill = Math.max(c.st.chill || 0, t + 1200); }
        else if (k === 'aura_static' && p.auraTick % 2 === 0) {
          const c = near[Math.floor(Math.random() * near.length)];
          g.broadcastNear(p, { t: 'rfx', k: 'aura_static', s: 'chain', el: 'shock', id: p.id, x: Math.round(p.s.x), y: Math.round(p.s.y - 20), pts: [[Math.round(p.s.x), Math.round(p.s.y - 20)], [Math.round(c.x), Math.round(c.y - 14)]] });
          quietHits([cr.damage(c, base * (0.4 + 0.2 * rk), t, p.der.crit, p.s.x, p.s.y, p.id, { el: 'shock', shock: 2, knock: 0 })]);
        }
      }
    }
  }

  stepZones(t) {
    const g = this.game;
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      const p = g.players.get(z.pid);
      if (!p || t > z.until) { this.zones.splice(i, 1); continue; }
      if (z.to) { const k = Math.min(1, (t - z.start) / (z.until - z.start)); z.x = z.from[0] + (z.to[0] - z.from[0]) * k; z.y = z.from[1] + (z.to[1] - z.from[1]) * k; }
      if (z.follow) { z.x = p.s.x; z.y = p.s.y - 8; }
      if (t < z.next) continue;
      z.next = t + z.every;
      g.creepHits(p, this.targets(p).area(z.x, z.y, z.r, z.dmg, t, p.der.crit * 0.5, { ...z.st, knock: 0 }));
      if (z.heal && !p.dead) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * z.heal); g.stats(p); }
    }
  }

  // called every tick
  step() {
    const t = now();
    if (this.zones.length) this.stepZones(t);
    this.stepAuras(t);
    if (this.pending.length) {
      const due = this.pending.filter((e) => e.at <= t);
      this.pending = this.pending.filter((e) => e.at > t);
      for (const e of due) { const p = this.game.players.get(e.pid); if (p && !p.dead) e.fn(p); }
    }
    for (const p of this.game.players.values()) {
      if (p.buffEnd && t >= p.buffEnd) { p.buffEnd = 0; this.game.gearChanged(p); }
    }
  }

  use(p, idx, ax, ay) {
    const g = this.game;
    if (p.dead || !p.prog.cls) return;
    if (p.st?.silence > now() || p.st?.freeze > now()) return this.game.send(p, { t: 'toast', m: 'You can\u2019t cast right now!', bad: true });
    const list = skillsFor(p.prog.cls, p.prog.level);
    const s = CLASSES[p.prog.cls].skills[idx];
    if (!s || !list.includes(s)) return;
    if (rank(p.prog, `cls_${s.key}`) < 1) return g.send(p, { t: 'toast', m: `Learn ${s.name} in the skill tree first (T).`, bad: true });
    p.skillCd ||= {};
    const t = now();
    if ((p.skillCd[s.key] || 0) > t + 80) return;
    if (g.playerSafe(p) && !['rally', 'mark'].includes(s.key)) return g.send(p, { t: 'toast', m: 'No fighting in the village.', bad: true });
    const cost = g.freeMana ? 0 : skillMana(s);
    if ((p.mana || 0) < cost) return g.send(p, { t: 'toast', m: `Not enough mana (${s.name} needs ${cost}).`, bad: true, mana: 1 });
    p.mana -= cost;
    g.stats(p);
    const rk = Math.max(0, rank(p.prog, `cls_${s.key}`) - 1); // rank 1 = learned; ranks 2–3 add power
    // most skills cool down 8% faster per upgrade; some (Arrow Volley) lose whole seconds
    const cd = (s.cdRank ? Math.max(1, cooldownOf(p.prog.cls, s) - s.cdRank * rk) : cooldownOf(p.prog.cls, s) * (1 - 0.08 * rk)) * 1000;
    p.skillCd[s.key] = t + cd;
    g.send(p, { t: 'skillCd', k: s.key, cd });
    // aim: clamp to range
    const ox = p.s.x, oy = p.s.y - 18;
    let dx = (Number(ax) || ox) - ox, dy = (Number(ay) || oy) - oy;
    let dist = Math.hypot(dx, dy) || 1;
    if (Math.abs(dx) > Math.abs(dy)) p.s.face = dx < 0 ? 1 : 2; else p.s.face = dy < 0 ? 3 : 0;
    const range = s.range || 0;
    if (range && dist > range) { dx *= range / dist; dy *= range / dist; dist = range; }
    const tx = ox + dx, ty = oy + dy;
    const dmg = (classScale(p.prog.cls) === 'int' ? p.der.spell : p.der.damage) * (s.mult || 1) * p.der.skillMult * (1 + 0.15 * rk) * masteryMult(p, SKILL_EL[s.key]);
    const crit = p.der.crit;
    const fx = (extra) => g.broadcastNear(p, { t: 'fx', k: s.key, id: p.id, x: ox, y: oy, f: p.s.face, ...extra });
    const EL = treeOpts(p, SKILL_EL[s.key], { el: SKILL_EL[s.key], pid: p.id });
    const T = this.targets(p);
    const area = (x, y, r, opts = {}) => g.creepHits(p, T.area(x, y, r, dmg, t, crit, { ...EL, ...opts }));
    switch (s.key) {
      case 'whirlwind': fx({ r: s.radius }); area(ox, oy + 4, s.radius); break;
      case 'quake': fx({ r: s.radius }); area(ox, oy + 10, s.radius, { stun: s.stun }); break;
      case 'nova': fx({ r: s.radius }); area(ox, oy + 8, s.radius, { freeze: s.freeze }); break;
      case 'rally': {
        const allies = [p, ...g.partyMembers(p).filter((q) => q !== p && !q.dead && Math.hypot(q.s.x - ox, q.s.y - p.s.y) < s.radius)];
        for (const q of allies) {
          q.hp = Math.min(q.maxHp, q.hp + q.maxHp * s.heal);
          q.guardUntil = t + s.dur * 1000; q.guardAmt = s.guard; q.buffEnd = Math.max(q.buffEnd || 0, q.guardUntil);
          g.gearChanged(q);
          g.broadcastNear(q, { t: 'fx', k: 'guard', id: q.id, x: q.s.x, y: q.s.y, dur: s.dur });
        }
        fx({ r: s.radius, n: allies.length });
        break;
      }
      case 'mark':
        p.markUntil = t + s.dur * 1000; p.buffEnd = Math.max(p.buffEnd || 0, p.markUntil);
        g.gearChanged(p);
        fx({ dur: s.dur });
        break;
      case 'volley': {
        const base = Math.atan2(dy, dx);
        const shots = [];
        for (let i = 0; i < s.arrows; i++) {
          const a = base + (i - (s.arrows - 1) / 2) * (s.spread / (s.arrows - 1));
          const hit = T.ray(ox, oy, Math.cos(a), Math.sin(a), s.range, dmg, t, crit);
          shots.push([Math.round(Math.cos(a) * 1000) / 1000, Math.round(Math.sin(a) * 1000) / 1000, hit ? Math.round(hit.dist) : s.range]);
          if (hit) g.creepHits(p, [hit]);
        }
        fx({ shots });
        break;
      }
      case 'fireball': {
        // flies to the aim point, or the first creep in the way
        const ux = dx / dist, uy = dy / dist;
        const first = g.creeps.firstOnRay(ox, oy, ux, uy, dist);
        const len = first ? first.dist : dist;
        const ex = ox + ux * len, ey = oy + uy * len;
        const at = t + (len / 520) * 1000;
        fx({ ax: ex, ay: ey, r: s.radius });
        this.pending.push({ at, pid: p.id, fn: (q) => g.creepHits(q, T.area(ex, ey, s.radius, dmg, now(), crit, { ...EL, burn: 0.3 })) });
        break;
      }
      case 'meteor':
        fx({ ax: tx, ay: ty, r: s.radius, d: s.delay });
        this.pending.push({ at: t + s.delay * 1000, pid: p.id, fn: (q) => g.creepHits(q, T.area(tx, ty, s.radius, dmg, now(), crit, { ...EL, stun: 1, burn: 0.5 })) });
        break;
      case 'judgement': {
        const ang = Math.atan2(dy, dx);
        fx({ ang, len: s.len, arc: s.arc });
        const hits = [];
        for (const c of [...g.creeps.list.values()]) {
          const rx = c.x - ox, ry = c.y - 8 - oy, d = Math.hypot(rx, ry);
          if (d > s.len) continue;
          if (d > 16 && Math.acos(Math.max(-1, Math.min(1, (rx * Math.cos(ang) + ry * Math.sin(ang)) / d))) > s.arc / 2) continue;
          hits.push(g.creeps.damage(c, dmg, t, crit, ox, oy, p.id, { ...EL, stun: s.stun }));
        }
        g.creepHits(p, hits);
        g.pvpCone(p, ox, oy, ang, s.arc, s.len, dmg, { ...EL, stun: s.stun, crit });
        break;
      }
      case 'storm': {
        const shots = [];
        for (let w = 0; w < 2; w++) for (let i = 0; i < s.arrows; i++) {
          const a = (i / s.arrows) * Math.PI * 2 + w * (Math.PI / s.arrows);
          const ux = Math.cos(a), uy = Math.sin(a);
          if (w === 0) { const hit = T.ray(ox, oy, ux, uy, s.range, dmg, t, crit); shots.push([Math.round(ux * 1000) / 1000, Math.round(uy * 1000) / 1000, hit ? Math.round(hit.dist) : s.range]); if (hit) g.creepHits(p, [hit]); }
          else this.pending.push({ at: t + 350, pid: p.id, fn: (q) => { const hit = T.ray(q.s.x, q.s.y - 18, ux, uy, s.range, dmg, now(), crit); if (hit) g.creepHits(q, [hit]); } });
        }
        fx({ shots, twice: 1 });
        break;
      }
      case 'blizzard':
        fx({ ax: tx, ay: ty, r: s.radius, n: s.waves });
        for (let i = 0; i < s.waves; i++) this.pending.push({ at: t + 300 + i * 380, pid: p.id, fn: (q) => g.creepHits(q, T.area(tx, ty, s.radius, dmg, now(), crit, { ...EL, freeze: s.freeze, chill: 2 })) });
        break;
      case 'rain':
        fx({ ax: tx, ay: ty, r: s.radius, n: s.waves });
        for (let i = 0; i < s.waves; i++) this.pending.push({ at: t + 250 + i * 320, pid: p.id, fn: (q) => g.creepHits(q, T.area(tx, ty, s.radius, dmg, now(), crit)) });
        break;
    }
  }
}
