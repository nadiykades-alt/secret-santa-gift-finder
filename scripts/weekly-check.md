# Weekly stock check (every Monday, 01:00 Amsterdam time)

Runs as a scheduled Claude task on Nadia's Mac ("Еженедельная проверка подарков"). The Mac must be
awake with the Claude app open and Claude in Chrome connected; a missed run starts at the next launch.

1. Read `data/weekly-targets.json` (every link of the shortlist; for JYSK it is the fallback when the live stock service is down).
2. Open each link in Chrome and run `scripts/page-check.js` in the page with the target's `variant`.
   It reads the exact variant's price and stock (Shopify product JSON, otherwise the shop's JSON-LD).
3. Write `lib/weekly.js`: `{ checkedAt, items: { id: { price, availability } } }`.
   - `in_stock`: shown, with the new price.
   - `out_of_stock`: hidden until a later Monday finds it again.
   - page not readable (bot check, no product data): the previous result is kept and the link is listed in the report.
4. Commit `lib/weekly.js` to `main`, deploy on Vercel, run one search on the live site, report in Russian.

Nothing expires by date: an item stays while its last check says it is in stock.
After adding links to `lib/curated.js`, run `node scripts/build-targets.js` and commit `data/weekly-targets.json`.
