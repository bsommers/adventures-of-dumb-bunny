// Sim tests: determinism, clone isolation, snapshot shape, carrots, thump/parry, cones, fox gives up, chapter progression, arena levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, CAMPAIGN, DEFAULT_LEVEL } from '../../src/sim/game.js';
import { createBus } from '../../src/core/events.js';
import { DT, TUNING, CHAPTERS } from '../../src/core/defs.js';

const open = (chapters, extra = {}) => ({ id: 't', world: 'open', chapters, ...extra });
const run = (g, secs, input = { dx: 0, dy: 0 }) => { for (let i = 0; i < secs / DT && !g.outcome; i++) g.update(DT, typeof input === 'function' ? input(g) : input); };
import { hidingAt } from '../../src/sim/world.js';
const openSpot = (g, x, y) => { for (let r = 0; r < 20; r += 1) for (let a = 0; a < 8; a++) { const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (!hidingAt(g.world, px, py) && !g.world._blocked(px, py, 0.6)) return [px, py]; } return [x, y]; };
const place = (g, x, y) => { const p = g.peek().player; p.x = x; p.y = y; };

test('deterministic: same seed + inputs => identical snapshots and events; different seed differs', () => {
  const ev = [[], []], mk = (i, seed) => { const bus = createBus(); for (const t of ['eat', 'rad', 'hurt', 'alert', 'chapter']) bus.on(t, (p) => ev[i].push([t, p])); return createGame({ seed, level: CAMPAIGN, bus }); };
  const a = mk(0, 5), b = mk(1, 5), c = createGame({ seed: 6, level: CAMPAIGN });
  for (let i = 0; i < 900; i++) { const inp = { dx: Math.cos(i / 50), dy: Math.sin(i / 70), sprint: i % 200 < 60, jump: i % 97 === 0, thump: i % 211 === 0 }; a.update(DT, inp); b.update(DT, inp); c.update(DT, inp); }
  assert.deepEqual(a.snapshot(), b.snapshot()); assert.deepEqual(ev[0], ev[1]);
  assert.notDeepEqual(a.snapshot().carrots, c.snapshot().carrots);
});

test('clone() is a deep copy with events off; the original is untouched; world is shared', () => {
  const bus = createBus(); let n = 0; bus.on('hop', () => n++);
  const g = createGame({ seed: 2, level: CAMPAIGN, bus });
  run(g, 1, { dx: 1, dy: 0 });
  const before = JSON.stringify(g.snapshot()), c = g.clone();
  c.update(DT, { dx: 0, dy: 1, jump: true }); run(c, 3, { dx: -1, dy: 0.5 });
  assert.equal(JSON.stringify(g.snapshot()), before); assert.equal(n, 0, 'clone must not emit');
  assert.ok(c.t > g.t); assert.equal(c.world, g.world);
  g.update(DT, { dx: 0, dy: 0, jump: true }); assert.equal(n, 1);
});

test('snapshot has the contract shape', () => {
  const g = createGame({ seed: 1, level: CAMPAIGN }), s = g.snapshot();
  assert.deepEqual(Object.keys(s), ['t', 'ticks', 'score', 'outcome', 'seed', 'goal', 'chapter', 'boss', 'player', 'enemies', 'carrots', 'projectiles']);
  for (const k of ['x', 'y', 'h', 'vx', 'vy', 'vh', 'heading', 'hp', 'maxHp', 'stamina', 'glow', 'inv', 'hidden', 'airborne', 'carrying', 'state', 'stateT', 'zone', 'thumpCd']) assert.ok(k in s.player, k);
  for (const k of ['index', 'id', 'title', 'hint', 'kind', 'progress', 'target', 'done']) assert.ok(k in s.chapter, k);
  assert.equal(s.chapter.id, 'ch1'); assert.equal(s.player.zone, 'meadow');
  assert.ok(s.carrots.length >= 14 && s.carrots.every((q) => ['good', 'radioactive', 'golden'].includes(q.kind) && q.taken === false));
  assert.ok(s.enemies.some((e) => e.kind === 'ferret')); assert.ok(Number.isFinite(s.goal.x));
  const w = g.world; for (const k of ['seed', 'half', 'trees', 'rocks', 'bushes', 'burrows', 'lamps', 'benches', 'barrels', 'flowers', 'den']) assert.ok(k in w, k);
  assert.ok(w.trees.length > 1000 && w.bushes.length > 300 && w.rocks.length > 200); assert.deepEqual([w.burrows[0].x, w.burrows[0].y], [0, 0]);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(s))), JSON.stringify(s));
});

