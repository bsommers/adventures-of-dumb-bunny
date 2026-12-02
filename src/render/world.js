// World renderer: terrain (vertex-coloured, mow stripes), asphalt Parkway ribbon, instanced forest/rocks/bushes/flowers/props, marsh water,
// wind-animated GPU grass around the camera, mountain rim, burrows + fox den. buildWorld(ctx, world) -> { update(dt, snap, camera), group, dispose }.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, ZONES } from '../core/defs.js';
import { heightAt, zoneAt, roadX, roadSide, ROAD_HALF_WIDTH, ROAD_END, PARKWAY_BAND, fbm } from '../sim/terrain.js';
import { createMaterials, makeMacroTexture, makeRng } from './materials.js';

const zoneDef = (id) => ZONES.find((z) => z.id === id);
const sstep = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const col = (hex) => new THREE.Color(hex);

// ---------------------------------------------------------------- fallback placements (same rules as the sim layout)
/** Used when `world` (src/sim/world.js) is missing or incomplete: deterministic placements from WORLD.seed. */
export function fallbackWorld(seed = WORLD.seed) {
  const rnd = makeRng(seed ^ 0x51ed), half = WORLD.half - 8, meadow = zoneDef('meadow'), den = zoneDef('denhill'), marsh = zoneDef('marsh');
  const w = { seed, half: WORLD.half, trees: [], rocks: [], bushes: [], burrows: [], lamps: [], benches: [], barrels: [], flowers: [], den: null };
  const ok = (x, y, roadClear) => heightAt(x, y) >= WORLD.waterLevel + 0.15 && Math.abs(x - roadX(y)) > roadClear;
  const flowerCols = [0xffffff, 0xffd84a, 0xff7ab8, 0xb58bff, 0xff6a4a];
  for (let a = 0; w.trees.length < 1800 && a < 20000; a++) {
    const x = (rnd() * 2 - 1) * half, y = (rnd() * 2 - 1) * half, z = zoneAt(x, y);
    if (z === 'meadow' || z === 'denhill' || !ok(x, y, ROAD_HALF_WIDTH + 5)) continue;
    if (Math.hypot(x - meadow.x, y - meadow.y) < meadow.r + 4) continue;
    if (z === 'parkway' && rnd() < 0.8) continue;
    if (z === 'marsh' && rnd() < 0.7) continue;
    const r = rnd(); w.trees.push({ x, y, h: heightAt(x, y), s: 0.8 + rnd() * 0.9, kind: r < 0.45 ? 'oak' : r < 0.8 ? 'pine' : 'birch' });
  }
  for (let a = 0; w.bushes.length < 500 && a < 8000; a++) {
    const x = (rnd() * 2 - 1) * half, y = (rnd() * 2 - 1) * half, z = zoneAt(x, y);
    if (z === 'denhill' || !ok(x, y, ROAD_HALF_WIDTH + 2) || (z === 'meadow' && rnd() < 0.8)) continue;
    w.bushes.push({ x, y, h: heightAt(x, y), r: 0.7 + rnd() * 0.7 });
  }
  for (let a = 0; w.rocks.length < 400 && a < 12000; a++) {
    const x = (rnd() * 2 - 1) * half, y = (rnd() * 2 - 1) * half, z = zoneAt(x, y);
    if (z === 'meadow' && rnd() < 0.9) continue; if (z !== 'denhill' && rnd() < 0.5) continue;
    if (!ok(x, y, ROAD_HALF_WIDTH + 1.5)) continue;
    w.rocks.push({ x, y, h: heightAt(x, y), s: 0.5 + rnd() * rnd() * 2.6 });
  }
  w.burrows.push({ x: 0, y: 0, h: heightAt(0, 0) });
  for (const [x, y] of [[-14, 10], [16, -12], [-8, -22], [20, 18]]) w.burrows.push({ x, y, h: heightAt(x, y) });
  for (let y = -ROAD_END + 4; y <= ROAD_END - 4; y += 22) { const side = (Math.round(y / 22) & 1) ? 1 : -1, p = roadSide(y, side * (ROAD_HALF_WIDTH + 1.4)); w.lamps.push({ x: p.x, y: p.y, h: heightAt(p.x, p.y), heading: side > 0 ? Math.PI : 0 }); }
  for (let y = -ROAD_END + 11; y <= ROAD_END - 8; y += 44) { const p = roadSide(y, ROAD_HALF_WIDTH + 2.6); w.benches.push({ x: p.x, y: p.y, h: heightAt(p.x, p.y), heading: Math.PI }); }
  for (let a = 0; w.barrels.length < 14 && a < 400; a++) {
    const t = rnd() * 6.283, d = Math.sqrt(rnd()) * marsh.r * 0.85, x = marsh.x + Math.cos(t) * d, y = marsh.y + Math.sin(t) * d;
    if (heightAt(x, y) > WORLD.waterLevel - 0.05) w.barrels.push({ x, y, h: heightAt(x, y) });
  }
  for (let a = 0; w.flowers.length < 700 && a < 8000; a++) {
    const t = rnd() * 6.283, d = Math.sqrt(rnd()) * (rnd() < 0.7 ? meadow.r : 100), x = meadow.x + Math.cos(t) * d, y = meadow.y + Math.sin(t) * d, z = zoneAt(x, y);
    if (z === 'denhill' || z === 'marsh' || !ok(x, y, ROAD_HALF_WIDTH + 1)) continue;
    w.flowers.push({ x, y, h: heightAt(x, y), c: flowerCols[(rnd() * flowerCols.length) | 0] });
  }
  w.den = { x: den.x, y: den.y - 6, h: heightAt(den.x, den.y - 6) };
  return w;
}
const arr = (a) => (Array.isArray(a) ? a : []);
function resolveWorld(world) {
  const fb = fallbackWorld(), w = world && typeof world === 'object' ? world : {};
  const pick = (k, minCount = 1) => (arr(w[k]).length >= minCount ? w[k] : fb[k]);
  const burrows = pick('burrows'), flowers = pick('flowers').filter((f) => !burrows.some((b) => Math.hypot(f.x - b.x, f.y - b.y) < 2.4));   // nothing grows in a hole
  return { trees: pick('trees'), rocks: pick('rocks'), bushes: pick('bushes'), burrows, lamps: pick('lamps'), benches: pick('benches'),
    barrels: pick('barrels'), flowers, den: w.den && Number.isFinite(w.den.x) ? w.den : fb.den, usedFallback: !Array.isArray(w.trees) || w.trees.length === 0 };
}
const gh = (o) => (Number.isFinite(o.h) ? o.h : heightAt(o.x, o.y));

