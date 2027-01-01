// Inventory, equipment, coins and loot. State lives in users.inv (JSON).
import { BASES, SLOTS, makeItem, itemValue, randomBase, rollRarity, rng } from '../shared/items.js';
import { CLASSES } from '../shared/classes.js';
import { CREEPS, STARTER_OUTFIT } from '../shared/catalog.js';

export const BAG_SIZE = 30;
export const SELL_RATE = 0.4;
const STYLE_TO_BASE = {
  torso: { longsleeve: 'shirt', tshirt: 'tshirt', cardigan: 'cardigan', sleeveless: 'vest' },
  legs: { pants: 'pants', cuffed: 'cuffed', pantaloons: 'pantaloons', skirt: 'skirt' },
  feet: { shoes: 'shoes', boots: 'boots' },
};

export function loadInv(user) {
  let inv = null;
  try { inv = user.inv ? JSON.parse(user.inv) : null; } catch {}
  return { coins: 0, bag: [], eq: {}, ...(inv || {}) };
}

// First-time outfit, taken from what the player picked in the creator.
// The same plain set for everyone: a linen shirt, pants, shoes and a copper sword.
export function starterKit() {
  const kit = [];
  for (const slot of ['torso', 'legs', 'feet']) {
    const base = STYLE_TO_BASE[slot][STARTER_OUTFIT[slot]];
    kit.push(makeItem(base, { color: STARTER_OUTFIT[`${slot}Color`] }));
  }
  kit.push(makeItem('copper_sword'));
  return kit;
}

export function addItem(inv, item) {
  if (BASES[item.base].stack) {
    const same = inv.bag.find((x) => x.base === item.base);
    if (same) { same.qty = (same.qty || 1) + (item.qty || 1); return true; }
  }
  if (inv.bag.length >= BAG_SIZE) return false;
  inv.bag.push(item);
  return true;
}

export function takeFromBag(inv, uid) {
  const i = inv.bag.findIndex((x) => x.uid === uid);
  return i < 0 ? null : inv.bag.splice(i, 1)[0];
}

export function equip(inv, uid, level, cls = null) {
  const it = inv.bag.find((x) => x.uid === uid);
  if (!it) return 'Item not found.';
  const slot = BASES[it.base].slot;
  if (!SLOTS.includes(slot)) return 'That can’t be equipped.';
  if (it.req > level) return `Requires level ${it.req}.`;
  if (BASES[it.base].cls && BASES[it.base].cls !== cls) return `Only ${CLASSES[BASES[it.base].cls].name}s can wear that.`;
  if (cls && BASES[it.base].forbid?.includes(cls)) return `${CLASSES[cls].name}s can’t use ${BASES[it.base].family === 'shield' ? 'shields' : `${BASES[it.base].family}s`}.`;
  // two-handed weapons and shields don't mix
  if (slot === 'offhand' && inv.eq.weapon && BASES[inv.eq.weapon.base].twoHanded) return 'Your weapon needs both hands.';
  takeFromBag(inv, uid);
  if (slot === 'weapon' && BASES[it.base].twoHanded && inv.eq.offhand) { inv.bag.push(inv.eq.offhand); delete inv.eq.offhand; }
  const prev = inv.eq[slot];
  inv.eq[slot] = it;
  if (prev) inv.bag.push(prev);
  return null;
}

export function unequip(inv, slot) {
  const it = inv.eq[slot];
  if (!it) return 'Nothing equipped there.';
  if (inv.bag.length >= BAG_SIZE) return 'Your bag is full.';
  delete inv.eq[slot];
  inv.bag.push(it);
  return null;
}

export const sellPrice = (it) => Math.max(1, Math.round(itemValue(it) * SELL_RATE));

