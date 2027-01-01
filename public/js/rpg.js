import { drawCharacter } from './sprites.js';
// RPG UI: character sheet (attributes, equipment, bag), merchant shop, item icons and tooltips.
import { WARDROBE_ITEMS, PALETTES } from '/shared/catalog.js';
import { CLASSES } from '/shared/classes.js';
import { EL_ICON, EL_NAME, STATUS, EL_STATUS } from '/shared/elements.js';
import { BASES, RARITIES, SLOTS, SLOT_NAMES, STAT_NAMES, ATTRS, ATTR_KEYS, itemValue } from '/shared/items.js';
import { loadImage } from './sprites.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const SELL_RATE = 0.4;

// ---- item icons --------------------------------------------------------------
const iconCache = new Map();
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

function recolorCanvas(img, material, variant) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const pal = PALETTES[material];
  if (!pal || !variant || variant === pal.base || !pal.colors[variant]) return c;
  const map = new Map(pal.colors[pal.base].map((f, i) => { const a = hexToRgb(f); return [(a[0] << 16) | (a[1] << 8) | a[2], hexToRgb(pal.colors[variant][i])]; }));
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const t = map.get((d.data[i] << 16) | (d.data[i + 1] << 8) | d.data[i + 2]);
    if (t) { d.data[i] = t[0]; d.data[i + 1] = t[1]; d.data[i + 2] = t[2]; }
  }
  g.putImageData(d, 0, 0);
  return c;
}

