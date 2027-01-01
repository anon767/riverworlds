// Deterministic top-down movement shared by the server (authoritative) and the
// client (prediction). `solid(tx, ty)` answers whether a tile blocks movement.

import { TILE } from './catalog.js';

export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;

// SLOW = chilled: set by the client when it knows, enforced by the server from its own status
// DASH: held for DASH.ticks steps it's a quick burst in the held direction. Part of the input so the
// client's prediction and the server move identically; the server checks level and cooldown.
export const BTN = { LEFT: 1, RIGHT: 2, UP: 4, DOWN: 8, SPRINT: 16, SLOW: 32, DASH: 64 };
export const BTN_MASK = 127;
export const DASH = { level: 5, ticks: 6, mult: 4, cd: 3.5, iframes: 300, blinkTicks: 2, blinkMult: 11 }; // ~120 px (≈4 tiles) in 0.2 s
// each class dashes its own way: Rangers get two charges, Knights shoulder-charge (stun at the end),
// Mages blink (DASH + SPRINT together: the same distance in two steps)
export const dashCooldown = (cls) => (cls === 'ranger' ? 2.5 : cls === 'mage' ? 3 : DASH.cd);
export const dashCharges = (cls) => (cls === 'ranger' ? 2 : 1);
export const dashTicks = (cls) => (cls === 'mage' ? DASH.blinkTicks : DASH.ticks);
export const CHILL_MULT = 0.5;

export const WALK_SPEED = 150; // px/s  (~4.7 tiles/s at 32px tiles)
export const SPRINT_MULT = 1.6;
export const HW = 8; // half width of the feet hitbox
export const HH = 5; // half height of the feet hitbox

// Facing: 0 down, 1 left, 2 right, 3 up (matches classic RPG Maker sheet rows)
export function makeState(x, y) {
  return { x, y, face: 0, moving: false };
}

export function copyState(s, d = {}) {
  d.x = s.x; d.y = s.y; d.face = s.face; d.moving = s.moving;
  return d;
}

function overlapsSolid(x, y, solid, ignore) {
  const x0 = Math.floor((x - HW) / TILE), x1 = Math.floor((x + HW - 1e-6) / TILE);
  const y0 = Math.floor((y - HH) / TILE), y1 = Math.floor((y + HH - 1e-6) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (ignore && ignore.has(tx * 100003 + ty)) continue;
      if (solid(tx, ty)) return { tx, ty };
    }
  }
  return null;
}

// Tiles the player already overlaps (e.g. someone built on top of them) are
// ignored so nobody gets stuck.
function currentOverlaps(x, y, solid) {
  let set = null;
  const x0 = Math.floor((x - HW) / TILE), x1 = Math.floor((x + HW - 1e-6) / TILE);
  const y0 = Math.floor((y - HH) / TILE), y1 = Math.floor((y + HH - 1e-6) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (solid(tx, ty)) (set ||= new Set()).add(tx * 100003 + ty);
    }
  }
  return set;
}

export function stepPlayer(s, buttons, solid) {
  let dx = 0, dy = 0;
  if (buttons & BTN.LEFT) dx -= 1;
  if (buttons & BTN.RIGHT) dx += 1;
  if (buttons & BTN.UP) dy -= 1;
  if (buttons & BTN.DOWN) dy += 1;
  if (dx || dy) {
    if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }
    // face the dominant direction (horizontal wins ties so side sprites show)
    if (dx < 0) s.face = 1; else if (dx > 0) s.face = 2; else if (dy < 0) s.face = 3; else s.face = 0;
  }
  const dashMult = buttons & BTN.DASH ? (buttons & BTN.SPRINT ? DASH.blinkMult : DASH.mult) : 0;
  const speed = WALK_SPEED * (dashMult || (buttons & BTN.SPRINT ? SPRINT_MULT : 1)) * (buttons & BTN.SLOW ? CHILL_MULT : 1) * DT;
  const ignore = currentOverlaps(s.x, s.y, solid);
  const ox = s.x, oy = s.y;
  if (dx) {
    const nx = s.x + dx * speed;
    const hit = overlapsSolid(nx, s.y, solid, ignore);
    if (!hit) s.x = nx;
    else s.x = dx > 0 ? hit.tx * TILE - HW - 0.001 : (hit.tx + 1) * TILE + HW + 0.001;
    if (overlapsSolid(s.x, s.y, solid, ignore)) s.x = ox;
  }
  if (dy) {
    const ny = s.y + dy * speed;
    const hit = overlapsSolid(s.x, ny, solid, ignore);
    if (!hit) s.y = ny;
    else s.y = dy > 0 ? hit.ty * TILE - HH - 0.001 : (hit.ty + 1) * TILE + HH + 0.001;
    if (overlapsSolid(s.x, s.y, solid, ignore)) s.y = oy;
  }
  // keep coordinates compact and exactly reproducible across JSON
  s.x = Math.round(s.x * 1000) / 1000;
  s.y = Math.round(s.y * 1000) / 1000;
  s.moving = s.x !== ox || s.y !== oy;
  return s;
}
