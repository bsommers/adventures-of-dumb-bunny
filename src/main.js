// Entry point / glue (owner: orchestrator; see ARCHITECTURE.md "main.js").
// Fixed-step sim at DT; the three.js renderer, HUD and audio are dynamic imports that only load when WebGL exists, so Node tests
// (test/system/botplay-contract.test.mjs) can import this file with a fake DOM and see the pure sim advance.
// Smoke convention (docs/BOTPLAY.md): ?autostart=1[&seed=N][&bot=1][&q=low|med|high][&chapter=N] starts at once; window.__game is published.
import { createBus } from './core/events.js';
import { DT } from './core/defs.js';
import { createGame, CAMPAIGN } from './sim/game.js';
import { createBot } from './sim/autopilot.js';
import { heightAt } from './sim/terrain.js';
import { loadSettings, saveSettings } from './core/settings.js';
import { createGameMenu, applySettings, recordRun, resolveQuality } from './ui/gamemenu.js';
import { isTouchDevice } from './ui/touch.js';

const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const autostart = params.get('autostart') === '1';
const seedParam = Number(params.get('seed'));
const botParam = params.get('bot') === '1';
const chapterParam = Math.trunc(Number(params.get('chapter')));   // ?chapter=6 jumps straight to that chapter (e.g. the boss)
const canvas = document.getElementById('game');
const hasGL = typeof window !== 'undefined' && typeof window.WebGLRenderingContext !== 'undefined';

const bus = createBus();
let game = null, bot = null, seed = 1, acc = 0, last = 0, started = false, fromChapter = 0;
let settings = loadSettings();
let menu = null;              // generic start/pause menu (docs/MENU.md); the menu doubles as the pause screen
let view = null;              // { ctx, world, chars, rig, hud, audio } once the browser layer has loaded
const keys = new Set();
const edges = { jump: false, thump: false };   // carried until a sim step consumes them (high-refresh frames may run 0 steps)

function publish(gm, sd) {
  const handle = { seed: sd, snapshot: () => gm.snapshot() };
  for (const k of ['t', 'ticks', 'outcome', 'score']) Object.defineProperty(handle, k, { get: () => gm[k], enumerable: true });
  window.__game = handle;
}

function startGame(opts = {}) {
  seed = Number.isFinite(opts.seed) && opts.seed > 0 ? opts.seed : (Date.now() % 100000) + 1;
  const from = chapterParam >= 1 && chapterParam <= CAMPAIGN.chapters.length ? chapterParam - 1 : 0;
  fromChapter = from;
  const level = from ? { ...CAMPAIGN, chapters: CAMPAIGN.chapters.slice(from), ...(from === CAMPAIGN.chapters.length - 1 ? { player: { x: 42, y: -6 } } : {}) } : CAMPAIGN;
  game = createGame({ seed, level, bus });
  bot = opts.bot ? createBot({ skill: 2, seed }) : null;
  acc = 0; started = true; endShown = false;
  view?.rig?.snap?.(); view?.hud?.hideScreen?.();
  publish(game, seed);
  menu?.refresh();
}

/** Back to the title: stop the run, keep the world rendered as a backdrop (the camera orbits it, see frame()). */
function resetToTitle() {
  game = null; bot = null; started = false; acc = 0; endShown = false;
  delete window.__game;
  view?.hud?.hideScreen?.(); view?.hud?.setActive?.(false); view?.rig?.snap?.();
  menu?.refresh();
}

function applyAll() { applySettings(settings, view, { params, coarse: isTouchDevice() }); }
function setSettings(s) { settings = s; saveSettings(s); applyAll(); }

function makeMenu() {
  return createGameMenu({
    getSettings: () => settings, setSettings,
    onPlay: () => { view?.audio?.unlock?.(); startGame({ bot: botParam }); menu.close(true); },
    onResume: () => {},
    onQuit: resetToTitle,
    canResume: () => started && !!game && !game.outcome,
  });
}

// ---- input ----
const down = (k) => keys.has(k);
function input() {
  if (bot) return bot.decide(game);
  let f = (down('w') || down('arrowup') ? 1 : 0) - (down('s') || down('arrowdown') ? 1 : 0);
  let r = (down('d') || down('arrowright') ? 1 : 0) - (down('a') || down('arrowleft') ? 1 : 0);
  let sprint = down('shift'), jump = edges.jump, thump = edges.thump;
  const t = view?.hud?.touchInput?.();
  if (t) { if (t.dx || t.dy) { r = t.dx; f = -t.dy; } sprint ||= !!t.sprint; jump ||= !!t.jump; thump ||= !!t.thump; }
  const yaw = view?.rig?.yaw ?? Math.PI / 2;               // camera forward heading in the sim plane
  const cx = Math.cos(yaw), cy = Math.sin(yaw);
  let dx = f * cx + r * cy, dy = f * cy - r * cx;
  const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
  return { dx, dy, jump, sprint, thump };
}
function consumeEdges() { edges.jump = false; edges.thump = false; }

if (typeof addEventListener === 'function') {
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (menu) {
      if (menu.handleKey(e)) { e.preventDefault?.(); return; }             // Esc: pause / back / resume; arrows move menu focus
      if (k === 'p' && started && !e.repeat) { menu.toggle(); return; }
      if (menu.isOpen) { view?.audio?.unlock?.(); return; }                // typing in the menu: Space/Enter must keep their default
    }
    if (!keys.has(k)) {
      if (k === ' ') edges.jump = true;
      if (k === 'e' || k === 'f') edges.thump = true;
      if (k === 'm') { setSettings({ ...settings, mute: !settings.mute }); view?.hud?.toast?.(settings.mute ? 'Sound off' : 'Sound on', 1200); }
    }
    keys.add(k);
    view?.audio?.unlock?.();
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault?.();
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  // iOS only lets audio start inside touchend/click, so unlock on those too (unlock is idempotent)
  for (const t of ['pointerdown', 'touchend', 'click']) addEventListener(t, () => view?.audio?.unlock?.(), { passive: true });
}

