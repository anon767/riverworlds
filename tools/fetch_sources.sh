#!/bin/sh
# Download the LPC source art used by tools/build_assets.py into $1 (default /tmp/lpc).
set -e
D=${1:-/tmp/lpc}
mkdir -p "$D/atlas" && cd "$D"
curl -sL -o base.zip https://opengameart.org/sites/default/files/lpc_base_assets.zip && unzip -oq base.zip -d base
curl -sL -o atlas/Atlas_0.zip https://opengameart.org/sites/default/files/Atlas_0.zip && unzip -oq atlas/Atlas_0.zip -d atlas/a1
curl -sL -o atlas/Atlas2.zip https://opengameart.org/sites/default/files/Atlas2.zip && unzip -oq atlas/Atlas2.zip -d atlas/a2
git clone -q --depth 1 --filter=blob:none --sparse https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator gen
cd gen && git sparse-checkout set --no-cone '/sheet_definitions/' '/palette_definitions/' '/CREDITS.csv' \
  '/spritesheets/body/bodies/' '/spritesheets/head/heads/human/male/' '/spritesheets/head/heads/human/female/' \
  '/spritesheets/hair/' '/spritesheets/torso/clothes/' '/spritesheets/torso/armour/' '/spritesheets/legs/' '/spritesheets/feet/' \
  '/spritesheets/weapon/sword/arming/' '/spritesheets/hat/magic/wizard/base/adult/' '/spritesheets/hat/cloth/hood/adult/' '/spritesheets/hat/helmet/barbuta/' '/spritesheets/head/heads/goblin/' '/spritesheets/head/heads/orc/male/' '/spritesheets/head/heads/wolf/male/' '/spritesheets/head/heads/minotaur/male/' '/spritesheets/head/heads/lizard/male/' '/spritesheets/head/heads/troll/' '/spritesheets/head/heads/zombie/' '/spritesheets/head/heads/vampire/' '/spritesheets/head/heads/boarman/' '/spritesheets/head/heads/skeleton/' '/spritesheets/weapon/blunt/mace/' '/spritesheets/weapon/blunt/waraxe/' '/spritesheets/weapon/magic/simple/' '/spritesheets/weapon/magic/wand/' '/spritesheets/weapon/polearm/spear/' '/spritesheets/shield/round/' '/spritesheets/shield/kite/' '/spritesheets/hat/helmet/mail/' '/spritesheets/hat/helmet/kettle/' '/spritesheets/hat/helmet/nasal/' '/spritesheets/hat/helmet/norman/' '/spritesheets/hat/helmet/horned/' '/spritesheets/hat/helmet/armet/' '/spritesheets/hat/helmet/barbarian_viking/'
# extra creatures (OpenGameArt: LPC Spiders & Golem by Redshrike/William.ThompsonJ, LPC Beetle by Redshrike,
# LPC animals 2022 by tapatilorenzo & Sevarihk, Arachne by AntumDeluge et al.)
cd "$D" && mkdir -p extra dl && cd dl
curl -sL -o ../extra/cat.png https://opengameart.org/sites/default/files/cat_0.png
for u in LPC_Spiders.zip golem-walk.png beetle_black.png beetle_fire.png beetle_ice.png beetle_poison.png lpc_animals_2022_v1.1.zip arachne-1.2.zip; do curl -sL -o "$u" "https://opengameart.org/sites/default/files/$u"; done
unzip -oq LPC_Spiders.zip -d sp && unzip -oq lpc_animals_2022_v1.1.zip -d an && unzip -oq arachne-1.2.zip -d ar
A="an/lpc animals 2022 v1.1/individual creature spritesheets"
cp sp/LPC_Spiders/spider01.png ../extra/spider_dark.png; cp sp/LPC_Spiders/spider04.png ../extra/spider_blood.png; cp sp/LPC_Spiders/spider09.png ../extra/spider_venom.png
cp golem-walk.png ../extra/golem.png; for b in fire ice poison black; do cp beetle_$b.png ../extra/beetle_$b.png; done
cp "$A/bear, grizzly.png" ../extra/bear_grizzly.png; cp "$A/bear, polar.png" ../extra/bear_polar.png; cp "$A/lion.png" ../extra/lion.png
cp "$A/giant rat (Sevarihk).png" ../extra/giant_rat.png; cp "$A/mushroom walker (Sevarihk).png" ../extra/shroom.png; cp ar/PNG/48x64/arachne-NESW.png ../extra/arachne.png
echo "sources ready in $D — now: python3 tools/build_assets.py $D"

# night monsters + creature voices (tools/build_monsters.py): Grue, LPC Imp 2, LPC Centipede, Chest and Mimic,
# Werewolf (LPC), Lich/Death knight/Fallen warrior, Red Dragon; "80 CC0 creature SFX" 1 + 2 by rubberduck
cd "$D" && mkdir -p monsters creature_sfx && cd monsters
O=https://opengameart.org/sites/default/files
curl -sL -o "LPC Imp 2_0.zip" "$O/LPC%20Imp%202_0.zip"
for u in Grue_1.zip lpc_centipede.zip chest_mimic.png werewolf-NESW_1.png undead1.zip reddragonfly.png reddragonfly2.png reddragonfly3.png reddragonfly4.png; do curl -sL -o "$u" "$O/$u"; done
unzip -ojq Grue_1.zip Grue.png; unzip -oq "LPC Imp 2_0.zip" -d imp2; unzip -oq lpc_centipede.zip -d centi; unzip -ojq undead1.zip 'undead1/*.png' -d .
cp "imp2/LPC Imp 2/red/walk - pitchfork.png" "LPC Imp 2__red__walk - pitchfork.png"; cp "imp2/LPC Imp 2/blue/walk - sword shield.png" "LPC Imp 2__blue__walk - sword shield.png"
cp centi/*/png/lpc_centipede.png "[LPC] Centipede__png__lpc_centipede.png"; for k in dead_lich death_knight fallen_warrior; do cp "$k.png" "undead1__$k.png"; done
cd ../creature_sfx && curl -sL -o c1.zip "$O/80-CC0-creature-SFX_0.zip" && curl -sL -o c2.zip "$O/80-CC0-creature-sfx-2.zip" && unzip -ojq c1.zip '*.ogg' && unzip -ojq c2.zip '*.ogg'
echo "monsters ready — now: python3 tools/build_monsters.py $D/monsters $D/creature_sfx"
