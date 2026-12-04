#!/usr/bin/env node
// Serves demo/dist under /seo-migration-lab/ like GitHub Pages does. Used by the Playwright tests.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../demo/dist/', import.meta.url));
const base = '/seo-migration-lab';
const port = Number(process.env.PORT ?? 4322);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith(base)) {
    res.writeHead(302, { location: `${base}/` }).end();
    return;
  }
  let file = join(root, normalize(decodeURIComponent(url.pathname.slice(base.length))));
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, () => console.log(`demo on http://localhost:${port}${base}/`));
