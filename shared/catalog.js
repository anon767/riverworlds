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
export const OBJECTS = OBJECT_DATA.map((o, i) => ({ ...o, id: i + 1, solid: o.foot.length > 0 }));
export const OBJ = Object.fromEntries(OBJECTS.map((o) => [o.key, o]));
export const OBJ_BY_ID = [null, ...OBJECTS];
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
};
export const itemsForSlot = (slot) => Object.entries(WARDROBE_ITEMS).filter(([, it]) => it.slot === slot).map(([key, it]) => ({ key, ...it }));

// A look is plain data: { bt, skin, head, hair, hairColor, torso, torsoColor, legs, legsColor, feet, feetColor, weapon }
export const DEFAULT_LOOK = {
  bt: 'male', skin: 'light', head: 'human', hair: 'messy', hairColor: 'chestnut',
  torso: 'tshirt', torsoColor: 'blue', legs: 'pants', legsColor: 'brown', feet: 'boots', feetColor: 'brown', weapon: 'sword',
};

// Future hook: items can require a class or level, e.g. { requires: { class: 'knight', level: 10 } }.
export function sanitizeLook(raw, ctx = {}) {
  const L = { ...DEFAULT_LOOK };
  if (!raw || typeof raw !== 'object') return L;
  if (BODY_TYPES.includes(raw.bt)) L.bt = raw.bt;
  const pal = (m, v, d) => (typeof v === 'string' && PALETTES[m] && PALETTES[m].colors[v] ? v : d);
  L.skin = pal('body', raw.skin, L.skin);
  for (const slot of ['head', 'hair', 'hat', 'torso', 'legs', 'feet', 'weapon']) {
    const v = raw[slot];
    if (v === null && !SLOTS[slot].required) { L[slot] = null; continue; }
    const it = WARDROBE_ITEMS[v];
    if (it && it.slot === slot && allowed(it, ctx)) L[slot] = v;
  }
  L.hairColor = pal('hair', raw.hairColor, L.hairColor);
  const mat = (slot) => WARDROBE_ITEMS[L[slot]]?.material || 'cloth';
  L.torsoColor = pal(mat('torso'), raw.torsoColor, mat('torso') === 'metal' ? 'steel' : L.torsoColor);
  L.legsColor = pal(mat('legs'), raw.legsColor, L.legsColor);
  if (L.hat) L.hatColor = pal(mat('hat'), raw.hatColor, mat('hat') === 'metal' ? 'iron' : 'forest');
  L.feetColor = pal(mat('feet'), raw.feetColor, L.feetColor);
  L.weaponMetal = pal('metal', raw.weaponMetal, 'steel');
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
  slime: { name: 'Slime', sheet: 'slime', fw: 32, fh: 32, frames: 3, speed: 34, chase: 52, ai: 'wander', hop: true, where: ['grass', 'meadow'], density: 0.5, hp: 22, dmg: 6, xp: 8, aggro: 0, reach: 26 },
  bee: { name: 'Bee', sheet: 'bee', fw: 32, fh: 32, frames: 3, speed: 60, chase: 95, ai: 'flutter', fly: true, where: ['meadow'], density: 0.7, day: true, hp: 10, dmg: 4, xp: 6, aggro: 0, reach: 24 },
  bat: { name: 'Bat', sheet: 'bat', fw: 32, fh: 32, frames: 3, speed: 80, chase: 105, ai: 'flutter', fly: true, where: ['grass', 'meadow', 'dirt'], density: 0.6, night: true, hp: 14, dmg: 7, xp: 12, aggro: 5, reach: 24 },
  snake: { name: 'Snake', sheet: 'snake', fw: 32, fh: 32, frames: 3, speed: 40, chase: 70, ai: 'wander', where: ['sand', 'dirt', 'mud'], density: 0.35, hp: 26, dmg: 9, xp: 14, aggro: 3.5, reach: 26 },
  ghost: { name: 'Ghost', sheet: 'ghost', fw: 40, fh: 46, frames: 3, speed: 30, chase: 62, ai: 'flutter', fly: true, where: ['grass', 'dirt', 'mud'], density: 0.18, night: true, hp: 45, dmg: 12, xp: 30, aggro: 6, reach: 30 },
  worm: { name: 'Worm', sheet: 'small_worm', fw: 32, fh: 32, frames: 3, speed: 22, chase: 40, ai: 'wander', where: ['sand', 'dirt', 'mud', 'grass'], density: 0.45, hp: 12, dmg: 4, xp: 6, aggro: 0, reach: 24 },
  sandworm: { name: 'Big Worm', sheet: 'big_worm', fw: 35, fh: 50, frames: 3, speed: 20, chase: 48, ai: 'wander', where: ['sand', 'mud'], density: 0.14, hp: 70, dmg: 15, xp: 38, aggro: 3, reach: 32 },
  flower: { name: 'Man-eater', sheet: 'man_eater_flower', fw: 60, fh: 76, frames: 3, speed: 0, chase: 0, ai: 'root', where: ['meadow', 'grass'], density: 0.1, hp: 55, dmg: 16, xp: 34, aggro: 2.6, reach: 46, dormantRow: true },
  eyeball: { name: 'Eyeball', sheet: 'eyeball', fw: 32, fh: 38, frames: 3, speed: 45, chase: 80, ai: 'flutter', fly: true, where: ['grass', 'dirt', 'mud', 'sand'], density: 0.35, night: true, hp: 22, dmg: 8, xp: 16, aggro: 5, reach: 26 },
  skeleton: { name: 'Skeleton', humanoid: { bt: 'skeleton', weapon: 'sword', weaponMetal: 'iron' }, fw: 64, fh: 64, frames: 9, speed: 40, chase: 78, ai: 'wander', where: ['grass', 'dirt', 'mud', 'sand', 'meadow'], density: 0.4, night: true, hp: 60, dmg: 14, xp: 42, aggro: 6.5, reach: 34 },
  pumpking: { name: 'Pumpkin King', sheet: 'pumpking', fw: 46, fh: 46, frames: 3, speed: 34, chase: 66, ai: 'wander', hop: true, where: ['grass', 'dirt', 'mud', 'meadow'], density: 0.035, night: true, hp: 220, dmg: 24, xp: 180, aggro: 7, reach: 38, boss: true },
};

// ---- progression ---------------------------------------------------------------
export const MAX_LEVEL = 30;
export const xpForLevel = (L) => Math.round(40 * Math.pow(L, 1.55)); // xp needed to go from L to L+1
export const maxHpFor = (L) => 100 + (L - 1) * 12;
export const swordDamage = (L) => 10 + (L - 1) * 2.5;
export const claimsFor = (L) => Math.min(4, 1 + Math.floor(L / 5));
export const creepLevelAt = (x, y) => 1 + Math.floor(Math.hypot(x, y) / 45); // x, y in tiles

// Build pieces unlock as you level up (everything else is available from level 1).
export const UNLOCKS = {
  torch: 2, barrels: 2, chest: 2,
  cottage: 3, campfire: 3, corn: 3,
  stonehouse: 4, chest2: 4, great_oak: 4,
  picket: 5, menhir: 5, ivy_pillar: 6, pillar: 6,
  lion: 8, birdbath: 7, torii: 10,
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
