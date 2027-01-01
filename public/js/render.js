import { drawSkillFx } from './skillfx.js';
import { CLASSES } from '/shared/classes.js';
import { CHAMPS } from '/shared/spells.js';
import { EL_ICON } from '/shared/elements.js';
import { TILE, CHUNK, OBJ_BY_ID, T, MAX_STAMP_W, MAX_STAMP_H, occupiedOffsets, CREEPS } from '/shared/catalog.js';
import { CHUNK_PX } from './chunks.js';
import { drawObject, drawCharacter, drawCreep, objectGhost, terrainIcon, sheets } from './sprites.js';
import TERRAIN_LAYOUT from '/shared/terrain.gen.js';
import { drawVael, vaelLight, drawMoth, drawShrine, shrineLights, drawBanner, drawWell, wellLight, drawArenaBoard, drawNewsBoard } from './vael.js';
import { drawDrowned, riseOf } from './horrors.js';
import { drawCritter } from './critters.js';
import { drawRiftstone, drawRiftBoard, drawRiftWorld, drawRiftOverlay, drawRiftFloor, drawRiftGlow, riftLights } from './rift.js';
const GLOW_COLORS = { fire: '#ff8a3c', frost: '#7fe7ff', shock: '#fff27a', poison: '#7cff5a', shadow: '#b07aff', holy: '#ffd23f' };

function rand(a, b) { return a + Math.random() * (b - a); }

// Animated water: a few pre-rendered 64×64 frames used as a repeating pattern.
function makeWaterFrames() {
  const frames = [];
  for (let f = 0; f < 8; f++) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const img = g.createImageData(64, 64);
    const ph = (f / 8) * Math.PI * 2;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      // thin wavy crests that drift and shimmer
      const bend = Math.sin((x / 64) * Math.PI * 4 + ph) * 1.6 + Math.sin((x / 64) * Math.PI * 2 - ph) * 1.2;
      const band = Math.sin(((y + bend) / 64) * Math.PI * 10);
      const flick = Math.sin((x / 64) * Math.PI * 6 + (y / 64) * Math.PI * 8 - ph * 2);
      let col = [74, 156, 222];
      if (band > 0.96 && flick > -0.2) col = [176, 222, 250];
      else if (band > 0.86 && flick > 0.1) col = [118, 190, 240];
      else if (band < -0.9) col = [66, 144, 212];
      const i = (y * 64 + x) * 4;
      img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    frames.push(c);
  }
  return frames;
}

