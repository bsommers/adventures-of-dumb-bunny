# sim report

## What I built
- `src/sim/world.js`: static world layout (1800 trees, 400 rocks, 500 bushes r 1.5-2.2, 10 burrows incl. home at 0,0, lamps, benches, barrels, flowers, den), lazy cached bilinear `hAt`, circle collision grid `pushOut`, `samplePoint`, state rng `rnd`.
- `src/sim/player.js` (move/sprint/hop/thump/hide/damage), `enemies.js` (Pete, Parring, Fox AI + cone projectiles), `carrots.js` (spawns, eating, chapter objectives/progression, goal), `game.js` (`createGame`, `DEFAULT_LEVEL`, `CAMPAIGN`, open-world + generic arena paths, snapshot, clone, `peek()`), `autopilot.js` (look-ahead bot with hop/thump/sprint/hide-from-fox/unstick).
- Levels `src/levels/level01..05.json` (one chapter each; level01 == DEFAULT_LEVEL, `playerHp: 2`).
- `test/sim/sim.test.mjs` (14 tests).

## Verification evidence
- `npm test`: 268 pass, 0 fail (test/system untouched). `npm run verify`: VERIFY OK; botplay 5/5 on level01..05 (seeds 1-5).
- level01 skill 0, 10 seeds, 60 s: 9/10 (has teeth); skill 1: 10/10. `--diff insane --skill 0`, seeds 1-5: 3/5 so exit 1 as the contract test requires.
- Full CAMPAIGN with skill-1 bot, seeds 1,2,3: win, dead (ch4), win; about 10 s wall per run.

## Deviations from the contract
- Hop clearance: ground attacks/cones pass under when hop height > 0.7 m (TUNING comment said 0.9; 0.9 gives a 0.35 s window, 0.7 gives 0.5 s).
- Added `game.peek()` (live state, read-only by convention) and `game.seed`; the bot uses peek to avoid per-tick snapshots in rollouts.
- Hidden detection radius: Fox 1.2 m, Pete/Parring 2 m. Fox follows its last-known spot while you hide and gives up after `giveUp` s hidden.
- Chapter completion heals +2 hp. Level difficulty (`level.difficulty`) scales enemy speed/sight/throw rate and radioactive count.
- Arena snapshot also carries the new fields (world:{w,h} kept for old main.js).

## Mistakes I made and how I fixed them
- Lazy Float32 height cache returned the unrounded double on first read: snapshots differed between identical runs. Fix: read back from the cache after writing.
- level01 beeline novice never lost (healing offsets damage): tightened radioactive placement (1.3-2.7 m from a good carrot) and set level01 `playerHp: 2`.
- Tests placed the bunny inside bushes (hidden, so enemies ignored it): added an `openSpot` helper.

## Learnings for a future agent
- Cache anything expensive (terrain fbm) but make the cache read path order-independent, or determinism tests will catch you.
- Look-ahead bot over cloned plain-data state is cheap enough (about 10 s for a 5-seed level) if rollouts use live state, not snapshots.
- Tune teeth through level data (playerHp) before touching shared TUNING.

## Requests for other modules
- main.js: use `CAMPAIGN` for the browser game; pass camera-relative input already converted to world dx/dy; jump/thump are edge-triggered.
- Renderer: `snapshot().enemies[].state` strings are as in ARCHITECTURE; cone `h` includes arc height.
- orchestrator: `tools/validate-level.mjs` accepts the open-world levels as is.
