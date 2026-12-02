// Procedural music: a gentle pentatonic pastoral loop; tension raises tempo, adds a minor-ish drone and a heartbeat pulse.
const PENTA = [0, 2, 4, 7, 9];
export const midi = (n) => 440 * 2 ** ((n - 69) / 12);
/** Deterministic melody note for step i (pure; tested). */
export function melodyNote(i, tense) {
  const deg = [0, 2, 1, 3, 2, 4, 3, 1][i % 8];
  const root = tense ? 57 : 60;
  const sc = tense ? [0, 3, 5, 6, 10] : PENTA;
  return root + sc[deg % 5] + (deg > 2 ? 12 : 0);
}
export function stepSeconds(tension) { return 0.42 - 0.17 * Math.max(0, Math.min(1, tension)); }

export function createMusic(ctx, dest) {
  const bus = ctx.createGain(); bus.gain.value = 0.35; bus.connect(dest);
  let tension = 0, timer = null, step = 0, next = 0, drone = null, droneG = null;
  function note(f, t, dur, type, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function schedule() {
    const ahead = ctx.currentTime + 0.4, sec = stepSeconds(tension), tense = tension > 0.5;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ahead) {
      if (step % 2 === 0 || tense) note(midi(melodyNote(step, tense)), next, sec * 1.6, tense ? 'sawtooth' : 'triangle', tense ? 0.09 : 0.14);
      if (step % 8 === 0) note(midi((tense ? 45 : 48) + (step % 16 === 8 ? 5 : 0)), next, sec * 6, 'sine', 0.16);
      if (tense && step % 2 === 0) note(55, next, 0.12, 'sine', 0.3); // heartbeat
      next += sec; step++;
    }
  }
  return {
    start() {
      if (timer) return;
      drone = ctx.createOscillator(); droneG = ctx.createGain(); drone.type = 'sawtooth'; drone.frequency.value = 73.4; droneG.gain.value = 0;
      drone.connect(droneG); droneG.connect(bus); drone.start();
      timer = setInterval(schedule, 120); schedule();
    },
    stop() { clearInterval(timer); timer = null; try { drone?.stop(); } catch { /* already stopped */ } },
    setTension(t) { tension = t; if (droneG) droneG.gain.setTargetAtTime(t * 0.12, ctx.currentTime, 0.3); },
  };
}
