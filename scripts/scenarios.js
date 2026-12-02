// Scenario checks against LIVE shops. The model is the only thing that can be swapped:
//   node scripts/scenarios.js          -> uses a local stand-in for the Messages API (no key needed)
//   node scripts/scenarios.js --live   -> uses your real ANTHROPIC_API_KEY from .env
// The stand-in speaks the same wire format, so this exercises the real request building,
// response parsing, ID validation, timeout and fallback code paths.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIVE = process.argv.includes('--live');
if (LIVE) {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) process.env[m[1]] = m[2];
  }
  delete process.env.ANTHROPIC_BASE_URL;
}

// ---- stand-in Messages API ----
let mockMode = 'normal';
let lastRequest = null;
let lastImages = 0;
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', async () => {
    const parsed = JSON.parse(body);
    lastRequest = { headers: { ...req.headers, 'x-api-key': req.headers['x-api-key'] ? '(present)' : '(missing)' }, body: parsed };
    if (mockMode === 'slow') await new Promise((r) => setTimeout(r, 5000));
    const c0 = parsed.messages[0].content;
    const text = typeof c0 === 'string' ? c0 : c0.find((b) => b.type === 'text').text;
    lastImages = typeof c0 === 'string' ? 0 : c0.filter((b) => b.type === 'image').length;
    const list = JSON.parse(text.split('):\n')[1]);
    const picks = list.slice(0, mockMode === 'three' ? 3 : 5).map((c) => ({ id: c.id, reason: `Stand-in reason for ${c.name.slice(0, 30)}` }));
    picks.push({ id: 'not-a-real-id', reason: 'should be dropped' }, { ...picks[0] }); // invalid + duplicate
    const reply = {
      id: 'msg_standin',
      type: 'message',
      role: 'assistant',
      model: parsed.model,
      content: [{ type: 'text', text: JSON.stringify({ picks, more: list.slice(5, 12).map((x) => x.id).concat(['not-a-real-id']) }) }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 0, output_tokens: 0 },
    };
    if (!res.destroyed) res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(reply));
  });
});

