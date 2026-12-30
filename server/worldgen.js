// Deterministic procedural world: untouched chunks are generated from the seed,
// player edits are stored as overrides on top.

import { CHUNK, T, OBJ } from '../shared/catalog.js';

function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

function valueNoise(x, y, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = smooth(x - x0), fy = smooth(y - y0);
  const a = hash(x0, y0, seed), b = hash(x0 + 1, y0, seed), c = hash(x0, y0 + 1, seed), d = hash(x0 + 1, y0 + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(x, y, seed, oct = 4) {
  let v = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    v += valueNoise(x * f, y * f, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return v / norm;
}

export class WorldGen {
  constructor(seed = 1337) {
    this.seed = seed;
    this.village = buildVillage(seed);
  }

  riverCenter(x) {
    const s = this.seed;
    return 14 + 16 * Math.sin(x / 53) + 9 * Math.sin(x / 23 + 3.3) + (fbm(x * 0.02, 0.5, s + 7, 3) - 0.5) * 18;
  }

  riverHalfWidth(x) {
    return 3.1 + 1.2 * Math.sin(x / 37 + 1) + fbm(x * 0.05, 3.5, this.seed + 9, 2) * 1.4;
  }

  // terrain id for a tile
  terrainAt(x, y) {
    const v = this.village.get(`${x},${y}`);
    if (v && v.g != null) return v.g;
    const s = this.seed;
    const dist = Math.abs(y - this.riverCenter(x));
    const w = this.riverHalfWidth(x);
    const edgeNoise = (fbm(x * 0.15, y * 0.15, s + 3, 2) - 0.5) * 1.6;
    if (dist < w * 0.42 + edgeNoise * 0.4) return T.deep;
    if (dist < w + edgeNoise * 0.5) return T.water;
    const nearSpawn = Math.hypot(x, y) < 26;
    // lakes
    const lake = fbm(x * 0.028, y * 0.028, s + 21, 4);
    if (!nearSpawn) {
      if (lake > 0.74) return T.deep;
      if (lake > 0.685) return T.water;
      if (lake > 0.665) return T.sand;
    }
    if (dist < w + 1.3 + edgeNoise) return T.sand;
    const meadow = fbm(x * 0.06, y * 0.06, s + 33, 3);
    if (meadow > 0.63) return T.meadow;
    return T.grass;
  }

  objectAt(x, y, g) {
    const v = this.village.get(`${x},${y}`);
    if (v) return v.o || 0;
    const s = this.seed;
    const r = hash(x, y, s + 77);
    if (g === T.water) {
      // lily pads in calm shallow water
      return r < 0.035 ? OBJ.lilypad.id : 0;
    }
    if (g === T.sand) {
      // reeds where sand meets water
      if (r < 0.16 && (this.terrainAt(x, y - 1) === T.water || this.terrainAt(x, y + 1) === T.water)) return OBJ.reeds.id;
      return r > 0.985 ? OBJ.rock.id : 0;
    }
    if (g !== T.grass && g !== T.meadow) return 0;
    const d0 = Math.hypot(x, y);
    if (d0 < 13) return 0; // keep the village clearing open
    const forest = fbm(x * 0.045, y * 0.045, s + 55, 4);
    const autumn = fbm(x * 0.012, y * 0.012, s + 99, 3) > 0.58;
    const r2 = hash(x, y, s + 78);
    if (forest > 0.57 && r < 0.42) {
      if (r2 < 0.5) return autumn ? OBJ.pine_autumn.id : OBJ.pine.id;
      if (r2 < 0.92) return autumn ? OBJ.oak_autumn.id : OBJ.oak.id;
      return OBJ.bush.id;
    }
    if (forest > 0.5 && r < 0.05) return OBJ.mushrooms.id;
    if (g === T.meadow && r < 0.16) return OBJ.flowers.id;
    if (r < 0.012) return autumn ? OBJ.oak_autumn.id : OBJ.oak.id;
    if (r < 0.02) return OBJ.bush.id;
    if (r < 0.026) return OBJ.flowers.id;
    if (r < 0.03) return OBJ.rock.id;
    if (r < 0.033) return OBJ.sprout.id;
    if (r < 0.0345 && forest > 0.45) return OBJ.log.id;
    if (r < 0.0355 && forest > 0.45) return OBJ.beehive.id;
    return 0;
  }

  generateChunk(cx, cy) {
    const g = new Uint8Array(CHUNK * CHUNK);
    const o = new Uint16Array(CHUNK * CHUNK);
    for (let j = 0; j < CHUNK; j++) {
      for (let i = 0; i < CHUNK; i++) {
        const x = cx * CHUNK + i, y = cy * CHUNK + j;
        const t = this.terrainAt(x, y);
        g[j * CHUNK + i] = t;
        o[j * CHUNK + i] = this.objectAt(x, y, t);
      }
    }
    return { g, o };
  }

  // Village features with extra data (signs, waystones)
  villageExtras() {
    return this.village.extras;
  }
}

// ---------------------------------------------------------------------------
// Riverhub: the hand-built starting village around the origin.
function buildVillage(seed) {
  const m = new Map();
  m.extras = { signs: [], waystones: [] };
  const set = (x, y, g, o) => {
    const k = `${x},${y}`;
    const cur = m.get(k) || {};
    if (g !== undefined && g !== null) cur.g = g;
    if (o !== undefined) cur.o = o;
    m.set(k, cur);
  };
  const gen = new WorldGenLite(seed);

  // plaza
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) {
    if (Math.hypot(x, y) <= 4.6) set(x, y, T.cobble, 0);
  }
  // roads: east-west dirt road, north road
  for (let x = -26; x <= 26; x++) for (let y = -1; y <= 0; y++) if (Math.abs(x) > 4) set(x, y, T.dirt, 0);
  for (let y = -24; y <= -4; y++) for (let x = -1; x <= 0; x++) set(x, y, T.dirt, 0);
  // south road down to the river with a plank bridge across it
  for (let y = 4; y <= 40; y++) {
    for (let x = -1; x <= 0; x++) {
      const ter = gen.terrainAt(x, y);
      if (ter === T.water || ter === T.deep) set(x, y, T.planks, 0);
      else set(x, y, T.dirt, 0);
    }
    // bridge rails as iron fence along the bridge edges
    const mid = gen.terrainAt(-2, y);
    if (mid === T.water || mid === T.deep) { set(-2, y, T.planks, OBJ.fence.id); set(1, y, T.planks, OBJ.fence.id); }
  }

  // houses: 4 wide, 3 tall (two roof rows + one wall row)
  const house = (x0, y0, roof, wall, doorAt = 1) => {
    const R = (p) => OBJ[`roof_${roof}_${p}`].id;
    const W = (p) => OBJ[p ? `wall_${wall}_${p}` : `wall_${wall}`].id;
    const top = [R('tl'), R('t'), R('t'), R('tr')];
    const mid = [R('bl'), R('gable'), R('b'), R('br')];
    if (doorAt === 2) { mid[1] = R('b'); mid[2] = R('gable'); }
    const bot = [W('l'), W('window'), W('window'), W('r')];
    bot[doorAt] = W('door');
    for (let i = 0; i < 4; i++) {
      set(x0 + i, y0, T.grass, top[i]);
      set(x0 + i, y0 + 1, T.grass, mid[i]);
      set(x0 + i, y0 + 2, T.grass, bot[i]);
      set(x0 + i, y0 + 3, T.dirt, 0); // doorstep path
    }
  };
  house(-12, -7, 'tile', 'stone', 1);
  house(-6, -10, 'slate', 'wood', 2);
  house(4, -10, 'tile', 'wood', 1);
  house(9, -7, 'slate', 'stone', 2);

  // lanterns around the plaza, benches, a campfire by the river
  for (const [x, y] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) set(x, y, T.cobble, OBJ.lantern.id);
  for (const [x, y] of [[-2, -4], [1, -4]]) set(x, y, T.cobble, OBJ.bench.id);
  set(-7, 5, T.grass, OBJ.campfire.id);
  for (const [x, y] of [[-8, 4], [-6, 4], [-8, 6]]) set(x, y, T.grass, OBJ.stool.id);
  set(3, 2, T.cobble, OBJ.well.id);
  set(-3, 2, T.cobble, OBJ.fountain.id);

  // waystone + signs
  set(2, -2, T.cobble, OBJ.waystone.id);
  m.extras.waystones.push({ x: 2, y: -2, name: 'Riverhub' });
  const signs = [
    [-2, 3, 'Welcome to Riverworlds! A world everyone builds together. Press B to build, Enter to chat.'],
    [2, 4, 'South: the river. The bridge was the first thing anyone built here.'],
    [-6, -1, 'West road. Unclaimed land beyond: build anything, but be kind.'],
    [6, 1, 'East road. Make an account to claim land (/claim) and place waystones.'],
  ];
  for (const [x, y, text] of signs) {
    set(x, y, undefined, OBJ.sign.id);
    m.extras.signs.push({ x, y, text });
  }
  // flower beds near the houses
  for (const [x, y] of [[-13, -3], [-12, -3], [12, -3], [13, -3], [-2, -6], [1, -6]]) set(x, y, T.meadow, OBJ.flowers.id);
  // a few trees framing the village
  for (const [x, y] of [[-15, -6], [-14, -11], [14, -11], [15, -5], [-9, -12], [8, -13]]) set(x, y, T.grass, OBJ.oak.id);
  for (const [x, y] of [[-16, -9], [16, -8], [-3, -12], [3, -13]]) set(x, y, T.grass, OBJ.pine.id);
  return m;
}

// Terrain-only generator used while building the village (avoids recursion).
class WorldGenLite {
  constructor(seed) { this.seed = seed; }
  terrainAt(x, y) { return WorldGen.prototype.terrainAt.call({ seed: this.seed, village: new Map(), riverCenter: WorldGen.prototype.riverCenter, riverHalfWidth: WorldGen.prototype.riverHalfWidth }, x, y); }
}
