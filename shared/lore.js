// The story bible. Riverworlds is a river that flows between worlds; where it bends lies
// Riverhub, a town built around the statue of Vael, the Undertide, Lord of Riverworlds.
// Vael sleeps beneath the water and the river is its dream. People who fall asleep in other
// worlds are sometimes carried here: the Dreamers (the players). Moth, an enormous cat,
// is waiting for them in the Dreaming Room. Nobody knows what Moth is.
//
// The big questions stay open on purpose (see MYSTERIES). Only the bell is ever answered.

// where things stand on the plaza (tiles): the statue's anchor, Moth, where dreamers arrive
export const STATUE_AT = [-1, 1];
export const MOTH_AT = [1, 1];
export const ARRIVE_AT = [0, 3];
// the Shrine of Waking on the north road: where the river returns dreamers who fall
export const SHRINE_AT = [-1, -24];
export const RESPAWN_AT = [0, -22];
export const respawnDelay = (level) => 4000 + Math.floor((level - 1) / 8) * 1000; // 4 s, up to 8 s at level 40
export const FALL_LINES = ['You sink beneath the river…', 'The water is cold, then warm, then nothing at all…', 'Somewhere far below, something turns in its sleep…'];
export const SHRINE_LINES = ['A basin of still, glowing water under the torii. A small hooded figure is carved into the stone behind it, its face worn smooth.', 'When dreamers fall, the river carries them here. The water remembers your shape.'];

export const DEITY = { name: 'Vael', title: 'the Undertide', full: 'Vael, the Undertide', epithet: 'Lord of Riverworlds' };

// ---- the Dreaming Room -------------------------------------------------------------
// beats: { say } Moth speaks · { mood } changes Moth's pose · { ask: i } asks ORIGIN[i]
// {name} is replaced by the player's name.
export const PROLOGUE = ['You were somewhere else.', 'Then you were falling.', 'Then: the sound of water.'];

const LORE_BEATS = [
  { say: 'This is the Dreaming Room. When people fall asleep in other worlds, the river sometimes… borrows them. And sets them down here.' },
  { say: 'Below us lies Riverhub, an old town at the bend of the river. It belongs to Vael.' },
  { mood: 'proud', say: 'Vael, the Undertide. Lord of Riverworlds. It sleeps beneath the water, and the river is its dream.' },
  { say: 'Once, Vael’s bronze bell rang over Riverhub, and the dark kept its distance.' },
  { mood: 'sad', say: 'A hundred years ago someone drowned the bell. Vael fell silent. And every night since, the dark has crept a little closer to the town.' },
  { mood: 'tilt', say: 'So the river went looking for help. And it brought me… you. Hm.' },
];

export const INTRO = [
  { mood: 'wake', say: 'Oh good, you’re awake. The last one took three days.' },
  { say: 'Don’t scream. Everyone screams. I’m Moth.' },
  { mood: 'smug', say: 'Yes, I’m large. You’re small. We’ll both get used to it.' },
  ...LORE_BEATS,
  { mood: 'lean', say: 'Let me look at you properly. Tell me a little about yourself.' },
  { ask: 0 }, { ask: 1 }, { ask: 2 }, { ask: 3 },
  { mood: 'smug', say: 'Hmm. Yes. You’ll do.' },
  { say: 'My name you know. Yours… oh, I know it already, {name}. The river told me.' },
  { mood: 'tilt', say: 'Don’t look at me like that.' },
  { say: 'Go down to the town and find Elder Rowan, the worried one with the beard. He will know what to do with you.' },
  { mood: 'smug', say: 'If you fall out there, the river will carry you back to the Shrine of Waking on the north road. Try not to make a habit of it.' },
  { mood: 'lean', say: 'Oh, and {name}? There is a statue of Vael on the plaza. Whatever you do…' },
  { mood: 'glow', say: '…don’t look under the hood.' },
  { mood: 'wake', say: 'Now close your eyes.' },
];

