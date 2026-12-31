// The Dreaming Room: where every dreamer wakes up. A small attic above the river, seven beds,
// one round window, a few candles and Moth, an enormous cat who tells you why you're here and
// asks who you are (the origin questions). Drawn at a low internal resolution and scaled up
// with crisp pixels so it matches the game. Resolves with the chosen answers.
import { PROLOGUE, INTRO, REVISIT, ASK } from '/shared/lore.js';
import { ORIGIN, ATTRS } from '/shared/items.js';
import { drawCharacter } from './sprites.js';

const C = {
  fur: '#2f2a45', shade: '#211c33', light: '#4b4369', chest: '#5b5280', ink: '#120d1c',
  ear: '#c47a9a', eye: '#ffe08a', eyeDeep: '#f0a840', pupil: '#1a1020', nose: '#e090ac',
  wall: '#3b2b40', wallDark: '#2c1f31', beam: '#24182a', floor: '#5b3f37', floorDark: '#4a322c',
  blanket: '#7a4a6a', sheet: '#e8dcc8', wood: '#6a4630',
};
const rand = (a, b) => a + Math.random() * (b - a);
const ease = (k) => k * k * (3 - 2 * k);

export class DreamRoom {
  constructor(audio) { this.audio = audio; }

  // opts: { ask: bool, name, look } → Promise<answers[] | null>
  run(opts) {
    this.opts = opts;
    this.answers = [];
    this.t = 0; this.dark = 1; this.lit = 0; this.white = 0;
    this.mood = 'sleep'; this.moodT = 0; this.eyes = 0; this.mouth = 0;
    this.blinkAt = 2; this.twitchAt = 3; this.twitch = 0;
    this.moths = Array.from({ length: 6 }, () => ({ a: Math.random() * 6.28, r: rand(8, 22), s: rand(1.2, 2.4), y: rand(-10, 10), c: Math.random() < 0.5 }));
    this.motes = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), v: rand(0.004, 0.012) }));
    this.stars = Array.from({ length: 14 }, () => ({ x: rand(-1, 1), y: rand(-1, 1), p: rand(0, 6) }));
    this.build();
    return new Promise((resolve) => { this.done = resolve; this.loop(); this.script(); });
  }

  build() {
    const root = document.createElement('div');
    root.id = 'dream';
    root.innerHTML = `<canvas></canvas><div class="dprolog"></div><button class="dskip">Skip story ›</button>
      <div class="dbox" hidden><div class="dname">Moth</div><p class="dtext"></p><div class="dopts"></div><span class="dnext">▼</span></div><div class="dwhite"></div>`;
    document.body.append(root);
    this.root = root;
    this.cv = root.querySelector('canvas');
    this.g = this.cv.getContext('2d');
    this.box = root.querySelector('.dbox');
    this.text = root.querySelector('.dtext');
    this.optsEl = root.querySelector('.dopts');
    this.prolog = root.querySelector('.dprolog');
    this.next = root.querySelector('.dnext');
    this.skipBtn = root.querySelector('.dskip');
    this.skipBtn.onclick = (e) => { e.stopPropagation(); this.skipping = true; this.advance?.(); };
    this.resize = () => {
      const k = Math.max(2, Math.floor(Math.min(innerWidth / 300, innerHeight / 210)));
      this.k = k;
      this.cv.width = Math.ceil(innerWidth / k); this.cv.height = Math.ceil(innerHeight / k);
    };
    this.resize();
    addEventListener('resize', this.resize);
    this.onKey = (e) => {
      if (!this.root) return;
      e.stopPropagation();
      if (['Space', 'Enter', 'KeyE', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); this.advance?.(); }
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 5 && this.pick) this.pick(n - 1);
    };
    addEventListener('keydown', this.onKey, true);
    root.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; this.advance?.(); });
  }

  close() {
    removeEventListener('keydown', this.onKey, true);
    removeEventListener('resize', this.resize);
    this.root.remove();
    this.root = null;
  }

  wait(ms) { return new Promise((r) => { const id = setTimeout(r, this.skipping ? 0 : ms); this.advance = () => { clearTimeout(id); r(); }; }); }

  // ---- the script -------------------------------------------------------------------
  async script() {
    const o = this.opts;
    if (!this.skipping && !o.short) {
      for (const line of PROLOGUE) {
        this.prolog.textContent = line; this.prolog.classList.add('on');
        await this.wait(2300);
        this.prolog.classList.remove('on');
        await this.wait(500);
        if (this.skipping) break;
      }
    }
    this.prolog.remove();
    this.mood = 'wake'; this.moodT = 0;
    await this.wait(o.short ? 1400 : 3000);
    this.box.hidden = false;
    for (const beat of o.beats || (o.ask ? INTRO : REVISIT)) {
      if (beat.ask != null) {
        if (this.skipping) { this.skipping = false; this.skipBtn.hidden = true; }
        await this.question(beat.ask);
        continue;
      }
      if (this.skipping) continue;
      if (beat.mood) { this.mood = beat.mood; this.moodT = 0; }
      if (beat.say) await this.say(beat.say.replaceAll('{name}', o.name || 'dreamer'));
    }
    this.skipBtn.hidden = true;
    this.box.hidden = true;
    this.mood = 'glow';
    this.audio?.play('whoosh');
    const t0 = this.t;
    await new Promise((r) => { const f = () => { this.white = Math.min(1, (this.t - t0) / 1.4); if (this.white >= 1) r(); else requestAnimationFrame(f); }; f(); });
    this.stop = true;
    setTimeout(() => { this.close(); this.done(o.ask ? this.answers : null); }, 250);
  }

  say(text) {
    return new Promise((resolve) => {
      this.optsEl.innerHTML = '';
      this.next.hidden = true;
      let i = 0;
      const step = () => {
        if (!this.root) return;
        i++;
        this.text.textContent = text.slice(0, i);
        const ch = text[i - 1];
        if (ch && /[a-z]/i.test(ch)) { this.mouth = 1; if (i % 2) this.audio?.babble?.(ch, { base: 150, wobble: 0.5, type: 'sine' }); }
        if (i < text.length) this.timer = setTimeout(step, /[.,?!…]/.test(ch) ? 160 : 34);
        else { this.next.hidden = false; this.advance = resolve; }
      };
      this.advance = () => { clearTimeout(this.timer); i = text.length - 1; step(); };
      step();
    });
  }

  async question(n) {
    const Q = ASK[n];
    this.mood = n === 3 ? 'lean' : 'tilt'; this.moodT = 0;
    await this.say(Q.q);
    this.next.hidden = true;
    const pickIdx = await new Promise((resolve) => {
      this.advance = null;
      ORIGIN[n].a.forEach((a, j) => {
        const b = document.createElement('button');
        const bits = Object.entries(ATTRS).filter(([k]) => a[k]).map(([k, A]) => `+${a[k]} ${A.name}`);
        if (a.coins) bits.push(`+${a.coins} coins`);
        if (a.gift) bits.push('a keepsake');
        b.innerHTML = `<b>${j + 1}</b> ${a.t}<small>${bits.join(' · ')}</small>`;
        b.onclick = (e) => { e.stopPropagation(); resolve(j); };
        this.optsEl.append(b);
      });
      this.pick = resolve;
    });
    this.pick = null;
    this.answers[n] = pickIdx;
    this.optsEl.innerHTML = '';
    this.mood = 'smug'; this.moodT = 0;
    this.audio?.play('click');
    await this.say(Q.r[pickIdx]);
  }

  // ---- drawing ----------------------------------------------------------------------
  loop() {
    let last = performance.now();
    const f = (now) => {
      if (this.stop && this.white >= 1) { this.draw(); return; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.t += dt; this.moodT += dt;
      this.update(dt);
      this.draw();
      if (this.root) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }

  update(dt) {
    // first just two eyes opening in the dark, then the candles catch
    const holding = this.mood === 'sleep' || (!this.litOnce && this.mood === 'wake' && this.moodT < 2.4);
    if (!holding) this.litOnce = true;
    const target = holding ? 1 : this.mood === 'glow' ? 0.55 : 0.12;
    this.dark += (target - this.dark) * Math.min(1, dt * (this.mood === 'wake' ? 0.9 : 2));
    if (!holding) this.lit = Math.min(1, this.lit + dt * 0.7);
    // eyes: closed while asleep, open slowly when it wakes, half-lidded when smug
    const want = this.mood === 'sleep' ? 0 : this.mood === 'smug' ? 0.55 : this.mood === 'sad' ? 0.7 : 1;
    this.eyes += (want - this.eyes) * Math.min(1, dt * (this.mood === 'wake' && this.moodT < 2 ? 1.2 : 6));
    this.mouth = Math.max(0, this.mouth - dt * 9);
    if (this.t > this.blinkAt) { this.blinkAt = this.t + rand(2.5, 6); this.blinkT = this.t; }
    if (this.t > this.twitchAt) { this.twitchAt = this.t + rand(3, 7); this.twitchT = this.t; }
  }

  draw() {
    const g = this.g, w = this.cv.width, h = this.cv.height, t = this.t;
    g.imageSmoothingEnabled = false;
    const portrait = w < h * 0.9;
    const boxH = Math.min(h * 0.42, (portrait ? 250 : 190) / this.k);
    const floorY = Math.round(h - boxH - (portrait ? 6 : 4));
    const wallY = Math.round(floorY - Math.min(46, h * 0.16));
    const S = Math.min(1.15, (w * (portrait ? 0.9 : 0.62)) / 230, (floorY - 6) / 196);
    const cx = Math.round(portrait ? w * 0.56 : w * 0.56);
    // wall + floor
    g.fillStyle = C.wall; g.fillRect(0, 0, w, wallY);
    g.fillStyle = C.wallDark; for (let x = (w / 2) % 14; x < w; x += 14) g.fillRect(Math.round(x), 0, 1, wallY);
    g.fillStyle = C.beam; g.fillRect(0, wallY - 4, w, 4); g.fillRect(0, Math.round(wallY * 0.12), w, 3);
    g.fillStyle = C.floor; g.fillRect(0, wallY, w, h - wallY);
    g.fillStyle = C.floorDark;
    for (let y = wallY + 5, r = 0; y < h; y += 7, r++) { g.fillRect(0, y, w, 1); for (let x = (r % 2) * 19; x < w; x += 38) g.fillRect(x, y - 6, 1, 6); }
    // round window with the moon
    const wx = Math.round(portrait ? w * 0.2 : w * 0.17), wy = Math.round(wallY * 0.42), wr = Math.round(Math.min(24, w * 0.1, wallY * 0.3));
    this.window(g, wx, wy, wr, t);
    // moonbeam across the floor
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.07 + 0.02 * Math.sin(t * 0.7);
    g.fillStyle = '#9fb8ff';
    g.beginPath(); g.moveTo(wx - wr * 0.7, wy); g.lineTo(wx + wr * 0.7, wy); g.lineTo(wx + wr * 3.4, floorY + 30); g.lineTo(wx + wr * 0.6, floorY + 30); g.fill();
    g.globalAlpha = 0.5; g.fillStyle = '#dfe8ff';
    for (const m of this.motes) {
      m.y -= m.v * 0.016 * 6; if (m.y < 0) { m.y = 1; m.x = Math.random(); }
      const yy = wy + m.y * (floorY + 30 - wy), xx = wx - wr * 0.6 + m.x * wr * 1.3 + (yy - wy) * ((wr * 2.7) / (floorY + 30 - wy)) * m.y;
      g.fillRect(Math.round(xx + Math.sin(t + m.x * 9) * 2), Math.round(yy), 1, 1);
    }
    g.restore();
    // seven beds: six neatly made along the back wall, yours rumpled in front
    const beds = portrait ? [0.08, 0.3, 0.74, 0.92] : [0.05, 0.16, 0.27, 0.78, 0.88, 0.97];
    for (const bx of beds) this.bed(g, Math.round(w * bx), wallY + 3, 0.6, false);
    const myBedX = Math.round(portrait ? w * 0.08 : w * 0.12);
    this.bed(g, myBedX, floorY - 10, 1, true);
    // candles on a stool beside Moth
    const candX = Math.round(Math.min(w - 12, cx + 112 * S)), candY = floorY - 2;
    const lights = [];
    if (!portrait || w > 220) {
      g.fillStyle = C.wood; g.fillRect(candX - 9, candY - 14, 18, 3); g.fillRect(candX - 7, candY - 11, 2, 11); g.fillRect(candX + 5, candY - 11, 2, 11);
      for (const [dx, hh] of [[-4, 9], [1, 13], [5, 7]]) { g.fillStyle = '#efe4cf'; g.fillRect(candX + dx - 1, candY - 14 - hh, 3, hh); lights.push([candX + dx, candY - 16 - hh]); }
    }
    lights.push([wx - wr - 4, wy + wr + 2], [wx + wr + 4, wy + wr + 2]);
    for (const [lx, ly] of lights.slice(-2)) { g.fillStyle = '#efe4cf'; g.fillRect(lx - 1, ly + 1, 3, 6); }
    // you
    const px = Math.round(Math.max(18, cx - 112 * S)), py = Math.round(floorY + Math.min(14, boxH * 0.08));
    if (this.lit > 0.05 && this.opts.look) {
      g.globalAlpha = Math.min(1, this.lit * 2);
      g.fillStyle = 'rgba(10,5,20,0.35)'; g.beginPath(); g.ellipse(px, py + 1, 11, 4, 0, 0, 6.28); g.fill();
      drawCharacter(g, this.opts.look, px, py, { t, face: 2, moving: false });
      g.globalAlpha = 1;
    }
    // Moth
    this.cat(g, cx, floorY + 4, S * (this.mood === 'lean' ? 1.05 : 1), t, false);
    // darkness, then candle light and glowing eyes on top
    g.fillStyle = `rgba(6,3,14,${this.dark})`; g.fillRect(0, 0, w, h);
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const [lx, ly] of lights) {
      const fl = 0.85 + 0.15 * Math.sin(t * 13 + lx) * Math.sin(t * 7.3 + ly);
      const a = this.lit * fl;
      const r = 70 * fl;
      const gr = g.createRadialGradient(lx, ly, 1, lx, ly, r);
      gr.addColorStop(0, `rgba(255,190,110,${0.38 * a})`); gr.addColorStop(1, 'rgba(255,150,80,0)');
      g.fillStyle = gr; g.fillRect(lx - r, ly - r, r * 2, r * 2);
      g.fillStyle = `rgba(255,220,140,${a})`; g.fillRect(lx, ly - 1 - Math.round(Math.sin(t * 17 + lx)), 1, 3);
      g.fillStyle = `rgba(255,250,220,${a})`; g.fillRect(lx, ly, 1, 1);
    }
    g.restore();
    if (this.dark > 0.3) this.cat(g, cx, floorY + 4, S * (this.mood === 'lean' ? 1.05 : 1), t, true);
    // moths around the candles
    g.fillStyle = '#efe6d6';
    for (const m of this.moths) {
      if (!lights.length || this.lit < 0.3) break;
      const [lx, ly] = lights[m.c ? 1 : 0];
      const a = m.a + t * m.s;
      const x = lx + Math.cos(a) * m.r, y = ly + m.y + Math.sin(a * 1.7) * 6;
      const flap = Math.sin(t * 30 + m.a) > 0;
      g.fillRect(Math.round(x) - (flap ? 2 : 1), Math.round(y), flap ? 2 : 1, 1); g.fillRect(Math.round(x) + 1, Math.round(y), flap ? 2 : 1, 1);
    }
    // vignette + fade to white
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, 'rgba(10,4,20,0)'); v.addColorStop(1, 'rgba(10,4,20,0.55)');
    g.fillStyle = v; g.fillRect(0, 0, w, h);
    if (this.white > 0) { g.fillStyle = `rgba(232,244,255,${ease(this.white)})`; g.fillRect(0, 0, w, h); }
  }

  window(g, x, y, r, t) {
    g.fillStyle = C.beam; g.beginPath(); g.arc(x, y, r + 3, 0, 6.28); g.fill();
    const sky = g.createLinearGradient(0, y - r, 0, y + r);
    sky.addColorStop(0, '#1b2350'); sky.addColorStop(1, '#3c3f7a');
    g.fillStyle = sky; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill();
    g.save(); g.beginPath(); g.arc(x, y, r, 0, 6.28); g.clip();
    for (const s of this.stars) { g.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + s.p))})`; g.fillRect(Math.round(x + s.x * r), Math.round(y + s.y * r), 1, 1); }
    g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(x + r * 0.35, y - r * 0.3, r * 0.32, 0, 6.28); g.fill();
    g.fillStyle = '#2a2d62'; g.beginPath(); g.arc(x + r * 0.47, y - r * 0.38, r * 0.27, 0, 6.28); g.fill();
    g.restore();
    g.fillStyle = C.beam; g.fillRect(x - r, y - 1, r * 2, 2); g.fillRect(x - 1, y - r, 2, r * 2);
    g.fillStyle = C.wood; g.fillRect(x - r - 8, y + r + 2, r * 2 + 16, 3);
  }

  bed(g, x, y, s, mine) {
    const W = Math.round(30 * s), H = Math.round(16 * s);
    g.fillStyle = C.beam; g.fillRect(x - W / 2 - 1, y - 7 * s, 3 * s, H + 7 * s); // headboard post
    g.fillStyle = C.wood; g.fillRect(x - W / 2, y, W, H);
    g.fillStyle = C.sheet; g.fillRect(x - W / 2 + 2, y - 2, W - 4, H - 3);
    g.fillStyle = mine ? '#8a5274' : C.blanket;
    if (mine) { g.fillRect(x - W / 2 + 9 * s, y + 1, W - 12 * s, H - 5); g.fillRect(x + W / 2 - 6 * s, y + H - 6, 7 * s, 6); }
    else g.fillRect(x - W / 2 + 9 * s, y - 1, W - 11 * s, H - 4);
    g.fillStyle = '#f6efe2'; g.fillRect(x - W / 2 + 3, y, 6 * s, 5 * s); // pillow
  }

  // The big cat. eyesOnly: redraw just the glowing eyes above the darkness.
  cat(g, cx, by, S, t, eyesOnly) {
    const mood = this.mood;
    const breathe = Math.sin(t * 1.6) * 1.4 * S;
    const sway = Math.sin(t * 1.1) * 16 * S + (mood === 'smug' ? Math.sin(t * 5) * 6 * S : 0);
    const blink = this.blinkT && t - this.blinkT < 0.16 ? 0.05 : 1;
    const open = Math.max(0, this.eyes * blink);
    const tilt = mood === 'tilt' ? 0.16 * ease(Math.min(1, this.moodT * 3)) : 0;
    const lift = mood === 'proud' ? -5 * S : mood === 'sad' ? 3 * S : 0;
    const talkBob = this.mouth * Math.sin(t * 22) * 1.2 * S;
    const hx = cx, hy = by - 132 * S + lift + talkBob - breathe * 0.6;
    const twitch = this.twitchT && t - this.twitchT < 0.3 ? Math.sin((t - this.twitchT) * 40) * 0.25 : 0;
    const earDrop = mood === 'sad' ? 0.35 : 0;
    const ink = (lw = 2) => { g.lineWidth = lw; g.strokeStyle = C.ink; g.stroke(); };
    const ell = (x, y, rx, ry, fill, rot = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, 6.28); if (fill) { g.fillStyle = fill; g.fill(); } };
    if (!eyesOnly) {
      ell(cx + 10 * S, by - 1, 82 * S, 9 * S, 'rgba(10,5,20,0.4)');
      // tail
      g.lineCap = 'round';
      const tail = () => { g.beginPath(); g.moveTo(cx + 40 * S, by - 14 * S); g.bezierCurveTo(cx + 100 * S, by - 4 * S, cx + 108 * S + sway * 0.4, by - 62 * S, cx + 84 * S + sway, by - 100 * S - Math.abs(sway) * 0.3); };
      tail(); g.lineWidth = 19 * S; g.strokeStyle = C.ink; g.stroke();
      tail(); g.lineWidth = 15 * S; g.strokeStyle = C.fur; g.stroke();
      g.beginPath(); g.arc(cx + 84 * S + sway, by - 100 * S - Math.abs(sway) * 0.3, 7 * S, 0, 6.28); g.fillStyle = C.light; g.fill();
      // haunches + body
      ell(cx - 40 * S, by - 28 * S, 36 * S, 30 * S, C.shade); ink();
      ell(cx + 40 * S, by - 28 * S, 36 * S, 30 * S, C.shade); ink();
      ell(cx, by - 62 * S - breathe, 54 * S, 64 * S + breathe, C.fur); ink();
      ell(cx, by - 72 * S - breathe, 31 * S, 42 * S, C.chest);
      // the moth on its chest
      const my = by - 84 * S - breathe, ms = S;
      g.fillStyle = '#d9d0ea';
      ell(cx - 6 * ms, my - 2 * ms, 6 * ms, 4 * ms, '#d9d0ea', -0.5); ell(cx + 6 * ms, my - 2 * ms, 6 * ms, 4 * ms, '#d9d0ea', 0.5);
      ell(cx - 4 * ms, my + 4 * ms, 4 * ms, 3 * ms, '#bfb3d8', 0.4); ell(cx + 4 * ms, my + 4 * ms, 4 * ms, 3 * ms, '#bfb3d8', -0.4);
      g.fillStyle = C.ink; g.fillRect(Math.round(cx - 0.5 * ms), Math.round(my - 5 * ms), Math.max(1, Math.round(ms)), Math.round(11 * ms));
      // front legs + paws
      for (const sx of [-1, 1]) {
        g.beginPath(); g.roundRect(cx + sx * 20 * S - 10 * S, by - 66 * S, 20 * S, 60 * S, 8 * S); g.fillStyle = C.fur; g.fill(); ink();
        ell(cx + sx * 20 * S, by - 6 * S, 14 * S, 8 * S, C.light); ink();
        g.fillStyle = C.ink; for (const k of [-4, 0, 4]) g.fillRect(Math.round(cx + sx * 20 * S + k * S), Math.round(by - 10 * S), 1, Math.round(4 * S));
      }
    }
    // head
    g.save(); g.translate(hx, hy); g.rotate(tilt);
    if (!eyesOnly) {
      for (const sx of [-1, 1]) {
        g.save(); g.translate(sx * 30 * S, -26 * S); g.rotate(sx * (earDrop + (sx > 0 ? twitch : 0)));
        g.beginPath(); g.moveTo(-16 * S, 12 * S); g.lineTo(sx * 4 * S, -34 * S); g.lineTo(16 * S, 12 * S); g.closePath(); g.fillStyle = C.fur; g.fill(); ink();
        g.beginPath(); g.moveTo(-9 * S, 9 * S); g.lineTo(sx * 3 * S, -22 * S); g.lineTo(9 * S, 9 * S); g.closePath(); g.fillStyle = C.ear; g.fill();
        g.restore();
      }
      ell(0, 0, 52 * S, 41 * S, C.fur); ink();
      ell(-32 * S, 16 * S, 24 * S, 16 * S, C.fur); ell(32 * S, 16 * S, 24 * S, 16 * S, C.fur);
      ell(0, 18 * S, 20 * S, 13 * S, C.light);
    }
    // eyes (glowing)
    const glow = mood === 'glow' ? 1 : eyesOnly ? 0.6 : 0;
    for (const sx of [-1, 1]) {
      const ex = sx * 20 * S, ey = -4 * S;
      if (open > 0.04) {
        if (glow) {
          g.save(); g.globalCompositeOperation = 'lighter';
          const gr = g.createRadialGradient(ex, ey, 1, ex, ey, 26 * S);
          gr.addColorStop(0, `rgba(255,214,110,${0.35 * glow})`); gr.addColorStop(1, 'rgba(255,180,60,0)');
          g.fillStyle = gr; g.fillRect(ex - 26 * S, ey - 26 * S, 52 * S, 52 * S); g.restore();
        }
        g.save(); g.beginPath(); g.ellipse(ex, ey, 12 * S, 10 * S * open, sx * 0.12, 0, 6.28); g.clip();
        const eg = g.createLinearGradient(0, ey - 10 * S, 0, ey + 10 * S);
        eg.addColorStop(0, C.eyeDeep); eg.addColorStop(1, C.eye);
        g.fillStyle = eg; g.fillRect(ex - 13 * S, ey - 11 * S, 26 * S, 22 * S);
        const pw = (this.dark > 0.5 ? 5.5 : 2.4) * S;
        ell(ex + Math.sin(t * 0.4) * 1.5 * S, ey, pw, 10 * S, C.pupil);
        g.fillStyle = '#fffbe8'; g.fillRect(Math.round(ex + 3 * S), Math.round(ey - 5 * S * open), Math.max(1, Math.round(2.5 * S)), Math.max(1, Math.round(2.5 * S)));
        g.restore();
        if (!eyesOnly) { g.beginPath(); g.ellipse(ex, ey, 12 * S, 10 * S * open, sx * 0.12, 0, 6.28); ink(1.5); }
      } else if (!eyesOnly) { g.beginPath(); g.moveTo(ex - 11 * S, ey); g.quadraticCurveTo(ex, ey + 4 * S, ex + 11 * S, ey); ink(2); }
    }
    if (!eyesOnly) {
      // nose, mouth, whiskers
      g.beginPath(); g.moveTo(-5 * S, 9 * S); g.lineTo(5 * S, 9 * S); g.lineTo(0, 14 * S); g.closePath(); g.fillStyle = C.nose; g.fill();
      if (this.mouth > 0.05) ell(0, 20 * S, 6 * S, 5 * S * this.mouth, '#3a1a2a');
      g.beginPath(); g.moveTo(0, 14 * S); g.lineTo(0, 17 * S); g.moveTo(0, 17 * S); g.quadraticCurveTo(-5 * S, 22 * S, -9 * S, 18 * S); g.moveTo(0, 17 * S); g.quadraticCurveTo(5 * S, 22 * S, 9 * S, 18 * S); ink(1.5);
      g.strokeStyle = 'rgba(230,220,245,0.7)'; g.lineWidth = 1;
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
        const wig = Math.sin(t * 2 + k) * 1.5 * S;
        g.beginPath(); g.moveTo(sx * 14 * S, 15 * S + k * 3 * S); g.lineTo(sx * 58 * S, 8 * S + k * 8 * S + wig); g.stroke();
      }
    }
    g.restore();
  }
}

// a little portrait of Moth's head for dialogs
export function mothPortrait(size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const r = new DreamRoom(null);
  Object.assign(r, { mood: 'smug', moodT: 1, eyes: 0.75, mouth: 0, dark: 0 });
  const S = size / 118;
  r.cat(c.getContext('2d'), size / 2, size * 0.56 + 132 * S, S, 0.4, false);
  return c;
}
