# The Adventures of Dumb Bunny — Architecture (binding contract)

Open-world 3D browser game. Zero build step: ES modules + vendored three.js r187 (`vendor/three`, import map in `index.html`:
`"three"` -> `vendor/three/build/three.module.js`, `"three/addons/"` -> `vendor/three/examples/jsm/`). No npm dependencies.

Hero: **Dumb Bunny** (model `assets/models/dumb_bunny_repaired.glb`, from https://bsommers.github.io/dumb-bunny/). He starts in the
**Mowed Meadow** ringed by **Bramblewood Forest**. The big boss is **Perring Parkway Pete** (a feral, red-eyed road-rage rat in scrap
armour who rules Perring Parkway; rigged GLB `assets/models/perring_parkway_pete.glb` with clips `Walking`, `Running`,
`Boxing_Practice`, from the sibling repos' character library). His gang: **Fencing Ferrets** (kind `ferret`: lunge and parry) and
**Parkway Raccoons** (kind `raccoon`: hi-vis vests, patrol the Parkway, throw traffic cones). Plus **The Fox** (kind `fox`, hunts the
bunny across the whole map). Good carrots heal and score; **radioactive carrots** glow green and hurt. Art direction: *cartoon shapes,
photoreal rendering*: PBR materials (fur via `MeshPhysicalMaterial` sheen), soft shadows, ACES tone mapping, fog, bloom on glow.

## Layers

```
src/core/defs.js      constants, TUNING, ZONES, CHAPTERS (owner: orchestrator)     src/core/events.js  createBus()
src/sim/terrain.js    heightAt/zoneAt/roadX/isWater/... pure (owner: orchestrator)
src/sim/*.js          pure deterministic game sim (agent sim)          -> no DOM, no three.js, runs in Node
src/render/*.js       three.js scene, world, characters, fx (agents world, chars)
src/ui/*.js           DOM HUD, menus, minimap, touch controls (agent ui)
src/audio/*.js        WebAudio procedural music + sfx (agent ui)
src/main.js           glue: loop, input, camera-relative movement (orchestrator)
```
Coordinates: sim ground plane `(x east, y north)`, height `h`. **Renderer maps sim `(x, y, h)` -> three `(x, h, -y)`.** Metres.
Heading `0 = +x` (east), CCW positive in the sim plane. A model whose front faces three `+z` faces sim heading `a` when
`obj.rotation.y = a + Math.PI / 2` (check: a=0 -> faces three +x = east; a=PI/2 -> faces three -z = north). Use `headingToYaw(a)` from
`src/render/util.js` (owner: chars), which returns exactly that.

## Sim contract (`src/sim/game.js`, agent sim) — also the botplay contract (docs/BOTPLAY.md; keep `test/system/*` passing unmodified)

`createGame({ seed, level, bus }) -> game` with `game.update(dt, input)`, `game.snapshot()`, `game.clone()` (deep, events off),
`game.t`, `game.ticks`, `game.score`, `game.outcome` (`null | {win, reason}`), and **`game.world`** (static layout, see below; shared by
clones, never mutated). Pure and deterministic for a given seed+inputs.

`input = { dx, dy, jump?, sprint?, thump? }`: dx/dy in **world** space in [-1,1] (main converts camera-relative keys); jump/thump are
edge-triggered booleans (true for the tick the key went down), sprint is held.

Levels: `level = { id, title, world: 'open', chapters: ['ch1', ...], playerHp?, player?: {x,y} }` plays the open world with those
chapters in order (outcome `{win:true, reason:'chapters'}` after the last). The browser plays `CAMPAIGN` (exported from `src/sim/game.js`,
all 6 chapters). `src/levels/level01.json` = chapter 1 only (and must equal `DEFAULT_LEVEL`); `level02..06.json` = one chapter each.
**Generic arena levels** (no `world` key: `{width, height, player, goal, entities:[{x,y,speed,count,hp}], playerHp}`) must still work
for the template's botplay tests: flat ground, a `reach` objective at `goal`, entities become patrolling raccoons bouncing along
their column like the reference sim (no cones), and walk speed `TUNING.playerSpeed`. Bot must clear >=80% of level01 seeds in 60 s.

`snapshot()` (plain JSON, render/UI read it every frame; keep it cheap — fixed arrays, no per-frame allocation of world data):
```js
{ t, ticks, score, outcome, seed,
  goal: {x, y},                      // current objective target (nearest needed carrot / reach point / golden carrot / home)
  chapter: { index, id, title, hint, kind, progress, target, done }, // index into level chapters; done=true for 2 s after completion
  boss: null | { id, hp, maxHp, state, enraged },  // set while a boss chapter is active (HUD health bar)
  player: { x, y, h, vx, vy, vh, heading, hp, maxHp, stamina, glow, inv, hidden, airborne, carrying /*'golden'|null*/,
            state /*'idle'|'run'|'sprint'|'hop'|'thump'|'hurt'|'dead'|'eat'*/, stateT, zone, thumpCd },
  enemies: [{ id, kind /*'raccoon'|'ferret'|'fox'|'boss'*/, x, y, h, heading, speed, state, stateT, alert /*0..1*/, stunned, hp?, maxHp? }],
  //   raccoon states: patrol|chase|throw|stunned ; ferret: patrol|chase|lunge|parry|recover|stunned ; fox: roam|stalk|hunt|pounce|rest|stunned
  //   boss: taunt|stalk|windup|charge|winded|punch|hurt|block|defeated (hp/maxHp set for the boss)
  carrots: [{ id, kind /*'good'|'radioactive'|'golden'*/, x, y, h, taken }],  // taken ones stay in the array (taken:true) so ids are stable
  projectiles: [{ id, kind: 'cone', x, y, h, vx, vy, vh, alive }],
}
```
Bus events (payloads small plain objects): `hop`, `land`, `thump {x,y,hits}`, `parry {id}`, `eat {kind, id}` (good/golden),
`rad {id}` (radioactive eaten), `hurt {by, hp}`, `stun {id, kind}`, `cone {id}` (thrown), `alert {id, kind}` (enemy spotted you),
`fox-howl` (fox starts hunting), `boss-intro`, `boss-windup`, `boss-charge`, `boss-punch`, `boss-hit {hp}`, `boss-block`,
`boss-defeated`, `hide`/`unhide`, `chapter {index, id, title}` (started), `chapter-done {index}`, `win`, `lose`.

`game.world` (static): `{ seed, half, trees:[{x,y,h,s,kind:'oak'|'pine'|'birch'}], rocks:[{x,y,h,s}], bushes:[{x,y,h,r}] (hiding spots),
burrows:[{x,y,h}] (home at 0,0 + a few safe holes: enemies cannot enter r<1.5), lamps:[{x,y,h,heading}] (parkway), benches:[...same],
barrels:[{x,y,h}] (marsh toxic barrels, decor), flowers:[{x,y,h,c}] , den:{x,y,h} }`. Placement uses `WORLD.seed` (same for every game seed),
avoids water/road, keeps trees out of the meadow core. ~1800 trees, ~500 bushes, ~400 rocks max.

Collision: trees/rocks are circles (sim pushes the player out). Enemies: raccoons stay in the parkway band, ferrets in their chapter zone,
the Fox roams the whole map and hunts by sight (`fox.sight`, x3 if player glowing) and smell (closer than `fox.smell` and not hidden
for > `giveUp` s), pounces from `pounceRange`. Thump stuns all enemies in `thumpRadius`, except a ferret facing you (within
`parryArc`) parries. Hop over cones/lunges (airborne).

**Boss (ch6, `objective.kind 'boss'`, TUNING.boss).** One `boss` enemy at the objective x,y, leashed to `arenaR`. `taunt` until the
player is within `wakeRange` (emit `boss-intro`), then `stalk` (walk toward the player). From <= `chargeRange` he plays `windup`
(`windup` s, heading locked at its end) then `charge` in a straight line at `chargeSpeed` for `chargeTime`; touching the player hurts
(`damage`, knockback). A charge that misses ends in `winded` for `winded` s. Within `punchRange` he `punch`es (`punchWindup` telegraph,
airborne player dodges). A thump in range while `winded` does 1 hp and puts him in `hurt` (`boss-hit`); any other thump is shrugged off
(`block`, `boss-block`), and thumps never stun him. At `enrageHp` he gets `enrageMul` faster. hp 0 -> `defeated`, chapter done. Bushes hide you (`hidden`). Burrows are safe zones.

## Render contract (three.js; DOM ok; never import from src/ui)

`src/render/scene.js` (agent world): `createScene(canvas, { quality }) -> { renderer, scene, camera, sun, composer?, render(), resize(w,h),
setQuality('low'|'med'|'high') }` — sky (`Sky`-like gradient dome or shader), hemisphere + sun with soft shadow following the player
(`setShadowTarget(x,h,y)` on the returned object), fog, ACES, sRGB, optional bloom (UnrealBloomPass) on med/high.

`src/render/world.js` (agent world): `buildWorld(ctx, world) -> { update(dt, snap, camera) }` where `ctx` is the createScene result:
terrain mesh from `heightAt` with vertex colours per zone (mow stripes in meadow, asphalt road with dashed line, mud/teal in marsh,
rocky den hill), instanced trees/rocks/bushes/flowers/lamps/benches/barrels, wind-animated instanced grass near the camera, water planes
at `WORLD.waterLevel` in the marsh, distant mountain rim, burrow holes, den entrance.

`src/render/camera.js` (agent world): `createCameraRig(camera, domElement) -> { update(dt, target:{x,y,h}, heightAt), yaw, pitch, dist }`.
Third-person orbit: mouse drag / pointer-lock look, wheel zoom, touch drag on the right half; never goes under terrain.
`yaw` is the camera's sim-plane heading of "forward" (main maps W to (cos yaw, sin yaw)).

`src/render/characters.js` (agent chars): `async createCharacters(ctx, { modelUrl }) -> { update(dt, snap) }`: loads the bunny GLB
(scale so it stands ~0.9 m; parts named `DumbBunny_*` are separate meshes with no rig: animate by pivoting arms/feet/ears/hood +
squash-stretch hop, ear flop, eat munch, hurt flash, glow tint when `player.glow>0`, hidden = semi-transparent). Procedural PBR models
(no external files) for Fox (sleek orange fur sheen, white tail tip, amber eyes, run cycle, pounce), Fencing Ferret (fencing mask
and foil), Parkway Raccoon (chubby raccoon, hi-vis vest, bandit mask), carrots (good: orange w/ leafy top; radioactive: sickly green with
emissive glow + pulsing point light budget-capped; golden: metallic gold), traffic cones; fx: dust puffs, eat sparkles, thump shockwave
ring, stun stars, radioactive particles. Perring Parkway Pete loads `assets/models/perring_parkway_pete.glb` (skinned; `SkeletonUtils.clone`, one `AnimationMixer`):
stalk -> `Walking`, charge -> `Running`, windup/punch -> `Boxing_Practice`, taunt -> `Boxing_Practice` slow, winded -> `Walking` slow
with a slump, hurt -> red flash, defeated -> topple over and fade. Export also `buildFox()`, `buildRaccoon()`, `buildFerret()`, `buildCarrot(kind)`, `buildCone()`
returning `THREE.Group` (used by the asset-library exporter) and `src/render/util.js` `headingToYaw(a)`.

## UI / audio contract (agent ui)
`src/ui/hud.js`: `createHud(root) -> { update(snap, world), toast(text, ms), showTitle(onStart), showEnd(outcome, snap, onRestart),
showPause(open, onResume), isPaused(), touchInput() -> {dx,dy,jump,sprint,thump} (screen-space; main rotates) }` — hearts, stamina bar,
carrot counter + chapter objective, glow warning, fox-danger meter (nearest fox alert), boss health bar ('PERRING PARKWAY PETE', from `snap.boss`), minimap (canvas, zones from ZONES/roadX, player
arrow, goal marker, enemies within 40 m), title screen with controls, cartoon font stack, CSS in `style.css` (agent ui owns it).
`src/audio/audio.js`: `createAudio(bus) -> { unlock(), update(snap), setMuted(b) }` — WebAudio synthesis only (no files): pastoral
loop music that tenses when a fox is hunting, sfx per bus event, footsteps by zone.

## main.js (orchestrator)
Fixed-step loop at `DT`, keyboard (WASD/arrows move, Shift sprint, Space hop, E/F thump, M mute, P/Esc pause), touch via HUD,
`?autostart=1&seed=N&bot=1` smoke convention, `window.__game`. Quality from settings / `?q=low`.

## Ownership
| agent | owns |
|---|---|
| sim | `src/sim/game.js, src/sim/world.js, src/sim/player.js, src/sim/enemies.js, src/sim/carrots.js, src/sim/autopilot.js, src/levels/*.json, test/sim/**` |
| world | `src/render/scene.js, src/render/world.js, src/render/camera.js, src/render/materials.js, test/render/world*.test.mjs` |
| chars | `src/render/characters.js, src/render/creatures/*.js, src/render/fx.js, src/render/util.js, test/render/chars*.test.mjs` |
| ui | `src/ui/hud.js, src/ui/minimap.js, src/ui/touch.js, src/audio/*.js, style.css, test/ui/hud*.test.mjs` |
| orchestrator | everything else (`index.html, src/main.js, src/core/*, src/sim/terrain.js, ARCHITECTURE.md, tools/`) |
