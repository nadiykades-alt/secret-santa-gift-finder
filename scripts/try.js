// Run one search from the terminal, without the web UI, and print what happened at each step.
//   node scripts/try.js '{"relationship":"colleague","moods":["funny","aesthetic"],"recipient":"anyone","budgetMin":15,"budgetMax":35}'
// Writes the full trace to traces/<id>.json, same as the server.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile))
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }

const { runSearch } = await import('../lib/pipeline.js');
const input = JSON.parse(process.argv[2] || '{"relationship":"colleague","moods":["funny","aesthetic"],"recipient":"anyone","budgetMin":15,"budgetMax":35}');
const test = process.argv[3] ? JSON.parse(process.argv[3]) : {};

const started = Date.now();
let trace;
const r = await runSearch(input, { test, onTrace: (t) => (trace = t) });
fs.mkdirSync(path.join(ROOT, 'traces'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'traces', `${trace.id}.json`), JSON.stringify(trace, null, 2));

console.log(`\n${r.status} | ranking: ${r.ranking.status} | ${Date.now() - started} ms | trace traces/${trace.id}.json\n`);
console.log('Shops');
for (const c of r.coverage) console.log(`  ${c.name.padEnd(24)} ${c.status.padEnd(15)} queries ${c.queries}  found ${c.found}  eligible ${c.eligible}  ${c.message || ''}`);
console.log('\nQueries');
for (const s of Object.values(trace.shops))
  for (const q of s.queries) console.log(`  ${s.name.padEnd(24)} ${JSON.stringify(q.q).padEnd(22)} ${q.status ?? ''} results ${q.results ?? '-'} ${q.error || ''}${q.blocked ? ' BLOCKED' : ''}`);
console.log('\nRejected (first 4 per shop)');
for (const s of Object.values(trace.shops)) for (const j of s.rejected.slice(0, 4)) console.log(`  ${s.name.padEnd(24)} ${j.reason.padEnd(42)} ${(j.name || '').slice(0, 50)}`);
console.log('\nModel picks');
for (const p of r.picks) console.log(`  ★ ${p.retailerName.padEnd(22)} €${String(p.price).padEnd(6)} ${p.availability.padEnd(9)} ${p.name.slice(0, 50)}\n      ${p.reason}`);
if (r.ranking.message) console.log('  ' + r.ranking.message);
console.log(`\nOther verified gifts (${r.others.length})`);
for (const c of r.others) console.log(`  ${c.retailerName.padEnd(22)} €${String(c.price).padEnd(6)} ${c.availability.padEnd(9)} ${c.name.slice(0, 60)}`);
