// Local development server for Tidewind (Node 22+, standard library only).
//
//   node serve.ts [--port 8080]      then open http://localhost:8080 in desktop Chrome
//
// It serves game/ as static files from the loopback interface only, with no caching so every reload picks up
// edits, and refuses any path that climbs out of game/. A play-testing convenience, not a production server.

import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameRoot = resolve(fileURLToPath(new URL('./game', import.meta.url)));

/** The port from `--port <n>`, else 8080. */
function portFromArgs(args: string[]): number {
  const at = args.indexOf('--port');
  const wanted = at === -1 ? 8080 : Number(args[at + 1]);
  return Number.isInteger(wanted) && wanted > 0 && wanted < 65536 ? wanted : 8080;
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/** The file under game/ a request path names, or null when it would leave game/. */
function fileForPath(pathname: string): string | null {
  const wanted = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  const file = resolve(join(gameRoot, normalize(wanted)));
  return file === gameRoot || file.startsWith(gameRoot + sep) ? file : null;
}

const port = portFromArgs(process.argv.slice(2));

createServer((request, response) => {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end('bad request');
    return;
  }
  const file = fileForPath(pathname);
  if (file === null) {
    response.writeHead(403).end('forbidden');
    return;
  }
  let size = 0;
  try {
    const stats = statSync(file);
    if (!stats.isFile()) throw new Error('not a file');
    size = stats.size;
  } catch {
    response.writeHead(404).end('not found');
    return;
  }
  response.writeHead(200, {
    'content-type': CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => {
  console.log(`Tidewind is being served on http://localhost:${port}`);
});
