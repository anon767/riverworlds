// World bosses: each lives in a lair, respawns on a timer and fights in phases.
// Abilities are telegraphed (red zones on the ground) so they can be dodged.
//
// Ability types
//   slam   {r, delay, mult}            circle under the target
//   ring   {r, inner?, delay, mult}    circle (or donut) around the boss
//   cone   {len, arc, delay, mult}     wedge toward the target
//   charge {len, w, delay, mult}       telegraphed line, then the boss rushes along it
//   leap   {r, delay, mult}            jump onto the target's spot
//   rain   {n, r, delay, mult}         circles on and around everyone nearby
//   volley {n, spread, speed, kind, mult}   fan of dodgeable projectiles
//   spiral {n, speed, kind, mult, dur}      rotating bullet storm
//   summon {kind, n}                   call adds
//   blink                              teleport next to the target
export const BOSSES = {
  gloop: {
    name: 'Gloop, the Slime King', short: 'Gloop', level: 6, lair: [6, 110], zone: 'Gloopwater Bog',
    hp: 6000, dmg: 22, xp: 1000, coins: 400, respawn: 6, leash: 16, speed: 46,
    look: { sheet: 'slime', fw: 32, fh: 32, frames: 3, hop: true, scale: 3.4, filter: 'hue-rotate(-40deg) saturate(1.6)' },
    unique: 'royal_jelly', title: 'Slimeslayer',
    intro: 'BLORP! Who dares splash in MY bog?',
    phases: [
      { at: 1, cd: 3.4, abilities: [{ t: 'slam', r: 72, delay: 1.0, mult: 2 }, { t: 'leap', r: 90, delay: 1.1, mult: 1.8 }] },
      { at: 0.66, cd: 3.0, shout: 'You made me SPLIT!', abilities: [{ t: 'summon', kind: 'slime', n: 5 }, { t: 'leap', r: 90, delay: 1.0, mult: 1.8 }, { t: 'rain', n: 4, r: 60, delay: 1.2, mult: 1.5 }] },
      { at: 0.33, cd: 2.4, speed: 1.4, shout: 'GLOOP GLOOP GLOOOOP!', abilities: [{ t: 'summon', kind: 'slime', n: 6 }, { t: 'ring', r: 150, delay: 1.3, mult: 1.6 }, { t: 'leap', r: 100, delay: 0.9, mult: 2 }] },
    ],
  },
  vespa: {
    name: 'Queen Vespa', short: 'Vespa', level: 10, lair: [190, 20], zone: 'Honeycomb Heath',
    hp: 11000, dmg: 30, xp: 2600, coins: 800, respawn: 8, leash: 18, speed: 90, fly: true,
    look: { sheet: 'bee', fw: 32, fh: 32, frames: 3, fly: true, scale: 2.8, filter: 'saturate(1.5) hue-rotate(-12deg)' },
    unique: 'queens_stinger', title: 'Hivebreaker',
    intro: 'Bzzz… my hive, my honey, my meadow. Leave or be STUNG.',
    phases: [
      { at: 1, cd: 2.8, abilities: [{ t: 'volley', n: 5, spread: 0.7, speed: 260, kind: 'stinger', mult: 0.8 }, { t: 'charge', len: 260, w: 46, delay: 0.8, mult: 1.8 }] },
      { at: 0.6, cd: 2.4, shout: 'Children! Defend your queen!', abilities: [{ t: 'summon', kind: 'bee', n: 6 }, { t: 'volley', n: 7, spread: 1.0, speed: 280, kind: 'stinger', mult: 0.8 }, { t: 'charge', len: 300, w: 46, delay: 0.7, mult: 1.8 }] },
      { at: 0.25, cd: 1.9, speed: 1.3, shout: 'THE SWARM IS ENDLESS!', abilities: [{ t: 'spiral', n: 28, speed: 190, kind: 'stinger', mult: 0.6, dur: 1.6 }, { t: 'summon', kind: 'bee', n: 5 }, { t: 'charge', len: 320, w: 50, delay: 0.6, mult: 2 }] },
    ],
  },
  grubnak: {
    name: 'Grubnak the Warchief', short: 'Grubnak', level: 14, lair: [-260, -60], zone: 'Grubnak’s Warcamp',
    hp: 18000, dmg: 36, xp: 4500, coins: 1300, respawn: 10, leash: 18, speed: 62,
    look: { humanoid: { bt: 'male', skin: 'green', head: 'goblin', torso: 'plate', torsoColor: 'bronze', legs: 'pantaloons', legsColor: 'maroon', feet: 'boots', feetColor: 'black', weapon: 'sword', weaponMetal: 'gold' }, scale: 1.8 },
    unique: 'warchief_cleaver', title: 'Warbreaker',
    intro: 'Grubnak SMASH tiny hero! Boys! Fresh meat!',
    phases: [
      { at: 1, cd: 3.0, abilities: [{ t: 'cone', len: 140, arc: 1.3, delay: 0.75, mult: 2 }, { t: 'summon', kind: 'goblin', n: 2 }, { t: 'summon', kind: 'gobarcher', n: 2 }, { t: 'leap', r: 85, delay: 1.0, mult: 1.8 }] },
      { at: 0.55, cd: 2.6, shout: 'SHAMANS! Burn them!', abilities: [{ t: 'summon', kind: 'shaman', n: 2 }, { t: 'ring', r: 120, delay: 1.0, mult: 1.8 }, { t: 'cone', len: 160, arc: 1.5, delay: 0.7, mult: 2.2 }] },
      { at: 0.25, cd: 2.0, speed: 1.35, shout: 'GRUBNAK NEVER LOSE!!', abilities: [{ t: 'ring', r: 150, inner: 60, delay: 1.0, mult: 2 }, { t: 'charge', len: 280, w: 54, delay: 0.7, mult: 2.4 }, { t: 'summon', kind: 'goblin', n: 4 }] },
    ],
  },
  asterion: {
    name: 'Asterion, Lord of the Maze', short: 'Asterion', level: 20, lair: [40, -380], zone: 'The Broken Labyrinth',
    hp: 30000, dmg: 50, xp: 8500, coins: 2200, respawn: 12, leash: 20, speed: 60,
    look: { humanoid: { bt: 'muscular', skin: 'fur_black', head: 'minotaur', legs: 'pantaloons', legsColor: 'red', feet: 'boots', feetColor: 'black', weapon: 'sword', weaponMetal: 'steel' }, scale: 2.2 },
    unique: 'labyrinth_heart', title: 'Mazebreaker',
    intro: 'Another lost one wanders into my maze. None leave.',
    phases: [
      { at: 1, cd: 3.0, abilities: [{ t: 'charge', len: 340, w: 60, delay: 0.9, mult: 2.4 }, { t: 'cone', len: 150, arc: 1.4, delay: 0.7, mult: 2 }] },
      { at: 0.6, cd: 2.6, shout: 'The ground itself obeys me!', abilities: [{ t: 'ring', r: 170, inner: 70, delay: 1.1, mult: 2 }, { t: 'charge', len: 360, w: 60, delay: 0.8, mult: 2.4 }, { t: 'rain', n: 6, r: 60, delay: 1.2, mult: 1.6 }] },
      { at: 0.3, cd: 1.8, speed: 1.45, shout: 'RAAAAAGH!', abilities: [{ t: 'charge', len: 380, w: 64, delay: 0.6, mult: 2.6 }, { t: 'ring', r: 190, delay: 1.1, mult: 2 }, { t: 'summon', kind: 'boar', n: 3 }] },
    ],
  },
  mordrek: {
    name: 'Mordrek the Lich', short: 'Mordrek', level: 25, lair: [430, 260], zone: 'The Bone Orchard',
    hp: 38000, dmg: 60, xp: 12000, coins: 3200, respawn: 14, leash: 20, speed: 48, night: false,
    look: { humanoid: { bt: 'skeleton', hat: 'wizard', weapon: null }, scale: 1.9, filter: 'hue-rotate(220deg) saturate(2) brightness(1.1)', cast: true },
    unique: 'phylactery', title: 'Lichbane',
    intro: 'Ah, fresh bones for my orchard. Kneel.',
    phases: [
      { at: 1, cd: 2.6, abilities: [{ t: 'volley', n: 6, spread: 0.9, speed: 230, kind: 'shadow', mult: 0.9 }, { t: 'rain', n: 5, r: 62, delay: 1.3, mult: 1.6 }, { t: 'summon', kind: 'skeleton', n: 3 }] },
      { at: 0.6, cd: 2.2, shout: 'Death is only the beginning.', abilities: [{ t: 'spiral', n: 30, speed: 170, kind: 'shadow', mult: 0.7, dur: 1.8 }, { t: 'blink' }, { t: 'rain', n: 7, r: 62, delay: 1.2, mult: 1.6 }] },
      { at: 0.3, cd: 1.7, speed: 1.3, shout: 'RISE, MY CHILDREN! RISE!', abilities: [{ t: 'summon', kind: 'skeleton', n: 5 }, { t: 'spiral', n: 36, speed: 190, kind: 'shadow', mult: 0.7, dur: 2 }, { t: 'ring', r: 200, inner: 80, delay: 1.1, mult: 2 }, { t: 'blink' }] },
    ],
  },
  bellwraith: {
    name: 'The Bellwraith', short: 'Bellwraith', level: 30, lair: [-150, 40], zone: 'The Drowned Hollow',
    hp: 55000, dmg: 72, xp: 20000, coins: 6000, respawn: 18, leash: 22, speed: 58, fly: true,
    look: { sheet: 'ghost', fw: 40, fh: 46, frames: 3, fly: true, scale: 3.8, filter: 'hue-rotate(170deg) saturate(1.8) brightness(1.15)' },
    unique: 'bellringers_edge', title: 'Wraithbane',
    intro: 'DONG… The bell… is… MINE. The valley will sleep in darkness forever.',
    phases: [
      { at: 1, cd: 2.6, abilities: [{ t: 'spiral', n: 24, speed: 170, kind: 'wisp', mult: 0.7, dur: 1.6 }, { t: 'rain', n: 6, r: 64, delay: 1.2, mult: 1.6 }, { t: 'summon', kind: 'ghost', n: 3 }] },
      { at: 0.7, cd: 2.2, shout: 'Hear the toll of the DROWNED BELL!', abilities: [{ t: 'ring', r: 210, inner: 80, delay: 1.2, mult: 2 }, { t: 'volley', n: 9, spread: 1.4, speed: 260, kind: 'wisp', mult: 0.8 }, { t: 'blink' }] },
      { at: 0.4, cd: 1.9, speed: 1.2, shout: 'The river remembers. The river TAKES.', abilities: [{ t: 'spiral', n: 36, speed: 190, kind: 'wisp', mult: 0.7, dur: 2.2 }, { t: 'summon', kind: 'skeleton', n: 3 }, { t: 'charge', len: 380, w: 70, delay: 0.7, mult: 2.4 }] },
      { at: 0.15, cd: 1.4, speed: 1.4, shout: 'DONG! DONG! DOOOONG!', abilities: [{ t: 'ring', r: 240, delay: 1.0, mult: 2.2 }, { t: 'spiral', n: 44, speed: 210, kind: 'wisp', mult: 0.7, dur: 2.2 }, { t: 'rain', n: 9, r: 64, delay: 1.0, mult: 1.8 }] },
    ],
  },
  thornmother: {
    name: 'The Thornmother', short: 'Thornmother', level: 34, lair: [-430, 320], zone: 'The Thorn Gardens',
    hp: 70000, dmg: 80, xp: 30000, coins: 8000, respawn: 18, leash: 18, speed: 0,
    look: { sheet: 'man_eater_flower', fw: 60, fh: 76, frames: 3, scale: 2.7, filter: 'hue-rotate(-70deg) saturate(1.7)', dormant: true },
    unique: 'thornheart', title: 'Thornbreaker',
    intro: 'The bell woke me, little gardener. Now the whole valley will bloom… with THORNS.',
    phases: [
      { at: 1, cd: 2.4, abilities: [{ t: 'volley', n: 7, spread: 1.1, speed: 240, kind: 'thorn', mult: 0.8 }, { t: 'charge', len: 360, w: 40, delay: 0.9, mult: 1.6 }, { t: 'rain', n: 6, r: 62, delay: 1.2, mult: 1.5 }] },
      { at: 0.6, cd: 2.1, shout: 'Grow, my children. FEAST.', abilities: [{ t: 'summon', kind: 'flower', n: 4 }, { t: 'spiral', n: 32, speed: 180, kind: 'thorn', mult: 0.7, dur: 1.8 }, { t: 'ring', r: 200, inner: 90, delay: 1.1, mult: 2 }] },
      { at: 0.25, cd: 1.6, speed: 1.3, shout: 'THE GARDEN DOES NOT FORGIVE!', abilities: [{ t: 'spiral', n: 44, speed: 200, kind: 'thorn', mult: 0.7, dur: 2 }, { t: 'rain', n: 9, r: 64, delay: 1.0, mult: 1.7 }, { t: 'ring', r: 120, delay: 0.9, mult: 2.2 }] },
    ],
  },
  kragg: {
    name: 'Kragg the Frostking', short: 'Kragg', level: 37, lair: [-360, -500], zone: 'Frostbarrow',
    hp: 85000, dmg: 90, xp: 40000, coins: 10000, respawn: 20, leash: 20, speed: 52,
    look: { humanoid: { bt: 'muscular', skin: 'green', head: 'troll', legs: 'pantaloons', legsColor: 'sky', feet: 'boots', feetColor: 'white', weapon: 'sword', weaponMetal: 'silver' }, scale: 2.6, filter: 'drop-shadow(0 0 5px #bff4ff) brightness(1.08)' },
    unique: 'kragg_knuckle', title: 'Frostbreaker',
    intro: 'KRAGG HEAR BELL. BELL TOO LOUD. KRAGG CRUSH BELL. KRAGG CRUSH YOU.',
    phases: [
      { at: 1, cd: 2.8, abilities: [{ t: 'leap', r: 110, delay: 1.1, mult: 2.2 }, { t: 'cone', len: 180, arc: 1.5, delay: 0.8, mult: 2.2 }, { t: 'summon', kind: 'wolfman', n: 3 }] },
      { at: 0.55, cd: 2.3, shout: 'KRAGG ANGRY NOW.', abilities: [{ t: 'ring', r: 220, inner: 80, delay: 1.1, mult: 2.2 }, { t: 'charge', len: 380, w: 70, delay: 0.8, mult: 2.6 }, { t: 'rain', n: 7, r: 70, delay: 1.2, mult: 1.8 }] },
      { at: 0.2, cd: 1.7, speed: 1.4, shout: 'KRAGG… NEVER… FALL!!', abilities: [{ t: 'leap', r: 130, delay: 0.9, mult: 2.4 }, { t: 'ring', r: 240, delay: 1.0, mult: 2.2 }, { t: 'summon', kind: 'troll', n: 2 }] },
    ],
  },
  ignivar: {
    name: 'Ignivar, the Ember Wyrm', short: 'Ignivar', level: 28, lair: [-40, 520], zone: 'Cinder Ridge',
    hp: 42000, dmg: 66, xp: 15000, coins: 4200, respawn: 15, leash: 20, speed: 72, fly: true,
    look: { sheet: 'dragon', fw: 103, fh: 81, frames: 4, fly: true, scale: 1.7 },
    unique: 'wyrmscale', title: 'Wyrmslayer',
    intro: 'Little dreamer. I have circled this valley since before your river had a name.',
    phases: [
      { at: 1, cd: 3.0, abilities: [{ t: 'cone', len: 230, arc: 0.9, delay: 0.9, mult: 2 }, { t: 'volley', n: 5, spread: 0.6, speed: 260, kind: 'firebolt', mult: 1 }, { t: 'charge', len: 320, w: 60, delay: 0.8, mult: 2 }] },
      { at: 0.6, cd: 2.6, shout: 'Burn with the rest of them!', abilities: [{ t: 'rain', n: 6, r: 64, delay: 1.2, mult: 1.6 }, { t: 'cone', len: 260, arc: 1.1, delay: 0.8, mult: 2.2 }, { t: 'summon', kind: ['whelp_ember', 'whelp_moss', 'whelp_frost'], n: 3 }] },
      { at: 0.25, cd: 2.0, speed: 1.3, shout: 'THE BELL WILL NOT RING AGAIN!', abilities: [{ t: 'spiral', n: 30, speed: 200, kind: 'firebolt', mult: 0.8, dur: 1.8 }, { t: 'ring', r: 170, delay: 1.1, mult: 2 }, { t: 'charge', len: 360, w: 66, delay: 0.6, mult: 2.4 }] },
    ],
  },
  umbra: {
    name: 'Umbra, the Night Eternal', short: 'Umbra', level: 40, lair: [600, -560], zone: 'Gloomhollow', final: true,
    hp: 110000, dmg: 100, xp: 0, coins: 20000, respawn: 25, leash: 22, speed: 70,
    look: { humanoid: { bt: 'male', skin: 'lavender', head: 'vampire', hair: 'long', hairColor: 'white', torso: 'plate', torsoColor: 'steel', legs: 'pants', legsColor: 'black', feet: 'boots', feetColor: 'black', weapon: 'sword', weaponMetal: 'ceramic' }, scale: 2.2, filter: 'brightness(0.85) saturate(1.4) hue-rotate(-20deg)', cast: true },
    unique: 'nightfall', title: 'Dawnbringer',
    intro: 'So. The little bellringer. I drowned that bell a hundred years ago, and I will drown you too.',
    phases: [
      { at: 1, cd: 2.3, abilities: [{ t: 'volley', n: 7, spread: 1.0, speed: 280, kind: 'blood', mult: 0.9 }, { t: 'blink' }, { t: 'cone', len: 180, arc: 1.4, delay: 0.7, mult: 2.2 }, { t: 'summon', kind: 'bat', n: 6 }] },
      { at: 0.7, cd: 2.0, shout: 'Darkness, come to me.', abilities: [{ t: 'spiral', n: 36, speed: 200, kind: 'blood', mult: 0.8, dur: 1.8 }, { t: 'rain', n: 8, r: 66, delay: 1.1, mult: 1.8 }, { t: 'summon', kind: 'vampire', n: 2 }, { t: 'blink' }] },
      { at: 0.4, cd: 1.7, speed: 1.25, shout: 'You cannot kill the NIGHT!', abilities: [{ t: 'ring', r: 240, inner: 90, delay: 1.0, mult: 2.4 }, { t: 'charge', len: 400, w: 70, delay: 0.7, mult: 2.6 }, { t: 'spiral', n: 44, speed: 210, kind: 'blood', mult: 0.8, dur: 2 }] },
      { at: 0.12, cd: 1.2, speed: 1.5, shout: 'NO! THE DAWN… IT BURNS!', abilities: [{ t: 'spiral', n: 56, speed: 220, kind: 'blood', mult: 0.8, dur: 2.4 }, { t: 'rain', n: 11, r: 66, delay: 0.9, mult: 2 }, { t: 'blink' }] },
    ],
  },
};

