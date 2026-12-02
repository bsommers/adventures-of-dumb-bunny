// Deterministic terrain + zone layout shared by sim, renderer and minimap. Pure, DOM-free, no three.js.
// heightAt(x, y) -> metres; zoneAt(x, y) -> zone id; roadX(y) -> x of the Parkway centreline; mowStripe(x, y) -> 0|1 (lawn stripes).
import { WORLD, ZONES } from '../core/defs.js';

function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}
export function fbm(x, y, oct = 4, seed = WORLD.seed) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += amp * (vnoise(x * f, y * f, seed + i * 31) * 2 - 1); amp *= 0.5; f *= 2.03; }
  return s;
}

const zone = (id) => ZONES.find((z) => z.id === id);
const MEADOW = zone('meadow'), DEN = zone('denhill'), MARSH = zone('marsh');
const sstep = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** Parkway centreline: a gentle S-curve running south->north on the east side. */
export function roadX(y) { return 82 + 12 * Math.sin(y / 38) + 5 * Math.sin(y / 13 + 1.3); }
export const ROAD_HALF_WIDTH = 3.2;   // asphalt half width; the park band (zone) is +-14 m
export const PARKWAY_BAND = 14;
/** The asphalt runs only between the mountain rims: |y| <= ROAD_END (the rim starts at WORLD.rimStart). */
export const ROAD_END = WORLD.rimStart - 6;
/** Point `off` metres to the side of the road centreline at y, measured perpendicular to the road (off > 0 = east side).
 *  Use this (not roadX(y) + off) for anything placed beside the road: on the S-bends a horizontal offset can land on the asphalt. */
export function roadSide(y, off) {
  const dx = roadX(y + 0.5) - roadX(y - 0.5), len = Math.hypot(dx, 1);
  return { x: roadX(y) + off / len, y: y - (dx / len) * off, heading: Math.atan2(-dx, 1) };
}

/** Distance-weighted blend helpers (0 outside, 1 at centre core). */
function zoneWeight(z, x, y, core = 0.55) { const d = Math.hypot(x - z.x, y - z.y) / z.r; return 1 - sstep(core, 1, d); }

export function heightAt(x, y) {
  let h = fbm(x / 34, y / 34, 4) * 3.2 + fbm(x / 9, y / 9, 2, WORLD.seed + 7) * 0.35;
  h += Math.max(0, fbm(x / 70, y / 70, 3, WORLD.seed + 3)) * 6;           // rolling forest hills
  const wm = zoneWeight(MEADOW, x, y, 0.7);                                // meadow: flattened gentle bowl
  h = h * (1 - wm) + (0.25 + fbm(x / 40, y / 40, 2) * 0.4) * wm;
  const wd = zoneWeight(DEN, x, y, 0.1);                                   // den hill: a rocky mound
  h += wd * (9 + fbm(x / 6, y / 6, 2, WORLD.seed + 11) * 1.2);
  const wmr = zoneWeight(MARSH, x, y, 0.6);                                // marsh: low, with ponds dipping under water
  h = h * (1 - wmr) + (fbm(x / 14, y / 14, 3, WORLD.seed + 5) * 1.4 - 0.25) * wmr;
  const dr = Math.abs(x - roadX(y));                                       // parkway: road bed flattened
  const wr = 1 - sstep(ROAD_HALF_WIDTH + 1, PARKWAY_BAND, dr);
  h = h * (1 - wr * 0.85) + (fbm(x / 60, y / 60, 2) * 1.5 + 0.5) * wr * 0.85;
  const edge = Math.max(Math.abs(x), Math.abs(y));                         // mountain rim
  if (edge > WORLD.rimStart) h += ((edge - WORLD.rimStart) ** 1.6) * 0.45 * (1 + fbm(x / 12, y / 12, 2) * 0.4);
  return h;
}

export function zoneAt(x, y) {
  if (Math.abs(x - roadX(y)) < PARKWAY_BAND) return 'parkway';
  for (const id of ['meadow', 'denhill', 'marsh']) { const z = zone(id); if (Math.hypot(x - z.x, y - z.y) < z.r) return id; }
  return 'forest';
}

export const isWater = (x, y) => heightAt(x, y) < WORLD.waterLevel;
export const onRoad = (x, y) => Math.abs(y) <= ROAD_END && Math.abs(x - roadX(y)) < ROAD_HALF_WIDTH;
/** Lawn-mower stripes in the meadow (render uses it to tint grass; 4 m bands). */
export const mowStripe = (x, y) => (Math.floor((x + 1000) / 4) & 1);
/** Terrain normal (sim: slope; render: lighting). */
export function normalAt(x, y, e = 0.5) {
  const hx = heightAt(x + e, y) - heightAt(x - e, y), hy = heightAt(x, y + e) - heightAt(x, y - e);
  const nx = -hx, ny = -hy, nz = 2 * e, l = Math.hypot(nx, ny, nz); return [nx / l, ny / l, nz / l];
}
export const inBounds = (x, y) => Math.abs(x) < WORLD.half && Math.abs(y) < WORLD.half;
