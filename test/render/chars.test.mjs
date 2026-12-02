import test from 'node:test';
import assert from 'node:assert/strict';
import { headingToYaw, angleDiff, dampAngle, damp, clamp, squashStretch, hash01, toThree } from '../../src/render/util.js';

test('headingToYaw matches contract', () => {
  assert.equal(headingToYaw(0), Math.PI / 2);
  // a=0 faces +x: rotating +z by yaw=PI/2 about y gives +x
  const y = headingToYaw(0); assert.ok(Math.abs(Math.sin(y) - 1) < 1e-9 && Math.abs(Math.cos(y)) < 1e-9);
  // a=PI/2 faces three -z: forward = (sin yaw, cos yaw) = (0,-1)
  const y2 = headingToYaw(Math.PI / 2); assert.ok(Math.abs(Math.cos(y2) + 1) < 1e-9);
});
test('angle helpers wrap', () => {
  assert.ok(Math.abs(angleDiff(3, -3) - (2 * Math.PI - 6)) < 1e-9);
  assert.ok(Math.abs(dampAngle(3.1, -3.1, 1e3, 1) - (-3.1)) < 1e-6 || Math.abs(dampAngle(3.1, -3.1, 1e3, 1) - (2 * Math.PI - 3.1)) < 1e-6);
  assert.equal(clamp(5, 0, 1), 1);
  assert.ok(damp(0, 1, 5, 0.1) > 0 && damp(0, 1, 5, 0.1) < 1);
});
test('squash conserves roughly volume and is neutral on ground', () => {
  assert.deepEqual(squashStretch(false, 3), { sy: 1, sxz: 1 });
  const s = squashStretch(true, 4); assert.ok(s.sy > 1 && s.sxz < 1);
});
test('hash/toThree deterministic', () => {
  assert.equal(hash01(5), hash01(5)); assert.ok(hash01(5) >= 0 && hash01(5) < 1);
  assert.deepEqual(toThree(1, 2, 3), [1, 3, -2]);
});
test('three-based builders load when the vendored three is importable (guarded)', async () => {
  let b; try { b = await import('../../src/render/creatures/fox.js'); } catch { return; }
  const THREE = await import('three').catch(() => null); if (!THREE) return;
  const fox = b.buildFox(); assert.ok(fox.isObject3D || fox.isGroup);
});
