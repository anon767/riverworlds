// Deterministic procedural world: untouched chunks are generated from the seed,
// player edits are stored as overrides on top.
import { CHUNK, T, OBJ, OBJ_BY_ID, occupiedOffsets, terrainWalkable } from '../shared/catalog.js';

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
  for (let i = 0; i < oct; i++) { v += valueNoise(x * f, y * f, seed + i * 101) * amp; norm += amp; amp *= 0.5; f *= 2; }
  return v / norm;
}

export class WorldGen {
  constructor(seed = 1337) {
    this.seed = seed;
    this.village = buildVillage(this);
  }

  riverCenter(x) {
    const s = this.seed;
    return 14 + 16 * Math.sin(x / 53) + 9 * Math.sin(x / 23 + 3.3) + (fbm(x * 0.02, 0.5, s + 7, 3) - 0.5) * 18;
  }

  riverHalfWidth(x) {
    return 3.1 + 1.2 * Math.sin(x / 37 + 1) + fbm(x * 0.05, 3.5, this.seed + 9, 2) * 1.4;
  }

  naturalTerrain(x, y) {
    const s = this.seed;
    const dist = Math.abs(y - this.riverCenter(x));
    const w = this.riverHalfWidth(x);
    const edgeNoise = (fbm(x * 0.15, y * 0.15, s + 3, 2) - 0.5) * 1.6;
    if (dist < w * 0.42 + edgeNoise * 0.4) return T.deep;
    if (dist < w + edgeNoise * 0.5) return T.water;
    const nearSpawn = Math.hypot(x, y) < 26;
    const lake = fbm(x * 0.028, y * 0.028, s + 21, 4);
    if (!nearSpawn) {
      if (lake > 0.74) return T.deep;
      if (lake > 0.685) return T.water;
      if (lake > 0.665) return T.sand;
    }
    if (dist < w + 1.3 + edgeNoise) return T.sand;
    const mud = fbm(x * 0.05, y * 0.05, s + 44, 3);
    if (mud > 0.7 && !nearSpawn) return T.mud;
    const meadow = fbm(x * 0.06, y * 0.06, s + 33, 3);
    if (meadow > 0.63) return T.meadow;
    return T.grass;
  }

  terrainAt(x, y) {
    const v = this.village.get(`${x},${y}`);
    if (v && v.g != null) return v.g;
    return this.naturalTerrain(x, y);
  }

  // Object a tile would like to hold, ignoring conflicts with neighbours.
  candidate(x, y) {
    if (this.village.has(`${x},${y}`) || Math.hypot(x, y) < 14) return 0;
    const s = this.seed;
    const g = this.naturalTerrain(x, y);
    const r = hash(x, y, s + 77);
    if (g === T.water) return r < 0.03 ? (r < 0.012 ? OBJ.lily_pink.id : OBJ.lily.id) : 0;
    if (g === T.sand) {
      if (r < 0.14 && (this.naturalTerrain(x, y - 1) === T.water || this.naturalTerrain(x, y + 1) === T.water)) return OBJ.cattails.id;
      return r > 0.988 ? OBJ.stone.id : r > 0.975 ? OBJ.pebbles.id : 0;
    }
    if (g === T.mud) return r < 0.03 ? OBJ.stump.id : r < 0.05 ? OBJ.toadstool.id : 0;
    if (g !== T.grass && g !== T.meadow) return 0;
    const forest = fbm(x * 0.045, y * 0.045, s + 55, 4);
    const conifer = fbm(x * 0.012, y * 0.012, s + 99, 3) > 0.58;
    const r2 = hash(x, y, s + 78);
    if (forest > 0.57 && r < 0.18) {
      if (conifer) return r2 < 0.5 ? OBJ.pine.id : r2 < 0.8 ? OBJ.pine2.id : OBJ.tall_pine.id;
      return r2 < 0.35 ? OBJ.oak.id : r2 < 0.6 ? OBJ.oak2.id : r2 < 0.75 ? OBJ.great_oak.id : r2 < 0.9 ? OBJ.young_tree.id : OBJ.bush.id;
    }
    if (forest > 0.5 && r < 0.04) return r2 < 0.5 ? OBJ.mushrooms.id : OBJ.shrub.id;
    if (g === T.meadow && r < 0.03) return OBJ.shrub.id;
    if (r < 0.006) return r2 < 0.5 ? OBJ.oak.id : OBJ.young_tree.id;
    if (r < 0.011) return r2 < 0.5 ? OBJ.bush2.id : OBJ.bush.id;
    if (r < 0.016) return OBJ.shrub.id;
    if (r < 0.019) return r2 < 0.5 ? OBJ.rock.id : OBJ.boulder.id;
    if (r < 0.021) return OBJ.stump.id;
    if (r < 0.022) return OBJ.menhir.id;
    return 0;
  }

