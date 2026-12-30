import { CHUNK, TILE, WORLD_LIMIT, TERRAIN, OBJ_BY_ID, OBJ, T, terrainWalkable, objectSolid } from '../shared/catalog.js';
import { WorldGen } from './worldgen.js';

export const SPAWN_PROTECT = 1; // chunks around the origin only admins may edit
export const MAX_CLAIMS = 4;
export const MAX_WAYSTONES = 3;
export const BUILD_RANGE = 12; // tiles from the player

const key = (cx, cy) => `${cx},${cy}`;
const floorDiv = (a, b) => Math.floor(a / b);

export class World {
  constructor(store, seed = 1337) {
    this.s = store.st;
    this.tx = store.tx;
    this.gen = new WorldGen(seed);
    this.chunks = new Map();
    this.claims = new Map(); // "cx,cy" -> { owner, ownerName }
    for (const c of this.s.allClaims.all()) this.claims.set(key(c.cx, c.cy), { owner: c.owner, ownerName: c.owner_name });
    this.seedVillage();
  }

  seedVillage() {
    // village signs/waystones live in the DB like player-made ones (inserted once)
    const ex = this.gen.villageExtras();
    for (const s of ex.signs) if (!this.s.signsInRect.all(s.x, s.x + 1, s.y, s.y + 1).length) this.s.upsertSign.run(s.x, s.y, s.text, null);
    for (const w of ex.waystones) if (!this.s.waystonesInRect.all(w.x, w.x + 1, w.y, w.y + 1).length) this.s.upsertWaystone.run(w.x, w.y, w.name, null);
  }

  chunk(cx, cy) {
    const k = key(cx, cy);
    let c = this.chunks.get(k);
    if (c) { c.used = Date.now(); return c; }
    const { g, o } = this.gen.generateChunk(cx, cy);
    for (const t of this.s.tilesInChunk.all(cx, cy)) {
      const i = (t.y - cy * CHUNK) * CHUNK + (t.x - cx * CHUNK);
      if (t.g != null) g[i] = t.g;
      if (t.o != null) o[i] = t.o;
    }
    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    const signs = this.s.signsInRect.all(x0, x0 + CHUNK, y0, y0 + CHUNK).map((r) => [r.x, r.y, r.text]);
    const ways = this.s.waystonesInRect.all(x0, x0 + CHUNK, y0, y0 + CHUNK).map((r) => [r.x, r.y, r.name]);
    c = { cx, cy, g, o, signs, ways, used: Date.now(), ver: 0 };
    this.chunks.set(k, c);
    return c;
  }

  // drop chunks nobody has looked at for a while
  evict(maxAgeMs = 10 * 60 * 1000, keep = new Set()) {
    const now = Date.now();
    for (const [k, c] of this.chunks) if (!keep.has(k) && now - c.used > maxAgeMs) this.chunks.delete(k);
  }

  tile(x, y) {
    const cx = floorDiv(x, CHUNK), cy = floorDiv(y, CHUNK);
    const c = this.chunk(cx, cy);
    const i = (y - cy * CHUNK) * CHUNK + (x - cx * CHUNK);
    return { c, i, g: c.g[i], o: c.o[i] };
  }

  solid = (tx, ty) => {
    if (Math.abs(tx) >= WORLD_LIMIT || Math.abs(ty) >= WORLD_LIMIT) return true;
    const { g, o } = this.tile(tx, ty);
    return !terrainWalkable(g) || objectSolid(o);
  };

  serializeChunk(c) {
    return { cx: c.cx, cy: c.cy, g: Array.from(c.g), o: Array.from(c.o), signs: c.signs, ways: c.ways, claim: this.claims.get(key(c.cx, c.cy))?.ownerName || null };
  }

  // ---- permissions -----------------------------------------------------
  canEdit(user, x, y) {
    if (Math.abs(x) >= WORLD_LIMIT - 1 || Math.abs(y) >= WORLD_LIMIT - 1) return 'The world ends here.';
    if (user.admin) return null;
    const cx = floorDiv(x, CHUNK), cy = floorDiv(y, CHUNK);
    if (Math.abs(cx + 0.5) <= SPAWN_PROTECT + 0.5 && Math.abs(cy + 0.5) <= SPAWN_PROTECT + 0.5) return 'Riverhub is protected.';
    const cl = this.claims.get(key(cx, cy));
    if (cl && cl.owner !== user.id) return `This land belongs to ${cl.ownerName}.`;
    return null;
  }

