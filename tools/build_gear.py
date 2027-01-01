#!/usr/bin/env python3
"""Extra LPC gear on top of tools/build_assets.py: more weapons (straight from the Universal LPC
Spritesheet Character Generator's sheet definitions) and the bow-shooting animation for every body
and clothing layer. Run after build_assets.py:

    python3 tools/build_gear.py <generator checkout>

The checkout needs /sheet_definitions/ and the spritesheets listed in NEED (tools/fetch_sources.sh
does a sparse clone). Weapons land in public/assets/lpc/char/weapon/<key>/<anim>_<fg|bg>_<variant>.png
in the same layout as the rest, each animation at the frame size its art needs (64, 128 or 192 px),
and their entries are merged into shared/wardrobe.gen.js.
"""
import glob, json, os, re, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GEN = os.path.abspath(sys.argv[1])
SS = os.path.join(GEN, 'spritesheets')
OUT = os.path.join(ROOT, 'public', 'assets', 'lpc', 'char')
WJS = os.path.join(ROOT, 'shared', 'wardrobe.gen.js')
ROWS = {'hurt': 1}  # every other animation has 4 rows (up, left, down, right)
FRAMES = {'walk': 9, 'hurt': 6, 'slash': 6, 'thrust': 8, 'spellcast': 7, 'shoot': 13}
used = []

def defs():
    out = {}
    for f in glob.glob(os.path.join(GEN, 'sheet_definitions', 'weapons', '**', '*.json'), recursive=True):
        out[os.path.basename(f)[:-5]] = json.load(open(f))
    return out

# key, definition, name, attack animation, extra wardrobe fields
WEAPONS = [
    ('dagger', 'weapon_sword_dagger', 'Dagger', 'slash', {}),
    ('rapier', 'weapon_sword_rapier', 'Rapier', 'slash', {}),
    ('saber', 'weapon_sword_saber', 'Saber', 'slash', {}),
    ('scimitar', 'weapon_sword_scimitar', 'Scimitar', 'slash', {}),
    ('katana', 'weapon_sword_katana', 'Katana', 'slash', {}),
    ('longsword', 'weapon_sword_longsword', 'Longsword', 'slash', {'twoHanded': True}),
    ('glowsword', 'weapon_sword_glowsword', 'Glowing sword', 'slash', {}),
    ('flail', 'weapon_blunt_flail', 'Flail', 'slash', {}),
    ('club', 'weapon_blunt_club', 'Club', 'slash', {}),
    ('halberd', 'weapon_polearm_halberd', 'Halberd', 'thrust', {'twoHanded': True}),
    ('scythe', 'weapon_polearm_scythe', 'Scythe', 'slash', {'twoHanded': True}),
    ('trident', 'weapon_polearm_trident', 'Trident', 'thrust', {'twoHanded': True}),
    ('longspear', 'weapon_polearm_longspear', 'Long spear', 'thrust', {'twoHanded': True}),
    ('dragonspear', 'weapon_polearm_dragonspear', 'Dragon spear', 'thrust', {'twoHanded': True}),
    ('bow', 'weapon_ranged_bow_normal', 'Bow', 'shoot', {'twoHanded': True, 'ranged': True}),
    ('recurve', 'weapon_ranged_bow_recurve', 'Recurve bow', 'shoot', {'twoHanded': True, 'ranged': True}),
    ('greatbow', 'weapon_ranged_bow_great', 'Great bow', 'shoot', {'twoHanded': True, 'ranged': True}),
    ('crossbow', 'weapon_ranged_crossbow', 'Crossbow', 'thrust', {'twoHanded': True, 'ranged': True}),
    ('slingshot', 'weapon_ranged_slingshot', 'Slingshot', 'shoot', {'ranged': True}),
    ('boomerang', 'weapon_ranged_boomerang', 'Boomerang', 'slash', {'ranged': True}),
    ('crystalstaff', 'weapon_magic_crystal', 'Crystal staff', 'thrust', {'twoHanded': True}),
    ('gnarledstaff', 'weapon_magic_gnarled', 'Gnarled staff', 'thrust', {'twoHanded': True}),
    ('loopstaff', 'weapon_magic_loop', 'Loop staff', 'thrust', {'twoHanded': True}),
    ('diamondstaff', 'weapon_magic_diamond', 'Diamond staff', 'thrust', {'twoHanded': True}),
]

