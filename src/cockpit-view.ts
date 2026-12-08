import { lanes } from './overtake.js';
import type { Lane } from './overtake.js';

const width = 780;
const height = 420;
const horizon = 149;

interface Frame {
  opening: Lane;
  camera: number;
  approach: number;
  travel: number;
  wet: boolean;
  color: string;
  rivals: readonly [string, string];
}

type Point = readonly [number, number];

function polygon(context: CanvasRenderingContext2D, color: string, points: readonly Point[]) {
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(...points[0]!);
  for (const point of points.slice(1)) context.lineTo(...point);
  context.closePath();
  context.fill();
}

function roadPoint(lane: number, depth: number, camera: number): Point {
  const perspective = depth ** 1.28;
  return [width / 2 + lane * (10 + 130 * perspective) - camera * (9 + 103 * perspective),
    horizon + (height + 22 - horizon) * perspective];
}

function paintBackground(context: CanvasRenderingContext2D, wet: boolean) {
  const sky = context.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, wet ? '#182637' : '#171e31');
  sky.addColorStop(1, wet ? '#8493a2' : '#ce876d');
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  polygon(context, wet ? '#4e5a6b' : '#745354',
    [[0, 121], [79, 93], [130, 116], [210, 79], [319, 124], [368, 133], [443, 114], [552, 68],
      [618, 96], [663, 91], [780, 121], [780, 172], [0, 172]]);
  polygon(context, wet ? '#334154' : '#463644',
    [[0, 130], [123, 121], [186, 139], [285, 129], [345, 144], [423, 145], [514, 111],
      [640, 129], [693, 115], [780, 127], [780, 187], [0, 187]]);
  const ground = context.createLinearGradient(0, horizon, 0, height);
  ground.addColorStop(0, wet ? '#313d4a' : '#574249');
  ground.addColorStop(1, wet ? '#212d3b' : '#35232e');
  context.fillStyle = ground;
  context.fillRect(0, horizon, width, height - horizon);
}

function paintRoad(context: CanvasRenderingContext2D, frame: Frame) {
  const { camera, wet, travel } = frame;
  const band = (left: number, right: number, start: number, end: number, color: string) =>
    polygon(context, color, [roadPoint(left, start, camera), roadPoint(right, start, camera),
      roadPoint(right, end, camera), roadPoint(left, end, camera)]);
  band(-2.3, 2.3, 0, 1, wet ? '#738391' : '#8c6260');
  band(-1.85, 1.85, 0, 1, '#d4c6c0');
  band(-1.72, 1.72, 0, 1, wet ? '#293746' : '#292a35');
  band(-0.57, 0.57, 0, 1, wet ? '#405063' : '#383a46');

  for (const edge of [-1, 1]) {
    for (let i = 0; i < 13; i++) {
      const start = ((i / 13 + travel) % 1 + 1) % 1;
      const end = Math.min(1, start + 0.041);
      band(edge * 1.72, edge * 1.92, start, end, wet ? '#b77471' : '#ed7566');
    }
    for (let i = 0; i < 8; i++) {
      const start = ((i / 8 + travel) % 1 + 1) % 1;
      band(edge * 0.55, edge * 0.58, start, Math.min(1, start + 0.054), '#e9e5df9a');
    }
  }
}

function paintRival(context: CanvasRenderingContext2D, lane: Lane, depth: number, frame: Frame, color: string) {
  const [x, y] = roadPoint(lane, depth, frame.camera);
  const scale = 0.24 + depth * 1.25;
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.fillStyle = '#11141c9c';
  context.beginPath();
  context.ellipse(3, 4, 45, 10, 0, 0, Math.PI * 2);
  context.fill();

  for (const side of [-1, 1]) {
    context.fillStyle = '#11131b';
    context.beginPath();
    context.roundRect(side * 30 - 9, -18, 18, 22, 4);
    context.fill();
    context.fillStyle = '#5d636e';
    context.fillRect(side * 30 - 4, -15, 8, 3);
  }
  polygon(context, color, [[-25, -8], [-17, -20], [-10, -27], [10, -27], [17, -20], [25, -8], [14, 0], [-14, 0]]);
  polygon(context, '#181923', [[-18, -13], [-9, -20], [9, -20], [18, -13], [14, -5], [-14, -5]]);
  context.fillStyle = color;
  context.fillRect(-31, -27, 62, 8);
  context.fillStyle = '#f5eee3a8';
  context.fillRect(-31, -26, 62, 2);
  context.fillStyle = '#ff5754';
  context.fillRect(-3, -8, 6, 4);
  if (frame.wet) {
    context.fillStyle = '#c6d9ea30';
    context.beginPath();
    context.ellipse(0, 11, 42, 7, 0, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function paintDriver(context: CanvasRenderingContext2D, color: string, camera: number) {
  polygon(context, '#0c101b', [[0, 420], [0, 369], [95, 384], [239, 395], [329, 364], [451, 364],
    [541, 395], [685, 384], [780, 369], [780, 420]]);
  polygon(context, color, [[254, 420], [331, 371], [449, 371], [526, 420]]);
  polygon(context, '#151925', [[278, 420], [345, 377], [435, 377], [502, 420]]);
  context.strokeStyle = '#202532';
  context.lineWidth = 13;
  context.beginPath();
  context.arc(390, 416, 53, Math.PI * 1.09, Math.PI * 1.91);
  context.stroke();
  context.fillStyle = '#202936';
  context.fillRect(368, 383, 44, 15);
  context.fillStyle = '#70d9a0';
  context.fillRect(377, 386, 26, 3);
  polygon(context, '#141927', [[376 - camera * 6, 420], [384 - camera * 6, 312], [396 - camera * 6, 312], [404 - camera * 6, 420]]);
  context.fillStyle = color;
  context.fillRect(388 - camera * 6, 317, 4, 44);
}

export class CockpitView {
  private readonly context: CanvasRenderingContext2D | null;
  private current: Frame | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d', { alpha: false });
    if (this.context) new ResizeObserver(() => this.resize()).observe(canvas);
  }

  paint(frame: Frame) {
    this.current = frame;
    const context = this.context;
    if (!context) return;
    context.setTransform(this.canvas.width / width, 0, 0, this.canvas.height / height, 0, 0);
    paintBackground(context, frame.wet);
    paintRoad(context, frame);
    let index = 0;
    for (const lane of lanes) {
      if (lane === frame.opening) continue;
      const depth = 0.34 + frame.approach * 0.57 + (index === 0 ? 0 : -0.06);
      paintRival(context, lane, depth, frame, frame.rivals[index]!);
      index++;
    }
    paintDriver(context, frame.color, frame.camera);
  }

  private resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const renderWidth = Math.round(this.canvas.clientWidth * ratio);
    const renderHeight = Math.round(this.canvas.clientHeight * ratio);
    if (!renderWidth || !renderHeight || (this.canvas.width === renderWidth && this.canvas.height === renderHeight)) return;
    this.canvas.width = renderWidth;
    this.canvas.height = renderHeight;
    if (this.current) this.paint(this.current);
  }
}
