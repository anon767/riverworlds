// Townsfolk: ordinary people of the valley going about their day. The server walks them (so
// everyone sees them in the same place) and sends their positions a few times a second; clients
// glide between updates. Each has a spot, how far they roam, how fast, how long they linger, and
// optionally only comes out at night (with a lantern) or stays put (the fisher).
import { TILE } from '../shared/catalog.js';
import { ARRIVE_AT, MOTH_AT } from '../shared/lore.js';

const FOLK = [
  {
    key: 'folk_riverhub', name: 'Hob the Townsman', at: ARRIVE_AT, r: 12,
    look: { bt: 'male', skin: 'olive', head: 'human', hair: 'bedhead', hairColor: 'dark_brown', torso: 'longsleeve', torsoColor: 'forest', legs: 'cuffed', legsColor: 'tan', feet: 'boots', feetColor: 'brown', weapon: null },
    lines: [
      'Lovely day for a walk, isn’t it?',
      'Mind the slimes past the bridge. They nibble.',
      'I’ve lived in Riverhub all my life. Never once looked under that hood. Never will.',
      'They say the bell is still ringing, down at the bottom of the river. I hear it some nights.',
      'Marta’s potions are worth every coin. Trust me.',
      'Once you have a home, build a chest. You won’t lose your coins when you fall. Learned that the hard way.',
      'That cat talks, you know. Don’t tell anyone I said so.',
    ],
  },
  {
    // a small child forever chasing Moth around the plaza
    key: 'folk_pip', name: 'Pip', title: 'a village child', at: MOTH_AT, r: 4.5, speed: 74, wait: [0.3, 1.6], scale: 0.78, day: true,
    look: { bt: 'female', skin: 'light', head: 'human_f', hair: 'pixie', hairColor: 'ginger', torso: 'tshirt', torsoColor: 'yellow', legs: 'pants', legsColor: 'blue', feet: 'shoes', feetColor: 'brown', weapon: null },
    lines: [
      'Moth! MOTH! Come back! I just want to pet you!',
      'Mum says the statue doesn’t have a face. I checked. She’s right.',
      'Are you a dreamer? You look like a dreamer. You’ve got river in your hair.',
      'Moth sat on me yesterday. For an hour. I wasn’t allowed to move.',
      'When I grow up I’m going to find the bell. Or a dragon. Either.',
    ],
  },
  {
    // sits by the bridge, looking at the water
    key: 'folk_bea', name: 'Old Bea', title: 'the fisher', at: [2, 6], r: 0, face: 0,
    look: { bt: 'female', skin: 'olive', head: 'human_f', hair: 'long', hairColor: 'white', torso: 'cardigan', torsoColor: 'teal', legs: 'skirt', legsColor: 'brown', feet: 'boots', feetColor: 'brown', weapon: null },
    lines: [
      'Fifty years I’ve fished this river. Never caught a fish. Caught a bell rope once. It pulled back.',
      'The water’s warmer near the middle. Like something down there is still breathing.',
      'Don’t stare at the river after dark, dear. It stares back, and it has better manners than you.',
      'My grandmother heard the bell ring every evening. Then one evening it didn’t. Then the slimes came.',
      'Sit with me a while. Nobody sits with me.',
    ],
  },
  {
    // only out at night, walking the town with a lantern
    key: 'folk_dorran', name: 'Watchman Dorran', title: 'the night watch', at: [0, -2], r: 11, speed: 34, wait: [2, 5], night: true, lantern: true,
    look: { bt: 'male', skin: 'bronze', head: 'human', hair: 'plain', hairColor: 'dark_brown', hat: 'hood', hatColor: 'navy', torso: 'leather', torsoColor: 'brown', legs: 'pants', legsColor: 'charcoal', feet: 'boots', feetColor: 'black', weapon: 'spear', weaponMetal: 'iron' },
    lines: [
      'Evening, dreamer. All quiet. Mostly.',
      'Keep inside the lantern light. Things walk the riverbank at night now.',
      'Bran watches the north gate. I watch everything else. Somebody has to.',
      'If you hear the bell tonight, don’t go looking for it.',
    ],
  },
  {
    // sits by the travellers' campfire in Lanternrest and tells stories
    key: 'folk_fenwick', name: 'Old Fenwick', title: 'the storyteller', town: 'lanternrest', off: [4, 9], r: 0, face: 2,
    look: { bt: 'male', skin: 'taupe', head: 'human', hair: 'plain', hairColor: 'white', torso: 'cardigan', torsoColor: 'maroon', legs: 'pantaloons', legsColor: 'brown', feet: 'boots', feetColor: 'brown', weapon: null },
    lines: [
      'Sit, traveller. The fire’s warm and the night’s long. Want a story?',
      'Before the bell drowned, they say the lanterns here burned blue. Blue as Vael’s eyes.',
      'A dreamer once walked east past the last lantern. Came back a week later. Wouldn’t say a word about it. Just smiled.',
      'Corvin says the runes remember their makers. I say the makers remember the runes.',
      'Every lantern in this town was lit from one ember. Nobody remembers who carried it here.',
    ],
  },
  {
    key: 'folk_lanternrest', name: 'Wynn the Lamplighter', town: 'lanternrest', r: 8,
    look: { bt: 'female', skin: 'light', head: 'human_f', hair: 'long', hairColor: 'ginger', torso: 'cardigan', torsoColor: 'navy', legs: 'skirt', legsColor: 'charcoal', feet: 'shoes', feetColor: 'black', hat: 'hood', hatColor: 'brown', weapon: null },
    lines: [
      'Every lantern here has to be lit before dusk. Every single one.',
      'You came all the way from Riverhub? Brave. Or lost.',
      'Beyond the lanterns, the dark has teeth. Rest at the well before you go.',
      'Our flames came from Vael’s own embers, they say. They never quite go out.',
      'Corvin can put a rune into any blade. Even that one.',
    ],
  },
];

