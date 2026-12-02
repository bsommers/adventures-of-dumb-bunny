// The Adventures of Dumb Bunny: pure deterministic sim (ARCHITECTURE.md "Sim contract" + docs/BOTPLAY.md).
//   createGame({seed, level, bus}) -> { update(dt, input), snapshot(), clone(), t, ticks, score, outcome, world, peek() }
// Two level kinds: `world:'open'` (chapters of the open world) and generic arena levels (no `world` key: flat ground, reach the goal
// past bouncing Parkway Petes, the botplay template contract). Plain-data state + closure for the shared static world => cheap clones.
import { TUNING, WORLD, CHAPTERS } from '../core/defs.js';
import { getWorld, hAt, rnd } from './world.js';
import { createPlayer, stepPlayer } from './player.js';
import { stepEnemies, stepProjectiles, bossEnraged } from './enemies.js';
import { startChapter, stepCarrots, updateGoal } from './carrots.js';

// Same data as levels/level01.json (a test keeps them identical). The browser imports this: no fetch/JSON needed in the single-file build.
export const DEFAULT_LEVEL = Object.freeze({ id: 'level01', title: 'Breakfast in the Mowed Meadow', world: 'open', playerHp: 2, chapters: ['ch1'] });
/** The full browser campaign: all 6 chapters in order. */
export const CAMPAIGN = Object.freeze({ id: 'campaign', title: 'The Adventures of Dumb Bunny', world: 'open', chapters: Object.freeze(CHAPTERS.map((c) => c.id)) });

const DIFF = {
  easy:   { spd: 0.85, sight: 0.85, every: 1.25, rad: 0.7 },
  medium: { spd: 1, sight: 1, every: 1, rad: 1 },
  hard:   { spd: 1.12, sight: 1.1, every: 0.85, rad: 1.3 },
  insane: { spd: 1.3, sight: 1.25, every: 0.7, rad: 1.8 },
};
const noop = () => {};
const PLAYER_ZERO = { dx: 0, dy: 0 };

// =============================================================== open world
function initOpen(level, seed) {
  const W = getWorld(), chapters = level.chapters?.length ? [...level.chapters] : ['ch1'];
  const hp = level.playerHp ?? TUNING.playerHp, st = level.player ?? { x: 0, y: 0 };
  const s = { mode: 'open', seed, rs: (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) | 0, t: 0, ticks: 0, score: 0, outcome: null, hits: 0, nextId: 1,
    dm: DIFF[level.difficulty] ?? DIFF.medium, player: createPlayer(W, st.x, st.y, hp), enemies: [], carrots: [], projectiles: [], goal: { x: st.x, y: st.y }, ch: null, reach: null };
  return { s, W, chapters };
}

function openUpdate(s, c, dt, input) {
  if (s.outcome) return;
  s.t += dt; s.ticks++;
  stepPlayer(s, c, input, dt);
  if (s.outcome) { return; }
  stepEnemies(s, c, dt);
  stepProjectiles(s, c, dt);
  if (s.outcome) return;
  stepCarrots(s, c, dt);
}

function bossSnap(s) {
  for (let i = 0; i < s.enemies.length; i++) { const e = s.enemies[i]; if (e.kind === 'boss') return { id: e.id, hp: e.hp, maxHp: e.maxHp, state: e.state, enraged: bossEnraged(e) }; }
  return null;
}

function openSnapshot(s, W) {
  const p = s.player, ch = s.ch;
  return {
    t: s.t, ticks: s.ticks, score: s.score, outcome: s.outcome, seed: s.seed,
    goal: { x: s.goal.x, y: s.goal.y },
    chapter: { index: ch.index, id: ch.id, title: ch.title, hint: ch.hint, kind: ch.kind, progress: ch.progress, target: ch.target, done: ch.done },
    boss: bossSnap(s),
    player: { x: p.x, y: p.y, h: p.h, vx: p.vx, vy: p.vy, vh: p.vh, heading: p.heading, hp: p.hp, maxHp: p.maxHp, stamina: p.stamina, glow: p.glow, inv: p.inv,
      hidden: p.hidden, airborne: p.airborne, carrying: p.carrying, state: p.state, stateT: p.stateT, zone: p.zone, thumpCd: p.thumpCd },
    enemies: s.enemies.map((e) => ({ id: e.id, kind: e.kind, x: e.x, y: e.y, h: e.h, heading: e.heading, speed: e.speed, state: e.state, stateT: e.stateT, alert: e.alert, stunned: e.stunned, ...(e.kind === 'boss' ? { hp: e.hp, maxHp: e.maxHp } : null) })),
    carrots: s.carrots.map((q) => ({ id: q.id, kind: q.kind, x: q.x, y: q.y, h: q.h, taken: q.taken })),
    projectiles: s.projectiles.map((q) => ({ id: q.id, kind: q.kind, x: q.x, y: q.y, h: q.h, vx: q.vx, vy: q.vy, vh: q.vh, alive: q.alive })),
  };
}

