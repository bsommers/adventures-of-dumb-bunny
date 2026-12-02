// Pure math helpers (no three import) so Node tests can load them.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Frame-rate independent exponential approach. */
export const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
/** Sim heading (0 = +x east, CCW) -> three rotation.y for a model facing +z. */
export const headingToYaw = (a) => a + Math.PI / 2;
/** Shortest signed angle difference b - a in (-PI, PI]. */
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
/** Damped angle approach along the shortest arc. */
export const dampAngle = (cur, target, rate, dt) => cur + angleDiff(cur, target) * (1 - Math.exp(-rate * dt));
/** Deterministic hash -> [0,1). */
export function hash01(n) { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
/** Hop arc 0..1 -> squash/stretch scale {sy, sxz}. Stretch while rising, squash near landing. */
export function squashStretch(airborne, vh, k = 0.08) {
  if (!airborne) return { sy: 1, sxz: 1 };
  const s = clamp(vh * k, -0.25, 0.25);
  return { sy: 1 + s, sxz: 1 - s * 0.6 };
}
/** Sim -> three position components. */
export const toThree = (x, y, h) => [x, h, -y];
