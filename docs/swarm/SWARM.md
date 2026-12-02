# Swarm manifest — The Adventures of Dumb Bunny

Single source of truth for the agent swarm. `node <tracker>/bin/swarm-plan.mjs` turns this file into
`docs/swarm/prompts/<id>.md` (preamble + task + role appendix) and `.tracker/plan.json`.
Agent header: `## id | model | phase | role | Name`, then an `owns:` line, then the task.
Spawn each agent with: "Read {{root}}/docs/swarm/prompts/<id>.md and execute it exactly."

## @meta
project: The Adventures of Dumb Bunny
tagline: Open-world 3D cartoon-photoreal bunny adventure: carrots good and radioactive, Parring, Parkway Pete and an evil Fox

## @preamble
You are subagent `{{id}}` ({{name}}) in a parallel swarm building **The Adventures of Dumb Bunny** in `{{root}}`. Model tier: {{model}}.

Rules:
1. `ARCHITECTURE.md` (and any shared definitions file) is the binding contract. Read only what your task needs: list the
   sections (`grep -n '^## ' ARCHITECTURE.md`), Read those with offset/limit, grep shared files instead of reading them whole.
2. You own ONLY: {{owns}}. Besides those you may write your tests under `test/`, your report, and scratch output.
   Other agents are writing other modules **right now**: their files may be missing or half-written. Code against the
   contract, guard with fallbacks, never edit a file you do not own; list what you need under "Requests" in your report.
3. Progress reporting (drives a live dashboard): first `node tools/swarm-tracker/bin/track.mjs {{id}} start "<plan in a few words>"`;
   then `node tools/swarm-tracker/bin/track.mjs {{id}} progress <pct> "<what just landed>"` at 4 or more milestones; finally
   `node tools/swarm-tracker/bin/track.mjs {{id}} done "<one-line result>"` (or `blocked` / `failed` with the reason). Run from {{root}} or set TRACKER_ROOT.
4. Verify for real before claiming done: run it, test it, look at it. Report failures honestly.
5. If you must wait for another agent's file, poll (`for i in $(seq 90); do [ -f <path> ] && break; sleep 10; done`),
   then proceed with a fallback if it still is not there.
6. Finish by writing `docs/swarm/reports/{{id}}.md` with sections: **What I built** · **Verification evidence** ·
   **Deviations from the contract** · **Mistakes I made and how I fixed them** · **Learnings for a future agent** ·
   **Requests for other modules**. Report shared-library defects here too, do not only work around them.
7. Keep chat output minimal (status lines only). Final reply: 8 lines max.
8. Save work to disk early and often; the swarm can be interrupted by usage limits. If your owned files already exist,
   you are RESUMING: inspect them and continue instead of starting over.
9. Install no new dependencies. No git commands unless told. Never kill processes you did not start.
10. Context budget — your whole context is re-sent on every tool call, so keep it small: read files with offset/limit
    or grep, never whole large files; pipe command output through `tail`/`grep` (40 lines max); look at an image only
    when you will act on it (about 6 in total; prefer numeric checks); never re-read a file you just wrote.
11. Checkpoints — keep `docs/swarm/progress/{{id}}.md` (30 lines max: **Done** · **Next steps, in order** ·
    **Gotchas** · **Commands to verify**) and update it at every milestone. If it exists when you start, you are a fresh
    agent continuing the job: read it first, trust it, do not re-derive. After about 25 tool calls, or at a milestone with
    substantial work left, update the checkpoint and END your turn with a last line `CONTINUE: <next step>`. Only write
    the report and call `track.mjs ... done` when the whole task is finished.
12. Stamp times with `date -u`; never type a timestamp.

Your task:

## @role:render
Role appendix: three.js r187 is vendored; import it as `import * as THREE from 'three'` and addons from `'three/addons/...'` (import map in
index.html; see `ls vendor/three/examples/jsm/*`). Node tests cannot load the import map: keep pure math helpers in files that do not import
'three', or guard tests. Verify visually: `node tools/shot.mjs --url "/index.html?autostart=1&seed=1" --out out/shots/<id>-N.png --wait 4000`
(headless Chrome; try `--gpu swiftshader` if vulkan fails) and LOOK at 2-4 shots. If main.js does not render your part yet, write a tiny
harness page `out/harness-<id>.html` that imports your module directly and shoot that. Performance: target 60 fps on a laptop iGPU at
'med': instancing, merged geometry, shadow map 2048 max, no per-frame allocations.

