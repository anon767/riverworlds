import { OBJ_BY_ID, TERRAIN, T, TILE, WARDROBE_ITEMS, PALETTES, CREEPS, CLASSIC_AVATARS } from '/shared/catalog.js';
import TERRAIN_LAYOUT from '/shared/terrain.gen.js';

export const sheets = { terrain: null, objects: null, creeps: {}, classic: [] };

export function loadImage(src) {
  // bust image caches per build (proxies may hold assets for hours)
  if (window.__RW_V && src.startsWith('/assets/')) src += `${src.includes('?') ? '&' : '?'}v=${window.__RW_V}`;
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

export async function loadSheets(classic = false) {
  [sheets.terrain, sheets.objects] = await Promise.all([loadImage('/assets/lpc/terrain.png'), loadImage('/assets/lpc/objects.png')]);
  await Promise.all(Object.entries(CREEPS).filter(([, d]) => d.sheet).map(async ([k, d]) => { sheets.creeps[k] = await loadImage(`/assets/lpc/creeps/${d.sheet}.png`); }));
  if (classic) sheets.classic = await Promise.all(CLASSIC_AVATARS.map((a) => loadImage(`/legacy/${a.file}`).catch(() => null)));
}

// ---- objects ---------------------------------------------------------------
function fenceRect(def, world, tx, ty) {
  const same = (x, y) => world.object(x, y) === def.id;
  const l = same(tx - 1, ty), r = same(tx + 1, ty), u = same(tx, ty - 1), d = same(tx, ty + 1);
  if (l && r) return def.fence.M;
  if (r) return def.fence.L;
  if (l) return def.fence.R;
  if (u || d) return def.fence.V;
  return def.fence.M;
}

// Draw a stamp anchored at tile (ax, ay) — the stamp grows up and right.
export function drawObject(ctx, def, ax, ay, time, world) {
  const [sx, sy, sw, sh] = def.fence ? fenceRect(def, world, ax, ay) : def.rect;
  const x = ax * TILE, y = (ay + 1) * TILE - sh;
  ctx.drawImage(sheets.objects, sx, sy, sw, sh, x, y, sw, sh);
  if (def.fire) drawFlame(ctx, x, y, time, ax * 7 + ay);
}

function drawFlame(ctx, x, y, t, seed) {
  const f = ((Math.floor(t * 10 + seed) % 4) + 4) % 4;
  const shapes = [
    [[14, 6, 4, 14], [11, 11, 10, 9], [9, 15, 14, 6]],
    [[15, 4, 4, 16], [11, 11, 9, 9], [10, 16, 12, 5]],
    [[13, 8, 4, 12], [11, 11, 10, 9], [8, 15, 15, 6]],
    [[12, 6, 4, 14], [11, 11, 9, 9], [9, 15, 13, 6]],
  ][f];
  ['#ff6b2c', '#ffa33c', '#ffe27a'].forEach((c, i) => { ctx.fillStyle = c; const [a, b, w, h] = shapes[i]; ctx.fillRect(x + a, y + b, w, h); });
  ctx.fillStyle = '#fff6d0';
  ctx.fillRect(x + 14, y + 17, 4, 3);
}

// ---- icons for the build palette -------------------------------------------
const iconCache = new Map();
export function objectIcon(def) {
  if (iconCache.has(def.id)) return iconCache.get(def.id);
  const [sx, sy, sw, sh] = def.fence ? def.fence.M : def.rect;
  const c = document.createElement('canvas');
  const s = Math.min(1, 48 / Math.max(sw, sh));
  c.width = 48; c.height = 48;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = s < 1;
  g.drawImage(sheets.objects, sx, sy, sw, sh, (48 - sw * s) / 2, 48 - sh * s, sw * s, sh * s);
  if (def.fire) { g.save(); g.translate((48 - 32) / 2, 16); drawFlame(g, 0, 0, 0, 0); g.restore(); }
  iconCache.set(def.id, c);
  return c;
}

// full-size ghost for the build cursor
export function objectGhost(def) {
  const k = `ghost${def.id}`;
  if (iconCache.has(k)) return iconCache.get(k);
  const [sx, sy, sw, sh] = def.fence ? def.fence.M : def.rect;
  const c = document.createElement('canvas');
  c.width = sw; c.height = sh;
  c.getContext('2d').drawImage(sheets.objects, sx, sy, sw, sh, 0, 0, sw, sh);
  iconCache.set(k, c);
  return c;
}

const TERRAIN_FILL = { [T.grass]: 'grass', [T.meadow]: 'grass', [T.sand]: 'sand', [T.dirt]: 'dirt', [T.mud]: 'dirt2', [T.water]: 'water', [T.deep]: 'water', [T.cobble]: 'cobble', [T.planks]: 'planks', [T.tiles]: 'tiles' };
export function terrainIcon(id) {
  const key = `t${id}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const L = TERRAIN_LAYOUT[TERRAIN_FILL[id]];
  const isBlock = !L.w; // autotile blocks keep fills at row 5
  g.drawImage(sheets.terrain, L.x, L.y + (isBlock ? 160 : 0), 32, 32, 0, 0, 32, 32);
  if (id === T.deep) { g.fillStyle = 'rgba(10,40,90,0.45)'; g.fillRect(0, 0, 32, 32); }
  if (id === T.meadow) for (const [x, y, col] of [[8, 9, '#fff'], [22, 14, '#ffe25c'], [12, 24, '#ff8caa']]) { g.fillStyle = col; g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); }
  iconCache.set(key, c);
  return c;
}

// ---- characters: layered LPC sheets, palette-recoloured, cached per look ----
const ANIM = {
  walk: { frames: 9, size: 64 },
  idle: { frames: 2, size: 64 },
  slash: { frames: 6, size: 64 },
  hurt: { frames: 6, size: 64 },
  spellcast: { frames: 7, size: 64 },
  thrust: { frames: 8, size: 64 },
  shoot: { frames: 13, size: 64 }, // drawing and loosing a bow
};
const FACE_ROW = [2, 1, 3, 0]; // our face (down,left,right,up) → LPC row (up,left,down,right)
const imgCache = new Map();
function layerImage(src) {
  let p = imgCache.get(src);
  if (!p) { p = loadImage(src).catch(() => null); imgCache.set(src, p); }
  return p;
}

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

function recolor(img, material, variant) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const pal = PALETTES[material];
  if (!pal || !variant || variant === pal.base || !pal.colors[variant]) return c;
  const from = pal.colors[pal.base].map(hexToRgb), to = pal.colors[variant].map(hexToRgb);
  const map = new Map(from.map((f, i) => [(f[0] << 16) | (f[1] << 8) | f[2], to[i]]));
  const data = g.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const t = map.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    if (t) { d[i] = t[0]; d[i + 1] = t[1]; d[i + 2] = t[2]; }
  }
  g.putImageData(data, 0, 0);
  return c;
}

// Canvas filters are slow per frame: bake each (sheet, filter) pair once.
const filterCache = new WeakMap();
export function filtered(src, filter) {
  if (!filter || filter === 'none') return src;
  let m = filterCache.get(src);
  if (!m) { m = new Map(); filterCache.set(src, m); }
  let c = m.get(filter);
  if (!c) {
    c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const g = c.getContext('2d');
    g.filter = filter;
    g.drawImage(src, 0, 0);
    m.set(filter, c);
  }
  return c;
}

const lookCache = new Map();
export function lookKey(look) { return JSON.stringify(look); }

// Returns composed sheets for a look (or null while loading).
export function characterSheets(look) {
  const k = lookKey(look);
  const hit = lookCache.get(k);
  if (hit) return hit.ready ? hit : null;
  const entry = { ready: false };
  lookCache.set(k, entry);
  composeLook(look).then((sheetsByAnim) => { Object.assign(entry, sheetsByAnim, { ready: true }); });
  return null;
}

async function composeLook(look) {
  const bt = look.bt;
  const parts = [];
  if (bt === 'skeleton') {
    const it = WARDROBE_ITEMS.skeleton;
    parts.push({ it, path: it.paths.skeleton, material: null, variant: null });
  }
  const add = (slot, key, color, fromSlot = slot) => {
    const it = key && WARDROBE_ITEMS[key];
    if (!it || it.slot !== fromSlot) return;
    const material = slot === 'body' || slot === 'head' ? 'body' : it.material;
    const variant = slot === 'body' || slot === 'head' ? look.skin : color;
    // monster bodies (skeleton, muscular) fall back to the regular male layers
    const path = it.paths[bt] || (bt === 'skeleton' || bt === 'muscular' ? it.paths.male : null);
    if (!path) return;
    parts.push({ it, path, material: key === 'skull' ? null : material, variant });
  };
  if (bt !== 'skeleton') add('body', 'body');
  if (bt === 'skeleton') add('head', 'skull');
  add('feet', look.feet, look.feetColor);
  add('legs', look.legs, look.legsColor);
  add('torso', look.torso, look.torsoColor);
  add('head', look.head);
  add('hair', look.hair, look.hairColor);
  add('hat', look.hat, look.hatColor);
  // armour layers: chainmail under a tabard, shoulders, arms, a belt, and a cape (front + back)
  add('under', look.under, look.underColor, 'torso');
  add('shoulders', look.shoulders, look.shouldersColor);
  add('arms', look.arms, look.armsColor);
  add('waist', look.waist, look.waistColor);
  add('cape', look.cape, look.capeColor);
  if (look.cape) add('capeback', `${look.cape}_bg`, look.capeColor);
  add('back', look.back);
  add('neck', look.neck);
  parts.sort((a, b) => a.it.z - b.it.z);
  const weapon = look.weapon && WARDROBE_ITEMS[look.weapon];
  const shield = look.offhand && WARDROBE_ITEMS[look.offhand];
  const out = {};
  // a weapon/shield layer for one animation; idle falls back to the first walk frame
  const layer = async (it, anim, which, variant) => {
    if (!it) return null;
    const base = `/assets/lpc/${it.paths[bt] || it.paths.male}`;
    const v = (it.variants || ['base']).includes(variant) ? variant : (it.variants || ['base'])[0];
    const has = (a2) => !it.files || it.files.includes(`${a2}_${which}`);
    let img = has(anim) ? await layerImage(`${base}${anim}_${which}_${v}.png`) : null;
    // idle (and casting, for weapons without spell art) hold the weapon as in the first walk frame
    if (img || (anim !== 'idle' && anim !== 'spellcast') || !has('walk')) return img;
    const walk = await layerImage(`${base}walk_${which}_${v}.png`);
    if (!walk) return null;
    const s = walk.height / 4, n = ANIM[anim].frames;
    const c = document.createElement('canvas');
    c.width = s * n; c.height = walk.height;
    const g = c.getContext('2d');
    for (let f = 0; f < n; f++) g.drawImage(walk, 0, 0, s, walk.height, f * s, 0, s, walk.height);
    return c;
  };
  for (const [anim, spec] of Object.entries(ANIM)) {
    const imgs = await Promise.all(parts.map((p) => layerImage(`/assets/lpc/${p.path}${anim}.png`)));
    const base = imgs.find(Boolean);
    if (!base) continue;
    // weapons with long blades or polearms need bigger frames for some animations (128 / 192 px)
    const wsize = weapon ? (weapon.frameSize?.[anim === 'idle' || (anim === 'spellcast' && !weapon.files?.includes('spellcast_fg')) ? 'walk' : anim] || (anim === 'slash' && weapon.slashFrame) || 0) : 0;
    const big = wsize > 64 ? wsize : 0;
    const cell = big || 64;
    const rows = base.height / 64;
    const c = document.createElement('canvas');
    c.width = spec.frames * cell; c.height = rows * cell;
    const g = c.getContext('2d');
    const off = (cell - 64) / 2;
    const variant = look.weaponMetal || 'steel';
    const noWeapon = anim === 'spellcast' && weapon && !weapon.variants?.length;
    const [wbg, wfg] = weapon && !(anim === 'spellcast' && look.weapon !== 'staff' && !String(look.weapon).endsWith('staff'))
      ? await Promise.all([layer(weapon, anim, 'bg', variant), layer(weapon, anim, 'fg', variant)]) : [null, null];
    void noWeapon;
    const sh = shield ? await layer(shield, anim, 'fg', look.offhandColor) : null;
    const shb = shield && shield.files?.includes(`${anim === 'idle' ? 'walk' : anim}_bg`) ? await layer(shield, anim, 'bg', look.offhandColor) : null; // the shield's back, behind the body
    // body-sized layers go into the middle of oversize cells
    const drawCells = (img, cols = spec.frames) => {
      if (!img) return;
      if (!big) { for (let r = 0; r < rows; r++) for (let f = 0; f < spec.frames; f++) g.drawImage(img, (f % cols) * 64, r * 64, 64, 64, f * 64, r * 64, 64, 64); return; }
      for (let r = 0; r < rows; r++) for (let f = 0; f < spec.frames; f++) g.drawImage(img, (f % cols) * 64, r * 64, 64, 64, f * cell + off, r * cell + off, 64, 64);
    };
    const glowCol = { fire: '#ff8a3c', frost: '#7fe7ff', shock: '#fff27a', poison: '#7cff5a', shadow: '#b07aff', holy: '#ffd23f' }[look.weaponGlow];
    const drawWeapon = (img) => {
      if (!img) return;
      // inscribed weapons: bake a coloured glow around the blade (once, at composition time)
      if (glowCol) { g.save(); g.filter = `drop-shadow(0 0 1px ${glowCol}) drop-shadow(0 0 2px ${glowCol}) drop-shadow(0 0 3px ${glowCol})`; drawWeaponRaw(img); g.restore(); return; }
      drawWeaponRaw(img);
    };
    const drawWeaponRaw = (img) => {
      if (weapon.slashCols && anim === 'slash') { drawCells(img, weapon.slashCols); return; } // wand: wider sheet, first frames
      // each weapon sheet has its own frame size; centre it in the cell
      const s = anim === 'hurt' ? img.height : img.height / 4;
      if (s === cell) { g.drawImage(img, 0, 0); return; }
      if (s === 64) { drawCells(img); return; }
      const o = (cell - s) / 2, cols = Math.max(1, Math.round(img.width / s));
      for (let r = 0; r < rows; r++) for (let f = 0; f < spec.frames; f++) g.drawImage(img, (f % cols) * s, r * s, s, s, f * cell + o, r * cell + o, s, s);
    };
    drawWeapon(wbg);
    if (shb) drawCells(shb);
    parts.forEach((p, i) => {
      drawCells(imgs[i] && recolor(imgs[i], p.material, p.variant));
      if (sh && p.it.z <= 110 && !(parts[i + 1] && parts[i + 1].it.z <= 110)) { drawCells(sh); }
    });
    if (sh && !parts.some((p) => p.it.z <= 110)) drawCells(sh);
    drawWeapon(wfg);
    out[anim] = { canvas: c, cell, frames: spec.frames, rows };
  }
  return out;
}

// Draw a character with feet at (x, y). state: { anim, t, face, moving }
export function drawCharacter(ctx, look, x, y, st) {
  if (!look || !look.bt) return false;
  if (look.classic != null && sheets.classic[look.classic]) return drawClassic(ctx, sheets.classic[look.classic], x, y, st);
  const sh = characterSheets(look);
  if (!sh) return false;
  let anim = st.anim || (st.moving ? 'walk' : 'idle');
  const atk = look.weapon && WARDROBE_ITEMS[look.weapon]?.attack;
  if (anim === 'slash' && (atk === 'thrust' || atk === 'shoot')) anim = atk;
  let a = sh[anim] || sh.walk;
  if (!a) return false;
  let frame;
  if (anim === 'walk') frame = st.moving ? 1 + (Math.floor(st.t * 11) % 8) : 0;
  else if (anim === 'idle') frame = Math.floor(st.t * 1.6) % a.frames;
  else frame = Math.min(a.frames - 1, Math.floor(st.t * (anim === 'shoot' ? 30 : 14))); // a bow draw fits the same swing time
  const row = a.rows === 1 ? 0 : FACE_ROW[st.face];
  const cell = a.cell;
  ctx.drawImage(filtered(a.canvas, st.filter), frame * cell, row * cell, cell, cell, Math.round(x - cell / 2), Math.round(y - 60 - (cell - 64) / 2), cell, cell);
  return true;
}

function drawClassic(ctx, img, x, y, st) {
  const fw = img.width / 4, fh = img.height / 4;
  const frame = st.moving ? Math.floor(st.t * 8) % 4 : 0;
  ctx.drawImage(img, frame * fw, st.face * fh, fw, fh, Math.round(x - fw / 2), Math.round(y - fh + 4), fw, fh);
  return true;
}

// ---- creeps ---------------------------------------------------------------
// each creature of a kind with `arms` carries one of them (picked by its id, so it never changes)
const armedLooks = new Map();
function creepLook(def, kind, id) {
  if (!def.arms || id == null) return def.humanoid;
  const i = Math.abs(id) % def.arms.length, key = `${kind}:${i}`;
  let L = armedLooks.get(key);
  if (!L) { const [weapon, weaponMetal] = def.arms[i]; L = { ...def.humanoid, weapon, ...(weaponMetal ? { weaponMetal } : {}) }; armedLooks.set(key, L); }
  return L;
}

export function drawCreep(ctx, kind, x, y, face, moving, t, hit, elite = false, windup = false, angry = false, frozen = false, casting = false, id = null) {
  const def = CREEPS[kind];
  if (def && def.proc === 'portal') { drawPortal(ctx, x, y, t, hit); return; }
  if (def && def.humanoid) {
    const sc = (def.scale || 1) * (elite ? 1.15 : 1);
    ctx.fillStyle = 'rgba(20,20,30,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y, 11 * sc, 4 * sc, 0, 0, Math.PI * 2); ctx.fill();
    const filter = hit ? 'brightness(2.4)' : frozen ? 'grayscale(1) sepia(1) hue-rotate(160deg) saturate(3) brightness(1.2)' : elite ? 'sepia(1) saturate(3.5) hue-rotate(-5deg) brightness(1.15)' : (def.filter || 'none');
    ctx.save();
    ctx.translate(x, y); ctx.scale(sc, sc);
    const look = creepLook(def, kind, id);
    // archers draw their bows, crossbowmen aim, spear-throwers throw; casters cast
    const shooter = def.ranged && !def.cast && WARDROBE_ITEMS[look.weapon]?.weapon;
    const anim = casting ? 'spellcast' : windup ? (shooter || !(def.cast || def.ranged) ? 'slash' : 'spellcast') : null;
    drawCharacter(ctx, look, 0, 0, { anim, t: casting ? Math.min(0.45, t % 0.9) : windup ? (t % 0.45) : t, face, moving, filter });
    ctx.restore();
    return;
  }
  const img = sheets.creeps[kind];
  if (!def || !img) return;
  const col0 = def.col0 || 0;
  let frame = col0 + (frozen ? (def.rows ? 0 : 1) : moving || def.fly ? Math.floor(t * (def.fps || 8)) % def.frames : def.rows ? 0 : 1);
  // a mimic looks exactly like a closed chest until it wakes up
  if (def.disguise) frame = angry || windup || moving ? col0 + (Math.floor(t * 9) % def.frames) : 0;
  let row = def.dormantRow ? (angry || windup ? 1 + (FACE_ROW[face] % 3) : 0) : def.rows ? def.rows[face] : FACE_ROW[face];
  if (def.disguise && !(angry || windup || moving)) row = def.rows[0];
  const castBob = casting ? Math.sin(t * 30) * 1.5 : 0;
  const lift = castBob + (def.fly ? 14 + Math.sin(t * 3) * 3 : def.hop && moving ? Math.abs(Math.sin(t * 6)) * 6 : 0);
  ctx.fillStyle = 'rgba(20,20,30,0.25)';
  const sc = (def.scale || 1) * (elite ? 1.3 : 1);
  ctx.beginPath(); ctx.ellipse(x, y, def.fw * 0.3 * sc, 4 * sc, 0, 0, Math.PI * 2); ctx.fill();
  const shake = windup ? (Math.random() - 0.5) * 3 : 0;
  const filter = hit ? 'brightness(2.4)' : frozen ? 'grayscale(1) sepia(1) hue-rotate(160deg) saturate(3) brightness(1.2)' : windup ? 'brightness(1.3) saturate(1.6) hue-rotate(-20deg)' : elite ? 'sepia(1) saturate(3.5) hue-rotate(-5deg) brightness(1.15)' : (def.filter || 'none');
  const w = def.fw * sc, h = def.fh * sc;
  // sink: sheets that centre the creature in the frame (crawling bugs) instead of standing it on the bottom edge
  ctx.drawImage(filtered(img, filter), frame * def.fw, row * def.fh, def.fw, def.fh, Math.round(x - w / 2 + shake), Math.round(y - h + 4 - lift + (def.sink || 0) * sc), w, h);
}

export { TERRAIN, OBJ_BY_ID };

// A swirling demon portal (no sprite: drawn procedurally)
function drawPortal(ctx, x, y, t, hit) {
  ctx.save();
  ctx.translate(x, y - 34);
  ctx.fillStyle = 'rgba(20,0,10,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 34, 30, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.scale(1, 1.25);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
  g.addColorStop(0, hit ? '#ffffff' : '#ffe0a0'); g.addColorStop(0.35, '#ff5a2a'); g.addColorStop(0.75, '#7a0a3a'); g.addColorStop(1, 'rgba(40,0,30,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 2.5;
  for (let k = 0; k < 4; k++) {
    ctx.strokeStyle = k % 2 ? 'rgba(255,160,60,0.85)' : 'rgba(255,60,120,0.8)';
    ctx.beginPath();
    for (let a = 0; a < 5; a += 0.15) {
      const r = 4 + a * 4.6, ang = a * 1.3 + t * (k % 2 ? 3 : -3) + k * 1.6;
      ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = '#2a0010'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.stroke();
  // runes orbiting the rim
  ctx.fillStyle = '#ffcf6a';
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + t; ctx.fillRect(Math.cos(a) * 31 - 1.5, Math.sin(a) * 31 - 1.5, 3, 3); }
  ctx.restore();
}
