import { TILE, T } from '/shared/catalog.js';

// Recorded sound effects (CC0, see CREDITS.md) for the sounds that should feel real: swings,
// hits, spells, coins, monsters. Each game sound maps to one or more layers; a random variant
// plays with a little pitch wobble so repeats don't sound robotic. UI blips stay synthesised.
// [bank, gain, pitch] (+ synth: also play the old synth layer)
const SFX = {
  // creature voices (CC0 creature SFX by rubberduck)
  howl: { layers: [['howl', 0.55]] },
  shriek: { layers: [['shriek', 0.45]] },
  chitter: { layers: [['chitter', 0.5]] },
  chomp: { layers: [['chomp', 0.6]] },
  cackle: { layers: [['cackle', 0.45]] },
  dragonroar: { layers: [['dragonroar', 0.7]] },
  undead: { layers: [['undead', 0.5]] },
  gurgle: { layers: [['gurgle', 0.55]] },
  beastdie: { layers: [['beastdie', 0.5]] },
  swish: { layers: [['swish', 0.45]] },
  // Knights: heavy blade swings and metal-on-metal hits (JC Sounds Fantasy SFX Pack Vol 1, CC-BY 4.0)
  kswing: { layers: [['kswing', 0.5]] },
  arrowshot: { layers: [['swish', 0.35, 1.5]] },
  khit: { layers: [['khit', 0.5], ['hit', 0.2]] },
  kcrit: { layers: [['khit', 0.7, 0.85], ['crit', 0.35]] },
  // the Mage's fireball and the flamebolt rune (same pack)
  firecast: { layers: [['firecast', 0.55]] },
  fireimpact: { layers: [['fireimpact', 0.6]] },
  // menus (Kenney Interface Sounds, CC0)
  confirm: { layers: [['uiconfirm', 0.4]] },
  error: { layers: [['uierror', 0.4]] },
  unlock: { layers: [['uiunlock', 0.45]] },
  question: { layers: [['uiquestion', 0.45]] },
  // footsteps (Fantozzi, CC0)
  // (the pack's "stone" steps sound softer than its "sand" ones, so they're used the other way round)
  stepgrass: { layers: [['stepstone', 0.22]] },
  stepstone: { layers: [['stepgrass', 0.2]] },
  hit: { layers: [['hit', 0.55], ['blade', 0.22]] },
  crit: { layers: [['crit', 0.8], ['blade', 0.35]] },
  hurt: { layers: [['hurt', 0.6]] },
  fireball: { layers: [['fire', 0.55]] },
  meteor: { layers: [['fire', 0.7, 0.8]], synth: true },
  cast: { layers: [['cast', 0.35]] },
  nova: { layers: [['frost', 0.55]] },
  blizzard: { layers: [['frost', 0.35, 0.9]], synth: true },
  judgement: { layers: [['holy', 0.55]], synth: true },
  rally: { layers: [['holy', 0.45, 1.1]] },
  coin: { layers: [['coin', 0.45]] },
  lootbeam: { layers: [['gem', 0.55]] },
  poof: { layers: [['poof', 0.3]] },
  thud: { layers: [['thud', 0.55]] },
  quake: { layers: [['quake', 0.6, 0.8]], synth: true },
  boom: { layers: [['quake', 0.55, 0.7]], synth: true },
  bossroar: { layers: [['roar', 0.75]] },
  place: { layers: [['uidrop', 0.4], ['place', 0.2]] },
  whirlwind: { layers: [['swish', 0.5, 0.8], ['swish', 0.35, 1.2]] },
  volley: { layers: [['swish', 0.3, 1.6]] },
  summonfx: { layers: [['cast', 0.35, 0.7]], synth: true },
};

