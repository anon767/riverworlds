# Riverworlds

A cozy multiplayer world that everyone builds together, in the browser, drawn in the detailed 32 px style of the Liberated Pixel Cup (LPC).

### ▶ Play: **[riverworlds.thecout.com](https://riverworlds.thecout.com)**

No download. Play as a guest, or make an account to keep your name and claim land.

![Riverhub by day](docs/v-day.jpg)

| | |
|---|---|
| ![building](docs/n1-build.jpg) | ![night](docs/v-night.jpg) |

## Features

- **The story:** every new player wakes in the Dreaming Room above the river, where Moth, an enormous cat, tells them about Riverhub and Vael, the Undertide, Lord of Riverworlds, who sleeps beneath the water. Moth asks the origin questions (they set your starting stats), then the river sets you down at the feet of Vael's faceless statue on the plaza. Don't look under the hood.
- **Story everywhere:** the statue changes as your story advances (a hum in its hands, then light, then eyes); Moth sits beside it with a new cryptic line every visit; every first world-boss victory brings a dream fragment; the **Journal** (J, 📔) keeps the story so far, your dream fragments and the open mysteries. The big questions are left open on purpose.
- **Intelligence & mana:** five attributes (Strength, Agility, Vitality, Luck, Intelligence). Every skill and rune costs mana, which flows back over time (three times as fast in town); mana potions (Q) restore half. Knight and Ranger skills and their weapon runes scale with Strength, Mage skills and elemental runes with Intelligence. Staffs and wands are for mages (and apprentices without a class); mages can't use shields.
- **Standard attack:** the slot left of the hotbar is what a click, a tap on an enemy or F does: a weapon swing by default, or any learned skill (falls back to a swing on cooldown or without mana).
- **Skill tree cards:** tapping a skill shows what it does (damage at your stats, cooldown, mana, scaling, effects, rank bonuses, requirements); learning takes a button press.
- **Looks:** a character keeps the look it was created with; Liora the Stylist on the main street changes it for coins. Runed weapons glow in their element's colour.
- **Healing:** health comes back slowly on its own; potions, the heal wells (Riverhub plaza and Lanternrest) and the Shrine of Waking are how you recover.
- **Lanternrest:** an outpost town far east (around tile 460, creatures ~level 11) at the end of the road from Riverhub's east gate, with a heal well, waystone, Bertram the Trader, Corvin the Runesmith and Pim the Barber. A safe haven like Riverhub.
- **Healers and buffers:** some packs bring support creatures that hang back: Goblin Menders, Bone Priests (night) and Cult Priests heal hurt allies (✚ on their plate); Orc War Drummers and Troll Witchdoctors buff the pack with War Cry (+40% damage), Frenzy (+60% speed) and Arcane Ward (half damage taken) (⇧ on their plate). Empowered creatures glow with rising chevrons. Kill the support first.
- **Falling:** you wake in the nearest town (the Shrine of Waking in Riverhub, or by Lanternrest's well) and drop a tenth of the coins you carry; arena fights cost nothing.
- **Waystones:** travel to any waystone you've visited; walk up to a new one to attune to it (Riverhub's and your own always work).
- **Arena leaderboard:** every arena victory counts; each arena has a champions board by its south gate with its own top ten, and the ☠️ panel shows the overall ranking.
- **Trading:** stand next to another player and trade items and coins (👥 → Trade, or `/trade name`). Changing an offer clears both accepts and locks accepting for a moment; the server re-checks everything and swaps in one go.
- **One shared, persistent world**, generated from a seed and extending up to ±2048 tiles in each direction: a winding river with sandbanks, lakes, oak and pine forests, flower meadows, dark earth. Player edits are saved on top.
- **Building with multi-tile objects.**
  - **The palette:** 10 ground types with hand-drawn LPC transitions, plus full trees, cottages, a gate, rocks, crops, barrels, chests, torches, campfires and auto-connecting fences.
  - **Collision:** an object blocks movement only on its footprint, such as a tree's trunk or a house's walls. You walk *behind* canopies and roofs.
  - **Removing:** clicking any part of an object removes the whole thing.
- **Layered characters.**
  - **Creator:** pick body type, skin tone, hairstyle and colour, top, bottoms and shoes with colours, and a weapon.
  - **Animations:** full 4-direction walk, idle and hurt animations, and a sword swing (`F`) that everyone nearby sees.
