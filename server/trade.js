// Player-to-player trading. One player asks, the other accepts; both put items from their
// bags and coins on the table. Any change clears both "Accept" ticks and locks accepting for a
// moment, so nobody can swap a sword for a stick at the last second. When both accept, the
// server re-checks everything and swaps it in one go (and saves both inventories right away).
import { TILE } from '../shared/catalog.js';
import { addItem, takeFromBag, BAG_SIZE } from './inventory.js';
import { BASES } from '../shared/items.js';

export const TRADE_RANGE = 6 * TILE;   // to ask / accept
const KEEP_RANGE = 10 * TILE;          // walk further apart and the trade is called off
const ASK_TTL = 30000;
const CHANGE_LOCK = 1500;              // ms after a change before accepting counts
const MAX_ITEMS = 12;

export class Trades {
  constructor(game) {
    this.game = game;
    this.list = new Map(); // id -> { id, a, b, offer: {pid: {uids, coins}}, ok: {pid: bool}, changed }
    this.seq = 1;
  }

  near(p, q, r) { return Math.hypot(p.s.x - q.s.x, p.s.y - q.s.y) <= r; }
  busy(p) { return p.trade && this.list.has(p.trade); }
  toast(p, m, bad = false) { this.game.send(p, { t: 'toast', m, bad }); }

  request(p, q) {
    const g = this.game;
    if (!q || q === p) return this.toast(p, 'No such player online.', true);
    if (q.dreaming || q.dead || p.dead) return this.toast(p, `${q.name} can’t trade right now.`, true);
    if (!this.near(p, q, TRADE_RANGE)) return this.toast(p, `Walk closer to ${q.name} to trade.`, true);
    if (this.busy(p)) return this.toast(p, 'You are already trading.', true);
    if (this.busy(q)) return this.toast(p, `${q.name} is busy trading with someone else.`, true);
    // they asked us first: open straight away
    if (q.tradeAsk?.to === p.id && Date.now() - q.tradeAsk.at < ASK_TTL) return this.open(q, p);
    p.tradeAsk = { to: q.id, at: Date.now() };
    g.send(q, { t: 'tradeAsk', from: p.id, name: p.name });
    this.toast(p, `Asked ${q.name} to trade…`);
  }

  accept(p, fromId) {
    const q = this.game.players.get(fromId);
    if (!q || q.tradeAsk?.to !== p.id || Date.now() - q.tradeAsk.at > ASK_TTL) return this.toast(p, 'That trade request expired.', true);
    if (!this.near(p, q, TRADE_RANGE)) return this.toast(p, `Walk closer to ${q.name} to trade.`, true);
    if (this.busy(p) || this.busy(q)) return this.toast(p, 'One of you is already trading.', true);
    this.open(q, p);
  }

  decline(p, fromId) {
    const q = this.game.players.get(fromId);
    if (q && q.tradeAsk?.to === p.id) { q.tradeAsk = null; this.toast(q, `${p.name} doesn’t want to trade right now.`); }
  }

  open(a, b) {
    a.tradeAsk = null; b.tradeAsk = null;
    const t = { id: this.seq++, a: a.id, b: b.id, offer: { [a.id]: { uids: [], coins: 0 }, [b.id]: { uids: [], coins: 0 } }, ok: { [a.id]: false, [b.id]: false }, changed: 0 };
    this.list.set(t.id, t);
    a.trade = t.id; b.trade = t.id;
    this.sync(t);
  }

  of(p) { const t = p.trade && this.list.get(p.trade); return t || null; }
  other(t, p) { return this.game.players.get(t.a === p.id ? t.b : t.a); }

  // what each side sees: both offers with full item data
  sync(t) {
    const g = this.game;
    for (const pid of [t.a, t.b]) {
      const me = g.players.get(pid), them = g.players.get(pid === t.a ? t.b : t.a);
      if (!me || !them) continue;
      const items = (p) => t.offer[p.id].uids.map((u) => p.inv.bag.find((x) => x.uid === u)).filter(Boolean);
      g.send(me, {
        t: 'trade', id: t.id, with: them.name, withId: them.id,
        mine: { items: items(me), coins: t.offer[me.id].coins, ok: t.ok[me.id] },
        theirs: { items: items(them), coins: t.offer[them.id].coins, ok: t.ok[them.id] },
        lockMs: Math.max(0, CHANGE_LOCK - (Date.now() - t.changed)),
      });
    }
  }