const SPEED = 42; // px/s: an unhurried stroll

export class Townsfolk {
  constructor(world) {
    this.world = world;
    this.list = [];
    FOLK.forEach((f, i) => {
      const town = f.town ? world.gen.towns.find((t) => t.key === f.town) : null;
      const at = f.at ? { x: f.at[0], y: f.at[1] } : town && f.off ? { x: town.x + f.off[0], y: town.y + f.off[1] } : town;
      if (!at) return;
      const home = this.freeSpot(at.x, at.y);
      this.list.push({
        id: 950 + i, key: f.key, kind: 'folk', name: f.title ? `${f.name}, ${f.title}` : f.name, look: f.look, lines: f.lines,
        home, r: f.r, speed: f.speed || SPEED, waitR: f.wait || [2, 8], scale: f.scale || 1, night: !!f.night, day: !!f.day, lantern: !!f.lantern, rest: f.face ?? 0,
        x: (home.x + 0.5) * TILE, y: (home.y + 0.5) * TILE, face: f.face ?? 0, moving: false, goal: null, wait: 1 + Math.random() * 3, hidden: false,
      });
    });
  }

  // the nearest walkable tile to (tx, ty)
  freeSpot(tx, ty) {
    for (let r = 0; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!this.blocked((tx + dx + 0.5) * TILE, (ty + dy + 0.5) * TILE)) return { x: tx + dx, y: ty + dy };
    return { x: tx, y: ty };
  }

  // a person's feet are ~16 px wide
  blocked(x, y) {
    const s = this.world.solid;
    return s(Math.floor((x - 8) / TILE), Math.floor(y / TILE)) || s(Math.floor((x + 8) / TILE), Math.floor(y / TILE)) || s(Math.floor(x / TILE), Math.floor((y + 6) / TILE));
  }

  clear(x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4);
    for (let i = 1; i <= n; i++) if (this.blocked(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)) return false;
    return true;
  }

  pickGoal(n) {
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * Math.PI * 2, d = (1 + Math.random() * Math.max(0.5, n.r - 1)) * TILE;
      const gx = (n.home.x + 0.5) * TILE + Math.cos(a) * d, gy = (n.home.y + 0.5) * TILE + Math.sin(a) * d;
      if (this.clear(n.x, n.y, gx, gy)) return { x: gx, y: gy };
    }
    return null;
  }

  step(dt, night = false) {
    for (const n of this.list) {
      // the night watch is only out after dark (and back at the start of their round each night)
      // the night watch is only out after dark; a child is home in bed by then
      if (n.night || n.day) {
        if (n.night ? !night : night) { if (!n.hidden) { n.hidden = true; n.x = (n.home.x + 0.5) * TILE; n.y = (n.home.y + 0.5) * TILE; n.goal = null; } continue; }
        n.hidden = false;
      }
      if (n.r <= 0) { n.moving = false; n.face = n.rest; continue; } // stays put (the fisher)
      if (n.wait > 0) { n.wait -= dt; n.moving = false; continue; }
      if (!n.goal) { n.goal = this.pickGoal(n); if (!n.goal) { n.wait = 2; continue; } }
      const dx = n.goal.x - n.x, dy = n.goal.y - n.y, d = Math.hypot(dx, dy);
      if (d < 2) { n.goal = null; n.moving = false; n.wait = n.waitR[0] + Math.random() * (n.waitR[1] - n.waitR[0]); if (Math.random() < 0.4) n.face = n.rest; continue; }
      const st = Math.min(d, n.speed * dt);
      const nx = n.x + (dx / d) * st, ny = n.y + (dy / d) * st;
      if (this.blocked(nx, ny)) { n.goal = null; n.moving = false; n.wait = 1 + Math.random() * 2; continue; } // never step into anything
      n.x = nx; n.y = ny;
      n.moving = true;
      n.face = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
    }
  }

  // static info for the NPC list (positions follow in 'folk' updates)
  npcs() { return this.list.map((n) => ({ id: n.id, key: n.key, kind: 'folk', name: n.name, look: n.look, lines: n.lines, x: Math.round(n.x), y: Math.round(n.y), face: n.face, scale: n.scale, lantern: n.lantern, hidden: n.hidden })); }
  positions() { return this.list.map((n) => [n.id, Math.round(n.x), Math.round(n.y), n.face, n.moving ? 1 : 0, n.hidden ? 1 : 0]); }
}
