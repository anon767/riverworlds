# Riverworlds

A cozy multiplayer world that everyone builds together, in the browser.

### ▶ Play: **[riverworlds.thecout.com](https://riverworlds.thecout.com)**

No download. Play as a guest, or make an account to keep your name and claim land.

![building at dusk](docs/dusk.jpg)

You wander a pixel-art river valley and build it with everyone else who's online. Plant forests, dig ponds, lay cobblestone roads, raise cottages and castles, bridge the river, and leave signs for whoever passes by next. Everything you build stays in the shared world.

| | |
|---|---|
| ![building](docs/building.jpg) | ![rain](docs/rain.jpg) |

## Features
- **One shared, persistent world.** It's infinite in every direction up to ±2048 tiles. Land nobody has touched is generated from a seed: a winding river with sandbanks, lakes, green and autumn forests, meadows. Player edits are saved on top.
- **Building.** 9 ground types and ~90 objects (trees, houses, fences that connect themselves, castle walls, furniture, lanterns, campfires, crystals). Terrain uses 1/3/5 brushes. There's eyedropper picking (Q or Alt-click), erase (X or right-click) and undo (Ctrl+Z).
- **Riverhub.** A hand-built starting village with a bridge, houses, a waystone and tutorial signs. It's protected so it can't be griefed.
- **Accounts & guests.** Guests can explore, chat and build in the wilderness. Accounts keep their name, can **claim up to 4 plots** (16×16 tiles) that only they can edit, and can place **waystones**: named fast-travel points anyone can use. A guest can upgrade to an account in-game and keeps everything they built.
- **Social.** Chat appears as speech bubbles above heads, plus a chat log. There are emotes (keys 1–8), a player list and a minimap.
- **Atmosphere.** A 24-minute day/night cycle with glowing lanterns, lit windows and fireflies. Rain showers in the afternoon and before dawn, the same for everyone. Animated water and swaying trees. Procedural audio: river ambience that depends on how close you are to water, birds by day, crickets at night, footsteps that sound different on each surface.
- **Lo-fi music.** Generated live by a small Web Audio synth: jazzy electric-piano chords, a swung boom-bap beat, bass, melody, vinyl crackle and rain. It never loops the same way twice and needs no audio files. Press `M` to toggle it; volume is in the menu.

### Controls
| | |
|---|---|
| `WASD` / arrows | walk (hold `Shift` to run) |
| `B` | build mode (palette at the bottom) |
| click / drag | place · right-click to erase |
| `Q` / Alt-click | pick a tile · `X` eraser · `[` `]` brush size · `Ctrl+Z` undo |
| `E` | use a waystone (signs open when you stand next to them) |
| `Enter` | chat · `/help` for commands |
| `1`–`8` | emotes |
| mouse wheel / `+` `-` | zoom |
| `M` | music on/off |
| `Esc` | menu: avatar, sound and music volume, account, log out |

Chat commands: `/claim`, `/unclaim`, `/claims`, `/who`, `/spawn`, `/me <action>`. Admins also get `/tp <name>` and `/rollback <name> <minutes>`, which reverts everything a griefer changed.

## Run it

```sh
npm install
npm start                 # http://localhost:8080
npm test
```

Requires Node ≥ 22.5. It uses the built-in `node:sqlite`, so there's no database server to set up.

| env | default | |
|---|---|---|
| `PORT` | 8080 | HTTP + WebSocket (`/ws`) |
| `DB` | `data/world.db` | SQLite file (accounts, edits, claims, signs, waystones) |
| `ADMINS` | | comma-separated account names that get admin rights (never applies to guests) |
| `SEED` | 1337 | world-generation seed |
| `CLASSIC_AVATARS` | off | `1` enables the original 2016 RPG Maker characters (see below) |

```sh
docker build -t riverworlds . && docker run -p 8080:8080 -v riverworlds-data:/data riverworlds
```

## How it works
```
shared/catalog.js   every terrain/object, avatars (used for validation, collision and rendering)
shared/sim.js       deterministic movement + tile collision, run by server and client
server/worldgen.js  seeded terrain/objects + the Riverhub village
server/world.js     chunk cache, edit validation, permissions, claims, signs, waystones, rollback
server/game.js      sessions, 30 Hz simulation, area-of-interest snapshots, chunk streaming, chat
server/auth.js      scrypt passwords, hashed session tokens, guests, guest→account upgrade
public/js/          client: prediction, interpolation, terrain rasteriser, renderer, UI, audio, music
```

- **Authoritative server.** Clients send only button presses. The server runs movement at 30 Hz, and the client predicts its own movement using the same `shared/sim.js`. If an input arrives late, the server pauses that player instead of guessing, so the replay matches the client exactly. The netcode test runs at 60 ms latency each way and measures **0.000 px** of correction. Other players are interpolated a little in the past.
- **World streaming.** The world is split into 16×16-tile chunks. Each player is subscribed to the 5×5 chunks around them, and edits go out only to players subscribed to that chunk. In the browser, each chunk is drawn into a 256×256 pixel image with soft, rounded borders between soft terrains (water, sand, dirt, grass). It adds wet earth banks on south-facing shores and foam where water meets land. The animated water layer sits underneath and shows through.
- **Building feels instant.** Your edits appear locally right away. If the server refuses one (claimed land, out of range, rate limit), it sends the real tile back.
- **Safety.**
  - Passwords are hashed with scrypt; session tokens are stored as SHA-256 hashes.
  - Auth endpoints are rate-limited per IP (the real client IP comes through the Cloudflare tunnel).
  - WebSocket messages are size-limited, type-checked and rate-limited. Edits are rate-limited too, and you can only build within 12 tiles of yourself.
  - Sign text, chat and names are stripped of control and bidi characters and always rendered as text, never as HTML.
  - Every edit is logged so admins can roll back griefing.
  - Riverhub is protected.

## Assets & licences
- **World tiles and characters:** [Kenney](https://kenney.nl) *Tiny Town* and *Tiny Dungeon*, **CC0** (`public/assets/KENNEY-LICENSE.txt`).
- **Fonts:** Pixelify Sans and Nunito, SIL Open Font License.
- **Music and sound:** generated in the browser; there are no audio files.
- **⚠️ `legacy-rpgmaker/`: RPG Maker assets from the 2016 version.** The character sheets (`mage`, `knight`, `paladin`, `default`) and the old tileset are **RPG Maker resources and are not covered by this project's licence**. They're kept for history and can be enabled for local or private play with `CLASSIC_AVATARS=1`. When enabled they're used as extra avatars with their original 4-direction walk cycles. They're **off on the public server**, because RPG Maker's licence generally limits these resources to games made with RPG Maker.

## History
Started in 2016 as a PHP + MySQL MMORPG skeleton with an in-game map editor ([old GIFs](docs/legacy/)). It was rebuilt in 2026 around that editor idea, as a shared world anyone can build. The original PHP code is in git history.
