// Node tests for the world renderer's pure parts: camera rig math, fallback placements, geometry build (no WebGL needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const hooks = `export async function resolve(s, c, n) {
  if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(path.join(root, 'vendor/three/build/three.module.js')).href)}, shortCircuit: true };
  if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(pathToFileURL(path.join(root, 'vendor/three/examples/jsm/')).href)} + s.slice(13), shortCircuit: true };
  return n(s, c); }`;
register('data:text/javascript,' + encodeURIComponent(hooks));

const { createCameraRig } = await import('../../src/render/camera.js');
const { heightAt } = await import('../../src/sim/terrain.js');

const fakeCam = () => ({ position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, look: null, lookAt(x, y, z) { this.look = [x, y, z]; } });

test('camera sits behind the target along -forward and looks at it', () => {
  const cam = fakeCam(), rig = createCameraRig(cam, null, { yaw: 0, pitch: 0.3, dist: 6 });
  rig.update(0.016, { x: 10, y: 5, h: 0 }, () => -50);
  assert.ok(cam.position.x < 10, 'camera is west of target when facing east');
  assert.ok(Math.abs(cam.position.z - -5) < 1e-6, 'sim y maps to -z');
  assert.ok(Math.abs(cam.look[0] - 10) < 1e-9 && Math.abs(cam.look[2] + 5) < 1e-9);
  assert.ok(cam.position.y > 0);
});
test('camera never goes under terrain', () => {
  const cam = fakeCam(), rig = createCameraRig(cam, null, { yaw: 1, pitch: 0.05, dist: 12 });
  for (const [x, y] of [[0, 0], [10, 112], [-88, -72], [82, 10], [120, 120]]) {
    rig.snap(); rig.update(0.016, { x, y, h: heightAt(x, y) }, heightAt);
    assert.ok(cam.position.y >= heightAt(cam.position.x, -cam.position.z) + 0.49, `above ground at ${x},${y}`);
  }
});
test('camera: pitch/dist clamp and zoom via wheel; drag changes yaw', () => {
  const handlers = {}, el = { clientWidth: 1000, addEventListener: (n, f) => { handlers[n] = f; }, removeEventListener() {}, setPointerCapture() {} };
  const rig = createCameraRig(fakeCam(), el, { yaw: 0 });
  handlers.pointerdown({ pointerId: 1, clientX: 800, clientY: 100, pointerType: 'mouse' });
  handlers.pointermove({ pointerId: 1, clientX: 900, clientY: 5000 });
  assert.notEqual(rig.yaw, 0); assert.ok(rig.pitch <= rig.maxPitch);
  for (let i = 0; i < 100; i++) handlers.wheel({ deltaY: 400 });
  assert.equal(rig.dist, rig.maxDist);
  for (let i = 0; i < 100; i++) handlers.wheel({ deltaY: -400 });
  assert.equal(rig.dist, rig.minDist);
  const y0 = rig.yaw; handlers.pointerdown({ pointerId: 2, clientX: 100, clientY: 0, pointerType: 'touch' }); handlers.pointermove({ pointerId: 2, clientX: 300, clientY: 0 });
  assert.equal(rig.yaw, y0, 'touch on the left half does not look');
});
test('camera is smooth: follows target without snapping after first frame', () => {
  const cam = fakeCam(), rig = createCameraRig(cam, null, { yaw: 0 });
  rig.update(0.016, { x: 0, y: 0, h: 0 }, null); const x0 = cam.position.x;
  rig.update(0.016, { x: 5, y: 0, h: 0 }, null); assert.ok(cam.position.x > x0 && cam.position.x < x0 + 5);
});

const { fallbackWorld } = await import('../../src/render/world.js');
test('fallback placements follow the layout rules and are deterministic', async () => {
  const a = fallbackWorld(), b = fallbackWorld();
  assert.deepEqual(a.trees.slice(0, 20), b.trees.slice(0, 20));
  assert.ok(a.trees.length > 800 && a.trees.length <= 1800 && a.bushes.length <= 500 && a.rocks.length <= 400);
  const { roadX } = await import('../../src/sim/terrain.js');
  for (const t of a.trees) { assert.ok(heightAt(t.x, t.y) >= -0.35); assert.ok(Math.abs(t.x - roadX(t.y)) > 3.2); assert.ok(Math.hypot(t.x, t.y) > 34); }
  assert.deepEqual([a.burrows[0].x, a.burrows[0].y], [0, 0]);
  assert.ok(a.lamps.length > 5 && a.benches.length > 2 && a.barrels.length > 0 && a.den);
});
test('materials build without a DOM (untextured fallback)', async () => {
  const { createMaterials, makeRng, tileNoise } = await import('../../src/render/materials.js');
  const m = createMaterials(); assert.ok(m.trunk && m.water && m.road); m.dispose();
  assert.equal(makeRng(5)(), makeRng(5)());
  const n = tileNoise(16, 16, 4, 2, 1); assert.ok(n.every((v) => v >= 0 && v <= 1));
});

test('buildWorld builds the full scene graph headlessly and update() is safe', async () => {
  const THREE = await import('three'), { buildWorld } = await import('../../src/render/world.js');
  const ctx = { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), fog: new THREE.Fog(0xffffff, 40, 380), qualityListeners: [], quality: 'med', qualitySpec: { grass: 0.7, fogFar: 380 }, setShadowTarget() {} };
  const w = buildWorld(ctx, undefined);
  const names = new Set(); w.group.traverse((o) => o.name && names.add(o.name));
  for (const n of ['terrain', 'road', 'water', 'grass', 'den', 'lamps', 'benches', 'barrels', 'rocks', 'bushes', 'oakTrunks']) assert.ok(names.has(n), n);
  const hasNaN = (g) => g.attributes.position.array.some((v) => !Number.isFinite(v));
  w.group.traverse((o) => { if (o.geometry && o.geometry.attributes.position) assert.ok(!hasNaN(o.geometry), 'NaN in ' + o.name); });
  w.update(0.016, { player: { x: -88, y: -72, h: 0 } }, ctx.camera); w.update(0.016, { player: { x: 0, y: 0, h: 0 } }, ctx.camera); w.update(0.016, {}, undefined);
  w.dispose(); assert.equal(ctx.scene.children.length, 0);
});
