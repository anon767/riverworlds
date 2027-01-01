// Items, attributes and the origin questionnaire. Pure data + helpers shared by
// server (authoritative) and client (tooltips, character sheet).
import { maxHpFor, swordDamage, WARDROBE_ITEMS } from './catalog.js';
import { CLASSES } from './classes.js';

// ---- attributes -------------------------------------------------------------
export const ATTRS = {
  str: { name: 'Strength', desc: 'More sword damage and stronger strength skills per point (grows with level)' },
  agi: { name: 'Agility', desc: 'Faster swings, +0.8% crit per point, stronger agility skills (darts, poisons, hexes)' },
  vit: { name: 'Vitality', desc: '+9 max HP and faster healing per point' },
  luk: { name: 'Luck', desc: 'More crits, coins and loot' },
  int: { name: 'Intelligence', desc: 'More spell damage, +8 max mana and faster mana per point' },
};
export const ATTR_KEYS = Object.keys(ATTRS);

export const RARITIES = [
  { key: 'common', name: 'Common', color: '#e8e4da', text: '#5a4a40', mult: 1, affixes: 0, value: 1 },
  { key: 'uncommon', name: 'Uncommon', color: '#5fe06a', text: '#2a8a36', mult: 1.25, affixes: 1, value: 2.5 },
  { key: 'rare', name: 'Rare', color: '#4fa8ff', text: '#2a6fc4', mult: 1.55, affixes: 2, value: 6 },
  { key: 'epic', name: 'Epic', color: '#c37bff', text: '#8a36cf', mult: 1.9, affixes: 3, value: 15 },
  { key: 'legendary', name: 'Legendary', color: '#ffb02e', text: '#c86e00', mult: 2.4, affixes: 4, value: 40 },
];

// Equipment slots. Clothing/weapon slots change how you look.
export const SLOTS = ['weapon', 'offhand', 'hat', 'torso', 'legs', 'feet', 'charm', 'ring', 'amulet'];
export const SLOT_NAMES = { weapon: 'Weapon', offhand: 'Off-hand', hat: 'Head', torso: 'Top', legs: 'Bottoms', feet: 'Shoes', charm: 'Charm', ring: 'Ring', amulet: 'Amulet' };

const CLOTH_COLORS = ['white', 'brown', 'leather', 'walnut', 'yellow', 'tan', 'orange', 'rose', 'maroon', 'red', 'pink', 'lavender', 'purple', 'blue', 'navy', 'teal', 'sky', 'forest', 'green', 'gray', 'black', 'charcoal'];

