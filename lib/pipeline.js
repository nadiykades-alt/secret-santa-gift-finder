// The whole search, start to finish. Read top to bottom:
//   1. ideas      moods -> concrete Dutch/English queries
//   2. discover   every shop searched concurrently; one shop failing never sinks the rest
//   3. verify     product page / shop data -> price + availability from the same offer
//   4. rules      budget, sold-out, direct URL, workplace filter  (in code, not the model)
//   5. rank       one Claude call returns IDs + reasons
//   6. build      cards are built from verified records only
// Everything that happens is written to a trace file (see lib/trace.js).

import crypto from 'node:crypto';
import { RETAILERS } from './retailers.js';
import { buildIdeas, queriesFor, MOODS } from './ideas.js';
import { rankCandidates, validatePicks, validateMore, isConfigured as modelConfigured, MODEL } from './rank.js';

const VERIFY_PER_SHOP = 7; // product pages we open per shop
const POOL_PER_SHOP = 6; // max candidates per shop sent to the model
const POOL_MAX = 40; // each candidate also sends its photo to the model
const SHOP_DEADLINE_MS = 24000;
const FLOOR = 10; // € — the cheapest gift we ever show
const CAP = 200; // € — top of the budget slider (gifts for people close to you)

// --- Taste rules, applied in code before the model sees anything ---
// Nothing crude or vulgar, for anyone.
const CRUDE = /\b(fuck\w*|shit\w*|bitch\w*|dick|penis|piemel|pik|lul|boobs?|tits|borsten|billen|kont|butt|sex\w*|sexy|nudes?|naakt|naked|bloot|torso|six-?pack|bikini|lingerie|stripper|kut|balzak|scrotum|testicles?|tepels?|nipples?|drunk|stoned|willy|condoom|condom|wtf|ass|poep\w*|drol|pooing|farts?|scheet)\b/i;
// Intimate products, checked in name, description and URL for every branch, with or without the model.
const INTIMATE = /\b(anaa?l(?!oog|og)\w*|anal(?!og|ys)\w*|dildo\w*|vibrator\w*|butt ?plugs?|seks ?speeltje\w*|sex ?toys?|erotisch\w*|erotic\w*|bondage|glijmiddel\w*|lubricant|klysma|enema|intiem\w*|intimate|penis\w*|condoom\w*|condoms?|lingerie)\b/i;
// Pet products: there is no "pets" question, so they never appear.
const PETS = /\b(voor (katten|honden|huisdieren|de kat|de hond)|for (cats?|dogs?|pets?)|katten\w*|honden\w*|huisdier\w*|kattenbak|krabpaal|halsband|hondenriem|pet ?toys?|cat ?toys?|dog ?toys?|kitten|puppy)\b/i;
// Other holidays: this is a Christmas & New Year gift finder.
const OTHER_HOLIDAY = /\b(halloween|ghost\w*|spook\w*|spooky|skulls?|doodshoofd\w*|pumpkins?|pompoen\w*|witch\w*|heks\w*|vampire?\w*|pasen|easter|paas\w*|valentijn\w*|valentine\w*|carnaval|carnival|sinterklaas|sint|pieten|piet|moederdag|mother'?s ?day|vaderdag|father'?s ?day|verjaardag|birthday)\b/i;