// =============================================================== generic arena (template botplay contract)
const rngA = (seed) => { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

function initArena(level, seed) {
  const Wd = level.width ?? 20, Ht = level.height ?? 12, rand = rngA(seed), enemies = [];
  for (const e of level.entities ?? []) {
    const n = Math.max(1, Math.round(e.count ?? 1));
    for (let i = 0; i < n; i++) enemies.push({ x: e.x, y: (((e.y ?? 0) + (i * Ht) / n) % Ht + Ht) % Ht, dir: rand() < 0.5 ? -1 : 1, speed: e.speed ?? 2, id: enemies.length + 1 });
  }
  const p = level.player ?? { x: 1, y: Ht / 2 }, goal = level.goal ?? { x: Wd - 1, y: Ht / 2 }, hp = level.playerHp ?? TUNING.playerHp;
  return { mode: 'arena', seed, W: Wd, H: Ht, t: 0, ticks: 0, score: 0, outcome: null, goal: { ...goal }, enemies, hits: 0, id: level.id ?? 'arena',
    player: { x: p.x, y: p.y, hp, maxHp: hp, inv: 0, vx: 0, vy: 0, heading: 0 } };
}

function arenaUpdate(s, c, dt, input) {
  if (s.outcome) return;
  s.t += dt; s.ticks++;
  let dx = Number.isFinite(input.dx) ? input.dx : 0, dy = Number.isFinite(input.dy) ? input.dy : 0;
  const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
  const p = s.player;
  p.vx = dx * TUNING.playerSpeed; p.vy = dy * TUNING.playerSpeed; if (len > 0.05) p.heading = Math.atan2(dy, dx);
  p.x = Math.min(s.W, Math.max(0, p.x + p.vx * dt)); p.y = Math.min(s.H, Math.max(0, p.y + p.vy * dt));
  p.inv = Math.max(0, p.inv - dt);
  for (const e of s.enemies) {
    e.y += e.dir * e.speed * dt;
    if (e.y < 0) { e.y = -e.y; e.dir = 1; } else if (e.y > s.H) { e.y = 2 * s.H - e.y; e.dir = -1; }
    if (p.inv === 0 && Math.hypot(e.x - p.x, e.y - p.y) < TUNING.hitRadius) { p.hp--; p.inv = TUNING.invuln; s.hits++; c.emit('hit', { t: s.t, hp: p.hp }); c.emit('hurt', { by: 'raccoon', hp: p.hp }); }
  }
  if (p.hp <= 0) { s.outcome = { win: false, reason: 'dead' }; c.emit('lose', { t: s.t, hp: p.hp }); }
  else if (Math.hypot(s.goal.x - p.x, s.goal.y - p.y) < TUNING.goalRadius) { s.outcome = { win: true, reason: 'goal' }; s.score = Math.round(1000 + p.hp * 100 - s.t * 10); c.emit('win', { t: s.t, hp: p.hp }); }
}

function arenaSnapshot(s) {
  const p = s.player, h = 0;
  return {
    t: s.t, ticks: s.ticks, score: s.score, outcome: s.outcome, seed: s.seed, world: { w: s.W, h: s.H }, goal: { ...s.goal },
    chapter: { index: 0, id: s.id, title: s.id, hint: 'Reach the goal.', kind: 'reach', progress: s.outcome?.win ? 1 : 0, target: 1, done: !!s.outcome?.win },
    player: { x: p.x, y: p.y, h, vx: p.vx, vy: p.vy, vh: 0, heading: p.heading, hp: p.hp, maxHp: p.maxHp, stamina: TUNING.staminaMax, glow: 0, inv: p.inv, hidden: false, airborne: false,
      carrying: null, state: p.hp <= 0 ? 'dead' : Math.hypot(p.vx, p.vy) > 0.1 ? 'run' : 'idle', stateT: 0, zone: 'meadow', thumpCd: 0 },
    enemies: s.enemies.map((e) => ({ id: e.id, kind: 'raccoon', x: e.x, y: e.y, h, heading: e.dir > 0 ? Math.PI / 2 : -Math.PI / 2, speed: e.speed, state: 'patrol', stateT: 0, alert: 0, stunned: false })),
    carrots: [], projectiles: [],
  };
}

// =============================================================== public factory
const ARENA_WORLD = Object.freeze({ seed: 0, half: 0, trees: [], rocks: [], bushes: [], burrows: [{ x: 0, y: 0, h: 0 }], lamps: [], benches: [], barrels: [], flowers: [], den: { x: 0, y: 0, h: 0 } });

function wrap(s, W, chapters, bus) {
  const c = { W, chapters, emit: bus ? (type, payload) => bus.emit(type, payload) : noop };
  const open = s.mode === 'open';
  const api = {
    world: open ? W : ARENA_WORLD,
    update(dt, input) { (open ? openUpdate : arenaUpdate)(s, c, dt, input ?? PLAYER_ZERO); },
    snapshot: () => (open ? openSnapshot(s, W) : arenaSnapshot(s)),
    clone: () => wrap(structuredClone(s), W, chapters, null), // events off: the bot's look-ahead must not fire sounds
    peek: () => s, // live state (read-only by convention; bots use it to avoid building snapshots in rollouts)
    get t() { return s.t; }, get score() { return s.score; }, get outcome() { return s.outcome; }, get ticks() { return s.ticks; }, get seed() { return s.seed; },
  };
  if (open && !s.ch) { startChapter(s, c, 0); updateGoal(s); }
  return api;
}

export function createGame({ seed = 1, level = DEFAULT_LEVEL, bus = null } = {}) {
  if (level.world === 'open') {
    const { s, W, chapters } = initOpen(level, seed);
    const g = wrap(s, W, chapters, bus);
    return g;
  }
  return wrap(initArena(level, seed), null, null, bus);
}
