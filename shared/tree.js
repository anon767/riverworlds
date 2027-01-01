// The skill tree. 1 skill point per level. Every element is a small tree: a root skill
// that splits into two paths, which meet again at a capstone you can reach from either
// side. Your class tab has its class skills plus a signature path and an aura path.
//
// node: { id, row, col (0 left · 1 middle · 2 right), req: all of these, any: one of these }
import { RUNES } from './elements.js';
import { CLASSES } from './classes.js';

// rune skills can be ranked up to 3: each extra rank +20% damage, -8% cooldown
const rune = (id, row, col, req = [], any = []) => ({ id, row, col, tier: row, req, any, kind: 'rune', rune: id, max: 3, level: RUNES[id].level, name: RUNES[id].name, text: `${RUNES[id].text} Ranks 2–3: +20% ${RUNES[id].shape === 'mend' ? 'healing' : 'damage'} and −8% cooldown each.` });
const passive = (id, row, col, req, any, level, max, name, icon, text) => ({ id, row, col, tier: row, req, any, kind: 'passive', max, level, name, icon, text });

export const BRANCHES = {
  fire: [
    rune('flamebolt', 1, 1),
    passive('kindling', 2, 0, ['flamebolt'], [], 5, 3, 'Kindling', '🪵', 'Your burns deal 25% more damage per rank.'),
    rune('flamenova', 2, 2, ['flamebolt']),
    passive('firemastery', 3, 0, ['kindling'], [], 12, 3, 'Fire Mastery', '🔥', '+8% fire damage per rank (runes, skills and weapons).'),
    rune('inferno', 3, 2, ['flamenova']),
    passive('pyroclasm', 4, 1, [], ['firemastery', 'inferno'], 22, 1, 'Pyroclasm', '🌋', 'Enemies that die while burning explode, scorching everything nearby.'),
  ],
  frost: [
    rune('iceshard', 1, 1),
    passive('deepchill', 2, 0, ['iceshard'], [], 5, 3, 'Deep Chill', '🧊', 'Your chills last 1 second longer per rank.'),
    rune('glacial', 2, 2, ['iceshard']),
    passive('frostmastery', 3, 0, ['deepchill'], [], 12, 3, 'Frost Mastery', '❄️', '+8% frost damage per rank.'),
    rune('frozenorb', 3, 2, ['glacial']),
    passive('shatter', 4, 1, [], ['frostmastery', 'frozenorb'], 22, 1, 'Shatter', '💎', 'Frozen and chilled enemies take 40% more damage from you.'),
    rune('undertow', 4, 2, ['frozenorb']),
  ],
  shock: [
    rune('chainlight', 1, 1),
    passive('conductor', 2, 0, ['chainlight'], [], 7, 3, 'Conductor', '🔗', 'Chain Lightning jumps to 1 more enemy per rank.'),
    rune('thunder', 2, 2, ['chainlight']),
    passive('stormmastery', 3, 0, ['conductor'], [], 14, 3, 'Storm Mastery', '⚡', '+8% lightning damage per rank.'),
    rune('staticfield', 3, 2, ['thunder']),
    passive('overload', 4, 1, [], ['stormmastery', 'staticfield'], 24, 1, 'Overload', '🔋', 'Shocked enemies take 50% more damage instead of 25%.'),
  ],
  poison: [
    rune('venomdart', 1, 1),
    passive('virulence', 2, 0, ['venomdart'], [], 8, 3, 'Virulence', '🦠', 'Poison stacks 1 higher per rank (base 5).'),
    rune('entangle', 2, 2, ['venomdart']),
    passive('toxinmastery', 3, 0, ['virulence'], [], 14, 3, 'Toxin Mastery', '☠️', '+8% poison damage per rank.'),
    rune('plaguecloud', 3, 2, ['entangle']),
    rune('toxicburst', 4, 1, [], ['toxinmastery', 'plaguecloud']),
  ],
  shadow: [
    rune('shadowbolt', 1, 1),
    rune('hex', 2, 0, ['shadowbolt']),
    passive('darkmastery', 2, 2, ['shadowbolt'], [], 11, 3, 'Dark Mastery', '🌑', '+8% shadow damage per rank.'),
    rune('terror', 3, 0, ['hex']),
    rune('souldrain', 3, 2, ['darkmastery']),
    passive('soulharvest', 4, 1, [], ['terror', 'souldrain'], 20, 3, 'Soul Harvest', '👻', 'Every kill heals you for 2% of your health per rank.'),
  ],
  holy: [
    rune('smite', 1, 1),
    rune('blindinglight', 2, 0, ['smite']),
    passive('holymastery', 2, 2, ['smite'], [], 12, 3, 'Holy Mastery', '✨', '+8% holy damage per rank.'),
    rune('consecrate', 3, 0, ['blindinglight']),
    rune('mend', 3, 2, ['holymastery']),
    passive('divineshield', 4, 2, ['mend'], [], 18, 3, 'Divine Shield', '🛡️', 'Block an extra 5% of all damage per rank.'),
    passive('wrath', 5, 1, [], ['consecrate', 'divineshield'], 25, 1, 'Wrath of Heaven', '☀️', 'Smite also strikes two more enemies nearby.'),
    rune('chains', 4, 0, ['consecrate']),
  ],
};
// names of the two paths in each element (left, right)
export const PATHS = {
  fire: ['Embers', 'Wildfire'], frost: ['Bitter Cold', 'Glacier'], shock: ['Conduction', 'Tempest'],
  poison: ['Plague', 'Overgrowth'], shadow: ['Dread', 'Hunger'], holy: ['Radiance', 'Faith'],
};