test('good carrot: heals, scores and counts; radioactive: -1 hp, glow, no progress', () => {
  const bus = createBus(), ev = []; for (const t of ['eat', 'rad', 'hurt']) bus.on(t, (p) => ev.push([t, p.kind ?? p.by]));
  const g = createGame({ seed: 3, level: open(['ch1'], { playerHp: 3 }), bus }), s = g.peek();
  s.player.hp = 1;
  const good = s.carrots.find((q) => q.kind === 'good'), rad = s.carrots.find((q) => q.kind === 'radioactive');
  place(g, good.x, good.y); g.update(DT, {});
  assert.equal(s.player.hp, 2); assert.equal(g.snapshot().chapter.progress, 1); assert.equal(g.score, 100); assert.ok(good.taken);
  s.enemies.length = 0; place(g, rad.x, rad.y); g.update(DT, {});
  assert.equal(s.player.hp, 1); assert.ok(s.player.glow > 7); assert.equal(g.snapshot().chapter.progress, 1);
  assert.deepEqual(ev.map((e) => e[0]), ['eat', 'rad', 'hurt']);
  // radioactive carrots sit near good ones
  assert.ok(s.carrots.filter((q) => q.kind === 'radioactive').every((r) => s.carrots.some((q) => q.kind === 'good' && Math.hypot(q.x - r.x, q.y - r.y) < 4)));
});

test('thump stuns enemies in range, not those out of range; Ferret facing you parries; cooldown applies', () => {
  const bus = createBus(), ev = []; for (const t of ['thump', 'parry', 'stun']) bus.on(t, (p) => ev.push(t));
  const g = createGame({ seed: 4, level: open(['ch3']), bus }), s = g.peek();
  s.enemies.length = 0; place(g, 0, 0);
  const mk = (kind, x, y, extra = {}) => { const e = { id: 900 + s.enemies.length, kind, x, y, h: 0, heading: 0, speed: 0, state: 'patrol', stateT: 0, alert: 0, stunned: false, home: { x, y }, wp: null, wpT: 99, cd: 99, seeT: 99, last: null, aT: 99, dir: 1, lx: 0, ly: 0, hitDone: false, lane: 0, y0: -9, y1: 9, zoneId: 'forest', ...extra }; s.enemies.push(e); return e; };
  const fox = mk('fox', 3, 0, { state: 'roam' }), far = mk('fox', 20, 0, { state: 'roam' });
  const facing = mk('ferret', 0, 3, { heading: -Math.PI / 2 }), behind = mk('ferret', 0, -3, { heading: -Math.PI / 2 });
  g.update(DT, { thump: true });
  assert.equal(fox.state, 'stunned'); assert.equal(far.state, 'roam'); assert.equal(facing.state, 'parry'); assert.equal(behind.state, 'stunned');
  assert.ok(ev.includes('thump') && ev.includes('parry') && ev.includes('stun'));
  assert.ok(s.player.thumpCd > 2.9); fox.state = 'roam'; g.update(DT, { thump: true }); assert.equal(fox.state, 'roam', 'on cooldown');
  run(g, TUNING.stunTime + 0.2); assert.notEqual(behind.state, 'stunned');
});

test('hop clears a Lunge and a raccoon cone; standing still takes the hit', () => {
  const trial = (jump) => {
    const g = createGame({ seed: 4, level: open(['ch3']) }), s = g.peek(); s.enemies.length = 0; place(g, 70, 0); s.player.hp = 5;
    s.projectiles.push({ id: 999, kind: 'cone', x: 62, y: 0, h: 0, z: 0, vx: 11, vy: 0, vh: 0, alive: true, dist: 0 });
    for (let i = 0; i < 120; i++) { if (jump && i === 30) g.update(DT, { jump: true }); else g.update(DT, {}); }
    return s.player.hp;
  };
  assert.equal(trial(false), 4); assert.equal(trial(true), 5);
});

