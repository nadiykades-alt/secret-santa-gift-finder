// Shops without a public JSON search: we read their own search results page to discover
// product URLs, then verify each offer on the product page's schema.org Product data
// (the same structured data shops publish for Google Shopping).
//   HEMA               hema.nl/search?q=          -> product page JSON-LD
//   By Popular Demand  bpd.nu/nl/zoeken?s=        -> product page JSON-LD (PrestaShop)

import { getText, decodeEntities, stripTags, clip, parseEuro, jsonLdProducts, pickJsonLdOffer, firstImage } from '../http.js';

export async function verifyJsonLd(retailer, item) {
  const r = await getText(item.url, { timeoutMs: 10000 });
  if (!r.ok) return { ok: false, reason: `product page HTTP ${r.status}`, evidenceUrl: item.url };
  const products = jsonLdProducts(r.text);
  if (!products.length) return { ok: false, reason: 'no product data on page', evidenceUrl: item.url };
  const p = products[0];
  const offer = pickJsonLdOffer(p);
  if (!offer) return { ok: false, reason: 'no EUR offer in product data', evidenceUrl: item.url };
  if (offer.availability === 'out_of_stock') return { ok: false, reason: 'sold out (product page)', evidenceUrl: item.url };
  return {
    ok: true,
    record: {
      name: decodeEntities(p.name || item.name),
      price: offer.price,
      availability: offer.availability,
      availabilityEvidence: `Product page data: ${String(offer.rawAvailability || 'no availability').split('/').pop()}`,
      image: firstImage(p.image) || item.image,
      description: clip(stripTags(p.description || ''), 300) || item.description,
      checkedAt: r.fetchedAt,
      source: 'product-page-jsonld',
    },
  };
}

// ---------------- HEMA ----------------
export const hema = {
  async discover(retailer, query) {
    const url = `${retailer.base}/search?q=${encodeURIComponent(query)}`;
    const r = await getText(url);
    if (!r.ok) return { request: { url, status: r.status, ms: r.ms }, items: [], blocked: r.status === 403 };
    const seen = new Set();
    const items = [];
    // Product links look like /<category path>/<slug>-<8 digit id>.html
    const re = /href="(\/[a-z0-9\-/]+?\/([a-z0-9-]+)-(\d{7,9})\.html)"/g;
    let m;
    while ((m = re.exec(r.text)) && items.length < 12) {
      const [, path, slug, id] = m;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        key: `hema:${id}`,
        url: retailer.base + path,
        name: slug.replace(/-/g, ' '), // replaced by the real name during verification
        price: null, // HEMA renders tile prices client-side, so price comes from the product page
        image: null,
        description: '',
        extra: { id },
      });
    }
    return { request: { url, status: r.status, ms: r.ms, fromCache: r.fromCache }, items };
  },
  verify: verifyJsonLd,
};

// ---------------- By Popular Demand (PrestaShop) ----------------
export const prestashop = {
  async discover(retailer, query) {
    const url = `${retailer.base}/nl/zoeken?controller=search&s=${encodeURIComponent(query)}`;
    const r = await getText(url);
    if (!r.ok) return { request: { url, status: r.status, ms: r.ms }, items: [], blocked: r.status === 403 };
    const blocks = r.text.split(/<article[^>]*class="product-miniature /).slice(1);
    const items = [];
    for (const b of blocks.slice(0, 12)) {
      const href = b.match(/<a href="(https:\/\/www\.bpd\.nu\/nl\/[^"]+\/(\d+)-[^"]+)"/);
      if (!href) continue;
      const name = b.match(/alt="([^"]+)"/)?.[1];
      items.push({
        key: `bpd:${href[2]}`,
        url: href[1],
        name: decodeEntities(name || ''),
        price: parseEuro(b.match(/class="product-price"[^>]*content="([\d.]+)"/)?.[1]),
        image: b.match(/data-full-size-image-url="([^"]+)"/)?.[1] || null,
        description: '',
        extra: { id: href[2] },
      });
    }
    return { request: { url, status: r.status, ms: r.ms, fromCache: r.fromCache }, items };
  },
  verify: verifyJsonLd,
};
