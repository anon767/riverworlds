import { CHUNK, TILE, T, terrainWalkable, WORLD_LIMIT, OBJ_BY_ID, isWaterTerrain } from '/shared/catalog.js';
import { computeMasks, affectedChunks, decodeAnchor } from '/shared/stamps.js';
import TERRAIN_LAYOUT from '/shared/terrain.gen.js';

const N = CHUNK * TILE; // chunk size in pixels (512)
const key = (cx, cy) => `${cx},${cy}`;

function h2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Autotile layers drawn bottom → top over the animated water. A tile "has" a
// layer when its terrain is in the set; LPC 3×6 blocks give the edges.
const LAND = new Set([T.sand, T.grass, T.meadow, T.dirt, T.mud, T.cobble, T.tiles]);
const LAYERS = [
  { block: 'sand', has: LAND },
  { block: 'grass', has: new Set([T.grass, T.meadow, T.cobble, T.tiles, T.dirt, T.mud]) },
  { block: 'dirt', has: new Set([T.dirt]) },
  { block: 'dirt2', has: new Set([T.mud]) },
];
const HARD_FILL = { [T.cobble]: 'cobble', [T.planks]: 'planks', [T.tiles]: 'tiles' };

let terrainSheet = null;
let deepBlock = null;
export function setTerrainSheet(img) {
  terrainSheet = img;
  // deep-water overlay: the grass block's silhouette filled with dark blue
  const g = TERRAIN_LAYOUT.grass;
  const c = document.createElement('canvas');
  c.width = 96; c.height = 192;
  const x = c.getContext('2d');
  x.drawImage(img, g.x, g.y, 96, 192, 0, 0, 96, 192);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = 'rgba(10,40,90,0.42)';
  x.fillRect(0, 0, 96, 192);
  deepBlock = c;
}

// source quarter (16×16) inside a 96×192 LPC block for quarter (qx, qy)
function quarterSrc(h, v, d, qx, qy) {
  if (h && v && d) return [32 + qx * 16, 96 + qy * 16];
  if (h && v) return [qx ? 48 : 64, qy ? 16 : 32]; // inner corner
  if (h) return [32 + qx * 16, qy ? 144 : 64]; // top / bottom edge
  if (v) return [qx ? 80 : 0, 96 + qy * 16]; // left / right edge
  return [qx ? 80 : 0, qy ? 144 : 64]; // outer corner
}

export class ClientWorld {
  constructor() {
    this.chunks = new Map();
    this.claims = new Map();
    this.renderQueue = new Set();
  }

  clear() { this.chunks.clear(); this.renderQueue.clear(); }

  setChunk(data) {
    const c = {
      cx: data.cx, cy: data.cy, g: Uint8Array.from(data.g), o: Uint16Array.from(data.o),
      signs: data.signs || [], ways: data.ways || [], canvas: null, masks: null, at: performance.now(),
    };
    this.chunks.set(key(c.cx, c.cy), c);
    this.markDirty(c.cx, c.cy, true);
    // anchors here may cover the chunks to the right / above
    for (const [dx, dy] of [[1, 0], [0, -1], [1, -1]]) this.invalidate(c.cx + dx, c.cy + dy);
    return c;
  }

  invalidate(cx, cy) { const c = this.chunks.get(key(cx, cy)); if (c) c.masks = null; }

  masks(c) {
    if (!c.masks) c.masks = computeMasks(c.cx, c.cy, (x, y) => this.chunks.get(key(x, y))?.o || null);
    return c.masks;
  }

