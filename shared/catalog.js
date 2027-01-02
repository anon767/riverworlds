import { BOSSES } from './bosses.js';
// Everything that can exist in the world. Shared by server (validation,
// collision) and client (rendering, build palette, character creator).
import OBJECT_DATA from './objects.gen.js';
import WARDROBE from './wardrobe.gen.js';

export const TILE = 32;
export const CHUNK = 16; // tiles per chunk side
export const WORLD_LIMIT = 2048; // |tile coordinate| must stay below this

// ---- ground ---------------------------------------------------------------
// `layers` = which LPC autotile layers a terrain participates in (client
// rendering); `walk` = can be walked on.
export const TERRAIN = [
  { id: 0, key: 'grass', name: 'Grass', walk: true },
  { id: 1, key: 'water', name: 'Water', walk: false },
  { id: 2, key: 'deep', name: 'Deep water', walk: false },
  { id: 3, key: 'sand', name: 'Sand', walk: true },
  { id: 4, key: 'dirt', name: 'Dirt path', walk: true },
  { id: 5, key: 'meadow', name: 'Flower meadow', walk: true },
  { id: 6, key: 'cobble', name: 'Cobblestone', walk: true, hard: true },
  { id: 7, key: 'planks', name: 'Wooden planks', walk: true, hard: true },
  { id: 8, key: 'tiles', name: 'Stone floor', walk: true, hard: true },
  { id: 9, key: 'mud', name: 'Dark earth', walk: true },
];
export const T = Object.fromEntries(TERRAIN.map((t) => [t.key, t.id]));
export const isWaterTerrain = (g) => g === T.water || g === T.deep;

// ---- objects ----------------------------------------------------------------
// Each object is a stamp `w`×`h` tiles drawn upward from its anchor tile
// (bottom-left). `foot` lists the tiles (dx, dyUp) that block movement.
// IDs are positions in the generated list: only ever append to it.
// hand-placed landmarks that aren't in the build palette (drawn in code, see public/js/vael.js)
const LANDMARKS = [
  { key: 'vael', name: 'Statue of Vael', cat: 'hidden', hidden: 1, custom: 'vael', rect: [0, 0, 64, 160], w: 2, h: 5, foot: [[0, 0], [1, 0]] },
  { key: 'shrine', name: 'Shrine of Waking', cat: 'hidden', hidden: 1, custom: 'shrine', rect: [0, 0, 96, 96], w: 3, h: 3, foot: [[0, 0], [1, 0], [2, 0]] },
  { key: 'banner', name: 'Arena banner', cat: 'hidden', hidden: 1, custom: 'banner', rect: [0, 0, 32, 96], w: 1, h: 3, foot: [[0, 0]] },
  { key: 'well', name: 'Heal well', cat: 'hidden', hidden: 1, custom: 'well', rect: [0, 0, 64, 96], w: 2, h: 3, foot: [[0, 0], [1, 0]] },
  { key: 'arenaboard', name: 'Arena champions board', cat: 'hidden', hidden: 1, custom: 'arenaboard', rect: [0, 0, 64, 64], w: 2, h: 2, foot: [[0, 0], [1, 0]] },
  { key: 'newsboard', name: 'River News board', cat: 'hidden', hidden: 1, custom: 'newsboard', rect: [0, 0, 64, 64], w: 2, h: 2, foot: [[0, 0], [1, 0]] },
  { key: 'riftstone', name: 'Riftstone', cat: 'hidden', hidden: 1, custom: 'riftstone', rect: [0, 0, 64, 128], w: 2, h: 4, foot: [[0, 0], [1, 0]] },
  { key: 'riftboard', name: 'Rift Records', cat: 'hidden', hidden: 1, custom: 'riftboard', rect: [0, 0, 64, 64], w: 2, h: 2, foot: [[0, 0], [1, 0]] },
];
export const OBJECTS = [...OBJECT_DATA, ...LANDMARKS].map((o, i) => ({ ...o, id: i + 1, solid: o.foot.length > 0 }));
export const OBJ = Object.fromEntries(OBJECTS.map((o) => [o.key, o]));
export const OBJ_BY_ID = [null, ...OBJECTS];
// chests you build are storage: slots per chest kind (village chests are only decoration)
export const CHEST_SLOTS = { chest: 12, chest2: 24 };
export const MAX_STAMP_W = Math.max(...OBJECTS.map((o) => o.w));
export const MAX_STAMP_H = Math.max(...OBJECTS.map((o) => o.h));

export const CATEGORIES = [
  { key: 'terrain', name: 'Ground' },
  { key: 'nature', name: 'Nature' },
  { key: 'rocks', name: 'Rocks' },
  { key: 'farm', name: 'Farm' },
  { key: 'buildings', name: 'Buildings' },
  { key: 'decor', name: 'Decor' },
  { key: 'magic', name: 'Magic' },
];

// Tiles an object occupies: its footprint, or just the anchor for walk-through
// decorations. Returned as [dx, dyUp] offsets from the anchor.
export function occupiedOffsets(def) {
  return def.foot.length ? def.foot : [[0, 0]];
}

export function terrainWalkable(id) {
  const t = TERRAIN[id];
  return t ? t.walk : false;
}

// ---- characters -------------------------------------------------------------
export const WARDROBE_ITEMS = WARDROBE.items;
export const PALETTES = WARDROBE.palettes;
export const BODY_TYPES = WARDROBE.bodyTypes;
export const SLOTS = {
  body: { label: 'Skin', material: 'body', required: true },
  head: { label: 'Face', material: 'body', required: true },
  hair: { label: 'Hair', material: 'hair' },
  torso: { label: 'Top', material: 'cloth' },
  legs: { label: 'Bottoms', material: 'cloth' },
  feet: { label: 'Shoes', material: 'cloth' },
  weapon: { label: 'Weapon' },
  hat: { label: 'Head' },
  offhand: { label: 'Off-hand' },
  // armour layers (from gear): shoulders, arms, a belt, a cape, and what's worn under a tabard
  shoulders: { label: 'Shoulders' },
  arms: { label: 'Arms' },
  waist: { label: 'Belt' },
  cape: { label: 'Cape' },
  under: { label: 'Under' },
  back: { label: 'Back' },
  neck: { label: 'Neck' },
};
// extra look layers and the wardrobe slot their pieces come from
export const EXTRA_LAYERS = { shoulders: 'shoulders', arms: 'arms', waist: 'waist', cape: 'cape', under: 'torso', back: 'back', neck: 'neck' };
export const itemsForSlot = (slot) => Object.entries(WARDROBE_ITEMS).filter(([, it]) => it.slot === slot).map(([key, it]) => ({ key, ...it }));

// A look is plain data: { bt, skin, head, hair, hairColor, torso, torsoColor, legs, legsColor, feet, feetColor, weapon }
export const DEFAULT_LOOK = {
  bt: 'male', skin: 'light', head: 'human', hair: 'messy', hairColor: 'chestnut',
  torso: 'longsleeve', torsoColor: 'tan', legs: 'pants', legsColor: 'brown', feet: 'shoes', feetColor: 'brown', weapon: 'sword',
};
// everyone starts in the same plain outfit: clothes come from the armour you find and buy
export const STARTER_OUTFIT = { torso: 'longsleeve', torsoColor: 'tan', legs: 'pants', legsColor: 'brown', feet: 'shoes', feetColor: 'brown' };

