import { Townsfolk } from './townsfolk.js';
import { track } from './metrics.js';
import crypto from 'node:crypto';
import { TICK_RATE, BTN_MASK, BTN, DASH, dashCooldown, dashCharges, dashTicks, makeState, stepPlayer } from '../shared/sim.js';
import { MAX_LEVEL, CREEPS, CHUNK, TILE, OBJ_BY_ID, sanitizeLook, maxHpFor, swordDamage, xpForLevel, xpGapMult, unlockLevel, claimsFor, CLAIM_LEVEL, UNLOCKS, OBJ, buildCost, REFUND } from '../shared/catalog.js';
import { Progress } from './progress.js';
import { derive, originResult, ATTR_KEYS, BASES, makeItem, randomBase, WEAPON_EL } from '../shared/items.js';
import { loadInv, starterKit, addItem, takeFromBag, equip, unequip, sellPrice, lookFromGear, rollLoot, shopStock } from './inventory.js';
import { Merchants, SHOP_WINDOW } from './merchants.js';
import { Quests } from './quests.js';
import { Skills, treeOpts, masteryMult } from './skills.js';
import { Bosses } from './bosses.js';
import { CHAMPS } from '../shared/spells.js';
import { RUNES, EL_STATUS, EL_NAME } from '../shared/elements.js';
import { ALL_NODES, canLearn, rank, AURAS, auraRadius } from '../shared/tree.js';
import { BOSSES } from '../shared/bosses.js';
import { CLASSES, CLASS_LEVEL } from '../shared/classes.js';
import { BUILD_LEVEL, QUEST_NPCS } from '../shared/quests.js';
import { SPAWN_PROTECT } from './world.js';
import { BUILD_RANGE, cleanText } from './world.js';
import { Creeps } from './creeps.js';
import { Trades } from './trade.js';
import { Rifts } from './rifts.js';
import { inRiftZone, RIFT_MOTH_LINES } from '../shared/rifts.js';

import { ALL_QUESTS } from '../shared/quests.js';
import { SHRINE_AT, RESPAWN_AT, respawnDelay, FALL_LINES, SHRINE_LINES, STATUE_AT, MOTH_AT, ARRIVE_AT, PLAQUE, SCRATCHED, STATUE_LINES, HOOD, MOTH_WHISPERS, FRAGMENTS, MOTH_DREAMS, statueStage, mothStage } from '../shared/lore.js';
const ALL_STEPS_VISIT = (a) => ALL_QUESTS[a.id]?.steps[a.step]?.t === 'visit';
const PARTY_MAX = 5;
export const inscribeCost = (w) => 150 + 60 * (w.req || 1);
const PVP_MULT = 0.4; // player-vs-player damage scale
export const BOOT_ID = Date.now().toString(36); // changes on every deploy
const CREEP_KINDS_LIST = Object.keys(CREEPS);
const RUNESMITH = { id: 300, key: 'ysolde', kind: 'runes', name: 'Ysolde the Runesmith', x: 4 * 32 + 16, y: 2 * 32 + 16, face: 0,
  look: { bt: 'female', skin: 'bronze', head: 'human_f', hair: 'bob', hairColor: 'platinum', hat: 'hood', hatColor: 'purple', torso: 'cardigan', torsoColor: 'purple', legs: 'skirt', legsColor: 'black', feet: 'boots', feetColor: 'black', weapon: null } };
// Moth, the cat from the Dreaming Room, in its small form beside the statue
const MOTH = { id: 301, key: 'moth', kind: 'moth', name: 'Moth', x: MOTH_AT[0] * 32 + 16, y: MOTH_AT[1] * 32 + 20, face: 0 };
// Liora changes your look for a fee (characters otherwise keep the look they were created with)
const STYLIST = { id: 302, key: 'stylist', kind: 'stylist', name: 'Liora the Stylist', x: -10 * 32 + 16, y: -1 * 32 + 20, face: 0,
  look: { bt: 'female', skin: 'olive', head: 'human_f', hair: 'curly', hairColor: 'rose', torso: 'cardigan', torsoColor: 'pink', legs: 'skirt', legsColor: 'lavender', feet: 'shoes', feetColor: 'white', weapon: null } };
