// Pixel-art flames, generated once: value noise rising through a flame-shaped mask,
// quantised into a small fiery palette, a few frames per sheet. Drawn without smoothing so
// they sit right next to the LPC art.
const W = 14, H = 26, FRAMES = 8;
const PALETTES = {
  fire: ['#5a0c08', '#a8200c', '#e2501a', '#ff9a2e', '#ffd75a', '#fff6d0'],
  holy: ['#7a3a08', '#c8761a', '#f0b23a', '#ffd96a', '#fff0a8', '#ffffff'],
};
const sheets = {};

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function build(kind) {
  const pal = PALETTES[kind].map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  const c = document.createElement('canvas'); c.width = W * FRAMES; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W * FRAMES, H);
  for (let f = 0; f < FRAMES; f++) {
    const rise = (f / FRAMES) * 8; // the noise scrolls upward and loops
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const up = 1 - y / (H - 1); // 0 at the base, 1 at the tip
      const half = (W / 2 - 0.5) * Math.pow(1 - up, 0.7) * (0.85 + 0.15 * Math.sin(up * 5 + f));
      const dx = Math.abs(x - (W - 1) / 2 + Math.sin(up * 4 + f * 0.8) * up * 1.6);
      if (dx > half + 0.5) continue;
      const n = 0.6 * noise(x * 0.45, (y + rise * 3) * 0.32, 7) + 0.4 * noise(x * 0.9, (y + rise * 3) * 0.7, 13);
      const core = 1 - dx / (half + 0.5);
      const v = core * 0.75 + n * 0.55 - up * 0.55;
      if (v < 0.18) continue;
      const k = Math.min(pal.length - 1, Math.floor((v - 0.18) / 0.15));
      const i = (y * W * FRAMES + f * W + x) * 4;
      img.data[i] = pal[k][0]; img.data[i + 1] = pal[k][1]; img.data[i + 2] = pal[k][2]; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// draw one flame with its base at (x, y); t drives the animation, seed offsets it
export function drawFlame(ctx, kind, x, y, t, seed = 0, scale = 1, alpha = 1) {
  const sh = (sheets[kind] ||= build(kind));
  const f = Math.floor(t * 12 + seed * 7.3) % FRAMES;
  const w = Math.round(W * scale), h = Math.round(H * scale);
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = alpha;
  ctx.drawImage(sh, ((f + FRAMES) % FRAMES) * W, 0, W, H, Math.round(x - w / 2), Math.round(y - h), w, h);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = prev;
}