// Future hook: items can require a class or level, e.g. { requires: { class: 'knight', level: 10 } }.
export function sanitizeLook(raw, ctx = {}) {
  const L = { ...DEFAULT_LOOK };
  if (!raw || typeof raw !== 'object') return L;
  if (BODY_TYPES.includes(raw.bt)) L.bt = raw.bt;
  const pal = (m, v, d) => (typeof v === 'string' && PALETTES[m] && PALETTES[m].colors[v] ? v : d);
  L.skin = pal('body', raw.skin, L.skin);
  for (const slot of ['head', 'hair', 'hat', 'torso', 'legs', 'feet', 'weapon', 'offhand']) {
    const v = raw[slot];
    if (v === null && !SLOTS[slot].required) { L[slot] = null; continue; }
    const it = WARDROBE_ITEMS[v];
    if (slot === 'head' && v !== 'human' && v !== 'human_f') continue;
    if (it && it.slot === slot && allowed(it, ctx)) L[slot] = v;
  }
  L.hairColor = pal('hair', raw.hairColor, L.hairColor);
  const mat = (slot) => WARDROBE_ITEMS[L[slot]]?.material || 'cloth';
  L.torsoColor = pal(mat('torso'), raw.torsoColor, mat('torso') === 'metal' ? 'steel' : L.torsoColor);
  L.legsColor = pal(mat('legs'), raw.legsColor, L.legsColor);
  if (L.hat) L.hatColor = pal(mat('hat'), raw.hatColor, mat('hat') === 'metal' ? 'iron' : 'forest');
  L.feetColor = pal(mat('feet'), raw.feetColor, L.feetColor);
  // the weapon's own colour variants (wood shades, crystal colours) count as well as the metals
  const wv = WARDROBE_ITEMS[L.weapon]?.variants;
  L.weaponMetal = wv?.includes(raw.weaponMetal) ? raw.weaponMetal : pal('metal', raw.weaponMetal, 'steel');
  if (L.weapon && ['fire', 'frost', 'shock', 'poison', 'shadow', 'holy'].includes(raw.weaponGlow)) L.weaponGlow = raw.weaponGlow;
  if (L.offhand) { const vs = WARDROBE_ITEMS[L.offhand].variants || []; L.offhandColor = vs.includes(raw.offhandColor) ? raw.offhandColor : vs[0]; }
  for (const [slot, wslot] of Object.entries(EXTRA_LAYERS)) {
    const it = WARDROBE_ITEMS[raw[slot]];
    if (!it || it.slot !== wslot) continue;
    L[slot] = raw[slot];
    const m = it.material;
    if (m) L[`${slot}Color`] = pal(m, raw[`${slot}Color`], m === 'metal' ? 'steel' : 'brown');
  }
  if (Number.isInteger(raw.classic) && raw.classic >= 0 && raw.classic < CLASSIC_AVATARS.length && ctx.classic) L.classic = raw.classic;
  return L;
}

function allowed(item, ctx) {
  const r = item.requires;
  if (!r) return true;
  if (r.class && ctx.class !== r.class) return false;
  if (r.level && (ctx.level || 0) < r.level) return false;
  return true;
}

// Optional "classic" avatars from the 2016 version (RPG Maker sprites).
export const CLASSIC_AVATARS = [
  { name: 'Classic Mage', file: 'mage.png' },
  { name: 'Classic Knight', file: 'knight.png' },
  { name: 'Classic Paladin', file: 'paladin.png' },
  { name: 'Classic Hero', file: 'default.png' },
];

