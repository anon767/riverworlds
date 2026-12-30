// Monster spell book. Every spell has a cast time (a glowing rune circle under the
// caster), an element (drives colours/particles) and a mechanic resolved by
// server/abilities.js. Bosses use the same mechanics with their own numbers.
export const ELEMENTS = {
  fire: { color: '#ff8a3c', light: '#ffe08a', name: 'Fire' },
  frost: { color: '#7fe7ff', light: '#e8fdff', name: 'Frost' },
  shock: { color: '#fff27a', light: '#ffffff', name: 'Lightning' },
  poison: { color: '#7cff5a', light: '#d8ffb0', name: 'Poison' },
  shadow: { color: '#a55aff', light: '#e8d0ff', name: 'Shadow' },
  blood: { color: '#ff2a4a', light: '#ffb0b0', name: 'Blood' },
  holy: { color: '#ffd23f', light: '#fffbe0', name: 'Holy' },
  arcane: { color: '#ff5ad8', light: '#ffd0f4', name: 'Arcane' },
  earth: { color: '#c8945a', light: '#f0d8b0', name: 'Earth' },
};

// mech: proj | volley | nova | spiral | slam | rain | ring | cone | line | pool | chain | strike | beam | summon | buff | blink | bomb
export const SPELLS = {
  // fire
  firebolt: { name: 'Firebolt', el: 'fire', mech: 'proj', kind: 'firebolt', speed: 270, mult: 1, cast: 0.5, cd: 2.6, range: 230 },
  fireball: { name: 'Fireball', el: 'fire', mech: 'proj', kind: 'fireball', speed: 210, mult: 1.3, explode: 62, cast: 0.75, cd: 4.5, range: 260 },
  flamewave: { name: 'Flame Wave', el: 'fire', mech: 'cone', len: 150, arc: 1.2, delay: 0.6, mult: 1.5, cast: 0.4, cd: 5, range: 130 },
  firerain: { name: 'Rain of Fire', el: 'fire', mech: 'rain', n: 4, r: 52, delay: 1.1, mult: 1.2, cast: 0.8, cd: 7, range: 260 },
  meteor: { name: 'Meteor', el: 'fire', mech: 'strike', r: 84, delay: 1.3, mult: 2.4, fall: 'meteor', cast: 1, cd: 10, range: 280 },
  firepool: { name: 'Burning Ground', el: 'fire', mech: 'pool', r: 60, delay: 0.5, dur: 4, mult: 0.4, cast: 0.6, cd: 8, range: 230 },
  // frost
  frostbolt: { name: 'Frostbolt', el: 'frost', mech: 'proj', kind: 'ice', speed: 250, mult: 1.1, cast: 0.5, cd: 2.8, range: 230 },
  frostnova: { name: 'Frost Nova', el: 'frost', mech: 'nova', n: 12, kind: 'ice', speed: 180, mult: 0.8, cast: 0.7, cd: 6, range: 170 },
  icespikes: { name: 'Ice Spikes', el: 'frost', mech: 'line', n: 7, step: 34, r: 28, delay: 0.55, mult: 1.4, cast: 0.6, cd: 6, range: 230 },
  frostprison: { name: 'Frost Prison', el: 'frost', mech: 'slam', r: 50, delay: 0.9, mult: 0.8, status: { freeze: 1.6 }, cast: 0.6, cd: 9, range: 240 },
  blizzard: { name: 'Blizzard', el: 'frost', mech: 'rain', n: 6, r: 46, delay: 1.2, mult: 1, cast: 1, cd: 9, range: 260 },
  // lightning
  chain: { name: 'Chain Lightning', el: 'shock', mech: 'chain', r: 46, delay: 0.55, mult: 1.3, bounces: 2, cast: 0.4, cd: 4.5, range: 250 },
  lightning: { name: 'Lightning Strike', el: 'shock', mech: 'strike', r: 54, delay: 0.75, mult: 1.6, fall: 'bolt', cast: 0.5, cd: 5, range: 260 },
  sparks: { name: 'Charged Sparks', el: 'shock', mech: 'volley', n: 4, kind: 'spark', speed: 150, spread: 1.4, mult: 0.8, life: 3, cast: 0.5, cd: 4, range: 240 },
  // poison
  vines: { name: 'Grasping Vines', el: 'poison', mech: 'rain', n: 3, r: 46, delay: 1.0, mult: 0.6, status: { root: 2.2 }, cast: 0.6, cd: 8, range: 240 },
  poisonpool: { name: 'Plague Pool', el: 'poison', mech: 'pool', r: 66, delay: 0.6, dur: 5, mult: 0.35, cast: 0.6, cd: 7, range: 230 },
  poisonnova: { name: 'Poison Nova', el: 'poison', mech: 'nova', n: 10, kind: 'poison', speed: 160, mult: 0.7, cast: 0.6, cd: 6, range: 160 },
  // shadow / blood
  shadowbolt: { name: 'Shadow Volley', el: 'shadow', mech: 'volley', n: 3, kind: 'shadow', speed: 230, spread: 0.45, mult: 0.9, cast: 0.5, cd: 3.6, range: 240 },
  web: { name: 'Web', el: 'poison', mech: 'proj', kind: 'web', speed: 220, mult: 0.4, status: { root: 2 }, cast: 0.45, cd: 6, range: 220 },
  hex: { name: 'Hex', el: 'shadow', mech: 'proj', kind: 'shadow', speed: 240, mult: 0.7, status: { silence: 3 }, cast: 0.5, cd: 7, range: 240 },
  lifedrain: { name: 'Life Drain', el: 'blood', mech: 'beam', r: 46, delay: 0.8, mult: 1.4, heal: 1, cast: 0.3, cd: 6, range: 210 },
  bloodnova: { name: 'Blood Nova', el: 'blood', mech: 'ring', r: 115, delay: 0.9, mult: 1.5, cast: 0.5, cd: 7, range: 95 },
  quake: { name: 'Ground Slam', el: 'earth', mech: 'ring', r: 105, delay: 0.85, mult: 1.6, cast: 0.5, cd: 7, range: 85 },
  // support & tricks
  raise: { name: 'Raise Dead', el: 'shadow', mech: 'summon', kind: ['skeleton', 'skeleton', 'skelarcher'], n: 2, max: 4, cast: 1, cd: 9, range: 320 },
  callarchers: { name: 'Call Archers', el: 'self', mech: 'summon', kind: ['gobarcher', 'skelarcher', 'spearthrower'], n: 2, max: 3, cast: 0.9, cd: 12, range: 320 },
  brood: { name: 'Spawn Brood', el: 'poison', mech: 'summon', kind: 'slime', n: 3, max: 6, cast: 0.8, cd: 6, range: 320 },
  callspiders: { name: 'Call the Brood', el: 'poison', mech: 'summon', kind: 'spider', n: 2, max: 4, cast: 0.9, cd: 11, range: 320 },
  callpack: { name: 'Call the Pack', el: 'self', mech: 'summon', kind: 'self', n: 2, max: 3, cast: 0.9, cd: 12, range: 320 },
  heal: { name: 'Mend', el: 'holy', mech: 'buff', buff: 'heal', amount: 0.3, r: 170, cast: 0.8, cd: 7, range: 400, needHurt: true },
  // the healers' own spells: quicker, and the priests' big one heals a whole pack
  mend: { name: 'Mend', el: 'holy', mech: 'buff', buff: 'heal', amount: 0.2, r: 190, cast: 0.7, cd: 4, range: 400, needHurt: true },
  darkmend: { name: 'Unholy Mending', el: 'shadow', mech: 'buff', buff: 'heal', amount: 0.25, r: 190, cast: 0.8, cd: 4.5, range: 400, needHurt: true },
  renew: { name: 'Renewal', el: 'holy', mech: 'buff', buff: 'heal', amount: 0.35, r: 220, cast: 1.1, cd: 6.5, range: 420, needHurt: true },
  warcry: { name: 'War Cry', el: 'blood', mech: 'buff', buff: 'might', dur: 7, r: 180, cast: 0.6, cd: 9, range: 300 },
  haste: { name: 'Frenzy', el: 'blood', mech: 'buff', buff: 'haste', dur: 5, r: 170, cast: 0.6, cd: 10, range: 260 },
  shield: { name: 'Arcane Ward', el: 'arcane', mech: 'buff', buff: 'shield', dur: 5, r: 170, cast: 0.6, cd: 10, range: 260 },
  blink: { name: 'Blink', el: 'arcane', mech: 'blink', cast: 0.3, cd: 6, range: 420 },
  bomb: { name: 'Self-Destruct', el: 'fire', mech: 'bomb', r: 78, delay: 0.7, mult: 2.2, cast: 0.2, cd: 99, range: 44 },
};
export const SPELL_KEYS = Object.keys(SPELLS);

