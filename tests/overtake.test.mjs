import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, position, resolve, restore, save, step } from '../dist/race.js';
import { shiftLane, swipeDirection, trafficOpenings } from '../dist/overtake.js';

test('three alternating lane openings are reproducible and reachable by left/right steering', () => {
  for (let lap = 1; lap <= 60; lap++) {
    const openings = trafficOpenings(945, lap);
    assert.deepEqual(openings, trafficOpenings(945, lap));
    assert.notEqual(openings[0], 0);
    assert.ok(openings.every((lane, index) => [-1, 0, 1].includes(lane) && lane !== openings[index - 1]));
  }
  assert.equal(shiftLane(shiftLane(-1, 1), 1), 1);
  assert.equal(shiftLane(1, 1), 1);
  assert.equal(shiftLane(1, -1), 0);
  assert.equal(swipeDirection(-66, 13), -1);
  assert.equal(swipeDirection(64, -3), 1);
  assert.equal(swipeDirection(35, 41), null);
  assert.equal(swipeDirection(23, 0), null);
});

test('cockpit success can advance the real standings and a skip is neutral', () => {
  const race = { ...resolve(createRace(42, 10, 'medium'), { score: 0.5 }),
    lap: 12, phase: 'event', pending: 'pass', lastEventLap: 12 };
  assert.deepEqual(restore(save(race)), race);
  assert.equal(step(race), race);
  const success = resolve(race, { score: 1 });
  assert.ok(position(success) < position(race));
  assert.equal(resolve(race, { score: 0, skip: true }).drivers[0].time, race.drivers[0].time);
  assert.ok(resolve(race, { score: 0 }).drivers[0].time > race.drivers[0].time);
  const oldEvent = { ...race, pending: 'drs' };
  assert.equal(restore(save(oldEvent)).pending, 'drs');
});

test('sixty-lap races regularly offer control, including cockpit windows', () => {
  for (let seed = 0; seed < 100; seed++) {
    let race = resolve(createRace(seed, 10, 'medium'), { score: 0.7 });
    let opportunities = 0;
    let passes = 0;
    while (race.phase !== 'finished') {
      if (race.pending) {
        opportunities++;
        if (race.pending === 'pass') passes++;
        race = resolve(race, { score: 0.67, tyre: race.wet ? 'wet' : 'medium' });
      } else race = step(race);
    }
    assert.ok(opportunities >= 14, `seed ${seed}: ${opportunities} controls`);
    assert.ok(passes >= 1, `seed ${seed}: ${passes} passes`);
  }
});
