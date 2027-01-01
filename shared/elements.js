// The element wheel, status effects and rune skills (elemental skills anyone can learn).
//
//   🔥 Fire melts ❄️ Frost · ❄️ Frost grounds ⚡ Lightning · ⚡ Lightning purifies ☠️ Poison · ☠️ Poison smothers 🔥 Fire
//   🌑 Shadow and ✨ Holy counter each other.
// Hitting the element you counter: ×1.5 (WEAK!). Hitting an element that counters yours: ×0.7.
// Same element: ×0.5 (RESIST). Physical/earth/blood/arcane are neutral.
export const WHEEL = ['fire', 'frost', 'shock', 'poison', 'shadow', 'holy'];
export const BEATS = { fire: 'frost', frost: 'shock', shock: 'poison', poison: 'fire', shadow: 'holy', holy: 'shadow' };
export const EL_ICON = { fire: '🔥', frost: '❄️', shock: '⚡', poison: '☠️', shadow: '🌑', holy: '✨', earth: '🪨', blood: '🩸', arcane: '🔮' };
export const EL_NAME = { fire: 'Fire', frost: 'Frost', shock: 'Lightning', poison: 'Poison', shadow: 'Shadow', holy: 'Holy', earth: 'Earth', blood: 'Blood', arcane: 'Arcane' };
export const WHEEL_TEXT = ['🔥 Fire melts ❄️ Frost', '❄️ Frost grounds ⚡ Lightning', '⚡ Lightning purifies ☠️ Poison', '☠️ Poison smothers 🔥 Fire', '🌑 Shadow and ✨ Holy counter each other'];

// effectiveness: 1 = weak (bonus), 2 = resisted, 3 = same element, 0 = neutral
export function elementVs(att, def) {
  if (!att || !def || !WHEEL.includes(att) || !WHEEL.includes(def)) return { mult: 1, ef: 0 };
  if (att === def) return { mult: 0.5, ef: 3 };
  if (BEATS[att] === def) return { mult: 1.5, ef: 1 };
  if (BEATS[def] === att) return { mult: 0.7, ef: 2 };
  return { mult: 1, ef: 0 };
}

// What each element does when it lands (on monsters and on players)
export const STATUS = {
  burn: { el: 'fire', name: 'Burning', icon: '🔥', text: 'takes fire damage over time' },
  chill: { el: 'frost', name: 'Chilled', icon: '🧊', text: 'moves and attacks 40% slower' },
  shock: { el: 'shock', name: 'Shocked', icon: '⚡', text: 'takes 25% more damage' },
  poison: { el: 'poison', name: 'Poisoned', icon: '☠️', text: 'poison stacks up to 5 times' },
  curse: { el: 'shadow', name: 'Cursed', icon: '🌑', text: 'deals 25% less damage' },
  root: { name: 'Held', icon: '🌿', text: 'can\u2019t move (but can still fight)' },
  freeze: { name: 'Frozen', icon: '🧊', text: 'can\u2019t move or act' },
  silence: { name: 'Muted', icon: '🔇', text: 'can\u2019t cast spells or skills' },
  fear: { name: 'Feared', icon: '😱', text: 'runs away in terror' },
  blind: { name: 'Blinded', icon: '🌫️', text: 'misses half of its attacks' },
};
export const EL_STATUS = { fire: 'burn', frost: 'chill', shock: 'shock', poison: 'poison', shadow: 'curse' };

