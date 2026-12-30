// Quest givers and the main story, "The Drowned Bell". Pure data: the server
// engine (server/quests.js) advances steps, the client draws dialogs + markers.
//
// Step types:
//   talk {npc}            speak to an NPC              kill {n, kind?, night?, elite?, boss?}
//   level {n}             reach a level                 account                  turn a guest into an account
//   claim                 own a plot of land            build {n, onClaim?}      place objects
//   explore {n}           discover new chunks           visit {x, y, r, label}   reach a place (tiles)
//   collect {item, n, from: [kinds], chance}            quest items dropped by creeps
//   buy {n} / sell {n}    trade with merchants          place {key, n}           place a specific object

export const QUEST_NPCS = {
  rowan: { name: 'Elder Rowan', x: 2, y: -5, look: { bt: 'male', skin: 'light', head: 'human', hair: 'long', hairColor: 'white', torso: 'longsleeve', torsoColor: 'forest', legs: 'pants', legsColor: 'brown', feet: 'boots', feetColor: 'black', weapon: null } },
  fen: { name: 'Old Fen', x: 4, y: 20, look: { bt: 'male', skin: 'taupe', head: 'human', hair: 'messy', hairColor: 'gray', torso: 'sleeveless', torsoColor: 'navy', legs: 'cuffed', legsColor: 'tan', feet: 'shoes', feetColor: 'brown', weapon: null } },
  ilsa: { name: 'Ranger Ilsa', x: -31, y: 2, look: { bt: 'female', skin: 'amber', head: 'human_f', hair: 'pixie', hairColor: 'ginger', torso: 'leather', torsoColor: 'brown', legs: 'pants', legsColor: 'forest', feet: 'boots', feetColor: 'walnut', weapon: 'sword', weaponMetal: 'iron' } },
  moss: { name: 'Moss the Herbalist', x: 31, y: 3, look: { bt: 'female', skin: 'brown', head: 'human_f', hair: 'afro', hairColor: 'dark_brown', torso: 'cardigan', torsoColor: 'green', legs: 'skirt', legsColor: 'maroon', feet: 'shoes', feetColor: 'tan', weapon: null } },
  bran: { name: 'Watchman Bran', x: 2, y: -27, look: { bt: 'male', skin: 'olive', head: 'human', hair: 'plain', hairColor: 'black', torso: 'plate', torsoColor: 'iron', legs: 'pantaloons', legsColor: 'navy', feet: 'boots', feetColor: 'black', weapon: 'sword', weaponMetal: 'steel' } },
};

// Quest items (shown in the quest tracker, not the bag)
export const QUEST_ITEMS = {
  shard: 'Bell shard',
  reed: 'Whispering reed',
  sap: 'Moonsap',
  ember: 'Lantern ember',
};