// Each class can master some elements; everyone can learn rows 1–2 of every element.
export const AFFINITY = { knight: ['holy', 'fire', 'shock'], ranger: ['poison', 'frost', 'shadow'], mage: ['fire', 'frost', 'shock', 'poison', 'shadow'] };
export const OPEN_TIERS = 2;

// class tab: signature skills (right), auras + class passives (middle), class skill ranks (left)
export const CLASS_PASSIVES = {
  knight: [
    rune('flamingsword', 1, 2),
    rune('bulwark', 2, 2, ['flamingsword']),
    passive('k_ironskin', 3, 2, ['bulwark'], [], 12, 3, 'Iron Skin', '🛡️', '+8% max health per rank.'),
    passive('aura_devotion', 2, 1, ['flamingsword'], [], 14, 3, 'Aura of Devotion', '✨', 'Aura: you and party members near you take 6% less damage per rank.'),
    passive('k_fury', 3, 1, ['aura_devotion'], [], 18, 3, 'Battle Fury', '⚔️', '+6% swing speed per rank.'),
    passive('aura_holyfire', 4, 1, [], ['k_fury', 'k_ironskin'], 20, 3, 'Holy Fire', '🔥', 'Aura: enemies near you burn with holy fire (stronger and wider per rank).'),
  ],
  ranger: [
    rune('venomblades', 1, 2),
    rune('shadowstep', 2, 2, ['venomblades']),
    passive('r_eagle', 3, 2, ['shadowstep'], [], 12, 3, 'Eagle Eye', '🦅', '+4% critical chance per rank.'),
    passive('aura_venom', 2, 1, ['venomblades'], [], 14, 3, 'Venom Mist', '☁️', 'Aura: enemies near you are poisoned every 1.5 s (more stacks per rank).'),
    passive('r_deadly', 3, 1, ['aura_venom'], [], 18, 3, 'Deadly Aim', '🎯', '+8% weapon damage per rank.'),
    passive('aura_veil', 4, 1, [], ['r_deadly', 'r_eagle'], 20, 3, 'Shadow Veil', '🌫️', 'Aura: enemies near you are blinded and miss half their attacks (wider per rank).'),
  ],
  mage: [
    rune('arcanemissiles', 1, 2),
    rune('frostarmor', 2, 2, ['arcanemissiles']),
    passive('m_flow', 3, 2, ['frostarmor'], [], 12, 3, 'Arcane Flow', '🔮', 'Rune cooldowns 6% shorter per rank.'),
    passive('aura_static', 2, 1, ['arcanemissiles'], [], 14, 3, 'Static Aura', '⚡', 'Aura: every second a nearby enemy is zapped by lightning (harder per rank).'),
    passive('m_attune', 3, 1, ['aura_static'], [], 18, 3, 'Elemental Attunement', '🌈', '+6% damage with every element per rank.'),
    passive('aura_frost', 4, 1, [], ['m_attune', 'm_flow'], 20, 3, 'Frost Aura', '❄️', 'Aura: enemies near you are chilled (wider per rank).'),
  ],
};