// What equipment looks like on the character
export function lookFromGear(base, eq) {
  const L = { ...base };
  for (const slot of ['hat', 'torso', 'legs', 'feet']) {
    const it = eq[slot];
    L[slot] = it ? BASES[it.base].ward : null;
    if (it) L[`${slot}Color`] = it.color || BASES[it.base].metal || L[`${slot}Color`];
  }
  const tb = eq.torso && BASES[eq.torso.base];
  L.under = tb?.under || null; // a tabard is worn over chainmail
  L.underColor = tb?.underMetal || undefined;
  L.waist = tb?.under ? 'belt' : null;
  // the rest of the outfit that comes with the chest piece
  for (const part of ['shoulders', 'arms']) { L[part] = tb?.[part] || null; L[`${part}Color`] = tb?.[`${part}Color`] || undefined; }
  // the cape only on the (rarer) caped version: the piece's own style, else one that suits it
  const caped = eq.torso?.caped;
  L.cape = caped ? tb.cape || (tb.metal ? 'cape_trim' : 'cape') : null;
  L.capeColor = caped ? eq.torso.capeColor || tb.capeColor || 'maroon' : undefined;
  // a bow comes with a quiver on your back; an amulet shows as a pendant
  const fam = eq.weapon && BASES[eq.weapon.base]?.family;
  L.back = fam === 'bow' || fam === 'crossbow' ? 'quiver' : null;
  L.neck = eq.amulet ? ['amulet_star', 'amulet_spider', 'amulet_dangle'][[...eq.amulet.base].reduce((a, c) => a + c.charCodeAt(0), 0) % 3] : null;
  if (L.legs == null) L.legs = 'pants'; // never fully bare-legged
  const wb = eq.weapon && BASES[eq.weapon.base];
  L.weapon = wb ? wb.ward : null;
  L.weaponMetal = wb ? wb.metal || 'steel' : undefined;
  L.weaponGlow = eq.weapon?.runed && eq.weapon.el ? eq.weapon.el : undefined; // inscribed weapons glow
  const ob = eq.offhand && BASES[eq.offhand.base];
  L.offhand = ob ? ob.ward : null;
  L.offhandColor = eq.offhand?.color2 || undefined;
  return L;
}

// Loot from a defeated creep: coins always, sometimes an item.
export function rollLoot(creep, der, cls = null, rand = Math.random) {
  const coins = Math.round((2 + creep.level + rand() * creep.level) * (creep.elite ? 3 : 1) * (1 + der.coinBonus)); // about half of what it was: gold should feel earned
  const boss = CREEPS[creep.kind]?.boss;
  // items are a treat, not a flood: 4% from normal creatures, half of champions, a quarter as often from summoned minions
  const chance = creep.minion ? 0 : (boss ? 1 : creep.elite ? 0.25 : 0.02) * (boss ? 1 : 1 + der.lootBonus * 2);
  let item = null;
  if (rand() < chance) {
    const rarity = Math.max(boss ? 2 : creep.elite ? 1 : 0, rollRarity(rand, creep.elite || boss ? 0.5 : 0));
    const base = rand() < 0.12 ? (rand() < 0.4 ? 'mpotion' : 'potion') : randomBase(creep.level, rand, undefined, cls);
    item = makeItem(base, { rarity: BASES[base].stack ? 0 : rarity, ilvl: creep.level, rand });
  }
  return { coins, item };
}

// Personal, time-rotating shop stock: deterministic per player + window.
export function shopStock(playerId, level, window, { rare = false, count = 6, cls = null } = {}) {
  const r = rng((playerId * 7919 + window * 104729) >>> 0);
  const out = [];
  if (!rare) { out.push(makeItem('potion', { uid: `p${window}`, rand: r })); out.push(makeItem('mpotion', { uid: `m${window}`, rand: r })); out.push(makeItem('tonic', { uid: `t${window}`, rand: r })); }
  for (let i = 0; i < count; i++) {
    const base = randomBase(level + (rare ? 3 : 0), r, undefined, cls);
    const rarity = rare ? 2 + (r() < 0.3 ? 1 : 0) + (r() < 0.06 ? 1 : 0) : (r() < 0.25 ? 1 : 0);
    out.push(makeItem(base, { rarity, ilvl: Math.max(1, level + (rare ? 2 : 0)), rand: r, uid: `s${window}-${i}` }));
  }
  return out.map((it) => ({ item: it, price: Math.round(itemValue(it) * (rare ? 1.6 : 1.1)) }));
}
