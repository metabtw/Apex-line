import test from 'node:test';
import assert from 'node:assert/strict';
import { measureReaction, readPress } from '../dist/timing.js';

test('reaction is measured when the input was captured, excluding dispatch delay', () => {
  const press = readPress(1230, 1320, 1700000000000);
  assert.deepEqual(press, { at: 1230, delay: 90 });
  assert.deepEqual(measureReaction(1010, press.at), { milliseconds: 220, early: false });
});

test('a press queued before the signal is still a false start when handled after it', () => {
  const press = readPress(980, 1030, 1700000000000);
  assert.deepEqual(measureReaction(1010, press.at), { milliseconds: null, early: true });
  assert.deepEqual(measureReaction(undefined, press.at), { milliseconds: null, early: true });
  assert.deepEqual(measureReaction(1010, 2711), { milliseconds: null, early: false });
});

test('epoch-based event timestamps are normalized and unusable timestamps use handler time', () => {
  const origin = 1700000000000;
  assert.deepEqual(readPress(origin + 500, 520, origin), { at: 500, delay: 20 });
  for (const timestamp of [0, 900, NaN]) {
    assert.deepEqual(readPress(timestamp, 520, origin), { at: 520, delay: 0 });
  }
});
