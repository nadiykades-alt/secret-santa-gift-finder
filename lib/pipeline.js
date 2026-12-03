// The whole search, start to finish, with no AI calls. Read top to bottom:
//   1. curated    Nadia's links (tier 1), then research finds (tier 2): checked price, stock, delivery
//   2. ideas      categories -> concrete Dutch/English queries, for general search (tier 3)
//   3. discover   shops with confirmed NL delivery terms, searched concurrently
//   4. verify     product page / shop data -> price + availability from the same offer
//   5. rules      budget, sold-out, direct URL, taste rules (lib/rules.js)
//   6. order      tier first, then relevance and design detail; one of each kind on top; Christmas last
// Everything that happens is written to a trace file.

import crypto from 'node:crypto';
import { RETAILERS } from './retailers.js';
import { buildIdeas, queriesFor, MOODS, LEGACY_MOODS } from './ideas.js';
import { tasteReject, hasDesignSignal, isSoft, isXmasDecor } from './rules.js';
import { curatedCandidates, OFFICE } from './shortlist.js';
import { deliveryFor, SHOP_NAMES } from './delivery.js';

const VERIFY_PER_SHOP = 7; // product pages we open per shop
const SHOP_DEADLINE_MS = 24000;
const FLOOR = 10; // € — the cheapest gift we ever show
const CAP = 200; // € — top of the budget slider
const MAIN_LIST = 8; // cards in the main list (Nadia: always at least eight)
const MORE_MAX = 400; // everything else that passed, loaded as the visitor scrolls
const PER_SHOP_ON_TOP = 2;
const PER_KIND_ON_TOP = 2; // two lamps can sit on top, three cannot
// Nadia's chosen openings per category, in her order. They lead whenever they pass budget and stock.
const PINS = {
  aesthetic: ['n66', 'n74', 'n75', 'n70'],
  // Interior (Nadia, 3 Dec): lamp, desk calendar, vinyl holder, glass bottle, tic-tac-toe, then her vases, JYSK pieces, more lamps, candles, stands, bedding.
  interior: ['n24', 'n25', 'n36', 'n52', 'n53', 'n58', 'n68', 'n76', 'n77', 'n79', 'n80', 'n74', 'n56', 'n30', 'n18', 'n78', 'n45', 'n16', 'n21', 'n26', 'n29', 'n46', 'n70', 'n19', 'n87', 'n88', 'n86', 'n06', 'b23', 'b24', 'b26', 'n23', 'c01', 'n22', 'n20'],
  // Fun = games first; the decision ball goes to the end of Fun (it leads Funny instead).
  fun: ['p03', 'p07', 'p05', 'p06', 'p11', 'p02', 'p04', 'p15', 'n53', 'p08', 'p09', 'p19', 'p20', 'p21', 'p14'],
  funny: ['p01', 'p16', 'p12', 'f01', 'f02', 'f03', 'n67', 'p22', 'p13', 'p10', 'p09', 'p08', 'p15'],
  cosy: ['b03', 'n30', 'n39', 'b05', 'n47', 'n33', 'n62', 'n22', 'n27', 'n40', 'n87', 'n88', 'b23'],
  christmas: ['b18', 'b22', 'n33', 'n62', 'n31', 'n41', 'n37', 'b17', 'b14', 'n38', 'b01', 'b11', 'b20', 'n64', 'n44', 'b15', 'b21', 'b13', 'b12', 'n11', 'b10', 'n09', 'n12', 'b16', 'b19', 'n32', 'n43', 'n61', 'n42'],
};
// Pins that close a category's list rather than open it.
const LAST = { fun: ['p16'], interior: ['n67', 'n69', 'c04'] };
// Cosy from general search: only warm things (throws, blankets, scents, slippers).
const COSY_THINGS = /\b(plaid\w*|deken\w*|blankets?|throws?|geurkaars\w*|scented|geurstok\w*|diffuser\w*|kaars\w*|candles?|pantoffels?|slippers?|boucl[eé]|kruik\w*|hot water bottle)\b/i;
// General finds Nadia ruled out: the bathing-duck jewellery box (Aesthetic) and pillows.
const NOT_FROM_SEARCH = /\b(eend\w*|duck\w*|kussen\w*|pillows?|hoofdkussen\w*)\b/i;
// Things for the home belong in Interior: general-search finds of these kinds never answer Fun.
const HOME_KINDS = new Set(['lamp', 'vase', 'bowl', 'candle holder', 'frame', 'clock', 'storage', 'throw', 'jewellery box']);