// ---------------------------------------------------------------- ground colours
const C = {
  meadowA: col(0x58b036), meadowB: col(0x6cc443), forest: col(0x3b7a2b), forest2: col(0x2f6424), verge: col(0x5d9a3a), rock: col(0x7b7769), rock2: col(0x5a564e),
  marsh: col(0x2e5d52), mud: col(0x4b4630), teal: col(0x2f8a78), den: col(0x76706a), road: col(0x6a655c), dirt: col(0x6b5238),
};
const _c = new THREE.Color(), _d = new THREE.Color();
const mix = (out, a, b, t) => out.copy(a).lerp(b, Math.min(1, Math.max(0, t)));

/** Per-vertex ground colour + grass attributes. Returns grass mask (0..1) and writes colour into `out`. */
function groundAt(x, y, h, slope, out, g) {
  const m = zoneDef('meadow'), mr = zoneDef('marsh'), d = zoneDef('denhill');
  const wM = 1 - sstep(m.r * 0.78, m.r * 1.02, Math.hypot(x - m.x, y - m.y));
  const wMr = 1 - sstep(mr.r * 0.6, mr.r, Math.hypot(x - mr.x, y - mr.y));
  const wD = 1 - sstep(d.r * 0.3, d.r * 0.95, Math.hypot(x - d.x, y - d.y));
  const dr = Math.abs(x - roadX(y)), wP = 1 - sstep(ROAD_HALF_WIDTH + 1.5, PARKWAY_BAND, dr), wRoad = 1 - sstep(ROAD_HALF_WIDTH - 0.3, ROAD_HALF_WIDTH + 0.8, dr);
  const n1 = fbm(x / 7, y / 7, 2, 77), n2 = fbm(x / 23, y / 23, 2, 91);
  mix(out, C.forest, C.forest2, 0.5 + n2 * 1.1);
  mix(out, out, C.verge, wP * 0.9);
  mix(out, out, (n1 > 0 ? C.meadowA : C.meadowB), wM);
  mix(out, out, C.marsh, wMr * 0.85); mix(out, out, C.teal, wMr * Math.max(0, n1 + 0.2) * 0.6);
  mix(out, out, C.den, wD * 0.9); mix(out, out, C.rock2, wD * Math.max(0, n1 + 0.35) * 0.7);
  const shore = 1 - sstep(WORLD.waterLevel, WORLD.waterLevel + 0.6, h); mix(out, out, C.mud, shore * 0.9);
  mix(out, out, C.rock, sstep(0.38, 0.62, slope + wD * 0.25)); mix(out, out, C.rock2, sstep(0.5, 0.8, slope) * 0.6);
  mix(out, out, C.road, wRoad);
  out.multiplyScalar(0.9 + n1 * 0.35);
  g.mask = Math.max(0, (0.55 + wP * 0.35) * (1 - wD * 0.9) * (1 - shore) * (1 - wRoad) * (1 - sstep(0.45, 0.7, slope)) * (1 - wMr * 0.65) + wM * 0.45);
  g.mask = Math.min(1, g.mask * (1 - wRoad)); g.marsh = wMr; g.meadow = wM;
}

