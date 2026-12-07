import test from 'node:test';
import assert from 'node:assert/strict';
import { newCareer, recordFinish } from '../dist/career.js';
import { loadGame, saveGame, saveKey } from '../dist/game-save.js';
import { createRace, save } from '../dist/race.js';
import {
  answerMedia, corneringWindow, newTeam, payoutTotal, preparationOffer, prepare, rewardRace,
} from '../dist/team.js';

const pilot = { firstName: 'Ada', lastName: 'Işık', number: 27, livery: 'blue' };

function storageWith(...entries) {
  const data = new Map(entries);
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

function finishedRace() {
  return { ...createRace(42, 10, 'medium'), lap: 60, phase: 'finished', pending: null };
}

test('race reward applies earned bonuses, team trust and post-race recovery', () => {
  const starter = newTeam();
  const { team, payout } = rewardRace({ ...starter, fans: 60 }, 0, 3, 79);
  assert.deepEqual(payout, { prize: 1820, teamBonus: 300, sponsor: 250, media: null });
  assert.deepEqual(team, { balance: 1200 + payoutTotal(payout), trust: 54, fans: 63, fitness: 91, cornering: 0 });
  const missed = rewardRace(starter, 0, 20, 40);
  assert.equal(missed.payout.teamBonus, 0);
  assert.equal(missed.payout.sponsor, 0);
  assert.equal(missed.team.trust, 48);
  assert.equal(missed.team.fitness, 60);
  assert.equal(rewardRace(starter, 0, 1, 79).payout.sponsor, 0);
});

test('preparation charges the budget only when useful and affordable', () => {
  const start = newTeam();
  assert.equal(prepare(start, 'recovery'), start);
  const tired = { ...start, fitness: 73, trust: 70 };
  assert.equal(preparationOffer(tired, 'recovery').cost, 240);
  const recovered = prepare(tired, 'recovery');
  assert.equal(recovered.balance, 960);
  assert.equal(recovered.fitness, 93);
  assert.equal(prepare(recovered, 'recovery').fitness, 100);
  const trained = prepare(start, 'cornering');
  assert.equal(trained.balance, 650);
  assert.ok(corneringWindow(trained).targetWidth > corneringWindow(start).targetWidth);
  assert.equal(prepare(trained, 'cornering'), trained);
  const maxed = { ...start, cornering: 3 };
  assert.equal(prepare(maxed, 'cornering'), maxed);
});

test('media answer is stored with the payout and cannot affect ratings twice', () => {
  const { team, payout } = rewardRace(newTeam(), 0, 10, 79);
  const career = recordFinish(newCareer(), 10);
  const weekend = { stage: 'media', seed: 42, tyre: 'medium', race: finishedRace(), counted: true, payout };
  const storage = storageWith();
  saveGame(storage, { pilot, guideSeen: true, career, team, weekend });
  const pending = loadGame(storage);
  assert.equal(pending.weekend.stage, 'media');
  assert.deepEqual(pending.team, team);

  const answered = answerMedia(pending.team, pending.weekend.payout, 'driver');
  assert.equal(answered.team.fans, 60);
  assert.equal(answered.team.trust, 49);
  saveGame(storage, {
    ...pending,
    team: answered.team,
    weekend: { ...pending.weekend, stage: 'race', payout: answered.payout },
  });
  const saved = loadGame(storage);
  assert.equal(saved.team.balance, team.balance);
  assert.equal(saved.weekend.payout.media, 'driver');
  assert.deepEqual(answerMedia(saved.team, saved.weekend.payout, 'team'), answered);
  assert.equal(saved.career.results.length, 1);
});

test('v2 career migrates with its race result and avoids historical payouts', () => {
  const race = finishedRace();
  const career = recordFinish(newCareer(), 10);
  const old = {
    version: 2, pilot, guideSeen: true, career,
    weekend: { stage: 'race', seed: 42, tyre: 'medium', race: save(race), counted: true },
  };
  const storage = storageWith(['apex-line:career:v2', JSON.stringify(old)]);
  const migrated = loadGame(storage);
  assert.deepEqual(migrated.career, career);
  assert.deepEqual(migrated.team, newTeam());
  assert.equal(migrated.weekend.counted, true);
  assert.equal(migrated.weekend.payout, null);
  assert.deepEqual(migrated.weekend.race, race);
  saveGame(storage, migrated);
  assert.equal(JSON.parse(storage.getItem(saveKey)).version, 3);
  assert.deepEqual(loadGame(storage), migrated);
});