// Golden champions roll one affix; elemental ones cast and glow.
export const CHAMPS = [
  { key: 'swift', name: 'Swift', speed: 1.5, aura: 'arcane' },
  { key: 'brutal', name: 'Brutal', dmg: 1.5, aura: 'blood' },
  { key: 'armored', name: 'Armored', hp: 2, aura: 'earth', spells: ['quake'] },
  { key: 'vampiric', name: 'Vampiric', drain: 0.6, aura: 'blood', spells: ['lifedrain'] },
  { key: 'explosive', name: 'Explosive', aura: 'fire', spells: ['fireball'] },
  { key: 'fiery', name: 'Fire Enchanted', aura: 'fire', spells: ['firebolt', 'firepool', 'meteor'] },
  { key: 'frozen', name: 'Frozen', aura: 'frost', spells: ['frostnova', 'icespikes', 'frostprison'] },
  { key: 'shocking', name: 'Lightning Enchanted', aura: 'shock', spells: ['chain', 'sparks', 'lightning'] },
  { key: 'venomous', name: 'Venomous', aura: 'poison', spells: ['poisonpool', 'poisonnova', 'vines'] },
  { key: 'summoner', name: 'Summoner', aura: 'shadow', spells: ['callpack', 'raise', 'callarchers'] },
  { key: 'teleporter', name: 'Teleporting', aura: 'arcane', spells: ['blink', 'shadowbolt', 'hex'] },
  { key: 'holy', name: 'Blessed', aura: 'holy', spells: ['heal', 'shield'] },
];
