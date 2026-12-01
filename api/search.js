// Vercel serverless entry point for POST /api/search.
// Same pipeline as the local server. On Vercel the trace goes to the function log
// (Vercel dashboard → project → Logs) instead of a file; it never contains API keys.

import { runSearch } from '../lib/pipeline.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const raw = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const test = process.env.ALLOW_TEST_FLAGS === '1' && raw.test ? raw.test : {};
  const started = Date.now();
  const result = await runSearch(raw, {
    test,
    onTrace: (trace) => console.log('[trace]', JSON.stringify(trace)),
  });
  console.log(`[search] ${result.requestId} ${result.status} ranking=${result.ranking?.status} picks=${result.picks.length} others=${result.others.length} ${Date.now() - started}ms`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(result);
}
