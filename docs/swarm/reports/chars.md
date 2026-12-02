# chars report

## What I built
- `src/render/util.js` pure helpers (headingToYaw, damp, dampAngle, squashStretch...), no three import.
- `src/render/creatures/{kit,fox,pete,parring,props}.js`: procedural fur-sheen (MeshPhysicalMaterial) Fox, Parkway Pete, Parring, carrots (good/radioactive/golden), cone. Each build*() is a pure Group; `userData.animate(root, enemySnap, t, dt)` animates every state in the snapshot.
- `src/render/fx.js`: `createFx(parent)` pooled instanced particles (dust, sparkle, motes), thump rings, stun stars.
- `src/render/characters.js`: `createCharacters(ctx,{modelUrl})` -> `{update(dt,snap), root, fx, bunny, enemies}`; re-exports build*; `rigBunny` pivots the 9 GLB parts (arms/feet at top, ears/hood/face at bottom), hop squash-stretch, ear flop, munch, thump, hurt flash, glow tint, hidden translucency, death topple; fallback bunny if GLB fails. Events (land dust, thump ring, eat sparkle, stun burst) derived from snapshot diffs. 3 fixed point lights for radioactive carrots.

## Verification evidence
`node --test test/render/` 5 pass. Harness `out/harness-chars.html` (query: v, b, fx, px, tx) shot with tools/shot.mjs under swiftshader: no console errors across 5 state combos; looked at 4 shots (lineup, bunny close-up, parring close-up).

## Deviations from the contract
None. ctx only needs `.scene`. Fx emit in three space (x,h,-y).

## Mistakes I made and how I fixed them
Radioactive carrot was blown out white and golden too dark (no env map): lowered/raised emissive, golden metalness 0.55. Foil/mask were too thin/dense: thickened/lightened.

## Learnings for a future agent
Node cannot import 'three' without the import map, so builders are only exercised in the browser harness. Scene has no environment map: avoid metalness 1.

## Requests for other modules
world/scene: if an env map is added, golden carrot could go fully metallic. main: call `characters.update(dt, game.snapshot())` each frame. Bunny scale 0.9 m, so camera/hit sizes should assume that.
