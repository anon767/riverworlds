#!/usr/bin/env python3
"""Build Riverworlds' game assets from LPC sources.

Usage:  tools/fetch_sources.sh /tmp/lpc   &&   python3 tools/build_assets.py /tmp/lpc

Inputs  (SRC):  base/ (LPC Base Assets), atlas/a1, atlas/a2 (LPC Tile Atlas 1+2),
                gen/ (Universal LPC Spritesheet Character Generator, sparse checkout)
Outputs:        public/assets/lpc/{terrain,objects}.png, public/assets/lpc/char/**,
                public/assets/lpc/creeps/*.png, shared/*.gen.js, CREDITS.md
"""
import csv, json, os, shutil, sys
from PIL import Image, ImageDraw

SRC = sys.argv[1]
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'lpc')
os.makedirs(OUT, exist_ok=True)
T = 32

def load(path):
    return Image.open(os.path.join(SRC, path)).convert('RGBA')

BASE = 'base/LPC Base Assets/tiles/'
SHEETS = {
    'T': load('atlas/a1/terrain_atlas.png'),
    'B': load('atlas/a1/base_out_atlas.png'),
    'U': load('atlas/a2/build_atlas.png'),
    'M': load('atlas/a2/obj_misk_atlas.png'),
}
for n in ['house', 'barrel', 'chests', 'buckets', 'castle_lightsources', 'rock', 'treetop', 'trunk', 'signs', 'bridges',
          'grass', 'dirt', 'dirt2', 'water', 'cement', 'castlefloors_outside', 'country']:
    SHEETS[n] = load(BASE + n + '.png')

def tiles(sheet, x, y, w=1, h=1):
    return SHEETS[sheet].crop((x * T, y * T, (x + w) * T, (y + h) * T))

# --------------------------------------------------------------------------
# Terrain: autotile blocks (LPC 3x6 layout) + fill textures for hard terrain
# --------------------------------------------------------------------------
terrain = Image.new('RGBA', (96 * 4 + 32 * 6, 192))
blocks = {
    'grass': SHEETS['grass'].crop((0, 0, 96, 192)),
    'sand': tiles('T', 0, 9, 3, 6),
    'dirt': SHEETS['dirt'].crop((0, 0, 96, 192)),
    'dirt2': SHEETS['dirt2'].crop((0, 0, 96, 192)),
}
layout = {}
for i, (k, im) in enumerate(blocks.items()):
    terrain.paste(im, (i * 96, 0))
    layout[k] = {'x': i * 96, 'y': 0}
fills = {
    'water': SHEETS['water'].crop((0, 160, 96, 192)),
    'cobble': tiles('T', 2, 17),
    'planks': tiles('bridges', 4, 4),
    'tiles': tiles('castlefloors_outside', 1, 1),
    'cement': SHEETS['cement'].crop((0, 160, 32, 192)),
}
x = 96 * 4
for k, im in fills.items():
    terrain.paste(im, (x, 0))
    layout[k] = {'x': x, 'y': 0, 'w': im.width}
    x += im.width
terrain.save(os.path.join(OUT, 'terrain.png'))

# --------------------------------------------------------------------------
# Objects: (key, name, category, recipe, footprint, options)
# recipe = list of (sheet, x, y, w, h, dx, dy) tile rects pasted into a W×H stamp
# footprint = list of [x, yFromBottom] blocking tiles; [] = walk-through
# --------------------------------------------------------------------------
def R(sheet, x, y, w=1, h=1, dx=0, dy=0):
    return (sheet, x, y, w, h, dx, dy)

def signpost():
    im = Image.new('RGBA', (32, 32))
    d = ImageDraw.Draw(im)
    d.rectangle([14, 14, 17, 31], fill=(92, 58, 36, 255))
    d.rectangle([3, 4, 28, 17], fill=(62, 39, 26, 255))
    d.rectangle([4, 5, 27, 16], fill=(176, 120, 72, 255))
    d.rectangle([4, 5, 27, 7], fill=(204, 150, 96, 255))
    for yy in (9, 12):
        d.line([7, yy, 24, yy], fill=(120, 78, 46, 255))
    return im

def cottage(wall_sheet, wall_xy, door, windows=()):
    """3x6 house: LPC gable roof (house.png) over a 3x3 wall block."""
    im = Image.new('RGBA', (3 * T, 6 * T))
    wx, wy = wall_xy
    im.alpha_composite(tiles(wall_sheet, wx, wy, 3, 3), (0, 3 * T))
    for (sheet, x, y, w, h, dx, dy) in list(windows) + [door]:
        im.alpha_composite(tiles(sheet, x, y, w, h), (dx * T, dy * T))
    im.alpha_composite(tiles('house', 0, 3, 3, 3), (0, 0))       # roof: ridge, gable window, shingles
    im.alpha_composite(tiles('house', 0, 6, 3, 1), (0, 3 * T))   # eaves overlap the wall top
    return im

