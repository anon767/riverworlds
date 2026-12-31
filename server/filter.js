// A small slur filter for chat, signs, waystones and names. Not a full moderation system:
// it blanks the worst words (tolerating spacing, repeats and common letter swaps) so a
// public launch doesn't greet newcomers with them. Admins still have /rollback and /tp.
const WORDS = [
  'nigger', 'nigga', 'faggot', 'fagot', 'retard', 'tranny', 'kike', 'spic', 'chink', 'gook', 'wetback', 'coon',
  'neger', 'schwuchtel', 'kanake', 'zigeuner', 'spast', 'mongo',
];
const SWAP = { a: '[a@4]', e: '[e3]', i: '[i1!l]', o: '[o0]', s: '[s5$z]', g: '[g9q]', t: '[t7]' };
// short words must stand alone (so 'spicy', 'raccoon' and 'mongoose' stay untouched)
const ALONE = new Set(['spic', 'coon', 'gook', 'kike', 'mongo', 'spast', 'neger']);
const RES = WORDS.map((w) => new RegExp(`(?<![a-zäöü])${[...w].map((ch) => `${SWAP[ch] || ch}+`).join('[\\s._-]*')}${ALONE.has(w) ? '(?![a-zäöü])' : ''}`, 'gi'));

export function scrub(text) {
  let out = text;
  for (const re of RES) out = out.replace(re, (m) => '*'.repeat(m.length));
  return out;
}
export const isClean = (text) => scrub(text) === text;
