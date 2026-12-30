// NPC merchants: a shopkeeper in Riverhub with personal rotating stock, and a
// wandering merchant who sets up camp somewhere random for a few minutes with
// rare goods (announced to everyone, shown on the minimap).
import { TILE, terrainWalkable } from '../shared/catalog.js';

const WANDER_EVERY = [10 * 60000, 18 * 60000];
const WANDER_STAY = 8 * 60000;
export const SHOP_WINDOW = 30 * 60000; // shop stock rotates every 30 minutes

const LOOKS = [
  { bt: 'female', skin: 'olive', head: 'human_f', hair: 'bob', hairColor: 'dark_brown', torso: 'cardigan', torsoColor: 'maroon', legs: 'skirt', legsColor: 'navy', feet: 'shoes', feetColor: 'brown', weapon: null },
  { bt: 'male', skin: 'taupe', head: 'human', hair: 'curly', hairColor: 'gray', torso: 'leather', torsoColor: 'brown', legs: 'pantaloons', legsColor: 'purple', feet: 'boots', feetColor: 'black', weapon: null },
  { bt: 'male', skin: 'light', head: 'human', hair: 'long', hairColor: 'platinum', torso: 'sleeveless', torsoColor: 'teal', legs: 'cuffed', legsColor: 'tan', feet: 'boots', feetColor: 'walnut', weapon: null },
];
const NAMES = ['Wandering Wim', 'Odd Olga', 'Peddler Pim', 'Mysterious Mara', 'Trader Tobi'];

export class Merchants {
  constructor(world, isSafe, announce) {
    this.world = world;
    this.isSafe = isSafe;
    this.announce = announce;
    this.npcs = new Map();
    this.npcs.set(1, { id: 1, kind: 'shop', name: 'Marta the Merchant', x: -2 * TILE + 16, y: -2 * TILE + 26, look: LOOKS[0], face: 0 });
    this.nextWander = Date.now() + 60000;
    this.wanderSeq = 2;
    this.dirty = true;
  }

  list() { return [...this.npcs.values()].map((n) => ({ id: n.id, kind: n.kind, name: n.name, x: n.x, y: n.y, look: n.look, face: n.face, until: n.until || 0 })); }

  step(now) {
    for (const n of this.npcs.values()) {
      if (n.kind === 'wanderer' && now > n.until) {
        this.npcs.delete(n.id);
        this.dirty = true;
        this.announce(`🎒 ${n.name} packed up and moved on.`);
      }
    }
    if (now >= this.nextWander) {
      this.nextWander = now + WANDER_EVERY[0] + Math.random() * (WANDER_EVERY[1] - WANDER_EVERY[0]);
      this.spawnWanderer(now);
    }
  }

  spawnWanderer(now) {
    for (let tries = 0; tries < 40; tries++) {
      const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * 40;
      const tx = Math.round(Math.cos(a) * r), ty = Math.round(Math.sin(a) * r);
      if (this.isSafe(tx, ty) || this.world.solid(tx, ty) || !terrainWalkable(this.world.tile(tx, ty).g)) continue;
      const id = this.wanderSeq++;
      const n = { id, kind: 'wanderer', name: NAMES[id % NAMES.length], x: tx * TILE + 16, y: ty * TILE + 26, look: LOOKS[1 + (id % 2)], face: 0, until: now + WANDER_STAY, tx, ty };
      this.npcs.set(id, n);
      this.dirty = true;
      this.announce(`🎒 ${n.name} set up camp near (${tx}, ${ty}) with rare goods, for 8 minutes!`);
      return n;
    }
    return null;
  }

  near(p, id) {
    const n = this.npcs.get(id);
    return n && Math.hypot(n.x - p.s.x, n.y - p.s.y) < 3 * TILE ? n : null;
  }
}
