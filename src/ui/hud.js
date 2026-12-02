// HUD + title/end/pause screens. DOM only; no three.js. See ARCHITECTURE.md "UI / audio contract".
import { TUNING } from '../core/defs.js';
import { createMinimap } from './minimap.js';
import { createTouch } from './touch.js';

// ---- pure helpers (unit-tested in Node) ----
export function heartsModel(hp, maxHp) {
  const n = Math.max(0, Math.round(maxHp ?? 0)), h = Math.max(0, Math.min(n, Math.ceil(hp ?? 0)));
  return Array.from({ length: n }, (_, i) => i < h);
}
/** 0..1: how threatened we are by the most alert fox (hunting/pouncing = 1). */
export function foxDanger(snap) {
  let d = 0;
  for (const e of snap?.enemies ?? []) {
    if (e.kind !== 'fox' || e.stunned) continue;
    const v = e.state === 'hunt' || e.state === 'pounce' ? 1 : e.state === 'stalk' ? Math.max(0.5, e.alert ?? 0) : (e.alert ?? 0) * 0.5;
    if (v > d) d = v;
  }
  return Math.max(0, Math.min(1, d));
}
export function glowFraction(snap) {
  return Math.max(0, Math.min(1, (snap?.player?.glow ?? 0) / TUNING.glowTime));
}
export function objectiveText(ch) {
  if (!ch) return '';
  if (ch.kind === 'carrots') return `Carrots ${Math.min(ch.progress ?? 0, ch.target ?? 0)} / ${ch.target ?? 0}`;
  if (ch.kind === 'golden') return ch.progress ? 'Run home with the Golden Carrot!' : 'Steal the Golden Carrot!';
  if (ch.kind === 'reach') return 'Reach the marker';
  return ch.hint ?? '';
}

/** Boss bar model from snap.boss: { hp, maxHp, pct 0..1, enraged, defeated } or null. */
export function bossModel(snap) {
  const b = snap?.boss; if (!b) return null;
  const maxHp = Math.max(1, b.maxHp ?? 1), hp = Math.max(0, Math.min(maxHp, b.hp ?? 0));
  return { hp, maxHp, pct: hp / maxHp, enraged: !!b.enraged, defeated: b.state === 'defeated' || hp <= 0 };
}

export const STORY = 'Dumb Bunny just wants breakfast. But the carrots in Mowed Meadow have gone radioactive and glow green, ' +
  'and nobody wants a glowing bunny. Fencing ferrets lunge from the bushes, the Parkway raccoon gang pelts you with ' +
  'traffic cones, the Fox is hunting you across the whole map, and a road-rage rat named Perring Parkway Pete is waiting at the end. Eat the good carrots, dodge the glowing ones, and steal the Golden Carrot!';
const CONTROLS = [
  ['Move', 'WASD / Arrows / left stick'], ['Sprint', 'Shift / RUN'], ['Hop', 'Space / HOP'],
  ['Thump', 'E or F / THUMP'], ['Mute', 'M'], ['Pause', 'P or Esc'],
];