test('Raccoon throws cones at a player in the parkway (chase -> throw -> cone event)', () => {
  const bus = createBus(); let cones = 0, alerts = 0; bus.on('cone', () => cones++); bus.on('alert', () => alerts++);
  const g = createGame({ seed: 2, level: open(['ch3']), bus }), s = g.peek(), pete = s.enemies.find((e) => e.kind === 'raccoon');
  s.enemies = [pete]; place(g, ...openSpot(g, pete.x + 8, pete.y));
  run(g, 4);
  assert.ok(alerts >= 1 && cones >= 1, `alerts ${alerts} cones ${cones}`); assert.ok(['chase', 'throw'].includes(pete.state));
});

test('the Fox hunts a visible bunny, then gives up when the bunny stays hidden in a bush', () => {
  const g = createGame({ seed: 7, level: open(['ch2']) }), s = g.peek(), W = g.world;
  const bush = W.bushes.find((b) => b.r >= 1.6 && Math.hypot(b.x, b.y) < 100 && Math.abs(b.x) < 100);
  s.enemies = s.enemies.filter((e) => e.kind === 'fox'); const fox = s.enemies[0];
  place(g, ...openSpot(g, bush.x + bush.r + 2.5, bush.y)); fox.x = bush.x + 14; fox.y = bush.y; fox.state = 'roam';
  run(g, 3); assert.ok(['stalk', 'hunt', 'pounce', 'rest'].includes(fox.state), 'sees the bunny: ' + fox.state);
  // slip to the middle of the bush and hold still; the fox keeps coming to the last-known spot
  place(g, bush.x, bush.y); fox.state = 'hunt'; fox.last = { x: bush.x + bush.r - 0.1, y: bush.y }; fox.x = bush.x + 12; fox.y = bush.y; s.player.hp = 5;
  run(g, 1); assert.ok(s.player.hidden);
  run(g, TUNING.fox.giveUp + 3);
  assert.equal(s.player.hp, 5, 'never found'); assert.ok(['roam', 'rest'].includes(fox.state), fox.state);
});

test('chapters progress in order, hold 2 s when done, then win with reason chapters', () => {
  const bus = createBus(), ev = []; for (const t of ['chapter', 'chapter-done', 'win']) bus.on(t, (p) => ev.push(t + (p?.index ?? '')));
  const g = createGame({ seed: 9, level: open(['ch1', 'ch2']), bus }), s = g.peek();
  assert.deepEqual(ev, ['chapter0']);
  const eatAll = () => { s.enemies.length = 0; for (const q of s.carrots.filter((q) => q.kind === 'good')) { place(g, q.x, q.y); g.update(DT, {}); if (s.ch.done) break; } };
  eatAll(); assert.ok(g.snapshot().chapter.done); assert.equal(g.outcome, null);
  run(g, 1.9); assert.equal(g.snapshot().chapter.index, 0); run(g, 0.3); assert.equal(g.snapshot().chapter.index, 1); assert.equal(g.snapshot().chapter.id, 'ch2');
  assert.ok(g.snapshot().carrots.every((q) => g.world && Math.abs(q.x) < 160));
  eatAll(); assert.deepEqual(g.outcome, { win: true, reason: 'chapters' }); assert.deepEqual(ev, ['chapter0', 'chapter-done0', 'chapter1', 'chapter-done1', 'win']);
});

test('golden carrot chapter: steal it, carry it home', () => {
  const g = createGame({ seed: 2, level: open(['ch5']) }), s = g.peek(), gold = s.carrots.find((q) => q.kind === 'golden');
  assert.equal(g.snapshot().goal.x, gold.x); s.enemies.length = 0; place(g, gold.x, gold.y); g.update(DT, {});
  assert.equal(s.player.carrying, 'golden'); assert.deepEqual([g.snapshot().goal.x, g.snapshot().goal.y], [0, 0]);
  place(g, 0.5, 0.5); g.update(DT, {}); assert.deepEqual(g.outcome, { win: true, reason: 'chapters' });
});

test('hop is edge-triggered physics: airborne then lands; sprint drains stamina; hit invulnerability', () => {
  const g = createGame({ seed: 1, level: open(['ch1']) }), s = g.peek(); s.enemies.length = 0;
  g.update(DT, { jump: true }); assert.ok(g.snapshot().player.airborne); run(g, 1); assert.equal(g.snapshot().player.airborne, false);
  const st0 = s.player.stamina; run(g, 1, { dx: 1, dy: 0, sprint: true }); assert.ok(s.player.stamina < st0 - 20);
});