// Item bases. `ward` = wardrobe key for visible gear; `metal` recolours swords/plate.
export const BASES = {
  // weapons (one sword model, eight metals)
  copper_sword: { slot: 'weapon', name: 'Copper Sword', ward: 'sword', metal: 'copper', dmg: 3, speed: 1.05, req: 1, value: 8, weight: 6 },
  bronze_sword: { slot: 'weapon', name: 'Bronze Sword', ward: 'sword', metal: 'bronze', dmg: 6, speed: 1, req: 3, value: 30, weight: 5 },
  iron_sword: { slot: 'weapon', name: 'Iron Sword', ward: 'sword', metal: 'iron', dmg: 10, speed: 1, req: 6, value: 80, weight: 4 },
  ceramic_blade: { slot: 'weapon', name: 'Ceramic Blade', ward: 'sword', metal: 'ceramic', dmg: 9, speed: 1.2, req: 8, value: 120, weight: 2 },
  steel_sword: { slot: 'weapon', name: 'Steel Sword', ward: 'sword', metal: 'steel', dmg: 15, speed: 1, req: 10, value: 200, weight: 3 },
  brass_saber: { slot: 'weapon', name: 'Brass Saber', ward: 'sword', metal: 'brass', dmg: 13, speed: 1.15, crit: 4, req: 12, value: 260, weight: 2 },
  silver_sword: { slot: 'weapon', name: 'Silver Sword', ward: 'sword', metal: 'silver', dmg: 19, speed: 1.05, crit: 5, req: 15, value: 420, weight: 1.5 },
  gold_sword: { slot: 'weapon', name: 'Golden Sword', ward: 'sword', metal: 'gold', dmg: 22, speed: 0.95, coin: 15, req: 18, value: 700, weight: 1 },
  // late-game blades (level 20–40)
  runed_sword: { slot: 'weapon', name: 'Runed Steel Sword', ward: 'sword', metal: 'steel', dmg: 26, speed: 1.05, crit: 3, req: 21, value: 900, weight: 1.2 },
  sunforged_sword: { slot: 'weapon', name: 'Sunforged Sword', ward: 'sword', metal: 'gold', dmg: 31, speed: 1, str: 2, req: 26, value: 1400, weight: 1 },
  starsteel_blade: { slot: 'weapon', name: 'Starsteel Blade', ward: 'sword', metal: 'ceramic', dmg: 35, speed: 1.15, crit: 5, req: 31, value: 2100, weight: 0.9 },
  moonsilver_sword: { slot: 'weapon', name: 'Moonsilver Sword', ward: 'sword', metal: 'silver', dmg: 40, speed: 1.05, crit: 6, req: 35, value: 2900, weight: 0.8 },
  kingsblade: { slot: 'weapon', name: 'Kingsblade', ward: 'sword', metal: 'gold', dmg: 46, speed: 1, str: 3, coin: 10, req: 38, value: 3800, weight: 0.6 },
  // ---- weapon families: each has its own trade-off ----
  // maces: slow, heavy, chance to stun
  iron_mace: { slot: 'weapon', name: 'Iron Mace', ward: 'mace', family: 'mace', dmg: 8, speed: 0.8, stun: 12, req: 3, value: 40, weight: 4 },
  flanged_mace: { slot: 'weapon', name: 'Flanged Mace', ward: 'mace', family: 'mace', dmg: 17, speed: 0.8, stun: 14, req: 11, value: 260, weight: 3 },
  morningstar: { slot: 'weapon', name: 'Morningstar', ward: 'mace', family: 'mace', dmg: 30, speed: 0.78, stun: 16, req: 21, value: 1000, weight: 2 },
  heavenfall: { slot: 'weapon', name: 'Heavenfall', ward: 'mace', family: 'mace', dmg: 47, speed: 0.76, stun: 18, str: 3, req: 33, value: 2800, weight: 1 },
  // war axes: big crits
  bearded_axe: { slot: 'weapon', name: 'Bearded Axe', ward: 'axe', family: 'axe', dmg: 8, speed: 0.88, crit: 8, req: 4, value: 50, weight: 4 },
  war_axe: { slot: 'weapon', name: 'War Axe', ward: 'axe', family: 'axe', dmg: 16, speed: 0.88, crit: 10, req: 12, value: 280, weight: 3 },
  executioner: { slot: 'weapon', name: 'Executioner', ward: 'axe', family: 'axe', dmg: 29, speed: 0.86, crit: 12, req: 22, value: 1050, weight: 2 },
  worldsplitter: { slot: 'weapon', name: 'Worldsplitter', ward: 'axe', family: 'axe', dmg: 44, speed: 0.85, crit: 15, req: 34, value: 2900, weight: 1 },
  // spears: two-handed, long reach
  copper_spear: { slot: 'weapon', name: 'Copper Spear', ward: 'spear', family: 'spear', metal: 'copper', twoHanded: true, reach: 30, dmg: 5, speed: 0.95, req: 2, value: 20, weight: 4 },
  bronze_spear: { slot: 'weapon', name: 'Bronze Spear', ward: 'spear', family: 'spear', metal: 'bronze', twoHanded: true, reach: 30, dmg: 9, speed: 0.95, req: 7, value: 120, weight: 3 },
  steel_spear: { slot: 'weapon', name: 'Steel Spear', ward: 'spear', family: 'spear', metal: 'steel', twoHanded: true, reach: 34, dmg: 18, speed: 0.95, req: 15, value: 420, weight: 2 },
  gold_spear: { slot: 'weapon', name: 'Golden Spear', ward: 'spear', family: 'spear', metal: 'gold', twoHanded: true, reach: 38, dmg: 33, speed: 0.95, req: 28, value: 1800, weight: 1 },
  // staffs: two-handed, weak swings, big skill damage
  oak_staff: { slot: 'weapon', name: 'Oak Staff', ward: 'staff', family: 'staff', twoHanded: true, dmg: 2, speed: 0.9, skill: 20, req: 3, value: 45, weight: 3 },
  sage_staff: { slot: 'weapon', name: 'Sage\u2019s Staff', ward: 'staff', family: 'staff', twoHanded: true, dmg: 6, speed: 0.9, skill: 35, req: 12, value: 320, weight: 2 },
  archmage_staff: { slot: 'weapon', name: 'Archmage\u2019s Staff', ward: 'staff', family: 'staff', twoHanded: true, dmg: 12, speed: 0.9, skill: 55, luk: 2, req: 25, value: 1500, weight: 1 },
  // wands: quick and light, some skill damage
  twig_wand: { slot: 'weapon', name: 'Twig Wand', ward: 'wand', family: 'wand', dmg: 2, speed: 1.3, skill: 10, req: 2, value: 30, weight: 3 },
  bone_wand: { slot: 'weapon', name: 'Bone Wand', ward: 'wand', family: 'wand', dmg: 5, speed: 1.3, skill: 18, crit: 4, req: 11, value: 260, weight: 2 },
  star_wand: { slot: 'weapon', name: 'Starwand', ward: 'wand', family: 'wand', dmg: 10, speed: 1.3, skill: 30, crit: 6, req: 24, value: 1300, weight: 1 },
  // shields (off-hand): lots of defence, but slower swings and less damage
  round_shield: { slot: 'offhand', name: 'Round Shield', ward: 'shield_round', family: 'shield', def: 6, hp: 15, speedPct: -12, dmgPct: -10, req: 2, value: 30, weight: 4 },
  kite_shield: { slot: 'offhand', name: 'Kite Shield', ward: 'shield_kite', family: 'shield', def: 12, hp: 35, speedPct: -14, dmgPct: -10, req: 10, value: 260, weight: 3 },
  tower_shield: { slot: 'offhand', name: 'Bulwark Shield', ward: 'shield_kite', family: 'shield', def: 22, hp: 70, speedPct: -18, dmgPct: -12, vit: 2, req: 22, value: 1100, weight: 2 },
  // helmets anyone can wear (class headgear is stronger at the same level)
  mail_coif: { slot: 'hat', name: 'Mail Coif', ward: 'mailcoif', metal: 'iron', def: 2, hp: 5, req: 3, value: 30, weight: 4 },
  kettle_hat: { slot: 'hat', name: 'Kettle Hat', ward: 'kettle', def: 3, hp: 10, req: 6, value: 70, weight: 4 },
  nasal_helm: { slot: 'hat', name: 'Nasal Helm', ward: 'nasal', metal: 'iron', def: 4, hp: 12, req: 9, value: 140, weight: 3 },
  norman_helm: { slot: 'hat', name: 'Norman Helm', ward: 'norman', metal: 'steel', def: 6, hp: 18, req: 14, value: 300, weight: 3 },
  horned_helm: { slot: 'hat', name: 'Horned Helm', ward: 'horned', metal: 'bronze', def: 6, hp: 15, str: 2, req: 18, value: 480, weight: 2 },
  viking_helm: { slot: 'hat', name: 'Viking Helm', ward: 'viking', def: 8, hp: 25, vit: 1, req: 22, value: 800, weight: 2 },
  silver_armet: { slot: 'hat', name: 'Silver Armet', ward: 'armet', metal: 'silver', def: 11, hp: 40, req: 28, value: 1500, weight: 1.5 },
  golden_armet: { slot: 'hat', name: 'Golden Armet', ward: 'armet', metal: 'gold', def: 15, hp: 55, luk: 2, req: 36, value: 3000, weight: 1 },
  // tops
  shirt: { slot: 'torso', name: 'Linen Shirt', ward: 'longsleeve', cloth: true, def: 1, req: 1, value: 6, weight: 6 },
  tshirt: { slot: 'torso', name: 'T-shirt', ward: 'tshirt', cloth: true, def: 1, req: 1, value: 6, weight: 5 },
  cardigan: { slot: 'torso', name: 'Cardigan', ward: 'cardigan', cloth: true, def: 2, hp: 5, req: 2, value: 20, weight: 4 },
  vest: { slot: 'torso', name: 'Sleeveless Tunic', ward: 'sleeveless', cloth: true, def: 1, agi: 1, req: 2, value: 18, weight: 4 },
  // class-exclusive gear (cls): only that class can equip it, and it only drops for them
  plate_bronze: { slot: 'torso', name: 'Bronze Plate', ward: 'plate', metal: 'bronze', cls: 'knight', def: 9, hp: 20, req: 10, value: 160, weight: 3 },
  plate_iron: { slot: 'torso', name: 'Iron Plate', ward: 'plate', metal: 'iron', cls: 'knight', def: 13, hp: 30, req: 14, value: 320, weight: 2 },
  plate_gold: { slot: 'torso', name: 'Golden Plate', ward: 'plate', metal: 'gold', cls: 'knight', def: 18, hp: 40, luk: 2, req: 19, value: 650, weight: 1 },
  helm_iron: { slot: 'hat', name: 'Iron Barbuta', ward: 'helm', metal: 'iron', cls: 'knight', def: 4, hp: 10, req: 10, value: 140, weight: 3 },
  helm_gold: { slot: 'hat', name: 'Golden Barbuta', ward: 'helm', metal: 'gold', cls: 'knight', def: 7, hp: 20, vit: 1, req: 17, value: 480, weight: 1 },
  leather: { slot: 'torso', name: 'Leather Armour', ward: 'leather', cls: 'ranger', def: 6, agi: 1, req: 10, value: 150, weight: 3 },
  leather_shadow: { slot: 'torso', name: 'Shadow Leather', ward: 'leather', cls: 'ranger', def: 10, agi: 2, crit: 4, req: 16, value: 420, weight: 1.5 },
  hood: { slot: 'hat', name: 'Ranger Hood', ward: 'hood', cloth: true, cls: 'ranger', def: 2, crit: 3, req: 10, value: 120, weight: 3 },
  hood_hunter: { slot: 'hat', name: 'Hunter\u2019s Hood', ward: 'hood', cloth: true, cls: 'ranger', def: 4, crit: 6, agi: 1, req: 17, value: 420, weight: 1 },
  robe: { slot: 'torso', name: 'Spellwoven Robe', ward: 'cardigan', cloth: true, cls: 'mage', def: 3, hp: 10, skill: 8, req: 10, value: 150, weight: 3 },
  robe_star: { slot: 'torso', name: 'Starwoven Robe', ward: 'cardigan', cloth: true, cls: 'mage', def: 6, hp: 20, skill: 16, req: 16, value: 440, weight: 1.5 },
  wizard_hat: { slot: 'hat', name: 'Wizard Hat', ward: 'wizard', cls: 'mage', skill: 10, req: 10, value: 140, weight: 3 },
  archmage_hat: { slot: 'hat', name: 'Archmage Hat', ward: 'wizard', cls: 'mage', skill: 18, luk: 2, req: 18, value: 500, weight: 1 },
  silk_tunic: { slot: 'torso', name: 'Silk Tunic', ward: 'tshirt', cloth: true, def: 6, hp: 25, agi: 1, req: 18, value: 500, weight: 2 },
  enchanted_coat: { slot: 'torso', name: 'Enchanted Coat', ward: 'cardigan', cloth: true, def: 10, hp: 45, luk: 2, req: 28, value: 1300, weight: 1.5 },
  wyrmscale_vest: { slot: 'torso', name: 'Wyrmscale Vest', ward: 'sleeveless', cloth: true, def: 14, hp: 70, vit: 2, req: 36, value: 2600, weight: 1 },
  plate_silver: { slot: 'torso', name: 'Moonsilver Plate', ward: 'plate', metal: 'silver', cls: 'knight', def: 26, hp: 75, vit: 2, req: 27, value: 1600, weight: 1 },
  plate_ceramic: { slot: 'torso', name: 'Starforged Plate', ward: 'plate', metal: 'ceramic', cls: 'knight', def: 34, hp: 110, str: 3, req: 35, value: 3200, weight: 0.6 },
  helm_silver: { slot: 'hat', name: 'Moonsilver Barbuta', ward: 'helm', metal: 'silver', cls: 'knight', def: 11, hp: 35, vit: 2, req: 27, value: 1200, weight: 1 },
  leather_wyrm: { slot: 'torso', name: 'Wyrmhide Leather', ward: 'leather', cls: 'ranger', def: 16, agi: 3, crit: 7, req: 27, value: 1600, weight: 1 },
  leather_night: { slot: 'torso', name: 'Nightstalker Leather', ward: 'leather', cls: 'ranger', def: 22, agi: 4, crit: 10, req: 35, value: 3200, weight: 0.6 },
  hood_wyrm: { slot: 'hat', name: 'Wyrmhide Hood', ward: 'hood', cloth: true, cls: 'ranger', def: 7, crit: 9, agi: 2, req: 28, value: 1200, weight: 1 },
  robe_astral: { slot: 'torso', name: 'Astral Robe', ward: 'cardigan', cloth: true, cls: 'mage', def: 10, hp: 35, skill: 26, req: 27, value: 1600, weight: 1 },
  robe_void: { slot: 'torso', name: 'Robe of the Void', ward: 'cardigan', cloth: true, cls: 'mage', def: 14, hp: 50, skill: 36, req: 35, value: 3200, weight: 0.6 },
  astral_hat: { slot: 'hat', name: 'Astral Hat', ward: 'wizard', cls: 'mage', skill: 28, luk: 3, req: 28, value: 1200, weight: 1 },
  // bottoms
  pants: { slot: 'legs', name: 'Pants', ward: 'pants', cloth: true, def: 1, req: 1, value: 5, weight: 6 },
  cuffed: { slot: 'legs', name: 'Cuffed Trousers', ward: 'cuffed', cloth: true, def: 2, req: 2, value: 15, weight: 4 },
  pantaloons: { slot: 'legs', name: 'Pantaloons', ward: 'pantaloons', cloth: true, def: 2, agi: 1, req: 4, value: 30, weight: 3 },
  skirt: { slot: 'legs', name: 'Skirt', ward: 'skirt', cloth: true, def: 1, luk: 1, req: 2, value: 15, weight: 4 },
  runed_trousers: { slot: 'legs', name: 'Runed Trousers', ward: 'cuffed', cloth: true, def: 6, vit: 1, req: 18, value: 450, weight: 2 },
  royal_pantaloons: { slot: 'legs', name: 'Royal Pantaloons', ward: 'pantaloons', cloth: true, def: 10, agi: 2, hp: 20, req: 30, value: 1300, weight: 1.2 },
  // shoes
  shoes: { slot: 'feet', name: 'Shoes', ward: 'shoes', cloth: true, def: 1, req: 1, value: 5, weight: 6 },
  boots: { slot: 'feet', name: 'Boots', ward: 'boots', cloth: true, def: 2, vit: 1, req: 3, value: 25, weight: 4 },
  swift_boots: { slot: 'feet', name: 'Swiftstep Boots', ward: 'boots', cloth: true, def: 5, agi: 2, req: 18, value: 450, weight: 2 },
  wyrmhide_boots: { slot: 'feet', name: 'Wyrmhide Boots', ward: 'boots', cloth: true, def: 9, vit: 2, agi: 1, req: 30, value: 1300, weight: 1.2 },
  // charms, rings, amulets (no visual)
  starfall_charm: { slot: 'charm', name: 'Starfall Shard', icon: 'ember', gem: '#9fe6ff', dmgPct: 14, crit: 4, req: 26, value: 1500, weight: 1 },
  diamond_ring: { slot: 'ring', name: 'Diamond Ring', icon: 'ring', gem: '#e8fbff', crit: 6, luk: 3, req: 20, value: 900, weight: 1 },
  dragon_amulet: { slot: 'amulet', name: 'Dragon Amulet', icon: 'amulet', gem: '#ff7a3c', hp: 80, str: 3, dmgPct: 8, req: 30, value: 2200, weight: 0.8 },
  clover: { slot: 'charm', name: 'Four-leaf Clover', icon: 'clover', luk: 2, req: 1, value: 25, weight: 3 },
  rabbit_foot: { slot: 'charm', name: "Rabbit's Foot", icon: 'foot', crit: 4, req: 4, value: 60, weight: 2 },
  owl_feather: { slot: 'charm', name: 'Owl Feather', icon: 'feather', xp: 8, req: 3, value: 70, weight: 2 },
  ember_stone: { slot: 'charm', name: 'Ember Stone', icon: 'ember', dmgPct: 8, req: 8, value: 150, weight: 1.5 },
  copper_ring: { slot: 'ring', name: 'Copper Ring', icon: 'ring', gem: '#d08a4a', str: 1, req: 1, value: 20, weight: 4 },
  jade_ring: { slot: 'ring', name: 'Jade Ring', icon: 'ring', gem: '#4fd08a', agi: 2, req: 4, value: 70, weight: 3 },
  ruby_ring: { slot: 'ring', name: 'Ruby Ring', icon: 'ring', gem: '#ff4f5f', dmgPct: 6, str: 1, req: 7, value: 160, weight: 2 },
  sapphire_ring: { slot: 'ring', name: 'Sapphire Ring', icon: 'ring', gem: '#4f8bff', hp: 25, vit: 1, req: 9, value: 200, weight: 1.5 },
  bone_amulet: { slot: 'amulet', name: 'Bone Amulet', icon: 'amulet', gem: '#efe6d0', vit: 2, req: 2, value: 35, weight: 3 },
  crystal_pendant: { slot: 'amulet', name: 'Crystal Pendant', icon: 'amulet', gem: '#7fe7ff', regen: 30, hp: 10, req: 5, value: 110, weight: 2 },
  golden_locket: { slot: 'amulet', name: 'Golden Locket', icon: 'amulet', gem: '#ffd23f', xp: 10, coin: 10, req: 10, value: 260, weight: 1 },
  // boss uniques: never random, only from their boss (always legendary)
  royal_jelly: { slot: 'charm', name: 'Royal Jelly', icon: 'ember', gem: '#7cff8a', unique: 'gloop', regen: 40, hp: 30, vit: 2, req: 6, value: 700, weight: 0 },
  queens_stinger: { slot: 'ring', name: 'Queen\u2019s Stinger', icon: 'ring', gem: '#ffd23f', unique: 'vespa', crit: 8, agi: 3, req: 10, value: 1100, weight: 0 },
  warchief_cleaver: { el: 'fire', slot: 'weapon', name: 'Warchief\u2019s Cleaver', ward: 'sword', metal: 'brass', unique: 'grubnak', dmg: 20, speed: 0.95, str: 3, req: 14, value: 1600, weight: 0 },
  labyrinth_heart: { slot: 'amulet', name: 'Heart of the Labyrinth', icon: 'amulet', gem: '#ff4f5f', unique: 'asterion', hp: 60, def: 6, str: 3, req: 20, value: 2600, weight: 0 },
  phylactery: { slot: 'charm', name: 'Mordrek\u2019s Phylactery', icon: 'ember', gem: '#b48cff', unique: 'mordrek', skill: 25, xp: 12, req: 25, value: 3600, weight: 0 },
  bellringers_edge: { el: 'holy', slot: 'weapon', name: 'Bellringer\u2019s Edge', ward: 'sword', metal: 'gold', unique: 'bellwraith', dmg: 32, crit: 8, xp: 15, req: 30, value: 6000, weight: 0 },
  thornheart: { slot: 'charm', name: 'Thornheart', icon: 'ember', gem: '#4fd08a', unique: 'thornmother', dmgPct: 18, regen: 50, hp: 60, req: 34, value: 8000, weight: 0 },
  kragg_knuckle: { slot: 'ring', name: 'Kragg\u2019s Frozen Knuckle', icon: 'ring', gem: '#7fe7ff', unique: 'kragg', str: 6, hp: 100, def: 8, req: 37, value: 10000, weight: 0 },
  wyrmscale: { slot: 'amulet', name: 'Wyrmscale Amulet', icon: 'amulet', gem: '#ff6a3a', unique: 'ignivar', hp: 80, def: 7, str: 4, dmgPct: 8, req: 28, value: 5000, weight: 0 },
  nightfall: { el: 'shadow', slot: 'weapon', name: 'Nightfall', ward: 'sword', metal: 'ceramic', unique: 'umbra', dmg: 52, crit: 10, skill: 20, speed: 1.1, req: 40, value: 20000, weight: 0 },
  // consumables
  rune: { slot: 'use', name: 'Tome of Insight', icon: 'tome', req: 1, value: 120, weight: 0 },
  // super rare: inscribe into a weapon at Ysolde the Runesmith
  elrune: { slot: 'use', name: 'Elemental Rune', icon: 'elrune', req: 1, value: 2500, weight: 0 },
  potion: { slot: 'use', name: 'Health Potion', icon: 'potion', gem: '#ff5d6c', heal: 0.5, req: 1, value: 15, weight: 0, stack: true },
  mpotion: { slot: 'use', name: 'Mana Potion', icon: 'potion', gem: '#5d8cff', mana: 0.5, req: 1, value: 15, weight: 0, stack: true },
  tonic: { slot: 'use', name: 'XP Tonic', icon: 'potion', gem: '#9fe6ff', buff: 'xp', req: 1, value: 60, weight: 0, stack: true },
};

