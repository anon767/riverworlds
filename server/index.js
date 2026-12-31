import { track, render as renderMetrics } from './metrics.js';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { BOOT_ID } from './game.js';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openDb } from './db.js';
import { Auth } from './auth.js';
import { World } from './world.js';
import { Game } from './game.js';
import { TICK_RATE } from '../shared/sim.js';
import { OBJECTS, WARDROBE_ITEMS } from '../shared/catalog.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

export function createServer({ dbFile = path.join(ROOT, 'data', 'world.db'), classic = false, admins = [], seed = 1337 } = {}) {
  const store = openDb(dbFile);
  const auth = new Auth(store);
  const world = new World(store, seed);
  // secret for signing party invite links (kept next to the database so links survive restarts)
  let inviteSecret = null;
  if (dbFile !== ':memory:') {
    const f = path.join(path.dirname(dbFile), 'invite.secret');
    try { inviteSecret = fs.readFileSync(f, 'utf8').trim(); } catch { inviteSecret = crypto.randomBytes(24).toString('hex'); try { fs.writeFileSync(f, inviteSecret, { mode: 0o600 }); } catch {} }
  }
  const game = new Game({ world, auth, store, classic, admins, inviteSecret });
  const limits = new Map(); // ip -> bucket for auth endpoints

  const statics = [
    ['/shared/', path.join(ROOT, 'shared')],
    ...(classic ? [['/legacy/', path.join(ROOT, 'legacy-rpgmaker')]] : []),
    ['/', path.join(ROOT, 'public')],
  ];

  function clientIp(req) {
    const remote = req.socket.remoteAddress || '';
    const local = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    return (local && req.headers['cf-connecting-ip']) || remote;
  }

  function limited(ip) {
    const now = Date.now();
    let b = limits.get(ip);
    if (!b) { b = { t: 12, last: now }; limits.set(ip, b); }
    b.t = Math.min(12, b.t + ((now - b.last) / 60000) * 12);
    b.last = now;
    if (b.t < 1) return true;
    b.t -= 1;
    return false;
  }

  function json(res, code, obj) {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(obj));
  }

  function readBody(req) {
    return new Promise((resolve) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > 4096) { req.destroy(); resolve(null); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch { resolve(null); }
      });
      req.on('error', () => resolve(null));
    });
  }

  let previewCache = null;
  async function api(req, res, route) {
    if (route === 'invite' && req.method === 'GET') {
      // title screen: who invited me?
      const t = new URL(req.url, 'http://x').searchParams.get('t');
      const uid = game.inviteOwner(t);
      const u = uid && store.st.userById.get(uid);
      return u ? json(res, 200, { name: u.name, online: game.players.has(uid) }) : json(res, 404, { error: 'Invalid invite' });
    }
    if (route === 'preview' && req.method === 'GET') {
      // read-only view of the land around Riverhub for the title screen
      if (!previewCache || Date.now() - previewCache.at > 30000) {
        const list = [];
        for (let cy = -2; cy <= 1; cy++) for (let cx = -3; cx <= 2; cx++) list.push(world.serializeChunk(world.chunk(cx, cy)));
        previewCache = { at: Date.now(), body: JSON.stringify(list) };
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30' }).end(previewCache.body);
      return;
    }
    if (route === 'status' && req.method === 'GET') {
      return json(res, 200, { online: game.players.size, today: game.todayCount(), players: [...game.players.values()].map((p) => p.name), builders: store.st.countUsers.get().n, editedTiles: store.st.countTiles.get().n, classic });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
    if (limited(clientIp(req))) return json(res, 429, { error: 'Too many attempts — wait a minute.' });
    const body = await readBody(req);
    if (!body || typeof body !== 'object') return json(res, 400, { error: 'Bad request' });
    const avatar = 0; // legacy column; looks are sent over the socket
    let r;
    if (route === 'register') r = auth.register(typeof body.name === 'string' ? body.name.trim() : '', body.pass, avatar);
    else if (route === 'login') r = auth.login(typeof body.name === 'string' ? body.name.trim() : '', body.pass);
    else if (route === 'guest') r = auth.guest(typeof body.name === 'string' ? body.name.trim() : '', avatar);
    else if (route === 'logout') { auth.logout(body.token); return json(res, 200, { ok: true }); } else return json(res, 404, { error: 'Not found' });
    if (r.error) return json(res, 400, { error: r.error });
    // invite links: remember who brought a new player in (never yourself)
    if ((route === 'register' || route === 'guest') && typeof body.ref === 'string') {
      const inviter = store.st.userByName.get(body.ref.trim());
      if (inviter && inviter.id !== r.user.id && !inviter.guest) { store.st.setRef.run(inviter.id, r.user.id); r.user.ref = inviter.id; }
    }
    track.auth(route, body.ref);
    return json(res, 200, { token: r.token, name: r.user.name, guest: !!r.user.guest });
  }

  // the page itself: point every script/style at this build's versioned path
  let indexCache = null;
  function serveIndex(file, res) {
    if (!indexCache) {
      const V = `/v/${BOOT_ID}`;
      indexCache = fs.readFileSync(file, 'utf8')
        .replace('href="/style.css"', `href="${V}/style.css"`)
        .replace('<script type="module" src="/js/main.js"></script>', `<script>window.__RW_V = '${BOOT_ID}';</script>\n  <script type="importmap">{ "imports": { "/shared/": "${V}/shared/", "/js/": "${V}/js/" } }</script>\n  <script type="module" src="${V}/js/main.js"></script>`);
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(indexCache);
  }

  function serveStatic(req, res) {
    let urlPath;
    try { urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (urlPath === '/metrics') {
      const tok = process.env.METRICS_TOKEN;
      if (tok && req.headers.authorization !== `Bearer ${tok}`) { res.writeHead(401, { 'Content-Type': 'text/plain' }).end('unauthorized'); return; }
      res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4', 'Cache-Control': 'no-store' }).end(renderMetrics({ game, store, dbFile }));
      return;
    }
    if (urlPath.startsWith('/api/')) { api(req, res, urlPath.slice(5)).catch(() => json(res, 500, { error: 'Server error' })); return; }
    // versioned code paths (/v/<build>/js/...): a new URL on every deploy, so no proxy or browser
    // can ever serve stale code; they can be cached forever
    const vm = urlPath.match(/^\/v\/[a-z0-9]+(\/.*)$/);
    const versioned = !!vm;
    if (vm) urlPath = vm[1];
    const [prefix, base] = statics.find(([p]) => urlPath.startsWith(p));
    let file = path.normalize(path.join(base, urlPath.slice(prefix.length)));
    if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403).end(); return; }
    if (urlPath.endsWith('/')) file = path.join(file, 'index.html');
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found'); return; }
      if (path.basename(file) === 'index.html' && path.dirname(file) === statics[statics.length - 1][1]) { if (req.method === 'GET') { try { track.visit(req, new URL(req.url, 'http://x')); } catch {} } return serveIndex(file, res); }
      const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
      const headers = {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : /\.(woff2|png|jpg|ico)$/.test(file) ? 'public, max-age=604800' : 'no-cache',
        ETag: etag, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
      };
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers).end(); return; }
      headers['Content-Length'] = st.size;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
    });
  }

  const server = http.createServer(serveStatic);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192, perMessageDeflate: { threshold: 1024 } });
  wss.on('connection', (ws) => {
    ws.isAlive = true;
    track.ws();
    ws.on('pong', () => { ws.isAlive = true; });
    game.attach(ws);
  });

  let loopTimer = null;
  const timers = [];
  function start() {
    const stepMs = 1000 / TICK_RATE;
    let next = performance.now();
    const loop = () => {
      const now = performance.now();
      let n = 0;
      while (now >= next && n < 4) {
        if (game.players.size) { const t0 = performance.now(); game.step(); track.tick(performance.now() - t0); }
        next += stepMs;
        n++;
      }
      if (now - next > 500) next = now;
      loopTimer = setTimeout(loop, Math.max(0, next - performance.now() - 1));
    };
    loop();
    timers.push(setInterval(() => {
      for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); }
    }, 15000));
    timers.push(setInterval(() => game.saveAll(), 30000));
    timers.push(setInterval(() => { world.evict(10 * 60 * 1000, game.keepChunks()); auth.housekeeping(); limits.clear(); }, 10 * 60 * 1000));
  }
  function stop() {
    clearTimeout(loopTimer);
    for (const t of timers) clearInterval(t);
    game.saveAll();
    game.players.clear(); // sockets closing after this must not touch the closed DB
    for (const c of wss.clients) c.terminate();
    wss.close();
    server.close();
    store.db.close();
  }
  return { server, wss, game, world, auth, store, start, stop };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  const app = createServer({
    dbFile: process.env.DB || path.join(ROOT, 'data', 'world.db'),
    classic: process.env.CLASSIC_AVATARS === '1',
    admins: (process.env.ADMINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    seed: Number(process.env.SEED) || 1337,
  });
  app.start();
  app.server.listen(port, () => console.log(`Riverworlds on http://localhost:${port} (classic avatars: ${process.env.CLASSIC_AVATARS === '1' ? 'on' : 'off'}, ${OBJECTS.length} objects, ${Object.keys(WARDROBE_ITEMS).length} wardrobe items)`));
  const shutdown = () => { app.stop(); process.exit(0); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
