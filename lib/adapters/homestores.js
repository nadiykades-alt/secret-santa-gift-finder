// IKEA, JYSK and Apple (NL). Each uses the search the shop's own website uses,
// then verifies the offer on the product page or the shop's stock service.
//   IKEA   search: sik.search.blue.cdtapps.com (IKEA's site search)   verify: product page JSON-LD Offer
//   JYSK   search: POST jysk.nl/service/search/search                 verify: product page JSON-LD price
//                                                                            + JYSK online stock (api/atp)
//   Apple  search: apple.com/nl/search/<q>?tab=accessories            verify: product page JSON-LD Offer

import { getJson, getText, postJson, decodeEntities, stripTags, clip, parseEuro, jsonLdProducts, pickJsonLdOffer, firstImage } from '../http.js';
import { verifyJsonLd } from './pages.js';

// ---------------- IKEA ----------------
export const ikea = {
  async discover(retailer, query) {
    const url = `https://sik.search.blue.cdtapps.com/nl/nl/search-result-page?q=${encodeURIComponent(query)}&size=12&types=PRODUCT`;
    const r = await getJson(url);
    if (!r.ok || !r.json) return { request: { url, status: r.status, ms: r.ms }, items: [], blocked: r.status === 403 };
    const items = (r.json.searchResultPage?.products?.main?.items || [])
      .map((x) => x.product)
      .filter((p) => p && p.onlineSellable !== false && p.pipUrl)
      .map((p) => ({
        key: `ikea:${p.id}`,
        url: p.pipUrl,
        name: `${p.name} ${p.typeName || ''}`.trim(),
        price: p.salesPrice?.numeral ?? null,
        image: p.mainImageUrl || null,
        description: clip([p.typeName, p.itemMeasureReferenceText, p.validDesignText].filter(Boolean).join(' | '), 200),
        extra: { id: p.id },
      }));
    return { request: { url, status: r.status, ms: r.ms, fromCache: r.fromCache }, items };
  },
  verify: verifyJsonLd,
};

// ---------------- JYSK ----------------
export const jysk = {
  async discover(retailer, query) {
    const url = 'https://jysk.nl/service/search/search';
    const r = await postJson(url, { locale: 'nl-NL', type: 'products', q: query });
    const request = { url: `${url} q=${query}`, status: r.status, ms: r.ms, fromCache: r.fromCache };
    if (!r.ok || !r.json) return { request, items: [], blocked: r.status === 403 };
    const items = (r.json.products?.hits || [])
      .filter((h) => h.isOnlineSales)
      .slice(0, 12)
      .map((h) => ({
        key: `jysk:${h.id}`,
        url: `https://jysk.nl${h.url}`,
        name: h.title,
        price: h.price?.unformatted?.minSingle ?? null,
        image: h.media?.images?.[0]?.url || null,
        description: (h.categoryNames || []).join(' | '),
        extra: { id: h.id },
      }));
    return { request, items };
  },
  async verify(retailer, item) {
    // Price: the product page's schema.org offer. Availability: JYSK's own online stock service
    // for the same article number (the page's offer carries no availability).
    const page = await getText(item.url, { timeoutMs: 10000 });
    if (!page.ok) return { ok: false, reason: `product page HTTP ${page.status}` };
    const p = jsonLdProducts(page.text)[0];
    const offer = p && pickJsonLdOffer(p);
    if (!offer) return { ok: false, reason: 'no EUR offer in product data' };
    const articleId = item.extra?.id || String(p.sku || p.productID || '');
    // JYSK moved its stock service in December 2026 (the old websapapi address answers 404).
    const atpUrl = `https://jysk.nl/api/atp?productIds=${articleId}`;
    let availability = 'check';
    let evidence = 'JYSK stock service did not answer';
    try {
      const atp = await getJson(atpUrl, { timeoutMs: 8000, useCache: false });
      const a = (atp.json?.data || atp.json)?.[articleId]?.onlineAtp;
      const qty = a?.dcAtp?.quantity;
      const next = a?.nextAtp?.[0]?.availabilityDate;
      if (typeof qty === 'number' && qty > 0) {
        availability = 'in_stock';
        evidence = `JYSK online stock: ${qty} available`;
      } else if (next) {
        evidence = `JYSK online stock: 0 now, expected ${next}`;
      } else if (typeof qty === 'number') {
        return { ok: false, reason: 'sold out online (JYSK stock service)' };
      }
    } catch {}
    return {
      ok: true,
      record: {
        name: decodeEntities(p.name || item.name),
        price: offer.price,
        availability,
        availabilityEvidence: evidence,
        image: firstImage(p.image) || item.image,
        description: clip(stripTags(p.description || ''), 300) || item.description,
        checkedAt: page.fetchedAt,
        source: 'product-page-jsonld + jysk-stock',
      },
    };
  },
};

// ---------------- Apple ----------------
export const apple = {
  async discover(retailer, query) {
    const url = `https://www.apple.com/nl/search/${encodeURIComponent(query)}?src=globalnav&tab=accessories`;
    const r = await getText(url);
    if (!r.ok) return { request: { url, status: r.status, ms: r.ms }, items: [], blocked: r.status === 403 };
    const seen = new Set();
    const items = [];
    const re = /href="(\/nl\/shop\/product\/([a-z0-9]+)\/a\/([a-z0-9-]+))(?:\?[^"]*)?"/gi;
    let m;
    while ((m = re.exec(r.text)) && items.length < 10) {
      const [, path, part] = m;
      if (seen.has(part)) continue;
      seen.add(part);
      items.push({
        key: `apple:${part}`,
        url: `https://www.apple.com${path}`,
        name: m[3].replace(/-/g, ' '), // real name comes from the product page
        price: null,
        image: null,
        description: '',
        extra: { part },
      });
    }
    return { request: { url, status: r.status, ms: r.ms, fromCache: r.fromCache }, items };
  },
  verify: verifyJsonLd,
};