def anim_of(layer):
    """(animation, source sub-folder or None) a definition layer provides; None = universal"""
    ca = layer.get('custom_animation')
    if not ca:
        return None
    a = ca.split('_')[0]
    if ca.startswith('slash_reverse'):
        a = 'slash'  # the club/boomerang only have a reverse slash: it reads fine as a swing
    return a

def load(p):
    return Image.open(p).convert('RGBA') if os.path.exists(p) else None

def frame_size(img, anim):
    return img.height // ROWS.get(anim, 4)

def build_weapon(key, d, attack, extra):
    variants = d.get('variants') or [key]
    layers = [v for k, v in sorted(d.items()) if k.startswith('layer_')]
    dst = os.path.join(OUT, 'weapon', key)
    os.makedirs(dst, exist_ok=True)
    sizes, files = {}, set()
    for anim in ['walk', 'hurt', 'slash', 'thrust', 'shoot', 'spellcast']:
        # prefer layers made for this animation (oversize art); else the universal ones
        custom = [l for l in layers if anim_of(l) == anim]
        cands = custom or [l for l in layers if anim_of(l) is None]
        for variant in variants:
            parts = {'fg': [], 'bg': []}
            for l in cands:
                base = l.get('male') or next((v for k, v in l.items() if k in ('muscular', 'female', 'teen')), None)
                if not base:
                    continue
                src = os.path.join(SS, base, f'{variant}.png') if l in custom else os.path.join(SS, base, anim, f'{variant}.png')
                img = load(src)
                if img is None:
                    continue
                used.append(os.path.relpath(src, SS))
                parts['fg' if l.get('zPos', 0) >= 100 else 'bg'].append(img)
            for which, imgs in parts.items():
                if not imgs:
                    continue
                size = max(frame_size(i, anim) for i in imgs)
                out = Image.new('RGBA', (FRAMES[anim] * size, ROWS.get(anim, 4) * size))
                for i in imgs:
                    s = frame_size(i, anim)
                    off = (size - s) // 2
                    cols = min(FRAMES[anim], i.width // s)
                    for r in range(ROWS.get(anim, 4)):
                        for c in range(cols):
                            cell = i.crop((c * s, r * s, (c + 1) * s, (r + 1) * s))
                            out.alpha_composite(cell, (c * size + off, r * size + off))
                out.save(os.path.join(dst, f'{anim}_{which}_{variant}.png'))
                files.add(f'{anim}_{which}')
                sizes[anim] = max(sizes.get(anim, 64), size)
    return {'slot': 'weapon', 'name': d.get('name', key), 'z': 140, 'material': None, 'weapon': True, 'variants': variants,
            'attack': attack, 'files': sorted(files), 'frameSize': sizes, **extra}

# headwear: key, name, definition (under sheet_definitions/headwear), fixed colour (pre-coloured hats), visor overlay
HATS = [
    ('greathelm', 'Great helm', 'helmets/helmets/hat_helmet_greathelm.json', None, None),
    ('barbuta_s', 'Barbuta', 'helmets/helmets/hat_helmet_barbuta_simple.json', None, None),
    ('bascinet', 'Bascinet', 'helmets/helmets/hat_helmet_bascinet.json', None, None),
    ('bascinet_r', 'Round bascinet', 'helmets/helmets/hat_helmet_bascinet_round.json', None, None),
    ('closehelm', 'Close helm', 'helmets/helmets/hat_helmet_close.json', None, None),
    ('flattop', 'Flat-top helm', 'helmets/helmets/hat_helmet_flattop.json', None, None),
    ('sugarloaf', 'Sugarloaf helm', 'helmets/helmets/hat_helmet_sugarloaf.json', None, None),
    ('spangen', 'Spangenhelm', 'helmets/helmets/hat_helmet_spangenhelm.json', None, None),
    ('spangen_v', 'Viking spangenhelm', 'helmets/helmets/hat_helmet_spangenhelm_viking.json', None, None),
    ('morion', 'Morion', 'helmets/helmets/hat_helmet_morion.json', None, None),
    ('pointed', 'Pointed helm', 'helmets/helmets/hat_helmet_pointed.json', None, None),
    ('legion', 'Legion helm', 'helmets/helmets/hat_helmet_legion.json', None, None),
    ('barbarian', 'Barbarian helm', 'helmets/helmets/hat_helmet_barbarian.json', None, None),
    ('barbarian_n', 'Barbarian nasal helm', 'helmets/helmets/hat_helmet_barbarian_nasal.json', None, None),
    ('maximus', 'Gladiator helm', 'helmets/helmets/hat_helmet_maximus.json', None, None),
    ('xeon', 'Crested helm', 'helmets/helmets/hat_helmet_xeon.json', None, None),
    ('hounskull', 'Hounskull', 'helmets/helmets/hat_helmet_bascinet.json', None, 'helmets/visors/hat_visor_pigface.json'),
    ('grated', 'Grated helm', 'helmets/helmets/hat_helmet_greathelm.json', None, 'helmets/visors/hat_visor_grated.json'),
    ('celestial', 'Celestial hat', 'hats/magic/hat_magic_celestial.json', 'blue', None),
    ('moonhat', 'Moon hat', 'hats/magic/hat_magic_celestial_moon.json', 'purple', None),
    ('bighat', 'Great wizard hat', 'hats/magic/hat_magic_large.json', 'maroon', None),
    ('leathercap', 'Leather cap', 'hats/caps/hat_cap_leather.json', 'leather', None),
    ('bandana', 'Bandana', 'coverings/bandana/hat_bandana.json', 'red', None),
]
ANIMS7 = ['walk', 'idle', 'slash', 'hurt', 'spellcast', 'thrust', 'shoot']

def ensure_idle(dd):
    """a standing pose for layers that only come with a walk: the first walk frame (twice)"""
    idle, walk = os.path.join(dd, 'idle.png'), os.path.join(dd, 'walk.png')
    if os.path.exists(idle) or not os.path.exists(walk):
        return
    w = Image.open(walk).convert('RGBA'); s = w.height // 4
    out = Image.new('RGBA', (2 * s, w.height))
    for c in range(2):
        out.alpha_composite(w.crop((0, 0, s, w.height)), (c * s, 0))
    out.save(idle)

def import_hat(key, name, rel, colour, visor):
    d = json.load(open(os.path.join(GEN, 'sheet_definitions', 'headwear', rel)))
    v = json.load(open(os.path.join(GEN, 'sheet_definitions', 'headwear', visor))) if visor else None
    rec = d.get('recolors') or {}
    material = None if colour else (rec.get('material') or (rec.get('color_1') or {}).get('material') or 'metal')
    item = {'slot': 'hat', 'name': name, 'z': d['layer_1'].get('zPos', 130), 'material': material, 'paths': {}}
    for bt in ['male', 'female', 'muscular']:
        p = d['layer_1'].get(bt)
        if not p:
            continue
        dd = os.path.join(OUT, 'hat', key, bt); os.makedirs(dd, exist_ok=True)
        got = 0
        for a in ANIMS7:
            src = os.path.join(SS, p, a, f'{colour}.png') if colour else os.path.join(SS, p, f'{a}.png')
            img = load(src)
            if img is None:
                continue
            used.append(os.path.relpath(src, SS))
            if v:
                vp = v['layer_1'].get(bt)
                vi = load(os.path.join(SS, vp, f'{a}.png')) if vp else None
                if vi is not None and vi.size == img.size:
                    img.alpha_composite(vi); used.append(os.path.relpath(os.path.join(SS, vp, f'{a}.png'), SS))
            img.save(os.path.join(dd, f'{a}.png')); got += 1
        if got:
            ensure_idle(dd)
            item['paths'][bt] = f'char/hat/{key}/{bt}/'
    return item if 'male' in item['paths'] and 'female' in item['paths'] else None

# body gear: look slot, key, name, definition (under sheet_definitions), fixed colour, which layer
BODY = [
    ('shoulders', 'pauldrons', 'Pauldrons', 'arms/shoulders/shoulders_pauldrons.json', None, 1),
    ('shoulders', 'legion_sh', 'Legion shoulders', 'arms/shoulders/shoulders_legion.json', None, 1),
    ('shoulders', 'epaulets', 'Epaulets', 'arms/shoulders/shoulders_epaulets.json', None, 1),
    ('shoulders', 'mantle', 'Mantle', 'arms/shoulders/shoulders_mantal.json', None, 1),
    ('shoulders', 'bauldron', 'Bauldron', 'arms/bauldron.json', None, 1),
    ('arms', 'armguards', 'Plate arm guards', 'arms/arms_armour.json', None, 1),
    ('arms', 'gauntlets', 'Gauntlets', 'arms/arms_gloves.json', None, 1),
    ('arms', 'bracers', 'Bracers', 'arms/wrists/arms_bracers.json', None, 1),
    ('arms', 'cuffs', 'Cuffs', 'arms/wrists/wrists_cuffs.json', None, 1),
    ('torso', 'chainmail', 'Chainmail', 'torso/torso_chainmail.json', None, 1),
    ('torso', 'legion_armour', 'Legion armour', 'torso/armour/torso_armour_legion.json', None, 1),
    ('torso', 'tabard_blue', 'Blue tabard', 'torso/jacket/torso_jacket_tabard.json', 'blue', 1),
    ('torso', 'tabard_red', 'Red tabard', 'torso/jacket/torso_jacket_tabard.json', 'maroon', 1),
    ('torso', 'tabard_green', 'Green tabard', 'torso/jacket/torso_jacket_tabard.json', 'forest', 1),
    ('torso', 'tabard_black', 'Black tabard', 'torso/jacket/torso_jacket_tabard.json', 'black', 1),
    ('torso', 'frock', 'Frock coat', 'torso/jacket/torso_jacket_frock.json', 'black', 1),
    ('torso', 'trench', 'Trench coat', 'torso/jacket/torso_jacket_trench.json', 'gray', 1),
    ('torso', 'vestcoat', 'Vest', 'torso/vest/torso_clothes_vest.json', 'black', 1),
    ('waist', 'belt', 'Leather belt', 'torso/waist/belt_leather.json', 'leather', 1),
    ('cape', 'cape', 'Cape', 'torso/cape/cape_solid.json', None, 1),
    ('capeback', 'cape_bg', 'Cape (back)', 'torso/cape/cape_solid.json', None, 2),
    ('cape', 'cape_tattered', 'Tattered cape', 'torso/cape/cape_tattered.json', None, 1),
    ('capeback', 'cape_tattered_bg', 'Tattered cape (back)', 'torso/cape/cape_tattered.json', None, 2),
    ('cape', 'cape_trim', 'Trimmed cape', 'torso/cape/cape_trim.json', None, 1),
    ('back', 'quiver', 'Quiver', 'torso/backpack/quiver.json', 'quiver', 1),
    # legs and feet (LPC): armour, trousers, skirts, boots, sandals
    ('legs', 'greaves', 'Plate greaves', 'legs/legs_armour.json', None, 1),
    ('legs', 'leggings', 'Leggings', 'legs/leggings/legs_leggings.json', None, 1),
    ('legs', 'hose', 'Hose', 'legs/leggings/legs_hose.json', None, 1),
    ('legs', 'loose', 'Loose trousers', 'legs/pants/legs_loose_pants.json', None, 1),
    ('legs', 'pants2', 'Work trousers', 'legs/pants/legs_pants2.json', None, 1),
    ('legs', 'shorts', 'Shorts', 'legs/shorts/legs_shorts.json', None, 1),
    ('legs', 'legion_skirt', 'Legion skirt', 'legs/skirts/legs_skirts_legion.json', None, 1),
    ('legs', 'slit_skirt', 'Slit skirt', 'legs/skirts/legs_skirts_slit.json', None, 1),
    ('legs', 'formal', 'Formal trousers', 'legs/pants/legs_formal.json', None, 1),
    ('feet', 'sabatons', 'Sabatons', 'feet/feet_armour.json', None, 1),
    ('feet', 'plate_toe', 'Plate-toed boots', 'feet/accessory/feet_plate_toe.json', None, 1),
    ('feet', 'plate_toe_thick', 'Heavy plate boots', 'feet/accessory/feet_plate_toe_thick.json', None, 1),
    ('feet', 'boots_fold', 'Folded boots', 'feet/boots/feet_boots_fold.json', None, 1),
    ('feet', 'boots_rim', 'Rimmed boots', 'feet/boots/feet_boots_rim.json', None, 1),
    ('feet', 'boots_revised', 'Riding boots', 'feet/boots/feet_boots_revised.json', None, 1),
    ('feet', 'sandals', 'Sandals', 'feet/feet_sandals.json', None, 1),
    ('feet', 'slippers', 'Slippers', 'feet/feet_slippers.json', None, 1),
    ('feet', 'ghillies', 'Ghillies', 'feet/shoes/feet_shoes_ghillies.json', None, 1),
    ('neck', 'amulet_star', 'Star pendant', 'headwear/neck/charms/neck_amulet_star.json', 'brass_blue', 1),
    ('neck', 'amulet_spider', 'Spider pendant', 'headwear/neck/charms/neck_amulet_spider.json', 'brass_purple', 1),
    ('neck', 'amulet_dangle', 'Dangle pendant', 'headwear/neck/charms/neck_amulet_dangle.json', 'brass_red', 1),
]
# shields with a back layer (seen when you face away): key, definition
SHIELDS = [('shield_crusader', 'shield_crusader'), ('shield_plus', 'shield_plus'), ('shield_engrailed', 'shield_two_engrailed'),
           ('shield_scutum', 'shield_scutum'), ('shield_spartan', 'shield_spartan')]

def import_layer(slot, key, name, rel, colour, li):
    d = json.load(open(os.path.join(GEN, 'sheet_definitions', rel)))
    L = d.get(f'layer_{li}')
    if not L:
        return None
    rec = d.get('recolors') or {}
    material = None if colour else ((rec.get('material') or (rec.get('color_1') or {}).get('material')) if isinstance(rec, dict) else None) or 'cloth'
    item = {'slot': slot, 'name': name, 'z': L.get('zPos', 50), 'material': material, 'paths': {}}
    for bt in ['male', 'female', 'muscular']:
        p = L.get(bt) or (L.get('male') if bt == 'muscular' else None)
        if not p:
            continue
        dd = os.path.join(OUT, slot, key, bt); os.makedirs(dd, exist_ok=True)
        got = 0
        for a in ANIMS7:
            src = os.path.join(SS, p, a, f'{colour}.png') if colour else os.path.join(SS, p, f'{a}.png')
            img = load(src)
            if img is None:
                continue
            used.append(os.path.relpath(src, SS)); img.save(os.path.join(dd, f'{a}.png')); got += 1
        if got:
            ensure_idle(dd)
            item['paths'][bt] = f'char/{slot}/{key}/{bt}/'
    return item if 'male' in item['paths'] and 'female' in item['paths'] else None

def main():
    src = open(WJS).read()
    head, body = src.split('export default ', 1)
    W = json.loads(body.rstrip().rstrip(';'))
    D = defs()
    for key, dname, name, attack, extra in WEAPONS:
        d = D.get(dname)
        if not d:
            print('missing definition', dname); continue
        it = build_weapon(key, d, attack, extra)
        it['name'] = name
        it['paths'] = {bt: f'char/weapon/{key}/' for bt in ['male', 'female', 'muscular']}
        if not it['files']:
            print('no art for', key); continue
        W['items'][key] = it
        print(f"{key:13} {len(it['variants']):2} variants  frames {it['frameSize']}  {it['files']}")
    for key, name, rel, colour, visor in HATS:
        it = import_hat(key, name, rel, colour, visor)
        if it: W['items'][key] = it; print(f"hat {key:12} {it['material'] or colour}")
        else: print('no hat art', key)
    for key, dname in SHIELDS:
        d = D.get(dname)
        if not d: print('missing', dname); continue
        it = build_weapon(key, d, None, {})
        it.update({'slot': 'offhand', 'z': 110, 'offhand': True, 'paths': {bt: f'char/weapon/{key}/' for bt in ['male', 'female', 'muscular']}})
        it.pop('attack', None)
        if it['files']: W['items'][key] = it; print(f"shield {key:16} {it['files']}")
    for slot, key, name, rel, colour, li in BODY:
        it = import_layer(slot, key, name, rel, colour, li)
        if it: W['items'][key] = it; print(f"{slot:9} {key:16} z{it['z']} {it['material'] or colour}")
        else: print('no art', slot, key)
    # the bow-shooting animation for every body and clothing layer we already have
    defs_all = {}
    for f in glob.glob(os.path.join(GEN, 'sheet_definitions', '**', '*.json'), recursive=True):
        defs_all[os.path.relpath(f, os.path.join(GEN, 'sheet_definitions'))] = json.load(open(f))
    wsrc = open(os.path.join(ROOT, 'tools', 'build_assets.py')).read()
    table = wsrc[wsrc.index('WARDROBE = ['):wsrc.index('\nBODY_TYPES')]
    env = {}
    exec(table, {}, env)  # our own table of (slot, key, name, definition)
    n = 0
    for slot, key, name, rel in env['WARDROBE']:
        d = defs_all.get(rel)
        if not d:
            continue
        for bt in ['male', 'female', 'muscular']:
            p = d['layer_1'].get(bt)
            if not p:
                continue
            s = os.path.join(SS, p, 'shoot.png')
            dd = os.path.join(OUT, slot, key, bt)
            if os.path.exists(s) and os.path.isdir(dd):
                Image.open(s).convert('RGBA').save(os.path.join(dd, 'shoot.png')); used.append(os.path.join(p, 'shoot.png')); n += 1
    s = os.path.join(SS, 'body/bodies/skeleton/shoot.png')
    if os.path.exists(s):
        Image.open(s).convert('RGBA').save(os.path.join(OUT, 'body', 'skeleton', 'shoot.png')); n += 1
    print('shoot sheets', n)
    open(WJS, 'w').write(head + 'export default ' + json.dumps(W, separators=(',', ':')) + ';\n')
    json.dump(sorted(set(used)), open(os.path.join(ROOT, 'tools', 'gear_sources.json'), 'w'), indent=0)


# (post-pass) LPC never drew some animations for some layers: the muscular body can't shoot, and the
# loose trousers only walk. Borrow the closest existing sheet so those layers don't vanish mid-swing.
def fill_missing_sheets(char_dir):
    import shutil
    for a in ['shoot']:
        dst = os.path.join(char_dir, 'body/body/muscular', f'{a}.png')
        if not os.path.exists(dst): shutil.copy(os.path.join(char_dir, 'body/body/male', f'{a}.png'), dst)
    for bt in ['male', 'female', 'muscular']:
        for a in ['slash', 'thrust', 'shoot', 'walk', 'spellcast', 'hurt', 'idle']:
            dst = os.path.join(char_dir, 'legs/loose', bt, f'{a}.png')
            src = os.path.join(char_dir, 'legs/pants', bt, f'{a}.png')
            if not os.path.exists(src): src = os.path.join(char_dir, 'legs/pants/male', f'{a}.png')
            if not os.path.exists(dst) and os.path.exists(src): shutil.copy(src, dst)

if __name__ == '__main__':
    main()
    fill_missing_sheets(os.path.join(ROOT, 'public', 'assets', 'lpc', 'char'))
