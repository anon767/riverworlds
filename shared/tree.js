// The skill tree: one column per element plus your class. 1 skill point per level.
// A node needs the node above it in its column (rank 1+) and a minimum level.
import { RUNES } from './elements.js';
import { CLASSES } from './classes.js';

const rune = (id, tier) => ({ id, tier, kind: 'rune', rune: id, max: 1, level: RUNES[id].level, name: RUNES[id].name, text: RUNES[id].text });
const passive = (id, tier, level, max, name, icon, text) => ({ id, tier, kind: 'passive', max, level, name, icon, text });

export const BRANCHES = {
  fire: [
    rune('flamebolt', 1),
    passive('kindling', 2, 5, 3, 'Kindling', '🪵', 'Your burns deal 25% more damage per rank.'),
    rune('flamenova', 3),
    passive('firemastery', 4, 12, 3, 'Fire Mastery', '🔥', '+8% fire damage per rank (runes, skills and weapons).'),
    rune('inferno', 5),
    passive('pyroclasm', 6, 22, 1, 'Pyroclasm', '🌋', 'Enemies that die while burning explode, scorching everything nearby.'),
  ],
  frost: [
    rune('iceshard', 1),
    passive('deepchill', 2, 5, 3, 'Deep Chill', '🧊', 'Your chills last 1 second longer per rank.'),
    rune('glacial', 3),
    passive('frostmastery', 4, 12, 3, 'Frost Mastery', '❄️', '+8% frost damage per rank.'),
    rune('frozenorb', 5),
    passive('shatter', 6, 22, 1, 'Shatter', '💎', 'Frozen and chilled enemies take 40% more damage from you.'),
  ],
  shock: [
    rune('chainlight', 1),
    passive('conductor', 2, 7, 3, 'Conductor', '🔗', 'Chain Lightning jumps to 1 more enemy per rank.'),
    rune('thunder', 3),
    passive('stormmastery', 4, 14, 3, 'Storm Mastery', '⚡', '+8% lightning damage per rank.'),
    rune('staticfield', 5),
    passive('overload', 6, 24, 1, 'Overload', '🔋', 'Shocked enemies take 50% more damage instead of 25%.'),
  ],
  poison: [
    rune('venomdart', 1),
    rune('entangle', 2),
    passive('virulence', 3, 8, 3, 'Virulence', '🦠', 'Poison stacks 1 higher per rank (base 5).'),
    rune('plaguecloud', 4),
    passive('toxinmastery', 5, 14, 3, 'Toxin Mastery', '☠️', '+8% poison damage per rank.'),
    rune('toxicburst', 6),
  ],
  shadow: [
    rune('shadowbolt', 1),
    rune('hex', 2),
    passive('darkmastery', 3, 11, 3, 'Dark Mastery', '🌑', '+8% shadow damage per rank.'),
    rune('terror', 4),
    rune('souldrain', 5),
    passive('soulharvest', 6, 20, 3, 'Soul Harvest', '👻', 'Every kill heals you for 2% of your health per rank.'),
  ],
  holy: [
    rune('smite', 1),
    rune('blindinglight', 2),
    passive('holymastery', 3, 12, 3, 'Holy Mastery', '✨', '+8% holy damage per rank.'),
    rune('consecrate', 4),
    passive('divineshield', 5, 18, 3, 'Divine Shield', '🛡️', 'Block an extra 5% of all damage per rank.'),
    passive('wrath', 6, 25, 1, 'Wrath of Heaven', '☀️', 'Smite also strikes two more enemies nearby.'),
  ],
};

// Each class can master some elements; everyone can learn tiers 1–2 of every element.
export const AFFINITY = { knight: ['holy', 'fire', 'shock'], ranger: ['poison', 'frost', 'shadow'], mage: ['fire', 'frost', 'shock', 'poison', 'shadow'] };
export const OPEN_TIERS = 2;

