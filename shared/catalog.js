// Everything that can exist on a tile. Shared by server (validation, collision)
// and client (rendering, build palette).

export const TILE = 16;
export const CHUNK = 16; // tiles per chunk side
export const WORLD_LIMIT = 2048; // |tile coordinate| must stay below this

// Ground layer. `level` orders the soft terrains for smooth blending
// (higher levels round off over lower ones); `hard` terrains render crisp.
export const TERRAIN = [
  { id: 0, key: 'grass', name: 'Grass', walk: true, level: 4 },
  { id: 1, key: 'water', name: 'Water', walk: false, level: 1 },
  { id: 2, key: 'deep', name: 'Deep water', walk: false, level: 0 },
  { id: 3, key: 'sand', name: 'Sand', walk: true, level: 2 },
  { id: 4, key: 'dirt', name: 'Dirt path', walk: true, level: 3 },
  { id: 5, key: 'meadow', name: 'Meadow', walk: true, level: 4 },
  { id: 6, key: 'cobble', name: 'Cobblestone', walk: true, hard: true },
  { id: 7, key: 'planks', name: 'Wood planks', walk: true, hard: true },
  { id: 8, key: 'tiles', name: 'Stone floor', walk: true, hard: true },
];
export const T = Object.fromEntries(TERRAIN.map((t) => [t.key, t.id]));

// Object layer. sheet 't' = Kenney Tiny Town, 'd' = Kenney Tiny Dungeon,
// null = drawn procedurally by the client. idx = tile index in the 12×11 sheet.
const O = [];
let nextId = 1;
function obj(key, name, cat, sheet, idx, opts = {}) {
  O.push({ id: nextId++, key, name, cat, sheet, idx, solid: opts.walk ? false : true, ...opts });
}

// Nature
obj('oak', 'Oak', 'nature', 't', 16, { sway: true });
obj('oak_autumn', 'Autumn oak', 'nature', 't', 15, { sway: true });
obj('pine', 'Pine', 'nature', 't', 28, { sway: true });
obj('pine_autumn', 'Autumn pine', 'nature', 't', 27, { sway: true });
obj('bush', 'Bush', 'nature', 't', 5, { sway: true });
obj('sprout', 'Sprout', 'nature', 't', 17, { walk: true, sway: true });
obj('mushrooms', 'Mushrooms', 'nature', 't', 29, { walk: true });
obj('flowers', 'Flowers', 'nature', null, 0, { walk: true, sway: true });
obj('rock', 'Rock', 'nature', null, 0);
obj('log', 'Log', 'nature', 't', 106);
obj('beehive', 'Beehive', 'nature', 't', 94);
obj('reeds', 'Reeds', 'nature', null, 0, { walk: true, sway: true, wet: true });
obj('lilypad', 'Lily pad', 'nature', null, 0, { walk: false, wet: true, onWater: true });

// Fences (auto-connecting)
obj('fence', 'Wooden fence', 'build', 't', 81, { fence: 'wood' });
obj('fence_iron', 'Iron fence', 'build', 'd', 77, { fence: 'iron' });

// Houses — Tiny Town roof and wall pieces
const roofs = [
  ['slate', 'Slate', [48, 49, 50, 60, 61, 62, 51, 63]],
  ['tile', 'Red tile', [52, 53, 54, 64, 65, 66, 55, 67]],
];
for (const [k, n, [a, b, c, d, e, f, g, h]] of roofs) {
  obj(`roof_${k}_tl`, `${n} roof ◤`, 'house', 't', a);
  obj(`roof_${k}_t`, `${n} roof ▀`, 'house', 't', b);
  obj(`roof_${k}_tr`, `${n} roof ◥`, 'house', 't', c);
  obj(`roof_${k}_bl`, `${n} roof ◣`, 'house', 't', d);
  obj(`roof_${k}_b`, `${n} roof ▄`, 'house', 't', e);
  obj(`roof_${k}_br`, `${n} roof ◢`, 'house', 't', f);
  obj(`roof_${k}_dormer`, `${n} dormer`, 'house', 't', g);
  obj(`roof_${k}_gable`, `${n} gable`, 'house', 't', h);
}
const walls = [
  ['wood', 'Timber', [72, 73, 75, 74, 84, 85, 86, 87]],
  ['stone', 'Stone', [76, 77, 79, 78, 88, 89, 90, 91]],
];
for (const [k, n, [l, m, r, open, win, door, dl, dr]] of walls) {
  obj(`wall_${k}_l`, `${n} wall ▌`, 'house', 't', l);
  obj(`wall_${k}`, `${n} wall`, 'house', 't', m);
  obj(`wall_${k}_r`, `${n} wall ▐`, 'house', 't', r);
  obj(`wall_${k}_arch`, `${n} archway`, 'house', 't', open, { walk: true });
  obj(`wall_${k}_window`, `${n} window`, 'house', 't', win, { light: { r: 2.2, c: '#ffcf7a', night: true } });
  obj(`wall_${k}_door`, `${n} door`, 'house', 't', door);
  obj(`wall_${k}_door_l`, `${n} double door ◧`, 'house', 't', dl);
  obj(`wall_${k}_door_r`, `${n} double door ◨`, 'house', 't', dr);
}
obj('castle_wall', 'Castle wall', 'castle', 't', 100);
obj('castle_wall_l', 'Castle wall ▌', 'castle', 't', 99);
obj('castle_wall_r', 'Castle wall ▐', 'castle', 't', 101);
obj('castle_brick', 'Brick wall', 'castle', 't', 126);
obj('castle_slit', 'Arrow slit', 'castle', 't', 125);
obj('castle_pillar_l', 'Pillar ▌', 'castle', 't', 123);
obj('castle_pillar_r', 'Pillar ▐', 'castle', 't', 124);
obj('castle_gate_l', 'Portcullis ◧', 'castle', 't', 111);
obj('castle_gate_r', 'Portcullis ◨', 'castle', 't', 112);
obj('castle_arch_l', 'Arch ◧', 'castle', 't', 113, { walk: true });
obj('castle_arch_r', 'Arch ◨', 'castle', 't', 114, { walk: true });
obj('door_dungeon', 'Iron door', 'castle', 'd', 45);

