// Dream Rifts: a Riftstone stands just outside every town. Touch it (level 11+, alone or with the
// party members standing near you) and Moth pulls you into a dream: a run of random floors (fight,
// chase, hold the circle, siege) that ends with a boss. Every group gets its own arena, far south of
// the map in the Dreaming (no one else can walk there).

export const RIFT_LEVEL = 11;
// what the Riftstone takes from each dreamer to let them in (a full run pays back several times that)
export const riftFee = (level) => 50 + 8 * level;
export const RIFT_Y0 = 1700; // tile row where the Dreaming begins (world limit is 2048)
export const RIFT_SLOT = 52; // tiles between arena centres
export const RIFT_R = 13; // arena radius in tiles
export const RIFT_COLS = 68;
export const inRiftZone = (tx, ty) => ty >= RIFT_Y0 - 30;
export function slotCentre(i) {
  return { x: -1768 + (i % RIFT_COLS) * RIFT_SLOT, y: RIFT_Y0 + 26 + Math.floor(i / RIFT_COLS) * RIFT_SLOT };
}
// which arena a tile belongs to (null = the void between them)
export function arenaAt(tx, ty) {
  if (!inRiftZone(tx, ty)) return null;
  const col = Math.round((tx + 1768) / RIFT_SLOT), row = Math.round((ty - RIFT_Y0 - 26) / RIFT_SLOT);
  if (col < 0 || col >= RIFT_COLS || row < 0) return null;
  const c = slotCentre(row * RIFT_COLS + col);
  const d = Math.hypot(tx - c.x, ty - c.y);
  return d <= RIFT_R ? { slot: row * RIFT_COLS + col, c, d } : null;
}

export const FLOORS = 5; // random floors before the boss
export const FLOOR_TYPES = {
  fight: { name: 'Fight', text: 'Clear the waves.' },
  chase: { name: 'Chase', text: 'A dream thief has your reward. Catch it before it fades!' },
  circle: { name: 'Hold the circle', text: 'Stay inside the light while it shrinks.' },
  siege: { name: 'Siege', text: 'Defend the dream lantern until dawn.' },
  boss: { name: 'The Warden', text: 'Something old wakes at the bottom of the dream.' },
};

// who haunts a rift: one faction per run
export const RIFT_FACTIONS = {
  warcamp: { name: 'the goblin warcamp', kinds: ['goblin_raider', 'goblin_raider', 'goblin', 'goblin_shield', 'gobarcher', 'shaman'], boss: 'goblin_shield' },
  legion: { name: 'the skeleton legion', kinds: ['skel_legionary', 'skeleton', 'skeleton', 'legion_archer', 'bonepriest'], boss: 'skel_centurion' },
  bandits: { name: 'the bandits', kinds: ['bandit', 'bandit', 'crossbow', 'bandit'], boss: 'bandit_captain' },
  warband: { name: 'the orc warband', kinds: ['orc', 'orc_berserker', 'spearthrower', 'drummer'], boss: 'minotaur' },
  raiders: { name: 'the frost raiders', kinds: ['frost_raider', 'frost_raider', 'raider_archer', 'wisp'], boss: 'frost_raider' },
  undead: { name: 'the restless dead', kinds: ['zombie', 'skeleton', 'ghost', 'necro', 'fallenwarrior'], boss: 'deathknight' },
  demons: { name: 'the burning ones', kinds: ['imp_red', 'fireeye', 'warlock', 'imp_red', 'golem'], boss: 'golem' },
};

// Moth, the first time (and a shorter word every time after)
export const RIFT_DREAM_FIRST = [
  { mood: 'wake', say: 'You touched it. Of course you did. Everyone touches it.' },
  { mood: 'lean', say: 'That stone isn’t a stone, {name}. It’s a crack. The river dreams, and sometimes the dreams go bad and pool at the edges of towns.' },
  { mood: 'tilt', say: 'I can take you inside one. It changes every time: sometimes you fight, sometimes you chase, sometimes you just try to stay in the light.' },
  { mood: 'smug', say: 'At the bottom, something guards it. Beat it and the dream gives you something real to carry back.' },
  { mood: 'lean', say: 'If you fall in there, you stay down until your friends clear the way. If everyone falls, you wake up back here. With a headache.' },
  { mood: 'wake', say: 'Hold on to me. Don’t look at the eye.' },
];
// Moth watches every run from the edge of the arena and has something to say at each floor
export const RIFT_MOTH_SAYS = {
  fight: ['Here they come.', 'Don’t let them surround you.', 'Three waves. I counted.'],
  chase: ['Catch it! It has your prize!', 'It runs in circles, you know.', 'Faster, dreamer!'],
  circle: ['Stay in the light!', 'The dark is hungry tonight.', 'Closer to the middle…'],
  siege: ['Keep them off the lantern!', 'If the light goes out, so do we.', 'Hold the line!'],
  boss: ['There it is. The Warden.', 'Don’t look it in the eye.', 'This is the bottom of the dream.'],
};
// (longer musings, for later)
export const RIFT_MOTH_LINES = [
  'I keep an eye on it. Well, it keeps an eye on me. We have an arrangement.',
  'Every town has one now. The river dreams louder than it used to.',
  'If you go in, bring friends. Fallen dreamers stand again when the floor is cleared, but only if someone clears it.',
  'The thief is quick, but it always runs in circles. Dreams are lazy like that.',
  'Stay in the light when it shrinks. I mean it. I’ve seen what lives outside.',
  'The lantern floors are the worst. Everything wants the light. So do you.',
  'At the bottom there’s always a Warden. I’ve never asked what it guards. It’s never offered to tell.',
  'Look at the board. Some dreamers go very deep. Some of them even come back smiling.',
];
export const RIFT_DREAM_AGAIN = [
  { mood: 'tilt', say: 'Back into the dream? Stay close to the light.' },
];
