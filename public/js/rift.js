// Dream Rifts, the look of it: the Riftstone outside each town, its records board, and what the
// dream looks like from inside (the dark, the ring of light, the lantern you defend).

const P = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// The Riftstone: a jagged slab of black glass with violet cracks, an eye in the middle that follows
// whoever comes close, shards circling it, mist pooling at its foot, black veins creeping into the grass.
// (x = left of its two tiles, bottom = its feet; lx, ly = the local player, to look at)
export function drawRiftstone(ctx, x, bottom, t, lx, ly, night = 0) {
  const cx = x + 32, base = bottom - 4;
  ctx.save();
  // black veins in the ground, pulsing slowly
  const pulse = 0.5 + 0.5 * Math.sin(t * 1.3);
  for (let i = 0; i < 9; i++) {
    let vx = cx + (rnd(i) - 0.5) * 10, vy = base + 1;
    const a = (i / 9) * Math.PI * 2 + rnd(i + 3);
    for (let k = 0; k < 7 + Math.floor(rnd(i + 7) * 6); k++) {
      vx += Math.cos(a + Math.sin(k + i) * 0.6) * 3; vy += Math.sin(a + Math.cos(k * 1.3 + i) * 0.6) * 1.2;
      P(ctx, vx, vy, 2, 1, k % 3 === 0 ? `rgba(150,90,220,${0.25 + pulse * 0.35})` : 'rgba(18,10,26,0.75)');
    }
  }
  // shadow + pooled mist
  ctx.fillStyle = 'rgba(10,6,20,0.5)'; ctx.beginPath(); ctx.ellipse(cx, base, 30, 7, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 7; i++) {
    const mx = cx + Math.sin(t * 0.4 + i * 1.9) * 26, my = base - 2 + Math.sin(t * 0.7 + i) * 2;
    ctx.fillStyle = `rgba(120,70,190,${0.08 + 0.05 * Math.sin(t + i)})`; ctx.beginPath(); ctx.ellipse(mx, my, 14 + rnd(i) * 8, 4, 0, 0, Math.PI * 2); ctx.fill();
  }
  // broken plinth stones
  P(ctx, cx - 22, base - 8, 44, 8, '#241c2e'); P(ctx, cx - 22, base - 8, 44, 2, '#3a3046');
  P(ctx, cx - 26, base - 5, 6, 5, '#1c1624'); P(ctx, cx + 19, base - 6, 7, 6, '#1c1624');
  // the slab: jagged obsidian, taller than a person, leaning slightly
  const top = base - 104, sway = Math.sin(t * 0.5) * 0.6;
  const pts = [[-15, 0], [-17, -30], [-12, -52], [-15, -74], [-8, -98], [-2, -104], [4, -96], [11, -86], [9, -64], [15, -44], [13, -20], [16, 0]];
  ctx.beginPath(); pts.forEach(([px, py], i) => { const X = cx + px + sway * (py / -104), Y = base - 8 + py * 0.96; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.closePath();
  const gr = ctx.createLinearGradient(cx - 17, 0, cx + 16, 0); gr.addColorStop(0, '#0e0a16'); gr.addColorStop(0.55, '#1d1528'); gr.addColorStop(1, '#2d2238');
  ctx.fillStyle = gr; ctx.fill();
  ctx.strokeStyle = '#3e3150'; ctx.lineWidth = 1; ctx.stroke();
  // glints on the glassy faces
  for (const [gx, gy] of [[-9, -70], [6, -40], [-5, -20], [8, -82]]) P(ctx, cx + gx, base - 8 + gy, 1, 6, 'rgba(190,170,230,0.35)');
  // violet cracks, glowing in time with the pulse
  ctx.strokeStyle = `rgba(176,122,255,${0.45 + pulse * 0.5})`; ctx.lineWidth = 1.2;
  for (const crack of [[[0, -56], [-6, -68], [-4, -84], [-9, -96]], [[0, -56], [7, -44], [4, -28], [10, -12]], [[0, -56], [-8, -40], [-11, -22]], [[0, -56], [9, -70], [6, -88]]]) {
    ctx.beginPath(); crack.forEach(([px, py], i) => { const X = cx + px, Y = base - 8 + py; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.stroke();
  }
  // the eye: wide, wet, watching. It blinks now and then.
  const ey = base - 64, blink = (t % 7.3) < 0.18 ? 1 - Math.abs((t % 7.3) - 0.09) / 0.09 : 0;
  const open = 1 - blink;
  ctx.fillStyle = 'rgba(176,122,255,0.35)'; ctx.beginPath(); ctx.ellipse(cx, ey, 13, 9, 0, 0, Math.PI * 2); ctx.fill(); // glow
  ctx.fillStyle = '#e8dcc8'; ctx.beginPath(); ctx.ellipse(cx, ey, 10, 6.5 * open + 0.5, 0, 0, Math.PI * 2); ctx.fill();
  if (open > 0.2) {
    ctx.strokeStyle = 'rgba(150,40,50,0.6)'; ctx.lineWidth = 0.7; // veins in the white
    for (const [a, b] of [[-9, -1], [8, 2], [-7, 3]]) { ctx.beginPath(); ctx.moveTo(cx + a, ey + b); ctx.lineTo(cx + a * 0.6, ey + b * 0.3); ctx.stroke(); }
    const dx = lx - cx, dy = ly - ey, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160);
    const ix = cx + (dx / d) * 4.5 * k, iy = ey + (dy / d) * 2.2 * k;
    ctx.fillStyle = '#7a3ad0'; ctx.beginPath(); ctx.arc(ix, iy, 4.2 * Math.min(1, open * 1.4), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9a0ff'; ctx.beginPath(); ctx.arc(ix, iy, 2.6 * Math.min(1, open * 1.4), 0, Math.PI * 2); ctx.fill();
    P(ctx, ix - 0.5, iy - 2.5 * open, 1, Math.max(1, 5 * open), '#07040c'); // slit pupil
    P(ctx, ix + 1.5, iy - 1.5, 1, 1, '#ffffff');
  }
  ctx.strokeStyle = '#0a0610'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(cx, ey, 10, 6.5 * open + 0.5, 0, 0, Math.PI * 2); ctx.stroke();
  // it weeps something black
  for (let i = 0; i < 3; i++) { const ph = (t * 0.5 + i / 3) % 1; P(ctx, cx - 4 + i * 4, ey + 6 + ph * 40, 1, 2 + ph * 2, `rgba(12,6,20,${0.9 - ph * 0.7})`); }
  // shards circling it, bobbing in and out of sight behind the slab
  for (let i = 0; i < 5; i++) {
    const a = t * 0.6 + (i / 5) * Math.PI * 2, r = 26 + Math.sin(t + i) * 3;
    const sx = cx + Math.cos(a) * r, sy = base - 62 + Math.sin(a) * 9 + Math.sin(t * 2 + i) * 4;
    const behind = Math.sin(a) < 0;
    ctx.globalAlpha = behind ? 0.45 : 1;
    ctx.fillStyle = '#1a1224'; ctx.beginPath(); ctx.moveTo(sx, sy - 5); ctx.lineTo(sx + 3, sy + 2); ctx.lineTo(sx - 3, sy + 3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#a070ee'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // at night: motes rising from the cracks
  for (let i = 0; i < 6; i++) { const ph = (t * 0.25 + rnd(i)) % 1; P(ctx, cx + (rnd(i + 11) - 0.5) * 30, base - 20 - ph * 90, 1, 1, `rgba(200,160,255,${(1 - ph) * (0.4 + night * 0.5)})`); }
  void top;
  ctx.restore();
}

// Rift Records: a board of black wood with violet runes
export function drawRiftBoard(ctx, x, bottom, t) {
  const cx = x + 32;
  ctx.fillStyle = 'rgba(10,6,20,0.35)'; ctx.beginPath(); ctx.ellipse(cx, bottom - 3, 28, 5, 0, 0, Math.PI * 2); ctx.fill();
  P(ctx, x + 8, bottom - 54, 5, 52, '#241a2c'); P(ctx, x + 51, bottom - 54, 5, 52, '#241a2c');
  P(ctx, x + 3, bottom - 58, 58, 38, '#2e2238'); P(ctx, x + 3, bottom - 58, 58, 2, '#4a3a5a');
  for (let i = 0; i < 4; i++) P(ctx, x + 3, bottom - 54 + i * 9, 58, 1, '#241a2e');
  // a torn parchment list with glowing names
  P(ctx, x + 9, bottom - 53, 46, 28, '#d8ccb4');
  for (let k = 0; k < 6; k++) P(ctx, x + 12, bottom - 49 + k * 4, 30 - ((k * 7) % 10), 1, k === 0 ? '#7a3ad0' : 'rgba(60,40,70,0.7)');
  // the eye sigil on top
  const g = 0.5 + 0.5 * Math.sin(t * 2);
  ctx.fillStyle = `rgba(176,122,255,${0.3 + g * 0.4})`; ctx.beginPath(); ctx.ellipse(cx, bottom - 63, 9, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8dcc8'; ctx.beginPath(); ctx.ellipse(cx, bottom - 63, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
  P(ctx, cx - 1, bottom - 65, 2, 4, '#5a2aa0');
}

// Inside a rift: the ring of light that shrinks, and the lantern you defend (world space)
export function drawRiftWorld(ctx, st, t) {
  if (!st || st.phase !== 'floor') return;
  const cx = st.c[0] * 32 + 16, cy = st.c[1] * 32 + 16;
  if (st.ring != null) {
    const r = st.ring * 32;
    ctx.save();
    // everything outside the light goes dark
    ctx.fillStyle = 'rgba(8,0,18,0.55)';
    ctx.beginPath(); ctx.rect(cx - 1400, cy - 1400, 2800, 2800); ctx.ellipse(cx, cy, r, r * 0.92, 0, 0, Math.PI * 2, true); ctx.fill('evenodd');
    ctx.strokeStyle = `rgba(255,220,140,${0.55 + 0.25 * Math.sin(t * 6)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.92, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,140,0.06)'; ctx.fill();
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2 + t * 0.3; P(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.92, 2, 2, '#ffe9b0'); }
    ctx.restore();
  }
  if (st.lantern != null) {
    const hp = st.lantern / 100, fl = 0.9 + Math.sin(t * 9) * 0.05 + Math.sin(t * 23) * 0.05;
    ctx.save();
    const gl = ctx.createRadialGradient(cx, cy - 20, 2, cx, cy - 20, 90 * fl * (0.4 + hp * 0.6));
    gl.addColorStop(0, `rgba(255,210,120,${0.45 * hp + 0.1})`); gl.addColorStop(1, 'rgba(255,210,120,0)');
    ctx.fillStyle = gl; ctx.fillRect(cx - 100, cy - 120, 200, 200);
    // a big iron lantern on a short post, its flame shrinking as it's hurt
    P(ctx, cx - 14, cy - 2, 28, 5, '#2a2030'); P(ctx, cx - 3, cy - 30, 6, 29, '#2a2030'); P(ctx, cx - 1, cy - 30, 2, 29, '#3e3048');
    P(ctx, cx - 16, cy - 62, 32, 34, '#3a2e44'); P(ctx, cx - 13, cy - 59, 26, 28, `rgba(255,${170 + hp * 70},${80 + hp * 70},${0.55 + hp * 0.45})`);
    P(ctx, cx - 20, cy - 66, 40, 5, '#4a3a56'); P(ctx, cx - 8, cy - 72, 16, 6, '#4a3a56');
    const fh = 5 + 12 * hp * fl; P(ctx, cx - 3, cy - 34 - fh, 6, fh, '#fff2c0'); P(ctx, cx - 1, cy - 36 - fh, 2, 4, '#ffffff');
    // its health above it
    P(ctx, cx - 26, cy - 82, 52, 7, '#1a1020'); P(ctx, cx - 25, cy - 81, Math.round(50 * hp), 5, hp > 0.35 ? '#ffd27a' : '#ff6a4a');
    ctx.restore();
  }
  if (st.thief) { // a golden glimmer trails the thief
    for (let i = 0; i < 4; i++) P(ctx, st.thief[0] + (rnd(i + Math.floor(t * 10)) - 0.5) * 20, st.thief[1] - 30 - rnd(i + 5 + Math.floor(t * 10)) * 20, 2, 2, '#ffd23f');
  }
}

// screen-space: the dream's dark edges and drifting motes
export function drawRiftOverlay(ctx, w, h, t) {
  ctx.save();
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.7);
  // a slow heartbeat squeezes the dark in
  const beat = (t % 1.6) < 0.12 || ((t % 1.6) > 0.24 && (t % 1.6) < 0.34) ? 1 : 0;
  g.addColorStop(0, 'rgba(40,10,70,0)'); g.addColorStop(0.6, `rgba(20,4,36,${0.35 + beat * 0.08})`); g.addColorStop(1, `rgba(6,0,14,${0.9 + beat * 0.05})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(60,20,110,0.12)'; ctx.fillRect(0, 0, w, h);
  // grain
  const fr = Math.floor(t * 12);
  for (let i = 0; i < 160; i++) P(ctx, rnd(i + fr * 7.3) * w, rnd(i * 3.1 + fr) * h, 1, 1, rnd(i + fr) > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)');
  for (let i = 0; i < 40; i++) { const ph = (t * 0.03 + rnd(i)) % 1; P(ctx, rnd(i + 50) * w, h - ph * h, 2, 2, `rgba(200,160,255,${0.15 + 0.25 * Math.sin(t + i)})`); }
  ctx.restore();
}

// ── the arena itself: gloom under and around the fight ─────────────────────────────────────────
const RR = 13 * 32; // arena radius in px
const candleSpots = (cx, cy) => Array.from({ length: 8 }, (_, k) => { const a = ((k + 0.5) / 8) * Math.PI * 2; return [cx + Math.cos(a) * (RR - 64), cy + Math.sin(a) * (RR - 64)]; });

// on the floor, under everyone: a dead sigil, cracks that breathe violet, stains, fog and
// shadow-fingers creeping in from the void, drowned dream-furniture drifting out there
export function drawRiftFloor(ctx, c, t) {
  const cx = c[0] * 32 + 16, cy = c[1] * 32 + 16;
  ctx.save();
  // the floor darkens towards the edge
  const fg = ctx.createRadialGradient(cx, cy, 40, cx, cy, RR + 20);
  fg.addColorStop(0, 'rgba(24,6,40,0.42)'); fg.addColorStop(0.7, 'rgba(14,4,24,0.6)'); fg.addColorStop(1, 'rgba(6,0,12,0.9)');
  ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(cx, cy, RR + 20, 0, Math.PI * 2); ctx.fill();
  // old stains
  for (let i = 0; i < 9; i++) { const a = rnd(i + 900) * Math.PI * 2, d = 80 + rnd(i + 950) * (RR - 140), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, r = 10 + rnd(i + 990) * 14; ctx.fillStyle = 'rgba(50,4,18,0.35)'; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill(); for (let k = 0; k < 4; k++) P(ctx, x + (rnd(i * 9 + k) - 0.5) * r * 3, y + (rnd(i * 7 + k) - 0.5) * r * 1.6, 3, 2, 'rgba(50,4,18,0.35)'); }
  // cracks from the middle outwards, glowing faintly in a slow breath
  const breath = 0.35 + 0.3 * Math.sin(t * 0.9);
  for (let i = 0; i < 7; i++) {
    let a = (i / 7) * Math.PI * 2 + rnd(i) * 0.6, x = cx + Math.cos(a) * 70, y = cy + Math.sin(a) * 70;
    ctx.beginPath(); ctx.moveTo(x, y);
    const n = 5 + Math.floor(rnd(i + 30) * 5);
    for (let s = 0; s < n; s++) { a += (rnd(i * 17 + s) - 0.5) * 1.3; const L = 10 + rnd(i * 31 + s) * 18; x += Math.cos(a) * L; y += Math.sin(a) * L; ctx.lineTo(x, y); }
    ctx.strokeStyle = 'rgba(5,1,10,0.8)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = `rgba(150,80,255,${breath * 0.55})`; ctx.lineWidth = 1; ctx.stroke();
  }
  // the sigil: two rings, runes, and a shut eye in the middle that almost opens
  ctx.strokeStyle = `rgba(120,50,200,${0.22 + breath * 0.2})`; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(cx, cy, 150, 138, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx, cy, 176, 162, 0, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2 - t * 0.05; const x = cx + Math.cos(a) * 163, y = cy + Math.sin(a) * 150; P(ctx, x - 2, y - 3, 2 + (i % 3), 6 - (i % 2) * 2, `rgba(150,80,240,${0.25 + breath * 0.25})`); }
  const open = Math.max(0, Math.sin(t * 0.35)) ** 6; // every so often it starts to open…
  ctx.beginPath(); ctx.ellipse(cx, cy, 46, 4 + open * 20, 0, 0, Math.PI * 2); ctx.stroke();
  if (open > 0.15) { ctx.fillStyle = `rgba(200,30,60,${open * 0.6})`; ctx.beginPath(); ctx.arc(cx, cy, 8 * open + 2, 0, Math.PI * 2); ctx.fill(); }
  // fog rolling in over the rim
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + Math.sin(t * 0.2 + i) * 0.15, d = RR - 10 + Math.sin(t * 0.5 + i * 2) * 22;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, r = 70 + rnd(i + 60) * 40;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(10,2,18,0.6)'); g.addColorStop(1, 'rgba(10,2,18,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // shadow fingers reaching in from the edge, one grasping hand at a time
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd(i + 70), reach = 30 + 40 * (0.5 + 0.5 * Math.sin(t * 0.6 + i * 1.7));
    ctx.strokeStyle = 'rgba(4,0,8,0.75)'; ctx.lineWidth = 4; ctx.beginPath();
    for (let s = 0; s <= 8; s++) { const d = RR + 10 - (reach * s) / 8, w = Math.sin(s * 1.3 + t * 2 + i) * 6; const x = cx + Math.cos(a) * d - Math.sin(a) * w, y = cy + Math.sin(a) * d + Math.cos(a) * w; s ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
  }
  const hk = Math.floor(t / 5), hp = (t / 5) % 1, ha = rnd(hk + 400) * Math.PI * 2; // the hand
  if (hp < 0.8) {
    const rise = Math.sin((hp / 0.8) * Math.PI), hx = cx + Math.cos(ha) * (RR - 30), hy = cy + Math.sin(ha) * (RR - 30);
    P(ctx, hx - 7, hy - 10 * rise, 14, 10 * rise, '#05000a');
    for (let f = 0; f < 4; f++) P(ctx, hx - 7 + f * 4, hy - (10 + 8 + (f === 1 || f === 2 ? 4 : 0)) * rise, 3, (8 + (f === 1 || f === 2 ? 4 : 0)) * rise, '#05000a');
    P(ctx, hx + 7, hy - 12 * rise, 3, 6 * rise, '#05000a');
  }
  // things that fell out of someone's dream, drifting in the void
  const junk = ['door', 'chair', 'bed', 'clock', 'door', 'chair', 'frame'];
  for (let i = 0; i < junk.length; i++) {
    const a = (i / junk.length) * Math.PI * 2 + t * 0.015 + rnd(i + 80), d = RR + 160 + rnd(i + 81) * 150;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d + Math.sin(t * 0.7 + i) * 8;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 0.3 + i) * 0.5 + i);
    const D = '#1c1228', E = '#332444';
    if (junk[i] === 'door') { P(ctx, -14, -26, 28, 52, E); P(ctx, -12, -24, 24, 48, D); P(ctx, 6, 0, 3, 3, '#6a5a3a'); }
    else if (junk[i] === 'chair') { P(ctx, -10, -24, 4, 40, E); P(ctx, -10, -2, 22, 4, E); P(ctx, 8, -2, 4, 18, E); P(ctx, -8, -20, 4, 14, D); }
    else if (junk[i] === 'bed') { P(ctx, -30, -6, 60, 14, E); P(ctx, -28, -10, 56, 6, '#3a2a4a'); P(ctx, -32, -18, 5, 30, E); P(ctx, 27, -10, 5, 22, E); }
    else if (junk[i] === 'clock') { ctx.fillStyle = E; ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = D; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#6a5a7a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(-t * 3) * 9, Math.sin(-t * 3) * 9); ctx.moveTo(0, 0); ctx.lineTo(0, -6); ctx.stroke(); }
    else { P(ctx, -16, -20, 32, 40, '#4a3a2a'); P(ctx, -12, -16, 24, 32, '#0a0610'); P(ctx, -4, -8, 8, 8, '#1a1020'); }
    ctx.restore();
  }
  // candle clusters between the pillars
  for (const [x, y] of candleSpots(cx, cy)) for (let k = 0; k < 3; k++) { const h = 8 + k * 4; P(ctx, x - 8 + k * 6, y - h, 4, h, '#b8ac98'); P(ctx, x - 8 + k * 6, y - h, 4, 1, '#d8ccb8'); P(ctx, x - 9 + k * 6, y, 6, 2, '#8a8070'); }
  ctx.restore();
}

// the candles' cold light
export function riftLights(c, st) {
  const cx = c[0] * 32 + 16, cy = c[1] * 32 + 16;
  const out = candleSpots(cx, cy).map(([x, y], i) => ({ x, y: y - 14, r: 2.4 * 32, c: '#8a78ff', night: false, fire: true, seed: 40 + i }));
  if (st?.ring != null && st.phase === 'floor') out.push({ x: cx, y: cy, r: st.ring * 32 * 1.1, c: '#6a5a90', night: false, fire: false, seed: 0 });
  return out;
}

// on top of the dark: the flames, and eyes out in the void that open, look, blink and close
export function drawRiftGlow(ctx, c, t, lx, ly) {
  const cx = c[0] * 32 + 16, cy = c[1] * 32 + 16;
  ctx.save();
  candleSpots(cx, cy).forEach(([x, y], i) => { for (let k = 0; k < 3; k++) { const h = 8 + k * 4, f = 3 + Math.sin(t * 11 + i * 3 + k) * 1.2; P(ctx, x - 7 + k * 6, y - h - f - 1, 2, f, '#b8c8ff'); P(ctx, x - 7 + k * 6, y - h - 2, 2, 2, '#ffffff'); } });
  for (let i = 0; i < 9; i++) {
    const vis = Math.sin(t * 0.25 + i * 2.1); if (vis < 0.35) continue;
    const a = rnd(i + 200) * Math.PI * 2 + Math.floor(t * 0.25 / Math.PI + i) * 0.7, d = RR + 70 + rnd(i + 210) * 170;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    const blink = (t * 0.7 + rnd(i + 220) * 9) % 4 < 0.15 ? 0.2 : 1, al = Math.min(1, (vis - 0.35) * 4);
    const big = 2 + (i % 3 === 0 ? 1 : 0), col = i % 4 === 0 ? '255,60,60' : '255,210,90';
    const lookX = lx != null ? Math.sign(lx - x) * big : 0;
    for (const s of [-1, 1]) { P(ctx, x + s * 7 * big - 3 * big, y - 2 * big * blink, 6 * big, 4 * big * blink, `rgba(${col},${al * 0.9})`); P(ctx, x + s * 7 * big - big + lookX, y - big * blink, 2 * big, 2 * big * blink, `rgba(10,0,0,${al})`); }
  }
  ctx.restore();
}
