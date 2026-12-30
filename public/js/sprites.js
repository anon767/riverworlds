import { OBJ_BY_ID, OBJ, TERRAIN, T } from '/shared/catalog.js';

export const sheets = { t: null, d: null, classic: [] };

export function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

export async function loadSheets(classicFiles = []) {
  [sheets.t, sheets.d] = await Promise.all([loadImage('/assets/town.png'), loadImage('/assets/dungeon.png')]);
  sheets.classic = await Promise.all(classicFiles.map((f) => loadImage(`/legacy/${f}`).catch(() => null)));
}

function canvas16(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  draw(g);
  return c;
}
const px = (g, color, x, y, w = 1, h = 1) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
const O = '#3e2731'; // Kenney outline colour

// ---- procedural sprites ----------------------------------------------------
const proc = {};
proc.flowers = canvas16((g) => {
  const cols = ['#ffffff', '#ffe25c', '#ff8caa', '#aac8ff'];
  const spots = [[3, 4], [10, 3], [6, 9], [12, 10], [2, 12]];
  spots.forEach(([x, y], i) => {
    px(g, '#4e9a3c', x, y + 2, 1, 3);
    const c = cols[i % cols.length];
    px(g, c, x - 1, y, 3, 1); px(g, c, x, y - 1, 1, 3);
    px(g, i % 2 ? '#ffb347' : '#ffe25c', x, y, 1, 1);
  });
});
proc.rock = canvas16((g) => {
  px(g, O, 3, 7, 10, 7); px(g, O, 4, 6, 8, 1); px(g, O, 2, 9, 1, 4); px(g, O, 13, 9, 1, 4); px(g, O, 4, 14, 8, 1);
  px(g, '#9aa3b5', 4, 7, 8, 6); px(g, '#c2cad8', 4, 7, 5, 2); px(g, '#c2cad8', 3, 9, 1, 3);
  px(g, '#7d8699', 9, 11, 4, 2); px(g, '#7d8699', 5, 12, 6, 1); px(g, '#e4e9f2', 5, 8, 2, 1);
});
proc.reeds = canvas16((g) => {
  for (const [x, h, c] of [[4, 10, '#6aa84f'], [7, 12, '#5d9a46'], [10, 9, '#6aa84f'], [12, 11, '#78b85c']]) {
    px(g, c, x, 15 - h, 1, h);
    if (h > 10) { px(g, '#8a5a3c', x, 15 - h - 2, 1, 3); }
  }
});
proc.lilypad = canvas16((g) => {
  px(g, '#2f7a3a', 3, 6, 10, 6); px(g, '#2f7a3a', 4, 5, 8, 8);
  px(g, '#4fae4f', 4, 6, 8, 5); px(g, '#4fae4f', 5, 5, 6, 7);
  g.clearRect(8, 5, 2, 3);
  px(g, '#7cd36b', 5, 6, 2, 1);
  px(g, '#ffb3c8', 10, 9, 2, 2); px(g, '#ffffff', 10, 9, 1, 1);
});
proc.lantern = canvas16((g) => {
  px(g, O, 7, 4, 3, 12); px(g, '#5a4036', 8, 5, 1, 11);
  px(g, O, 5, 0, 7, 7); px(g, '#3b3b4f', 6, 1, 5, 5); px(g, '#ffd27a', 7, 2, 3, 3); px(g, '#fff4c8', 8, 3, 1, 1);
  px(g, O, 6, 15, 5, 1);
});
proc.bench = canvas16((g) => {
  px(g, O, 1, 6, 14, 6); px(g, '#c68856', 2, 7, 12, 2); px(g, '#a66a3c', 2, 10, 12, 1);
  px(g, O, 2, 12, 2, 3); px(g, O, 12, 12, 2, 3); px(g, '#e3a46c', 2, 7, 12, 1);
});
proc.campfire = canvas16((g) => {
  px(g, '#7d8699', 2, 12, 3, 2); px(g, '#7d8699', 11, 12, 3, 2); px(g, '#9aa3b5', 5, 13, 6, 2);
  px(g, O, 3, 10, 10, 3); px(g, '#8a5a3c', 4, 10, 8, 2); px(g, '#6b4230', 5, 11, 6, 1);
});

// Fence auto-connection: neighbour bits U=1 R=2 D=4 L=8
const WOOD = { 0: 81, 2: 80, 8: 82, 10: 81, 1: 71, 4: 47, 5: 59, 6: 44, 12: 46, 3: 68, 9: 70, 14: 45, 11: 81, 7: 59, 13: 59, 15: 45 };
const IRON = { 2: 76, 8: 78 };

function sheetTile(ctx, sheet, idx, x, y, flip = false) {
  const sx = (idx % 12) * 16, sy = Math.floor(idx / 12) * 16;
  if (flip) {
    ctx.save(); ctx.translate(x + 16, y); ctx.scale(-1, 1);
    ctx.drawImage(sheet, sx, sy, 16, 16, 0, 0, 16, 16);
    ctx.restore();
  } else ctx.drawImage(sheet, sx, sy, 16, 16, x, y, 16, 16);
}

export function fenceIndex(def, world, tx, ty) {
  const same = (x, y) => world.object(x, y) === def.id;
  const bits = (same(tx, ty - 1) ? 1 : 0) | (same(tx + 1, ty) ? 2 : 0) | (same(tx, ty + 1) ? 4 : 0) | (same(tx - 1, ty) ? 8 : 0);
  if (def.fence === 'iron') return IRON[bits & 10] ?? 77;
  return WOOD[bits] ?? 81;
}

