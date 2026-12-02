// One-shot synthesised sound effects, keyed by bus event name. Each fn(ctx, dest, payload).
function env(ctx, dest, { type = 'sine', f0, f1 = f0, dur = 0.15, vol = 0.3, delay = 0 }) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}
function noise(ctx, dest, { dur = 0.1, vol = 0.2, freq = 800, delay = 0, q = 1 }) {
  const t = ctx.currentTime + delay, n = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(dest); s.start(t);
}
export const SFX = {
  hop: (c, d) => env(c, d, { f0: 280, f1: 560, dur: 0.14, vol: 0.2 }),
  land: (c, d) => noise(c, d, { dur: 0.08, vol: 0.25, freq: 250 }),
  thump: (c, d) => { env(c, d, { f0: 140, f1: 40, dur: 0.3, vol: 0.5 }); noise(c, d, { dur: 0.2, vol: 0.3, freq: 150 }); },
  parry: (c, d) => { env(c, d, { type: 'triangle', f0: 1800, f1: 1200, dur: 0.25, vol: 0.2 }); env(c, d, { type: 'triangle', f0: 2700, dur: 0.2, vol: 0.12 }); },
  eat: (c, d, p) => { const up = p?.kind === 'golden' ? [660, 880, 1320, 1760] : [520, 780]; up.forEach((f, i) => env(c, d, { type: 'square', f0: f, dur: 0.1, vol: 0.12, delay: i * 0.07 })); noise(c, d, { dur: 0.06, vol: 0.2, freq: 3000 }); },
  rad: (c, d) => { env(c, d, { type: 'sawtooth', f0: 600, f1: 90, dur: 0.5, vol: 0.25 }); env(c, d, { type: 'sine', f0: 90, f1: 400, dur: 0.4, vol: 0.2, delay: 0.1 }); },
  hurt: (c, d) => { env(c, d, { type: 'sawtooth', f0: 400, f1: 120, dur: 0.3, vol: 0.3 }); noise(c, d, { dur: 0.15, vol: 0.2, freq: 500 }); },
  stun: (c, d) => [0, 1, 2].forEach((i) => env(c, d, { f0: 900 + i * 200, f1: 600, dur: 0.12, vol: 0.14, delay: i * 0.09 })),
  cone: (c, d) => env(c, d, { type: 'triangle', f0: 300, f1: 700, dur: 0.18, vol: 0.18 }),
  alert: (c, d) => { env(c, d, { type: 'square', f0: 700, dur: 0.08, vol: 0.12 }); env(c, d, { type: 'square', f0: 950, dur: 0.1, vol: 0.12, delay: 0.09 }); },
  'fox-howl': (c, d) => env(c, d, { type: 'sawtooth', f0: 300, f1: 700, dur: 1.2, vol: 0.2 }),
  hide: (c, d) => noise(c, d, { dur: 0.25, vol: 0.2, freq: 2000, q: 0.5 }),
  unhide: (c, d) => noise(c, d, { dur: 0.15, vol: 0.12, freq: 2500, q: 0.5 }),
  chapter: (c, d) => [392, 523, 659].forEach((f, i) => env(c, d, { type: 'triangle', f0: f, dur: 0.3, vol: 0.2, delay: i * 0.14 })),
  'chapter-done': (c, d) => [523, 659, 784, 1046].forEach((f, i) => env(c, d, { type: 'triangle', f0: f, dur: 0.35, vol: 0.22, delay: i * 0.1 })),
  win: (c, d) => [523, 659, 784, 1046, 1318].forEach((f, i) => env(c, d, { type: 'square', f0: f, dur: 0.4, vol: 0.16, delay: i * 0.15 })),
  lose: (c, d) => [392, 330, 262, 196].forEach((f, i) => env(c, d, { type: 'triangle', f0: f, dur: 0.5, vol: 0.22, delay: i * 0.25 })),
  // Perring Parkway Pete
  'boss-intro': (c, d) => { env(c, d, { type: 'sawtooth', f0: 900, f1: 300, dur: 0.7, vol: 0.25 }); env(c, d, { type: 'square', f0: 1300, f1: 500, dur: 0.5, vol: 0.12, delay: 0.1 }); env(c, d, { type: 'sawtooth', f0: 90, f1: 55, dur: 1.0, vol: 0.3, delay: 0.5 }); noise(c, d, { dur: 0.6, vol: 0.25, freq: 2500, delay: 0.05, q: 3 }); },
  'boss-windup': (c, d) => { env(c, d, { type: 'sawtooth', f0: 80, f1: 220, dur: 0.5, vol: 0.25 }); noise(c, d, { dur: 0.4, vol: 0.15, freq: 900, q: 2 }); },
  'boss-charge': (c, d) => [0, 1, 2, 3, 4].forEach((i) => { env(c, d, { f0: 90, f1: 35, dur: 0.14, vol: 0.4, delay: i * 0.16 }); noise(c, d, { dur: 0.1, vol: 0.25, freq: 200, delay: i * 0.16 }); }),
  'boss-punch': (c, d) => { noise(c, d, { dur: 0.12, vol: 0.3, freq: 1200, q: 1 }); env(c, d, { f0: 200, f1: 60, dur: 0.15, vol: 0.3 }); },
  'boss-hit': (c, d) => { env(c, d, { type: 'sawtooth', f0: 1100, f1: 250, dur: 0.35, vol: 0.3 }); env(c, d, { type: 'square', f0: 700, f1: 200, dur: 0.25, vol: 0.15 }); noise(c, d, { dur: 0.2, vol: 0.25, freq: 1800 }); },
  'boss-block': (c, d) => { env(c, d, { f0: 110, f1: 60, dur: 0.18, vol: 0.4 }); noise(c, d, { dur: 0.08, vol: 0.2, freq: 300 }); },
  'boss-defeated': (c, d) => { env(c, d, { type: 'sawtooth', f0: 700, f1: 80, dur: 0.9, vol: 0.25 }); [392, 523, 659, 784, 1046, 1318].forEach((f, i) => env(c, d, { type: 'square', f0: f, dur: 0.35, vol: 0.16, delay: 0.7 + i * 0.12 })); [523, 659, 784].forEach((f) => env(c, d, { type: 'triangle', f0: f, dur: 1.0, vol: 0.2, delay: 1.5 })); },
};
const ZSTEP = { meadow: { f: 500, v: 0.05 }, forest: { f: 350, v: 0.07 }, marsh: { f: 220, v: 0.09 }, parkway: { f: 1400, v: 0.06 }, denhill: { f: 650, v: 0.05 } };
export function footstepSpec(zone, sprint) {
  const z = ZSTEP[zone] ?? ZSTEP.meadow;
  return { freq: z.f * (0.9 + Math.random() * 0.2), vol: z.v, interval: sprint ? 0.2 : 0.32 };
}
export function playStep(ctx, dest, s) { noise(ctx, dest, { dur: 0.05, vol: s.vol, freq: s.freq, q: 2 }); }
