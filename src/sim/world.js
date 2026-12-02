// Static open-world layout + shared helpers for the sim (pure, deterministic, DOM-free). Same for every game seed (uses WORLD.seed).
// Exports: getWorld() -> world (trees, rocks, bushes, burrows, lamps, benches, barrels, flowers, den), hAt (cached bilinear ground
// height), pushOut (circle collision vs trees/rocks/barrels/lamps), rnd (state rng), in-bush / in-burrow queries.
import { WORLD, ZONES, CHAPTERS, TUNING } from '../core/defs.js';
import { heightAt, zoneAt, roadX, roadSide, ROAD_HALF_WIDTH, ROAD_END } from './terrain.js';

// ---- cached bilinear terrain height (terrain.heightAt is a handful of fbm calls: too slow for look-ahead rollouts) ----
const G = 0.5, OFF = WORLD.half + 4, N = Math.ceil((2 * OFF) / G) + 2;
const cache = new Float32Array(N * N).fill(NaN);
function node(i, j) {
  i = i < 0 ? 0 : i >= N ? N - 1 : i; j = j < 0 ? 0 : j >= N ? N - 1 : j;
  const k = j * N + i; let v = cache[k];
  if (v !== v) { cache[k] = heightAt(i * G - OFF, j * G - OFF); v = cache[k]; } // read back: Float32 rounding must not depend on cache-fill order
  return v;
}
export function hAt(x, y) {
  const fx = (x + OFF) / G, fy = (y + OFF) / G, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
  const a = node(i, j), b = node(i + 1, j), c = node(i, j + 1), d = node(i + 1, j + 1);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
export const waterAt = (x, y) => hAt(x, y) < WORLD.waterLevel;

// ---- rngs ----
export function mulberry(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Uniform [0,1) from the game state's own rng word (state is plain data: clones carry it). */
export function rnd(s) {
  s.rs = (s.rs + 0x6d2b79f5) | 0; let t = Math.imul(s.rs ^ (s.rs >>> 15), 1 | s.rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---- obstacle grid (circles) ----
const CELL = 6, GN = Math.ceil((2 * OFF) / CELL) + 1;
const cellOf = (v) => Math.min(GN - 1, Math.max(0, Math.floor((v + OFF) / CELL)));
function buildGrid(circles) {
  const g = Array.from({ length: GN * GN }, () => null);
  for (const c of circles) {
    const x0 = cellOf(c[0] - c[2]), x1 = cellOf(c[0] + c[2]), y0 = cellOf(c[1] - c[2]), y1 = cellOf(c[1] + c[2]);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) (g[j * GN + i] ??= []).push(c);
  }
  return g;
}

/** Push (x,y) with radius `rad` out of solid circles. Returns [x,y] via the shared `out` array (no allocation). */
export function pushOut(W, x, y, rad, out) {
  const cell = W._grid[cellOf(y) * GN + cellOf(x)];
  if (cell) for (let k = 0; k < cell.length; k++) {
    const c = cell[k], dx = x - c[0], dy = y - c[1], r = c[2] + rad, d2 = dx * dx + dy * dy;
    if (d2 < r * r) { const d = Math.sqrt(d2) || 1e-6; x = c[0] + (dx / d) * r; y = c[1] + (dy / d) * r; if (d2 === 0) x += r; }
  }
  out[0] = x; out[1] = y;
}
/** Hit/solid test for placement. */
function blocked(W, x, y, rad) { const o = [0, 0]; pushOut(W, x, y, rad, o); return o[0] !== x || o[1] !== y; }

// Buckets for hiding spots / burrows (small lists: brute force is fine)
export function hidingAt(W, x, y) {
  const bs = W.bushes;
  for (let i = 0; i < bs.length; i++) { const b = bs[i], dx = x - b.x, dy = y - b.y; if (dx * dx + dy * dy < b.r * b.r) return 1; }
  return 0;
}
export function burrowAt(W, x, y, r = 1.5) {
  const bs = W.burrows;
  for (let i = 0; i < bs.length; i++) { const b = bs[i], dx = x - b.x, dy = y - b.y; if (dx * dx + dy * dy < r * r) return b; }
  return null;
}

let _world = null;
export function getWorld() {
  if (_world) return _world;
  const rng = mulberry(WORLD.seed), H = WORLD.half, R = (a, b) => a + (b - a) * rng();
  const trees = [], rocks = [], bushes = [], burrows = [], lamps = [], benches = [], barrels = [], flowers = [];
  // spatial hash for min-spacing during placement
  const sp = new Map(), key = (x, y) => Math.floor(x / 3) * 100003 + Math.floor(y / 3);
  const free = (x, y, d) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const l = sp.get(key(x + i * 3, y + j * 3)); if (l) for (const q of l) if ((q[0] - x) ** 2 + (q[1] - y) ** 2 < (d + q[2]) ** 2) return false;
    }
    return true;
  };
  const claim = (x, y, r) => { const k = key(x, y); (sp.get(k) ?? sp.set(k, []).get(k)).push([x, y, r]); };
  // Boss arenas (ch6) are kept open ground so the showdown has room to dodge and the camera can see Pete.
  const ARENAS = CHAPTERS.filter((c) => c.objective.kind === 'boss').map((c) => c.objective), ARENA_CLEAR = TUNING.boss.arenaR + 8;
  const inArena = (x, y) => ARENAS.some((o) => (x - o.x) ** 2 + (y - o.y) ** 2 < ARENA_CLEAR ** 2);
  const okSpot = (x, y, roadClear) => Math.abs(x) < H - 8 && Math.abs(y) < H - 8 && !waterAt(x, y) && Math.abs(x - roadX(y)) > ROAD_HALF_WIDTH + roadClear;
  const zProb = { meadow: 0, denhill: 0.35, marsh: 0.12, parkway: 0.1, forest: 1 };
  // burrows first (home + safe holes), so nothing is placed on top of them
  const bTargets = [[0, 0], [24, 14], [-22, -18], [-14, 26], [-52, 38], [45, -55], [-30, -112], [60, 70], [-70, 90], [20, 100]];
  for (const [bx, by] of bTargets) {
    let x = bx, y = by;
    for (let a = 0; a < 40 && !(okSpot(x, y, 4) || (bx === 0 && by === 0)); a++) { x = bx + R(-8, 8); y = by + R(-8, 8); }
    burrows.push({ x, y, h: hAt(x, y) }); claim(x, y, 3);
  }
  const den = { x: 10, y: 122, h: hAt(10, 122) }; claim(den.x, den.y, 4);
  // trees
  for (let a = 0; a < 40000 && trees.length < 1800; a++) {
    const x = R(-H + 6, H - 6), y = R(-H + 6, H - 6), z = zoneAt(x, y);
    if (!okSpot(x, y, 1.5)) continue;
    const dm = Math.hypot(x, y);
    if (dm < 27) continue;
    if (z === 'meadow' && rng() > 0.15) continue;
    if (rng() > zProb[z]) continue;
    if (z === 'parkway' && Math.abs(x - roadX(y)) < 5) continue;
    if (!free(x, y, 2.0)) continue;
    const s = R(0.8, 1.6), r = rng();
    trees.push({ x, y, h: hAt(x, y), s, kind: r < 0.4 ? 'oak' : r < 0.8 ? 'pine' : 'birch' }); claim(x, y, 0.4 * s);
  }
  for (let a = 0; a < 20000 && rocks.length < 400; a++) {
    const x = R(-H + 6, H - 6), y = R(-H + 6, H - 6);
    if (!okSpot(x, y, 1.5) || Math.hypot(x, y) < 8) continue;
    if (!free(x, y, 1.6)) continue;
    const s = R(0.6, 1.7); rocks.push({ x, y, h: hAt(x, y), s }); claim(x, y, 0.6 * s);
  }
  for (let a = 0; a < 30000 && bushes.length < 500; a++) {
    const x = R(-H + 6, H - 6), y = R(-H + 6, H - 6), z = zoneAt(x, y);
    if (!okSpot(x, y, 1.5)) continue;
    const dm = Math.hypot(x, y);
    if (dm < 9) continue;
    if (z === 'meadow' && (dm > 32 ? 0 : rng() > 0.12)) continue;
    if (z === 'marsh' && rng() > 0.4) continue;
    if (!free(x, y, 1.6)) continue;
    const r = R(1.5, 2.2); bushes.push({ x, y, h: hAt(x, y), r }); claim(x, y, r * 0.5);
  }
  // Filter after placement (not in okSpot) so the rng stream, and so the rest of the world, is unchanged.
  for (const list of [trees, rocks, bushes]) { let w = 0; for (const o of list) if (!inArena(o.x, o.y)) list[w++] = o; list.length = w; }
  // Lamps and benches sit beside the asphalt (perpendicular offset, see roadSide), only where the road runs (|y| <= ROAD_END).
  for (let y = -ROAD_END + 4; y <= ROAD_END - 4; y += 14) {
    for (const [yy, off, heading] of [[y, ROAD_HALF_WIDTH + 1.4, Math.PI], [y + 7, -(ROAD_HALF_WIDTH + 1.4), 0]]) {
      if (yy > ROAD_END - 4) continue;
      const p = roadSide(yy, off); lamps.push({ x: p.x, y: p.y, h: hAt(p.x, p.y), heading });
    }
  }
  for (let y = -ROAD_END + 8, i = 0; y <= ROAD_END - 8; y += 40, i++) {
    const side = i & 1 ? 1 : -1, p = roadSide(y, side * (ROAD_HALF_WIDTH + 2.6));
    benches.push({ x: p.x, y: p.y, h: hAt(p.x, p.y), heading: side > 0 ? Math.PI : 0 });
  }
  const mz = ZONES.find((z) => z.id === 'marsh');
  for (let a = 0; a < 2000 && barrels.length < 40; a++) {
    const x = mz.x + R(-mz.r, mz.r), y = mz.y + R(-mz.r, mz.r);
    if (Math.hypot(x - mz.x, y - mz.y) > mz.r || waterAt(x, y) || !free(x, y, 1.2)) continue;
    barrels.push({ x, y, h: hAt(x, y) }); claim(x, y, 0.5);
  }
  for (let a = 0; flowers.length < 300 && a < 5000; a++) {
    const x = R(-38, 38), y = R(-38, 38);
    if (Math.hypot(x, y) > 36 || waterAt(x, y) || Math.abs(x - roadX(y)) < ROAD_HALF_WIDTH) continue;
    flowers.push({ x, y, h: hAt(x, y), c: Math.floor(rng() * 5) });
  }
  const W = { seed: WORLD.seed, half: H, trees, rocks, bushes, burrows, lamps, benches, barrels, flowers, den };
  const circles = [];
  for (const t of trees) circles.push([t.x, t.y, 0.4 * t.s]);
  for (const r of rocks) circles.push([r.x, r.y, 0.6 * r.s]);
  for (const b of barrels) circles.push([b.x, b.y, 0.5]);
  for (const l of lamps) circles.push([l.x, l.y, 0.25]);
  Object.defineProperty(W, '_grid', { value: buildGrid(circles), enumerable: false });
  Object.defineProperty(W, '_blocked', { value: (x, y, r) => blocked(W, x, y, r), enumerable: false });
  _world = Object.freeze(W);
  return _world;
}
export { zoneAt, roadX };

/** Random free ground point inside a zone id (meadow|denhill|marsh|parkway|forest), at least `minD` from (px,py). Uses state rng. */
export function samplePoint(s, zoneId, px = 0, py = 0, minD = 0) {
  const W = getWorld(), H = W.half;
  let x = 0, y = 0;
  for (let a = 0; a < 80; a++) {
    if (zoneId === 'meadow') { const r = 3 + 27 * Math.sqrt(rnd(s)), t = rnd(s) * 6.2832; x = Math.cos(t) * r; y = Math.sin(t) * r; }
    else if (zoneId === 'denhill') { const r = 4 + 24 * Math.sqrt(rnd(s)), t = rnd(s) * 6.2832; x = 10 + Math.cos(t) * r; y = 112 + Math.sin(t) * r; }
    else if (zoneId === 'marsh') { const r = 38 * Math.sqrt(rnd(s)), t = rnd(s) * 6.2832; x = -88 + Math.cos(t) * r; y = -72 + Math.sin(t) * r; }
    else if (zoneId === 'parkway') { y = (rnd(s) * 2 - 1) * 110; x = roadX(y) + (rnd(s) * 2 - 1) * 12; if (Math.abs(x - roadX(y)) < ROAD_HALF_WIDTH + 1) continue; }
    else { x = (rnd(s) * 2 - 1) * (H - 14); y = (rnd(s) * 2 - 1) * (H - 14); }
    if (zoneAt(x, y) !== zoneId || waterAt(x, y) || W._blocked(x, y, 0.8)) continue;
    if (Math.hypot(x - px, y - py) < minD) continue;
    return { x, y };
  }
  return { x, y };
}