// ---- loop ----
let endShown = false, idleSnap = null, fpsAcc = 0, fpsN = 0, lowStreak = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const paused = !!menu?.isOpen;
  const real = last ? Math.min(0.1, (now - last) / 1000) : DT;
  last = now;
  if (game && started && !paused && !game.outcome) {
    acc += real;
    while (acc >= DT) { game.update(DT, input()); consumeEdges(); acc -= DT; }
  }
  if (game?.outcome && !endShown) finishRun();
  if (!view) return;
  view.hud.suppressTouch?.(paused);
  const snap = game ? game.snapshot() : null;
  if (!snap && idleSnap) {                       // title / after quit: the world stays up and the camera slowly orbits the meadow
    view.rig.yaw += real * 0.1;
    updateCamera(idleSnap, real); view.chars.update(real, idleSnap);
  }
  if (snap) {
    updateCamera(snap, real);
    view.occl?.update(real, snap.player);
    view.ctx.setShadowTarget?.(snap.player.x, snap.player.h, snap.player.y);
    view.chars.update(real, snap);
    view.hud.update(snap, game.world);
    view.audio?.update?.(snap, real);
  }
  view.world.update(real, snap, view.ctx.camera);
  view.ctx.render();
  adaptQuality(real);
}

function finishRun() {
  endShown = true;
  const snap = game.snapshot();
  try { recordRun(game.outcome, snap, { from: fromChapter }); } catch { /* storage unavailable */ }
  menu?.refresh();
  view?.hud.showEnd(game.outcome, snap, () => startGame({ seed: seed + 1, bot: botParam }), () => { resetToTitle(); menu?.open('main'); });
}

// Boss framing: while Perring Parkway Pete is up and within 30 m the camera pulls back 3 m, flattens its pitch and aims a bit higher,
// so both the bunny and the 1.9 m boss stay in frame. Eased over ~0.5 s; the player's own zoom/pitch are restored after the update.
let bossMix = 0;
const camTarget = { x: 0, y: 0, h: 0 };
function updateCamera(snap, dt) {
  const p = snap.player, rig = view.rig, b = snap.boss && snap.boss.state !== 'defeated' ? snap.enemies.find((e) => e.id === snap.boss.id) : null;
  bossMix += ((b && Math.hypot(b.x - p.x, b.y - p.y) < 30 ? 1 : 0) - bossMix) * Math.min(1, dt * 4);
  camTarget.x = p.x; camTarget.y = p.y; camTarget.h = p.h + 0.5 * bossMix;
  const d0 = rig.dist, p0 = rig.pitch;
  rig.dist = d0 + 3 * bossMix; rig.pitch = p0 + (Math.min(p0, 0.2) - p0) * bossMix;
  rig.update(dt, camTarget, heightAt);
  rig.dist = d0; rig.pitch = p0;
}

// Adaptive quality: if the frame rate stays under 40 fps for ~4 s, step quality down once per level.
function adaptQuality(real) {
  if (!view.adaptive) return;
  fpsAcc += real; fpsN++;
  if (fpsAcc < 1) return;
  const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
  lowStreak = fps < 40 ? lowStreak + 1 : 0;
  if (lowStreak >= 4 && view.quality !== 'low') {
    view.quality = view.quality === 'high' ? 'med' : 'low'; lowStreak = 0;
    view.ctx.setQuality(view.quality); view.hud.toast?.(`Graphics: ${view.quality}`, 1500);
  }
}

async function bootBrowser() {
  const quality = resolveQuality(settings, params, isTouchDevice()).quality;
  const [{ createScene }, { buildWorld }, { createCameraRig }, { createCharacters }, { createHud }, audioMod] = await Promise.all([
    import('./render/scene.js'), import('./render/world.js'), import('./render/camera.js'), import('./render/characters.js'),
    import('./ui/hud.js'), import('./audio/audio.js').catch(() => null)]);
  const { createOcclusion } = await import('./render/occlusion.js');
  const ctx = createScene(canvas, { quality });
  const resize = () => ctx.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250));
  globalThis.visualViewport?.addEventListener?.('resize', resize); resize();
  const hud = createHud(document.getElementById('hud'));
  const idle = game ? null : createGame({ seed: 1, level: CAMPAIGN });
  const worldData = (game ?? idle).world;
  const world = buildWorld(ctx, worldData);
  const rig = createCameraRig(ctx.camera, canvas);
  const chars = await createCharacters(ctx, { modelUrl: 'assets/models/dumb_bunny_repaired.glb' });
  const audio = audioMod?.createAudio ? audioMod.createAudio(bus) : null;
  view = { ctx, world, rig, chars, hud, audio, quality, adaptive: false, occl: world.group ? createOcclusion(ctx.camera, world.group) : null };
  window.__view = view;
  idleSnap = idle ? idle.snapshot() : createGame({ seed: 1, level: CAMPAIGN }).snapshot();
  applyAll();
  if (!menu) menu = makeMenu();                  // ?autostart=1 skips the title but still gets Esc/P pause + the pause button
  menu.refresh();
}

if (autostart) startGame({ seed: seedParam, bot: botParam });
else if (typeof document !== 'undefined' && document.body) { menu = makeMenu(); menu.open('main'); }
if (hasGL && canvas) bootBrowser().catch((e) => { console.error('boot failed', e); document.body.insertAdjacentHTML?.('beforeend', `<pre class="boot-error">${String(e?.stack || e)}</pre>`); });
requestAnimationFrame(frame);