OBJECTS = [
    # ---- nature
    ('oak', 'Oak', 'nature', [R('trunk', 0, 0, 3, 3, 0, 2), R('treetop', 0, 0, 3, 3, 0, 0)], [[1, 1]], {'sway': 1}),
    ('oak2', 'Leafy oak', 'nature', [R('trunk', 3, 0, 3, 3, 0, 2), R('treetop', 3, 0, 3, 3, 0, 0)], [[1, 1]], {'sway': 1}),
    ('pine', 'Pine', 'nature', [R('trunk', 0, 0, 3, 3, 0, 3), R('treetop', 0, 3, 3, 4, 0, 0)], [[1, 1]], {'sway': 1}),
    ('pine2', 'Fir', 'nature', [R('trunk', 3, 0, 3, 3, 0, 3), R('treetop', 3, 3, 3, 4, 0, 0)], [[1, 1]], {'sway': 1}),
    ('tall_pine', 'Tall pine', 'nature', [R('T', 30, 0, 2, 5)], [[0, 0], [1, 0]], {'sway': 1}),
    ('great_oak', 'Great oak', 'nature', [R('T', 29, 28, 3, 4)], [[1, 0]], {'sway': 1}),
    ('young_tree', 'Young tree', 'nature', [R('T', 27, 29, 2, 3)], [[0, 0]], {'sway': 1}),
    ('bush', 'Bush', 'nature', [R('T', 24, 12, 3, 3)], [[0, 0], [1, 0], [2, 0]], {'sway': 1}),
    ('bush2', 'Round bush', 'nature', [R('T', 27, 12, 3, 3)], [[0, 0], [1, 0], [2, 0]], {'sway': 1}),
    ('shrub', 'Shrub', 'nature', [R('T', 6, 24)], [], {'sway': 1}),
    ('cattails', 'Cattails', 'nature', [R('T', 26, 29, 1, 2)], [], {'sway': 1, 'wet': 1}),
    ('mushrooms', 'Mushrooms', 'nature', [R('T', 27, 28)], [], {}),
    ('toadstool', 'Toadstool', 'nature', [R('T', 26, 31)], [], {}),
    ('stump', 'Stump', 'nature', [R('T', 23, 18)], [[0, 0]], {}),
    ('lily', 'Lily pad', 'nature', [R('T', 6, 30)], [], {'onWater': 1}),
    ('lily_pink', 'Water lily', 'nature', [R('T', 7, 30)], [], {'onWater': 1}),
    ('lily_white', 'White lilies', 'nature', [R('T', 8, 30)], [], {'onWater': 1}),
    # ---- rocks
    ('boulder', 'Boulder', 'rocks', [R('T', 18, 12, 2, 2)], [[0, 0], [1, 0]], {}),
    ('rock', 'Rock', 'rocks', [R('T', 27, 24, 2, 2)], [[0, 0], [1, 0]], {}),
    ('rock2', 'Grey rocks', 'rocks', [R('T', 27, 26, 2, 2)], [[0, 0], [1, 0]], {}),
    ('stone', 'Stone', 'rocks', [R('rock', 0, 0)], [[0, 0]], {}),
    ('pebbles', 'Pebbles', 'rocks', [R('rock', 1, 0)], [], {}),
    ('menhir', 'Standing stone', 'rocks', [R('T', 31, 21, 1, 2)], [[0, 0]], {}),
    ('ivy_pillar', 'Ivy pillar', 'rocks', [R('T', 20, 12, 1, 3)], [[0, 0]], {}),
    ('pillar', 'Stone pillar', 'rocks', [R('T', 19, 15, 1, 3)], [[0, 0]], {}),
    # ---- farm
    ('sprout', 'Sprout', 'farm', [R('T', 13, 24)], [], {}),
    ('lettuce', 'Lettuce', 'farm', [R('T', 10, 27)], [], {}),
    ('tomato', 'Tomato plant', 'farm', [R('T', 13, 27)], [], {}),
    ('carrots', 'Carrots', 'farm', [R('T', 10, 30)], [], {}),
    ('potatoes', 'Potatoes', 'farm', [R('T', 9, 30)], [], {}),
    ('corn', 'Corn', 'farm', [R('T', 15, 28, 1, 2)], [], {'sway': 1}),
    ('hay', 'Hay bale', 'farm', [R('T', 0, 26, 1, 2)], [[0, 0]], {}),
    ('bucket', 'Bucket', 'farm', [R('buckets', 0, 0)], [], {}),
    # ---- buildings
    ('cottage', 'Brick cottage', 'buildings', 'cottage_brick', [[x, y] for x in range(3) for y in range(3)], {'light': [2.5, '#ffcf7a', 1], 'lightAt': [1, 4]}),
    ('stonehouse', 'Stone cottage', 'buildings', 'cottage_stone', [[x, y] for x in range(3) for y in range(3)], {'light': [2.5, '#ffcf7a', 1], 'lightAt': [1, 4]}),
    ('torii', 'Gate', 'buildings', [R('U', 26, 0, 5, 4)], [[1, 0], [3, 0]], {}),
    ('lion', 'Lion statue', 'buildings', [R('U', 27, 8, 2, 3)], [[0, 0], [1, 0]], {}),
    ('birdbath', 'Bird bath', 'buildings', [R('T', 17, 12, 1, 2)], [[0, 0]], {}),
    ('fence', 'Fence', 'buildings', [R('U', 26, 11)], [[0, 0]], {'fence': {'L': ['U', 25, 11], 'M': ['U', 26, 11], 'R': ['U', 27, 11], 'V': ['U', 25, 12]}}),
    ('picket', 'Picket fence', 'buildings', [R('U', 29, 11)], [[0, 0]], {'fence': {'L': ['U', 28, 11], 'M': ['U', 29, 11], 'R': ['U', 30, 11], 'V': ['U', 28, 12]}}),
    # ---- decor
    ('sign', 'Sign', 'decor', 'signpost', [[0, 0]], {'sign': 1}),
    ('barrel', 'Barrel', 'decor', [R('barrel', 0, 0, 1, 2)], [[0, 0]], {}),
    ('barrels', 'Barrel stack', 'decor', [R('barrel', 2, 0, 2, 2)], [[0, 0], [1, 0]], {}),
    ('chest', 'Chest', 'decor', [R('T', 19, 18)], [[0, 0]], {}),
    ('chest2', 'Big chest', 'decor', [R('T', 21, 18)], [[0, 0]], {}),
    ('torch', 'Torch', 'decor', [R('castle_lightsources', 2, 0, 1, 2)], [[0, 0]], {'light': [5, '#ffb35c', 0], 'flicker': 1}),
    ('campfire', 'Campfire', 'decor', 'campfire', [[0, 0]], {'light': [6, '#ff9a3c', 0], 'fire': 1}),
    ('waystone', 'Waystone', 'magic', [R('T', 31, 21, 1, 2)], [[0, 0]], {'waystone': 1, 'light': [3, '#b28cff', 0]}),
]