// HARD: never a gift here, whatever the model thinks. Things that are not presents, things the
// site owner ruled out (glasses, perfume, earplugs, baby items, plain baubles), and anything that
// makes the person work (cutting, peeling, cleaning, detergent storage).
const HARD = /\b(vlinders?|butterfl(y|ies)|opgezet\w*|taxidermy|schort|apron|kabel|cable|oplader|charger|douchegordijn\w*|shower ?curtains?|gordijn\w*|curtains?|handdouche|douchekop\w*|douchestang\w*|stang|koffiekan\w*|kookboek\w*|cookbook|mok|mokken|mug|mugs|beker|bekers|kopje|kopjes|cups?|kaars|kaarsen|candles?(?!\s*(holders?|sticks?))|geurkaars\w*|waxine\w*|theelicht\w*|tea ?lights?|parfum|perfume|eau de \w+|oordop\w*|earplugs?|baby|letters|postcards?|ansichtkaart\w*|wenskaart\w*|greeting ?cards?|verjaardagskaart\w*|kerstbal\w*|kersthanger\w*|kerstboomversiering|ornaments?|baubles?|tree ?toppers?|piek|discomedusae|dekbed\w*|duvets?|servet\w*|napkins?|theedoek\w*|tea ?towels?|keukendoek\w*|kitchen ?cloths?|dishcloths?|vaatdoek\w*|\w*snijder|cutters?|choppers?|hakmolen|rasp|graters?|\w*schiller|peelers?|mandoline|spiralizer|pannen?|pans?|schoonmaak\w*|cleaning|cleaners?|wasmiddel\w*|detergent|caddy|afwas\w*|vaatwas\w*|stofzuiger\w*|bezem|organi[sz]er|opberg\w*|\w*borstels?|\w*brush(es)?|\w*handdoek\w*|towels?|zeepschaal\w*|zeephouder\w*|soap ?dish(es)?|soap ?holders?|nagel\w*|nail ?lamp|tent|tenten|olijfolie|olive ?oil|olie|oil|azijn|vinegar|pasta|saus|sauce|kruiden|spices?|bank|sofa|matras|mattress|bed|kast|wardrobe|dressoir|stoel|chair|tas|tassen|bags?(?!\s*charm)|draadloze|wireless|muismat|deur|ladefront|front)\b|\b\d+\s*(stuks|pcs|pieces)\b/i;
// SOFT: everyday objects that are only a gift in an unusual, designer version (a wavy frame,
// a hand-painted cup, a sculptural candle, art playing cards). The model may pick them; the
// unranked browse list never shows them.
const SOFT = /\b(glas|glazen|glass|glasses|drinkglas\w*|wijnglas\w*|shotglas\w*|tumblers?|karaf|carafe|hoesje|case|sleeve|etui|toilettas\w*|pouch|lijst|fotolijst\w*|frames?|framed|ingelijst|poster|posters|schilderij\w*|painting|canvas|art ?print|sokken|sok|socks?|onderzetter\w*|coasters?|sleutelhanger\w*|key ?rings?|keyrings?|key ?chains?|notitieboek\w*|notebooks?|magneet|magnets?|stickers?|garen|yarn|kaarten|cards?|set|sets)\b|\b(set|pack) (van|of) \d+\b/i;
// Without the model, only products whose own name or description names a concrete design detail are shown.
const DESIGN_SIGNAL = /\b(wavy|wave|golvend\w*|ripple\w*|pleat\w*|pliss[eé]\w*|sculpt\w*|velvet|fluwe\w*|hand-?painted|handbeschilderd\w*|hand-?carved|mouth-?blown|mondgeblazen|glazed|geglazuurd|brass|messing|mushroom|paddenstoel\w*|disco\w*|porcelain|porselein\w*|marble\w*|marmer\w*|terrazzo|checker\w*|checked|geruit\w*|stripe[sd]?|gestreept|polka|stip\w*|shaped|in the shape|vormig|figur\w*|ikebana|palette|palet|boucl[eé]|ribbed|ribbel\w*|iridescent|pearl\w*|parelmoer|tortoise\w*|neon|projector|lava|duck|eend\w*|fietsbel\w*|bike ?bell|olive ?(dish|charm)|olijvenschaal|mouse ?lamp|muislamp|kunstenaar|artist|abstract|bold|blob|squiggle|bubble|chunky)\b/i;
const hasDesignSignal = (r) => DESIGN_SIGNAL.test(r.name + ' ' + (r.description || ''));
const isSoft = (name = '') => SOFT.test(name);
const NOT_A_GIFT = /\b(gift ?card|cadeaukaart|cadeaubon|giftcard|cadeaulint|cadeautas|cadeauzakje|cadeau-?envelop\w*|inpakpapier|cadeaupapier|wrapping paper|gift ?bag)\b|\/inpakken\//i;

// Christmas decorations only when Christmas is chosen; otherwise they are left out entirely.
const XMAS_DECOR = /\b(kerst\w*|christmas|xmas|noel|sneeuwbol\w*|snow ?globes?|adventskalender\w*|advent)\b/i;
const isXmasDecor = (name = '') => XMAS_DECOR.test(name);
// Must be easy to carry home on the metro or a bike: anything measuring 90 cm or more is out.
function tooBig(name = '') {
  return [...String(name).matchAll(/(\d{2,3})(?:\s*[x×]\s*\d{2,3})*\s*cm/gi)].some((m) =>
    m[0].match(/\d{2,3}/g).some((n) => Number(n) >= 90)
  );
}

