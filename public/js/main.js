import { TILE, DEFAULT_LOOK, sanitizeLook, STARTER_OUTFIT } from '/shared/catalog.js';
import { loadSheets } from './sprites.js';
import { setTerrainSheet } from './chunks.js';
import { mountCreator } from './creator.js';
import { sheets } from './sprites.js';
import { Renderer } from './render.js';
import { ClientWorld } from './chunks.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Net } from './net.js';
import { Game } from './game.js';
import { Music } from './music.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

async function boot() {
  const status = await fetch('/api/status').then((r) => r.json()).catch(() => ({ classic: false, online: 0 }));
  await loadSheets(status.classic);
  setTerrainSheet(sheets.terrain);
  if (document.fonts) await Promise.race([document.fonts.load('20px Pixelify'), new Promise((r) => setTimeout(r, 1200))]);

  // remember who invited us (?ref=name) until we sign up
  const qs = new URLSearchParams(location.search);
  const ref = qs.get('ref');
  if (ref) store.set('rw.ref', ref.slice(0, 16));
  // party invite link: greet on the title screen, join after login
  const partyTok = qs.get('party');
  if (partyTok) {
    store.set('rw.party', partyTok.slice(0, 40));
    fetch(`/api/invite?t=${encodeURIComponent(partyTok)}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d) return;
      const b = document.createElement('div');
      b.className = 'invite-banner';
      b.textContent = `👥 ${d.name} invited you to their party!${d.online ? ' Jump in below to join them.' : ' (They\u2019re offline right now.)'}`;
      document.querySelector('#title-screen .tagline')?.after(b);
    }).catch(() => {});
  }
  const canvas = $('game');
  const renderer = new Renderer(canvas);
  const ui = new UI();
  const audio = new Audio();
  const input = new Input(canvas);
  const music = new Music(audio);
  const unlock = audio.unlock.bind(audio);
  audio.unlock = () => { unlock(); if (music.level > 0) music.start(); };
  if (input.touch) document.body.classList.add('touch');
  let game = null;
  let net = null;
  let look;
  try { look = JSON.parse(store.get('rw.look')); } catch {}
  if (!look) {
    // a little random variety for first-time visitors
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const bt = pick(['male', 'female']);
    look = { ...DEFAULT_LOOK, bt, head: bt === 'female' ? 'human_f' : 'human', skin: pick(['light', 'amber', 'olive', 'taupe', 'bronze', 'brown']),
      hair: pick(['messy', 'parted', 'bob', 'long', 'curly', 'afro', 'pixie', 'bangs']), hairColor: pick(['chestnut', 'dark_brown', 'black', 'blonde', 'ginger', 'light_brown']),
      torso: pick(['tshirt', 'longsleeve', 'cardigan']), torsoColor: pick(['blue', 'red', 'green', 'teal', 'yellow', 'white']), legs: pick(['pants', 'cuffed', 'pantaloons']), legsColor: pick(['brown', 'navy', 'charcoal', 'tan']) };
  }
  look = sanitizeLook(look, { classic: status.classic });

  // ---------- title backdrop: a slow flight over the live world ----------
  const preview = { world: new ClientWorld(), on: false, t: 0 };
  fetch('/api/preview').then((r) => r.json()).then((list) => { for (const c of list) preview.world.setChunk(c); }).catch(() => {});
  function startPreview() {
    if (preview.on) return;
    preview.on = true;
    document.body.classList.add('title');
    let last = performance.now();
    const loop = (now) => {
      if (!preview.on) return;
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      preview.t += dt;
      preview.world.processQueue(10);
      const x = Math.sin(preview.t * 0.05) * 22 * TILE;
      const y = (4 + Math.sin(preview.t * 0.08) * 5) * TILE;
      renderer.follow(x, y, dt, preview.t < 0.1);
      renderer.draw({ world: preview.world, players: [], creeps: [], night: 0, dusk: 0.25 }, dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  function stopPreview() { preview.on = false; document.body.classList.remove('title'); }

  // ---------- login card ----------
  const today = status.today > status.online ? ` · ${status.today} dreamers today` : '';
  $('online-now').textContent = status.online > 3 ? `${status.online} wandering the world right now${today}` : status.today > 1 ? `${status.today} dreamers wandered the river today` : status.online ? `${status.online} wandering the world right now` : 'The river is quiet: be the first one here';
  look = { ...look, ...STARTER_OUTFIT };
  mountCreator($('creator'), look, (l) => { look = { ...l, ...STARTER_OUTFIT }; store.set('rw.look', JSON.stringify(look)); }, { classic: status.classic, outfit: false });

  let mode = 'guest';
  function setMode(m) {
    mode = m;
    for (const t of document.querySelectorAll('#auth-tabs button')) t.classList.toggle('on', t.dataset.mode === m);
    $('pass-row').hidden = m === 'guest';
    $('avatar-row').hidden = m === 'login'; // existing characters keep their look (Liora the Stylist can change it)
    $('auth-go').textContent = { guest: 'Start exploring', login: 'Log in', register: 'Create account' }[m];
    $('pass').autocomplete = m === 'register' ? 'new-password' : 'current-password';
    $('auth-note').textContent = {
      guest: 'Guests can explore, fight and chat. Make an account any time to keep your character.',
      login: 'Welcome back!',
      register: 'Accounts keep their name, can claim land and place waystones.',
    }[m];
    $('auth-error').textContent = '';
  }
  for (const t of document.querySelectorAll('#auth-tabs button')) t.onclick = () => setMode(t.dataset.mode);
  setMode('guest');
  $('name').value = store.get('rw.name') || '';

  const saved = store.get('rw.token');
  if (saved) {
    $('continue').hidden = false;
    $('continue-name').textContent = store.get('rw.name') || 'your hamlet';
    $('continue').onclick = () => { audio.unlock(); connect(saved); };
  }

  $('auth').addEventListener('submit', async (e) => {
    e.preventDefault();
    audio.unlock();
    const name = $('name').value.trim();
    const pass = $('pass').value;
    $('auth-error').textContent = '';
    // a returning guest pressing Start with their own name carries on with their character (this
    // used to make a brand-new "name2" at level 1 and lose everything)
    const mine = store.get('rw.token');
    if (mode === 'guest' && mine && name.toLowerCase() === (store.get('rw.name') || '').toLowerCase()) { connect(mine); return; }
    $('auth-go').disabled = true;
    try {
      const res = await fetch(`/api/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, pass, ref: store.get('rw.ref') || undefined }) });
      const r = await res.json();
      if (r.error) { $('auth-error').textContent = r.error; return; }
      store.set('rw.token', r.token);
      store.set('rw.name', r.name);
      connect(r.token);
    } catch {
      $('auth-error').textContent = 'Could not reach the server.';
    } finally {
      $('auth-go').disabled = false;
    }
  });

  function showTitle(error = '') {
    $('title-screen').hidden = false;
    ui.show(false);
    ui.reset();
    $('auth-error').textContent = error;
    const tok = store.get('rw.token');
    $('continue').hidden = !tok;
    if (tok) $('continue-name').textContent = store.get('rw.name') || '';
    startPreview();
  }

  function leave(reason = '') {
    if (net) { net.close(); net = null; }
    if (game) { game.stop(); game = null; }
    showTitle(reason);
  }

  function connect(token) {
    let started = false;
    net = new Net({
      snapshot: (s) => { if (game && started) game.onSnapshot(s); },
      message: (m) => {
        if (m.t === 'error') {
          if (m.auth) store.del('rw.token');
          leave(m.reason);
          return;
        }
        if (m.t === 'welcome') {
          // reconnected to a newer server build: reload so client and server code match
          if (window.__rwBoot && m.v && m.v !== window.__rwBoot) { location.reload(); return; }
          window.__rwBoot = m.v;
          started = true;
          stopPreview();
          $('title-screen').hidden = true;
          ui.reset();
          ui.show(true);
          game = new Game({ renderer, net, input, ui, audio, music });
          ui.bind(game);
          ui.volume = audio.volume;
          game.start(m);
          input.tapTarget = (x, y) => game && game.hasTapTarget(x, y);
          renderer.onOrb = () => { if (Math.random() < 0.5) audio.play('orb'); };
          if (new URLSearchParams(location.search).has('debug')) window.__game = game;
          store.del('rw.ref');
          const pj = store.get('rw.party');
          if (pj) { store.del('rw.party'); setTimeout(() => net.send({ t: 'joinLink', token: pj }), 600); history.replaceState(null, '', location.pathname); }
          ui.toast(`Welcome${m.guest ? '' : ' back'}, ${m.name}!`);
          audio.play('join');
          return;
        }
        if (game) game.onMessage(m);
      },
      close: (reason) => { if (net) leave(started ? `Disconnected${reason ? `: ${reason}` : ''}.` : 'Could not connect.'); },
    });
    net.connect(token, look);
  }

  // ---------- game input ----------
  input.typing = () => ui.blocking();
  input.on('press', (code, e) => {
    if (!game) return;
    if (ui.binding && /^Digit[1-8]$/.test(code)) { ui.bindTo(Number(code.slice(5)) - 1); return; }
    if (ui.modal) { if (code === 'Escape') ui.closeModal(); return; }
    if (code === 'Enter') { e.preventDefault(); ui.openChat(); input.keys.clear(); return; }
    if (code === 'Slash') { e.preventDefault(); ui.openChat('/'); input.keys.clear(); return; }
    if (code === 'Escape') { if (game.build.on) game.toggleBuild(false); else ui.openMenu(); return; }
    if (code === 'Space' && !game.build.on) { game.dash(); return; }
    if (code === 'KeyB') game.toggleBuild();
    else if (code === 'KeyE') game.interactKey();
    else if (code === 'KeyF') game.primaryAttack();
    else if (code === 'KeyC' || code === 'KeyI') game.rpg.openChar();
    else if (code === 'KeyR') game.rpg.usePotion();
    else if (code === 'KeyQ' && !game.build.on) game.rpg.useManaPotion();
    else if (code === 'KeyK') game.ui.openBosses();
    else if (code === 'KeyJ') game.ui.openJournal();
    else if (code === 'KeyP') game.ui.openParty();
    else if (/^Digit[1-8]$/.test(code) && !e.altKey && game.useBar(Number(code.slice(5)) - 1)) { /* hotbar */ }
    else if (code === 'KeyT' || code === 'KeyV') game.ui.openTree();
    else if (code === 'KeyG') toggleEmotes();
    else if (code === 'KeyQ' && game.build.on) game.pick();
    else if (code === 'KeyX' && game.build.on) game.setTool(game.build.tool === 'erase' ? 'paint' : 'erase');
    else if (code === 'KeyZ' && (e.ctrlKey || e.metaKey)) game.undo();
    else if (code === 'BracketLeft') game.setSize(game.build.size - 1);
    else if (code === 'BracketRight') game.setSize(game.build.size + 1);
    else if (/^Digit[1-8]$/.test(code)) game.emote(Number(code.slice(5)) - 1);
    else if (code === 'KeyM') { const v = music.level > 0 ? 0 : 0.35; ui.onMusic(v); ui.toast(v ? '♪ Music on' : 'Music off'); }
    else if (code === 'Equal') renderer.zoom(1);
    else if (code === 'Minus') renderer.zoom(-1);
  });
  input.on('down', (e) => {
    audio.unlock();
    if (!game || ui.blocking()) return;
    if (!game.build.on && e.touch) { game.touchTap(); return; }
    if (!game.build.on && e.button === 0 && !ui.pointerOverUi() && !e.touch) { game.attackAtCursor(); return; }
    if (game.build.on && e.altKey) { game.pick(); input.mouse.left = false; return; }
    game.buildPointer(true);
  });
  input.on('up', () => { if (game) game.buildPointer(false); });
  input.on('wheel', (d) => renderer.zoom(-d));

  ui.onChat = (text) => net && net.send({ t: 'chat', m: text });
  ui.onLook = (l) => { look = l; store.set('rw.look', JSON.stringify(l)); if (net) net.send({ t: 'look', look: l }); };
  ui.onVolume = (v) => { audio.setVolume(v); ui.volume = v; };
  ui.onMusic = (v) => { music.setLevel(v); if (v > 0) music.start(); ui.music = v; };
  ui.music = music.level;
  ui.onUpgrade = (pass) => net && net.send({ t: 'upgrade', pass });
  ui.onInvite = (id) => net && net.send({ t: 'invite', id });
  ui.onSkill = (i, aim) => game && game.useSkill(i, aim);
  ui.onBar = (i) => game && game.useBar(i);
  ui.onSetBar = (bar) => net && net.send({ t: 'setBar', bar });
  ui.onLearnNode = (id) => net && net.send({ t: 'learnNode', id });
  ui.onResetTree = () => net && net.send({ t: 'resetTree' });
  ui.onBlip = (ch, voice) => audio.babble(ch, voice);
  ui.onQuestClick = () => { const q = game && game.quests; if (q) ui.toast(q.main ? `${q.main.title}: ${q.main.text}` : q.next ? `Next: ${q.next.title} (${q.next.giver})` : 'All chapters done!'); };
  ui.onAccept = (id) => net && net.send({ t: 'accept', id });
  ui.onLeaveParty = () => net && net.send({ t: 'leaveParty' });
  ui.onPartyRules = (r) => net && net.send({ t: 'partyRules', ...r });
  ui.onKick = (id) => net && net.send({ t: 'kick', id });
  ui.onInscribe = (weapon, rune) => net && net.send({ t: 'inscribe', weapon, rune });
  ui.onLogout = () => {
    const tok = store.get('rw.token');
    store.del('rw.token');
    fetch('/api/logout', { method: 'POST', body: JSON.stringify({ token: tok }) }).catch(() => {});
    leave('');
  };
  $('build-btn').onclick = () => game && game.toggleBuild();
  $('char-btn').onclick = () => game && game.rpg.openChar();
  $('boss-btn').onclick = () => game && game.ui.openBosses();
  $('journal-btn').onclick = () => game && game.ui.openJournal();
  $('tree-btn').onclick = () => game && game.ui.openTree();
  $('act-btn').onclick = () => game && game.interactKey();
  // a soft click on every menu button (the fight buttons have their own sounds)
  document.addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b && game && !b.closest('#atk-btn, #dash-btn, #skillbar')) audio.play('click'); }, true);
  // phones: the attack button (hold to keep fighting) and the folded-away menu buttons
  if (input.touch) {
    const atk = $('atk-btn'), dock = $('dock-btn');
    atk.hidden = false; dock.hidden = false;
    const dsh = $('dash-btn');
    dsh.addEventListener('pointerdown', (e) => { e.preventDefault(); if (game) game.dash(); });
    dsh.addEventListener('contextmenu', (e) => e.preventDefault());
    const up = () => { if (game) { game.atkHeld = false; game.autoTarget = null; } atk.classList.remove('on'); };
    atk.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!game) return; game.atkHeld = true; atk.classList.add('on'); game.touchAttack(true); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) atk.addEventListener(ev, up);
    atk.addEventListener('contextmenu', (e) => e.preventDefault());
    dock.onclick = () => document.body.classList.toggle('dock-open');
    // picking anything from the folded menu closes it again
    document.querySelector('.side-btns').addEventListener('click', (e) => { if (e.target.closest('button') && e.target.closest('button').id !== 'emote-btn') document.body.classList.remove('dock-open'); });
  }
  $('party-btn').onclick = () => game && game.ui.openParty();
  $('chat-btn').onclick = () => game && ui.openChat();
  // emote picker: 😊 button or G (Alt+1–8 still works, but browsers often use it to switch tabs)
  const EMOTES = [['❤', 'Love'], ['!', 'Hey!'], ['?', 'Huh?'], ['♪', 'Sing'], ['☺', 'Smile'], ['z', 'Sleepy'], ['👋', 'Wave'], ['★', 'Cheer']];
  const pop = $('emote-pop');
  EMOTES.forEach(([icon, label], i) => {
    const b = document.createElement('button');
    b.innerHTML = `<span>${icon}</span><small>${label}</small>`;
    b.title = `${label} (Alt+${i + 1})`;
    b.onclick = (e) => { e.stopPropagation(); if (game) game.emote(i); pop.hidden = true; };
    pop.append(b);
  });
  function toggleEmotes() { if (game) pop.hidden = !pop.hidden; }
  $('emote-btn').onclick = (e) => { e.stopPropagation(); toggleEmotes(); };
  document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !e.target.closest('#emote-pop, #emote-btn')) pop.hidden = true; });

  showTitle();
}

boot().catch((e) => { console.error(e); document.body.textContent = `Failed to start: ${e.message}`; });