def campfire():
    im = Image.new('RGBA', (32, 32))
    d = ImageDraw.Draw(im)
    for x0, y0 in [(4, 24), (22, 24), (10, 27), (16, 27)]:
        d.ellipse([x0, y0, x0 + 6, y0 + 4], fill=(125, 134, 153, 255), outline=(70, 70, 86, 255))
    d.line([6, 24, 26, 18], fill=(90, 56, 38, 255), width=4)
    d.line([6, 18, 26, 24], fill=(110, 68, 44, 255), width=4)
    return im

SPECIAL = {
    'signpost': signpost,
    'campfire': campfire,
    'cottage_brick': lambda: cottage('house', (0, 0), R('house', 3, 0, 1, 2, 1, 4)),
    'cottage_stone': lambda: cottage('U', (0, 2), R('U', 3, 9, 1, 2, 1, 4)),
}

stamps = []
for key, name, cat, recipe, foot, opts in OBJECTS:
    if isinstance(recipe, str):
        im = SPECIAL[recipe]()
    else:
        w = max(r[3] + r[5] for r in recipe)
        h = max(r[4] + r[6] for r in recipe)
        im = Image.new('RGBA', (w * T, h * T))
        for (sheet, x, y, rw, rh, dx, dy) in recipe:
            im.alpha_composite(tiles(sheet, x, y, rw, rh), (dx * T, dy * T))
    stamps.append((key, name, cat, im, foot, opts))

# fence pieces as extra stamps (drawn by the client's fence auto-connector)
fence_pieces = {}
for key, name, cat, im, foot, opts in list(stamps):
    if 'fence' in opts:
        for part, (sheet, x, y) in opts['fence'].items():
            fence_pieces[f'{key}:{part}'] = tiles(sheet, x, y)

