// Spell mechanics shared by monsters and world bosses. Everything dangerous is
// either a telegraphed hazard or a dodgeable projectile (see Creeps.hazard/shoot).
import { CREEPS, TILE } from '../shared/catalog.js';
import { SPELLS } from '../shared/spells.js';

const rand = (a, b) => a + Math.random() * (b - a);

// a: spell/ability definition ({ mech | t, ...params }). ctx: { target, players, dmg, src, fly, el }
// Returns how long (ms) the caster should stay busy.
export function cast(cr, c, a, ctx) {
  const mech = a.mech || a.t;
  const { target, players } = ctx;
  const el = a.el || ctx.el;
  const col = el && el !== 'self' ? el : undefined;
  const dmg = ctx.dmg * (a.mult || 1);
  const base = { cid: c.id, src: ctx.src, col, status: a.status };
  const tx = target ? target.s.x : c.x, ty = target ? target.s.y - 10 : c.y;
  const ang = Math.atan2(ty - c.y, tx - c.x);
  const now = Date.now();
  switch (mech) {
    case 'proj':
      cr.shoot(c.x, c.y - 22, ang, a.speed, a.kind, dmg, ctx.src, c.id, { life: a.life || (a.range * 1.5) / a.speed, explode: a.explode, col, status: a.status });
      return 300;
    case 'volley':
      for (let i = 0; i < a.n; i++) {
        const an = ang + (i - (a.n - 1) / 2) * (a.spread / Math.max(1, a.n - 1));
        cr.shoot(c.x, c.y - 24, an, a.speed, a.kind, dmg, ctx.src, c.id, { life: a.life, col });
      }
      return 300;
    case 'nova':
      for (let i = 0; i < a.n; i++) cr.shoot(c.x, c.y - 18, (i / a.n) * Math.PI * 2 + rand(0, 0.3), a.speed, a.kind, dmg, ctx.src, c.id, { life: 2, col });
      cr.fx.push({ t: 'novafx', x: Math.round(c.x), y: Math.round(c.y), col });
      return 300;
    case 'spiral': {
      const waves = 6, per = Math.ceil(a.n / waves), off = Math.random() * Math.PI;
      for (let w = 0; w < waves; w++) {
        setTimeout(() => {
          if (!cr.list.has(c.id)) return;
          for (let i = 0; i < per; i++) cr.shoot(c.x, c.y - 24, off + w * 0.35 + (i / per) * Math.PI * 2, a.speed, a.kind, dmg, ctx.src, c.id, { life: 2.6, col });
        }, (w / waves) * a.dur * 1000);
      }
      return a.dur * 700;
    }
    case 'slam': cr.hazard({ ...base, shape: 'circle', x: tx, y: ty, r: a.r, delay: a.delay, dmg }); return 200;
    case 'strike': {
      const h = cr.hazard({ ...base, shape: 'circle', x: tx, y: ty, r: a.r, delay: a.delay, dmg });
      cr.fx.push({ t: 'fall', k: a.fall, x: Math.round(h.x), y: Math.round(h.y), d: a.delay, col });
      return 200;
    }
    case 'ring': cr.hazard({ ...base, shape: 'circle', x: c.x, y: c.y, r: a.r, inner: a.inner || 0, delay: a.delay, dmg }); return a.delay * 1000;
    case 'cone': cr.hazard({ ...base, shape: 'cone', x: c.x, y: c.y, ang, arc: a.arc, len: a.len, delay: a.delay, dmg }); return a.delay * 1000;
    case 'rain': {
      const spots = (players || []).filter((p) => !p.dead && Math.hypot(p.s.x - c.x, p.s.y - c.y) < 420).map((p) => [p.s.x, p.s.y - 10]);
      while (spots.length < a.n) spots.push([tx + rand(-130, 130), ty + rand(-100, 100)]);
      for (const [x, y] of spots.slice(0, a.n)) cr.hazard({ ...base, shape: 'circle', x: x + rand(-18, 18), y: y + rand(-12, 12), r: a.r, delay: a.delay + rand(0, 0.45), dmg });
      return 300;
    }
    case 'line': {
      const ux = Math.cos(ang), uy = Math.sin(ang);
      for (let i = 0; i < a.n; i++) cr.hazard({ ...base, shape: 'circle', x: c.x + ux * a.step * (i + 1), y: c.y + uy * a.step * (i + 1), r: a.r, delay: a.delay + i * 0.07, dmg, spike: 1 });
      return 300;
    }
    case 'pool':
      cr.hazard({ ...base, shape: 'circle', x: tx, y: ty, r: a.r, delay: a.delay, dmg, dur: a.dur });
      return 200;
    case 'chain': {
      const h = cr.hazard({ ...base, shape: 'circle', x: tx, y: ty, r: a.r, delay: a.delay, dmg });
      h.after = () => {
        const pts = [[Math.round(c.x), Math.round(c.y - 24)], [Math.round(h.x), Math.round(h.y)]];
        // bounce to other players nearby
        let from = { x: h.x, y: h.y };
        const hit = new Set([target?.id]);
        for (let b = 0; b < (a.bounces || 0); b++) {
          const next = (players || []).find((p) => !p.dead && !hit.has(p.id) && Math.hypot(p.s.x - from.x, p.s.y - from.y) < 160);
          if (!next) break;
          hit.add(next.id);
          cr.pendingStrikes.push({ pid: next.id, dmg: dmg * 0.7, cid: c.id, src: ctx.src });
          from = { x: next.s.x, y: next.s.y - 16 };
          pts.push([Math.round(from.x), Math.round(from.y)]);
        }
        cr.fx.push({ t: 'zap', x: pts[0][0], y: pts[0][1], pts, col });
      };
      return 200;
    }
    case 'beam': {
      const h = cr.hazard({ ...base, shape: 'circle', x: tx, y: ty, r: a.r, delay: a.delay, dmg });
      cr.fx.push({ t: 'beamfx', id: c.id, x: Math.round(c.x), y: Math.round(c.y), pid: target?.id, d: a.delay + 0.3, col });
      h.after = () => { if (cr.list.has(c.id)) c.hp = Math.min(c.maxHp, c.hp + dmg * (a.heal || 0)); };
      return a.delay * 1000;
    }
    case 'summon': {
      const kind = a.kind === 'self' ? c.kind : Array.isArray(a.kind) ? a.kind[Math.floor(Math.random() * a.kind.length)] : a.kind;
      let n = 0;
      for (const m of cr.list.values()) if (m.summoner === c.id) n++;
      const cap = a.max || 10;
      for (let i = 0; i < Math.min(a.n, cap - n); i++) {
        const an = Math.random() * Math.PI * 2, r = rand(40, 90);
        const m = cr.spawn(kind, Math.floor((c.x + Math.cos(an) * r) / TILE), Math.floor((c.y + Math.sin(an) * r) / TILE), false, { minion: true });
        m.x = c.x + Math.cos(an) * r; m.y = c.y + Math.sin(an) * r; m.hx = m.x; m.hy = m.y;
        m.summoner = c.id; m.angry = true; m.xp = Math.round(m.xp * 0.3);
        if (target) { m.target = target.id; m.state = 'chase'; }
        // minions of casters can cast too
        if (c.spells?.length && Math.random() < 0.5) m.spells = [c.spells[Math.floor(Math.random() * c.spells.length)]].filter((k) => SPELLS[k] && SPELLS[k].mech !== 'summon');
        cr.fx.push({ t: 'summon', x: Math.round(m.x), y: Math.round(m.y), col });
      }
      return 600;
    }
    case 'buff': {
      const allies = [...cr.list.values()].filter((m) => Math.hypot(m.x - c.x, m.y - c.y) < a.r && !CREEPS[m.kind].noBuff);
      const ids = [];
      for (const m of allies) {
        if (a.buff === 'heal') { if (m.hp >= m.maxHp) continue; m.hp = Math.min(m.maxHp, m.hp + m.maxHp * a.amount); }
        else if (a.buff === 'haste') m.hasteUntil = now + a.dur * 1000;
        else if (a.buff === 'shield') m.shieldUntil = now + a.dur * 1000;
        else if (a.buff === 'might') { m.baseDmg ??= m.dmg; m.dmg = Math.round(m.baseDmg * 1.4); m.mightUntil = now + a.dur * 1000; }
        ids.push(m.id);
        if (ids.length >= 8) break;
      }
      cr.fx.push({ t: 'buff', k: a.buff, id: c.id, x: Math.round(c.x), y: Math.round(c.y), ids, col });
      return 300;
    }
    case 'blink': {
      if (!target) return 0;
      cr.fx.push({ t: 'blink', x: Math.round(c.x), y: Math.round(c.y), col });
      const an = Math.random() * Math.PI * 2, d = a.dist || 110;
      const nx = target.s.x + Math.cos(an) * d, ny = target.s.y + Math.sin(an) * d * 0.75;
      if (ctx.fly || !cr.world.solid(Math.floor(nx / TILE), Math.floor(ny / TILE))) { c.x = nx; c.y = ny; }
      cr.fx.push({ t: 'blink', x: Math.round(c.x), y: Math.round(c.y), col });
      return 200;
    }
    case 'bomb': {
      const h = cr.hazard({ ...base, shape: 'circle', x: c.x, y: c.y, r: a.r, delay: a.delay, dmg });
      c.bombing = true;
      h.after = () => cr.list.delete(c.id);
      return a.delay * 1000 + 100;
    }
    case 'leap': {
      const h = cr.hazard({ ...base, shape: 'circle', x: tx, y: ty, r: a.r, delay: a.delay, dmg });
      h.after = () => { if (cr.list.has(c.id)) { c.x = h.x; c.y = h.y + 10; } };
      cr.fx.push({ t: 'leap', id: c.id, x: Math.round(tx), y: Math.round(ty), d: a.delay });
      return a.delay * 1000 + 300;
    }
    case 'charge': {
      const h = cr.hazard({ ...base, shape: 'line', x: c.x, y: c.y, ang, len: a.len, w: a.w, delay: a.delay, dmg });
      h.after = () => {
        if (!cr.list.has(c.id)) return;
        const steps = 20, ux = Math.cos(ang) * a.len / steps, uy = Math.sin(ang) * a.len / steps;
        for (let i = 0; i < steps; i++) if (!cr.move(c, ux, uy, { fly: !!ctx.fly })) break;
        cr.fx.push({ t: 'dash', id: c.id, x: Math.round(c.x), y: Math.round(c.y) });
      };
      return a.delay * 1000 + 350;
    }
  }
  return 0;
}

// Pick a spell this creep can cast right now (or null).
export function pickSpell(cr, c, target, d) {
  if (!c.spells?.length || c.scd > 0 || c.st?.silence > Date.now()) return null;
  const ok = c.spells.map((k) => [k, SPELLS[k]]).filter(([, s]) => {
    if (!s || d > s.range) return false;
    if (s.needHurt) return [...cr.list.values()].some((m) => m.hp < m.maxHp * 0.7 && Math.hypot(m.x - c.x, m.y - c.y) < s.r);
    if (s.mech === 'buff') return [...cr.list.values()].filter((m) => m !== c && Math.hypot(m.x - c.x, m.y - c.y) < s.r).length > 0; // buffs need someone to buff
    return true;
  });
  if (!ok.length) return null;
  // healers heal first: if someone nearby is hurt, the heal wins
  const heal = ok.find(([, s]) => s.needHurt);
  if (heal) return heal[0];
  return ok[Math.floor(Math.random() * ok.length)][0];
}
