# The Adventures of Dumb Bunny

An open-world 3D browser game starring **Dumb Bunny**, the restored vintage rubber-face plush rabbit from
[bsommers.github.io/dumb-bunny](https://bsommers.github.io/dumb-bunny/). Cartoon shapes, photoreal rendering: PBR fur sheen, soft
shadows, image-based lighting, ACES tone mapping, bloom on everything radioactive.

![Dumb Bunny in Bramblewood Forest](docs/images/forest.png)

## Story
Dumb Bunny just wants breakfast. He wakes in his burrow in the **Mowed Meadow**, ringed by **Bramblewood Forest**, and the carrots have gone
strange: some are good, some are **radioactive** and glow green. Eat the good ones, dodge the glowing ones, and watch out for:

- **Parring**, a fencing ferret who lunges from the bushes and parries your thump if you hit him from the front;
- **Parkway Pete**, a raccoon in a hi-vis vest who patrols the Parkway and throws traffic cones (hop over them);
- **The Fox**, who hunts you across the whole map by sight and smell. Hide in bushes or dive into a burrow to lose him.

Five chapters across five zones (Mowed Meadow, Bramblewood Forest, The Parkway, Glowbog Marsh, Fox Den Hill) end with stealing the
**Golden Carrot** from the Fox Den and running it home.

## Controls
| Action | Keyboard | Touch |
|---|---|---|
| Move (camera-relative) | WASD / arrows | left stick |
| Look / zoom | mouse drag / wheel | drag right half |
| Sprint | Shift | RUN |
| Hop | Space | HOP |
| Thump (stun nearby enemies) | E or F | THUMP |
| Pause / mute | P or Esc / M | |

Eating a radioactive carrot costs a heart, makes you glow (the Fox spots you from 3x farther) and wobbles your steering for a few seconds.

## Run
No install and no build: Node 18+ for the dev server and tools, any WebGL2 browser.
```sh
npm start                 # http://127.0.0.1:4781/
npm run lan               # game + swarm tracker on your LAN address (e.g. http://192.168.1.x:8091/ and :4790/); npm run lan:stop
npm test                  # 268 unit/system tests (sim, render math, HUD, botplay contract)
npm run verify            # import lint + tests + bot plays every chapter (must clear >= 80% of seeds)
```
URL options: `?autostart=1&seed=N` skips the title, `&bot=1` lets the autopilot play, `&q=low|med|high` forces graphics quality
(otherwise it adapts to frame rate).

## How it is built
Built with [game-factory](https://github.com/bsommers/game-factory) (`factory new --web`) by an orchestrator plus a 4-agent Sonnet swarm
(sim, world renderer, characters, UI/audio) tracked on the live swarm dashboard. The binding contract is [ARCHITECTURE.md](ARCHITECTURE.md);
agent reports are in [docs/swarm/reports/](docs/swarm/reports/).

```
src/core/      defs (TUNING, ZONES, CHAPTERS), event bus, settings
src/sim/       pure deterministic sim: terrain, world layout, player, enemies (Parring, Pete, Fox AI), carrots, chapters, autopilot bot
src/render/    three.js: scene (sky, IBL, shadows, bloom), world (terrain, instanced forest, wind grass, road, marsh), camera rig,
               camera occlusion, characters (GLB bunny rigged by part pivots; procedural Fox/Pete/Parring), fx
src/ui/        HUD, minimap, touch controls, title/pause/end screens        src/audio/  WebAudio-synthesised music + sfx
vendor/three/  three.js r187 (MIT)       assets/  Dumb Bunny GLB + reference renders
```

![Characters](docs/images/characters.png)

## Tools made for this game (reusable; also contributed back to game-factory)
| Tool | What |
|---|---|
| `tools/3d/glb-inspect.mjs` | GLB parts, bbox, materials, skins/animations: can it be animated by part pivots? |
| `tools/3d/three-node-loader.mjs` | `node --import` hook that resolves `three` / `three/addons/` like the browser import map |
| `tools/3d/group-to-glb.mjs` | three.js Group -> GLB in Node (baked transforms, indices, PBR, sheen, emissive strength) |
| `tools/3d/glb-roundtrip-check.mjs` | parses GLBs with three's GLTFLoader in Node |
| `tools/3d/glb-preview.mjs` + `.html` | headless-Chrome preview PNGs of GLB files |
| `tools/export-creatures.mjs` | exports Fox, Pete, Parring, carrots and cone as GLB (`npm run export:creatures`) |
| `tools/library-attach-previews.mjs` | attaches preview PNGs to models in a game-factory asset library |
| `scripts/lan.sh` | serves game + tracker on the LAN address |

The characters are published as a game-factory asset library in `../dumb-bunny-assets` (GLB + preview per asset).

## Credits and license
Code: MIT. Dumb Bunny model and renders: from [bsommers/dumb-bunny](https://github.com/bsommers/dumb-bunny). three.js: MIT
(`vendor/three/LICENSE`). Everything else (Fox, Parkway Pete, Parring, world, audio) is procedural and original to this game.
