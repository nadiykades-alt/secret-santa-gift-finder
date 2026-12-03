// Scenario checks for the curated, AI-free search. Shops are live; no API key is used or needed.
// Run: node scripts/scenarios.js        (exits 1 if any check fails)
import fs from 'node:fs';
import { runSearch, normaliseInput, _rules } from '../lib/pipeline.js';
import { CURATED } from '../lib/curated.js';
import { WEEKLY } from '../lib/weekly.js';
import { OFFICE } from '../lib/shortlist.js';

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
  const r = await runSearch({ relationship: 'friend', recipient: 'anyone', ...input }, opts);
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
check(all(a).every((c) => (c.price >= 10 || c.tier === 1) && c.price <= 25), 'every card is inside the budget (Nadia\'s own links may be under €10)');
check(all(a).some((c) => c.price < 10), "Nadia's links under €10 are back");
check(a.picks.length === 8, 'the main list has eight cards');
check(!all(a).some((c) => tagsOf(c).includes('christmas') || /kersthanger|ornament/i.test(c.name)), 'no Christmas decor without Christmas');

const b = await run('Interior, €10-50', { moods: ['interior'], budgetMin: 10, budgetMax: 50 });
check(b.picks[0]?.tier === 1, "first card is one of Nadia's links");
// Nadia's 'put at the end' items (bottle stopper, swan vase, bookstairs) are left out of this check on purpose.
const tiers = all(b).filter((c) => !['n67', 'n69', 'c04'].includes(c.id)).map((c) => c.tier);
check(tiers.every((t, i) => i === 0 || t >= tiers[i - 1] || i === b.picks.length), 'tier order holds (Nadia, then research, then general search)');
check(all(b).every((c) => c.reason && c.url && c.price > 0 && c.fulfilment?.delivery?.text), 'every card has a sentence, link, price and delivery terms');
const hm = all(b).find((c) => c.retailer === 'hm');
check(hm?.fulfilment.amsterdamStore === 'H&M HOME', 'an H&M card carries the Amsterdam Store label');
check(all(b).every((c) => !c.fulfilment.pickup && !c.fulfilment.storeStock), 'no "Pickup available" or store stock without confirmation');

const c = await run('Interior + Fun, €15-35', { moods: ['interior', 'fun'], budgetMin: 15, budgetMax: 35 });
check(c.picks.some((x) => tagsOf(x).includes('interior')) && c.picks.some((x) => tagsOf(x).includes('fun')), 'both categories in the main list');

const d = await run('Interior + Christmas, €10-50', { moods: ['interior', 'christmas'], budgetMin: 10, budgetMax: 50 });
check(d.picks.some((x) => tagsOf(x).includes('christmas')), 'Christmas decor is in the main list when Christmas is chosen');
const x = await run('Christmas, €10-150', { moods: ['christmas'], budgetMin: 10, budgetMax: 150 });
check(x.picks.slice(0, 2).map((c) => c.id).join() === 'b18,b22', 'Christmas opens with the bear, then Villeroy & Boch');
check(!all(x).some((c) => /kalender|lamp/i.test(c.name)), 'no calendar or lamp under Christmas');
check(!all(x).some((c) => /vase|vaas|mushroom/i.test(c.name)), 'no vases or mushrooms under Christmas');
const ae = await run('Aesthetic, €10-150', { moods: ['aesthetic'], budgetMin: 10, budgetMax: 150 });
check(ae.picks.slice(0, 4).map((c) => c.id).join() === 'n66,n74,n75,n70', 'Aesthetic opens: Jar charlo blue, Iron lamp, HAY vase, striped lamp');
check(!all(ae).some((c) => c.id === 'p12' || /eend|duck/i.test(c.name)), 'no cassette card holder or bathing duck in Aesthetic');
const co = await run('Cosy, €10-200', { moods: ['cosy'], budgetMin: 10, budgetMax: 200 });
check(!all(co).some((c) => c.id === 'n89' || /vase|vaas/i.test(c.name)), 'no lipstick case or vase in Cosy');
check(co.picks[0]?.id === 'b03', 'Cosy opens with the wool throw');
check(!all(co).some((c) => /kalender|decision|camera|opbergkist/i.test(c.name)), 'no calendar, decision ball, camera or storage box in Cosy');
const fu = await run('Fun, €10-150', { moods: ['fun'], budgetMin: 10, budgetMax: 150 });
// p01 (shower disco light) was sold out at the weekly check of 3 Dec; a sold-out pin simply drops out.
check(fu.picks.slice(0, 4).map((c) => c.id).join() === 'p03,p07,p05,p06', 'Fun opens with games: WNRS, Tamagotchi, chess, Tumbling Tower');
check(all(fu).at(-1)?.id === 'p16', 'the decision ball closes Fun');
const fny = await run('Funny, €10-150', { moods: ['funny'], budgetMin: 10, budgetMax: 150 });
check(fny.picks[0]?.id === 'p01' && fny.picks[0].availability === 'check', 'Funny opens with the shower disco light, marked check availability while sold out');
for (const [lbl, res] of [['Fun', fu], ['Funny', fny]]) check(!all(res).some((c) => /lamp|kalender|boekensteun|standaard|macbook|bord\b|opbergpot|sieraden/i.test(c.name)), `no lamps, calendar, bookends, stands or laptop case in ${lbl}`);
check(!all(fu).some((c) => c.tier === 3 && /vase|vaas|storage|opberg|lamp|bowl|schaal/i.test(c.name)), 'no home objects from general search in Fun');
const ni = await run('Interior, €10-60', { moods: ['interior', 'cosy'], budgetMin: 10, budgetMax: 60 });
check(['b04', 'n22', 'n77'].every((id) => all(ni).some((c) => c.id === id)), "Nadia's storage box, duvet set and side table are shown");

