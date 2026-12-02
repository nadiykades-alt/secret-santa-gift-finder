// Prints the first cards for one search. Usage: node scripts/run.js interior,fun 10 50
import { runSearch } from '../lib/pipeline.js';
const [moods = 'interior', min = '10', max = '50'] = process.argv.slice(2);
const t = {};
const r = await runSearch({ moods: moods.split(','), budgetMin: Number(min), budgetMax: Number(max) }, { onTrace: (x) => Object.assign(t, x) });
console.log(`${moods} €${r.input.budgetMin}-${r.input.budgetMax}: ${r.status}, ${r.picks.length} main + ${r.others.length} more`);
const line = (p, c) => console.log(`${p} t${c.tier} ${c.id.padEnd(10)} €${String(c.price).padEnd(6)} ${c.retailerName} | ${c.name.slice(0, 48)} | ${c.reason} | ${c.fulfilment.delivery?.text || '-'}${c.fulfilment.amsterdamStore ? ' | Amsterdam Store: ' + c.fulfilment.amsterdamStore : ''}`);
r.picks.forEach((c) => line('MAIN', c));
r.others.slice(0, Number(process.env.MORE || 6)).forEach((c) => line('more', c));
if (process.env.HIDDEN) for (const h of t.curated.hidden) if (!/category|status/.test(h.reason)) console.log('  hidden', h.id, h.reason);
