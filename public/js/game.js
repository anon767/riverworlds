import { DT, TICK_RATE, BTN, DASH, dashCooldown, dashCharges, dashTicks, stepPlayer, makeState, copyState } from '/shared/sim.js';
import { TILE, CHUNK, OBJ_BY_ID, TERRAIN, DEFAULT_LOOK, CREEPS, occupiedOffsets, isWaterTerrain, terrainWalkable, T, CHEST_SLOTS, WARDROBE_ITEMS } from '/shared/catalog.js';
import { CREEP_KIND_LIST } from './creepkinds.js';
import { RPG } from './rpg.js';
import { WorldFx } from './worldfx.js';
import { ELEMENTS } from '/shared/spells.js';
import { ALL_NODES } from '/shared/tree.js';
const stFlags = (b) => ({ burn: !!(b & 128), chill: !!(b & 256), shock: !!(b & 512), poison: !!(b & 1024), curse: !!(b & 2048), root: !!(b & 4096), silence: !!(b & 8192), blind: !!(b & 32768), frozenSt: !!(b & 65536) });
// runes sound like their element: fire roars, frost shatters, lightning zaps, holy rings
const EL_SOUND = { fire: 'fireball', frost: 'nova', shock: 'zap', holy: 'rally', shadow: 'cast', poison: 'cast', arcane: 'cast' };
const RUNE_SOUND = { vortex: 'whirlwind', bolt: 'fireball', pierce: 'volley', chain: 'zap', nova: 'nova', field: 'zap', ground: 'cast', storm: 'zap', strike: 'zap', line: 'blizzard', orb: 'nova', beam: 'cast', detonate: 'boom', smite: 'judgement' };
import { BOSSES } from '/shared/bosses.js';
import { CLASSES, skillsFor } from '/shared/classes.js';
import { RARITIES } from '/shared/items.js';
import { DreamRoom } from './dream.js';
import { Critters } from './critters.js';
import { statue, arenaInfo } from './vael.js';
import { statueStage, STATUE_AT, MOTH_DREAMS } from '/shared/lore.js';
import { inRiftZone, RIFT_DREAM_FIRST, RIFT_DREAM_AGAIN, RIFT_LEVEL, RIFT_MOTH_SAYS, riftFee } from '/shared/rifts.js';
import { ClientWorld } from './chunks.js';

const BUILD_RANGE = 12;

export class Game {
  constructor({ renderer, net, input, ui, audio, music }) {
    this.music = music;
    this.r = renderer;
    this.net = net;
    this.input = input;
    this.ui = ui;
    this.audio = audio;
    this.world = new ClientWorld();
    this.roster = new Map();
    this.vis = new Map();
    this.snaps = [];
    this.pending = [];
    this.seq = 0;
    this.me = null;
    this.prev = null;
    this.visOff = { x: 0, y: 0 };
    this.acc = 0;
    this.renderTick = null;
    this.claims = new Map();
    this.build = { on: false, sel: { layer: 'o', id: OBJ_BY_ID.find((o) => o && o.key === 'oak').id }, tool: 'paint', size: 1, stroke: new Set(), queue: [] };
    this.rustle = new Map();
    this.running = false;
    this.fx = { floaters: [], orbs: [], bursts: [], skills: [] };
    this.skillCd = {};
    this.wfx = new WorldFx();
    this.bossList = [];
    this.cls = null;
    this.npcs = [];
    this.rpg = new RPG(ui, (m) => net.send(m));
    this.rpg.getLook = () => this.look;
    this.hitstop = 0;
    this.party = [];
  }