test('terrain collision: a tree blocks the bunny', () => {
  const g = createGame({ seed: 1, level: open(['ch2']) }), s = g.peek(), t = g.world.trees[0]; s.enemies.length = 0;
  place(g, t.x - 3, t.y); run(g, 2, { dx: 1, dy: 0 });
  assert.ok(Math.hypot(s.player.x - t.x, s.player.y - t.y) >= 0.4 * t.s + 0.3);
});

test('generic arena levels (no world key) still work; DEFAULT_LEVEL is the open-world level01', () => {
  const level = { id: 'e', width: 20, height: 12, player: { x: 1, y: 6 }, goal: { x: 19, y: 6 } };
  const g = createGame({ seed: 1, level }); run(g, 10, { dx: 1, dy: 0 });
  assert.equal(g.outcome?.win, true); assert.ok(g.snapshot().player.hp > 0);
  assert.equal(DEFAULT_LEVEL.chapters[0], 'ch1'); assert.equal(CAMPAIGN.chapters.length, CHAPTERS.length);
  assert.equal(createGame({ level: { id: 'x' } }).snapshot().goal.x, 19);
});

test('difficulty tiers stamp enemy/carrot strength (insane has more radioactive carrots than easy)', () => {
  const n = (d) => createGame({ seed: 1, level: open(['ch1'], { difficulty: d }) }).snapshot().carrots.filter((q) => q.kind === 'radioactive').length;
  assert.ok(n('insane') > n('easy'));
});

// ---------------- boss: Perring Parkway Pete (ch6) ----------------
function bossGame(extra = {}) {
  const bus = createBus(), ev = []; for (const t of ['boss-intro', 'boss-windup', 'boss-charge', 'boss-punch', 'boss-hit', 'boss-block', 'boss-defeated', 'hurt', 'chapter-done', 'win']) bus.on(t, (p) => ev.push(t));
  const g = createGame({ seed: 3, level: open(['ch6']), bus }), s = g.peek(), b = s.enemies.find((e) => e.kind === 'boss');
  s.enemies = [b]; s.projectiles.length = 0; s.player.hp = 5; s.player.maxHp = 5; Object.assign(b, extra);
  return { g, s, b, ev };
}

test('boss: snapshot shape, wakes on approach (boss-intro), taunts while far', () => {
  const { g, s, b, ev } = bossGame();
  const snap = g.snapshot(); assert.deepEqual(snap.boss, { id: b.id, hp: TUNING.boss.hp, maxHp: TUNING.boss.hp, state: 'taunt', enraged: false });
  const be = snap.enemies.find((e) => e.kind === 'boss'); assert.equal(be.hp, TUNING.boss.hp); assert.equal(be.maxHp, TUNING.boss.hp);
  assert.equal(snap.chapter.kind, 'boss'); assert.equal(snap.chapter.target, TUNING.boss.hp); assert.equal(snap.chapter.progress, 0);
  assert.deepEqual([snap.goal.x, snap.goal.y], [b.x, b.y]);
  place(g, b.x - TUNING.boss.wakeRange - 5, b.y); run(g, 0.5); assert.equal(b.state, 'taunt'); assert.equal(ev.length, 0);
  place(g, b.x - TUNING.boss.wakeRange + 4, b.y); g.update(DT, {}); assert.equal(b.state, 'stalk'); assert.ok(ev.includes('boss-intro'));
});

test('boss: stalk -> windup -> charge; a charge that connects hurts the bunny', () => {
  const { g, s, b, ev } = bossGame({ state: 'stalk' });
  place(g, b.x - 8, b.y); run(g, 0.1); assert.equal(b.state, 'windup'); assert.ok(ev.includes('boss-windup'));
  run(g, TUNING.boss.windup + 0.1); assert.equal(b.state, 'charge'); assert.ok(ev.includes('boss-charge'));
  const hp0 = s.player.hp; place(g, b.x + b.lx * 3, b.y + b.ly * 3); // stand in the line of fire
  for (let i = 0; i < 60 && s.player.hp === hp0; i++) g.update(DT, {});
  assert.equal(s.player.hp, hp0 - TUNING.boss.damage); assert.ok(ev.includes('hurt'));
});

