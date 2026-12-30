import { CHUNK, TILE, TERRAIN, T, terrainWalkable, objectSolid, WORLD_LIMIT } from '/shared/catalog.js';

const N = CHUNK * TILE; // chunk size in pixels (256)
const key = (cx, cy) => `${cx},${cy}`;

// ---- tiny deterministic hash for textures --------------------------------
function h2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const LEVEL = TERRAIN.map((t) => (t.hard ? 4 : t.level));
const HARD = TERRAIN.map((t) => !!t.hard);

// palette (Kenney Tiny Town compatible)
const C = {
  grass: [132, 198, 105], grassDark: [111, 178, 88], grassLight: [156, 214, 120], tuft: [92, 160, 78],
  meadow: [132, 198, 105],
  dirt: [234, 165, 108], dirtDark: [212, 142, 88], dirtLight: [244, 189, 136],
  sand: [240, 214, 150], sandDark: [222, 190, 124], sandLight: [250, 230, 184],
  bank: [150, 110, 82], bankDark: [118, 84, 66],
  outline: [62, 39, 49],
};
const FLOWERS = [[255, 255, 255], [255, 226, 92], [255, 140, 170], [170, 200, 255], [255, 170, 80]];

// Pre-baked 16×16 textures for hard terrain
function bakeHard() {
  const make = (fn) => {
    const px = new Uint8ClampedArray(16 * 16 * 4);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * 16 + x) * 4;
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
    }
    return px;
  };
  // cobblestone: offset rows of rounded stones
  const cobble = (variant) => make((x, y) => {
    const row = y < 8 ? 0 : 1;
    const off = (row + variant) % 2 ? 4 : 0;
    const lx = (x + off) % 8, ly = y % 8;
    const edge = lx === 0 || ly === 0;
    const corner = (lx === 1 || lx === 7) && (ly === 1 || ly === 7);
    if (edge || corner) return [128, 134, 150];
    if (ly === 1 || lx === 1) return [214, 222, 234];
    if (ly === 7 || lx === 7) return [160, 168, 184];
    return h2(x + variant * 31, y) < 0.08 ? [176, 186, 200] : [192, 203, 220];
  });
  const planks = make((x, y) => {
    const board = Math.floor(x / 4);
    const lx = x % 4;
    if (lx === 0) return [120, 74, 52];
    const seam = (y + board * 5) % 16 === 0;
    if (seam) return [132, 84, 58];
    if ((y + board * 5) % 16 === 2 && lx === 2) return [96, 60, 44]; // nail
    if (lx === 1) return [214, 152, 98];
    return h2(x, y) < 0.1 ? [184, 122, 76] : [198, 136, 86];
  });
  const slabs = make((x, y) => {
    const lx = x % 8, ly = y % 8;
    if (lx === 0 || ly === 0) return [140, 140, 156];
    if (lx === 1 || ly === 1) return [226, 226, 234];
    return h2(x * 3, y * 7) < 0.07 ? [196, 196, 208] : [208, 208, 220];
  });
  return { [T.cobble]: [cobble(0), cobble(1)], [T.planks]: [planks, planks], [T.tiles]: [slabs, slabs] };
}
const HARD_TEX = bakeHard();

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
      signs: data.signs || [], ways: data.ways || [], canvas: null,
    };
    this.chunks.set(key(c.cx, c.cy), c);
    this.markDirty(c.cx, c.cy, true);
    return c;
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
      const terrainChanged = c.g[i] !== g;
      c.g[i] = g;
      c.o[i] = o;
      if (terrainChanged) {
        const edge = lx < 2 || ly < 2 || lx > CHUNK - 3 || ly > CHUNK - 3;
        this.markDirty(c.cx, c.cy, edge);
      }
    }
    if (msg.signs) c.signs = msg.signs;
    if (msg.ways) c.ways = msg.ways;
  }

  // local optimistic edit (server confirms or corrects)
  setTileLocal(x, y, layer, v) {
    const t = this.tile(x, y);
    if (!t) return;
    const msg = { cx: t.c.cx, cy: t.c.cy, list: [[x, y, layer === 'g' ? v : t.g, layer === 'o' ? v : t.o]] };
    this.applyTiles(msg);
  }

  tile(x, y) {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
    const c = this.chunks.get(key(cx, cy));
    if (!c) return null;
    const i = (y - cy * CHUNK) * CHUNK + (x - cx * CHUNK);
    return { c, g: c.g[i], o: c.o[i] };
  }

  terrain(x, y) {
    const t = this.tile(x, y);
    return t ? t.g : null;
  }

  object(x, y) {
    const t = this.tile(x, y);
    return t ? t.o : 0;
  }

  solid = (x, y) => {
    if (Math.abs(x) >= WORLD_LIMIT || Math.abs(y) >= WORLD_LIMIT) return true;
    const t = this.tile(x, y);
    if (!t) return true; // unknown = blocked until streamed in
    return !terrainWalkable(t.g) || objectSolid(t.o);
  };

  dropFar(cx, cy, r) {
    for (const [k, c] of this.chunks) {
      if (Math.abs(c.cx - cx) > r || Math.abs(c.cy - cy) > r) {
        this.chunks.delete(k);
        this.renderQueue.delete(c);
      }
    }
  }

  // Render up to `budget` ms of queued chunk rasters this frame.
  processQueue(budgetMs = 6, focus = null) {
    if (!this.renderQueue.size) return;
    const t0 = performance.now();
    let list = [...this.renderQueue];
    if (focus) list.sort((a, b) => Math.hypot(a.cx - focus.cx, a.cy - focus.cy) - Math.hypot(b.cx - focus.cx, b.cy - focus.cy));
    for (const c of list) {
      this.renderQueue.delete(c);
      this.rasterize(c);
      if (performance.now() - t0 > budgetMs) break;
    }
  }

  // ---- terrain rasterizer -----------------------------------------------------
  // Soft terrains blend with rounded, slightly noisy borders; water pixels stay
  // transparent so the animated water layer shows through.
  rasterize(c) {
    const P = 2; // padding pixels for edge detection
    const W = N + P * 2;
    // padded terrain grid (18×18 tiles) with neighbour data where available
    const G = new Int16Array(20 * 20);
    for (let j = -2; j < CHUNK + 2; j++) for (let i = -2; i < CHUNK + 2; i++) {
      let v;
      if (i >= 0 && j >= 0 && i < CHUNK && j < CHUNK) v = c.g[j * CHUNK + i];
      else {
        const t = this.terrain(c.cx * CHUNK + i, c.cy * CHUNK + j);
        v = t == null ? c.g[Math.min(CHUNK - 1, Math.max(0, j)) * CHUNK + Math.min(CHUNK - 1, Math.max(0, i))] : t;
      }
      G[(j + 2) * 20 + (i + 2)] = v;
    }
    const gAt = (ti, tj) => G[(tj + 2) * 20 + (ti + 2)];
    const ox = c.cx * N, oy = c.cy * N;

    // pass 1: classify each pixel (terrain id) in the padded region
    const cls = new Uint8Array(W * W);
    for (let py = -P; py < N + P; py++) {
      const v = (py + 0.5) / TILE - 0.5;
      const j0 = Math.floor(v), fy = v - j0;
      for (let px = -P; px < N + P; px++) {
        const own = gAt(Math.floor(px / TILE), Math.floor(py / TILE));
        let out;
        if (HARD[own]) out = own;
        else {
          const u = (px + 0.5) / TILE - 0.5;
          const i0 = Math.floor(u), fx = u - i0;
          const a = gAt(i0, j0), b = gAt(i0 + 1, j0), cc = gAt(i0, j0 + 1), d = gAt(i0 + 1, j0 + 1);
          const wa = (1 - fx) * (1 - fy), wb = fx * (1 - fy), wc = (1 - fx) * fy, wd = fx * fy;
          // chunky 2×2 noise keeps edges pixel-art friendly
          const n = h2((ox + px) >> 1, (oy + py) >> 1) * 0.24 - 0.12;
          out = T.deep;
          for (let L = 4; L >= 1; L--) {
            const w = (LEVEL[a] >= L ? wa : 0) + (LEVEL[b] >= L ? wb : 0) + (LEVEL[cc] >= L ? wc : 0) + (LEVEL[d] >= L ? wd : 0);
            if (w + n > 0.5) {
              if (L === 4) out = (own === T.meadow || own === T.grass) ? own : (LEVEL[own] === 4 && !HARD[own] ? own : T.grass);
              else if (L === 3) out = T.dirt;
              else if (L === 2) out = T.sand;
              else out = T.water;
              break;
            }
          }
        }
        cls[(py + P) * W + (px + P)] = out;
      }
    }
    const K = (px, py) => cls[(py + P) * W + (px + P)];
    const isWater = (t) => t === T.water || t === T.deep;

    // pass 2: colour
    if (!c.canvas) {
      c.canvas = document.createElement('canvas');
      c.canvas.width = c.canvas.height = N;
      c.ctx = c.canvas.getContext('2d');
    }
    const img = c.ctx.createImageData(N, N);
    const d = img.data;
    for (let py = 0; py < N; py++) {
      for (let px = 0; px < N; px++) {
        const t = K(px, py);
        const wx = ox + px, wy = oy + py;
        const r = h2(wx, wy);
        let col, a = 255;
        if (isWater(t)) {
          // foam where water touches land, deep water darkened
          let landDist = 9;
          for (let k = 1; k <= 2 && landDist === 9; k++) {
            if (!isWater(K(px + k, py)) || !isWater(K(px - k, py)) || !isWater(K(px, py + k)) || !isWater(K(px, py - k))) landDist = k;
          }
          if (landDist === 1) { col = [235, 248, 255]; a = 150; } else if (landDist === 2) { col = [220, 240, 255]; a = 50; } else if (t === T.deep) {
            col = [16, 54, 110]; a = 92;
          } else { col = [0, 0, 0]; a = 0; }
        } else if (HARD[t]) {
          const tex = HARD_TEX[t][h2(Math.floor(wx / 16), Math.floor(wy / 16)) < 0.5 ? 0 : 1];
          const i = ((wy & 15) * 16 + (wx & 15)) * 4;
          col = [tex[i], tex[i + 1], tex[i + 2]];
          // dark rim where hard terrain meets something else
          const below = K(px, py + 1), above = K(px, py - 1), left = K(px - 1, py), right = K(px + 1, py);
          if (below !== t || above !== t || left !== t || right !== t) col = mix(col, C.outline, 0.45);
          if (isWater(below) || isWater(K(px, py + 2))) col = mix(col, [70, 44, 40], 0.4);
        } else {
          if (t === T.grass || t === T.meadow) {
            col = t === T.meadow ? C.meadow : C.grass;
            if (r < 0.07) col = C.grassDark; else if (r > 0.965) col = C.grassLight;
            // little tufts per tile
            const tx = Math.floor(wx / 16), ty = Math.floor(wy / 16);
            const hr = h2(tx * 7 + 3, ty * 13 + 1);
            const lx = wx & 15, ly = wy & 15;
            const tfx = 3 + Math.floor(hr * 9), tfy = 4 + Math.floor(h2(tx, ty * 3) * 8);
            if (hr < 0.6 && ly === tfy && (lx === tfx || lx === tfx + 2)) col = C.tuft;
            if (hr < 0.6 && ly === tfy - 1 && lx === tfx + 1) col = C.tuft;
            if (t === T.meadow) {
              const fr = h2(wx >> 1, (wy >> 1) + 999);
              if (fr < 0.014) col = FLOWERS[Math.floor(fr * 1000) % FLOWERS.length];
            }
          } else if (t === T.dirt) {
            col = r < 0.07 ? C.dirtDark : r > 0.96 ? C.dirtLight : C.dirt;
          } else {
            col = r < 0.07 ? C.sandDark : r > 0.95 ? C.sandLight : C.sand;
          }
          // soft terrain over a lower one: 1px darker rim for definition
          const lv = LEVEL[t];
          const lowerNear = LEVEL[K(px + 1, py)] < lv || LEVEL[K(px - 1, py)] < lv || LEVEL[K(px, py + 1)] < lv || LEVEL[K(px, py - 1)] < lv;
          if (lowerNear && !isWater(K(px, py + 1))) col = mix(col, [70, 90, 50], t === T.grass || t === T.meadow ? 0.28 : 0.18);
          // earth bank on the south side of land that drops into water (3/4 view depth)
          if (isWater(K(px, py + 1))) col = C.bankDark;
          else if (isWater(K(px, py + 2))) col = C.bank;
          else if (isWater(K(px, py + 3)) && (t === T.grass || t === T.meadow)) col = mix(col, C.bank, 0.5);
        }
        const i = (py * N + px) * 4;
        d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = a;
      }
    }
    c.ctx.putImageData(img, 0, 0);
  }

  // Minimap colour per tile
  static mapColor(g) {
    return ['#84c669', '#4ca0e2', '#2f6db8', '#f0d696', '#eaa56c', '#8ecc68', '#c0cbdc', '#c68856', '#d0d0dc'][g] || '#000';
  }
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export { key as chunkKey, N as CHUNK_PX };
