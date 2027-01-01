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
  seren: { name: 'Seren the Starwatcher', x: -6, y: -24, look: { bt: 'female', skin: 'olive', head: 'human_f', hair: 'long', hairColor: 'platinum', hat: 'wizard', torso: 'cardigan', torsoColor: 'navy', legs: 'skirt', legsColor: 'purple', feet: 'shoes', feetColor: 'black', weapon: null } },
  bran: { name: 'Watchman Bran', x: 2, y: -27, look: { bt: 'male', skin: 'olive', head: 'human', hair: 'plain', hairColor: 'black', torso: 'plate', torsoColor: 'iron', legs: 'pantaloons', legsColor: 'navy', feet: 'boots', feetColor: 'black', weapon: 'sword', weaponMetal: 'steel' } },
};

// Quest items (shown in the quest tracker, not the bag)
export const QUEST_ITEMS = {
  shard: 'Bell shard',
  reed: 'Whispering reed',
  sap: 'Moonsap',
  ember: 'Lantern ember',
  seed: 'Thornseed',
  frost: 'Frost shard',
  fang: 'Vampire fang',
  dusk: 'Dusk crystal',
};

export const MAIN = [
  // ---- Chapter 1: New in Riverhub (lv 1–3)
  {
    id: 'm1', chapter: 1, title: 'Welcome to Riverhub', giver: 'rowan', level: 1,
    intro: ['Another dreamer! So the river still answers. Welcome to Riverhub.', 'You met the cat, then. Don’t mind Moth. It says strange things to everyone, and most of them turn out to be true.', 'Vael’s bronze bell once hung over this town. Its toll kept the night creatures away, until someone drowned it. Since then the slimes grow bold even by day.', 'Show me you can handle a blade: squish three of them south of the river.'],
    steps: [{ t: 'kill', kind: 'slime', n: 3, text: 'Squish 3 slimes' }, { t: 'talk', npc: 'rowan', text: 'Return to Elder Rowan' }],
    done: 'Ha! Not bad at all. The river chose well. Here, take this for your trouble.',
    reward: { xp: 60, coins: 30, item: { base: 'potion' } },
  },
  {
    id: 'm2', chapter: 1, title: 'Coin and Kin', giver: 'rowan', level: 1,
    intro: ['Monsters drop coins, and coins buy better gear.', 'Marta keeps a stall on the plaza. Sell her something you found, and see what she has in stock.'],
    steps: [{ t: 'sell', n: 1, text: 'Sell an item to Marta' }, { t: 'level', n: 3, text: 'Reach level 3' }, { t: 'talk', npc: 'rowan', text: 'Return to Elder Rowan' }],
    done: 'Level 3 already! You’re ready for the river road. Old Fen down by the water has been asking for help.',
    reward: { xp: 80, coins: 40 },
  },
  // ---- Chapter 2: Whispers in the Reeds (lv 4–8)
  {
    id: 'm4', chapter: 2, title: 'Whispers in the Reeds', giver: 'fen', level: 4,
    intro: ['Shh! Hear that? The reeds have been whispering since the bell went down. Always the same name: Vael… Vael…', 'Worms dig up the riverbank at night. Drive them off, and bring me any whispering reeds you find in their tunnels.'],
    steps: [{ t: 'collect', item: 'reed', n: 4, from: ['worm', 'sandworm', 'snake'], chance: 0.45, text: 'Collect whispering reeds from worms and snakes' }, { t: 'talk', npc: 'fen', text: 'Bring the reeds to Old Fen' }],
    done: 'Listen… "the bell sleeps where the water is deepest." I knew it! The bell is still down there.',
    reward: { xp: 260, coins: 60, item: { base: 'bronze_sword', rarity: 1 } },
  },
  {
    id: 'm5', chapter: 2, title: 'Shards in the Shallows', giver: 'fen', level: 5,
    intro: ['When the bell fell, it cracked. Shards of it wash up and the creatures hoard them, shiny things that they are.', 'Find me five bell shards. Bees and slimes like to sit on them.'],
    steps: [{ t: 'collect', item: 'shard', n: 5, from: ['slime', 'bee', 'worm', 'snake'], chance: 0.3, text: 'Recover bell shards' }, { t: 'level', n: 7, text: 'Reach level 7' }, { t: 'talk', npc: 'fen', text: 'Return to Old Fen' }],
    done: 'Bronze, true bronze! With enough of these a smith could mend the bell. But first we must find the rest. Ranger Ilsa watches the western pines; she sees everything.',
    reward: { xp: 380, coins: 120, item: { base: 'jade_ring', rarity: 1 } },
  },
  // ---- Chapter 3: The Hollow Pines (lv 8–12)
  {
    id: 'm6', chapter: 3, title: 'The Hollow Pines', giver: 'ilsa', level: 8,
    intro: ['Fen sent you? Then you’ve heard the reeds too.', 'At night, skeletons walk out of the pines carrying bronze. Bell bronze. Cut down five of them and we’ll see where they come from.'],
    steps: [{ t: 'kill', kind: 'skeleton', n: 5, text: 'Defeat 5 skeletons (they walk at night)' }, { t: 'explore', n: 6, text: 'Scout 6 new places' }, { t: 'talk', npc: 'ilsa', text: 'Report to Ranger Ilsa' }],
    done: 'They come from the deep west, past the lakes. Something is gathering the bronze on purpose.',
    reward: { xp: 600, coins: 180, item: { base: 'boots', rarity: 2 } },
  },
  {
    id: 'm7', chapter: 3, title: 'Golden Eyes', giver: 'ilsa', level: 10,
    intro: ['Some creatures shine gold. They’ve been touched by the bell’s magic.', 'Defeat two golden creatures and bring me what they drop.'],
    steps: [{ t: 'kill', elite: true, n: 2, text: 'Defeat 2 golden creatures' }, { t: 'level', n: 12, text: 'Reach level 12' }, { t: 'talk', npc: 'ilsa', text: 'Return to Ranger Ilsa' }],
    done: 'The gold fades when they die, but this… this is a bell shard humming with power. Moss will know what to do with it. But first, go and see Elder Rowan: it’s time you had a home.',
    reward: { xp: 900, coins: 260, item: { base: 'rabbit_foot', rarity: 2 } },
  },
  // ---- Chapter 4: A Place to Call Home (level 11, after choosing a class; XP is stored until it's done)
  {
    id: 'm3', chapter: 4, title: 'A Place to Call Home', giver: 'rowan', level: 11, gate: 11,
    intro: ['Ilsa tells me you’ve found your calling. Good. Then it is time you had a place of your own.', 'Riverhub was built by people like you, one fence post at a time.', 'Walk out past the village, find an empty plot and claim it as your own. Then build something there, anything at all. Even a little garden counts.', 'Until you have a home, I fear the road will not teach you much more.'],
    steps: [{ t: 'account', text: 'Create an account (menu → Create an account)' }, { t: 'claim', text: 'Claim a plot of land (B → Claim plot)' }, { t: 'build', n: 5, onClaim: true, text: 'Place 5 things on your land' }, { t: 'talk', npc: 'rowan', text: 'Tell Elder Rowan about your new home' }],
    done: 'A home! Now the valley is yours as much as anyone’s. The road ahead is open, and Moss in the eastern meadows has been asking for you.',
    reward: { xp: 200, coins: 80, item: { base: 'clover', rarity: 1 } },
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
    done: 'DONG… DONG… Hear that? The night creatures are trembling. And look, on the plaza: the statue’s hands are glowing! Vael heard it. Thank you, Bellringer.',
    reward: { xp: 0, coins: 5000, item: { base: 'gold_sword', rarity: 4 }, title: 'Bellringer' },
  },
];

