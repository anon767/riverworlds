import { CHUNK, TILE, WORLD_LIMIT, TERRAIN, OBJ_BY_ID, OBJ, T, terrainWalkable, occupiedOffsets, isWaterTerrain, CHEST_SLOTS } from '../shared/catalog.js';
import { inRiftZone } from '../shared/rifts.js';
import { scrub } from './filter.js';
import { arenaAt, ARENA_HALF } from '../shared/arenas.js';
import { computeMasks, decodeAnchor, affectedChunks } from '../shared/stamps.js';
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
    this.claims = new Map();
    for (const c of this.s.allClaims.all()) this.claims.set(key(c.cx, c.cy), { owner: c.owner, ownerName: c.owner_name });
    this.seedVillage();
  }

  seedVillage() {
    const ex = this.gen.villageExtras();
    // the village layout can change between versions: drop old village signs (no author) that
    // aren't part of it any more, so their text doesn't float over a new street
    const want = new Set(ex.signs.map((s) => `${s.x},${s.y}`));
    for (const r of this.s.villageSigns.all()) if (!want.has(`${r.x},${r.y}`) && Math.abs(r.x) < 60 && Math.abs(r.y) < 60) this.s.deleteSign.run(r.x, r.y);
    const village = new Set(this.s.villageSigns.all().map((r) => `${r.x},${r.y}`));
    for (const s of ex.signs) if (village.has(`${s.x},${s.y}`) || !this.s.signsInRect.all(s.x, s.x + 1, s.y, s.y + 1).length) this.s.upsertSign.run(s.x, s.y, s.text, null);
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
    c = { cx, cy, g, o, signs, ways, masks: null, used: Date.now() };
    this.chunks.set(k, c);
    return c;
  }

  masks(c) {
    if (!c.masks) c.masks = computeMasks(c.cx, c.cy, (x, y) => this.chunk(x, y).o);
    return c.masks;
  }

  invalidate(cx, cy) {
    const c = this.chunks.get(key(cx, cy));
    if (c) c.masks = null;
  }

  evict(maxAgeMs = 10 * 60 * 1000, keep = new Set()) {
    const now = Date.now();
    for (const [k, c] of this.chunks) if (!keep.has(k) && now - c.used > maxAgeMs) this.chunks.delete(k);
    // masks may reference evicted neighbours; they are recomputed on demand
    for (const c of this.chunks.values()) c.masks = null;
  }

  tile(x, y) {
    const cx = floorDiv(x, CHUNK), cy = floorDiv(y, CHUNK);
    const c = this.chunk(cx, cy);
    const i = (y - cy * CHUNK) * CHUNK + (x - cx * CHUNK);
    return { c, i, g: c.g[i], o: c.o[i] };
  }

  // anchor of the object covering a tile, or null
  coverAt(x, y) {
    const { c, i } = this.tile(x, y);
    const v = this.masks(c).cover[i];
    if (!v) return null;
    const a = decodeAnchor(v, c.cx * CHUNK, c.cy * CHUNK);
    const at = this.tile(a.ax, a.ay);
    return at.o ? { ...a, id: at.o } : null;
  }

  solid = (tx, ty) => {
    if (Math.abs(tx) >= WORLD_LIMIT || Math.abs(ty) >= WORLD_LIMIT) return true;
    const { c, i, g } = this.tile(tx, ty);
    return !terrainWalkable(g) || this.masks(c).block[i] === 1;
  };

  serializeChunk(c) {
    return { cx: c.cx, cy: c.cy, g: Array.from(c.g), o: Array.from(c.o), signs: c.signs, ways: c.ways, claim: this.claims.get(key(c.cx, c.cy))?.ownerName || null };
  }

  // ---- permissions -----------------------------------------------------
  canEdit(user, x, y) {
    if (Math.abs(x) >= WORLD_LIMIT - 1 || Math.abs(y) >= WORLD_LIMIT - 1) return 'The world ends here.';
    if (inRiftZone(x, y)) return 'The dream can’t be changed.';
    if (user.admin) return null;
    const cx = floorDiv(x, CHUNK), cy = floorDiv(y, CHUNK);
    if (Math.abs(cx + 0.5) <= SPAWN_PROTECT + 0.5 && Math.abs(cy + 0.5) <= SPAWN_PROTECT + 0.5) return 'Riverhub is protected.';
    if (arenaAt(this.gen.arenas, x, y) || arenaAt(this.gen.arenas, x, y + 1) || arenaAt(this.gen.arenas, x + 1, y)) return 'The arenas belong to everyone: no building here.';
    if (this.gen.townAt(x, y) || this.gen.townAt(x, y + 3) || this.gen.townAt(x + 2, y)) return 'The town is protected.';
    const cl = this.claims.get(key(cx, cy));
    if (cl && cl.owner !== user.id) return `This land belongs to ${cl.ownerName}.`;
    // building happens on your own plot only (claim one from level 11)
    if (!cl) return 'Build on your own plot: claim this land first (B → Claim plot).';
    return null;
  }

  // ---- edits ---------------------------------------------------------------
  // Returns { ok, changes: [[x,y,g,o]...], chunks: Set<chunk> } or { error }
  edit(user, x, y, layer, value, extra = {}) {
    if (!Number.isInteger(x) || !Number.isInteger(y)) return { error: 'bad tile' };
    const deny = this.canEdit(user, x, y);
    if (deny) return { error: deny };
    if (layer === 'g') return this.editGround(user, x, y, value);
    if (layer === 'o') return value === 0 ? this.removeAt(user, x, y) : this.placeAt(user, x, y, value, extra);
    return { error: 'bad layer' };
  }

  editGround(user, x, y, value) {
    if (!Number.isInteger(value) || !TERRAIN[value]) return { error: 'bad terrain' };
    const t = this.tile(x, y);
    if (t.g === value) return { ok: true, changes: [] };
    const toWater = isWaterTerrain(value);
    const cov = this.coverAt(x, y);
    if (cov) {
      const def = OBJ_BY_ID[cov.id];
      const okOnNew = def.wet || (def.onWater ? value === T.water : !toWater);
      if (!okOnNew) return { error: `Remove the ${def.name.toLowerCase()} first.` };
    }
    this.tx(() => {
      this.s.upsertTile.run(x, y, t.c.cx, t.c.cy, value, t.o);
      this.s.logEdit.run(Date.now(), user.id, x, y, 'g', t.g, value);
    });
    t.c.g[t.i] = value;
    return { ok: true, changes: [[x, y, value, t.o]], chunks: [t.c] };
  }

  removeAt(user, x, y) {
    // clicking any tile of a stamp removes the whole object
    let ax = x, ay = y;
    let at = this.tile(x, y);
    if (!at.o) {
      const cov = this.coverAt(x, y);
      if (!cov) return { ok: true, changes: [] };
      ax = cov.ax; ay = cov.ay;
      at = this.tile(ax, ay);
      const deny = this.canEdit(user, ax, ay);
      if (deny) return { error: deny };
    }
    const def = OBJ_BY_ID[at.o];
    if (this.chestBusy(ax, ay, at.o)) return { error: 'Empty the chest first.' };
    this.tx(() => {
      this.s.upsertTile.run(ax, ay, at.c.cx, at.c.cy, at.g, 0);
      this.s.logEdit.run(Date.now(), user.id, ax, ay, 'o', at.o, 0);
      this.removeObjectData(ax, ay, at.o, at.c);
    });
    at.c.o[at.i] = 0;
    if (def) for (const [cx, cy] of affectedChunks(ax, ay, def)) this.invalidate(cx, cy);
    this.invalidate(at.c.cx, at.c.cy);
    return { ok: true, changes: [[ax, ay, at.g, 0]], chunks: [at.c] };
  }

  placeAt(user, x, y, value, extra) {
    const def = OBJ_BY_ID[value];
    if (!Number.isInteger(value) || !def) return { error: 'bad object' };
    const at = this.tile(x, y);
    if (at.o === value && !def.sign) return { ok: true, changes: [] };
    // every tile the stamp occupies must be editable, free and on suitable ground
    for (const [dx, du] of occupiedOffsets(def)) {
      const tx = x + dx, ty = y - du;
      if (dx || du) { const deny = this.canEdit(user, tx, ty); if (deny) return { error: deny }; }
      const t = this.tile(tx, ty);
      const water = isWaterTerrain(t.g);
      if (def.onWater && t.g !== T.water) return { error: `${def.name} needs shallow water.` };
      if (!def.onWater && !def.wet && water) return { error: 'That needs solid ground (try planks).' };
      const cov = this.coverAt(tx, ty);
      if (cov && !(cov.ax === x && cov.ay === y)) return { error: `Something is in the way (${OBJ_BY_ID[cov.id].name.toLowerCase()}).` };
      if (t.o && !(tx === x && ty === y)) return { error: 'Something is in the way.' };
    }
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
    const old = at.o;
    if (old && old !== value && this.chestBusy(x, y, old)) return { error: 'Empty the chest first.' };
    this.tx(() => {
      this.s.upsertTile.run(x, y, at.c.cx, at.c.cy, at.g, value);
      this.s.logEdit.run(Date.now(), user.id, x, y, 'o', old, value);
      if (old && old !== value) this.removeObjectData(x, y, old, at.c);
      if (def.sign) {
        this.s.upsertSign.run(x, y, extra.text, user.id);
        at.c.signs = at.c.signs.filter((s) => s[0] !== x || s[1] !== y);
        at.c.signs.push([x, y, extra.text]);
      }
      if (CHEST_SLOTS[def.key]) this.s.insertChest.run(x, y, user.id);
      if (def.waystone) {
        this.s.upsertWaystone.run(x, y, extra.name, user.id);
        at.c.ways = at.c.ways.filter((s) => s[0] !== x || s[1] !== y);
        at.c.ways.push([x, y, extra.name]);
      }
    });
    at.c.o[at.i] = value;
    for (const d of [def, OBJ_BY_ID[old]]) if (d) for (const [cx, cy] of affectedChunks(x, y, d)) this.invalidate(cx, cy);
    return { ok: true, changes: [[x, y, at.g, value]], chunks: [at.c] };
  }

  removeObjectData(x, y, o, c) {
    const def = OBJ_BY_ID[o];
    if (def?.sign) { this.s.deleteSign.run(x, y); c.signs = c.signs.filter((s) => s[0] !== x || s[1] !== y); }
    if (def?.waystone) { this.s.deleteWaystone.run(x, y); c.ways = c.ways.filter((s) => s[0] !== x || s[1] !== y); }
    if (CHEST_SLOTS[def?.key]) this.s.deleteChest.run(x, y);
  }

  // ---- chests ------------------------------------------------------------
  // the storage behind a built chest at (x, y), or null for decoration (village chests);
  // chests built before storage existed belong to whoever placed them (from the edit log)
  chest(x, y) {
    const id = this.tile(x, y).o;
    const def = OBJ_BY_ID[id];
    if (!def || !CHEST_SLOTS[def.key]) return null;
    let row = this.s.chestAt.get(x, y);
    if (!row) {
      const placer = this.s.placerOf.get(x, y, id);
      if (!placer) return null;
      this.s.insertChest.run(x, y, placer.user_id);
      row = this.s.chestAt.get(x, y);
    }
    let items = [];
    try { items = JSON.parse(row.items); } catch {}
    return { x, y, owner: row.owner, items, coins: row.coins, slots: CHEST_SLOTS[def.key], name: def.name };
  }
  saveChest(ch) { this.s.saveChest.run(JSON.stringify(ch.items), ch.coins, ch.x, ch.y); }
  chestBusy(x, y, id) {
    if (!CHEST_SLOTS[OBJ_BY_ID[id]?.key]) return false;
    const row = this.s.chestAt.get(x, y);
    return !!row && (row.coins > 0 || row.items !== '[]');
  }

  // ---- claims ------------------------------------------------------------
  claim(user, cx, cy, limit = MAX_CLAIMS) {
    if (user.guest) return { error: 'Create an account to claim land.' };
    if (Math.abs(cx + 0.5) <= SPAWN_PROTECT + 1.5 && Math.abs(cy + 0.5) <= SPAWN_PROTECT + 1.5) return { error: 'Too close to Riverhub — this land stays public.' };
    if (this.gen.towns.some((t) => Math.abs(t.x - (cx * CHUNK + CHUNK / 2)) <= CHUNK / 2 + t.half + 4 && Math.abs(t.y - (cy * CHUNK + CHUNK / 2)) <= CHUNK / 2 + t.half + 4)) return { error: 'Too close to a town: this land stays public.' };
    if (this.gen.arenas.some((a) => Math.abs(a.x - (cx * CHUNK + CHUNK / 2)) <= CHUNK / 2 + ARENA_HALF + 1 && Math.abs(a.y - (cy * CHUNK + CHUNK / 2)) <= CHUNK / 2 + ARENA_HALF + 1)) return { error: 'An arena stands here: this land stays public.' };
    const k = key(cx, cy);
    const cl = this.claims.get(k);
    if (cl) return { error: cl.owner === user.id ? 'You already own this land.' : `Already claimed by ${cl.ownerName}.` };
    if (!user.admin && this.s.claimsOf.all(user.id).length >= limit) return { error: limit < MAX_CLAIMS ? `You can claim ${limit} plot${limit > 1 ? 's' : ''} at your level — more unlock as you level up.` : `You can claim ${MAX_CLAIMS} plots. /unclaim one first.` };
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
  // Revert a user's edits since `since` (newest first) where the tile still
  // shows what they placed.
  rollback(userId, since) {
    const changed = [];
    for (const e of this.s.editsByUserSince.all(userId, since)) {
      const { c, i, g, o } = this.tile(e.x, e.y);
      if (e.layer === 'g' && g === e.after) {
        const ng = e.before ?? T.grass;
        this.s.upsertTile.run(e.x, e.y, c.cx, c.cy, ng, o);
        c.g[i] = ng;
        changed.push({ c, change: [e.x, e.y, ng, o] });
      } else if (e.layer === 'o' && o === e.after) {
        const no = e.before ?? 0;
        if (o) this.removeObjectData(e.x, e.y, o, c);
        this.s.upsertTile.run(e.x, e.y, c.cx, c.cy, g, no);
        c.o[i] = no;
        for (const d of [OBJ_BY_ID[o], OBJ_BY_ID[no]]) if (d) for (const [cx, cy] of affectedChunks(e.x, e.y, d)) this.invalidate(cx, cy);
        changed.push({ c, change: [e.x, e.y, g, no] });
      }
    }
    return changed;
  }

  findOpen(tx, ty) {
    for (let r = 0; r < 10; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (!this.solid(tx + dx, ty + dy)) return { x: (tx + dx) * TILE + TILE / 2, y: (ty + dy) * TILE + TILE / 2 + 4 };
      }
    }
    return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 };
  }
}

export function cleanText(raw, max) {
  if (typeof raw !== 'string') return '';
  return scrub([...raw.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join(''));
}

export { OBJ };
