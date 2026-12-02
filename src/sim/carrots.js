// Carrots, chapter objectives and chapter progression (pure functions over plain state `s`; context `c = {W, emit, chapters}`).
import { CHAPTERS, TUNING } from '../core/defs.js';
import { hAt, rnd, samplePoint, zoneAt } from './world.js';
import { hurtPlayer, setState } from './player.js';
import { spawnEnemies, createBoss } from './enemies.js';

const HOME_R = 2.2;           // golden carrot delivery radius around the home burrow
export const CHAPTER_DONE_HOLD = 2;

function addCarrot(s, kind, x, y) { s.carrots.push({ id: s.nextId++, kind, x, y, h: hAt(x, y), taken: false }); }

export function startChapter(s, c, index) {
  const def = CHAPTERS.find((q) => q.id === c.chapters[index]) ?? CHAPTERS[0], o = def.objective, p = s.player;
  s.ch = { index, id: def.id, title: def.title, hint: def.hint, kind: o.kind, progress: 0, target: o.kind === 'carrots' ? o.count : o.kind === 'golden' ? 2 : o.kind === 'boss' ? TUNING.boss.hp : 1, done: false, doneT: 0, zone: def.zone, def };
  const goods = [];
  for (let i = 0; i < def.spawns.good; i++) {
    let q = null;
    for (let a = 0; a < 25; a++) { // spread out: keep >= 5 m from other carrots and >= 4 m from the player
      q = samplePoint(s, def.zone, p.x, p.y, 4);
      if (goods.every((g) => Math.hypot(g.x - q.x, g.y - q.y) > 5)) break;
    }
    goods.push(q); addCarrot(s, 'good', q.x, q.y);
  }
  const nRad = Math.max(0, Math.round(def.spawns.radioactive * s.dm.rad));
  for (let i = 0; i < nRad && goods.length; i++) { // radioactive ones lurk near good ones
    const g = goods[i % goods.length];
    for (let a = 0; a < 20; a++) {
      const t = rnd(s) * 6.2832, r = 1.3 + rnd(s) * 1.4, x = g.x + Math.cos(t) * r, y = g.y + Math.sin(t) * r;
      if (zoneAt(x, y) === def.zone && !c.W._blocked(x, y, 0.5)) { addCarrot(s, 'radioactive', x, y); break; }
    }
  }
  if (o.kind === 'golden') addCarrot(s, 'golden', o.x, o.y);
  if (o.kind === 'reach') s.reach = { x: o.x, y: o.y };
  spawnEnemies(s, def.spawns, def.zone);
  if (o.kind === 'boss') s.enemies.push(createBoss(s, o.x, o.y));
  c.emit('chapter', { index, id: def.id, title: def.title });
}

function completeChapter(s, c) {
  const ch = s.ch, p = s.player;
  ch.done = true; ch.doneT = 0; s.score += 500; p.hp = Math.min(p.maxHp, p.hp + 2);
  c.emit('chapter-done', { index: ch.index });
  if (ch.index >= c.chapters.length - 1) {
    s.score += 1000 + p.hp * 100; s.outcome = { win: true, reason: 'chapters' }; c.emit('win', { t: s.t, hp: p.hp });
  }
}

/** Eat carrots within reach, advance objectives, advance/finish chapters, refresh the goal. */
export function stepCarrots(s, c, dt) {
  const p = s.player, ch = s.ch;
  if (ch.done) {
    ch.doneT += dt;
    if (!s.outcome && ch.doneT >= CHAPTER_DONE_HOLD) { s.enemies.length = 0; s.projectiles.length = 0; s.carrots.length = 0; s.reach = null; startChapter(s, c, ch.index + 1); }
    updateGoal(s); return;
  }
  const R2 = TUNING.carrotRadius * TUNING.carrotRadius;
  for (let i = 0; i < s.carrots.length; i++) {
    const q = s.carrots[i]; if (q.taken) continue;
    const dx = q.x - p.x, dy = q.y - p.y; if (dx * dx + dy * dy > R2) continue;
    q.taken = true;
    if (q.kind === 'good') { p.hp = Math.min(p.maxHp, p.hp + 1); s.score += 100; if (ch.kind === 'carrots') ch.progress++; setState(p, 'eat'); c.emit('eat', { kind: 'good', id: q.id }); }
    else if (q.kind === 'golden') { p.carrying = 'golden'; s.score += 500; ch.progress = 1; setState(p, 'eat'); c.emit('eat', { kind: 'golden', id: q.id }); }
    else { p.glow = TUNING.glowTime; c.emit('rad', { id: q.id }); hurtPlayer(s, c, 1, 'radioactive', true); }
  }
  if (s.outcome) { updateGoal(s); return; }
  const o = ch.def.objective;
  if (ch.kind === 'boss') { const b = bossOf(s); if (b) { ch.progress = b.maxHp - b.hp; if (b.state === 'defeated') completeChapter(s, c); } }
  else if (ch.kind === 'carrots' && ch.progress >= ch.target) completeChapter(s, c);
  else if (ch.kind === 'reach' && Math.hypot(o.x - p.x, o.y - p.y) < TUNING.goalRadius * 3) { ch.progress = 1; completeChapter(s, c); }
  else if (ch.kind === 'golden' && p.carrying === 'golden' && Math.hypot(o.homeX - p.x, o.homeY - p.y) < HOME_R) { ch.progress = 2; p.carrying = null; completeChapter(s, c); }
  updateGoal(s);
}

const bossOf = (s) => { for (let i = 0; i < s.enemies.length; i++) if (s.enemies[i].kind === 'boss') return s.enemies[i]; return null; };

export function updateGoal(s) {
  const p = s.player, ch = s.ch, g = s.goal, o = ch.def.objective;
  if (ch.kind === 'golden') {
    if (p.carrying === 'golden' || ch.progress >= 1) { g.x = o.homeX; g.y = o.homeY; } else { g.x = o.x; g.y = o.y; }
    return;
  }
  if (ch.kind === 'reach') { g.x = o.x; g.y = o.y; return; }
  if (ch.kind === 'boss') { const b = bossOf(s); g.x = b ? b.x : o.x; g.y = b ? b.y : o.y; return; }
  let best = -1, bd = Infinity;
  for (let i = 0; i < s.carrots.length; i++) {
    const q = s.carrots[i]; if (q.taken || q.kind !== 'good') continue;
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d < bd) { bd = d; best = i; }
  }
  if (best >= 0) { g.x = s.carrots[best].x; g.y = s.carrots[best].y; }
}
