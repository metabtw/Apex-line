import { leagues, shopLiveries, starterLiveries } from './career.js';
import type { Livery, ShopLivery } from './career.js';

export interface Team {
  balance: number;
  trust: number;
  fans: number;
  fitness: number;
  cornering: number;
  ownedLiveries: ShopLivery[];
}

export const mediaChoices = {
  team: { label: 'Ekibi öne çıkar', trust: 8, fans: -2 },
  driver: { label: 'Kendi performansını öne çıkar', trust: -5, fans: 10 },
} as const;

export type MediaChoice = keyof typeof mediaChoices;

export interface Payout {
  prize: number;
  teamBonus: number;
  sponsor: number;
  media: MediaChoice | null;
}

export type Preparation = 'cornering' | 'recovery';

const maxCornering = 3;
export const sponsorFanTarget = 60;
export const engineerDiscountAt = 70;

export function newTeam(): Team {
  return { balance: 1200, trust: 50, fans: 50, fitness: 100, cornering: 0, ownedLiveries: [] };
}

function isShopLivery(value: unknown): value is ShopLivery {
  return typeof value === 'string' && Object.hasOwn(shopLiveries, value);
}

export function ownsLivery(team: Team, livery: Livery) {
  return Object.hasOwn(starterLiveries, livery) || (isShopLivery(livery) && team.ownedLiveries.includes(livery));
}

export function buyLivery(team: Team, livery: ShopLivery) {
  const { cost } = shopLiveries[livery];
  if (ownsLivery(team, livery) || team.balance < cost) return team;
  return { ...team, balance: team.balance - cost, ownedLiveries: [...team.ownedLiveries, livery] };
}

function clampRating(value: number) {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function payoutTotal(payout: Payout) {
  return payout.prize + payout.teamBonus + payout.sponsor;
}

export function rewardRace(team: Team, league: number, rank: number, endCondition: number) {
  const target = leagues[league]!.target;
  const payout: Payout = {
    prize: 800 + (20 - rank) * 60 + league * 180,
    teamBonus: rank <= target ? 300 + league * 100 : 0,
    sponsor: rank <= 10 && team.fans >= sponsorFanTarget ? 250 + league * 100 : 0,
    media: null,
  };
  return {
    team: {
      ...team,
      balance: team.balance + payoutTotal(payout),
      trust: clampRating(team.trust + (rank <= target ? 4 : -2)),
      fans: clampRating(team.fans + (rank <= 3 ? 3 : 0)),
      fitness: Math.max(60, clampRating(endCondition + 12)),
    },
    payout,
  };
}

export function preparationOffer(team: Team, kind: Preparation) {
  if (kind === 'cornering') {
    return { cost: 550 + team.cornering * 350, complete: team.cornering >= maxCornering };
  }
  return { cost: team.trust >= engineerDiscountAt ? 240 : 300, complete: team.fitness >= 100 };
}

export function prepare(team: Team, kind: Preparation): Team {
  const { complete, cost } = preparationOffer(team, kind);
  if (complete || team.balance < cost) return team;
  const balance = team.balance - cost;
  return kind === 'cornering'
    ? { ...team, balance, cornering: team.cornering + 1 }
    : { ...team, balance, fitness: Math.min(100, team.fitness + 20) };
}

export function corneringWindow(team: Team) {
  return { targetWidth: 230 + team.cornering * 30, tolerance: 550 + team.cornering * 70 };
}

export function answerMedia(team: Team, payout: Payout, choice: MediaChoice) {
  if (payout.media !== null) return { team, payout };
  const effect = mediaChoices[choice];
  return {
    team: {
      ...team,
      trust: clampRating(team.trust + effect.trust),
      fans: clampRating(team.fans + effect.fans),
    },
    payout: { ...payout, media: choice },
  };
}

function validInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function parseTeam(value: unknown): Team | null {
  if (!value || typeof value !== 'object') return null;
  const { balance, trust, fans, fitness, cornering, ownedLiveries = [] } = value as Partial<Team>;
  if (!validInteger(balance, 0) || !validInteger(trust, 0, 100) || !validInteger(fans, 0, 100) ||
    !validInteger(fitness, 60, 100) || !validInteger(cornering, 0, maxCornering) ||
    !Array.isArray(ownedLiveries) || !ownedLiveries.every(isShopLivery)) return null;
  return { balance, trust, fans, fitness, cornering, ownedLiveries: [...new Set(ownedLiveries)] };
}

export function parsePayout(value: unknown): Payout | null {
  if (!value || typeof value !== 'object') return null;
  const { prize, teamBonus, sponsor, media } = value as Partial<Payout>;
  if (!validInteger(prize, 1) || !validInteger(teamBonus, 0) || !validInteger(sponsor, 0) ||
    (media !== null && (typeof media !== 'string' || !Object.hasOwn(mediaChoices, media)))) return null;
  return { prize, teamBonus, sponsor, media };
}
