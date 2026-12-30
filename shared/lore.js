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