// ---- creeps -------------------------------------------------------------------
// Data-driven creatures. sheet frames are `fw`×`fh`, `frames` per row, rows in
// LPC direction order (up, left, down, right). Behaviour is chosen by `ai`.
export const CREEPS = {
  // hp/dmg/xp are level-1 values; creeps scale with distance from Riverhub.
  // aggro: tiles at which they start chasing (0 = only fight back when hit).
  slime: { name: 'Slime', sheet: 'slime', fw: 32, fh: 32, frames: 3, speed: 34, chase: 52, ai: 'wander', hop: true, where: ['grass', 'meadow'], density: 0.5, hp: 30, dmg: 6, xp: 8, aggro: 0, reach: 26 },
  bee: { name: 'Bee', sheet: 'bee', fw: 32, fh: 32, frames: 3, speed: 60, chase: 95, ai: 'flutter', fly: true, where: ['meadow'], density: 0.7, day: true, hp: 14, dmg: 4, xp: 6, aggro: 0, reach: 24 },
  bat: { name: 'Bat', sheet: 'bat', fw: 32, fh: 32, frames: 3, speed: 80, chase: 105, ai: 'flutter', fly: true, where: ['grass', 'meadow', 'dirt'], density: 0.6, night: true, hp: 20, dmg: 7, xp: 12, aggro: 5, reach: 24 },
  snake: { name: 'Snake', sheet: 'snake', fw: 32, fh: 32, frames: 3, speed: 40, chase: 70, ai: 'wander', where: ['sand', 'dirt', 'mud'], density: 0.35, hp: 34, dmg: 9, xp: 14, aggro: 3.5, reach: 26 },
  ghost: { name: 'Ghost', sheet: 'ghost', fw: 40, fh: 46, frames: 3, speed: 30, chase: 62, ai: 'flutter', fly: true, spells: ['frostbolt'], where: ['grass', 'dirt', 'mud'], density: 0.18, night: true, hp: 45, dmg: 12, xp: 30, aggro: 6, reach: 30 },
  worm: { name: 'Worm', sheet: 'small_worm', fw: 32, fh: 32, frames: 3, speed: 22, chase: 40, ai: 'wander', where: ['sand', 'dirt', 'mud', 'grass'], density: 0.45, hp: 17, dmg: 4, xp: 6, aggro: 0, reach: 24 },
  sandworm: { name: 'Big Worm', sheet: 'big_worm', fw: 35, fh: 50, frames: 3, speed: 20, chase: 48, ai: 'wander', where: ['sand', 'mud'], density: 0.14, hp: 70, dmg: 15, xp: 38, aggro: 3, reach: 32 },
  flower: { name: 'Man-eater', sheet: 'man_eater_flower', fw: 60, fh: 76, frames: 3, speed: 0, chase: 0, ai: 'root', where: ['meadow', 'grass'], density: 0.1, hp: 55, dmg: 16, xp: 34, aggro: 2.6, reach: 46, dormantRow: true },
  eyeball: { name: 'Eyeball', sheet: 'eyeball', fw: 32, fh: 38, frames: 3, speed: 45, chase: 80, ai: 'flutter', fly: true, where: ['grass', 'dirt', 'mud', 'sand'], density: 0.35, night: true, hp: 22, dmg: 8, xp: 16, aggro: 5, reach: 26 },
  skeleton: { escort: ['skelarcher'], name: 'Skeleton', humanoid: { bt: 'skeleton', weapon: 'sword', weaponMetal: 'iron' }, arms: [['sword', 'iron'], ['scythe'], ['halberd'], ['flail'], ['longspear', 'iron'], ['dagger']], fw: 64, fh: 64, frames: 9, speed: 40, chase: 78, ai: 'wander', where: ['grass', 'dirt', 'mud', 'sand', 'meadow'], density: 0.4, night: true, hp: 60, dmg: 14, xp: 42, aggro: 6.5, reach: 34 },
  // ---- humanoid monsters (LPC character layers). minLvl: only spawn where creeps are at least that level.
  goblin: { escort: ['gobarcher'], name: 'Goblin', humanoid: { bt: 'male', skin: 'green', head: 'goblin', torso: 'sleeveless', torsoColor: 'brown', legs: 'pants', legsColor: 'leather', weapon: 'sword', weaponMetal: 'copper' }, arms: [['sword', 'copper'], ['dagger'], ['spear', 'copper'], ['scimitar']], scale: 0.85, speed: 55, chase: 100, ai: 'wander', where: ['grass', 'dirt', 'meadow'], density: 0.16, pack: [2, 4], minLvl: 3, hp: 34, dmg: 9, xp: 22, aggro: 6, reach: 30 },
  shaman: { name: 'Goblin Shaman', humanoid: { bt: 'male', skin: 'bright_green', head: 'goblin', hat: 'wizard', torso: 'cardigan', torsoColor: 'red', legs: 'pants', legsColor: 'brown', weapon: 'gnarledstaff', weaponMetal: 'medium' }, scale: 0.85, speed: 40, chase: 70, ai: 'wander', ranged: { kind: 'firebolt', range: 190, cd: 2.6, speed: 230 }, spells: ['firebolt', 'flamewave', 'heal'], where: ['grass', 'dirt'], density: 0.12, minLvl: 4, hp: 30, dmg: 12, xp: 34, aggro: 7, reach: 190 },
  zombie: { name: 'Zombie', humanoid: { bt: 'male', skin: 'zombie_green', head: 'zombie', torso: 'tshirt', torsoColor: 'gray', legs: 'cuffed', legsColor: 'navy' }, speed: 22, chase: 42, ai: 'wander', where: ['grass', 'dirt', 'mud', 'meadow'], density: 0.45, night: true, pack: [1, 3], minLvl: 2, hp: 70, dmg: 13, xp: 30, aggro: 7, reach: 30 },
  lizard: { escort: ['slinger'], name: 'Lizardfolk', humanoid: { bt: 'male', skin: 'green', head: 'lizard', torso: 'leather', torsoColor: 'brown', legs: 'pantaloons', legsColor: 'teal', feet: 'boots', feetColor: 'brown', weapon: 'sword', weaponMetal: 'bronze' }, arms: [['sword', 'bronze'], ['trident', 'bronze'], ['spear', 'bronze'], ['scimitar']], speed: 45, chase: 88, ai: 'wander', spells: ['poisonpool', 'vines'], where: ['mud', 'sand'], density: 0.3, minLvl: 6, hp: 80, dmg: 15, xp: 50, aggro: 5.5, reach: 34 },
  boar: { name: 'Boarman', humanoid: { bt: 'muscular', skin: 'fur_brown', head: 'boar', legs: 'pants', legsColor: 'leather' }, arms: [['mace'], ['axe'], ['spear', 'iron']], speed: 42, chase: 80, ai: 'wander', charge: { speed: 330, range: 170, cd: 5 }, where: ['grass', 'dirt', 'meadow'], density: 0.2, day: true, minLvl: 5, hp: 95, dmg: 18, xp: 55, aggro: 6, reach: 32 },
  wolfman: { escort: ['crossbow'], name: 'Wolfman', humanoid: { bt: 'muscular', skin: 'fur_grey', head: 'wolf', legs: 'cuffed', legsColor: 'navy' }, speed: 60, chase: 125, ai: 'wander', where: ['grass', 'dirt', 'meadow'], density: 0.26, night: true, pack: [1, 3], minLvl: 7, hp: 90, dmg: 17, xp: 60, aggro: 8, reach: 32 },
  orc: { escort: ['spearthrower', 'spearthrower', 'drummer'], name: 'Orc', humanoid: { bt: 'muscular', skin: 'dark_green', head: 'orc', legs: 'pantaloons', legsColor: 'brown', feet: 'boots', feetColor: 'black', weapon: 'sword', weaponMetal: 'iron' }, arms: [['sword', 'iron'], ['axe'], ['mace'], ['flail'], ['halberd']], scale: 1.1, speed: 40, chase: 82, ai: 'wander', where: ['grass', 'dirt', 'mud', 'sand'], density: 0.3, pack: [1, 3], minLvl: 9, hp: 150, dmg: 24, xp: 85, aggro: 7, reach: 36 },
  vampire: { name: 'Vampire', humanoid: { bt: 'male', skin: 'lavender', head: 'vampire', hair: 'plain', hairColor: 'black', torso: 'longsleeve', torsoColor: 'maroon', legs: 'pants', legsColor: 'black', feet: 'shoes', feetColor: 'black' }, arms: [['rapier'], ['saber']], speed: 50, chase: 90, ai: 'wander', ranged: { kind: 'blood', range: 210, cd: 2.2, speed: 260, drain: true }, spells: ['lifedrain', 'blink', 'shadowbolt', 'bloodnova', 'hex'], where: ['grass', 'dirt', 'mud', 'meadow'], density: 0.14, night: true, minLvl: 12, hp: 120, dmg: 20, xp: 95, aggro: 8, reach: 210 },
  minotaur: { escort: ['crossbow'], name: 'Minotaur', humanoid: { bt: 'muscular', skin: 'fur_brown', head: 'minotaur', legs: 'pantaloons', legsColor: 'maroon', weapon: 'sword', weaponMetal: 'steel' }, arms: [['sword', 'steel'], ['axe'], ['halberd'], ['flail']], scale: 1.35, speed: 38, chase: 76, ai: 'wander', charge: { speed: 380, range: 220, cd: 6 }, where: ['dirt', 'grass', 'sand'], density: 0.08, minLvl: 13, hp: 320, dmg: 34, xp: 220, aggro: 7, reach: 42 },
  troll: { escort: ['spearthrower', 'witchdoctor'], name: 'Troll', humanoid: { bt: 'muscular', skin: 'olive', head: 'troll', legs: 'pants', legsColor: 'brown' }, arms: [['mace'], ['axe'], ['flail']], scale: 1.5, speed: 26, chase: 54, ai: 'wander', regen: 0.03, spells: ['quake'], where: ['mud', 'dirt', 'grass'], density: 0.07, minLvl: 16, hp: 520, dmg: 40, xp: 320, aggro: 6, reach: 46 },
  // ---- casters, spawners and other troublemakers
  necro: { name: 'Necromancer', humanoid: { bt: 'skeleton', hat: 'wizard', weapon: 'loopstaff', weaponMetal: 'dark' }, filter: 'hue-rotate(70deg) saturate(1.4)', cast: true, speed: 36, chase: 60, ai: 'wander', ranged: { kind: 'shadow', range: 210, cd: 3, speed: 220 }, spells: ['raise', 'shadowbolt', 'poisonpool', 'hex'], where: ['grass', 'dirt', 'mud', 'sand', 'meadow'], density: 0.1, minLvl: 7, hp: 90, dmg: 16, xp: 85, aggro: 8, reach: 210 },
  brood: { name: 'Brood Mother', sheet: 'slime', fw: 32, fh: 32, frames: 3, scale: 2.2, filter: 'hue-rotate(200deg) saturate(1.6)', hop: true, speed: 18, chase: 30, ai: 'wander', spawner: { kinds: ['slime', 'bombslime'], every: 3.5, max: 6, col: 'poison' }, split: { kind: 'slime', n: 4 }, spells: ['poisonnova', 'brood'], where: ['grass', 'meadow', 'mud'], density: 0.08, minLvl: 3, hp: 170, dmg: 14, xp: 95, aggro: 6, reach: 40 },
  bombslime: { name: 'Bomb Slime', sheet: 'slime', fw: 32, fh: 32, frames: 3, scale: 0.9, filter: 'hue-rotate(-75deg) saturate(2.4) brightness(1.15)', hop: true, speed: 60, chase: 115, ai: 'wander', spells: ['bomb'], where: ['grass', 'meadow', 'dirt'], density: 0.2, pack: [2, 3], minLvl: 2, minDist: 75, hp: 18, dmg: 20, xp: 14, aggro: 6, reach: 26 }, // minDist: not right outside Riverhub
  fireeye: { name: 'Fire Eye', sheet: 'eyeball', fw: 32, fh: 38, frames: 3, filter: 'hue-rotate(-30deg) saturate(2.2) brightness(1.1)', speed: 50, chase: 85, ai: 'flutter', fly: true, spells: ['firebolt', 'firepool', 'meteor'], where: ['grass', 'dirt', 'mud', 'sand'], density: 0.2, night: true, minLvl: 6, hp: 42, dmg: 14, xp: 48, aggro: 7, reach: 26 },
  wisp: { name: 'Storm Wisp', sheet: 'ghost', fw: 40, fh: 46, frames: 3, scale: 0.85, filter: 'hue-rotate(160deg) saturate(2.2) brightness(1.35)', speed: 55, chase: 90, ai: 'flutter', fly: true, spells: ['chain', 'sparks', 'lightning'], where: ['grass', 'dirt', 'meadow', 'sand'], density: 0.14, night: true, minLvl: 9, hp: 60, dmg: 16, xp: 72, aggro: 8, reach: 30 },
  warlock: { name: 'Orc Warlock', humanoid: { bt: 'muscular', skin: 'dark_green', head: 'orc', legs: 'pantaloons', legsColor: 'black', feet: 'boots', feetColor: 'black', weapon: 'crystalstaff', weaponMetal: 'purple' }, scale: 1.05, filter: 'drop-shadow(0 0 4px #ff5a3c)', cast: true, speed: 36, chase: 70, ai: 'wander', spells: ['firerain', 'haste', 'fireball', 'meteor'], where: ['grass', 'dirt', 'mud', 'sand'], density: 0.1, minLvl: 11, hp: 140, dmg: 22, xp: 115, aggro: 8, reach: 34 },
  witch: { name: 'Frost Witch', humanoid: { bt: 'female', skin: 'light', head: 'human_f', hair: 'long', hairColor: 'white', hat: 'hood', hatColor: 'sky', torso: 'cardigan', torsoColor: 'navy', legs: 'skirt', legsColor: 'navy', feet: 'shoes', feetColor: 'black', weapon: 'crystalstaff', weaponMetal: 'blue' }, cast: true, speed: 42, chase: 70, ai: 'wander', ranged: { kind: 'ice', range: 200, cd: 2.8, speed: 240 }, spells: ['frostnova', 'icespikes', 'blizzard', 'frostprison', 'heal', 'shield'], where: ['grass', 'dirt', 'meadow', 'sand'], density: 0.1, minLvl: 9, hp: 100, dmg: 18, xp: 100, aggro: 8, reach: 200 },
  portal: { name: 'Demon Portal', proc: 'portal', fw: 64, fh: 80, frames: 1, speed: 0, chase: 0, ai: 'root', noElite: true, noBuff: true, spawner: { kinds: ['goblin', 'zombie', 'bombslime', 'skeleton', 'fireeye', 'necro', 'wolfman', 'orc', 'warlock', 'wisp', 'gobarcher', 'skelarcher', 'spearthrower'], every: 2.6, max: 7, casters: 0.35, col: 'fire' }, where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.035, minLvl: 4, hp: 420, dmg: 0, xp: 170, aggro: 0, reach: 0 },
  // ---- creatures from OpenGameArt (non-humanoid, mid to late game)
  rat: { name: 'Giant Rat', sheet: 'giant_rat', fw: 80, fh: 64, frames: 8, rows: [0, 1, 2, 3], scale: 0.8, speed: 55, chase: 110, ai: 'wander', where: ['grass', 'dirt', 'mud', 'sand'], density: 0.3, pack: [2, 4], minLvl: 3, hp: 26, dmg: 7, xp: 12, aggro: 5, reach: 28 },
  shroom: { name: 'Shroomling', sheet: 'shroom', fw: 32, fh: 32, frames: 4, rows: [2, 1, 3, 0], scale: 1.3, speed: 26, chase: 52, ai: 'wander', spells: ['poisonpool'], where: ['meadow', 'grass'], density: 0.22, pack: [2, 3], minLvl: 4, hp: 32, dmg: 8, xp: 16, aggro: 4, reach: 24 },
  beetle_fire: { name: 'Fire Beetle', sheet: 'beetle_fire', fw: 38, fh: 38, frames: 6, rows: [0, 2, 3, 1], scale: 1.3, speed: 40, chase: 75, ai: 'wander', spells: ['firebolt'], where: ['sand', 'dirt'], density: 0.18, minLvl: 6, hp: 58, dmg: 13, xp: 38, aggro: 5, reach: 28 },
  beetle_poison: { escort: ['spitter'], name: 'Poison Beetle', sheet: 'beetle_poison', fw: 38, fh: 38, frames: 6, rows: [0, 2, 3, 1], scale: 1.3, speed: 40, chase: 75, ai: 'wander', spells: ['poisonnova'], where: ['mud', 'grass', 'meadow'], density: 0.18, minLvl: 7, hp: 60, dmg: 13, xp: 40, aggro: 5, reach: 28 },
  beetle_ice: { name: 'Ice Beetle', sheet: 'beetle_ice', fw: 38, fh: 38, frames: 6, rows: [0, 2, 3, 1], scale: 1.3, speed: 40, chase: 75, ai: 'wander', spells: ['frostbolt'], where: ['grass', 'dirt', 'sand'], density: 0.16, minLvl: 8, hp: 64, dmg: 14, xp: 44, aggro: 5, reach: 28 },
  spider: { name: 'Giant Spider', sheet: 'spider_dark', fw: 64, fh: 64, frames: 6, col0: 4, rows: [2, 1, 3, 0], speed: 58, chase: 115, ai: 'wander', spells: ['web'], where: ['grass', 'dirt', 'mud', 'meadow'], density: 0.24, pack: [2, 3], minLvl: 9, hp: 75, dmg: 16, xp: 58, aggro: 7, reach: 32 },
  beetle_black: { name: 'Armored Beetle', sheet: 'beetle_black', fw: 38, fh: 38, frames: 6, rows: [0, 2, 3, 1], scale: 1.6, speed: 30, chase: 58, ai: 'wander', spells: ['quake'], where: ['dirt', 'sand', 'mud'], density: 0.12, minLvl: 10, hp: 200, dmg: 20, xp: 90, aggro: 4, reach: 34 },
  bear: { name: 'Grizzly Bear', sheet: 'bear_grizzly', fw: 64, fh: 64, frames: 4, rows: [3, 2, 1, 0], scale: 1.15, speed: 40, chase: 90, ai: 'wander', charge: { speed: 340, range: 200, cd: 6 }, where: ['grass', 'dirt', 'meadow'], density: 0.1, day: true, minLvl: 12, hp: 230, dmg: 30, xp: 145, aggro: 5, reach: 38 },
  lion: { name: 'Lion', sheet: 'lion', fw: 64, fh: 64, frames: 4, rows: [3, 1, 2, 0], speed: 55, chase: 130, ai: 'wander', charge: { speed: 400, range: 230, cd: 5 }, where: ['sand', 'grass', 'meadow'], density: 0.1, day: true, pack: [1, 2], minLvl: 14, hp: 170, dmg: 28, xp: 135, aggro: 7, reach: 36 },
  spider_blood: { name: 'Blood Spider', sheet: 'spider_blood', fw: 64, fh: 64, frames: 6, col0: 4, rows: [2, 1, 3, 0], scale: 1.15, speed: 60, chase: 120, ai: 'wander', spells: ['web', 'firebolt'], where: ['dirt', 'sand', 'mud'], density: 0.16, pack: [1, 3], minLvl: 15, hp: 120, dmg: 22, xp: 95, aggro: 7, reach: 34 },
  golem: { name: 'Stone Golem', sheet: 'golem', fw: 64, fh: 64, frames: 7, rows: [2, 1, 3, 0], scale: 1.45, speed: 22, chase: 44, ai: 'wander', spells: ['quake', 'bloodnova'], where: ['dirt', 'sand', 'grass'], density: 0.07, minLvl: 18, hp: 480, dmg: 42, xp: 320, aggro: 5, reach: 46 },
  spider_venom: { name: 'Venom Spider', sheet: 'spider_venom', fw: 64, fh: 64, frames: 6, col0: 4, rows: [2, 1, 3, 0], scale: 1.35, speed: 60, chase: 120, ai: 'wander', spells: ['web', 'poisonnova', 'poisonpool'], where: ['grass', 'mud', 'meadow'], density: 0.12, pack: [1, 2], minLvl: 21, hp: 190, dmg: 30, xp: 170, aggro: 8, reach: 38 },
  polarbear: { escort: ['frostarcher'], name: 'Polar Bear', sheet: 'bear_polar', fw: 64, fh: 64, frames: 4, rows: [3, 2, 1, 0], scale: 1.3, speed: 40, chase: 95, ai: 'wander', charge: { speed: 360, range: 220, cd: 6 }, spells: ['frostnova'], where: ['grass', 'dirt', 'sand'], density: 0.08, night: true, minLvl: 24, hp: 380, dmg: 40, xp: 260, aggro: 6, reach: 42 },
  arachne: { name: 'Arachne', sheet: 'arachne', fw: 48, fh: 64, frames: 3, rows: [2, 3, 1, 0], scale: 1.35, speed: 45, chase: 85, ai: 'wander', ranged: { kind: 'poison', range: 200, cd: 2.6, speed: 230 }, spells: ['web', 'poisonnova', 'callspiders'], where: ['grass', 'mud', 'dirt', 'meadow'], density: 0.05, minLvl: 26, hp: 420, dmg: 34, xp: 420, aggro: 8, reach: 200 },
  icegolem: { escort: ['frostarcher'], name: 'Ice Golem', sheet: 'golem', fw: 64, fh: 64, frames: 7, rows: [2, 1, 3, 0], scale: 1.55, filter: 'saturate(0.6) brightness(1.45) drop-shadow(0 0 4px #bff4ff)', speed: 22, chase: 44, ai: 'wander', spells: ['frostnova', 'icespikes', 'blizzard'], where: ['grass', 'dirt', 'sand'], density: 0.05, night: true, minLvl: 28, hp: 620, dmg: 48, xp: 450, aggro: 6, reach: 48 },
  // ---- shooters: keep their distance and fire dodgeable projectiles; they also escort melee packs
  gobarcher: { name: 'Goblin Archer', humanoid: { bt: 'male', skin: 'bright_green', head: 'goblin', hat: 'hood', hatColor: 'forest', torso: 'leather', torsoColor: 'brown', legs: 'pants', legsColor: 'brown', weapon: 'bow', weaponMetal: 'light' }, scale: 0.85, speed: 42, chase: 72, ai: 'wander', ranged: { kind: 'arrow', range: 230, cd: 2.2, speed: 300 }, where: ['grass', 'dirt', 'meadow'], density: 0.16, pack: [2, 3], minLvl: 3, hp: 24, dmg: 9, xp: 22, aggro: 8, reach: 230 },
  slinger: { name: 'Lizardfolk Slinger', humanoid: { bt: 'male', skin: 'green', head: 'lizard', torso: 'sleeveless', torsoColor: 'teal', legs: 'pantaloons', legsColor: 'brown', weapon: 'slingshot' }, speed: 44, chase: 80, ai: 'wander', ranged: { kind: 'rock', range: 210, cd: 2.6, speed: 230 }, where: ['mud', 'sand'], density: 0.16, pack: [1, 2], minLvl: 6, hp: 58, dmg: 14, xp: 40, aggro: 7, reach: 210 },
  skelarcher: { name: 'Skeleton Archer', humanoid: { bt: 'skeleton', hat: 'hood', hatColor: 'black', weapon: 'recurve', weaponMetal: 'dark' }, speed: 40, chase: 70, ai: 'wander', ranged: { kind: 'bonearrow', range: 240, cd: 2.4, speed: 310 }, where: ['grass', 'dirt', 'mud', 'sand', 'meadow'], density: 0.14, night: true, pack: [2, 3], minLvl: 7, hp: 55, dmg: 15, xp: 48, aggro: 8, reach: 240 },
  spearthrower: { name: 'Orc Spearthrower', humanoid: { bt: 'muscular', skin: 'dark_green', head: 'orc', torso: 'leather', torsoColor: 'black', legs: 'pantaloons', legsColor: 'brown', feet: 'boots', feetColor: 'black', weapon: 'spear', weaponMetal: 'iron' }, speed: 40, chase: 78, ai: 'wander', ranged: { kind: 'spear', range: 240, cd: 3, speed: 280 }, where: ['grass', 'dirt', 'mud', 'sand'], density: 0.12, pack: [1, 2], minLvl: 10, hp: 110, dmg: 24, xp: 80, aggro: 8, reach: 240 },
  spitter: { name: 'Acid Spitter', sheet: 'beetle_poison', fw: 38, fh: 38, frames: 6, rows: [0, 2, 3, 1], scale: 1.1, filter: 'hue-rotate(60deg) saturate(1.8)', speed: 36, chase: 64, ai: 'wander', ranged: { kind: 'acid', range: 220, cd: 2.4, speed: 220, status: { poison: 1 } }, where: ['mud', 'grass', 'meadow', 'sand'], density: 0.12, pack: [2, 3], minLvl: 12, hp: 70, dmg: 16, xp: 62, aggro: 7, reach: 220 },
  crossbow: { name: 'Bandit Crossbowman', humanoid: { bt: 'male', skin: 'taupe', head: 'human', hair: 'messy', hairColor: 'black', hat: 'hood', hatColor: 'charcoal', torso: 'leather', torsoColor: 'black', legs: 'pants', legsColor: 'charcoal', feet: 'boots', feetColor: 'black', weapon: 'crossbow' }, speed: 46, chase: 84, ai: 'wander', ranged: { kind: 'bolt', range: 270, cd: 2.6, speed: 400 }, where: ['grass', 'dirt', 'meadow', 'sand'], density: 0.1, pack: [1, 2], minLvl: 16, hp: 150, dmg: 32, xp: 120, aggro: 9, reach: 270 },
  frostarcher: { name: 'Frost Archer', humanoid: { bt: 'female', skin: 'light', head: 'human_f', hair: 'long', hairColor: 'white', hat: 'hood', hatColor: 'sky', torso: 'leather', torsoColor: 'bluegray', legs: 'pants', legsColor: 'navy', feet: 'boots', feetColor: 'white', weapon: 'greatbow', weaponMetal: 'silver' }, filter: 'drop-shadow(0 0 3px #9fe6ff)', speed: 46, chase: 84, ai: 'wander', ranged: { kind: 'icearrow', range: 270, cd: 2.4, speed: 340, status: { chill: 2 } }, where: ['grass', 'dirt', 'sand', 'meadow'], density: 0.1, pack: [2, 3], minLvl: 22, hp: 190, dmg: 36, xp: 170, aggro: 9, reach: 270 },
  // ---- healers: hang back behind the pack, keep the frontline alive (kill them first!)
  mender: { name: 'Goblin Mender', support: true, humanoid: { bt: 'male', skin: 'bright_green', head: 'goblin', hat: 'hood', hatColor: 'white', torso: 'cardigan', torsoColor: 'white', legs: 'pants', legsColor: 'tan', weapon: 'diamondstaff', weaponMetal: 'brass' }, scale: 0.85, cast: true, speed: 44, chase: 70, ai: 'wander', ranged: { kind: 'holybolt', range: 200, cd: 3, speed: 220 }, spells: ['mend', 'haste'], where: ['grass', 'dirt', 'meadow'], density: 0.03, minLvl: 4, hp: 32, dmg: 6, xp: 34, aggro: 8, reach: 200 },
  bonepriest: { name: 'Bone Priest', support: true, humanoid: { bt: 'skeleton', hat: 'hood', hatColor: 'purple', weapon: 'loopstaff', weaponMetal: 'dark' }, filter: 'drop-shadow(0 0 3px #b07aff)', cast: true, speed: 38, chase: 64, ai: 'wander', ranged: { kind: 'shadow', range: 210, cd: 3.2, speed: 210 }, spells: ['darkmend', 'raise'], where: ['grass', 'dirt', 'mud', 'sand', 'meadow'], density: 0.03, night: true, minLvl: 9, hp: 75, dmg: 12, xp: 75, aggro: 8, reach: 210 },
  priest: { name: 'Cult Priest', support: true, humanoid: { bt: 'male', skin: 'light', head: 'human', hair: 'plain', hairColor: 'white', hat: 'hood', hatColor: 'maroon', torso: 'cardigan', torsoColor: 'maroon', legs: 'skirt', legsColor: 'maroon', feet: 'shoes', feetColor: 'black', weapon: 'diamondstaff', weaponMetal: 'gold' }, cast: true, speed: 40, chase: 70, ai: 'wander', ranged: { kind: 'holybolt', range: 220, cd: 3, speed: 240 }, spells: ['renew', 'shield', 'mend'], where: ['grass', 'dirt', 'meadow', 'sand'], density: 0.03, minLvl: 13, hp: 140, dmg: 18, xp: 140, aggro: 8, reach: 220 },
  // ---- buffers: drums and chants that make the pack hit harder, move faster or shrug off blows
  drummer: { name: 'Orc War Drummer', support: 'buff', humanoid: { bt: 'muscular', skin: 'dark_green', head: 'orc', torso: 'leather', torsoColor: 'maroon', legs: 'pantaloons', legsColor: 'brown', feet: 'boots', feetColor: 'brown' }, cast: true, speed: 40, chase: 70, ai: 'wander', ranged: { kind: 'rock', range: 190, cd: 3.2, speed: 220 }, spells: ['warcry', 'haste'], where: ['grass', 'dirt', 'mud', 'sand'], density: 0.03, minLvl: 8, hp: 90, dmg: 10, xp: 70, aggro: 8, reach: 190 },
  witchdoctor: { name: 'Troll Witchdoctor', support: 'buff', humanoid: { bt: 'muscular', skin: 'olive', head: 'troll', hat: 'wizard', hatColor: 'forest', torso: 'cardigan', torsoColor: 'forest', legs: 'pants', legsColor: 'brown', weapon: 'gnarledstaff', weaponMetal: 'dark' }, scale: 1.15, cast: true, speed: 34, chase: 60, ai: 'wander', ranged: { kind: 'poison', range: 210, cd: 3, speed: 210 }, spells: ['warcry', 'shield', 'haste'], where: ['mud', 'dirt', 'grass'], density: 0.03, minLvl: 16, hp: 220, dmg: 22, xp: 190, aggro: 8, reach: 210 },
  pumpking: { name: 'Pumpkin King', sheet: 'pumpking', fw: 46, fh: 46, frames: 3, speed: 34, chase: 66, ai: 'wander', hop: true, where: ['grass', 'dirt', 'mud', 'meadow'], density: 0.035, night: true, hp: 220, dmg: 24, xp: 180, aggro: 7, reach: 38, boss: true },
  // ---- night horrors and new foes (OpenGameArt; see CREDITS.md). voice = sound bank when they notice you
  drowned: { name: 'The Drowned', proc: 'drowned', fw: 64, fh: 64, frames: 1, speed: 26, chase: 60, ai: 'wander', where: ['sand', 'grass', 'mud', 'dirt', 'meadow'], nearWater: true, density: 0.4, night: true, minLvl: 3, hp: 80, dmg: 13, xp: 46, aggro: 6, reach: 30, hitStatus: { chill: 2.5 }, voice: 'gurgle' },
  centipede: { name: 'Giant Centipede', sheet: 'centipede', fw: 128, fh: 128, frames: 6, rows: [2, 1, 3, 0], scale: 0.75, sink: 50, speed: 62, chase: 118, ai: 'wander', where: ['grass', 'dirt', 'mud', 'meadow'], density: 0.2, minLvl: 5, pack: [1, 2], hp: 60, dmg: 12, xp: 40, aggro: 5, reach: 30, hitEl: 'poison', voice: 'chitter' },
  mimic: { name: 'Mimic', sheet: 'mimic', fw: 16, fh: 24, frames: 3, col0: 2, rows: [2, 1, 3, 0], disguise: true, scale: 2, speed: 0, chase: 86, ai: 'root', where: ['grass', 'dirt', 'meadow', 'sand'], density: 0.03, minLvl: 5, hp: 140, dmg: 24, xp: 130, aggro: 1.8, reach: 30, voice: 'chomp' },
  grue: { name: 'Grue', sheet: 'grue', fw: 56, fh: 71, frames: 2, fps: 2, rows: [2, 1, 3, 0], fly: true, speed: 30, chase: 88, ai: 'wander', spells: ['hex'], where: ['grass', 'dirt', 'mud', 'meadow'], density: 0.16, night: true, minLvl: 8, hp: 110, dmg: 20, xp: 80, aggro: 7, reach: 34, hitStatus: { root: 1 }, voice: 'shriek' },
  imp_red: { name: 'Imp', sheet: 'imp_red', fw: 64, fh: 64, frames: 4, rows: [2, 1, 3, 0], speed: 52, chase: 105, ai: 'wander', spells: ['firebolt'], where: ['dirt', 'sand', 'grass'], density: 0.18, minLvl: 10, pack: [2, 3], hp: 70, dmg: 16, xp: 52, aggro: 7, reach: 32, voice: 'cackle' },
  werewolf: { name: 'Werewolf', sheet: 'werewolf', fw: 48, fh: 64, frames: 3, rows: [2, 1, 3, 0], scale: 1.4, speed: 55, chase: 135, ai: 'wander', charge: { speed: 400, range: 220, cd: 6 }, where: ['grass', 'dirt', 'meadow'], density: 0.12, night: true, minLvl: 12, pack: [1, 2], hp: 160, dmg: 26, xp: 130, aggro: 8, reach: 36, voice: 'howl' },
  fallenwarrior: { name: 'Fallen Warrior', sheet: 'fallenwarrior', fw: 48, fh: 64, frames: 3, rows: [2, 1, 3, 0], scale: 1.35, speed: 40, chase: 82, ai: 'wander', where: ['dirt', 'grass', 'sand', 'mud'], density: 0.14, minLvl: 14, hp: 150, dmg: 24, xp: 110, aggro: 7, reach: 34, voice: 'undead' },
  imp_blue: { name: 'Frost Imp', sheet: 'imp_blue', fw: 64, fh: 64, frames: 4, rows: [2, 1, 3, 0], speed: 50, chase: 100, ai: 'wander', spells: ['frostbolt', 'frostprison'], where: ['grass', 'dirt', 'sand'], density: 0.12, minLvl: 16, pack: [2, 3], hp: 110, dmg: 22, xp: 90, aggro: 7, reach: 32, voice: 'cackle' },
  deathknight: { name: 'Death Knight', sheet: 'deathknight', fw: 48, fh: 64, frames: 3, rows: [2, 1, 3, 0], scale: 1.45, speed: 38, chase: 80, ai: 'wander', charge: { speed: 340, range: 200, cd: 7 }, spells: ['bloodnova'], where: ['dirt', 'grass', 'sand'], density: 0.09, minLvl: 18, hp: 260, dmg: 32, xp: 200, aggro: 7, reach: 38, voice: 'undead' },
  lich: { name: 'Lich', sheet: 'lich', fw: 48, fh: 64, frames: 3, rows: [2, 1, 3, 0], scale: 1.35, speed: 34, chase: 60, ai: 'wander', ranged: { kind: 'shadow', range: 210, cd: 2.8, speed: 220 }, spells: ['raise', 'frostnova', 'hex'], where: ['grass', 'dirt', 'mud', 'sand'], density: 0.07, night: true, minLvl: 20, hp: 200, dmg: 28, xp: 240, aggro: 8, reach: 210, voice: 'undead' },
  // Ignivar's whelps: small dragons in three colours, only ever called in by their mother
  whelp_ember: { name: 'Ember Whelp', sheet: 'dragon', fw: 103, fh: 81, frames: 4, fly: true, scale: 0.5, filter: 'hue-rotate(18deg) saturate(1.4) brightness(1.1)', noSpawn: true, speed: 82, chase: 130, ai: 'flutter', ranged: { kind: 'firebolt', range: 190, cd: 2.4, speed: 250 }, where: [], density: 0, hp: 90, dmg: 16, xp: 60, aggro: 9, reach: 190, voice: 'dragonroar' },
  whelp_moss: { name: 'Moss Whelp', sheet: 'dragon', fw: 103, fh: 81, frames: 4, fly: true, scale: 0.5, filter: 'hue-rotate(115deg) saturate(1.2)', noSpawn: true, speed: 82, chase: 130, ai: 'flutter', ranged: { kind: 'poison', range: 190, cd: 2.4, speed: 240 }, where: [], density: 0, hp: 90, dmg: 14, xp: 60, aggro: 9, reach: 190, voice: 'dragonroar' },
  whelp_frost: { name: 'Frost Whelp', sheet: 'dragon', fw: 103, fh: 81, frames: 4, fly: true, scale: 0.5, filter: 'hue-rotate(200deg) saturate(1.1) brightness(1.2)', noSpawn: true, speed: 82, chase: 130, ai: 'flutter', ranged: { kind: 'ice', range: 190, cd: 2.6, speed: 240 }, where: [], density: 0, hp: 90, dmg: 14, xp: 60, aggro: 9, reach: 190, voice: 'dragonroar' },
  // ---- factions in matching gear (each has its own region, see shared/regions.js); armor = share of damage a shield blocks ----
  goblin_raider: { escort: ['gobarcher'], name: 'Goblin Raider', humanoid: { bt: 'male', skin: 'green', head: 'goblin', torso: 'chainmail', torsoColor: 'iron', arms: 'bracers', armsColor: 'bronze', legs: 'pantaloons', legsColor: 'maroon', feet: 'boots', feetColor: 'brown', hat: 'kettle', hatColor: 'iron', offhand: 'shield_round', offhandColor: 'brown' }, arms: [['scimitar'], ['sword', 'iron'], ['dagger']], armor: 0.25, scale: 0.9, speed: 52, chase: 96, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.22, pack: [2, 4], minLvl: 5, hp: 60, dmg: 13, xp: 40, aggro: 6.5, reach: 30 },
  goblin_shield: { name: 'Goblin Shieldbearer', humanoid: { bt: 'muscular', skin: 'dark_green', head: 'goblin', torso: 'chainmail', torsoColor: 'steel', shoulders: 'pauldrons', shouldersColor: 'leather', legs: 'pantaloons', legsColor: 'brown', feet: 'boots', feetColor: 'black', hat: 'spangen', hatColor: 'bronze', weapon: 'spear', weaponMetal: 'iron', offhand: 'shield_crusader' }, armor: 0.4, scale: 0.95, speed: 38, chase: 76, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.16, pack: [1, 2], minLvl: 5, hp: 120, dmg: 16, xp: 70, aggro: 6, reach: 38 },
  // more goblins: little ones that swarm, throw stones and lob fire pots; big ones; and a warchief
  goblin_runt: { name: 'Goblin Runt', humanoid: { bt: 'male', skin: 'bright_green', head: 'goblin', torso: 'tshirt', torsoColor: 'brown', legs: 'shorts', legsColor: 'leather', feet: 'sandals', weapon: 'dagger' }, arms: [['dagger'], ['club']], scale: 0.62, speed: 66, chase: 122, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'mud'], density: 0.2, pack: [3, 5], minLvl: 2, hp: 18, dmg: 5, xp: 10, aggro: 6, reach: 24 },
  goblin_slinger: { name: 'Goblin Slinger', humanoid: { bt: 'male', skin: 'green', head: 'goblin', hat: 'leathercap', torso: 'sleeveless', torsoColor: 'forest', legs: 'shorts', legsColor: 'brown', feet: 'sandals', weapon: 'slingshot' }, scale: 0.7, speed: 50, chase: 84, ai: 'wander', ranged: { kind: 'rock', range: 200, cd: 2.4, speed: 230 }, where: ['grass', 'dirt', 'meadow', 'mud'], density: 0.13, pack: [1, 3], minLvl: 3, hp: 20, dmg: 8, xp: 18, aggro: 7.5, reach: 200 },
  goblin_sapper: { name: 'Goblin Sapper', humanoid: { bt: 'male', skin: 'olive', head: 'goblin', hat: 'hood', hatColor: 'charcoal', torso: 'leather', torsoColor: 'black', legs: 'pants', legsColor: 'charcoal', feet: 'shoes', weapon: 'dagger' }, scale: 0.72, speed: 48, chase: 88, ai: 'wander', spells: ['fireball', 'firepool'], where: ['grass', 'dirt', 'meadow', 'mud'], density: 0.07, minLvl: 5, hp: 32, dmg: 12, xp: 36, aggro: 7, reach: 28 },
  goblin_brute: { name: 'Goblin Brute', humanoid: { bt: 'muscular', skin: 'dark_green', head: 'goblin', shoulders: 'bauldron', shouldersColor: 'leather', legs: 'pantaloons', legsColor: 'brown', feet: 'boots', feetColor: 'brown', weapon: 'club' }, arms: [['club'], ['mace'], ['axe']], scale: 1.2, speed: 34, chase: 70, ai: 'wander', spells: ['quake'], where: ['grass', 'dirt', 'meadow', 'mud'], density: 0.07, pack: [1, 1], minLvl: 6, hp: 150, dmg: 20, xp: 85, aggro: 6, reach: 38 },
  goblin_warchief: { escort: ['goblin_raider', 'goblin_shield', 'goblin_runt'], name: 'Goblin Warchief', humanoid: { bt: 'muscular', skin: 'green', head: 'goblin', torso: 'chainmail', torsoColor: 'bronze', shoulders: 'pauldrons', shouldersColor: 'bronze', cape: 'cape_tattered', capeColor: 'maroon', legs: 'pantaloons', legsColor: 'maroon', feet: 'boots', feetColor: 'black', hat: 'horned', hatColor: 'bronze', weapon: 'axe', offhand: 'shield_spartan' }, armor: 0.2, scale: 1.12, speed: 40, chase: 82, ai: 'wander', spells: ['warcry', 'haste'], where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.05, pack: [1, 1], minLvl: 7, hp: 240, dmg: 24, xp: 170, aggro: 7.5, reach: 36 },
  skel_legionary: { escort: ['legion_archer'], name: 'Skeleton Legionary', humanoid: { bt: 'skeleton', torso: 'legion_armour', torsoColor: 'iron', shoulders: 'legion_sh', shouldersColor: 'iron', hat: 'legion', hatColor: 'iron', weapon: 'spear', weaponMetal: 'iron', offhand: 'shield_scutum' }, armor: 0.4, speed: 40, chase: 78, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.22, pack: [2, 4], minLvl: 12, hp: 120, dmg: 22, xp: 80, aggro: 7, reach: 40 },
  skel_centurion: { name: 'Skeleton Centurion', humanoid: { bt: 'skeleton', torso: 'legion_armour', torsoColor: 'bronze', shoulders: 'legion_sh', shouldersColor: 'bronze', arms: 'armguards', armsColor: 'bronze', cape: 'cape_trim', capeColor: 'red', hat: 'xeon', hatColor: 'bronze', weapon: 'longsword' }, armor: 0.25, scale: 1.1, speed: 42, chase: 80, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.06, pack: [1, 1], minLvl: 15, hp: 240, dmg: 30, xp: 160, aggro: 7.5, reach: 44 },
  legion_archer: { name: 'Legion Archer', humanoid: { bt: 'skeleton', torso: 'legion_armour', torsoColor: 'iron', hat: 'legion', hatColor: 'iron', weapon: 'recurve', weaponMetal: 'dark' }, speed: 40, chase: 70, ai: 'wander', ranged: { kind: 'bonearrow', range: 250, cd: 2.4, speed: 320 }, where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.12, pack: [1, 2], minLvl: 12, hp: 80, dmg: 20, xp: 64, aggro: 8, reach: 250 },
  orc_berserker: { name: 'Orc Berserker', humanoid: { bt: 'muscular', skin: 'dark_green', head: 'orc', shoulders: 'bauldron', shouldersColor: 'leather', arms: 'gauntlets', armsColor: 'iron', legs: 'pantaloons', legsColor: 'brown', feet: 'boots', feetColor: 'black', hat: 'barbarian_n', hatColor: 'iron' }, arms: [['axe'], ['flail'], ['halberd']], scale: 1.1, speed: 50, chase: 104, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.18, pack: [1, 3], minLvl: 14, hp: 180, dmg: 32, xp: 120, aggro: 7.5, reach: 38 },
  bandit: { escort: ['crossbow'], name: 'Bandit Cutthroat', humanoid: { bt: 'male', skin: 'light', head: 'human', hair: 'messy', hairColor: 'dark_brown', torso: 'leather', torsoColor: 'black', arms: 'cuffs', armsColor: 'black', cape: 'cape_tattered', capeColor: 'charcoal', legs: 'pants', legsColor: 'charcoal', feet: 'boots', feetColor: 'black', hat: 'leathercap' }, arms: [['dagger'], ['saber'], ['rapier']], speed: 54, chase: 100, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.2, pack: [2, 3], minLvl: 8, hp: 80, dmg: 17, xp: 55, aggro: 7, reach: 32 },
  bandit_captain: { name: 'Bandit Captain', humanoid: { bt: 'male', skin: 'bronze', head: 'human', hair: 'long', hairColor: 'black', torso: 'tabard_black', under: 'chainmail', underColor: 'iron', shoulders: 'epaulets', shouldersColor: 'black', cape: 'cape', capeColor: 'maroon', legs: 'pants', legsColor: 'black', feet: 'boots', feetColor: 'black', hat: 'morion', hatColor: 'iron', weapon: 'saber', offhand: 'shield_plus' }, armor: 0.25, scale: 1.08, speed: 46, chase: 90, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'sand', 'mud'], density: 0.05, pack: [1, 1], minLvl: 14, hp: 260, dmg: 30, xp: 170, aggro: 7.5, reach: 36 },
  frost_raider: { escort: ['raider_archer'], name: 'Frost Raider', humanoid: { bt: 'male', skin: 'light', head: 'human', hair: 'long', hairColor: 'blonde', torso: 'chainmail', torsoColor: 'steel', shoulders: 'bauldron', shouldersColor: 'gray', arms: 'bracers', armsColor: 'iron', cape: 'cape_tattered', capeColor: 'sky', legs: 'pantaloons', legsColor: 'navy', feet: 'boots', feetColor: 'white', hat: 'spangen_v', hatColor: 'iron', offhand: 'shield_round', offhandColor: 'silver' }, arms: [['axe'], ['flail'], ['sword', 'steel']], armor: 0.3, speed: 46, chase: 90, ai: 'wander', where: ['grass', 'dirt', 'meadow', 'sand', 'snow', 'ice'], density: 0.2, pack: [2, 3], minLvl: 18, hp: 200, dmg: 34, xp: 140, aggro: 7, reach: 36 },
  raider_archer: { name: 'Raider Archer', humanoid: { bt: 'female', skin: 'light', head: 'human_f', hair: 'long', hairColor: 'platinum', torso: 'chainmail', torsoColor: 'steel', cape: 'cape', capeColor: 'sky', legs: 'pants', legsColor: 'navy', feet: 'boots', feetColor: 'white', hat: 'spangen', hatColor: 'steel', weapon: 'greatbow', weaponMetal: 'light' }, speed: 46, chase: 84, ai: 'wander', ranged: { kind: 'icearrow', range: 270, cd: 2.4, speed: 340 }, where: ['grass', 'dirt', 'meadow', 'sand', 'snow', 'ice'], density: 0.12, pack: [1, 2], minLvl: 18, hp: 140, dmg: 30, xp: 120, aggro: 9, reach: 270 },
  lizard_guard: { escort: ['slinger'], name: 'Lizard Guard', humanoid: { bt: 'male', skin: 'green', head: 'lizard', torso: 'chainmail', torsoColor: 'bronze', shoulders: 'pauldrons', shouldersColor: 'teal', legs: 'pantaloons', legsColor: 'teal', feet: 'boots', feetColor: 'brown', hat: 'morion', hatColor: 'brass', weapon: 'trident', weaponMetal: 'bronze', offhand: 'shield_round', offhandColor: 'green' }, armor: 0.3, speed: 44, chase: 86, ai: 'wander', where: ['mud', 'sand', 'grass'], density: 0.18, pack: [1, 3], minLvl: 10, hp: 130, dmg: 20, xp: 80, aggro: 6, reach: 40 },
};

