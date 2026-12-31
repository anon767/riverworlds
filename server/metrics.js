// Prometheus metrics at /metrics (hand-rolled text format, no deps). Scraped by the
// Prometheus on the nobotspls monitoring box; dashboard "Riverworlds" in Grafana folder games.
// If METRICS_TOKEN is set, scrapes must send "Authorization: Bearer <token>".
import fs from 'node:fs';

const C = {
  visits: new Map(),     // "source|campaign" -> page loads
  auth: new Map(),       // "kind|campaign" -> successful guest/register/login
  joins: { guest: 0, account: 0 },
  sessions: { n: 0, seconds: 0 },
  wsConnections: 0,
  creepKills: { normal: 0, elite: 0 },
  bossKills: new Map(),  // boss kind -> kills
  pvpKills: 0,
  knockouts: { pve: 0, pvp: 0 },
  levelUps: 0,
  chat: 0,
  tickMs: 0, tickMax: 0, loopLagMs: 0,
};
const startedAt = Date.now();

// a "?ref=" value is either a marketing campaign (itch, reddit-webgames, hn, ...) or a player's
// invite link (their name); names are grouped so label cardinality stays bounded
const CAMPAIGN = /^(itch|reddit|hn|discord|github|twitter|x|youtube|tiktok|bluesky|mastodon|lobsters|newsletter|newgrounds|gamejolt|indiedb|crazygames|poki|producthunt|opengameart|devto|instagram|facebook|threads|forum)(-[a-z0-9]{1,24})?$/;
export function campaign(ref) {
  if (typeof ref !== 'string' || !ref) return 'none';
  const r = ref.trim().toLowerCase();
  return CAMPAIGN.test(r) ? r : 'invite';
}
function source(referer) {
  let host = '';
  try { host = new URL(referer).hostname; } catch { return referer ? 'other' : 'direct'; }
  if (/(^|\.)itch\.(io|zone)$/.test(host)) return 'itch';
  if (/(^|\.)reddit\.com$|(^|\.)redd\.it$/.test(host)) return 'reddit';
  if (host === 'news.ycombinator.com') return 'hackernews';
  if (/(^|\.)discord(app)?\.com$/.test(host)) return 'discord';
  if (host === 'github.com') return 'github';
  if (/(^|\.)google\./.test(host)) return 'google';
  if (/(^|\.)bing\.com$|duckduckgo\.com$/.test(host)) return 'search';
  if (/(^|\.)(t\.co|twitter\.com|x\.com|bsky\.app)$/.test(host)) return 'social';
  if (/thecout\.com$/.test(host)) return 'self';
  return 'other';
}
const inc = (map, key, n = 1) => map.set(key, (map.get(key) || 0) + n);

export const track = {
  visit(req, url) {
    inc(C.visits, `${source(req.headers.referer)}|${campaign(url.searchParams.get('ref'))}`);
  },
  auth(kind, ref) { inc(C.auth, `${kind}|${campaign(ref)}`); },
  join(guest) { C.joins[guest ? 'guest' : 'account']++; },
  leave(seconds) { C.sessions.n++; C.sessions.seconds += Math.max(0, seconds); },
  ws() { C.wsConnections++; },
  creepKill(elite) { C.creepKills[elite ? 'elite' : 'normal']++; },
  bossKill(kind) { inc(C.bossKills, kind); },
  pvpKill() { C.pvpKills++; },
  knockout(pvp) { C.knockouts[pvp ? 'pvp' : 'pve']++; },
  levelUps(n) { C.levelUps += n; },
  chat() { C.chat++; },
  tick(ms) { C.tickMs = ms; if (ms > C.tickMax) C.tickMax = ms; },
};

// event-loop lag, sampled every 500 ms
let expected = performance.now() + 500;
setInterval(() => { const now = performance.now(); C.loopLagMs = Math.max(0, now - expected); expected = now + 500; }, 500).unref();

const esc = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');

