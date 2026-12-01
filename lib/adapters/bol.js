// bol — official Marketing Catalog API (bol blocks plain server requests to its pages with HTTP 403).
// Docs: https://api.bol.com/marketing/docs/catalog-api/authentication.html
//       https://api.bol.com/marketing/docs/api-reference/catalog-api-v1.html
// Token:  POST https://login.bol.com/token?grant_type=client_credentials  (Basic clientId:secret)
// Search: GET  https://api.bol.com/marketing/catalog/v1/products/search
//              ?search-term=..&country-code=NL&include-offer=true&include-image=true&page-size=10
// The offer summary in the search response is bol's own best offer: price + deliveryDescription
// (e.g. "Op voorraad. Voor 23:59 besteld, morgen in huis"), so price and availability come from one offer.

import { stripTags, clip } from '../http.js';

let token = null; // { value, expires }

export const isConfigured = () => Boolean(process.env.BOL_CLIENT_ID && process.env.BOL_CLIENT_SECRET);

async function getToken() {
  if (token && token.expires > Date.now() + 30_000) return token.value;
  const basic = Buffer.from(`${process.env.BOL_CLIENT_ID}:${process.env.BOL_CLIENT_SECRET}`).toString('base64');
  const res = await fetch('https://login.bol.com/token?grant_type=client_credentials', {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, Accept: 'application/json', 'Content-Length': '0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`bol token HTTP ${res.status}`);
  const j = await res.json();
  token = { value: j.access_token, expires: Date.now() + (j.expires_in || 299) * 1000 };
  return token.value;
}

export async function discover(retailer, query) {
  const url =
    `https://api.bol.com/marketing/catalog/v1/products/search?search-term=${encodeURIComponent(query)}` +
    `&country-code=NL&include-offer=true&include-image=true&page-size=10`;
  const started = Date.now();
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${await getToken()}`, Accept: 'application/json', 'Accept-Language': 'nl' },
    signal: AbortSignal.timeout(10000),
  });
  const fetchedAt = new Date().toISOString();
  const request = { url, status: res.status, ms: Date.now() - started };
  if (!res.ok) return { request, items: [], blocked: res.status === 401 || res.status === 403 };
  const j = await res.json();
  const items = (j.results || []).map((p) => ({
    key: `bol:${p.ean}`,
    url: p.url,
    name: stripTags(p.title || ''),
    price: p.offer?.price ?? null,
    image: p.image?.url || null,
    description: clip(stripTags(p.description || ''), 300),
    extra: { ean: p.ean, offer: p.offer || null, fetchedAt },
  }));
  return { request, items };
}

export async function verify(retailer, item) {
  const offer = item.extra.offer;
  if (!offer || typeof offer.price !== 'number') return { ok: false, reason: 'no current bol offer (not orderable)' };
  if (!item.url) return { ok: false, reason: 'no product URL in bol data' };
  const delivery = offer.deliveryDescription || '';
  return {
    ok: true,
    record: {
      price: offer.price,
      availability: /op voorraad/i.test(delivery) ? 'in_stock' : 'check',
      availabilityEvidence: delivery ? `bol Catalog API: "${delivery}"` : 'bol Catalog API: offer exists, no delivery text',
      checkedAt: item.extra.fetchedAt,
      source: 'bol-catalog-api',
    },
  };
}