  // ---- lifecycle -------------------------------------------------------------
  start(w) {
    this.kinds = w.kinds || null;
    this.partyToken = w.partyToken;
    this.myId = w.id;
    this.myName = w.name;
    this.guest = w.guest;
    this.admin = w.admin;
    this.look = w.look;
    this.classic = w.classic;
    this.me = makeState(w.x, w.y);
    this.prev = copyState(this.me);
    this.r.follow(w.x, w.y - 8, 0, true);
    this.dayLen = w.day.len;
    this.dayAt = { phase: w.day.phase, t: performance.now() };
    this.setClaims(w.claims);
    this.arenas = w.arenas || [];
    this.towns = w.towns || [];
    arenaInfo.list = this.arenas;
    this.running = true;
    this.last = performance.now();
    const loop = (t) => { if (!this.running) return; this.frame(t); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  stop() { this.running = false; cancelAnimationFrame(this.raf); this.audio.stopAmbience(); }

  setClaims(list) {
    this.claims = new Map(list.map(([cx, cy, owner]) => [`${cx},${cy}`, owner]));
  }

  claimAt(cx, cy) {
    if (Math.abs(cx + 0.5) <= 1.5 && Math.abs(cy + 0.5) <= 1.5) return 'protected';
    return this.claims.get(`${cx},${cy}`) || null;
  }

  canEdit(tx, ty) {
    if (this.admin) return true;
    if ((this.st?.level || 1) < 11) return false;
    const c = this.claimAt(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK));
    return c === this.myName; // only on your own plot
  }

  // ---- network ----------------------------------------------------------------
  onMessage(m) {
    switch (m.t) {
      case 'chunk': {
        this.world.setChunk(m.c);
        break;
      }
      case 'tiles': {
        // play a sound / particles for edits by others near us
        this.world.applyTiles(m);
        break;
      }
      case 'roster': {
        const prev = this.roster;
        this.roster = new Map(m.list.map(([id, name, look, guest, admin, level, party, cls, title, auras]) => [id, { id, name, look, guest: !!guest, admin: !!admin, level, party, cls, title, auras: auras ? auras.split(',').map((a) => a.split(':')) : [] }]));
        const me = this.roster.get(this.myId);
        if (me) this.look = me.look;
        this.ui.setRoster(this.roster, this.myId);
        if (m.today != null) this.ui.setToday(m.today);
        void prev;
        break;
      }
      case 'chat': {
        const p = this.roster.get(m.id);
        const v = this.visFor(m.id);
        v.bubble = { text: m.m, age: 0, action: !!m.action };
        this.ui.chat((m.party ? '[party] ' : '') + (p ? p.name : '?'), m.m, !!m.action, m.id === this.myId);
        this.audio.play('chat');
        break;
      }
      case 'sys': this.ui.sys(m.m); break;
      case 'toast': this.ui.toast(m.m, m.bad); if (m.bad) this.audio.play('error'); break;
      case 'emote': { const v = this.visFor(m.id); v.emote = { e: m.e, age: 0 }; this.sfxFrom('emote', m.id); break; }
      case 'claims': this.setClaims(m.list); this.ui.updateLocation(); break;
      case 'teleport': {
        this.me.x = m.x; this.me.y = m.y;
        this.prev = copyState(this.me);
        this.pending = [];
        this.visOff.x = this.visOff.y = 0;
        this.r.follow(m.x, m.y - 8, 0, true);
        this.world.dropFar(Math.floor(m.x / TILE / CHUNK), Math.floor(m.y / TILE / CHUNK), 3);
        this.audio.play('whoosh');
        if (m.note) this.ui.toast(m.note);
        break;
      }
      case 'arenaTop': this.ui.setArenaTop(m.list, m.me); break;
      case 'arenaBoard': this.ui.openArenaBoard(m); break;
      case 'waystones': this.ui.openWaystones(m.list, (w) => this.net.send({ t: 'travel', x: w.x, y: w.y, home: !!w.home })); break;
      case 'act': {
        if (m.id === this.myId) break;
        if (m.a === 'dash') { this.visFor(m.id).dashAt = performance.now(); this.sfxFrom('dash', m.id); break; }
        if (m.a === 'blink') { const v = this.visFor(m.id); v.blinkAt = performance.now(); v.blinkFrom = { x: m.x, y: m.y }; this.sfxFrom('blink', m.id); break; }
        { const v = this.visFor(m.id); v.slashT = 0; v.slashFace = m.f; this.sfxFrom(this.roster.get(m.id)?.cls === 'knight' ? 'kswing' : 'swish', m.id); }
        break;
      }
      case 'spent':
        this.fx.floaters.push({ x: this.me.x, y: this.me.y - 58, text: m.n > 0 ? `-${m.n} 🪙` : `+${-m.n} 🪙`, color: m.n > 0 ? '#ffd23f' : '#9dff8a', size: 14, t: 0, max: 1, vy: -40 });
        break;
      case 'dodged':
        this.fx.floaters.push({ x: this.me.x, y: this.me.y - 56, text: 'Dodged!', color: '#bfe8ff', size: 15, t: 0, max: 0.8, vy: -50 });
        break;
      case 'stats':
        this.st = m;
        this.dead = m.dead;
        this.ui.setStats(m);
        this.rpg.level = m.level;
        this.r.myLevel = m.level;
        break;
      case 'xp': {
        const at = m.x != null ? { x: m.x, y: m.y - 20 } : { x: this.me.x, y: this.me.y - 70 };
        this.fx.floaters.push({ x: at.x, y: at.y, text: m.reason === 'stored' ? `+${m.n} XP stored` : `+${m.n} XP`, color: m.reason === 'stored' ? '#c8c0b0' : '#9fe6ff', size: m.n >= 50 ? 18 : 14, t: 0, max: 1.4, vy: -26 });
        if (m.reason === 'stored') { if (this.quests) { this.quests.banked = m.banked; this.ui.setQuests(this.quests); } break; }
        if (m.x != null) for (let i = 0; i < Math.min(14, 3 + Math.floor(m.n / 8)); i++) this.fx.orbs.push({ x: m.x + (Math.random() - 0.5) * 20, y: m.y - 10 + (Math.random() - 0.5) * 20, vx: (Math.random() - 0.5) * 220, vy: -120 - Math.random() * 120, t: 0, delay: 0.25 + i * 0.03 });
        if (m.combo) this.ui.combo(m.combo);
        if (m.combo >= 3) this.audio.play('combo', Math.min(m.combo, 8));
        this.ui.xpGain();
        if (m.reason && !/^(Defeated|Building|Party)/.test(m.reason)) this.ui.toast(`${m.reason}  +${m.n} XP`);
        break;
      }
      case 'levelup':
        this.ui.levelUp(m.level, m.unlocks);
        this.audio.play('levelup');
        this.fx.bursts.push({ x: this.me.x, y: this.me.y - 30, t: 0, max: 1.2, gold: true });
        this.r.shake(6);
        break;
      case 'hit': {
        const me = m.by === this.myId;
        const elc = m.el && ELEMENTS[m.el] ? ELEMENTS[m.el].color : null;
        const eff = m.ef === 1 ? 'WEAK! ' : m.ef >= 2 ? 'RESIST ' : '';
        this.fx.floaters.push({ x: m.x + (Math.random() - 0.5) * 16, y: m.y - 30, text: `${eff}${m.a}${m.c ? '!' : ''}`, color: m.pid === this.myId ? '#ff6b6b' : m.ef >= 2 ? '#a8a0a0' : m.c ? '#ffd23f' : elc || '#ffffff', size: m.dot ? 11 : m.ef === 1 ? 20 : m.c ? 22 : 15, t: 0, max: m.dot ? 0.6 : 0.9, vy: -60, crit: !!m.c || m.ef === 1 });
        if (me && !m.dot && !m.q) { this.audio.play(this.cls === 'knight' ? (m.c ? 'kcrit' : 'khit') : m.c ? 'crit' : 'hit'); this.hitstop = m.c ? 0.09 : 0.05; this.r.shake(m.c ? 5 : 2.5); } // auras, passives and damage ticks stay quiet
        if (m.k) {
          this.fx.bursts.push({ x: m.x, y: m.y - 10, t: 0, max: 0.6, gold: !!m.e });
          // other players' kills: only audible close by (the server tells everyone within ~70 tiles)
          if (me) this.audio.play('poof'); else this.sfxAt('poof', m.x, m.y);
          if (m.e) { if (me) { this.r.shake(7); this.audio.play('levelup'); } else this.sfxAt('levelup', m.x, m.y); }
        }
        break;
      }
      case 'hurt':
        this.ui.hurtFlash();
        this.r.shake(5);
        this.audio.play('hurt');
        this.fx.floaters.push({ x: this.me.x, y: this.me.y - 60, text: `-${m.dmg}`, color: '#ff5d6c', size: 17, t: 0, max: 0.9, vy: -50 });
        break;
      case 'phit': { const v = this.visFor(m.id); v.flash = 0.15; break; }
      case 'down':
        this.ui.downBy(m.by, m.line, m.lost);
        this.audio.play('down');
        this.ui.combo(0);
        break;
      case 'pdown': break;
      case 'bounties': this.ui.setBounties(m.list, m.streak); break;
      case 'bountyDone':
        this.audio.play('bounty');
        this.ui.levelUp('★', [`Bounty complete: ${m.text}`, `+${m.xp} XP`]);
        break;
      case 'daily':
        if (m.streak > 1) this.ui.toast(`🔥 Day ${m.streak} streak! Come back tomorrow for more.`);
        break;
      case 'party':
        this.party = m.list.map((x) => x[0]);
        this.ui.setParty(m.leader, m.list, this.myId, m.rules);
        break;
      case 'inv':
        this.rpg.setInv(m);
        this.bossKills = m.bossKills;
        this.cls = m.cls; this.runes = m.runes || []; this.tree = m.tree || {}; this.sp = m.sp || 0;
        this.ui.unspent('tree-btn', this.sp, 'Skill tree (T)', 'skill point');
        this.ui.unspent('char-btn', m.points || 0, 'Character (C)', 'attribute point');
        if (m.bar) { this.bar = m.bar; this.ui.setBar(m.bar, m.cls, m.level); }
        this.primary = m.primary ?? null; this.ui.setPrimary(this.primary, m.cls);
        if (this.ui.modal === 'tree') this.ui.openTree(this.ui.treeShop);
        if (this.ui.modal === 'forge') this.ui.openForge();
        break;
      case 'npcs': this.npcs = m.list; this.applyNpcMarks(); break;
      case 'folk': for (const [id, x, y, face, moving, hidden] of m.l) { const n = this.npcs.find((q) => q.id === id); if (!n) continue; if (n.gx == null || Math.hypot(x - n.x, y - n.y) > 200) { n.x = x; n.y = y; } n.gx = x; n.gy = y; n.face = face; n.moving = !!moving; n.hidden = !!hidden; } break;
      case 'quests':
        this.quests = m;
        statue.stage = statueStage(m.doneIds || []);
        this.ui.setQuests(m);
        this.applyNpcMarks();
        break;
      case 'dialog': {
        const n = this.npcs.find((x) => x.key === m.npc);
        const VOICES = { rowan: { base: 150, wobble: 0.6, type: 'triangle' }, fen: { base: 125, wobble: 1.4, type: 'sawtooth' }, ilsa: { base: 290, wobble: 0.8, type: 'square' }, moss: { base: 380, wobble: 1.3, type: 'triangle' }, bran: { base: 110, wobble: 0.5, type: 'square' }, moth: { base: 150, wobble: 0.5, type: 'sine' }, vael: { base: 70, wobble: 0.2, type: 'sine' } };
        this.ui.dialog(m, n ? n.look : null, (id) => this.net.send({ t: 'qaccept', id }), (cls) => this.net.send({ t: 'chooseClass', cls }), VOICES[m.npc] || { base: 240, wobble: 1, type: 'square' });
        if (m.reward && !m.accept && m.lines.length === 1 && m.reward.xp != null) this.audio.play('bounty');
        break;
      }
      case 'questStart': this.ui.flashQuest(); this.audio.play('bounty'); break;
      case 'questStep': this.ui.flashQuest(); this.ui.toast(`✔ ${m.text}`); this.audio.play('coin'); break;
      case 'questItem':
        this.fx.floaters.push({ x: m.x, y: m.y - 46, text: `${m.item} ${m.have}/${m.need}`, color: '#ffb347', size: 14, t: 0, max: 1.6, vy: -30 });
        this.audio.play('bounty');
        break;
      case 'questDone':
        this.ui.levelUp(m.chapter ? `Chapter ${m.chapter} ★` : 'Quest ★', [`“${m.title}” complete!`, ...(m.reward.coins ? [`+${m.reward.coins} 🪙`] : []), ...(m.reward.title ? [`Title: ${m.reward.title}`] : [])]);
        this.audio.play('levelup');
        this.fx.bursts.push({ x: this.me.x, y: this.me.y - 30, t: 0, max: 1.2, gold: true });
        break;
      case 'dream': this.enterDream(!!m.ask); break;
      case 'mothDream': (this.mothQueue ||= []).push(m.key); break;
      case 'riftIntro': {
        // Moth takes you in (the whole story the first time, a word after that); the server waits for everyone
        const q = new URLSearchParams(location.search);
        const go = () => { this.ui.dreaming = false; this.net.send({ t: 'riftGo' }); };
        if (q.has('debug') && !q.has('dream')) { go(); break; }
        this.ui.closeModal(); this.ui.dreaming = true;
        new DreamRoom(this.audio).run({ beats: m.first ? RIFT_DREAM_FIRST : RIFT_DREAM_AGAIN, short: !m.first, name: this.myName, look: this.look }).then(go);
        break;
      }
      case 'riftIn': this.riftActive = true; this.riftState = null; this.ui.riftHud(null); this.audio.play('blink'); break;
      case 'riftFloor': { const L = RIFT_MOTH_SAYS[m.type] || []; if (L.length) this.mothSay = { text: L[Math.floor(Math.random() * L.length)], at: performance.now() + 1500 }; }
        this.ui.riftBanner(m.label, m.text); this.audio.play(m.type === 'boss' ? 'bossroar' : 'unlock'); break;
      case 'rift': if (!this.riftActive) break; this.riftState = m; this.ui.riftHud(m); break; // (a late status after the run ended is ignored)
      case 'riftCleared': this.ui.toast(m.caught === false ? `The thief got away… floor cleared (+${m.coins} 🪙)` : `${m.caught ? 'Caught the thief! ' : ''}Floor cleared! +${m.coins} 🪙`); this.audio.play('bounty'); break;
      case 'riftDown': this.ui.toast('You fell in the dream. Hold on: you’ll stand again when the floor is cleared.', true); break;
      case 'riftEnd': this.riftActive = false; this.riftState = null; this.ui.riftHud(null); this.ui.riftSummary(m); this.audio.play(m.win ? 'levelup' : 'down'); break;
      case 'riftBoard': this.ui.openRiftBoard(m.list); break;
      case 'news': this.ui.addNews(m.items, m.init); break;
      case 'fragment': setTimeout(() => { if (!this.ui.modal) this.ui.openFragment(m.text); else this.ui.toast('🌙 You had a strange dream. (Journal: J)'); }, 200); break;
      case 'chest': { const first = this.ui.modal !== 'chest'; this.rpg.openChest(m); if (first) this.audio.play('click'); break; }
      case 'shopOpen': {
        this.rpg.openShop(m);
        const v = m.rare ? { base: 200, wobble: 1.6, type: 'sawtooth' } : { base: 330, wobble: 1, type: 'triangle' };
        [...'welcome dear'].forEach((ch, i) => { if (ch !== ' ' && i % 2 === 0) setTimeout(() => this.audio.babble(ch, v), i * 45); });
        break;
      }
      case 'healed':
        this.fx.floaters.push({ x: this.me.x, y: this.me.y - 58, text: `+${m.n}`, color: '#7cff8a', size: 16, t: 0, max: 1.2, vy: -34 });
        if (m.by) this.ui.toast(`✨ ${m.by} healed you (+${m.n})`);
        break;
      case 'coins':
        this.fx.floaters.push({ x: m.x + 10, y: m.y - 34, text: `+${m.n} 🪙`, color: '#ffd23f', size: 14, t: 0, max: 1.1, vy: -40 });
        this.audio.play('coin');
        break;
      case 'loot': {
        const R = RARITIES[m.item.rarity];
        this.ui.toast(`Found ${m.item.name}${m.item.qty > 1 ? ` ×${m.item.qty}` : ''}!`, false, R.color);
        this.audio.play(m.item.rarity >= 3 ? 'levelup' : m.item.rarity >= 1 ? 'bounty' : 'coin');
        if (m.item.rarity >= 2) this.fx.bursts.push({ x: this.me.x, y: this.me.y - 30, t: 0, max: 0.9, gold: true });
        break;
      }
      case 'bought': this.audio.play('coin'); this.ui.toast(`Bought ${m.item.name} for ${m.price} 🪙`); break;
      case 'sold': this.audio.play('coin'); this.ui.toast(`Sold ${m.name} for ${m.coins} 🪙`); break;
      case 'used': this.audio.play(m.base === 'potion' ? 'bounty' : 'levelup'); break;
      case 'tele': case 'boom': case 'proj': case 'projEnd': case 'summon': case 'blink': case 'dash': case 'leap':
      case 'cast': case 'pool': case 'zap': case 'fall': case 'beamfx': case 'buff': case 'novafx': case 'die': case 'lootbeam': {
        this.wfx.on(m, this.myRender, this.r);
        if (m.t === 'cast') this.sfxAt('cast', m.x, m.y);
        else if (m.t === 'zap' || (m.t === 'fall' && m.k === 'bolt')) this.sfxAt('zap', m.x, m.y);
        else if (m.t === 'die') this.sfxAt(CREEPS[m.k]?.voice && CREEPS[m.k].hp >= 100 ? 'beastdie' : m.big ? 'boom' : m.e ? 'thud' : 'poof', m.x, m.y);
        else if (m.t === 'lootbeam') this.sfxAt('lootbeam', m.x, m.y);
        else if (m.t === 'summon') this.sfxAt('summonfx', m.x, m.y);
        else if (m.t === 'buff') this.sfxAt('rally', m.x, m.y);
        if (m.t === 'tele' && m.col !== 'warn') this.sfxAt('warn', m.x, m.y);
        if (m.t === 'boom' && m.col !== 'warn') this.sfxAt('thud', m.x, m.y);
        break;
      }
      case 'bosses': this.bossList = m.list; if (this.ui.modal === 'bosses') this.ui.openBosses(); break;
      case 'bossShout': this.ui.bossShout(m.name, m.m); if (m.x == null) this.audio.play(m.phase ? 'quake' : 'bossroar'); else this.sfxAt(m.phase ? 'quake' : 'bossroar', m.x, m.y); break;
      case 'bossDone':
        this.ui.levelUp(m.final ? '☀️ DAWN! ☀️' : '🏆 VICTORY!', [m.name + ' defeated', ...(m.first ? ['First victory bonus!'] : []), ...(m.title ? [`Title: ${m.title}`] : [])]);
        this.audio.play('levelup');
        for (let i = 0; i < 4; i++) this.fx.bursts.push({ x: this.me.x + (i - 1.5) * 30, y: this.me.y - 30 - i * 8, t: -i * 0.15, max: 1.4, gold: true });
        break;
      case 'rfx': {
        this.wfx.rune(m, this.r);
        const v = this.visFor(m.id);
        if (m.s !== 'strike' && m.id != null) { v.castT = 0; v.castFace = m.f; }
        this.sfxAt(m.s === 'bolt' && m.el === 'fire' ? 'firecast' : m.s === 'vortex' ? 'whirlwind' : m.s === 'nova' && m.el === 'fire' ? 'boom' : EL_SOUND[m.el] || RUNE_SOUND[m.s] || 'cast', m.x, m.y, m.el === 'shadow' || m.el === 'poison' ? 0.75 : 1);
        break;
      }
      case 'pst':
        this.ui.setStatus(m.st);
        this.pstAt = performance.now();
        break;
      case 'inscribed': this.audio.play('levelup'); this.ui.toast(`💠 ${m.name} now carries the power of ${m.el}!`); if (this.ui.modal === 'forge') this.ui.openForge(); break;
      case 'nodeLearned': this.audio.play('unlock'); this.ui.toast(`Learned ${ALL_NODES[m.id]?.name}${ALL_NODES[m.id]?.max > 1 ? ` (rank ${m.rank})` : ''}!`); break;
      case 'miss': this.fx.floaters.push({ x: m.x, y: m.y, text: 'MISS', color: '#c8c0ff', size: 14, t: 0, max: 0.8, vy: -40 }); break;
      case 'skillCd': this.skillCd[m.k] = performance.now() + m.cd; break;
      case 'fx': {
        const e = { ...m, t: 0, me: m.id === this.myId };
        this.fx.skills.push(e);
        const v = this.visFor(m.id);
        if (m.k === 'whirlwind' || m.k === 'storm') { v.spinT = 0; }
        else if (m.k === 'judgement') { v.slashT = 0; v.slashFace = m.f; }
        else if (m.k === 'quake') { v.slashT = 0; v.slashFace = 0; }
        else if (m.k !== 'guard' && m.k !== 'arrowshot') { v.castT = 0; v.castFace = m.f; }
        if (m.k === 'fireball') {
          const mine = m.id === this.myId;
          if (mine) this.audio.play('firecast'); else this.sfxAt('firecast', m.x, m.y);
          const fly = Math.hypot((m.ax ?? m.x) - m.x, (m.ay ?? m.y) - m.y) / 520; // the fireball's flight time (skillfx)
          setTimeout(() => this.sfxAt('fireimpact', m.ax ?? m.x, m.ay ?? m.y), fly * 1000);
        } else if (m.k !== 'guard') { if (m.id === this.myId) this.audio.play(m.k); else this.sfxAt(m.k, m.x, m.y); }
        if (m.k === 'fireball') this.boomAt = null;
        break;
      }
      case 'classChosen': {
        const c = CLASSES[m.cls];
        this.ui.levelUp(`${c.icon} ${c.name}`, [`You walk the path of the ${c.name}.`, `Learn ${c.skills[0].name} in the skill tree (T) with a skill point.`, `${c.gear} are now yours to wear.`]);
        this.audio.play('class');
        this.fx.bursts.push({ x: this.me.x, y: this.me.y - 30, t: 0, max: 1.4, gold: true });
        break;
      }
      case 'invite':
        this.ui.inviteToast(m.from, m.name);
        this.audio.play('question');
        break;
      case 'tradeAsk': this.ui.tradeToast(m.from, m.name); this.audio.play('question'); break;
      case 'trade': this.ui.openTrade(m); break;
      case 'tradeEnd': this.ui.endTrade(m); this.audio.play(m.done ? 'coin' : 'error'); break;
      case 'upgraded': this.guest = false; this.ui.setGuest(false); break;
      default:
    }
  }

  // other players within r px (from the latest snapshot), as roster entries
  nearbyPlayers(r) {
    const snap = this.snaps[this.snaps.length - 1];
    if (!snap) return [];
    const out = [];
    for (const [id, o] of snap.players) if (Math.hypot(o[1] - this.me.x, o[2] - this.me.y) <= r && this.roster.get(id)) out.push(this.roster.get(id));
    return out;
  }

  onSnapshot(s) {
    const [, tick, ack, me, others, creeps] = s;
    const last = this.snaps[this.snaps.length - 1];
    if (last && tick <= last.tick) return;
    const map = new Map();
    for (const o of others) map.set(o[0], o);
    const cmap = new Map();
    for (const c of creeps || []) cmap.set(c[0], c);
    this.snaps.push({ tick, players: map, creeps: cmap });
    if (this.snaps.length > 60) this.snaps.shift();
    // reconcile own position
    const server = { x: me[0], y: me[1], face: me[2], moving: !!me[3] };
    this.pending = this.pending.filter((p) => p.seq > ack);
    for (const p of this.pending) stepPlayer(server, p.b, this.world.solid);
    const dx = server.x - this.me.x, dy = server.y - this.me.y;
    if (Math.hypot(dx, dy) > 64) {
      this.me = server;
      this.prev = copyState(server);
      this.visOff.x = this.visOff.y = 0;
    } else {
      this.prev.x += dx; this.prev.y += dy;
      this.visOff.x -= dx; this.visOff.y -= dy;
      this.me = server;
    }
  }

  // background music follows where you are: dream, boss fight, the statue, Lanternrest, your
  // own plot, the wild at night, or the usual lo-fi. A new mood must hold for 3 s before it plays.
  pickMood(x, y, day, creeps) {
    const tx = x / TILE, ty = y / TILE;
    let mood = 'town', seed;
    const boss = (creeps || []).some((c) => CREEPS[c.kind]?.worldBoss && (c.angry || c.windup || c.casting) && Math.hypot(c.x - x, c.y - y) < 700);
    const town = (this.towns || []).find((t) => Math.abs(tx - t.x) <= t.half + 2 && Math.abs(ty - t.y) <= t.half + 2);
    const claim = this.claimAt(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK));
    if (this.ui.dreaming || inRiftZone(Math.floor(tx), Math.floor(ty))) mood = 'dream';
    else if (boss) mood = 'boss';
    else if (Math.hypot(tx - STATUE_AT[0] - 1, ty - STATUE_AT[1]) < 9) mood = 'statue';
    else if (town?.key === 'lanternrest') mood = 'lanternrest';
    else if (claim && claim === this.myName) { mood = 'home'; seed = this.myName; }
    else if (day.night > 0.55 && claim !== 'protected' && !town) mood = 'night';
    const now = performance.now();
    if (mood !== this.moodWant) { this.moodWant = mood; this.moodSince = now; }
    if (now - this.moodSince > (mood === 'boss' || mood === 'dream' ? 600 : 3000)) this.music.setMood(mood, seed);
  }