// Draw an object at world pixel (x, y) = tile top-left.
export function drawObject(ctx, def, x, y, time, world, tx, ty) {
  if (def.fence) {
    sheetTile(ctx, sheets[def.fence === 'iron' ? 'd' : 't'], fenceIndex(def, world, tx, ty), x, y);
    return;
  }
  if (def.sheet) {
    sheetTile(ctx, sheets[def.sheet], def.idx, x, y);
    return;
  }
  const p = proc[def.key];
  if (p) ctx.drawImage(p, x, y);
  if (def.fire) drawFlame(ctx, x, y, time, tx * 7 + ty);
}

function drawFlame(ctx, x, y, t, seed) {
  const f = ((Math.floor(t * 10 + seed) % 4) + 4) % 4;
  const shapes = [
    [[7, 4, 2, 7], [6, 6, 4, 5], [5, 8, 6, 3]],
    [[8, 3, 2, 8], [6, 6, 4, 5], [5, 9, 6, 2]],
    [[7, 5, 2, 6], [6, 6, 5, 5], [4, 8, 7, 3]],
    [[6, 4, 2, 7], [6, 6, 4, 5], [5, 8, 6, 3]],
  ][f];
  const cols = ['#ff6b2c', '#ffa33c', '#ffe27a'];
  shapes.forEach(([a, b, w, h], i) => { ctx.fillStyle = cols[i]; ctx.fillRect(x + a, y + b, w, h); });
  ctx.fillStyle = '#fff6d0';
  ctx.fillRect(x + 7, y + 9, 2, 2);
}

// Palette / UI icons
const iconCache = new Map();
export function objectIcon(def) {
  if (iconCache.has(def.id)) return iconCache.get(def.id);
  const c = canvas16((g) => {
    if (def.fence) sheetTile(g, sheets[def.fence === 'iron' ? 'd' : 't'], def.fence === 'iron' ? 77 : 81, 0, 0);
    else if (def.sheet) sheetTile(g, sheets[def.sheet], def.idx, 0, 0);
    else if (proc[def.key]) g.drawImage(proc[def.key], 0, 0);
    if (def.fire) drawFlame(g, 0, 0, 0, 0);
  });
  iconCache.set(def.id, c);
  return c;
}

const TERRAIN_ICON = ['#84c669', '#4ca0e2', '#2f6db8', '#f0d696', '#eaa56c', '#8ecc68', '#c0cbdc', '#c68856', '#d0d0dc'];
export function terrainIcon(id) {
  const key = `t${id}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const c = canvas16((g) => {
    g.fillStyle = TERRAIN_ICON[id];
    g.fillRect(0, 0, 16, 16);
    if (id === T.water || id === T.deep) { px(g, 'rgba(255,255,255,0.5)', 3, 5, 4, 1); px(g, 'rgba(255,255,255,0.4)', 9, 10, 4, 1); }
    if (id === T.meadow) { px(g, '#fff', 4, 4); px(g, '#ffe25c', 11, 9); px(g, '#ff8caa', 6, 12); }
    if (id === T.cobble) { g.strokeStyle = '#80869a'; g.strokeRect(0.5, 0.5, 7, 7); g.strokeRect(8.5, 0.5, 7, 7); g.strokeRect(4.5, 8.5, 7, 7); }
    if (id === T.planks) { for (let x = 0; x < 16; x += 4) px(g, '#784a34', x, 0, 1, 16); }
    if (id === T.tiles) { g.strokeStyle = '#8c8c9c'; g.strokeRect(0.5, 0.5, 7, 7); g.strokeRect(8.5, 8.5, 7, 7); }
    if (id === T.grass) { px(g, '#5ca04e', 4, 6); px(g, '#5ca04e', 6, 6); px(g, '#5ca04e', 5, 5); px(g, '#5ca04e', 10, 11); px(g, '#5ca04e', 12, 11); px(g, '#5ca04e', 11, 10); }
  });
  iconCache.set(key, c);
  return c;
}

// Avatar drawing. Kenney avatars are single frames (bob + flip); classic
// RPG Maker avatars have 4×4 walk cycles (rows: down, left, right, up).
export function drawAvatar(ctx, avatar, x, y, face, walkT, moving, classicBase = 100) {
  if (avatar >= classicBase) {
    const img = sheets.classic[avatar - classicBase];
    if (img) {
      const fw = img.width / 4, fh = img.height / 4;
      const frame = moving ? Math.floor(walkT * 8) % 4 : 0;
      const row = [0, 1, 2, 3][face];
      const scale = 18 / fw; // fit to roughly one tile wide
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, frame * fw, row * fh, fw, fh, x - (fw * scale) / 2, y - fh * scale + 2, fw * scale, fh * scale);
      ctx.restore();
      return;
    }
    avatar = 0;
  }
  const idx = AV_IDX[avatar] ?? AV_IDX[0];
  const bob = moving ? Math.abs(Math.sin(walkT * Math.PI * 2 * 1.6)) * 1.5 : Math.sin(walkT * 2) * 0.3;
  const sq = moving ? 0 : Math.sin(walkT * 2.2) * 0.025;
  const flip = face === 1;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y + 1));
  ctx.scale(flip ? -(1 + sq) : 1 + sq, 1 - sq);
  const sx = (idx % 12) * 16, sy = Math.floor(idx / 12) * 16;
  ctx.drawImage(sheets.d, sx, sy, 16, 16, -8, -16 - Math.round(bob), 16, 16);
  ctx.restore();
}

let AV_IDX = [];
export function setAvatarTable(list) { AV_IDX = list.map((a) => a.idx); }

export { OBJ_BY_ID, OBJ, TERRAIN };
