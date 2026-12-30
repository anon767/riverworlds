import { AVATARS, CLASSIC_AVATARS, CLASSIC_BASE, TILE } from '/shared/catalog.js';
import { loadSheets, setAvatarTable } from './sprites.js';
import { Renderer } from './render.js';
import { ClientWorld } from './chunks.js';
import { UI, avatarCanvas } from './ui.js';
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
  await loadSheets(status.classic ? CLASSIC_AVATARS.map((a) => a.file) : []);
  setAvatarTable(AVATARS);
  if (document.fonts) await Promise.race([document.fonts.load('20px Pixelify'), new Promise((r) => setTimeout(r, 1200))]);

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
  let avatar = Number(store.get('rw.avatar') ?? Math.floor(Math.random() * 6)) || 0;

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
      renderer.draw({ world: preview.world, players: [], night: 0, dusk: 0.25 }, dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  function stopPreview() { preview.on = false; document.body.classList.remove('title'); }

  // ---------- login card ----------
  $('online-now').textContent = status.online ? `${status.online} wandering the world right now` : 'The river is quiet — be the first one here';
  const avGrid = $('avatar-pick');
  const avatars = [...AVATARS.map((a, i) => ({ id: i, name: a.name })), ...(status.classic ? CLASSIC_AVATARS.map((a, i) => ({ id: CLASSIC_BASE + i, name: a.name })) : [])];
  function drawAvatars() {
    avGrid.textContent = '';
    for (const a of avatars) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `av${a.id === avatar ? ' on' : ''}`;
      b.title = a.name;
      b.append(avatarCanvas(a.id, 36));
      b.onclick = () => { avatar = a.id; store.set('rw.avatar', String(a.id)); drawAvatars(); audio.unlock(); audio.play('click'); };
      avGrid.append(b);
    }
  }
  drawAvatars();

  let mode = 'guest';
  function setMode(m) {
    mode = m;
    for (const t of document.querySelectorAll('#auth-tabs button')) t.classList.toggle('on', t.dataset.mode === m);
    $('pass-row').hidden = m === 'guest';
    $('avatar-row').hidden = m === 'login';
    $('auth-go').textContent = { guest: 'Start exploring', login: 'Log in', register: 'Create account' }[m];
    $('pass').autocomplete = m === 'register' ? 'new-password' : 'current-password';
    $('auth-note').textContent = {
      guest: 'Guests can explore, chat and build in the wilderness.',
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
    $('auth-go').disabled = true;
    try {
      const res = await fetch(`/api/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, pass, avatar }) });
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
          started = true;
          stopPreview();
          $('title-screen').hidden = true;
          ui.reset();
          ui.show(true);
          game = new Game({ renderer, net, input, ui, audio, music });
          ui.bind(game);
          ui.volume = audio.volume;
          game.start(m);
          ui.toast(`Welcome${m.guest ? '' : ' back'}, ${m.name}!`);
          audio.play('join');
          return;
        }
        if (game) game.onMessage(m);
      },
      close: (reason) => { if (net) leave(started ? `Disconnected${reason ? `: ${reason}` : ''}.` : 'Could not connect.'); },
    });
    net.connect(token, avatar);
  }

  // ---------- game input ----------
  input.typing = () => ui.blocking();
  input.on('press', (code, e) => {
    if (!game) return;
    if (ui.modal) { if (code === 'Escape') ui.closeModal(); return; }
    if (code === 'Enter' || code === 'KeyT') { e.preventDefault(); ui.openChat(); input.keys.clear(); return; }
    if (code === 'Slash') { e.preventDefault(); ui.openChat('/'); input.keys.clear(); return; }
    if (code === 'Escape') { if (game.build.on) game.toggleBuild(false); else ui.openMenu(); return; }
    if (code === 'KeyB') game.toggleBuild();
    else if (code === 'KeyE') game.interactKey();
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
    if (game.build.on && e.altKey) { game.pick(); input.mouse.left = false; return; }
    game.buildPointer(true);
  });
  input.on('up', () => { if (game) game.buildPointer(false); });
  input.on('wheel', (d) => renderer.zoom(-d));

  ui.onChat = (text) => net && net.send({ t: 'chat', m: text });
  ui.onAvatar = (a) => { avatar = a; store.set('rw.avatar', String(a)); net && net.send({ t: 'avatar', a }); };
  ui.onVolume = (v) => { audio.setVolume(v); ui.volume = v; };
  ui.onMusic = (v) => { music.setLevel(v); if (v > 0) music.start(); ui.music = v; };
  ui.music = music.level;
  ui.onUpgrade = (pass) => net && net.send({ t: 'upgrade', pass });
  ui.onLogout = () => {
    const tok = store.get('rw.token');
    store.del('rw.token');
    fetch('/api/logout', { method: 'POST', body: JSON.stringify({ token: tok }) }).catch(() => {});
    leave('');
  };
  $('build-btn').onclick = () => game && game.toggleBuild();
  $('chat-btn').onclick = () => game && ui.openChat();

  showTitle();
}

boot().catch((e) => { console.error(e); document.body.textContent = `Failed to start: ${e.message}`; });