export const BOSS_KEYS = Object.keys(BOSSES);
export const bossByKind = (k) => BOSSES[k] || null;

// Named regions, so the map feels like places. Sector by direction, ring by distance.
export const RINGS = [
  { max: 100, names: ['Northfield', 'Bramble Hills', 'Riverbend', 'Willow Shallows', 'Sunny Meadows', 'Old Orchard', 'Mossy Banks', 'Foxglove Glen'] },
  { max: 260, names: ['Whispering Pines', 'Honeycomb Heath', 'Lantern Moor', 'Saltreed Flats', 'Gloopwater Bog', 'Hollowroot Wood', 'Mirefen', 'Greywatch Downs'] },
  { max: 520, names: ['The Broken Labyrinth', 'Emberwold', 'Thornmarch', 'The Bone Orchard', 'Duskmire', 'Grubnak’s Warcamp', 'Ashen Steppe', 'Frostbarrow'] },
  { max: Infinity, names: ['The Northern Reach', 'Starfall Peaks', 'The Endless Dunes', 'Gloomhollow', 'The Southern Wastes', 'Witchlight Marsh', 'The Far West', 'Ravenreach'] },
];
// sectors: N, NE, E, SE, S, SW, W, NW
export function zoneAt(tx, ty) {
  for (const b of Object.values(BOSSES)) if (Math.hypot(tx - b.lair[0], ty - b.lair[1]) < 30) return b.zone;
  const d = Math.hypot(tx, ty);
  const a = (Math.atan2(tx, -ty) + Math.PI * 2) % (Math.PI * 2); // 0 = north, clockwise
  const sector = Math.round(a / (Math.PI / 4)) % 8;
  return RINGS.find((r) => d < r.max).names[sector];
}
