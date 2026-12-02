// Small, polite HTTP layer shared by every shop adapter.
// - one honest User-Agent (no browser impersonation)
// - a per-host concurrency cap so we never hammer a shop
// - a short in-memory cache, so repeated test searches don't re-hit shops.
//   A cached response keeps its original fetch time, which is what cards show as "checked".

export const USER_AGENT = 'SecretSantaGiftFinder/0.1 (prototype gift search)';

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map(); // url -> { expires, value }
const hostQueues = new Map(); // host -> { active, waiting: [] }

async function withHostSlot(host, max, fn) {
  let q = hostQueues.get(host);
  if (!q) hostQueues.set(host, (q = { active: 0, waiting: [] }));
  if (q.active >= max) await new Promise((resolve) => q.waiting.push(resolve));
  q.active++;
  try {
    return await fn();
  } finally {
    q.active--;
    const next = q.waiting.shift();
    if (next) next();
  }
}

/**
 * GET a URL as text. Never throws for HTTP status codes; throws only on network errors/timeouts.
 * Returns { status, ok, text, url, fetchedAt, ms, fromCache }.
 */
export async function getText(url, { headers = {}, timeoutMs = 10000, maxPerHost = 2, useCache = true } = {}) {
  const hit = useCache && cache.get(url);
  if (hit && hit.expires > Date.now()) return { ...hit.value, fromCache: true };

  const host = new URL(url).host;
  return withHostSlot(host, maxPerHost, async () => {
    const started = Date.now();
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'nl-NL,nl;q=0.9,en;q=0.8', ...headers },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    const value = {
      status: res.status,
      ok: res.ok,
      text,
      url: res.url || url,
      fetchedAt: new Date().toISOString(),
      ms: Date.now() - started,
      fromCache: false,
    };
    if (useCache && res.ok) cache.set(url, { expires: Date.now() + CACHE_TTL_MS, value });
    return value;
  });
}

export async function getJson(url, opts = {}) {
  const r = await getText(url, { ...opts, headers: { Accept: 'application/json', ...(opts.headers || {}) } });
  let json = null;
  if (r.ok) {
    try {
      json = JSON.parse(r.text);
    } catch {
      /* leave null; caller treats as bad response */
    }
  }
  return { ...r, json };
}

/** POST JSON and parse the JSON answer. Cached by url + body, same rules as getText. */
export async function postJson(url, body, { timeoutMs = 10000, maxPerHost = 2 } = {}) {
  const key = `POST ${url} ${JSON.stringify(body)}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return { ...hit.value, fromCache: true };
  const host = new URL(url).host;
  return withHostSlot(host, maxPerHost, async () => {
    const started = Date.now();
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    let json = null;
    try {
      json = await res.json();
    } catch {}
    const value = { status: res.status, ok: res.ok, json, url, fetchedAt: new Date().toISOString(), ms: Date.now() - started, fromCache: false };
    if (res.ok) cache.set(key, { expires: Date.now() + CACHE_TTL_MS, value });
    return value;
  });
}

// ---------- tiny parsing helpers ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€' };
export function decodeEntities(s = '') {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

export function stripTags(html = '') {
  return decodeEntities(String(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function clip(s = '', n = 280) {
  s = String(s).trim();
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}

/** "€ 23,55" / "23.55" / "1.299,00" -> number in euros, or null */
export function parseEuro(raw) {
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let s = String(raw).replace(/[^\d.,]/g, '');
  if (!s) return null;
  if (s.includes(',') && s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** All schema.org Product objects found in JSON-LD blocks on a page. */
export function jsonLdProducts(html) {
  const out = [];
  const re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    let data;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const stack = Array.isArray(data) ? [...data] : [data];
    while (stack.length) {
      const node = stack.shift();
      if (!node || typeof node !== 'object') continue;
      if (Array.isArray(node['@graph'])) stack.push(...node['@graph']);
      const type = [].concat(node['@type'] || []);
      if (type.includes('Product') || type.includes('ProductGroup')) out.push(node);
    }
  }
  return out;
}

/** schema.org availability URL -> our three states */
export function mapAvailability(value) {
  const v = String(value || '').split('/').pop().toLowerCase();
  if (['instock', 'limitedavailability', 'onlineonly'].includes(v)) return 'in_stock';
  if (['outofstock', 'soldout', 'discontinued'].includes(v)) return 'out_of_stock';
  return 'check'; // PreOrder, BackOrder, InStoreOnly, missing...
}

/**
 * Pick ONE offer from a JSON-LD Product so price and availability come from the same offer.
 * Prefers EUR offers that are in stock, then the cheapest.
 */
export function pickJsonLdOffer(product) {
  let offers = product.offers;
  if (!offers) return null;
  if (!Array.isArray(offers)) offers = offers.offers && Array.isArray(offers.offers) ? offers.offers : [offers];
  const usable = offers
    .map((o) => ({
      price: parseEuro(o.price ?? o.lowPrice),
      currency: o.priceCurrency || 'EUR',
      availability: mapAvailability(o.availability),
      rawAvailability: o.availability || null,
      url: o.url || null,
    }))
    .filter((o) => o.price != null && o.currency === 'EUR');
  if (!usable.length) return null;
  const rank = { in_stock: 0, check: 1, out_of_stock: 2 };
  usable.sort((a, b) => rank[a.availability] - rank[b.availability] || a.price - b.price);
  return usable[0];
}

export function firstImage(img) {
  if (!img) return null;
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return firstImage(img[0]);
  return img.url || img.contentUrl || null;
}