// Elements (see shared/elements.js): what each creature is made of decides what hurts it most.
const CREEP_EL = { goblin_sapper: 'fire', rat: 'poison', shroom: 'poison', beetle_fire: 'fire', beetle_poison: 'poison', beetle_ice: 'frost', spider: 'poison', beetle_black: 'earth', bear: 'earth', lion: 'fire', spider_blood: 'fire', golem: 'earth', spider_venom: 'poison', polarbear: 'frost', arachne: 'shadow', icegolem: 'frost', slime: 'poison', bee: 'poison', bat: 'shadow', snake: 'poison', ghost: 'frost', sandworm: 'earth', flower: 'poison', eyeball: 'shadow', skeleton: 'shadow', shaman: 'fire', zombie: 'shadow', lizard: 'poison', wolfman: 'frost', vampire: 'shadow', minotaur: 'earth', troll: 'frost', necro: 'shadow', brood: 'poison', bombslime: 'fire', fireeye: 'fire', wisp: 'shock', warlock: 'fire', witch: 'frost', portal: 'fire', pumpking: 'fire',
  drowned: 'frost', centipede: 'poison', mimic: 'earth', grue: 'shadow', imp_red: 'fire', werewolf: 'earth', fallenwarrior: 'shadow', imp_blue: 'frost', deathknight: 'shadow', lich: 'shadow', ignivar: 'fire', whelp_ember: 'fire', whelp_moss: 'poison', whelp_frost: 'frost',
  gloop: 'poison', vespa: 'poison', asterion: 'earth', mordrek: 'shadow', bellwraith: 'frost', thornmother: 'poison', kragg: 'frost', umbra: 'shadow' };
