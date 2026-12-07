import { copyFile, cp } from 'node:fs/promises';

await Promise.all([
  copyFile('index.html', 'dist/index.html'),
  copyFile('race.css', 'dist/race.css'),
  cp('assets', 'dist/assets', { recursive: true }),
]);
