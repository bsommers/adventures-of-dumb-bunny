import test from 'node:test';
import assert from 'node:assert/strict';
import { heartsModel, foxDanger, glowFraction, objectiveText, createHud } from '../../src/ui/hud.js';
import { toMap, enemiesNear, createMinimap } from '../../src/ui/minimap.js';
import { joyVector, createTouch } from '../../src/ui/touch.js';
import { tensionOf, createAudio, loadMuted, saveMuted } from '../../src/audio/audio.js';
import { melodyNote, stepSeconds } from '../../src/audio/music.js';
import { SFX, footstepSpec } from '../../src/audio/sfx.js';

test('hearts', () => {
  assert.deepEqual(heartsModel(3, 5), [true, true, true, false, false]);
  assert.deepEqual(heartsModel(-1, 2), [false, false]);
  assert.equal(heartsModel(9, 5).length, 5);
});
test('fox danger and glow', () => {
  assert.equal(foxDanger({ enemies: [{ kind: 'raccoon', state: 'chase', alert: 1 }] }), 0);
  assert.equal(foxDanger({ enemies: [{ kind: 'fox', state: 'hunt', alert: 0.2 }] }), 1);
  assert.equal(foxDanger({ enemies: [{ kind: 'fox', state: 'hunt', stunned: true }] }), 0);
  assert.equal(foxDanger(null), 0);
  assert.equal(glowFraction({ player: { glow: 99 } }), 1);
  assert.equal(glowFraction({ player: { glow: 0 } }), 0);
});
test('objective text', () => {
  assert.equal(objectiveText({ kind: 'carrots', progress: 3, target: 8 }), 'Carrots 3 / 8');
  assert.match(objectiveText({ kind: 'golden', progress: 0 }), /Golden/);
  assert.equal(objectiveText(null), '');
});
test('minimap math', () => {
  assert.deepEqual(toMap(0, 0, 100, 160), [50, 50]);
  assert.deepEqual(toMap(-160, 160, 100, 160), [0, 0]);
  const snap = { player: { x: 0, y: 0 }, enemies: [{ x: 10, y: 0 }, { x: 100, y: 0 }] };
  assert.equal(enemiesNear(snap).length, 1);
  assert.equal(createMinimap().canvas, null); // no DOM in Node: safe no-op
});
test('joystick', () => {
  assert.deepEqual(joyVector(0, 0, 0, 0), { dx: 0, dy: 0 });
  const v = joyVector(0, 0, 200, -200);
  assert.ok(Math.abs(Math.hypot(v.dx, v.dy) - 1) < 1e-9 && v.dx > 0 && v.dy > 0);
  const t = createTouch(null), i = t.input();
  assert.equal(i.jump, false);
});
test('audio helpers and headless safety', () => {
  assert.equal(tensionOf({ enemies: [{ kind: 'fox', state: 'stalk' }] }), 0.6);
  assert.equal(tensionOf({ enemies: [{ kind: 'fox', state: 'hunt' }] }), 1);
  const a = createAudio({ on() {} });
  a.unlock(); a.update({ player: { state: 'run' } }); a.setMuted(true);
  assert.equal(a.isMuted(), true);
  assert.equal(loadMuted({ getItem: () => '1' }), true);
  let saved; saveMuted(true, { setItem: (k, v) => { saved = v; } }); assert.equal(saved, '1');
  assert.ok(stepSeconds(1) < stepSeconds(0));
  assert.ok(Number.isFinite(melodyNote(3, true)));
  assert.ok(footstepSpec('marsh', true).interval < footstepSpec('marsh', false).interval);
});
test('every contract bus event has an sfx', () => {
  for (const e of ['hop', 'land', 'thump', 'parry', 'eat', 'rad', 'hurt', 'stun', 'cone', 'alert', 'fox-howl', 'hide', 'unhide', 'chapter', 'chapter-done', 'win', 'lose'])
    assert.equal(typeof SFX[e], 'function', e);
});
test('sfx run against a fake AudioContext', () => {
  const node = () => ({ connect() {}, start() {}, stop() {}, frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 },
    gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 }, Q: {}, getChannelData: () => new Float32Array(8) });
  const ctx = { currentTime: 0, sampleRate: 8000, createOscillator: node, createGain: node, createBiquadFilter: node, createBufferSource: node, createBuffer: node };
  for (const f of Object.values(SFX)) f(ctx, node(), { kind: 'golden' });
});
test('createHud needs DOM (exported only)', () => assert.equal(typeof createHud, 'function'));

test('createHud runs on a minimal fake DOM', () => {
  const mk = () => { const n = { children: [], style: {}, classList: { add() {}, remove() {}, toggle() {} }, className: '', hidden: false,
    append(...k) { this.children.push(...k); }, appendChild(k) { this.children.push(k); }, replaceChildren(...k) { this.children = k; },
    addEventListener() {}, querySelector: () => mk(), focus() {}, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }), setAttribute() {} }; return n; };
  globalThis.document = { createElement: mk, getElementById: () => null, body: mk() };
  try {
    const hud = createHud(mk());
    hud.update({ score: 3, player: { hp: 3, maxHp: 5, stamina: 50, glow: 2, state: 'run' }, enemies: [{ kind: 'fox', state: 'hunt', x: 1, y: 1 }],
      chapter: { index: 0, id: 'ch1', title: 'T', hint: 'h', kind: 'carrots', progress: 1, target: 8 }, goal: { x: 1, y: 1 } });
    let started = 0; hud.showTitle(() => { started++; });
    hud.showPause(true); assert.equal(hud.isPaused(), true); hud.showPause(false); assert.equal(hud.isPaused(), false);
    hud.showEnd({ win: true }, { score: 5 }, () => {}); hud.toast('hi');
    assert.equal(hud.touchInput().jump, false);
  } finally { delete globalThis.document; }
});

test('boss bar model + boss music tension', async () => {
  const { bossModel } = await import('../../src/ui/hud.js');
  assert.equal(bossModel({ boss: null }), null);
  const m = bossModel({ boss: { hp: 2, maxHp: 4, state: 'stalk', enraged: true } });
  assert.equal(m.pct, 0.5); assert.equal(m.enraged, true); assert.equal(m.defeated, false);
  assert.ok(tensionOf({ boss: { state: 'stalk' }, enemies: [] }) > 0.5);
  assert.equal(tensionOf({ boss: { state: 'defeated' }, enemies: [] }), 0);
});
