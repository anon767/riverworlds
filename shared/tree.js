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

// class column: ranks on your class skills
export function classNodes(cls) {
  const C = CLASSES[cls];
  if (!C) return [];
  return C.skills.map((s, i) => ({ id: `cls_${s.key}`, tier: i + 1, kind: 'class', skill: i, max: 3, level: s.level, name: s.name, text: `${s.text} Each rank: +15% damage, −8% cooldown.` }));
}

export const ALL_NODES = Object.fromEntries(Object.entries(BRANCHES).flatMap(([br, list]) => list.map((n, i) => [n.id, { ...n, br, prev: i ? list[i - 1].id : null }])));
for (const C of Object.values(CLASSES)) C.skills.forEach((s, i) => { ALL_NODES[`cls_${s.key}`] = { id: `cls_${s.key}`, tier: i + 1, kind: 'class', skill: i, max: 3, level: s.level, name: s.name, br: 'class', prev: null }; });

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
  if (n.prev && !(tree[n.prev] > 0)) return `Learn ${ALL_NODES[n.prev].name} first.`;
  return null;
}

export const rank = (prog, id) => prog.tree?.[id] || 0;