export const MAIN = [
  // ---- Chapter 1: New in Riverhub (lv 1–3)
  {
    id: 'm1', chapter: 1, title: 'Welcome to Riverhub', giver: 'rowan', level: 1,
    intro: ['Ah, a new face! Welcome to Riverhub, traveller.', 'Long ago, a great bronze bell hung over this village. Its toll kept the night creatures away. Then the river took it.', 'Since then the slimes grow bold even by day. Show me you can handle a blade: squish three of them south of the river.'],
    steps: [{ t: 'kill', kind: 'slime', n: 3, text: 'Squish 3 slimes' }, { t: 'talk', npc: 'rowan', text: 'Return to Elder Rowan' }],
    done: 'Ha! Not bad at all. Here, take this for your trouble.',
    reward: { xp: 60, coins: 30, item: { base: 'potion' } },
  },
  {
    id: 'm2', chapter: 1, title: 'Coin and Kin', giver: 'rowan', level: 1,
    intro: ['Monsters drop coins, and coins buy better gear.', 'Marta keeps a stall on the plaza. Sell her something you found, and see what she has in stock.'],
    steps: [{ t: 'sell', n: 1, text: 'Sell an item to Marta' }, { t: 'level', n: 3, text: 'Reach level 3' }, { t: 'talk', npc: 'rowan', text: 'Return to Elder Rowan' }],
    done: 'Level 3 already! Then it is time you had a place of your own.',
    reward: { xp: 80, coins: 40 },
  },
  // ---- Chapter 2: A Place to Call Home (gate at level 3)
  {
    id: 'm3', chapter: 2, title: 'A Place to Call Home', giver: 'rowan', level: 3, gate: 3,
    intro: ['Riverhub was built by people like you, one fence post at a time.', 'Walk out past the village, find an empty plot and claim it as your own. Then build something there, anything at all. Even a little garden counts.', 'Until you have a home, I fear the road will not teach you much more.'],
    steps: [{ t: 'account', text: 'Create an account (menu → Create an account)' }, { t: 'claim', text: 'Claim a plot of land (B → Claim plot)' }, { t: 'build', n: 5, onClaim: true, text: 'Place 5 things on your land' }, { t: 'talk', npc: 'rowan', text: 'Tell Elder Rowan about your new home' }],
    done: 'A home! Now the valley is yours as much as anyone’s. The road ahead is open, and Old Fen by the river has been asking for help.',
    reward: { xp: 200, coins: 80, item: { base: 'clover', rarity: 1 } },
  },
  // ---- Chapter 3: Whispers in the Reeds (lv 4–8)
  {
    id: 'm4', chapter: 3, title: 'Whispers in the Reeds', giver: 'fen', level: 4,
    intro: ['Shh! Hear that? The reeds have been whispering since the bell went down.', 'Worms dig up the riverbank at night. Drive them off, and bring me any whispering reeds you find in their tunnels.'],
    steps: [{ t: 'collect', item: 'reed', n: 4, from: ['worm', 'sandworm', 'snake'], chance: 0.45, text: 'Collect whispering reeds from worms and snakes' }, { t: 'talk', npc: 'fen', text: 'Bring the reeds to Old Fen' }],
    done: 'Listen… "the bell sleeps where the water is deepest." I knew it! The bell is still down there.',
    reward: { xp: 260, coins: 60, item: { base: 'bronze_sword', rarity: 1 } },
  },
  {
    id: 'm5', chapter: 3, title: 'Shards in the Shallows', giver: 'fen', level: 5,
    intro: ['When the bell fell, it cracked. Shards of it wash up and the creatures hoard them, shiny things that they are.', 'Find me five bell shards. Bees and slimes like to sit on them.'],
    steps: [{ t: 'collect', item: 'shard', n: 5, from: ['slime', 'bee', 'worm', 'snake'], chance: 0.3, text: 'Recover bell shards' }, { t: 'level', n: 7, text: 'Reach level 7' }, { t: 'talk', npc: 'fen', text: 'Return to Old Fen' }],
    done: 'Bronze, true bronze! With enough of these a smith could mend the bell. But first we must find the rest. Ranger Ilsa watches the western pines; she sees everything.',
    reward: { xp: 380, coins: 120, item: { base: 'jade_ring', rarity: 1 } },
  },
  // ---- Chapter 4: The Hollow Pines (lv 8–12)
  {
    id: 'm6', chapter: 4, title: 'The Hollow Pines', giver: 'ilsa', level: 8,
    intro: ['Fen sent you? Then you’ve heard the reeds too.', 'At night, skeletons walk out of the pines carrying bronze. Bell bronze. Cut down five of them and we’ll see where they come from.'],
    steps: [{ t: 'kill', kind: 'skeleton', n: 5, text: 'Defeat 5 skeletons (they walk at night)' }, { t: 'explore', n: 6, text: 'Scout 6 new places' }, { t: 'talk', npc: 'ilsa', text: 'Report to Ranger Ilsa' }],
    done: 'They come from the deep west, past the lakes. Something is gathering the bronze on purpose.',
    reward: { xp: 600, coins: 180, item: { base: 'boots', rarity: 2 } },
  },
  {
    id: 'm7', chapter: 4, title: 'Golden Eyes', giver: 'ilsa', level: 10,
    intro: ['Some creatures shine gold. They’ve been touched by the bell’s magic.', 'Defeat two golden creatures and bring me what they drop.'],
    steps: [{ t: 'kill', elite: true, n: 2, text: 'Defeat 2 golden creatures' }, { t: 'level', n: 12, text: 'Reach level 12' }, { t: 'talk', npc: 'ilsa', text: 'Return to Ranger Ilsa' }],
    done: 'The gold fades when they die, but this… this is a bell shard humming with power. Moss will know what to do with it.',
    reward: { xp: 900, coins: 260, item: { base: 'rabbit_foot', rarity: 2 } },
  },
  // ---- Chapter 5: Flowers That Bite (lv 12–16)
  {
    id: 'm8', chapter: 5, title: 'Flowers That Bite', giver: 'moss', level: 12,
    intro: ['Careful where you step! The man-eaters in the east meadows grew fat on bell magic.', 'Their sap glows at night: moonsap. I can brew a tonic to make the shards sing again. Bring me five drops.'],
    steps: [{ t: 'collect', item: 'sap', n: 5, from: ['flower'], chance: 0.8, text: 'Collect moonsap from man-eater flowers' }, { t: 'talk', npc: 'moss', text: 'Bring the moonsap to Moss' }],
    done: 'Oh, it’s glowing beautifully. Hold the shards close to it… do you hear? They are calling to the rest of the bell.',
    reward: { xp: 1200, coins: 320, item: { base: 'crystal_pendant', rarity: 2 } },
  },
  {
    id: 'm9', chapter: 5, title: 'A Lantern Garden', giver: 'moss', level: 14,
    intro: ['Light keeps the night creatures cautious. Before we go after the bell, make your home a beacon.', 'Place four torches and a campfire on your land.'],
    steps: [{ t: 'place', key: 'torch', n: 4, text: 'Place 4 torches on your land' }, { t: 'place', key: 'campfire', n: 1, text: 'Place a campfire' }, { t: 'level', n: 16, text: 'Reach level 16' }, { t: 'talk', npc: 'moss', text: 'Return to Moss' }],
    done: 'Lovely! Now even the bats will think twice. Watchman Bran at the north gate wants to see you; he says it’s urgent.',
    reward: { xp: 1600, coins: 400, item: { base: 'owl_feather', rarity: 2 } },
  },
  // ---- Chapter 6: Lantern Night (lv 16–20)
  {
    id: 'm10', chapter: 6, title: 'Lantern Night', giver: 'bran', level: 16,
    intro: ['You’re the one with the bell shards? Good. We have a problem.', 'Every night the creatures carry embers away from our lanterns. Something out there wants the dark. Defeat twelve night creatures and bring back three lantern embers.'],
    steps: [{ t: 'kill', night: true, n: 12, text: 'Defeat 12 creatures at night' }, { t: 'collect', item: 'ember', n: 3, from: ['bat', 'eyeball', 'ghost', 'skeleton'], chance: 0.35, text: 'Recover 3 lantern embers' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }],
    done: 'The embers point the same way the reeds did: west, to the deep water. And they say a king rules the night out there.',
    reward: { xp: 2200, coins: 520, item: { base: 'steel_sword', rarity: 2 } },
  },
  {
    id: 'm11', chapter: 6, title: 'The Pumpkin King', giver: 'bran', level: 18,
    intro: ['A king with a crown of thorns and a head full of fire. The Pumpkin King gathers bronze for his throne.', 'He walks only at night. Find him, and take back what he stole.'],
    steps: [{ t: 'kill', kind: 'pumpking', n: 1, text: 'Defeat the Pumpkin King (night)' }, { t: 'level', n: 20, text: 'Reach level 20' }, { t: 'talk', npc: 'bran', text: 'Return to Watchman Bran' }],
    done: 'You did it! The valley hasn’t been this quiet in years. Fen will want to hear this.',
    reward: { xp: 3200, coins: 800, item: { base: 'ruby_ring', rarity: 3 } },
  },
  // ---- Chapter 7: The Deep Water (lv 20–25)
  {
    id: 'm12', chapter: 7, title: 'The Deep Water', giver: 'fen', level: 20,
    intro: ['The reeds say the bell rests where three waters meet, far from here.', 'I’ve marked three places on your map. Visit them, listen, and come back.'],
    steps: [
      { t: 'visit', x: -140, y: 40, r: 6, label: 'The Western Pool', text: 'Visit the Western Pool' },
      { t: 'visit', x: 120, y: -90, r: 6, label: 'The Northern Reach', text: 'Visit the Northern Reach' },
      { t: 'visit', x: 60, y: 150, r: 6, label: 'The Southern Mire', text: 'Visit the Southern Mire' },
      { t: 'talk', npc: 'fen', text: 'Return to Old Fen' },
    ],
    done: 'All three? Then the bell lies right beneath Riverhub’s own bridge. It never left us!',
    reward: { xp: 4200, coins: 900, item: { classGear: 'torso', rarity: 2 } },
  },
  {
    id: 'm13', chapter: 7, title: 'Guardians of the Deep', giver: 'fen', level: 22,
    intro: ['Something guards the deep pool: big worms as thick as tree trunks, and golden beasts.', 'Clear the way: defeat four big worms and three golden creatures.'],
    steps: [{ t: 'kill', kind: 'sandworm', n: 4, text: 'Defeat 4 big worms' }, { t: 'kill', elite: true, n: 3, text: 'Defeat 3 golden creatures' }, { t: 'level', n: 25, text: 'Reach level 25' }, { t: 'talk', npc: 'rowan', text: 'Tell Elder Rowan everything' }],
    done: 'The bell is within reach. The whole valley will gather for this.',
    reward: { xp: 6000, coins: 1400, item: { base: 'golden_locket', rarity: 3 } },
  },
  // ---- Chapter 8: The Bell Rings Again (lv 25–30)
  {
    id: 'm14', chapter: 8, title: 'Raising the Bell', giver: 'rowan', level: 25,
    intro: ['To lift the bell we need light, strong hands and the bell’s bronze heart.', 'Collect ten more shards from the creatures, defeat the Pumpkin King once more (he has returned), and reach level 28.'],
    steps: [{ t: 'collect', item: 'shard', n: 10, from: ['skeleton', 'ghost', 'sandworm', 'pumpking', 'eyeball'], chance: 0.25, text: 'Recover 10 more bell shards' }, { t: 'kill', kind: 'pumpking', n: 1, text: 'Defeat the Pumpkin King again' }, { t: 'level', n: 28, text: 'Reach level 28' }, { t: 'talk', npc: 'rowan', text: 'Return to Elder Rowan' }],
    done: 'Everything is ready. One last thing…',
    reward: { xp: 8000, coins: 2000, item: { classGear: 'hat', rarity: 3 } },
  },
  {
    id: 'm15', chapter: 8, title: 'The Bell Rings Again', giver: 'rowan', level: 28,
    intro: ['Every friend you made, every fence you built: this valley is ready.', 'Reach level 30, then ring the bell with me. Let the whole world hear it.'],
    steps: [{ t: 'level', n: 30, text: 'Reach level 30' }, { t: 'talk', npc: 'rowan', text: 'Ring the bell with Elder Rowan' }],
    done: 'DONG… DONG… Hear that? The night creatures are trembling. Thank you, Bellringer. This valley is yours.',
    reward: { xp: 0, coins: 5000, item: { base: 'gold_sword', rarity: 4 }, title: 'Bellringer' },
  },
];

