import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass TEXT,                 -- scrypt hash; NULL for guests
  guest INTEGER NOT NULL DEFAULT 0,
  admin INTEGER NOT NULL DEFAULT 0,
  avatar INTEGER NOT NULL DEFAULT 0,
  x REAL, y REAL,
  created INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  last_used INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS tiles (
  x INTEGER NOT NULL, y INTEGER NOT NULL,
  cx INTEGER NOT NULL, cy INTEGER NOT NULL,
  g INTEGER, o INTEGER,
  PRIMARY KEY (x, y)
);
CREATE INDEX IF NOT EXISTS tiles_chunk ON tiles(cx, cy);
CREATE TABLE IF NOT EXISTS signs (
  x INTEGER NOT NULL, y INTEGER NOT NULL, text TEXT NOT NULL, author INTEGER,
  PRIMARY KEY (x, y)
);
CREATE TABLE IF NOT EXISTS waystones (
  x INTEGER NOT NULL, y INTEGER NOT NULL, name TEXT NOT NULL, owner INTEGER,
  PRIMARY KEY (x, y)
);
CREATE TABLE IF NOT EXISTS claims (
  cx INTEGER NOT NULL, cy INTEGER NOT NULL, owner INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  PRIMARY KEY (cx, cy)
);
CREATE TABLE IF NOT EXISTS edits (
  id INTEGER PRIMARY KEY,
  ts INTEGER NOT NULL, user_id INTEGER NOT NULL,
  x INTEGER NOT NULL, y INTEGER NOT NULL, layer TEXT NOT NULL,
  before INTEGER, after INTEGER
);
CREATE INDEX IF NOT EXISTS edits_user ON edits(user_id, ts);
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  // migrations
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('look')) db.exec('ALTER TABLE users ADD COLUMN look TEXT');
  if (!cols.includes('prog')) db.exec('ALTER TABLE users ADD COLUMN prog TEXT');
  if (!cols.includes('ref')) db.exec('ALTER TABLE users ADD COLUMN ref INTEGER');
  if (!cols.includes('inv')) db.exec('ALTER TABLE users ADD COLUMN inv TEXT');
  db.exec('CREATE TABLE IF NOT EXISTS news (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, text TEXT NOT NULL)');
  // Rift Records: each dreamer's deepest dream and fastest full clear
  db.exec('CREATE TABLE IF NOT EXISTS rift_records (user_id INTEGER PRIMARY KEY, name TEXT NOT NULL, best_floor INTEGER NOT NULL DEFAULT 0, best_time INTEGER, runs INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS chests (x INTEGER NOT NULL, y INTEGER NOT NULL, owner INTEGER NOT NULL, items TEXT NOT NULL DEFAULT \'[]\', coins INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (x, y))');
  db.exec('CREATE TABLE IF NOT EXISTS explored (user_id INTEGER NOT NULL, cx INTEGER NOT NULL, cy INTEGER NOT NULL, PRIMARY KEY (user_id, cx, cy))');
  const q = (sql) => db.prepare(sql);
  const st = {
    userByName: q('SELECT * FROM users WHERE name = ?'),
    userById: q('SELECT * FROM users WHERE id = ?'),
    insertUser: q('INSERT INTO users (name, pass, guest, admin, avatar, created, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    upgradeUser: q('UPDATE users SET pass = ?, guest = 0 WHERE id = ?'),
    setAdmin: q('UPDATE users SET admin = ? WHERE id = ?'),
    setPass: q('UPDATE users SET pass = ? WHERE id = ?'),
    savePos: q('UPDATE users SET x = ?, y = ?, look = ?, last_seen = ? WHERE id = ?'),
    touchUser: q('UPDATE users SET last_seen = ? WHERE id = ?'),
    purgeGuests: q('DELETE FROM users WHERE guest = 1 AND last_seen < ?'),
    insertSession: q('INSERT INTO sessions (token_hash, user_id, created, last_used) VALUES (?, ?, ?, ?)'),
    sessionByHash: q('SELECT * FROM sessions WHERE token_hash = ?'),
    touchSession: q('UPDATE sessions SET last_used = ? WHERE token_hash = ?'),
    deleteSession: q('DELETE FROM sessions WHERE token_hash = ?'),
    purgeSessions: q('DELETE FROM sessions WHERE last_used < ?'),
    tilesInChunk: q('SELECT x, y, g, o FROM tiles WHERE cx = ? AND cy = ?'),
    upsertTile: q(`INSERT INTO tiles (x, y, cx, cy, g, o) VALUES (?, ?, ?, ?, ?, ?)
                   ON CONFLICT(x, y) DO UPDATE SET g = excluded.g, o = excluded.o`),
    signsInRect: q('SELECT x, y, text FROM signs WHERE x >= ? AND x < ? AND y >= ? AND y < ?'),
    upsertSign: q('INSERT INTO signs (x, y, text, author) VALUES (?, ?, ?, ?) ON CONFLICT(x, y) DO UPDATE SET text = excluded.text, author = excluded.author'),
    deleteSign: q('DELETE FROM signs WHERE x = ? AND y = ?'),
    villageSigns: q('SELECT x, y FROM signs WHERE author IS NULL'),
    allWaystones: q('SELECT w.x, w.y, w.name, w.owner, u.name AS owner_name FROM waystones w LEFT JOIN users u ON u.id = w.owner ORDER BY w.name'),
    waystonesInRect: q('SELECT x, y, name FROM waystones WHERE x >= ? AND x < ? AND y >= ? AND y < ?'),
    upsertWaystone: q('INSERT INTO waystones (x, y, name, owner) VALUES (?, ?, ?, ?) ON CONFLICT(x, y) DO UPDATE SET name = excluded.name, owner = excluded.owner'),
    deleteWaystone: q('DELETE FROM waystones WHERE x = ? AND y = ?'),
    addNews: q('INSERT INTO news (ts, text) VALUES (?, ?)'),
    riftRecord: q(`INSERT INTO rift_records (user_id, name, best_floor, best_time, runs, ts) VALUES (?1, ?2, ?3, ?4, 1, ?5)
      ON CONFLICT(user_id) DO UPDATE SET name = ?2, best_floor = MAX(best_floor, ?3), best_time = CASE WHEN ?4 IS NULL THEN best_time WHEN best_time IS NULL OR ?4 < best_time THEN ?4 ELSE best_time END, runs = runs + 1, ts = ?5`),
    riftTop: q('SELECT name, best_floor AS floor, best_time AS time, runs FROM rift_records ORDER BY best_floor DESC, COALESCE(best_time, 99999) ASC LIMIT 10'),
    recentNews: q('SELECT ts, text FROM news WHERE ts > ? ORDER BY id DESC LIMIT 12'),
    pruneNews: q('DELETE FROM news WHERE ts < ?'),
    seenSince: q('SELECT id, name FROM users WHERE last_seen > ?'),
    chestAt: q('SELECT * FROM chests WHERE x = ? AND y = ?'),
    insertChest: q('INSERT OR IGNORE INTO chests (x, y, owner) VALUES (?, ?, ?)'),
    saveChest: q('UPDATE chests SET items = ?, coins = ? WHERE x = ? AND y = ?'),
    deleteChest: q('DELETE FROM chests WHERE x = ? AND y = ?'),
    placerOf: q("SELECT user_id FROM edits WHERE x = ? AND y = ? AND layer = 'o' AND after = ? ORDER BY id DESC LIMIT 1"),
    countWaystones: q('SELECT COUNT(*) AS n FROM waystones WHERE owner = ?'),
    claim: q('SELECT * FROM claims WHERE cx = ? AND cy = ?'),
    claimsOf: q('SELECT cx, cy FROM claims WHERE owner = ?'),
    allClaims: q('SELECT c.cx, c.cy, c.owner, u.name AS owner_name FROM claims c JOIN users u ON u.id = c.owner'),
    insertClaim: q('INSERT INTO claims (cx, cy, owner, created) VALUES (?, ?, ?, ?)'),
    deleteClaim: q('DELETE FROM claims WHERE cx = ? AND cy = ?'),
    logEdit: q('INSERT INTO edits (ts, user_id, x, y, layer, before, after) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    editsByUserSince: q('SELECT * FROM edits WHERE user_id = ? AND ts >= ? ORDER BY id DESC'),
    countTiles: q('SELECT COUNT(*) AS n FROM tiles'),
    countUsers: q('SELECT COUNT(*) AS n FROM users WHERE guest = 0'),
    setProg: q('UPDATE users SET prog = ? WHERE id = ?'),
    setInv: q('UPDATE users SET inv = ? WHERE id = ?'),
    setRef: q('UPDATE users SET ref = ? WHERE id = ? AND ref IS NULL'),
    explore: q('INSERT OR IGNORE INTO explored (user_id, cx, cy) VALUES (?, ?, ?)'),
    arenaTopOf: q("SELECT name, json_extract(prog, '$.arenaStats.' || ? || '.wins') AS wins, json_extract(prog, '$.arenaStats.' || ? || '.losses') AS losses FROM users WHERE json_extract(prog, '$.arenaStats.' || ? || '.wins') > 0 ORDER BY wins DESC, losses ASC LIMIT 10"),
    arenaTop: q("SELECT name, json_extract(prog, '$.arena.wins') AS wins, json_extract(prog, '$.arena.losses') AS losses FROM users WHERE json_extract(prog, '$.arena.wins') > 0 ORDER BY wins DESC, losses ASC LIMIT 10"),
    topLevels: q("SELECT name, json_extract(prog, '$.level') AS level, json_extract(prog, '$.xpTotal') AS xp FROM users WHERE prog IS NOT NULL ORDER BY xp DESC LIMIT 10"),
  };
  return { db, st, tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
