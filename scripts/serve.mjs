import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/race.css', ['race.css', 'text/css; charset=utf-8']],
  ['/web.js', ['web.js', 'text/javascript; charset=utf-8']],
  ['/race.js', ['race.js', 'text/javascript; charset=utf-8']],
  ['/career.js', ['career.js', 'text/javascript; charset=utf-8']],
  ['/game-save.js', ['game-save.js', 'text/javascript; charset=utf-8']],
  ['/team.js', ['team.js', 'text/javascript; charset=utf-8']],
  ['/timing.js', ['timing.js', 'text/javascript; charset=utf-8']],
  ['/reflex-card.js', ['reflex-card.js', 'text/javascript; charset=utf-8']],
  ['/track-motion.js', ['track-motion.js', 'text/javascript; charset=utf-8']],
  ['/track-view.js', ['track-view.js', 'text/javascript; charset=utf-8']],
  ['/overtake.js', ['overtake.js', 'text/javascript; charset=utf-8']],
  ['/cockpit-view.js', ['cockpit-view.js', 'text/javascript; charset=utf-8']],
  ['/press.js', ['press.js', 'text/javascript; charset=utf-8']],
  ['/assets/kizil-vadi.webp', ['assets/kizil-vadi.webp', 'image/webp']],
  ['/assets/basin-odasi.webp', ['assets/basin-odasi.webp', 'image/webp']],
]);

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const path = request.url?.split('?')[0];
  const entry = files.get(path);
  if (!entry) {
    response.writeHead(404).end('Not found');
    return;
  }

  const [file, contentType] = entry;
  try {
    const body = await readFile(new URL(`../dist/${file}`, import.meta.url));
    response.writeHead(200, { 'Content-Type': contentType, 'Content-Length': body.length });
    response.end(request.method === 'GET' ? body : undefined);
  } catch {
    response.writeHead(500).end('Unable to read file');
  }
}).listen(port, host, () => {
  console.log(`Apex Line listening on http://${host}:${port}`);
});