- **Accounts and guests.**
  - **Guests:** explore, chat and build in the wilderness.
  - **Accounts:** keep their name, can claim up to 4 plots (16×16 tiles) that only they can edit, and can place named **waystones** for fast travel.
  - **Upgrading:** guests can turn into an account in-game and keep everything.
- **Combat & progression:** levels to 40, combos, daily bounties, login streaks, attributes (+1 point per level), and a Mount & Blade-style origin questionnaire.
- **Monsters:** slimes, bees, bats, snakes, ghosts, worms, eyeballs and man-eater flowers, plus humanoid monsters built from LPC layers: goblin packs and fire-throwing shamans, zombies, lizardfolk, charging boarmen and minotaurs, wolfman packs, orcs, blood-draining vampires and regenerating trolls. They get tougher the further you go. Non-humanoid creatures from OpenGameArt fill the mid and late game: giant rats, shroomlings, fire/poison/ice/armored beetles, giant, blood and venom spiders (webs hold you), grizzly and polar bears, lions, stone and ice golems, and Arachne, a spider queen who calls her brood. Packs grow and champions get more common deeper in.
- **Monster magic (Diablo-style):** 27 monster spells across fire, frost, lightning, poison, shadow, blood, holy and arcane: firebolts, fireballs, meteors, burning ground, rain of fire, frost novas, ice-spike lines, blizzards, chain lightning, lightning strikes, plague pools, life drain, blood novas, raise dead, healing, frenzy, arcane wards, blinking and self-destructing slimes. Every cast shows a rune circle, spells light up the night, and attacks are telegraphed so you can dodge them.
- **Casters and spawners:** Necromancers, Frost Witches, Orc Warlocks, Storm Wisps, Fire Eyes, Brood Mothers (spawn slimes and split when they die) and Demon Portals that pour out waves of monsters, some of them casters, until you close them.
- **Elements:** 🔥 Fire melts ❄️ Frost, ❄️ Frost grounds ⚡ Lightning, ⚡ Lightning purifies ☠️ Poison, ☠️ Poison smothers 🔥 Fire, and 🌑 Shadow and ✨ Holy counter each other. Hitting the element you counter does ×1.5 (WEAK!), and hitting the same element does ×0.5 (RESIST). Every monster, champion and boss has an element shown on its nameplate, weapons can roll an element, and gear can roll elemental resistances.
- **Status effects** on monsters and players: burning, chilled, frozen, shocked (takes more damage), poisoned (stacks), cursed (deals less damage), held (can't move), muted (can't cast), feared (runs away) and blinded (misses).
- **Skill tree (`T`):** 1 point per level. Tabs for your class and every element; each element is a real tree: a root skill splits into two paths (e.g. 🔥 Embers and Wildfire) that meet again at a capstone. The six elements mix 20 rune skills (single target, piercing, chain, nova, line, orb, area over time, strikes, drain, detonate, smite, % health) with ranked passives (masteries, longer burns, extra lightning jumps, more poison stacks, Shatter, Pyroclasm, Soul Harvest, Divine Shield and more). A class column ranks up your class skills. You can reset the tree from the tree itself (for coins); Tomes of Insight from champions and bosses give extra points.
- **Class mastery:** everyone can learn the first two tiers of every element; after choosing a class you can master its elements (Knight: holy, fire, lightning; Ranger: poison, frost, shadow; Mage: fire, frost, lightning, poison, shadow). Each class column has signature skills (Knight: Flaming Sword, Holy Bulwark; Ranger: Venom Blades, Shadow Step; Mage: Arcane Missiles, Frost Armor), class passives and two auras (Devotion, Holy Fire, Venom Mist, Shadow Veil, Static, Frost).
- **Weapons with trade-offs:** swords (balanced), maces (slow, heavy, chance to stun), war axes (big crits), spears (two-handed, long reach), staffs (two-handed, weak swings, big skill damage), wands (fast, light, some skill damage) and shields in the off-hand (lots of defence, but slower swings and less damage). Spears and staffs attack with a thrust, the others swing; all are drawn on your character.
- **Helmets for everyone:** mail coif, kettle hat, nasal and Norman helms, horned and Viking helms, and silver and golden armets (levels 3–36). Class headgear stays stronger at the same level.
- **Rune forge:** super-rare elemental runes (fire, frost, lightning, poison, shadow, holy) drop mostly from world bosses and golden champions, taking after the creature's element. Ysolde the Runesmith in Riverhub inscribes one into a weapon for coins: the weapon gains that element, +10% damage and a much higher chance to inflict its status.
- **Hotbar:** 8 slots on keys `1`–`8`. Drag skills from the tree, move them between slots, right-click to clear.
- **Champion packs:** golden champions roll one of 12 affixes (Fire Enchanted, Frozen, Lightning Enchanted, Venomous, Summoner, Teleporting, Blessed, Vampiric, Explosive, Armored, Brutal, Swift). They glow with an elemental aura, cast that element's spells and bring minions that can cast too. Rare loot drops with a light beam.
- **World bosses:** nine bosses in their own lairs, from Gloop the Slime King (level 6) to Umbra, the Night Eternal (level 40). They fight in phases with telegraphed ground attacks, bullet storms, charges, leaps and summoned minions. Everyone who fights shares the loot; the first victory gives a unique legendary and a title. `K` lists them and tracks one on the map.
- **Regions:** 32 named regions with entry banners.
- **Loot & money:** coins, a 30-slot bag, gear with rarities and affixes (weapons, tops, bottoms, shoes, hats, charms, rings, amulets) that changes how you look, Marta's rotating shop and a wandering merchant.
- **Story & quests:** *The Drowned Bell*, an eleven-chapter main story from level 1 to 40 told by six quest givers, with boss fights along the way, with side quests, quest items, map markers and a quest tracker. NPCs babble in their own voices.
- **Tutorial:** building unlocks at level 3. At level 3 your XP is stored until Elder Rowan's quest is done: claim a plot and build something on it.
- **Classes at level 10:** Knight, Ranger or Mage, chosen at their trainer. Each has a passive, four skills (keys `1`–`4`, aimed at the cursor; the last is an ultimate at level 30) with their own effects, class quests and class-only gear.
- **Parties (`P` / 👥):** the party panel shows your personal invite link: send it to a friend and when they open it they join your party (as a guest or with an account) and appear next to you. You can also invite players who are online. The leader sets the rules: XP (bonus share or equal split), item drops (round robin, random, or whoever lands the kill) and coins (split or keep). Party members can't hurt each other.
- **Arenas (PvP):** six old arenas stand in the wild (The Red Sands, The Ashen Ring, Thornpit, The Moonlit Pit, The Iron Circle, Frostcircle): square stone rings with sand floors, four gates, torches and banners in each arena's colour, outlined on the minimap and listed in the ☠️ panel. Inside them, players level 5+ outside your party can hit you with swords, class skills, runes and auras (40% damage, shorter crowd control); everywhere else is player-safe. No creatures spawn inside and nobody can build or claim there. Defeating another player gives XP, shared with your party.
- **Mobile:** a floating joystick on the left; tap an enemy to walk up and fight it, tap the ground to walk, double-tap to swing, hold to keep swinging; a big Talk/Use button appears next to NPCs; skills aim at the nearest enemy; tap a learned skill, then a hotbar slot, to bind it.
- **Social:** chat appears as speech bubbles above heads, plus emotes (keys `5`–`8`, or `1`–`8` before you pick a class), a player list and a minimap.
- **Riverhub:** a walled town with cobblestone streets, a ring road with lanterns and trees, rows of houses with chimney smoke and lit doors at night, a market, vegetable gardens, a lily pond, a flower park and a shrine with a torii gate.
- **Dreamy look:** a warm colour grade and soft vignette, drifting cloud shadows, slanted sunbeams, dandelion seeds, light motes, falling leaves and petals, birdsong by day and crickets at night.
- **Atmosphere:**
  - **Day and night:** a 24-minute day/night cycle with torch and campfire light, lit windows and fireflies.
  - **Weather:** rain showers in the afternoon and before dawn, the same for everyone.
  - **Water:** animated LPC water.
  - **Sound:** procedural ambience.
  - **Lo-fi music:** generated live in the browser, so there are no audio files and no licence issues.