// class tab: ranks on your class skills down the left, then the signature/aura paths
export function classNodes(cls) {
  const C = CLASSES[cls];
  if (!C) return [];
  const skills = C.skills.map((s, i) => ({ id: `cls_${s.key}`, row: i + 1, col: 0, tier: i + 1, req: [], any: [], kind: 'class', skill: i, max: 3, level: s.level, name: s.name, text: `${s.text} Rank 1 learns it; ranks 2–3: +15% damage, −8% cooldown each.` }));
  return [...skills, ...CLASS_PASSIVES[cls].map((n) => ({ ...n, cls }))];
}

export const ALL_NODES = {};
for (const [br, list] of Object.entries(BRANCHES)) for (const n of list) ALL_NODES[n.id] = { ...n, br };
for (const C of Object.values(CLASSES)) C.skills.forEach((s, i) => { ALL_NODES[`cls_${s.key}`] = { id: `cls_${s.key}`, row: i + 1, col: 0, tier: i + 1, req: [], any: [], kind: 'class', skill: i, max: 3, level: s.level, name: s.name, br: 'class' }; });
for (const [cls, list] of Object.entries(CLASS_PASSIVES)) for (const n of list) ALL_NODES[n.id] = { ...n, br: 'class', cls };

export const MASTERY = { fire: 'firemastery', frost: 'frostmastery', shock: 'stormmastery', poison: 'toxinmastery', shadow: 'darkmastery', holy: 'holymastery' };

// what's missing before a node can be learned (null = ok)
export function prereqMissing(tree, n) {
  const missing = (n.req || []).filter((r) => !(tree[r] > 0));
  if (missing.length) return `Learn ${missing.map((r) => ALL_NODES[r].name).join(' and ')} first.`;
  if (n.any?.length && !n.any.some((r) => tree[r] > 0)) return `Learn ${n.any.map((r) => ALL_NODES[r].name).join(' or ')} first.`;
  return null;
}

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
  if (n.br !== 'class' && n.row > OPEN_TIERS && !(AFFINITY[prog.cls] || []).includes(n.br)) {
    const who = Object.entries(AFFINITY).filter(([, els]) => els.includes(n.br)).map(([k]) => CLASSES[k].name).join(' and ');
    return prog.cls ? `Your class can't go this deep into this element (${who} can).` : `Choose a class at level 10 to go deeper (${who} can).`;
  }
  return prereqMissing(tree, n);
}

export const rank = (prog, id) => prog.tree?.[id] || 0;

// aura passives: radius grows with rank
// radii in px (32 px = 1 tile): auras hug their owner rather than covering the screen
// each aura has its own reach: Static picks targets from afar, Devotion must reach the party, Veil only blinds what's right on you
export const AURAS = { aura_static: { el: 'shock', r: 120 }, aura_devotion: { el: 'holy', r: 100 }, aura_frost: { el: 'frost', r: 85 }, aura_venom: { el: 'poison', r: 75 }, aura_holyfire: { el: 'fire', r: 65 }, aura_veil: { el: 'shadow', r: 55 } };
export const auraRadius = (k, rk) => AURAS[k].r + (rk - 1) * 12;
