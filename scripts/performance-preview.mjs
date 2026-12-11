import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.xml': 'application/xml',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.png': 'image/png', '.avif': 'image/avif', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain',
};

// Serve only the generated export, on an OS-assigned loopback port. No SPA
// fallback: a missing chunk/route must remain a real 404, never HTML with 200.
export async function startPreview(directory) {
  const root = await realpath(directory);
  const cache = new Map();
  const server = createServer(async (req, res) => {
    try {
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405).end(); return;
      }
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const base = resolve(root, `.${pathname}`);
      if (base !== root && !base.startsWith(root + sep)) {
        res.writeHead(403).end(); return;
      }
      let file, status = 200;
      for (const candidate of [base, base + '.html', resolve(base, 'index.html')]) {
        try {
          const target = await realpath(candidate);
          if (!target.startsWith(root + sep)) continue;
          if ((await stat(target)).isFile()) { file = target; break; }
        } catch { /* Try the next static route representation. */ }
      }
      if (!file) {
        // Match the CDN's genuine 404 document, retaining the error status.
        // Never substitute the homepage or return 200 for a missing route.
        status = 404;
        try {
          const errorFile = await realpath(resolve(root, '404.html'));
          if (errorFile.startsWith(root + sep) && (await stat(errorFile)).isFile()) file = errorFile;
        } catch { /* Minimal test exports may not provide an error document. */ }
        if (!file) { res.writeHead(404).end('Not found'); return; }
      }
      if (!cache.has(file)) {
        const body = await readFile(file);
        cache.set(file, { body, gzip: gzipSync(body) });
      }
      const compressed = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      const body = cache.get(file)[compressed ? 'gzip' : 'body'];
      res.writeHead(status, {
        'Content-Type': types[extname(file)] || (!extname(file) && /^<!doctype html/i.test(cache.get(file).body.toString('utf8', 0, 32)) ? 'text/html; charset=utf-8' : 'application/octet-stream'),
        'Content-Length': body.length,
        'Cache-Control': extname(file) === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
        'Vary': 'Accept-Encoding',
        ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(400).end('Invalid request');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => {
      server.closeAllConnections();
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
}