### Controls
| | |
|---|---|
| `WASD` / arrows | walk (`Shift` to run) |
| `F` / click | swing your sword |
| `1`–`8` | hotbar (drag skills onto it from the skill tree; `Alt`+number for emotes) |
| `T` | skill tree |
| `P` | party & invites |
| `K` | world bosses |
| `C` / `I` | character sheet & bag |
| `R` | drink a potion |
| `B` | build mode: click/drag to place, right-click to remove, `Q`/Alt-click to pick, `[` `]` brush, `Ctrl+Z` undo |
| `E` | talk to NPCs, trade, use a waystone |
| `Enter` | chat (`/help` for commands) |
| wheel / `+` `-` | zoom |
| `M` | music on/off |
| `Esc` | menu: change your look, volume, account |

Chat commands: `/claim`, `/unclaim`, `/claims`, `/who`, `/spawn`, `/me`. Admins also get `/tp <name>`, `/rollback <name> <minutes>`, and for testing `/setlevel <n>`, `/goto <npc|boss|x y>`, `/give <item> [rarity]`, `/summon <creature> [elite]`, `/god`, `/bring <name>`, `/giverune <element>`.

## Run it
```sh
npm install
npm start          # http://localhost:8080   (Node ≥ 22.5; uses built-in node:sqlite)
npm test
```
| env | default | |
|---|---|---|
| `PORT` | 8080 | HTTP + WebSocket (`/ws`) |
| `DB` | `data/world.db` | SQLite file |
| `ADMINS` | | comma-separated account names with admin rights (never applies to guests) |
| `SEED` | 1337 | world-generation seed |
| `CLASSIC_AVATARS` | off | `1` adds the 2016 RPG Maker characters as extra looks (see below) |

