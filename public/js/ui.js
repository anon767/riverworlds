import { TILE, CHUNK, OBJECTS, OBJ_BY_ID, TERRAIN, CATEGORIES, unlockLevel, creepLevelAt, buildCost } from '/shared/catalog.js';
import { ClientWorld } from './chunks.js';
import { objectIcon, terrainIcon } from './sprites.js';
import { mountCreator, portrait } from './creator.js';
import { mothPortrait } from './dream.js';
import { vaelPortrait } from './vael.js';
import { MYSTERIES, FRAGMENTS, PLAQUE } from '/shared/lore.js';
import { newsInfo } from './vael.js';
import { BOSSES as BOSS_DEFS } from '/shared/bosses.js';
import { MAIN } from '/shared/quests.js';
import { arenaAt, ARENA_HALF } from '/shared/arenas.js';
import { townAt } from '/shared/towns.js';
import { CLASSES, CLASS_LEVEL, classScale, skillMana } from '/shared/classes.js';
import { zoneAt } from '/shared/bosses.js';
import { inRiftZone } from '/shared/rifts.js';
import { RUNES, EL_ICON, EL_NAME, WHEEL_TEXT, STATUS, runeMana, runeScale } from '/shared/elements.js';
import { BASES, RARITIES } from '/shared/items.js';
const RARITIES_COLOR = (it) => RARITIES[it.rarity]?.color || '#8a7a60';
import { itemIcon as itemIconFor, itemCard } from './rpg.js';
import { BRANCHES, classNodes, ALL_NODES, AFFINITY, OPEN_TIERS, PATHS, prereqMissing, AURAS, auraRadius } from '/shared/tree.js';
import { ELEMENTS } from '/shared/spells.js';
export const RUNE_ICONS = { flamebolt: '🔥', flamenova: '💥', inferno: '🌋', iceshard: '🔹', glacial: '🧊', frozenorb: '❄️', chainlight: '⚡', thunder: '⛈️', staticfield: '🌀', venomdart: '🎯', plaguecloud: '☁️', toxicburst: '🧪', shadowbolt: '🌑', souldrain: '🩸', smite: '✨', consecrate: '🕯️', entangle: '🌿', hex: '🔇', terror: '😱', blindinglight: '🌞', flamingsword: '🗡️', bulwark: '🛡️', venomblades: '🐍', shadowstep: '👣', arcanemissiles: '✴️', frostarmor: '🧊', undertow: '🌊', chains: '⛓️', mend: '💖' };
const SHAPE_NAME = { vortex: 'Pull together', imbue: 'Weapon buff', shield: 'Defensive buff', step: 'Teleport', missiles: 'Homing bolts', bolt: 'Single target', pierce: 'Piercing line', chain: 'Chain', nova: 'Area around you', ground: 'Area over time', storm: 'Area strikes', line: 'Line', orb: 'Moving orb', beam: 'Drain', detonate: 'Detonate', smite: 'Targeted strike', field: '% health area', mend: 'Heals you and allies nearby' };
import { SKILL_ICONS } from './skillfx.js';

