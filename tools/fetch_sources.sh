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