// ---------------------------------------------------------------- terrain + road
function buildTerrain(mats, half, N, clear = []) {
  const res = N + 1, step = (2 * half) / N, pos = new Float32Array(res * res * 3), colr = new Float32Array(res * res * 3);
  const uv = new Float32Array(res * res * 2), uv1 = new Float32Array(res * res * 2), hm = new Float32Array(res * res * 4);
  const H = new Float32Array(res * res);
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) H[j * res + i] = heightAt(-half + i * step, -half + j * step);
  const g = { mask: 0, marsh: 0, meadow: 0 };
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const k = j * res + i, x = -half + i * step, y = -half + j * step, h = H[k];
    const hx = H[j * res + Math.min(res - 1, i + 1)] - H[j * res + Math.max(0, i - 1)], hy = H[Math.min(res - 1, j + 1) * res + i] - H[Math.max(0, j - 1) * res + i];
    const slope = Math.min(1, Math.hypot(hx, hy) / (2 * step) * 0.9);
    groundAt(x, y, h, slope, _c, g);
    for (const c of clear) { const d = Math.hypot(x - c.x, y - c.y); if (d < c.r + 1) g.mask *= sstep(c.r, c.r + 1, d); }   // no grass growing out of burrow holes / the den mouth
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = -y;
    colr[k * 3] = _c.r; colr[k * 3 + 1] = _c.g; colr[k * 3 + 2] = _c.b;
    uv[k * 2] = (x + half) / (2 * half); uv[k * 2 + 1] = (y + half) / (2 * half); uv1[k * 2] = x / 6; uv1[k * 2 + 1] = y / 6;
    hm[k * 4] = h; hm[k * 4 + 1] = g.mask; hm[k * 4 + 2] = g.marsh; hm[k * 4 + 3] = g.meadow;
  }
  const idx = new Uint32Array(N * N * 6); let t = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * res + i, b = a + 1, c = a + res, d = c + 1; idx[t++] = a; idx[t++] = b; idx[t++] = c; idx[t++] = b; idx[t++] = d; idx[t++] = c; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals(); geo.computeBoundingSphere();
  const macro = makeMacroTexture({ half, meadow: zoneDef('meadow') });
  if (mats.tex.groundNormal) mats.tex.groundNormal.channel = 1;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: macro, normalMap: mats.tex.groundNormal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.96, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.name = 'terrain';
  return { mesh, hm, res, mat };
}

// Red-and-white "road closed" barriers where the asphalt stops short of the mountain rim (|y| = ROAD_END).
function buildRoadEnds() {
  const g = new THREE.Group(); g.name = 'roadEnds';
  const red = new THREE.MeshStandardMaterial({ color: 0xd8262b, roughness: 0.5 }), white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 });
  const post = new THREE.CylinderGeometry(0.07, 0.07, 1.1, 8), W = 2 * ROAD_HALF_WIDTH + 1.2, n = 8, seg = new THREE.BoxGeometry(W / n, 0.28, 0.08);
  for (const end of [-1, 1]) {
    const y = end * (ROAD_END - 0.3), p = roadSide(y, 0), b = new THREE.Group();
    b.position.set(p.x, heightAt(p.x, p.y), -p.y); b.rotation.y = p.heading;
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(seg, i & 1 ? white : red); m.position.set(-W / 2 + (i + 0.5) * (W / n), 0.85, 0); m.castShadow = true; b.add(m); }
    for (const sx of [-W / 2 + 0.1, W / 2 - 0.1]) { const m = new THREE.Mesh(post, white); m.position.set(sx, 0.55, 0); m.castShadow = true; b.add(m); }
    g.add(b);
  }
  return g;
}

function buildRoad(mats, half) {
  half = Math.min(half, ROAD_END);   // the asphalt stops before the mountain rim (it used to climb it)
  const COLS = 5, step = 1, rows = Math.floor((2 * half) / step) + 1, pos = [], uv = [], idx = [];
  for (let r = 0; r < rows; r++) {
    const y = -half + r * step, cx = roadX(y), dx = (roadX(y + 0.5) - roadX(y - 0.5)) / 1, len = Math.hypot(dx, 1), px = 1 / len, py = -dx / len; // perpendicular in sim plane
    for (let c = 0; c < COLS; c++) {
      const u = c / (COLS - 1), off = (u - 0.5) * 2 * ROAD_HALF_WIDTH, x = cx + px * off, yy = y + py * off;
      pos.push(x, heightAt(x, yy) + 0.07, -yy); uv.push(u, y / 6);
    }
    if (r) for (let c = 0; c < COLS - 1; c++) { const a = (r - 1) * COLS + c, b = a + 1, cc = r * COLS + c, d = cc + 1; idx.push(a, b, cc, b, d, cc); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mats.road); mesh.receiveShadow = true; mesh.name = 'road'; return mesh;
}

// ---------------------------------------------------------------- shared geometry helpers
function blob(seed, detail = 2, rough = 0.2, squash = 0.85) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), rnd = makeRng(seed), ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 3.1 + ph[0]) * Math.sin(y * 2.7 + ph[1]) * Math.sin(z * 3.4 + ph[2]);
    const s = 1 + rough * (n * 0.8 + Math.sin(x * 9 + z * 7 + ph[1]) * 0.2); p.setXYZ(i, x * s, y * s * squash, z * s);
    uv[i * 2] = Math.atan2(z, x) / 6.2832 + 0.5; uv[i * 2 + 1] = y * 0.5 + 0.5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
