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
  for (const slot of ['head', 'hair', 'torso', 'legs', 'feet', 'weapon']) {
    const v = raw[slot];
    if (v === null && !SLOTS[slot].required) { L[slot] = null; continue; }
    const it = WARDROBE_ITEMS[v];
    if (it && it.slot === slot && allowed(it, ctx)) L[slot] = v;
  }
  L.hairColor = pal('hair', raw.hairColor, L.hairColor);
  L.torsoColor = pal('cloth', raw.torsoColor, L.torsoColor);
  L.legsColor = pal('cloth', raw.legsColor, L.legsColor);
  L.feetColor = pal('cloth', raw.feetColor, L.feetColor);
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
  slime: { name: 'Slime', sheet: 'slime', fw: 32, fh: 32, frames: 3, speed: 34, ai: 'wander', hop: true, where: ['grass', 'meadow'], density: 0.5, flee: false, hp: 20 },
  bee: { name: 'Bee', sheet: 'bee', fw: 32, fh: 32, frames: 3, speed: 60, ai: 'flutter', fly: true, where: ['meadow'], density: 0.7, day: true, hp: 6 },
  bat: { name: 'Bat', sheet: 'bat', fw: 32, fh: 32, frames: 3, speed: 80, ai: 'flutter', fly: true, where: ['grass', 'meadow', 'dirt'], density: 0.5, night: true, hp: 8 },
  snake: { name: 'Snake', sheet: 'snake', fw: 32, fh: 32, frames: 3, speed: 40, ai: 'wander', where: ['sand', 'dirt', 'mud'], density: 0.35, hp: 15 },
  ghost: { name: 'Ghost', sheet: 'ghost', fw: 40, fh: 46, frames: 3, speed: 30, ai: 'flutter', fly: true, where: ['grass', 'dirt', 'mud'], density: 0.15, night: true, hp: 30 },
};
