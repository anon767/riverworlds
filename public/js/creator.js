// Character creator: cycle through wardrobe items and palette colours with a
// live animated preview. Used on the title screen and in the in-game menu.
import { BODY_TYPES, PALETTES, itemsForSlot, sanitizeLook, CLASSIC_AVATARS } from '/shared/catalog.js';
import { drawCharacter, sheets } from './sprites.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const SWATCHES = {
  body: ['light', 'amber', 'olive', 'taupe', 'bronze', 'brown', 'black'],
  hair: ['black', 'dark_brown', 'chestnut', 'light_brown', 'ginger', 'blonde', 'platinum', 'white', 'gray', 'red', 'blue', 'green', 'purple', 'pink'],
  cloth: ['white', 'black', 'gray', 'brown', 'tan', 'red', 'maroon', 'orange', 'yellow', 'green', 'forest', 'teal', 'blue', 'navy', 'purple', 'pink'],
};

function swatchColor(material, v) {
  const c = PALETTES[material]?.colors[v];
  return c ? c[Math.min(3, c.length - 1)] : '#888';
}

export function mountCreator(root, initial, onChange, { classic = false, outfit = true } = {}) {
  let look = sanitizeLook(initial, { classic });
  root.textContent = '';
  root.classList.add('creator');
  const preview = el('canvas', 'preview pix');
  preview.width = 96; preview.height = 96;
  const left = el('div', 'cr-left');
  left.append(preview);
  const turn = el('button', 'cr-turn', '⟳');
  turn.type = 'button';
  turn.title = 'Turn around';
  left.append(turn);
  const right = el('div', 'cr-rows');
  root.append(left, right);
  let face = 0, t = 0, alive = true, moving = true;
  turn.onclick = () => { face = (face + 1) % 4; };
  preview.onclick = () => { moving = !moving; };

  const set = (patch) => {
    look = sanitizeLook({ ...look, ...patch }, { classic });
    render();
    onChange(look);
  };

  const STARTER = ['longsleeve', 'tshirt', 'cardigan', 'sleeveless', 'pants', 'cuffed', 'pantaloons', 'skirt', 'shoes', 'boots'];
  const cycler = (label, slot, key, optional) => {
    const items = itemsForSlot(slot).filter((i) => slot === 'hair' || STARTER.includes(i.key));
    const keys = items.map((i) => i.key);
    if (optional) keys.unshift(null);
    const row = el('div', 'cr-row');
    const name = el('span', 'cr-name');
    const prev = el('button', 'cr-arrow', '◀'), next = el('button', 'cr-arrow', '▶');
    prev.type = next.type = 'button';
    const step = (d) => {
      const i = keys.indexOf(look[key]);
      set({ [key]: keys[(i + d + keys.length) % keys.length] });
    };
    prev.onclick = () => step(-1);
    next.onclick = () => step(1);
    row.append(el('label', 'cr-label', label), prev, name, next);
    row.update = () => { const it = items.find((i) => i.key === look[key]); name.textContent = it ? it.name : 'None'; };
    return row;
  };

  const swatches = (material, key, list) => {
    const row = el('div', 'cr-swatches');
    for (const v of list) {
      if (!PALETTES[material]?.colors[v]) continue;
      const b = el('button', 'sw');
      b.type = 'button';
      b.title = v.replace(/_/g, ' ');
      b.style.background = swatchColor(material, v);
      b.onclick = () => set({ [key]: v });
      b.dataset.v = v;
      row.append(b);
    }
    row.update = () => { for (const b of row.children) b.classList.toggle('on', b.dataset.v === look[key]); };
    return row;
  };

  const btRow = el('div', 'cr-row');
  btRow.append(el('label', 'cr-label', 'Body'));
  for (const bt of BODY_TYPES) {
    const b = el('button', 'cr-pill', bt === 'male' ? 'Broad' : 'Slim');
    b.type = 'button';
    b.dataset.bt = bt;
    b.onclick = () => set({ bt, head: bt === 'female' ? 'human_f' : 'human' });
    btRow.append(b);
  }
  btRow.update = () => { for (const b of btRow.querySelectorAll('.cr-pill')) b.classList.toggle('on', b.dataset.bt === look.bt); };

  const weaponRow = el('div', 'cr-row');
  const wb = el('button', 'cr-pill');
  wb.type = 'button';
  wb.onclick = () => set({ weapon: look.weapon ? null : 'sword' });
  weaponRow.append(el('label', 'cr-label', 'Weapon'), wb);
  weaponRow.update = () => { wb.textContent = look.weapon ? '⚔ Arming sword' : 'None'; wb.classList.toggle('on', !!look.weapon); };

  const rows = [
    btRow,
    swatches('body', 'skin', SWATCHES.body),
    cycler('Hair', 'hair', 'hair', true), swatches('hair', 'hairColor', SWATCHES.hair),
  ];
  if (outfit) rows.push(
    cycler('Top', 'torso', 'torso'), swatches('cloth', 'torsoColor', SWATCHES.cloth),
    cycler('Bottoms', 'legs', 'legs'), swatches('cloth', 'legsColor', SWATCHES.cloth),
    cycler('Shoes', 'feet', 'feet'), swatches('cloth', 'feetColor', SWATCHES.cloth),
  );
  if (classic) {
    const cr = el('div', 'cr-row');
    cr.append(el('label', 'cr-label', 'Classic'));
    const none = el('button', 'cr-pill', 'Off');
    none.type = 'button';
    none.onclick = () => set({ classic: undefined });
    cr.append(none);
    CLASSIC_AVATARS.forEach((a, i) => {
      const b = el('button', 'cr-pill', a.name.replace('Classic ', ''));
      b.type = 'button';
      b.onclick = () => set({ classic: i });
      b.dataset.i = i;
      cr.append(b);
    });
    cr.update = () => { for (const b of cr.querySelectorAll('.cr-pill')) b.classList.toggle('on', b.dataset.i != null ? Number(b.dataset.i) === look.classic : look.classic == null); };
    rows.push(cr);
  }
  right.append(...rows);
  const render = () => rows.forEach((r) => r.update && r.update());
  render();

  const g = preview.getContext('2d');
  let last = performance.now();
  const loop = (now) => {
    if (!alive || !preview.isConnected) return;
    t += (now - last) / 1000;
    last = now;
    g.clearRect(0, 0, 96, 96);
    g.imageSmoothingEnabled = false;
    g.fillStyle = 'rgba(30,20,40,0.25)';
    g.beginPath(); g.ellipse(48, 86, 14, 5, 0, 0, Math.PI * 2); g.fill();
    if (!drawCharacter(g, look, 48, 86 + 2, { t, face, moving })) {
      g.fillStyle = '#9a8a78'; g.font = '12px sans-serif'; g.textAlign = 'center'; g.fillText('…', 48, 50);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return { get look() { return look; }, destroy() { alive = false; } };
}

// small head-and-shoulders portrait for the HUD / player list
export function portrait(look, size = 40) {
  const c = el('canvas', 'pix');
  c.width = c.height = 32;
  c.style.width = c.style.height = `${size}px`;
  const g = c.getContext('2d');
  let tries = 0;
  const tryDraw = () => {
    g.clearRect(0, 0, 32, 32);
    g.imageSmoothingEnabled = false;
    // draw the full sprite shifted so the head lands in the canvas
    if (drawCharacter(g, look, 16, 50, { t: 0, face: 0, moving: false }) || tries++ > 40) return;
    setTimeout(tryDraw, 100);
  };
  tryDraw();
  return c;
}

export { sheets };