// for players who arrived before the Dreaming Room existed
export const REVISIT = [
  { mood: 'wake', say: 'You again. You’ve been here before, {name}. You just don’t remember it.' },
  { mood: 'smug', say: 'Most dreamers don’t. It’s fine. I remember for everyone.' },
  ...LORE_BEATS,
  { mood: 'smug', say: 'Which is where you come in. You already have, actually. Keep going.' },
  { mood: 'lean', say: 'And {name}? The statue on the plaza. Whatever you do…' },
  { mood: 'glow', say: '…don’t look under the hood.' },
  { mood: 'wake', say: 'Now close your eyes.' },
];

// Moth asks the origin questions in its own voice and reacts to each answer
export const ASK = [
  { q: 'Where did you come from, before the river took you?', r: ['A river child. Vael will like you.', 'You smell faintly of bread. I approve.', 'Quiet feet. Good. Some things here shouldn’t hear you coming.', 'Stone hands. Riverhub could use those.', 'A bookworm. Good. Somebody here should read the old signs.'] },
  { q: 'And when you were small, what did you do all day?', r: ['So you’ve been hit before. Useful.', 'I climb things too. We’re practically related.', 'A haggler. Marta will hate you. Wonderful.', '…You were kind to animals. I’ll remember that.', 'Reading. I like reading too. Mostly I sit on the books.'] },
  { q: 'Once, trouble came to your home. What did you do?', r: ['Brave or foolish. Usually both.', 'Clever. Clever lives longer.', 'Then you know what it is to keep others safe. Good.', 'A silver tongue. Careful, the river listens to promises.', 'Clever and quick. Traps are just patience with teeth.'] },
  { q: 'Last one. Everyone who washes up here is looking for something. What are you looking for?', r: ['Glory. The monsters will be delighted to oblige.', 'Fortune. There is plenty buried here. Mostly under monsters.', 'A home. Build one, and the river may let you keep it.', 'Adventure. Obviously. You’ll get more than you asked for.', 'Magic. The river has plenty, and it doesn’t like to share. You’ll do well.'] },
];

// ---- the statue ---------------------------------------------------------------------
export const PLAQUE = ['VAEL · THE UNDERTIDE · LORD OF RIVERWORLDS', '“Who sleeps, so that we may wake.”'];
export const SCRATCHED = 'Below, scratched into the stone by a later hand: when the bell sleeps, the river dreams.';

// what the statue looks like for you, by story progress (stage 0..3)
export function statueStage(done = []) {
  if (done.includes('m21')) return 3; // its eyes are open
  if (done.includes('m15')) return 2; // the bell rang: its hands glow
  if (done.includes('m5')) return 1;  // bell shards found: a faint hum
  return 0;
}
export const STATUE_LINES = [
  'The statue’s cupped hands are empty, as if something used to rest in them. Under the hood there is no face, only smooth, dark stone.',
  'As you come close, the bell shards in your pack begin to hum. The statue’s empty hands seem to lean towards them.',
  'Since the bell rang again, a warm light gathers in the statue’s hands. Sometimes, in the corner of your eye, the hood turns towards you.',
  'Two pale lights burn under the hood now. They follow you across the plaza. Moth won’t talk about it.',
];
export const HOOD = [
  'You lean in and look under the hood.',
  'For a moment there is only darkness. Then water, very deep, and very far down. Something in it is looking up.',
  'It knows you.',
  'Behind you, a cat clears its throat. “I said don’t.”',
];

// ---- Moth in town -------------------------------------------------------------------
// whispers by how far you are in the story; one is picked each time you talk to it
export const MOTH_WHISPERS = [
  // before chapter 3
  ['Rowan worries. It’s his hobby. Let him.', 'Fall down out there and the river brings you back to the shrine on the north road. It always does. So far.', 'Dreamers fight each other in the old arenas. Nobody remembers who built them. The river finds it entertaining.', 'You looked under the hood yet? No? Good.', 'The plaza feels smaller with you in it. That’s a compliment.', 'Build something. The river likes dreamers who stay.', 'I sleep in the Dreaming Room. Don’t visit. You can’t, anyway.'],
  // chapters 3–8: hunting the bell
  ['The reeds talk too much. They always have.', 'Bell bronze tastes of copper and old promises. Don’t ask me how I know.', 'There used to be seven beds in the Dreaming Room. Used to. Now there are seven beds.', 'The river runs uphill under the bridge at night. Don’t look at it for too long.', 'You’re getting stronger. It’s noticed.'],
  // after the bell rang
  ['You rang the bell. Vael rolled over in its sleep. I felt it in my whiskers.', 'Someone drowned the bell. Someone. Seren will tell you who. Seren is usually right.', 'The statue watches you now. It watched me for a thousand years first. You get used to it.', 'Sleep well tonight. Or don’t. The river is listening either way.'],
  // after the final chapter
  ['…It’s awake. That wasn’t supposed to happen yet.', 'Don’t look at me. I said not yet. Nobody listens to the cat.', 'When Vael opens its eyes, the dream ends. All of it. Ask yourself what that makes you.'],
];
export function mothStage(done = []) {
  if (done.includes('m21')) return 3;
  if (done.includes('m15')) return 2;
  if (done.includes('m3')) return 1;
  return 0;
}