// Repeatable side quests, offered once the giver's chapter is reached.
export const SIDE = [
  { id: 's_fen', giver: 'fen', level: 4, title: 'Pest Control', intro: ['Worms again! Thin them out, would you?'], steps: [{ t: 'kill', kind: 'worm', n: 8, text: 'Defeat 8 worms' }, { t: 'talk', npc: 'fen', text: 'Return to Old Fen' }], done: 'Much quieter. Thank you!', reward: { xp: 120, coins: 50 }, repeat: true, scale: true },
  { id: 's_ilsa', giver: 'ilsa', level: 8, title: 'Night Patrol', intro: ['A ranger’s work is never done. Clear some night creatures for me.'], steps: [{ t: 'kill', night: true, n: 8, text: 'Defeat 8 creatures at night' }, { t: 'talk', npc: 'ilsa', text: 'Report to Ranger Ilsa' }], done: 'Good hunting.', reward: { xp: 300, coins: 120 }, repeat: true, scale: true },
  { id: 's_moss', giver: 'moss', level: 12, title: 'Weeding', intro: ['The man-eaters are spreading again.'], steps: [{ t: 'kill', kind: 'flower', n: 4, text: 'Defeat 4 man-eaters' }, { t: 'talk', npc: 'moss', text: 'Return to Moss' }], done: 'My meadows thank you.', reward: { xp: 450, coins: 160, item: { base: 'potion' } }, repeat: true, scale: true },
  { id: 's_bran', giver: 'bran', level: 16, title: 'Gold Fever', intro: ['Golden creatures make the guards nervous. Hunt one down.'], steps: [{ t: 'kill', elite: true, n: 1, text: 'Defeat a golden creature' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }], done: 'Nicely done.', reward: { xp: 700, coins: 260 }, repeat: true, scale: true },
  { id: 's_rowan', giver: 'rowan', level: 12, title: 'Helping Hands', intro: ['A home is never finished. Make yours a little nicer: twelve more things, anything you like.'], steps: [{ t: 'build', n: 12, text: 'Place 12 objects on your land' }, { t: 'talk', npc: 'rowan', text: 'Return to Elder Rowan' }], done: 'Lovely work.', reward: { xp: 150, coins: 60 }, repeat: true, scale: true },
];