export const restyleCost = (level) => 40 + 10 * level;
const SHARE_RANGE = 30 * TILE;
export const PVP_LEVEL = 5;
const REF_LEVEL = 5; // friend must reach this level before the inviter is rewarded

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
  constructor({ world, auth, store, classic = false, admins = [], inviteSecret = null }) {
    this.world = world;
    this.inviteSecret = inviteSecret || crypto.randomBytes(16).toString('hex');
    this.auth = auth;
    this.s = store.st;
    this.classic = classic;
    this.admins = new Set(admins.map((a) => a.toLowerCase()));
    this.players = new Map(); // userId -> player
    this.tick = 0;
    this.rosterDirty = false;
    this.epoch = Date.now();
    this.progress = new Progress(store);
    // creatures never spawn within TOWN_BUFFER tiles of a town's walls (a calm walk out of town)
    this.creeps = new Creeps(world, (tx, ty) => this.isSafe(tx, ty), (tx, ty) => this.isSafe(tx, ty) || this.nearTown(tx, ty) || inRiftZone(tx, ty));
    this.parties = new Map();
    this.nextParty = 1;
    this.merchants = new Merchants(world, (tx, ty) => this.isSafe(tx, ty), (m) => this.system(m));
    this.quests = new Quests(world);
    this.skills = new Skills(this);
    this.trades = new Trades(this);
    this.creeps.levelOf = (pid) => this.players.get(pid)?.prog.level ?? null;
    { const pos = world.findOpen(4, 2); RUNESMITH.x = pos.x; RUNESMITH.y = pos.y; }
    // outpost towns get their own merchant, runesmith and stylist; every town has a heal well
    this.runesmiths = [RUNESMITH];
    this.stylists = [STYLIST];
    this.wells = [[-4, 2]];
    for (const [i, t] of world.gen.towns.entries()) {
      const at = (k) => world.findOpen(t.spots[k][0], t.spots[k][1]);
      const m = at('merchant');
      this.merchants.npcs.set(900 + i, { id: 900 + i, kind: 'shop', name: 'Bertram the Trader', x: m.x, y: m.y + 10, face: 0, look: { bt: 'male', skin: 'bronze', head: 'human', hair: 'messy', hairColor: 'chestnut', torso: 'leather', torsoColor: 'brown', legs: 'pants', legsColor: 'tan', feet: 'boots', feetColor: 'brown', weapon: null } });
      const r = at('runes');
      this.runesmiths.push({ id: 310 + i, key: `runes_${t.key}`, kind: 'runes', name: 'Corvin the Runesmith', x: r.x, y: r.y, face: 0, look: { bt: 'male', skin: 'light', head: 'human', hair: 'long', hairColor: 'gray', hat: 'wizard', hatColor: 'navy', torso: 'cardigan', torsoColor: 'navy', legs: 'pants', legsColor: 'black', feet: 'shoes', feetColor: 'black', weapon: null } });
      const st = at('stylist');
      this.stylists.push({ id: 320 + i, key: `stylist_${t.key}`, kind: 'stylist', name: 'Pim the Barber', x: st.x, y: st.y, face: 0, look: { bt: 'male', skin: 'brown', head: 'human', hair: 'swoop', hairColor: 'pink', torso: 'longsleeve', torsoColor: 'white', legs: 'pants', legsColor: 'navy', feet: 'shoes', feetColor: 'black', weapon: null } });
      this.wells.push(t.spots.well);
    }
    this.bosses = new Bosses(this);
    this.folk = new Townsfolk(this.world);
    this.rifts = new Rifts(this);
  }

  dayHour() {
    const phase = ((Date.now() - this.epoch) % DAY_MS) / DAY_MS;
    return (phase * 24 + 6) % 24;
  }

  isNight() { const h = this.dayHour(); return h >= 20.5 || h < 5; }

  // Riverhub and claimed land: no creep spawns, no attacks, no PvP.
  isSafe(tx, ty) {
    if (this.world.gen.townAt(tx, ty)) return true; // outpost towns are havens too
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    if (Math.abs(cx + 0.5) <= SPAWN_PROTECT + 0.5 && Math.abs(cy + 0.5) <= SPAWN_PROTECT + 0.5) return true;
    return this.world.claims.has(`${cx},${cy}`);
  }

  nearTown(tx, ty) {
    const B = 12;
    return this.world.gen.towns.some((t) => Math.abs(tx - t.x) <= t.half + B && Math.abs(ty - t.y) <= t.half + B);
  }

  playerSafe(p) { return this.isSafe(Math.floor(p.s.x / TILE), Math.floor(p.s.y / TILE)); }
  // PvP only happens inside the old arenas (shared/arenas.js)
  inArena(p) { return !!this.world.gen.arenaAt(Math.floor(p.s.x / TILE), Math.floor(p.s.y / TILE)); }

  // ---- stats, gear, inventory -------------------------------------------------
  recompute(p) {
    p.der = derive(p.prog.level, p.prog.attrs, p.inv.eq, p.prog.cls, this.skills.buffs(p));
    p.der.reduction = Math.min(0.85, p.der.reduction + 0.05 * rank(p.prog, 'divineshield'));
    const auras = Object.keys(AURAS).filter((k) => rank(p.prog, k) > 0).map((k) => `${k}:${rank(p.prog, k)}`);
    if (auras.join() !== (p.auraKey || '')) { p.auraKey = auras.join(); p.auras = auras.map((a) => a.split(':')[0]); this.rosterDirty = true; }
    { const r = (k) => rank(p.prog, k);
      if (r('k_ironskin')) p.der.maxHp = Math.round(p.der.maxHp * (1 + 0.08 * r('k_ironskin')));
      if (r('k_fury')) p.der.cooldown = Math.round(p.der.cooldown / (1 + 0.06 * r('k_fury')));
      if (r('r_eagle')) p.der.crit = Math.min(0.9, p.der.crit + 0.04 * r('r_eagle'));
      if (r('r_deadly')) p.der.damage = Math.round(p.der.damage * (1 + 0.08 * r('r_deadly')) * 10) / 10; }
    const frac = p.maxHp ? p.hp / p.maxHp : 1;
    p.maxHp = p.der.maxHp;
    p.maxMana = p.der.maxMana;
    p.mana = Math.min(p.maxMana, p.mana ?? p.maxMana);
    p.hp = Math.min(p.maxHp, Math.max(1, Math.round(p.maxHp * frac)));
    const look = sanitizeLook(lookFromGear(p.baseLook, p.inv.eq), { classic: this.classic });
    if (JSON.stringify(look) !== JSON.stringify(p.look)) { p.look = look; this.rosterDirty = true; }
    p.statsKey = null;
  }

  sendInv(p) {
    this.send(p, { t: 'inv', coins: p.inv.coins, bag: p.inv.bag, eq: p.inv.eq, attrs: p.prog.attrs, points: p.prog.points || 0, der: p.der, origin: !!p.prog.origin, cls: p.prog.cls || null, level: p.prog.level, bossKills: p.prog.bossKills || {}, runes: p.prog.runes || [], tree: p.prog.tree, sp: p.prog.sp, bar: p.prog.bar, primary: p.prog.primary || null });
  }

  gearChanged(p) { this.recompute(p); this.sendInv(p); this.stats(p); }

  // take off anything your class can't use (staffs on a knight, a shield on a mage…)
  dropForbidden(p) {
    const cls = p.prog.cls;
    if (!cls) return;
    for (const slot of ['weapon', 'offhand']) {
      const it = p.inv.eq[slot];
      if (it && BASES[it.base]?.forbid?.includes(cls) && !unequip(p.inv, slot)) this.send(p, { t: 'toast', m: `${CLASSES[cls].name}s can’t use the ${it.name || BASES[it.base].name}: it went back into your bag.`, bad: true });
    }
  }

  giveItem(p, item, why) {
    if (addItem(p.inv, item)) { this.send(p, { t: 'loot', item, why }); if (['weapon', 'offhand', 'hat', 'torso', 'legs', 'feet', 'ring', 'amulet', 'charm'].includes(BASES[item.base]?.slot)) this.mothDream(p, 'items'); return true; }
    const c = sellPrice(item);
    p.inv.coins += c;
    this.send(p, { t: 'toast', m: `Bag full: sold ${item.name} for ${c} coins.` });
    return false;
  }

  // ---- progression helpers ------------------------------------------------
  stats(p) {
    const pr = p.prog;
    const key = `${Math.round(p.hp)}|${p.maxHp}|${Math.floor(p.mana || 0)}|${p.maxMana}|${pr.level}|${pr.xp}|${p.dead ? 1 : 0}`;
    if (key === p.statsKey) return;
    p.statsKey = key;
    this.send(p, { t: 'stats', hp: Math.round(p.hp), maxHp: p.maxHp, mana: Math.floor(p.mana || 0), maxMana: p.maxMana || 0, level: pr.level, xp: pr.xp, next: xpForLevel(pr.level), dead: p.dead, respawn: p.dead ? Math.max(0, p.respawnAt - Date.now()) : 0 });
  }

  npcList() { return [...this.merchants.list(), ...this.quests.npcs(), ...this.runesmiths, MOTH, ...this.riftMoths(), ...this.stylists, ...this.folk.npcs()]; }
  // a small Moth sits beside every Riftstone, watching it
  riftMoths() {
    return (this._riftMoths ||= this.rifts.riftstones().map((s, i) => ({ id: 302 + i, key: `moth_rift_${s.town}`, kind: 'moth', rift: true, name: 'Moth', x: (s.x - 1) * 32 + 8, y: (s.y + 1) * 32 + 4, face: 2 })));
  }
  nearOf(list, p) { return list.find((n) => Math.hypot(n.x - p.s.x, n.y - p.s.y) <= 3 * TILE) || null; }

  // the super-rare elemental runes (they take after the creature that dropped them)
  dropElRune(p, el, at) {
    const els = ['fire', 'frost', 'shock', 'poison', 'shadow', 'holy'];
    const e = els.includes(el) ? el : els[Math.floor(Math.random() * els.length)];
    const it = makeItem('elrune', { rarity: 4, ilvl: 1 });
    it.el = e; it.name = `${EL_NAME[e]} Rune`; it.req = 1;
    this.giveItem(p, it, 'a pulsing elemental rune');
    this.broadcastAll({ t: 'sys', m: `💠 ${p.name} found a ${it.name}!` });
    this.creeps.fx.push({ t: 'lootbeam', x: Math.round(at.x), y: Math.round(at.y), r: 4 });
  }

  dropRune(p, maxLevel, at) {
    const pool = Object.entries(RUNES).filter(([, r]) => r.level <= maxLevel);
    if (!pool.length) return;
    const [k, R] = pool[Math.floor(Math.random() * pool.length)];
    const it = makeItem('rune', { rarity: R.level >= 15 ? 3 : R.level >= 8 ? 2 : 1, ilvl: R.level });
    it.rune = k; it.name = 'Tome of Insight'; it.req = 1;
    this.giveItem(p, it, 'a glowing rune');
    this.creeps.fx.push({ t: 'lootbeam', x: Math.round(at.x), y: Math.round(at.y), r: 3 });
  }

  // put an entry in the first free hotbar slot
  barAdd(p, e) {
    const bar = (p.prog.bar ||= [null, null, null, null, null, null, null, 'potion']);
    if (bar.includes(e)) return;
    const i = bar.indexOf(null);
    if (i >= 0) bar[i] = e;
  }

  // migrate old progress: skill points, tree, hotbar
  ensureTree(p) {
    const pr = p.prog;
    pr.runes ||= [];
    if (pr.sp == null) {
      pr.tree = {};
      for (const r of pr.runes) if (ALL_NODES[r]) pr.tree[r] = 1; // runes bought before the tree are kept, free
      pr.sp = Math.max(0, pr.level - 1);
    }
    pr.tree ||= {};
    // class skills used to come free with the class; now they're learned like runes. Characters from
    // before keep exactly what they had: every skill they could use moves up one rank (rank 1 = learned).
    if (!pr.clsV2) {
      if (pr.cls) for (const s of CLASSES[pr.cls].skills) {
        if (s.level > pr.level) continue;
        const k = `cls_${s.key}`, nr = (pr.tree[k] || 0) + 1;
        if (nr > 3) pr.sp = (pr.sp || 0) + 1; // already maxed: refund the extra point
        pr.tree[k] = Math.min(3, nr);
      }
      pr.clsV2 = 1;
    }
    if (!pr.bar) { pr.bar = [null, null, null, null, null, null, null, 'potion']; if (pr.cls) CLASSES[pr.cls].skills.forEach((s, i) => { if (pr.tree[`cls_${s.key}`] > 0) this.barAdd(p, `c:${i}`); }); for (const r of pr.runes) this.barAdd(p, `r:${r}`); }
    delete pr.rslots;
  }

  // statuses as bits for other players' visuals (same bits as creeps)
  stBits(p, now) {
    const st = p.st;
    if (!st) return 0;
    return (st.burn?.until > now ? 128 : 0) | (st.chill > now ? 256 : 0) | (st.shock > now ? 512 : 0) | (st.poison?.until > now ? 1024 : 0) | (st.curse > now ? 2048 : 0) | (st.root > now ? 4096 : 0) | (st.silence > now ? 8192 : 0) | (st.blind > now ? 32768 : 0) | (st.freeze > now ? 65536 : 0);
  }

  sendStatus(p) {
    const now = Date.now(), st = p.st || {};
    const out = {};
    if (st.burn?.until > now) out.burn = st.burn.until - now;
    if (st.poison?.until > now) { out.poison = st.poison.until - now; out.stacks = st.poison.stacks; }
    for (const k of ['chill', 'shock', 'curse', 'root', 'freeze', 'silence', 'blind']) if (st[k] > now) out[k] = st[k] - now;
    this.send(p, { t: 'pst', st: out });
  }

  // player burning/poison ticks + status expiry
  stepPlayerStatus(now) {
    if (this.tick % 15) return;
    for (const p of this.players.values()) {
      const st = p.st;
      if (!st || p.dead) continue;
      let dmg = 0, changed = false;
      if (st.burn) { if (st.burn.until > now) dmg += st.burn.dps * 0.5; else { delete st.burn; changed = true; } }
      if (st.poison) { if (st.poison.until > now) dmg += st.poison.per * st.poison.stacks * 0.5; else { delete st.poison; changed = true; } }
      for (const k of ['chill', 'shock', 'curse', 'root', 'freeze', 'silence', 'blind']) if (st[k] && st[k] <= now) { delete st[k]; changed = true; if (k === 'chill' || k === 'curse') this.recompute(p); }
      if (dmg > 0 && !this.playerSafe(p)) this.hurt(p, dmg, { name: st.burn ? 'burning' : 'poison', dot: true });
      if (changed) this.sendStatus(p);
    }
  }

  giveXp(p, amount, reason, at = null, extra = {}) {
    if (!amount) return;
    // the home gate: past its level, XP is stored until the quest is done
    const gate = this.quests.gateLevel(p);
    if (gate && p.prog.level < gate) {
      // stop exactly at the gate level; the rest is stored
      let need = -p.prog.xp;
      for (let l = p.prog.level; l < gate; l++) need += xpForLevel(l);
      const mult = 1 + (p.der?.xpBonus || 0) + (p.tonicUntil > Date.now() ? 0.25 : 0);
      const extra = Math.round(amount * mult) - need;
      if (extra > 0) {
        p.prog.banked = (p.prog.banked || 0) + extra;
        amount = (need + 0.2) / mult;
      }
    } else if (gate && p.prog.level >= gate) {
      p.prog.banked = (p.prog.banked || 0) + Math.round(amount);
      this.send(p, { t: 'xp', n: Math.round(amount), reason: 'stored', banked: p.prog.banked, x: at?.x, y: at?.y, ...extra });
      return;
    }
    if (p.der) amount *= 1 + p.der.xpBonus + (p.tonicUntil > Date.now() ? 0.25 : 0);
    const r = this.progress.addXp(p, amount);
    this.send(p, { t: 'xp', n: r.gained, reason, x: at?.x, y: at?.y, ...extra });
    if (r.levels.length) track.levelUps(r.levels.length);
    for (const L of r.levels) {
      const unlocks = Object.entries(UNLOCKS).filter(([, l]) => l === L).map(([k]) => OBJ[k]?.name).filter(Boolean);
      if (claimsFor(L) > claimsFor(L - 1)) unlocks.push(`Land claim #${claimsFor(L)}`);
      if (L === PVP_LEVEL) unlocks.push('PvP in the wilds');
      if (L === 10) unlocks.push('Choose a class: Bran (Knight), Ilsa (Ranger) or Moss (Mage)');
      if (L === CLAIM_LEVEL) unlocks.push('Building, on your own plot');
      this.send(p, { t: 'levelup', level: L, unlocks: [...unlocks, '+1 stat point'], maxHp: p.maxHp });
      this.broadcastAll({ t: 'sys', m: `🎉 ${p.name} reached level ${L}!` });
      this.rosterDirty = true;
      if (L === REF_LEVEL) this.payReferral(p);
      if ([3, 5, 10, 15, 20, 25, 30, 35, 40].includes(L)) this.addNews(`${p.name} reached level ${L}`, p);
      const lesson = { 2: 'skills', [DASH.level]: 'dash', 6: 'bosses', 10: 'class', [CLAIM_LEVEL]: 'home' }[L];
      if (lesson) this.mothDream(p, lesson);
    }
    if (r.levels.length) { this.recompute(p); p.hp = p.maxHp; this.sendInv(p); this.quests.evaluate(p, this); }
    this.stats(p);
  }

  sendBounties(p) { this.send(p, { t: 'bounties', list: p.prog.bounties.list, streak: p.prog.streak.n }); }

  bountyEvent(p, kind, data) {
    const done = this.progress.bounty(p, kind, data);
    if (!done.length && !['kill', 'build', 'explore'].includes(kind)) return;
    for (const b of done) {
      const coins = Math.round(b.xp / 3);
      p.inv.coins += coins;
      this.send(p, { t: 'bountyDone', text: b.text, xp: b.xp, coins });
      this.giveXp(p, b.xp, `Bounty: ${b.text}`);
      this.sendInv(p);
    }
    this.sendBounties(p);
  }

  payReferral(p) {
    const pr = p.prog;
    if (!p.user.ref || pr.refPaid) return;
    pr.refPaid = true;
    const inviter = this.s.userById.get(p.user.ref);
    if (!inviter) return;
    const online = this.players.get(inviter.id);
    if (online) {
      this.giveXp(online, 400, `Your friend ${p.name} reached level ${REF_LEVEL}!`);
    } else {
      // offline: bank it in their progress
      const ip = this.progress.load(inviter);
      ip.pendingXp = (ip.pendingXp || 0) + 400;
      this.s.setProg.run(JSON.stringify(ip), inviter.id);
    }
    this.broadcastAll({ t: 'sys', m: `🤝 ${inviter.name} and ${p.name} earned the friend bonus!` });
  }

  // ---- parties ------------------------------------------------------------
  partyOf(p) { return p.party ? this.parties.get(p.party) : null; }

  // Party invite links: "<user id>.<signature>": stable across sessions, can't be guessed.
  inviteToken(uid) {
    const sig = crypto.createHmac('sha256', this.inviteSecret).update(`party:${uid}`).digest('base64url').slice(0, 10);
    return `${uid.toString(36)}.${sig}`;
  }

  inviteOwner(token) {
    const [a] = String(token || '').split('.');
    const uid = parseInt(a, 36);
    if (!Number.isFinite(uid) || this.inviteToken(uid) !== token) return null;
    return uid;
  }

  // a friend opened your link: join your party and land next to you
  joinByLink(p, token) {
    const uid = this.inviteOwner(token);
    if (!uid || uid === p.id) return;
    const host = this.players.get(uid);
    const name = host?.name || this.s.userById.get(uid)?.name;
    if (!name) return;
    if (!host) return this.send(p, { t: 'toast', m: `${name} isn't online right now. Open the link again when they are!` });
    if (p.party && p.party === host.party) return;
    const pt = this.partyOf(host);
    if (pt && pt.members.size >= PARTY_MAX) return this.send(p, { t: 'toast', m: `${name}'s party is full.`, bad: true });
    this.joinParty(p, host);
    if (p.dreaming) p.wakeNear = host.id; // still in the Dreaming Room: wake up next to the friend instead of on the plaza
    else if (!host.dead) this.teleport(p, Math.floor(host.s.x / TILE) + 1, Math.floor(host.s.y / TILE) + 1, `You joined ${name}'s party!`);
    this.send(host, { t: 'toast', m: `🎉 ${p.name} joined you through your invite link!` });
  }

  partyMembers(p) {
    const pt = this.partyOf(p);
    return pt ? [...pt.members].map((id) => this.players.get(id)).filter(Boolean) : [p];
  }

  sendParty(pt) {
    const list = [...pt.members].map((id) => { const q = this.players.get(id); return q ? [q.id, q.name, q.prog.level, Math.round((q.hp / q.maxHp) * 100), q.prog.cls || null, q.dead ? 1 : 0] : null; }).filter(Boolean);
    for (const id of pt.members) { const q = this.players.get(id); if (q) this.send(q, { t: 'party', leader: pt.leader, list, rules: pt.rules }); }
  }

  joinParty(p, leader) {
    if (p.party) this.leaveParty(p);
    let pt = this.partyOf(leader);
    if (!pt) {
      pt = { id: this.nextParty++, leader: leader.id, members: new Set([leader.id]), rules: { xp: 'bonus', loot: 'round', coins: 'split' }, rr: 0 };
      this.parties.set(pt.id, pt);
      leader.party = pt.id;
    }
    if (pt.members.size >= PARTY_MAX) return this.send(p, { t: 'toast', m: 'That party is full.', bad: true });
    pt.members.add(p.id);
    p.party = pt.id;
    this.sendParty(pt);
    for (const id of pt.members) { const q = this.players.get(id); if (q) this.send(q, { t: 'sys', m: `${p.name} joined the party.` }); }
    this.rosterDirty = true;
  }

  leaveParty(p) {
    const pt = this.partyOf(p);
    p.party = 0;
    this.send(p, { t: 'party', leader: 0, list: [] });
    if (!pt) return;
    pt.members.delete(p.id);
    if (pt.members.size <= 1) {
      for (const id of pt.members) { const q = this.players.get(id); if (q) { q.party = 0; this.send(q, { t: 'party', leader: 0, list: [] }); this.send(q, { t: 'sys', m: 'Your party disbanded.' }); } }
      this.parties.delete(pt.id);
    } else {
      if (pt.leader === p.id) pt.leader = [...pt.members][0];
      this.sendParty(pt);
      for (const id of pt.members) { const q = this.players.get(id); if (q) this.send(q, { t: 'sys', m: `${p.name} left the party.` }); }
    }
    this.rosterDirty = true;
  }

  invite(p, q) {
    if (!q || q === p) return this.send(p, { t: 'toast', m: 'No such player online.', bad: true });
    if (p.party && p.party === q.party) return this.send(p, { t: 'toast', m: `${q.name} is already in your party.` });
    q.invites.add(p.id);
    this.send(q, { t: 'invite', from: p.id, name: p.name });
    this.send(p, { t: 'toast', m: `Invited ${q.name} to your party.` });
  }

  stockFor(p, n) {
    const rare = n.kind === 'wanderer';
    const window = rare ? n.id : Math.floor(Date.now() / SHOP_WINDOW);
    const key = rare ? `w${n.id}` : `s${window}`;
    const bought = new Set((p.prog.bought?.[key]) || []);
    // forget purchases from old windows
    if (p.prog.bought) for (const k of Object.keys(p.prog.bought)) if (k !== key && k.startsWith(rare ? 'w' : 's') && !this.merchants.npcs.has(Number(k.slice(1))) && rare) delete p.prog.bought[k];
    return shopStock(p.id, p.prog.level, window, { rare, count: rare ? 5 : 6, cls: p.prog.cls }).filter((e) => BASES[e.item.base].stack || !bought.has(e.item.uid));
  }

  // ---- combat ---------------------------------------------------------------
  // the dash: level and cooldown are checked when it starts; its steps then pass through
  dashInput(p, b, now) {
    const cls = p.prog?.cls, blink = cls === 'mage';
    // only a Mage's dash is a blink (DASH + SPRINT); everyone else's SPRINT bit is ignored while dashing
    b = blink ? b | BTN.SPRINT : b & ~BTN.SPRINT;
    if (p.dashLeft > 0) { p.dashLeft--; if (!p.dashLeft && cls === 'knight') p.dashImpact = true; return b; }
    if ((p.prog?.level || 1) < DASH.level || p.dead) return b & ~(BTN.DASH | BTN.SPRINT);
    // charges: each has its own recharge (Rangers carry two)
    const n = dashCharges(cls);
    p.dashCh ||= [];
    p.dashCh.length = n;
    const slot = [...Array(n).keys()].find((i) => !(p.dashCh[i] > now));
    if (slot == null) return b & ~(BTN.DASH | BTN.SPRINT);
    p.dashCh[slot] = now + dashCooldown(cls) * 1000 - 120; // a little slack for network jitter
    p.dashLeft = dashTicks(cls) - 1;
    if (!p.dashLeft && cls === 'knight') p.dashImpact = true;
    p.iframeUntil = now + DASH.iframes;
    this.broadcastNear(p, { t: 'act', id: p.id, a: blink ? 'blink' : 'dash', f: p.s.face, x: Math.round(p.s.x), y: Math.round(p.s.y) });
    return b;
  }

  // the Knight's shoulder charge: whatever the dash ends in gets knocked senseless
  dashImpact(p) {
    const now = Date.now(), dmg = (p.der?.damage || 10) * 0.6;
    const [fx, fy] = [[0, 1], [-1, 0], [1, 0], [0, -1]][p.s.face];
    const x = p.s.x + fx * 18, y = p.s.y - 10 + fy * 18;
    const hits = this.creeps.area(x, y, 46, dmg, now, false, { stun: 1.2 });
    if (hits.length) { this.creepHits(p, hits); this.creeps.fx.push({ t: 'boom', id: 0, x: Math.round(x), y: Math.round(y), shape: 'circle', r: 46, col: 'holy' }); }
  }

  hurt(p, dmg, source) {
    if (p.dead || this.playerSafe(p)) return;
    if (p.god || p.dreaming) return;
    const now = Date.now();
    // mid-dash: untouchable (damage over time still ticks)
    if (!source.dot && p.iframeUntil > now) { if (now - (p.dodgedAt || 0) > 200) { p.dodgedAt = now; this.send(p, { t: 'dodged' }); } return; }
    const el = source.el;
    p.st ||= {};
    if (el && p.der?.res?.[el]) dmg *= 1 - p.der.res[el];
    if (p.st.shock > now) dmg *= 1.25;
    for (const q of this.players.values()) {
      if (!q.auras?.includes('aura_devotion') || q.dead || (q !== p && (!p.party || q.party !== p.party))) continue;
      if (Math.hypot(q.s.x - p.s.x, q.s.y - p.s.y) < auraRadius('aura_devotion', rank(q.prog, 'aura_devotion'))) { dmg *= 1 - 0.06 * rank(q.prog, 'aura_devotion'); break; }
    }
    dmg = Math.max(1, Math.round(dmg * (1 - (p.der?.reduction || 0))));
    // elemental hits leave a status behind (damage over time ticks don't)
    const sk = !source.dot && EL_STATUS[el];
    if (sk) {
      if (sk === 'burn') p.st.burn = { until: now + 3000, dps: Math.max(p.st.burn?.until > now ? p.st.burn.dps : 0, dmg * 0.12) };
      else if (sk === 'poison') { const s0 = p.st.poison?.until > now ? p.st.poison.stacks : 0; p.st.poison = { stacks: Math.min(5, s0 + 1), until: now + 4000, per: Math.max(p.st.poison?.per || 0, dmg * 0.06) }; }
      else p.st[sk] = now + (sk === 'chill' ? 3000 : 4000);
      if (sk === 'chill' || sk === 'curse') this.recompute(p);
      this.sendStatus(p);
    }
    if (p.frostArmorUntil > now && source.cid) { const c = this.creeps.list.get(source.cid); if (c) { c.st ||= {}; c.st.chill = Math.max(c.st.chill || 0, now + 2000); } }
    if (source.status) {
      for (const [k, secs] of Object.entries(source.status)) p.st[k] = Math.max(p.st[k] || 0, now + secs * 1000 * (1 - (p.der?.res?.[el] || 0)));
      if (source.status.chill || source.status.curse) this.recompute(p);
      this.sendStatus(p);
    }
    p.hp = Math.max(0, p.hp - dmg);
    p.hurtAt = Date.now();
    this.send(p, { t: 'hurt', dmg, src: source.name, el });
    this.broadcastNear(p, { t: 'phit', id: p.id, a: dmg });
    if (p.hp <= 0) this.knockOut(p, source);
    this.stats(p);
    const pt = this.partyOf(p);
    if (pt) this.sendParty(pt);
  }

  knockOut(p, source) {
    if (p.rift) return this.rifts.down(p); // in a dream: down until the floor is cleared
    p.dead = true;
    this.mothDream(p, 'health');
    track.knockout(!!source?.player);
    p.fellAt = { x: p.s.x, y: p.s.y };
    // falling to monsters costs a tenth of the coins you carry (arena fights are free)
    const lost = source.player ? 0 : Math.floor(p.inv.coins * 0.1);
    if (lost) { p.inv.coins -= lost; this.sendInv(p); }
    p.lostCoins = lost;
    p.respawnAt = Date.now() + respawnDelay(p.prog.level);
    p.prog.deaths++;
    p.combo = 0;
    this.send(p, { t: 'down', by: source.name, lost: p.lostCoins || 0, line: FALL_LINES[Math.floor(Math.random() * FALL_LINES.length)], ms: p.respawnAt - Date.now() });
    this.broadcastNear(p, { t: 'pdown', id: p.id });
    this.broadcastAll({ t: 'sys', m: `💫 ${p.name} was knocked out by ${source.name}.` });
  }

  respawn(p) {
    p.dead = false;
    p.hp = p.maxHp;
    p.mana = p.maxMana;
    // wake in whichever town is nearest to where you fell
    const at = p.fellAt || { x: p.s.x, y: p.s.y };
    const spots = [{ x: RESPAWN_AT[0], y: RESPAWN_AT[1], note: 'You wake at the Shrine of Waking, dripping wet. Somewhere, a cat sighs.' },
      ...this.world.gen.towns.map((t) => ({ x: t.spots.well[0] + 1, y: t.spots.well[1] + 2, note: `You wake beside the well in ${t.name}, dripping wet. The river brought you to the nearest town.` }))];
    const best = spots.sort((a, b) => Math.hypot(a.x * TILE - at.x, a.y * TILE - at.y) - Math.hypot(b.x * TILE - at.x, b.y * TILE - at.y))[0];
    this.teleport(p, best.x, best.y, best.note);
    this.creeps.fx.push({ t: 'summon', x: Math.round(p.s.x), y: Math.round(p.s.y), col: 'frost' });
    this.stats(p);
  }

  onSlash(p, face, msg = {}) {
    const now = Date.now();
    if (p.dead || !p.look.weapon || now - p.slashAt < p.der.cooldown - 40 || p.st?.freeze > now) return;
    p.slashAt = now;
    if (Number.isInteger(face) && face >= 0 && face < 4) p.s.face = face;
    this.broadcastNear(p, { t: 'act', id: p.id, a: 'slash', f: p.s.face });
    const dmg = p.der.damage;
    const imb = p.imbue?.until > now ? p.imbue : null;
    const el = imb ? imb.el : p.der.el;
    const critChance = p.stepCrit ? 1 : p.der.crit;
    p.stepCrit = false;
    const stunProc = p.der.stun && Math.random() < p.der.stun ? { stun: 0.8 } : {};
    const proc0 = imb ? { burn: imb.burn, poison: imb.poison } : el && Math.random() < (p.der.runed ? 0.45 : 0.3) ? { fire: { burn: 0.4 }, frost: { chill: 1.5 }, shock: { shock: 2 }, poison: { poison: 1 }, shadow: { curse: 3 }, holy: {} }[el] : {};
    const proc = { ...proc0, ...stunProc };
    if (p.st?.blind > now && Math.random() < 0.5) this.broadcastNear(p, { t: 'miss', x: Math.round(p.s.x + [0, -30, 30, 0][p.s.face]), y: Math.round(p.s.y - 40 + [20, 0, 0, -20][p.s.face]) });
    else if (BASES[p.inv.eq.weapon?.base]?.range) { this.shootArrow(p, msg, dmg * (el ? masteryMult(p, el) : 1) * (imb ? imb.mult : 1), now, critChance, treeOpts(p, el, { el, ...proc })); return; }
    else this.creepHits(p, this.creeps.slash(p, p.s.face, dmg * (el ? masteryMult(p, el) : 1) * (imb ? imb.mult : 1), now, critChance, treeOpts(p, el, { el, ...proc, reach: p.der.reach })));
    this.pvpSlash(p, dmg * (el ? masteryMult(p, el) : 1) * (imb ? imb.mult : 1), now, { el, crit: critChance, ...proc });
  }

  // bows, crossbows and slingshots: the basic attack is a shot toward where you aim (the cursor, or the
  // nearest enemy on phones); it flies up to the weapon's range and hits the first thing in its way
  shootArrow(p, msg, dmg, now, crit, opts) {
    const B = BASES[p.inv.eq.weapon.base];
    const ox = p.s.x, oy = p.s.y - 20;
    let dx = Number(msg.x) - ox, dy = Number(msg.y) - oy;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 4) [dx, dy] = [[0, 1], [-1, 0], [1, 0], [0, -1]][p.s.face];
    const d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d;
    p.s.face = Math.abs(ux) > Math.abs(uy) ? (ux < 0 ? 1 : 2) : (uy < 0 ? 3 : 0);
    const hit = this.creeps.ray(ox, oy, ux, uy, B.range, dmg, now, crit, { ...opts, pid: p.id });
    if (hit) this.creepHits(p, [hit]);
    this.pvpCone(p, ox, oy, Math.atan2(uy, ux), 0.14, hit ? hit.dist : B.range, dmg, { ...opts, crit });
    this.broadcastNear(p, { t: 'fx', k: 'arrowshot', id: p.id, x: Math.round(ox), y: Math.round(oy), f: p.s.face, bolt: B.family === 'crossbow' ? 1 : B.family === 'sling' ? 2 : 0, shots: [[Math.round(ux * 1000) / 1000, Math.round(uy * 1000) / 1000, hit ? Math.round(hit.dist) : B.range]] });
  }

  // Everything that happens when a player's attack or skill lands on creeps.
  creepHits(p, hits) {
    const night = this.isNight();
    for (const h of hits) {
      const c = this.creeps.list.get(h.id);
      if (c) c.target = p.id;
      if (h.ref?.contrib) h.ref.contrib.set(p.id, (h.ref.contrib.get(p.id) || 0) + h.amount);
      if (h.killed && CREEPS[h.kind]?.worldBoss) { this.bosses.killed(h); continue; }
      if (h.killed) {
        const sh = rank(p.prog, 'soulharvest');
        if (sh && !p.dead) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.02 * sh); this.stats(p); }
        if (rank(p.prog, 'pyroclasm') && h.ref?.st?.burn?.until > Date.now() && !h.pyro) {
          this.creeps.fx.push({ t: 'boom', id: 0, x: Math.round(h.x), y: Math.round(h.y), shape: 'circle', r: 80, col: 'fire' });
          const more = this.creeps.area(h.x, h.y, 80, p.der.damage * 0.8, Date.now(), 0, { el: 'fire', burn: 0.3, pid: p.id });
          for (const m of more) { m.pyro = true; m.quiet = true; }
          hits.push(...more);
        }
      }
      if (h.killed) this.creeps.fx.push({ t: 'die', x: Math.round(h.x), y: Math.round(h.y), k: h.kind, e: h.elite ? 1 : 0, m: h.mod ? CHAMPS.findIndex((x) => x.key === h.mod) + 1 : 0, big: CREEPS[h.kind]?.spawner ? 1 : 0 });
      this.broadcastNear(p, { t: 'hit', id: h.id, a: h.amount, c: h.crit ? 1 : 0, k: h.killed ? 1 : 0, x: h.x, y: h.y, by: p.id, e: h.elite ? 1 : 0, ef: h.ef || 0, el: h.el || h.dot || null, dot: h.dot ? 1 : 0, q: h.quiet ? 1 : 0 });
      if (!h.killed) continue;
      const { combo, mult } = this.progress.onKill(p, h.kind);
      track.creepKill(h.elite);
      const pt = this.partyOf(p);
      const rules = pt?.rules || { xp: 'bonus', loot: 'ffa', coins: 'own' };
      const members = this.partyMembers(p).filter((q) => !q.dead && Math.hypot(q.s.x - p.s.x, q.s.y - p.s.y) < SHARE_RANGE);
      const partyBonus = 1 + 0.15 * (members.length - 1);
      const base = h.xp * (night ? 1.25 : 1) * partyBonus * xpGapMult(p.prog.level, h.level);
      const cname = CREEPS[h.kind]?.name || h.kind;
      if (rules.xp === 'equal' && members.length > 1) {
        // everyone nearby gets the same share (with the party bonus)
        const each = (base * mult) / members.length * 1.3;
        for (const q of members) this.giveXp(q, each, q === p ? (h.elite ? `Golden ${cname}!` : `Defeated a level ${h.level} ${cname}`) : `Party: ${p.name} defeated a ${cname}`, { x: h.x, y: h.y }, q === p ? { combo, elite: h.elite ? 1 : 0 } : {});
      } else {
        this.giveXp(p, base * mult, h.elite ? `Golden ${cname}!` : `Defeated a level ${h.level} ${cname}`, { x: h.x, y: h.y }, { combo, elite: h.elite ? 1 : 0 });
        for (const q of members) if (q !== p) this.giveXp(q, base * 0.6, `Party: ${p.name} defeated a ${cname}`, { x: h.x, y: h.y });
      }
      // with the killer's class/luck, then hand out per the party rules
      const loot = rollLoot(h, p.der, p.prog.cls);
      if (rules.coins === 'split' && members.length > 1) {
        const each = Math.max(1, Math.round(loot.coins / members.length * 1.1));
        for (const q of members) { q.inv.coins += each; this.send(q, { t: 'coins', n: each, x: h.x, y: h.y, total: q.inv.coins }); }
      } else {
        p.inv.coins += loot.coins;
        this.send(p, { t: 'coins', n: loot.coins, x: h.x, y: h.y, total: p.inv.coins });
      }
      let to = p;
      if (loot.item && members.length > 1) {
        if (rules.loot === 'round') { pt.rr = ((pt.rr || 0) + 1) % members.length; to = members[pt.rr]; }
        else if (rules.loot === 'random') to = members[Math.floor(Math.random() * members.length)];
      }
      if (loot.item) {
        this.giveItem(to, loot.item, h.elite ? `from a golden ${cname}` : `from a ${cname}`);
        if (to !== p) { this.sendInv(to); for (const q of members) if (q !== to) this.send(q, { t: 'sys', m: `🎁 ${to.name} received ${loot.item.name} (${rules.loot === 'round' ? 'round robin' : 'random'}).` }); }
      }
      if (loot.item && loot.item.rarity >= 2) this.creeps.fx.push({ t: 'lootbeam', x: Math.round(h.x), y: Math.round(h.y), r: loot.item.rarity });
      if (h.elite && Math.random() < 0.05) this.dropRune(p, h.level + 2, h);
      if (Math.random() < (h.elite ? 0.015 : 0.0006)) this.dropElRune(p, h.ref?.el, h);
      this.bountyEvent(p, 'kill', { kind: h.kind, night, elite: h.elite, level: h.level });
      this.quests.event(p, 'kill', { kind: h.kind, night, elite: h.elite, boss: !!CREEPS[h.kind]?.boss, x: h.x, y: h.y }, this);
      if (loot.item) this.sendInv(p);
      if (combo > 1) this.bountyEvent(p, 'combo', { combo });
    }
  }

  // Rewards for one fighter when a world boss dies.
  // story knowledge: statue read, hood looked under, dream fragments. true if it's new.
  // ---- life in the valley: a feed of real milestones, and how many dreamers came by today ----
  // the post-deploy smoke test, plus the developers' own test characters: neither counts as a dreamer or makes the news
  static isBot(name) { return /^(Testbot|Dreambot)\d+$/.test(name || '') || /^(test|tomtest|tess)/i.test(name || ''); }
  addNews(text, who) {
    if (who && Game.isBot(who.name)) return;
    const ts = Date.now();
    this.s.addNews.run(ts, text);
    if (Math.random() < 0.05) this.s.pruneNews.run(ts - 7 * 86400000);
    this.broadcastAll({ t: 'news', items: [{ ts, text }] });
  }
  recentNews() { return this.s.recentNews.all(Date.now() - 86400000).map((r) => ({ ts: r.ts, text: r.text })); }
  todayCount() {
    const now = Date.now();
    if (this.todayCache && now - this.todayCache.at < 60000 && this.todayCache.online === this.players.size) return this.todayCache.n;
    const ids = new Set(this.s.seenSince.all(now - 86400000).filter((r) => !Game.isBot(r.name)).map((r) => r.id));
    for (const p of this.players.values()) if (!Game.isBot(p.name)) ids.add(p.id);
    this.todayCache = { at: now, online: this.players.size, n: ids.size };
    return ids.size;
  }

  // Moth's lessons: a short dream the first time you reach a turning point (shared/lore.js MOTH_DREAMS)
  mothDream(p, key) {
    if (!MOTH_DREAMS[key] || p.dreaming) return;
    if (this.addLore(p, `md:${key}`)) this.send(p, { t: 'mothDream', key });
  }

  addLore(p, id) {
    p.prog.lore ||= [];
    if (p.prog.lore.includes(id)) return false;
    p.prog.lore.push(id);
    this.quests.evaluate(p, this);
    return true;
  }

  // leave the Dreaming Room: the river sets you down at Vael's feet
  wake(p) {
    const first = !p.prog.woke;
    p.prog.woke = true;
    if (!p.dreaming) return;
    p.dreaming = false;
    const friend = p.wakeNear && this.players.get(p.wakeNear);
    p.wakeNear = null;
    if (friend && !friend.dead && !friend.dreaming) this.teleport(p, Math.floor(friend.s.x / TILE) + 1, Math.floor(friend.s.y / TILE) + 1, `You wake beside ${friend.name}. The river brought you to your friend.`);
    else this.teleport(p, ARRIVE_AT[0], ARRIVE_AT[1], first ? 'You wake on cold cobblestones at the feet of a hooded statue. Riverhub.' : null);
    this.creeps.fx.push({ t: 'summon', x: Math.round(p.s.x), y: Math.round(p.s.y), col: 'arcane' });
    this.broadcastAll({ t: 'sys', m: `🌙 A new dreamer, ${p.name}, has washed up in Riverhub.` });
    this.addNews(`A new dreamer, ${p.name}, washed up in Riverhub`, p);
    this.rosterDirty = true;
  }

  bossReward(p, k, h) {
    const b = BOSSES[k];
    const pr = p.prog;
    pr.bossKills ||= {};
    const first = !pr.bossKills[k];
    pr.bossKills[k] = (pr.bossKills[k] || 0) + 1;
    if (first && FRAGMENTS[k] && this.addLore(p, `f:${k}`)) setTimeout(() => this.send(p, { t: 'fragment', boss: k, text: FRAGMENTS[k] }), 2500);
    this.giveXp(p, b.xp * (first ? 1.5 : 1), `${first ? 'First victory over' : 'Defeated'} ${b.name}!`, { x: h.x, y: h.y });
    const coins = Math.round(b.coins * (0.8 + Math.random() * 0.4) * (1 + (p.der?.coinBonus || 0)));
    p.inv.coins += coins;
    this.send(p, { t: 'coins', n: coins, x: h.x, y: h.y, total: p.inv.coins });
    // a guaranteed epic, and the boss's unique legendary (always on the first kill)
    const base = randomBase(b.level, Math.random, undefined, pr.cls);
    this.giveItem(p, makeItem(base, { rarity: 3, ilvl: b.level }), `from ${b.short}`);
    const ub = Object.entries(BASES).find(([, x]) => x.unique === k)?.[0];
    if (ub && (first || Math.random() < 0.25)) this.giveItem(p, makeItem(ub, { rarity: 4, ilvl: b.level }), `from ${b.short}`);
    if (first && b.title) { pr.title = b.title; this.rosterDirty = true; }
    if (Math.random() < 0.4) this.dropRune(p, b.level + 3, h);
    if (Math.random() < 0.15) this.dropElRune(p, CREEPS[k]?.el, h);
    this.send(p, { t: 'bossDone', name: b.name, first, title: first ? b.title : null, final: !!b.final });
    this.bountyEvent(p, 'kill', { kind: k, night: this.isNight(), elite: true, level: b.level, boss: true });
    this.quests.event(p, 'kill', { kind: k, night: this.isNight(), elite: true, boss: true, worldBoss: true, x: h.x, y: h.y }, this);
    this.sendInv(p);
  }

  // ---- PvP: anywhere outside safe areas (Riverhub, claimed land), both level 5+, never your own party ---------------------
  hostile(p, q) {
    return q && q !== p && !q.dead && !p.dead && !p.dreaming && !q.dreaming && p.prog.level >= PVP_LEVEL && q.prog.level >= PVP_LEVEL
      && this.inArena(p) && this.inArena(q) && !(p.party && p.party === q.party);
  }

  hostilesOf(p) {
    if (p.prog.level < PVP_LEVEL || this.playerSafe(p)) return [];
    return [...this.players.values()].filter((q) => this.hostile(p, q));
  }

  // One attack (sword, skill, rune, aura) landing on another player.
  // opts: { el, crit (chance), burn/chill/shock/poison/curse, root/freeze/stun/silence/fear/blind }
  pvpHit(p, q, dmg, opts = {}) {
    if (!this.hostile(p, q)) return null;
    if (q.iframeUntil > Date.now()) { this.send(q, { t: 'dodged' }); return 0; } // dashed out of the way
    const crit = Math.random() < Math.min(0.5, opts.crit ?? 0.1);
    const amount = Math.max(1, Math.round(dmg * PVP_MULT * (crit ? 1.8 : 1)));
    // crowd control is shorter against players (and capped) so fights stay fun
    const cc = {};
    const cap = (s, max) => Math.min(max, s * 0.5);
    if (opts.root) cc.root = cap(opts.root, 1.5);
    if (opts.freeze || opts.stun) cc.freeze = cap(opts.freeze || opts.stun, 1);
    if (opts.fear) cc.root = Math.max(cc.root || 0, cap(opts.fear, 1));
    if (opts.silence) cc.silence = cap(opts.silence, 2.5);
    if (opts.blind) cc.blind = cap(opts.blind, 3);
    if (opts.chill) cc.chill = cap(opts.chill, 3);
    if (opts.curse) cc.curse = cap(opts.curse, 3);
    if (opts.shock) cc.shock = cap(opts.shock, 3);
    this.broadcastNear(p, { t: 'hit', pid: q.id, a: amount, c: crit ? 1 : 0, x: q.s.x, y: q.s.y - 20, by: p.id, el: opts.el || null });
    this.hurt(q, amount, { name: p.name, player: true, el: opts.el, status: Object.keys(cc).length ? cc : null, dot: opts.dot });
    // element hits already leave their status via hurt(); only add DoTs the element wouldn't
    if ((opts.burn && opts.el !== 'fire') || (opts.poison && opts.el !== 'poison')) {
      const now = Date.now(); q.st ||= {};
      if (opts.burn) q.st.burn = { until: now + 3000, dps: Math.max(q.st.burn?.until > now ? q.st.burn.dps : 0, amount * 0.15) };
      if (opts.poison) { const s0 = q.st.poison?.until > now ? q.st.poison.stacks : 0; q.st.poison = { stacks: Math.min(5, s0 + opts.poison), until: now + 4000, per: Math.max(q.st.poison?.per || 0, amount * 0.05) }; }
      this.sendStatus(q);
    }
    if (q.dead) this.pvpKill(p, q);
    return { amount, crit };
  }

  pvpKill(p, q) {
    const now = Date.now();
    track.pvpKill();
    const last = (p.pvpKills ||= new Map()).get(q.id) || 0;
    if (now - last <= 5 * 60000) return; // no farming the same player
    p.pvpKills.set(q.id, now);
    const xp = 30 + q.prog.level * 12;
    this.giveXp(p, xp, `Defeated ${q.name} (PvP)`, { x: q.s.x, y: q.s.y });
    for (const m of this.partyMembers(p)) if (m !== p && !m.dead && Math.hypot(m.s.x - p.s.x, m.s.y - p.s.y) < SHARE_RANGE) this.giveXp(m, xp * 0.5, `Party: ${p.name} defeated ${q.name}`);
    this.broadcastAll({ t: 'sys', m: `⚔ ${p.name} defeated ${q.name}!` });
    // the arena leaderboard counts every arena victory
    (p.prog.arena ||= { wins: 0, losses: 0 }).wins++;
    (q.prog.arena ||= { wins: 0, losses: 0 }).losses++;
    // and each arena keeps its own record (shown on the board by its south gate)
    const A = this.world.gen.arenaAt(Math.floor(q.s.x / TILE), Math.floor(q.s.y / TILE));
    if (A) {
      ((p.prog.arenaStats ||= {})[A.key] ||= { wins: 0, losses: 0 }).wins++;
      ((q.prog.arenaStats ||= {})[A.key] ||= { wins: 0, losses: 0 }).losses++;
      this.arenaBoards = {};
    }
    this.progress.save(p); this.progress.save(q);
    this.arenaTopAt = 0;
  }

  arenaTopOf(key) {
    this.arenaBoards ||= {};
    const c = this.arenaBoards[key];
    if (c && Date.now() - c.at < 30000) return c.list;
    const list = this.s.arenaTopOf.all(key, key, key).map((r) => [r.name, r.wins, r.losses || 0]);
    this.arenaBoards[key] = { at: Date.now(), list };
    return list;
  }

  arenaTop() {
    if (!this.arenaTopCache || Date.now() - (this.arenaTopAt || 0) > 30000) { this.arenaTopCache = this.s.arenaTop.all().map((r) => [r.name, r.wins, r.losses || 0]); this.arenaTopAt = Date.now(); }
    return this.arenaTopCache;
  }

  // shapes used by skills/runes/auras (x, y = attack centre in world px; players are hit at their chest)
  pvpArea(p, x, y, r, dmg, opts = {}) {
    const out = [];
    for (const q of this.hostilesOf(p)) if (Math.hypot(q.s.x - x, q.s.y - 10 - y) <= r) out.push([q, this.pvpHit(p, q, dmg, opts)]);
    return out;
  }

  pvpCone(p, x, y, ang, arc, len, dmg, opts = {}) {
    for (const q of this.hostilesOf(p)) {
      const dx = q.s.x - x, dy = q.s.y - 10 - y, d = Math.hypot(dx, dy);
      if (d > len || (d > 16 && Math.acos(Math.max(-1, Math.min(1, (dx * Math.cos(ang) + dy * Math.sin(ang)) / d))) > arc / 2)) continue;
      this.pvpHit(p, q, dmg, opts);
    }
  }

  // players along a ray: first one (or all with pierce); returns the first hit distance or null
  pvpRay(p, x, y, ux, uy, range, dmg, opts = {}, { pierce = false, width = 18, maxDist = Infinity } = {}) {
    const hits = [];
    for (const q of this.hostilesOf(p)) {
      const rx = q.s.x - x, ry = q.s.y - 18 - y, along = rx * ux + ry * uy;
      if (along < 0 || along > Math.min(range, maxDist) || Math.abs(rx * uy - ry * ux) > width) continue;
      hits.push([along, q]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    for (const [, q] of pierce ? hits : hits.slice(0, 1)) this.pvpHit(p, q, dmg, opts);
    return hits.length ? hits[0][0] : null;
  }

  pvpSlash(p, dmg, now, opts = {}) {
    if (p.prog.level < PVP_LEVEL || this.playerSafe(p)) return;
    const dirs = [[0, 1], [-1, 0], [1, 0], [0, -1]];
    const [fx, fy] = dirs[p.s.face];
    for (const q of this.hostilesOf(p)) {
      const dx = q.s.x - p.s.x, dy = q.s.y - p.s.y, d = Math.hypot(dx, dy);
      if (d > (p.der.reach || 58) - 6 || (d > 12 && (dx * fx + dy * fy) / d < 0.15)) continue;
      if (p.st?.blind > now && Math.random() < 0.5) { this.broadcastNear(p, { t: 'miss', x: Math.round(q.s.x), y: Math.round(q.s.y - 40) }); continue; }
      this.pvpHit(p, q, dmg, { crit: opts.crit ?? 0.1, ...opts });
    }
  }

  // a character keeps the look it was created with; only Liora the Stylist changes it later
  lookFor(user, raw) {
    let saved = null;
    try { saved = user.look ? JSON.parse(user.look) : null; } catch {}
    return sanitizeLook(saved || raw, { classic: this.classic });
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
    const prog = this.progress.load(user);
    let pos;
    if (user.x != null && !this.world.solid(Math.floor(user.x / TILE), Math.floor(user.y / TILE))) pos = { x: user.x, y: user.y };
    else pos = this.world.findOpen(ARRIVE_AT[0], ARRIVE_AT[1]);
    if (inRiftZone(Math.floor(pos.x / TILE), Math.floor(pos.y / TILE))) pos = this.world.findOpen(ARRIVE_AT[0], ARRIVE_AT[1]); // never wake up inside an old dream
    // Intelligence arrived: give everyone their spent attribute points back once, to spend again
    if (!prog.attrV2) {
      const base = (prog.origin && originResult(prog.origin)?.attrs) || {};
      let spent = 0;
      for (const k of ATTR_KEYS) { const extra = Math.max(0, (prog.attrs[k] || 0) - (base[k] || 0)); spent += extra; prog.attrs[k] = base[k] || 0; }
      prog.points = (prog.points || 0) + spent;
      prog.attrV2 = 1;
      if (spent) setTimeout(() => this.send(p, { t: 'toast', m: `🧠 New attribute: Intelligence! Your ${spent} attribute points were refunded so you can spend them again (C).` }), 3000);
    }
    // skills now scale with Strength, Agility or Intelligence: one more free re-spend
    if (!prog.attrV3) {
      const base = (prog.origin && originResult(prog.origin)?.attrs) || {};
      let spent = 0;
      for (const k of ATTR_KEYS) { const extra = Math.max(0, (prog.attrs[k] || 0) - (base[k] || 0)); spent += extra; prog.attrs[k] = base[k] || 0; }
      prog.points = (prog.points || 0) + spent;
      prog.attrV3 = 1;
      if (spent) setTimeout(() => this.send(p, { t: 'toast', m: `🏹 Skills now scale with Strength, Agility or Intelligence (see each skill in T). Your ${spent} attribute points were refunded so you can spend them again (C).` }), 3500);
    }
    if (!user.look) { user.look = JSON.stringify(look); this.s.savePos.run(pos.x, pos.y, user.look, Date.now(), user.id); } // the look is chosen once, at creation
    const p = {
      id: user.id, user, ws: conn.ws, name: user.name, look, baseLook: look, slashAt: 0, prog, inv: loadInv(user), maxHp: maxHpFor(prog.level), hp: maxHpFor(prog.level), dead: false, hurtAt: 0, party: 0, invites: new Set(), tonicUntil: 0,
      s: makeState(pos.x, pos.y), inputs: [], lastSeq: 0, starved: 0, lastB: 0,
      subs: new Set(), chunkKey: null, undone: new Set(),
      edits: bucket(25, 60), chat: bucket(0.8, 4), emotes: bucket(1, 3), travelAt: 0,
    };
    conn.player = p;
    this.players.set(user.id, p);
    p.joinedAt = Date.now(); track.join(user.guest);
    this.ensureTree(p);
    if (!prog.kit) {
      // first visit: the outfit picked in the creator becomes your starter kit
      prog.kit = true;
      for (const it of starterKit()) p.inv.eq[BASES[it.base].slot] = it;
      addItem(p.inv, makeItem('potion'));
    }
    this.dropForbidden(p);
    this.recompute(p);
    p.hp = p.maxHp;
    this.send(p, {
      t: 'welcome', id: p.id, name: p.name, guest: !!user.guest, admin: !!user.admin, look, v: BOOT_ID, kinds: CREEP_KINDS_LIST, partyToken: this.inviteToken(p.id),
      x: p.s.x, y: p.s.y, tick: this.tick, tickRate: TICK_RATE, classic: this.classic,
      day: { len: DAY_MS, phase: ((Date.now() - this.epoch) % DAY_MS) / DAY_MS },
      claims: this.world.claimsList(), arenas: this.world.gen.arenas, towns: this.world.gen.towns,
    });
    this.updateSubscriptions(p, true);
    this.rosterDirty = true;
    if (!prog.origin) p.dreaming = true; // still asleep in the Dreaming Room
    else this.system(`${p.name} arrived${user.guest ? ' (guest)' : ''}.`);
    // daily bounties, login streak, banked rewards
    const d = this.progress.daily(p);
    this.stats(p);
    this.sendInv(p);
    this.send(p, { t: 'npcs', list: this.npcList() });
    this.send(p, { t: 'bosses', list: this.bosses.list() });
    this.quests.evaluate(p, this);
    if (!prog.origin) this.send(p, { t: 'dream', ask: true });
    else if (!prog.woke) this.send(p, { t: 'dream', ask: false });
    this.sendBounties(p);
    if (d.fresh) this.send(p, { t: 'daily', streak: d.streak, bonus: d.bonus });
    if (d.bonus) this.giveXp(p, d.bonus, `Day ${d.streak} login streak`);
    if (prog.pendingXp) { const n = prog.pendingXp; prog.pendingXp = 0; this.giveXp(p, n, 'Friend bonus while you were away'); }
    // friends who joined through your invite link start in your party
    if (user.ref && !prog.refJoined) {
      prog.refJoined = true;
      const inviter = this.players.get(user.ref);
      if (inviter) this.joinParty(p, inviter);
      this.giveXp(p, 60, 'Friend starter boost');
    }
    console.log(`[join] ${p.name}${user.guest ? ' (guest)' : ''} — ${this.players.size} online`);
    this.send(p, { t: 'news', items: this.recentNews(), init: true });
  }

  leave(p, replaced = false) {
    if (this.players.get(p.id) !== p) return;
    if (p.rift) this.rifts.leave(p); // back to the Riftstone before the position is saved
    this.players.delete(p.id);
    if (!replaced) track.leave((Date.now() - (p.joinedAt || Date.now())) / 1000);
    this.s.savePos.run(p.s.x, p.s.y, JSON.stringify(p.look), Date.now(), p.id);
    this.progress.save(p);
    this.s.setInv.run(JSON.stringify(p.inv), p.id);
    if (p.party) this.leaveParty(p);
    if (p.trade) this.trades.cancel(p, `${p.name} left.`);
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
      case 'look': return this.send(p, { t: 'toast', m: 'Visit Liora the Stylist in Riverhub to change your look.', bad: true });
      case 'restyle': {
        if (!this.nearOf(this.stylists, p)) return this.send(p, { t: 'toast', m: 'Walk closer to the stylist.', bad: true });
        const cost = restyleCost(p.prog.level);
        if (p.inv.coins < cost) return this.send(p, { t: 'toast', m: `A new look costs ${cost} coins.`, bad: true });
        p.inv.coins -= cost;
        this.sendInv(p);
        this.send(p, { t: 'toast', m: `✂️ Liora works her magic. (−${cost} coins)` });
        const L = sanitizeLook(msg.look, { classic: this.classic });
        p.baseLook = { ...p.baseLook, bt: L.bt, skin: L.skin, head: L.head, hair: L.hair, hairColor: L.hairColor, classic: L.classic };
        this.recompute(p);
        this.s.savePos.run(p.s.x, p.s.y, JSON.stringify(p.look), Date.now(), p.id);
        return;
      }
      case 'equip': {
        const err = equip(p.inv, msg.uid, p.prog.level, p.prog.cls);
        if (err) return this.send(p, { t: 'toast', m: err, bad: true });
        return this.gearChanged(p);
      }
      case 'unequip': {
        const err = unequip(p.inv, msg.slot);
        if (err) return this.send(p, { t: 'toast', m: err, bad: true });
        return this.gearChanged(p);
      }
      case 'use': {
        const it = p.inv.bag.find((x) => x.uid === msg.uid);
        if (!it || BASES[it.base].slot !== 'use' || p.dead) return;
        const b = BASES[it.base];
        if (b.heal) { if (p.hp >= p.maxHp) return this.send(p, { t: 'toast', m: 'Already at full health.' }); p.hp = Math.min(p.maxHp, p.hp + p.maxHp * b.heal); }
        if (b.mana) { if (p.mana >= p.maxMana) return this.send(p, { t: 'toast', m: 'Your mana is already full.' }); p.mana = Math.min(p.maxMana, p.mana + p.maxMana * b.mana); }
        if (b.buff === 'xp') { p.tonicUntil = Date.now() + 10 * 60000; this.send(p, { t: 'toast', m: 'XP Tonic: +25% XP for 10 minutes!' }); }
        if (it.base === 'elrune') return this.send(p, { t: 'toast', m: `Bring the ${it.name} to Ysolde the Runesmith in Riverhub to inscribe it into a weapon.` });
        if (it.base === 'rune') { p.prog.sp = (p.prog.sp || 0) + 1; this.send(p, { t: 'toast', m: 'The rune dissolves into light: +1 skill point! (T to open the skill tree)' }); this.send(p, { t: 'used', base: 'rune' }); }
        if ((it.qty || 1) > 1) it.qty--; else takeFromBag(p.inv, it.uid);
        this.send(p, { t: 'used', base: it.base });
        this.sendInv(p);
        return this.stats(p);
      }
      case 'trash': { takeFromBag(p.inv, msg.uid); return this.sendInv(p); }
      case 'attr': {
        if (!ATTR_KEYS.includes(msg.k) || !(p.prog.points > 0)) return;
        p.prog.points--;
        p.prog.attrs[msg.k]++;
        return this.gearChanged(p);
      }
      case 'origin': {
        if (p.prog.origin) return;
        const r = originResult(msg.answers);
        if (!r) return this.bad(conn);
        p.prog.origin = msg.answers;
        for (const k of ATTR_KEYS) p.prog.attrs[k] += r.attrs[k];
        p.inv.coins += r.coins;
        for (const g of r.gifts) this.giveItem(p, makeItem(g, { rarity: 1 }), 'a keepsake from the world you came from');
        this.gearChanged(p);
        p.hp = p.maxHp;
        this.wake(p);
        return this.stats(p);
      }
      case 'shrine': {
        const sx = (SHRINE_AT[0] + 1.5) * TILE, sy = (SHRINE_AT[1] + 0.5) * TILE;
        if (Math.hypot(p.s.x - sx, p.s.y - sy) > 3.5 * TILE) return this.send(p, { t: 'toast', m: 'Walk closer to the shrine.', bad: true });
        const lines = [...SHRINE_LINES];
        if (p.hp < p.maxHp || p.st) { p.hp = p.maxHp; p.st = null; this.sendStatus?.(p); this.stats(p); lines.push('You touch the water. Every ache washes out of you.'); }
        return this.send(p, { t: 'dialog', npc: 'shrine', name: 'The Shrine of Waking', title: 'Vael’s pool', portrait: 'vael', lines });
      }
      case 'chest': case 'chestPut': case 'chestTake': case 'chestCoins': return this.onChest(p, msg);
      case 'well': {
        const w = this.wells.find(([x, y]) => Math.hypot(p.s.x - (x + 1) * TILE, p.s.y - (y + 0.5) * TILE) <= 3 * TILE);
        if (!w) return this.send(p, { t: 'toast', m: 'Walk closer to the well.', bad: true });
        if (p.dead) return;
        p.hp = p.maxHp; p.mana = p.maxMana; p.st = null;
        this.sendStatus?.(p); this.stats(p);
        this.send(p, { t: 'toast', m: '💧 The cool water washes every ache away. Health and mana restored.' });
        this.broadcastNear(p, { t: 'fx', k: 'rally', id: p.id, x: p.s.x, y: p.s.y, f: p.s.face });
        return;
      }
      case 'woke': { if (p.prog.origin) this.wake(p); return; }
      case 'statue': {
        if (Math.hypot(p.s.x - (STATUE_AT[0] + 1) * TILE, p.s.y - (STATUE_AT[1] + 0.5) * TILE) > 3.5 * TILE) return this.send(p, { t: 'toast', m: 'Walk closer to the statue.', bad: true });
        this.addLore(p, 'statue');
        const done = this.quests.state(p).done;
        return this.send(p, { t: 'dialog', npc: 'vael', name: 'The Statue of Vael', title: 'Lord of Riverworlds', portrait: 'vael', lines: [...PLAQUE, SCRATCHED, STATUE_LINES[statueStage(done)]], choices: [{ label: 'Look under the hood…', msg: { t: 'hood' } }] });
      }
      case 'hood': {
        if (Math.hypot(p.s.x - (STATUE_AT[0] + 1) * TILE, p.s.y - (STATUE_AT[1] + 0.5) * TILE) > 3.5 * TILE) return;
        this.addLore(p, 'hood');
        return this.send(p, { t: 'dialog', npc: 'moth', name: 'Under the hood', portrait: 'vael', lines: HOOD, eerie: true });
      }
      case 'moth': {
        const rm = this.riftMoths().find((n) => Math.hypot(p.s.x - n.x, p.s.y - n.y) <= 3 * TILE);
        if (rm) { p.riftMothI = ((p.riftMothI ?? Math.floor(Math.random() * RIFT_MOTH_LINES.length)) + 1) % RIFT_MOTH_LINES.length; return this.send(p, { t: 'dialog', npc: 'moth', name: 'Moth', title: 'keeping watch', portrait: 'moth', lines: [RIFT_MOTH_LINES[p.riftMothI]] }); }
        if (Math.hypot(p.s.x - MOTH.x, p.s.y - MOTH.y) > 3 * TILE) return this.send(p, { t: 'toast', m: 'Walk closer to Moth.', bad: true });
        const list = MOTH_WHISPERS[mothStage(this.quests.state(p).done)];
        p.mothI = ((p.mothI ?? Math.floor(Math.random() * list.length)) + 1) % list.length;
        return this.send(p, { t: 'dialog', npc: 'moth', name: 'Moth', title: 'a cat, apparently', portrait: 'moth', lines: [list[p.mothI]] });
      }
      case 'shop': {
        const n = this.merchants.near(p, msg.id);
        if (this.runesmiths.some((r) => r.id === msg.id)) return this.send(p, { t: 'toast', m: 'A new version of Riverworlds is out: please refresh the page (F5) to talk to Ysolde.', bad: true });
        if (!n) return this.send(p, { t: 'toast', m: 'Walk closer to the merchant.', bad: true });
        return this.send(p, { t: 'shopOpen', id: n.id, name: n.name, kind: n.kind, stock: this.stockFor(p, n), until: n.until || 0 });
      }
      case 'buy': {
        const n = this.merchants.near(p, msg.id);
        if (!n) return;
        const entry = this.stockFor(p, n).find((e) => e.item.uid === msg.uid);
        if (!entry) return this.send(p, { t: 'toast', m: 'Sold out!', bad: true });
        if (p.inv.coins < entry.price) return this.send(p, { t: 'toast', m: 'Not enough coins.', bad: true });
        if (p.inv.bag.length >= 30 && !BASES[entry.item.base].stack) return this.send(p, { t: 'toast', m: 'Your bag is full.', bad: true });
        p.inv.coins -= entry.price;
        const bought = { ...entry.item, uid: `${entry.item.uid}-${p.id}-${Date.now().toString(36)}` };
        addItem(p.inv, bought);
        if (!BASES[bought.base].stack) ((p.prog.bought ||= {})[n.kind === 'wanderer' ? `w${n.id}` : `s${Math.floor(Date.now() / SHOP_WINDOW)}`] ||= []).push(entry.item.uid);
        this.send(p, { t: 'bought', item: bought, price: entry.price });
        this.quests.event(p, 'buy', { n: 1 }, this);
        this.sendInv(p);
        return this.send(p, { t: 'shopOpen', id: n.id, name: n.name, kind: n.kind, stock: this.stockFor(p, n), until: n.until || 0 });
      }
      case 'sell': {
        if (!this.merchants.near(p, msg.id)) return;
        const it = takeFromBag(p.inv, msg.uid);
        if (!it) return;
        const c = sellPrice(it) * (it.qty || 1);
        p.inv.coins += c;
        this.send(p, { t: 'sold', name: it.name, coins: c });
        this.quests.event(p, 'sell', { n: 1 }, this);
        return this.sendInv(p);
      }
      case 'act':
        if (msg.a === 'slash') this.onSlash(p, msg.f, msg);
        return;
      case 'invite': return this.invite(p, this.players.get(msg.id));
      case 'tradeReq': return this.trades.request(p, this.players.get(msg.id));
      case 'tradeAccept': return this.trades.accept(p, msg.id);
      case 'tradeDecline': return this.trades.decline(p, msg.id);
      case 'tradeOffer': return this.trades.offer(p, msg);
      case 'tradeOk': return this.trades.confirm(p, msg.v !== false);
      case 'tradeCancel': return this.trades.cancel(p);
      case 'accept': {
        const from = this.players.get(msg.id);
        if (!from || !p.invites.has(from.id)) return this.send(p, { t: 'toast', m: 'That invite expired.', bad: true });
        p.invites.delete(from.id);
        return this.joinParty(p, from);
      }
      case 'leaveParty': return this.leaveParty(p);
      case 'joinLink': return this.joinByLink(p, msg.token);
      case 'inscribe': {
        if (!this.nearOf(this.runesmiths, p)) return this.send(p, { t: 'toast', m: 'A runesmith does the inscribing: Ysolde in Riverhub or Corvin in Lanternrest.', bad: true });
        const rune = p.inv.bag.find((x) => x.uid === msg.rune && x.base === 'elrune');
        const w = p.inv.eq.weapon?.uid === msg.weapon ? p.inv.eq.weapon : p.inv.bag.find((x) => x.uid === msg.weapon && BASES[x.base].slot === 'weapon');
        if (!rune || !w) return this.send(p, { t: 'toast', m: 'Pick a weapon and a rune.', bad: true });
        const cost = inscribeCost(w);
        if (p.inv.coins < cost) return this.send(p, { t: 'toast', m: `Inscribing costs ${cost} 🪙.`, bad: true });
        p.inv.coins -= cost;
        takeFromBag(p.inv, rune.uid);
        const base = BASES[w.base];
        w.name = w.name.replace(/ of (Embers|Frost|Storms|Venom|Shadows|Light)$/, '');
        if (!base.unique) w.name += ` ${WEAPON_EL[rune.el]}`;
        if (!w.runed) w.stats.dmgPct = (w.stats.dmgPct || 0) + 10;
        w.el = rune.el; w.runed = true;
        this.gearChanged(p);
        this.creeps.fx.push({ t: 'lootbeam', x: Math.round(p.s.x), y: Math.round(p.s.y), r: 4 });
        this.send(p, { t: 'inscribed', name: w.name, el: rune.el, cost });
        return;
      }
      case 'partyRules': {
        const pt = this.partyOf(p);
        if (!pt || pt.leader !== p.id) return this.send(p, { t: 'toast', m: 'Only the party leader can change the rules.', bad: true });
        const R = { xp: ['bonus', 'equal'], loot: ['ffa', 'round', 'random'], coins: ['own', 'split'] };
        for (const k of Object.keys(R)) if (R[k].includes(msg[k])) pt.rules[k] = msg[k];
        this.sendParty(pt);
        for (const id of pt.members) { const q = this.players.get(id); if (q && q !== p) this.send(q, { t: 'toast', m: `${p.name} changed the party rules.` }); }
        return;
      }
      case 'kick': {
        const pt = this.partyOf(p), q = this.players.get(msg.id);
        if (!pt || pt.leader !== p.id || !q || q.party !== pt.id || q === p) return;
        this.send(q, { t: 'toast', m: `${p.name} removed you from the party.`, bad: true });
        return this.leaveParty(q);
      }
      case 'skill': return this.skills.use(p, msg.i | 0, msg.x, msg.y);
      case 'rune': return this.skills.useRune(p, String(msg.k || ''), msg.x, msg.y);
      case 'learnNode': {
        const err = canLearn(p.prog, msg.id);
        if (err) return this.send(p, { t: 'toast', m: err, bad: true });
        const n = ALL_NODES[msg.id];
        p.prog.sp--;
        p.prog.tree[msg.id] = (p.prog.tree[msg.id] || 0) + 1;
        if (n.kind === 'rune' && !p.prog.runes.includes(n.rune)) { p.prog.runes.push(n.rune); this.barAdd(p, `r:${n.rune}`); }
        if (n.kind === 'class' && p.prog.tree[msg.id] === 1) this.barAdd(p, `c:${n.skill}`); // a freshly learned class skill goes on the hotbar
        this.gearChanged(p);
        this.send(p, { t: 'nodeLearned', id: msg.id, rank: p.prog.tree[msg.id] });
        return;
      }
      case 'resetTree': {
        const cost = 25 * p.prog.level;
        if (p.inv.coins < cost) return this.send(p, { t: 'toast', m: `Resetting costs ${cost} 🪙.`, bad: true });
        p.inv.coins -= cost;
        const spent = Object.values(p.prog.tree || {}).reduce((a, b) => a + b, 0);
        p.prog.sp += spent; p.prog.tree = {}; p.prog.runes = [];
        p.prog.bar = p.prog.bar.map((e) => (e && e.startsWith('r:') ? null : e));
        this.gearChanged(p);
        return this.send(p, { t: 'toast', m: `Your skill tree is reset: ${spent} points back. ✨` });
      }
      case 'setPrimary': { // the click / tap / F attack: a weapon swing (null) or a learned skill
        const e = msg.e ?? null;
        const ok = e === null || (/^c:[0-3]$/.test(e) && p.prog.cls && rank(p.prog, `cls_${CLASSES[p.prog.cls].skills[+e.slice(2)]?.key}`) > 0) || (/^r:\w+$/.test(e) && (p.prog.runes || []).includes(e.slice(2)));
        if (!ok) return;
        p.prog.primary = e;
        return this.sendInv(p);
      }
      case 'setBar': {
        if (!Array.isArray(msg.bar) || msg.bar.length !== 8) return;
        const clsOk = (e) => /^c:[0-3]$/.test(e) && p.prog.cls && rank(p.prog, `cls_${CLASSES[p.prog.cls].skills[+e.slice(2)]?.key}`) > 0;
        const ok = (e) => e === null || e === 'potion' || e === 'mpotion' || clsOk(e) || (/^r:\w+$/.test(e) && p.prog.runes.includes(e.slice(2)));
        if (!msg.bar.every(ok)) return;
        p.prog.bar = msg.bar;
        return this.sendInv(p);
      }
      case 'chooseClass': {
        const c = CLASSES[msg.cls];
        if (!c || p.prog.cls || p.prog.level < CLASS_LEVEL) return;
        const pos = this.quests.npcPos[c.trainer];
        if (!pos || Math.hypot(pos.x - p.s.x, pos.y - p.s.y) > 3 * TILE) return this.send(p, { t: 'toast', m: `Talk to your trainer to become a ${c.name}.`, bad: true });
        p.prog.cls = msg.cls;
        this.dropForbidden(p);
        this.gearChanged(p);
        this.rosterDirty = true;
        this.send(p, { t: 'classChosen', cls: msg.cls });
        this.broadcastAll({ t: 'sys', m: `${c.icon} ${p.name} became a ${c.name}!` });
        this.addNews(`${p.name} became a ${c.name}`, p);
        this.quests.evaluate(p, this);
        return;
      }
      case 'talk': {
        const pos = this.quests.npcPos[msg.npc];
        if (!pos || Math.hypot(pos.x - p.s.x, pos.y - p.s.y) > 3 * TILE) return this.send(p, { t: 'toast', m: 'Walk closer to talk.', bad: true });
        const d = this.quests.talk(p, msg.npc, this);
        this.send(p, { t: 'dialog', ...d });
        return this.quests.evaluate(p, this);
      }
      case 'qaccept': {
        if (this.quests.accept(p, msg.id, this)) this.send(p, { t: 'questStart', id: msg.id });
        return;
      }
      case 'qabandon': {
        const q = this.quests.state(p);
        q.side = q.side.filter((x) => x.id !== msg.id);
        return this.quests.evaluate(p, this);
      }
      case 'travel': if (p.rift) return; return this.onTravel(p, msg);
      case 'riftEnter': return this.rifts.enter(p);
      case 'riftGo': return this.rifts.ready(p);
      case 'riftBoard': return this.send(p, { t: 'riftBoard', list: this.rifts.records() });
      case 'waystones': this.send(p, { t: 'waystones', list: [...this.homeSpots(p), ...this.world.waystones().map((w) => ({ ...w, known: this.knowsWay(p, w) }))] }); return;
      case 'arenaBoard': {
        const A = this.world.gen.arenas.find((a) => a.key === msg.key);
        if (!A || Math.hypot(p.s.x - (A.board[0] + 1) * TILE, p.s.y - (A.board[1] + 0.5) * TILE) > 4 * TILE) return this.send(p, { t: 'toast', m: 'Walk up to the board to read it.', bad: true });
        return this.send(p, { t: 'arenaBoard', key: A.key, name: A.name, color: A.color, list: this.arenaTopOf(A.key), me: p.prog.arenaStats?.[A.key] || { wins: 0, losses: 0 } });
      }
      case 'arenaTop': return this.send(p, { t: 'arenaTop', list: this.arenaTop(), me: p.prog.arena || { wins: 0, losses: 0 } });
      case 'upgrade': {
        const r = this.auth.upgrade(p.user, msg.pass);
        if (r.error) this.send(p, { t: 'toast', m: r.error, bad: true });
        else { p.user = r.user; this.addNews(`${p.name} gave the river their name and stayed`, p); this.send(p, { t: 'upgraded' }); this.quests.evaluate(p, this); this.send(p, { t: 'toast', m: 'Account created — your progress is saved. Welcome!' }); this.rosterDirty = true; }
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
    let placed = 0;
    let placedOnClaim = 0;
    let spent = 0;
    for (const e of msg.list) {
      if (!Array.isArray(e) || e.length !== 4) continue;
      const [x, y, layer, v] = e;
      if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) > 4096 || Math.abs(y) > 4096) continue;
      if (!take(p.edits)) { err = 'Slow down a little!'; rejected.push([x, y]); continue; }
      if (Math.hypot(x + 0.5 - ptx, y + 0.5 - pty) > BUILD_RANGE + 1 && !p.user.admin) { err = 'Too far away — walk closer to build.'; rejected.push([x, y]); continue; }
      const def = layer === 'o' && v ? OBJ_BY_ID[v] : null;
      if (p.prog.level < BUILD_LEVEL && !p.user.admin) { err = `You build on your own plot, and claiming one unlocks at level ${BUILD_LEVEL}, after you choose a class.`; rejected.push([x, y]); continue; }
      if (def?.hidden) { err = 'That can\u2019t be built.'; rejected.push([x, y]); continue; }
      if (def && unlockLevel(def) > p.prog.level && !p.user.admin) { err = `${def.name} unlocks at level ${unlockLevel(def)}.`; rejected.push([x, y]); continue; }
      // building costs coins; taking down your own work gives half back (the land's own trees give nothing)
      const free = p.user.admin || this.freeBuild;
      const cost = free ? 0 : buildCost(layer, v);
      if (cost && (p.inv.coins || 0) < cost) { err = `Not enough coins: ${def ? def.name : 'that'} costs ${cost} 🪙.`; rejected.push([x, y]); continue; }
      let refund = 0;
      if (!free && layer === 'o' && !v) {
        let oid = this.world.tile(x, y).o, ax = x, ay = y;
        if (!oid) { const cov = this.world.coverAt(x, y); if (cov) { oid = cov.id; ax = cov.ax; ay = cov.ay; } }
        if (oid && this.s.placerOf.get(ax, ay, oid)?.user_id === p.id) refund = Math.floor(buildCost('o', oid) * REFUND);
      }
      const r = this.world.edit(p.user, x, y, layer, v, { text: msg.text, name: msg.name });
      if (r.error) { err = r.error; rejected.push([x, y]); continue; }
      if (r.changes?.length && (cost || refund)) { p.inv.coins = (p.inv.coins || 0) - cost + refund; spent += cost - refund; }
      this.collect(byChunk, r.changes);
      if (def && r.changes?.length) {
        placed++;
        const cl = this.world.claims.get(`${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`);
        const onClaim = !!cl && cl.owner === p.id;
        if (onClaim) placedOnClaim++;
        this.quests.event(p, 'place', { key: def.key, onClaim }, this);
      }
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
    if (spent) { this.sendInv(p); this.send(p, { t: 'spent', n: spent }); }
    if (placed) {
      // building earns a little XP (capped per minute so it can't be farmed)
      const now = Date.now();
      if (!p.buildWin || now - p.buildWin.t > 60000) p.buildWin = { t: now, n: 0 };
      const n = Math.min(placed, 15 - p.buildWin.n);
      if (n > 0) { p.buildWin.n += n; this.giveXp(p, n * 3, 'Building'); }
      this.bountyEvent(p, 'build', { n: placed });
      this.quests.event(p, 'build', { n: placed - placedOnClaim, onClaim: false }, this);
      if (placedOnClaim) this.quests.event(p, 'build', { n: placedOnClaim, onClaim: true }, this);
    }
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
    // undoing a placement gives its price back; undoing a removal buys it again (at the refund price)
    const free = p.user.admin || this.freeBuild;
    const back = free ? 0 : buildCost(e.layer, e.after) - (e.layer === 'o' && !e.after ? Math.floor(buildCost('o', before) * REFUND) : 0);
    if (back < 0 && (p.inv.coins || 0) < -back) { this.send(p, { t: 'toast', m: `Not enough coins to put it back (${-back} 🪙).`, bad: true }); p.undone.delete(e.id); return; }
    const r = this.world.edit(p.user, e.x, e.y, e.layer, before, extra);
    if (r.error) { this.send(p, { t: 'toast', m: r.error, bad: true }); return; }
    if (back) { p.inv.coins = (p.inv.coins || 0) + back; this.sendInv(p); }
    // the undo itself is logged as an edit; mark it so repeated undo walks further back
    const latest = this.s.editsByUserSince.all(p.id, since)[0];
    if (latest) p.undone.add(latest.id);
    const by = new Map();
    this.collect(by, r.changes);
    for (const { c, list } of by.values()) this.broadcastTiles(c, list);
  }

  // waystones you can travel to: Riverhub's, your own, and every one you've stood next to
  knowsWay(p, w) {
    return (w.x === 2 && w.y === -2) || w.owner === p.name || (p.prog.ways || []).includes(`${w.x},${w.y}`);
  }

  attuneWays(p) {
    if (!this.wayCache || Date.now() - this.wayCacheAt > 10000) { this.wayCache = this.world.waystones(); this.wayCacheAt = Date.now(); }
    for (const w of this.wayCache) {
      if (Math.hypot(p.s.x - (w.x + 0.5) * TILE, p.s.y - (w.y + 1) * TILE) > 4 * TILE || this.knowsWay(p, w)) continue;
      (p.prog.ways ||= []).push(`${w.x},${w.y}`);
      this.send(p, { t: 'toast', m: `🧭 You attune to the waystone of ${w.name}. You can travel here from any waystone now.` });
    }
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
    const target = (msg.home ? this.homeSpots(p) : this.world.waystones()).find((w) => w.x === msg.x && w.y === msg.y);
    if (!target) { this.send(p, { t: 'toast', m: 'That waystone is gone.', bad: true }); return; }
    if (!target.home && !this.knowsWay(p, target) && !p.user.admin) { this.send(p, { t: 'toast', m: `You haven't been to ${target.name} yet: walk there once to attune to its waystone.`, bad: true }); return; }
    p.travelAt = now;
    this.teleport(p, target.x, target.y + 1, target.home ? 'Home again. Your own patch of the valley.' : `Travelled to ${target.name}`);
  }

  // your claimed plots, as travel destinations from any waystone (the middle of each plot)
  homeSpots(p) {
    if (!p.user || p.user.guest) return [];
    const mine = this.s.claimsOf.all(p.id);
    return mine.map((c, i) => ({ x: c.cx * CHUNK + CHUNK / 2, y: c.cy * CHUNK + CHUNK / 2 - 1, name: mine.length > 1 ? `Your home ${i + 1}` : 'Your home', owner: 'your plot', home: true, known: true }));
  }

  teleport(p, tx, ty, note) {
    const pos = this.world.findOpen(tx, ty);
    p.s.x = pos.x; p.s.y = pos.y;
    p.inputs.length = 0;
    // tell the client it moved BEFORE streaming the new terrain, so it never treats the fresh
    // chunks as "far away" (from where it used to be) and throws them out
    this.send(p, { t: 'teleport', x: pos.x, y: pos.y, note });
    this.updateSubscriptions(p, true);
  }

  // ---- storage chests (built chests; only their owner can open them) ---------------------
  onChest(p, msg) {
    const x = msg.x, y = msg.y;
    if (!Number.isInteger(x) || !Number.isInteger(y) || p.dead) return;
    if (Math.hypot(p.s.x - (x + 0.5) * TILE, p.s.y - (y + 0.5) * TILE) > 2.5 * TILE) return this.send(p, { t: 'toast', m: 'Walk closer to the chest.', bad: true });
    const ch = this.world.chest(x, y);
    if (!ch) return this.send(p, { t: 'toast', m: 'This old chest is rusted shut. Build your own to store things.', bad: true });
    if (ch.owner !== p.id) return this.send(p, { t: 'toast', m: 'This chest is locked: it belongs to someone else.', bad: true });
    const bad = (m) => this.send(p, { t: 'toast', m, bad: true });
    if (msg.t === 'chestPut') {
      const i = p.inv.bag.findIndex((it) => it.uid === msg.uid);
      if (i < 0) return;
      const it = p.inv.bag[i];
      const stack = BASES[it.base].stack && ch.items.find((c) => c.base === it.base);
      if (!stack && ch.items.length >= ch.slots) return bad('The chest is full.');
      p.inv.bag.splice(i, 1);
      if (stack) stack.qty = (stack.qty || 1) + (it.qty || 1); else ch.items.push(it);
    } else if (msg.t === 'chestTake') {
      const i = ch.items.findIndex((it) => it.uid === msg.uid);
      if (i < 0) return;
      if (!addItem(p.inv, ch.items[i])) return bad('Your bag is full.');
      ch.items.splice(i, 1);
    } else if (msg.t === 'chestCoins') {
      if (msg.dir === 'in') { ch.coins += p.inv.coins; p.inv.coins = 0; } else { p.inv.coins += ch.coins; ch.coins = 0; }
    }
    if (msg.t !== 'chest') {
      // bag and chest are saved in one transaction, so nothing can be lost or doubled
      this.world.tx(() => { this.world.saveChest(ch); this.s.setInv.run(JSON.stringify(p.inv), p.id); });
      this.sendInv(p);
    }
    this.send(p, { t: 'chest', x, y, name: ch.name, slots: ch.slots, items: ch.items, coins: ch.coins });
  }

  onChat(p, raw) {
    const text = cleanText(raw, 200);
    if (!text || !take(p.chat)) return;
    if (text.startsWith('/')) return this.command(p, text);
    track.chat();
    this.broadcastAll({ t: 'chat', id: p.id, m: text });
  }

  command(p, text) {
    const [cmd, ...args] = text.slice(1).split(' ');
    const reply = (m, bad = false) => this.send(p, { t: 'toast', m, bad });
    const tx = Math.floor(p.s.x / TILE), ty = Math.floor(p.s.y / TILE);
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    switch (cmd.toLowerCase()) {
      case 'help':
        return reply('/who · /trade <name> · /invite <name> · /accept · /leave · /p <msg> · /top · /stats · /claim · /unclaim · /spawn · /me' + (p.user.admin ? ' · admin: /tp <name> · /rollback <name> <minutes>' : ''));
      case 'weaken': { // admin: bring the nearest awake world boss to 1 HP (testing boss deaths)
        if (!p.user.admin) return reply('Admins only.', true);
        const b = [...this.creeps.list.values()].filter((c) => CREEPS[c.kind]?.worldBoss).sort((x, y) => Math.hypot(x.x - p.s.x, x.y - p.s.y) - Math.hypot(y.x - p.s.x, y.y - p.s.y))[0];
        if (!b) return reply('No world boss awake nearby.', true);
        b.hp = 1;
        return reply(`${CREEPS[b.kind].name} is at 1 HP.`);
      }
      case 'die': { // admin: test the fall and the Shrine of Waking
        if (!p.user.admin) return reply('Admins only.', true);
        if (!p.dead) { p.hp = 0; this.knockOut(p, { name: 'the river' }); this.stats(p); }
        return;
      }
      case 'setlevel': {
        if (!p.user.admin) return reply('Admins only.', true);
        const n = Math.max(1, Math.min(MAX_LEVEL, parseInt(args[0], 10) || 1));
        if (args[1]) { const who = [...this.players.values()].find((x) => x.name.toLowerCase() === args[1].toLowerCase()); if (!who) return reply('No such player.', true); p = who; }
        p.prog.level = n; p.prog.xp = 0;
        this.ensureTree(p);
        p.prog.sp = Math.max(0, n - 1 - Object.values(p.prog.tree).reduce((x, y) => x + y, 0));
        this.quests.state(p);
        for (const id of ['m1', 'm2', 'm3']) if (n > 3 && !p.prog.q.done.includes(id)) p.prog.q.done.push(id);
        this.gearChanged(p); this.sendInv(p); this.quests.evaluate(p, this); this.rosterDirty = true;
        return reply(`Level set to ${n}.`);
      }
      case 'god':
        if (!p.user.admin) return reply('Admins only.', true);
        p.god = !p.god;
        return reply(p.god ? 'God mode on.' : 'God mode off.');
      case 'summon': {
        if (!p.user.admin) return reply('Admins only.', true);
        if (!CREEPS[args[0]] || CREEPS[args[0]].worldBoss) return reply('Unknown creature.', true);
        const c = this.creeps.spawn(args[0], tx + 3, ty, this.isNight(), { elite: args[1] === 'elite' });
        c.x = p.s.x + 90 + Math.random() * 160; c.y = p.s.y - 100 + Math.random() * 200; c.hx = c.x; c.hy = c.y;
        return reply(`Summoned ${CREEPS[args[0]].name}.`);
      }
      case 'giverune': {
        if (!p.user.admin) return reply('Admins only.', true);
        this.dropElRune(p, args[0], { x: p.s.x, y: p.s.y });
        return this.sendInv(p);
      }
      case 'riftnext': case 'riftskip': { // admin: steer a rift for testing
        if (!p.user.admin) return reply('Admins only.', true);
        const run = this.rifts.runs.get(p.rift);
        if (!run) return reply('Not in a rift.', true);
        if (cmd === 'riftnext' && ['fight', 'chase', 'circle', 'siege', 'boss'].includes(args[0])) { run.floors[run.floor + 1] = args[0]; return reply(`Next floor: ${args[0]}.`); }
        for (const id of run.creeps) this.creeps.list.delete(id);
        run.t = 0; run.wave = run.waves || 0; if (run.type === 'chase' && run.thief) this.creeps.list.delete(run.thief);
        return reply('Skipped.');
      }
      case 'give': {
        if (!p.user.admin) return reply('Admins only.', true);
        if (!BASES[args[0]]) return reply('Unknown item.', true);
        this.giveItem(p, makeItem(args[0], { rarity: Math.min(4, parseInt(args[1], 10) || 0), ilvl: p.prog.level }), 'an admin');
        this.sendInv(p);
        return reply('Given.');
      }
      case 'goto': {
        if (!p.user.admin) return reply('Admins only.', true);
        const pos = this.quests.npcPos[args[0]] || (this.bosses.state[args[0]] && { x: this.bosses.state[args[0]].lair.x + 200, y: this.bosses.state[args[0]].lair.y }) || this.world.findOpen(parseInt(args[0], 10) || 0, parseInt(args[1], 10) || 0);
        p.s.x = pos.x; p.s.y = pos.y + 20;
        this.send(p, { t: 'teleport', x: p.s.x, y: p.s.y });
        return reply('Whoosh.');
      }
      case 'who':
        return reply([...this.players.values()].map((q) => q.name + (q.user.guest ? '*' : '')).join(', '));
      case 'invite': {
        const q = [...this.players.values()].find((x) => x.name.toLowerCase() === args.join(' ').toLowerCase());
        return this.invite(p, q);
      }
      case 'trade': {
        const q = [...this.players.values()].find((x) => x.name.toLowerCase() === args.join(' ').toLowerCase());
        return this.trades.request(p, q);
      }
      case 'accept': {
        const id = [...p.invites].pop();
        if (!id) return reply('No pending invites.', true);
        p.invites.delete(id);
        const from = this.players.get(id);
        return from ? this.joinParty(p, from) : reply('That invite expired.', true);
      }
      case 'leave': return this.leaveParty(p);
      case 'p': {
        const pt = this.partyOf(p);
        if (!pt) return reply('You are not in a party. /invite <name>', true);
        for (const id of pt.members) { const q = this.players.get(id); if (q) this.send(q, { t: 'chat', id: p.id, m: args.join(' '), party: true }); }
        return;
      }
      case 'top': {
        const rows = this.progress.leaderboard();
        return reply(rows.map((r, i) => `${i + 1}. ${r.name} (Lv ${r.level})`).join(' · ') || 'Nobody yet!');
      }
      case 'stats': {
        const pr = p.prog;
        return reply(`Level ${pr.level} · ${pr.killsTotal} creatures defeated · best combo ${pr.bestCombo}× · ${pr.explored} places discovered · ${pr.deaths} knockouts · ${pr.streak.n}-day streak`);
      }
      case 'claim': {
        if (claimsFor(p.prog.level) < 1 && !p.user.admin) return reply('Claiming your own plot unlocks at level 11, after you choose a class.', true);
        const r = this.world.claim(p.user, cx, cy, claimsFor(p.prog.level));
        if (r.error) return reply(r.error, true);
        this.broadcastAll({ t: 'claims', list: this.world.claimsList() });
        this.addNews(`${p.name} claimed a home in the valley`, p);
        this.quests.evaluate(p, this);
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
        if (p.rift) return reply('You’re dreaming. Finish the rift first (or fall).', true);
        if (Date.now() - p.travelAt < 10000) return reply('Wait a moment before travelling again.', true);
        p.travelAt = Date.now();
        return this.teleport(p, 0, 1, 'Back in Riverhub');
      case 'me':
        if (args.length) this.broadcastAll({ t: 'chat', id: p.id, m: args.join(' '), action: true });
        return;
      case 'bring': {
        if (!p.user.admin) return reply('Admins only.', true);
        const q = [...this.players.values()].find((x) => x.name.toLowerCase() === args.join(' ').toLowerCase());
        if (!q) return reply('No such player online.', true);
        return this.teleport(q, Math.floor(p.s.x / TILE) + 3, Math.floor(p.s.y / TILE), `${p.name} brought you here.`);
      }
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
    if (p.prog && this.progress.explore(p, cx, cy)) {
      this.giveXp(p, p.prog.level < 5 ? 4 : 8, 'Discovered new land');
      this.bountyEvent(p, 'explore', { n: 1 });
      this.quests.event(p, 'explore', { n: 1 }, this);
    }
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
          if (!p.dead && !p.dreaming) {
            const tnow = Date.now();
            const held = p.st?.root > tnow || p.st?.freeze > tnow;
            let b = held ? 0 : (p.st?.chill > tnow ? inp.b | 32 : inp.b); // chilled: half speed
            if (b & BTN.DASH) b = this.dashInput(p, b, tnow);
            stepPlayer(p.s, b, this.world.solid);
            if (p.dashImpact) { p.dashImpact = false; this.dashImpact(p); }
          }
        } else {
          // late packet: pause rather than guess (keeps prediction exact);
          // a silent client (hidden tab) just stands still
          p.starved++;
          if (p.starved > STARVE_PAUSE) p.s.moving = false;
          break;
        }
      }
      this.updateSubscriptions(p);
      if (this.tick % 30 === p.id % 30 && this.quests.activeList(p).some((a) => a && (ALL_STEPS_VISIT(a)))) this.quests.evaluate(p, this);
    }
    const now = Date.now();
    const dt = 1 / TICK_RATE;
    for (const ev of this.creeps.step(dt, [...this.players.values()].filter((q) => !q.dreaming), this.isNight())) {
      const p = this.players.get(ev.pid);
      const c = this.creeps.list.get(ev.cid);
      if (ev.type === 'dot') { if (p) this.creepHits(p, ev.hits); else for (const h of ev.hits) if (h.killed && CREEPS[h.kind]?.worldBoss) this.bosses.killed(h); continue; }
      // creatures above your level hit harder (+10% per level, up to double)
      if (p && c && !ev.dot) ev.dmg *= Math.min(2, 1 + 0.1 * Math.max(0, c.level - p.prog.level));
      if (p) this.hurt(p, ev.dmg, { name: ev.src || (c ? `a level ${c.level} ${CREEPS[c.kind]?.name || c.kind}` : 'a creature'), el: ev.el, dot: ev.dot, status: ev.status, cid: ev.cid });
    }
    this.stepPlayerStatus(now);
    this.skills.step();
    this.folk.step(1 / 30, this.isNight());
    this.rifts.step(1 / 30);
    // townsfolk positions only to players who could see some of them (they live in the towns)
    if (this.tick % 6 === 0 && this.players.size) {
      const all = this.folk.positions();
      for (const p of this.players.values()) {
        const near = all.filter((f) => Math.abs(f[1] - p.s.x) < 1400 && Math.abs(f[2] - p.s.y) < 1000);
        if (near.length) this.send(p, { t: 'folk', l: near });
      }
    }
    if (this.tick % 30 === 0) { this.bosses.step(); this.trades.step(); for (const q of this.players.values()) if (!q.dead && !q.dreaming) this.attuneWays(q); }
    if (this.tick % (30 * 30) === 0) this.broadcastAll({ t: 'bosses', list: this.bosses.list() });
    if (this.creeps.fx.length) {
      const list = this.creeps.fx; this.creeps.fx = [];
      for (const f of list) {
        const m = JSON.stringify(f);
        for (const p of this.players.values()) if (Math.abs(p.s.x - f.x) < 1100 && Math.abs(p.s.y - f.y) < 800) this.send(p, m);
      }
    }
    this.merchants.step(now);
    if (this.merchants.dirty) { this.merchants.dirty = false; this.broadcastAll({ t: 'npcs', list: this.npcList() }); }
    for (const p of this.players.values()) {
      if (p.dead) { if (now >= p.respawnAt) this.respawn(p); continue; }
      if (p.hp < p.maxHp && now - p.hurtAt > 8000) {
        // slow on purpose: potions, heal wells and the shrine are how you recover quickly
        p.hp = Math.min(p.maxHp, p.hp + p.maxHp * (this.playerSafe(p) ? 0.01 : 0.004) * (p.der?.regen || 1) * dt);
        if (this.tick % 15 === 0) this.stats(p);
      }
      // mana flows back on its own (three times as fast in town and on your land)
      if (p.mana < p.maxMana) {
        p.mana = Math.min(p.maxMana, p.mana + (p.der?.manaRegen || 1.5) * (this.playerSafe(p) ? 3 : 1) * dt);
        if (this.tick % 10 === 0) this.stats(p);
      }
    }
    this.broadcastState();
  }

  broadcastState() {
    if (this.rosterDirty) {
      this.rosterDirty = false;
      this.broadcastAll({ t: 'roster', today: this.todayCount(), list: [...this.players.values()].map((p) => [p.id, p.name, p.look, p.user.guest ? 1 : 0, p.user.admin ? 1 : 0, p.prog.level, p.party, p.prog.cls || null, p.prog.title || null, p.auraKey || '']) });
    }
    const all = [...this.players.values()];
    const now = Date.now();
    for (const p of all) {
      const others = [];
      for (const q of all) {
        if (q === p || q.dreaming) continue;
        if (Math.abs(q.s.x - p.s.x) > AOI || Math.abs(q.s.y - p.s.y) > AOI) continue;
        others.push([q.id, Math.round(q.s.x * 10) / 10, Math.round(q.s.y * 10) / 10, q.s.face, q.s.moving ? 1 : 0, Math.round((q.hp / q.maxHp) * 100), q.dead ? 1 : 0, this.stBits(q, now)]);
      }
      const creeps = this.creeps.snapshot(p.s.x, p.s.y, AOI, now);
      this.send(p, JSON.stringify(['s', this.tick, p.lastSeq, [p.s.x, p.s.y, p.s.face, p.s.moving ? 1 : 0], others, creeps]));
    }
  }

  saveAll() {
    for (const p of this.players.values()) { this.s.savePos.run(p.s.x, p.s.y, JSON.stringify(p.look), Date.now(), p.id); this.progress.save(p); this.s.setInv.run(JSON.stringify(p.inv), p.id); }
  }

  keepChunks() {
    const keep = new Set();
    for (const p of this.players.values()) for (const k of p.subs) keep.add(k);
    return keep;
  }
}
