// Derived per-chunk masks for multi-tile objects. Objects are stored only at
// their anchor tile (bottom-left of the stamp); stamps extend right and up, so
// a chunk can be covered by anchors in itself, the chunk to its left, the chunk
// below it, and the one below-left. Shared by server and client so collision
// (and therefore movement prediction) is identical.
import { CHUNK, OBJ_BY_ID, occupiedOffsets } from './catalog.js';

const SOURCES = [[0, 0], [-1, 0], [0, 1], [-1, 1]];

// cover[i] encodes the anchor covering tile i (0 = none)
export function encodeAnchor(ax, ay, x0, y0) { return 1 + (ax - x0 + 16) + (ay - y0) * 32; }
export function decodeAnchor(v, x0, y0) {
  const n = v - 1;
  return { ax: x0 + (n % 32) - 16, ay: y0 + Math.floor(n / 32) };
}

/**
 * @param getObjects (cx, cy) => Uint16Array | null   object layer of a chunk
 * @returns {{ block: Uint8Array, cover: Uint16Array }}
 */
export function computeMasks(cx, cy, getObjects) {
  const block = new Uint8Array(CHUNK * CHUNK);
  const cover = new Uint16Array(CHUNK * CHUNK);
  const x0 = cx * CHUNK, y0 = cy * CHUNK;
  for (const [ox, oy] of SOURCES) {
    const o = getObjects(cx + ox, cy + oy);
    if (!o) continue;
    const sx0 = (cx + ox) * CHUNK, sy0 = (cy + oy) * CHUNK;
    for (let i = 0; i < o.length; i++) {
      if (!o[i]) continue;
      const def = OBJ_BY_ID[o[i]];
      if (!def) continue;
      const ax = sx0 + (i % CHUNK), ay = sy0 + Math.floor(i / CHUNK);
      for (const [dx, du] of occupiedOffsets(def)) {
        const tx = ax + dx - x0, ty = ay - du - y0;
        if (tx < 0 || ty < 0 || tx >= CHUNK || ty >= CHUNK) continue;
        const j = ty * CHUNK + tx;
        if (def.solid) block[j] = 1;
        cover[j] = encodeAnchor(ax, ay, x0, y0);
      }
    }
  }
  return { block, cover };
}

// Chunks whose masks change when an object at (ax, ay) is added/removed.
export function affectedChunks(ax, ay, def) {
  const set = new Set();
  for (const [dx, du] of occupiedOffsets(def)) {
    set.add(`${Math.floor((ax + dx) / CHUNK)},${Math.floor((ay - du) / CHUNK)}`);
  }
  return [...set].map((k) => k.split(',').map(Number));
}
