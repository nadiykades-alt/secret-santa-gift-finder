# Secret Santa Gift Finder

A postcard-style web app that helps you pick a Secret Santa gift in the Netherlands.
Four questions → seven Dutch shops searched live → offers verified on the shop's own data →
one Claude call ranks them → up to five cards with a grounded "Why it fits".

No npm dependencies. One Node server, three adapters, one model call.

**Live:** https://secret-santa-gift-finder.vercel.app

---

## Deployment (Vercel)

- `public/` is served as static files; `api/search.js` and `api/config.js` are Vercel functions that
  call the same `lib/pipeline.js` as the local server. `server.js` is for local use only.
- `vercel.json` sets no framework, `public` as output, region `fra1` (Frankfurt, close to the Dutch
  shops) and a 60 s limit for search.
- Keys go in Vercel → project → Settings → Environment Variables (`ANTHROPIC_API_KEY`, optionally
  `BOL_CLIENT_ID` / `BOL_CLIENT_SECRET`), then redeploy.
- On Vercel each request's trace is printed to the function log (Vercel → project → Logs) instead of
  `traces/`; `/trace.html` only works locally.

---

## Setup

1. Install Node 20 or newer (nodejs.org installer). This Mac had no Node install, so it was
   built and tested with a Node 24 binary found on disk.
2. Copy the env file and add keys:
   ```bash
   cp .env.example .env
   ```
   | Key | Needed for | Where to get it |
   |---|---|---|
   | `ANTHROPIC_API_KEY` | AI ranking (step 5) | console.anthropic.com → API keys |
   | `BOL_CLIENT_ID`, `BOL_CLIENT_SECRET` | searching bol | bol partner programme → Marketing Catalog API credentials |

   Without `ANTHROPIC_API_KEY` the app still searches and verifies, then shows every verified gift
   with the notice "AI ranking is switched off on this server". Without bol keys, bol is listed
   as "Not searched — needs BOL_CLIENT_ID and BOL_CLIENT_SECRET". Keys are read only by the
   server and are never written to traces or sent to the browser.
3. Start it:
   ```bash
   node server.js
   ```
   Open http://localhost:3000. The startup log lists which shops and features are on.

Optional: `ANTHROPIC_MODEL` (default `claude-opus-5-5`), `RANK_TIMEOUT_MS` (default 25000),
`ANTHROPIC_FALLBACKS=off` to turn off the server-side refusal fallback.

---

## Architecture (one walkthrough)

```
public/index.html | styles.css | app.js     postcard quiz, gift machine, cards
server.js                                   static files, POST /api/search, traces (localhost only)
lib/pipeline.js                             the whole flow, top to bottom ← start reading here
lib/ideas.js                                moods → Dutch/English search queries
lib/retailers.js                            the 7 shops and their data routes
lib/adapters/shopify.js                     It's a Present, The Otherist, Flying Tiger
lib/adapters/pages.js                       HEMA, By Popular Demand (search page + product JSON-LD)
lib/adapters/amazon.js                      Amazon.nl (search page + product page buy box)
lib/adapters/bol.js                         bol Marketing Catalog API (needs keys)
lib/rank.js                                 the one Claude call + ID validation
lib/http.js                                 polite fetch: honest User-Agent, 2 requests per host, 10-min cache
scripts/try.js                              run one search from the terminal
scripts/scenarios.js                        the six verification scenarios
```

`lib/pipeline.js`, in order:

1. **Ideas.** Moods become concrete queries from a fixed table, e.g. Funny + Unexpected →
   "kitchen gadget / keukengadget", then interleaved Funny and Unexpected ideas. Deterministic on
   purpose: the one model call goes to ranking, not query writing.
2. **Discover.** All seven shops in parallel, up to 4 queries each, in the shop's language.
   Each shop has a 22 s deadline; a failing shop is marked `failed` and the rest continue.
3. **Verify.** Up to 7 products per shop are verified on the shop's own data (table below).
   Price and availability always come from the same offer/variant.
4. **Rules in code.** Keep only: a price ≤ budget (a ceiling), a direct `https` product URL, not
   sold out. Confirmed stock → "In stock online"; a valid offer without a stock signal →
   "Check availability", always sorted below confirmed. Gift cards and wrapping supplies are
   dropped. For colleague and family searches, crude product names are dropped before the model
   sees them. Amsterdam pickup is never claimed: no source confirms stock at a specific branch.