// ---- dream fragments: the first time you fell a world boss, you dream ---------------
export const FRAGMENTS = {
  gloop: 'You dream of a river with no banks. Something vast turns over in its sleep beneath it, and the water forms a word you almost understand.',
  vespa: 'You dream of a bell ringing under water. Every toll is a heartbeat. Then it stops, and something begins to dream instead.',
  grubnak: 'You dream of a hooded figure kneeling by the river, carving a face into stone. It carves your face. Then it scrapes it away.',
  asterion: 'You dream of a maze with seven doors. Six stand open. Behind the seventh a cat is waiting, and it is not small.',
  ignivar: 'You dream of a red wyrm circling the drowned bell, breathing on the river until it boils. It is not trying to destroy the bell. It is trying to bring it back up.',
  mordrek: 'You dream of Riverhub a hundred years ago. The townsfolk scratch the statue’s face away with knives. They are crying. They are afraid of what it looked like.',
  bellwraith: 'You dream that you are the bell, sinking. Hands push you down. They wear rings you have seen somewhere before.',
  thornmother: 'You dream of the Dreaming Room. All seven beds are full, and every sleeper has your face.',
  kragg: 'You dream of Moth at the edge of the world, speaking to something under the water. “Not yet,” Moth says. “They’re not ready.”',
  umbra: 'You dream of Vael opening its eyes. The river stops. Every dreamer in Riverhub wakes up at once, somewhere else. You don’t.',
};

// ---- the journal: the open questions of Riverworlds ----------------------------------
// `when` unlocks the question; `answer` (if any) closes it.
export const MYSTERIES = [
  { id: 'river', q: 'Why did the river bring me here?', when: () => true },
  { id: 'moth', q: 'What is Moth, and how did it know my name?', when: () => true },
  { id: 'hood', q: 'What is under the statue’s hood?', when: (s) => s.lore?.includes('hood') || s.lore?.includes('statue') },
  { id: 'bell', q: 'Who drowned Vael’s bell?', when: (s) => s.done.includes('m1'), answer: (s) => s.done.includes('m20') && 'Umbra, the Night Eternal. Seren read it in the stars.' },
  { id: 'beds', q: 'Why are there seven beds in the Dreaming Room?', when: (s) => s.done.includes('m3') },
  { id: 'face', q: 'Why did the people of Riverhub scratch away Vael’s face?', when: (s) => s.lore?.includes('f:mordrek') },
  { id: 'wake', q: 'What happens when Vael wakes up?', when: (s) => s.done.includes('m15') },
];

// little lines of colour for loading screens and the title
export const TAGLINES = [
  'The bell is drowned. The river is dreaming.',
  'Vael sleeps beneath the water. Don’t look under the hood.',
  'The river borrows dreamers from other worlds. It doesn’t always give them back.',
];