export function normaliseInput(raw = {}) {
  const relationship = ['colleague', 'friend', 'family'].includes(raw.relationship) ? raw.relationship : 'colleague';
  let moods = Array.isArray(raw.moods) ? raw.moods.map((m) => LEGACY_MOODS[m] || m).filter((m) => MOODS.includes(m)) : [];
  moods = [...new Set(moods)];
  if (!moods.length) moods = ['funny'];
  const recipient = ['woman', 'man', 'anyone'].includes(raw.recipient) ? raw.recipient : 'anyone';
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
  let budgetMax = Math.min(CAP, Math.max(FLOOR + 5, num(raw.budgetMax ?? raw.budget, 35)));
  let budgetMin = Math.min(budgetMax - 5, Math.max(FLOOR, num(raw.budgetMin, 15)));
  budgetMin = Math.max(FLOOR, Math.round(budgetMin * 100) / 100);
  budgetMax = Math.round(budgetMax * 100) / 100;
  return { relationship, moods, recipient, budgetMin, budgetMax };
}
const inRange = (price, input) => price >= input.budgetMin && price <= input.budgetMax;

function withDeadline(promise, ms, label) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} took longer than ${ms / 1000}s`)), ms))]);
}

async function searchShop(retailer, ideas, input, test, trace) {
  const t = (trace.shops[retailer.id] = {
    name: retailer.name,
    route: retailer.route,
    status: 'searching',
    queries: [],
    discovered: 0,
    verified: [],
    rejected: [],
  });

  const missing = retailer.requiresConfig?.();
  if (missing) {
    t.status = 'not_configured';
    t.message = missing;
    return [];
  }
  if (test.failRetailers?.includes(retailer.id)) throw new Error('simulated failure (test flag)');

  // --- discover ---
  const queries = queriesFor(retailer, ideas, retailer.maxQueries || 6);
  const found = new Map();
  let blocked = 0;
  await Promise.all(
    queries.map(async ({ q, lang, mood }) => {
      try {
        const r = await retailer.adapter.discover(retailer, q);
        t.queries.push({ q, lang, mood, ...r.request, results: r.items.length, blocked: !!r.blocked });
        if (r.blocked) blocked++;
        for (const it of r.items) if (!found.has(it.key)) found.set(it.key, { ...it, query: q, mood });
      } catch (e) {
        t.queries.push({ q, lang, mood, error: e.message });
      }
    })
  );
  t.discovered = found.size;
  if (!found.size) {
    const allFailed = t.queries.every((q) => q.error || q.blocked || (q.status && q.status >= 400));
    if (allFailed) throw new Error(blocked ? 'the shop blocked our requests' : 'every search request failed');
    t.status = 'searched';
    return [];
  }

  // --- pre-filter on search-page price (saves product-page requests) ---
  const toVerify = [];
  const byQuery = new Map();
  for (const it of found.values()) {
    if (it.price != null && !inRange(it.price, input)) {
      t.rejected.push({ name: it.name, url: it.url, reason: `outside budget in search results (€${it.price})` });
      continue;
    }
    const taste = tasteReject(it.name, it.url, input, it.description);
    if (taste) {
      t.rejected.push({ name: it.name, url: it.url, reason: taste });
      continue;
    }
    if (!byQuery.has(it.query)) byQuery.set(it.query, []);
    byQuery.get(it.query).push(it);
  }
  // round-robin across queries so each mood gets verified
  const lists = [...byQuery.values()];
  for (let i = 0; toVerify.length < VERIFY_PER_SHOP && lists.some((l) => l.length > i); i++)
    for (const l of lists) if (l[i] && toVerify.length < VERIFY_PER_SHOP) toVerify.push(l[i]);

  // --- verify ---
  const out = [];
  let verifyBlocked = 0;
  await Promise.all(
    toVerify.map(async (it) => {
      let v;
      try {
        v = await retailer.adapter.verify(retailer, it);
      } catch (e) {
        v = { ok: false, reason: `verification error: ${e.message}` };
      }
      if (!v.ok) {
        if (v.blocked) verifyBlocked++;
        t.rejected.push({ name: it.name, url: it.url, reason: v.reason });
        return;
      }
      const rec = {
        id: crypto.createHash('sha1').update(it.key).digest('hex').slice(0, 10),
        key: it.key,
        retailer: retailer.id,
        retailerName: retailer.name,
        amsterdamShop: !!retailer.amsterdam,
        url: it.url,
        name: it.name,
        image: it.image,
        description: it.description,
        extra: it.extra,
        query: it.query,
        mood: it.mood,
        currency: 'EUR',
        ...Object.fromEntries(Object.entries(v.record).filter(([, val]) => val != null && val !== '')),
      };
      // --- rules, in code ---
      if (!(rec.price > 0)) t.rejected.push({ name: rec.name, url: rec.url, reason: 'no verifiable price' });
      else if (!inRange(rec.price, input)) t.rejected.push({ name: rec.name, url: rec.url, reason: `outside budget (€${rec.price})` });
      else if (!/^https:\/\//.test(rec.url)) t.rejected.push({ name: rec.name, url: rec.url, reason: 'no direct product URL' });
      else if (tasteReject(rec.name, rec.url, input, rec.description)) t.rejected.push({ name: rec.name, url: rec.url, reason: tasteReject(rec.name, rec.url, input, rec.description) });
      else out.push(rec);
    })
  );
  if (toVerify.length && verifyBlocked === toVerify.length) throw new Error('the shop showed a robot check on every product page');
  t.verified = out.map((r) => ({ id: r.id, name: r.name, price: r.price, availability: r.availability, evidence: r.availabilityEvidence, source: r.source, url: r.url, checkedAt: r.checkedAt }));
  t.status = 'searched';
  return out;
}

// Near-duplicates (same product in another colour or size, "Knuffel X - roze" / "Knuffel X - blauw")
// share a key: shop + the name without colours, sizes and variant tails.
const COLOURS = /\b(zwart|wit|rood|roze|blauw|groen|geel|oranje|paars|grijs|bruin|beige|goud|zilver|naturel|black|white|red|pink|blue|green|yellow|orange|purple|grey|gray|brown|gold|silver|natural|clear|off-white|small|medium|large|mini|xl|s|m|l)\b/gi;
export function nameKey(r) {
  const base = String(r.name || '')
    .toLowerCase()
    .split(/\s[-–|]\s|,|\(/)[0]
    .replace(COLOURS, ' ')
    .replace(/\d+([.,]\d+)?\s*(cm|mm|ml|l|x)?/g, ' ')
    .replace(/[^a-z\u00c0-\u024f ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 4)
    .join(' ');
  return r.retailer + ':' + base;
}
const dedupe = (list) => [...new Map(list.map((r) => [nameKey(r), r])).values()];
// What kind of object it is, so the main list never shows two of the same kind.
const KINDS = [
  ['disco ball', /\bdisco\b.*\bbal{1,2}\b|\bdiscobal\b/i],
  ['lamp', /\b(lamp\w*|light\w*|verlichting|led)\b/i],
  ['vase', /\b(vaas|vazen|vase)\b/i],
  ['bowl', /\b(schaal|schalen|bowl|dish|bord|tray|dienblad|sieradenbakje)\b/i],
  ['candle holder', /\b(kandelaar\w*|kaarsenhouder\w*|candle ?holders?|theelichthouder)\b/i],
  ['frame', /\b(fotolijst\w*|lijst|frame)\b/i],
  ['clock', /\b(klok|wekker|clock)\b/i],
  ['cards', /\b(speelkaarten|playing cards|card game|kaartspel)\b/i],
  ['game', /\b(spel|game|puzzel|puzzle|trivia)\b/i],
  ['kit', /\b(diy|kit|set to make|book nook|miniatuurhuis)\b/i],
  ['phone cord', /\b(phone cord|cord)\b/i],
  ['jewellery box', /\b(sieraden ?doosje|jewel\w* box|ring holder)\b/i],
  ['ornament', /\b(kersthanger|ornament)\b/i],
  ['camera', /\b(camera)\b/i],
  ['throw', /\b(plaid|deken|blanket|throw)\b/i],
  ['storage', /\b(opberg\w*|storage|doos|box)\b/i],
];
const kindOf = (name) => (KINDS.find(([, re]) => re.test(name)) || ['other:' + name])[0];

function card(r) {
  const d = r.delivery;
  return {
    id: r.id,
    tier: r.tier,
    name: r.name,
    retailer: r.shop,
    retailerName: SHOP_NAMES[r.shop] || r.shopName || r.shop,
    price: r.price,
    currency: 'EUR',
    url: r.url,
    image: r.image || null,
    variant: r.variant || null,
    reason: r.reason,
    availability: ['in_stock', 'orderable'].includes(r.availability) ? r.availability : 'check',
    checkedAt: r.checkedAt,
    fulfilment: {
      delivery: d ? { text: d.text, maxDays: d.maxDays, source: d.source } : null,
      // "Amsterdam Store" is a label only. Stock or pickup is shown only when the shop confirmed it.
      amsterdamStore: d?.amsterdamStore || null,
      storeStock: r.storeStock || null,
      pickup: r.pickup || null,
    },
  };
}

// One reason sentence for a general-search find: the detail its own page names.
const DETAIL = /\b(wavy|golvend\w*|pleat\w*|pliss[eé]\w*|sculpt\w*|velvet|fluwe\w*|hand-?painted|handbeschilderd\w*|mouth-?blown|mondgeblazen|brass|messing|mushroom|paddenstoel\w*|disco\w*|porcelain|porselein\w*|marble|marmer\w*|terrazzo|checker\w*|geruit\w*|stripe[sd]?|gestreept|ikebana|palette|boucl[eé]|ribbed|iridescent|parelmoer|neon|lava|duck|eend\w*|mouse ?lamp|muislamp)\b/i;
function generalReason(r) {
  const m = (r.name + ' ' + (r.description || '')).match(DETAIL);
  return m ? `The shop's own page names the detail: ${m[0].toLowerCase()}.` : null;
}