for (const [k, e] of Object.entries(CREEP_EL)) if (CREEPS[k]) CREEPS[k].el = e;

// World bosses are creeps too (rendering, snapshots, damage); their brains live in server/bosses.js.
for (const [k, b] of Object.entries(BOSSES)) {
  const L = b.look;
  CREEPS[k] = {
    name: b.short, worldBoss: true, noSpawn: true, boss: true, level: b.level,
    ...(L.humanoid ? { humanoid: L.humanoid, fw: 64, fh: 64, frames: 9 } : { sheet: L.sheet, fw: L.fw, fh: L.fh, frames: L.frames, hop: L.hop, fly: L.fly, dormantRow: L.dormant }),
    scale: L.scale, filter: L.filter, cast: L.cast, speed: b.speed, chase: b.speed, ai: 'wander', where: [], density: 0,
    hp: b.hp, dmg: b.dmg, xp: b.xp, aggro: 10, reach: 30 + 12 * L.scale,
  };
}
for (const [k, e] of Object.entries(CREEP_EL)) if (CREEPS[k]) CREEPS[k].el = e;

// ---- progression ---------------------------------------------------------------
export const MAX_LEVEL = 40;
// xp needed to go from L to L+1. The early levels are padded so level 3 (building) takes a little while.
// slower from level 5 (2027-01-02, playtests still found it too fast): x2 by level 10, x3 by 20, x3.5 by 30
// (measured pace before: level 10 in ~1 h, 20 in ~3 h, the cap in under 8 h; now ~1.3 h, ~6.5 h, ~22 h)
const xpSlow = (L) => (L <= 4 ? 1 : L <= 10 ? 1 + (L - 4) / 6 : L <= 20 ? 2 + (L - 10) / 10 : Math.min(3.5, 3 + (L - 20) / 20));
export const xpForLevel = (L) => Math.round((55 * Math.pow(L, L <= 10 ? 1.75 : 1.75 + Math.min(0.1, (L - 10) * 0.01)) + 150 * Math.max(0, 5 - L) / 4) * xpSlow(L));
// XP from a creature by level gap: far weaker creatures give next to nothing, stronger ones a bit extra
// (steeper since 2027-01-02: you could reach level 10 on the level 1-3 critters around Riverhub)
// up to 2 levels below you: full XP; then -20% a level: 3 below 80%, 4 below 60%, 5 below 40%, 6 below 20%,
// 7+ below 5% (was -15% from 3 below, floor at 10 below). Not steeper: story areas run a few levels under the quests
export const xpGapMult = (playerLevel, creepLevel) => { const gap = playerLevel - creepLevel; return gap > 2 ? Math.max(0.05, 1 - 0.2 * (gap - 2)) : gap < 0 ? Math.min(1.5, 1 + 0.05 * -gap) : 1; };
export const maxHpFor = (L) => 100 + (L - 1) * 12;
export const swordDamage = (L) => 6 + (L - 1) * 2.6;
export const CLAIM_LEVEL = 11; // your own plot comes after you choose a class (guests can play the first chapters freely)
export const claimsFor = (L) => (L < CLAIM_LEVEL ? 0 : Math.min(4, 1 + Math.floor((L - CLAIM_LEVEL) / 5)));
export const creepLevelAt = (x, y) => 1 + Math.floor(Math.hypot(x, y) / 45); // x, y in tiles

