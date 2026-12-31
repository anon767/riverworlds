// Generative lo-fi: jazzy electric-piano chords, swung boom-bap drums, soft bass,
// sparse melody, vinyl crackle and rain — all synthesized live, never repeating.

const PROGRESSIONS = [
  // [root semitone offset, chord intervals]
  [[2, [0, 3, 7, 10, 14]], [7, [0, 4, 10, 14, 21]], [0, [0, 4, 7, 11, 14]], [9, [0, 3, 7, 10, 14]]], // ii9 V13 Imaj9 vi9
  [[5, [0, 4, 7, 11, 14]], [4, [0, 3, 7, 10]], [2, [0, 3, 7, 10, 14]], [0, [0, 4, 7, 11]]], // IVmaj7 iii7 ii9 Imaj7
  [[9, [0, 3, 7, 10, 14]], [2, [0, 4, 10, 14]], [7, [0, 4, 7, 11, 14]], [0, [0, 4, 7, 11, 14]]], // vi9 II9 Vmaj9 Imaj9
  [[5, [0, 4, 7, 11, 14]], [5, [0, 3, 7, 10, 14]], [0, [0, 4, 7, 11, 14]], [9, [0, 3, 7, 10]]], // IVmaj9 iv9 Imaj9 vi7
  [[0, [0, 4, 7, 11, 14]], [3, [0, 4, 7, 11, 14]], [5, [0, 3, 7, 10, 14]], [10, [0, 4, 7, 11]]], // Imaj9 bIIImaj9 iv9 bVIImaj7
];
const KEYS = [57, 60, 62, 65, 55]; // A, C, D, F, G (MIDI root around the middle)
// minor-key progressions for night, the statue and bosses
const MINOR = [
  [[0, [0, 3, 7, 10, 14]], [8, [0, 4, 7, 11]], [3, [0, 4, 7, 11, 14]], [10, [0, 4, 7, 10]]], // i9 bVImaj7 bIIImaj9 bVII7
  [[0, [0, 3, 7, 10]], [5, [0, 3, 7, 10]], [8, [0, 4, 7, 11]], [7, [0, 4, 7, 10, 13]]], // i7 iv7 bVImaj7 V7b9
  [[0, [0, 3, 7, 14]], [10, [0, 4, 7, 14]], [8, [0, 4, 7, 11]], [7, [0, 3, 7, 10]]], // i(add9) bVII bVImaj7 v7
];
// folk: plain triads and sus chords
const FOLK = [
  [[0, [0, 4, 7]], [5, [0, 4, 7]], [7, [0, 5, 7]], [0, [0, 4, 7, 14]]], // I IV Vsus I(add9)
  [[0, [0, 4, 7]], [9, [0, 3, 7]], [5, [0, 4, 7]], [7, [0, 4, 7]]], // I vi IV V
  [[5, [0, 4, 7, 14]], [0, [0, 4, 7]], [7, [0, 5, 7]], [7, [0, 4, 7]]], // IV(add9) I Vsus V
];

