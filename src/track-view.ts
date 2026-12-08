import type { Race } from './race.js';
import {
  gridSlot, movePlacement, trackHeight, trackPlacements, trackPoints, trackPose, trackWidth, visualProgress,
} from './track-motion.js';
import type { Placement } from './track-motion.js';

const rivalColors = ['#80c9ff', '#ffd56c', '#65dab6', '#eb815e', '#e3e5e9', '#a491ee', '#6f9e56'];
export const rivalColor = (id: number) => rivalColors[id % rivalColors.length]!;

function traceTrack(context: CanvasRenderingContext2D, offset = 0, from = 0, to = 1) {
  const steps = Math.ceil((to - from) * trackPoints.length);
  context.beginPath();
  for (let i = 0; i <= steps; i++) {
    const point = trackPose(from + i / steps * (to - from), offset);
    if (i === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  }
  if (to - from === 1) context.closePath();
}

function paintTerrain(context: CanvasRenderingContext2D, wet: boolean) {
  const earth = context.createLinearGradient(0, 0, trackWidth, trackHeight);
  earth.addColorStop(0, wet ? '#252f3d' : '#422d31');
  earth.addColorStop(0.52, wet ? '#313d44' : '#715048');
  earth.addColorStop(1, wet ? '#272d38' : '#4b3031');
  context.fillStyle = earth;
  context.fillRect(0, 0, trackWidth, trackHeight);

  for (let row = 0; row < 29; row++) {
    context.beginPath();
    for (let x = 0; x <= trackWidth; x += 10) {
      const y = row * 17 - 34 + Math.sin(x / 92 + row * 0.24) * 27 + Math.sin(x / 42 - row * 0.12) * 9;
      if (x === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.strokeStyle = row % 5 === 0 ? '#eab9a42b' : '#eab9a413';
    context.lineWidth = row % 5 === 0 ? 1.6 : 0.65;
    context.stroke();
  }

  // Fixed coordinates keep the landscape consistent while the camera moves or the weather changes.
  let seed = 8327;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 1700; i++) {
    const x = random() * trackWidth;
    const y = random() * trackHeight;
    context.fillStyle = i % 4 === 0 ? '#f4c6a626' : '#16172032';
    context.fillRect(x, y, 1 + random() * 4, 0.8 + random() * 2);
  }
  for (let i = 0; i < 140; i++) {
    const x = random() * trackWidth;
    const y = random() * trackHeight;
    if (trackPoints.some(point => (point.x - x) ** 2 + (point.y - y) ** 2 < 47 ** 2)) continue;
    const size = 3 + random() * 5;
    context.fillStyle = '#14182257';
    context.beginPath();
    context.ellipse(x + size * 0.65, y + size * 0.5, size * 1.35, size * 0.82, 0.35, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = i % 3 === 0 ? '#657065' : '#364b47';
    context.beginPath();
    context.arc(x, y, size, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#b0b18d45';
    context.beginPath();
    context.arc(x - size * 0.25, y - size * 0.25, size * 0.42, 0, Math.PI * 2);
    context.fill();
  }
}

function paintCircuit(context: CanvasRenderingContext2D, wet: boolean) {
  paintTerrain(context, wet);
  context.lineJoin = 'round';
  traceTrack(context);
  context.strokeStyle = '#11121980';
  context.lineWidth = 78;
  context.stroke();
  context.strokeStyle = wet ? '#63747d' : '#9b7768';
  context.lineWidth = 65;
  context.stroke();
  context.strokeStyle = '#cfd2d5b5';
  context.lineWidth = 59;
  context.stroke();
  context.strokeStyle = wet ? '#242d39' : '#272930';
  context.lineWidth = 55;
  context.stroke();
  context.strokeStyle = wet ? '#323c48' : '#30323a';
  context.lineWidth = 43;
  context.stroke();

  for (const offset of [-17, 17]) {
    traceTrack(context, offset);
    context.strokeStyle = wet ? '#b9d8f021' : '#16182072';
    context.lineWidth = 2;
    context.stroke();
  }
  for (const [from, to, lane] of [[0.075, 0.20, 29], [0.26, 0.37, -29], [0.47, 0.57, 29], [0.64, 0.78, -29]] as const) {
    traceTrack(context, lane, from, to);
    context.strokeStyle = '#ebe5de';
    context.lineWidth = 7;
    context.stroke();
    context.strokeStyle = '#e56554';
    context.setLineDash([9, 9]);
    context.stroke();
    context.setLineDash([]);
  }

  const finish = trackPose(0);
  context.save();
  context.translate(finish.x, finish.y);
  context.rotate(finish.angle);
  for (let column = 0; column < 2; column++) {
    for (let row = 0; row < 9; row++) {
      context.fillStyle = (column + row) % 2 ? '#20232b' : '#edeae3';
      context.fillRect(column * 5 - 5, row * 6 - 27, 5, 6);
    }
  }
  context.restore();

  for (let rank = 0; rank < 20; rank++) {
    const { offset, lane } = gridSlot(rank);
    const grid = trackPose(-offset, lane);
    context.save();
    context.translate(grid.x, grid.y);
    context.rotate(grid.angle);
    context.strokeStyle = '#ffffff36';
    context.lineWidth = 1.4;
    context.strokeRect(-16, -8.5, 29, 17);
    context.restore();
  }

  if (wet) {
    const glaze = context.createLinearGradient(0, 0, trackWidth, trackHeight);
    glaze.addColorStop(0, '#96c2ed21');
    glaze.addColorStop(0.6, '#96c2ed00');
    glaze.addColorStop(1, '#96c2ed23');
    context.fillStyle = glaze;
    context.fillRect(0, 0, trackWidth, trackHeight);
  }
}

function drawSingleSeater(context: CanvasRenderingContext2D, x: number, y: number, angle: number, color: string, player: boolean) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  if (player) {
    context.strokeStyle = '#fbf6e4';
    context.lineWidth = 1.8;
    context.beginPath();
    context.ellipse(0, 0, 21, 14, 0, 0, Math.PI * 2);
    context.stroke();
  }

  context.fillStyle = '#080a0ec5';
  context.fillRect(-16, -10, 34, 23);
  context.fillStyle = '#0c0e15';
  for (const axle of [-12, 9]) {
    for (const side of [-1, 1]) {
      const outer = side * 10;
      context.fillRect(axle - 4, outer - 3.6, 9, 7.2);
      context.fillStyle = '#82858b';
      context.fillRect(axle - 2, outer - 1, 5, 2);
      context.fillStyle = '#0c0e15';
    }
  }
  context.fillRect(-13, -8, 26, 16);
  context.fillStyle = color;
  context.fillRect(-16, -10, 5, 20);
  context.fillRect(12, -10.5, 4.5, 21);
  context.beginPath();
  context.moveTo(-12, -5);
  context.lineTo(-7, -7.5);
  context.lineTo(3, -6);
  context.lineTo(8, -2.6);
  context.lineTo(16, -1.7);
  context.lineTo(16, 1.7);
  context.lineTo(8, 2.6);
  context.lineTo(3, 6);
  context.lineTo(-7, 7.5);
  context.lineTo(-12, 5);
  context.closePath();
  context.fill();
  context.fillStyle = '#fcf9eaaf';
  context.fillRect(-8, -0.9, 20, 1.8);
  context.fillRect(15, -8.7, 1.1, 17.4);
  context.fillStyle = '#141623';
  context.beginPath();
  context.ellipse(-1.5, 0, 4.6, 3.1, 0, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#f6e5bb';
  context.fillRect(-2.8, -1.3, 2.9, 2.6);
  context.restore();
}

export class TrackView {
  private readonly context: CanvasRenderingContext2D | null;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly scenery = new Map<boolean, HTMLCanvasElement>();
  private race: Race | null = null;
  private active = false;
  private following = false;
  private frame: number | undefined;
  private lastFrame = 0;
  private visualLap = 0;
  private placements: Placement[] = [];
  private targets: Placement[] = [];
  private playerColor = '#ff504b';
  private playerNumber = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly lapIntervalMs: number) {
    this.context = canvas.getContext('2d', { alpha: false });
    if (!this.context) return;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.reducedMotion.addEventListener('change', () => this.refreshMotion());
  }

  get available() { return this.context !== null; }
  get isFollowing() { return this.following; }

  toggleCamera() {
    this.following = !this.following;
    this.paint();
  }

  update(race: Race | null, active: boolean, color: string, number: number) {
    const previous = this.race;
    this.race = race;
    this.active = active;
    this.playerColor = color;
    this.playerNumber = number;
    if (race && race !== previous) {
      this.targets = trackPlacements(race).sort((a, b) => a.id - b.id);
      const newGrid = !previous || race.lap < previous.lap || race.phase === 'start';
      if (newGrid || this.reducedMotion.matches || race.phase === 'finished') {
        this.placements = this.targets;
        this.visualLap = race.lap;
      } else if (active) {
        this.visualLap = Math.max(this.visualLap, race.lap);
      }
    }
    this.refreshMotion();
  }

  private refreshMotion() {
    if (!this.context) return;
    if (!this.race || !this.active || this.reducedMotion.matches) {
      if (this.frame !== undefined) cancelAnimationFrame(this.frame);
      this.frame = undefined;
      if (this.race && this.reducedMotion.matches) {
        this.placements = this.targets;
        this.visualLap = this.race.lap;
      }
    } else if (this.frame === undefined) {
      this.lastFrame = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
    this.paint();
  }

  private tick = (now: number) => {
    if (!this.race || !this.active || document.hidden) {
      this.frame = undefined;
      return;
    }
    const delta = Math.min(75, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    this.visualLap = Math.min(this.race.lap + 1, this.visualLap + delta / this.lapIntervalMs);
    this.placements = this.placements.map((car, index) => movePlacement(car, this.targets[index]!, delta));
    this.paint();
    this.frame = requestAnimationFrame(this.tick);
  };

  private resize() {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(clientWidth * ratio);
    const height = Math.round(clientHeight * ratio);
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.paint();
  }

  private backdrop(wet: boolean) {
    let scene = this.scenery.get(wet);
    if (scene) return scene;
    scene = document.createElement('canvas');
    scene.width = trackWidth * 2;
    scene.height = trackHeight * 2;
    const context = scene.getContext('2d')!;
    context.scale(2, 2);
    paintCircuit(context, wet);
    this.scenery.set(wet, scene);
    return scene;
  }

  private paint() {
    const context = this.context;
    const race = this.race;
    if (!context || !race || !this.placements.length) return;
    const distance = visualProgress(this.visualLap);
    const cars = this.placements.map(car => ({ id: car.id, ...trackPose(distance - car.offset, car.lane) }));
    const player = cars.find(car => car.id === 0)!;
    const zoom = this.following ? 1.7 : 1;
    const left = Math.min(trackWidth - trackWidth / zoom, Math.max(0, player.x - trackWidth / (2 * zoom)));
    const top = Math.min(trackHeight - trackHeight / zoom, Math.max(0, player.y - trackHeight / (2 * zoom)));

    context.setTransform(this.canvas.width / trackWidth, 0, 0, this.canvas.height / trackHeight, 0, 0);
    context.scale(zoom, zoom);
    context.translate(-left, -top);
    context.drawImage(this.backdrop(race.wet), 0, 0, trackWidth, trackHeight);
    for (const car of cars) {
      if (car.id !== 0) drawSingleSeater(context, car.x, car.y, car.angle, rivalColor(car.id), false);
    }
    drawSingleSeater(context, player.x, player.y, player.angle, this.playerColor, true);

    const badge = `#${String(this.playerNumber).padStart(2, '0')}`;
    context.font = 'bold 15px ui-monospace, monospace';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#17191f';
    context.fillRect(player.x - 18, player.y - 38, 36, 22);
    context.strokeStyle = this.playerColor;
    context.lineWidth = 1.5;
    context.strokeRect(player.x - 18, player.y - 38, 36, 22);
    context.fillStyle = '#f8f4ea';
    context.fillText(badge, player.x, player.y - 27);
  }
}