// Decor & furniture
obj('sign', 'Sign', 'decor', 't', 83, { sign: true });
obj('well', 'Well', 'decor', 't', 104);
obj('cart', 'Cart', 'decor', 't', 57);
obj('sack', 'Sack', 'decor', 't', 107);
obj('bucket', 'Water bucket', 'decor', 't', 131, { walk: true });
obj('target', 'Target', 'decor', 't', 95);
obj('chest', 'Chest', 'decor', 'd', 89);
obj('chest_gold', 'Fancy chest', 'decor', 'd', 91);
obj('table', 'Table', 'decor', 'd', 72);
obj('stool', 'Stool', 'decor', 'd', 73, { walk: true });
obj('shelf', 'Bookshelf', 'decor', 'd', 63);
obj('anvil', 'Anvil', 'decor', 'd', 74);
obj('tombstone', 'Tombstone', 'decor', 'd', 65);
obj('barrel', 'Barrel', 'decor', 'd', 82);
obj('crate', 'Crate', 'decor', 'd', 31);
obj('fountain', 'Fountain', 'decor', 'd', 8, { light: { r: 1.6, c: '#7cffb2', night: true } });
obj('banner', 'Banner', 'decor', 'd', 29);
obj('potion', 'Potion', 'decor', 'd', 115, { walk: true, light: { r: 1.2, c: '#ff6b6b', night: true } });
obj('crystal', 'Crystal', 'decor', 'd', 32, { light: { r: 3.2, c: '#5ff5ff' } });
obj('lantern', 'Lantern', 'decor', null, 0, { light: { r: 3.8, c: '#ffc46b', night: true } });
obj('campfire', 'Campfire', 'decor', null, 0, { light: { r: 5.5, c: '#ff9a3c' }, fire: true });
obj('bench', 'Bench', 'decor', null, 0, { walk: true });
obj('waystone', 'Waystone', 'special', 'd', 56, { waystone: true, light: { r: 2.5, c: '#b28cff' } });

export const OBJECTS = O;
export const OBJ = Object.fromEntries(O.map((o) => [o.key, o]));
export const OBJ_BY_ID = [null];
for (const o of O) OBJ_BY_ID[o.id] = o;

export const CATEGORIES = [
  { key: 'terrain', name: 'Ground' },
  { key: 'nature', name: 'Nature' },
  { key: 'house', name: 'Houses' },
  { key: 'build', name: 'Fences' },
  { key: 'castle', name: 'Castle' },
  { key: 'decor', name: 'Decor' },
  { key: 'special', name: 'Magic' },
];

// Avatars: Kenney Tiny Dungeon characters (static frames, animated procedurally).
export const AVATARS = [
  { name: 'Wizard', idx: 84 }, { name: 'Villager', idx: 85 }, { name: 'Brawler', idx: 86 },
  { name: 'Viking', idx: 87 }, { name: 'Farmer', idx: 88 }, { name: 'Knight', idx: 96 },
  { name: 'Paladin', idx: 97 }, { name: 'Squire', idx: 98 }, { name: 'Maiden', idx: 99 },
  { name: 'Elder', idx: 100 }, { name: 'Ranger', idx: 112 }, { name: 'Druid', idx: 111 },
  { name: 'Slime', idx: 108 }, { name: 'Cyclops', idx: 109 },
];
// Optional "classic" avatars from the 2016 version (RPG Maker sprites, 4-direction
// walk cycles). Only offered when the server runs with CLASSIC_AVATARS=1.
export const CLASSIC_AVATARS = [
  { name: 'Classic Mage', file: 'mage.png' },
  { name: 'Classic Knight', file: 'knight.png' },
  { name: 'Classic Paladin', file: 'paladin.png' },
  { name: 'Classic Hero', file: 'default.png' },
];
export const CLASSIC_BASE = 100; // avatar ids >= this refer to CLASSIC_AVATARS

export function terrainWalkable(id) {
  const t = TERRAIN[id];
  return t ? t.walk : false;
}

export function objectSolid(id) {
  if (!id) return false;
  const o = OBJ_BY_ID[id];
  return o ? o.solid : false;
}