## sim | sonnet | p1 | sim | Game simulation + bot
owns: src/sim/game.js, src/sim/world.js, src/sim/player.js, src/sim/enemies.js, src/sim/carrots.js, src/sim/autopilot.js, src/levels/*.json, test/sim/**
Implement the pure deterministic sim exactly per ARCHITECTURE.md "Sim contract" (snapshot shape, bus events, game.world, CAMPAIGN,
generic arena levels). Uses src/core/defs.js (TUNING, CHAPTERS, ZONES, WORLD) and src/sim/terrain.js (do not edit those; request changes).
Enemy AI: Parkway Pete patrols the parkway band, chases when he sees you, throws arcing cones (projectiles) every coneEvery s;
Parring patrols his zone, lunges (dash) in range and parries thumps from the front; The Fox roams, stalks, hunts by sight/smell, pounces;
hidden in bushes / in burrows = safe; thump stuns. Carrots spawn per chapter in the chapter zone (radioactive ones near good ones).
Keep test/system/*.test.mjs passing UNMODIFIED (the botplay contract) and add test/sim/*.test.mjs (determinism, clone isolation,
carrots good/rad effects, thump/parry, fox gives up when hidden, chapter progression, snapshot shape). Bot (autopilot.js): look-ahead
over clones, steering to snapshot().goal, hopping cones, thumping when enemies close; must clear >=80% of level01..level05 seeds
(tools/botplay.mjs --level levelNN --seeds 1,2,3,4,5). Run `npm test` and `npm run verify` before done.

## world | sonnet | p1 | render | World renderer + camera
owns: src/render/scene.js, src/render/world.js, src/render/camera.js, src/render/materials.js, test/render/world*.test.mjs
Implement createScene, buildWorld and createCameraRig per ARCHITECTURE.md "Render contract". The look: cartoon shapes, photoreal
lighting — lush mowed meadow with visible mower stripes, dense stylised forest (chunky trunks, layered foliage clumps, varied greens),
grey asphalt parkway with dashed yellow line, lamp posts and benches, eerie teal-green marsh with water and toxic barrels, rocky den hill.
Procedural canvas textures (grass/bark/asphalt/rock normal-ish detail) generated at startup, no files. If src/sim/world.js is not ready,
build placements yourself with the same rules in a fallback (import `createWorld` dynamically and try/catch).

## chars | sonnet | p1 | render | Characters, carrots and FX
owns: src/render/characters.js, src/render/creatures/*.js, src/render/fx.js, src/render/util.js, test/render/chars*.test.mjs
Implement createCharacters and the build* exports per ARCHITECTURE.md. Bunny = assets/models/dumb_bunny_repaired.glb (run
`node tools/3d/glb-inspect.mjs assets/models/dumb_bunny_repaired.glb`: 9 part meshes, no skin, 0.186 m tall, faces +z): pivot parts for
walk/hop/eat/hurt. Fox, Parring, Parkway Pete: procedural, appealing cartoon proportions (big heads, expressive eyes with specular
highlight), fur-like MeshPhysicalMaterial (sheen), distinct silhouettes, readable from 20 m. Animate every enemy state in the snapshot.
Also write `tools/export-creatures.mjs`-friendly builders: each build*() must work without a scene or renderer (pure Group).

## ui | sonnet | p1 | ui | HUD, menus, minimap, touch, audio
owns: src/ui/hud.js, src/ui/minimap.js, src/ui/touch.js, src/audio/audio.js, src/audio/*.js, style.css, test/ui/hud*.test.mjs
Implement createHud and createAudio per ARCHITECTURE.md "UI / audio contract". Big friendly cartoon UI (rounded, chunky outlines,
carrot-orange + meadow-green palette), readable on a phone (players will join over the LAN). Title screen: game title, a short story
blurb (Dumb Bunny, the radioactive carrots, Parring, Parkway Pete, the Fox), controls, Start button; chapter banner on `chapter` events;
end screen with score and Restart. Audio: all synthesised (WebAudio), mute toggle persisted in localStorage.