## How it works
```
shared/catalog.js     terrain, objects, wardrobe, palettes, creeps: the data everything else reads
shared/stamps.js      footprint/cover masks for multi-tile objects (server + client)
shared/sim.js         deterministic movement + collision, run by server and client
shared/*.gen.js       generated by tools/build_assets.py from the LPC sources
server/worldgen.js    seeded terrain + objects (conflict-free across chunk borders) + Riverhub
server/world.js       chunks, edit validation, permissions, claims, signs, waystones, rollback
server/game.js        sessions, 30 Hz simulation, snapshots, chunk streaming, chat, actions
server/creeps.js      creature spawning + behaviours
public/js/            client: prediction, interpolation, autotiler, renderer, character compositor, UI, audio, music
tools/                fetch_sources.sh + build_assets.py (LPC → packed game assets)
```
- **Netcode.** The server is authoritative, and clients send only button presses. Your own movement is predicted with the same `shared/sim.js` and the same multi-tile collision masks the server uses. With 60 ms of latency each way, the test suite measures **0.000 px** of correction.
- **Terrain.** Quarter-tile autotiling on the LPC 3×6 terrain blocks. Sand, grass, dirt and dark earth are drawn in layers over animated water, with deep water darkened underneath. Each 16×16-tile chunk is drawn once into a 512×512 canvas.
- **Objects** are stored only at their anchor tile and drawn as stamps growing up and right. Generation picks between overlapping candidates by a deterministic priority, so chunks generated separately always agree at their borders.
- **Characters** are composed in the browser from LPC layers and recoloured through palette maps, then cached per look. Wardrobe items can carry a `requires: { class, level }` field, which is the hook for class-locked gear.
- **Safety.**
  - Passwords are hashed with scrypt; session tokens are stored hashed.
  - Auth endpoints are rate-limited per IP.
  - Socket messages are size-limited and rate-limited, and every edit is validated on the server.
  - Text is stripped of control and bidi characters and rendered as text, never HTML.
  - Every edit is logged, so admins can roll back griefing.
  - Riverhub is protected.

## Art & licences
- **All world and character art is from the Liberated Pixel Cup family**, licensed CC-BY-SA 3.0 / GPL 3.0 / OGA-BY 3.0. Sources:
  - LPC Base Assets
  - LPC Tile Atlas 1 and 2
  - the Universal LPC Spritesheet Character Generator

  The full list of artists is in **[CREDITS.md](CREDITS.md)**. Rebuild the assets with `tools/fetch_sources.sh && python3 tools/build_assets.py <dir>`.
- **Fonts:** Pixelify Sans and Nunito (SIL OFL).
- **⚠️ `legacy-rpgmaker/`: RPG Maker assets from the 2016 version.** These character sheets and the tileset are **RPG Maker resources and are not covered by this project's licences**. They're kept for history. With `CLASSIC_AVATARS=1` they become extra looks with their original walk cycles. They're **off on the public server**, because RPG Maker's licence generally limits these resources to games made with RPG Maker.

## History
Started in 2016 as a PHP + MySQL MMORPG skeleton with an in-game map editor ([old GIFs](docs/legacy/)). It was rebuilt in 2026 around that editor idea, as a shared world anyone can build.