// Repeatable side quests, offered once the giver's chapter is reached.
export const SIDE = [
  { id: 's_fen', giver: 'fen', level: 4, title: 'Pest Control', intro: ['Worms again! Thin them out, would you?'], steps: [{ t: 'kill', kind: 'worm', n: 8, text: 'Defeat 8 worms' }, { t: 'talk', npc: 'fen', text: 'Return to Old Fen' }], done: 'Much quieter. Thank you!', reward: { xp: 120, coins: 50 }, repeat: true, scale: true },
  { id: 's_ilsa', giver: 'ilsa', level: 8, title: 'Night Patrol', intro: ['A ranger’s work is never done. Clear some night creatures for me.'], steps: [{ t: 'kill', night: true, n: 8, text: 'Defeat 8 creatures at night' }, { t: 'talk', npc: 'ilsa', text: 'Report to Ranger Ilsa' }], done: 'Good hunting.', reward: { xp: 300, coins: 120 }, repeat: true, scale: true },
  { id: 's_moss', giver: 'moss', level: 12, title: 'Weeding', intro: ['The man-eaters are spreading again.'], steps: [{ t: 'kill', kind: 'flower', n: 4, text: 'Defeat 4 man-eaters' }, { t: 'talk', npc: 'moss', text: 'Return to Moss' }], done: 'My meadows thank you.', reward: { xp: 450, coins: 160, item: { base: 'potion' } }, repeat: true, scale: true },
  { id: 's_bran', giver: 'bran', level: 16, title: 'Gold Fever', intro: ['Golden creatures make the guards nervous. Hunt one down.'], steps: [{ t: 'kill', elite: true, n: 1, text: 'Defeat a golden creature' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }], done: 'Nicely done.', reward: { xp: 700, coins: 260 }, repeat: true, scale: true },
  { id: 's_rowan', giver: 'rowan', level: 3, title: 'Helping Hands', intro: ['Riverhub always needs builders. Make the valley a little nicer.'], steps: [{ t: 'build', n: 12, text: 'Place 12 objects anywhere' }, { t: 'talk', npc: 'rowan', text: 'Return to Elder Rowan' }], done: 'Lovely work.', reward: { xp: 150, coins: 60 }, repeat: true, scale: true },
];

