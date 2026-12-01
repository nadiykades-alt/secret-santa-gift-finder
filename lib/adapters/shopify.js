// Shopify storefronts (It's a Present, The Otherist, Flying Tiger Copenhagen NL).
// Discovery: the shop's own predictive-search endpoint  /search/suggest.json
// Verification: the shop's product endpoint  /products/<handle>.js  (variant-level price + available)
// If the product endpoint is rate-limited, we fall back to the search record ONLY when the
// product has a single price, so price and availability still describe the same offer.

import { getJson, stripTags, clip, parseEuro } from '../http.js';

function abs(base, src) {
  if (!src) return null;
  if (src.startsWith('//')) return 'https:' + src;
  if (src.startsWith('/')) return base + src;
  return src;
}

export async function discover(retailer, query) {
  const { base, prefix = '' } = retailer;
  const url =
    `${base}${prefix}/search/suggest.json?q=${encodeURIComponent(query)}` +
    `&resources%5Btype%5D=product&resources%5Blimit%5D=10`;
  const r = await getJson(url);
  if (!r.ok || !r.json) return { request: { url, status: r.status, ms: r.ms }, items: [], blocked: r.status === 403 || r.status === 429 };
  const products = r.json?.resources?.results?.products || [];
  const items = products.map((p) => ({
    key: `${retailer.id}:${p.handle}`,
    url: base + String(p.url || `${prefix}/products/${p.handle}`).split('?')[0],
    name: stripTags(p.title),
    price: parseEuro(p.price),
    image: abs(base, p.image || p.featured_image?.url),
    description: clip(stripTags(p.body), 300),
    extra: { handle: p.handle, vendor: p.vendor, type: p.type, tags: (p.tags || []).slice(0, 8) },
    searchRecord: {
      available: p.available,
      price: p.price,
      price_min: p.price_min,
      price_max: p.price_max,
      fetchedAt: r.fetchedAt,
    },
  }));
  return { request: { url, status: r.status, ms: r.ms, fromCache: r.fromCache }, items };
}

export async function verify(retailer, item) {
  const { base, prefix = '' } = retailer;
  const url = `${base}${prefix}/products/${item.extra.handle}.js`;
  let r;
  try {
    r = await getJson(url, { timeoutMs: 8000 });
  } catch (e) {
    r = { ok: false, status: 0, error: e.message };
  }

  if (r.ok && r.json?.variants) {
    const variants = r.json.variants.filter((v) => typeof v.price === 'number');
    const available = variants.filter((v) => v.available).sort((a, b) => a.price - b.price);
    if (!available.length) return { ok: false, reason: 'sold out (all variants unavailable)', evidenceUrl: url };
    const v = available[0];
    return {
      ok: true,
      record: {
        price: Math.round(v.price) / 100,
        availability: 'in_stock',
        availabilityEvidence: `Shop's product data: variant "${v.title}" available = true`,
        image: abs(base, r.json.featured_image) || item.image,
        name: stripTags(r.json.title) || item.name,
        description: clip(stripTags(r.json.description), 300) || item.description,
        checkedAt: r.fetchedAt,
        source: 'shopify-product-endpoint',
        variant: v.title === 'Default Title' ? null : v.title,
      },
    };
  }

  // Fallback: the predictive-search record, only if the product has exactly one price.
  const s = item.searchRecord;
  const single = s && s.price_min != null && s.price_min === s.price_max;
  if (!single) {
    return { ok: false, reason: `could not verify variant price (product endpoint HTTP ${r.status})`, evidenceUrl: url };
  }
  if (s.available === false) return { ok: false, reason: 'sold out (shop search data)', evidenceUrl: url };
  return {
    ok: true,
    record: {
      price: parseEuro(s.price),
      availability: s.available === true ? 'in_stock' : 'check',
      availabilityEvidence:
        s.available === true
          ? "Shop's search data: available = true (single-price product)"
          : 'Shop search data has no stock flag',
      checkedAt: s.fetchedAt,
      source: 'shopify-search-endpoint',
    },
  };
}