// class-only passives at the bottom of the class column
export const CLASS_PASSIVES = {
  knight: [
    rune('flamingsword', 5),
    rune('bulwark', 6),
    passive('k_ironskin', 7, 12, 3, 'Iron Skin', '🛡️', '+8% max health per rank.'),
    passive('aura_devotion', 9, 14, 3, 'Aura of Devotion', '✨', 'Aura: you and party members near you take 6% less damage per rank.'),
    passive('aura_holyfire', 10, 20, 3, 'Holy Fire', '🔥', 'Aura: enemies near you burn with holy fire (stronger and wider per rank).'),
    passive('k_fury', 8, 18, 3, 'Battle Fury', '⚔️', '+6% swing speed per rank.'),
  ],
  ranger: [
    rune('venomblades', 5),
    rune('shadowstep', 6),
    passive('r_eagle', 7, 12, 3, 'Eagle Eye', '🦅', '+4% critical chance per rank.'),
    passive('aura_venom', 9, 14, 3, 'Venom Mist', '☁️', 'Aura: enemies near you are poisoned every 1.5 s (more stacks per rank).'),
    passive('aura_veil', 10, 20, 3, 'Shadow Veil', '🌫️', 'Aura: enemies near you are blinded and miss half their attacks (wider per rank).'),
    passive('r_deadly', 8, 18, 3, 'Deadly Aim', '🎯', '+8% weapon damage per rank.'),
  ],
  mage: [
    rune('arcanemissiles', 5),
    rune('frostarmor', 6),
    passive('m_flow', 7, 12, 3, 'Arcane Flow', '🔮', 'Rune cooldowns 6% shorter per rank.'),
    passive('aura_static', 9, 14, 3, 'Static Aura', '⚡', 'Aura: every second a nearby enemy is zapped by lightning (harder per rank).'),
    passive('aura_frost', 10, 20, 3, 'Frost Aura', '❄️', 'Aura: enemies near you are chilled (wider per rank).'),
    passive('m_attune', 8, 18, 3, 'Elemental Attunement', '🌈', '+6% damage with every element per rank.'),
  ],
};

// class column: ranks on your class skills, then the class passives
export function classNodes(cls) {
  const C = CLASSES[cls];
  if (!C) return [];
  const skills = C.skills.map((s, i) => ({ id: `cls_${s.key}`, tier: i + 1, kind: 'class', skill: i, max: 3, level: s.level, name: s.name, text: `${s.text} Each rank: +15% damage, −8% cooldown.` }));
  return [...skills, ...CLASS_PASSIVES[cls].map((n) => ({ ...n, cls }))].sort((a, b) => a.tier - b.tier);
}

export const ALL_NODES = Object.fromEntries(Object.entries(BRANCHES).flatMap(([br, list]) => list.map((n, i) => [n.id, { ...n, br, prev: i ? list[i - 1].id : null }])));
for (const C of Object.values(CLASSES)) C.skills.forEach((s, i) => { ALL_NODES[`cls_${s.key}`] = { id: `cls_${s.key}`, tier: i + 1, kind: 'class', skill: i, max: 3, level: s.level, name: s.name, br: 'class', prev: null }; });
for (const [cls, list] of Object.entries(CLASS_PASSIVES)) for (const n of list) ALL_NODES[n.id] = { ...n, br: 'class', cls, prev: null };

export const MASTERY = { fire: 'firemastery', frost: 'frostmastery', shock: 'stormmastery', poison: 'toxinmastery', shadow: 'darkmastery', holy: 'holymastery' };

// Can this node be raised one rank?
export function canLearn(prog, id) {
  const n = ALL_NODES[id];
  if (!n) return 'Unknown skill.';
  const tree = prog.tree || {};
  if ((prog.sp || 0) < 1) return 'No skill points left. You get one every level.';
  if ((tree[id] || 0) >= n.max) return 'Already maxed.';
  if (prog.level < n.level) return `Needs level ${n.level}.`;
  if (n.kind === 'class' && !id.endsWith(CLASSES[prog.cls]?.skills[n.skill]?.key)) return 'That belongs to another class.';
  if (n.cls && n.cls !== prog.cls) return `Only ${CLASSES[n.cls].name}s can learn that.`;
  if (n.br !== 'class' && n.tier > OPEN_TIERS && !(AFFINITY[prog.cls] || []).includes(n.br)) {
    const who = Object.entries(AFFINITY).filter(([, els]) => els.includes(n.br)).map(([k]) => CLASSES[k].name).join(' and ');
    return prog.cls ? `Your class can't go this deep into this element (${who} can).` : `Choose a class at level 10 to go deeper (${who} can).`;
  }
  if (n.prev && !(tree[n.prev] > 0)) return `Learn ${ALL_NODES[n.prev].name} first.`;
  return null;
}

export const rank = (prog, id) => prog.tree?.[id] || 0;

// aura passives: radius grows with rank
export const AURAS = { aura_devotion: { el: 'holy', r: 150 }, aura_holyfire: { el: 'fire', r: 90 }, aura_venom: { el: 'poison', r: 95 }, aura_veil: { el: 'shadow', r: 95 }, aura_static: { el: 'shock', r: 150 }, aura_frost: { el: 'frost', r: 100 } };
export const auraRadius = (k, rk) => AURAS[k].r + (rk - 1) * 18;