// Affixes added by rarity: [stat, base amount, name prefix]
const AFFIXES = [['str', 1, 'Mighty'], ['agi', 1, 'Swift'], ['vit', 1, 'Sturdy'], ['luk', 1, 'Lucky'], ['crit', 2, 'Keen'], ['hp', 8, 'Hale'], ['xp', 4, 'Wise'], ['coin', 5, 'Gilded'], ['fireRes', 6, 'Fireproof'], ['frostRes', 6, 'Fur-lined'], ['shockRes', 6, 'Grounded'], ['poisonRes', 6, 'Antivenom'], ['shadowRes', 6, 'Hallowed'], ['int', 1, 'Clever'], ['mana', 8, 'Arcane']];
export const WEAPON_EL = { fire: 'of Embers', frost: 'of Frost', shock: 'of Storms', poison: 'of Venom', shadow: 'of Shadows', holy: 'of Light' };
const STAT_KEYS = ['dmg', 'def', 'hp', 'mana', 'str', 'agi', 'vit', 'luk', 'int', 'crit', 'xp', 'coin', 'dmgPct', 'regen', 'skill', 'speedPct', 'stun', 'reach', 'fireRes', 'frostRes', 'shockRes', 'poisonRes', 'shadowRes'];
export const STAT_NAMES = { dmg: 'Damage', def: 'Defence', hp: 'Max HP', mana: 'Max mana', str: 'Strength', agi: 'Agility', vit: 'Vitality', luk: 'Luck', int: 'Intelligence', crit: 'Crit %', xp: 'XP %', coin: 'Coins %', dmgPct: 'Damage %', regen: 'Regen %', skill: 'Skill dmg %', speedPct: 'Swing speed %', stun: 'Stun chance %', reach: 'Reach', speed: 'Swing speed', fireRes: '🔥 Fire resist %', frostRes: '❄️ Frost resist %', shockRes: '⚡ Lightning resist %', poisonRes: '☠️ Poison resist %', shadowRes: '🌑 Shadow resist %' };

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// Create an item instance. `rand` lets the server pass Math.random or a seeded rng.
export function makeItem(baseKey, { rarity = 0, ilvl = 1, rand = Math.random, color = null, uid = null } = {}) {
  const b = BASES[baseKey];
  const R = RARITIES[rarity];
  const scale = 1 + Math.max(0, ilvl - b.req) * 0.06;
  const stats = {};
  for (const k of STAT_KEYS) if (b[k]) stats[k] = b[k] < 0 || k === 'reach' || k === 'speedPct' ? b[k] : Math.max(1, Math.round(b[k] * (k === 'dmg' || k === 'def' || k === 'hp' ? R.mult * scale : R.mult)));
  let prefix = '';
  const pool = [...AFFIXES];
  for (let i = 0; i < R.affixes && pool.length; i++) {
    const [k, amt, name] = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    stats[k] = Math.round((stats[k] || 0) + amt * (1 + Math.floor(ilvl / 6)));
    if (!prefix && !b.unique) prefix = name;
  }
  const item = {
    uid: uid || `${Date.now().toString(36)}${Math.floor(rand() * 1e9).toString(36)}`,
    base: baseKey, rarity, ilvl, req: Math.max(b.req, Math.min(ilvl, b.req + 6)),
    name: `${prefix ? `${prefix} ` : ''}${b.name}`, stats,
  };
  if (b.cloth) item.color = color || CLOTH_COLORS[Math.floor(rand() * CLOTH_COLORS.length)];
  if (b.family === 'shield') { const vs = WARDROBE_ITEMS[b.ward]?.variants || []; item.color2 = vs[Math.floor(rand() * vs.length)]; }
  // magic weapons carry an element: their hits use the element wheel and can inflict its status
  if (b.slot === 'weapon' && (b.el || (rarity >= 1 && rand() < 0.35))) {
    const els = Object.keys(WEAPON_EL);
    item.el = b.el || els[Math.floor(rand() * els.length)];
    if (!b.unique) item.name += ` ${WEAPON_EL[item.el]}`;
  }
  if (b.speed) item.speed = b.speed;
  if (b.stack) item.qty = 1;
  return item;
}