// Build pieces unlock as you level up. Building starts on your own plot at level 11 (CLAIM_LEVEL);
// everything not listed here is available from then on.
export const UNLOCKS = {
  torch: 11, barrels: 11, chest: 11, campfire: 11,
  cottage: 12, corn: 12,
  stonehouse: 13, chest2: 13, great_oak: 13,
  picket: 14, menhir: 14, ivy_pillar: 15, pillar: 15,
  birdbath: 16, lion: 17, torii: 18,
};
export const unlockLevel = (def) => UNLOCKS[def.key] || 1;

// Daily bounties: each player gets three, picked deterministically per day.
export const BOUNTIES = [
  { id: 'slimes', text: 'Squish {n} slimes', kind: 'kill', target: 'slime', n: [5, 8], xp: 120 },
  { id: 'bees', text: 'Shoo {n} bees', kind: 'kill', target: 'bee', n: [4, 6], xp: 110 },
  { id: 'snakes', text: 'Defeat {n} snakes', kind: 'kill', target: 'snake', n: [3, 5], xp: 160 },
  { id: 'night', text: 'Defeat {n} night creatures', kind: 'killNight', n: [4, 6], xp: 220 },
  { id: 'elite', text: 'Defeat a golden creature', kind: 'elite', n: [1, 1], xp: 260 },
  { id: 'combo', text: 'Reach a {n}× combo', kind: 'combo', n: [3, 4], xp: 150 },
  { id: 'build', text: 'Place {n} objects', kind: 'build', n: [15, 25], xp: 100 },
  { id: 'explore', text: 'Discover {n} new places', kind: 'explore', n: [3, 5], xp: 140 },
  { id: 'far', text: 'Defeat a level {n}+ creature', kind: 'killLevel', n: [3, 4], xp: 200 },
];

