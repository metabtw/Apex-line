import { liveries } from './career.js';
import type { Pilot } from './career.js';

const width = 1080;
const height = 1920;

export async function reflexCard(milliseconds: number, pilot: Pilot | null): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  const accent = pilot ? liveries[pilot.livery].hex : '#ff504b';
  context.fillStyle = '#101218';
  context.fillRect(0, 0, width, height);

  const image = new Image();
  image.src = new URL('./assets/kizil-vadi.webp', import.meta.url).href;
  await image.decode();
  const heroHeight = 800;
  const scale = Math.max(width / image.width, heroHeight / image.height);
  context.save();
  context.beginPath();
  context.rect(0, 160, width, heroHeight);
  context.clip();
  context.drawImage(image, (width - image.width * scale) / 2, 160 + (heroHeight - image.height * scale) / 2,
    image.width * scale, image.height * scale);
  context.restore();

  const gradient = context.createLinearGradient(0, 590, 0, 960);
  gradient.addColorStop(0, '#10121800');
  gradient.addColorStop(1, '#101218');
  context.fillStyle = gradient;
  context.fillRect(0, 590, width, 370);

  context.fillStyle = accent;
  context.fillRect(64, 104, 50, 7);
  context.font = 'italic 900 67px system-ui';
  context.fillStyle = '#f4f3ef';
  context.fillText('APEX LINE', 137, 128);

  context.fillStyle = accent;
  context.fillRect(64, 998, width - 128, 3);
  context.font = '700 36px system-ui';
  context.fillText('KALKIŞ REFLEKSİ', 66, 1100);
  context.font = 'italic 900 210px system-ui';
  context.fillStyle = '#f4f3ef';
  const score = String(milliseconds);
  const scoreWidth = context.measureText(score).width;
  context.fillText(score, 53, 1335);
  context.font = '800 59px system-ui';
  context.fillStyle = accent;
  context.fillText('ms', 70 + scoreWidth, 1335);

  context.font = '600 44px system-ui';
  context.fillStyle = '#cdd1db';
  context.fillText('Senin tepkin kaç ms?', 69, 1490);
  context.font = '700 36px system-ui';
  context.fillStyle = accent;
  context.fillText(pilot ? `PİLOT #${String(pilot.number).padStart(2, '0')}` : 'KIZIL VADİ GP', 69, 1750);

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Card unavailable')), 'image/png');
  });
}