// ---- World bosses woven into the story (inserted before each quest's final report)
const bossStep = (id, step) => { const q = MAIN.find((m) => m.id === id); q.steps.splice(q.steps.length - 1, 0, step); };
// (the first world bosses are for groups, not a story step: early chapters send you through the
// new faction regions instead; world bosses join the story from Asterion, level 20, on)
const regionSteps = (id, intro, steps) => { const q = MAIN.find((m) => m.id === id); q.intro = [...q.intro, intro]; q.steps.splice(q.steps.length - 1, 0, ...steps); };
regionSteps('m5', 'And mind the Saltreed road, south-east of here: bandits have set up camp there and they take a toll in bronze. Chase them off.', [
  { t: 'visit', x: 101, y: 149, r: 10, label: 'The bandit camp on Saltreed Flats', text: 'Find the bandit camp on Saltreed Flats' },
  { t: 'kill', kind: 'bandit', n: 4, text: 'Chase off 4 bandit cutthroats' },
]);
regionSteps('m7', 'Goblins in war paint have dug in at Hollowroot Wood, to the south-west. They carry shields now. Someone is arming them.', [
  { t: 'visit', x: -178, y: 120, r: 10, label: 'The goblin warcamp in Hollowroot Wood', text: 'Scout the goblin warcamp in Hollowroot Wood' },
  { t: 'kill', kind: 'goblin_raider', n: 4, text: 'Defeat 4 goblin raiders' },
  { t: 'kill', kind: 'goblin_shield', n: 2, text: 'Defeat 2 goblin shieldbearers' },
]);
regionSteps('m9', 'One more thing: the dead are marching in rank now, with shields and a banner, in the Bone Orchard far to the south-east. Go and see. Carefully.', [
  { t: 'visit', x: 185, y: 274, r: 12, label: 'The skeleton legion in the Bone Orchard', text: 'Find the skeleton legion in the Bone Orchard' },
  { t: 'kill', kind: 'skel_legionary', n: 5, text: 'Defeat 5 skeleton legionaries' },
  { t: 'kill', kind: 'skel_centurion', n: 1, text: 'Defeat a skeleton centurion' },
]);
bossStep('m13', { t: 'kill', kind: 'asterion', n: 1, text: 'Defeat Asterion in the Broken Labyrinth' });
{ const q = MAIN.find((m) => m.id === 'm14'); const i = q.steps.findIndex((x) => x.kind === 'pumpking'); q.steps[i] = { t: 'kill', kind: 'mordrek', n: 1, text: 'Defeat Mordrek the Lich in the Bone Orchard' }; }
bossStep('m15', { t: 'kill', kind: 'bellwraith', n: 1, text: 'Defeat the Bellwraith in the Drowned Hollow' });
MAIN.find((m) => m.id === 'm15').reward = { xp: 12000, coins: 5000, item: { base: 'gold_sword', rarity: 4 }, title: 'Bellringer' };

