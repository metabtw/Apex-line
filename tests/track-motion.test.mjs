import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, resolve, standings, step } from '../dist/race.js';
import { movePlacement, trackPlacements, trackPose, visualProgress } from '../dist/track-motion.js';

test('the closed track wraps in either direction and keeps lanes separate', () => {
  const beforeFinish = trackPose(-0.001);
  const afterWrap = trackPose(0.999);
  assert.ok(Math.hypot(beforeFinish.x - afterWrap.x, beforeFinish.y - afterWrap.y) < 1e-8);
  assert.equal(beforeFinish.angle, afterWrap.angle);
  const inner = trackPose(0.4, -13);
  const outer = trackPose(0.4, 13);
  assert.ok(Math.abs(Math.hypot(inner.x - outer.x, inner.y - outer.y) - 26) < 1e-8);
  assert.ok(visualProgress(5, 0.6) > visualProgress(5));
  assert.equal(visualProgress(5, 1), visualProgress(6));
});

test('the grid has twenty cars and the same two-wide order as qualifying', () => {
  const race = createRace(42, 7, 'medium');
  const grid = trackPlacements(race);
  assert.deepEqual(grid.map(car => car.id), standings(race).map(driver => driver.id));
  assert.equal(grid[6].id, 0);
  assert.equal(grid[6].lane, -13);
  assert.equal(grid[7].lane, 13);
  assert.ok(grid[6].offset < grid[7].offset);
  assert.equal(new Set(grid.map(car => JSON.stringify([car.offset, car.lane]))).size, 20);
});

test('running positions follow actual time order and can interpolate a rank change', () => {
  const started = resolve(createRace(42, 12, 'medium'), { score: 1 });
  const race = step(started);
  const before = trackPlacements(race);
  assert.deepEqual(before.map(car => car.id), standings(race).map(driver => driver.id));
  assert.ok(before.every((car, i) => i === 0 || car.offset > before[i - 1].offset));

  const later = structuredClone(race);
  later.drivers[0].time -= 12;
  const oldPlayer = before.find(car => car.id === 0);
  const newPlayer = trackPlacements(later).find(car => car.id === 0);
  const movingPlayer = movePlacement(oldPlayer, newPlayer, 100);
  assert.ok(newPlayer.offset < movingPlayer.offset && movingPlayer.offset < oldPlayer.offset);
  assert.equal(movingPlayer.id, 0);
  assert.deepEqual(movePlacement(oldPlayer, newPlayer, 0), oldPlayer);
});
