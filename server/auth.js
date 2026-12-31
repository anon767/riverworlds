import crypto from 'node:crypto';
import { isClean } from './filter.js';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };
const SESSION_TTL = 60 * 24 * 3600 * 1000; // 60 days idle
const GUEST_TTL = 30 * 24 * 3600 * 1000;

export const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_ -]{1,14}[A-Za-z0-9_]$/;
const RESERVED = /^(admin|moderator|mod|system|server|riverworlds|guest)$/i;

export function validName(name) {
  return typeof name === 'string' && NAME_RE.test(name) && !/ {2}/.test(name) && !RESERVED.test(name) && isClean(name);
}

export function validPassword(p) {
  return typeof p === 'string' && p.length >= 6 && p.length <= 200;
}

export function hashPassword(pass) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pass, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(pass, stored) {
  if (typeof stored !== 'string' || !stored.startsWith('scrypt$')) return false;
  const [, n, saltB64, keyB64] = stored.split('$');
  const expected = Buffer.from(keyB64, 'base64');
  const key = crypto.scryptSync(pass, Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n), r: SCRYPT.r, p: SCRYPT.p });
  return crypto.timingSafeEqual(key, expected);
}

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

export class Auth {
  constructor(store) {
    this.s = store.st;
    this.tx = store.tx;
  }

  newSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    this.s.insertSession.run(sha(token), userId, now, now);
    return token;
  }

  // -> { user } | { error }
  register(name, pass, avatar = 0) {
    if (!validName(name)) return { error: 'Names are 3–16 letters, numbers, spaces, - or _.' };
    if (!validPassword(pass)) return { error: 'Password must be at least 6 characters.' };
    if (this.s.userByName.get(name)) return { error: 'That name is taken.' };
    const now = Date.now();
    const r = this.s.insertUser.run(name, hashPassword(pass), 0, 0, avatar | 0, now, now);
    const user = this.s.userById.get(Number(r.lastInsertRowid));
    return { user, token: this.newSession(user.id) };
  }

  login(name, pass) {
    const u = typeof name === 'string' ? this.s.userByName.get(name) : null;
    // always spend the scrypt time so timing doesn't reveal which names exist
    const ok = verifyPassword(typeof pass === 'string' ? pass : '', u && u.pass ? u.pass : 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
    if (!u || u.guest || !ok) return { error: 'Wrong name or password.' };
    return { user: u, token: this.newSession(u.id) };
  }

  guest(name, avatar = 0) {
    if (!validName(name)) return { error: 'Names are 3–16 letters, numbers, spaces, - or _.' };
    let finalName = name;
    for (let i = 2; this.s.userByName.get(finalName); i++) {
      const existing = this.s.userByName.get(finalName);
      if (!existing.guest) return { error: 'That name belongs to an account. Log in or pick another.' };
      finalName = `${name.slice(0, 13)}${i}`;
      if (i > 99) return { error: 'Pick another name.' };
    }
    const now = Date.now();
    const r = this.s.insertUser.run(finalName, null, 1, 0, avatar | 0, now, now);
    const user = this.s.userById.get(Number(r.lastInsertRowid));
    return { user, token: this.newSession(user.id) };
  }

  // guest -> full account, keeping name, position and history
  upgrade(user, pass) {
    if (!user.guest) return { error: 'Already an account.' };
    if (!validPassword(pass)) return { error: 'Password must be at least 6 characters.' };
    this.s.upgradeUser.run(hashPassword(pass), user.id);
    return { user: this.s.userById.get(user.id) };
  }

  resolve(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const h = sha(token);
    const sess = this.s.sessionByHash.get(h);
    if (!sess) return null;
    const now = Date.now();
    if (now - sess.last_used > SESSION_TTL) { this.s.deleteSession.run(h); return null; }
    this.s.touchSession.run(now, h);
    return this.s.userById.get(sess.user_id) || null;
  }

  logout(token) {
    if (typeof token === 'string') this.s.deleteSession.run(sha(token));
  }

  housekeeping() {
    const now = Date.now();
    this.s.purgeSessions.run(now - SESSION_TTL);
    this.s.purgeGuests.run(now - GUEST_TTL);
  }
}