// ---- Chapters 9–11: after the bell rings (levels 30–40)
MAIN.push(
  {
    id: 'm16', chapter: 9, title: 'Something Stirs', giver: 'seren', level: 30,
    intro: ['You rang the bell. Good. But listen to the stars, Bellringer: the toll woke more than joy.', 'In the south-west the gardens are growing thorns as tall as houses. Bring me thornseeds from the man-eaters so I can read them.'],
    steps: [{ t: 'collect', item: 'seed', n: 6, from: ['flower', 'thornmother'], chance: 0.6, text: 'Collect 6 thornseeds from man-eaters' }, { t: 'kill', kind: 'troll', n: 3, text: 'Defeat 3 trolls' }, { t: 'talk', npc: 'seren', text: 'Return to Seren' }],
    done: 'The seeds speak of a mother of thorns, angry at being woken. She must be stopped before her garden reaches Riverhub.',
    reward: { xp: 16000, coins: 3000, item: { base: 'starfall_charm', rarity: 3 } },
  },
  {
    id: 'm17', chapter: 9, title: 'The Thorn Gardens', giver: 'seren', level: 32,
    intro: ['The Thornmother sits in her garden and does not move. She does not need to.', 'Bring friends, watch the ground, and cut her down.'],
    steps: [{ t: 'level', n: 33, text: 'Reach level 33' }, { t: 'kill', kind: 'thornmother', n: 1, text: 'Defeat the Thornmother in the Thorn Gardens' }, { t: 'talk', npc: 'seren', text: 'Return to Seren' }],
    done: 'The thorns are withering. But the stars still flicker in the north. Something cold is laughing.',
    reward: { xp: 22000, coins: 5000, item: { base: 'dragon_amulet', rarity: 3 } },
  },
  {
    id: 'm18', chapter: 10, title: 'Winter\u2019s Fang', giver: 'bran', level: 34,
    intro: ['Seren told me. Frost in the north, in summer! Wolfmen and trolls coming down from Frostbarrow.', 'Bring me frost shards from them. I want to know what we are facing.'],
    steps: [{ t: 'collect', item: 'frost', n: 8, from: ['wolfman', 'troll', 'orc', 'kragg'], chance: 0.4, text: 'Collect 8 frost shards' }, { t: 'kill', kind: 'wolfman', n: 12, text: 'Defeat 12 wolfmen' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }],
    done: 'These shards hum with the same magic as the bell. Kragg, the troll king of Frostbarrow, wants the bell silenced. Forever.',
    reward: { xp: 26000, coins: 6000, item: { base: 'moonsilver_sword', rarity: 3 } },
  },
  {
    id: 'm19', chapter: 10, title: 'The Frostking', giver: 'bran', level: 35,
    intro: ['Kragg is bigger than a house and twice as angry. Don\u2019t stand where he lands.'],
    steps: [{ t: 'level', n: 36, text: 'Reach level 36' }, { t: 'kill', kind: 'kragg', n: 1, text: 'Defeat Kragg the Frostking in Frostbarrow' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }],
    done: 'You beat KRAGG? The north is thawing already. But Seren has gone pale. She says the real enemy has woken.',
    reward: { xp: 32000, coins: 8000, item: { classGear: 'torso', rarity: 4 } },
  },
  {
    id: 'm20', chapter: 11, title: 'The Night Eternal', giver: 'seren', level: 37,
    intro: ['A hundred years ago someone drowned the bell. Not the river. Someone.', 'Umbra. The vampire who wants a night that never ends. Kragg, the Thornmother, the Bellwraith: all of them were his doing.', 'Hunt his children and bring me their fangs, and dusk crystals from the creatures of the night. I will forge you a light he cannot hide from.'],
    steps: [{ t: 'collect', item: 'fang', n: 6, from: ['vampire'], chance: 0.55, text: 'Collect 6 vampire fangs' }, { t: 'collect', item: 'dusk', n: 6, from: ['bat', 'eyeball', 'ghost', 'skeleton', 'zombie', 'wolfman'], chance: 0.3, text: 'Collect 6 dusk crystals' }, { t: 'kill', elite: true, n: 5, text: 'Defeat 5 golden creatures' }, { t: 'talk', npc: 'seren', text: 'Return to Seren' }],
    done: 'It\u2019s done: the Dawnlight. Carry it into Gloomhollow, and end this.',
    reward: { xp: 40000, coins: 10000, item: { classGear: 'hat', rarity: 4 } },
  },
  {
    id: 'm21', chapter: 11, title: 'Dawnbringer', giver: 'seren', level: 38,
    intro: ['Gloomhollow, far to the north-east. Umbra waits there in the dark.', 'Every friend you\u2019ve made, every plot you\u2019ve built, every bell toll: it all comes down to this. Reach your full strength, then bring the dawn.'],
    steps: [{ t: 'level', n: 40, text: 'Reach level 40' }, { t: 'kill', kind: 'umbra', n: 1, text: 'Defeat Umbra, the Night Eternal, in Gloomhollow' }, { t: 'talk', npc: 'rowan', text: 'Return to Elder Rowan in Riverhub' }],
    done: 'The sun is rising over the valley, and for the first time in a hundred years it stays. You did this, Dawnbringer. …Wait. Do you hear that? On the plaza. The statue’s hood just moved.',
    reward: { xp: 0, coins: 25000, item: { base: 'kingsblade', rarity: 4 }, title: 'Dawnbringer' },
  },
);