export function render({ game, store, dbFile }) {
  const out = [];
  const m = (name, type, help, samples) => {
    out.push(`# HELP riverworlds_${name} ${help}`, `# TYPE riverworlds_${name} ${type}`);
    for (const [labels, v] of samples) out.push(`riverworlds_${name}${labels ? `{${labels}}` : ''} ${v}`);
  };
  const players = [...game.players.values()];
  const guests = players.filter((p) => p.user.guest).length;
  m('players_online', 'gauge', 'Players connected right now', [['kind="guest"', guests], ['kind="account"', players.length - guests]]);
  const buckets = [[1, 5], [6, 10], [11, 20], [21, 30], [31, 99]];
  m('players_online_by_level', 'gauge', 'Online players by level band', buckets.map(([a, b]) => [`band="${a}-${b > 30 ? '+' : b}"`, players.filter((p) => p.prog.level >= a && p.prog.level <= b).length]));
  m('players_dreaming', 'gauge', 'Players still in the opening dream', [['', players.filter((p) => p.dreaming).length]]);
  m('parties_active', 'gauge', 'Parties right now', [['', game.parties.size]]);
  m('accounts_total', 'gauge', 'Registered (non-guest) accounts', [['', store.st.countUsers.get().n]]);
  m('creeps_alive', 'gauge', 'Creatures alive in the world', [['', game.creeps.list.size]]);
  m('page_visits_total', 'counter', 'Page loads by referrer source and ?ref campaign',
    [...C.visits].map(([k, n]) => { const [s, c] = k.split('|'); return [`source="${esc(s)}",campaign="${esc(c)}"`, n]; }));
  m('auth_total', 'counter', 'Successful guest starts, sign-ups and log-ins by ?ref campaign',
    [...C.auth].map(([k, n]) => { const [kind, c] = k.split('|'); return [`kind="${kind}",campaign="${esc(c)}"`, n]; }));
  m('joins_total', 'counter', 'Players entering the world', Object.entries(C.joins).map(([k, n]) => [`kind="${k}"`, n]));
  m('sessions_total', 'counter', 'Finished play sessions', [['', C.sessions.n]]);
  m('session_seconds_total', 'counter', 'Total seconds of finished play sessions', [['', Math.round(C.sessions.seconds)]]);
  m('ws_connections_total', 'counter', 'WebSocket connections opened', [['', C.wsConnections]]);
  m('creep_kills_total', 'counter', 'Creatures defeated', Object.entries(C.creepKills).map(([k, n]) => [`kind="${k}"`, n]));
  m('boss_kills_total', 'counter', 'World bosses defeated', [...C.bossKills].map(([k, n]) => [`boss="${esc(k)}"`, n]));
  m('pvp_kills_total', 'counter', 'Arena victories', [['', C.pvpKills]]);
  m('knockouts_total', 'counter', 'Players knocked out', Object.entries(C.knockouts).map(([k, n]) => [`by="${k}"`, n]));
  m('level_ups_total', 'counter', 'Levels gained', [['', C.levelUps]]);
  m('chat_messages_total', 'counter', 'Chat messages sent', [['', C.chat]]);
  m('tick_duration_ms', 'gauge', 'Duration of the last game tick', [['', C.tickMs.toFixed(3)]]);
  m('tick_duration_max_ms', 'gauge', 'Slowest tick since the last scrape', [['', C.tickMax.toFixed(3)]]);
  C.tickMax = 0;
  m('event_loop_lag_ms', 'gauge', 'Event-loop scheduling lag', [['', C.loopLagMs.toFixed(3)]]);
  const mem = process.memoryUsage();
  m('process_resident_memory_bytes', 'gauge', 'Resident set size', [['', mem.rss]]);
  m('process_heap_used_bytes', 'gauge', 'V8 heap used', [['', mem.heapUsed]]);
  m('process_start_time_seconds', 'gauge', 'Process start (unix)', [['', Math.floor(startedAt / 1000)]]);
  let dbBytes = 0;
  try { dbBytes = fs.statSync(dbFile).size + (fs.existsSync(dbFile + '-wal') ? fs.statSync(dbFile + '-wal').size : 0); } catch {}
  m('db_bytes', 'gauge', 'SQLite database size incl. WAL', [['', dbBytes]]);
  return out.join('\n') + '\n';
}
