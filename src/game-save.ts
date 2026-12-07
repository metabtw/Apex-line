import { newCareer, parseCareer, parsePilot } from './career.js';
import type { Career, Pilot } from './career.js';
import { restore, save } from './race.js';
import type { Race, Tyre } from './race.js';

export type Stage = 'career' | 'garage' | 'qualifying' | 'race';

export interface Weekend {
  stage: Stage;
  seed: number;
  tyre: Tyre;
  race: Race | null;
  counted: boolean;
}

export interface Game {
  pilot: Pilot | null;
  guideSeen: boolean;
  career: Career;
  weekend: Weekend;
}

const key = 'apex-line:career:v2';
const legacyKey = 'apex-line:weekend:v1';

export function newWeekend(stage: Stage = 'career', tyre: Tyre = 'medium'): Weekend {
  return {
    stage,
    seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
    tyre,
    race: null,
    counted: false,
  };
}

function parseWeekend(value: unknown): Weekend {
  if (!value || typeof value !== 'object') throw new Error('Invalid weekend');
  const { stage, seed, tyre, race, counted } = value as Partial<Omit<Weekend, 'race'> & { race: string }>;
  if (!stage || !['career', 'garage', 'qualifying', 'race'].includes(stage) ||
    typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
    !tyre || !['soft', 'medium', 'hard', 'wet'].includes(tyre) ||
    (stage === 'race' && typeof race !== 'string')) throw new Error('Invalid weekend');
  return {
    stage,
    seed,
    tyre,
    race: stage === 'race' ? restore(race!) : null,
    counted: counted === true,
  };
}

export function loadGame(storage: Pick<Storage, 'getItem'>): Game {
  const game: Game = { pilot: null, guideSeen: false, career: newCareer(), weekend: newWeekend() };
  try {
    const raw = storage.getItem(key);
    if (raw) {
      const data = JSON.parse(raw);
      const pilot = parsePilot(data?.pilot);
      const career = parseCareer(data?.career);
      if (data?.version === 2 && pilot && career && typeof data.guideSeen === 'boolean') {
        return { pilot, career, guideSeen: data.guideSeen, weekend: parseWeekend(data.weekend) };
      }
    }
  } catch {
    // Recover an earlier weekend if the current save cannot be read.
  }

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
    storage.setItem(key, JSON.stringify({
      ...game,
      version: 2,
      weekend: { ...weekend, race: race ? save(race) : null },
    }));
  } catch {
    // Continue in memory when the browser blocks saving.
  }
}