function paint(geo, hex) { const c = col(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; }
function box(w, h, d, x, y, z, hex, rx = 0) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z); return paint(g, hex); }
function cyl(rt, rb, h, x, y, z, hex, seg = 10) { const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(x, y, z); return paint(g, hex); }
const _o = new THREE.Object3D(), _m = new THREE.Matrix4();
function put(mesh, i, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz); _o.scale.set(sx, sy, sz); _o.updateMatrix(); mesh.setMatrixAt(i, _o.matrix);
}
function inst(geo, mat, n, shadow = true, name = '') { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = n; m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.name = name; return m; }
function tint(mesh, i, c) { mesh.setColorAt(i, c); }

// ---------------------------------------------------------------- trees / bushes / rocks / flowers
function buildForest(mats, R, group) {
  const rnd = makeRng(4242), trees = R.trees, G = [];
  const oaks = trees.filter((t) => t.kind === 'oak'), pines = trees.filter((t) => t.kind === 'pine'), birches = trees.filter((t) => t.kind !== 'oak' && t.kind !== 'pine');
  const trunkG = new THREE.CylinderGeometry(0.2, 0.38, 2.6, 8, 2); trunkG.translate(0, 1.3, 0);
  const pineTrunk = new THREE.CylinderGeometry(0.14, 0.3, 2.2, 8); pineTrunk.translate(0, 1.1, 0);
  const birchTrunk = new THREE.CylinderGeometry(0.1, 0.17, 3.8, 8); birchTrunk.translate(0, 1.9, 0);
  const clump = [blob(1, 2, 0.22), blob(2, 2, 0.26), blob(3, 2, 0.2)], coneG = new THREE.ConeGeometry(1, 1, 9, 1); coneG.translate(0, 0.5, 0);
  const trunks = inst(trunkG, mats.trunk, oaks.length, true, 'oakTrunks'), pTrunks = inst(pineTrunk, mats.trunk, pines.length, true, 'pineTrunks'), bTrunks = inst(birchTrunk, mats.birch, birches.length, true, 'birchTrunks');
  const oakClumps = clump.map((g, k) => inst(g, mats.foliage, oaks.length * 2, true, 'oakFoliage' + k));
  const pineCones = inst(coneG, mats.foliage, pines.length * 3, true, 'pineCones'), birchClumps = inst(clump[0], mats.foliage, birches.length * 3, true, 'birchFoliage');
  const greens = [0x3f8a2c, 0x4f9d33, 0x2f7a2a, 0x66b03a, 0x2c6e32, 0x7ab842], pg = [0x1f5a3a, 0x2a6b3a, 0x1b4e35, 0x33703c], bg = [0x9ccc4a, 0xb4d95a, 0x86c246];
  const cc = new THREE.Color(), cnt = [0, 0, 0];
  oaks.forEach((t, i) => {
    const h = gh(t), s = t.s * (0.9 + rnd() * 0.3), ry = rnd() * 6.28;
    put(trunks, i, t.x, h, -t.y, ry, s, s * (0.9 + rnd() * 0.3), s); trunks.setColorAt(i, cc.setHex(0xffffff).multiplyScalar(0.8 + rnd() * 0.3));
    for (let k = 0; k < 4; k++) {
      const a = rnd() * 6.28, r = k ? 0.9 + rnd() * 0.6 : 0, hy = k ? 2.4 + rnd() * 1.2 : 3.4 + rnd() * 0.4, sz = (k ? 1.1 + rnd() * 0.5 : 1.8 + rnd() * 0.3) * s, set = (k + i) % 3;
      const m = oakClumps[set], n = cnt[set]++; put(m, n, t.x + Math.cos(a) * r * s, h + hy * s, -t.y + Math.sin(a) * r * s, rnd() * 6, sz, sz * 0.88, sz);
      m.setColorAt(n, cc.setHex(greens[(rnd() * greens.length) | 0]));
    }
  });
  oakClumps.forEach((m, k) => { m.count = cnt[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  pines.forEach((t, i) => {
    const h = gh(t), s = t.s * (0.9 + rnd() * 0.35); put(pTrunks, i, t.x, h, -t.y, rnd() * 6, s); pTrunks.setColorAt(i, cc.setHex(0xffffff).multiplyScalar(0.7 + rnd() * 0.3));
    const base = greens.length ? pg[(rnd() * pg.length) | 0] : 0;
    for (let k = 0; k < 3; k++) { const n = i * 3 + k, r = (1.9 - k * 0.5) * s, ht = (1.7 - k * 0.12) * s; put(pineCones, n, t.x, h + (1.5 + k * 1.15) * s, -t.y, rnd() * 6, r, ht, r); pineCones.setColorAt(n, cc.setHex(base).multiplyScalar(0.9 + k * 0.1)); }
  });
  birches.forEach((t, i) => {
    const h = gh(t), s = t.s * (0.85 + rnd() * 0.3); put(bTrunks, i, t.x, h, -t.y, rnd() * 6, s); bTrunks.setColorAt(i, cc.setHex(0xffffff).multiplyScalar(0.9 + rnd() * 0.1));
    for (let k = 0; k < 3; k++) { const n = i * 3 + k, a = rnd() * 6.28, sz = (0.8 + rnd() * 0.45) * s; put(birchClumps, n, t.x + Math.cos(a) * 0.5 * s, h + (3.3 + k * 0.55) * s, -t.y + Math.sin(a) * 0.5 * s, rnd() * 6, sz, sz * 1.1, sz); birchClumps.setColorAt(n, cc.setHex(bg[(rnd() * bg.length) | 0])); }
  });
  for (const m of [trunks, pTrunks, bTrunks, pineCones, birchClumps]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; group.add(m); }
  for (const m of oakClumps) group.add(m);
  return G;
}

function buildBushesRocksFlowers(mats, R, group) {
  const rnd = makeRng(777), cc = new THREE.Color();
  const bushG = [blob(11, 2, 0.25, 0.8), blob(12, 2, 0.25, 0.8)], bushes = R.bushes;
  const bm = inst(bushG[0], mats.bush, bushes.length * 3, true, 'bushes'), bg = [0x3f8f2a, 0x55a634, 0x2f7a2c, 0x6aae3a, 0x2f8a55];
  bushes.forEach((b, i) => { const h = gh(b), r = b.r || 1; for (let k = 0; k < 3; k++) { const a = rnd() * 6.28, d = k ? r * 0.55 : 0, sz = r * (k ? 0.65 : 0.95) * (0.9 + rnd() * 0.3); put(bm, i * 3 + k, b.x + Math.cos(a) * d, h + sz * 0.55, -b.y + Math.sin(a) * d, rnd() * 6, sz, sz * 0.85, sz); bm.setColorAt(i * 3 + k, cc.setHex(bg[(rnd() * bg.length) | 0])); } });
  const rockG = blob(21, 1, 0.35, 0.8), rm = inst(rockG, mats.rock, R.rocks.length, true, 'rocks');
  R.rocks.forEach((r, i) => { const s = r.s || 1; put(rm, i, r.x, gh(r) + s * 0.25, -r.y, rnd() * 6, s * (0.8 + rnd() * 0.5), s * (0.55 + rnd() * 0.4), s * (0.8 + rnd() * 0.5), (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4); rm.setColorAt(i, cc.setHex(0xffffff).multiplyScalar(0.7 + rnd() * 0.5)); });
  const stemG = new THREE.CylinderGeometry(0.012, 0.016, 0.3, 4); stemG.translate(0, 0.15, 0); const headG = new THREE.SphereGeometry(0.075, 7, 5); headG.translate(0, 0.32, 0);
  const petG = new THREE.TorusGeometry(0.07, 0.035, 5, 8); petG.rotateX(Math.PI / 2); petG.translate(0, 0.31, 0);
  const fs = inst(stemG, mats.flowerStem, R.flowers.length, false, 'flowerStems'), fh = inst(petG, mats.flower, R.flowers.length, false, 'flowerPetals'), fc = inst(headG, new THREE.MeshStandardMaterial({ color: 0xffc400, roughness: 0.7 }), R.flowers.length, false, 'flowerCentres');
  const pal = [0xffffff, 0xffd84a, 0xff7ab8, 0xb58bff, 0xff6a4a];
  R.flowers.forEach((f, i) => {
    const s = 0.8 + rnd() * 0.7; for (const m of [fs, fh, fc]) put(m, i, f.x, gh(f), -f.y, rnd() * 6, s, s, s, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3);
    const c = f.c; if (typeof c === 'number') cc.setHex(c > 31 ? c : pal[c % pal.length]); else if (typeof c === 'string') cc.set(c); else cc.setHex(pal[i % pal.length]);
    fh.setColorAt(i, cc); fs.setColorAt(i, cc.setHex(0xffffff));
  });
  for (const m of [bm, rm, fs, fh, fc]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; group.add(m); }
  fs.castShadow = fh.castShadow = fc.castShadow = false;
}

function buildProps(mats, R, group) {
  const lampGeo = mergeGeometries([cyl(0.09, 0.13, 4.8, 0, 2.4, 0, 0x2e3338, 8), cyl(0.2, 0.2, 0.25, 0, 0.12, 0, 0x2e3338, 8), box(0.09, 0.09, 1.2, 0, 4.75, 0.55, 0x2e3338), box(0.42, 0.09, 0.42, 0, 4.78, 1.15, 0x23282c)]);
  const vm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.6 });
  const lamps = inst(lampGeo, vm, R.lamps.length, true, 'lamps'), glowG = new THREE.SphereGeometry(0.17, 10, 8); glowG.scale(1.4, 0.55, 1.4); glowG.translate(0, 4.66, 1.15);
  const glows = inst(glowG, mats.lampGlow, R.lamps.length, false, 'lampGlow'); mats.lampGlow.color.setHex(0xfff1b8).multiplyScalar(2.2);
  R.lamps.forEach((l, i) => { const ry = (l.heading || 0) + Math.PI / 2; put(lamps, i, l.x, gh(l), -l.y, ry); put(glows, i, l.x, gh(l), -l.y, ry); });
  const benchG = mergeGeometries([box(1.7, 0.07, 0.5, 0, 0.5, 0, 0xa8713e), box(1.7, 0.06, 0.06, 0, 0.68, 0.22, 0xa8713e, -0.1), box(1.7, 0.06, 0.06, 0, 0.88, 0.2, 0xa8713e, -0.1), box(1.7, 0.06, 0.06, 0, 1.08, 0.18, 0xa8713e, -0.1),
    box(0.07, 0.5, 0.45, -0.75, 0.25, 0, 0x2b2f33), box(0.07, 0.5, 0.45, 0.75, 0.25, 0, 0x2b2f33), box(0.07, 0.9, 0.07, -0.75, 0.55, -0.2, 0x2b2f33), box(0.07, 0.9, 0.07, 0.75, 0.55, -0.2, 0x2b2f33)]);
  const benches = inst(benchG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), R.benches.length, true, 'benches');
  R.benches.forEach((b, i) => put(benches, i, b.x, gh(b), -b.y, (b.heading || 0) + Math.PI / 2));
  const barrelG = mergeGeometries([cyl(0.38, 0.38, 0.95, 0, 0.5, 0, 0xc9a31c, 12), cyl(0.4, 0.4, 0.06, 0, 0.3, 0, 0x6a5a10, 12), cyl(0.4, 0.4, 0.06, 0, 0.72, 0, 0x6a5a10, 12), cyl(0.36, 0.36, 0.04, 0, 0.99, 0, 0x555555, 12)]);
  const barrels = inst(barrelG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }), R.barrels.length, true, 'barrels');
  const slimeG = new THREE.CircleGeometry(0.3, 12); slimeG.rotateX(-Math.PI / 2); slimeG.translate(0, 1.01, 0); mats.barrelGlow.color.setHex(0x7dff4a).multiplyScalar(2.4);
  const slime = inst(slimeG, mats.barrelGlow, R.barrels.length, false, 'barrelGlow'), rnd = makeRng(99);
  R.barrels.forEach((b, i) => { const tilt = (rnd() - 0.5) * 0.35, ry = rnd() * 6, y = gh(b) - 0.15; put(barrels, i, b.x, y, -b.y, ry, 1, 1, 1, tilt, tilt * 0.7); put(slime, i, b.x, y, -b.y, ry, 1, 1, 1, tilt, tilt * 0.7); });
  for (const m of [lamps, glows, benches, barrels, slime]) { m.instanceMatrix.needsUpdate = true; group.add(m); }
}

