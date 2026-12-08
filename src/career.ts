export const starterLiveries = {
  red: { name: 'Kırmızı', hex: '#ff504b' },
  blue: { name: 'Mavi', hex: '#81c8ff' },
  green: { name: 'Yeşil', hex: '#70d9a0' },
  gold: { name: 'Altın', hex: '#f1c453' },
} as const;

export const shopLiveries = {
  copper: { name: 'Bakır Şimşek', hex: '#f89156', cost: 650 },
  frost: { name: 'Buz Beyazı', hex: '#ebf6fb', cost: 950 },
  violet: { name: 'Mor Alacakaranlık', hex: '#be9aff', cost: 1300 },
} as const;

export const liveries = { ...starterLiveries, ...shopLiveries };
export type Livery = keyof typeof liveries;
export type ShopLivery = keyof typeof shopLiveries;

export interface Pilot {
  firstName: string;
  lastName: string;
  number: number;
  livery: Livery;
}

export const leagues = [
  { name: 'Karting', target: 16 },
  { name: 'Apex 4', target: 14 },
  { name: 'Apex 3', target: 12 },
  { name: 'Apex 2', target: 10 },
  { name: 'Apex 1', target: 8 },
] as const;

export const racesPerSeason = 3;
const pointsByPlace = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

export interface Career {
  league: number;
  season: number;
  results: number[];
  bestReaction: number | null;
}

export function newCareer(): Career {
  return { league: 0, season: 1, results: [], bestReaction: null };
}

function validRank(rank: number) {
  return Number.isInteger(rank) && rank >= 1 && rank <= 20;
}

export function pointsFor(rank: number) {
  return pointsByPlace[rank - 1] ?? 0;
}

export function seasonSummary(career: Career) {
  const target = leagues[career.league]!.target;
  const hits = career.results.filter(rank => rank <= target).length;
  return {
    target,
    hits,
    points: career.results.reduce((sum, rank) => sum + pointsFor(rank), 0),
    complete: career.results.length === racesPerSeason,
    qualified: hits >= 2,
  };
}

export function recordFinish(career: Career, rank: number): Career {
  if (!validRank(rank) || seasonSummary(career).complete) throw new Error('Invalid race result');
  return { ...career, results: [...career.results, rank] };
}

export function nextSeason(career: Career): Career {
  const summary = seasonSummary(career);
  if (!summary.complete) throw new Error('Season is still active');
  const league = summary.qualified ? Math.min(career.league + 1, leagues.length - 1) : career.league;
  return { ...career, league, season: career.season + 1, results: [] };
}

export function recordReaction(career: Career, milliseconds: number): Career {
  const reaction = Math.round(milliseconds);
  if (!Number.isFinite(reaction) || reaction < 0 || reaction > 1700) return career;
  if (career.bestReaction !== null && career.bestReaction <= reaction) return career;
  return { ...career, bestReaction: reaction };
}

export function launchBonus(career: Career): number {
  if (career.bestReaction === null) return 0;
  if (career.bestReaction <= 300) return 60;
  return career.bestReaction <= 500 ? 30 : 0;
}

export function parsePilot(value: unknown): Pilot | null {
  if (!value || typeof value !== 'object') return null;
  const { firstName, lastName, number, livery } = value as Partial<Pilot>;
  if (typeof firstName !== 'string' || typeof lastName !== 'string' ||
    typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > 99 ||
    typeof livery !== 'string' || !Object.hasOwn(liveries, livery)) return null;

  const first = firstName.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const last = lastName.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const name = /^\p{L}[\p{L}\p{M} .’'\p{Pd}]*$/u;
  if (first.length > 32 || last.length > 32 || !name.test(first) || !name.test(last)) return null;
  return { firstName: first, lastName: last, number, livery };
}

export function parseCareer(value: unknown): Career | null {
  if (!value || typeof value !== 'object') return null;
  const { league, season, results, bestReaction } = value as Partial<Career>;
  if (typeof league !== 'number' || !Number.isInteger(league) || league < 0 || league >= leagues.length ||
    typeof season !== 'number' || !Number.isSafeInteger(season) || season < 1 ||
    !Array.isArray(results) || results.length > racesPerSeason || !results.every(validRank) ||
    (bestReaction !== null && (typeof bestReaction !== 'number' || !Number.isInteger(bestReaction) ||
      bestReaction < 0 || bestReaction > 1700))) return null;
  return { league, season, results, bestReaction };
}