// Moods: one engine, different settings. 'town' is the original Riverworlds sound.
export const MOODS = {
  town: { bpm: 74, swing: 0.62, progs: PROGRESSIONS, keys: KEYS, drums: 'lofi', bass: 'lofi', inst: 'rhodes', lead: 0.13, lp: 3200, crackle: 0.35, echo: 0 },
  night: { bpm: 60, swing: 0.55, progs: MINOR, keys: [57, 52, 55], drums: 'none', bass: 'drone', inst: 'rhodes', chordEvery: 2, lead: 0.07, leadLow: true, lp: 1700, crackle: 0.25, echo: 0.35, pad: 0.05 },
  dream: { bpm: 54, swing: 0.5, progs: PROGRESSIONS, keys: [62, 65], drums: 'none', bass: 'none', inst: 'musicbox', arp: true, lead: 0.1, lp: 5200, crackle: 0.15, echo: 0.5, detune: 22 },
  statue: { bpm: 66, swing: 0.6, progs: MINOR, keys: [55, 57], drums: 'soft', bass: 'lofi', inst: 'rhodes', lead: 0.08, lp: 2400, crackle: 0.3, echo: 0.25, bell: true },
  boss: { bpm: 96, swing: 0.5, progs: MINOR, keys: [52, 50, 57], drums: 'boss', bass: 'drive', inst: 'rhodes', lead: 0.14, lp: 9000, crackle: 0, echo: 0.05, pad: 0.035, chordVel: 0.75 },
  lanternrest: { bpm: 68, swing: 0.58, progs: FOLK, keys: [55, 57, 62], drums: 'shaker', bass: 'lofi', inst: 'pluck', arp: true, lead: 0.11, lp: 3600, crackle: 0.2, echo: 0.2, fire: true },
  home: { bpm: 70, swing: 0.6, progs: PROGRESSIONS, keys: KEYS, drums: 'soft', bass: 'lofi', inst: 'rhodes', lead: 0.1, lp: 2800, crackle: 0.4, echo: 0.15, pad: 0.035 },
};
// a stable number from a string (your plot always gets the same key and chords)
const hash = (str) => { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export class Music {
  constructor(audio) {
    this.a = audio;
    this.on = false;
    let v = 0.35;
    try { v = Number(localStorage.getItem('rw.music') ?? 0.35); } catch {}
    this.level = Number.isFinite(v) ? v : 0.35;
    this.step = 0;
    this.bar = 0;
    this.prog = PROGRESSIONS[0];
    this.key = KEYS[1];
    this.drums = true;
    this.rain = 0;
    this.M = MOODS.town;
    this.moodName = 'town';
  }

  // switch mood at the next bar; 'home' takes a seed (the owner's name) for its own key and chords
  setMood(name, seed) {
    const M = MOODS[name] || MOODS.town;
    if (this.moodName === name && this.seed === seed) return;
    this.moodName = name; this.seed = seed; this.pending = M;
  }
  applyMood(M) {
    this.M = M;
    const c = this.a.ctx;
    const h = this.moodName === 'home' && this.seed ? hash(this.seed) : null;
    this.prog = h != null ? M.progs[h % M.progs.length] : M.progs[Math.floor(Math.random() * M.progs.length)];
    this.key = h != null ? M.keys[(h >> 3) % M.keys.length] : M.keys[Math.floor(Math.random() * M.keys.length)];
    this.drums = M.drums !== 'none';
    if (!c || !this.lp) return;
    this.lp.frequency.setTargetAtTime(M.lp, c.currentTime, 0.8);
    this.crackleGain.gain.setTargetAtTime(M.crackle, c.currentTime, 0.8);
    this.echoSend.gain.setTargetAtTime(M.echo, c.currentTime, 0.8);
    this.fireGain.gain.setTargetAtTime(M.fire ? 0.06 : 0, c.currentTime, 1);
  }

  setup() {
    const c = this.a.ctx;
    if (!c || this.out) return;
    this.out = c.createGain();
    this.out.gain.value = this.level * 0.5;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = this.M.lp;
    lp.Q.value = 0.4;
    this.lp = lp;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 3;
    this.bus = c.createGain();
    this.bus.connect(lp).connect(comp).connect(this.out).connect(this.a.master);
    // echo: a soft tape delay for the dreamy and night moods
    this.echoSend = c.createGain(); this.echoSend.gain.value = this.M.echo;
    const dl = c.createDelay(1.5); dl.delayTime.value = 60 / 60 * 0.75;
    const fb = c.createGain(); fb.gain.value = 0.38;
    const elp = c.createBiquadFilter(); elp.type = 'lowpass'; elp.frequency.value = 1800;
    this.bus.connect(this.echoSend).connect(dl).connect(elp).connect(fb).connect(dl);
    elp.connect(lp);
    // wobble: slow pitch drift for that worn-tape feel
    this.wow = c.createOscillator();
    this.wow.frequency.value = 0.35;
    this.wowDepth = c.createGain();
    this.wowDepth.gain.value = 4; // cents-ish when routed to detune
    this.wow.connect(this.wowDepth);
    this.wow.start();
    // vinyl crackle + rain bed
    const len = c.sampleRate * 3;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.9 : (Math.random() * 2 - 1) * 0.012;
    const crackle = c.createBufferSource();
    crackle.buffer = buf; crackle.loop = true;
    const cg = c.createGain(); cg.gain.value = this.M.crackle;
    this.crackleGain = cg;
    const chp = c.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 900;
    crackle.connect(chp).connect(cg).connect(this.bus);
    crackle.start();
    // lantern fire: low, slow crackle (Lanternrest)
    const fire = c.createBufferSource(); fire.buffer = buf; fire.loop = true; fire.playbackRate.value = 0.45;
    const flp = c.createBiquadFilter(); flp.type = 'bandpass'; flp.frequency.value = 600; flp.Q.value = 0.6;
    this.fireGain = c.createGain(); this.fireGain.gain.value = 0;
    fire.connect(flp).connect(this.fireGain).connect(this.out);
    fire.start();
    const rain = c.createBufferSource();
    rain.buffer = this.a.noise; rain.loop = true;
    const rlp = c.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 2400;
    const rhp = c.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 400;
    this.rainGain = c.createGain(); this.rainGain.gain.value = 0.05;
    rain.connect(rhp).connect(rlp).connect(this.rainGain).connect(this.out);
    rain.start();
  }

  setLevel(v) {
    this.level = v;
    try { localStorage.setItem('rw.music', String(v)); } catch {}
    if (this.out) this.out.gain.setTargetAtTime(v * 0.5, this.a.ctx.currentTime, 0.2);
  }

  setRain(r) {
    this.rain = r;
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(0.05 + r * 0.45, this.a.ctx.currentTime, 2);
  }

  start() {
    if (!this.a.ctx) return;
    this.setup();
    if (this.on) return;
    this.on = true;
    this.next = this.a.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 60);
  }

  stop() {
    this.on = false;
    clearInterval(this.timer);
  }

  // ---- scheduler -----------------------------------------------------------
  schedule() {
    const c = this.a.ctx;
    const sixteenth = 60 / this.M.bpm / 4;
    while (this.next < c.currentTime + 0.25) {
      const s = this.step % 16;
      // swing the off-beat 16ths
      const swing = s % 2 === 1 ? (this.M.swing - 0.5) * 2 * sixteenth : 0;
      this.playStep(s, this.next + swing);
      this.next += sixteenth;
      this.step++;
      if (s === 15) this.nextBar();
    }
  }

  nextBar() {
    this.bar++;
    if (this.pending) { const M = this.pending; this.pending = null; this.bar = 0; this.applyMood(M); return; }
    if (this.bar % 8 === 0 && this.moodName !== 'home') {
      const M = this.M;
      this.prog = M.progs[Math.floor(Math.random() * M.progs.length)];
      if (Math.random() < 0.35) this.key = M.keys[Math.floor(Math.random() * M.keys.length)];
      // occasional drumless breakdown
      this.drums = M.drums !== 'none' && (M.drums === 'boss' || Math.random() > 0.2);
    }
  }

  playStep(s, t) {
    const M = this.M, beat = 60 / M.bpm;
    const every = M.chordEvery || 1;
    const [rootOff, ivs] = this.prog[Math.floor(this.bar / every) % 4];
    const root = this.key + rootOff - 12;
    const barStart = s === 0 && this.bar % every === 0;
    if (this.drums) {
      if (M.drums === 'lofi') {
        if (s === 0 || s === 10 || (s === 7 && Math.random() < 0.3)) this.kick(t);
        if (s === 4 || s === 12) this.snare(t);
        if (s % 2 === 0 && Math.random() < 0.92) this.hat(t, s % 4 === 0 ? 0.5 : 0.3);
        if (s % 2 === 1 && Math.random() < 0.12) this.hat(t, 0.18);
      } else if (M.drums === 'soft') {
        if (s === 0 || (s === 10 && Math.random() < 0.5)) this.kick(t, 0.55);
        if (s === 12) this.snare(t, 0.5);
        if (s % 4 === 2 && Math.random() < 0.8) this.hat(t, 0.25);
      } else if (M.drums === 'shaker') {
        if (s === 0 || s === 8) this.kick(t, 0.45);
        if (s % 2 === 0) this.shaker(t, s % 4 === 2 ? 0.6 : 0.35);
      } else if (M.drums === 'boss') {
        // war drums: driving kick with double-kick runs, a hard backbeat, 16th hats, crash on each phrase
        const fill = this.bar % 4 === 3 && s >= 8;
        if (!fill && (s % 4 === 0 || s === 6 || s === 10 || (s === 15 && Math.random() < 0.6) || (s % 2 === 1 && this.bar % 2 === 1 && s > 11))) this.kick(t, 1.5);
        if (!fill && (s === 4 || s === 12)) this.snare(t, 1.8);
        if (!fill && s === 14 && Math.random() < 0.35) this.snare(t, 0.7);
        if (!fill) this.hat(t, s % 4 === 0 ? 0.9 : s % 2 === 0 ? 0.6 : 0.4);
        if (fill) { this.tom(t, 210 - (s - 8) * 15, 1.3); if (s % 2 === 0) this.kick(t, 1.2); if (s === 15) this.snare(t, 1.6); }
        if (s === 0 && this.bar % 4 === 0) this.crash(t);
      }
    }
    if (barStart) {
      if (M.arp) this.arp(root, ivs, t, beat, M.inst);
      else this.chord(root, ivs, t, beat * 3.6 * every, M.chordVel || 1, M.inst);
      if (M.pad) this.pad(root, ivs, t, beat * 4 * every, M.pad);
      if (M.bell && this.bar % 2 === 0) this.bell(this.key - 12, t + beat * 0.02);
    }
    if (!M.arp && every === 1 && s === 8 && Math.random() < 0.45) this.chord(root, ivs.slice(1), t, beat * 1.6, 0.6, M.inst);
    if (M.bass === 'lofi' && (s === 0 || (s === 10 && Math.random() < 0.7) || (s === 14 && Math.random() < 0.25))) this.bass(root - 12 + (s === 14 ? 7 : 0), t, s === 0 ? 0.9 : 0.45);
    if (M.bass === 'drive' && s % 2 === 0) this.bass(root - 12 + (s === 14 ? 7 : 0), t, s % 4 === 0 ? 0.8 : 0.5);
    if (M.bass === 'drone' && barStart) this.bass(root - 12, t, 0.6, beat * 4 * every);
    // sparse pentatonic melody from chord tones
    if (s % 2 === 0 && Math.random() < M.lead) {
      const pool = [0, 2, 4, 7, 9, 12, 14].map((x) => this.key + (M.leadLow ? 0 : 12) + x);
      const m = pool[Math.floor(Math.random() * pool.length)], dur = beat * (Math.random() < 0.5 ? 0.5 : 1);
      if (M.inst === 'musicbox') this.musicbox(m + 12, t, dur * 2, 0.05); else if (M.inst === 'pluck') this.pluck(m, t, 0.06); else this.lead(m, t, dur);
    }
  }

  // ---- instruments -------------------------------------------------------------
  chord(root, ivs, t, dur, vel = 1, inst = 'rhodes') {
    ivs.forEach((iv, i) => {
      let m = root + iv;
      while (m < 52) m += 12;
      while (m > 76) m -= 12;
      const tt = t + i * 0.018 + Math.random() * 0.01, v = (0.09 - i * 0.008) * vel;
      if (inst === 'musicbox') this.musicbox(m + 12, tt, dur, v * 0.7);
      else if (inst === 'pluck') this.pluck(m, tt, v);
      else this.rhodes(m, tt, dur, v);
    });
  }

  // broken chord: one note per eighth, up then down
  arp(root, ivs, t, beat, inst) {
    const notes = ivs.map((iv) => { let m = root + iv; while (m < 57) m += 12; while (m > 81) m -= 12; return m; }).sort((a, b) => a - b);
    const seq = [...notes, ...notes.slice(1, -1).reverse()];
    for (let i = 0; i < 8; i++) {
      const m = seq[i % seq.length], tt = t + i * beat / 2 + Math.random() * 0.012;
      if (inst === 'musicbox') this.musicbox(m + 12, tt, beat * 2.5, 0.045); else this.pluck(m, tt, 0.07);
    }
  }

  // music box: bright sine with an inharmonic ping, a little out of tune (old and wound too often)
  musicbox(m, t, dur, vol) {
    const c = this.a.ctx;
    const off = (Math.random() - 0.5) * (this.M.detune || 0);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(2.6, dur + 0.8));
    const o1 = c.createOscillator(); o1.type = 'sine'; o1.frequency.value = mtof(m); o1.detune.value = off;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = mtof(m) * 4.2; o2.detune.value = off;
    const g2 = c.createGain(); g2.gain.setValueAtTime(0.35, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o1.connect(g); o2.connect(g2).connect(g); g.connect(this.bus);
    for (const o of [o1, o2]) { o.start(t); o.stop(t + 2.8); }
  }

  // plucked string: a bright attack that darkens quickly (folk guitar / lute)
  pluck(m, t, vol) {
    const c = this.a.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = (Math.random() - 0.5) * 6;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(3800, t); f.frequency.exponentialRampToValueAtTime(380, t + 0.35);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.8, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(f).connect(g).connect(this.bus);
    o.start(t); o.stop(t + 1.2);
  }

  // soft pad under everything: detuned triangles that swell in and out
  pad(root, ivs, t, dur, vol) {
    const c = this.a.ctx;
    for (const iv of ivs.slice(0, 3)) {
      let m = root + iv; while (m < 48) m += 12; while (m > 64) m -= 12;
      for (const d of [-7, 7]) {
        const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m); o.detune.value = d;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(this.bus); o.start(t); o.stop(t + dur + 0.05);
      }
    }
  }

  // a deep bronze bell far away (the drowned bell of Vael): inharmonic partials, long decay
  bell(m, t) {
    const c = this.a.ctx;
    const f = mtof(m);
    [[1, 0.07, 6], [2.0, 0.04, 4.5], [2.76, 0.03, 3.5], [5.4, 0.015, 2], [0.5, 0.05, 7]].forEach(([r, v, d]) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(this.bus); o.start(t); o.stop(t + d + 0.1);
    });
  }

  rhodes(m, t, dur, vol) {
    const c = this.a.ctx;
    const f = mtof(m);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(vol * 0.45, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const o1 = c.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.001;
    const o2g = c.createGain(); o2g.gain.setValueAtTime(0.25, t); o2g.gain.exponentialRampToValueAtTime(0.02, t + 0.6);
    // bell-ish FM tine
    const mod = c.createOscillator(); mod.frequency.value = f * 7;
    const modg = c.createGain(); modg.gain.setValueAtTime(f * 0.6, t); modg.gain.exponentialRampToValueAtTime(1, t + 0.25);
    mod.connect(modg).connect(o1.frequency);
    this.wowDepth.connect(o1.detune);
    // tremolo
    const trem = c.createOscillator(); trem.frequency.value = 4.2;
    const tg = c.createGain(); tg.gain.value = 0.18;
    const amp = c.createGain(); amp.gain.value = 0.82;
    trem.connect(tg).connect(amp.gain);
    o1.connect(amp); o2.connect(o2g).connect(amp);
    amp.connect(g).connect(this.bus);
    for (const o of [o1, o2, mod, trem]) { o.start(t); o.stop(t + dur + 0.1); }
  }

  bass(m, t, vel, len = 0.9) {
    const c = this.a.ctx;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * vel, t + (len > 2 ? 0.6 : 0.02));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(lp).connect(g).connect(this.bus);
    o.start(t); o.stop(t + len + 0.1);
  }

  lead(m, t, dur) {
    const c = this.a.ctx;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m);
    const vib = c.createOscillator(); vib.frequency.value = 5;
    const vg = c.createGain(); vg.gain.value = 3;
    vib.connect(vg).connect(o.detune);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.3);
    o.connect(lp).connect(g).connect(this.bus);
    for (const x of [o, vib]) { x.start(t); x.stop(t + dur + 0.4); }
  }

  kick(t, vel = 1) {
    const c = this.a.ctx;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(this.bus);
    o.start(t); o.stop(t + 0.4);
  }

  noiseHit(t, type, freq, q, vol, dur) {
    const c = this.a.ctx;
    const s = c.createBufferSource();
    s.buffer = this.a.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.bus);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }

  snare(t, vel = 1) {
    this.noiseHit(t, 'bandpass', 1900, 0.8, 0.22 * vel, 0.22);
    if (vel > 1.2) this.noiseHit(t, 'highpass', 3500, 0.5, 0.08 * vel, 0.14); // crack
    const c = this.a.ctx;
    const o = c.createOscillator(); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.1);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08 * vel, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.15);
  }

  hat(t, vel) { this.noiseHit(t, 'highpass', 7500, 0.7, 0.05 * vel, 0.05); }
  shaker(t, vel) { this.noiseHit(t, 'bandpass', 5200, 1.4, 0.05 * vel, 0.09); }
  tom(t, f, vel = 1) {
    const c = this.a.ctx;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.25);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * vel, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.35);
    this.noiseHit(t, 'lowpass', 900, 0.5, 0.06 * vel, 0.12); // stick
  }
  crash(t) { this.noiseHit(t, 'highpass', 4200, 0.4, 0.16, 1.6); this.noiseHit(t, 'bandpass', 9000, 0.6, 0.06, 1.2); }
}