  offer(p, msg) {
    const t = this.of(p);
    if (!t) return;
    const uids = Array.isArray(msg.uids) ? [...new Set(msg.uids.filter((u) => typeof u === 'string'))].slice(0, MAX_ITEMS) : [];
    const valid = uids.filter((u) => p.inv.bag.some((x) => x.uid === u));
    const coins = Math.max(0, Math.min(p.inv.coins, Math.floor(Number(msg.coins) || 0)));
    t.offer[p.id] = { uids: valid, coins };
    t.ok[t.a] = false; t.ok[t.b] = false;
    t.changed = Date.now();
    this.sync(t);
  }

  confirm(p, v = true) {
    const t = this.of(p);
    if (!t) return;
    if (v && Date.now() - t.changed < CHANGE_LOCK) return this.toast(p, 'The offer just changed: take a look first.', true);
    t.ok[p.id] = !!v;
    if (t.ok[t.a] && t.ok[t.b]) return this.execute(t);
    this.sync(t);
  }

  cancel(p, why) {
    const t = this.of(p);
    if (!t) return;
    this.close(t, why || `${p.name} cancelled the trade.`);
  }

  close(t, msg) {
    this.list.delete(t.id);
    for (const pid of [t.a, t.b]) {
      const q = this.game.players.get(pid);
      if (!q) continue;
      q.trade = null;
      this.game.send(q, { t: 'tradeEnd', m: msg });
    }
  }

  execute(t) {
    const g = this.game;
    const A = g.players.get(t.a), B = g.players.get(t.b);
    if (!A || !B) return this.close(t, 'The trade fell through.');
    const pick = (p) => t.offer[p.id].uids.map((u) => p.inv.bag.find((x) => x.uid === u));
    const ia = pick(A), ib = pick(B);
    const ca = t.offer[A.id].coins, cb = t.offer[B.id].coins;
    if (ia.some((x) => !x) || ib.some((x) => !x) || A.inv.coins < ca || B.inv.coins < cb) return this.close(t, 'Something changed in a bag: the trade was called off.');
    // room check: items that won't stack need a free slot after the other side's items leave
    const slots = (p, give, get) => p.inv.bag.length - give.length + get.filter((it) => !(BASES[it.base]?.stack && p.inv.bag.some((x) => x.base === it.base && !give.includes(x)))).length;
    if (slots(A, ia, ib) > BAG_SIZE) return this.close(t, `${A.name}’s bag is too full for this trade.`);
    if (slots(B, ib, ia) > BAG_SIZE) return this.close(t, `${B.name}’s bag is too full for this trade.`);
    for (const it of ia) takeFromBag(A.inv, it.uid);
    for (const it of ib) takeFromBag(B.inv, it.uid);
    for (const it of ia) addItem(B.inv, it);
    for (const it of ib) addItem(A.inv, it);
    A.inv.coins += cb - ca; B.inv.coins += ca - cb;
    for (const q of [A, B]) { g.s.setInv.run(JSON.stringify(q.inv), q.id); g.sendInv(q); }
    console.log(`[trade] ${A.name} gave ${ia.map((x) => x.name || x.base).join(', ') || '-'} +${ca}c ⇄ ${B.name} gave ${ib.map((x) => x.name || x.base).join(', ') || '-'} +${cb}c`);
    this.list.delete(t.id);
    A.trade = null; B.trade = null;
    g.send(A, { t: 'tradeEnd', m: `Traded with ${B.name}!`, done: true });
    g.send(B, { t: 'tradeEnd', m: `Traded with ${A.name}!`, done: true });
  }

  // every second: call off trades between players who wandered off, died or left
  step() {
    for (const t of [...this.list.values()]) {
      const A = this.game.players.get(t.a), B = this.game.players.get(t.b);
      if (!A || !B) { this.close(t, 'Your trading partner left.'); continue; }
      if (A.dead || B.dead) { this.close(t, 'The trade was interrupted.'); continue; }
      if (!this.near(A, B, KEEP_RANGE)) this.close(t, 'You walked too far apart: trade cancelled.');
    }
  }
}
