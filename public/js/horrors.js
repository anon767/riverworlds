// The Drowned: those who went down with Vael's bell. At night they claw their way up out of
// the riverbanks, soaked, hair hanging over their faces, always dripping.
// Drawn with the normal character renderer into a scratch canvas, then drenched and veiled.
import { drawCharacter } from './sprites.js';

const scratch = new Map();
const firstSeen = new Map();
// 0..1 over the first 1.4 s after a creature first appears on this client
export function riseOf(id, now = performance.now()) {
  if (!firstSeen.has(id)) { firstSeen.set(id, now); if (firstSeen.size > 400) firstSeen.delete(firstSeen.keys().next().value); }
  return Math.min(1, (now - firstSeen.get(id)) / 1400);
}
function fig(key, look, t, face = 0, moving = false) {
  let c = scratch.get(key);
  if (!c) { c = document.createElement('canvas'); c.width = 96; c.height = 100; scratch.set(key, c); }
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, 96, 100);
  g.imageSmoothingEnabled = false;
  return drawCharacter(g, look, 48, 92, { t, face, moving }) ? c : null;
}
const tint = (c, color) => { const g = c.getContext('2d'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = color; g.fillRect(0, 0, 96, 100); g.globalCompositeOperation = 'source-over'; };
const rnd = (i) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
// eye line inside the scratch canvas (feet at 48, 92); the LPC face spans x 41–55, y 54–68
const HEAD = { x: 48, y: 61 };

export const DROWNED_LOOK = { bt: 'female', skin: 'zombie', head: 'human_f', hair: 'long', hairColor: 'black', torso: 'sleeveless', torsoColor: 'slate', legs: 'skirt', legsColor: 'charcoal', feet: 'shoes', feetColor: 'black', weapon: null };

// rise 0..1: how far it has climbed out of the ground
export function drawDrowned(ctx, x, y, t, rise = 1, face = 0, moving = false) {
  const c = fig('drowned', DROWNED_LOOK, t, face, moving);
  if (!c) return;
  const g = c.getContext('2d');
  tint(c, 'rgba(30,70,80,0.35)');
  // long wet hair hangs over the whole face and down to the chest (not from behind)
  if (face !== 3) for (let hx = HEAD.x - 8; hx <= HEAD.x + 7; hx++) {
    const len = 14 + Math.round(rnd(hx) * 9) + Math.round(Math.sin(t * 1.1 + hx) * 1.2);
    g.fillStyle = hx % 3 === 0 ? '#16202b' : hx % 3 === 1 ? '#0a0e15' : '#101820';
    g.fillRect(hx, HEAD.y - 8, 1, len);
  }
  // something looks out between the strands, now and then
  if (face === 0 && Math.sin(t * 0.8) > 0.6) { g.fillStyle = 'rgba(190,240,230,0.85)'; g.fillRect(HEAD.x - 3, HEAD.y, 1, 1); }
  const shown = Math.max(0, Math.min(1, rise));
  const h = Math.round(92 * shown), sway = Math.sin(t * 1.3) * 1.5;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (h > 0) ctx.drawImage(c, 0, 92 - h, 96, h, Math.round(x - 48 + sway), Math.round(y - h), 96, h);
  // the ground breaks open while it climbs out
  if (shown < 1) {
    ctx.fillStyle = 'rgba(46,34,24,0.9)'; ctx.beginPath(); ctx.ellipse(x, y, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a4430';
    for (let i = 0; i < 8; i++) { const a = rnd(i) * Math.PI * 2, r = 8 + shown * 14; ctx.fillRect(Math.round(x + Math.cos(a) * r * 1.4), Math.round(y + Math.sin(a) * r * 0.45 - shown * 8 * rnd(i + 4)), 2, 2); }
  }
  // dripping, always
  ctx.fillStyle = '#8fd6ea';
  for (let i = 0; i < 7; i++) { const ph = (t * 1.4 + rnd(i)) % 1; ctx.fillRect(Math.round(x - 10 + rnd(i + 9) * 20), Math.round(y - h * (0.85 - ph * 0.85)), 1, 2); }
  ctx.fillStyle = 'rgba(120,190,210,0.35)'; ctx.beginPath(); ctx.ellipse(x, y + 1, 9, 2.5, 0, 0, Math.PI * 2); ctx.fill(); // a wet patch where it stands
  ctx.restore();
}