const it = await run('Interior only, €10-200', { moods: ['interior'], budgetMin: 10, budgetMax: 200 });
check(it.picks.slice(0, 3).map((c) => c.id).join() === 'n24,n25,n36', 'Interior opens: wireless lamp, desk calendar, vinyl holder');
check(all(it).slice(-3).map((c) => c.id).sort().join() === 'c04,n67,n69', 'bottle stopper, swan vase and bookstairs close Interior');
check(!all(it).some((c) => ['p22', 'p18'].includes(c.id) || /disco/i.test(c.name)), 'no disco ball or sound box in Interior');

const e = await run('Fun, €10-50', { moods: ['fun'], budgetMin: 10, budgetMax: 50 });
check(all(e).some((x) => /camera/i.test(x.name)), 'a camera appears under Fun');

const f = await run('Interior, no general search (as if shops are down)', { moods: ['interior'], budgetMin: 10, budgetMax: 50 }, { test: { noGeneralSearch: true } });
check(f.picks.length > 0 && all(f).every((x) => x.tier < 3), 'the curated list works on its own');

const colF = await run('Colleague, Funny, €15-60', { relationship: 'colleague', moods: ['funny'], budgetMin: 15, budgetMax: 60 });
check(!all(colF).some((c) => OFFICE.includes(c.id)), 'for a colleague, desk things never enter Funny');
const col = await run('Colleague, Aesthetic, €15-60', { relationship: 'colleague', moods: ['aesthetic'], budgetMin: 15, budgetMax: 60 });
check(OFFICE.includes(col.picks[1]?.id) && OFFICE.includes(col.picks[4]?.id), 'for a colleague, desk things from her list sit at places 2 and 5');
const fr = await run('Friend, Aesthetic, €15-60', { moods: ['aesthetic'], budgetMin: 15, budgetMax: 60 });
check(!OFFICE.includes(fr.picks[1]?.id), 'for a friend, no desk thing is pushed in');

const every = [a, b, c, d, e, f, x, ae, co, fu, ni].flatMap(all);
check(!every.some((x) => /etsy\.com/.test(x.url)), 'Etsy never becomes a card');
check(!every.some((x) => ['n01', 'n34', 'n90', 'p17'].includes(x.id)), 'unconfirmed (YSL), excluded and reference items never appear');
check(_rules.tasteReject('Ghost Light Junior kandelaar', '', { moods: ['interior'] }) !== null, 'a Halloween candle holder is rejected');

const late = await runSearch({ moods: ['interior'], budgetMin: 10, budgetMax: 50 }, { now: Date.parse('2026-12-09T12:00:00Z'), test: { noGeneralSearch: true } });
check(late.picks.length === 8, 'checks do not expire: the list stays until the weekly check finds an item sold out');

console.log(`\n${failures ? failures + ' check(s) failed' : 'All checks passed'} (no API key, shops live)`);
process.exit(failures ? 1 : 0);
