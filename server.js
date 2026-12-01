// Secret Santa Gift Finder — a tiny zero-dependency Node server.
//   GET  /                 the postcard app (public/)
//   POST /api/search       runs lib/pipeline.js
//   GET  /api/traces       list of recent request traces   (localhost only)
//   GET  /api/traces/:id   one full trace                  (localhost only)
//   GET  /trace.html       a readable viewer for those traces
// Secrets live in .env and are only read here; they never reach the browser or a trace file.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// --- minimal .env loader (KEY=value lines) ---
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const { runSearch } = await import('./lib/pipeline.js');
const { RETAILERS } = await import('./lib/retailers.js');
const { isConfigured: modelConfigured, MODEL } = await import('./lib/rank.js');

const PORT = Number(process.env.PORT || 3000);
const TRACE_DIR = path.join(ROOT, 'traces');
fs.mkdirSync(TRACE_DIR, { recursive: true });
const ALLOW_TEST_FLAGS = process.env.ALLOW_TEST_FLAGS === '1';

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 20_000) reject(new Error('body too large'));
    });
    req.on('end', () => resolve(data));
  });
}

function writeTrace(trace) {
  fs.writeFile(path.join(TRACE_DIR, `${trace.id}.json`), JSON.stringify(trace, null, 2), () => {});
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (req.method === 'POST' && url.pathname === '/api/search') {
      const raw = JSON.parse((await readBody(req)) || '{}');
      const test = ALLOW_TEST_FLAGS && raw.test ? raw.test : {};
      const started = Date.now();
      const result = await runSearch(raw, { test, onTrace: writeTrace });
      console.log(`[search] ${result.requestId} ${result.status} ranking=${result.ranking?.status} picks=${result.picks.length} others=${result.others.length} ${Date.now() - started}ms`);
      return send(res, 200, result);
    }

    if (req.method === 'GET' && url.pathname === '/api/config') {
      return send(res, 200, {
        shops: RETAILERS.map((r) => ({ id: r.id, name: r.name, amsterdam: !!r.amsterdam, needs: r.requiresConfig?.() || null })),
        ranking: modelConfigured() ? { on: true, model: MODEL() } : { on: false },
      });
    }

    if (req.method === 'GET' && url.pathname.startsWith('/api/traces')) {
      if (!isLocal(req)) return send(res, 403, { error: 'traces are only served to localhost' });
      const id = url.pathname.split('/')[3];
      if (id) {
        const file = path.join(TRACE_DIR, path.basename(id) + '.json');
        if (!fs.existsSync(file)) return send(res, 404, { error: 'not found' });
        return send(res, 200, fs.readFileSync(file, 'utf8'), 'application/json');
      }
      const files = fs.readdirSync(TRACE_DIR).filter((f) => f.endsWith('.json')).sort().reverse().slice(0, 50);
      return send(res, 200, files.map((f) => f.replace(/\.json$/, '')));
    }

    if (req.method === 'GET') {
      let p = url.pathname === '/' ? '/index.html' : url.pathname;
      if (p === '/trace.html' && !isLocal(req)) return send(res, 403, 'localhost only', 'text/plain');
      const file = path.join(ROOT, 'public', path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
      if (file.startsWith(path.join(ROOT, 'public')) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
      }
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'Something went wrong on the server.' });
  }
});

server.listen(PORT, () => {
  console.log(`Secret Santa Gift Finder on http://localhost:${PORT}`);
  console.log(`  AI ranking: ${modelConfigured() ? `on (${MODEL()})` : 'OFF — set ANTHROPIC_API_KEY in .env'}`);
  for (const r of RETAILERS) console.log(`  ${r.name.padEnd(24)} ${r.requiresConfig?.() ? 'NOT SEARCHED — ' + r.requiresConfig() : r.route}`);
  console.log(`  Traces: ./traces  and  http://localhost:${PORT}/trace.html`);
});