5. **Rank.** A balanced pool (max 7 per shop, max 36 total, shops interleaved so the Amsterdam
   shops get a fair chance) goes to Claude. It returns `{picks: [{id, reason}]}` via a JSON schema.
6. **Build.** IDs are validated (unknown, duplicate, missing reason or over five → dropped). Cards
   are built from verified records only; the model supplies only the order and the reason.
   If ranking fails or times out, everything verified is shown for browsing, with a message.

### Retailer routes (verified 1 Dec 2026)

| Shop | Storefront | Discovery | Verification |
|---|---|---|---|
| It's a Present | itsapresent.nl (the .com is a parked domain) | Shopify `/search/suggest.json` | `/products/<handle>.js` variant price + `available` |
| By Popular Demand | bpd.nu, Raadhuisstraat 2 (I found no shop called "About Popular Demand"; BPD is the Amsterdam gift shop with that name) | shop search page | product page schema.org `Offer` |
| The Otherist | otherist.com (Leliegracht 6) | Shopify suggest | Shopify product endpoint |
| &klevering | klevering.com | Shopify suggest | Shopify product endpoint |
| Ferm Living | fermliving.com | Shopify suggest | Shopify product endpoint |
| Studio Arhoj | arhoj.com | Shopify suggest | Shopify product endpoint |
| Flying Tiger Copenhagen | flyingtiger.com/nl-nl (Dutch market) | Shopify suggest | Shopify product endpoint |
| HEMA | hema.nl | `/search?q=` | product page schema.org `Offer` |
| IKEA | ikea.com/nl/nl | IKEA's own site search (`sik.search.blue.cdtapps.com`) | product page schema.org `Offer` |
| JYSK | jysk.nl | JYSK's own site search (`POST /service/search/search`) | product page price + JYSK online stock service for the same article |
| Amazon.nl | amazon.nl | `/s?k=` (ads skipped) | `/dp/<ASIN>` buy box: price to pay + availability text + add-to-cart |
| bol | bol.com | Marketing Catalog API `/products/search` | the API's best-offer price + delivery text |

Not included: **H&M Home** (returns HTTP 403 "Access Denied" to server requests), **Zara Home** and
**De Bijenkorf** (both serve a bot-check page). They can be added if a product feed or partner API
becomes available. Apple was tried and removed: its accessories never met the gift bar.
Design shops added in Dec 2026: **&klevering** (Amsterdam), **Ferm Living** and **Studio Arhoj**
(Denmark, deliver to the Netherlands within a week). All three are Shopify, prices in EUR.
Workshop vouchers (pottery, painting, singing) are wanted but not yet searchable: the voucher sites
tried (Bongo, Workshoppen) have no search or product data this app can verify.

### Taste rules (Dec 2026 update)

- Categories: **Funny**, **Aesthetic**, **Cozy**, **Play**, **Creative** (kits and workshops to make
  things) and **Christmas** (with a twist). Each maps to concrete search ideas in `lib/ideas.js`, taken
  from the site owner's own examples: wavy frames, pleated mini lamps, painted pepper mills, olive
  dishes, art playing cards, tear-off calendars, polka-dot throws, pottery kits, snow globes…
- Budget is a range, default €15–€35, from €10 up to €200; prices outside it are rejected in code.
- Two stop-lists in `lib/pipeline.js`:
  - **HARD**, never shown: crude items, gift cards and wrapping, drinking glasses, perfume, earplugs,
    baby items, plain baubles, greeting cards, duvets and napkins, and anything that makes the person
    work (cutters, peelers, graters, cleaning, detergent storage).
  - **SOFT**, everyday objects (mugs, candles, frames, notebooks, socks, cards…): only shown when the
    model picks an unusual, designer version (a wavy frame, a sculptural candle). The unranked browse
    list never shows them.
- Near-duplicates (same product in another colour or size) are collapsed in code before the model
  sees them, and the model is told never to return two products of the same kind.
- The model returns up to 5 **picks** with reasons, plus a curated **more** list (up to 18, all
  different kinds). **Show more** shows only that curated list. Products built around a celebrity or
  a named person are rejected.
- The footer says plainly that the site is non-commercial: nobody pays to appear.

### Taste rules (Dec 2026, second pass)

- **The test:** every product needs one concrete design detail visible in its photo or named in the
  seller's description (silhouette, material, print, light effect, unexpected use, visual joke). If the
  only reason is "beautiful", "cute", "cosy" or "stylish", it is skipped. Same bar across the whole budget.