/**
 * Order: Nadia's pins for the chosen categories, then tier 1, tier 2, tier 3 (general search).
 * Within a tier the chosen categories take turns; the main list holds at most two of a kind and two per shop.
 * When Christmas is chosen its ornaments lead the Christmas turn; when it is not, Christmas decor goes last.
 */
function arrange(list, moods, relationship) {
  const seen = new Set();
  const unique = [];
  for (const r of list) {
    const keys = [r.url.split('?')[0], r.idea && 'idea:' + r.idea, nameKey({ retailer: r.shop, name: r.name })].filter(Boolean);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    unique.push(r);
  }
  const xmasChosen = moods.includes('christmas');
  const isXmas = (r) => r.christmas || isXmasDecor(r.name);
  // Ornaments first inside Christmas; the rest keeps the shortlist order.
  const ordered = xmasChosen ? [...unique].sort((x, y) => x.tier - y.tier || (y.ornament ? 1 : 0) - (x.ornament ? 1 : 0)) : unique;
  // Items Nadia wants at the very end of a category (unless another chosen category pins them).
  const pinned = new Set(moods.flatMap((m) => PINS[m] || []));
  const lastIds = new Set(moods.flatMap((m) => LAST[m] || []).filter((id) => !pinned.has(id)));
  const tail = ordered.filter((r) => lastIds.has(r.id));
  const main = (xmasChosen ? ordered : ordered.filter((r) => !isXmas(r))).filter((r) => !lastIds.has(r.id));
  const late = xmasChosen ? [] : ordered.filter((r) => isXmas(r) && !lastIds.has(r.id));

  const picks = [];
  const kinds = new Map();
  const perShop = new Map();
  const kindLimit = (k) => (k === 'ornament' && xmasChosen ? 6 : PER_KIND_ON_TOP);
  const fits = (r, shopLimit = true) =>
    !picks.includes(r) && (kinds.get(kindOf(r.name)) || 0) < kindLimit(kindOf(r.name)) && (!shopLimit || (perShop.get(r.shop) || 0) < PER_SHOP_ON_TOP);
  const take = (r) => {
    const k = kindOf(r.name);
    kinds.set(k, (kinds.get(k) || 0) + 1);
    perShop.set(r.shop, (perShop.get(r.shop) || 0) + 1);
    picks.push(r);
  };

  // 1. Pins: the chosen categories take turns, each in Nadia's order.
  const byId = new Map(main.map((r) => [r.id, r]));
  const pinLists = moods.map((m) => (PINS[m] || []).map((id) => byId.get(id)).filter(Boolean));
  for (let i = 0; picks.length < MAIN_LIST && pinLists.some((l) => l.length > i); i++)
    for (const l of pinLists) if (l[i] && !picks.includes(l[i]) && picks.length < MAIN_LIST) take(l[i]);

  // 2. Tiers in strict order; inside a tier the categories take turns, then the rest, then without the shop limit.
  for (const tier of [1, 2, 3]) {
    const pool = main.filter((r) => r.tier === tier);
    for (let round = 0; round < MAIN_LIST && picks.length < MAIN_LIST; round++) {
      let added = false;
      for (const m of moods) {
        if (picks.length >= MAIN_LIST) break;
        const r = pool.find((x) => fits(x) && x.tags?.includes(m));
        if (r) (take(r), (added = true));
      }
      if (!added) break;
    }
    for (const r of pool) if (picks.length < MAIN_LIST && fits(r)) take(r);
    for (const r of pool) if (picks.length < MAIN_LIST && fits(r, false)) take(r);
  }
  for (const r of main) if (picks.length < MAIN_LIST && !picks.includes(r)) take(r);
  for (const r of late) if (picks.length < MAIN_LIST && !picks.includes(r)) take(r);

  // For a colleague two desk things from Nadia's list sit in the main list (places 2 and 5).
  if (relationship === 'colleague') {
    const fitsMood = (r) => r.tags?.some((t) => moods.includes(t));
    const desk = [...picks.filter((r) => OFFICE.includes(r.id)), ...OFFICE.map((id) => main.find((r) => r.id === id)).filter((r) => r && fitsMood(r) && !picks.includes(r))].slice(0, 2);
    for (const r of desk) if (picks.includes(r)) picks.splice(picks.indexOf(r), 1);
    desk.forEach((r, i) => picks.splice(Math.min(i === 0 ? 1 : 4, picks.length), 0, r));
    picks.splice(MAIN_LIST);
  }

  // 3. Everything else, in the same order: the visitor scrolls through all of it.
  const picked = new Set(picks);
  const restMain = main.filter((r) => !picked.has(r));
  // Pins that did not fit on top lead the rest, so Nadia's order still shows.
  const pinRest = pinLists.flat().filter((r) => !picked.has(r));
  const rest = [...new Set([...pinRest, ...restMain, ...late.filter((r) => !picked.has(r)), ...tail])].slice(0, MORE_MAX);
  return { picks, rest };
}

