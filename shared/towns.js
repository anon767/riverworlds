// Outpost towns beyond Riverhub: safe, protected, with the everyday NPCs (merchant, runesmith,
// stylist), a heal well and a waystone. WorldGen nudges each onto dry land and fills in `spots`.
export const TOWN_DEFS = [
  { key: 'lanternrest', name: 'Lanternrest', at: [452, 18], half: 11,
    sign: 'Lanternrest: the last town before the dark. Its lanterns were lit from embers of Vael’s own, long ago. Rest here, dreamer.' },
];

// the town whose walls enclose this tile (or null)
export function townAt(list, tx, ty) {
  for (const t of list || []) if (Math.abs(tx - t.x) <= t.half && Math.abs(ty - t.y) <= t.half) return t;
  return null;
}
