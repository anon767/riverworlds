// Classes: picked at level 10 from a trainer. Each brings a passive, four
// skills (unlocking at 10 / 15 / 22 / 30) and exclusive gear nobody else can wear.
export const CLASS_LEVEL = 10;
// skills unlock at 10 / 15 / 22 / 30 (the ultimate)

export const CLASSES = {
  knight: {
    name: 'Knight', trainer: 'bran', color: '#ffb347', icon: '🛡️',
    blurb: 'Plate armour and a big heart. Wades into the swarm and keeps friends standing.',
    passive: { text: '+15% max HP, +6 defence', hpPct: 15, def: 6 },
    gear: 'Plate armour and helms',
    skills: [
      { key: 'whirlwind', name: 'Whirlwind', level: 10, cd: 6, mult: 1.7, radius: 72, text: 'Spin your blade, hitting everything around you.' },
      { key: 'rally', name: 'Rally', level: 15, cd: 20, heal: 0.35, guard: 0.4, dur: 6, radius: 160, text: 'Heal yourself and nearby party members by 35% and block 40% damage for 6 s.' },
      { key: 'quake', name: 'Earthquake', level: 22, cd: 24, mult: 2.6, radius: 120, stun: 1.8, text: 'Slam the ground: big damage around you and stuns creeps.' },
      { key: 'judgement', name: 'Judgement', level: 30, cd: 32, mult: 5.5, len: 230, arc: 1.2, stun: 2.5, text: 'A blade of golden light cleaves a huge wedge in front of you.' },
    ],
  },
  ranger: {
    name: 'Ranger', trainer: 'ilsa', color: '#7bd66b', icon: '🏹',
    blurb: 'Quick, precise and deadly from a distance. Crits are a way of life.',
    passive: { text: '+12% swing speed, +8% crit', speedPct: 12, crit: 8 },
    gear: 'Leather armour and hoods',
    skills: [
      { key: 'volley', name: 'Arrow Volley', level: 10, cd: 5, cdRank: 1, mult: 1.1, arrows: 5, range: 260, spread: 0.5, text: 'Fire a fan of five arrows toward your cursor. Each upgrade: 1 s shorter cooldown.' },
      { key: 'mark', name: 'Hunter’s Mark', level: 15, cd: 20, dur: 8, crit: 0.5, text: 'For 8 s, +50% crit chance and +30% speed.' },
      { key: 'rain', name: 'Rain of Arrows', level: 22, cd: 22, mult: 1.3, radius: 100, waves: 4, range: 300, text: 'Arrows pour down on the target area four times.' },
      { key: 'storm', name: 'Arrow Storm', level: 30, cd: 30, mult: 1.6, arrows: 24, range: 300, text: 'Spin and loose 24 arrows in every direction, twice.' },
    ],
  },
  mage: {
    name: 'Mage', trainer: 'moss', color: '#b48cff', icon: '🔮',
    blurb: 'Moonsap and old words. Fire from the sky, ice from the ground.',
    passive: { text: '+25% skill damage, faster cooldowns', skillPct: 25, cdr: 15 },
    gear: 'Wizard hats and spell-woven robes',
    skills: [
      { key: 'fireball', name: 'Fireball', level: 10, cd: 3.5, mult: 2.0, radius: 60, range: 300, text: 'Hurl a fireball that explodes where it lands.' },
      { key: 'nova', name: 'Frost Nova', level: 15, cd: 14, mult: 1.0, radius: 110, freeze: 3, text: 'Ice bursts out around you, freezing creeps for 3 s.' },
      { key: 'meteor', name: 'Meteor', level: 22, cd: 26, mult: 4.2, radius: 110, delay: 0.9, range: 320, text: 'Call down a meteor on the target area.' },
      { key: 'blizzard', name: 'Blizzard', level: 30, cd: 34, mult: 1.4, radius: 130, waves: 6, freeze: 1.2, range: 320, text: 'A blizzard batters the target area six times, freezing everything inside.' },
    ],
  },
};

export const CLASS_KEYS = Object.keys(CLASSES);
export const skillsFor = (cls, level) => (CLASSES[cls]?.skills || []).filter((s) => s.level <= level);
export const cooldownOf = (cls, s) => s.cd * (1 - (CLASSES[cls]?.passive.cdr || 0) / 100);

// knights and rangers fight with strength, mages with intelligence
export const classScale = (cls) => (cls === 'mage' ? 'int' : 'str');
export const skillMana = (s) => s.mana ?? Math.round(8 + (s.cd || 4) * 1.6);