  // Moth's lessons wait until nothing is hunting you: no angry creature within a screen for 3 s,
  // not knocked out, no window open
  tryMothDream(creeps) {
    if (!this.mothQueue?.length || this.ui.dreaming) return;
    const now = performance.now();
    const danger = this.dead || this.build.on || this.ui.modal || (creeps || []).some((c) => (c.angry || c.windup) && Math.hypot(c.x - this.me.x, c.y - this.me.y) < 650);
    if (danger || this.calmSince == null) { this.calmSince = danger ? null : now; return; }
    if (now - this.calmSince < 3000) return;
    const q = new URLSearchParams(location.search);
    const key = this.mothQueue.shift();
    if (q.has('debug') && !q.has('dream') && !q.has('moth')) return; // automated test runs skip the dreams
    this.ui.dreaming = true;
    new DreamRoom(this.audio).run({ beats: MOTH_DREAMS[key], short: true, name: this.myName, look: this.look }).then(() => { this.ui.dreaming = false; this.calmSince = null; });
  }

  // monsters with a voice cry out when they notice you, and a mimic snaps when it bites
  creatureVoices(creeps) {
    const mood = (this.creepMood ||= new Map()), now = performance.now();
    if (mood.size > 600) mood.clear();
    for (const c of creeps) {
      const voice = CREEPS[c.kind]?.voice;
      if (!voice) continue;
      const prev = mood.get(c.id) || { angry: false, windup: false, at: -1e9 };
      const woke = c.angry && !prev.angry, bite = voice === 'chomp' && c.windup && !prev.windup;
      if ((woke || bite) && now - prev.at > 6000 && now - (this.voiceAt || 0) > 350) { this.sfxAt(voice, c.x, c.y); prev.at = now; this.voiceAt = now; }
      prev.angry = c.angry; prev.windup = c.windup;
      mood.set(c.id, prev);
    }
  }

