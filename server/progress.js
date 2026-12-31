// Player progression: XP, levels, combos, daily bounties, login streaks and
// exploration. State lives in users.prog (JSON) so new fields need no migration.
import { BOUNTIES, MAX_LEVEL, CLAIM_LEVEL, xpForLevel, maxHpFor } from '../shared/catalog.js';

const DAY = 86400000;
export const today = () => Math.floor(Date.now() / DAY);
const COMBO_WINDOW = 6000; // ms between kills to keep a combo alive

function hash(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Progress {
  constructor(store) { this.s = store.st; }

  load(user) {
    let p = null;
    try { p = user.prog ? JSON.parse(user.prog) : null; } catch {}
    p = { level: 1, xp: 0, xpTotal: 0, kills: {}, killsTotal: 0, deaths: 0, bestCombo: 0, explored: 0, streak: { day: 0, n: 0 }, bounties: { day: 0, list: [] }, ...(p || {}) };
    p.level = Math.max(1, Math.min(MAX_LEVEL, p.level | 0));
    p.attrs = { str: 0, agi: 0, vit: 0, luk: 0, int: 0, ...(p.attrs || {}) };
    if (p.points == null) p.points = p.level - 1;
    return p;
  }

  save(player) { this.s.setProg.run(JSON.stringify(player.prog), player.id); }

  // Called on join: roll today's bounties and update the login streak.
  // Returns { streak, bonus, fresh } (fresh = first login today).
  daily(player) {
    const p = player.prog;
    const d = today();
    let fresh = false;
    if (p.streak.day !== d) {
      fresh = true;
      p.streak = { day: d, n: p.streak.day === d - 1 ? p.streak.n + 1 : 1 };
    }
    if (p.bounties.day !== d) {
      const picks = [];
      // no building bounty before you can have a plot to build on
      const pool = BOUNTIES.filter((b) => b.kind !== 'build' || p.level >= CLAIM_LEVEL);
      for (let i = 0; i < 3 && pool.length; i++) {
        const k = Math.floor(hash(d * 7 + i, player.id) * pool.length);
        const b = pool.splice(k, 1)[0];
        const [lo, hi] = b.n;
        const need = lo + Math.floor(hash(d, player.id * 13 + i) * (hi - lo + 1));
        picks.push({ id: b.id, kind: b.kind, target: b.target, text: b.text.replace('{n}', need), need, have: 0, done: false, xp: b.xp });
      }
      p.bounties = { day: d, list: picks };
    }
    const bonus = fresh ? 25 * Math.min(p.streak.n, 7) : 0;
    return { streak: p.streak.n, bonus, fresh };
  }

  // Add XP; returns { gained, levels: [newLevel...] }
  addXp(player, amount) {
    const p = player.prog;
    amount = Math.max(0, Math.round(amount));
    p.xp += amount;
    p.xpTotal += amount;
    const levels = [];
    while (p.level < MAX_LEVEL && p.xp >= xpForLevel(p.level)) {
      p.xp -= xpForLevel(p.level);
      p.level++;
      levels.push(p.level);
    }
    if (p.level >= MAX_LEVEL) p.xp = Math.min(p.xp, xpForLevel(MAX_LEVEL));
    if (levels.length) { p.points = (p.points || 0) + levels.length; p.sp = (p.sp || 0) + levels.length; player.maxHp = maxHpFor(p.level); player.hp = player.maxHp; }
    return { gained: amount, levels };
  }

  // Kill bookkeeping: combo chain + stats. Returns combo multiplier info.
  onKill(player, kind) {
    const p = player.prog;
    const now = Date.now();
    player.combo = now - (player.comboAt || 0) < COMBO_WINDOW ? (player.combo || 0) + 1 : 1;
    player.comboAt = now;
    p.kills[kind] = (p.kills[kind] || 0) + 1;
    p.killsTotal++;
    p.bestCombo = Math.max(p.bestCombo, player.combo);
    return { combo: player.combo, mult: 1 + Math.min(player.combo - 1, 8) * 0.08 };
  }

  // Advance bounties matching an event; returns the list of bounties completed now.
  bounty(player, kind, data = {}) {
    const done = [];
    for (const b of player.prog.bounties.list) {
      if (b.done) continue;
      let inc = 0;
      if (b.kind === 'kill' && kind === 'kill' && data.kind === b.target) inc = 1;
      else if (b.kind === 'killNight' && kind === 'kill' && data.night) inc = 1;
      else if (b.kind === 'elite' && kind === 'kill' && data.elite) inc = 1;
      else if (b.kind === 'killLevel' && kind === 'kill' && data.level >= b.need) { b.have = b.need; inc = 0; b.done = true; done.push(b); continue; }
      else if (b.kind === 'combo' && kind === 'combo' && data.combo >= b.need) { b.have = b.need; b.done = true; done.push(b); continue; }
      else if (b.kind === kind && (kind === 'build' || kind === 'explore')) inc = data.n || 1;
      if (!inc) continue;
      b.have = Math.min(b.need, b.have + inc);
      if (b.have >= b.need) { b.done = true; done.push(b); }
    }
    return done;
  }

  // First visit of a chunk → true
  explore(player, cx, cy) {
    const r = this.s.explore.run(player.id, cx, cy);
    if (r.changes > 0) { player.prog.explored++; return true; }
    return false;
  }

  leaderboard() { return this.s.topLevels.all(); }
}
