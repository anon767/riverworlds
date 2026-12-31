// Townsfolk: one ordinary person per town who strolls around, pauses, and says hello.
// The server walks them (so everyone sees them in the same place) and sends their positions
// a few times a second; clients glide between updates.
import { TILE } from '../shared/catalog.js';
import { ARRIVE_AT } from '../shared/lore.js';

const SPEED = 42; // px/s: an unhurried stroll

const FOLK = [
  {
    key: 'folk_riverhub', name: 'Hob the Townsman', town: 'riverhub', r: 12,
    look: { bt: 'male', skin: 'olive', head: 'human', hair: 'bedhead', hairColor: 'dark_brown', torso: 'longsleeve', torsoColor: 'forest', legs: 'cuffed', legsColor: 'tan', feet: 'boots', feetColor: 'brown', weapon: null },
    lines: [
      'Lovely day for a walk, isn’t it?',
      'Mind the slimes past the bridge. They nibble.',
      'I’ve lived in Riverhub all my life. Never once looked under that hood. Never will.',
      'They say the bell is still ringing, down at the bottom of the river. I hear it some nights.',
      'Marta’s potions are worth every coin. Trust me.',
      'If you build a chest at home, you won’t lose your coins when you fall. Learned that the hard way.',
      'That cat talks, you know. Don’t tell anyone I said so.',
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

export class Townsfolk {
  constructor(world) {
    this.world = world;
    this.list = [];
    FOLK.forEach((f, i) => {
      const town = f.town === 'riverhub' ? { x: ARRIVE_AT[0], y: ARRIVE_AT[1] } : world.gen.towns.find((t) => t.key === f.town);
      if (!town) return;
      const home = this.freeSpot(town.x, town.y);
      this.list.push({
        id: 950 + i, key: f.key, kind: 'folk', name: f.name, look: f.look, lines: f.lines,
        home, r: f.r, x: (home.x + 0.5) * TILE, y: (home.y + 0.5) * TILE, face: 0, moving: false, goal: null, wait: 1 + Math.random() * 3,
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
      const a = Math.random() * Math.PI * 2, d = (2 + Math.random() * (n.r - 2)) * TILE;
      const gx = (n.home.x + 0.5) * TILE + Math.cos(a) * d, gy = (n.home.y + 0.5) * TILE + Math.sin(a) * d;
      if (this.clear(n.x, n.y, gx, gy)) return { x: gx, y: gy };
    }
    return null;
  }

  step(dt) {
    for (const n of this.list) {
      if (n.wait > 0) { n.wait -= dt; n.moving = false; continue; }
      if (!n.goal) { n.goal = this.pickGoal(n); if (!n.goal) { n.wait = 2; continue; } }
      const dx = n.goal.x - n.x, dy = n.goal.y - n.y, d = Math.hypot(dx, dy);
      if (d < 2) { n.goal = null; n.moving = false; n.wait = 2 + Math.random() * 6; if (Math.random() < 0.4) n.face = 0; continue; }
      const st = Math.min(d, SPEED * dt);
      const nx = n.x + (dx / d) * st, ny = n.y + (dy / d) * st;
      if (this.blocked(nx, ny)) { n.goal = null; n.moving = false; n.wait = 1 + Math.random() * 2; continue; } // never step into anything
      n.x = nx; n.y = ny;
      n.moving = true;
      n.face = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0);
    }
  }

  // static info for the NPC list (positions follow in 'folk' updates)
  npcs() { return this.list.map((n) => ({ id: n.id, key: n.key, kind: 'folk', name: n.name, look: n.look, lines: n.lines, x: Math.round(n.x), y: Math.round(n.y), face: n.face })); }
  positions() { return this.list.map((n) => [n.id, Math.round(n.x), Math.round(n.y), n.face, n.moving ? 1 : 0]); }
}
