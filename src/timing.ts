export const reactionLimit = 1700;

export interface Press {
  at: number;
  delay: number;
}

export function readPress(timestamp: number, now: number, origin: number): Press {
  const monotonic = timestamp >= origin && origin > 0 ? timestamp - origin : timestamp;
  // Browsers may supply a navigation-relative, epoch-based, or unavailable timestamp.
  const at = Number.isFinite(monotonic) && monotonic > 0 && monotonic <= now ? monotonic : now;
  return { at, delay: now - at };
}

export function measureReaction(signal: number | undefined, press: number) {
  if (signal === undefined || press < signal) return { milliseconds: null, early: true };
  const elapsed = press - signal;
  return { milliseconds: elapsed <= reactionLimit ? elapsed : null, early: false };
}
