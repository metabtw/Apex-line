import { standings } from './race.js';
import type { Race } from './race.js';

export const trackWidth = 780;
export const trackHeight = 420;
const distancePerLap = 0.068;

interface Point { x: number; y: number; }

export interface Placement {
  id: number;
  offset: number;
  lane: number;
}

const corners: Point[] = [
  { x: 534, y: 337 }, { x: 649, y: 325 }, { x: 710, y: 259 }, { x: 683, y: 190 },
  { x: 610, y: 166 }, { x: 552, y: 101 }, { x: 463, y: 83 }, { x: 393, y: 132 },
  { x: 346, y: 198 }, { x: 286, y: 196 }, { x: 230, y: 116 }, { x: 139, y: 98 },
  { x: 80, y: 155 }, { x: 91, y: 248 }, { x: 150, y: 321 }, { x: 305, y: 340 },
];

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

function buildTrack() {
  const vertices: Point[] = [];
  for (let i = 0; i < corners.length; i++) {
    const a = corners.at(i - 1)!;
    const b = corners[i]!;
    const c = corners[(i + 1) % corners.length]!;
    const d = corners[(i + 2) % corners.length]!;
    for (let j = 0; j < 32; j++) {
      const t = j / 32;
      vertices.push({ x: cubic(a.x, b.x, c.x, d.x, t), y: cubic(a.y, b.y, c.y, d.y, t) });
    }
  }
  vertices.push(vertices[0]!);
  const distances = [0];
  for (let i = 1; i < vertices.length; i++) {
    const previous = vertices[i - 1]!;
    const current = vertices[i]!;
    distances.push(distances[i - 1]! + Math.hypot(current.x - previous.x, current.y - previous.y));
  }
  const total = distances.at(-1)!;
  const segmentCount = 720;
  const samples: Point[] = [];
  let step = 1;
  for (let i = 0; i < segmentCount; i++) {
    const target = i / segmentCount * total;
    while (distances[step]! < target) step++;
    const before = vertices[step - 1]!;
    const after = vertices[step]!;
    const fraction = (target - distances[step - 1]!) / (distances[step]! - distances[step - 1]!);
    samples.push({ x: mix(before.x, after.x, fraction), y: mix(before.y, after.y, fraction) });
  }
  return samples;
}

function mix(from: number, to: number, fraction: number) {
  return from + (to - from) * fraction;
}

export const trackPoints = buildTrack();

export function trackPose(progress: number, lane = 0) {
  const index = ((progress % 1 + 1) % 1) * trackPoints.length;
  const start = trackPoints[Math.floor(index)]!;
  const next = trackPoints[(Math.floor(index) + 1) % trackPoints.length]!;
  const angle = Math.atan2(next.y - start.y, next.x - start.x);
  const fraction = index % 1;
  return {
    x: mix(start.x, next.x, fraction) - Math.sin(angle) * lane,
    y: mix(start.y, next.y, fraction) + Math.cos(angle) * lane,
    angle,
  };
}

// The live view uses a compressed race distance because the engine resolves complete laps.
export function visualProgress(lap: number, lapFraction = 0) {
  return (lap + Math.min(1, Math.max(0, lapFraction))) * distancePerLap;
}

export function gridSlot(rank: number) {
  return { offset: 0.018 + rank * 0.012, lane: rank % 2 ? 13 : -13 };
}

export function trackPlacements(race: Race): Placement[] {
  const ordered = standings(race);
  let offset = 0;
  return ordered.map((driver, rank) => {
    if (race.phase === 'start') {
      return { id: driver.id, ...gridSlot(rank) };
    }
    if (rank > 0) {
      const gap = driver.time - ordered[rank - 1]!.time;
      offset += 0.020 + Math.min(0.021, Math.log1p(gap) * 0.006);
    }
    return { id: driver.id, offset, lane: (driver.id % 3 - 1) * 12 };
  });
}

export function movePlacement(from: Placement, to: Placement, deltaMs: number): Placement {
  const smoothing = 1 - Math.exp(-Math.max(0, deltaMs) / 240);
  return { id: to.id, offset: mix(from.offset, to.offset, smoothing), lane: mix(from.lane, to.lane, smoothing) };
}