export class Audio {
  constructor() {
    this.ctx = null;
    let v = 0.6;
    try { v = Number(localStorage.getItem('rw.volume') ?? 0.6); } catch {}
    this.volume = Number.isFinite(v) ? v : 0.6;
    this.nextCheck = 0;
    this.nextBird = 0;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(c.destination);
    this.loadSamples();
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.5 + last * 3; }
    // river ambience: looped brown-ish noise through a lowpass
    const src = c.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const bp = c.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 2200; bp.gain.value = 6;
    this.riverGain = c.createGain(); this.riverGain.gain.value = 0;
    src.connect(lp).connect(bp).connect(this.riverGain).connect(this.master);
    src.start();
    // crickets: amplitude-modulated high sine
    const osc = c.createOscillator(); osc.frequency.value = 4400;
    const am = c.createGain(); am.gain.value = 0;
    const lfo = c.createOscillator(); lfo.frequency.value = 18;
    const lfoGain = c.createGain(); lfoGain.gain.value = 0.5;
    lfo.connect(lfoGain).connect(am.gain);
    this.cricketGain = c.createGain(); this.cricketGain.gain.value = 0;
    osc.connect(am).connect(this.cricketGain).connect(this.master);
    osc.start(); lfo.start();
  }

  setVolume(v) {
    this.volume = v;
    try { localStorage.setItem('rw.volume', String(v)); } catch {}
    if (this.master) this.master.gain.value = v;
  }

  stopAmbience() {
    if (!this.ctx) return;
    this.riverGain.gain.value = 0;
    this.cricketGain.gain.value = 0;
  }

  env(node, t, a, d, peak = 1) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + a);
    node.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    this.env(g, t, 0.005, dur, vol * (this.dist ?? 1));
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hiss(dur, freq, vol, type = 'bandpass', q = 1, delay = 0) {
    const c = this.ctx;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    this.env(g, t, 0.004, dur, vol * (this.dist ?? 1));
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  // Cute gibberish voice: one short vowel-ish blip per syllable.
  // voice = { base (Hz), wobble, type }
  babble(ch, voice) {
    if (!this.ctx || this.volume <= 0) return;
    const c = this.ctx, t = c.currentTime;
    const code = ch.toLowerCase().charCodeAt(0);
    const vowel = 'aeiou'.includes(ch.toLowerCase());
    const f = voice.base * (1 + (((code * 7) % 11) - 5) * 0.035 * voice.wobble) * (vowel ? 1.12 : 1);
    const o = c.createOscillator();
    o.type = voice.type || 'square';
    o.frequency.setValueAtTime(f * 1.25, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    o.frequency.exponentialRampToValueAtTime(f * (vowel ? 1.1 : 0.85), t + 0.07);
    // a soft lowpass "mouth" makes it sound like a voice, not a beep
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = f * (vowel ? 5 : 3.5); lp.Q.value = 3;
    const g = c.createGain();
    this.env(g, t, 0.006, 0.085, 0.26);
    o.connect(lp).connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.12);
  }

  // living ambience: birds by day, crickets at night (called every frame)
  ambient(dt, night, rain) {
    if (!this.ctx || this.volume <= 0) return;
    this.ambT = (this.ambT ?? 2) - dt;
    if (this.ambT > 0) return;
    if (rain > 0.4) { this.ambT = 3; return; }
    if (night < 0.4) {
      this.ambT = 2 + Math.random() * 5;
      const base = 2200 + Math.random() * 1600, n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) this.tone('sine', base * (1 + Math.random() * 0.15), base * (1.3 + Math.random() * 0.3), 0.07, 0.025, i * (0.09 + Math.random() * 0.05));
    } else {
      this.ambT = 0.9 + Math.random() * 1.2;
      for (let i = 0; i < 3; i++) this.tone('square', 4600, 4500, 0.03, 0.008, i * 0.06);
    }
  }

  async loadSamples() {
    this.banks = {};
    try {
      const v = window.__RW_V ? `?v=${window.__RW_V}` : '';
      const man = await (await fetch(`/assets/sfx/manifest.json${v}`)).json();
      await Promise.all(Object.entries(man).map(async ([bank, files]) => {
        this.banks[bank] = (await Promise.all(files.map(async (f) => {
          try { return await this.ctx.decodeAudioData(await (await fetch(`/assets/sfx/${f}${v}`)).arrayBuffer()); } catch { return null; }
        }))).filter(Boolean);
      }));
    } catch { /* synth fallback */ }
  }

  sample(bank, gain = 0.5, pitch = 1) {
    const list = this.banks?.[bank];
    if (!list?.length) return false;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = pitch * (0.93 + Math.random() * 0.14);
    const g = c.createGain(); g.gain.value = gain * (this.dist ?? 1);
    src.connect(g).connect(this.master);
    src.start();
    return true;
  }

  // vol < 1 for sounds that happen some distance away (see Game.sfxAt)
  play(name, pitch = 1, vol = 1) {
    if (!Number.isFinite(pitch) || pitch <= 0) pitch = 1;
    if (!this.ctx || this.volume <= 0 || !(vol > 0.02)) return;
    const prev = this.dist;
    this.dist = vol;
    try { this.playNow(name, pitch); } finally { this.dist = prev; }
  }

  playNow(name, pitch = 1) {
    const S = SFX[name];
    if (S) {
      let ok = false;
      for (const [bank, gain, p] of S.layers) ok = this.sample(bank, gain, (p || 1) * pitch) || ok;
      if (ok && !S.synth) return; // recorded sound played; otherwise fall through to the synth
    }
    switch (name) {
      case 'place': this.tone('triangle', 520 * pitch, 780 * pitch, 0.09, 0.22); this.hiss(0.05, 1800, 0.08); break;
      case 'erase': this.hiss(0.14, 900, 0.18, 'lowpass'); this.tone('sine', 400, 180, 0.12, 0.12); break;
      case 'click': this.tone('square', 900, 900, 0.03, 0.05); break;
      case 'chat': this.tone('sine', 880, 990, 0.08, 0.08); break;
      case 'emote': this.tone('triangle', 660, 990, 0.12, 0.12); this.tone('triangle', 990, 1320, 0.1, 0.1, 0.08); break;
      case 'whoosh': this.hiss(0.6, 600, 0.3, 'bandpass', 0.6); [523, 659, 784, 1046].forEach((f, i) => this.tone('sine', f, f, 0.25, 0.1, 0.1 + i * 0.07)); break;
      case 'hit': this.hiss(0.07, 1800, 0.22, 'bandpass', 1.5); this.tone('square', 220, 110, 0.08, 0.1); break;
      case 'crit': this.hiss(0.12, 2600, 0.3, 'bandpass', 1); this.tone('square', 660, 180, 0.15, 0.14); this.tone('triangle', 1320, 990, 0.12, 0.08, 0.03); break;
      case 'poof': this.hiss(0.25, 900, 0.22, 'lowpass'); [784, 988, 1175].forEach((f, i) => this.tone('triangle', f, f, 0.09, 0.07, i * 0.04)); break;
      case 'combo': { const b = 440 * Math.pow(2, Math.min(pitch, 8) / 12); [b, b * 1.25, b * 1.5].forEach((f, i) => this.tone('square', f, f, 0.07, 0.06, i * 0.05)); break; }
      case 'whirlwind': this.hiss(0.35, 1400, 0.16); this.tone('sawtooth', 220, 660, 0.3, 0.06); break;
      case 'quake': this.tone('sine', 90, 40, 0.6, 0.4); this.hiss(0.5, 300, 0.3, 'lowpass'); break;
      case 'rally': [392, 523, 659, 784].forEach((f, i) => this.tone('square', f, f, 0.18, 0.07, i * 0.06)); break;
      case 'volley': for (let i = 0; i < 5; i++) this.hiss(0.06, 3000, 0.08, 'highpass', 1, i * 0.025); break;
      case 'mark': this.tone('triangle', 880, 1760, 0.25, 0.1); this.tone('triangle', 1320, 2640, 0.2, 0.06, 0.08); break;
      case 'rain': for (let i = 0; i < 8; i++) this.hiss(0.05, 2600, 0.06, 'highpass', 1, 0.25 + i * 0.12); break;
      case 'fireball': this.hiss(0.3, 900, 0.14, 'lowpass'); this.tone('sawtooth', 300, 120, 0.3, 0.06); break;
      case 'judgement': this.tone('sawtooth', 220, 880, 0.3, 0.08); [523, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.4, 0.1, 0.05 + i * 0.05)); this.hiss(0.4, 2000, 0.12); break;
      case 'storm': for (let i = 0; i < 12; i++) this.hiss(0.05, 3200, 0.07, 'highpass', 1, i * 0.04); break;
      case 'blizzard': for (let i = 0; i < 6; i++) { this.hiss(0.3, 5000, 0.08, 'highpass', 1, 0.3 + i * 0.38); this.tone('sine', 1760, 1320, 0.2, 0.04, 0.3 + i * 0.38); } break;
      case 'warn': this.tone('square', 880, 880, 0.05, 0.03); break;
      case 'thud': this.tone('sine', 110, 50, 0.25, 0.2); this.hiss(0.15, 400, 0.1, 'lowpass'); break;
      case 'bossroar': this.tone('sawtooth', 160, 70, 0.9, 0.14); this.tone('sawtooth', 240, 90, 0.8, 0.08, 0.05); this.hiss(0.7, 500, 0.18, 'lowpass'); break;
      case 'cast': this.tone('sine', 300, 900, 0.35, 0.04); this.tone('triangle', 600, 1200, 0.3, 0.03, 0.05); break;
      case 'zap': this.hiss(0.18, 3500, 0.18, 'highpass'); this.tone('sawtooth', 1400, 200, 0.15, 0.06); break;
      case 'lootbeam': [1046, 1318, 1568, 2093].forEach((f, i) => this.tone('sine', f, f, 0.3, 0.06, i * 0.06)); break;
      case 'summonfx': this.tone('sawtooth', 120, 240, 0.35, 0.06); this.hiss(0.3, 600, 0.08, 'lowpass'); break;
      case 'boom': this.tone('sine', 120, 35, 0.5, 0.35); this.hiss(0.45, 700, 0.3, 'lowpass'); break;
      case 'nova': this.tone('sine', 1760, 880, 0.4, 0.1); this.hiss(0.3, 4000, 0.1, 'highpass'); break;
      case 'meteor': this.tone('sawtooth', 900, 120, 0.9, 0.07); break;
      case 'class': [392, 494, 587, 784, 988, 1175].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.12, i * 0.09)); break;
      case 'levelup': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone('triangle', f, f * 1.01, 0.22, 0.14, i * 0.08)); this.tone('sine', 1568, 2093, 0.5, 0.06, 0.4); break;
      case 'bounty': [659, 784, 988, 1318].forEach((f, i) => this.tone('square', f, f, 0.12, 0.08, i * 0.07)); break;
      case 'hurt': this.tone('sawtooth', 300, 120, 0.18, 0.12); this.hiss(0.1, 500, 0.15, 'lowpass'); break;
      case 'down': [392, 330, 262, 196].forEach((f, i) => this.tone('triangle', f, f * 0.98, 0.25, 0.12, i * 0.14)); break;
      case 'coin': this.tone('square', 1318, 1318, 0.05, 0.05); this.tone('square', 1760, 1760, 0.09, 0.05, 0.05); break;
      case 'orb': this.tone('sine', 1400 + Math.random() * 600, 2200, 0.05, 0.035); break;
      case 'swish': this.hiss(0.16, 2600, 0.16, 'bandpass', 0.8); this.tone('sine', 520, 220, 0.12, 0.05); break;
      case 'blink': [880, 1320, 1760].forEach((f, i) => this.tone('sine', f, f * 1.5, 0.12, 0.06, i * 0.03)); this.hiss(0.18, 5200, 0.1, 'highpass', 1); break;
      case 'dash': this.hiss(0.22, 1500, 0.24, 'bandpass', 0.7); this.tone('sine', 300, 900, 0.14, 0.06); this.hiss(0.12, 4200, 0.08, 'highpass', 1, 0.05); break;
      case 'error': this.tone('square', 220, 180, 0.12, 0.06); break;
      case 'join': [392, 523, 659].forEach((f, i) => this.tone('triangle', f, f, 0.2, 0.12, i * 0.09)); break;
      default:
    }
  }

  footstep(terrain) {
    if (!this.ctx || this.volume <= 0) return;
    const f = { [T.grass]: 900, [T.meadow]: 900, [T.dirt]: 600, [T.sand]: 1400, [T.cobble]: 2400, [T.planks]: 380, [T.tiles]: 2600 }[terrain] || 800;
    const hard = terrain === T.planks || terrain === T.cobble || terrain === T.tiles;
    this.hiss(hard ? 0.05 : 0.07, f * (0.9 + Math.random() * 0.2), hard ? 0.12 : 0.07, 'bandpass', hard ? 3 : 1.2);
    if (terrain === T.planks) this.tone('sine', 180, 120, 0.06, 0.08);
  }

  // Update ambience from the player's surroundings (throttled)
  listener(world, x, y, night) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now > this.nextCheck) {
      this.nextCheck = now + 0.4;
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      let water = 0;
      for (let dy = -7; dy <= 7; dy += 1) for (let dx = -7; dx <= 7; dx += 1) {
        const g = world.terrain(tx + dx, ty + dy);
        if (g === T.water || g === T.deep) water += 1 / (1 + Math.hypot(dx, dy) * 0.6);
      }
      this.riverGain.gain.setTargetAtTime(Math.min(0.16, water * 0.006), now, 0.5);
      this.cricketGain.gain.setTargetAtTime(night * 0.012, now, 1);
    }
    // birds by day
    if (night < 0.4 && now > this.nextBird) {
      this.nextBird = now + 2 + Math.random() * 6;
      const base = 2200 + Math.random() * 1600;
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) this.tone('sine', base * (1 + Math.random() * 0.2), base * (0.7 + Math.random() * 0.6), 0.07, 0.025 * (1 - night), i * 0.11);
    }
  }
}