// ---- Moth's lessons: short dreams at turning points, where Moth explains why you do what you do.
// Each plays once per dreamer (server/game.js mothDream), when no creature is hunting you.
export const MOTH_DREAMS = {
  // level 5: the dash
  dash: [
    { mood: 'wake', say: 'Back again, {name}? Sit. I want to show you something.' },
    { mood: 'lean', say: 'Some things you can block. Some things you can outrun. And some things, you simply have to not be there when they land.' },
    { mood: 'smug', say: 'Watch the ground. Before the big ones strike, it tells you: a ring, a shadow, a line of light.' },
    { mood: 'tilt', say: 'Then dash. Space, or the wind button. For a heartbeat you’re quicker than anything in this valley, and nothing can touch you.' },
    { mood: 'smug', say: 'Don’t waste it running to the shops. It needs a breath to come back. Go on. Be elsewhere.' },
  ],
  // your first skill point (level 2)
  skills: [
    { mood: 'wake', say: 'You’re dreaming again, {name}. Don’t worry. It’s only me.' },
    { mood: 'lean', say: 'You felt it, didn’t you? When you grew stronger, something in you woke up.' },
    { mood: 'smug', say: 'The river remembers everything you were before it found you. Each time you grow, it gives a little of it back. That’s a skill point.' },
    { mood: 'tilt', say: 'Spend it in your book of skills (T). Every skill in there is something your hands already knew how to do. They just forgot.' },
    { mood: 'lean', say: 'Skills cost mana, the blue in you. It’s the same water the river is made of. It flows back on its own, faster in town, and a blue potion fills it at once.' },
    { mood: 'smug', say: 'Run dry in the middle of a fight and you’ll find out why I nap so much. Go on. Wake up.' },
  ],
  // your first knockout
  health: [
    { mood: 'sad', say: 'There you are. You fell. Everyone falls the first time, {name}.' },
    { mood: 'lean', say: 'The red in you is your life. When it runs out, the river carries you back to the nearest shrine or town. It always will. It doesn’t let go of its dreamers that easily.' },
    { mood: 'tilt', say: 'But the river keeps a tenth of the coins you were carrying. It likes shiny things. Keep the rest in a chest, once you have a home.' },
    { mood: 'wake', say: 'Your life comes back slowly on its own. Faster from a well, faster still from a red potion. R drinks one.' },
    { mood: 'smug', say: 'And run when you have to. Bravery is for people who come back. You will. Wake up.' },
  ],
  // your first piece of gear
  items: [
    { mood: 'tilt', say: 'Shiny. You picked something up.' },
    { mood: 'lean', say: 'Things in this valley keep a little of whoever carried them before. That’s why one sword can be better than another sword.' },
    { mood: 'smug', say: 'Wear what makes you stronger. C opens your bag. Grey is plain, green is good, blue is rare, purple is… well. Gold has a story in it.' },
    { mood: 'lean', say: 'Some weapons can hold a rune. Ysolde in Riverhub knows how. She won’t tell you where the runes come from.' },
    { mood: 'smug', say: 'I will, one day. Wake up.' },
  ],
  // level 6: the world bosses stir
  bosses: [
    { mood: 'wake', say: 'Something big is awake out there. You felt it too.' },
    { mood: 'sad', say: 'Old things sleep in this valley, each in a lair of its own. While the bell rang, they stayed asleep. Now nothing keeps them quiet.' },
    { mood: 'lean', say: 'They’re too strong for one dreamer. Bring friends. And watch the ground: when it turns red, move.' },
    { mood: 'tilt', say: 'When one of them falls, it dreams. Sometimes it dreams of Vael. Remember those dreams for me.' },
    { mood: 'smug', say: 'The skull (K) shows you where they sleep. Don’t wake them all at once. Wake up.' },
  ],
  // level 10: who are you going to be?
  class: [
    { mood: 'wake', say: 'Ten times you’ve grown, {name}. The river is asking a question now.' },
    { mood: 'lean', say: 'Who are you going to be?' },
    { mood: 'tilt', say: 'Bran at the north gate teaches the Knight: steel and nerve. Ilsa in the western pines teaches the Ranger: patience and distance. Moss in the meadows teaches the Mage: fire, frost and the river itself.' },
    { mood: 'smug', say: 'Choose one. Your skills will follow your choice. And whichever you pick, I already knew.' },
  ],
  // level 11: a place of your own
  home: [
    { mood: 'proud', say: 'You’ve walked a long way for someone who woke up in an attic.' },
    { mood: 'lean', say: 'Elder Rowan wants you to have a home. Give the river your name for good (make an account), then claim a plot of land and build anything at all.' },
    { mood: 'tilt', say: 'A chest at home keeps your coins safe when you fall. A garden keeps you coming back.' },
    { mood: 'smug', say: 'Places matter here. The river remembers where people loved something. Wake up.' },
  ],
};