# Some trees are assembled from a separate crown and trunk that don't quite meet (the LPC pine's
# crown ends 4 px above its trunk), leaving a see-through band. Slide the crown down to close it.
def close_trunk_gap(im):
    w, h = im.size
    px = im.load()
    col = [px[w // 2, y][3] for y in range(h)]
    first = next((y for y, a in enumerate(col) if a), None)
    if first is None: return im
    y = first
    while y < h and col[y]: y += 1
    gap0 = y
    while y < h and not col[y]: y += 1
    if y >= h or y - gap0 > 8: return im  # no gap (or a real opening)
    gap = y - gap0
    crown = im.crop((0, 0, w, gap0))
    out = Image.new('RGBA', (w, h))
    out.alpha_composite(im.crop((0, gap0, w, h)), (0, gap0))  # the trunk (and everything below the gap) stays
    out.alpha_composite(crown, (0, gap))  # the crown slides down over the trunk's top
    return out
stamps = [(k, a, b, close_trunk_gap(im) if c.get('sway') else im, d, c) if isinstance(c, dict) else (k, a, b, im, d, c) for k, a, b, im, d, c in stamps]

# simple shelf packing into objects.png
items = [(k, im) for k, _, _, im, _, _ in stamps] + list(fence_pieces.items())
items.sort(key=lambda kv: -kv[1].height)
W = 1024
x = y = rowh = 0
rects = {}
for k, im in items:
    if x + im.width > W:
        x, y, rowh = 0, y + rowh, 0
    rects[k] = [x, y, im.width, im.height]
    x += im.width
    rowh = max(rowh, im.height)
sheet = Image.new('RGBA', (W, y + rowh))
for k, im in items:
    sheet.paste(im, tuple(rects[k][:2]))
sheet.save(os.path.join(OUT, 'objects.png'))

objs = []
for key, name, cat, im, foot, opts in stamps:
    o = {'key': key, 'name': name, 'cat': cat, 'rect': rects[key], 'w': im.width // T, 'h': im.height // T, 'foot': foot}
    o.update(opts)
    if 'fence' in opts:
        o['fence'] = {p: rects[f'{key}:{p}'] for p in opts['fence']}
    objs.append(o)

# --------------------------------------------------------------------------
# Characters: layered LPC sheets + palettes
# --------------------------------------------------------------------------
GEN = os.path.join(SRC, 'gen')
SS = os.path.join(GEN, 'spritesheets')
ANIMS = ['walk', 'idle', 'slash', 'hurt', 'spellcast', 'thrust']
used_files = []

def defn(rel):
    return json.load(open(os.path.join(GEN, 'sheet_definitions', rel)))

WARDROBE = [
    # slot, key, name, definition file
    ('body', 'body', 'Body', 'body/body.json'),
    ('head', 'human', 'Human', 'head/heads/human/heads_human_male.json'),
    ('head', 'human_f', 'Human (soft)', 'head/heads/human/heads_human_female.json'),
    # monster heads (creeps only)
    *[('head', k, n, f'head/heads/{f}') for k, n, f in [
        ('goblin', 'Goblin', 'fantasy/heads_goblin.json'), ('orc', 'Orc', 'fantasy/heads_orc_male.json'), ('troll', 'Troll', 'fantasy/heads_troll.json'),
        ('wolf', 'Wolf', 'beast/heads_wolf_male.json'), ('minotaur', 'Minotaur', 'beast/heads_minotaur.json'), ('boar', 'Boar', 'beast/heads_boarman.json'),
        ('lizard', 'Lizard', 'reptile/heads_lizard_male.json'), ('zombie', 'Zombie', 'undead/heads_zombie.json'), ('skull', 'Skull', 'undead/heads_skeleton.json'), ('vampire', 'Vampire', 'undead/heads_vampire.json')]],
    *[('hair', k, n, f'hair/{f}') for k, n, f in [
        ('plain', 'Plain', 'short/hair_plain.json'), ('bangs', 'Bangs', 'short/hair_bangs.json'), ('messy', 'Messy', 'short/hair_messy1.json'),
        ('parted', 'Parted', 'short/hair_parted.json'), ('pixie', 'Pixie', 'short/hair_pixie.json'), ('bedhead', 'Bedhead', 'short/hair_bedhead.json'),
        ('swoop', 'Swoop', 'short/hair_swoop.json'), ('page', 'Page', 'short/hair_page.json'), ('bob', 'Bob', 'bob/hair_bob.json'),
        ('long', 'Long', 'long/hair_long.json'), ('curly', 'Curly', 'curly/hair_curly_short.json'), ('afro', 'Afro', 'afro/hair_afro.json')]],
    ('torso', 'longsleeve', 'Long-sleeve shirt', 'torso/shirts/longsleeve/torso_clothes_longsleeve.json'),
    ('torso', 'tshirt', 'T-shirt', 'torso/shirts/shortsleeve/torso_clothes_tshirt.json'),
    ('torso', 'cardigan', 'Cardigan', 'torso/shirts/longsleeve/torso_clothes_longsleeve2_cardigan.json'),
    ('torso', 'sleeveless', 'Sleeveless', 'torso/shirts/sleeveless/torso_clothes_sleeveless2.json'),
    ('torso', 'leather', 'Leather armour', 'torso/armour/torso_armour_leather.json'),
    ('torso', 'plate', 'Plate armour', 'torso/armour/torso_armour_plate.json'),
    ('legs', 'pants', 'Pants', 'legs/pants/legs_pants.json'),
    ('legs', 'cuffed', 'Cuffed pants', 'legs/pants/legs_cuffed.json'),
    ('legs', 'pantaloons', 'Pantaloons', 'legs/pants/legs_pantaloons.json'),
    ('legs', 'skirt', 'Skirt', 'legs/skirts/legs_skirts_plain.json'),
    ('feet', 'shoes', 'Shoes', 'feet/shoes/feet_shoes_basic.json'),
    ('feet', 'boots', 'Boots', 'feet/boots/feet_boots_basic.json'),
    # class headgear
    ('hat', 'helm', 'Barbuta helm', 'headwear/helmets/helmets/hat_helmet_barbuta.json'),
    ('hat', 'hood', 'Hood', 'headwear/coverings/hoods/hat_hood_cloth.json'),
    ('hat', 'wizard', 'Wizard hat', 'headwear/hats/magic/hat_magic_wizard.json'),
    # helmets anyone can wear
    *[('hat', k, n, f'headwear/helmets/helmets/{f}') for k, n, f in [
        ('mailcoif', 'Mail coif', 'hat_helmet_mail.json'), ('kettle', 'Kettle hat', 'hat_helmet_kettle.json'), ('nasal', 'Nasal helm', 'hat_helmet_nasal.json'),
        ('norman', 'Norman helm', 'hat_helmet_norman.json'), ('horned', 'Horned helm', 'hat_helmet_horned.json'), ('armet', 'Armet', 'hat_helmet_armet.json'),
        ('viking', 'Viking helm', 'hat_helmet_barbarian_viking.json')]],
]
BODY_TYPES = ['male', 'female', 'muscular']
PLAYER_BODY_TYPES = ['male', 'female']
wardrobe = {}
for slot, key, name, rel in WARDROBE:
    d = defn(rel)
    l1 = d['layer_1']
    rec = d.get('recolors') or {}
    material = rec.get('material') or (rec.get('color_1') or {}).get('material')
    if d.get('match_body_color'):
        material = 'body'
    item = {'slot': slot, 'name': name, 'z': l1.get('zPos', 0), 'material': material, 'paths': {}}
    ok = True
    for bt in BODY_TYPES:
        p = l1.get(bt)
        if not p:
            if bt in PLAYER_BODY_TYPES:
                ok = False
                break
            continue
        dst_dir = os.path.join(OUT, 'char', slot, key, bt)
        os.makedirs(dst_dir, exist_ok=True)
        for a in ANIMS:
            src = os.path.join(SS, p, f'{a}.png')
            if not os.path.exists(src):
                continue
            Image.open(src).convert('RGBA').save(os.path.join(dst_dir, f'{a}.png'))
            used_files.append(os.path.join(p, f'{a}.png').replace('\\', '/'))
        item['paths'][bt] = f'char/{slot}/{key}/{bt}/'
    if ok:
        wardrobe[key] = item

# weapon: arming sword (steel) — universal layers for walk/idle/hurt, 128px frames for slash
SW = os.path.join(SS, 'weapon/sword/arming')
dst = os.path.join(OUT, 'char', 'weapon', 'sword')
os.makedirs(dst, exist_ok=True)
METALS = ['brass', 'bronze', 'ceramic', 'copper', 'gold', 'iron', 'silver', 'steel']
for metal in METALS:
    for a in ['walk', 'idle', 'hurt']:
        for layer in ['fg', 'bg']:
            p = f'weapon/sword/arming/universal/{layer}/{a}/{metal}.png'
            shutil.copy(os.path.join(SS, p), os.path.join(dst, f'{a}_{layer}_{metal}.png'))
            used_files.append(p)
    for layer in ['fg', 'bg']:
        p = f'weapon/sword/arming/attack_slash/{layer}/{metal}.png'
        shutil.copy(os.path.join(SS, p), os.path.join(dst, f'slash_{layer}_{metal}.png'))
        used_files.append(p)
wardrobe['sword'] = {'slot': 'weapon', 'name': 'Arming sword', 'z': 140, 'zBack': 9, 'material': None, 'weapon': True,
                     'paths': {bt: 'char/weapon/sword/' for bt in BODY_TYPES}, 'slashFrame': 128}

# more weapons + shields, copied to a uniform layout: char/weapon/<key>/<anim>_<fg|bg>_<variant>.png
def put(src_rel, key, anim, layer, variant):
    src = os.path.join(SS, src_rel)
    if not os.path.exists(src):
        return False
    d = os.path.join(OUT, 'char', 'weapon', key)
    os.makedirs(d, exist_ok=True)
    shutil.copy(src, os.path.join(d, f'{anim}_{layer}_{variant}.png'))
    used_files.append(src_rel)
    return True

EXTRA = {}
# mace + war axe: oversize (192px) slash, single colour
for key, folder, behind in [('mace', 'weapon/blunt/mace', 'universal_behind'), ('axe', 'weapon/blunt/waraxe', 'behind')]:
    name = folder.split('/')[-1]
    put(f'{folder}/walk/{name}.png', key, 'walk', 'fg', 'base'); put(f'{folder}/{behind}/walk/{name}.png', key, 'walk', 'bg', 'base')
    put(f'{folder}/hurt/{name}.png', key, 'hurt', 'fg', 'base')
    put(f'{folder}/attack_slash/{name}.png', key, 'slash', 'fg', 'base'); put(f'{folder}/attack_slash/behind/{name}.png', key, 'slash', 'bg', 'base')
    EXTRA[key] = {'variants': ['base'], 'attack': 'slash', 'slashFrame': 192}
# staff: walk / hurt / spellcast / thrust
for a in ['walk', 'hurt', 'spellcast', 'thrust']:
    put(f'weapon/magic/simple/foreground/{a}/simple.png', 'staff', a, 'fg', 'base'); put(f'weapon/magic/simple/background/{a}/simple.png', 'staff', a, 'bg', 'base')
EXTRA['staff'] = {'variants': ['base'], 'attack': 'thrust', 'twoHanded': True}
# wand: slash only (first 6 frames used)
put('weapon/magic/wand/male/slash/wand.png', 'wand', 'slash', 'fg', 'base')
EXTRA['wand'] = {'variants': ['base'], 'attack': 'slash', 'slashCols': 13}
# spear: metals
SPEAR = ['copper', 'bronze', 'iron', 'steel', 'silver', 'gold', 'ceramic', 'brass']
for m in SPEAR:
    for a in ['walk', 'hurt', 'thrust']:
        put(f'weapon/polearm/spear/foreground/{a}/{m}.png', 'spear', a, 'fg', m); put(f'weapon/polearm/spear/background/{a}/{m}.png', 'spear', a, 'bg', m)
EXTRA['spear'] = {'variants': SPEAR, 'attack': 'thrust', 'twoHanded': True}
# shields (off-hand): round in colours, kite by body type
ROUND = ['brown', 'black', 'gold', 'green', 'silver', 'yellow']
for c in ROUND:
    for a in ['walk', 'slash', 'thrust']:
        put(f'shield/round/{a}/{c}.png', 'shield_round', a, 'fg', c)
EXTRA['shield_round'] = {'variants': ROUND, 'offhand': True}
KITE = ['gray', 'orange', 'blue_blue', 'red_gray', 'green_gray', 'gray_gray']
for c in KITE:
    for a in ['walk', 'slash', 'thrust']:
        put(f'shield/kite/male/{a}/kite_{c}.png', 'shield_kite', a, 'fg', c)
EXTRA['shield_kite'] = {'variants': KITE, 'offhand': True}
# record which <anim>_<layer> files exist so the client never asks for missing ones
def present(key):
    d = os.path.join(OUT, 'char', 'weapon', key)
    return sorted({'_'.join(f.split('_')[:2]) for f in os.listdir(d)})
for key, meta in EXTRA.items():
    meta['files'] = present(key)
for key, meta in EXTRA.items():
    wardrobe[key] = {'slot': 'offhand' if meta.get('offhand') else 'weapon', 'name': key, 'z': 110 if meta.get('offhand') else 140, 'material': None, 'weapon': True,
                     'paths': {bt: f'char/weapon/{key}/' for bt in BODY_TYPES}, **meta}
wardrobe['sword'].update({'variants': METALS, 'attack': 'slash', 'files': present('sword')})

# skeleton body for humanoid creeps
sk = os.path.join(OUT, 'char', 'body', 'skeleton')
os.makedirs(sk, exist_ok=True)
for a in ANIMS:
    src = os.path.join(SS, 'body/bodies/skeleton', f'{a}.png')
    if os.path.exists(src):
        Image.open(src).convert('RGBA').save(os.path.join(sk, f'{a}.png'))
        used_files.append(f'body/bodies/skeleton/{a}.png')
wardrobe['skeleton'] = {'slot': 'body', 'name': 'Skeleton', 'z': 10, 'material': None, 'paths': {'skeleton': 'char/body/skeleton/'}}

palettes = {}
for m in ['body', 'hair', 'cloth', 'metal', 'eye']:
    meta = json.load(open(os.path.join(GEN, 'palette_definitions', m, f'meta_{m}.json')))
    pal = json.load(open(os.path.join(GEN, 'palette_definitions', m, f'{m}_ulpc.json')))
    palettes[m] = {'base': meta['base'], 'colors': pal}

# --------------------------------------------------------------------------
# Creeps (LPC base monsters: 3 frames × 4 directions)
# --------------------------------------------------------------------------
cdst = os.path.join(OUT, 'creeps')
os.makedirs(cdst, exist_ok=True)
for n in ['slime', 'bat', 'bee', 'snake', 'ghost', 'eyeball', 'small_worm', 'big_worm', 'man_eater_flower', 'pumpking']:
    shutil.copy(os.path.join(SRC, 'base/LPC Base Assets/sprites/monsters', f'{n}.png'), os.path.join(cdst, f'{n}.png'))

# extra LPC-compatible creatures from OpenGameArt (see CREDITS.md)
EXTRA_CREEPS = ['spider_dark', 'spider_blood', 'spider_venom', 'golem', 'beetle_fire', 'beetle_ice', 'beetle_poison', 'beetle_black',
                'bear_grizzly', 'bear_polar', 'lion', 'giant_rat', 'shroom', 'arachne', 'cat']
for n in EXTRA_CREEPS:
    src = os.path.join(SRC, 'extra', f'{n}.png')
    if os.path.exists(src):
        shutil.copy(src, os.path.join(cdst, f'{n}.png'))

# --------------------------------------------------------------------------
# Generated modules
# --------------------------------------------------------------------------
def write_js(name, obj, comment):
    with open(os.path.join(ROOT, 'shared', name), 'w') as f:
        f.write(f'// GENERATED by tools/build_assets.py — {comment}. Do not edit by hand.\n')
        f.write('export default ' + json.dumps(obj, separators=(',', ':')) + ';\n')

write_js('objects.gen.js', objs, 'placeable objects (rects in public/assets/lpc/objects.png)')
write_js('terrain.gen.js', layout, 'terrain blocks in public/assets/lpc/terrain.png')
write_js('wardrobe.gen.js', {'items': wardrobe, 'palettes': palettes, 'bodyTypes': PLAYER_BODY_TYPES, 'monsterBodyTypes': BODY_TYPES}, 'character layers + palettes')

# --------------------------------------------------------------------------
# Credits
# --------------------------------------------------------------------------
credits = {}
with open(os.path.join(GEN, 'CREDITS.csv'), newline='') as f:
    for row in csv.DictReader(f):
        credits[row['filename'].strip()] = row
authors, licenses, urls = set(), set(), set()
missing = 0
for p in used_files:
    row = credits.get(p)
    if not row:
        d = os.path.dirname(p)
        while d and not row:
            row = next((r for k, r in credits.items() if k.startswith(d + '/')), None)
            d = os.path.dirname(d)
    if not row:
        missing += 1
        continue
    authors.update(a.strip() for a in row['authors'].split(',') if a.strip())
    licenses.update(l.strip() for l in row['licenses'].split(',') if l.strip())
    urls.update(u.strip() for u in row['urls'].split(',') if u.strip())
with open(os.path.join(ROOT, 'CREDITS.md'), 'w') as f:
    f.write('# Credits\n\nRiverworlds uses artwork from the Liberated Pixel Cup (LPC) family of assets. Thank you to every artist below.\n\n')
    f.write('## World tiles and objects\n\n')
    f.write('- **LPC Base Assets** (Lanea Zimmerman "Sharm", Stephen Challener "Redshrike", Charles Sanchez "CharlesGabriel", Manuel Riecke "MrBeast", Daniel Armstrong "HughSpectrum"): CC-BY-SA 3.0 / GPL 3.0, https://opengameart.org/content/liberated-pixel-cup-lpc-base-assets-sprites-map-tiles\n')
    f.write('- **LPC Tile Atlas** and **LPC Tile Atlas 2** (compiled by Casper Nilsson / "C.Nilsson", with art by Lanea Zimmerman, Daniel Eddeland, Johann Charlot, Stephen Challener and other LPC participants): CC-BY-SA 3.0 / GPL 3.0, https://opengameart.org/content/lpc-tile-atlas and https://opengameart.org/content/lpc-tile-atlas2\n')
    f.write('- **LPC monsters** (slime, bat, bee, snake, ghost, eyeball) from the LPC Base Assets.\n\n')
    f.write('## Creatures from OpenGameArt\n\n')
    f.write('- **LPC Spiders** (giant, blood and venom spiders): Stephen "Redshrike" Challener (graphic artist), William.ThompsonJ (contributor). CC-BY 3.0/4.0, GPL. https://opengameart.org/content/lpc-spider\n')
    f.write('- **LPC Golem**: Stephen "Redshrike" Challener, William.ThompsonJ. CC-BY 3.0/4.0, GPL, OGA-BY. https://opengameart.org/content/lpc-golem\n')
    f.write('- **LPC Beetle** (fire, ice, poison, black): Stephen "Redshrike" Challener, hosted by OpenGameArt.org. CC-BY 3.0, CC-BY-SA 3.0, GPL, OGA-BY. https://opengameart.org/content/lpc-beetle\n')
    f.write('- **LPC animals 2022** (grizzly and polar bear, lion): tapatilorenzo; giant rat and walking mushroom adapted from work by Sevarihk. CC-BY 4.0. https://opengameart.org/content/lpc-bears-deer-lions-and-more\n')
    f.write('- **Arachne**: Stephen Challener (Redshrike), William.ThompsonJ, Svetlana Kushnariova (Cabbit) and Jordan Irwin (AntumDeluge). CC-BY 3.0, OGA-BY 3.0. https://opengameart.org/content/arachne\n')
    f.write('- **[LPC] Cats and Dogs** (Moth, the black cat in Riverhub): bluecarrot16. CC-BY 3.0, GPL 3.0/2.0, OGA-BY 3.0. https://opengameart.org/content/lpc-cats-and-dogs\n\n')
    f.write('- **Grue**: Jesse McCarthy (jesse-mccarthy). CC-BY 3.0. https://opengameart.org/content/grue\n')
    f.write('- **[LPC] Imp 2** (red and blue imps): Stephen "Redshrike" Challener (graphic artist), William.ThompsonJ (contributor). CC-BY 3.0/4.0, GPL 2.0/3.0, OGA-BY 3.0. https://opengameart.org/content/lpc-imp-2\n')
    f.write('- **[LPC] Centipede**: FiveBrosStopMosYt, with thanks to bluecarrot16, bzt and Ragnar Random. CC-BY-SA 3.0/4.0, OGA-BY 3.0. https://opengameart.org/content/lpc-centipede\n')
    f.write('- **Chest and Mimic**: Stephen "Redshrike" Challener, arranged by IndigoFenix. CC-BY 3.0, OGA-BY 3.0. https://opengameart.org/content/chest-and-mimic\n')
    f.write('- **Werewolf (LPC)**: Jordan Irwin (AntumDeluge), from LPC bases by Stephen "Redshrike" Challener and William.ThompsonJ. CC-BY-SA 3.0. https://opengameart.org/content/werewolf-lpc\n')
    f.write('- **Lich, death knight and fallen warrior**: jastiv. CC-BY 3.0/4.0. https://opengameart.org/content/lich-death-knight-and-fallen-warrior\n')
    f.write('- **Red Dragon** (Ignivar and its whelps): ZaPaper, commissioned by Buko Studios. CC-BY 3.0. https://opengameart.org/content/red-dragon\n')
    f.write('## Characters\n\nLayers from the [Universal LPC Spritesheet Character Generator](https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator).\n\n')
    f.write(f'**Licences:** {", ".join(sorted(licenses))}\n\n**Artists:** {", ".join(sorted(authors))}\n\n**Sources:**\n\n')
    for u in sorted(urls):
        f.write(f'- {u}\n')
    f.write('\n' + '## Sound effects (CC0)\n\n- **80 CC0 RPG SFX** by rubberduck: https://opengameart.org/content/80-cc0-rpg-sfx\n- **RPG Sound Pack** by artisticdude: https://opengameart.org/content/rpg-sound-pack\n- **Impact Sounds** and **RPG Audio** by Kenney (kenney.nl): https://kenney.nl/assets/impact-sounds · https://kenney.nl/assets/rpg-audio\n- **80 CC0 creature SFX** and **80 CC0 creature SFX #2** by rubberduck (monster voices): https://opengameart.org/content/80-cc0-creature-sfx · https://opengameart.org/content/80-cc0-creture-sfx-2\n- **Interface Sounds** by Kenney (kenney.nl), CC0: menu clicks, windows, errors: https://opengameart.org/content/interface-sounds\n- **Footsteps (Grass/Sand & Stone)** by Fantozzi, CC0: https://opengameart.org/content/fantozzis-footsteps-grasssand-stone\n- **Fantasy SFX Pack Vol 1** by JC Sounds, **CC-BY 4.0**: Knight sword swings and hits, fireball cast and impact: https://opengameart.org/content/jc-sounds-fantasy-sfx-pack-vol-1\n\n')
    f.write('## Fonts\n\n- Pixelify Sans, Nunito: SIL Open Font License 1.1\n')
print(f'objects: {len(objs)}  wardrobe: {len(wardrobe)}  char files: {len(used_files)} (no credit row: {missing})  objects.png {sheet.size}')