function h(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

export function createHud(root) {
  root = root ?? document.getElementById('hud') ?? document.body;
  root.classList.add('dbhud', 'idle');   // 'idle' hides the in-game HUD until a run is shown (title / after quit)
  const top = h('div', 'hud-top'), left = h('div', 'hud-left'), right = h('div', 'hud-right');
  const hearts = h('div', 'hearts');
  const stamWrap = h('div', 'bar stam'), stamFill = h('div', 'fill'); stamWrap.append(stamFill);
  const glowWrap = h('div', 'bar glowbar'), glowFill = h('div', 'fill'); glowWrap.append(glowFill, h('span', 'lbl', 'GLOWING!'));
  glowWrap.hidden = true;
  left.append(hearts, stamWrap, glowWrap);
  const carrot = h('div', 'carrotc', ''), hint = h('div', 'hint', ''), score = h('div', 'score', '');
  const danger = h('div', 'bar danger'), dFill = h('div', 'fill'); danger.append(dFill, h('span', 'lbl', 'FOX'));
  const mini = createMinimap(140);
  const miniWrap = h('div', 'mini'); if (mini.canvas) miniWrap.append(mini.canvas);
  right.append(miniWrap, danger);
  const mid = h('div', 'hud-mid'); mid.append(carrot, hint, score);
  top.append(left, mid, right);
  const banner = h('div', 'banner'), toastEl = h('div', 'toast'), vignette = h('div', 'vignette');
  const touch = createTouch(root);
  const muteBtn = h('button', 'mutebtn', ''); muteBtn.type = 'button'; muteBtn.hidden = true;
  const screen = h('div', 'screen'); screen.hidden = true;
  const bossBar = h('div', 'bossbar'), bossName = h('div', 'bossname', 'PERRING PARKWAY PETE'), bossTag = h('span', 'bosstag', 'ENRAGED');
  const bossPips = h('div', 'bosspips'); bossBar.append(bossName, bossPips); bossName.append(bossTag); bossBar.hidden = true;
  let bossKey = '', bossHp = -1;
  root.append(vignette, top, bossBar, banner, toastEl, muteBtn, screen);

  let paused = false, lastChapter = null, bannerT = 0, toastT = 0, doneShown = -1, heartKey = '';

  function toast(text, ms = 2200) {
    toastEl.textContent = text; toastEl.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), ms);
  }
  function showBanner(ch) {
    banner.replaceChildren(h('div', 'b1', `Chapter ${ch.index + 1}`), h('div', 'b2', ch.title ?? ''), h('div', 'b3', ch.hint ?? ''));
    banner.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => banner.classList.remove('show'), 4200);
  }
  function setActive(on) { root.classList.toggle('idle', !on); }
  function update(snap) {
    const p = snap?.player; if (!p) return;
    setActive(true);
    const hm = heartsModel(p.hp, p.maxHp), key = hm.map(Number).join('');
    if (key !== heartKey) {
      heartKey = key;
      hearts.replaceChildren(...hm.map((on) => h('span', on ? 'heart' : 'heart empty', on ? '❤' : '♡')));
    }
    stamFill.style.width = `${Math.max(0, Math.min(100, (p.stamina / TUNING.staminaMax) * 100))}%`;
    const g = glowFraction(snap); glowWrap.hidden = g <= 0; glowFill.style.width = `${g * 100}%`;
    vignette.classList.toggle('glow', g > 0); vignette.classList.toggle('hurt', p.state === 'hurt');
    const ch = snap.chapter;
    carrot.textContent = `🥕 ${objectiveText(ch)}`;
    hint.textContent = ch?.hint ?? '';
    score.textContent = `Score ${snap.score ?? 0}`;
    if (ch && lastChapter !== ch.id) { lastChapter = ch.id; doneShown = -1; showBanner(ch); }
    if (ch?.done && doneShown !== ch.index) { doneShown = ch.index; toast('Chapter complete! Nice hopping!'); }
    const d = foxDanger(snap); dFill.style.width = `${d * 100}%`; danger.classList.toggle('hot', d >= 0.99); danger.style.opacity = d > 0 ? 1 : 0.35;
    const bm = bossModel(snap); bossBar.hidden = !bm;
    if (bm) {
      const key = `${bm.maxHp}`;
      if (key !== bossKey) { bossKey = key; bossPips.replaceChildren(...Array.from({ length: bm.maxHp }, () => h('span', 'pip'))); }
      [...bossPips.children].forEach((n, i) => n.classList.toggle('empty', i >= bm.hp));
      bossTag.hidden = !bm.enraged; bossBar.classList.toggle('enraged', bm.enraged); bossBar.classList.toggle('defeated', bm.defeated);
      if (bossHp >= 0 && bm.hp < bossHp) { bossBar.classList.remove('hit'); void bossBar.offsetWidth; bossBar.classList.add('hit'); }
      bossHp = bm.hp;
    } else bossHp = -1;
    mini.draw(snap);
  }
  function overlay(cls, ...kids) {
    screen.className = `screen ${cls}`; screen.hidden = false;
    const card = h('div', 'card'); card.append(...kids); screen.replaceChildren(card);
  }
  function btn(label, fn, cls = 'big') {
    const b = h('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b;
  }
  function hide() { screen.hidden = true; screen.replaceChildren(); }
  /** Legacy title card (the game now opens the generic menu instead; kept for the harness pages). */
  function showTitle(onStart) {
    const rows = CONTROLS.map(([a, b2]) => { const r = h('div', 'crow'); r.append(h('b', null, a), h('span', null, b2)); return r; });
    const ctl = h('div', 'controls'); ctl.append(...rows);
    const start = btn('Start!', () => { hide(); onStart?.(); });
    overlay('title', h('h1', null, 'The Adventures of Dumb Bunny'), h('p', 'story', STORY), ctl, start);
    start.focus?.();
  }
  function showEnd(outcome, snap, onRestart, onMenu) {
    const win = !!outcome?.win;
    overlay(win ? 'end win' : 'end lose', h('h1', null, win ? 'You did it, Dumb Bunny!' : 'Oh no, Dumb Bunny!'),
      h('p', 'story', win ? 'Breakfast is saved (and you only glowed a little).' : 'The meadow got a bit too exciting. Shake it off and try again!'),
      h('div', 'finalscore', `Score ${snap?.score ?? 0}`), btn('Play again', () => { hide(); onRestart?.(); }),
      ...(onMenu ? [btn('Main menu', () => { hide(); onMenu(); }, 'big alt')] : []));
  }
  function showPause(open, onResume) {
    paused = !!open;
    if (!open) { hide(); return; }
    overlay('pause', h('h1', null, 'Paused'), btn('Resume', () => { showPause(false); onResume?.(); }));
  }
  return { update, toast, showTitle, showEnd, showPause, hideScreen: hide, setActive, isPaused: () => paused, touchInput: () => touch.input(), suppressTouch: (on) => touch.suppress?.(on),
    setMuteButton(muted, onToggle) { muteBtn.hidden = false; muteBtn.textContent = muted ? '🔇' : '🔊'; muteBtn.onclick = onToggle; } };
}