  markDirty(cx, cy, neighbours = false) {
    const add = (x, y) => { const c = this.chunks.get(key(x, y)); if (c) this.renderQueue.add(c); };
    add(cx, cy);
    if (neighbours) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) add(cx + dx, cy + dy);
  }

  applyTiles(msg) {
    const c = this.chunks.get(key(msg.cx, msg.cy));
    if (!c) return;
    for (const [x, y, g, o] of msg.list) {
      const lx = x - c.cx * CHUNK, ly = y - c.cy * CHUNK;
      if (lx < 0 || ly < 0 || lx >= CHUNK || ly >= CHUNK) continue;
      const i = ly * CHUNK + lx;
      if (c.g[i] !== g) {
        c.g[i] = g;
        this.markDirty(c.cx, c.cy, lx < 1 || ly < 1 || lx > CHUNK - 2 || ly > CHUNK - 2);
      }
      if (c.o[i] !== o) {
        for (const d of [OBJ_BY_ID[c.o[i]], OBJ_BY_ID[o]]) if (d) for (const [ax, ay] of affectedChunks(x, y, d)) this.invalidate(ax, ay);
        this.invalidate(c.cx, c.cy);
        c.o[i] = o;
      }
    }
    if (msg.signs) c.signs = msg.signs;
    if (msg.ways) c.ways = msg.ways;
  }

  setTileLocal(x, y, layer, v) {
    const t = this.tile(x, y);
    if (!t) return;
    this.applyTiles({ cx: t.c.cx, cy: t.c.cy, list: [[x, y, layer === 'g' ? v : t.g, layer === 'o' ? v : t.o]] });
  }

  tile(x, y) {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
    const c = this.chunks.get(key(cx, cy));
    if (!c) return null;
    const i = (y - cy * CHUNK) * CHUNK + (x - cx * CHUNK);
    return { c, i, g: c.g[i], o: c.o[i] };
  }

  terrain(x, y) { const t = this.tile(x, y); return t ? t.g : null; }
  object(x, y) { const t = this.tile(x, y); return t ? t.o : 0; }

  // anchor + id of whatever object occupies the tile
  coverAt(x, y) {
    const t = this.tile(x, y);
    if (!t) return null;
    const v = this.masks(t.c).cover[t.i];
    if (!v) return null;
    const a = decodeAnchor(v, t.c.cx * CHUNK, t.c.cy * CHUNK);
    const id = this.object(a.ax, a.ay);
    return id ? { ...a, id } : null;
  }

  solid = (x, y) => {
    if (Math.abs(x) >= WORLD_LIMIT || Math.abs(y) >= WORLD_LIMIT) return true;
    const t = this.tile(x, y);
    if (!t) return true;
    return !terrainWalkable(t.g) || this.masks(t.c).block[t.i] === 1;
  };

  dropFar(cx, cy, r) {
    for (const [k, c] of this.chunks) {
      // never drop a chunk that just arrived: the server streams terrain for where we're going
      // (a waystone trip, a respawn) and won't send it again
      if ((Math.abs(c.cx - cx) > r || Math.abs(c.cy - cy) > r) && performance.now() - c.at > 5000) { this.chunks.delete(k); this.renderQueue.delete(c); }
    }
  }

  processQueue(budgetMs = 6, focus = null) {
    if (!this.renderQueue.size || !terrainSheet) return;
    const t0 = performance.now();
    let list = [...this.renderQueue];
    if (focus) list.sort((a, b) => Math.hypot(a.cx - focus.cx, a.cy - focus.cy) - Math.hypot(b.cx - focus.cx, b.cy - focus.cy));
    for (const c of list) {
      this.renderQueue.delete(c);
      this.rasterize(c);
      if (performance.now() - t0 > budgetMs) break;
    }
  }

  // ---- terrain: LPC quarter-tile autotiling into a 512×512 canvas ---------
  rasterize(c) {
    if (!c.canvas) {
      c.canvas = document.createElement('canvas');
      c.canvas.width = c.canvas.height = N;
      c.ctx = c.canvas.getContext('2d');
    }
    const ctx = c.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, N, N);
    const x0 = c.cx * CHUNK, y0 = c.cy * CHUNK;
    const local = (x, y) => {
      if (x >= x0 && y >= y0 && x < x0 + CHUNK && y < y0 + CHUNK) return c.g[(y - y0) * CHUNK + (x - x0)];
      const t = this.terrain(x, y);
      return t == null ? c.g[Math.min(CHUNK - 1, Math.max(0, y - y0)) * CHUNK + Math.min(CHUNK - 1, Math.max(0, x - x0))] : t;
    };
    const P = new Int16Array(18 * 18);
    for (let j = -1; j <= CHUNK; j++) for (let i = -1; i <= CHUNK; i++) P[(j + 1) * 18 + (i + 1)] = local(x0 + i, y0 + j);
    const g = (i, j) => P[(j + 1) * 18 + (i + 1)];

    const drawLayer = (img, bx, by, has) => {
      for (let j = 0; j < CHUNK; j++) {
        for (let i = 0; i < CHUNK; i++) {
          if (!has(g(i, j))) continue;
          const px = i * TILE, py = j * TILE;
          const n = has(g(i, j - 1)), s = has(g(i, j + 1)), w = has(g(i - 1, j)), e = has(g(i + 1, j));
          const nw = has(g(i - 1, j - 1)), ne = has(g(i + 1, j - 1)), sw = has(g(i - 1, j + 1)), se = has(g(i + 1, j + 1));
          if (n && s && w && e && nw && ne && sw && se) {
            const v = Math.floor(h2(x0 + i, y0 + j) * 3); // fill variants for texture variety
            ctx.drawImage(img, bx + v * 32, by + 160, 32, 32, px, py, 32, 32);
            continue;
          }
          const q = [[w, n, nw], [e, n, ne], [w, s, sw], [e, s, se]];
          for (let k = 0; k < 4; k++) {
            const qx = k & 1, qy = k >> 1;
            const [hh, vv, dd] = q[k];
            const [sx, sy] = quarterSrc(hh, vv, dd, qx, qy);
            ctx.drawImage(img, bx + sx, by + sy, 16, 16, px + qx * 16, py + qy * 16, 16, 16);
          }
        }
      }
    };

    if (deepBlock) drawLayer(deepBlock, 0, 0, (t) => t === T.deep);
    for (const L of LAYERS) {
      const b = TERRAIN_LAYOUT[L.block];
      drawLayer(terrainSheet, b.x, b.y, (t) => L.has.has(t));
    }
    for (let j = 0; j < CHUNK; j++) {
      for (let i = 0; i < CHUNK; i++) {
        const t = g(i, j);
        const fill = HARD_FILL[t];
        if (!fill) continue;
        const f = TERRAIN_LAYOUT[fill];
        const px = i * TILE, py = j * TILE;
        ctx.drawImage(terrainSheet, f.x, f.y, 32, 32, px, py, 32, 32);
        ctx.fillStyle = 'rgba(40,30,30,0.35)';
        if (g(i, j - 1) !== t) ctx.fillRect(px, py, 32, 2);
        if (g(i, j + 1) !== t) ctx.fillRect(px, py + 30, 32, 2);
        if (g(i - 1, j) !== t) ctx.fillRect(px, py, 2, 32);
        if (g(i + 1, j) !== t) ctx.fillRect(px + 30, py, 2, 32);
        if (t === T.planks && isWaterTerrain(g(i, j + 1))) { ctx.fillStyle = 'rgba(20,30,50,0.35)'; ctx.fillRect(px, py + 32, 32, 6); }
      }
    }
    const FLOWERS = ['#ffffff', '#ffe25c', '#ff8caa', '#aac8ff', '#ffb347'];
    for (let j = 0; j < CHUNK; j++) {
      for (let i = 0; i < CHUNK; i++) {
        if (g(i, j) !== T.meadow) continue;
        for (let k = 0; k < 2; k++) {
          const r = h2(x0 * 7 + i * 13 + k, y0 * 5 + j * 11 - k);
          if (r > 0.7) continue;
          const fx = i * TILE + 3 + Math.floor(r * 26), fy = j * TILE + 3 + Math.floor(h2(i + k * 3, j - k) * 26);
          ctx.fillStyle = '#3f7f36';
          ctx.fillRect(fx, fy + 2, 1, 3);
          ctx.fillStyle = FLOWERS[Math.floor(r * 100) % FLOWERS.length];
          ctx.fillRect(fx - 1, fy, 3, 1); ctx.fillRect(fx, fy - 1, 1, 3);
          ctx.fillStyle = '#ffd23f';
          ctx.fillRect(fx, fy, 1, 1);
        }
      }
    }
  }

  static mapColor(g) {
    return ['#4f9a3c', '#3c86c8', '#2a5f9a', '#e8cf8a', '#c99a62', '#6bb04e', '#9aa0aa', '#a8774a', '#c8c8c0', '#7a5a3c'][g] || '#000';
  }
}

export { key as chunkKey, N as CHUNK_PX };
