import test from 'node:test';
import assert from 'node:assert/strict';
import {
  launchBonus, newCareer, nextSeason, parsePilot, recordFinish, recordReaction, seasonSummary,
} from '../dist/career.js';
import { loadGame, saveGame } from '../dist/game-save.js';
import { createRace, save } from '../dist/race.js';

const pilot = { firstName: 'Ada', lastName: 'Işık', number: 27, livery: 'blue' };

test('pilot accepts Turkish and hyphenated names and a race number from 1 to 99', () => {
  assert.deepEqual(parsePilot({ ...pilot, firstName: '  Ada  ' }), pilot);
  assert.ok(parsePilot({ ...pilot, lastName: 'Kaya-Işık' }));
  assert.equal(parsePilot({ ...pilot, number: 100 }), null);
  assert.equal(parsePilot({ ...pilot, firstName: '<Ada>' }), null);
});

test('season points and team goals award promotion once the three-race season ends', () => {
  const career = [3, 15, 18].reduce(recordFinish, newCareer());
  assert.deepEqual(seasonSummary(career), {
    target: 16, hits: 2, points: 15, complete: true, qualified: true,
  });
  assert.throws(() => recordFinish(career, 1));
  assert.deepEqual(nextSeason(career), { league: 1, season: 2, results: [], bestReaction: null });
});

test('missing the target repeats the league and Apex 1 remains the highest league', () => {
  const rookie = [16, 17, 20].reduce(recordFinish, newCareer());
  assert.equal(nextSeason(rookie).league, 0);
  const champion = { ...rookie, league: 4, results: [1, 2, 3] };
  assert.equal(nextSeason(champion).league, 4);
  assert.throws(() => nextSeason(newCareer()));
});

test('training preserves the best result and unlocks the right launch bonus', () => {
  const trained = recordReaction(newCareer(), 370);
  assert.equal(trained.bestReaction, 370);
  assert.equal(launchBonus(trained), 30);
  assert.equal(recordReaction(trained, 560), trained);
  assert.equal(recordReaction(trained, -1), trained);
  assert.equal(launchBonus(recordReaction(trained, 230)), 60);
});

test('old race state migrates with an empty profile and the new save retains career and race together', () => {
  const race = createRace(42, 12, 'hard');
  const storage = new Map([['apex-line:weekend:v1', JSON.stringify({
    stage: 'race', seed: 42, tyre: 'hard', race: save(race),
  })]]);
  const browserStorage = { getItem: key => storage.get(key), setItem: (key, raw) => storage.set(key, raw) };
  const game = loadGame(browserStorage);
  assert.deepEqual(game.weekend.race, race);
  assert.equal(game.pilot, null);
  const upgraded = {
    ...game,
    pilot,
    guideSeen: true,
    career: recordReaction(recordFinish(game.career, 2), 250),
  };
  saveGame(browserStorage, upgraded);
  assert.deepEqual(loadGame(browserStorage), upgraded);
});
