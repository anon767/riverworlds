// Monster regions: each named place on the map (shared/bosses.js zoneAt: 8 directions × 4 rings
// around Riverhub) belongs to one family of creatures, so goblins live here, beetles there and
// spiders over there. Near a border the neighbouring family mixes in a little.
import { RINGS, BOSSES } from './bosses.js';

// who lives in each family (a creature can belong to several)
export const FAMILIES = {
  wilds: ['slime', 'bee', 'bat', 'snake', 'worm', 'flower', 'rat', 'shroom', 'bombslime', 'eyeball', 'pumpking', 'brood'],
  bog: ['slime', 'brood', 'bombslime', 'sandworm', 'snake', 'worm', 'shroom', 'rat', 'bat'],
  goblins: ['goblin', 'goblin_runt', 'goblin_slinger', 'goblin_sapper', 'goblin_brute', 'shaman', 'gobarcher', 'mender', 'rat', 'orc', 'spearthrower', 'drummer', 'warlock', 'troll', 'witchdoctor'],
  insects: ['bee', 'beetle_fire', 'beetle_poison', 'beetle_ice', 'beetle_black', 'spitter', 'sandworm', 'centipede', 'rat'],
  spiders: ['spider', 'spider_blood', 'spider_venom', 'arachne', 'centipede', 'brood', 'grue', 'shroom', 'bat'],
  undead: ['skeleton', 'skelarcher', 'zombie', 'ghost', 'necro', 'bonepriest', 'fallenwarrior', 'deathknight', 'lich', 'vampire', 'eyeball', 'grue', 'wisp'],
  beasts: ['boar', 'wolfman', 'werewolf', 'bear', 'lion', 'crossbow', 'rat', 'snake'],
  marsh: ['lizard', 'slinger', 'snake', 'sandworm', 'spitter', 'beetle_poison', 'worm', 'shroom', 'witch'],
  demons: ['fireeye', 'portal', 'imp_red', 'warlock', 'priest', 'beetle_fire', 'bombslime', 'golem'],
  frost: ['imp_blue', 'witch', 'frostarcher', 'icegolem', 'polarbear', 'beetle_ice', 'wisp', 'ghost'],
  warband: ['minotaur', 'troll', 'witchdoctor', 'orc', 'orc_berserker', 'spearthrower', 'drummer', 'crossbow', 'golem'],
  // factions in matching gear: out by day as well as by night
  warcamp: ['goblin', 'goblin_runt', 'goblin_slinger', 'goblin_sapper', 'goblin_raider', 'goblin_shield', 'goblin_brute', 'goblin_warchief', 'gobarcher', 'shaman', 'mender'],
  legion: ['skel_legionary', 'skel_centurion', 'legion_archer', 'bonepriest', 'skeleton', 'skelarcher', 'fallenwarrior'],
  bandits: ['bandit', 'bandit_captain', 'crossbow', 'boar', 'rat', 'snake'],
  raiders: ['frost_raider', 'raider_archer', 'polarbear', 'icegolem', 'wisp'],
  lizards: ['lizard', 'lizard_guard', 'slinger', 'snake', 'sandworm', 'spitter'],
  any: ['mimic', 'drowned'], // anywhere (the Mimic is rare; the Drowned only climb out near water)
};

// family of each region: each named place (RINGS[ring].names[sector], sectors N, NE, E, SE, S, SW, W, NW)
// is split into two halves, so there are 16 regions per ring (clockwise from due north)
const ZONE_FAMILY = [
  Array(16).fill('wilds'),
  ['spiders', 'bandits', 'insects', 'insects', 'marsh', 'lizards', 'beasts', 'bandits', 'bog', 'bog', 'spiders', 'warcamp', 'undead', 'undead', 'goblins', 'warcamp'], // Whispering Pines … Greywatch Downs
  ['warband', 'legion', 'demons', 'warcamp', 'beasts', 'bandits', 'undead', 'legion', 'marsh', 'lizards', 'warcamp', 'goblins', 'insects', 'bandits', 'frost', 'raiders'], // The Broken Labyrinth … Frostbarrow
  ['frost', 'raiders', 'warband', 'warband', 'insects', 'bandits', 'demons', 'demons', 'beasts', 'legion', 'marsh', 'lizards', 'spiders', 'legion', 'undead', 'raiders'], // The Northern Reach … Ravenreach
];
const SLICES = 16;
const BLEND = 14; // tiles either side of a border where the neighbours mix
// around each world boss's lair, its own kind live (Vespa's bees, Gloop's slimes, Grubnak's goblins…)
const LAIR_FAMILY = { gloop: 'bog', vespa: 'insects', grubnak: 'goblins', asterion: 'warband', mordrek: 'undead', bellwraith: 'undead', thornmother: 'spiders', kragg: 'frost', umbra: 'demons', ignivar: 'demons' };
const LAIR_R = 40;

function place(tx, ty) {
  const d = Math.hypot(tx, ty);
  const a = (Math.atan2(tx, -ty) + Math.PI * 2) % (Math.PI * 2); // 0 = north, clockwise
  // slices 2k and 2k+1 are the two halves of named place k (which is centred on k × 45°)
  const sector = Math.floor(((a + Math.PI * 2 / SLICES) % (Math.PI * 2)) / (Math.PI * 2 / SLICES)) % SLICES;
  const ring = RINGS.findIndex((r) => d < r.max);
  return { d, a, sector, ring };
}

// the family whose creatures spawn at (tx, ty); r in [0, 1) decides the blend near borders
export function familyAt(tx, ty, r = Math.random()) {
  for (const [k, fam] of Object.entries(LAIR_FAMILY)) {
    const b = BOSSES[k];
    if (b) { const dl = Math.hypot(tx - b.lair[0], ty - b.lair[1]); if (dl < LAIR_R - BLEND || (dl < LAIR_R && r < 0.6)) return fam; }
  }
  const { d, a, sector, ring } = place(tx, ty);
  let s = sector, g = ring;
  // near a sector edge: sometimes the neighbour
  const W = Math.PI * 2 / SLICES;
  const off = a - (sector - 0.5) * W; // signed angle from the region's centre line
  const wrapped = Math.atan2(Math.sin(off), Math.cos(off));
  const toEdge = (W / 2 - Math.abs(wrapped)) * d;
  if (toEdge < BLEND && r < 0.35 * (1 - toEdge / BLEND)) s = (sector + (wrapped > 0 ? 1 : SLICES - 1)) % SLICES;
  // near a ring edge: sometimes the next ring in or out
  const inner = ring > 0 ? RINGS[ring - 1].max : 0, outer = RINGS[ring].max;
  const r2 = (r * 7.31) % 1;
  if (d - inner < BLEND && ring > 0 && r2 < 0.35 * (1 - (d - inner) / BLEND)) g = ring - 1;
  else if (outer - d < BLEND && ring < RINGS.length - 1 && r2 < 0.35 * (1 - (outer - d) / BLEND)) g = ring + 1;
  return ZONE_FAMILY[g][s];
}

// creature kind → the families it belongs to
export const FAMILY_OF = {};
for (const [f, kinds] of Object.entries(FAMILIES)) for (const k of kinds) (FAMILY_OF[k] ||= new Set()).add(f);
export const inFamily = (kind, fam) => FAMILY_OF[kind]?.has(fam) || FAMILY_OF[kind]?.has('any');