function buildBurrows(mats, R, group) {
  const holeG = new THREE.CircleGeometry(0.85, 20); holeG.rotateX(-Math.PI / 2); holeG.translate(0, 0.07, 0);
  const moundG = new THREE.TorusGeometry(0.95, 0.3, 8, 20); moundG.rotateX(Math.PI / 2); moundG.scale(1, 1, 1); moundG.translate(0, 0.02, 0);
  const holes = inst(holeG, mats.burrow, R.burrows.length, false, 'burrowHoles'), mounds = inst(moundG, mats.dirt, R.burrows.length, true, 'burrowMounds');
  R.burrows.forEach((b, i) => { const home = Math.hypot(b.x, b.y) < 1, s = home ? 1.35 : 1; put(holes, i, b.x, gh(b), -b.y, 0, s); put(mounds, i, b.x, gh(b), -b.y, 0, s, 0.55 * s, s); });
  holes.instanceMatrix.needsUpdate = mounds.instanceMatrix.needsUpdate = true; group.add(holes, mounds);
  // fox den: a ring of boulders around a black cave mouth facing south (sim -y == three +z)
  const d = R.den, dg = new THREE.Group(); dg.position.set(d.x, gh(d), -d.y); dg.rotation.y = Math.PI; dg.name = 'den';
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24, 0, Math.PI), mats.burrow); mouth.scale.set(1, 1.5, 1); mouth.position.set(0, 0.05, 0.4); dg.add(mouth);
  const rock = blob(31, 1, 0.3, 0.9), rnd = makeRng(5);
  for (let k = 0; k < 11; k++) {
    const a = (k / 10) * Math.PI, r = 1.75, m = new THREE.Mesh(rock, mats.rock), s = 0.75 + rnd() * 0.5 + (k % 5 === 2 ? 0.4 : 0);
    m.position.set(-Math.cos(a) * r * 1.0, Math.sin(a) * r * 1.5, 0.35 + rnd() * 0.3); m.scale.set(s, s * 1.1, s); m.rotation.set(rnd(), rnd() * 6, rnd()); m.castShadow = m.receiveShadow = true; dg.add(m);
  }
  const cap = new THREE.Mesh(rock, mats.rock); cap.position.set(0, 3.2, -0.2); cap.scale.set(2.6, 1.0, 1.8); cap.castShadow = true; dg.add(cap);
  const gl = new THREE.PointLight(0xff7a2a, 6, 7, 2); gl.position.set(0, 0.8, 1.1); dg.add(gl);
  group.add(dg);
}