// Late-game repeatables
SIDE.push(
  { id: 's_seren', giver: 'seren', level: 30, title: 'Starlit Hunt', intro: ['The stars point to a golden beast. Hunt it.'], steps: [{ t: 'kill', elite: true, n: 2, text: 'Defeat 2 golden creatures' }, { t: 'kill', kind: 'orc', n: 6, text: 'Defeat 6 orcs' }, { t: 'talk', npc: 'seren', text: 'Return to Seren' }], done: 'The stars are pleased.', reward: { xp: 1400, coins: 500 }, repeat: true, scale: true },
  { id: 's_bounty', giver: 'bran', level: 20, title: 'Boss Bounty', intro: ['The board has a bounty on any world boss. Pick one, bring proof.'], steps: [{ t: 'kill', worldBoss: true, n: 1, text: 'Defeat any world boss' }, { t: 'talk', npc: 'bran', text: 'Claim the bounty from Bran' }], done: 'Here\u2019s the bounty. The valley owes you.', reward: { xp: 900, coins: 600, item: { base: 'potion' } }, repeat: true, scale: true },
  { id: 's_ilsa2', giver: 'ilsa', level: 14, title: 'Pack Hunt', intro: ['Wolfmen hunt in packs. So do we.'], steps: [{ t: 'kill', kind: 'wolfman', n: 8, text: 'Defeat 8 wolfmen (night)' }, { t: 'talk', npc: 'ilsa', text: 'Report to Ranger Ilsa' }], done: 'Clean work.', reward: { xp: 700, coins: 260 }, repeat: true, scale: true },
  // the faction regions: each has a camp to find and its people to push back
  { id: 's_lizards', giver: 'fen', level: 9, title: 'Scales in Duskmire', intro: ['The lizardfolk of Duskmire, down south, have started guarding the fords with spears. My fishing nets keep going missing.', 'Go and have a look, and teach their guards some manners.'], steps: [{ t: 'visit', x: -63, y: 324, r: 12, label: 'The lizardfolk fords in Duskmire', text: 'Find the lizardfolk fords in Duskmire' }, { t: 'kill', kind: 'lizard', n: 6, text: 'Defeat 6 lizardfolk' }, { t: 'kill', kind: 'lizard_guard', n: 2, text: 'Defeat 2 lizard guards' }, { t: 'talk', npc: 'fen', text: 'Return to Old Fen' }], done: 'My nets! Well, what’s left of them. Thank you.', reward: { xp: 700, coins: 260 }, repeat: true, scale: true },
  { id: 's_steppe', giver: 'ilsa', level: 11, title: 'The Steppe Road', intro: ['Bandits on the Ashen Steppe, far west, are robbing every cart that passes. Their captain wears a red plume.', 'Find their camp and bring that captain down.'], steps: [{ t: 'visit', x: -344, y: -67, r: 12, label: 'The bandit camp on the Ashen Steppe', text: 'Find the bandit camp on the Ashen Steppe' }, { t: 'kill', kind: 'bandit', n: 6, text: 'Defeat 6 bandit cutthroats' }, { t: 'kill', kind: 'bandit_captain', n: 1, text: 'Defeat a bandit captain' }, { t: 'talk', npc: 'ilsa', text: 'Report to Ranger Ilsa' }], done: 'The carts will roll again. Good work.', reward: { xp: 900, coins: 320 }, repeat: true, scale: true },
  { id: 's_raiders', giver: 'bran', level: 13, title: 'Raiders from the North', intro: ['Frost raiders come down from Frostbarrow, north-west, in furs and iron. They burn what they can’t carry.', 'Push them back before they reach the farms.'], steps: [{ t: 'visit', x: -212, y: -315, r: 12, label: 'The raider camp below Frostbarrow', text: 'Find the raider camp below Frostbarrow' }, { t: 'kill', kind: 'frost_raider', n: 6, text: 'Defeat 6 frost raiders' }, { t: 'kill', kind: 'raider_archer', n: 2, text: 'Defeat 2 raider archers' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }], done: 'That’ll keep them up in the snow for a while.', reward: { xp: 1100, coins: 380 }, repeat: true, scale: true },
  { id: 's_warband', giver: 'bran', level: 16, title: 'The War Drums', intro: ['Hear that? Drums, from the ruins of the Labyrinth up north. An orc warband is gathering there, berserkers and all.', 'Break it up before it marches.'], steps: [{ t: 'visit', x: -76, y: -393, r: 12, label: 'The orc warband at the Broken Labyrinth', text: 'Find the orc warband at the Broken Labyrinth' }, { t: 'kill', kind: 'orc_berserker', n: 4, text: 'Defeat 4 orc berserkers' }, { t: 'kill', kind: 'drummer', n: 1, text: 'Silence an orc war drummer' }, { t: 'talk', npc: 'bran', text: 'Report to Watchman Bran' }], done: 'The drums have stopped. For now.', reward: { xp: 1400, coins: 460 }, repeat: true, scale: true },
  { id: 's_fen2', giver: 'fen', level: 10, title: 'Goblin Trouble', intro: ['Goblins are raiding the fishing huts! Drive them off.'], steps: [{ t: 'kill', kind: 'goblin', n: 10, text: 'Defeat 10 goblins' }, { t: 'kill', kind: 'shaman', n: 2, text: 'Defeat 2 goblin shamans' }, { t: 'talk', npc: 'fen', text: 'Return to Old Fen' }], done: 'Those little green thieves! Thank you.', reward: { xp: 500, coins: 220 }, repeat: true, scale: true },
);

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
export const BUILD_LEVEL = 11; // building happens on your own plot, which you can claim from level 11 (CLAIM_LEVEL)
