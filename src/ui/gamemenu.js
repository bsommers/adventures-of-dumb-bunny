// Game-specific wiring for the generic start/pause menu (docs/MENU.md): options, controls, score provider, and the pure
// "apply settings to the running game" helpers. DOM-free except createGameMenu (which builds the menu overlay).
import { createStartMenu, DEFAULT_OPTIONS } from './startmenu.js';
import { extendSettings } from '../core/settings.js';
import { loadScores, recordScore, clearScores } from '../core/scores.js';
import { CAMPAIGN } from '../sim/game.js';

export const TITLE = 'The Adventures of Dumb Bunny';
export const TAGLINE = 'Eat the good carrots. Dodge the glowing ones. Steal the Golden Carrot!';
export const SCORE_KEY = 'campaign';
export const CHAPTER_COUNT = CAMPAIGN.chapters.length;
export const LOOK_BASE = 0.0058;   // camera rig sensitivity at lookSpeed 0.5

extendSettings({ quality: 'auto', lookSpeed: 0.5, invertY: false });

export const CONTROLS = [
  ['W A S D / Arrows', 'Move'], ['Mouse drag', 'Look around'], ['Mouse wheel', 'Zoom camera'], ['Shift', 'Sprint'],
  ['Space', 'Hop'], ['E or F', 'Thump'], ['M', 'Mute / unmute'], ['Esc or P', 'Pause'],
  ['Touch: left stick', 'Move'], ['Touch: drag right side', 'Look around'], ['HOP / THUMP / RUN', 'On-screen buttons'], ['Pause button (top right)', 'Pause'],
];

export const OPTIONS = [
  ...DEFAULT_OPTIONS,
  { type: 'choice', key: 'quality', label: 'Graphics', values: [['auto', 'Auto'], ['low', 'Low'], ['med', 'Medium'], ['high', 'High']] },
  { type: 'slider', key: 'lookSpeed', label: 'Camera sensitivity' },
  { type: 'toggle', key: 'invertY', label: 'Invert camera Y' },
];

/** Quality to render at: ?q= wins, then an explicit setting, else auto (adaptive; phones/tablets start low). */
export function resolveQuality(settings, params, coarse) {
  const q = params?.get?.('q');
  if (q) return { quality: q, adaptive: false };
  const s = settings?.quality;
  if (s === 'low' || s === 'med' || s === 'high') return { quality: s, adaptive: false };
  return { quality: coarse ? 'low' : 'med', adaptive: true };
}

/** Push settings into the live view: audio volumes, camera feel, graphics quality. Every part is optional (headless safe). */
export function applySettings(settings, view, { params, coarse = false } = {}) {
  if (!view) return;
  view.audio?.setVolumes?.({ master: settings.master, sfx: settings.sfx, music: settings.music, mute: settings.mute });
  if (view.rig) {
    view.rig.sensitivity = LOOK_BASE * (0.4 + 1.2 * (Number.isFinite(settings.lookSpeed) ? settings.lookSpeed : 0.5));
    view.rig.invertY = !!settings.invertY;
  }
  const { quality, adaptive } = resolveQuality(settings, params, coarse);
  view.adaptive = adaptive;
  if (view.ctx && quality !== view.quality) { view.quality = quality; view.ctx.setQuality?.(quality); }
}

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** Campaign leaderboard for the menu: entries carry a "Chapter reached" detail. */
export function scoreProvider(storage) {
  return {
    load: () => {
      const list = loadScores(storage)[SCORE_KEY] ?? [];
      return [{ title: 'Campaign', entries: list.map((e) => ({ ...e, detail: `Chapter ${Math.min(CHAPTER_COUNT, e.chapters ?? 1)}/${CHAPTER_COUNT}  ${clock(e.t)}` })) }];
    },
    clear: () => clearScores(storage),
  };
}

/** Record a finished campaign run. `chapters` = the chapter reached (1-based; a win counts all of them), capped at the campaign length. */
export function recordRun(outcome, snap, { storage, from = 0 } = {}) {
  const idx = snap?.chapter?.index ?? 0;
  const chapters = outcome?.win ? CHAPTER_COUNT : Math.min(CHAPTER_COUNT, from + idx + 1);
  return recordScore(SCORE_KEY, { score: snap?.score ?? 0, win: !!outcome?.win, t: snap?.t ?? 0, chapters }, storage);
}

/** Build the menu. Callbacks come from main.js; everything else (items, options, controls, scores) is fixed here. */
export const TITLE_ITEMS = ['play', 'controls', 'options', 'scores'];
export const PAUSE_ITEMS = ['resume', 'controls', 'options', 'quit'];   // Esc in-game: exactly these four
export function createGameMenu({ getSettings, setSettings, onPlay, onResume, onQuit, canResume, storage }) {
  const items = [...TITLE_ITEMS];   // same array the menu reads; canResume() runs first on every render, so it re-syncs the list
  const running = () => {
    const on = !!canResume();
    items.splice(0, items.length, ...(on ? PAUSE_ITEMS : TITLE_ITEMS));
    return on;
  };
  return createStartMenu({
    title: TITLE, tagline: TAGLINE, logo: 'assets/images/icon.svg',
    items,
    controls: CONTROLS, options: OPTIONS, scores: scoreProvider(storage),
    getSettings, onSettings: setSettings, onPlay, onResume, onQuit, canResume: running,
    onExit: typeof globalThis.__desktopExit === 'function' ? globalThis.__desktopExit : undefined,
  });
}