function buildMountains(mats, group) {
  const SEG = 160, layers = [{ r: 215, hb: 60, ha: 36, a: 0x4f6f55, b: 0x7f8f84 }, { r: 320, hb: 120, ha: 55, a: 0x5d7c73, b: 0xa7b7c4 }];
  for (const L of layers) {
    const pos = [], colr = [], idx = [], ca = col(L.a), cb = col(L.b), c = new THREE.Color();
    for (let i = 0; i <= SEG; i++) {
      const t = (i / SEG) * Math.PI * 2, n = fbm(Math.cos(t) * 2 + L.r, Math.sin(t) * 2, 3, 313) * 0.5 + 0.5, ridge = Math.abs(Math.sin(t * 9 + n * 5)) * 0.4 + n * 0.8;
      const top = L.hb + L.ha * ridge, rb = L.r + 90, rt = L.r - 20;
      pos.push(Math.cos(t) * rb, -20, Math.sin(t) * rb, Math.cos(t) * rt, top, Math.sin(t) * rt);
      c.copy(ca).lerp(cb, 0.1); colr.push(c.r, c.g, c.b); c.copy(ca).lerp(cb, Math.min(1, top / 150)); colr.push(c.r, c.g, c.b);
      if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.frustumCulled = false; m.name = 'mountains'; group.add(m);
  }
}

// ---------------------------------------------------------------- wind grass (GPU wrapped around the camera)
function buildGrass(ctx, T, group, uniforms) {
  const POOL = 60000, RAD = 24;
  const rows = 4, segs = rows - 1, pos = [], cl = [], idx = [];
  for (let side = 0; side < 2; side++) {
    const base = pos.length / 3;
    for (let r = 0; r < rows; r++) { const t = r / segs, w = 0.05 * (1 - t * 0.85); pos.push(-w, t, 0, w, t, 0); const s = 0.35 + 0.65 * t; cl.push(s, s, s, s, s, s); }
    for (let r = 0; r < segs; r++) { const a = base + r * 2; if (side) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  const nrm = new Float32Array(pos.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setIndex(idx);
  const rnd = makeRng(2024), off = new Float32Array(POOL * 4); for (let i = 0; i < off.length; i++) off[i] = rnd();
  for (let i = 0; i < POOL; i++) { off[i * 4] *= RAD * 2; off[i * 4 + 1] *= RAD * 2; }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = 0;
  const hmTex = new THREE.DataTexture(T.hm, T.res, T.res, THREE.RGBAFormat, THREE.FloatType); hmTex.needsUpdate = true;
  hmTex.minFilter = hmTex.magFilter = THREE.NearestFilter; hmTex.generateMipmaps = false;
  Object.assign(uniforms, { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uHm: { value: hmTex }, uRes: { value: T.res }, uHalf: { value: WORLD.half }, uR: { value: RAD * 2 } });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aOff; uniform float uTime, uHalf, uR; uniform float uRes; uniform vec3 uCam; uniform sampler2D uHm;
      vec4 hmAt(vec2 w){ vec2 q = clamp((vec2(w.x, -w.y) + uHalf) / (2.0*uHalf) * (uRes-1.0), vec2(0.0), vec2(uRes-1.001)); ivec2 i = ivec2(floor(q)); vec2 f = fract(q);
        return mix(mix(texelFetch(uHm,i,0), texelFetch(uHm,i+ivec2(1,0),0), f.x), mix(texelFetch(uHm,i+ivec2(0,1),0), texelFetch(uHm,i+ivec2(1,1),0), f.x), f.y); }`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
      vec2 cam = uCam.xz; vec2 pr = mod(aOff.xy - cam + uR*0.5, uR) - uR*0.5; vec2 wp = cam + pr; float dn = length(pr) / (uR*0.5);
      vec4 hm = hmAt(wp);
      float hgt = hm.y * (0.22 + aOff.z*0.30) * (1.0 - hm.w*0.3); hgt *= 1.0 - smoothstep(0.55, 1.0, dn); if (hm.y < 0.06) hgt = 0.0;
      float yaw = aOff.w * 6.2831; vec2 lp = vec2(cos(yaw), sin(yaw)) * position.x;
      float sway = (sin(uTime*1.7 + wp.x*0.45 + wp.y*0.3) + 0.5*sin(uTime*3.1 + wp.x*1.3)) * 0.07 * position.y * position.y * hgt * 3.0;
      vec3 transformed = vec3(wp.x + lp.x + sway, hm.x - 0.03 + position.y * hgt, wp.y + lp.y + sway*0.6);
      float stripe = mod(floor((wp.x + 1000.0)/4.0), 2.0);
      vec3 tint = mix(vec3(0.05,0.17,0.035), mix(vec3(0.09,0.30,0.05), vec3(0.13,0.38,0.07), stripe), hm.w);
      tint = mix(tint, vec3(0.06,0.26,0.20), hm.z); tint *= 0.8 + aOff.z*0.45; vColor.rgb *= tint * 1.1;`);
  };
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.name = 'grass'; group.add(mesh);
  const setQ = (q, p) => { g.instanceCount = Math.floor(POOL * (p ? p.grass : 0.7)); };
  return { mesh, setQ };
}

// ---------------------------------------------------------------- build
export function buildWorld(ctx, world) {
  const group = new THREE.Group(); group.name = 'world'; ctx.scene.add(group);
  const mats = createMaterials(), R = resolveWorld(world), half = WORLD.half, uniforms = {};
  const clear = [...R.burrows.map((b) => ({ x: b.x, y: b.y, r: Math.hypot(b.x, b.y) < 1 ? 2.1 : 1.6 })), ...(R.den ? [{ x: R.den.x, y: R.den.y, r: 3 }] : [])];
  const T = buildTerrain(mats, half, 320, clear); group.add(T.mesh);
  group.add(buildRoad(mats, half));
  group.add(buildRoadEnds());
  buildForest(mats, R, group); buildBushesRocksFlowers(mats, R, group); buildProps(mats, R, group); buildBurrows(mats, R, group); buildMountains(mats, group);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2 * half + 20, 2 * half + 20), mats.water); water.rotation.x = -Math.PI / 2; water.position.y = WORLD.waterLevel; water.name = 'water'; water.renderOrder = 2;
  if (mats.tex.water) mats.tex.water.repeat.set(70, 70);
  group.add(water);
  const grass = buildGrass(ctx, T, group, uniforms);
  const apply = (q, p) => grass.setQ(q, p); ctx.qualityListeners?.push(apply); apply(ctx.quality, ctx.qualitySpec || { grass: 0.7 });

  const fogBase = new THREE.Color(), fogMarsh = new THREE.Color(0x4f9a86), skyTint = new THREE.Color(1, 1, 1), skyMarsh = new THREE.Color(0.65, 0.95, 0.88);
  fogBase.copy(ctx.fog.color); let marshT = 0, time = 0;
  function update(dt, snap, camera) {
    time += dt; uniforms.uTime.value = time;
    const cam = camera || ctx.camera; uniforms.uCam.value.copy(cam.position);
    const p = snap && snap.player;
    if (p && Number.isFinite(p.x)) {
      if (ctx.setShadowTarget) ctx.setShadowTarget(p.x, p.h || 0, p.y);
      const mr = zoneDef('marsh'), target = 1 - sstep(mr.r * 0.55, mr.r * 1.15, Math.hypot(p.x - mr.x, p.y - mr.y));
      marshT += (target - marshT) * (1 - Math.exp(-1.5 * dt));
    }
    ctx.fog.color.copy(fogBase).lerp(fogMarsh, marshT * 0.8);
    ctx.fog.far = (ctx.qualitySpec ? ctx.qualitySpec.fogFar : 380) * (1 - 0.55 * marshT); ctx.fog.near = 40 - 25 * marshT;
    if (ctx.sky) ctx.sky.material.uniforms.uTint.value.copy(skyTint).lerp(skyMarsh, marshT * 0.7);
    if (mats.tex.water) { mats.tex.water.offset.x = time * 0.004; mats.tex.water.offset.y = time * 0.0025; }
  }
  function dispose() {
    ctx.scene.remove(group); group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); mats.dispose();
    const i = ctx.qualityListeners ? ctx.qualityListeners.indexOf(apply) : -1; if (i >= 0) ctx.qualityListeners.splice(i, 1);
  }
  return { update, dispose, group, usedFallback: R.usedFallback, counts: { trees: R.trees.length, bushes: R.bushes.length, rocks: R.rocks.length, flowers: R.flowers.length } };
}
