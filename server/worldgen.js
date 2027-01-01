// Deterministic procedural world: untouched chunks are generated from the seed,
// player edits are stored as overrides on top.
import { CHUNK, T, OBJ, OBJ_BY_ID, occupiedOffsets, terrainWalkable } from '../shared/catalog.js';
import { ARENA_DEFS, ARENA_HALF, arenaAt } from '../shared/arenas.js';
import { TOWN_DEFS, townAt } from '../shared/towns.js';
import { inRiftZone, arenaAt as riftArenaAt, RIFT_R } from '../shared/rifts.js';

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
    this.arenas = buildArenas(this, this.village);
    this.towns = buildTowns(this, this.village);
  }

  townAt(tx, ty) { return townAt(this.towns, tx, ty); }

  arenaAt(tx, ty) { return arenaAt(this.arenas, tx, ty); }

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
    // the Dreaming: dark stone arenas in a void, far south of the valley
    if (inRiftZone(x, y)) { const a = riftArenaAt(x, y); return a ? (a.d > RIFT_R - 1.2 ? T.mud : T.cobble) : T.deep; }
    const v = this.village.get(`${x},${y}`);
    if (v && v.g != null) return v.g;
    return this.naturalTerrain(x, y);
  }

  // Object a tile would like to hold, ignoring conflicts with neighbours.
  candidate(x, y) {
    if (inRiftZone(x, y)) { // a ring of eight standing stones around each dream arena
      const a = riftArenaAt(x, y);
      if (!a || Math.abs(a.d - (RIFT_R - 2)) > 0.5) return 0;
      const ang = Math.atan2(y - a.c.y, x - a.c.x) / (Math.PI / 4);
      return Math.abs(ang - Math.round(ang)) < 0.12 ? OBJ.menhir.id : 0;
    }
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
// Outpost towns (shared/towns.js): a palisade, cross streets, a few houses, a market stall,
// a heal well and a waystone; plus a road from Riverhub's east gate.
function buildTowns(gen, m) {
  const wet = (x, y) => { const t = gen.naturalTerrain(x, y); return t === T.water || t === T.deep; };
  const set = (x, y, g, o = 0) => { const k = `${x},${y}`; const cur = m.get(k) || {}; if (g != null) cur.g = g; cur.o = o; m.set(k, cur); };
  const place = (x, y, key, g) => { const def = OBJ[key]; set(x, y, g, def.id); for (const [dx, du] of occupiedOffsets(def)) if (dx || du) set(x + dx, y - du, null, 0); };
  const out = [];
  for (const d of TOWN_DEFS) {
    const H = d.half;
    const wetCount = (cx, cy) => { let n = 0; for (let y = cy - H - 2; y <= cy + H + 2; y += 2) for (let x = cx - H - 2; x <= cx + H + 2; x += 2) if (wet(x, y)) n++; return n; };
    let cx = d.at[0], cy = d.at[1], best = 1e9;
    for (let r = 0; r <= 40; r += 5) for (let a = 0; a < 12; a++) {
      const x = Math.round(d.at[0] + Math.cos(a / 12 * Math.PI * 2) * r), y = Math.round(d.at[1] + Math.sin(a / 12 * Math.PI * 2) * r);
      const n = wetCount(x, y);
      if (n < best) { best = n; cx = x; cy = y; }
      if (r === 0) break;
    }
    // ground: clear everything, grass inside, cobble streets and plaza (planks where water was)
    for (let y = -H - 3; y <= H + 3; y++) for (let x = -H - 3; x <= H + 3; x++) set(cx + x, cy + y, wet(cx + x, cy + y) ? (Math.abs(x) <= H && Math.abs(y) <= H ? T.grass : null) : (Math.abs(x) <= H && Math.abs(y) <= H ? T.grass : null), 0);
    const street = (x, y) => set(cx + x, cy + y, T.cobble, 0);
    for (let i = -H; i <= H; i++) for (const j of [-1, 0]) { street(i, j); street(j, i); }
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (Math.hypot(x + 0.5, y + 0.5) <= 3.6) street(x, y);
    // palisade with four gates
    for (let i = -H; i <= H; i++) for (const [x, y] of [[i, -H], [i, H], [-H, i], [H, i]]) {
      if ((Math.abs(y) === H && (x === -1 || x === 0)) || (Math.abs(x) === H && (y === -1 || y === 0))) continue;
      const corner = Math.abs(x) === H && Math.abs(y) === H;
      place(cx + x, cy + y, corner ? 'pillar' : 'fence', T.grass);
    }
    // houses along the north row, market stall and garden to the south
    for (const hx of [-9, -5, 3, 7]) place(cx + hx, cy - 4, hx === -5 || hx === 7 ? 'stonehouse' : 'cottage', T.grass);
    for (let y = 3; y <= 6; y++) for (let x = 3; x <= 8; x++) set(cx + x, cy + y, T.tiles, 0);
    for (const [x, y, k] of [[3, 6, 'barrels'], [6, 6, 'barrel'], [8, 6, 'chest']]) place(cx + x, cy + y, k, T.tiles);
    for (let y = 4; y <= 8; y++) for (let x = -9; x <= -5; x++) set(cx + x, cy + y, T.meadow, 0);
    place(cx - 7, cy + 7, 'young_tree', T.meadow);
    for (const [x, y] of [[-3, -3], [2, -3], [-3, 3], [2, 3], [-H + 1, -2], [H - 1, -2], [-2, -H + 1], [1, H - 1]]) place(cx + x, cy + y, 'torch', null);
    // ---- care (a town called Lanternrest should glow): lanterns down both streets, a fenced
    // vegetable garden where the chickens live, a travellers' campfire, shrubs by the houses
    for (const [x, y] of [[-7, -2], [7, -2], [-10, 1], [-7, 1], [7, 1], [10, 1], [-2, -6], [1, -6], [-2, 6], [1, 6], [-2, 9], [1, -9]]) place(cx + x, cy + y, 'torch', null);
    for (let x = -10; x <= -4; x++) for (const y of [3, 9]) place(cx + x, cy + y, 'picket', T.grass); // garden fence (gate on the east side)
    for (let y = 4; y <= 8; y++) { place(cx - 10, cy + y, 'picket', T.grass); if (y !== 6) place(cx - 4, cy + y, 'picket', T.grass); }
    const crops = ['lettuce', 'carrots', 'corn', 'tomato', 'potatoes'];
    for (let y = 4; y <= 8; y += 2) for (let x = -9; x <= -6; x++) if (!(x === -7 && y === 7)) place(cx + x, cy + y, crops[(x + y + 20) % crops.length], T.meadow);
    place(cx + 6, cy + 9, 'campfire', T.dirt); // the travellers' rest
    for (const [x, y] of [[5, 9], [7, 9], [6, 8]]) place(cx + x, cy + y, 'stump', T.dirt);
    for (let y = 8; y <= 10; y++) for (let x = 4; x <= 8; x++) if (!m.get(`${cx + x},${cy + y}`)?.o) set(cx + x, cy + y, T.dirt, 0);
    place(cx + 9, cy + 9, 'hay', T.grass); place(cx + 9, cy + 7, 'bucket', T.grass);
    for (const x of [-8, -6, -2, 1, 5, 8]) place(cx + x, cy - 3, 'shrub', T.grass); // greenery by the houses
    for (const [x, y, k] of [[-9, -2, 'toadstool'], [9, 2, 'mushrooms'], [-6, 2, 'shrub']]) place(cx + x, cy + y, k, null);
    for (const [x, y] of [[-10, 10], [10, 4]]) place(cx + x, cy + y, 'young_tree', T.grass);
    // the important bits
    const spots = { well: [cx - 4, cy + 2], waystone: [cx + 2, cy - 2], sign: [cx - 2, cy + 2], merchant: [cx + 5, cy + 2], runes: [cx + 4, cy - 2], stylist: [cx - 6, cy - 1] };
    place(spots.well[0], spots.well[1], 'well', T.cobble);
    place(spots.waystone[0], spots.waystone[1], 'waystone', T.cobble);
    m.extras.waystones.push({ x: spots.waystone[0], y: spots.waystone[1], name: d.name });
    place(spots.sign[0], spots.sign[1], 'sign', T.cobble);
    place(cx + 1, cy + 2, 'newsboard', T.cobble);
    // a Riftstone just outside the east gate, its records board beside it
    for (let y = -7; y <= -2; y++) for (let x = H + 3; x <= H + 8; x++) set(cx + x, cy + y, T.mud, 0);
    place(cx + H + 5, cy - 3, 'riftstone', T.mud);
    place(cx + H + 3, cy + 3, 'riftboard', T.grass);
    m.extras.riftstones.push({ x: cx + H + 5, y: cy - 3, town: d.key, name: d.name });
    m.extras.signs.push({ x: spots.sign[0], y: spots.sign[1], text: d.sign });
    // a road home: from Riverhub's east road to the west gate (bridges over water)
    for (let x = 41; x < cx - H; x++) {
      const y0 = Math.round((x - 41) / Math.max(1, cx - H - 41) * cy);
      for (const y of [y0 - 1, y0]) { if (m.get(`${x},${y}`)?.o) continue; set(x, y, wet(x, y) ? T.planks : T.dirt, 0); }
    }
    out.push({ key: d.key, name: d.name, x: cx, y: cy, half: H, spots });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The arenas: stamped into the same override map as the village.
function buildArenas(gen, m) {
  const H = ARENA_HALF, R = H + 1;
  const wet = (x, y) => { const t = gen.naturalTerrain(x, y); return t === T.water || t === T.deep; };
  const dry = (cx, cy) => { for (let y = cy - R - 1; y <= cy + R + 1; y++) for (let x = cx - R - 1; x <= cx + R + 1; x++) if (wet(x, y)) return false; return true; };
  const set = (x, y, g, o = 0) => { const k = `${x},${y}`; const cur = m.get(k) || {}; if (g != null) cur.g = g; cur.o = o; m.set(k, cur); };
  const place = (x, y, key, g) => {
    const def = OBJ[key];
    set(x, y, g, def.id);
    for (const [dx, du] of occupiedOffsets(def)) if (dx || du) set(x + dx, y - du, null, 0);
  };
  const out = [];
  for (const d of ARENA_DEFS) {
    // nudge onto dry land, spiralling out from the target
    let cx = d.at[0], cy = d.at[1];
    search: for (let r = 0; r <= 48; r += 4) for (let a = 0; a < 16; a++) {
      const x = Math.round(d.at[0] + Math.cos(a / 16 * Math.PI * 2) * r), y = Math.round(d.at[1] + Math.sin(a / 16 * Math.PI * 2) * r);
      if (dry(x, y)) { cx = x; cy = y; break search; }
      if (r === 0) break;
    }
    // ground: spectator walk, wall line, sand floor with a ring painted in the middle
    // a clearing around it so trees don't crowd the walls
    for (let y = -R - 3; y <= R + 3; y++) for (let x = -R - 3; x <= R + 3; x++) if (Math.abs(x) > R || Math.abs(y) > R) set(cx + x, cy + y, null, 0);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const ring = Math.abs(x) === R || Math.abs(y) === R;
      const dist = Math.hypot(x, y);
      set(cx + x, cy + y, ring ? T.cobble : dist <= 1.2 ? T.cobble : dist >= 3.5 && dist <= 4.3 ? T.dirt : T.sand);
    }
    // walls: fences between stone pillars, a gate in the middle of each side
    const gate = (x, y) => (Math.abs(y) === H && Math.abs(x) <= 1) || (Math.abs(x) === H && Math.abs(y) <= 1);
    for (let i = -H; i <= H; i++) for (const [x, y] of [[i, -H], [i, H], [-H, i], [H, i]]) {
      if (gate(x, y)) continue;
      const corner = Math.abs(x) === H && Math.abs(y) === H;
      const post = corner || (Math.abs(x) === H ? y : x) % 2 === 0; // a colonnade: pillar, fence, pillar…
      place(cx + x, cy + y, post ? 'pillar' : 'fence', T.sand);
    }
    // banners and torches beside each gate (outside the wall, on the spectator walk)
    for (const [gx, gy, ox, oy] of [[0, -R, 2, 0], [0, R, 2, 0], [-R, 0, 0, 2], [R, 0, 0, 2]]) {
      place(cx + gx - ox, cy + gy - oy, 'banner', T.cobble);
      place(cx + gx + ox, cy + gy + oy, 'torch', T.cobble);
    }
    // the champions' board, just outside the south gate
    const board = [cx + 3, cy + R + 2];
    place(board[0], board[1], 'arenaboard', null);
    out.push({ key: d.key, name: d.name, color: d.color, x: cx, y: cy, board });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Riverhub: the hand-built starting village around the origin.
function buildVillage(gen) {
  const m = new Map();
  m.extras = { signs: [], waystones: [], riftstones: [] };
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

  const wetAt = (x, y) => { const t = natural(x, y); return t === T.water || t === T.deep; };
  const free = (x, y) => { const c = m.get(`${x},${y}`); return !c || (c.o === undefined || c.o === 0) && c.g !== T.cobble; };
  const W = 26; // town wall half-size
  // the river is the southern edge: find where it starts below the plaza
  let south = 3; while (south < 30 && !wetAt(0, south) && !wetAt(-6, south) && !wetAt(6, south)) south++;
  const inTown = (x, y) => Math.abs(x) <= W && y >= -W && y < south;
  // 1. clear the wild inside the walls: flat grass, no random trees (water stays water)
  for (let y = -W; y < south + 2; y++) for (let x = -W; x <= W; x++) if (!wetAt(x, y)) set(x, y, T.grass, 0);
  const cobble = (x, y) => { if (!wetAt(x, y)) set(x, y, T.cobble, 0); };
  // 2. streets: main cross, a ring road, the plaza
  // the main cross street always goes through: plank bridges wherever it meets water
  const road = (x, y) => set(x, y, wetAt(x, y) ? T.planks : T.cobble, 0);
  for (let x = -W; x <= W; x++) for (let y = -1; y <= 0; y++) road(x, y);
  for (let y = -W; y < south; y++) for (let x = -1; x <= 0; x++) road(x, y);
  for (let k = -13; k <= 13; k++) { cobble(k, -13); cobble(-13, k); cobble(13, k); if (k < south) {} }
  for (let y = -13; y < south; y++) { cobble(-13, y); cobble(13, y); }
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (Math.hypot(x, y) <= 4.6) cobble(x, y);
  // outer roads + south road and bridge
  for (let x = -40; x <= 40; x++) for (let y = -1; y <= 0; y++) if (Math.abs(x) > W) set(x, y, wetAt(x, y) ? T.planks : T.dirt, 0);
  for (let y = -40; y < -W; y++) for (let x = -1; x <= 0; x++) set(x, y, wetAt(x, y) ? T.planks : T.dirt, 0);
  for (let y = south; y <= 44; y++) {
    const bridge = wetAt(-1, y) || wetAt(0, y);
    for (let x = -1; x <= 0; x++) set(x, y, bridge ? T.planks : T.dirt, 0);
    if (bridge) { set(-2, y, T.planks, OBJ.picket.id); set(1, y, T.planks, OBJ.picket.id); }
  }
  // 3. town wall: fence lines with stone pillars at the gates and corners
  const wall = (x, y) => { if (!wetAt(x, y) && free(x, y)) place(x, y, 'fence', T.grass); };
  for (let x = -W; x <= W; x++) if (x < -3 || x > 2) wall(x, -W);
  for (let y = -W; y < south; y++) if (y < -3 || y > 2) { wall(-W, y); wall(W, y); }
  for (const [x, y] of [[-3, -W], [2, -W], [-W, -3], [-W, 2], [W, -3], [W, 2], [-W, -W], [W, -W]]) place(x, y, 'pillar', T.grass);
  // 4. houses along the streets (3 wide, door at the bottom middle)
  const houses = [];
  for (const x of [-24, -20, -16, -11, -7, 5, 9, 15, 19, 23]) houses.push([x, -3]);
  for (const x of [-24, -20, -16, -9, -5, 3, 7, 15, 19, 23]) houses.push([x, -15]);
  houses.forEach(([hx, hy], n) => {
    const key = n % 3 === 1 ? 'stonehouse' : 'cottage';
    place(hx, hy, key, T.grass);
    set(hx + 1, hy + 1, T.dirt, 0); // doorstep
  });
  // 5. lanterns and street trees
  for (let x = -24; x <= 24; x += 6) if (Math.abs(x) > 5) { if (free(x, -2)) place(x, -2, 'torch', T.grass); }
  for (let y = -24; y < south - 1; y += 6) if (Math.abs(y) > 5) { if (free(1, y)) place(1, y, 'torch', T.grass); }
  for (const [x, y] of [[-4, -3], [4, -3], [-4, 4], [4, 4]]) place(x, y, 'torch', T.cobble);
  for (let k = -11; k <= 11; k += 4) { if (free(k, -12) && Math.abs(k) > 2) place(k, -12, 'young_tree', T.grass); }
  // 6. plaza: waystone, fountain (birdbath), lion statues
  place(-1, 1, 'vael', T.cobble); // the statue of Vael, Lord of Riverworlds
  place(2, -2, 'waystone', T.cobble);
  m.extras.waystones.push({ x: 2, y: -2, name: 'Riverhub' });
  place(-4, 2, 'well', T.cobble); // the heal well: drink to be whole again
  place(5, 4, 'newsboard', T.cobble); // River News: what dreamers did today (east of the plaza, clear of Ysolde)
  // the Riftstone: just outside the east gate, where the grass has gone dark around it
  for (let y = -9; y <= -3; y++) for (let x = 43; x <= 50; x++) if (!wetAt(x, y)) set(x, y, T.mud, 0);
  place(46, -4, 'riftstone', T.mud);
  place(42, 3, 'riftboard', T.grass);
  m.extras.riftstones.push({ x: 46, y: -4, town: 'riverhub', name: 'Riverhub' });

  // 7. market (south-east): stalls of barrels, crates and hay
  for (let y = 2; y <= Math.min(7, south - 2); y++) for (let x = 7; x <= 12; x++) set(x, y, T.tiles, 0);
  for (const [x, y, k] of [[7, 3, 'barrels'], [10, 3, 'barrel'], [12, 3, 'chest'], [7, 6, 'hay'], [9, 6, 'barrels'], [12, 6, 'chest2'], [11, 5, 'bucket']]) if (y < south - 1) place(x, y, k, T.tiles);
  // 8. gardens (south-west): fenced vegetable rows
  const crops = ['lettuce', 'tomato', 'carrots', 'potatoes', 'corn', 'sprout'];
  for (let y = 2; y <= Math.min(7, south - 2); y++) for (let x = -12; x <= -6; x++) {
    const edge = x === -12 || x === -6 || y === 2 || y === Math.min(7, south - 2);
    if (edge) { if (!(x === -9 && y === 2)) place(x, y, 'picket', T.dirt); else set(x, y, T.dirt, 0); }
    else { set(x, y, T.dirt, 0); if ((x + y) % 2 === 0) place(x, y, crops[(x + 20 + y) % crops.length], T.dirt); }
  }
  // 9. pond with lilies (north-west, inside the ring) and a flower park (north-east)
  for (let y = -11; y <= -8; y++) for (let x = -11; x <= -6; x++) if (Math.hypot((x + 8.5) / 3, (y + 9.5) / 2) <= 1) set(x, y, T.water, 0);
  for (const [x, y, k] of [[-9, -10, 'lily'], [-8, -9, 'lily_pink'], [-7, -10, 'lily_white'], [-11, -8, 'cattails']]) place(x, y, k, T.water);
  for (let y = -11; y <= -8; y++) for (let x = 5; x <= 11; x++) set(x, y, T.meadow, 0);
  place(8, -8, 'great_oak', T.meadow);
  for (const [x, y, k] of [[5, -11, 'bush'], [11, -11, 'bush2'], [6, -8, 'stone'], [11, -8, 'mushrooms']]) place(x, y, k, T.meadow);
  // 10. shrine on the north road
  set(1, -18, T.cobble, 0); // the lantern here makes way for the gate
  place(-2, -18, 'torii', T.cobble);
  set(1, -24, T.cobble, 0); // the lantern here makes way for the shrine
  place(-1, -24, 'shrine', T.cobble); // the Shrine of Waking: fallen dreamers wake here
  for (let y = -25; y <= -18; y++) for (let x = -2; x <= 2; x++) if (free(x, y)) set(x, y, T.cobble, 0);
  for (const [x, y] of [[-3, -22], [2, -22]]) place(x, y, 'ivy_pillar', T.grass);
  place(-4, -18, 'menhir', T.grass);
  place(-6, -21, 'lion', T.grass); place(4, -21, 'lion', T.grass);
  // 11. meadow patches and a campfire by the west gate
  for (const [x, y] of [[-22, 3], [-21, 3], [-20, 4], [20, 4], [21, 3], [-3, -9], [2, -9]]) if (free(x, y)) set(x, y, T.meadow, 0);
  place(-20, 5, 'campfire', T.grass);
  const signs = [
    [-2, 3, 'Riverhub, under the watch of Vael, Lord of Riverworlds. Dreamers welcome. B builds, Enter chats, F swings your sword.'],
    [2, 4, 'South: the river. The bridge was the first thing anyone built here. Do not stare at the water after dark.'],
    [-6, 2, 'West gate. Unclaimed land beyond: build anything, but be kind.'],
    [6, 2, 'Market square: Marta trades on the plaza, Ysolde forges runes nearby.'],
  ];
  for (const [x, y, text] of signs) {
    place(x, y, 'sign', null);
    m.extras.signs.push({ x, y, text });
  }
  void inTown;
  return m;
}
