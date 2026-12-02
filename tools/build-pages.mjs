#!/usr/bin/env node
// GitHub Pages assembler (zero deps). `node tools/build-pages.mjs [--check] [--out dir]`
//   docs/index.html, docs/.nojekyll, docs/assets/  -> <out>/            (landing site)
//   index.html, style.css, src/, vendor/three/, assets/ -> <out>/play/  (the playable game)
//   *.md (README, ARCHITECTURE, docs/**)           -> <out>/md/        (repo-relative, for the in-page viewer)
// Also regenerates docs/assets/data/catalog.json from src/core/defs.js; --check fails if it is stale (no files written).
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_PATH = join(ROOT, 'docs/assets/data/catalog.json');

const CHARACTER_BLURBS = {
  'Dumb Bunny': 'You. A restored vintage rubber-face plush rabbit who just wants breakfast. Hops, sprints and thumps.',
  'Parkway Raccoon': 'Hi-vis-vest road crew of Pete’s gang. Patrols the Parkway and throws traffic cones: hop over them.',
  'Fencing Ferret': 'Lunges from the bushes and parries your thump if you hit it from the front. Flank it.',
  'The Fox': 'Hunts you across the whole map by sight and smell. Hide in bushes or dive into a burrow to lose him.',
  'Perring Parkway Pete': 'Feral, red-eyed road-rage rat in scrap armour. Charges, then is winded: thump him then.',
};
const CONTROLS = [
  ['Move (camera-relative)', 'WASD / arrows', 'left stick'],
  ['Look / zoom', 'mouse drag / wheel', 'drag right half'],
  ['Sprint', 'Shift', 'RUN'],
  ['Hop', 'Space', 'HOP'],
  ['Thump (stun nearby enemies)', 'E or F', 'THUMP'],
  ['Pause / mute', 'P or Esc / M', '-'],
];
const TOOLS = [
  ['tools/3d/glb-inspect.mjs', 'GLB parts, bbox, materials, skins/animations'],
  ['tools/3d/three-node-loader.mjs', '`node --import` hook resolving three like the browser import map'],
  ['tools/3d/group-to-glb.mjs', 'three.js Group to GLB in Node'],
  ['tools/3d/glb-roundtrip-check.mjs', 'Parses GLBs with three’s GLTFLoader in Node'],
  ['tools/3d/glb-preview.mjs', 'Headless-Chrome preview PNGs of GLB files'],
  ['tools/3d/glb-shrink-textures.mjs', 'Resizes and re-encodes a GLB’s embedded textures'],
  ['tools/export-creatures.mjs', 'Exports Fox, raccoon, ferret, carrots and cone as GLB'],
  ['tools/botplay.mjs', 'Headless bot plays every chapter (npm run verify)'],
  ['tools/shot.mjs', 'Headless-Chrome screenshots of any page'],
  ['tools/build-pages.mjs', 'Assembles this GitHub Pages site'],
];
const OBJ = { carrots: 'Eat good carrots', reach: 'Reach a spot', golden: 'Steal the Golden Carrot', boss: 'Defeat the boss' };

export async function buildCatalog() {
  const d = await import(pathToFileURL(join(ROOT, 'src/core/defs.js')).href);
  const zoneName = Object.fromEntries(d.ZONES.map((z) => [z.id, z.name]));
  const chapters = d.CHAPTERS.map((c, i) => ({
    n: i + 1, id: c.id, title: c.title, zone: zoneName[c.zone] || c.zone, hint: c.hint,
    objective: c.objective.kind, objectiveLabel: OBJ[c.objective.kind] || c.objective.kind,
    count: c.objective.count ?? null, url: `play/?autostart=1&chapter=${i + 1}`,
  }));
  const names = ['Dumb Bunny', ...Object.values(d.ENEMY_NAMES)];
  const characters = names.map((name) => ({ name, description: CHARACTER_BLURBS[name] || '' }));
  return {
    generatedFrom: 'src/core/defs.js',
    counts: { chapters: chapters.length, characters: characters.length, zones: d.ZONES.length, enemies: names.length - 1 },
    zones: d.ZONES.map((z) => z.name),
    chapters, characters,
    controls: CONTROLS.map(([action, keyboard, touch]) => ({ action, keyboard, touch })),
    tools: TOOLS.map(([path, what]) => ({ path, what })),
  };
}
const serialize = (c) => JSON.stringify(c, null, 2) + '\n';

export async function checkCatalog() {
  const want = serialize(await buildCatalog());
  const have = existsSync(CATALOG_PATH) ? readFileSync(CATALOG_PATH, 'utf8') : '';
  return want === have;
}

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const SKIP_MD = new Set(['docs/CHECKPOINT.md']);
const cp = (from, to, opts) => { mkdirSync(dirname(to), { recursive: true }); cpSync(from, to, { recursive: true, ...opts }); };

export async function buildPages(out = join(ROOT, 'out/pages')) {
  writeFileSync(CATALOG_PATH, serialize(await buildCatalog()));
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cp(join(ROOT, 'docs/index.html'), join(out, 'index.html'));
  cp(join(ROOT, 'docs/.nojekyll'), join(out, '.nojekyll'));
  cp(join(ROOT, 'docs/assets'), join(out, 'assets'));
  const play = join(out, 'play');
  for (const f of ['index.html', 'style.css']) cp(join(ROOT, f), join(play, f));
  for (const d of ['src', 'vendor/three', 'assets']) cp(join(ROOT, d), join(play, d));
  // Markdown, repo-relative (+ docs/images so README image links resolve)
  const mdFiles = ['README.md', 'ARCHITECTURE.md', ...walk(join(ROOT, 'docs')).map((f) => relative(ROOT, f))
    .filter((f) => f.endsWith('.md') && !SKIP_MD.has(f) && !f.startsWith('docs/swarm/prompts') && !f.startsWith('docs/swarm/progress'))];
  for (const f of mdFiles) cp(join(ROOT, f), join(out, 'md', f));
  cp(join(ROOT, 'docs/images'), join(out, 'md/docs/images'));
  return { out, mdFiles };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--check')) {
    if (await checkCatalog()) console.log('catalog.json is fresh');
    else { console.error('catalog.json is stale: run `node tools/build-pages.mjs`'); process.exit(1); }
  } else {
    const i = args.indexOf('--out');
    const { out, mdFiles } = await buildPages(i >= 0 ? resolve(args[i + 1]) : undefined);
    const mb = walk(out).reduce((s, f) => s + statSync(f).size, 0) / 1048576;
    console.log(`pages built: ${out} (${mb.toFixed(1)} MB, ${mdFiles.length} markdown files)`);
  }
}
