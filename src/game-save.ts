import { newCareer, parseCareer, parsePilot } from './career.js';
import type { Career, Pilot } from './career.js';
import { restore, save } from './race.js';
import type { Race, Tyre } from './race.js';
import { interviewComplete, newTeam, ownsLivery, parsePayout, parseTeam } from './team.js';
import type { Payout, Team } from './team.js';

export type Stage = 'career' | 'garage' | 'qualifying' | 'race' | 'media';

export interface Weekend {
  stage: Stage;
  seed: number;
  tyre: Tyre;
  race: Race | null;
  counted: boolean;
  payout: Payout | null;
}

export interface Game {
  pilot: Pilot | null;
  guideSeen: boolean;
  career: Career;
  team: Team;
  weekend: Weekend;
}

export const saveKey = 'apex-line:career:v3';
const careerKey = 'apex-line:career:v2';
const legacyKey = 'apex-line:weekend:v1';

export function newWeekend(stage: Stage = 'career', tyre: Tyre = 'medium'): Weekend {
  return {
    stage,
    seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
    tyre,
    race: null,
    counted: false,
    payout: null,
  };
}

function parseWeekend(value: unknown): Weekend {
  if (!value || typeof value !== 'object') throw new Error('Invalid weekend');
  const { stage, seed, tyre, race: rawRace, counted, payout: rawPayout } =
    value as Partial<Omit<Weekend, 'race'> & { race: string }>;
  if (!stage || !['career', 'garage', 'qualifying', 'race', 'media'].includes(stage) ||
    typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
    !tyre || !['soft', 'medium', 'hard', 'wet'].includes(tyre)) throw new Error('Invalid weekend');

  let race: Race | null = null;
  if (stage === 'race' || stage === 'media') {
    if (typeof rawRace !== 'string') throw new Error('Missing race');
    race = restore(rawRace);
  }
  const payout = parsePayout(rawPayout);
  if ((rawPayout != null && !payout) ||
    (payout && (race?.phase !== 'finished' || counted !== true)) ||
    (stage === 'media' && (!payout || interviewComplete(payout)))) throw new Error('Invalid payout state');
  return { stage, seed, tyre, race, counted: counted === true, payout };
}

function readCareerSave(storage: Pick<Storage, 'getItem'>, key: string, version: 2 | 3): Game | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    let pilot = parsePilot(data?.pilot);
    const career = parseCareer(data?.career);
    const team = version === 3 ? parseTeam(data?.team) : newTeam();
    if (data?.version !== version || !pilot || !career || !team || typeof data.guideSeen !== 'boolean') return null;
    if (!ownsLivery(team, pilot.livery)) pilot = { ...pilot, livery: 'red' };
    return { pilot, career, team, guideSeen: data.guideSeen, weekend: parseWeekend(data.weekend) };
  } catch {
    return null;
  }
}

export function loadGame(storage: Pick<Storage, 'getItem'>): Game {
  const existing = readCareerSave(storage, saveKey, 3) ?? readCareerSave(storage, careerKey, 2);
  if (existing) return existing;

  const game: Game = { pilot: null, guideSeen: false, career: newCareer(), team: newTeam(), weekend: newWeekend() };
  try {
    const legacy = storage.getItem(legacyKey);
    if (legacy) game.weekend = parseWeekend(JSON.parse(legacy));
  } catch {
    // Storage may be unavailable or the previous save corrupted.
  }
  return game;
}

export function saveGame(storage: Pick<Storage, 'setItem'>, game: Game) {
  try {
    const { race, ...weekend } = game.weekend;
    storage.setItem(saveKey, JSON.stringify({
      ...game,
      version: 3,
      weekend: { ...weekend, race: race ? save(race) : null },
    }));
  } catch {
    // Continue in memory when the browser blocks saving.
  }
}