function glow(color, size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, color);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.water = makeWaterFrames();
    this.cam = { x: 0, y: 0 };
    this.zoomPref = null;
    this.time = 0;
    this.light = document.createElement('canvas');
    this.lctx = this.light.getContext('2d');
    this.glows = new Map();
    this.particles = [];
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  // the soft round hole a light punches in the night (drawn with destination-out)
  holeSprite(soft) {
    const key = soft ? 'soft' : 'hard';
    (this.holes ||= {});
    if (this.holes[key]) return this.holes[key];
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, `rgba(0,0,0,${soft ? 0.5 : 0.95})`);
    gr.addColorStop(0.45, `rgba(0,0,0,${soft ? 0.25 : 0.55})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return (this.holes[key] = c);
  }

  glowSprite(color) {
    let g = this.glows.get(color);
    if (!g) { g = glow(color); this.glows.set(color, g); }
    return g;
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.w = innerWidth;
    this.h = innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    // integer pixel scale (device pixels per world pixel) keeps pixel art crisp
    const auto = Math.max(1, Math.round((this.h * this.dpr) / (TILE * 15)));
    this.scale = this.zoomPref ? Math.max(1, Math.min(8, this.zoomPref)) : auto;
    this.light.width = Math.ceil(this.canvas.width / 4);
    this.light.height = Math.ceil(this.canvas.height / 4);
  }

  zoom(delta) {
    this.zoomPref = Math.max(1, Math.min(6, (this.zoomPref || this.scale) + delta));
    this.resize();
  }

  // world units visible
  get viewW() { return this.canvas.width / this.scale; }
  get viewH() { return this.canvas.height / this.scale; }

  follow(x, y, dt, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 8);
    this.cam.x += (x - this.cam.x) * k;
    this.cam.y += (y - this.cam.y) * k;
  }

  // top-left of the view in world px, snapped to the device pixel grid
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt || 0, a); }

  origin() {
    const s = this.scale;
    const k = this.shakeAmt || 0;
    const sx = k ? (Math.random() - 0.5) * k : 0, sy = k ? (Math.random() - 0.5) * k : 0;
    return {
      x: Math.round((this.cam.x - this.viewW / 2 + sx) * s) / s,
      y: Math.round((this.cam.y - this.viewH / 2 + sy) * s) / s,
    };
  }

  screenToWorld(sx, sy) {
    const o = this.origin();
    return { x: o.x + (sx * this.dpr) / this.scale, y: o.y + (sy * this.dpr) / this.scale };
  }

  worldToScreen(x, y) {
    const o = this.origin();
    return { x: ((x - o.x) * this.scale) / this.dpr, y: ((y - o.y) * this.scale) / this.dpr };
  }

  // ---- frame -------------------------------------------------------------
  draw(scene, dt) {
    dt = Math.max(0, Math.min(0.1, dt || 0));
    this.time += dt;
    if (this.shakeAmt) { this.shakeAmt *= Math.exp(-dt * 14); if (this.shakeAmt < 0.3) this.shakeAmt = 0; }
    const { ctx, scale } = this;
    const world = scene.world;
    const o = this.origin();
    const vw = this.viewW, vh = this.viewH;
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(scale, 0, 0, scale, -o.x * scale, -o.y * scale);

    // 1. water everywhere (land covers it): LPC water texture + drifting shimmer
    if (!this.waterTex && sheets.terrain) {
      const w = TERRAIN_LAYOUT.water;
      const c = document.createElement('canvas');
      c.width = 96; c.height = 32;
      c.getContext('2d').drawImage(sheets.terrain, w.x, w.y, 96, 32, 0, 0, 96, 32);
      this.waterTex = ctx.createPattern(c, 'repeat');
      this.shimmer = this.water.map((f) => ctx.createPattern(f, 'repeat'));
    }
    if (this.waterTex) {
      const drift = (this.time * 5) % 96;
      ctx.save();
      ctx.translate(drift, 0);
      ctx.fillStyle = this.waterTex;
      ctx.fillRect(o.x - drift - 96, o.y - 64, vw + 192, vh + 128);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.globalCompositeOperation = 'lighter';
      const sd = (this.time * 9) % 64;
      ctx.translate(-sd, sd * 0.3);
      ctx.fillStyle = this.shimmer[Math.floor(this.time * 4) % this.shimmer.length];
      ctx.fillRect(o.x + sd - 64, o.y - sd * 0.3 - 64, vw + 128, vh + 128);
      ctx.restore();
    }

    // 2. terrain chunks
    const cx0 = Math.floor(o.x / CHUNK_PX), cy0 = Math.floor(o.y / CHUNK_PX);
    const cx1 = Math.floor((o.x + vw) / CHUNK_PX), cy1 = Math.floor((o.y + vh) / CHUNK_PX);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = world.chunks.get(`${cx},${cy}`);
      if (!c) { ctx.fillStyle = '#1b2630'; ctx.fillRect(cx * CHUNK_PX, cy * CHUNK_PX, CHUNK_PX, CHUNK_PX); continue; }
      if (c.canvas) ctx.drawImage(c.canvas, cx * CHUNK_PX, cy * CHUNK_PX);
    }

    if (scene.rift?.c) drawRiftFloor(ctx, scene.rift.c, this.time); // the dream's floor: sigil, cracks, fog, fingers
    // water sparkles
    if (!scene.inRift && Math.random() < dt * 30) {
      const x = o.x + Math.random() * vw, y = o.y + Math.random() * vh;
      const g = world.terrain(Math.floor(x / TILE), Math.floor(y / TILE));
      if (g === T.water || g === T.deep) this.particles.push({ kind: 'sparkle', x, y, life: 0.6, max: 0.6 });
    }

    // 3. objects (multi-tile stamps), players and creeps, y-sorted by their base
    const tx0 = Math.floor(o.x / TILE) - MAX_STAMP_W, ty0 = Math.floor(o.y / TILE) - 1;
    const tx1 = Math.ceil((o.x + vw) / TILE) + 1, ty1 = Math.ceil((o.y + vh) / TILE) + MAX_STAMP_H;
    const items = [];
    const lights = [];
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const id = world.object(tx, ty);
        if (!id) continue;
        const def = OBJ_BY_ID[id];
        if (!def) continue;
        // skip stamps entirely outside the view
        if ((tx + def.w) * TILE < o.x || tx * TILE > o.x + vw || (ty + 1) * TILE < o.y || (ty + 1 - def.h) * TILE > o.y + vh) continue;
        items.push({ y: (ty + 1) * TILE - (def.onWater ? 16 : 1), def, tx, ty });
        if (def.custom === 'vael') { const l = vaelLight(tx, ty); if (l) lights.push(l); }
        if (def.custom === 'shrine') lights.push(...shrineLights(tx, ty));
        if (def.custom === 'well') lights.push(wellLight(tx, ty));
        if (def.custom === 'riftstone') lights.push({ x: (tx + 1) * TILE, y: (ty - 1.5) * TILE, r: 4 * TILE, c: '#a070ff', night: false, fire: true, seed: tx });
        if (def.light) {
          const [lx, lu] = def.lightAt || [def.w / 2 - 0.5, def.fire ? 0 : def.h - 1];
          lights.push({ x: (tx + lx) * TILE + 16, y: (ty - lu) * TILE + (def.fire ? 20 : 8), r: def.light[0] * TILE, c: def.light[1], night: !!def.light[2], fire: def.fire || def.flicker, seed: tx * 13 + ty * 7 });
          // homes: warm light spilling out of the door too
          if (def.key === 'cottage' || def.key === 'stonehouse') lights.push({ x: (tx + 1) * TILE + 16, y: (ty - 0.6) * TILE, r: 2.6 * TILE, c: '#ffb050', night: true, fire: true, seed: tx * 7 + ty });
        }
      }
    }
    for (const p of scene.players) items.push({ y: p.y, player: p });
    for (const n of scene.npcs || []) {
      if (n.hidden) continue;
      items.push({ y: n.y, npc: n });
      if (n.lantern) lights.push({ x: n.x + 9, y: n.y - 22, r: 3.4 * TILE, c: '#ffcf7a', night: true, fire: true, seed: n.id }); // the watchman's lantern
    }
    for (const c of scene.creeps || []) items.push({ y: c.y, creep: c });
    for (const k of scene.critters || []) if (k.state !== 'gone' && k.x > o.x - 40 && k.x < o.x + vw + 40 && k.y > o.y - 40 && k.y < o.y + vh + 40) items.push({ y: k.y, critter: k });
    items.sort((a, b) => a.y - b.y);
    const t = this.time;
    for (const it of items) {
      if (it.player) { this.drawPlayer(it.player, scene); continue; }
      if (it.critter) { drawCritter(ctx, it.critter, t); continue; }
      if (it.npc) {
        const n = it.npc;
        if (n.kind === 'moth') { drawMoth(ctx, n.x, n.y, t + n.id, scene.night > 0.6); continue; }
        ctx.fillStyle = 'rgba(30,20,40,0.28)';
        ctx.beginPath(); ctx.ellipse(n.x, n.y + 1, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
        if (n.scale && n.scale !== 1) { ctx.save(); ctx.translate(n.x, n.y); ctx.scale(n.scale, n.scale); drawCharacter(ctx, n.look, 0, 0, { t: t + n.id, face: n.face || 0, moving: !!n.moving }); ctx.restore(); }
        else drawCharacter(ctx, n.look, n.x, n.y, { t: t + n.id, face: n.face || 0, moving: !!n.moving });
        if (n.lantern) { // a little lantern in the hand
          const lx = Math.round(n.x + (n.face === 1 ? -10 : 9)), ly = Math.round(n.y - 24 + Math.sin(t * 6 + n.id) * (n.moving ? 1.5 : 0.4));
          ctx.fillStyle = '#3a2a20'; ctx.fillRect(lx - 3, ly - 6, 6, 2); ctx.fillRect(lx - 1, ly - 8, 2, 2);
          ctx.fillStyle = `rgba(255,214,120,${0.85 + 0.15 * Math.sin(t * 9 + n.id)})`; ctx.fillRect(lx - 2, ly - 4, 4, 5);
          ctx.fillStyle = '#3a2a20'; ctx.fillRect(lx - 3, ly + 1, 6, 1);
        }
        continue;
      }
      if (it.creep && CREEPS[it.creep.kind]?.proc === 'drowned') {
        const c = it.creep;
        ctx.fillStyle = 'rgba(20,30,40,0.35)'; ctx.beginPath(); ctx.ellipse(c.x, c.y, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
        if (c.hit) ctx.filter = 'brightness(2.2)';
        drawDrowned(ctx, c.x, c.y, t + c.id, riseOf(c.id), c.face, c.moving);
        ctx.filter = 'none';
        continue;
      }
      if (it.creep) { const c = it.creep; drawCreep(ctx, c.kind, c.x, c.y, c.face, c.moving, t + c.id, c.hit, c.elite, c.windup, c.angry, c.frozen, c.casting, c.id); continue; }
      const { def, tx, ty } = it;
      if (def.sway) {
        const base = (ty + 1) * TILE;
        const sk = Math.sin(t * 1.4 + tx * 0.7 + ty * 0.3) * 0.02 + (scene.rustle?.get(`${tx},${ty}`) || 0);
        ctx.save();
        ctx.transform(1, 0, sk, 1, -sk * base, 0);
        drawObject(ctx, def, tx, ty, t, world);
        ctx.restore();
      } else if (def.custom === 'vael') drawVael(ctx, tx * TILE, (ty + 1) * TILE, t);
      else if (def.custom === 'shrine') drawShrine(ctx, tx * TILE, (ty + 1) * TILE, t);
      else if (def.custom === 'banner') drawBanner(ctx, tx * TILE, (ty + 1) * TILE, t, tx, ty);
      else if (def.custom === 'well') drawWell(ctx, tx * TILE, (ty + 1) * TILE, t);
      else if (def.custom === 'arenaboard') drawArenaBoard(ctx, tx * TILE, (ty + 1) * TILE, t, tx, ty);
      else if (def.custom === 'newsboard') drawNewsBoard(ctx, tx * TILE, (ty + 1) * TILE, t, tx);
      else if (def.custom === 'riftstone') { const me = scene.players?.find((q) => q.isMe); drawRiftstone(ctx, tx * TILE, (ty + 1) * TILE, t, me ? me.x : tx * TILE, me ? me.y - 30 : ty * TILE, scene.night || 0); }
      else if (def.custom === 'riftboard') drawRiftBoard(ctx, tx * TILE, (ty + 1) * TILE, t);
      else drawObject(ctx, def, tx, ty, t, world);
      // chimney smoke curling up from homes
      if ((def.key === 'cottage' || def.key === 'stonehouse') && Math.random() < dt * 1.6) this.particles.push({ kind: 'smoke', x: (tx + 1.5) * TILE + rand(-3, 3), y: (ty - 5.2) * TILE, life: rand(3, 5), max: 5, seed: Math.random() * 10 });
      if ((def.fire || def.flicker) && Math.random() < dt * 10) {
        const [lx, lu] = def.lightAt || [def.w / 2 - 0.5, def.fire ? 0 : def.h - 1];
        this.particles.push({ kind: 'spark', x: (tx + lx) * TILE + rand(10, 22), y: (ty - lu) * TILE + (def.fire ? 14 : 4), vx: rand(-8, 8), vy: rand(-40, -20), life: rand(0.5, 1), max: 1 });
      }
    }

    // particles (world space)
    this.updateParticles(dt, scene);
    if (scene.fx) this.drawFx(scene, dt);

    if (scene.rain > 0.01) this.drawRain(scene, o, dt);

    // build overlays
    if (scene.build) this.drawBuild(scene, o);
    if (scene.rift) drawRiftWorld(ctx, scene.rift, t); // the ring of light, the lantern

    // 4. lighting
    this.drawAtmosphereWorld(scene, o, dt);
    if (scene.wfx) for (const l of scene.wfx.lights()) lights.push(l);
    if (scene.rift?.c) lights.push(...riftLights(scene.rift.c, scene.rift));
    if (scene.rift?.lantern != null && scene.rift.phase === 'floor') lights.push({ x: scene.rift.c[0] * TILE + 16, y: scene.rift.c[1] * TILE - 60, r: (2.5 + 3.5 * scene.rift.lantern / 100) * TILE, c: '#ffb060', night: false, fire: true, seed: 7 });
    this.drawLighting(scene, lights, o);
    if (scene.rift?.c) drawRiftGlow(ctx, scene.rift.c, t, scene.me?.x, scene.me?.y);
    // Moth watches the run from inside the ring of stones (with a word at each floor), above the dark
    this.riftMoth = scene.rift?.c ? { x: (scene.rift.c[0] - 8) * TILE + 16, y: (scene.rift.c[1] + 1) * TILE } : null;
    if (this.riftMoth) drawMoth(ctx, this.riftMoth.x, this.riftMoth.y, t, false);
    // spell effects glow on top of the night
    if (scene.wfx) scene.wfx.draw(this, ctx, dt, scene);

    // 5. screen-space text: names, bubbles, signs
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (scene.inRift) drawRiftOverlay(ctx, this.canvas.width / this.dpr, this.canvas.height / this.dpr, t);
    if (this.riftMoth && scene.mothSay && performance.now() - scene.mothSay.at < 4500) { const s = this.worldToScreen(this.riftMoth.x, this.riftMoth.y - 34); this.drawBubble(s.x, s.y, scene.mothSay.text, (performance.now() - scene.mothSay.at) / 1000, false); }
    this.drawGrade(scene);
    for (const p of scene.players) this.drawLabels(p);
    for (const c of scene.creeps || []) this.drawCreepPlate(c);
    for (const n of scene.npcs || []) if (!n.hidden) this.drawNpcPlate(n);
    if (scene.fx) this.drawFloaters(scene.fx.floaters, dt);
    if (scene.markers) this.drawMarkers(scene.markers, scene.npcs);
    if (scene.signPopup) this.drawSign(scene.signPopup);
    if (scene.hint) this.drawHint(scene.hint);
  }

  drawPlayer(p, scene) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(30,20,40,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 1, 11, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (p.dead) {
      ctx.globalAlpha = 0.75;
      drawCharacter(ctx, p.look, p.x, p.y, { anim: 'hurt', t: 1, face: 0, moving: false });
      ctx.globalAlpha = 1;
      return;
    }
    // the character itself shows what's afflicting it (filters are baked per variant, so this stays cheap)
    const tm = this.time;
    let filter = 'none';
    if (p.flash) filter = 'brightness(2.4)';
    else if (p.frozenSt) filter = 'grayscale(1) sepia(1) hue-rotate(160deg) saturate(3) brightness(1.25)';
    else if (p.shock && Math.floor(tm * 12) % 3 === 0) filter = 'brightness(1.9) saturate(0.4)';
    else if (p.burn) filter = Math.floor(tm * 8) % 2 ? 'sepia(0.7) saturate(2.6) hue-rotate(-25deg) brightness(1.15)' : 'sepia(0.5) saturate(2) hue-rotate(-15deg) brightness(1.05)';
    else if (p.poison) filter = 'sepia(0.6) saturate(2.2) hue-rotate(50deg)';
    else if (p.chill) filter = 'sepia(0.4) saturate(1.6) hue-rotate(160deg) brightness(1.1)';
    else if (p.curse) filter = 'sepia(0.5) saturate(1.8) hue-rotate(220deg) brightness(0.8)';
    else if (p.silence) filter = 'grayscale(0.7) brightness(0.95)';
    const still = p.frozenSt; // frozen solid: no animation
    const jit = p.shock && Math.random() < 0.3 ? (Math.random() - 0.5) * 2 : 0;
    // blinking (Mage): a burst of light where you vanished and where you appear
    if (p.blinkAt && performance.now() - p.blinkAt < 520) {
      const k = (performance.now() - p.blinkAt) / 520, bf = p.blinkFrom;
      for (const [bx, by] of [[bf?.x, bf?.y], [p.x, p.y]]) {
        if (bx == null) continue;
        const a = 1 - k;
        ctx.save();
        ctx.globalAlpha = 0.55 * a; ctx.fillStyle = '#e9dcff'; ctx.fillRect(Math.round(bx - 5 + k * 4), Math.round(by - 64), Math.round(10 - k * 8), 64); // a column of light
        ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = '#b48cff'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(bx, by - 2, 8 + k * 26, 3 + k * 9, 0, 0, Math.PI * 2); ctx.stroke(); // a ring on the ground
        ctx.fillStyle = '#ffffff';
        for (let i = 0; i < 10; i++) { const an = i * 0.628 + k * 3; const rr = 6 + k * 30; ctx.fillRect(Math.round(bx + Math.cos(an) * rr) - 1, Math.round(by - 26 + Math.sin(an) * rr * 0.9) - 1, 3, 3); }
        ctx.restore();
      }
      if (k < 0.3) ctx.globalAlpha = 0.3 + k * 2.3; // fading back in
    }
    // dashing: a trail of fading afterimages and a puff of dust where it started
    const trails = (this.dashTrails ||= new Map()), key = p.id ?? (p.isMe ? 'me' : p.name);
    const since = p.dashAt ? performance.now() - p.dashAt : 1e9;
    let tr = trails.get(key);
    if (since < 240) {
      if (!tr || tr.at !== p.dashAt) { tr = { at: p.dashAt, pts: [] }; trails.set(key, tr); for (let k = 0; k < 7; k++) this.particles.push({ kind: 'dust', x: p.x + rand(-9, 9), y: p.y + rand(-2, 2), life: 0.5, max: 0.5 }); }
      tr.pts.push({ x: p.x, y: p.y, face: p.face, t: performance.now() });
    }
    if (tr) {
      const nowT = performance.now();
      tr.pts = tr.pts.filter((q) => nowT - q.t < 260);
      if (!tr.pts.length && since > 300) trails.delete(key);
      for (const q of tr.pts) {
        if (Math.hypot(q.x - p.x, q.y - p.y) < 6) continue;
        ctx.globalAlpha = 0.45 * (1 - (nowT - q.t) / 260);
        drawCharacter(ctx, p.look, q.x, q.y, { t: 0, face: q.face, moving: true, filter: 'brightness(1.7) saturate(0.2) sepia(0.3) hue-rotate(170deg)' });
      }
      ctx.globalAlpha = 1;
    }
    drawCharacter(ctx, p.look, p.x + jit, p.y, { anim: still ? null : p.anim, t: still ? 0 : p.animT, face: p.face, moving: still ? false : p.moving, filter });
    ctx.globalAlpha = 1;
    if (p.look?.weaponGlow) this.drawWeaponGlow(ctx, p);
    if (p.moving && Math.random() < 0.15) this.particles.push({ kind: 'dust', x: p.x + rand(-5, 5), y: p.y, life: 0.4, max: 0.4 });
  }

  drawLabels(p) {
    const ctx = this.ctx;
    const s = this.worldToScreen(p.x, p.y - 52);
    const fs = Math.max(11, Math.round(this.scale / this.dpr * 3.4));
    ctx.font = `600 ${fs}px Nunito, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    if (!p.isMe || p.bubble) {
      const label = (p.cls ? `${CLASSES[p.cls].icon} ` : '') + p.name + (p.title ? ` the ${p.title}` : '') + (p.guest ? ' ·' : '');
      // other players get a small level badge to the left of their name
      const badge = !p.isMe && p.level ? String(p.level) : '';
      const lw = ctx.measureText(label).width;
      ctx.save();
      ctx.font = `800 ${Math.round(fs * 0.78)}px Nunito, system-ui, sans-serif`;
      const bw = badge ? Math.max(fs * 1.25, ctx.measureText(badge).width + fs * 0.6) : 0, bh = Math.round(fs * 1.05);
      ctx.restore();
      const gap = badge ? 4 : 0, lx = s.x + (bw + gap) / 2; // centre badge + name together over the head
      if (badge) {
        const bx = lx - lw / 2 - gap - bw, by = s.y - 2 - bh + Math.round(fs * 0.08);
        ctx.fillStyle = 'rgba(30,20,40,0.82)';
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,215,107,0.85)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.save();
        ctx.font = `800 ${Math.round(fs * 0.78)}px Nunito, system-ui, sans-serif`;
        ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffd76b';
        ctx.fillText(badge, bx + bw / 2, by + bh / 2 + 0.5);
        ctx.restore();
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(30,20,40,0.75)';
      ctx.strokeText(label, lx, s.y - 2);
      ctx.fillStyle = p.party ? '#8cff8a' : p.admin ? '#ffd76b' : p.guest ? '#dfe8f0' : '#ffffff';
      ctx.fillText(label, lx, s.y - 2);
      if (!p.isMe && p.hp != null && p.hp < 100) {
        ctx.fillStyle = 'rgba(30,20,40,0.8)'; ctx.fillRect(s.x - 21, s.y + 1, 42, 6);
        ctx.fillStyle = p.hp > 50 ? '#5fe06a' : p.hp > 25 ? '#ffd23f' : '#ff5d5d'; ctx.fillRect(s.x - 20, s.y + 2, 40 * p.hp / 100, 4);
      }
    }
    if (p.bubble) this.drawBubble(s.x, s.y - fs - 6, p.bubble.text, p.bubble.age, p.bubble.action);
    if (p.emote) this.drawEmote(s.x, s.y - fs - 8, p.emote);
  }

  drawBubble(x, y, text, age, action) {
    const ctx = this.ctx;
    const alpha = Math.min(1, (7 - age) / 0.6, age / 0.12);
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${action ? 'italic ' : ''}600 14px Nunito, system-ui, sans-serif`;
    const lines = wrap(ctx, text, 220);
    const w = Math.min(240, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 18);
    const h = lines.length * 17 + 10;
    const bx = x - w / 2, by = y - h - 6 + Math.max(0, 0.12 - age) * 60;
    ctx.fillStyle = 'rgba(255,252,240,0.96)';
    ctx.strokeStyle = '#3e2731';
    ctx.lineWidth = 2;
    roundRect(ctx, bx, by, w, h, 8);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 6, by + h - 1); ctx.lineTo(x, by + h + 7); ctx.lineTo(x + 6, by + h - 1);
    ctx.fill(); ctx.stroke();
    ctx.fillRect(x - 5, by + h - 3, 10, 3);
    ctx.fillStyle = action ? '#7a4a8c' : '#2c2433';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    lines.forEach((l, i) => ctx.fillText(l, x, by + 6 + i * 17));
    ctx.restore();
  }

  drawEmote(x, y, e) {
    const ctx = this.ctx;
    const icons = ['❤', '!', '?', '♪', '☺', 'z', '👋', '★'];
    const colors = ['#ff5d7a', '#ffb347', '#7cc8ff', '#b28cff', '#ffd23f', '#9fb4c8', '#ffd9a8', '#ffe27a'];
    const age = e.age;
    if (age > 2.2) return;
    const pop = age < 0.15 ? age / 0.15 : 1;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (2.2 - age) / 0.4);
    ctx.translate(x, y - age * 8);
    ctx.scale(pop, pop);
    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#3e2731';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -14, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = colors[e.e];
    ctx.font = '700 17px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icons[e.e], 0, -13);
    ctx.restore();
  }

  drawSign(sp) {
    const ctx = this.ctx;
    const s = this.worldToScreen(sp.x * TILE + 16, sp.y * TILE);
    ctx.font = '600 15px Nunito, system-ui, sans-serif';
    const lines = wrap(ctx, sp.text, 260);
    const w = Math.min(290, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 28);
    const h = lines.length * 19 + 20;
    const x = s.x - w / 2, y = s.y - h - 14;
    ctx.fillStyle = '#e9c98f';
    ctx.strokeStyle = '#3e2731';
    ctx.lineWidth = 3;
    roundRect(ctx, x, y, w, h, 6);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,80,40,0.35)';
    ctx.lineWidth = 1;
    roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 4);
    ctx.stroke();
    ctx.fillStyle = '#4a2f22';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    lines.forEach((l, i) => ctx.fillText(l, s.x, y + 10 + i * 19));
  }

  drawHint(h) {
    const ctx = this.ctx;
    const s = this.worldToScreen(h.x, h.y);
    ctx.font = '700 13px Nunito, system-ui, sans-serif';
    const w = ctx.measureText(h.text).width + 34;
    ctx.fillStyle = 'rgba(30,20,40,0.8)';
    roundRect(ctx, s.x - w / 2, s.y - 30, w, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#ffd76b';
    roundRect(ctx, s.x - w / 2 + 4, s.y - 26, 16, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#2c2433';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('E', s.x - w / 2 + 12, s.y - 17);
    ctx.fillStyle = '#fff';
    ctx.fillText(h.text, s.x + 9, s.y - 18);
  }

  updateParticles(dt, scene) {
    const ctx = this.ctx;
    // keep big fights smooth: drop the oldest particles past a budget
    if (this.particles.length > 1400) this.particles.splice(0, this.particles.length - 1400);
    const night = scene.night;
    // ambient spawns around the camera
    const o = this.origin();
    if (night > 0.4 && this.particles.filter((p) => p.kind === 'firefly').length < 26 && Math.random() < dt * 6) {
      this.particles.push({ kind: 'firefly', x: o.x + Math.random() * this.viewW, y: o.y + Math.random() * this.viewH, life: rand(4, 8), max: 8, seed: Math.random() * 10 });
    }
    // dreamy air: drifting dandelion seeds and warm light motes by day, the odd falling leaf or petal
    const count = (k) => this.particles.reduce((n, p) => n + (p.kind === k), 0);
    if (night < 0.5 && scene.rain < 0.3) {
      if (count('seed') < 26 && Math.random() < dt * 5) this.particles.push({ kind: 'seed', x: o.x - 20 + Math.random() * (this.viewW + 40), y: o.y + Math.random() * this.viewH, life: rand(6, 12), max: 12, seed: Math.random() * 10 });
      if (count('mote') < 14 && Math.random() < dt * 2) this.particles.push({ kind: 'mote', x: o.x + Math.random() * this.viewW, y: o.y + Math.random() * this.viewH, life: rand(5, 9), max: 9, seed: Math.random() * 10, r: rand(3, 7) });
    }
    if (count('leaf') < 9 && Math.random() < dt * 1.2) this.particles.push({ kind: 'leaf', x: o.x + Math.random() * this.viewW, y: o.y - 10 + Math.random() * this.viewH * 0.6, life: rand(4, 8), max: 8, seed: Math.random() * 10, c: ['#e8a24a', '#c86a3a', '#8ec85a', '#ffb6c8', '#ffd6e4'][Math.floor(Math.random() * 5)] });
    if (night < 0.3 && this.particles.filter((p) => p.kind === 'butterfly').length < 6 && Math.random() < dt * 0.6) {
      this.particles.push({ kind: 'butterfly', x: o.x + Math.random() * this.viewW, y: o.y + Math.random() * this.viewH, life: rand(6, 12), max: 12, seed: Math.random() * 10, c: ['#fff', '#ffd23f', '#ff9de2', '#9ad7ff'][Math.floor(Math.random() * 4)] });
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      const a = Math.min(1, p.life / 0.4);
      if (p.kind === 'sparkle') {
        const k = 1 - p.life / p.max;
        ctx.fillStyle = `rgba(255,255,255,${(1 - Math.abs(k * 2 - 1)) * 0.9})`;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
        if (k > 0.3 && k < 0.7) { ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y), 3, 1); }
      } else if (p.kind === 'ripple') {
        const k = 1 - p.life / p.max;
        ctx.strokeStyle = `rgba(220,240,255,${(1 - k) * 0.7})`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 1 + k * 4, 0.5 + k * 1.8, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (p.kind === 'splash') {
        ctx.fillStyle = `rgba(220,235,255,${a * 0.8})`;
        ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 1, 1);
        ctx.fillRect(Math.round(p.x) + 1, Math.round(p.y) - 1, 1, 1);
      } else if (p.kind === 'spark') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.fillStyle = p.color || `rgba(255,${180 + Math.floor(Math.random() * 60)},90,${a})`;
        if (p.color) ctx.globalAlpha = a;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.color ? 2 : 1, p.color ? 2 : 1);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'dust') {
        p.y -= dt * 6;
        ctx.fillStyle = `rgba(240,225,200,${a * 0.5})`;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 1);
      } else if (p.kind === 'firefly') {
        p.x += Math.sin(this.time * 0.9 + p.seed) * dt * 8;
        p.y += Math.cos(this.time * 0.7 + p.seed * 2) * dt * 6;
        p.glow = (0.5 + 0.5 * Math.sin(this.time * 3 + p.seed * 5)) * Math.min(1, p.life, (p.max - p.life));
      } else if (p.kind === 'smoke') {
        const k = 1 - p.life / p.max;
        p.x += (Math.sin(this.time * 0.8 + p.seed) * 4 + 6) * dt;
        p.y -= 9 * dt;
        ctx.fillStyle = `rgba(225,220,230,${(1 - k) * 0.35 * Math.min(1, k * 6)})`;
        const r = 2 + k * 6;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'seed') {
        const wind = 8 + Math.sin(this.time * 0.3) * 4;
        p.x += (wind + Math.sin(this.time * 1.3 + p.seed) * 6) * dt;
        p.y += (Math.cos(this.time * 0.9 + p.seed * 3) * 4 - 2) * dt;
        const al = Math.min(1, p.life / 1.5, (p.max - p.life) / 1.5) * 0.8;
        ctx.fillStyle = `rgba(255,252,240,${al})`;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
        ctx.fillStyle = `rgba(255,252,240,${al * 0.45})`;
        ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y), 3, 1); ctx.fillRect(Math.round(p.x), Math.round(p.y) - 1, 1, 3);
      } else if (p.kind === 'mote') {
        p.x += Math.sin(this.time * 0.4 + p.seed) * dt * 5;
        p.y -= dt * 3;
        const al = Math.min(1, p.life / 2, (p.max - p.life) / 2) * (0.18 + 0.1 * Math.sin(this.time * 2 + p.seed));
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al;
        ctx.drawImage(this.glowSprite('#ffe6b0'), p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      } else if (p.kind === 'leaf') {
        p.x += (Math.sin(this.time * 1.6 + p.seed) * 14 + 6) * dt;
        p.y += 14 * dt;
        ctx.globalAlpha = Math.min(1, p.life / 1, (p.max - p.life) / 1);
        ctx.fillStyle = p.c;
        const w = Math.abs(Math.sin(this.time * 3 + p.seed)) * 2 + 1;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(w), 2);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'butterfly') {
        p.x += Math.sin(this.time * 0.6 + p.seed) * dt * 18;
        p.y += Math.cos(this.time * 0.8 + p.seed) * dt * 10 - dt * 2;
        const flap = Math.sin(this.time * 18 + p.seed) > 0;
        ctx.globalAlpha = Math.min(1, p.life, p.max - p.life);
        ctx.fillStyle = p.c;
        ctx.fillRect(Math.round(p.x) - (flap ? 2 : 1), Math.round(p.y), flap ? 2 : 1, 2);
        ctx.fillRect(Math.round(p.x) + 1, Math.round(p.y), flap ? 2 : 1, 2);
        ctx.fillStyle = '#3e2731';
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 2);
        ctx.globalAlpha = 1;
      }
    }
  }

  cloudSprite() {
    if (!this._cloud) {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 12, 64, 64, 64);
      gr.addColorStop(0, 'rgba(20,30,60,0.11)'); gr.addColorStop(1, 'rgba(20,30,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      this._cloud = c;
    }
    return this._cloud;
  }

  beamSprite() {
    if (!this._beam) {
      const c = document.createElement('canvas'); c.width = 64; c.height = 4;
      const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 64, 0);
      gr.addColorStop(0, 'rgba(255,240,200,0)'); gr.addColorStop(0.5, 'rgba(255,240,200,1)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 4);
      this._beam = c;
    }
    return this._beam;
  }

  // soft cloud shadows drifting over the land, and the occasional slanted sunbeam
  drawAtmosphereWorld(scene, o, dt) {
    const ctx = this.ctx;
    const day = 1 - scene.night;
    if (day < 0.05) return;
    const T = this.time;
    // cloud shadows live in world space on a slowly scrolling grid, so they don't follow the camera
    const cell = 900, sx = T * 9, sy = T * 4;
    const gx0 = Math.floor((o.x - sx) / cell) - 1, gy0 = Math.floor((o.y - sy) / cell) - 1;
    for (let gy = gy0; gy <= gy0 + Math.ceil(this.viewH / cell) + 2; gy++) for (let gx = gx0; gx <= gx0 + Math.ceil(this.viewW / cell) + 2; gx++) {
      const h = Math.abs(Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453) % 1;
      if (h < 0.45) continue;
      const cx = gx * cell + sx + (h * 7 % 1) * cell, cy = gy * cell + sy + (h * 13 % 1) * cell, r = 220 + h * 260;
      ctx.globalAlpha = day;
      ctx.drawImage(this.cloudSprite(), cx - r * 1.6, cy - r * 0.9, r * 3.2, r * 1.8);
      ctx.globalAlpha = 1;
    }
    // sunbeams: soft diagonal bands of light
    if (scene.rain < 0.3) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const w = this.viewW, hgt = this.viewH;
      for (let k = 0; k < 3; k++) {
        const x = o.x + ((T * 6 + k * 420) % (w + 600)) - 300;
        ctx.globalAlpha = (0.035 + 0.02 * Math.sin(T * 0.5 + k)) * day;
        ctx.save(); ctx.translate(x, o.y); ctx.transform(1, 0, -0.5, 1, 0, 0);
        ctx.drawImage(this.beamSprite(), 0, 0, 160, hgt);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // screen-space colour grade: warm and hazy by day, a soft vignette always
  drawGrade(scene) {
    if (this.noGrade) return;
    const ctx = this.ctx;
    const W = this.canvas.width / this.dpr, H = this.canvas.height / this.dpr;
    const day = 1 - scene.night;
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(255,${200 + Math.round(scene.dusk * 20)},${150 - Math.round(scene.dusk * 40)},${0.22 * day + 0.08})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    // a dreamy haze at the top of the screen
    // haze + vignette are baked once per screen size
    const key = `${W}x${H}`;
    if (this.gradeKey !== key) {
      this.gradeKey = key;
      const mk = () => { const c = document.createElement('canvas'); c.width = Math.ceil(W / 2); c.height = Math.ceil(H / 2); return c; };
      this.hazeC = mk(); this.vigC = mk();
      let g = this.hazeC.getContext('2d'); const hz = g.createLinearGradient(0, 0, 0, this.hazeC.height * 0.45);
      hz.addColorStop(0, 'rgba(255,236,214,1)'); hz.addColorStop(1, 'rgba(255,236,214,0)'); g.fillStyle = hz; g.fillRect(0, 0, this.hazeC.width, this.hazeC.height * 0.45);
      g = this.vigC.getContext('2d'); const w2 = this.vigC.width, h2 = this.vigC.height;
      const v = g.createRadialGradient(w2 / 2, h2 / 2, Math.min(w2, h2) * 0.35, w2 / 2, h2 / 2, Math.max(w2, h2) * 0.75);
      v.addColorStop(0, 'rgba(30,15,40,0)'); v.addColorStop(1, 'rgba(30,15,40,1)'); g.fillStyle = v; g.fillRect(0, 0, w2, h2);
    }
    ctx.globalAlpha = 0.10 * day; ctx.drawImage(this.hazeC, 0, 0, W, H);
    ctx.globalAlpha = 0.28 + 0.12 * scene.night; ctx.drawImage(this.vigC, 0, 0, W, H);
    ctx.restore();
  }

  // an inscribed weapon glows in its element's colour, flaring when it swings
  drawWeaponGlow(ctx, p) {
    const col = GLOW_COLORS[p.look.weaponGlow] || '#ffffff';
    // the blade itself glows (baked into the sprite); here: a soft light around the weapon hand and rising sparks
    const [hx, hy] = [[2, -12], [-10, -16], [10, -16], [-2, -20]][p.face || 0];
    const swing = p.anim === 'slash' || p.anim === 'thrust' ? Math.max(0, 1 - (p.animT || 0) * 3) : 0;
    const pulse = 0.35 + 0.2 * Math.sin(this.time * 4 + p.x * 0.01);
    const x = p.x + hx, y = p.y + hy;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = pulse + swing * 0.5;
    const r = 14 + swing * 18;
    ctx.drawImage(this.glowSprite(col), x - r, y - r, r * 2, r * 2);
    ctx.restore();
    if (Math.random() < 0.2 + swing) this.particles.push({ kind: 'spark', x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10, vx: (Math.random() - 0.5) * 16, vy: -14 - Math.random() * 18, life: 0.5, max: 0.5, color: col });
  }

  drawRain(scene, o, dt) {
    const ctx = this.ctx;
    const r = scene.rain;
    ctx.fillStyle = `rgba(52,70,98,${0.2 * r})`;
    ctx.fillRect(o.x, o.y, this.viewW, this.viewH);
    this.drops ||= [];
    const want = Math.floor(320 * r);
    while (this.drops.length < want) this.drops.push(this.newDrop(o, true));
    if (this.drops.length > want) this.drops.length = want;
    ctx.strokeStyle = 'rgba(200,225,255,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.y += 300 * dt; d.x -= 50 * dt;
      if (d.y >= d.land) {
        // splash (rings on water, little pops on land)
        const g = scene.world.terrain(Math.floor(d.x / TILE), Math.floor(d.y / TILE));
        this.particles.push({ kind: g === T.water || g === T.deep ? 'ripple' : 'splash', x: d.x, y: d.y, life: 0.35, max: 0.35 });
        this.drops[i] = this.newDrop(o, false);
        continue;
      }
      if (d.x < o.x - 20 || d.y < o.y - 40 || d.x > o.x + this.viewW + 40) { this.drops[i] = this.newDrop(o, false); continue; }
      ctx.moveTo(Math.round(d.x), Math.round(d.y));
      ctx.lineTo(Math.round(d.x + 1.5), Math.round(d.y - 7));
    }
    ctx.stroke();
  }

  newDrop(o, anywhere) {
    const x = o.x + Math.random() * (this.viewW + 60);
    const land = o.y + Math.random() * (this.viewH + 20);
    const y = anywhere ? land - Math.random() * 200 : land - 120 - Math.random() * 120;
    return { x, y, land };
  }

  drawLighting(scene, lights, o) {
    const ctx = this.ctx;
    const night = scene.night; // 0 = full day, 1 = full night
    const dusk = scene.dusk; // 0..1 warm tint around sunrise/sunset
    if (dusk > 0.01) {
      ctx.fillStyle = `rgba(255,140,60,${dusk * 0.16})`;
      ctx.fillRect(o.x, o.y, this.viewW, this.viewH);
    }
    const flick = (seed) => 0.9 + Math.sin(this.time * 9 + seed) * 0.05 + Math.sin(this.time * 23 + seed * 3) * 0.05;
    if (night > 0.02) {
      const lc = this.lctx;
      const L = this.light;
      const k = L.width / this.canvas.width; // light map scale
      lc.globalCompositeOperation = 'source-over';
      lc.clearRect(0, 0, L.width, L.height);
      lc.fillStyle = scene.inRift ? `rgba(14,3,26,${0.86 * night})` : `rgba(8,12,40,${0.84 * night})`;
      lc.fillRect(0, 0, L.width, L.height);
      lc.globalCompositeOperation = 'destination-out';
      const toL = (x, y) => [(x - o.x) * this.scale * k, (y - o.y) * this.scale * k];
      const holes = [...lights];
      for (const p of scene.players) holes.push({ x: p.x, y: p.y - 6, r: p.isMe ? 3.2 * TILE : 1.6 * TILE, soft: true, seed: 0 });
      // one pre-drawn hole per kind, scaled per light (building a gradient per light per frame was
      // the cost of a town full of lanterns); lights entirely off screen are skipped
      const hard = this.holeSprite(false), soft = this.holeSprite(true);
      for (const l of holes) {
        const [lx, ly] = toL(l.x, l.y);
        const r = l.r * this.scale * k * (l.fire ? flick(l.seed) : 1);
        if (lx + r < 0 || ly + r < 0 || lx - r > L.width || ly - r > L.height) continue;
        lc.drawImage(l.soft ? soft : hard, lx - r, ly - r, r * 2, r * 2);
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(L, 0, 0, this.canvas.width, this.canvas.height);
      ctx.restore();
      ctx.imageSmoothingEnabled = false;
    }
    // additive glow for lights (fireflies too)
    ctx.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      const strength = l.night ? night : Math.max(0.25, night);
      if (strength < 0.03) continue;
      const r = l.r * 0.75 * (l.fire ? flick(l.seed) : 1);
      if (l.x + r < o.x || l.y + r < o.y || l.x - r > o.x + this.viewW || l.y - r > o.y + this.viewH) continue;
      ctx.globalAlpha = 0.22 * strength;
      ctx.drawImage(this.glowSprite(l.c), l.x - r, l.y - r, r * 2, r * 2);
    }
    for (const p of this.particles) {
      if (p.kind !== 'firefly' || !p.glow) continue;
      ctx.globalAlpha = p.glow * night;
      ctx.drawImage(this.glowSprite('#d8ff7a'), p.x - 6, p.y - 6, 12, 12);
      ctx.fillStyle = '#f4ffb0';
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  drawBuild(scene, o) {
    const ctx = this.ctx;
    const b = scene.build;
    // chunk/claim grid
    const cx0 = Math.floor(o.x / CHUNK_PX), cy0 = Math.floor(o.y / CHUNK_PX);
    const cx1 = Math.floor((o.x + this.viewW) / CHUNK_PX), cy1 = Math.floor((o.y + this.viewH) / CHUNK_PX);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const owner = b.claimAt(cx, cy);
      const x = cx * CHUNK_PX, y = cy * CHUNK_PX;
      if (owner) {
        ctx.fillStyle = owner === 'protected' ? 'rgba(255,210,63,0.08)' : owner === b.me ? 'rgba(124,255,107,0.08)' : 'rgba(255,90,110,0.1)';
        ctx.fillRect(x, y, CHUNK_PX, CHUNK_PX);
      }
      ctx.strokeStyle = owner === 'protected' ? 'rgba(255,210,63,0.5)' : owner ? (owner === b.me ? 'rgba(124,255,107,0.6)' : 'rgba(255,90,110,0.6)') : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1 / this.scale * 2;
      ctx.strokeRect(x, y, CHUNK_PX, CHUNK_PX);
    }
    // build range
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(b.cx, b.cy, b.range * TILE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // cursor
    const c = b.cursor;
    if (!c) return;
    ctx.lineWidth = 1;
    if (c.mode === 'terrain') {
      const r = Math.floor(c.size / 2);
      ctx.globalAlpha = 0.6;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) ctx.drawImage(terrainIcon(c.id), (c.tx + dx) * TILE, (c.ty + dy) * TILE);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = c.ok ? '#ffffff' : '#ff5d6c';
      ctx.strokeRect((c.tx - r) * TILE + 0.5, (c.ty - r) * TILE + 0.5, c.size * TILE - 1, c.size * TILE - 1);
    } else if (c.mode === 'object') {
      const g = objectGhost(c.def);
      ctx.globalAlpha = c.ok ? 0.7 : 0.4;
      ctx.drawImage(g, c.tx * TILE, (c.ty + 1) * TILE - g.height);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = c.ok ? 'rgba(255,255,255,0.9)' : '#ff5d6c';
      for (const [dx, du] of occupiedOffsets(c.def)) ctx.strokeRect((c.tx + dx) * TILE + 0.5, (c.ty - du) * TILE + 0.5, TILE - 1, TILE - 1);
    } else if (c.mode === 'erase') {
      ctx.strokeStyle = '#ff5d6c';
      ctx.fillStyle = 'rgba(255,93,108,0.18)';
      if (c.target) {
        const d = OBJ_BY_ID[c.target.id];
        const x = c.target.ax * TILE, y = (c.target.ay + 1) * TILE - d.h * TILE;
        ctx.fillRect(x, y, d.w * TILE, d.h * TILE);
        ctx.strokeRect(x + 0.5, y + 0.5, d.w * TILE - 1, d.h * TILE - 1);
      } else ctx.strokeRect(c.tx * TILE + 0.5, c.ty * TILE + 0.5, TILE - 1, TILE - 1);
    }
  }

  drawMarkers(list, npcs) {
    const ctx = this.ctx;
    const pad = 46;
    for (const m of list) {
      // quest givers: follow the person (their x is their centre, y their feet), and float above
      // the name and the "!"; anything else points at the middle of its tile
      const who = m.npc && (npcs || []).find((n) => n.key === m.npc);
      // anchored where the name plate is (52 world px above the feet, like drawNpcPlate), then lifted
      // above the name and its "!" in screen px, so it lines up at any zoom
      const s = who ? this.worldToScreen(who.x, who.y - 52) : this.worldToScreen(m.x * TILE + 16, m.y * TILE);
      const lift = who ? 60 : 70;
      const on = s.x > pad && s.x < this.w - pad && s.y > pad && s.y < this.h - pad;
      const col = m.main ? '#ffd23f' : '#9fe6ff';
      ctx.save();
      if (on) {
        const bob = Math.sin(this.time * 4) * 5;
        ctx.translate(s.x, s.y - lift + bob);
        ctx.fillStyle = col; ctx.strokeStyle = '#3e2731'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-10, -12); ctx.lineTo(10, -12); ctx.lineTo(10, 0); ctx.lineTo(16, 0); ctx.lineTo(0, 16); ctx.lineTo(-16, 0); ctx.lineTo(-10, 0); ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else {
        const cx = this.w / 2, cy = this.h / 2;
        const a = Math.atan2(s.y - cy, s.x - cx);
        const ex = Math.max(pad, Math.min(this.w - pad, s.x)), ey = Math.max(pad + 40, Math.min(this.h - pad - 30, s.y));
        ctx.translate(ex, ey);
        ctx.save(); ctx.rotate(a);
        ctx.fillStyle = col; ctx.strokeStyle = '#3e2731'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-8, -12); ctx.lineTo(-3, 0); ctx.lineTo(-8, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        const me = this.screenToWorld(cx, cy);
        const dist = Math.round(Math.hypot(m.x * TILE - me.x, m.y * TILE - me.y) / TILE);
        ctx.font = '800 11px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(30,20,40,0.85)';
        const label = `${m.label || ''} · ${dist}m`;
        ctx.strokeText(label, 0, 16); ctx.fillStyle = '#fff'; ctx.fillText(label, 0, 16);
      }
      ctx.restore();
    }
  }

  drawNpcPlate(n) {
    const ctx = this.ctx;
    const s = this.worldToScreen(n.x, n.y - (n.kind === 'moth' ? 34 : 52 * (n.scale || 1)));
    ctx.font = '800 12px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(30,20,40,0.85)';
    ctx.strokeText(n.name, s.x, s.y - 2);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(n.name, s.x, s.y - 2);
    const bob = Math.sin(this.time * 3 + n.id) * 3;
    ctx.font = '700 22px Pixelify, monospace';
    const icon = n.kind === 'quest' ? (n.marker || '') : n.kind === 'wanderer' ? '🎒' : n.kind === 'runes' ? '💠' : n.kind === 'stylist' ? '✂️' : n.kind === 'moth' || n.kind === 'folk' ? '' : '🪙';
    if (icon) { ctx.strokeText(icon, s.x, s.y - 18 + bob); ctx.fillStyle = n.kind === 'quest' ? '#ffd23f' : '#fff'; ctx.fillText(icon, s.x, s.y - 18 + bob); }
  }

  drawCreepPlate(c) {
    if (CREEPS[c.kind]?.worldBoss) return; // has the big bar instead
    if (!c.elite && !c.angry && c.hp >= 100 && !CREEPS[c.kind]?.boss && !c.minion && !CREEPS[c.kind]?.spawner && !CREEPS[c.kind]?.support) return;
    const big = CREEPS[c.kind]?.scale || 1;
    const ctx = this.ctx;
    const s = this.worldToScreen(c.x, c.y - 38 * big);
    const champ = c.mod ? CHAMPS[c.mod - 1] : null;
    const cel = champ && EL_ICON[champ.aura] && ['fire', 'frost', 'shock', 'poison', 'shadow', 'holy'].includes(champ.aura) ? champ.aura : CREEPS[c.kind]?.el;
    const name = `${CREEPS[c.kind]?.support === 'buff' ? '⇧ ' : CREEPS[c.kind]?.support ? '✚ ' : ''}${cel && EL_ICON[cel] ? `${EL_ICON[cel]} ` : ''}${champ ? `${champ.name} ` : ''}${CREEPS[c.kind]?.name || c.kind || '?'}${c.minion ? ' Minion' : ''}`;
    ctx.font = '800 11px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(30,20,40,0.8)';
    const label = c.minion && !c.elite ? '' : `Lv ${c.level} ${name}`;
    ctx.strokeText(label, s.x, s.y - 4);
    // level gap colour: red = dangerous, orange = tough
    const gap = c.level - (this.myLevel || 1);
    ctx.fillStyle = gap >= 4 ? '#ff4a4a' : gap >= 2 ? '#ffa040' : c.elite ? '#ffd23f' : c.minion ? '#8cc8ff' : c.angry ? '#ff9a8a' : '#ffffff';
    ctx.fillText(label, s.x, s.y - 4);
    ctx.fillStyle = 'rgba(30,20,40,0.85)'; ctx.fillRect(s.x - 19, s.y - 2, 38, 6);
    ctx.fillStyle = c.elite ? '#ffd23f' : '#ff5d5d'; ctx.fillRect(s.x - 18, s.y - 1, 36 * c.hp / 100, 4);
    if (c.windup) {
      ctx.font = '700 20px Pixelify, monospace';
      ctx.fillStyle = '#ff4040';
      ctx.strokeText('!', s.x, s.y - 18);
      ctx.fillText('!', s.x, s.y - 18);
    }
  }

  drawFx(scene, dt) {
    const ctx = this.ctx;
    const fx = scene.fx;
    // XP orbs: pop out, then home in on the player
    for (let i = fx.orbs.length - 1; i >= 0; i--) {
      const o = fx.orbs[i];
      o.t += dt;
      if (o.t < o.delay) { o.vx *= Math.exp(-dt * 4); o.vy += 300 * dt; o.x += o.vx * dt; o.y += o.vy * dt; } else if (scene.me) {
        const dx = scene.me.x - o.x, dy = scene.me.y - 24 - o.y, d = Math.hypot(dx, dy);
        const sp = 260 + (o.t - o.delay) * 900;
        if (d < 10) { fx.orbs.splice(i, 1); this.orbTick = (this.orbTick || 0) + 1; if (this.onOrb) this.onOrb(); continue; }
        o.x += (dx / d) * sp * dt; o.y += (dy / d) * sp * dt;
      }
      if (o.t > 3) { fx.orbs.splice(i, 1); continue; }
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.glowSprite('#7fd8ff'), o.x - 7, o.y - 7, 14, 14);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#e8fbff';
      ctx.fillRect(Math.round(o.x) - 1, Math.round(o.y) - 1, 3, 3);
    }
    if (fx.skills) drawSkillFx(this, ctx, fx.skills, dt, scene);
    // bursts: ring + sparkles (gold for elites / level ups)
    for (let i = fx.bursts.length - 1; i >= 0; i--) {
      const b = fx.bursts[i];
      if (b.t < 0) { b.t += dt; continue; } // staggered bursts wait for their turn
      if (!b.init) {
        b.init = true;
        for (let k = 0; k < (b.gold ? 28 : 14); k++) {
          const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 140;
          this.particles.push({ kind: 'spark', x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.5 + Math.random() * 0.5, max: 1, color: b.gold ? '#ffd23f' : '#ffffff' });
        }
      }
      b.t += dt;
      if (b.t > b.max) { fx.bursts.splice(i, 1); continue; }
      const k = b.t / b.max;
      ctx.strokeStyle = b.gold ? `rgba(255,210,63,${1 - k})` : `rgba(255,255,255,${0.8 - k * 0.8})`;
      ctx.lineWidth = 3 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(0, 6 + k * (b.gold ? 60 : 34)), 0, Math.PI * 2); ctx.stroke();
    }
  }

  drawFloaters(list, dt) {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i];
      f.t += dt;
      if (f.t > f.max) { list.splice(i, 1); continue; }
      f.y += f.vy * dt;
      f.vy *= Math.exp(-dt * 2.5);
      const s = this.worldToScreen(f.x, f.y);
      const pop = f.t < 0.12 ? 0.6 + (f.t / 0.12) * 0.7 : 1.3 - Math.min(0.3, (f.t - 0.12) * 1.5);
      ctx.globalAlpha = Math.min(1, (f.max - f.t) / 0.3);
      ctx.font = `700 ${Math.round(f.size * pop)}px Pixelify, monospace`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(30,20,40,0.85)';
      ctx.strokeText(f.text, s.x, s.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, s.x, s.y);
    }
    ctx.globalAlpha = 1;
  }
}

function wrap(ctx, text, max) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 6);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
