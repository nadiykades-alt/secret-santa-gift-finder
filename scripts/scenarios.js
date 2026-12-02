// Scenario checks for the curated, AI-free search. Shops are live; no API key is used or needed.
// Run: node scripts/scenarios.js        (exits 1 if any check fails)
import fs from 'node:fs';
import { runSearch, normaliseInput, _rules } from '../lib/pipeline.js';
import { CURATED } from '../lib/curated.js';

delete process.env.ANTHROPIC_API_KEY; // prove the site works with no key at all
let failures = 0;
const check = (ok, label) => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`);
};
const all = (r) => [...r.picks, ...r.others];
const byId = new Map(CURATED.map((c) => [c.id, c]));
const tagsOf = (card) => byId.get(card.id)?.tags || [];
const run = async (label, input, opts = {}) => {
  const r = await runSearch({ relationship: 'colleague', recipient: 'anyone', ...input }, opts);
  console.log(`\n${label}: ${r.status}, ${r.picks.length} main + ${r.others.length} more`);
  r.picks.forEach((c, i) => console.log(`    ${i + 1}. t${c.tier} ${c.id} €${c.price} ${c.retailerName} | ${c.name.slice(0, 50)}`));
  return r;
};

console.log('Static checks');
const html = fs.readFileSync('public/index.html', 'utf8');
check(/value="interior"/.test(html) && /Interior gifts include distinctive lighting, décor and tableware\./.test(html), 'Interior chip and hint are on the page');
check(/value="fun"/.test(html) && /Fun is games, creative kits and playful gadgets\./.test(html), 'Fun chip and hint are on the page');
check(!/value="play"|value="creative"/.test(html), 'Play and Creative chips are gone');
check(JSON.stringify(normaliseInput({ moods: ['play', 'creative', 'interior'] }).moods) === '["fun","interior"]', 'old Play/Creative answers become Fun');
const libText = fs.readdirSync('lib').map((f) => (f.endsWith('.js') ? fs.readFileSync('lib/' + f, 'utf8') : '')).join('');
check(!/api\.anthropic\.com|x-api-key/.test(libText), 'no AI endpoint anywhere in lib/');

const a = await run('Interior, €10-25', { moods: ['interior'], budgetMin: 10, budgetMax: 25 });
check(a.status === 'ok' && a.picks.length > 0, 'Interior alone returns cards');
check(all(a).every((c) => c.price >= 10 && c.price <= 25), 'every card is inside the budget');
check(!all(a).some((c) => tagsOf(c).includes('christmas') || /kersthanger|ornament/i.test(c.name)), 'no Christmas decor without Christmas');

const b = await run('Interior, €10-50', { moods: ['interior'], budgetMin: 10, budgetMax: 50 });
check(b.picks[0]?.tier === 1, "first card is one of Nadia's links");
const tiers = all(b).map((c) => c.tier);
check(tiers.every((t, i) => i === 0 || t >= tiers[i - 1] || i === b.picks.length), 'tier order holds (Nadia, then research, then general search)');
check(all(b).every((c) => c.reason && c.url && c.price > 0 && c.fulfilment?.delivery?.text), 'every card has a sentence, link, price and delivery terms');
const hm = all(b).find((c) => c.retailer === 'hm');
check(hm?.fulfilment.amsterdamStore === 'H&M HOME', 'an H&M card carries the Amsterdam Store label');
check(all(b).every((c) => !c.fulfilment.pickup && !c.fulfilment.storeStock), 'no "Pickup available" or store stock without confirmation');

const c = await run('Interior + Fun, €15-35', { moods: ['interior', 'fun'], budgetMin: 15, budgetMax: 35 });
check(c.picks.some((x) => tagsOf(x).includes('interior')) && c.picks.some((x) => tagsOf(x).includes('fun')), 'both categories in the main list');

const d = await run('Interior + Christmas, €10-50', { moods: ['interior', 'christmas'], budgetMin: 10, budgetMax: 50 });
check(all(d).some((x) => tagsOf(x).includes('christmas')), 'Christmas decor can appear when Christmas is chosen');
const firstXmas = all(d).findIndex((x) => tagsOf(x).includes('christmas'));
check(all(d).slice(firstXmas).every((x) => tagsOf(x).includes('christmas') || x.tier === 3) || d.picks.every((x) => !tagsOf(x).includes('christmas')), 'Christmas decor comes last');

const e = await run('Fun, €10-50', { moods: ['fun'], budgetMin: 10, budgetMax: 50 });
check(all(e).some((x) => /camera/i.test(x.name)), 'a camera appears under Fun');

const f = await run('Interior, no general search (as if shops are down)', { moods: ['interior'], budgetMin: 10, budgetMax: 50 }, { test: { noGeneralSearch: true } });
check(f.picks.length > 0 && all(f).every((x) => x.tier < 3), 'the curated list works on its own');

const every = [a, b, c, d, e, f].flatMap(all);
check(!every.some((x) => /etsy\.com/.test(x.url)), 'Etsy never becomes a card');
check(!every.some((x) => ['n01', 'n34', 'n90', 'p17'].includes(x.id)), 'unconfirmed (YSL), excluded and reference items never appear');
check(_rules.tasteReject('Ghost Light Junior kandelaar', '', { moods: ['interior'] }) !== null, 'a Halloween candle holder is rejected');

const late = await runSearch({ moods: ['interior'], budgetMin: 10, budgetMax: 50 }, { now: Date.parse('2026-12-09T12:00:00Z'), test: { noGeneralSearch: true } });
check(late.picks.length === 0, 'checks older than 3 days are hidden until re-checked');

console.log(`\n${failures ? failures + ' check(s) failed' : 'All checks passed'} (no API key, shops live)`);
process.exit(failures ? 1 : 0);