- The model gets each candidate's **photo** (one image block per product, labelled with its ID). If a
  shop's image CDN refuses the fetch, the call is retried once on text alone.
- Search queries are techniques and objects: wavy wooden frame, photo booth strip frame, pleated paper
  lamp, mouse lamp, olive bag charm, palette shot glasses, mini ikebana set, art playing cards…
- **HARD** (never shown): mugs and cups, single candles (candle holders are fine), towels, cooking and
  cleaning tools, brushes, soap dishes, perfume, earplugs, greeting cards, baby items, plain baubles,
  food other than treats, furniture and anything 90 cm or more, crude items, gift cards and wrapping.
- **SOFT** (only if the detail is clear): glasses, laptop sleeves, pouches, frames, notebooks, cards, sets.
- Without the model, only products whose own name or description names a design detail are shown
  (`DESIGN_SIGNAL` in `lib/pipeline.js`).
- Order: strongest finds first; Christmas decorations last, and only when Christmas is chosen. Two colours
  of one product count once. Two good finds means two results, never padding.
- Cards: direct link, price, "In stock online" only when the shop confirms it, and one phrase naming the
  detail ("The detail"). No delivery-time promise: none of the shop routes report a verified delivery date
  yet, and Amsterdam store stock is not checked.
- `node scripts/pairs.js` runs four plain-vs-designed pairs through the code rules.
- Order of checks: right for the person (no intimate products, crude jokes, pet products, or items
  for other holidays such as Halloween, Easter, Valentine's, Sinterklaas), then the category (Funny =
  a visual joke; Creative = you make something yourself; a finished art object is Aesthetic), then the
  design detail. Intimate, pet and other-holiday checks read the name, description and URL, in every branch.
- `node scripts/controls.js` runs the no-AI control examples (duck bicycle bell in; anal pear, plain
  lamp, Halloween ghost, candle-holder set and cat advent calendar out).

If a Shopify product endpoint is rate-limited, the search record is used **only** when the product
has a single price, so price and stock still describe one offer.

---

## Where to inspect each step locally

- **Browser:** http://localhost:3000/trace.html shows every request: input → queries per shop
  (HTTP status, result count) → kept and rejected products with reasons and evidence → the exact
  system prompt and user message sent to the model → the raw text it returned → kept/dropped IDs → cards.
- **Files:** `traces/<timestamp>-<id>.json`, one per search (same content).
- **Terminal:** `node scripts/try.js '{"relationship":"friend","moods":["cosy"],"recipient":"anyone","budget":20}'`
- **Server log:** one line per search with status, ranking status, counts and duration.

Traces and `/trace.html` are served to localhost only. The API key is never in them.

---

## Walkthrough of one real request

Trace `traces/2026-12-01T12-31-57-738Z-ccaf.json` (run by `scripts/scenarios.js`, 1 Dec 2026, 13:31 Amsterdam).

**Input:** colleague | Funny + Unexpected | Anyone | €25.

**Ideas:** kitchen gadget / keukengadget (the blend), funny gift / grappig cadeau, disco, funny socks / grappige sokken, shower / douche, …

**Shops queried (all at once, 7.8 s total):**

| Shop | Queries (results) | Found | Kept ≤ €25 | Rejected |
|---|---|---|---|---|
| It's a Present | keukengadget (10), funny gift (10), disco (10), funny socks (10) | 39 | 7 | 8 |
| By Popular Demand | grappig cadeau (0), kitchen gadget (1), disco (4), grappige sokken (4) | 9 | 3 | 6 |
| The Otherist | funny gift (1), kitchen gadget (4), funny socks (0), disco (10) | 15 | 3 | 12 |
| Flying Tiger | grappig cadeau, keukengadget, disco, grappige sokken (10 each) | 40 | 3 | 4 |
| HEMA | keukengadget (0), grappig cadeau (12), grappige sokken (0), disco (12) | 24 | 5 | 12 |
| Amazon.nl | keukengadget, funny gift, disco (10 each) | 30 | 7 | 1 |
| bol | not searched: no API keys | – | – | – |

**What came back** (two of the 28 verified records):

