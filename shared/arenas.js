// The old arenas in the wild: the only places where dreamers can fight each other.
// Square stone rings with sand floors, four gates and banners in the arena's colour.
// WorldGen nudges each one onto dry land near its target spot; the server sends the
// resolved list to clients (welcome.arenas).
export const ARENA_HALF = 8; // floor + wall: tiles -8..8 around the centre; spectator walk at ±9

export const ARENA_DEFS = [
  { key: 'redsands', name: 'The Red Sands', color: '#c8402e', at: [72, -10] },
  { key: 'ashen', name: 'The Ashen Ring', color: '#6c6a78', at: [-82, 34] },
  { key: 'thornpit', name: 'Thornpit', color: '#3f8a3a', at: [24, -92] },
  { key: 'moonlit', name: 'The Moonlit Pit', color: '#5a5ac8', at: [-44, 118] },
  { key: 'iron', name: 'The Iron Circle', color: '#b08a3a', at: [168, 142] },
  { key: 'frost', name: 'Frostcircle', color: '#5ab4d8', at: [-214, -196] },
];

// the arena whose walls enclose this tile (or null)
export function arenaAt(list, tx, ty) {
  for (const a of list || []) if (Math.abs(tx - a.x) <= ARENA_HALF && Math.abs(ty - a.y) <= ARENA_HALF) return a;
  return null;
}