function drawTrinket(g, b, it) {
  const gem = b.gem || '#ffd23f';
  g.save();
  g.translate(20, 20);
  g.lineWidth = 3;
  g.strokeStyle = '#3e2731';
  if (b.icon === 'ring') {
    g.fillStyle = '#e8c35a';
    g.beginPath(); g.arc(0, 4, 9, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#5a4030'; g.beginPath(); g.arc(0, 4, 5, 0, Math.PI * 2); g.fill();
    g.fillStyle = gem; g.beginPath(); g.moveTo(0, -11); g.lineTo(6, -5); g.lineTo(0, 1); g.lineTo(-6, -5); g.closePath(); g.fill(); g.stroke();
  } else if (b.icon === 'amulet') {
    g.strokeStyle = '#b08a4a'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, -6, 11, Math.PI * 0.15, Math.PI * 0.85, true); g.stroke();
    g.strokeStyle = '#3e2731'; g.lineWidth = 3;
    g.fillStyle = gem; g.beginPath(); g.ellipse(0, 7, 7, 9, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(-3, 2, 3, 4);
  } else if (b.icon === 'elrune') {
    const col = { fire: '#ff8a3c', frost: '#7fe7ff', shock: '#fff27a', poison: '#7cff5a', shadow: '#a55aff', holy: '#ffd23f' }[it?.el] || '#c8b8ff';
    const gr = g.createRadialGradient(0, 0, 2, 0, 0, 16); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.4, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#4a4058'; g.beginPath(); g.moveTo(0, -12); g.lineTo(10, 0); g.lineTo(0, 12); g.lineTo(-10, 0); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-3, -5); g.lineTo(3, 0); g.lineTo(-3, 5); g.stroke();
  } else if (b.icon === 'tome') {
    g.fillStyle = '#7a4a9a'; g.fillRect(-10, -12, 20, 24); g.strokeRect(-10, -12, 20, 24);
    g.fillStyle = '#f3ead8'; g.fillRect(-7, -12, 3, 24);
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(3, 0, 4, 0, Math.PI * 2); g.fill();
  } else if (b.icon === 'rune') {
    const col = { fire: '#ff8a3c', frost: '#7fe7ff', shock: '#fff27a', poison: '#7cff5a', shadow: '#a55aff', holy: '#ffd23f' }[it?.el] || '#c8b8ff';
    g.fillStyle = '#7a7088'; g.beginPath(); g.moveTo(-9, -13); g.lineTo(10, -11); g.lineTo(12, 12); g.lineTo(-11, 13); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(-3, -7); g.lineTo(4, 0); g.lineTo(-3, 7); g.moveTo(3, -7); g.lineTo(3, 7); g.stroke();
  } else if (b.icon === 'potion') {
    g.fillStyle = gem; g.beginPath(); g.arc(0, 5, 10, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#d8d8e8'; g.fillRect(-4, -12, 8, 8); g.strokeRect(-4, -12, 8, 8);
    g.fillStyle = '#8a5a3c'; g.fillRect(-5, -15, 10, 4);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(-6, 0, 3, 6);
  } else if (b.icon === 'clover') {
    g.fillStyle = '#4fbf4f';
    for (const [x, y] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); g.stroke(); }
    g.strokeStyle = '#2e7a2e'; g.beginPath(); g.moveTo(2, 8); g.lineTo(8, 16); g.stroke();
  } else if (b.icon === 'feather') {
    g.fillStyle = '#d8c8a8'; g.rotate(-0.6);
    g.beginPath(); g.ellipse(0, 0, 6, 15, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = '#8a6a4a'; g.beginPath(); g.moveTo(0, -14); g.lineTo(0, 17); g.stroke();
  } else if (b.icon === 'foot') {
    g.fillStyle = '#e8d8c0'; g.beginPath(); g.ellipse(0, 2, 8, 12, 0.3, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#c8a878'; g.fillRect(-4, -14, 8, 6);
  } else {
    g.fillStyle = b.gem || '#ff7a3c'; g.beginPath(); g.moveTo(0, -13); g.lineTo(10, 8); g.lineTo(-10, 8); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffe27a'; g.beginPath(); g.moveTo(0, -4); g.lineTo(5, 6); g.lineTo(-5, 6); g.closePath(); g.fill();
  }
  g.restore();
}

export function itemIcon(it) {
  const key = `${it.base}|${it.color || ''}|${it.el || ''}|${it.color2 || ''}`;
  const c = document.createElement('canvas');
  c.width = c.height = 40;
  c.className = 'pix';
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const b = BASES[it.base];
  const paint = (src) => g.drawImage(src, 0, 0);
  const cached = iconCache.get(key);
  if (cached) { paint(cached); return c; }
  const done = (canvas) => { iconCache.set(key, canvas); paint(canvas); };
  const ww = b.ward && WARDROBE_ITEMS[b.ward];
  if (ww?.weapon && ww.files && !['sword', 'mace', 'axe', 'spear', 'staff', 'wand', 'shield_round', 'shield_kite'].includes(b.ward)) {
    // new weapons and shields: the weapon on its own, taken from its walking sprite (facing down), trimmed to fit
    const v = (ww.variants || []).includes(b.metal) ? b.metal : (ww.variants || ['base'])[0];
    const which = ww.files.includes('walk_fg') ? 'fg' : 'bg';
    const anim = ww.files.includes(`walk_${which}`) ? 'walk' : ww.files.find((x) => x.endsWith('_fg'))?.split('_')[0] || 'slash';
    loadImage(`/assets/lpc/${ww.paths.male}${anim}_${which}_${v}.png`).then((img) => {
      const fs = img.height / 4, t = document.createElement('canvas'); t.width = t.height = fs;
      const tg = t.getContext('2d'); tg.drawImage(img, 0, fs * 2, fs, fs, 0, 0, fs, fs);
      const d = tg.getImageData(0, 0, fs, fs).data;
      let x0 = fs, y0 = fs, x1 = 0, y1 = 0;
      for (let y = 0; y < fs; y++) for (let x = 0; x < fs; x++) if (d[(y * fs + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const out = document.createElement('canvas'); out.width = out.height = 40;
      const og = out.getContext('2d'); og.imageSmoothingEnabled = false;
      if (x1 >= x0) { const w2 = x1 - x0 + 1, h2 = y1 - y0 + 1, sc = Math.min(36 / w2, 36 / h2, 3); og.drawImage(t, x0, y0, w2, h2, 20 - (w2 * sc) / 2, 20 - (h2 * sc) / 2, w2 * sc, h2 * sc); }
      done(out);
    }).catch(() => {});
  } else if (b.ward && !['sword', 'mace', 'axe', 'spear', 'staff', 'wand', 'shield_round', 'shield_kite'].includes(b.ward)) {
    const w = WARDROBE_ITEMS[b.ward];
    loadImage(`/assets/lpc/${w.paths.male}idle.png`).then((img) => {
      const rc = recolorCanvas(img, w.material, it.color || b.metal);
      const out = document.createElement('canvas'); out.width = out.height = 40;
      const og = out.getContext('2d'); og.imageSmoothingEnabled = false;
      // focus the crop on the clothing area of the south-facing frame
      const crop = { hat: [14, 2, 36, 30], torso: [16, 26, 32, 28], legs: [16, 40, 32, 22], feet: [16, 50, 32, 14] }[b.slot] || [0, 0, 64, 64];
      const s = Math.min(36 / crop[2], 36 / crop[3]);
      og.drawImage(rc, crop[0], 128 + crop[1], crop[2], crop[3], 20 - (crop[2] * s) / 2, 20 - (crop[3] * s) / 2, crop[2] * s, crop[3] * s);
      done(out);
    }).catch(() => {});
  } else if (['mace', 'axe', 'spear', 'staff', 'wand', 'shield_round', 'shield_kite'].includes(b.ward)) {
    const out = document.createElement('canvas'); out.width = out.height = 40;
    const og = out.getContext('2d');
    const metal = PALETTES.metal.colors[b.metal] || PALETTES.metal.colors.iron;
    og.save(); og.translate(20, 20); og.lineWidth = 2; og.strokeStyle = '#3e2731';
    if (b.ward === 'shield_round' || b.ward === 'shield_kite') {
      const col = { brown: '#8a5a3a', black: '#3a3040', gold: '#e0b030', green: '#3a8a4a', silver: '#c8ccd8', yellow: '#e8d050', gray: '#9aa0aa', orange: '#e08a3a', blue_blue: '#4a6ad0', red_gray: '#c04a4a', green_gray: '#4a9a6a', gray_gray: '#7a808a' }[it.color2] || '#9aa0aa';
      og.fillStyle = col;
      og.beginPath();
      if (b.ward === 'shield_round') og.arc(0, 0, 15, 0, Math.PI * 2); else { og.moveTo(-13, -15); og.lineTo(13, -15); og.lineTo(13, 2); og.quadraticCurveTo(13, 12, 0, 17); og.quadraticCurveTo(-13, 12, -13, 2); og.closePath(); }
      og.fill(); og.stroke();
      og.fillStyle = '#e8e4da'; og.beginPath(); og.arc(0, 0, 4, 0, Math.PI * 2); og.fill(); og.stroke();
    } else {
      og.rotate(-Math.PI / 4);
      og.fillStyle = '#7a4a30'; og.fillRect(-1.5, -6, 3, 26); og.strokeRect(-1.5, -6, 3, 26); // shaft
      if (b.ward === 'mace') { og.fillStyle = metal[3]; og.beginPath(); og.arc(0, -10, 7, 0, Math.PI * 2); og.fill(); og.stroke(); og.fillStyle = metal[5]; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; og.fillRect(Math.cos(a) * 8 - 1.5, -10 + Math.sin(a) * 8 - 1.5, 3, 3); } }
      else if (b.ward === 'axe') { og.fillStyle = metal[4]; og.beginPath(); og.moveTo(1, -16); og.quadraticCurveTo(14, -10, 11, 2); og.lineTo(1, -4); og.closePath(); og.fill(); og.stroke(); }
      else if (b.ward === 'spear') { og.fillStyle = metal[4]; og.beginPath(); og.moveTo(0, -19); og.lineTo(4, -9); og.lineTo(-4, -9); og.closePath(); og.fill(); og.stroke(); }
      else if (b.ward === 'staff') { og.fillStyle = '#7fe7ff'; og.beginPath(); og.arc(0, -11, 5, 0, Math.PI * 2); og.fill(); og.stroke(); og.globalAlpha = 0.4; og.beginPath(); og.arc(0, -11, 8, 0, Math.PI * 2); og.fill(); }
      else if (b.ward === 'wand') { og.fillStyle = '#ffd23f'; og.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? 2.5 : 6; og.lineTo(Math.cos(a) * r, -10 + Math.sin(a) * r); } og.closePath(); og.fill(); og.stroke(); }
    }
    og.restore();
    done(out);
  } else if (b.ward === 'sword') {
    const out = document.createElement('canvas'); out.width = out.height = 40;
    const og = out.getContext('2d');
    const pal = PALETTES.metal.colors[b.metal] || PALETTES.metal.colors.steel;
    og.save(); og.translate(20, 20); og.rotate(-Math.PI / 4);
    og.fillStyle = '#3e2731'; og.fillRect(-3, -18, 6, 26); og.fillRect(-9, 6, 18, 5); og.fillRect(-2, 10, 4, 9);
    og.fillStyle = pal[4]; og.fillRect(-2, -17, 4, 24);
    og.fillStyle = pal[5]; og.fillRect(-2, -17, 2, 23);
    og.fillStyle = pal[2]; og.fillRect(-8, 7, 16, 3);
    og.fillStyle = '#7a4a30'; og.fillRect(-1, 11, 2, 7);
    og.fillStyle = pal[3]; og.fillRect(-2, 17, 4, 3);
    og.restore();
    done(out);
  } else {
    const out = document.createElement('canvas'); out.width = out.height = 40;
    drawTrinket(out.getContext('2d'), b, it);
    done(out);
  }
  return c;
}

function statLines(it) {
  const lines = [];
  for (const [k, v] of Object.entries(it.stats || {})) lines.push(`+${v}${k === 'crit' || k === 'xp' || k === 'coin' || k === 'dmgPct' || k === 'regen' ? '%' : ''} ${STAT_NAMES[k] || k}`);
  if (it.speed && it.speed !== 1) lines.push(`${it.speed > 1 ? 'Fast' : 'Slow'} swing (×${it.speed})`);
  const b = BASES[it.base];
  const parts = [b?.under && 'chainmail', b?.shoulders && 'shoulder guards', b?.arms && 'arm guards', it.caped && 'a cape'].filter(Boolean);
  if (parts.length) lines.push(`Outfit: with ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}`);
  if (b?.range) lines.push(`Shoots up to ${Math.round(b.range / 32)} tiles`);
  if (b.heal) lines.push(`Restores ${Math.round(b.heal * 100)}% HP`);
  if (b.buff === 'xp') lines.push('+25% XP for 10 minutes');
  return lines;
}

export function itemCard(it, { price, sell, level, cls } = {}) {
  const R = RARITIES[it.rarity];
  const card = el('div', 'icard');
  card.style.borderColor = R.color;
  const head = el('div', 'ih');
  head.append(itemIcon(it));
  const t = el('div', '');
  const name = el('b', '', it.name);
  name.style.color = R.text;
  t.append(name, el('small', '', `${R.name} ${SLOT_NAMES[BASES[it.base].slot] || 'Consumable'}${it.qty > 1 ? ` ×${it.qty}` : ''}`));
  head.append(t);
  card.append(head);
  for (const l of statLines(it)) card.append(el('div', 'is', l));
  if (it.el) { const e2 = el('div', 'is', `${EL_ICON[it.el]} ${EL_NAME[it.el]} damage · can inflict ${STATUS[EL_STATUS[it.el]]?.name || 'holy wrath'}`); e2.style.color = '#8a36cf'; card.append(e2); }
  if (it.base === 'rune') card.append(el('div', 'is', 'Use: +1 skill point'));
  if (it.base === 'elrune') card.append(el('div', 'is', 'Super rare. Ysolde the Runesmith can inscribe it into a weapon.'));
  if (BASES[it.base]?.twoHanded) card.append(el('div', 'ir', '✋✋ Two-handed (no shield)'));
  if (BASES[it.base]?.family === 'shield') card.append(el('div', 'ir', 'Off-hand: blocks a lot, but you swing slower and hit softer'));
  if (it.runed) card.append(el('div', 'is', `💠 Runed: +10% damage, inflicts ${STATUS[EL_STATUS[it.el]]?.name || 'its element'} far more often`));
  if (it.req > 1) { const r = el('div', `ir${level && it.req > level ? ' bad' : ''}`, `Requires level ${it.req}`); card.append(r); }
  const cr = BASES[it.base].cls;
  if (cr) card.append(el('div', `ir${cls !== undefined && cls !== cr ? ' bad' : ''}`, `${CLASSES[cr].icon} ${CLASSES[cr].name} only`));
  const fb = BASES[it.base].forbid;
  if (fb) card.append(el('div', `ir${cls && fb.includes(cls) ? ' bad' : ''}`, `Not for ${fb.map((k) => `${CLASSES[k].name}s`).join(' or ')}`));
  if (price != null) card.append(el('div', 'ip', `🪙 ${price}`));
  if (sell) card.append(el('div', 'ip', `Sells for 🪙 ${Math.max(1, Math.round(itemValue(it) * SELL_RATE)) * (it.qty || 1)}`));
  return card;
}

export class RPG {
  constructor(ui, send) {
    this.ui = ui;
    this.send = send;
    this.inv = null;
    this.level = 1;
  }

  setInv(m) {
    this.inv = m;
    $('coins').textContent = m.coins;
    $('char-btn').classList.toggle('has-points', m.points > 0);
    if (this.ui.modal === 'char') this.openChar();
    if (this.ui.modal === 'shop' && this.shop) this.openShop(this.shop);
    if (this.ui.modal === 'chest' && this.chest) this.openChest(this.chest);
  }

  // ---- character sheet ---------------------------------------------------------
  openChar() {
    const inv = this.inv;
    if (!inv) return;
    const d = inv.der;
    const wrap = el('div', 'charsheet');
    // attributes
    const col1 = el('div', 'cs-col');
    if (inv.cls) { const C = CLASSES[inv.cls]; const cl = el('div', 'cls-line', `${C.icon} ${C.name} · ${C.passive.text}`); cl.style.color = C.color; col1.append(cl); }
    col1.append(el('h3', '', 'Attributes'));
    if (inv.points > 0) col1.append(el('div', 'pts', `${inv.points} point${inv.points > 1 ? 's' : ''} to spend!`));
    for (const k of ATTR_KEYS) {
      const r = el('div', 'attr');
      r.append(el('b', '', ATTRS[k].name), el('span', 'v', `${d.attrs[k]}`));
      if (inv.points > 0) { const b = el('button', 'plus', '+'); b.onclick = () => this.send({ t: 'attr', k }); r.append(b); }
      r.title = ATTRS[k].desc;
      col1.append(r, el('small', 'ad', ATTRS[k].desc));
    }
    col1.append(el('h3', '', 'Stats'));
    const stats = [['Damage', d.damage], ['Spell power', d.spell], ['Agility power', d.finesse], ['Max mana', `${d.maxMana} (+${d.manaRegen}/s)`], ['Swings / s', (1000 / d.cooldown).toFixed(2)], ['Max HP', d.maxHp], ['Defence', `${d.def} (−${Math.round(d.reduction * 100)}%)`], ['Crit', `${Math.round(d.crit * 100)}%`], ['XP bonus', `+${Math.round(d.xpBonus * 100)}%`], ['Coin bonus', `+${Math.round(d.coinBonus * 100)}%`], ...(inv.cls ? [['Skill damage', `+${Math.round((d.skillMult - 1) * 100)}%`]] : []), ...(d.el ? [['Weapon element', `${EL_ICON[d.el]} ${EL_NAME[d.el]}`]] : []), ...Object.entries(d.res || {}).filter(([, v]) => v > 0).map(([k, v]) => [`${EL_ICON[k]} ${EL_NAME[k]} resist`, `${Math.round(v * 100)}%`])];
    for (const [k, v] of stats) { const r = el('div', 'stat'); r.append(el('span', '', k), el('b', '', `${v}`)); col1.append(r); }
    // equipment
    const col2 = el('div', 'cs-col');
    col2.append(el('h3', '', 'Equipped'));
    // live paperdoll: you, in what you're wearing, slowly turning
    const doll = document.createElement('canvas');
    doll.className = 'paperdoll pix';
    doll.width = 96; doll.height = 96;
    col2.append(doll);
    const look = this.getLook && this.getLook();
    if (look) {
      const g = doll.getContext('2d');
      const t0 = performance.now();
      const spin = () => {
        if (!doll.isConnected) return;
        const t = (performance.now() - t0) / 1000;
        g.clearRect(0, 0, 96, 96);
        g.imageSmoothingEnabled = false;
        g.fillStyle = 'rgba(62,39,49,.18)';
        g.beginPath(); g.ellipse(48, 84, 16, 5, 0, 0, Math.PI * 2); g.fill();
        g.save(); g.translate(48, 84); g.scale(1.25, 1.25);
        drawCharacter(g, this.getLook(), 0, 0, { t, face: [0, 2, 3, 1][Math.floor(t / 1.6) % 4], moving: true });
        g.restore();
        requestAnimationFrame(spin);
      };
      requestAnimationFrame(spin);
    }
    const eq = el('div', 'eqgrid');
    for (const s of SLOTS) {
      const slot = el('button', 'slot');
      const it = inv.eq[s];
      slot.append(el('small', '', SLOT_NAMES[s]));
      if (it) { slot.append(itemIcon(it)); slot.style.borderColor = RARITIES[it.rarity].color; slot.onclick = () => this.showItem(it, 'eq', s); } else slot.classList.add('empty');
      eq.append(slot);
    }
    col2.append(eq);
    // bag
    const col3 = el('div', 'cs-col');
    col3.append(el('h3', '', `Bag (${inv.bag.length}/30)  ·  🪙 ${inv.coins}`));
    const bag = el('div', 'baggrid');
    for (let i = 0; i < 30; i++) {
      const it = inv.bag[i];
      const cell = el('button', 'cell');
      if (it) {
        cell.append(itemIcon(it));
        cell.style.borderColor = RARITIES[it.rarity].color;
        if (it.qty > 1) cell.append(el('i', 'qty', `${it.qty}`));
        if (it.req > this.level || (BASES[it.base].cls && BASES[it.base].cls !== inv.cls) || (inv.cls && BASES[it.base].forbid?.includes(inv.cls))) cell.classList.add('locked');
        cell.onclick = () => this.showItem(it, 'bag');
        // potions can be dragged straight onto a hotbar slot
        if (it.base === 'potion' || it.base === 'mpotion') { cell.draggable = true; cell.ondragstart = (ev) => ev.dataTransfer.setData('text/plain', JSON.stringify({ e: it.base })); }
      }
      bag.append(cell);
    }
    col3.append(bag, el('div', 'tip', 'Tip: R drinks a potion. Sell items to merchants.'));
    const detail = el('div', 'cs-detail');
    detail.id = 'cs-detail';
    col3.append(detail);
    wrap.append(col1, col2, col3);
    this.ui.openModal('char', [el('h2', '', 'Character'), wrap]);
    $('modal-root').querySelector('.card').classList.add('wide');
  }

  showItem(it, where, slot) {
    const d = $('cs-detail');
    if (!d) return;
    d.textContent = '';
    d.append(itemCard(it, { level: this.level, cls: this.inv.cls }));
    const acts = el('div', 'acts');
    const b = BASES[it.base];
    if (where === 'eq') { const u = el('button', '', 'Unequip'); u.onclick = () => this.send({ t: 'unequip', slot }); acts.append(u); } else if (b.slot === 'use') { const u = el('button', 'primary', 'Use'); u.onclick = () => this.send({ t: 'use', uid: it.uid }); acts.append(u); if (it.base === 'potion' || it.base === 'mpotion') { const hb = el('button', '', '＋ Put on hotbar'); hb.onclick = () => this.ui.startBinding(it.base, b.name); acts.append(hb); } } else {
      const e = el('button', 'primary', 'Equip');
      e.disabled = it.req > this.level || (b.cls && b.cls !== this.inv.cls) || !!(this.inv.cls && b.forbid?.includes(this.inv.cls));
      e.onclick = () => this.send({ t: 'equip', uid: it.uid });
      const cur = this.inv.eq[b.slot];
      acts.append(e);
      if (cur) { const cmp = el('div', 'cmp', 'Currently equipped:'); cmp.append(itemCard(cur)); d.append(cmp); }
    }
    if (where === 'bag') { const tr = el('button', 'ghost', 'Discard'); tr.onclick = () => { if (tr.dataset.sure) this.send({ t: 'trash', uid: it.uid }); else { tr.dataset.sure = 1; tr.textContent = 'Really discard?'; } }; acts.append(tr); }
    d.prepend(acts);
  }

  useManaPotion() {
    const p = this.inv?.bag.find((i) => i.base === 'mpotion');
    if (p) this.send({ t: 'use', uid: p.uid });
    else this.ui.toast('No mana potions. Marta sells them!', true);
  }

  usePotion() {
    const p = this.inv?.bag.find((i) => i.base === 'potion');
    if (p) this.send({ t: 'use', uid: p.uid });
    else this.ui.toast('No potions. Merchants sell them!', true);
  }

  // ---- storage chest: your bag on one tab, the chest on the other ---------------------
  openChest(m) {
    this.chest = m;
    const at = { x: m.x, y: m.y };
    const tabs = el('div', 'tabs shoptabs');
    const chestB = el('button', '', `In the chest (${m.items.length}/${m.slots})`), bagB = el('button', '', `Your bag (${this.inv?.bag.length ?? 0}/30)`);
    tabs.append(chestB, bagB);
    const list = el('div', 'shoplist');
    const coinRow = el('div', 'srow chestcoins');
    coinRow.append(el('span', '', `🪙 Stored: ${m.coins} · carrying: ${this.inv?.coins ?? 0}`));
    const coinIn = el('button', '', 'Store coins'), coinOut = el('button', '', 'Take coins');
    coinIn.disabled = !(this.inv?.coins > 0); coinOut.disabled = !(m.coins > 0);
    coinIn.onclick = () => this.send({ t: 'chestCoins', ...at, dir: 'in' });
    coinOut.onclick = () => this.send({ t: 'chestCoins', ...at, dir: 'out' });
    coinRow.append(coinIn, coinOut);
    const show = (tab) => {
      this.chestTab = tab;
      list.textContent = '';
      chestB.classList.toggle('on', tab === 'chest'); bagB.classList.toggle('on', tab === 'bag');
      const items = tab === 'chest' ? m.items : this.inv?.bag || [];
      if (!items.length) list.append(el('p', 'sub', tab === 'chest' ? 'The chest is empty. Store things from your bag.' : 'Your bag is empty.'));
      for (const it of items) {
        const row = el('div', 'srow');
        row.append(itemCard(it, { level: this.level, cls: this.inv?.cls }));
        const b = el('button', tab === 'chest' ? 'primary' : '', tab === 'chest' ? 'Take' : 'Store');
        if (tab === 'bag' && m.items.length >= m.slots && !m.items.some((c) => c.base === it.base && it.qty)) b.disabled = true;
        b.onclick = () => this.send(tab === 'chest' ? { t: 'chestTake', ...at, uid: it.uid } : { t: 'chestPut', ...at, uid: it.uid });
        row.append(b);
        list.append(row);
      }
    };
    chestB.onclick = () => show('chest');
    bagB.onclick = () => show('bag');
    this.ui.openModal('chest', [el('h2', '', `📦 ${m.name}`), el('p', 'sub', 'Only you can open your chests. Coins stored here are safe when you fall.'), coinRow, tabs, list]);
    show(this.chestTab || 'bag');
  }

  // ---- shop ------------------------------------------------------------------------
  openShop(m) {
    this.shop = m;
    const tabs = el('div', 'tabs shoptabs');
    const buyB = el('button', 'on', 'Buy'), sellB = el('button', '', 'Sell');
    tabs.append(buyB, sellB);
    const list = el('div', 'shoplist');
    const coins = el('div', 'shopcoins', `🪙 ${this.inv?.coins ?? 0}`);
    const renderBuy = () => {
      list.textContent = '';
      buyB.classList.add('on'); sellB.classList.remove('on');
      if (!m.stock.length) list.append(el('p', 'sub', 'Sold out — come back later!'));
      for (const e of m.stock) {
        const row = el('div', 'srow');
        row.append(itemCard(e.item, { price: e.price, level: this.level, cls: this.inv?.cls }));
        const b = el('button', 'primary', 'Buy');
        b.disabled = (this.inv?.coins ?? 0) < e.price;
        b.onclick = () => this.send({ t: 'buy', id: m.id, uid: e.item.uid });
        row.append(b);
        list.append(row);
      }
    };
    const renderSell = () => {
      list.textContent = '';
      sellB.classList.add('on'); buyB.classList.remove('on');
      if (!this.inv?.bag.length) list.append(el('p', 'sub', 'Your bag is empty.'));
      for (const it of this.inv?.bag || []) {
        const row = el('div', 'srow');
        row.append(itemCard(it, { sell: true }));
        const b = el('button', '', 'Sell');
        b.onclick = () => { this.sellTab = true; this.send({ t: 'sell', id: m.id, uid: it.uid }); };
        row.append(b);
        list.append(row);
      }
    };
    buyB.onclick = () => { this.sellTab = false; renderBuy(); };
    sellB.onclick = () => { this.sellTab = true; renderSell(); };
    const sub = m.kind === 'wanderer' ? `Rare goods — leaving in ${Math.max(0, Math.round((m.until - Date.now()) / 60000))} min` : 'Stock changes every 30 minutes';
    this.ui.openModal('shop', [el('h2', '', m.name), el('p', 'sub', sub), coins, tabs, list]);
    if (this.sellTab) renderSell(); else renderBuy();
  }

}