export function itemValue(it) {
  const b = BASES[it.base];
  return Math.max(1, Math.round(b.value * RARITIES[it.rarity].value * (1 + (it.ilvl - b.req) * 0.08)));
}

// Weighted random base suitable for a level
// weapons some classes can't use: staffs and wands are for mages (and apprentices without a class), shields aren't
for (const b of Object.values(BASES)) {
  if (b.family === 'staff' || b.family === 'wand') b.forbid = ['knight', 'ranger'];
  if (b.family === 'shield') b.forbid = ['mage'];
}
export const canUseBase = (b, cls) => (!b.cls || b.cls === cls) && !(cls && b.forbid?.includes(cls));

export function randomBase(level, rand = Math.random, filter = () => true, cls = null) {
  const list = Object.entries(BASES).filter(([k, b]) => b.req <= level + 2 && b.slot !== 'use' && !b.unique && canUseBase(b, cls) && filter(k, b));
  const total = list.reduce((s, [, b]) => s + b.weight, 0);
  let r = rand() * total;
  for (const [k, b] of list) { r -= b.weight; if (r <= 0) return k; }
  return list[0][0];
}

export function rollRarity(rand = Math.random, boost = 0) {
  const r = rand() * (1 - boost * 0.5);
  if (r < 0.006) return 4;
  if (r < 0.04) return 3;
  if (r < 0.14) return 2;
  if (r < 0.4) return 1;
  return 0;
}