  // footsteps: stone on cobbles, planks and floor tiles, soft on grass and dirt; yours a little louder
  footsteps(players, dt) {
    for (const p of players) {
      if (!p.moving || p.dead) continue;
      const v = this.visFor(p.isMe ? this.myId : p.id);
      v.stepT = (v.stepT || 0) + dt;
      if (v.stepT < 0.34) continue;
      v.stepT = 0;
      const t = this.world.tile(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
      const name = t && TERRAIN[t.g]?.hard ? 'stepstone' : 'stepgrass';
      if (p.isMe) this.audio.play(name, 1, 0.8); else this.sfxAt(name, p.x, p.y);
    }
  }

  // a sound that happens somewhere in the world: full volume close by, fading out towards the
  // edge of the screen, silent beyond (other players' fights shouldn't sound like your own)
  sfxAt(name, x, y, pitch = 1) {
    if (x == null || y == null) return;
    const d = Math.hypot(x - this.me.x, y - this.me.y), NEAR = 220, FAR = 760;
    if (d >= FAR) return;
    this.audio.play(name, pitch, d <= NEAR ? 1 : 1 - (d - NEAR) / (FAR - NEAR));
  }
  sfxFrom(name, id, pitch = 1) {
    if (id === this.myId) return this.audio.play(name, pitch);
    const q = this.seenAt?.get(id);
    if (q) this.sfxAt(name, q.x, q.y, pitch);
  }

  visFor(id) {
    let v = this.vis.get(id);
    if (!v) { v = { walkT: Math.random() * 3, bubble: null, emote: null, slashT: null }; this.vis.set(id, v); }
    return v;
  }

  // ---- loop ---------------------------------------------------------------------
  frame(now) {
    if (this.input.touch) {
      if (this.holdAttack && this.input.mouse.left && !this.build.on) this.attackAtCursor();
      if (this.atkHeld && !this.build.on) this.touchAttack(false);
      const db = document.getElementById('dash-btn');
      if (db) {
        const ok = (this.st?.level || 1) >= DASH.level;
        if (db.hidden === ok) db.hidden = !ok;
        const tnow = performance.now(), chs = this.dashCh || [];
        const ready = chs.length ? chs.filter((t) => !(t > tnow)).length : dashCharges(this.cls);
        const left = ready ? 0 : Math.max(0, Math.min(...chs) - tnow);
        const f = this.dashCd ? left / this.dashCd : 0;
        db.firstElementChild.nextElementSibling.style.height = `${Math.round(f * 100)}%`;
        db.classList.toggle('cool', left > 0);
        db.dataset.n = dashCharges(this.cls) > 1 ? String(ready) : '';
        const ico = this.cls === 'mage' ? '✨' : this.cls === 'knight' ? '🛡️' : '💨';
        if (db.firstElementChild.textContent !== ico) db.firstElementChild.textContent = ico;
      }
      if (!this.input.mouse.left) this.holdAttack = false;
      const it = this.interact, btn = document.getElementById('act-btn');
      const label = it && !this.build.on && !this.ui.blocking() ? (it.kind === 'npc' ? (it.npc.kind === 'runes' ? '💠 Forge' : it.npc.kind === 'quest' || it.npc.kind === 'moth' || it.npc.kind === 'folk' ? '💬 Talk' : it.npc.kind === 'stylist' ? '✂️ Restyle' : '🪙 Trade') : it.kind === 'way' ? '🧭 Travel' : it.kind === 'statue' ? '🗿 Look' : it.kind === 'shrine' ? '🕯️ Pray' : it.kind === 'well' ? '💧 Drink' : it.kind === 'chest' ? '📦 Open' : it.kind === 'arenaboard' ? '🏆 Read' : it.kind === 'newsboard' ? '📜 News' : it.kind === 'riftstone' ? '👁 Touch' : it.kind === 'riftboard' ? '🏆 Records' : '📜 Read') : '';
      if (btn && btn.dataset.l !== label) { btn.dataset.l = label; btn.textContent = label; btn.hidden = !label; }
    }
    let dt = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    // townsfolk glide between the server's position updates
    for (const n of this.npcs) if (n.gx != null) { const k = Math.min(1, dt * 6); n.x += (n.gx - n.x) * k; n.y += (n.gy - n.y) * k; }
    this.fxDt = dt;
    if (this.hitstop > 0) { this.hitstop -= dt; this.fxDt = dt * 0.15; }
    if (dt > 0.25) { dt = DT; this.acc = 0; }
    this.acc += dt;
    let n = 0;
    while (this.acc >= DT && n < 5) { this.fixedStep(); this.acc -= DT; n++; }
    if (n === 5) this.acc = 0;
    const alpha = this.acc / DT;

    if (this.net.offset != null) {
      const target = this.net.serverTick() - this.net.interpDelay();
      if (this.renderTick == null || Math.abs(target - this.renderTick) > 10) this.renderTick = target;
      else this.renderTick += dt * TICK_RATE * (1 + Math.max(-0.1, Math.min(0.1, (target - this.renderTick) * 0.1)));
    }

    // own render position
    const k = Math.exp(-dt * 12);
    this.visOff.x *= k; this.visOff.y *= k;
    const mx = this.prev.x + (this.me.x - this.prev.x) * alpha + this.visOff.x;
    const my = this.prev.y + (this.me.y - this.prev.y) * alpha + this.visOff.y;
    this.myRender = { x: mx, y: my };
    this.r.follow(mx, my - 8, dt);

    const ctx = { cx: Math.floor(mx / TILE / CHUNK), cy: Math.floor(my / TILE / CHUNK) };
    this.world.processQueue(7, ctx);
    if (Math.random() < 0.02) this.world.dropFar(ctx.cx, ctx.cy, 4);

    const { players, creeps } = this.sampleEntities(dt);
    this.creatureVoices(creeps);
    if (!this.critters) this.critters = new Critters();
    if (!this.critters.made && this.towns) this.critters.init(this.towns);
    this.critters.step(dt, this.me);
    this.tryMothDream(creeps);
    this.seenAt = new Map(players.map((q) => [q.id, q]));
    this.lastCreeps = creeps;
    const mev = this.visFor(this.myId);
    mev.walkT += dt;
    players.push({ ...this.playerInfo(this.myId), x: mx, y: my, ...(() => { const an = this.animOf(mev, dt); return { ...an, face: an.spinFace ?? (mev.slashT != null && mev.slashFace != null ? mev.slashFace : this.me.face) }; })(), moving: this.me.moving && !this.dead && mev.castT == null, bubble: mev.bubble, emote: mev.emote, isMe: true, dashAt: mev.dashAt, blinkAt: mev.blinkAt, blinkFrom: mev.blinkFrom, ...this.myStatus(), hp: this.st ? Math.round((this.st.hp / this.st.maxHp) * 100) : 100, dead: !!this.dead, party: false });
    this.footsteps(players, dt);
    for (const v of this.vis.values()) {
      if (v.bubble) { v.bubble.age += dt; if (v.bubble.age > 7) v.bubble = null; }
      if (v.emote) { v.emote.age += dt; if (v.emote.age > 2.2) v.emote = null; }
    }
    for (const [key, val] of this.rustle) { const nv = val * Math.exp(-dt * 4); if (Math.abs(nv) < 0.002) this.rustle.delete(key); else this.rustle.set(key, nv); }

    const day = this.dayState();
    // safety net: out of the Dreaming for a couple of seconds means no rift, whatever the last message said
    if ((this.riftState || this.riftActive) && !inRiftZone(Math.floor(this.me.x / TILE), Math.floor(this.me.y / TILE))) {
      this.riftOutT = (this.riftOutT || 0) + dt;
      if (this.riftOutT > 2) { this.riftState = null; this.riftActive = false; this.ui.riftHud(null); }
    } else this.riftOutT = 0;
    const interact = this.findInteract(mx, my);
    const scene = {
      world: this.world, players, creeps, critters: this.critters?.list, fx: this.fx, me: this.myRender, rift: this.riftState, mothSay: this.mothSay, inRift: inRiftZone(Math.floor(this.me.x / TILE), Math.floor(this.me.y / TILE)), night: this.riftState?.c ? 0.92 : day.night, dusk: this.riftState?.c ? 0 : day.dusk, rain: this.riftState?.c ? 0 : day.rain, rustle: this.rustle,
      build: this.build.on ? this.buildScene(mx, my) : null,
      signPopup: !this.build.on && interact && interact.kind === 'sign' ? interact : null,
      hint: this.build.on || !interact ? null : interact.kind === 'way' ? { x: interact.x * TILE + 16, y: (interact.y - 1) * TILE - 4, text: `Travel from ${interact.name}` } : interact.kind === 'statue' ? { x: (interact.x + 1) * TILE, y: (interact.y - 4.1) * TILE, text: 'The Statue of Vael' } : interact.kind === 'shrine' ? { x: (interact.x + 0.5) * TILE, y: (interact.y - 3) * TILE, text: 'The Shrine of Waking' } : interact.kind === 'well' ? { x: (interact.x + 1) * TILE, y: (interact.y - 2.4) * TILE, text: 'Heal well: drink to restore health and mana' } : interact.kind === 'chest' ? { x: (interact.x + 0.5) * TILE, y: (interact.y - 0.6) * TILE, text: `Open ${interact.name.toLowerCase()}` } : interact.kind === 'arenaboard' ? { x: (interact.x + 1) * TILE, y: (interact.y - 2.2) * TILE, text: `${interact.arena?.name || 'Arena'} champions` } : interact.kind === 'newsboard' ? { x: (interact.x + 1) * TILE, y: (interact.y - 1.35) * TILE, text: 'River News: what dreamers did today' } : interact.kind === 'riftstone' ? { x: (interact.x + 1) * TILE, y: (interact.y - 3.6) * TILE, text: 'The Riftstone: touch it to dream' } : interact.kind === 'riftboard' ? { x: (interact.x + 1) * TILE, y: (interact.y - 1.5) * TILE, text: 'Rift Records: the deepest dreamers' } : interact.kind === 'npc' ? { x: interact.npc.x, y: interact.npc.y - (interact.npc.kind === 'moth' ? 44 : 70), text: interact.npc.kind === 'moth' ? 'Talk to Moth' : interact.npc.kind === 'folk' ? `Talk to ${interact.npc.name}` : interact.npc.kind === 'stylist' ? `${interact.npc.name}: new look` : interact.npc.kind === 'quest' ? `Talk to ${interact.npc.name}` : interact.npc.kind === 'runes' ? `${interact.npc.name}: rune forge` : `Trade with ${interact.npc.name}` } : null,
      markers: this.markers(),
      npcs: this.npcs,
    };
    this.interact = interact;
    scene.wfx = this.wfx;
    // boss health bar for the nearest world boss in sight
    let boss = null, bd = 760;
    for (const c of creeps) if (BOSSES[c.kind]) { const d = Math.hypot(c.x - this.me.x, c.y - this.me.y); if (d < bd) { bd = d; boss = c; } }
    this.ui.setBoss(boss, boss && { name: BOSSES[boss.kind].name, level: BOSSES[boss.kind].level });
    // a single broken effect must never freeze the game: log it once and keep drawing
    try { this.r.draw(scene, this.fxDt ?? dt); } catch (err) {
      try { this.r.ctx.restore(); this.r.ctx.globalAlpha = 1; this.r.ctx.globalCompositeOperation = 'source-over'; } catch {}
      if (!this.drawErr) { this.drawErr = true; console.warn('draw error (game keeps running):', err); }
    }

    this.audio.listener(this.world, mx, my, day.night, this.me.moving);
    if (this.music) { this.music.setRain(day.rain); this.pickMood(mx, my, day, creeps); }
    this.ui.frame({ x: mx, y: my, day, rtt: this.net.rtt, world: this.world });
    this.ui.tickSkills(this.skillCd);
    this.audio.ambient(dt, day.night, day.rain);
    this.net.ping();
  }

  playerInfo(id) {
    const r = this.roster.get(id);
    return { id, name: r ? r.name : '…', look: (r && r.look && r.look.bt) ? r.look : DEFAULT_LOOK, guest: r?.guest, admin: r?.admin, cls: r?.cls, level: r?.level, title: r?.title, auras: r?.auras || [] };
  }

  // current animation for a player's visual state
  animOf(v, dt) {
    if (v.spinT != null) {
      v.spinT += dt;
      if (v.spinT < 0.45) return { anim: 'slash', animT: (v.spinT % 0.15) * 2, spinFace: [0, 1, 3, 2][Math.floor(v.spinT / 0.075) % 4] };
      v.spinT = null;
    }
    if (v.castT != null) {
      v.castT += dt;
      if (v.castT < 0.5) return { anim: 'spellcast', animT: v.castT, spinFace: v.castFace };
      v.castT = null;
    }
    if (v.slashT != null) {
      v.slashT += dt;
      if (v.slashT < 0.45) return { anim: 'slash', animT: v.slashT };
      v.slashT = null;
    }
    return { anim: null, animT: v.walkT };
  }

  applyNpcMarks() {
    const marks = this.quests?.npcMarks || {};
    for (const n of this.npcs) if (n.kind === 'quest') n.marker = marks[n.key] || '';
  }

  // objective markers (tiles) for the renderer and minimap
  markers() {
    const q = this.quests;
    const out = [];
    if (!q) return out;
    if (q.main?.marker) out.push({ ...q.main.marker, main: true });
    else if (q.next?.marker) out.push({ ...q.next.marker, main: true });
    const tb = this.trackBoss && this.bossList.find((b) => b.key === this.trackBoss);
    if (tb) out.push({ x: tb.x, y: tb.y, label: `☠ ${tb.short}` });
    const ta = this.trackArena && (this.arenas || []).find((a) => a.key === this.trackArena);
    if (ta) out.push({ x: ta.x, y: ta.y, label: `⚔ ${ta.name}` });
    for (const s of q.side) if (s.marker) out.push(s.marker);
    return out;
  }

  myStatus() {
    const s = this.ui.pst || {};
    return { burn: s.burn > 0, chill: s.chill > 0, shock: s.shock > 0, poison: s.poison > 0, curse: s.curse > 0, root: s.root > 0, silence: s.silence > 0, blind: s.blind > 0, frozenSt: s.freeze > 0 };
  }

  // ---- touch: tap = attack toward the finger (or talk/use when tapping something you can use),
  // double-tap = attack, hold = keep swinging
  touchTap() {
    const m = this.input.mouse;
    const w = this.r.screenToWorld(m.x, m.y);
    const now = performance.now();
    const dbl = this.lastTap && now - this.lastTap.t < 320 && Math.hypot(m.x - this.lastTap.x, m.y - this.lastTap.y) < 50;
    this.lastTap = { t: now, x: m.x, y: m.y, wx: w.x, wy: w.y };
    this.tapAim = { x: w.x, y: w.y, t: now };
    const it = this.interact;
    if (!dbl && it) {
      const ix = it.kind === 'npc' ? it.npc.x : it.x * TILE + 16, iy = it.kind === 'npc' ? it.npc.y - 24 : it.y * TILE;
      if (Math.hypot(w.x - ix, w.y - iy) < 48) { this.interactKey(); return; }
    }
    if (dbl) { this.autoTarget = null; this.autoMove = null; this.holdAttack = true; this.attackAtCursor(); return; }
    // tapped an enemy: walk up to it and fight; tapped the ground: walk there
    let tgt = null, bd = 44;
    for (const c of this.lastCreeps || []) { const d = Math.hypot(c.x - w.x, c.y - 16 - w.y); if (d < bd) { bd = d; tgt = c; } }
    if (tgt) { this.autoTarget = tgt.id; this.autoMove = null; this.holdAttack = true; }
    else { this.autoTarget = null; this.autoMove = { x: w.x, y: w.y + 12 }; }
  }

  // dash (Space / 💨): a burst in the direction you're moving (or facing), untouchable while it lasts
  dash() {
    if (this.ui.blocking() || this.dead || this.build.on || this.dashTicks > 0) return;
    const lvl = this.st?.level || 1;
    if (lvl < DASH.level) { if (performance.now() - (this.dashNagAt || 0) > 4000) { this.dashNagAt = performance.now(); this.ui.toast(`You learn to dash at level ${DASH.level}.`, true); } return; }
    if (this.ui.pst && (this.ui.pst.root > 0 || this.ui.pst.freeze > 0)) return this.ui.toast('You can’t move!', true);
    const now = performance.now();
    // charges (Rangers carry two), each recharging on its own
    const n = dashCharges(this.cls);
    this.dashCh ||= []; this.dashCh.length = n;
    const slot = [...Array(n).keys()].find((i) => !(this.dashCh[i] > now));
    if (slot == null) return;
    let dir = this.input.buttons() & 15;
    if (!dir) dir = [BTN.DOWN, BTN.LEFT, BTN.RIGHT, BTN.UP][this.me.face];
    this.dashDir = dir; this.dashTicks = dashTicks(this.cls);
    this.dashCd = dashCooldown(this.cls) * 1000;
    this.dashCh[slot] = now + this.dashCd;
    this.dashReady = Math.min(...this.dashCh.map((t) => t || 0)); // the next charge back
    this.autoTarget = null; this.autoMove = null;
    const v = this.visFor(this.myId);
    if (this.cls === 'mage') { v.blinkAt = now; v.blinkFrom = { x: this.me.x, y: this.me.y }; this.audio.play('blink'); }
    else { v.dashAt = now; this.audio.play('dash'); }
    this.r.shake(1.5);
  }

  // the ⚔️ button: fight the nearest enemy. Skills aim at it; with the stick idle you step in to
  // melee range on your own, and swing whenever you're close enough.
  touchAttack(pressed = true) {
    if (this.ui.blocking() || this.dead) return;
    let best = null, bd = 230;
    for (const c of this.lastCreeps || []) { const d = Math.hypot(c.x - this.me.x, c.y - this.me.y); if (d < bd) { bd = d; best = c; } }
    if (!best) { if (pressed) this.primaryAttack(this.me.face); return; }
    this.tapAim = { x: best.x, y: best.y - 12, t: performance.now() };
    const dx = best.x - this.me.x, dy = best.y - this.me.y;
    const face = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
    const ranged = this.primary && this.primary !== 'potion';
    if (ranged || bd < 54) this.primaryAttack(face);
    else if (!this.input.stick) { this.autoTarget = best.id; this.autoMove = null; }
  }

  // is there an enemy or NPC under this screen point? (lets the joystick side still tap targets)
  hasTapTarget(sx, sy) {
    const w = this.r.screenToWorld(sx, sy);
    if ((this.lastCreeps || []).some((c) => Math.hypot(c.x - w.x, c.y - 16 - w.y) < 40)) return true;
    return this.npcs.some((n) => Math.hypot(n.x - w.x, n.y - 24 - w.y) < 40);
  }

  // touch auto-walk / auto-attack → movement buttons for this fixed step
  autoButtons() {
    let tx, ty, fight = false;
    if (this.autoTarget) {
      const c = (this.lastCreeps || []).find((x) => x.id === this.autoTarget);
      if (!c) { this.autoTarget = null; return 0; }
      tx = c.x; ty = c.y; fight = true;
    } else if (this.autoMove) { tx = this.autoMove.x; ty = this.autoMove.y; } else return 0;
    const dx = tx - this.me.x, dy = ty - this.me.y, d = Math.hypot(dx, dy);
    if (fight && d < 44) {
      const face = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
      this.slash(face);
      return 0;
    }
    if (!fight && d < 10) { this.autoMove = null; return 0; }
    let b = 0;
    if (dx < -6) b |= 1; if (dx > 6) b |= 2; if (dy < -6) b |= 4; if (dy > 6) b |= 8;
    return b;
  }

  useBar(i) {
    const e = this.bar?.[i];
    if (!e) return false;
    if (e === 'potion') this.rpg.usePotion();
    if (e === 'mpotion') this.rpg.useManaPotion();
    else if (e.startsWith('c:')) this.useSkill(+e.slice(2));
    else if (e.startsWith('r:')) this.useRune(e.slice(2));
    return true;
  }

  aim() {
    if (this.input.touch) {
      // fingers aren't a cursor: use a recent tap, else the nearest enemy, else straight ahead
      if (this.tapAim && performance.now() - this.tapAim.t < 1500) return [this.tapAim.x, this.tapAim.y];
      let best = null, bd = 340;
      for (const c of this.lastCreeps || []) { const d = Math.hypot(c.x - this.me.x, c.y - this.me.y); if (d < bd) { bd = d; best = c; } }
      if (best) return [best.x, best.y - 12];
      const d = [[0, 1], [-1, 0], [1, 0], [0, -1]][this.me.face];
      return [this.me.x + d[0] * 160, this.me.y - 18 + d[1] * 160];
    }
    if (this.input.mouse && this.input.mouse.inside !== false) { const w = this.r.screenToWorld(this.input.mouse.x, this.input.mouse.y); return [w.x, w.y]; }
    const d = [[0, 1], [-1, 0], [1, 0], [0, -1]][this.me.face];
    return [this.me.x + d[0] * 160, this.me.y - 18 + d[1] * 160];
  }

  useRune(k) {
    if (this.ui.blocking() || this.dead) return;
    if (this.ui.pst?.silence > 0 || this.ui.pst?.freeze > 0) return this.ui.toast('You can\u2019t cast right now!', true);
    if ((this.skillCd[`r_${k}`] || 0) > performance.now()) return;
    const [x, y] = this.aim();
    this.net.send({ t: 'rune', k, x: Math.round(x), y: Math.round(y) });
  }

  // class skills: aim at the cursor (or straight ahead)
  useSkill(i, aimAtCursor = true) {
    if (!this.cls || this.ui.blocking() || this.dead) return;
    const s = CLASSES[this.cls].skills[i];
    if (!s) return;
    if (s.level > (this.st?.level || 1)) return this.ui.toast(`${s.name} unlocks at level ${s.level}.`, true);
    if (!(this.tree?.[`cls_${s.key}`] > 0)) return this.ui.toast(`Learn ${s.name} in the skill tree first (T).`, true);
    if ((this.skillCd[s.key] || 0) > performance.now()) return;
    const [ax, ay] = this.aim();
    this.net.send({ t: 'skill', i, x: Math.round(ax), y: Math.round(ay) });
  }

  slash(face = null) {
    if (!this.look || !this.look.weapon || this.ui.blocking() || this.dead) return;
    const v = this.visFor(this.myId);
    if (v.slashT != null && v.slashT < 0.42) return;
    if (face == null) face = this.me.face;
    v.slashT = 0;
    v.slashFace = face;
    if (!WARDROBE_ITEMS[this.look.weapon]?.ranged) this.audio.play(this.cls === 'knight' ? 'kswing' : 'swish'); // a shot has its own sound
    // bows and crossbows shoot at what you're aiming at
    if (WARDROBE_ITEMS[this.look.weapon]?.ranged) { const [ax, ay] = this.aim(); this.net.send({ t: 'act', a: 'slash', f: face, x: Math.round(ax), y: Math.round(ay) }); }
    else this.net.send({ t: 'act', a: 'slash', f: face });
  }

  // click to attack toward the cursor
  attackAtCursor() {
    const m = this.input.mouse;
    const w = this.r.screenToWorld(m.x, m.y);
    const dx = w.x - this.me.x, dy = w.y - (this.me.y - 20);
    const face = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
    this.primaryAttack(face);
  }

  // the standard attack (click / tap / F): a weapon swing, or the skill chosen for it.
  // A skill on cooldown or short of mana falls back to a swing, so clicking never feels dead.
  primaryAttack(face = null) {
    const e = this.primary;
    if (e && !this.ui.blocking() && !this.dead) {
      const E = this.ui.barEntry(e, this.cls);
      const ready = E && !((this.skillCd[E.cd?.key] || 0) > performance.now()) && (this.ui.mana ?? 999) >= (E.mana || 0) && !(E.level && E.level > (this.st?.level || 1));
      if (ready) { if (e.startsWith('c:')) this.useSkill(+e.slice(2)); else this.useRune(e.slice(2)); return; }
    }
    this.slash(face);
  }

  sampleEntities(dt) {
    const players = [], creeps = [];
    const snaps = this.snaps;
    if (!snaps.length || this.renderTick == null) return { players, creeps };
    const rt = this.renderTick;
    let a = null, b = null;
    for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].tick <= rt) { a = snaps[i]; b = snaps[i + 1] || null; break; }
    if (!a) a = snaps[0];
    while (snaps.length > 2 && snaps[1].tick < rt - 20) snaps.shift();
    const t = b ? (rt - a.tick) / (b.tick - a.tick) : 0;
    const lerp = (pa, pb, i) => (pb ? pa[i] + (pb[i] - pa[i]) * t : pa[i]);
    for (const [id, pa] of a.players) {
      const pb = b ? b.players.get(id) : null;
      const x = lerp(pa, pb, 1), y = lerp(pa, pb, 2);
      const src = pb && t > 0.5 ? pb : pa;
      const v = this.visFor(id);
      v.walkT += dt;
      if (src[4] && Math.random() < dt * 3) this.rustleAt(x, y);
      if (v.flash) v.flash = Math.max(0, v.flash - dt);
      players.push({ ...this.playerInfo(id), x, y, ...(() => { const an = this.animOf(v, dt); return { ...an, face: an.spinFace ?? (v.slashT != null && v.slashFace != null ? v.slashFace : src[3]) }; })(), moving: !!src[4], bubble: v.bubble, emote: v.emote, isMe: false, hp: src[5], dead: !!src[6], flash: v.flash, dashAt: v.dashAt, blinkAt: v.blinkAt, blinkFrom: v.blinkFrom, party: this.party.includes(id), ...stFlags(src[7] || 0) });
    }
    for (const [id, ca] of a.creeps || []) {
      const cb = b && b.creeps ? b.creeps.get(id) : null;
      const src = cb && t > 0.5 ? cb : ca;
      creeps.push({ id, kind: (this.kinds || CREEP_KIND_LIST)[ca[1]], x: lerp(ca, cb, 2), y: lerp(ca, cb, 3), face: src[4], moving: !!src[5], hit: !!(src[6] & 1), windup: !!(src[6] & 2), elite: !!(src[6] & 4), angry: !!(src[6] & 8), frozen: !!(src[6] & 16), minion: !!(src[6] & 32), casting: !!(src[6] & 64), burn: !!(src[6] & 128), chill: !!(src[6] & 256), shock: !!(src[6] & 512), poison: !!(src[6] & 1024), curse: !!(src[6] & 2048), root: !!(src[6] & 4096), silence: !!(src[6] & 8192), fear: !!(src[6] & 16384), blind: !!(src[6] & 32768), buffed: !!(src[6] & 65536), level: src[7], hp: src[8], mod: src[9] || 0 });
    }
    return { players, creeps };
  }

  rustleAt(x, y) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (const [dx, dy] of [[0, 0], [0, -1], [1, 0], [-1, 0]]) {
      const cov = this.world.coverAt(tx + dx, ty + dy);
      if (cov && OBJ_BY_ID[cov.id]?.sway) this.rustle.set(`${cov.ax},${cov.ay}`, (Math.random() - 0.5) * 0.08);
    }
  }

  fixedStep() {
    this.seq++;
    const held = this.ui.pst && (this.ui.pst.root > 0 || this.ui.pst.freeze > 0);
    let b = this.ui.blocking() || this.dead || held ? 0 : this.input.buttons();
    if (b) { this.autoTarget = null; this.autoMove = null; } else if (this.input.touch && !this.ui.blocking() && !this.dead && !held && !this.build.on) b = this.autoButtons();
    if (b && this.ui.pst?.chill > 0) b |= 32; // chilled: half speed (the server enforces this too)
    // dashing: a few steps of the dash bit in the chosen direction (the server replays the same)
    if (this.dashTicks > 0) { if (held || this.dead) this.dashTicks = 0; else { b = (b & 32) | this.dashDir | BTN.DASH | (this.cls === 'mage' ? BTN.SPRINT : 0); this.dashTicks--; } }
    this.net.input(this.seq, b);
    this.prev = copyState(this.me, this.prev);
    const wasMoving = this.me.moving;
    stepPlayer(this.me, b, this.world.solid);
    this.pending.push({ seq: this.seq, b });
    if (this.pending.length > 300) this.pending.shift();
    if (this.me.moving) {
      this.stepT = (this.stepT || 0) + DT;
      if (this.stepT > 0.32) { this.stepT = 0; this.audio.footstep(this.world.terrain(Math.floor(this.me.x / TILE), Math.floor(this.me.y / TILE))); this.rustleAt(this.me.x, this.me.y); }
    } else if (wasMoving) this.stepT = 0.25;
    if (this.build.on) this.buildTick();
  }

  dayState() {
    const phase = (this.dayAt.phase + (performance.now() - this.dayAt.t) / this.dayLen) % 1;
    const q = (this.debug ||= new URLSearchParams(location.search));
    const hour = q.has('hour') ? Number(q.get('hour')) : (phase * 24 + 6) % 24; // phase 0 = 06:00
    // night: 20:00–05:00 with hour-long transitions
    let night;
    if (hour >= 21 || hour < 4.5) night = 1;
    else if (hour >= 19 && hour < 21) night = (hour - 19) / 2;
    else if (hour >= 4.5 && hour < 6.5) night = 1 - (hour - 4.5) / 2;
    else night = 0;
    const dusk = Math.max(0, 1 - Math.abs(hour - 19) / 1.5) + Math.max(0, 1 - Math.abs(hour - 6) / 1.5);
    // showers every afternoon and before dawn (same for everyone: derived from the shared clock)
    const shower = (from, to) => (hour < from || hour > to ? 0 : Math.min(1, (hour - from) / 0.6, (to - hour) / 0.6));
    const rain = q.has('rain') ? Number(q.get('rain')) : Math.max(shower(13.5, 16.5), shower(1.5, 4.5));
    return { hour, night, dusk: Math.min(1, dusk), rain };
  }

  findInteract(x, y) {
    // the nearest thing wins: an NPC, a sign, a waystone or the statue
    let best = null, bd = 99;
    // strolling townsfolk never steal the prompt from anything else in reach (a merchant, a quest giver,
    // the statue, a well...): they're only offered when nothing else is close
    let folk = null, fd = 60;
    for (const n of this.npcs) {
      if (n.hidden) continue; // off duty
      const d = Math.hypot(n.x - x, n.y - y);
      if (n.kind === 'folk') { if (d < fd) { folk = { kind: 'npc', npc: n }; fd = d; } continue; }
      if (d < 60 && d < bd) { best = { kind: 'npc', npc: n }; bd = d; }
    }
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    for (let dy = -4; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { // (a bit further up: tall things like the Riftstone)
      const id = this.world.object(tx + dx, ty + dy);
      if (!id) continue;
      const def = OBJ_BY_ID[id];
      if (!def || (!def.sign && !def.waystone && !CHEST_SLOTS[def.key] && def.custom !== 'vael' && def.custom !== 'shrine' && def.custom !== 'well' && def.custom !== 'arenaboard' && def.custom !== 'newsboard' && def.custom !== 'riftstone' && def.custom !== 'riftboard')) continue;
      const d = Math.hypot((tx + dx) * TILE + 16 - x, (ty + dy) * TILE + 16 - y);
      if (d < (def.custom === 'riftstone' ? 120 : def.custom ? 80 : 52) && d < bd) {
        const t = this.world.tile(tx + dx, ty + dy);
        if (def.custom === 'vael') best = { kind: 'statue', x: tx + dx, y: ty + dy };
        else if (def.custom === 'shrine') best = { kind: 'shrine', x: tx + dx, y: ty + dy };
        else if (def.custom === 'well') best = { kind: 'well', x: tx + dx, y: ty + dy };
        else if (CHEST_SLOTS[def.key]) best = { kind: 'chest', x: tx + dx, y: ty + dy, name: def.name };
        else if (def.custom === 'newsboard') best = { kind: 'newsboard', x: tx + dx, y: ty + dy };
        else if (def.custom === 'riftstone') best = { kind: 'riftstone', x: tx + dx, y: ty + dy };
        else if (def.custom === 'riftboard') best = { kind: 'riftboard', x: tx + dx, y: ty + dy };
        else if (def.custom === 'arenaboard') best = { kind: 'arenaboard', x: tx + dx, y: ty + dy, arena: (this.arenas || []).find((a) => a.board && a.board[0] === tx + dx && a.board[1] === ty + dy) };
        else if (def.sign) {
          const s = t.c.signs.find((q) => q[0] === tx + dx && q[1] === ty + dy);
          best = { kind: 'sign', x: tx + dx, y: ty + dy, text: s ? s[2] : '…' };
        } else {
          const w = t.c.ways.find((q) => q[0] === tx + dx && q[1] === ty + dy);
          best = { kind: 'way', x: tx + dx, y: ty + dy, name: w ? w[2] : 'Waystone' };
        }
        bd = d;
      }
    }
    return best || folk;
  }

  // the Dreaming Room: new dreamers wake up here before the river sets them down in Riverhub
  enterDream(ask) {
    if (this.ui.dreaming) return;
    const q = new URLSearchParams(location.search);
    if (q.has('debug') && !q.has('dream')) return this.net.send(ask ? { t: 'origin', answers: [0, 0, 0, 0] } : { t: 'woke' }); // test runs skip it
    this.ui.dreaming = true;
    this.ui.closeModal?.();
    new DreamRoom(this.audio).run({ ask, name: this.myName, look: this.look }).then((answers) => {
      this.ui.dreaming = false;
      this.net.send(ask ? { t: 'origin', answers } : { t: 'woke' });
    });
  }

  interactKey() {
    if (this.interact && this.interact.kind === 'way') this.net.send({ t: 'waystones' });
    if (this.interact && this.interact.kind === 'statue') this.net.send({ t: 'statue' });
    if (this.interact && this.interact.kind === 'shrine') this.net.send({ t: 'shrine' });
    if (this.interact?.kind === 'newsboard') return this.ui.openNews();
    if (this.interact?.kind === 'riftboard') return this.net.send({ t: 'riftBoard' });
    if (this.interact?.kind === 'riftstone') {
      if ((this.st?.level || 1) < RIFT_LEVEL) return this.ui.toast(`The eye looks through you. Come back at level ${RIFT_LEVEL}.`, true);
      return this.ui.confirmRift(this.party?.length > 1, () => this.net.send({ t: 'riftEnter' }), riftFee(this.ui.level || 1));
    }
    if (this.interact?.kind === 'arenaboard' && this.interact.arena) this.net.send({ t: 'arenaBoard', key: this.interact.arena.key });
    if (this.interact?.kind === 'chest') return this.net.send({ t: 'chest', x: this.interact.x, y: this.interact.y });
    if (this.interact && this.interact.kind === 'well') { this.net.send({ t: 'well' }); this.audio.play('levelup'); }
    if (this.interact?.kind === 'npc' && this.interact.npc.kind === 'moth') return this.net.send({ t: 'moth' });
    if (this.interact?.kind === 'npc' && this.interact.npc.kind === 'folk') {
      const n = this.interact.npc;
      n.lineI = ((n.lineI ?? Math.floor(Math.random() * n.lines.length)) + 1) % n.lines.length;
      return this.ui.dialog({ npc: n.key, name: n.name, lines: [n.lines[n.lineI]] }, n.look, () => {}, () => {}, { base: n.look.bt === 'female' ? 260 : 170, wobble: 1, type: 'triangle' });
    }
    if (this.interact?.kind === 'npc' && this.interact.npc.kind === 'stylist') return this.ui.openStylist(this.interact.npc);
    if (this.interact && this.interact.kind === 'npc') {
      if (this.interact.npc.kind === 'runes') { this.ui.openForge(); this.audio.babble && [...'hello traveller'].forEach((ch, i) => { if (ch !== ' ' && i % 2 === 0) setTimeout(() => this.audio.babble(ch, { base: 300, wobble: 1.2, type: 'triangle' }), i * 70); }); }
      else this.net.send(this.interact.npc.kind === 'quest' ? { t: 'talk', npc: this.interact.npc.key } : { t: 'shop', id: this.interact.npc.id });
    }
  }

  emote(e) { this.net.send({ t: 'emote', e }); }

  // ---- building -----------------------------------------------------------------
  toggleBuild(v = !this.build.on) {
    this.build.on = v;
    this.ui.showPalette(v);
    this.audio.play('click');
  }

  select(layer, id) {
    this.build.sel = { layer, id };
    this.build.tool = 'paint';
    this.ui.updatePalette(this.build);
  }

  setTool(tool) { this.build.tool = tool; this.ui.updatePalette(this.build); }
  setSize(s) { this.build.size = Math.max(1, Math.min(3, s)); this.ui.updatePalette(this.build); }

  cursorTile() {
    const m = this.input.mouse;
    if (!m.inside) return null;
    const w = this.r.screenToWorld(m.x, m.y);
    return { tx: Math.floor(w.x / TILE), ty: Math.floor(w.y / TILE) };
  }

  inRange(tx, ty) {
    return this.admin || Math.hypot(tx + 0.5 - this.me.x / TILE, ty + 0.5 - this.me.y / TILE) <= BUILD_RANGE;
  }

  // can the selected object be placed with its anchor at (tx, ty)?
  canPlace(def, tx, ty) {
    for (const [dx, du] of occupiedOffsets(def)) {
      const x = tx + dx, y = ty - du;
      const t = this.world.tile(x, y);
      if (!t || !this.canEdit(x, y)) return false;
      const water = isWaterTerrain(t.g);
      if (def.onWater ? t.g !== T.water : (!def.wet && water)) return false;
      const cov = this.world.coverAt(x, y);
      if (cov && !(cov.ax === tx && cov.ay === ty)) return false;
    }
    return true;
  }

  buildScene(mx, my) {
    const b = this.build;
    const c = this.cursorTile();
    let cursor = null;
    if (c && !this.ui.pointerOverUi()) {
      const inR = this.inRange(c.tx, c.ty);
      if (b.tool === 'erase' || this.input.mouse.right) {
        cursor = { ...c, mode: 'erase', target: this.world.coverAt(c.tx, c.ty) };
      } else if (b.sel.layer === 'g') {
        cursor = { ...c, mode: 'terrain', id: b.sel.id, size: b.size * 2 - 1, ok: inR && this.canEdit(c.tx, c.ty) };
      } else {
        const def = OBJ_BY_ID[b.sel.id];
        cursor = { ...c, mode: 'object', def, ok: inR && this.canPlace(def, c.tx, c.ty) };
      }
    }
    return { cursor, cx: mx, cy: my, range: BUILD_RANGE, me: this.myName, claimAt: (cx, cy) => this.claimAt(cx, cy) };
  }

  pick() {
    const c = this.cursorTile();
    if (!c) return;
    const t = this.world.tile(c.tx, c.ty);
    if (!t) return;
    const cov = this.world.coverAt(c.tx, c.ty);
    if (cov) this.select('o', cov.id); else this.select('g', t.g);
    this.ui.updatePalette(this.build, true);
    this.ui.toast(`Picked ${cov ? OBJ_BY_ID[cov.id].name : TERRAIN[t.g].name}`);
  }

  async buildPointer(down) {
    if (!this.build.on) return;
    if (!down) { this.build.stroke.clear(); this.build.last = null; return; }
    const b = this.build;
    const def = b.sel.layer === 'o' ? OBJ_BY_ID[b.sel.id] : null;
    // signs and waystones need text: single placement with a prompt
    if (b.tool === 'paint' && def && (def.sign || def.waystone)) {
      const c = this.cursorTile();
      if (!c || !this.inRange(c.tx, c.ty)) return;
      this.input.mouse.left = false;
      const text = await this.ui.prompt(def.sign ? 'What should the sign say?' : 'Name your waystone', def.sign ? 160 : 24, def.sign ? 'Welcome to my garden!' : 'Tom\'s Mill');
      if (!text) return;
      this.net.send({ t: 'edit', list: [[c.tx, c.ty, 'o', def.id]], text, name: text });
      this.audio.play('place');
      return;
    }
    // apply immediately so quick clicks between ticks still place
    this.buildTick();
  }

  buildTick() {
    const b = this.build;
    const m = this.input.mouse;
    if (this.ui.pointerOverUi() || this.ui.blocking()) return;
    const erase = b.tool === 'erase' || m.right;
    if (!m.left && !m.right) return;
    const def = b.sel.layer === 'o' ? OBJ_BY_ID[b.sel.id] : null;
    if (!erase && def && (def.sign || def.waystone)) return;
    const c = this.cursorTile();
    if (!c) return;
    // fill every tile on the line since the last tick so fast drags leave no gaps
    const centers = [];
    const from = b.stroke.size && b.last ? b.last : c;
    const steps = Math.max(Math.abs(c.tx - from.tx), Math.abs(c.ty - from.ty));
    for (let i = 0; i <= steps; i++) {
      const k = steps ? i / steps : 0;
      centers.push({ tx: Math.round(from.tx + (c.tx - from.tx) * k), ty: Math.round(from.ty + (c.ty - from.ty) * k) });
    }
    b.last = c;
    const edits = [];
    const mark = (k) => { if (b.stroke.has(k)) return false; b.stroke.add(k); return true; };
    for (const cc of centers) {
      if (erase) {
        const cov = this.world.coverAt(cc.tx, cc.ty);
        if (!cov || !this.inRange(cov.ax, cov.ay) || !this.canEdit(cov.ax, cov.ay) || !mark(`${cov.ax},${cov.ay}`)) continue;
        edits.push([cov.ax, cov.ay, 'o', 0]);
      } else if (b.sel.layer === 'g') {
        const r = b.size - 1;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const tx = cc.tx + dx, ty = cc.ty + dy;
          const t = this.world.tile(tx, ty);
          if (!t || t.g === b.sel.id || !this.inRange(tx, ty) || !this.canEdit(tx, ty) || !mark(`${tx},${ty}`)) continue;
          edits.push([tx, ty, 'g', b.sel.id]);
        }
      } else {
        if (!this.inRange(cc.tx, cc.ty) || !this.canPlace(def, cc.tx, cc.ty)) continue;
        // multi-tile stamps: one per click, small things can be painted in strokes
        if (def.w * def.h > 2 && b.stroke.size) continue;
        if (!mark(`${cc.tx},${cc.ty}`)) continue;
        edits.push([cc.tx, cc.ty, 'o', def.id]);
      }
    }
    if (!edits.length) return;
    for (const [x, y, l, v] of edits) this.world.setTileLocal(x, y, l, v);
    for (let i = 0; i < edits.length; i += 64) this.net.send({ t: 'edit', list: edits.slice(i, i + 64) });
    this.audio.play(erase ? 'erase' : 'place', b.sel.layer === 'g' ? 0.7 : 1);
  }

  undo() { this.net.send({ t: 'undo' }); this.audio.play('erase'); }
}