const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export class UI {
  constructor() {
    this.game = null;
    // narrow phones: the quest line, "save your progress" and the status icons stack under each
    // other on the left; their heights change (a long quest wraps), so place them by measuring
    const stack = () => {
      const narrow = document.body.classList.contains('touch') && innerWidth <= 560;
      let y = null;
      for (const id of ['quest', 'guest-cta', 'status']) {
        const e = $(id); if (!e) continue;
        if (!narrow) { e.style.removeProperty('top'); continue; }
        if (e.hidden || !e.offsetHeight) continue;
        if (y != null) e.style.setProperty('top', `${Math.round(y)}px`, 'important');
        else e.style.removeProperty('top');
        y = e.getBoundingClientRect().bottom + 6;
      }
      // the ☰ button keeps a clear gap under the minimap
      const mini = $('mini'), dock = $('dock-btn');
      if (dock && mini && document.body.classList.contains('touch') && mini.offsetHeight) dock.style.setProperty('top', `${Math.round(mini.getBoundingClientRect().bottom + 10)}px`, 'important');
      else dock?.style.removeProperty('top');
    };
    this.stack = stack;
    requestAnimationFrame(() => {
      const ro = new ResizeObserver(stack), mo = new MutationObserver(stack);
      for (const id of ['quest', 'guest-cta', 'status', 'mini']) { const e = $(id); if (e) { ro.observe(e); mo.observe(e, { attributes: true, attributeFilter: ['hidden'] }); } }
      addEventListener('resize', stack); stack();
    });
    this.chatOpen = false;
    this.modal = null;
    this.overUi = false;
    this.mapT = 0;
    this.locKey = '';
    for (const id of ['palette', 'topbar', 'mini', 'chat', 'menu-btn', 'modal-root', 'guest-cta']) {
      const e = $(id);
      if (!e) continue;
      e.addEventListener('pointerenter', () => { this.overUi = true; });
      e.addEventListener('pointerleave', () => { this.overUi = false; });
    }
    const input = $('chat-input');
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = input.value.trim(); if (v && this.onChat) this.onChat(v); this.closeChat(); }
      if (e.key === 'Escape') this.closeChat();
    });
    $('menu-btn').addEventListener('click', () => this.openMenu());
    $('online').addEventListener('click', () => this.openPlayers());
    $('guest-cta').addEventListener('click', () => this.openUpgrade());
  }

  bind(game) { this.game = game; this.buildPalette(); }
  blocking() { return this.chatOpen || !!this.modal || !!this.dreaming; }
  pointerOverUi() { return this.overUi; }

  show(v) { $('hud').hidden = !v; }

  reset() {
    $('chat-log').textContent = '';
    this.closeModal();
    this.closeChat();
    this.showPalette(false);
  }

  setGuest(g) { $('guest-cta').hidden = !g; }

  // ---- combat & progression ----------------------------------------------
  setStats(st) {
    const prevLevel = this.level;
    this.level = st.level;
    $('lvl').textContent = st.level;
    if (prevLevel && st.level > prevLevel) { $('lvl').classList.remove('pop'); void $('lvl').offsetWidth; $('lvl').classList.add('pop'); }
    const hpf = Math.max(0, st.hp / st.maxHp);
    $('hp-fill').style.transform = `scaleX(${hpf})`;
    $('hp-text').textContent = `${st.hp} / ${st.maxHp}`;
    $('hp-fill').parentElement.classList.toggle('low', hpf < 0.3);
    if (st.maxMana) { $('mp-fill').style.transform = `scaleX(${Math.max(0, st.mana / st.maxMana)})`; $('mp-text').textContent = `${st.mana} / ${st.maxMana} mana`; this.mana = st.mana; this.refreshMana(); }
    $('xp-fill').style.transform = `scaleX(${Math.min(1, st.xp / st.next)})`;
    $('xp-text').textContent = `${st.xp} / ${st.next} XP`;
    $('down').hidden = !st.dead;
    if (st.dead) {
      const until = performance.now() + st.respawn;
      clearInterval(this.downT);
      this.downT = setInterval(() => {
        const s = Math.max(0, Math.ceil((until - performance.now()) / 1000));
        $('down-t').textContent = s ? `The river carries you to the Shrine of Waking… ${s}` : 'You wake…';
        if (!s) clearInterval(this.downT);
      }, 200);
    }
    if (this.game && prevLevel !== st.level) this.updateLocks();
  }

  xpGain() {
    const b = $('xp-fill').parentElement;
    b.classList.add('gain');
    clearTimeout(this.xpT);
    this.xpT = setTimeout(() => b.classList.remove('gain'), 250);
  }

  combo(n) {
    const c = $('combo');
    if (n < 2) { c.hidden = true; return; }
    $('combo-n').textContent = `${n}×`;
    c.hidden = false;
    c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
    clearTimeout(this.comboT);
    this.comboT = setTimeout(() => { c.hidden = true; }, 6000);
  }

  levelUp(level, unlocks) {
    const el2 = $('levelup');
    el2.textContent = '';
    const isLevel = typeof level === 'number';
    el2.append(el('div', 't', isLevel ? `LEVEL ${level}!` : level));
    if (unlocks.length) {
      const u = el('div', 'u');
      if (isLevel) u.append(el('em', '', 'Unlocked'));
      for (const x of unlocks) u.append(el('span', '', x));
      el2.append(u);
    }
    el2.hidden = false;
    el2.style.animation = 'none'; void el2.offsetWidth; el2.style.animation = '';
    clearTimeout(this.lvlT);
    this.lvlT = setTimeout(() => { el2.hidden = true; }, 4200);
  }

  setBounties(list, streak) {
    const b = $('bounties');
    b.textContent = '';
    const h = el('h4', '', 'Daily bounties');
    h.append(el('em', '', streak > 1 ? `🔥 ${streak}-day streak` : ''));
    b.append(h);
    for (const x of list) {
      const row = el('div', `b${x.done ? ' done' : ''}`);
      row.append(el('span', '', `${x.done ? '✔ ' : ''}${x.text}`), el('small', '', `+${x.xp} XP`));
      const pb = el('div', 'pb');
      const bar = el('i');
      bar.style.width = `${Math.round((x.have / x.need) * 100)}%`;
      pb.append(bar);
      row.append(pb);
      b.append(row);
    }
    b.hidden = false;
  }

  hurtFlash() {
    const f = $('hurt-flash');
    f.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
  }

  downBy(name, line, lost = 0) { $('down-by').textContent = `Struck down by ${name}${lost ? ` · you dropped ${lost} coins` : ''}`; $('down-line').textContent = line || 'You sink beneath the river…'; }

  setParty(leader, list, myId, rules) {
    this.partyState = { leader, list, myId, rules };
    const box = $('party');
    box.textContent = '';
    if (!list.length) { box.hidden = true; if (this.modal === 'party') this.openParty(); return; }
    const head = el('div', 'phead', `👥 Party (${list.length}/5)`);
    box.append(head);
    for (const [id, name, level, hp, cls, dead] of list) {
      const r = el('div', `pm${dead ? ' dead' : ''}`);
      r.append(el('b', '', `${id === leader ? '👑 ' : ''}${cls ? `${CLASSES[cls].icon} ` : ''}${name}`), el('span', '', `Lv ${level}`));
      const ph = el('div', 'ph'); const i = el('i'); i.style.width = `${hp}%`; ph.append(i); r.append(ph);
      box.append(r);
    }
    box.onclick = () => this.openParty();
    box.title = 'Party settings';
    box.hidden = false;
    if (this.modal === 'party') this.openParty();
  }

  // Ysolde's rune forge: inscribe a super-rare elemental rune into a weapon
  openForge() {
    const g = this.game, inv = g?.rpg?.inv;
    if (!inv) return;
    const weapons = [...(inv.eq.weapon ? [{ ...inv.eq.weapon, equipped: true }] : []), ...inv.bag.filter((i) => BASES[i.base]?.slot === 'weapon')];
    const runes = inv.bag.filter((i) => i.base === 'elrune');
    this.forgeSel ||= {};
    if (!weapons.some((w) => w.uid === this.forgeSel.w)) this.forgeSel.w = weapons[0]?.uid;
    if (!runes.some((r) => r.uid === this.forgeSel.r)) this.forgeSel.r = runes[0]?.uid;
    const out = [el('h2', '', '💠 Ysolde\u2019s Rune Forge')];
    out.push(el('p', 'sub', '“Elemental runes are rarer than dragon teeth, traveller. Bring me one and I\u2019ll bind its element into your blade.”'));
    out.push(el('p', 'tip', 'A runed weapon deals that element\u2019s damage (strong against the element it counters), +10% damage, and inflicts its status far more often. Runes drop very rarely, mostly from world bosses and golden champions.'));
    const pick = (title, list, key, render) => {
      const box = el('div', 'forge-col');
      box.append(el('h3', '', title));
      if (!list.length) box.append(el('p', 'tip', key === 'r' ? 'No elemental runes yet… keep hunting champions and bosses.' : 'No weapons.'));
      for (const it of list) {
        const b = el('button', `forge-item${this.forgeSel[key] === it.uid ? ' sel' : ''}`);
        b.append(itemIconFor(it), el('span', '', render(it)));
        b.onclick = () => { this.forgeSel[key] = it.uid; this.openForge(); };
        box.append(b);
      }
      return box;
    };
    const cols = el('div', 'forge');
    cols.append(pick('Weapon', weapons, 'w', (w) => `${w.name}${w.equipped ? ' (equipped)' : ''}${w.runed ? ' 💠' : ''}`), pick('Rune', runes, 'r', (r) => r.name));
    out.push(cols);
    const w = weapons.find((x) => x.uid === this.forgeSel.w), r = runes.find((x) => x.uid === this.forgeSel.r);
    if (w && r) {
      const cost = 150 + 60 * (w.req || 1);
      const go = el('button', 'primary', `Inscribe ${EL_ICON[r.el]} ${EL_NAME[r.el]} into ${w.name} — ${cost} 🪙`);
      go.disabled = inv.coins < cost;
      if (w.runed) out.push(el('p', 'tip', `This weapon already carries a ${EL_NAME[w.el]} rune. Inscribing replaces it.`));
      go.onclick = () => this.onInscribe && this.onInscribe(w.uid, r.uid);
      out.push(go);
    }
    this.openModal('forge', out);
  }

  partyLink() {
    const g = this.game;
    return `${location.origin}/?party=${encodeURIComponent(g.partyToken || '')}${g.guest ? '' : `&ref=${encodeURIComponent(g.myName)}`}`;
  }

  linkBox() {
    const link = this.partyLink();
    const box = el('div', 'invite-link');
    const inp = el('input'); inp.value = link; inp.readOnly = true;
    inp.onclick = () => inp.select();
    const cp = el('button', 'primary', 'Copy');
    cp.onclick = () => { inp.select(); (navigator.clipboard?.writeText(link) || Promise.reject()).then(() => { cp.textContent = 'Copied!'; }).catch(() => { document.execCommand('copy'); cp.textContent = 'Copied!'; }); };
    box.append(inp, cp);
    if (navigator.share) { const sh = el('button', '', 'Share'); sh.onclick = () => navigator.share({ title: 'Join my party in Riverworlds', text: 'Come play with me!', url: link }).catch(() => {}); box.append(sh); }
    return box;
  }

  // party screen: members, loot/XP rules (leader), invites
  openParty() {
    const g = this.game;
    if (!g) return;
    const st = this.partyState || { list: [] };
    const out = [el('h2', '', '👥 Party')];
    const inParty = st.list.length > 0, lead = st.leader === st.myId;
    // invite link first: send it to a friend, they open it and land in your party
    const inv = el('div', 'invite-box');
    inv.append(el('b', '', '🔗 Invite a friend'), el('p', 'tip', `Send this link to a friend. When they open it they join your party and appear right next to you${g.guest ? '' : '. If they create an account, you get +400 XP when they reach level 5'}.`), this.linkBox());
    out.push(inv);
    // trade with players standing near you
    const near = g.nearbyPlayers ? g.nearbyPlayers(6 * TILE) : [];
    const tb = el('div', 'invite-box trade-box');
    tb.append(el('b', '', '🤝 Trade'));
    if (!near.length) tb.append(el('p', 'tip', 'Stand next to another player to trade items and coins with them (or type /trade name).'));
    for (const r of near) {
      const row = el('div', 'prow');
      row.append(el('b', '', r.name), el('span', '', `Lv ${r.level || 1}`));
      const b = el('button', 'primary', 'Trade'); b.onclick = () => { g.net.send({ t: 'tradeReq', id: r.id }); b.disabled = true; b.textContent = 'Asked…'; };
      row.append(b);
      tb.append(row);
    }
    out.push(tb);
    if (!inParty) out.push(el('p', 'sub', 'Play together: bonus XP for every member nearby, shared coins and fair loot.'));
    if (inParty) {
      const ml = el('div', 'plist');
      for (const [id, name, level, hp, cls, dead] of st.list) {
        const r = el('div', 'prow');
        r.append(el('b', '', `${id === st.leader ? '👑 ' : ''}${cls ? `${CLASSES[cls].icon} ` : ''}${name}${id === st.myId ? ' (you)' : ''}`), el('span', '', `Lv ${level} · ${dead ? 'knocked out' : `${hp}% HP`}`));
        if (lead && id !== st.myId) { const k = el('button', 'ghost', 'Kick'); k.onclick = () => this.onKick && this.onKick(id); r.append(k); }
        ml.append(r);
      }
      out.push(ml);
      const R = st.rules || {};
      const opts = [
        ['xp', 'Experience', [['bonus', 'Killer gets full XP, party gets 60%'], ['equal', 'Split equally (+30%)']]],
        ['loot', 'Item drops', [['round', 'Round robin'], ['random', 'Random member'], ['ffa', 'Whoever lands the kill']]],
        ['coins', 'Coins', [['split', 'Split between everyone nearby'], ['own', 'Keep your own']]],
      ];
      const rules = el('div', 'prules');
      for (const [k, label, choices] of opts) {
        const row = el('label', 'prule');
        row.append(el('span', '', label));
        const sel = el('select');
        for (const [v, t] of choices) { const o = el('option', '', t); o.value = v; if (R[k] === v) o.selected = true; sel.append(o); }
        sel.disabled = !lead;
        sel.onchange = () => this.onPartyRules && this.onPartyRules({ ...R, [k]: sel.value });
        row.append(sel);
        rules.append(row);
      }
      out.push(el('p', 'sub', lead ? 'You lead the party: set the rules.' : 'Only the leader can change the rules.'), rules);
      out.push(el('p', 'tip', 'Sharing only counts for members within 30 tiles. Party members can never hurt each other. Players only fight each other inside the arenas (level 5+; see ☠️ for where they are).'));
    }
    // invite players online
    const others = [...(this.roster?.values() || [])].filter((r) => r.id !== g.myId && !st.list.some((m) => m[0] === r.id));
    if (others.length) {
      const il = el('div', 'plist');
      for (const r of others.slice(0, 12)) {
        const row = el('div', 'prow');
        row.append(el('b', '', `${r.cls ? `${CLASSES[r.cls].icon} ` : ''}${r.name}`), el('span', '', `Lv ${r.level || 1}`));
        const b = el('button', 'primary', 'Invite'); b.onclick = () => { this.onInvite && this.onInvite(r.id); b.disabled = true; b.textContent = 'Invited'; };
        row.append(b);
        il.append(row);
      }
      out.push(el('h3', '', 'Online now'), il);
    }
    if (inParty) { const lv = el('button', 'ghost', 'Leave party'); lv.onclick = () => { this.onLeaveParty && this.onLeaveParty(); this.closeModal(); }; out.push(lv); }
    this.openModal('party', out);
  }

  tradeToast(from, name) {
    const t = el('div', 'toast', `🤝 ${name} wants to trade with you`);
    const acts = el('span', 'acts');
    const yes = el('button', '', 'Trade'), no = el('button', 'no', 'No');
    yes.onclick = () => { this.game?.net.send({ t: 'tradeAccept', id: from }); t.remove(); };
    no.onclick = () => { this.game?.net.send({ t: 'tradeDecline', id: from }); t.remove(); };
    acts.append(yes, no);
    t.append(acts);
    $('toasts').append(t);
    setTimeout(() => t.remove(), 30000);
  }

  // the trade window: your offer on the left, theirs on the right, your bag below
  openTrade(st) {
    this.tradeState = st;
    const g = this.game;
    if (this.modal !== 'trade') {
      const T = this.tradeEls = {};
      T.title = el('h2', '');
      T.mine = el('div', 'tbox mine'); T.theirs = el('div', 'tbox theirs');
      const cols = el('div', 'tcols'); cols.append(T.mine, T.theirs);
      T.coins = el('input'); T.coins.type = 'number'; T.coins.min = 0; T.coins.step = 1; T.coins.inputMode = 'numeric';
      T.coins.oninput = () => { clearTimeout(this.tradeCoinT); this.tradeCoinT = setTimeout(() => this.sendTradeOffer(), 450); };
      T.coinRow = el('label', 'tcoins', '🪙 Coins you give ');
      T.coinRow.append(T.coins);
      T.bag = el('div', 'tbag');
      T.info = el('div', 'tinfo');
      T.ok = el('button', 'primary', 'Accept');
      T.ok.onclick = () => g.net.send({ t: 'tradeOk', v: !this.tradeState.mine.ok });
      const cancel = el('button', 'ghost', 'Cancel trade');
      cancel.onclick = () => this.closeModal();
      this.openModal('trade', [T.title, cols, T.coinRow, el('p', 'sub', 'Your bag: click an item to put it on the table, click it again to take it back.'), T.bag, T.info, T.ok, cancel]);
      $('modal-root').querySelector('.card').classList.add('tradecard');
    }
    const T = this.tradeEls;
    T.title.textContent = `🤝 Trading with ${st.with}`;
    const offered = new Set(st.mine.items.map((x) => x.uid));
    const cell = (it, onclick) => {
      const c = el('button', 'tcell');
      c.append(itemIconFor(it));
      if ((it.qty || 1) > 1) c.append(el('small', 'q', `×${it.qty}`));
      c.style.borderColor = RARITIES_COLOR(it);
      c.title = it.name || it.base;
      c.onclick = onclick;
      return c;
    };
    const showInfo = (it) => { T.info.textContent = ''; T.info.append(itemCard(it, { level: this.level, cls: g.rpg?.inv?.cls })); };
    const side = (box, label, o, mine) => {
      box.textContent = '';
      box.append(el('b', '', `${label}${o.ok ? ' · ✓ accepted' : ''}`));
      box.classList.toggle('ok', !!o.ok);
      const grid = el('div', 'tgrid');
      for (const it of o.items) grid.append(cell(it, () => { showInfo(it); if (mine) { offered.delete(it.uid); this.sendTradeOffer([...offered]); } }));
      if (!o.items.length) grid.append(el('small', 'tempty', mine ? 'Nothing yet' : 'Nothing yet'));
      box.append(grid, el('div', 'tcoin', `🪙 ${o.coins}`));
    };
    side(T.mine, 'You give', st.mine, true);
    side(T.theirs, `${st.with} gives`, st.theirs, false);
    if (document.activeElement !== T.coins) T.coins.value = st.mine.coins || '';
    T.coins.max = g.rpg?.inv?.coins ?? 0;
    T.bag.textContent = '';
    for (const it of g.rpg?.inv?.bag || []) {
      if (offered.has(it.uid)) continue;
      T.bag.append(cell(it, () => { showInfo(it); this.sendTradeOffer([...offered, it.uid]); }));
    }
    clearTimeout(this.tradeLockT);
    const lock = st.lockMs > 0;
    T.ok.disabled = lock;
    T.ok.textContent = st.mine.ok ? `✓ Accepted: waiting for ${st.with}… (click to undo)` : lock ? 'Look it over…' : 'Accept trade';
    if (lock) this.tradeLockT = setTimeout(() => { if (this.tradeState === st) { T.ok.disabled = false; T.ok.textContent = 'Accept trade'; } }, st.lockMs + 50);
  }

  sendTradeOffer(uids) {
    const st = this.tradeState;
    if (!st) return;
    const list = uids || st.mine.items.map((x) => x.uid);
    this.game?.net.send({ t: 'tradeOffer', uids: list, coins: Math.max(0, Math.floor(Number(this.tradeEls?.coins.value) || 0)) });
  }

  endTrade(m) {
    const open = this.modal === 'trade';
    this.tradeState = null;
    if (open) { this.tradeEnding = true; this.closeModal(); this.tradeEnding = false; }
    this.toast(m.m, !m.done);
  }

  inviteToast(from, name) {
    const t = el('div', 'toast', `${name} invites you to their party`);
    const acts = el('span', 'acts');
    const yes = el('button', '', 'Join'), no = el('button', 'no', 'No');
    yes.onclick = () => { this.onAccept && this.onAccept(from); t.remove(); };
    no.onclick = () => t.remove();
    acts.append(yes, no);
    t.append(acts);
    $('toasts').append(t);
    setTimeout(() => t.remove(), 20000);
  }

  setQuests(v) {
    this.questView = v;
    const box = $('quest');
    box.textContent = '';
    const main = v.main;
    if (main) {
      box.append(el('div', 'ch', `Chapter ${main.chapter} · ${main.step + 1}/${main.steps}`), el('h4', '', main.title));
      const o = el('div', 'obj', `${main.text}${main.need > 1 ? `  (${Math.min(main.have, main.need)}/${main.need})` : ''}`);
      box.append(o);
      if (main.need > 1) { const pb = el('div', 'pb'); const i = el('i'); i.style.width = `${Math.min(100, (main.have / main.need) * 100)}%`; pb.append(i); box.append(pb); }
    } else if (v.next) {
      box.append(el('div', 'ch', `Chapter ${v.chapter}`), el('h4', '', v.next.title));
      box.append(el('div', 'obj', this.level >= v.next.level ? `Talk to ${v.next.giver}` : `Reach level ${v.next.level}, then see ${v.next.giver}`));
    } else box.append(el('h4', '', 'The valley is at peace'), el('div', '', 'You finished the story. Side quests remain!'));
    if (v.classReady) box.append(el('div', 'gate cls', `⭐ Choose a class! Visit Bran (Knight), Ilsa (Ranger) or Moss (Mage).`));
    if (v.gate && (this.level || 1) >= v.gate) box.append(el('div', 'gate', `⏸ Level capped at ${v.gate} · ${v.banked} XP stored. Claim land & build to unlock it!`));
    for (const s of v.side) {
      const d = el('div', 'side', `◇ ${s.title}: ${s.text}${s.need > 1 ? ` (${Math.min(s.have, s.need)}/${s.need})` : ''}`);
      box.append(d);
    }
    box.hidden = false;
    box.onclick = () => { if (this.onQuestClick) this.onQuestClick(); };
  }

  // ---- hotbar: 8 slots on keys 1–8; drag skills here from the skill tree ----------------
  barEntry(e, cls) {
    if (!e) return null;
    if (e === 'potion') return { icon: '🧪', name: 'Health Potion', text: 'Drink a health potion (also R).', color: '#ff5d6c' };
    if (e === 'mpotion') return { icon: '💧', name: 'Mana Potion', text: 'Drink a mana potion (also Q).', color: '#5d8cff' };
    if (e.startsWith('c:')) {
      const C = CLASSES[cls]; const s = C?.skills[+e.slice(2)];
      if (!s) return null;
      return { icon: SKILL_ICONS[s.key] || '✦', name: s.name, text: `${s.text} · 💧 ${skillMana(s)} mana · scales with ${classScale(cls) === 'int' ? 'Intelligence' : 'Strength'}`, color: C.color, level: s.level, cd: { key: s.key, cd: s.cd }, mana: skillMana(s) };
    }
    if (e.startsWith('r:')) {
      const k = e.slice(2), R = RUNES[k];
      if (!R) return null;
      return { icon: RUNE_ICONS[k] || EL_ICON[R.el], name: R.name, text: `${EL_ICON[R.el]} ${EL_NAME[R.el]} · ${R.text} · 💧 ${runeMana(k)} mana · scales with ${{ str: 'Strength', agi: 'Agility', int: 'Intelligence' }[runeScale(k)]}`, color: ELEMENTS[R.el].color, cd: { key: `r_${k}`, cd: R.cd }, mana: runeMana(k) };
    }
    return null;
  }

  // the standard-attack slot beside the hotbar
  setPrimary(e, cls) {
    this.primaryE = e; this.primaryCls = cls;
    const b = $('primary');
    if (!b) return;
    const E = e ? this.barEntry(e, cls) : null;
    b.querySelector('.ico').textContent = E ? E.icon : '⚔️';
    b.style.setProperty('--c', E ? E.color : '#e8d8b0');
    b.title = `Standard attack (click / tap / F): ${E ? E.name : 'weapon swing'}. Click to change.`;
    b.onclick = (ev) => { ev.stopPropagation(); this.openPrimaryPicker(); };
    b.ondragover = (ev) => { ev.preventDefault(); b.classList.add('drop'); };
    b.ondragleave = () => b.classList.remove('drop');
    b.ondrop = (ev) => { ev.preventDefault(); b.classList.remove('drop'); try { const d = JSON.parse(ev.dataTransfer.getData('text/plain')); if (d.e && d.e !== 'potion' && d.e !== 'mpotion') this.game?.net.send({ t: 'setPrimary', e: d.e }); } catch {} };
  }

  openPrimaryPicker() {
    const g = this.game;
    if (!g) return;
    const opts = [null];
    if (g.cls) for (let i = 0; i < 4; i++) if ((g.tree?.[`cls_${CLASSES[g.cls].skills[i]?.key}`] || 0) > 0) opts.push(`c:${i}`);
    for (const r of g.runes || []) opts.push(`r:${r}`);
    const list = el('div', 'plist primpick');
    for (const e of opts) {
      const E = e ? this.barEntry(e, g.cls) : null;
      const row = el('button', `prow${(g.primary ?? null) === e ? ' on' : ''}`);
      row.append(el('span', 'pi', E ? E.icon : '⚔️'), el('b', '', E ? E.name : 'Weapon swing'), el('small', '', E ? `💧 ${E.mana || 0} mana` : 'free, uses your weapon'));
      row.onclick = () => { g.net.send({ t: 'setPrimary', e }); this.closeModal(); };
      list.append(row);
    }
    this.openModal('primary', [el('h2', '', '🖱 Standard attack'), el('p', 'tip', 'What happens when you click, tap an enemy or press F. If the skill is cooling down or you’re out of mana, you swing your weapon instead.'), list]);
  }

  // dim skills you can't afford right now
  refreshMana() {
    for (const { b } of this.skillEls || []) { const need = Number(b.dataset.mana || 0); b.classList.toggle('nomana', need > 0 && (this.mana ?? 999) < need); }
  }

  setBar(bar, cls, level) {
    this.bar = bar; this.barCls = cls;
    const el0 = $('skillbar');
    el0.textContent = '';
    this.skillEls = [];
    bar.forEach((e, i) => {
      const E = this.barEntry(e, cls);
      const b = el('button', `skill${E ? '' : ' empty'}`);
      b.style.setProperty('--c', E ? E.color : '#d8c8a8');
      b.append(el('span', 'ico', E ? E.icon : ''), el('kbd', '', `${i + 1}`), el('i', 'cd'));
      b.dataset.mana = E?.mana || 0;
      if (e === 'potion' || e === 'mpotion') { const n = (this.game?.rpg?.inv?.bag || []).filter((x) => x.base === e).reduce((t, x) => t + (x.qty || 1), 0); b.append(el('small', `pq${n ? '' : ' none'}`, `${n}`)); }
      const locked = E?.level && E.level > level;
      if (locked) { b.classList.add('locked'); b.append(el('small', 'lv', `Lv ${E.level}`)); }
      b.title = E ? `${E.name} — ${E.text}\n(drag to move · right-click to clear)` : 'Empty: drag a skill here from the skill tree (T)';
      b.onclick = () => (this.binding ? this.bindTo(i) : E ? this.onBar && this.onBar(i) : this.openTree());
      b.oncontextmenu = (ev) => { ev.preventDefault(); if (e) { const nb = [...bar]; nb[i] = null; this.onSetBar && this.onSetBar(nb); } };
      b.draggable = !!E;
      b.ondragstart = (ev) => { ev.dataTransfer.setData('text/plain', JSON.stringify({ e, from: i })); };
      b.ondragover = (ev) => { ev.preventDefault(); b.classList.add('drop'); };
      b.ondragleave = () => b.classList.remove('drop');
      b.ondrop = (ev) => {
        ev.preventDefault(); b.classList.remove('drop');
        let d; try { d = JSON.parse(ev.dataTransfer.getData('text/plain')); } catch { return; }
        const nb = [...bar];
        const prevAt = nb.indexOf(d.e);
        if (d.from != null) nb[d.from] = nb[i];
        else if (prevAt >= 0) nb[prevAt] = nb[i];
        nb[i] = d.e;
        this.onSetBar && this.onSetBar(nb);
      };
      el0.append(b);
      if (E?.cd) this.skillEls.push({ b, s: E.cd });
    });
    this.refreshMana();
    el0.hidden = false;
  }

  startBinding(entry, name) {
    this.closeModal();
    this.binding = entry;
    $('skillbar').classList.add('binding');
    this.toast(`Tap a hotbar slot${this.game?.input?.touch ? '' : ' (or press 1–8)'} to place ${name}.`);
    clearTimeout(this.bindT);
    this.bindT = setTimeout(() => this.stopBinding(), 8000);
  }

  stopBinding() { this.binding = null; $('skillbar').classList.remove('binding'); }

  bindTo(i) {
    const nb = [...(this.bar || [])];
    const prev = nb.indexOf(this.binding);
    if (prev >= 0) nb[prev] = nb[i];
    nb[i] = this.binding;
    this.stopBinding();
    if (this.onSetBar) this.onSetBar(nb);
  }

  // ---- skill tree -------------------------------------------------------------------------
  openTree(shop = false, tab = null) {
    const g = this.game;
    if (!g) return;
    const tree = g.tree || {}, sp = g.sp || 0, lvl = this.level || 1;
    if (tab) this.treeTab = tab;
    const tabs = [...(g.cls ? ['class'] : []), ...Object.keys(BRANCHES)];
    if (!tabs.includes(this.treeTab)) this.treeTab = tabs[0];
    const cur = this.treeTab;
    const wrap = el('div', 'skilltree');
    const head = el('div', 'treehead');
    head.append(el('div', 'sp', `${sp} skill point${sp === 1 ? '' : 's'}`), el('div', 'tip', `1 point per level. Tap a skill to see what it does, then learn it with a point. Everyone can learn the first ${OPEN_TIERS} rows of every element; ${g.cls ? `as a ${CLASSES[g.cls].name} you can master the ★ elements.` : 'pick a class at level 10 to master its elements.'}`));
    if (Object.keys(tree).length) {
      const cost = 25 * lvl;
      const rb = el('button', 'ghost', `Reset tree (${cost} 🪙)`);
      rb.onclick = () => { if (rb.dataset.sure) this.onResetTree && this.onResetTree(); else { rb.dataset.sure = 1; rb.textContent = 'Really reset? Tap again'; } };
      head.append(rb);
    }
    wrap.append(head);
    // the standard attack (click / tap / F): pick it right here
    const pr = el('div', 'tprimary');
    pr.append(el('b', '', '🖱 Standard attack'));
    const popts = [null];
    if (g.cls) for (let i = 0; i < 4; i++) if ((tree[`cls_${CLASSES[g.cls].skills[i]?.key}`] || 0) > 0) popts.push(`c:${i}`);
    for (const rk of g.runes || []) popts.push(`r:${rk}`);
    for (const e of popts) {
      const E = e ? this.barEntry(e, g.cls) : null;
      const chip = el('button', `pchip${(g.primary ?? null) === e ? ' on' : ''}`);
      chip.append(el('span', '', E ? E.icon : '⚔️'), document.createTextNode(` ${E ? E.name : 'Weapon swing'}`));
      chip.title = E ? `${E.name}: 💧 ${E.mana || 0} mana. Falls back to a swing on cooldown or without mana.` : 'Swing your weapon (free).';
      chip.onclick = () => { g.net.send({ t: 'setPrimary', e }); for (const x of pr.querySelectorAll('.pchip')) x.classList.remove('on'); chip.classList.add('on'); };
      pr.append(chip);
    }
    if (popts.length === 1) pr.append(el('small', '', 'Learn a skill to use it as your click attack.'));
    wrap.append(pr);
    // tabs
    const tb = el('div', 'ttabs');
    for (const k of tabs) {
      const color = k === 'class' ? CLASSES[g.cls].color : ELEMENTS[k].color;
      const nodes = k === 'class' ? classNodes(g.cls) : BRANCHES[k];
      const learned = nodes.reduce((a, n) => a + (tree[n.id] || 0), 0);
      const t = el('button', `ttab${k === cur ? ' on' : ''}`, `${k === 'class' ? `${CLASSES[g.cls].icon} ${CLASSES[g.cls].name}` : `${EL_ICON[k]} ${EL_NAME[k]}`}${k !== 'class' && (AFFINITY[g.cls] || []).includes(k) ? ' ★' : ''}${learned ? ` · ${learned}` : ''}`);
      t.style.setProperty('--c', color);
      t.onclick = () => this.openTree(shop, k);
      tb.append(t);
    }
    wrap.append(tb);
    // the tree itself
    const isClass = cur === 'class';
    const color = isClass ? CLASSES[g.cls].color : ELEMENTS[cur].color;
    const nodes = isClass ? classNodes(g.cls) : BRANCHES[cur].map((n) => ({ ...n, br: cur }));
    const area = el('div', 'tarea');
    area.style.setProperty('--c', color);
    const labels = isClass ? ['Class skills', 'Auras', 'Signature'] : [PATHS[cur][0], 'Root & capstone', PATHS[cur][1]];
    labels.forEach((l, c) => { const d = el('div', 'tpath', l); d.style.gridColumn = `${c + 1}`; area.append(d); });
    if (!isClass) { const w = el('div', 'tpath wheelhint', WHEEL_TEXT.find((t) => t.startsWith(EL_ICON[cur])) || WHEEL_TEXT[4]); area.append(w); }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('tlines');
    area.append(svg);
    const byId = {};
    const detail = el('div', 'tdetail');
    const der = g.rpg?.inv?.der || {};
    const showDetail = (n) => {
      detail.textContent = '';
      const r = tree[n.id] || 0;
      const missing = prereqMissing(tree, n);
      const gated = !isClass && n.row > OPEN_TIERS && !(AFFINITY[g.cls] || []).includes(cur);
      const avail = sp > 0 && r < n.max && lvl >= n.level && !missing && !gated;
      const R = n.kind === 'rune' ? RUNES[n.rune] : null;
      const S = n.kind === 'class' ? CLASSES[g.cls]?.skills[n.skill] : null;
      const icon = R ? RUNE_ICONS[n.rune] : S ? SKILL_ICONS[S.key] : n.icon;
      const kind = R ? (R.cls ? 'Signature skill' : 'Rune skill') : S ? 'Class skill' : n.id.startsWith('aura_') ? 'Aura (passive)' : 'Passive';
      const hd = el('div', 'tdh');
      hd.append(el('span', 'tdi', icon || '✦'));
      const nm = el('div', ''); nm.append(el('small', '', `${kind}${R ? ` · ${EL_ICON[R.el] || ''} ${EL_NAME[R.el] || 'Arcane'}` : ''}`), el('b', '', n.name)); hd.append(nm);
      detail.append(hd, el('p', 'tdt', (R ? R.text : S ? S.text : n.text)));
      const facts = [];
      const rankMult = R ? 1 + 0.2 * Math.max(0, r - 1) : S ? 1 + 0.15 * r : 1;
      if (R || S) {
        const scale = R ? runeScale(n.rune) : classScale(g.cls);
        const base = scale === 'int' ? der.spell : scale === 'agi' ? (der.finesse ?? der.damage) : der.damage;
        const mult = (R || S).mult;
        if (R) facts.push(['Type', SHAPE_NAME[R.shape] || R.shape]);
        if (mult && base && R?.shape === 'mend') facts.push(['Heals', `≈ ${Math.round(base * mult * (der.skillMult || 1) * rankMult)} + ${Math.round(R.pct * 100)}% of max HP, each player`]);
        else if (mult && base) facts.push(['Damage', `≈ ${Math.round(base * mult * (der.skillMult || 1) * rankMult)}${R?.shape === 'ground' || R?.shape === 'storm' || S?.waves ? ' per hit' : ''}`]);
        facts.push(['Scales with', { int: '🧠 Intelligence', agi: '🏹 Agility', str: '💪 Strength' }[scale] || '💪 Strength']);
        facts.push(['Cooldown', `${(R || S).cd}s`]);
        facts.push(['Mana', `💧 ${R ? runeMana(n.rune) : skillMana(S)}`]);
        const rng = (R || S).range, rad = (R || S).r || (S && S.radius);
        if (rng) facts.push(['Range', `${Math.round(rng / 32)} tiles`]);
        if (rad) facts.push(['Area', `${Math.round(rad / 32 * 10) / 10} tiles`]);
        const st = R ? ['burn', 'chill', 'shock', 'poison', 'curse', 'freeze', 'root', 'silence', 'fear', 'blind'].filter((k) => R[k]) : [];
        if (st.length) facts.push(['Inflicts', st.map((k) => `${STATUS[k]?.icon || ''} ${STATUS[k]?.name || k}`).join(', ')]);
      }
      if (AURAS[n.id]) facts.push(['Radius', `${(auraRadius(n.id, Math.max(1, r)) / 32).toFixed(1)} tiles${n.max > 1 ? ' (+0.4 per rank)' : ''}`]);
      facts.push(['Rank', `${r} / ${n.max}`]);
      if (n.max > 1 && r < n.max) facts.push(['Next rank', R ? (R.shape === 'mend' ? '+20% healing, −8% cooldown' : '+20% damage, −8% cooldown') : S ? '+15% damage, −8% cooldown' : 'stronger effect (see text)']);
      facts.push(['Needs', `level ${n.level}${(n.req || []).length ? ` · ${n.req.map((x) => ALL_NODES[x]?.name).join(' + ')}` : ''}${(n.any || []).length ? ` · ${n.any.map((x) => ALL_NODES[x]?.name).join(' or ')}` : ''}`]);
      const fl = el('div', 'tdf');
      for (const [k, v] of facts) { const row = el('div', ''); row.append(el('span', '', k), el('b', '', v)); fl.append(row); }
      detail.append(fl);
      const why = gated ? (g.cls ? 'Your class can’t go this deep into this element.' : 'Choose a class at level 10 to go deeper.') : missing || (lvl < n.level ? `Needs level ${n.level}.` : r >= n.max ? 'Fully learned.' : sp < 1 ? 'No skill points left: you get one every level.' : '');
      const learn = el('button', 'primary', r ? `Rank up · 1 skill point` : `Learn · 1 skill point`);
      learn.disabled = !avail;
      learn.onclick = () => { if (avail && this.onLearnNode) this.onLearnNode(n.id); };
      if (r < n.max) detail.append(learn);
      if (why) detail.append(el('p', 'tdwhy', why));
      const entry = n.kind === 'rune' && r ? `r:${n.rune}` : n.kind === 'class' && r ? `c:${n.skill}` : null;
      if (entry) { const bb = el('button', 'ghost', '＋ Put on hotbar'); bb.onclick = () => this.startBinding(entry, n.name); detail.append(bb); const pb = el('button', 'ghost', g.primary === entry ? '🖱 This is your standard attack' : '🖱 Use as standard attack (click / tap)'); pb.disabled = g.primary === entry; pb.onclick = () => { g.net.send({ t: 'setPrimary', e: entry }); pb.disabled = true; pb.textContent = '🖱 This is your standard attack'; }; detail.append(pb); }
    };
    for (const n of nodes) {
      const r = tree[n.id] || 0;
      const missing = prereqMissing(tree, n);
      const gated = !isClass && n.row > OPEN_TIERS && !(AFFINITY[g.cls] || []).includes(cur);
      const avail = sp > 0 && r < n.max && lvl >= n.level && !missing && !gated;
      const entry = n.kind === 'rune' && r ? `r:${n.rune}` : n.kind === 'class' && r ? `c:${n.skill}` : null;
      const node = el('button', `tnode ${n.kind}${r ? ' has' : ''}${avail ? ' avail' : ''}${lvl < n.level || missing ? ' locked' : ''}${gated && !r ? ' gated' : ''}`);
      node.style.gridRow = `${n.row + 1}`; node.style.gridColumn = `${n.col + 1}`;
      const icon = n.kind === 'rune' ? RUNE_ICONS[n.rune] : n.kind === 'class' ? SKILL_ICONS[CLASSES[g.cls]?.skills[n.skill]?.key] : n.icon;
      const status = gated && !r ? (g.cls ? '🔒 other classes' : '🔒 needs a class') : !r && n.kind === 'rune' ? `Lv ${n.level}` : n.max > 1 ? `${n.kind !== 'passive' ? 'Rank ' : ''}${r}/${n.max}` : r ? 'Learned' : `Lv ${n.level}`;
      node.append(el('span', 'ico', icon || '✦'), el('b', '', n.name), el('small', '', status));
      if (n.kind === 'passive' && !(gated && !r)) node.append(el('i', 'kind', 'passive')); // the lock note already fills that corner
      // learned active skills: a small button to put them on the hotbar (tapping the node itself ranks it up)
      if (entry) { const bb = el('span', 'tbind', '＋ bar'); bb.title = 'Put on your hotbar'; bb.onclick = (ev) => { ev.stopPropagation(); this.startBinding(entry, n.name); }; node.append(bb); }
      node.title = `${n.name}${n.kind === 'rune' ? ` (${SHAPE_NAME[RUNES[n.rune].shape]}, ${RUNES[n.rune].cd}s)` : ''}\n${n.text}\nNeeds level ${n.level}.${missing ? `\n${missing}` : ''}`;
      // tapping a skill shows what it does; learning happens with the button in the card
      node.onclick = () => { this.treeSel = n.id; for (const x of area.querySelectorAll('.tnode.sel')) x.classList.remove('sel'); node.classList.add('sel'); showDetail(n); };
      if (this.treeSel === n.id) node.classList.add('sel');
      if (entry) { node.draggable = true; node.ondragstart = (ev) => ev.dataTransfer.setData('text/plain', JSON.stringify({ e: entry })); node.classList.add('drag'); }
      area.append(node);
      byId[n.id] = { node, r };
    }
    const body = el('div', 'tbody');
    body.append(area, detail);
    wrap.append(body);
    const first = nodes.find((n) => n.id === this.treeSel) || nodes.find((n) => sp > 0 && !(tree[n.id] >= n.max) && lvl >= n.level && !prereqMissing(tree, n)) || nodes[0];
    if (first) { this.treeSel = first.id; byId[first.id]?.node.classList.add('sel'); showDetail(first); }
    // connector lines between prerequisites, drawn once the grid has laid out
    const draw = () => {
      if (!area.isConnected) return;
      // layout offsets (not screen rects): unaffected by the dialog's open animation
      svg.setAttribute('width', area.clientWidth); svg.setAttribute('height', area.clientHeight);
      svg.textContent = '';
      for (const n of nodes) for (const pid of [...(n.req || []), ...(n.any || [])]) {
        const a = byId[pid], b = byId[n.id];
        if (!a || !b) continue;
        const A = a.node, B = b.node;
        const x1 = A.offsetLeft + A.offsetWidth / 2, y1 = A.offsetTop + A.offsetHeight, x2 = B.offsetLeft + B.offsetWidth / 2, y2 = B.offsetTop;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        const my = (y1 + y2) / 2;
        path.setAttribute('d', `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`);
        path.setAttribute('class', a.r ? (b.r ? 'on' : 'next') : 'off');
        if (n.any?.includes(pid)) path.setAttribute('stroke-dasharray', a.r ? '' : '5 5');
        svg.append(path);
      }
    };
    this.openModal('tree', [el('h2', '', '📖 Skill tree'), wrap]);
    $('modal-root').querySelector('.card').classList.add('wide', 'treecard');
    requestAnimationFrame(() => requestAnimationFrame(draw));
    setTimeout(draw, 400);
    if (window.ResizeObserver) new ResizeObserver(draw).observe(area);
    this.treeShop = shop;
  }


  setStatus(st) {
    const box = $('status');
    box.textContent = '';
    const keys = ['burn', 'poison', 'chill', 'shock', 'curse', 'root', 'freeze', 'silence', 'blind'];
    this.pst = st;
    for (const k of keys) {
      if (!st[k]) continue;
      const S = STATUS[k];
      const d = el('div', `sti ${k}`);
      d.append(el('span', '', S.icon), el('b', '', `${Math.ceil(st[k] / 1000)}`));
      if (k === 'poison' && st.stacks > 1) d.append(el('i', '', `×${st.stacks}`));
      d.title = `${S.name}: ${S.text}`;
      box.append(d);
    }
    box.hidden = !box.children.length;
    // count down locally
    clearInterval(this.stT);
    if (box.children.length) this.stT = setInterval(() => {
      let any = false;
      for (const k of keys) if (st[k]) { st[k] -= 250; if (st[k] <= 0) delete st[k]; else any = true; }
      if (!any) { clearInterval(this.stT); box.hidden = true; return; }
      this.setStatusQuiet(st);
    }, 250);
  }

  setStatusQuiet(st) {
    for (const d of $('status').children) {
      const k = d.classList[1];
      if (!st[k]) d.remove(); else d.querySelector('b').textContent = `${Math.ceil(st[k] / 1000)}`;
    }
  }


  tickSkills(cds) {
    if (!this.skillEls) return;
    const now = performance.now();
    for (const { b, s } of this.skillEls) {
      const left = (cds[s.key] || 0) - now;
      const cd = b.querySelector('.cd');
      if (left > 0) {
        const frac = Math.min(1, left / (s.cd * 1000));
        cd.style.background = `conic-gradient(rgba(30,20,40,.65) ${frac * 360}deg, transparent 0)`;
        cd.textContent = left > 1000 ? Math.ceil(left / 1000) : '';
        b.classList.add('cooling'); b.dataset.was = '1';
      } else if (b.dataset.was) {
        delete b.dataset.was; cd.style.background = ''; cd.textContent = '';
        b.classList.remove('cooling'); b.classList.remove('ready'); void b.offsetWidth; b.classList.add('ready');
      }
    }
  }

  classCard(cls, onPick) {
    const C = CLASSES[cls];
    const out = [];
    const head = el('div', 'clshead');
    head.style.setProperty('--c', C.color);
    head.append(el('span', 'ico', C.icon), el('h2', '', `The ${C.name}`));
    out.push(head, el('p', 'clsblurb', C.blurb));
    out.push(el('div', 'clspass', `Passive: ${C.passive.text}`));
    for (const s of C.skills) {
      const r = el('div', 'clsskill');
      r.append(el('span', 'ico', SKILL_ICONS[s.key]), el('b', '', s.name), el('small', '', `Lv ${s.level}`), el('div', '', s.text));
      out.push(r);
    }
    out.push(el('div', 'clsgear', `Exclusive gear: ${C.gear}`));
    out.push(el('p', 'tip', 'Your class is permanent. Choose the one that feels like you!'));
    const go = el('button', 'primary', `Become a ${C.name}`);
    go.style.background = C.color;
    go.onclick = () => { onPick(cls); this.closeModal(); };
    const back = el('button', 'ghost', 'Not yet');
    back.onclick = () => this.closeModal();
    out.push(go, back);
    this.openModal('class', out);
    $('modal-root').querySelector('.card').classList.add('clscard');
  }

  flashQuest() { const b = $('quest'); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); }

  dialog(d, look, onAccept, onClass, voice = null) {
    const who = el('div', 'who');
    const pic = d.portrait === 'moth' ? mothPortrait(64) : d.portrait === 'vael' ? vaelPortrait(64) : portrait(look, 64);
    if (d.portrait) pic.style.setProperty('background', 'radial-gradient(circle at 50% 70%, #4a3d6e, #1e1730)', 'important');
    who.append(pic);
    const nm = el('div', '');
    nm.append(el('small', '', d.chapter ? `Chapter ${d.chapter}` : d.side ? 'Side quest' : ''), el('b', '', d.name || ''));
    who.append(nm);
    const lines = el('div', '');
    const out = [who];
    if (d.title && d.title !== d.name) out.push(el('h2', '', d.title));
    out.push(lines);
    const rew = d.reward && (d.accept || d.reward.xp || d.reward.coins) ? el('div', 'rew', `Reward: ${[d.reward.xp ? `${d.reward.xp} XP` : '', d.reward.coins ? `${d.reward.coins} 🪙` : '', d.reward.item ? 'an item' : '', d.reward.title ? `the title “${d.reward.title}”` : ''].filter(Boolean).join(' · ')}`) : null;
    if (rew) out.push(rew);
    if (d.accept) { const a = el('button', 'primary', d.side ? 'Accept' : 'I\u2019ll do it'); a.onclick = () => { onAccept(d.accept); this.closeModal(); }; out.push(a); }
    if (d.classOffer && onClass) {
      const C = CLASSES[d.classOffer];
      const c = el('button', 'classbtn', `${C.icon} Learn the way of the ${C.name}…`);
      c.style.background = C.color;
      c.onclick = () => this.classCard(d.classOffer, onClass);
      out.push(c);
    }
    for (const c of d.choices || []) { const b = el('button', 'primary', c.label); b.onclick = () => this.game?.net.send(c.msg); out.push(b); }
    const close = el('button', 'ghost', d.accept ? 'Not now' : d.choices ? 'Step back' : 'Goodbye');
    close.onclick = () => this.closeModal();
    out.push(close);
    this.openModal('dialog', out);
    $('modal-root').querySelector('.card').classList.add('dialog');
    if (d.eerie) $('modal-root').querySelector('.card').classList.add('eerie');
    // typewriter, one line after another
    let i = 0;
    const next = () => {
      if (i >= d.lines.length || this.modal !== 'dialog') return;
      const p = el('p', 'line');
      lines.append(p);
      const text = d.lines[i++];
      let k = 0;
      const tick = () => {
        if (this.modal !== 'dialog') return;
        k += 1;
        p.textContent = text.slice(0, k);
        const ch = text[k - 1];
        // one blip per syllable-ish, never faster than every 75 ms
        const tnow = performance.now();
        if (voice && this.onBlip && ch && /[a-z]/i.test(ch) && (!/[a-z]/i.test(text[k - 2] || '') || k % 3 === 0) && tnow - (this.lastBlip || 0) > 75) { this.lastBlip = tnow; this.onBlip(ch, voice); }
        if (k < text.length) setTimeout(tick, /[.,!?…]/.test(ch) ? 120 : 26); else setTimeout(next, 260);
      };
      tick();
    };
    next();
  }

  updateLocks() {
    for (const it of document.querySelectorAll('#pal-grid .item')) {
      if (it.dataset.layer !== 'o') continue;
      const lv = Math.max(3, unlockLevel(OBJ_BY_ID[Number(it.dataset.id)]));
      const locked = lv > (this.level || 1) && !(this.game && this.game.admin);
      it.classList.toggle('locked', locked);
      it.dataset.lv = `Lv ${lv}`;
      it.title = `${OBJ_BY_ID[Number(it.dataset.id)].name} · ${buildCost('o', Number(it.dataset.id))} 🪙${locked ? ` (unlocks at level ${lv})` : ''}`;
    }
  }

  // ---- HUD ------------------------------------------------------------------
  frame({ x, y, day, rtt, world }) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    const h = Math.floor(day.hour), m = Math.floor((day.hour % 1) * 60 / 10) * 10;
    const clock = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const icon = day.night > 0.5 ? '☾' : day.dusk > 0.4 ? '◐' : '☀';
    const k = `${tx},${ty},${clock},${Math.round(rtt / 10)}`;
    if (k !== this.locKey) {
      this.locKey = k;
      $('coords').textContent = inRiftZone(tx, ty) ? '?, ?' : `${tx}, ${ty}`;
      $('clock').textContent = inRiftZone(tx, ty) ? '👁 ??:??' : `${icon} ${clock}`;
      $('ping').textContent = rtt ? `${Math.round(rtt)} ms` : '';
      this.updateLocation(tx, ty);
    }
    this.mapT -= 1;
    if (this.mapT <= 0) { this.mapT = 20; this.drawMinimap(world, x, y); }
  }

  updateLocation(tx, ty) {
    if (tx == null) { if (!this.lastTile) return; [tx, ty] = this.lastTile; }
    this.lastTile = [tx, ty];
    const g = this.game;
    if (!g) return;
    const owner = g.claimAt(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK));
    const loc = $('location');
    loc.className = 'loc';
    if (owner === 'protected') { loc.textContent = 'Riverhub'; loc.classList.add('hub'); } else if (owner) {
      loc.textContent = owner === g.myName ? 'Your land' : `${owner}'s land`;
      loc.classList.add(owner === g.myName ? 'mine' : 'theirs');
    } else {
      loc.textContent = zoneAt(tx, ty);
    }
    const town = townAt(g.towns, tx, ty);
    if (town) { loc.textContent = town.name; loc.className = 'loc hub'; }
    // the arenas: the only places where players fight each other
    const ar = arenaAt(g.arenas, tx, ty);
    if (ar) { loc.textContent = `⚔ ${ar.name}`; loc.className = 'loc pvp'; }
    const arKey = ar ? ar.key : null;
    if (this.arenaNow !== undefined && arKey !== this.arenaNow) {
      if (ar) this.toast((this.level || 1) >= 5 ? `⚔ ${ar.name}: players outside your party can attack you here.` : `⚔ ${ar.name}: from level 5 you can fight other players here.`, true);
      else this.toast('🕊 You leave the arena. No player fights out here.');
    }
    this.arenaNow = arKey;
    const dreaming = inRiftZone(tx, ty);
    if (dreaming) { loc.textContent = '👁 The Dreaming'; loc.className = 'loc pvp'; }
    document.body.classList.toggle('dreaming', dreaming); // (daily bounties and such stay outside the dream)
    const zone = dreaming ? 'The Dreaming' : ar ? ar.name : town ? town.name : owner === 'protected' ? 'Riverhub' : zoneAt(tx, ty);
    if (zone !== this.zone) {
      const first = this.zone == null;
      this.zone = zone;
      if (!first) this.zoneBanner(zone, dreaming ? 'Creatures match your party’s level (the Warden a little above)' : ar ? 'Arena · PvP from level 5' : town || owner === 'protected' ? 'Safe haven' : `Creatures level ${creepLevelAt(tx, ty)}–${creepLevelAt(tx, ty) + 1}`);
    }
  }

  // the board by an arena's south gate: that arena's own champions
  openArenaBoard(m) {
    const box = el('div', 'arenaboard');
    if (!m.list.length) box.append(el('p', 'tip', 'Nobody has won here yet. The first name on this board could be yours.'));
    m.list.forEach(([name, w, l], i) => {
      const r = el('div', `arow${name === this.game?.myName ? ' me' : ''}`);
      r.append(el('b', '', `${['🥇', '🥈', '🥉'][i] || `${i + 1}.`} ${name}`), el('span', '', `${w} win${w === 1 ? '' : 's'} · ${l} loss${l === 1 ? '' : 'es'}`));
      box.append(r);
    });
    const head = el('h2', '', `🏆 ${m.name}`); head.style.color = m.color;
    const close = el('button', 'ghost', 'Close'); close.onclick = () => this.closeModal();
    this.openModal('arenaboard', [head, el('p', 'sub', 'Champions of this arena'), box, el('p', 'tip', `You here: ${m.me.wins || 0} wins · ${m.me.losses || 0} losses`), close]);
  }

  setArenaTop(list, me) {
    const box = this.arenaBoard;
    if (!box || !box.isConnected) return;
    box.textContent = '';
    if (!list.length) box.append(el('p', 'tip', 'No arena victories yet. Be the first!'));
    list.forEach(([name, w, l], i) => {
      const r = el('div', `arow${name === this.game?.myName ? ' me' : ''}`);
      r.append(el('b', '', `${['🥇', '🥈', '🥉'][i] || `${i + 1}.`} ${name}`), el('span', '', `${w} win${w === 1 ? '' : 's'} · ${l} loss${l === 1 ? '' : 'es'}`));
      box.append(r);
    });
    box.append(el('p', 'tip', `You: ${me.wins || 0} wins · ${me.losses || 0} losses`));
  }

  openBosses() {
    const g = this.game;
    if (!g) return;
    const rows = el('div', 'bosslist');
    const me = g.me;
    for (const b of g.bossList) {
      const r = el('div', `brow${b.alive ? ' alive' : ''}`);
      const dist = Math.round(Math.hypot(b.x * TILE - me.x, b.y * TILE - me.y) / TILE);
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const dir = dirs[Math.round(((Math.atan2(b.x * TILE - me.x, -(b.y * TILE - me.y)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
      const kills = g.bossKills?.[b.key] || 0;
      const info = el('div', 'bi');
      info.append(el('b', '', b.name), el('small', '', `Lv ${b.level} · ${b.zone} · ${dist}m ${dir}${kills ? ` · defeated ×${kills}` : ''}`));
      r.append(el('span', 'bico', b.alive ? '☠️' : '💤'), info, el('span', 'bst', b.alive ? 'Awake' : b.respawnIn ? `${Math.ceil(b.respawnIn / 60)} min` : 'Sleeping'));
      const tr = el('button', g.trackBoss === b.key ? 'primary' : '', g.trackBoss === b.key ? 'Tracking' : 'Track');
      tr.onclick = () => { g.trackBoss = g.trackBoss === b.key ? null : b.key; this.openBosses(); };
      r.append(tr);
      rows.append(r);
    }
    // the arenas, nearest first
    const arenas = el('div', 'bosslist arenalist');
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (const a of [...(g.arenas || [])].sort((p, q) => Math.hypot(p.x * TILE - me.x, p.y * TILE - me.y) - Math.hypot(q.x * TILE - me.x, q.y * TILE - me.y))) {
      const r = el('div', 'brow arena');
      const dist = Math.round(Math.hypot(a.x * TILE - me.x, a.y * TILE - me.y) / TILE);
      const dir = dirs[Math.round(((Math.atan2(a.x * TILE - me.x, -(a.y * TILE - me.y)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
      const ico = el('span', 'bico', '⚔️'); ico.style.background = a.color;
      const info = el('div', 'bi'); info.append(el('b', '', a.name), el('small', '', `${dist} tiles ${dir} · creatures around level ${creepLevelAt(a.x, a.y)}`));
      const tr = el('button', g.trackArena === a.key ? 'primary' : '', g.trackArena === a.key ? 'Tracking' : 'Track');
      tr.onclick = () => { g.trackArena = g.trackArena === a.key ? null : a.key; this.openBosses(); };
      r.append(ico, info, tr);
      arenas.append(r);
    }
    this.openModal('bosses', [el('h2', '', 'World bosses'), el('p', 'tip', 'Bosses wake when someone comes near their lair. Everyone who fights shares the loot, and the first victory gives a unique legendary and a title.'), rows,
      el('h2', '', 'Arenas'), el('p', 'tip', 'The only places where dreamers fight each other (level 5+, never your own party). Everywhere else is player-safe.'), arenas,
      el('h2', '', '🏆 Arena champions'), el('p', 'tip', 'Each arena also has its own board by its south gate.'), this.arenaBoard = el('div', 'arenaboard', 'Loading…')]);
    this.game.net.send({ t: 'arenaTop' });
  }

  zoneBanner(name, sub) {
    const b = $('zone');
    b.textContent = '';
    b.append(el('div', 'zn', name), el('div', 'zs', sub));
    b.hidden = false;
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    clearTimeout(this.zoneT);
    this.zoneT = setTimeout(() => { b.hidden = true; }, 3200);
  }

  // big health bar while a world boss is close
  setBoss(c, info) {
    const bar = $('bossbar');
    if (!c) { bar.hidden = true; this.bossId = null; return; }
    if (this.bossId !== c.id) {
      this.bossId = c.id;
      bar.textContent = '';
      bar.append(el('div', 'bn', `${info.name}`), el('div', 'bl', `Level ${info.level} world boss`));
      const hp = el('div', 'bhp'); const i = el('i'); const tx = el('span'); hp.append(i, tx); bar.append(hp);
      bar.append(el('div', 'bshout'));
      bar.hidden = false;
    }
    bar.querySelector('.bhp i').style.width = `${c.hp}%`;
    bar.querySelector('.bhp span').textContent = `${c.hp.toFixed(1)}%`;
  }

  bossShout(name, text) {
    const s = document.querySelector('#bossbar .bshout');
    const t = this.toast(`${name}: “${text}”`, true);
    if (s) { s.textContent = `“${text}”`; s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
    void t;
  }

  drawMinimap(world, x, y) {
    const c = $('minimap');
    const g = c.getContext('2d');
    const R = 48; // tiles each side
    const img = g.createImageData(R * 2, R * 2);
    const tx0 = Math.floor(x / TILE) - R, ty0 = Math.floor(y / TILE) - R;
    const cols = {};
    for (let j = 0; j < R * 2; j++) for (let i = 0; i < R * 2; i++) {
      const t = world.tile(tx0 + i, ty0 + j);
      let col = [24, 30, 40];
      if (t) {
        const hex = ClientWorld.mapColor(t.g);
        col = cols[hex] ||= [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
        if (t.o) { const d = OBJ_BY_ID[t.o]; col = d.cat === 'nature' ? (d.solid ? [46, 100, 52] : col) : d.cat === 'buildings' ? [176, 92, 76] : d.cat === 'rocks' ? [140, 140, 150] : [240, 230, 210]; }
      }
      const p = (j * R * 2 + i) * 4;
      img.data[p] = col[0]; img.data[p + 1] = col[1]; img.data[p + 2] = col[2]; img.data[p + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // towns: a warm outline and a little house
    for (const t of this.game?.towns || []) {
      const ax = t.x - tx0, ay = t.y - ty0;
      if (ax < -t.half || ay < -t.half || ax > R * 2 + t.half || ay > R * 2 + t.half) continue;
      g.strokeStyle = '#ffd76a'; g.lineWidth = 2; g.strokeRect(ax - t.half, ay - t.half, t.half * 2 + 1, t.half * 2 + 1);
      g.fillStyle = '#fff'; g.font = '700 10px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('⌂', ax + 0.5, ay + 1);
    }
    // arenas: an outline in their colour with crossed swords
    for (const a of this.game?.arenas || []) {
      const ax = a.x - tx0, ay = a.y - ty0;
      if (ax < -ARENA_HALF || ay < -ARENA_HALF || ax > R * 2 + ARENA_HALF || ay > R * 2 + ARENA_HALF) continue;
      g.strokeStyle = a.color; g.lineWidth = 2; g.strokeRect(ax - ARENA_HALF, ay - ARENA_HALF, ARENA_HALF * 2 + 1, ARENA_HALF * 2 + 1);
      g.fillStyle = '#fff'; g.font = '700 10px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('⚔', ax + 0.5, ay + 1);
    }
    // other players
    if (this.game) {
      for (const s of this.game.snaps.length ? [this.game.snaps[this.game.snaps.length - 1]] : []) {
        for (const [, p] of s.players) {
          const px = Math.floor(p[1] / TILE) - tx0, py = Math.floor(p[2] / TILE) - ty0;
          g.fillStyle = '#ffffff'; g.fillRect(px - 1, py - 1, 3, 3);
        }
      }
    }
    // quest objectives and NPCs
    if (this.game) {
      const blink = Math.floor(performance.now() / 400) % 2;
      for (const m of this.game.markers()) {
        let px = m.x - tx0, py = m.y - ty0;
        px = Math.max(2, Math.min(R * 2 - 3, px)); py = Math.max(2, Math.min(R * 2 - 3, py));
        g.fillStyle = blink ? (m.main ? '#ffd23f' : '#9fe6ff') : '#3e2731';
        g.fillRect(px - 2, py - 2, 5, 5);
      }
      for (const b of this.game.bossList || []) {
        let px = Math.round(b.x) - tx0, py = Math.round(b.y) - ty0;
        const off = px < 0 || py < 0 || px >= R * 2 || py >= R * 2;
        if (off) continue;
        g.fillStyle = '#3e2731'; g.fillRect(px - 3, py - 3, 7, 7);
        g.fillStyle = b.alive ? '#ff4f5f' : '#9a8a8a'; g.fillRect(px - 2, py - 2, 5, 5);
        g.fillStyle = '#fff'; g.fillRect(px - 1, py - 1, 1, 1); g.fillRect(px + 1, py - 1, 1, 1);
      }
      for (const n of this.game.npcs) {
        if (n.kind !== 'wanderer') continue;
        const px = Math.floor(n.x / TILE) - tx0, py = Math.floor(n.y / TILE) - ty0;
        if (px < 0 || py < 0 || px >= R * 2 || py >= R * 2) continue;
        g.fillStyle = '#ff9a3c'; g.fillRect(px - 2, py - 2, 5, 5);
      }
    }
    g.fillStyle = '#ff5d8f';
    g.fillRect(R - 1, R - 1, 3, 3);
  }

  // how many different dreamers came by in the last 24 hours (real players only)
  setToday(n) { this.today = n; this.showOnline(); }
  // a busy world shows who's here now; a quiet one shows everyone who came by today
  showOnline() {
    const now = this.roster?.size || 1, today = this.today || 0;
    const b = $('online');
    b.textContent = now > 3 || today <= 1 ? `● ${now} online` : `● ${today} dreamers`;
    b.title = today > 1 ? `${now} online now · ${today} dreamers in the last 24 hours` : `${now} online now`;
  }

  // River News: real milestones from the last day, read at the notice boards in Riverhub and Lanternrest
  addNews(items, init) {
    this.news = init ? [...items] : [...items, ...(this.news || [])].slice(0, 12);
    const fresh = this.news.filter((n) => Date.now() - n.ts < 86400000);
    newsInfo.count = fresh.length; newsInfo.latest = fresh[0]?.ts || 0;
    if (this.modal === 'news') this.openNews();
  }
  openNews() {
    const list = (this.news || []).filter((n) => Date.now() - n.ts < 86400000);
    const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
    const box = el('div', 'newslist');
    if (!list.length) box.append(el('p', 'sub', 'A quiet day on the river. Go and make some news.'));
    for (const n of list) { const row = el('div', 'nrow'); row.append(el('span', 'ntext', n.text), el('span', 'nago', ago(n.ts))); box.append(row); }
    this.openModal('news', [el('h2', '', '📜 River News'), el('p', 'sub', 'Pinned to the board: what dreamers did in the last day.'), box]);
  }

  setRoster(roster, myId) {
    this.roster = roster;
    if (this.modal === 'party') this.openParty();
    this.showOnline();
    const me = roster.get(myId);
    if (me) {
      const holder = $('me-avatar');
      holder.textContent = '';
      holder.append(portrait(me.look, 40));
      $('me-name').textContent = me.name;
      $('me-badge').textContent = me.admin ? 'admin' : me.guest ? 'guest' : '';
      this.setGuest(me.guest);
    }
    if (this.modal === 'players') this.openPlayers();
  }

  // ---- chat -----------------------------------------------------------------
  chat(name, text, action, mine) {
    const row = el('div', `msg${mine ? ' mine' : ''}`);
    if (action) row.append(el('i', '', `${name} ${text}`));
    else { row.append(el('b', '', `${name}: `)); row.append(el('span', '', text)); }
    this.pushLog(row);
  }
  sys(text) { this.pushLog(el('div', 'msg sys', text)); }
  pushLog(row) {
    const log = $('chat-log');
    log.append(row);
    while (log.children.length > 40) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    setTimeout(() => row.classList.add('old'), 12000);
  }
  openChat(prefill = '') {
    this.chatOpen = true;
    $('chat').classList.add('open');
    const i = $('chat-input');
    i.value = prefill;
    i.focus();
  }
  closeChat() { this.chatOpen = false; $('chat').classList.remove('open'); $('chat-input').blur(); }

  toast(text, bad = false, color = null) {
    const t = el('div', `toast${bad ? ' bad' : ''}`, text);
    if (color) { t.style.borderColor = color; t.style.boxShadow = `0 4px 0 rgba(62,39,49,.55), 0 0 18px ${color}`; }
    $('toasts').append(t);
    while ($('toasts').children.length > (document.body.classList.contains('touch') ? 2 : 4)) $('toasts').firstChild.remove();
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3700);
  }

  // ---- palette ----------------------------------------------------------------
  buildPalette() {
    const tabs = $('pal-tabs');
    const grid = $('pal-grid');
    tabs.textContent = '';
    this.tab = this.tab || 'nature';
    for (const cat of CATEGORIES) {
      const b = el('button', `tab${cat.key === this.tab ? ' on' : ''}`, cat.name);
      b.addEventListener('click', () => { this.tab = cat.key; this.buildPalette(); });
      tabs.append(b);
    }
    grid.textContent = '';
    const items = this.tab === 'terrain'
      ? TERRAIN.map((t) => ({ layer: 'g', id: t.id, name: t.name, icon: terrainIcon(t.id) }))
      : OBJECTS.filter((o) => o.cat === this.tab).map((o) => ({ layer: 'o', id: o.id, name: o.name, icon: objectIcon(o) }));
    for (const it of items) {
      const b = el('button', 'item');
      const price = buildCost(it.layer, it.id);
      b.title = `${it.name} · ${price} 🪙`;
      b.dataset.layer = it.layer;
      b.dataset.id = it.id;
      const c = document.createElement('canvas');
      c.width = c.height = 48;
      c.className = 'pix';
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      const s = it.icon.width <= 32 ? 1.5 : 1;
      g.drawImage(it.icon, (48 - it.icon.width * s) / 2, (48 - it.icon.height * s) / 2, it.icon.width * s, it.icon.height * s);
      b.append(c, el('span', 'price', `${price}`));
      b.addEventListener('click', () => this.game.select(it.layer, it.id));
      grid.append(b);
    }
    for (const [id, tool] of [['tool-paint', 'paint'], ['tool-erase', 'erase']]) $(id).onclick = () => this.game.setTool(tool);
    $('tool-pick').onclick = () => this.toast('Alt-click (or Q) a tile to pick it up');
    $('tool-undo').onclick = () => this.game.undo();
    $('tool-claim').onclick = () => this.onChat && this.onChat('/claim');
    for (const s of [1, 2, 3]) $(`size-${s}`).onclick = () => this.game.setSize(s);
    $('pal-close').onclick = () => this.game.toggleBuild(false);
    if (this.game) this.updatePalette(this.game.build);
    this.updateLocks();
  }

  updatePalette(b, follow = false) {
    for (const it of document.querySelectorAll('#pal-grid .item')) {
      it.classList.toggle('on', b.tool === 'paint' && it.dataset.layer === b.sel.layer && Number(it.dataset.id) === b.sel.id);
    }
    $('tool-paint').classList.toggle('on', b.tool === 'paint');
    $('tool-erase').classList.toggle('on', b.tool === 'erase');
    for (const s of [1, 2, 3]) $(`size-${s}`).classList.toggle('on', b.size === s);
    $('sizes').hidden = b.sel.layer !== 'g';
    const name = b.tool === 'erase' ? 'Eraser — click objects to remove them' : (b.sel.layer === 'g' ? TERRAIN[b.sel.id].name : OBJ_BY_ID[b.sel.id].name);
    $('pal-sel').textContent = name;
    const wantTab = b.sel.layer === 'g' ? 'terrain' : OBJ_BY_ID[b.sel.id]?.cat;
    if (follow && wantTab && wantTab !== this.tab && b.tool === 'paint') { this.tab = wantTab; this.buildPalette(); }
  }

  showPalette(v) {
    $('palette').hidden = !v;
    if (v && (this.level || 1) < 11 && !(this.game && this.game.admin)) this.toast('You build on your own plot, and claiming one unlocks at level 11 (after you choose a class).', true);
    $('hint').hidden = v;
    document.body.classList.toggle('building', v);
    if (!v) this.overUi = false;
  }

  // ---- modals ---------------------------------------------------------------
  openModal(name, content) {
    this.modal = name;
    const root = $('modal-root');
    root.textContent = '';
    const card = el('div', 'card');
    card.append(...content);
    const x = el('button', 'modal-x', '✕'); x.title = 'Close'; x.setAttribute('aria-label', 'Close');
    x.onclick = () => this.closeModal();
    card.prepend(x); // first, so it can float top-right and stay there while the window scrolls
    root.append(card);
    root.hidden = false;
    root.onclick = (e) => { if (e.target === root) this.closeModal(); };
    const first = card.querySelector('input, button:not(.modal-x)');
    if (first) setTimeout(() => first.focus(), 30);
  }

  closeModal() {
    const was = this.modal;
    this.modal = null;
    // closing the trade window calls the trade off; closing anything else brings an open trade back
    if (was === 'trade' && this.tradeState && !this.tradeEnding) this.game?.net.send({ t: 'tradeCancel' });
    else if (was !== 'trade' && this.tradeState) { setTimeout(() => { if (!this.modal && this.tradeState) this.openTrade(this.tradeState); }, 0); }
    $('modal-root').hidden = true;
    this.overUi = false;
    if (this.promptResolve) { this.promptResolve(null); this.promptResolve = null; }
  }

  prompt(title, max, placeholder) {
    return new Promise((resolve) => {
      this.promptResolve = resolve;
      const input = el('input');
      input.maxLength = max;
      input.placeholder = placeholder;
      const ok = el('button', 'primary', 'Place');
      const done = () => { const v = input.value.trim(); this.promptResolve = null; this.closeModal(); resolve(v || null); };
      ok.onclick = done;
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(); if (e.key === 'Escape') this.closeModal(); });
      this.openModal('prompt', [el('h2', '', title), input, el('div', 'row', null), ok]);
    });
  }

  // a glowing badge on a dock button while there are points to spend there
  unspent(id, n, title, what) {
    const b = document.getElementById(id);
    if (!b) return;
    b.classList.toggle('unspent', n > 0);
    b.dataset.n = n > 9 ? '9+' : String(n);
    b.title = n > 0 ? `${title}: ${n} ${what}${n > 1 ? 's' : ''} to spend!` : title;
    const d = document.getElementById('dock-btn'), any = document.querySelector('.side-btns .unspent');
    if (d) { d.classList.toggle('unspent', !!any); d.dataset.n = '!'; }
  }

  // ---- Dream Rifts ------------------------------------------------------------------------------
  confirmRift(party, onYes, fee = 0) {
    const go = el('button', 'primary rift-go', `👁 Enter the dream · 🪙 ${fee}`);
    go.onclick = () => { this.closeModal(); onYes(); };
    const no = el('button', '', 'Step back');
    no.onclick = () => this.closeModal();
    this.openModal('rift', [el('h2', 'rift-title', 'The Riftstone'),
      el('p', 'tip', 'The eye opens as you reach for it. Beyond it the river’s bad dreams pool: a run of random floors (fights, chases, a shrinking circle of light, a siege) and something old waiting at the bottom.'),
      el('p', 'tip', `The stone takes ${fee} coins from each dreamer.`), el('p', 'tip', party ? 'Your party members standing with you come along.' : 'You’ll go alone. (Party members standing with you would come along.)'),
      el('p', 'tip', 'Fall, and you stay down until the floor is cleared. If everyone falls, you wake up back here.'),
      (() => { const r = el('div', 'row'); r.append(go, no); return r; })()]);
    document.querySelector('#modal-root .card')?.classList.add('riftcard');
  }

  riftBanner(label, text) {
    const b = $('riftbanner');
    b.textContent = '';
    b.append(el('div', 'rb-l', label), el('div', 'rb-t', text));
    b.hidden = false; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    clearTimeout(this.riftBannerT); this.riftBannerT = setTimeout(() => { b.hidden = true; }, 3600);
  }

  riftHud(st) {
    const h = $('rifthud');
    if (!st || st.floor < 0) { h.hidden = true; return; }
    h.hidden = false;
    const names = { fight: '⚔️ Fight', chase: '💰 Chase the thief', circle: '🕯️ Hold the circle', siege: '🏮 Siege', boss: '👁 The Warden' };
    const bits = [`<b>Dream ${st.floor + 1}/${st.of}</b>`, names[st.type] || ''];
    if (st.phase === 'between') bits.push('<i>the dream shifts…</i>');
    else {
      if (st.type === 'fight') bits.push(`wave ${st.wave}/${st.waves} · ${st.foes} left`);
      if (st.type === 'chase' || st.type === 'circle' || st.type === 'siege') bits.push(`⏳ ${st.left}s`);
      if (st.type === 'boss' || st.type === 'siege' || st.type === 'circle') bits.push(`${st.foes} foes`);
    }
    h.innerHTML = bits.join(' · ') + (st.lantern != null && st.phase === 'floor' ? `<div class="rh-bar"><i style="width:${st.lantern}%"></i><span>🏮 lantern</span></div>` : '');
  }

  riftSummary(m) {
    const mins = Math.floor(m.time / 60), secs = String(m.time % 60).padStart(2, '0');
    const ok = el('button', 'primary', 'Wake up');
    ok.onclick = () => this.closeModal();
    this.openModal('riftEnd', [el('h2', 'rift-title', m.win ? '☀️ You beat the dream' : '🌑 The dream let you go'),
      el('p', 'tip', m.line || ''),
      el('p', 'rift-score', `Floors cleared: <b>${m.floors} / ${m.of}</b> · time ${mins}:${secs}`),
      el('p', 'tip', m.win ? 'The Warden left something real in your bag. Your best run is on the Rift Records board by every Riftstone.' : 'Every floor you cleared paid out. Come back stronger, or bring friends.'),
      ok]);
    document.querySelector('#modal-root .card')?.classList.add('riftcard');
    document.querySelector('#modal-root .rift-score').innerHTML = `Floors cleared: <b>${m.floors} / ${m.of}</b> · time ${mins}:${secs}`;
  }

  openRiftBoard(list) {
    const rows = el('div', 'bosslist');
    if (!list?.length) rows.append(el('p', 'tip', 'No one has come back from a dream yet. Be the first.'));
    (list || []).forEach((r, i) => {
      const row = el('div', 'brow');
      const t = r.time != null ? `${Math.floor(r.time / 60)}:${String(r.time % 60).padStart(2, '0')}` : '—';
      const bi = el('div', 'bi'); bi.append(el('b', '', r.name), el('small', '', `deepest: floor ${r.floor} · fastest clear: ${t} · ${r.runs} dream${r.runs === 1 ? '' : 's'}`));
      row.append(el('span', 'bico', i === 0 ? '👑' : `${i + 1}`), bi);
      rows.append(row);
    });
    this.openModal('riftBoard', [el('h2', 'rift-title', '🏆 Rift Records'), el('p', 'tip', 'The deepest dreamers, and the fastest to beat the Warden.'), rows]);
    document.querySelector('#modal-root .card')?.classList.add('riftcard');
  }

  openWaystones(list, onPick) {
    const sorted = [...list].sort((a, b) => (b.home ? 2 : b.known ? 1 : 0) - (a.home ? 2 : a.known ? 1 : 0));
    const items = sorted.map((w) => {
      const b = el('button', `way${w.known === false ? ' locked' : ''}`);
      b.append(el('b', '', `${w.home ? '🏡 ' : w.known === false ? '🔒 ' : ''}${w.name}`), el('small', '', w.known === false ? `${w.x}, ${w.y} · walk there once to attune` : `${w.x}, ${w.y} · ${w.owner}`));
      b.disabled = w.known === false;
      b.onclick = () => { this.closeModal(); onPick(w); };
      return b;
    });
    this.openModal('ways', [el('h2', '', 'Waystones'), el('p', 'sub', 'Step through to any waystone you have visited, or home to your own plot. Walk up to a new waystone to attune to it.'), el('div', 'list', null), ...items]);
  }

  openPlayers() {
    const g = this.game;
    const rows = [...g.roster.values()].map((p) => {
      const r = el('div', 'player');
      r.append(portrait(p.look, 28), el('b', '', p.name), el('span', 'badge', `Lv ${p.level || 1}`));
      if (p.admin) r.append(el('em', 'badge gold', 'admin'));
      else if (p.guest) r.append(el('em', 'badge', 'guest'));
      if (p.id !== g.myId && (!p.party || p.party !== g.roster.get(g.myId)?.party)) {
        const inv = el('button', '', 'Invite');
        inv.onclick = () => { this.onInvite && this.onInvite(p.id); inv.disabled = true; inv.textContent = 'Invited'; };
        r.append(inv);
      }
      return r;
    });
    this.openModal('players', [el('h2', '', `Online (${g.roster.size})`), ...rows]);
  }

  // the Journal: what you know of the story, the dreams you've had, and what nobody can answer yet
  openJournal() {
    const g = this.game;
    const qv = g.quests || {};
    const done = qv.doneIds || [];
    const lore = qv.lore || [];
    const out = [el('h2', '', '📔 Journal')];
    const story = el('div', 'jsec');
    story.append(el('h3', '', 'The story so far'));
    const p0 = el('p', 'jline', 'You woke in the Dreaming Room above the river. An enormous cat called Moth told you about Riverhub and Vael, the Undertide, Lord of Riverworlds, who sleeps beneath the water. A hundred years ago Vael’s bell was drowned, and the dark has crept closer ever since. Then the river set you down at the feet of Vael’s faceless statue.');
    story.append(p0);
    let lastCh = 0;
    for (const m of MAIN) {
      if (!done.includes(m.id)) continue;
      if (m.chapter !== lastCh) { lastCh = m.chapter; story.append(el('small', 'jch', `Chapter ${m.chapter}`)); }
      story.append(el('p', 'jline', `✓ ${m.title}: ${m.done}`));
    }
    const cur = qv.main ? `Now: ${qv.main.title} (${qv.main.text})` : qv.next ? `Next: ${qv.next.title}, from ${qv.next.giver}${qv.next.level > (this.level || 1) ? ` at level ${qv.next.level}` : ''}.` : '';
    if (cur) story.append(el('p', 'jnow', cur));
    out.push(story);
    const dreams = el('div', 'jsec');
    const keys = Object.keys(FRAGMENTS);
    const have = keys.filter((k) => lore.includes(`f:${k}`));
    dreams.append(el('h3', '', `Dream fragments · ${have.length} / ${keys.length}`));
    dreams.append(el('p', 'sub', 'Fell a world boss for the first time and you dream a piece of Vael’s dream.'));
    for (const k of keys) {
      const got = lore.includes(`f:${k}`);
      const row = el('p', got ? 'jdream' : 'jdream locked', got ? FRAGMENTS[k] : `??? · defeat ${BOSS_DEFS[k]?.name || k} to dream this`);
      dreams.append(row);
    }
    out.push(dreams);
    const myst = el('div', 'jsec');
    myst.append(el('h3', '', 'Mysteries'));
    const state = { done, lore };
    for (const m of MYSTERIES) {
      if (!m.when(state)) continue;
      const ans = m.answer?.(state);
      const row = el('div', ans ? 'jmyst solved' : 'jmyst');
      row.append(el('b', '', `${ans ? '✓' : '?'} ${m.q}`));
      if (ans) row.append(el('small', '', ans));
      myst.append(row);
    }
    out.push(myst);
    const close = el('button', 'ghost', 'Close');
    close.onclick = () => this.closeModal();
    out.push(close);
    this.openModal('journal', out);
  }

  // a dream fragment, after felling a world boss for the first time
  openFragment(text) {
    const out = [el('p', 'sub', '🌙 A dream fragment'), el('p', 'jfrag', text), el('p', 'sub', 'Written down in your Journal (J).')];
    const ok = el('button', 'primary', 'Wake up');
    ok.onclick = () => this.closeModal();
    out.push(ok);
    this.openModal('fragment', out);
    $('modal-root').querySelector('.card').classList.add('eerie');
  }

  // Liora the Stylist: try on a new look, pay to keep it
  openStylist(npc) {
    const g = this.game;
    const cost = 40 + 10 * (this.level || 1);
    let look = g.look;
    const grid = el('div', '');
    mountCreator(grid, g.look, (l) => { look = l; }, { classic: g.classic, outfit: false });
    const coins = g.rpg?.inv?.coins ?? 0;
    const pay = el('button', 'primary', `Keep this look · ${cost} 🪙`);
    pay.disabled = coins < cost;
    pay.onclick = () => { g.net.send({ t: 'restyle', look }); this.closeModal(); };
    const close = el('button', 'ghost', 'Not today');
    close.onclick = () => this.closeModal();
    const who = el('div', 'who'); who.append(portrait(npc.look, 64)); const nm = el('div', ''); nm.append(el('small', '', 'Stylist'), el('b', '', npc.name)); who.append(nm);
    this.openModal('stylist', [who, el('p', 'line', coins < cost ? `“A whole new you for ${cost} coins, love. Come back when your purse is heavier.”` : '“Sit down, sit down. Hair, skin, the whole face if you like. The river won’t mind.”'), grid, pay, close]);
    $('modal-root').querySelector('.card').classList.add('dialog');
  }

  openMenu() {
    const g = this.game;
    const grid = el('p', 'tip', '✂️ Want a new look? Visit Liora the Stylist on the main street in Riverhub, west of the plaza.');
    const vol = el('input');
    vol.type = 'range'; vol.min = 0; vol.max = 1; vol.step = 0.05; vol.value = this.volume ?? 0.6;
    vol.oninput = () => this.onVolume && this.onVolume(Number(vol.value));
    const volRow = el('label', 'vol', 'Sounds ');
    volRow.append(vol);
    const mus = el('input');
    mus.type = 'range'; mus.min = 0; mus.max = 1; mus.step = 0.05; mus.value = this.music ?? 0.35;
    mus.oninput = () => this.onMusic && this.onMusic(Number(mus.value));
    const musRow = el('label', 'vol', 'Lo-fi music ');
    musRow.append(mus);
    const help = el('div', 'help');
    help.innerHTML = (g.input?.touch
      ? '<b>Left side</b> move (joystick) · <b>⚔️</b> attack the nearest enemy (hold to keep fighting) · <b>💨</b> dash through attacks (level 5) · <b>tap</b> an enemy to walk up and fight with your standard attack (pick it in the skill tree 📖) · <b>tap</b> the ground to walk · <b>double-tap</b> to attack · <b>hold</b> to keep attacking · <b>Talk</b> button near NPCs and wells · hotbar buttons cast skills and drink potions · 📔 journal · ☠️ bosses &amp; arenas<br>'
      : '<b>WASD</b> walk · <b>Shift</b> run · <b>Space</b> dash (level 5: dodge through attacks) · <b>Click/F</b> standard attack (pick it in the skill tree) · <b>1–8</b> hotbar · <b>G</b> emotes · <b>E</b> talk/use · <b>C</b> character · <b>T</b> skill tree · <b>J</b> journal · <b>K</b> bosses &amp; arenas · <b>P</b> party · <b>R</b> health potion · <b>Q</b> mana potion · <b>B</b> build · <b>Enter</b> chat · <b>M</b> music · <b>wheel</b> zoom<br>')
      + 'Commands: <code>/claim</code> <code>/unclaim</code> <code>/invite name</code> <code>/p message</code> <code>/who</code> <code>/top</code> <code>/spawn</code><br>📦 Build a chest (<b>B</b>) to store items and coins: only you can open it, and stored coins are safe when you fall.';
    const jb = el('button', 'primary', '📔 Journal: the story so far');
    jb.onclick = () => this.openJournal();
    const social = el('nav', 'social');
    const title = document.querySelector('#title-screen .social');
    if (title) social.innerHTML = title.innerHTML; // the same Discord / GitHub links as the title screen
    const out = [el('h2', '', 'Riverworlds'), social, jb, grid, volRow, musRow, help];
    out.push(el('p', 'sub', 'Invite a friend: they join your party when they open this link.'), this.linkBox());
    if (g.guest) {
      const up = el('button', 'primary', 'Create an account (keep your stuff)');
      up.onclick = () => this.openUpgrade();
      out.push(up);
    }
    const logout = el('button', 'ghost', 'Log out');
    logout.onclick = () => { this.closeModal(); this.onLogout && this.onLogout(); };
    out.push(logout);
    this.openModal('menu', out);
  }

  openUpgrade() {
    const pass = el('input');
    pass.type = 'password'; pass.placeholder = 'Choose a password (6+ characters)'; pass.autocomplete = 'new-password';
    const ok = el('button', 'primary', 'Create account');
    const go = () => { if (this.onUpgrade) this.onUpgrade(pass.value); this.closeModal(); };
    ok.onclick = go;
    pass.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); });
    this.openModal('upgrade', [el('h2', '', `Keep "${this.game.myName}"`), el('p', 'sub', 'Accounts keep their name, can claim land and place waystones. Everything you built as a guest stays.'), pass, ok]);
  }
}