if (!LIVE) {
  await new Promise((r) => mock.listen(0, r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${mock.address().port}`;
  process.env.ANTHROPIC_API_KEY = 'stand-in-key';
}

const { runSearch } = await import('../lib/pipeline.js');
const ALL = ['itsapresent', 'bpd', 'otherist', 'klevering', 'fermliving', 'arhoj', 'flyingtiger', 'ikea', 'jysk', 'hema', 'amazon', 'bol'];

let failures = 0;
const check = (ok, label) => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};
async function scenario(name, input, test = {}, mode = 'normal') {
  mockMode = mode;
  let trace;
  const t = Date.now();
  const r = await runSearch(input, { test, onTrace: (x) => (trace = x) });
  fs.mkdirSync(path.join(ROOT, 'traces'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'traces', `${trace.id}.json`), JSON.stringify(trace, null, 2));
  console.log(`\n■ ${name}  (${Date.now() - t} ms, trace ${trace.id})`);
  console.log(`   shops: ${r.coverage.map((c) => `${c.id}:${c.status}/${c.eligible}`).join('  ')}`);
  console.log(`   ranking: ${r.ranking.status}${r.ranking.message ? ' — ' + r.ranking.message : ''}  picks ${r.picks.length}  others ${r.others.length}`);
  for (const p of r.picks) console.log(`     ★ €${p.price} ${p.availability} ${p.retailerName} — ${p.name.slice(0, 50)}`);
  return { r, trace };
}

// 1. normal path
{
  const { r, trace } = await scenario('Normal: colleague | Funny + Aesthetic | Anyone | €15–€35', { relationship: 'colleague', moods: ['funny', 'aesthetic'], recipient: 'anyone', budgetMin: 15, budgetMax: 35 });
  check(r.status === 'ok' && r.ranking.status === 'ranked', 'ranked results returned');
  check(r.picks.length === 5, 'five distinct picks after validation');
  check(r.others.length === 7 && r.others.every((o) => !r.picks.some((p) => p.id === o.id)), 'Show more is the curated list only (unknown ids dropped)');
  check(new Set(r.picks.map((p) => p.id)).size === r.picks.length, 'no duplicate picks');
  check(trace.model.picksDropped.some((d) => d.why === 'unknown id') && trace.model.picksDropped.some((d) => d.why === 'duplicate' || d.why === 'over 5'), 'invalid and duplicate IDs dropped');
  check([...r.picks, ...r.others].every((c) => c.price >= 15 && c.price <= 35 && /^https:\/\//.test(c.url)), 'every card within €15–€35 with a direct https URL');
  const BANNED = /\b(glass|glazen|parfum|perfume|oordop\w*|earplugs?|baby|kerstbal\w*|baubles?|vlinder|butterfly|schort|apron|naakt|naked|sexy|cutter|\w*snijder|schoonmaak\w*|cleaning)\b/i;
  const banned = [...r.picks, ...r.others].filter((c) => BANNED.test(c.name));
  check(banned.length === 0, `no hard stop-list items in results${banned.length ? ': ' + banned.map((c) => c.name).join(', ') : ''}`);
  check(![...r.picks, ...r.others].some((c) => /\b(kerst\w*|christmas|xmas)\b/i.test(c.name)), 'no Christmas items when Christmas is not chosen');
  check(![...r.picks, ...r.others].some((c) => /\b(\w*borstels?|\w*brush(es)?|towels?|\w*handdoek\w*|zeepschaal\w*)\b/i.test(c.name)), 'no brushes, towels or soap dishes');
  if (!LIVE) {
    const h = lastRequest.headers;
    check(h['anthropic-version'] === '2026-10-21' && h['x-api-key'] === '(present)', 'request carries API key + anthropic-version');
    check(lastRequest.body.output_config?.format?.type === 'json_schema', 'structured output schema sent');
    check(lastImages > 0, `product photos sent to the model (${lastImages})`);
  }
}

// 2. €10 cap
{
  const { r, trace } = await scenario('Narrow range €20–€30', { relationship: 'friend', moods: ['funny', 'christmas'], recipient: 'anyone', budgetMin: 20, budgetMax: 30 });
  const all = [...r.picks, ...r.others];
  check(all.length > 0, 'something found between €20 and €30');
  check(all.every((c) => c.price >= 20 && c.price <= 30), 'every price inside the range (floor and ceiling)');
  const out = Object.values(trace.shops).flatMap((s) => s.rejected).filter((x) => /outside budget/.test(x.reason));
  check(out.some((x) => /€([0-9.]+)/.exec(x.reason) && +/€([0-9.]+)/.exec(x.reason)[1] < 20), 'items under the floor rejected in code');
  check(out.some((x) => /€([0-9.]+)/.exec(x.reason) && +/€([0-9.]+)/.exec(x.reason)[1] > 30), 'items over the ceiling rejected in code');
}

// 3. multiple moods
{
  const { trace } = await scenario('All six categories | family | anyone | €15–€35', { relationship: 'family', moods: ['funny', 'aesthetic', 'cosy', 'play', 'creative', 'christmas'], recipient: 'anyone', budgetMin: 15, budgetMax: 35 });
  const moodsQueried = new Set(Object.values(trace.shops).flatMap((s) => s.queries.map((q) => q.mood)));
  check(['funny', 'aesthetic', 'cosy', 'play', 'creative', 'christmas'].every((m) => moodsQueried.has(m)), `every category reached a shop query (${[...moodsQueried].join(', ')})`);
}

// 4. fewer than five
{
  const { r } = await scenario('Fewer than five: one shop answers, model likes 3', { relationship: 'colleague', moods: ['funny', 'aesthetic'], recipient: 'anyone', budgetMin: 15, budgetMax: 35 }, { failRetailers: ALL.filter((x) => x !== 'itsapresent') }, 'three');
  check(r.picks.length > 0 && r.picks.length < 5, `shows the actual number (${r.picks.length})`);
}

// 5. retailer failure
{
  const { r } = await scenario('Retailer failure: HEMA + It’s a Present down', { relationship: 'friend', moods: ['cosy'], recipient: 'anyone', budgetMin: 15, budgetMax: 35 }, { failRetailers: ['hema', 'itsapresent'] });
  check(r.coverage.find((c) => c.id === 'hema').status === 'failed' && r.coverage.find((c) => c.id === 'itsapresent').status === 'failed', 'failed shops reported as failed');
  check(r.status === 'ok' && r.picks.length > 0, 'still returns gifts from the other shops');
}

// 6. model timeout
{
  const { r } = await scenario('Model timeout', { relationship: 'colleague', moods: ['funny'], recipient: 'anyone', budgetMin: 15, budgetMax: 35 }, { modelTimeoutMs: 1500 }, 'slow');
  check(r.ranking.status === 'timeout', 'ranking reports timeout');
  check(r.picks.length === 0 && r.others.length > 0, 'verified products still returned for browsing');
}

console.log(`\n${failures ? failures + ' check(s) failed' : 'All checks passed'}${LIVE ? ' (live model)' : ' (stand-in model; shops are live)'}`);
mock.close();
process.exit(failures ? 1 : 0);
