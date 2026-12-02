// Procedural WebAudio: pastoral music loop that tenses when a fox hunts, sfx per bus event, zone footsteps. No audio files.
import { createMusic } from './music.js';
import { SFX, footstepSpec, playStep } from './sfx.js';

const KEY = 'dumbbunny.muted';
export function loadMuted(storage = globalThis.localStorage) {
  try { return storage?.getItem(KEY) === '1'; } catch { return false; }
}
export function saveMuted(m, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, m ? '1' : '0'); } catch { /* private mode */ }
}
/** 0..1 music tension from a snapshot: any hunting/pouncing fox = 1, stalking = 0.6. */
export function tensionOf(snap) {
  let t = snap?.boss && snap.boss.state !== 'defeated' ? 0.85 : 0;
  for (const e of snap?.enemies ?? []) {
    if (e.kind !== 'fox' || e.stunned) continue;
    t = Math.max(t, e.state === 'hunt' || e.state === 'pounce' ? 1 : e.state === 'stalk' ? 0.6 : 0);
  }
  return t;
}

export function createAudio(bus) {
  let muted = loadMuted(), ctx = null, master = null, music = null, tension = 0, stepT = 0, lastSnap = null;
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  function ensure() {
    if (ctx || !AC) return ctx;
    try {
      ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
      music = createMusic(ctx, master);
    } catch { ctx = null; }
    return ctx;
  }
  function play(name, payload) {
    if (!ctx || muted) return;
    try { SFX[name]?.(ctx, master, payload); } catch { /* never let audio break the game */ }
  }
  const offs = [];
  for (const name of Object.keys(SFX)) offs.push(bus?.on?.(name, (p) => play(name, p)));
  function unlock() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume?.();
    music?.start();
  }
  function setMuted(b) {
    muted = !!b; saveMuted(muted);
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
  }
  function update(snap, dt = 1 / 60) {
    lastSnap = snap;
    if (!ctx || !snap?.player) return;
    tension += (tensionOf(snap) - tension) * Math.min(1, dt * 1.5);
    music?.setTension(tension);
    const p = snap.player;
    const moving = (p.state === 'run' || p.state === 'sprint') && !p.airborne;
    if (moving && !muted) {
      stepT -= dt;
      if (stepT <= 0) {
        const s = footstepSpec(p.zone, p.state === 'sprint');
        stepT = s.interval; playStep(ctx, master, s);
      }
    } else stepT = 0;
  }
  return { unlock, update, setMuted, isMuted: () => muted, dispose() { offs.forEach((o) => o?.()); music?.stop(); ctx?.close?.(); }, _snap: () => lastSnap };
}