// ---- derived stats -------------------------------------------------------------
export function gearTotals(eq) {
  const t = {};
  for (const s of SLOTS) {
    const it = eq?.[s];
    if (!it) continue;
    for (const [k, v] of Object.entries(it.stats)) t[k] = (t[k] || 0) + v;
  }
  return t;
}

export function derive(level, attrs, eq, cls = null, buffs = {}) {
  const g = gearTotals(eq);
  const P = CLASSES[cls]?.passive || {};
  const a = {};
  for (const k of ATTR_KEYS) a[k] = (attrs?.[k] || 0) + (g[k] || 0);
  const weapon = eq?.weapon;
  const speed = (weapon?.speed || 1) * (1 + Math.min(0.45, a.agi * 0.025)) * (1 + (P.speedPct || 0) / 100 + (buffs.speed || 0) + (g.speedPct || 0) / 100);
  // strength counts for more as you level (keeps the first levels from being one-hit kills)
  const dmg = (swordDamage(level) + (g.dmg || 0) + a.str * (0.5 + level / 20)) * (1 + (g.dmgPct || 0) / 100) * (1 - (buffs.curse || 0));
  const maxHp = (maxHpFor(level) + a.vit * 9 + (g.hp || 0)) * (1 + (P.hpPct || 0) / 100);
  // spells grow with intelligence the way weapon skills grow with strength
  const spell = (swordDamage(level) + (g.dmg || 0) * 0.6 + a.int * (0.55 + level / 20)) * (1 + (g.dmgPct || 0) / 100) * (1 - (buffs.curse || 0));
  // agility skills (darts, poisons, hexes) grow with agility the same way
  const finesse = (swordDamage(level) + (g.dmg || 0) * 0.8 + a.agi * (0.5 + level / 20)) * (1 + (g.dmgPct || 0) / 100) * (1 - (buffs.curse || 0));
  const maxMana = 50 + level * 5 + a.int * 8 + (g.mana || 0);
  const def = (g.def || 0) + (P.def || 0);
  return {
    attrs: a,
    damage: Math.round(dmg * 10) / 10,
    spell: Math.round(spell * 10) / 10,
    finesse: Math.round(finesse * 10) / 10,
    maxMana: Math.round(maxMana),
    manaRegen: Math.round((1.5 + level * 0.05 + a.int * 0.15) * 100) / 100, // per second
    cooldown: Math.round(460 / speed), // ms between swings
    speed: Math.round(speed * 100) / 100,
    maxHp: Math.round(maxHp),
    def,
    reduction: Math.min(0.85, def / (def + 40) + (buffs.guard || 0)), // fraction of damage blocked
    crit: Math.min(0.9, 0.08 + a.agi * 0.008 + a.luk * 0.012 + (g.crit || 0) / 100 + (P.crit || 0) / 100 + (buffs.crit || 0)),
    skillMult: 1 + ((g.skill || 0) + (P.skillPct || 0)) / 100,
    res: { fire: Math.min(0.6, (g.fireRes || 0) / 100), frost: Math.min(0.6, (g.frostRes || 0) / 100), shock: Math.min(0.6, (g.shockRes || 0) / 100), poison: Math.min(0.6, (g.poisonRes || 0) / 100), shadow: Math.min(0.6, (g.shadowRes || 0) / 100) },
    el: eq?.weapon?.el || null,
    stun: (g.stun || 0) / 100,
    reach: 58 + (g.reach || 0),
    runed: !!eq?.weapon?.runed,
    regen: 1 + a.vit * 0.06 + (g.regen || 0) / 100,
    xpBonus: (g.xp || 0) / 100,
    coinBonus: a.luk * 0.03 + (g.coin || 0) / 100,
    lootBonus: Math.min(0.5, a.luk * 0.012),
  };
}