export async function runSearch(rawInput, { test = {}, onTrace, now = Date.now(), live = true } = {}) {
  const input = normaliseInput(rawInput);
  const trace = {
    id: new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(2).toString('hex'),
    startedAt: new Date().toISOString(),
    input,
    test,
    ideas: [],
    shops: {},
    result: {},
  };
  const t0 = Date.now();

  // General search only in shops whose NL delivery terms are confirmed (and not per product).
  const shops = RETAILERS.filter((r) => {
    const d = deliveryFor(r.id);
    return d.ok && !/product page/.test(d.source) && !test.noGeneralSearch;
  });
  const ideas = buildIdeas(input);
  trace.ideas = ideas;

  const [curated, settled] = await Promise.all([
    curatedCandidates(input, { now, live, trace }),
    Promise.allSettled(shops.map((r) => withDeadline(searchShop(r, ideas, input, test, trace), SHOP_DEADLINE_MS, r.name))),
  ]);

  let general = [];
  settled.forEach((s, i) => {
    const t = trace.shops[shops[i].id];
    if (s.status === 'fulfilled') general.push(...s.value);
    else {
      t.status = 'failed';
      t.message = s.reason?.message || String(s.reason);
    }
  });
  general = [...new Map(general.map((r) => [r.id, r])).values()];
  trace.timings = { searchMs: Date.now() - t0 };

  // General finds need a named design detail; everyday objects never come from here; two per idea at most.
  const perIdea = new Map();
  const tier3 = dedupe(general.filter((r) => hasDesignSignal(r) && !isSoft(r.name)))
    .map((r) => ({ ...r, reason: generalReason(r) }))
    .filter((r) => r.reason)
    .filter((r) => !((r.mood === 'fun' || r.mood === 'funny') && (HOME_KINDS.has(kindOf(r.name)) || /\b(lamp\w*|lampen|vaas|vase|pot|opberg\w*|kandelaar|schaal|bord|dienblad|tray|boekensteun\w*|bookends?)\b/i.test(r.name))))
    .filter((r) => r.mood !== 'christmas' || isXmasDecor(r.name))
    .filter((r) => r.mood !== 'cosy' || COSY_THINGS.test(r.name))
    .filter((r) => !NOT_FROM_SEARCH.test(r.name))
    .filter((r) => {
      const n = perIdea.get(r.query) || 0;
      perIdea.set(r.query, n + 1);
      return n < 2;
    })
    .sort((a, b) => (a.availability === 'in_stock' ? 0 : 1) - (b.availability === 'in_stock' ? 0 : 1))
    .map((r) => ({
      id: r.id,
      tier: 3,
      shop: r.retailer,
      shopName: r.retailerName,
      url: r.url,
      name: r.name,
      image: r.image,
      price: r.price,
      availability: r.availability,
      checkedAt: String(r.checkedAt || new Date(now).toISOString()).slice(0, 10),
      reason: r.reason,
      delivery: deliveryFor(r.retailer),
      tags: [r.mood],
      christmas: isXmasDecor(r.name),
    }));

  const { picks, rest } = arrange([...curated.shown, ...tier3], input.moods, input.relationship);
  const coverage = shops.map((r) => ({ id: r.id, name: r.name, status: trace.shops[r.id]?.status, message: trace.shops[r.id]?.message || null }));
  const base = { requestId: trace.id, input, coverage, checkedAt: new Date(now).toISOString() };

  trace.timings.totalMs = Date.now() - t0;
  trace.result = { picks: picks.map((p) => p.id), others: rest.map((p) => p.id) };
  onTrace?.(trace);
  if (!picks.length) return { ...base, status: 'empty', ranking: { status: 'curated' }, picks: [], others: [] };
  return { ...base, status: 'ok', ranking: { status: 'curated' }, picks: picks.map(card), others: rest.map(card) };
}

// For scripts: the code-level taste rules, exposed for checking.
export const _rules = { tasteReject, isSoft, hasDesignSignal };