  // A candidate is kept if all its tiles are free land and no higher-priority
  // neighbour wants an overlapping tile. Pure function of (x, y) → chunks can be
  // generated independently and still agree at their borders.
  objectAt(x, y) {
    const v = this.village.get(`${x},${y}`);
    if (v) return v.o || 0;
    const id = this.candidate(x, y);
    if (!id) return 0;
    const def = OBJ_BY_ID[id];
    const mine = occupiedOffsets(def).map(([dx, du]) => [x + dx, y - du]);
    for (const [tx, ty] of mine) {
      if (tx === x && ty === y) continue;
      if (!def.onWater && !terrainWalkable(this.terrainAt(tx, ty))) return 0;
      if (this.village.has(`${tx},${ty}`)) return 0;
    }
    const pr = hash(x, y, this.seed + 5);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (!dx && !dy) continue;
        const oid = this.candidate(x + dx, y + dy);
        if (!oid) continue;
        const theirs = occupiedOffsets(OBJ_BY_ID[oid]).map(([ox, ou]) => [x + dx + ox, y + dy - ou]);
        if (!theirs.some(([a, b]) => mine.some(([c, d]) => a === c && b === d))) continue;
        if (hash(x + dx, y + dy, this.seed + 5) > pr) return 0;
      }
    }
    return id;
  }

  generateChunk(cx, cy) {
    const g = new Uint8Array(CHUNK * CHUNK);
    const o = new Uint16Array(CHUNK * CHUNK);
    for (let j = 0; j < CHUNK; j++) {
      for (let i = 0; i < CHUNK; i++) {
        const x = cx * CHUNK + i, y = cy * CHUNK + j;
        g[j * CHUNK + i] = this.terrainAt(x, y);
        o[j * CHUNK + i] = this.objectAt(x, y);
      }
    }
    return { g, o };
  }

  villageExtras() { return this.village.extras; }
}

// ---------------------------------------------------------------------------
// Riverhub: the hand-built starting village around the origin.
function buildVillage(gen) {
  const m = new Map();
  m.extras = { signs: [], waystones: [] };
  const set = (x, y, g, o) => {
    const k = `${x},${y}`;
    const cur = m.get(k) || {};
    if (g != null) cur.g = g;
    if (o !== undefined) cur.o = o;
    m.set(k, cur);
  };
  // place a stamp and reserve every tile it occupies
  const place = (x, y, key, g) => {
    const def = OBJ[key];
    set(x, y, g, def.id);
    for (const [dx, du] of occupiedOffsets(def)) if (dx || du) set(x + dx, y - du, g, 0);
  };
  const natural = (x, y) => WorldGen.prototype.naturalTerrain.call(gen, x, y);

  // plaza
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (Math.hypot(x, y) <= 4.6) set(x, y, T.cobble, 0);
  // roads
  for (let x = -28; x <= 28; x++) for (let y = -1; y <= 0; y++) if (Math.abs(x) > 4) set(x, y, T.dirt, 0);
  for (let y = -26; y <= -4; y++) for (let x = -1; x <= 0; x++) set(x, y, T.dirt, 0);
  // south road down to the river, plank bridge with rails across it
  for (let y = 4; y <= 40; y++) {
    const wet = (x) => { const t = natural(x, y); return t === T.water || t === T.deep; };
    const bridge = wet(-1) || wet(0);
    for (let x = -1; x <= 0; x++) set(x, y, bridge ? T.planks : T.dirt, 0);
    if (bridge) { set(-2, y, T.planks, OBJ.picket.id); set(1, y, T.planks, OBJ.picket.id); }
  }
  // cottages: 3 wide, footprint = bottom 3 rows, anchored bottom-left
  const houses = [[-11, -4, 'cottage'], [-6, -6, 'stonehouse'], [3, -6, 'cottage'], [8, -4, 'stonehouse']];
  for (const [hx, hy, key] of houses) {
    for (let dx = -1; dx <= 3; dx++) for (let dy = -6; dy <= 1; dy++) if (!m.has(`${hx + dx},${hy + dy}`)) set(hx + dx, hy + dy, T.grass, 0);
    place(hx, hy, key, T.grass);
    set(hx + 1, hy + 1, T.dirt, 0); // doorstep
  }
  for (const [x, y] of [[-4, -3], [4, -3], [-4, 4], [4, 4]]) place(x, y, 'torch', T.cobble);
  place(2, -2, 'waystone', T.cobble);
  m.extras.waystones.push({ x: 2, y: -2, name: 'Riverhub' });
  place(-3, 2, 'birdbath', T.cobble);
  for (const [x, y] of [[-13, -2], [11, -2]]) place(x, y, 'barrels', T.grass);
  place(-8, 1, 'barrel', T.grass);
  place(-7, 6, 'campfire', T.grass);
  const signs = [
    [-2, 3, 'Welcome to Riverworlds! A world everyone builds together. B builds, Enter chats, F swings your sword.'],
    [2, 4, 'South: the river. The bridge was the first thing anyone built here.'],
    [-6, 2, 'West road. Unclaimed land beyond: build anything, but be kind.'],
    [6, 2, 'East road. Make an account to claim land (/claim) and place waystones.'],
  ];
  for (const [x, y, text] of signs) {
    place(x, y, 'sign', null);
    m.extras.signs.push({ x, y, text });
  }
  for (const [x, y] of [[-13, 0], [-12, 0], [12, 0], [13, 0], [-3, -7], [2, -7]]) set(x, y, T.meadow, 0);
  for (const [x, y, k] of [[-17, -3, 'oak'], [-16, -9, 'pine'], [15, -9, 'oak2'], [16, -3, 'pine2'], [-9, -12, 'great_oak'], [7, -13, 'oak']]) place(x, y, k, T.grass);
  return m;
}