```json
{ "name": "Shower Disco Light - Gift Republic", "price": 21.95, "availability": "in_stock",
  "evidence": "Shop's product data: variant \"Default Title\" available = true",
  "source": "shopify-product-endpoint", "url": "https://www.itsapresent.nl/products/shower-disco-light",
  "checkedAt": "2026-12-01T12:31:58.567Z" }

{ "name": "Grappige Schort Grill BBQ Schort …", "price": 6.89, "availability": "in_stock",
  "evidence": "Product page buy box: \"Op voorraad\", add-to-cart shown",
  "source": "amazon-product-page", "url": "https://www.amazon.nl/dp/B0B1ZYDRY8" }
```

Examples of rejections: HEMA ribbon ("gift card or wrapping supplies"), several It's a Present
key rings ("crude wording (workplace/family filter)"), Otherist jewellery ("over budget in search results (€229)").

So the benchmark gift turned up live, verified at €21.95 and in stock, and went into the model's pool.

**What the model received:** the system prompt in `lib/rank.js`, plus:

```
Brief: {"shopping_for":"colleague","gift_moods":["Funny","Unexpected"],"should_suit":"anyone","max_budget_eur":25}
Verified products (28): [{"id":"e8e5c7866d","name":"Geluksknuffeltje Positive Potato Pear","shop":"It's a Present",
  "price_eur":5.99,"details":"De Positive Potato Pear knuffel is klein, maar krachtig…"}, …]
```

**What it returned and what the app did:** this run used the local stand-in for the Messages API
(no API key is configured on this machine yet). The stand-in returned 5 real IDs plus a fake ID
and a duplicate. Validation kept the 5 real picks and dropped `not-a-real-id` (unknown id) and the
repeated `e8e5c7866d` (duplicate). Cards were then built from the verified records. Once
`ANTHROPIC_API_KEY` is set, the same trace page shows the real model's reasons and token usage.

---

## Verification done

`node scripts/scenarios.js` hits the **live shops** and swaps only the model for a local stand-in
that speaks the Messages API wire format. Last run: all checks passed.

| Scenario | Result |
|---|---|
| Normal (colleague, Funny + Unexpected, €25) | 5 ranked picks across 5 shops; invalid + duplicate IDs dropped; every card ≤ €25 with a direct URL; API key + `anthropic-version` + JSON schema sent |
| €10 cap | 23 gifts, every one ≤ €10; 80 over-budget items rejected in code |
| All four moods, kid, family | every mood reached shop queries |
| Fewer than five | only The Otherist answered → 1 gift shown, with "Only 1 gift fits…" |
| Retailer failure | HEMA + It's a Present forced to fail → shown as "Couldn't reach", 5 picks from the others |
| Model timeout | stand-in waits 5 s, timeout 1.5 s → `timeout`, 27 verified gifts to browse |

`node scripts/scenarios.js --live` runs the same checks against the real model once the key is in `.env`.

**Click-through check:** six results opened in a browser and compared with the shop page.
Name, price and stock matched each time: It's a Present Shower Disco Light (€21,95, Op voorraad),
By Popular Demand Playing Cards – Mugshots (€8,95), The Otherist Brass Coffee Scoop (€18.50),
Flying Tiger Peperkoek mok (€6), HEMA instelbare disco lamp (€12.99, orderable), Amazon BBQ apron
(€6.89, In stock).

---

## Known limits

- **Model ranking not run live yet:** no Anthropic key on this machine. The request is built to
  the documented shape (raw HTTPS, `anthropic-version: 2026-10-21`, `output_config.format` JSON
  schema, effort `low`, server-side refusal fallback) and its parsing, validation, timeout and
  fallback paths are tested with the stand-in. Run `node scripts/scenarios.js --live` after adding the key.
- **bol:** bol returns HTTP 403 to server requests to its pages, so the official Catalog API is the
  only route. The adapter follows bol's published OpenAPI spec but is untested until keys exist.
- **Amazon.nl** has no keyless product API. Reading its pages works but is fragile: during
  testing it briefly served a robot check, which the app reports as "Couldn't reach". Amazon's
  terms restrict automated access; for anything beyond a prototype, use the Amazon Associates
  product API.
- **HEMA** search returns some non-gift items (yarn, ribbon); wrapping supplies are filtered in
  code, and the model is told to skip the rest.
- **Shopify product endpoints** rate-limit bursts (HTTP 429). The 10-minute cache and 2-per-host
  limit keep normal use under it; under heavy testing the single-price fallback applies.
- **No demo data:** every result is live. The UI has a "Demo data" banner for fixtures, but no fixtures exist.
