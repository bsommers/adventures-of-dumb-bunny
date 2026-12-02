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
  let muted = loadMuted(), ctx = null, master = null, sfxBus = null, musicBus = null, music = null, tension = 0, stepT = 0, lastSnap = null;
  const vol = { master: 0.8, sfx: 1, music: 0.7 };   // settings-driven levels (setVolumes); master -> destination, sfx/music sit under it
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  function ensure() {
    if (ctx || !AC) return ctx;
    try {
      ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.connect(master); musicBus = ctx.createGain(); musicBus.connect(master);
      applyGains(true);
      music = createMusic(ctx, musicBus);
    } catch { ctx = null; }
    return ctx;
  }
  function play(name, payload) {
    if (!ctx || muted) return;
    try { SFX[name]?.(ctx, sfxBus, payload); } catch { /* never let audio break the game */ }
  }
  const offs = [];
  for (const name of Object.keys(SFX)) offs.push(bus?.on?.(name, (p) => play(name, p)));
  function unlock() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume?.();
    music?.start();
  }
  function applyGains(now = false) {
    if (!ctx) return;
    const t = ctx.currentTime, set = (n, v) => (now || !n.gain.setTargetAtTime ? (n.gain.value = v) : n.gain.setTargetAtTime(v, t, 0.05));
    set(master, muted ? 0 : vol.master); set(sfxBus, vol.sfx); set(musicBus, vol.music);
  }
  function setMuted(b) { muted = !!b; saveMuted(muted); applyGains(); }
  /** Settings hook: { master, sfx, music, mute } (each optional, 0..1 / boolean). Safe before the AudioContext exists. */
  function setVolumes(v = {}) {
    for (const k of ['master', 'sfx', 'music']) if (Number.isFinite(v[k])) vol[k] = Math.min(1, Math.max(0, v[k]));
    if (typeof v.mute === 'boolean') { muted = v.mute; saveMuted(muted); }
    applyGains();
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
        stepT = s.interval; playStep(ctx, sfxBus, s);
      }
    } else stepT = 0;
  }
  return { unlock, update, setMuted, setVolumes, volumes: () => ({ ...vol, mute: muted }), isMuted: () => muted, dispose() { offs.forEach((o) => o?.()); music?.stop(); ctx?.close?.(); }, _snap: () => lastSnap };
}