  // Apply one edit. Returns { ok, change } or { error }.
  edit(user, x, y, layer, value, extra = {}) {
    if (!Number.isInteger(x) || !Number.isInteger(y)) return { error: 'bad tile' };
    const deny = this.canEdit(user, x, y);
    if (deny) return { error: deny };
    const { c, i, g, o } = this.tile(x, y);
    let change = null;
    if (layer === 'g') {
      if (!Number.isInteger(value) || !TERRAIN[value]) return { error: 'bad terrain' };
      if (value === g) return { ok: true };
      // water can't hold solid buildings: clear objects that need land
      let newO = o;
      if (!terrainWalkable(value) && value !== T.planks && o && !OBJ_BY_ID[o]?.wet && !OBJ_BY_ID[o]?.onWater) newO = 0;
      if (terrainWalkable(value) && o && OBJ_BY_ID[o]?.onWater) newO = 0;
      this.tx(() => {
        this.s.upsertTile.run(x, y, c.cx, c.cy, value, newO);
        this.s.logEdit.run(Date.now(), user.id, x, y, 'g', g, value);
        if (newO !== o) this.removeObjectData(x, y, o, c);
      });
      c.g[i] = value;
      c.o[i] = newO;
      change = [x, y, value, newO];
    } else if (layer === 'o') {
      if (!Number.isInteger(value) || (value !== 0 && !OBJ_BY_ID[value])) return { error: 'bad object' };
      if (value === o && !OBJ_BY_ID[value]?.sign) return { ok: true };
      const def = OBJ_BY_ID[value];
      if (def) {
        const water = g === T.water || g === T.deep;
        if (def.onWater && g !== T.water) return { error: 'Lily pads need shallow water.' };
        if (!def.onWater && water) return { error: 'That needs solid ground (try planks).' };
        if (def.waystone) {
          if (user.guest) return { error: 'Create an account to place waystones.' };
          const name = cleanText(extra.name, 24);
          if (!name) return { error: 'Give your waystone a name.' };
          if (!user.admin && this.s.countWaystones.get(user.id).n >= MAX_WAYSTONES) return { error: `You can own ${MAX_WAYSTONES} waystones.` };
          extra.name = name;
        }
        if (def.sign) {
          const text = cleanText(extra.text, 160);
          if (!text) return { error: 'Signs need some text.' };
          extra.text = text;
        }
      }
      this.tx(() => {
        this.s.upsertTile.run(x, y, c.cx, c.cy, g, value);
        this.s.logEdit.run(Date.now(), user.id, x, y, 'o', o, value);
        if (o && o !== value) this.removeObjectData(x, y, o, c);
        if (def?.sign) {
          this.s.upsertSign.run(x, y, extra.text, user.id);
          c.signs = c.signs.filter((s) => s[0] !== x || s[1] !== y);
          c.signs.push([x, y, extra.text]);
        }
        if (def?.waystone) {
          this.s.upsertWaystone.run(x, y, extra.name, user.id);
          c.ways = c.ways.filter((s) => s[0] !== x || s[1] !== y);
          c.ways.push([x, y, extra.name]);
        }
      });
      c.o[i] = value;
      change = [x, y, g, value];
    } else return { error: 'bad layer' };
    c.ver++;
    return { ok: true, change, chunk: c };
  }

  removeObjectData(x, y, o, c) {
    const def = OBJ_BY_ID[o];
    if (def?.sign) { this.s.deleteSign.run(x, y); c.signs = c.signs.filter((s) => s[0] !== x || s[1] !== y); }
    if (def?.waystone) { this.s.deleteWaystone.run(x, y); c.ways = c.ways.filter((s) => s[0] !== x || s[1] !== y); }
  }

  // ---- claims ------------------------------------------------------------
  claim(user, cx, cy) {
    if (user.guest) return { error: 'Create an account to claim land.' };
    if (Math.abs(cx + 0.5) <= SPAWN_PROTECT + 1.5 && Math.abs(cy + 0.5) <= SPAWN_PROTECT + 1.5) return { error: 'Too close to Riverhub — this land stays public.' };
    const k = key(cx, cy);
    const cl = this.claims.get(k);
    if (cl) return { error: cl.owner === user.id ? 'You already own this land.' : `Already claimed by ${cl.ownerName}.` };
    if (!user.admin && this.s.claimsOf.all(user.id).length >= MAX_CLAIMS) return { error: `You can claim ${MAX_CLAIMS} plots. /unclaim one first.` };
    this.s.insertClaim.run(cx, cy, user.id, Date.now());
    this.claims.set(k, { owner: user.id, ownerName: user.name });
    return { ok: true };
  }

  unclaim(user, cx, cy) {
    const k = key(cx, cy);
    const cl = this.claims.get(k);
    if (!cl) return { error: 'Nobody owns this land.' };
    if (cl.owner !== user.id && !user.admin) return { error: 'Not your land.' };
    this.s.deleteClaim.run(cx, cy);
    this.claims.delete(k);
    return { ok: true };
  }

  claimsList() {
    return [...this.claims.entries()].map(([k, v]) => { const [cx, cy] = k.split(',').map(Number); return [cx, cy, v.ownerName]; });
  }

  waystones() {
    return this.s.allWaystones.all().map((w) => ({ x: w.x, y: w.y, name: w.name, owner: w.owner_name || 'Riverhub' }));
  }

  // ---- history -------------------------------------------------------------
  // Revert a user's edits since `since` (newest first), only where the tile still
  // shows what they placed. Returns the list of changed tiles.
  rollback(userId, since) {
    const changed = [];
    const edits = this.s.editsByUserSince.all(userId, since);
    for (const e of edits) {
      const { c, i, g, o } = this.tile(e.x, e.y);
      if (e.layer === 'g' && g === e.after) {
        const ng = e.before ?? T.grass;
        this.s.upsertTile.run(e.x, e.y, c.cx, c.cy, ng, o);
        c.g[i] = ng;
        c.ver++;
        changed.push({ c, change: [e.x, e.y, ng, o] });
      } else if (e.layer === 'o' && o === e.after) {
        const no = e.before ?? 0;
        if (o) this.removeObjectData(e.x, e.y, o, c);
        this.s.upsertTile.run(e.x, e.y, c.cx, c.cy, g, no);
        c.o[i] = no;
        c.ver++;
        changed.push({ c, change: [e.x, e.y, g, no] });
      }
    }
    return changed;
  }

  // nearest walkable spot to a tile (used for teleports/spawn)
  findOpen(tx, ty) {
    for (let r = 0; r < 8; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (!this.solid(tx + dx, ty + dy)) return { x: (tx + dx) * TILE + TILE / 2, y: (ty + dy) * TILE + TILE / 2 + 2 };
      }
    }
    return { x: tx * TILE + 8, y: ty * TILE + 10 };
  }
}

export function cleanText(raw, max) {
  if (typeof raw !== 'string') return '';
  return [...raw.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
}

export { OBJ };
