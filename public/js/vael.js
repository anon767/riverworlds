// The statue of Vael on the plaza: a tall hooded figure in grey stone, cupped hands empty,
// no face under the hood. It changes with your story (stage from shared/lore.js):
// 1 a faint blue hum in its hands · 2 warm light in its hands · 3 two pale eyes under the hood.
import { characterSheets, loadImage } from './sprites.js';

export const statue = { stage: 0 };

const LOOK = { bt: 'female', skin: 'light', head: 'human_f', hair: 'long', hairColor: 'platinum', hat: 'hood', hatColor: 'white', torso: 'cardigan', torsoColor: 'white', legs: 'skirt', legsColor: 'white', feet: 'shoes', feetColor: 'tan', weapon: null };
let baked = null;

function bake() {
  const sh = characterSheets(LOOK);
  if (!sh) return null;
  const a = sh.idle || sh.walk;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.filter = 'grayscale(1) contrast(0.8) brightness(1.05) sepia(0.18)';
  g.drawImage(a.canvas, 0, 2 * a.cell, a.cell, a.cell, 0, 0, 64, 64); // row 2 = facing down
  g.filter = 'none';
  // no face: smooth dark stone under the hood
  const f = g.createRadialGradient(32, 25, 1, 32, 25, 8);
  f.addColorStop(0, '#0d0a14'); f.addColorStop(0.75, '#1e1a26'); f.addColorStop(1, 'rgba(40,36,48,0)');
  g.fillStyle = f; g.beginPath(); g.ellipse(32, 25.5, 6, 7.5, 0, 0, Math.PI * 2); g.fill();
  // weathering: a few lighter and darker specks
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(Math.random() * 64), y = Math.floor(Math.random() * 64);
    if (g.getImageData(x, y, 1, 1).data[3] < 200) continue;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.18)'; g.fillRect(x, y, 1, 1);
  }
  return c;
}

