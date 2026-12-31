"""Night monsters from OpenGameArt -> game creep sheets (public/assets/lpc/creeps/*.png).

Every output sheet has 4 rows in LPC order (up, left, down, right) and N equal frames per row.
Sources (see CREDITS.md and tools/fetch_sources.sh): Grue, LPC Imp 2, LPC Centipede, Chest and Mimic,
Werewolf (LPC), Lich/Death knight/Fallen warrior, Red Dragon.

usage: python3 tools/build_monsters.py <dir with the downloaded files>
"""
import os, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/lpc/monsters'
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'lpc', 'creeps')


def src(*p):
    return Image.open(os.path.join(SRC, *p)).convert('RGBA')


def sheet(fw, fh, rows):
    """rows: 4 lists (up, left, down, right) of frame images, all fw x fh"""
    n = max(len(r) for r in rows)
    out = Image.new('RGBA', (fw * n, fh * 4))
    for y, frames in enumerate(rows):
        for x, f in enumerate(frames):
            out.paste(f, (x * fw, y * fh))
    return out


def save(img, name):
    path = os.path.join(OUT, name + '.png')
    img.save(path, optimize=True)
    print(name, img.size)


def cut(im, fw, fh, col, row):
    return im.crop((col * fw, row * fh, col * fw + fw, row * fh + fh))


# Grue: four still poses (2x2 of 56x71): front, back, front (arms out), front (lunge).
g = src('Grue.png')
front, back, front2, lunge = cut(g, 56, 71, 0, 0), cut(g, 56, 71, 1, 0), cut(g, 56, 71, 0, 1), cut(g, 56, 71, 1, 1)
save(sheet(56, 71, [[back, back], [front, front2], [front, front2], [lunge, front2]]), 'grue')

# Imps (LPC Imp 2): walk sheets are 4x4 of 64x64, already LPC order.
for colour, kit in (('red', 'pitchfork'), ('blue', 'sword shield')):
    save(src(f'LPC Imp 2__{colour}__walk - {kit}.png'), f'imp_{colour}')

# Centipede: one 24-frame strip in a 5-wide grid of 128x128 cells: down x6, up x6, left x6, right x6.
c = src('[LPC] Centipede__png__lpc_centipede.png')
strip = [cut(c, 128, 128, i % 5, i // 5) for i in range(24)]
down, up, left, right = strip[0:6], strip[6:12], strip[12:18], strip[18:24]
save(sheet(128, 128, [up, left, down, right]), 'centipede')

# Mimic: 5x4 of 16x24; rows front, back, left, right; columns closed, squashed, opening, open, biting.
m = src('chest_mimic.png')
rows = {'down': 0, 'up': 1, 'left': 2, 'right': 3}
save(sheet(16, 24, [[cut(m, 16, 24, x, rows[d]) for x in range(5)] for d in ('up', 'left', 'down', 'right')]), 'mimic')

# Werewolf / lich / death knight / fallen warrior: 3x4 of 48x64 with rows N, E, S, W.
def nesw(im):
    r = lambda y: [cut(im, 48, 64, x, y) for x in range(3)]
    return sheet(48, 64, [r(0), r(3), r(2), r(1)])

save(nesw(src('werewolf-NESW_1.png')), 'werewolf')
save(nesw(src('undead1__dead_lich.png')), 'lich')
save(nesw(src('undead1__death_knight.png')), 'deathknight')
save(nesw(src('undead1__fallen_warrior.png')), 'fallenwarrior')

# Red dragon: one 4x4 sheet of 205x161 per direction (right, down, left, up); row 0 is the flight loop.
# Halved to keep the file small; the game draws it at scale.
D = {'right': 'reddragonfly.png', 'down': 'reddragonfly2.png', 'left': 'reddragonfly3.png', 'up': 'reddragonfly4.png'}
fly = {d: [cut(src(f), 205, 161, x, 0).resize((103, 81), Image.LANCZOS) for x in range(4)] for d, f in D.items()}
save(sheet(103, 81, [fly['up'], fly['left'], fly['down'], fly['right']]), 'dragon')


# ---- creature voices (CC0: "80 CC0 creature SFX" 1 and 2 by rubberduck) -------------------
# usage: python3 tools/build_monsters.py <sprite dir> <dir with both packs' .ogg files>
import json, subprocess
SND = sys.argv[2] if len(sys.argv) > 2 else None
VOICES = {
    'howl': ['howl', 'monster_03', 'monster_06'],              # werewolf
    'shriek': ['scream_01', 'scream_02', 'weird_05'],          # grue
    'chitter': ['bug_02', 'bug_04', 'bug_07', 'bug_10'],       # centipede
    'chomp': ['eat_01', 'eat_02', 'eat_04'],                   # mimic
    'cackle': ['alien_02', 'alien_04', 'alien_07'],            # imps
    'dragonroar': ['roar_04', 'roar_05', 'roar_06'],           # dragon
    'undead': ['breath_02', 'monster_14', 'monster_16'],       # lich, death knight, fallen warrior
    'gurgle': ['burble_01', 'burble_02', 'slime_02', 'slime_04'],  # the Drowned
    'beastdie': ['die_01', 'die_02', 'die_03', 'die_04'],      # big monsters dying
}
if SND:
    sfx = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'sfx')
    man_path = os.path.join(sfx, 'manifest.json')
    man = json.load(open(man_path))
    for bank, names in VOICES.items():
        files = []
        for i, n in enumerate(names):
            out = f'{bank}{i}.mp3'
            subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', os.path.join(SND, n + '.ogg'),
                            '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,alimiter=limit=0.8', '-ac', '1', '-ar', '22050', '-b:a', '56k',
                            os.path.join(sfx, out)], check=True)
            files.append(out)
        man[bank] = files
        print('voice', bank, files)
    json.dump(man, open(man_path, 'w'))