// Checks run in this order: is it right for the person at all, then is it a gift here, then size.
function tasteReject(name = '', url = '', input = null, description = '') {
  const all = name + ' ' + (description || '') + ' ' + decodeURIComponent(String(url || '')).replace(/[-_/]/g, ' ');
  if (INTIMATE.test(all)) return 'intimate product';
  if (CRUDE.test(name)) return 'crude or vulgar';
  if (PETS.test(all)) return 'pet product';
  if (OTHER_HOLIDAY.test(name + ' ' + (description || ''))) return 'made for another holiday';
  if (input && !input.moods.includes('christmas') && isXmasDecor(name)) return 'Christmas item, but Christmas not chosen';
  if (NOT_A_GIFT.test(name) || NOT_A_GIFT.test(url)) return 'gift card or wrapping supplies';
  if (HARD.test(name)) return 'not a gift here (mugs, single candles, towels, chores, plain baubles…)';
  if (tooBig(name)) return 'too big to carry home (90 cm or more)';
  return null;
}

export function normaliseInput(raw = {}) {
  const relationship = ['colleague', 'friend', 'family'].includes(raw.relationship) ? raw.relationship : 'colleague';
  let moods = Array.isArray(raw.moods) ? raw.moods.filter((m) => MOODS.includes(m)) : [];
  if (!moods.length) moods = ['funny'];
  const recipient = ['woman', 'man', 'anyone'].includes(raw.recipient) ? raw.recipient : 'anyone';
  // Budget is a range. Older clients that send only `budget` get €0 – budget.
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
  // Nothing under €10 counts as a proper present.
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

function toCard(rec, reason) {
  return {
    id: rec.id,
    name: rec.name,
    retailer: rec.retailer,
    retailerName: rec.retailerName,
    amsterdamShop: rec.amsterdamShop,
    price: rec.price,
    currency: 'EUR',
    url: rec.url,
    image: rec.image || null,
    availability: rec.availability === 'in_stock' ? 'in_stock' : 'check',
    checkedAt: rec.checkedAt,
    reason: reason || null,
    variant: rec.variant || null,
  };
}

const availRank = (r) => (r.availability === 'in_stock' ? 0 : 1);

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
// Stable sort: Christmas decorations after everything else.
const xmasLast = (cards) => [...cards].sort((a, b) => Number(isXmasDecor(a.name)) - Number(isXmasDecor(b.name)));
const dedupe = (list) => [...new Map(list.map((r) => [nameKey(r), r])).values()];

/** Balanced pool: confirmed stock first, max N per shop, shops interleaved. */
function buildPool(records) {
  const byShop = new Map();
  for (const r of dedupe(records).sort((a, b) => availRank(a) - availRank(b))) {
    if (!byShop.has(r.retailer)) byShop.set(r.retailer, []);
    if (byShop.get(r.retailer).length < POOL_PER_SHOP) byShop.get(r.retailer).push(r);
  }
  const pool = [];
  for (let i = 0; pool.length < POOL_MAX; i++) {
    let added = false;
    for (const list of byShop.values()) if (list[i] && pool.length < POOL_MAX) (pool.push(list[i]), (added = true));
    if (!added) break;
  }
  return pool;
}

export async function runSearch(rawInput, { test = {}, onTrace } = {}) {
  const input = normaliseInput(rawInput);
  const trace = {
    id: new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomBytes(2).toString('hex'),
    startedAt: new Date().toISOString(),
    input,
    test,
    ideas: [],
    shops: {},
    model: {},
    result: {},
  };
  const t0 = Date.now();

  // 1. ideas
  const ideas = buildIdeas(input);
  trace.ideas = ideas;

  // 2-4. all shops concurrently
  const settled = await Promise.allSettled(
    RETAILERS.map((r) => withDeadline(searchShop(r, ideas, input, test, trace), SHOP_DEADLINE_MS, r.name))
  );
  let records = [];
  settled.forEach((s, i) => {
    const t = trace.shops[RETAILERS[i].id];
    if (s.status === 'fulfilled') records.push(...s.value);
    else {
      t.status = 'failed';
      t.message = s.reason?.message || String(s.reason);
    }
  });
  // Same product reached via two queries -> one record
  records = [...new Map(records.map((r) => [r.id, r])).values()];
  trace.timings = { searchMs: Date.now() - t0 };

  const coverage = RETAILERS.map((r) => {
    const t = trace.shops[r.id];
    return {
      id: r.id,
      name: r.name,
      status: t.status,
      message: t.message || null,
      queries: t.queries.length,
      found: t.discovered,
      eligible: records.filter((x) => x.retailer === r.id).length,
    };
  });

  const base = { requestId: trace.id, input, coverage, demoData: false, checkedAt: new Date().toISOString() };

  if (!records.length) {
    const anySearched = coverage.some((c) => c.status === 'searched');
    trace.result = { status: anySearched ? 'empty' : 'error' };
    onTrace?.(trace);
    return { ...base, status: anySearched ? 'empty' : 'error', ranking: { status: 'skipped' }, picks: [], others: [] };
  }

  // 5. rank
  const pool = buildPool(records);
  const byId = new Map(pool.map((r) => [r.id, r]));
  const t1 = Date.now();
  const testTimeout = test.modelTimeoutMs ? Number(test.modelTimeoutMs) : undefined;
  const ranked = await rankCandidates(input, pool, { timeoutMs: testTimeout });
  const { kept, dropped } = validatePicks(ranked.picks || [], byId);
  const moreIds = validateMore(ranked.more, byId, kept.map((k) => k.id));
  trace.model = {
    model: MODEL(),
    configured: modelConfigured(),
    status: ranked.status,
    error: ranked.error || null,
    ms: ranked.ms ?? Date.now() - t1,
    sent: { candidateCount: pool.length, system: ranked.request.system, user: ranked.request.messages[0].content, output_config: ranked.request.output_config },
    received: ranked.response
      ? { stop_reason: ranked.response.stop_reason, usage: ranked.response.usage, content: (ranked.response.content || []).filter((b) => b.type === 'text') }
      : null,
    picksReturned: ranked.picks || [],
    picksKept: kept,
    picksDropped: dropped,
    more: moreIds,
  };

  // 6. build cards from verified records
  let picks = [];
  let ranking;
  if (ranked.status === 'ranked' && kept.length) {
    // Keep the model's order (most striking first); Christmas decorations always go to the end.
    picks = xmasLast(kept.map((k) => toCard(byId.get(k.id), k.reason)));
    ranking = { status: 'ranked', model: MODEL() };
  } else {
    const messages = {
      not_configured: 'AI ranking is switched off on this server, so here are all the verified gifts to browse.',
      timeout: 'The gift picker took too long to decide, so here are all the verified gifts to browse.',
      failed: 'The gift picker hit a snag, so here are all the verified gifts to browse.',
      ranked: 'The gift picker found nothing it loved, so here are all the verified gifts to browse.',
    };
    ranking = { status: ranked.status === 'ranked' ? 'no_picks' : ranked.status, message: messages[ranked.status], detail: ranked.error || null };
  }
  // "Show more": with the model, only what it curated (distinct kinds, same bar).
  // Without it, every verified gift minus soft-listed everyday objects and near-duplicates,
  // confirmed stock first, shops interleaved (Amsterdam shops lead each round).
  let others = [];
  if (ranking.status === 'ranked') {
    others = xmasLast(moreIds.map((id) => toCard(byId.get(id))));
  } else {
    const perIdea = new Map();
    const rest = dedupe(records.filter(hasDesignSignal)).filter((r) => {
      const n = perIdea.get(r.query) || 0;
      perIdea.set(r.query, n + 1);
      return n < 2;
    });
    for (const tier of [0, 1]) {
      const byShop = new Map();
      rest
        .filter((r) => availRank(r) === tier)
        .sort((a, b) => Number(b.amsterdamShop) - Number(a.amsterdamShop) || a.price - b.price)
        .forEach((r) => (byShop.has(r.retailer) ? byShop.get(r.retailer).push(r) : byShop.set(r.retailer, [r])));
      const lists = [...byShop.values()];
      for (let i = 0; lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) others.push(toCard(l[i]));
    }
  }

  if (ranking.status !== 'ranked') others = xmasLast(others);

  trace.timings.totalMs = Date.now() - t0;
  trace.result = { status: 'ok', picks, othersCount: others.length };
  onTrace?.(trace);
  return { ...base, status: 'ok', ranking, picks, others };
}

// For scripts/pairs.js: the code-level taste rules, exposed for checking.
export const _rules = { tasteReject, isSoft, hasDesignSignal };
