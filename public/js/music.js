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
const BPM = 74;
const SWING = 0.62;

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
  }

  setup() {
    const c = this.a.ctx;
    if (!c || this.out) return;
    this.out = c.createGain();
    this.out.gain.value = this.level * 0.5;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    lp.Q.value = 0.4;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 3;
    this.bus = c.createGain();
    this.bus.connect(lp).connect(comp).connect(this.out).connect(this.a.master);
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
    const cg = c.createGain(); cg.gain.value = 0.35;
    const chp = c.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 900;
    crackle.connect(chp).connect(cg).connect(this.bus);
    crackle.start();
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
    const sixteenth = 60 / BPM / 4;
    while (this.next < c.currentTime + 0.25) {
      const s = this.step % 16;
      // swing the off-beat 16ths
      const swing = s % 2 === 1 ? (SWING - 0.5) * 2 * sixteenth : 0;
      this.playStep(s, this.next + swing);
      this.next += sixteenth;
      this.step++;
      if (s === 15) this.nextBar();
    }
  }

  nextBar() {
    this.bar++;
    if (this.bar % 8 === 0) {
      this.prog = PROGRESSIONS[Math.floor(Math.random() * PROGRESSIONS.length)];
      if (Math.random() < 0.35) this.key = KEYS[Math.floor(Math.random() * KEYS.length)];
      // occasional drumless breakdown
      this.drums = Math.random() > 0.2;
    }
  }

  playStep(s, t) {
    const [rootOff, ivs] = this.prog[this.bar % 4];
    const root = this.key + rootOff - 12;
    if (this.drums) {
      if (s === 0 || s === 10 || (s === 7 && Math.random() < 0.3)) this.kick(t);
      if (s === 4 || s === 12) this.snare(t);
      if (s % 2 === 0 && Math.random() < 0.92) this.hat(t, s % 4 === 0 ? 0.5 : 0.3);
      if (s % 2 === 1 && Math.random() < 0.12) this.hat(t, 0.18);
    }
    if (s === 0) this.chord(root, ivs, t, 60 / BPM * 3.6);
    if (s === 8 && Math.random() < 0.45) this.chord(root, ivs.slice(1), t, 60 / BPM * 1.6, 0.6);
    if (s === 0 || (s === 10 && Math.random() < 0.7) || (s === 14 && Math.random() < 0.25)) this.bass(root - 12 + (s === 14 ? 7 : 0), t, s === 0 ? 0.9 : 0.45);
    // sparse pentatonic melody from chord tones
    if (s % 2 === 0 && Math.random() < 0.13) {
      const pool = [0, 2, 4, 7, 9, 12, 14].map((x) => this.key + 12 + x);
      this.lead(pool[Math.floor(Math.random() * pool.length)], t, 60 / BPM * (Math.random() < 0.5 ? 0.5 : 1));
    }
  }

  // ---- instruments -------------------------------------------------------------
  chord(root, ivs, t, dur, vel = 1) {
    ivs.forEach((iv, i) => {
      let m = root + iv;
      while (m < 52) m += 12;
      while (m > 76) m -= 12;
      this.rhodes(m, t + i * 0.018 + Math.random() * 0.01, dur, (0.09 - i * 0.008) * vel);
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

  bass(m, t, vel) {
    const c = this.a.ctx;
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * vel, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(lp).connect(g).connect(this.bus);
    o.start(t); o.stop(t + 1);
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

  kick(t) {
    const c = this.a.ctx;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.005);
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

  snare(t) {
    this.noiseHit(t, 'bandpass', 1900, 0.8, 0.22, 0.22);
    const c = this.a.ctx;
    const o = c.createOscillator(); o.frequency.setValueAtTime(200, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.1);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.15);
  }

  hat(t, vel) { this.noiseHit(t, 'highpass', 7500, 0.7, 0.05 * vel, 0.05); }
}