// Class quests: only offered to that class, reward class-exclusive gear.
SIDE.push(
  { id: 'c_knight1', cls: 'knight', giver: 'bran', level: 10, title: 'Oath of the Shield', intro: ['A knight stands between the dark and the village.', 'Prove it: cut down eight skeletons. They only walk at night.'], steps: [{ t: 'kill', kind: 'skeleton', n: 8, text: 'Defeat 8 skeletons' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }], done: 'You hold the line like a true knight. Wear this with pride.', reward: { xp: 900, coins: 200, item: { classGear: 'hat', rarity: 1 } } },
  { id: 'c_knight2', cls: 'knight', giver: 'bran', level: 18, title: 'The Iron Vigil', intro: ['One long night. Twenty creatures. Three golden ones among them. Then come home.'], steps: [{ t: 'kill', night: true, n: 20, text: 'Defeat 20 creatures at night' }, { t: 'kill', elite: true, n: 3, text: 'Defeat 3 golden creatures' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }], done: 'The vigil is kept. This plate was forged for someone like you.', reward: { xp: 3500, coins: 700, item: { classGear: 'torso', rarity: 3 } } },
  { id: 'c_ranger1', cls: 'ranger', giver: 'ilsa', level: 10, title: 'Eyes in the Dark', intro: ['The floating eyes watch our camps at night. A ranger watches back.', 'Shoot down six of them.'], steps: [{ t: 'kill', kind: 'eyeball', n: 6, text: 'Defeat 6 eyeballs (night)' }, { t: 'talk', npc: 'ilsa', text: 'Report to Ranger Ilsa' }], done: 'Sharp eyes. Here, a ranger\u2019s hood. Keeps the rain off, too.', reward: { xp: 900, coins: 200, item: { classGear: 'hat', rarity: 1 } } },
  { id: 'c_ranger2', cls: 'ranger', giver: 'ilsa', level: 18, title: 'Swift as the Wind', intro: ['Big worms are tearing up the sand. Hunt three, then scout eight places nobody has mapped.'], steps: [{ t: 'kill', kind: 'sandworm', n: 3, text: 'Defeat 3 big worms' }, { t: 'explore', n: 8, text: 'Scout 8 new places' }, { t: 'talk', npc: 'ilsa', text: 'Report to Ranger Ilsa' }], done: 'Now that\u2019s a ranger. This leather was my mentor\u2019s.', reward: { xp: 3500, coins: 700, item: { classGear: 'torso', rarity: 3 } } },
  { id: 'c_mage1', cls: 'mage', giver: 'moss', level: 10, title: 'Moonlit Study', intro: ['Every mage starts with moonsap and patience.', 'Bring me four drops from the man-eaters, and mind your fingers.'], steps: [{ t: 'collect', item: 'sap', n: 4, from: ['flower'], chance: 0.8, text: 'Collect 4 moonsap' }, { t: 'talk', npc: 'moss', text: 'Return to Moss' }], done: 'Lovely work. Every mage needs a proper hat, dear.', reward: { xp: 900, coins: 200, item: { classGear: 'hat', rarity: 1 } } },
  { id: 'c_mage2', cls: 'mage', giver: 'moss', level: 18, title: 'Ice and Ember', intro: ['Fire and frost, the two old words. Bring me four lantern embers, and freeze some night creatures while you\u2019re out.'], steps: [{ t: 'collect', item: 'ember', n: 4, from: ['bat', 'eyeball', 'ghost', 'skeleton'], chance: 0.35, text: 'Collect 4 lantern embers' }, { t: 'kill', night: true, n: 12, text: 'Defeat 12 creatures at night' }, { t: 'talk', npc: 'moss', text: 'Return to Moss' }], done: 'Starlight, woven into cloth. It\u2019s yours.', reward: { xp: 3500, coins: 700, item: { classGear: 'torso', rarity: 3 } } },
);

export const ALL_QUESTS = Object.fromEntries([...MAIN, ...SIDE].map((q) => [q.id, q]));
export const BUILD_LEVEL = 3; // building unlocks here
