// Regression: lamps/benches used to stand in the road on the S-bends (offset taken from the wrong y), and the asphalt climbed the
// mountain rim. Everything beside the road is placed perpendicular to it and only where the road runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, CAMPAIGN } from '../../src/sim/game.js';
import { roadX, roadSide, ROAD_HALF_WIDTH, ROAD_END, onRoad } from '../../src/sim/terrain.js';
import { WORLD } from '../../src/core/defs.js';

const perpDist = (x, y) => Math.abs(x - roadX(y)) / Math.hypot(1, roadX(y + 0.5) - roadX(y - 0.5));

test('lamps and benches stand beside the asphalt, never on it, and only where the road runs', () => {
  const w = createGame({ seed: 1, level: CAMPAIGN }).world;
  for (const o of [...w.lamps, ...w.benches]) {
    assert.ok(perpDist(o.x, o.y) > ROAD_HALF_WIDTH + 0.8, `prop at ${o.x.toFixed(1)},${o.y.toFixed(1)} is on the road`);
    assert.ok(Math.abs(o.y) <= ROAD_END, `prop at y=${o.y.toFixed(1)} is past the road end`);
  }
});

test('roadSide offsets perpendicular to the road; the road ends before the rim', () => {
  for (let y = -ROAD_END; y <= ROAD_END; y += 3.7) {
    const p = roadSide(y, 4.6);
    assert.ok(Math.abs(perpDist(p.x, p.y) - 4.6) < 0.15, `y=${y}`);
  }
  assert.ok(ROAD_END < WORLD.rimStart);
  assert.equal(onRoad(roadX(ROAD_END + 2), ROAD_END + 2), false);
});
