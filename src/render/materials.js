// Procedural textures + shared materials (generated at startup from canvas 2D, no files). Safe to import in Node: without a DOM the
// texture makers return null and materials simply go untextured.
import * as THREE from 'three';

export function makeRng(seed = 1) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hasDom = () => typeof document !== 'undefined' && !!document.createElement;
function canvas(w, h) { if (!hasDom()) return null; const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/** Tileable fractal value noise in [0,1], size w*h (w,h powers of two). */
export function tileNoise(w, h, baseCell, oct, seed) {
  const rnd = makeRng(seed), out = new Float32Array(w * h);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const gw = Math.max(1, Math.round(w / (baseCell / (1 << o)))), gh = Math.max(1, Math.round(h / (baseCell / (1 << o))));
    const g = new Float32Array(gw * gh); for (let i = 0; i < g.length; i++) g[i] = rnd();
    for (let y = 0; y < h; y++) {
      const fy = (y / h) * gh, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < w; x++) {
        const fx = (x / w) * gw, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const x1 = (x0 + 1) % gw, y1 = (y0 + 1) % gh, xx = x0 % gw, yy = y0 % gh;
        const a = g[yy * gw + xx], b = g[yy * gw + x1], c = g[y1 * gw + xx], d = g[y1 * gw + x1];
        out[y * w + x] += amp * ((a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
      }
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function toTexture(c, { repeat = true, srgb = true, aniso = 8 } = {}) {
  if (!c) return null;
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso; t.needsUpdate = true; return t;
}
function normalCanvas(hf, w, h, strength) {
  const c = canvas(w, h); if (!c) return null;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = hf[y * w + (x + w - 1) % w], r = hf[y * w + (x + 1) % w], u = hf[((y + h - 1) % h) * w + x], d = hf[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1; const il = 1 / Math.hypot(nx, ny, nz); nx *= il; ny *= il; nz *= il;
    const i = (y * w + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); return c;
}
function colourCanvas(hf, w, h, pal) { // pal: [[r,g,b],[r,g,b]] low->high
  const c = canvas(w, h); if (!c) return null;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const t = Math.min(1, Math.max(0, hf[i])); const s = t < 0.5 ? 0 : 1, u = t < 0.5 ? t * 2 : (t - 0.5) * 2, a = pal[s], b = pal[s + 1];
    img.data[i * 4] = a[0] + (b[0] - a[0]) * u; img.data[i * 4 + 1] = a[1] + (b[1] - a[1]) * u; img.data[i * 4 + 2] = a[2] + (b[2] - a[2]) * u; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); return c;
}
const contrast = (hf, k) => { const o = new Float32Array(hf.length); for (let i = 0; i < hf.length; i++) o[i] = Math.min(1, Math.max(0, (hf[i] - 0.5) * k + 0.5)); return o; };

/** Fine tiled normal detail (grass blades / dirt grain) used on the terrain's second UV set. */
export function makeGroundDetailNormal(seed = 3) {
  const w = 256, a = tileNoise(w, w, 32, 4, seed), b = tileNoise(w, w, 4, 2, seed + 9);
  const hf = new Float32Array(w * w); for (let i = 0; i < hf.length; i++) hf[i] = a[i] * 0.7 + b[i] * 0.5;
  return toTexture(normalCanvas(hf, w, w, 5), { srgb: false });
}
export function makeBarkTexture(seed = 5) { // vertical furrows
  const w = 128, h = 256, n = tileNoise(w, h, 64, 3, seed), hf = new Float32Array(w * h), rnd = makeRng(seed);
  const stretch = tileNoise(16, 64, 8, 2, seed + 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) hf[y * w + x] = 0.55 * n[(y * w + (x * 3) % w)] + 0.45 * stretch[((y >> 2) % 64) * 16 + (x >> 3)] + 0.04 * rnd();
  const c = colourCanvas(contrast(hf, 2.2), w, h, [[38, 26, 18], [92, 66, 44], [140, 108, 76]]);
  return { map: toTexture(c), normal: toTexture(normalCanvas(hf, w, h, 6), { srgb: false }) };
}
export function makeRockTexture(seed = 7) {
  const w = 256, hf = tileNoise(w, w, 64, 5, seed), cr = tileNoise(w, w, 16, 3, seed + 4);
  for (let i = 0; i < hf.length; i++) hf[i] = hf[i] * 0.75 + (Math.abs(cr[i] - 0.5) < 0.03 ? 0 : 0.25);
  const c = colourCanvas(contrast(hf, 1.8), w, w, [[70, 68, 66], [128, 124, 116], [176, 170, 158]]);
  return { map: toTexture(c), normal: toTexture(normalCanvas(hf, w, w, 7), { srgb: false }) };
}
export function makeLeafTexture(seed = 11) { // speckled leaf clumps, greyscale-ish so instance colour tints it
  const w = 128, hf = tileNoise(w, w, 8, 3, seed);
  const c = colourCanvas(contrast(hf, 1.6), w, w, [[150, 160, 140], [215, 225, 205], [255, 255, 245]]);
  return toTexture(c);
}
/** Asphalt ribbon texture: u across the road (0..1), v along it, one repeat = 6 m with one 3 m dash. */
export function makeAsphaltTexture(seed = 13) {
  const w = 256, h = 512, c = canvas(w, h); if (!c) return null;
  const ctx = c.getContext('2d'), n = tileNoise(w, h, 4, 3, seed), g = tileNoise(w, h, 64, 2, seed + 1);
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const v = 62 + (n[i] - 0.5) * 34 + (g[i] - 0.5) * 22; img.data[i * 4] = v; img.data[i * 4 + 1] = v * 1.01; img.data[i * 4 + 2] = v * 1.04; img.data[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  const rnd = makeRng(seed); ctx.fillStyle = 'rgba(20,20,22,0.35)';
  for (let i = 0; i < 40; i++) ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 8 + rnd() * 40);       // tyre-track smears
  ctx.fillStyle = '#e8b923'; ctx.fillRect(w / 2 - 4, 0, 8, h / 2);                                      // dashed yellow centre line (3 of 6 m)
  ctx.fillStyle = 'rgba(235,235,225,0.9)'; ctx.fillRect(10, 0, 5, h); ctx.fillRect(w - 15, 0, 5, h);   // edge lines
  const t = toTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; return t;
}
export function makeWaterNormal(seed = 17) {
  const w = 256, a = tileNoise(w, w, 32, 4, seed);
  return toTexture(normalCanvas(a, w, w, 3.5), { srgb: false });
}
/** Mowed-meadow stripes + faint tracks painted once over the whole world (white elsewhere; multiplies vertex colours). */
export function makeMacroTexture({ half, meadow, size = 2048, stripe = (x, y) => (Math.floor((x + 1000) / 4) & 1) }) {
  const c = canvas(size, size); if (!c) return null;
  const ctx = c.getContext('2d'), k = size / (2 * half); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
  ctx.save(); ctx.beginPath(); ctx.arc((meadow.x + half) * k, (half - meadow.y) * k, meadow.r * 1.05 * k, 0, Math.PI * 2); ctx.clip();
  for (let x = -half; x < half; x += 4) { if (stripe(x + 2, 0)) { ctx.fillStyle = 'rgba(70,110,40,0.20)'; ctx.fillRect((x + half) * k, 0, 4 * k, size); } else { ctx.fillStyle = 'rgba(255,255,200,0.14)'; ctx.fillRect((x + half) * k, 0, 4 * k, size); } }
  ctx.restore();
  const t = toTexture(c, { repeat: false }); if (!t) return null; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** Shared material set. `tex` may contain nulls (Node). */
export function createMaterials() {
  const bark = makeBarkTexture(), rock = makeRockTexture(), leaf = makeLeafTexture(), water = makeWaterNormal();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const m = {
    tex: { bark, rock, leaf, water, groundNormal: makeGroundDetailNormal(), asphalt: makeAsphaltTexture() },
    trunk: std({ color: 0xb59877, map: bark.map, normalMap: bark.normal, roughness: 0.92 }),
    birch: std({ color: 0xe8e4d8, roughness: 0.8 }),
    foliage: std({ color: 0xffffff, map: leaf, roughness: 0.78, flatShading: false }),
    rock: std({ color: 0xffffff, map: rock.map, normalMap: rock.normal, roughness: 0.95 }),
    bush: std({ color: 0xffffff, map: leaf, roughness: 0.85 }),
    lampMetal: std({ color: 0x2e3338, roughness: 0.45, metalness: 0.7 }),
    lampGlow: new THREE.MeshBasicMaterial({ color: 0xfff1b8 }),
    wood: std({ color: 0x9a6a3c, map: bark.map, roughness: 0.8 }),
    barrel: std({ color: 0xc2a21e, roughness: 0.55, metalness: 0.35 }),
    barrelGlow: new THREE.MeshBasicMaterial({ color: 0x7dff4a }),
    flowerStem: std({ color: 0x3f8a2e, roughness: 0.8 }),
    flower: std({ color: 0xffffff, roughness: 0.6 }),
    road: std({ color: 0xffffff, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    burrow: new THREE.MeshBasicMaterial({ color: 0x0b0806 }),
    dirt: std({ color: 0x5b4330, roughness: 1 }),
    water: new THREE.MeshPhysicalMaterial({ color: 0x1d6f66, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.8, normalMap: water, normalScale: new THREE.Vector2(0.5, 0.5), clearcoat: 0.6, emissive: 0x0c3d34, emissiveIntensity: 0.6, depthWrite: false }),
    mountain: new THREE.MeshLambertMaterial({ vertexColors: true, fog: true }),
  };
  m.road.map = m.tex.asphalt;
  if (m.tex.groundNormal) m.tex.groundNormal.repeat.set(1, 1);
  m.dispose = () => { for (const v of Object.values(m)) if (v && v.dispose && v !== m.dispose) v.dispose(); };
  return m;
}