// x, bottom: the stamp's left edge and ground line (world px)
export function drawVael(ctx, x, bottom, t) {
  baked ||= bake();
  const cx = x + 32, top = bottom - 30;
  // pedestal
  ctx.fillStyle = 'rgba(30,20,40,0.3)'; ctx.beginPath(); ctx.ellipse(cx, bottom - 2, 36, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6f6a78'; ctx.fillRect(x + 1, top, 62, 28);
  ctx.fillStyle = '#8c8796'; ctx.fillRect(x - 1, top - 4, 66, 6);
  ctx.fillStyle = '#5a5563'; ctx.fillRect(x + 1, bottom - 4, 62, 2);
  ctx.fillStyle = '#3a3542'; ctx.fillRect(cx - 15, top + 8, 30, 12);
  ctx.fillStyle = '#c9a45a'; for (let i = 0; i < 4; i++) ctx.fillRect(cx - 12 + i * 7, top + 11, 4, 1), ctx.fillRect(cx - 10 + i * 6, top + 15, 3, 1);
  ctx.fillStyle = '#5d8a4a'; ctx.fillRect(x + 2, bottom - 6, 6, 3); ctx.fillRect(x + 54, top + 2, 5, 2); ctx.fillRect(x + 57, bottom - 7, 4, 4);
  if (!baked) return;
  // the figure, twice life size
  const dy = top - 4 - 120, dx = cx - 64;
  ctx.drawImage(baked, 0, 0, 64, 64, dx, dy, 128, 128);
  const st = statue.stage;
  const hx = cx, hy = dy + 76;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (st >= 1) {
    const pulse = 0.5 + 0.5 * Math.sin(t * (st >= 2 ? 1.5 : 2.4));
    const col = st >= 2 ? [255, 214, 120] : [120, 190, 255];
    const r = st >= 2 ? 20 + pulse * 4 : 10 + pulse * 3;
    const gr = ctx.createRadialGradient(hx, hy, 1, hx, hy, r);
    gr.addColorStop(0, `rgba(${col},${st >= 2 ? 0.75 : 0.35 + pulse * 0.2})`); gr.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = gr; ctx.fillRect(hx - r, hy - r, r * 2, r * 2);
  }
  if (st >= 3) {
    const flick = 0.75 + 0.25 * Math.sin(t * 3.1);
    for (const ex of [-5, 5]) {
      const gr = ctx.createRadialGradient(hx + ex, dy + 49, 0, hx + ex, dy + 49, 6);
      gr.addColorStop(0, `rgba(220,240,255,${flick})`); gr.addColorStop(1, 'rgba(160,200,255,0)');
      ctx.fillStyle = gr; ctx.fillRect(hx + ex - 6, dy + 43, 12, 12);
      ctx.fillStyle = `rgba(255,255,255,${flick})`; ctx.fillRect(hx + ex - 1, dy + 49, 2, 1);
    }
  }
  ctx.restore();
}

// light the night pass should add for the statue (or null)
export function vaelLight(ax, ay) {
  const st = statue.stage;
  const x = ax * 32 + 32, y = (ay + 1) * 32 - 34 - 124 + 76;
  if (!st) return { x, y: y - 30, r: 3.2 * 32, c: '#a8b8ff', night: true, fire: false, seed: 3 }; // moonlight on the stone
  return st >= 2 ? { x, y, r: 4.5 * 32, c: '#ffd27a', night: false, fire: false, seed: 3 } : { x, y, r: 2 * 32, c: '#7ab8ff', night: true, fire: false, seed: 3 };
}

// Moth's small form around town: the black cat from "[LPC] Cats and Dogs" by bluecarrot16
let catImg = null;
loadImage('/assets/lpc/creeps/cat.png').then((i) => { catImg = i; }).catch(() => {});
export function drawMoth(ctx, x, y, t, night) {
  ctx.fillStyle = 'rgba(30,20,40,0.28)';
  ctx.beginPath(); ctx.ellipse(x, y + 1, 10, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  if (!catImg) return;
  // asleep (curled up) at night, otherwise sitting and glancing around now and then
  const phase = Math.floor(t / 5) % 6;
  const [col, row] = night ? [15, 0] : phase === 2 || phase === 5 ? [12, 0] : [12, 3];
  ctx.drawImage(catImg, col * 32, row * 32, 32, 32, Math.round(x - 24), Math.round(y - 46), 48, 48);
  if (night) { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '700 9px Pixelify, monospace'; ctx.fillText('z', x + 10 + Math.sin(t) * 2, y - 26 - ((t * 6) % 10)); }
}

// the hooded, faceless head of the statue, for dialogs
export function vaelPortrait(size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  baked ||= bake();
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  if (baked) g.drawImage(baked, 16, 4, 32, 32, 0, 0, size, size);
  if (statue.stage >= 3) { g.fillStyle = '#e8f4ff'; const k = size / 32; g.fillRect(Math.round((29.5 - 16) * k), Math.round((24.5 - 4) * k), Math.ceil(k), Math.ceil(k / 2)); g.fillRect(Math.round((34.5 - 16) * k), Math.round((24.5 - 4) * k), Math.ceil(k), Math.ceil(k / 2)); }
  return c;
}

// ---- the Shrine of Waking (north road): where the river returns fallen dreamers ----------
export function drawShrine(ctx, x, bottom, t) {
  const cx = x + 48;
  // stone platform with a step
  ctx.fillStyle = 'rgba(30,20,40,0.3)'; ctx.beginPath(); ctx.ellipse(cx, bottom - 3, 50, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6f6a78'; ctx.fillRect(x + 2, bottom - 14, 92, 12);
  ctx.fillStyle = '#8c8796'; ctx.fillRect(x + 2, bottom - 16, 92, 3);
  ctx.fillStyle = '#5a5563'; ctx.fillRect(x + 8, bottom - 4, 80, 3);
  // the stele with a small hooded figure carved into it, its face worn away
  ctx.fillStyle = '#7a7584'; ctx.beginPath(); ctx.roundRect(cx - 17, bottom - 88, 34, 76, [14, 14, 2, 2]); ctx.fill();
  ctx.fillStyle = '#8f8a99'; ctx.fillRect(cx - 17, bottom - 74, 3, 60);
  ctx.fillStyle = '#5c5767';
  ctx.beginPath(); ctx.ellipse(cx, bottom - 66, 8, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx - 8, bottom - 62); ctx.lineTo(cx - 13, bottom - 30); ctx.lineTo(cx + 13, bottom - 30); ctx.lineTo(cx + 8, bottom - 62); ctx.fill();
  ctx.fillStyle = '#16121e'; ctx.beginPath(); ctx.ellipse(cx, bottom - 64, 4, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5d8a4a'; ctx.fillRect(cx + 10, bottom - 84, 4, 3); ctx.fillRect(cx - 15, bottom - 40, 3, 5); ctx.fillRect(x + 80, bottom - 16, 6, 2);
  // the pool
  ctx.fillStyle = '#8c8796'; ctx.beginPath(); ctx.ellipse(cx, bottom - 20, 34, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a5563'; ctx.beginPath(); ctx.ellipse(cx, bottom - 18, 34, 10, 0, 0, Math.PI); ctx.fill();
  const w = ctx.createLinearGradient(0, bottom - 28, 0, bottom - 13);
  w.addColorStop(0, '#2f6fb0'); w.addColorStop(1, '#7fd0ff');
  ctx.fillStyle = w; ctx.beginPath(); ctx.ellipse(cx, bottom - 21, 28, 7.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.ellipse(cx, bottom - 21, 28, 7.5, 0, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = 'rgba(220,245,255,0.55)'; ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) { const k = ((t * 0.35 + i / 3) % 1); ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.ellipse(cx, bottom - 21, 4 + k * 26, 1 + k * 7, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const gl = ctx.createRadialGradient(cx, bottom - 22, 2, cx, bottom - 22, 40);
  gl.addColorStop(0, `rgba(120,200,255,${0.35 + 0.1 * Math.sin(t * 1.7)})`); gl.addColorStop(1, 'rgba(120,200,255,0)');
  ctx.fillStyle = gl; ctx.fillRect(cx - 40, bottom - 62, 80, 80);
  ctx.restore();
  // candles on the platform corners
  for (const dx of [-40, 40]) {
    ctx.fillStyle = '#efe4cf'; ctx.fillRect(cx + dx - 2, bottom - 26, 4, 10);
    const f = Math.sin(t * 13 + dx) * 0.8;
    ctx.fillStyle = '#ffb347'; ctx.fillRect(cx + dx - 1 + Math.round(f), bottom - 31, 3, 5);
    ctx.fillStyle = '#fff3c0'; ctx.fillRect(cx + dx, bottom - 29, 1, 2);
  }
}

export function shrineLights(ax, ay) {
  const cx = ax * 32 + 48, b = (ay + 1) * 32;
  return [
    { x: cx, y: b - 24, r: 3.5 * 32, c: '#7ac4ff', night: false, fire: false, seed: 5 },
    { x: cx - 40, y: b - 30, r: 1.6 * 32, c: '#ffb35c', night: false, fire: true, seed: 6 },
    { x: cx + 40, y: b - 30, r: 1.6 * 32, c: '#ffb35c', night: false, fire: true, seed: 7 },
  ];
}

// ---- arena banners: a pole with a cloth in the arena's colour and crossed swords -------
export const arenaInfo = { list: [] };
export function drawBanner(ctx, x, bottom, t, tx, ty) {
  let col = '#c8402e';
  for (const a of arenaInfo.list) if (Math.abs(a.x - tx) <= 12 && Math.abs(a.y - ty) <= 12) { col = a.color; break; }
  const px = x + 14;
  ctx.fillStyle = 'rgba(30,20,40,0.3)'; ctx.beginPath(); ctx.ellipse(px + 2, bottom - 3, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a3428'; ctx.fillRect(px, bottom - 90, 4, 88);
  ctx.fillStyle = '#d8b25a'; ctx.beginPath(); ctx.arc(px + 2, bottom - 91, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a3428'; ctx.fillRect(px - 8, bottom - 84, 20, 3);
  // cloth, swaying gently
  const sw = Math.sin(t * 2 + tx) * 2;
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.moveTo(px - 7, bottom - 81); ctx.lineTo(px + 11, bottom - 81); ctx.lineTo(px + 11 + sw, bottom - 46); ctx.lineTo(px + 2 + sw, bottom - 52); ctx.lineTo(px - 7 + sw, bottom - 46); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.moveTo(px + 6, bottom - 81); ctx.lineTo(px + 11, bottom - 81); ctx.lineTo(px + 11 + sw, bottom - 46); ctx.lineTo(px + 6 + sw, bottom - 49); ctx.closePath(); ctx.fill();
  // crossed swords
  ctx.strokeStyle = '#f4ead2'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(px - 3 + sw * 0.5, bottom - 76); ctx.lineTo(px + 7 + sw * 0.6, bottom - 60); ctx.moveTo(px + 7 + sw * 0.5, bottom - 76); ctx.lineTo(px - 3 + sw * 0.6, bottom - 60); ctx.stroke();
  ctx.fillStyle = '#f4ead2'; ctx.fillRect(Math.round(px - 4 + sw * 0.6), bottom - 63, 4, 1.5); ctx.fillRect(Math.round(px + 4 + sw * 0.6), bottom - 63, 4, 1.5);
}

// ---- arena boards: a wooden notice board with a trophy and the arena's colours -------------
export function drawArenaBoard(ctx, x, bottom, t, tx, ty) {
  let col = '#c8402e';
  for (const a of arenaInfo.list) if (Math.abs(a.x - tx) <= 14 && Math.abs(a.y - ty) <= 14) { col = a.color; break; }
  const cx = x + 32;
  ctx.fillStyle = 'rgba(30,20,40,0.28)'; ctx.beginPath(); ctx.ellipse(cx, bottom - 3, 28, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a3e2c'; ctx.fillRect(x + 8, bottom - 50, 5, 48); ctx.fillRect(x + 51, bottom - 50, 5, 48);
  ctx.fillStyle = '#7a5434'; ctx.fillRect(x + 4, bottom - 56, 56, 34);
  ctx.fillStyle = '#9a6e44'; ctx.fillRect(x + 4, bottom - 56, 56, 3);
  ctx.fillStyle = '#f1e4c4'; ctx.fillRect(x + 9, bottom - 51, 46, 25);
  ctx.fillStyle = col; ctx.fillRect(x + 9, bottom - 51, 46, 5);
  ctx.fillStyle = '#7a6a58'; for (let i = 0; i < 4; i++) ctx.fillRect(x + 13, bottom - 42 + i * 4, 20 + ((i * 7) % 15), 1);
  // little trophy
  ctx.fillStyle = '#ffd23f'; ctx.fillRect(cx + 12, bottom - 43, 8, 6); ctx.fillRect(cx + 15, bottom - 37, 2, 3); ctx.fillRect(cx + 13, bottom - 34, 6, 2);
  ctx.fillStyle = '#c89a20'; ctx.fillRect(cx + 11, bottom - 42, 1, 3); ctx.fillRect(cx + 20, bottom - 42, 1, 3);
  // pennant on top, fluttering
  const sw = Math.sin(t * 3 + tx) * 2;
  ctx.fillStyle = '#5a3e2c'; ctx.fillRect(cx - 1, bottom - 70, 2, 14);
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(cx + 1, bottom - 70); ctx.lineTo(cx + 15 + sw, bottom - 66); ctx.lineTo(cx + 1, bottom - 62); ctx.closePath(); ctx.fill();
}

// ---- River News: a notice board with a note pinned for each thing that happened today --------
export const newsInfo = { count: 0, latest: 0 };
export function drawNewsBoard(ctx, x, bottom, t, tx) {
  const cx = x + 32;
  ctx.fillStyle = 'rgba(30,20,40,0.28)'; ctx.beginPath(); ctx.ellipse(cx, bottom - 3, 28, 5, 0, 0, Math.PI * 2); ctx.fill();
  // posts, board and a little roof
  ctx.fillStyle = '#5a3e2c'; ctx.fillRect(x + 8, bottom - 52, 5, 50); ctx.fillRect(x + 51, bottom - 52, 5, 50);
  ctx.fillStyle = '#7a5434'; ctx.fillRect(x + 4, bottom - 56, 56, 36);
  ctx.fillStyle = '#6a4a2e'; for (let i = 0; i < 4; i++) ctx.fillRect(x + 4, bottom - 52 + i * 9, 56, 1);
  ctx.fillStyle = '#8a3a2a'; ctx.beginPath(); ctx.moveTo(x, bottom - 56); ctx.lineTo(cx, bottom - 68); ctx.lineTo(x + 64, bottom - 56); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a84a34'; ctx.fillRect(x + 2, bottom - 58, 60, 2);
  // pinned notes: one per piece of news (up to six), gently stirring in the wind
  const spots = [[9, -52, 14, 11], [26, -53, 13, 14], [42, -51, 13, 10], [12, -38, 12, 12], [28, -37, 15, 10], [44, -38, 11, 13]];
  const n = Math.min(spots.length, Math.max(1, newsInfo.count));
  for (let i = 0; i < n; i++) {
    const [ox, oy, w, h] = spots[i];
    const lift = Math.max(0, Math.sin(t * 2.2 + i * 1.7 + tx)) * 1.5;
    ctx.fillStyle = i % 3 === 0 ? '#f6ecd2' : i % 3 === 1 ? '#efe2c0' : '#f9f1dc';
    ctx.fillRect(x + ox, bottom + oy, w, h - lift);
    ctx.fillStyle = 'rgba(80,60,40,0.55)';
    for (let k = 0; k < Math.floor((h - 4) / 3); k++) ctx.fillRect(x + ox + 2, bottom + oy + 4 + k * 3, w - 4 - ((k * 5 + i) % 4), 1);
    ctx.fillStyle = '#c8402e'; ctx.fillRect(x + ox + Math.floor(w / 2) - 1, bottom + oy - 1, 2, 2);
  }
  // fresh news (last 10 minutes): the newest pin glows
  if (newsInfo.latest && Date.now() - newsInfo.latest < 600000) {
    const g = 0.5 + 0.5 * Math.sin(t * 5);
    ctx.fillStyle = `rgba(255,215,90,${0.35 + g * 0.4})`; ctx.beginPath(); ctx.arc(x + 16, bottom - 53, 4 + g * 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(x + 15, bottom - 54, 2, 2);
  }
}

// ---- heal wells: a stone well with a little roof; its water glows ------------------------
export function drawWell(ctx, x, bottom, t) {
  const cx = x + 32;
  ctx.fillStyle = 'rgba(30,20,40,0.3)'; ctx.beginPath(); ctx.ellipse(cx, bottom - 3, 30, 7, 0, 0, Math.PI * 2); ctx.fill();
  // posts and roof
  ctx.fillStyle = '#5a3e2c'; ctx.fillRect(cx - 24, bottom - 74, 4, 60); ctx.fillRect(cx + 20, bottom - 74, 4, 60);
  ctx.fillStyle = '#8a3e34'; ctx.beginPath(); ctx.moveTo(cx - 32, bottom - 70); ctx.lineTo(cx, bottom - 90); ctx.lineTo(cx + 32, bottom - 70); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6a2e28'; ctx.fillRect(cx - 32, bottom - 71, 64, 4);
  ctx.strokeStyle = '#c8b890'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, bottom - 70); ctx.lineTo(cx, bottom - 44 + Math.sin(t * 1.5) * 2); ctx.stroke();
  ctx.fillStyle = '#7a5838'; ctx.fillRect(cx - 4, bottom - 44 + Math.sin(t * 1.5) * 2, 8, 6);
  // stone ring
  ctx.fillStyle = '#7a7584'; ctx.fillRect(cx - 26, bottom - 30, 52, 24);
  ctx.fillStyle = '#5a5563'; for (let i = 0; i < 4; i++) ctx.fillRect(cx - 26 + i * 13, bottom - 19, 1, 11);
  ctx.fillRect(cx - 26, bottom - 19, 52, 1);
  ctx.fillStyle = '#8c8796'; ctx.beginPath(); ctx.ellipse(cx, bottom - 30, 27, 8, 0, 0, Math.PI * 2); ctx.fill();
  // glowing water
  const w = ctx.createLinearGradient(0, bottom - 36, 0, bottom - 25);
  w.addColorStop(0, '#5fd8a8'); w.addColorStop(1, '#bff8e0');
  ctx.fillStyle = w; ctx.beginPath(); ctx.ellipse(cx, bottom - 30, 21, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const gl = ctx.createRadialGradient(cx, bottom - 32, 2, cx, bottom - 32, 34);
  gl.addColorStop(0, `rgba(120,255,190,${0.35 + 0.1 * Math.sin(t * 2)})`); gl.addColorStop(1, 'rgba(120,255,190,0)');
  ctx.fillStyle = gl; ctx.fillRect(cx - 34, bottom - 66, 68, 68);
  ctx.restore();
  // little rising bubbles of light
  ctx.fillStyle = 'rgba(220,255,240,0.8)';
  for (let i = 0; i < 3; i++) { const k = (t * 0.6 + i / 3) % 1; ctx.fillRect(Math.round(cx - 10 + i * 10 + Math.sin(t + i) * 2), Math.round(bottom - 32 - k * 26), 1, 1); }
}
export const wellLight = (ax, ay) => ({ x: ax * 32 + 32, y: (ay + 1) * 32 - 32, r: 2.6 * 32, c: '#8affc8', night: false, fire: false, seed: 9 });