// Rune skills. shape decides targeting + visuals; everything scales from your weapon damage.
//   bolt    single projectile to the first enemy        pierce  shard through every enemy in a line
//   chain   jumps between enemies                       nova    burst around you
//   ground  lingering zone at the cursor                storm   many strikes on enemies in an area
//   line    spikes erupting toward the cursor           orb     slow orb that shreds what it passes
//   beam    drains life from one enemy                  detonate pops every poisoned enemy nearby
//   smite   pillar of light on the cursor               field   % of current health around you
export const RUNES = {
  // fire
  flamebolt: { name: 'Flame Bolt', el: 'fire', shape: 'bolt', level: 3, cost: 60, cd: 1.1, mult: 1.25, range: 320, burn: 0.5, text: 'A quick bolt of fire that sets its target ablaze.' },
  flamenova: { name: 'Flame Nova', el: 'fire', shape: 'nova', level: 8, cost: 300, cd: 7, mult: 1.5, r: 110, burn: 0.6, text: 'A ring of fire bursts out around you, burning everything it touches.' },
  inferno: { name: 'Inferno', el: 'fire', shape: 'ground', level: 16, cost: 1400, cd: 12, mult: 0.45, r: 95, dur: 4, range: 320, burn: 0.4, text: 'Sets the ground ablaze for 4 seconds.' },
  // frost
  iceshard: { scale: 'str', name: 'Ice Shard', el: 'frost', shape: 'pierce', level: 3, cost: 60, cd: 1.3, mult: 1.1, range: 340, chill: 3, text: 'A shard that pierces through every enemy in a line and chills them.' },
  glacial: { scale: 'str', name: 'Glacial Spikes', el: 'frost', shape: 'line', level: 9, cost: 380, cd: 8, mult: 1.6, len: 280, freeze: 1.6, text: 'Ice erupts toward the cursor, freezing enemies solid.' },
  undertow: { name: 'Undertow', el: 'frost', shape: 'vortex', level: 20, cost: 2000, cd: 16, mult: 0.5, r: 140, range: 320, freeze: 1.8, text: 'A whirlpool opens at the cursor and drags every enemy nearby into one spot, then freezes them solid.' },
  frozenorb: { name: 'Frozen Orb', el: 'frost', shape: 'orb', level: 18, cost: 1800, cd: 12, mult: 0.45, r: 80, range: 360, dur: 1.8, chill: 2, text: 'A slow orb of ice that shreds everything it passes.' },
  // lightning
  chainlight: { name: 'Chain Lightning', el: 'shock', shape: 'chain', level: 5, cost: 150, cd: 2.4, mult: 1.3, range: 300, jumps: 5, shock: 4, text: 'Lightning jumps between up to six enemies and shocks them.' },
  thunder: { name: 'Thunderstorm', el: 'shock', shape: 'storm', level: 12, cost: 700, cd: 10, mult: 1.2, r: 140, strikes: 8, range: 320, shock: 4, text: 'Eight bolts strike enemies in the target area.' },
  staticfield: { name: 'Static Field', el: 'shock', shape: 'field', level: 20, cost: 2200, cd: 14, pct: 0.25, bossPct: 0.04, r: 150, shock: 3, text: 'Strips 25% of the current health of everything around you (4% for bosses).' },
  // poison
  venomdart: { scale: 'agi', name: 'Venom Dart', el: 'poison', shape: 'bolt', level: 4, cost: 100, cd: 0.9, mult: 0.9, range: 320, poison: 1, text: 'A fast dart that adds a stack of poison (up to 5).' },
  plaguecloud: { name: 'Plague Cloud', el: 'poison', shape: 'ground', level: 10, cost: 500, cd: 11, mult: 0.3, r: 105, dur: 5, range: 320, poison: 1, text: 'A choking cloud that keeps poisoning enemies inside.' },
  toxicburst: { scale: 'agi', name: 'Toxic Burst', el: 'poison', shape: 'detonate', level: 19, cost: 2000, cd: 10, mult: 1.4, r: 260, text: 'Every poisoned enemy nearby explodes: more stacks, bigger boom.' },
  // shadow & holy
  shadowbolt: { name: 'Shadow Bolt', el: 'shadow', shape: 'bolt', level: 6, cost: 220, cd: 1.5, mult: 1.4, range: 320, curse: 5, text: 'Curses its target so it deals 25% less damage.' },
  souldrain: { name: 'Soul Drain', el: 'shadow', shape: 'beam', level: 14, cost: 1000, cd: 6, mult: 2.2, range: 260, heal: 0.6, text: 'Rips the life out of one enemy and heals you for 60% of it.' },
  smite: { scale: 'str', name: 'Smite', el: 'holy', shape: 'smite', level: 7, cost: 260, cd: 4, mult: 2.4, r: 55, range: 320, text: 'A pillar of light crashes down on the cursor.' },
  // control
  entangle: { name: 'Entangling Vines', el: 'poison', shape: 'ground', level: 6, cost: 240, cd: 12, mult: 0.2, r: 100, dur: 3, range: 320, root: 2.5, text: 'Vines burst from the ground and HOLD enemies in place.' },
  hex: { scale: 'agi', name: 'Hex of Silence', el: 'shadow', shape: 'bolt', level: 9, cost: 420, cd: 8, mult: 0.8, range: 320, silence: 5, curse: 5, text: 'MUTES its target (no spells) and curses it.' },
  terror: { name: 'Terror', el: 'shadow', shape: 'nova', level: 13, cost: 800, cd: 15, mult: 0.6, r: 130, fear: 3, text: 'A wave of dread: enemies around you FLEE for 3 seconds.' },
  blindinglight: { name: 'Blinding Light', el: 'holy', shape: 'nova', level: 11, cost: 600, cd: 13, mult: 0.8, r: 120, blind: 5, text: 'A flash of light BLINDS enemies around you: they miss half their attacks.' },
  // class signature skills (learned in the class column of the skill tree)
  flamingsword: { scale: 'str', name: 'Flaming Sword', el: 'fire', shape: 'imbue', cls: 'knight', level: 12, cd: 24, dur: 12, mult: 1.3, burn: 0.5, text: 'Your blade bursts into flame for 12 s: +30% damage and every hit burns.' },
  bulwark: { scale: 'str', name: 'Holy Bulwark', el: 'holy', shape: 'shield', cls: 'knight', level: 16, cd: 22, dur: 6, guard: 0.5, text: 'A wall of light blocks 50% of all damage for 6 s.' },
  venomblades: { scale: 'agi', name: 'Venom Blades', el: 'poison', shape: 'imbue', cls: 'ranger', level: 12, cd: 24, dur: 12, mult: 1.2, poison: 1, text: 'Coat your blade in venom for 12 s: +20% damage and every hit poisons.' },
  shadowstep: { scale: 'agi', name: 'Shadow Step', el: 'shadow', shape: 'step', cls: 'ranger', level: 16, cd: 9, range: 230, text: 'Melt into shadow and reappear at the cursor. Your next swing is a guaranteed critical hit.' },
  arcanemissiles: { name: 'Arcane Missiles', el: 'arcane', shape: 'missiles', cls: 'mage', level: 12, cd: 4, mult: 0.9, n: 5, range: 320, text: 'Five homing bolts seek out the nearest enemies.' },
  frostarmor: { name: 'Frost Armor', el: 'frost', shape: 'shield', cls: 'mage', level: 16, cd: 26, dur: 8, guard: 0.3, chillBack: 2, text: 'Ice armor blocks 30% of damage for 8 s and chills anything that hits you.' },
  chains: { name: 'Chains of Light', el: 'holy', shape: 'vortex', self: true, level: 20, cost: 2000, cd: 16, mult: 0.5, r: 160, root: 2, text: 'Golden chains yank every enemy around you to your feet and HOLD them there.' },
  consecrate: { scale: 'str', name: 'Consecration', el: 'holy', shape: 'ground', level: 15, cost: 1200, cd: 14, mult: 0.35, r: 115, dur: 4, self: true, heal: 0.04, text: 'Blesses the ground around you: damages enemies and heals you every tick.' },
  mend: { scale: 'int', name: 'Mending Light', el: 'holy', shape: 'mend', level: 15, cost: 1000, cd: 12, mult: 0.9, pct: 0.1, r: 170, text: 'Warm light heals you and every player around you (inside the arenas: only you and your party).' },
};
export const RUNE_KEYS = Object.keys(RUNES);

// Elements of the player's class skills
export const SKILL_EL = { fireball: 'fire', meteor: 'fire', nova: 'frost', blizzard: 'frost', judgement: 'holy', rally: 'holy', quake: 'earth' };

// mana: every rune costs some (longer cooldowns cost more); class weapon runes scale with
// strength, everything else with intelligence
export const runeScale = (key) => RUNES[key]?.scale || 'int';
export const runeMana = (key) => { const R = RUNES[key]; return R ? (R.mana ?? Math.round(6 + (R.cd || 4) * 1.6)) : 0; };
