import { leagues, shopLiveries, starterLiveries } from './career.js';
import type { Livery, ShopLivery } from './career.js';
import { pressQuestions } from './press.js';
import type { PressAnswer } from './press.js';

export interface Team {
  balance: number;
  owner: number;
  trust: number;
  fans: number;
  fitness: number;
  cornering: number;
  ownedLiveries: ShopLivery[];
}

export const relationships = {
  owner: 'Patron',
  trust: 'Takım',
  fans: 'Taraftar',
} as const;

export type Relationship = keyof typeof relationships;
export type RelationshipImpact = Pick<Team, Relationship>;

export interface Payout {
  prize: number;
  teamBonus: number;
  sponsor: number;
  ownerBonus: number;
  raceImpact: RelationshipImpact | null;
  media: 'team' | 'driver' | null;
  interview: PressAnswer[];
}

export type Preparation = 'cornering' | 'recovery';

const maxCornering = 3;
export const sponsorFanTarget = 60;
export const engineerDiscountAt = 70;
export const ownerBonusAt = 70;

export function newTeam(): Team {
  return { balance: 1200, owner: 50, trust: 50, fans: 50, fitness: 100, cornering: 0, ownedLiveries: [] };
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
  return payout.prize + payout.teamBonus + payout.sponsor + payout.ownerBonus;
}

function applyImpact(team: Team, amount: RelationshipImpact) {
  const owner = clampRating(team.owner + amount.owner);
  const trust = clampRating(team.trust + amount.trust);
  const fans = clampRating(team.fans + amount.fans);
  return {
    team: { ...team, owner, trust, fans },
    impact: { owner: owner - team.owner, trust: trust - team.trust, fans: fans - team.fans },
  };
}

export function rewardRace(team: Team, league: number, rank: number, endCondition: number) {
  const target = leagues[league]!.target;
  const hitTarget = rank <= target;
  const reaction = rank <= 3 ? { owner: 8, trust: 6, fans: 8 } :
    hitTarget ? { owner: 4, trust: 4, fans: 3 } :
      { owner: -5, trust: -3, fans: rank <= 10 ? 1 : -4 };
  const result = applyImpact(team, reaction);
  const payout: Payout = {
    prize: 800 + (20 - rank) * 60 + league * 180,
    teamBonus: hitTarget ? 300 + league * 100 : 0,
    sponsor: rank <= 10 && team.fans >= sponsorFanTarget ? 250 + league * 100 : 0,
    ownerBonus: hitTarget && team.owner >= ownerBonusAt ? 200 + league * 80 : 0,
    raceImpact: result.impact,
    media: null,
    interview: [],
  };
  return {
    team: {
      ...result.team,
      balance: team.balance + payoutTotal(payout),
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

export function interviewComplete(payout: Payout) {
  return payout.media !== null || payout.interview.length >= pressQuestions.length;
}

export function answerPress(team: Team, payout: Payout, question: number, option: number, onCue: boolean) {
  if (interviewComplete(payout) || question !== payout.interview.length) return { team, payout };
  const effect = pressQuestions[question]?.options[option]?.effect;
  if (!effect) return { team, payout };
  const boost = (value: number) => value > 0 && onCue ? value + 1 : value;
  const reaction = applyImpact(team, { owner: boost(effect.owner), trust: boost(effect.trust), fans: boost(effect.fans) });
  return {
    team: reaction.team,
    payout: { ...payout, interview: [...payout.interview, { option, onCue, impact: reaction.impact }] },
  };
}

function validInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function parseTeam(value: unknown): Team | null {
  if (!value || typeof value !== 'object') return null;
  const { balance, owner = 50, trust, fans, fitness, cornering, ownedLiveries = [] } = value as Partial<Team>;
  if (!validInteger(balance, 0) || !validInteger(owner, 0, 100) || !validInteger(trust, 0, 100) || !validInteger(fans, 0, 100) ||
    !validInteger(fitness, 60, 100) || !validInteger(cornering, 0, maxCornering) ||
    !Array.isArray(ownedLiveries) || !ownedLiveries.every(isShopLivery)) return null;
  return { balance, owner, trust, fans, fitness, cornering, ownedLiveries: [...new Set(ownedLiveries)] };
}

function validImpact(value: unknown): value is RelationshipImpact {
  if (!value || typeof value !== 'object') return false;
  const { owner, trust, fans } = value as Partial<RelationshipImpact>;
  return validInteger(owner, -100, 100) && validInteger(trust, -100, 100) && validInteger(fans, -100, 100);
}

function validPressAnswer(value: unknown, question: number): value is PressAnswer {
  if (!value || typeof value !== 'object') return false;
  const { option, onCue, impact } = value as Partial<PressAnswer>;
  const count = pressQuestions[question]?.options.length ?? 0;
  return validInteger(option, 0, count - 1) && typeof onCue === 'boolean' && validImpact(impact);
}

export function parsePayout(value: unknown): Payout | null {
  if (!value || typeof value !== 'object') return null;
  const { prize, teamBonus, sponsor, ownerBonus = 0, raceImpact = null, media, interview = [] } = value as Partial<Payout>;
  if (!validInteger(prize, 1) || !validInteger(teamBonus, 0) || !validInteger(sponsor, 0) ||
    !validInteger(ownerBonus, 0) || (raceImpact !== null && !validImpact(raceImpact)) ||
    (media !== null && media !== 'team' && media !== 'driver') ||
    !Array.isArray(interview) || interview.length > pressQuestions.length || !interview.every(validPressAnswer) ||
    (media !== null && interview.length > 0)) return null;
  return { prize, teamBonus, sponsor, ownerBonus, raceImpact, media, interview };
}