// ---- building costs coins: small touches are cheap, houses and monuments are an investment ----
const GROUND_COST = { grass: 1, dirt: 1, sand: 1, mud: 1, meadow: 2, cobble: 3, planks: 3, tiles: 4, water: 5, deep: 8 };
const OBJECT_COST = {
  // nature
  shrub: 4, mushrooms: 3, toadstool: 3, stump: 4, cattails: 4, lily: 3, lily_pink: 3, lily_white: 3, bush: 12, bush2: 12,
  young_tree: 15, oak: 25, oak2: 25, pine: 25, pine2: 25, tall_pine: 25, great_oak: 60,
  // rocks
  pebbles: 2, stone: 4, boulder: 15, rock: 15, rock2: 15, menhir: 35, ivy_pillar: 45, pillar: 45,
  // farm
  sprout: 2, lettuce: 4, tomato: 4, carrots: 4, potatoes: 4, corn: 6, hay: 10, bucket: 8,
  // buildings
  fence: 3, picket: 4, birdbath: 60, lion: 250, cottage: 400, stonehouse: 600, torii: 900,
  // decor & magic
  sign: 10, barrel: 15, barrels: 30, torch: 12, campfire: 25, chest: 80, chest2: 200, waystone: 500,
};
// what placing this costs (layer 'g' = ground terrain id, 'o' = object id; 0 = removing, free)
export function buildCost(layer, v) {
  if (!v) return 0;
  if (layer === 'g') return GROUND_COST[TERRAIN[v]?.key] ?? 1;
  const def = OBJECTS[v - 1];
  if (!def || def.hidden) return 0;
  return OBJECT_COST[def.key] ?? Math.max(5, (def.w || 1) * (def.h || 1) * 4);
}
export const REFUND = 0.5; // taking down something you built gives half back
