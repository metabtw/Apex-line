import test from 'node:test';
import assert from 'node:assert/strict';
import { newCareer, recordFinish } from '../dist/career.js';
import { loadGame, saveGame, saveKey } from '../dist/game-save.js';
import { createRace, save } from '../dist/race.js';
import { pressImpact } from '../dist/press.js';
import {
  answerPress, buyLivery, corneringWindow, interviewComplete, newTeam, ownsLivery,
  payoutTotal, preparationOffer, prepare, rewardRace,
} from '../dist/team.js';

const pilot = { firstName: 'Ada', lastName: 'Işık', number: 27, livery: 'blue' };

function storageWith(...entries) {
  const data = new Map(entries);
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

function finishedRace() {
  return { ...createRace(42, 10, 'medium'), lap: 60, phase: 'finished', pending: null };
}

test('race results affect the owner, team and fans, with real changes recorded on the payout', () => {
  const starter = newTeam();
  const { team, payout } = rewardRace({ ...starter, fans: 60 }, 0, 3, 79);
  assert.deepEqual(payout, {
    prize: 1820, teamBonus: 300, sponsor: 250, ownerBonus: 0,
    raceImpact: { owner: 8, trust: 6, fans: 8 }, media: null, interview: [],
  });
  assert.deepEqual(team, { balance: 1200 + payoutTotal(payout), owner: 58, trust: 56, fans: 68, fitness: 91, cornering: 0, ownedLiveries: [] });
  const missed = rewardRace(starter, 0, 20, 40);
  assert.equal(missed.payout.teamBonus, 0);
  assert.equal(missed.payout.sponsor, 0);
  assert.deepEqual(missed.payout.raceImpact, { owner: -5, trust: -3, fans: -4 });
  assert.equal(missed.team.owner, 45);
  assert.equal(missed.team.trust, 47);
  assert.equal(missed.team.fans, 46);
  assert.equal(missed.team.fitness, 60);
  assert.equal(rewardRace(starter, 0, 1, 79).payout.sponsor, 0);
});

test('owner confidence unlocks a future race bonus and high ratings report only gains within the cap', () => {
  const first = rewardRace({ ...newTeam(), owner: 69, fans: 99 }, 0, 2, 80);
  assert.equal(first.payout.ownerBonus, 0);
  assert.equal(first.team.owner, 77);
  assert.equal(first.payout.raceImpact.fans, 1);
  const next = rewardRace(first.team, 0, 10, 80);
  assert.equal(next.payout.ownerBonus, 200);
  assert.equal(next.team.balance, first.team.balance + payoutTotal(next.payout));
  assert.equal(rewardRace(next.team, 0, 20, 80).payout.ownerBonus, 0);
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

test('three press rounds apply distinct effects and each answer survives reload without repeating', () => {
  const { team, payout } = rewardRace(newTeam(), 0, 10, 79);
  const career = recordFinish(newCareer(), 10);
  const weekend = { stage: 'media', seed: 42, tyre: 'medium', race: finishedRace(), counted: true, payout };
  const storage = storageWith();
  saveGame(storage, { pilot, guideSeen: true, career, team, weekend });
  const pending = loadGame(storage);
  assert.equal(pending.weekend.stage, 'media');
  assert.deepEqual(pending.team, team);

  const answered = answerPress(pending.team, pending.weekend.payout, 0, 1, true);
  assert.equal(answered.team.fans, 60);
  assert.equal(answered.team.trust, 50);
  assert.equal(answered.team.owner, 58);
  assert.deepEqual(answered.payout.interview[0].impact, { owner: 4, trust: -4, fans: 7 });
  saveGame(storage, {
    ...pending,
    team: answered.team,
    weekend: { ...pending.weekend, payout: answered.payout },
  });
  const saved = loadGame(storage);
  assert.equal(saved.team.balance, team.balance);
  assert.equal(saved.weekend.stage, 'media');
  assert.equal(saved.weekend.payout.interview.length, 1);
  assert.deepEqual(answerPress(saved.team, saved.weekend.payout, 0, 0, false), answered);
  const second = answerPress(saved.team, saved.weekend.payout, 1, 0, false);
  const third = answerPress(second.team, second.payout, 2, 2, false);
  assert.ok(interviewComplete(third.payout));
  assert.deepEqual(pressImpact(third.payout.interview), { owner: 3, trust: 1, fans: 12 });
  assert.deepEqual(answerPress(third.team, third.payout, 3, 0, true), third);
  assert.equal(saved.career.results.length, 1);
});

test('old press results are settled and old pending interviews start with three unanswered rounds', () => {
  const { owner, ...team } = newTeam();
  const base = {
    version: 3, pilot, career: recordFinish(newCareer(), 10), guideSeen: true, team,
    weekend: { stage: 'race', seed: 42, tyre: 'medium', race: save(finishedRace()), counted: true,
      payout: { prize: 1000, teamBonus: 300, sponsor: 0, media: 'team' } },
  };
  const done = loadGame(storageWith([saveKey, JSON.stringify(base)]));
  assert.ok(interviewComplete(done.weekend.payout));
  assert.equal(done.weekend.payout.raceImpact, null);
  assert.equal(done.team.owner, 50);
  assert.equal(done.team.balance, team.balance);
  base.weekend.stage = 'media';
  base.weekend.payout.media = null;
  const pending = loadGame(storageWith([saveKey, JSON.stringify(base)]));
  assert.equal(pending.weekend.stage, 'media');
  assert.equal(interviewComplete(pending.weekend.payout), false);
  assert.deepEqual(pending.weekend.payout.interview, []);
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

test('shop only debits a new purchase and preserves the selected paint on reload', () => {
  const initial = newTeam();
  assert.ok(ownsLivery(initial, 'blue'));
  assert.equal(buyLivery(initial, 'violet'), initial);
  const bought = buyLivery(initial, 'copper');
  assert.equal(bought.balance, 550);
  assert.ok(ownsLivery(bought, 'copper'));
  assert.equal(buyLivery(bought, 'copper'), bought);
  const storage = storageWith();
  const initialSave = loadGame(storage);
  const withPaint = { ...initialSave, pilot: { ...pilot, livery: 'copper' }, team: bought };
  saveGame(storage, withPaint);
  assert.deepEqual(loadGame(storage), withPaint);
});

test('v3 saves without a collection keep their existing budget and equipped starter paint', () => {
  const { ownedLiveries, ...oldTeam } = { ...newTeam(), balance: 4321 };
  const career = { version: 3, pilot, career: newCareer(), guideSeen: true, team: oldTeam,
    weekend: { stage: 'career', seed: 42, tyre: 'medium', race: null, counted: false } };
  const migrated = loadGame(storageWith([saveKey, JSON.stringify(career)]));
  assert.equal(migrated.pilot.livery, 'blue');
  assert.equal(migrated.team.balance, 4321);
  assert.deepEqual(migrated.team.ownedLiveries, []);
});
