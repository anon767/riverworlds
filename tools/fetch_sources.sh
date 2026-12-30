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
echo "sources ready in $D — now: python3 tools/build_assets.py $D"
