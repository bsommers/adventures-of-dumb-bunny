import test from 'node:test';
import assert from 'node:assert/strict';
import { applySettings, resolveQuality, scoreProvider, recordRun, OPTIONS, CONTROLS, LOOK_BASE } from '../../src/ui/gamemenu.js';
import { createAudio } from '../../src/audio/audio.js';
import { createCameraRig } from '../../src/render/camera.js';
import { loadSettings, saveSettings, sanitizeSettings } from '../../src/core/settings.js';
import { isTouchDevice } from '../../src/ui/touch.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

function fakeAudioContext() {
  const gains = [];
  const node = () => ({ connect() {}, start() {}, stop() {}, frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 },
    gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(v) { this.value = v; } }, Q: {} });
  const ctx = { currentTime: 0, sampleRate: 8000, state: 'running', destination: {}, createOscillator: node, createBiquadFilter: node,
    createGain: () => { const g = node(); gains.push(g); return g; }, resume() {} };
  return { ctx, gains };
}

test('options include the game keys', () => {
  const keys = OPTIONS.map((o) => o.key);
  for (const k of ['mute', 'master', 'sfx', 'music', 'quality', 'lookSpeed', 'invertY']) assert.ok(keys.includes(k), k);
  assert.ok(CONTROLS.some(([a]) => /Touch/.test(a)));
});

test('volume options reach separate sfx/music gain nodes under a master gain; mute zeroes the master', () => {
  const { ctx, gains } = fakeAudioContext();
  let a; const saved = globalThis.AudioContext, store = globalThis.localStorage; globalThis.AudioContext = function () { return ctx; }; globalThis.localStorage = mem();
  try {
    a = createAudio({ on() {} });
    a.setVolumes({ master: 0.5, sfx: 0.25, music: 0.1, mute: false });   // before the context exists: remembered
    a.unlock();
    const [master, sfx, music] = gains;
    assert.equal(master.gain.value, 0.5); assert.equal(sfx.gain.value, 0.25); assert.equal(music.gain.value, 0.1);
    a.setVolumes({ sfx: 1 }); assert.equal(sfx.gain.value, 1); assert.equal(music.gain.value, 0.1);
    applySettings({ master: 0.9, sfx: 0.5, music: 0.2, mute: true }, { audio: a });
    assert.equal(master.gain.value, 0); assert.equal(a.isMuted(), true);
    applySettings({ master: 0.9, sfx: 0.5, music: 0.2, mute: false }, { audio: a });
    assert.equal(master.gain.value, 0.9); assert.deepEqual(a.volumes(), { master: 0.9, sfx: 0.5, music: 0.2, mute: false });
  } finally { a?.dispose(); globalThis.AudioContext = saved; globalThis.localStorage = store; if (!saved) delete globalThis.AudioContext; }
});

test('applySettings drives camera sensitivity/invert and quality (?q= wins, auto adapts)', () => {
  const rig = createCameraRig({ position: { set() {} }, lookAt() {} }, null);
  const set = []; const view = { rig, ctx: { setQuality: (q) => set.push(q) }, quality: 'med' };
  applySettings({ lookSpeed: 1, invertY: true, quality: 'high' }, view, { params: new URLSearchParams('') });
  assert.ok(Math.abs(rig.sensitivity - LOOK_BASE * 1.6) < 1e-12); assert.equal(rig.invertY, true);
  assert.deepEqual(set, ['high']); assert.equal(view.adaptive, false);
  applySettings({ lookSpeed: 0.5, quality: 'low' }, view, { params: new URLSearchParams('q=high') });
  assert.equal(view.quality, 'high'); assert.equal(view.adaptive, false);
  applySettings({ quality: 'auto' }, view, { params: new URLSearchParams(''), coarse: true });
  assert.equal(view.quality, 'low'); assert.equal(view.adaptive, true);
  assert.deepEqual(resolveQuality({ quality: 'auto' }, new URLSearchParams(''), false), { quality: 'med', adaptive: true });
});

test('invert Y flips the pitch response to a drag', () => {
  const handlers = {}; const el = { addEventListener: (t, f) => { handlers[t] = f; }, clientWidth: 800 };
  const rig = createCameraRig({ position: { set() {} }, lookAt() {} }, el);
  const p0 = rig.pitch; handlers.pointerdown({ pointerId: 1, clientX: 600, clientY: 100, pointerType: 'mouse' });
  handlers.pointermove({ pointerId: 1, clientX: 600, clientY: 110 }); const down = rig.pitch - p0;
  rig.invertY = true; handlers.pointermove({ pointerId: 1, clientX: 600, clientY: 120 });
  assert.ok(down > 0 && rig.pitch < p0 + down);
});

test('new settings keys default and persist', () => {
  const s = sanitizeSettings(null);
  assert.equal(s.quality, 'auto'); assert.equal(s.lookSpeed, 0.5); assert.equal(s.invertY, false);
  const st = mem(); saveSettings({ ...s, quality: 'low', lookSpeed: 0.8, invertY: true }, st);
  const l = loadSettings(st); assert.equal(l.quality, 'low'); assert.equal(l.lookSpeed, 0.8); assert.equal(l.invertY, true);
});

test('recordRun stores a campaign score; provider shows the chapter reached', () => {
  const st = mem();
  recordRun({ win: false }, { score: 120, t: 75, chapter: { index: 2 } }, { storage: st });
  recordRun({ win: true }, { score: 900, t: 600, chapter: { index: 5 } }, { storage: st });
  const [g] = scoreProvider(st).load();
  assert.equal(g.title, 'Campaign'); assert.equal(g.entries[0].score, 900); assert.equal(g.entries[0].win, true);
  assert.match(g.entries[0].detail, /Chapter 6\/6/); assert.match(g.entries[1].detail, /Chapter 3\/6\s+1:15/);
  scoreProvider(st).clear(); assert.deepEqual(scoreProvider(st).load()[0].entries, []);
});

test('touch UI: ?touch=1, coarse pointers and touch events enable it; plain desktop does not', () => {
  assert.equal(isTouchDevice({ location: { search: '?touch=1' } }), true);
  assert.equal(isTouchDevice({ matchMedia: (q) => ({ matches: q.includes('coarse') }) }), true);
  assert.equal(isTouchDevice({ ontouchstart: null }), true);
  assert.equal(isTouchDevice({ navigator: { maxTouchPoints: 5 } }), true);   // iPad
  assert.equal(isTouchDevice({ matchMedia: () => ({ matches: false }), navigator: { maxTouchPoints: 0 } }), false);
});
