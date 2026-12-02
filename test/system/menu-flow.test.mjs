// main.js wired to the generic menu, headless (no WebGL): title menu, Esc pause freezing the sim, quit to title, score on end.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = path.join(fileURLToPath(new URL('../../', import.meta.url)), 'src');

class N {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.handlers = {}; this.textContent = ''; this.className = ''; this.hidden = false; this.style = {}; }
  append(...k) { this.children.push(...k); }
  appendChild(k) { this.children.push(k); return k; }
  replaceChildren(...k) { this.children = k; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(t, f) { (this.handlers[t] ??= []).push(f); }
  focus() { globalThis.document.activeElement = this; }
  click() { for (const f of this.handlers.click ?? []) f({ target: this }); }
  walk(out = []) { out.push(this); for (const c of this.children) c.walk(out); return out; }
  querySelectorAll(sel) { const t = sel.split(',').map((x) => x.trim()); return this.walk().filter((n) => n !== this && (t.includes(n.tag) || t.some((x) => x.startsWith('.') && n.className.split(' ').includes(x.slice(1))))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
}
const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

const body = new N('body'), listeners = {};
let raf = null, now = 0;
Object.assign(globalThis, {
  window: globalThis, location: { search: '?bot=1&chapter=6&seed=5' }, localStorage: mem(),
  addEventListener: (t, f) => { (listeners[t] ??= []).push(f); }, requestAnimationFrame: (f) => { raf = f; },
  document: { body, activeElement: null, createElement: (t) => new N(t), getElementById: () => ({ width: 960, height: 540 }) },
});
const key = (k) => { const e = { key: k, prevented: false, preventDefault() { this.prevented = true; } }; for (const f of listeners.keydown ?? []) f(e); for (const f of listeners.keyup ?? []) f(e); return e; };
const frames = (n, dt = 16.7) => { for (let i = 0; i < n; i++) { now += dt; const f = raf; raf = null; f(now); } };
const button = (label) => body.walk().find((n) => n.tag === 'button' && n.textContent === label && !n.hidden);
const labels = () => body.walk().filter((n) => n.tag === 'button' && !n.hidden && n.id !== 'menu-pause').map((n) => n.textContent);
const menuRoot = () => body.walk().find((n) => n.attrs.role === 'dialog');

await import(pathToFileURL(path.join(SRC, 'main.js')).href);

test('menu opens on the title view with the campaign items', () => {
  assert.equal(menuRoot().hidden, false);
  assert.deepEqual(labels(), ['Play', 'Controls', 'Options', 'Top Scores']);
  assert.equal(globalThis.__game, undefined, 'no run before Play');
  frames(5);
  assert.equal(globalThis.__game, undefined);
});

test('Play starts the campaign; Esc pauses and the sim t is frozen while the menu is open', () => {
  button('Play').click();
  assert.ok(globalThis.__game); assert.equal(menuRoot().hidden, true);
  frames(20); const t1 = globalThis.__game.t; assert.ok(t1 > 0);
  const e = key('Escape');
  assert.equal(e.prevented, true); assert.equal(menuRoot().hidden, false);
  assert.deepEqual(labels(), ['Resume', 'Controls', 'Options', 'Exit to Main Menu']);
  frames(30); assert.equal(globalThis.__game.t, t1, 'sim must not advance while the menu is open');
  key('Escape'); assert.equal(menuRoot().hidden, true);
  frames(20); assert.ok(globalThis.__game.t > t1);
});

test('P toggles pause too, Space in the menu is not swallowed', () => {
  key('p'); assert.equal(menuRoot().hidden, false);
  const sp = key(' '); assert.equal(sp.prevented, false);
  key('P'); assert.equal(menuRoot().hidden, true);
});

test('options persist to storage', () => {
  key('Escape'); button('Options').click();
  const muteBtn = body.walk().find((n) => n.attrs['aria-label'] === 'Mute all');
  muteBtn.click();
  assert.equal(JSON.parse(localStorage.getItem('the-adventures-of-dumb-bunny.settings')).mute, true);
  const inv = body.walk().find((n) => n.attrs['aria-label'] === 'Invert camera Y'); inv.click();
  assert.equal(JSON.parse(localStorage.getItem('the-adventures-of-dumb-bunny.settings')).invertY, true);
  key('Escape'); key('Escape'); assert.equal(menuRoot().hidden, true);
});

test('M toggles and persists mute', () => {
  key('m');
  assert.equal(JSON.parse(localStorage.getItem('the-adventures-of-dumb-bunny.settings')).mute, false);
});

test('Quit confirms, then returns to the title and clears the run', () => {
  key('Escape'); button('Exit to Main Menu').click(); button('Exit to Main Menu').click();
  assert.equal(menuRoot().hidden, false);
  assert.deepEqual(labels(), ['Play', 'Controls', 'Options', 'Top Scores']);
  assert.equal(globalThis.__game, undefined);
});

test('a finished run records a campaign score with the chapter reached', () => {
  button('Play').click();
  for (let i = 0; i < 4000 && !JSON.parse(localStorage.getItem('the-adventures-of-dumb-bunny.scores') ?? '{}').campaign; i++) frames(1, 100);
  const list = JSON.parse(localStorage.getItem('the-adventures-of-dumb-bunny.scores') ?? '{}').campaign;
  assert.ok(list?.length === 1, 'score recorded once');
  assert.equal(typeof list[0].score, 'number'); assert.ok(list[0].chapters >= 1);
  frames(10); assert.equal(JSON.parse(localStorage.getItem('the-adventures-of-dumb-bunny.scores')).campaign.length, 1, 'not recorded twice');
  key('Escape'); assert.equal(menuRoot().hidden, true, 'no pause after the run ended (end card owns the screen)');
});
