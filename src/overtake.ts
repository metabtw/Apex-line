export type Lane = -1 | 0 | 1;
export type Direction = -1 | 1;

export const lanes = [-1, 0, 1] as const;
export const laneNames = { [-1]: 'Sol', 0: 'Orta', 1: 'Sağ' } as const;
export const waveDurationMs = 1650;

export function trafficOpenings(seed: number, lap: number): readonly Lane[] {
  let state = (seed ^ Math.imul(lap, 0x9e3779b9)) >>> 0;
  state = Math.imul(state ^ (state >>> 16), 0x7feb352d) >>> 0;
  const first = (state >>> 11) & 1 ? -1 : 1;
  const opposite = first === -1 ? 1 : -1;
  const second = (state >>> 19) & 1 ? 0 : opposite;
  const third = second === 0 ? opposite : (state >>> 23) & 1 ? first : 0;
  return [first, second, third];
}

export function shiftLane(lane: Lane, direction: Direction): Lane {
  if (direction === -1) return lane === 1 ? 0 : -1;
  return lane === -1 ? 0 : 1;
}

export function swipeDirection(dx: number, dy: number): Direction | null {
  return Math.abs(dx) >= 24 && Math.abs(dx) > Math.abs(dy) * 1.25 ? (dx < 0 ? -1 : 1) : null;
}