// ---- origin questionnaire (Mount & Blade style) ----------------------------------
export const ORIGIN = [
  {
    q: 'Where were you born?',
    a: [
      { t: 'In a fishing hut on a quiet river bend', vit: 2, gift: 'potion' },
      { t: 'Above a bakery in a busy market town', luk: 2, coins: 40 },
      { t: 'In a hunters’ camp deep in the pines', agi: 2 },
      { t: 'In a quarry village, among stonecutters', str: 2 },
      { t: 'In a crooked tower full of dusty books', int: 2 },
    ],
  },
  {
    q: 'As a child, you spent your days…',
    a: [
      { t: 'Wrestling your older siblings', str: 1, vit: 1 },
      { t: 'Climbing every tree in sight', agi: 2 },
      { t: 'Haggling at the market with the grown-ups', luk: 1, coins: 25 },
      { t: 'Nursing hurt animals back to health', vit: 2 },
      { t: 'Reading everything I could get my hands on', int: 2 },
    ],
  },
  {
    q: 'When bandits raided your home, you…',
    a: [
      { t: 'Picked up a pitchfork and stood your ground', str: 2 },
      { t: 'Slipped away unseen to fetch help', agi: 1, luk: 1 },
      { t: 'Hid the village children and kept them safe', vit: 2 },
      { t: 'Talked the bandit leader into leaving', luk: 2 },
      { t: 'Set a clever trap and caught their leader', int: 1, agi: 1 },
    ],
  },
  {
    q: 'Why did you come to Riverworlds?',
    a: [
      { t: 'To earn glory with a blade', str: 1, gift: 'bronze_sword' },
      { t: 'To make my fortune', luk: 1, coins: 60 },
      { t: 'To build a home by the water', vit: 1, gift: 'boots' },
      { t: 'For the adventure, obviously', agi: 1, gift: 'clover' },
      { t: 'To learn the river’s magic', int: 1, gift: 'mpotion' },
    ],
  },
];

// answers: array of indices → { attrs, coins, gifts }
export function originResult(answers) {
  const attrs = { str: 0, agi: 0, vit: 0, luk: 0, int: 0 };
  let coins = 0;
  const gifts = [];
  if (!Array.isArray(answers) || answers.length !== ORIGIN.length) return null;
  for (let i = 0; i < ORIGIN.length; i++) {
    const a = ORIGIN[i].a[answers[i]];
    if (!a) return null;
    for (const k of ATTR_KEYS) attrs[k] += a[k] || 0;
    coins += a.coins || 0;
    if (a.gift) gifts.push(a.gift);
  }
  return { attrs, coins, gifts };
}

export { rng };

// Best class-exclusive base for a slot at a level (quest rewards). Falls back to a generic item.
export function classGear(cls, slot, level) {
  const list = Object.entries(BASES).filter(([, b]) => b.cls && b.cls === cls && b.slot === slot && b.req <= level).sort((a, b) => b[1].req - a[1].req);
  return list.length ? list[0][0] : slot === 'hat' ? 'golden_locket' : 'sapphire_ring';
}