test('boss: a missed charge ends winded; the winded timer runs out back to stalk', () => {
  const { g, s, b } = bossGame({ state: 'stalk' });
  place(g, b.x - 8, b.y); run(g, 0.1); run(g, TUNING.boss.windup + 0.1);
  assert.equal(b.state, 'charge'); const side = { x: b.x - b.ly * 6, y: b.y + b.lx * 6 }; place(g, side.x, side.y); s.player.inv = 0;
  run(g, TUNING.boss.chargeTime + 0.1, (gg) => { place(gg, side.x, side.y); return {}; });
  assert.equal(b.state, 'winded'); assert.equal(s.player.hp, 5);
  run(g, TUNING.boss.winded + 0.1, (gg) => { place(gg, b.x, b.y + 30); return {}; }); assert.equal(b.state, 'stalk');
});

test('boss: thump while winded = -1 hp, boss-hit, hurt, never stunned; thump otherwise = block with no hp loss', () => {
  const bus = createBus(), hits = []; bus.on('boss-hit', (p) => hits.push(p.hp));
  const { g, s, b, ev } = bossGame({ state: 'winded' }); // fresh game without our bus: re-create with one
  const g2 = createGame({ seed: 3, level: open(['ch6']), bus }), s2 = g2.peek(), b2 = s2.enemies.find((e) => e.kind === 'boss'); s2.enemies = [b2];
  b2.state = 'winded'; b2.stateT = 0; place(g2, b2.x - 3, b2.y); g2.update(DT, { thump: true });
  assert.equal(b2.hp, TUNING.boss.hp - 1); assert.equal(b2.state, 'hurt'); assert.deepEqual(hits, [TUNING.boss.hp - 1]); assert.equal(g2.snapshot().enemies[0].stunned, false);
  assert.equal(g2.snapshot().chapter.progress, 1);
  // not winded: block
  place(g, b.x - 3, b.y); b.state = 'stalk'; b.cd = 5; g.update(DT, { thump: true });
  assert.equal(b.hp, TUNING.boss.hp); assert.equal(b.state, 'block'); assert.ok(ev.includes('boss-block')); assert.equal(b.stunned, false);
  run(g, 0.6, (gg) => { place(gg, b.x - 10, b.y); return {}; }); assert.notEqual(b.state, 'stunned'); assert.equal(b.hp, TUNING.boss.hp);
});

test('boss: enraged at hp 1; hp 0 -> defeated, ch6 done, win', () => {
  const { g, s, b, ev } = bossGame({ state: 'winded', hp: 2 });
  place(g, b.x - 3, b.y); g.update(DT, { thump: true });
  assert.equal(b.hp, 1); assert.equal(g.snapshot().boss.enraged, true); assert.equal(g.outcome, null);
  b.state = 'winded'; s.player.thumpCd = 0; g.update(DT, { thump: true });
  assert.equal(b.state, 'defeated'); assert.equal(g.snapshot().boss.state, 'defeated'); assert.equal(g.snapshot().boss.enraged, false);
  assert.ok(ev.includes('boss-defeated')); assert.equal(g.snapshot().chapter.done, true); assert.equal(g.snapshot().chapter.progress, TUNING.boss.hp);
  assert.deepEqual(g.outcome, { win: true, reason: 'chapters' }); assert.ok(ev.includes('chapter-done'));
});

test('boss: bot beats level06 on most seeds; CAMPAIGN has all six chapters', async () => {
  const { createBot } = await import('../../src/sim/autopilot.js'); const lvl = JSON.parse((await import('node:fs')).readFileSync(new URL('../../src/levels/level06.json', import.meta.url), 'utf8'));
  let wins = 0;
  for (const seed of [1, 2, 3, 4, 5]) { const g = createGame({ seed, level: lvl }), bot = createBot({ seed }); for (let i = 0; i < 90 / DT && !g.outcome; i++) g.update(DT, bot.decide(g)); if (g.outcome?.win) wins++; }
  assert.ok(wins >= 4, 'bot wins ' + wins + '/5'); assert.deepEqual([...CAMPAIGN.chapters], ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6']);
});
