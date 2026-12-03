// Runs INSIDE a product page in the browser (paste or inject it), for the weekly check.
// Reads the price and stock of the exact variant on the page and returns a small object:
//   { ok: true, price: 29.99, availability: 'in_stock' | 'out_of_stock', how: 'shopify' | 'json-ld' }
//   { ok: false, reason: '...' }   when the page gives nothing reliable (then the old check is kept and reported)
// It never changes the page. Usage in the browser console: await (PAGE_CHECK)(variantFromList)
(async function pageCheck(wantedVariant) {
  const num = (v) => (v == null || v === '' ? NaN : Number(String(v).replace(/[^\d.,]/g, '').replace(',', '.')));
  const variantId = String(wantedVariant || new URL(location.href).searchParams.get('variant') || '');

  // 1. Shopify shops: the product's own JSON lists every variant with its price and stock.
  try {
    const base = location.pathname.replace(/\/$/, '');
    if (/\/products\//.test(base)) {
      const r = await fetch(base + '.js', { credentials: 'same-origin' });
      if (r.ok) {
        const p = await r.json();
        const v = (variantId && p.variants.find((x) => String(x.id) === variantId)) || (p.variants.length === 1 ? p.variants[0] : null);
        if (v) return { ok: true, price: v.price / 100, availability: v.available ? 'in_stock' : 'out_of_stock', how: 'shopify' };
        return { ok: false, reason: 'variant not found among ' + p.variants.length + ' variants' };
      }
    }
  } catch (e) { /* not Shopify */ }

  // 2. Everyone else: the Product data the shop publishes for search engines (JSON-LD).
  const nodes = [];
  const walk = (j) => {
    if (!j || typeof j !== 'object') return;
    if (Array.isArray(j)) return j.forEach(walk);
    const t = [].concat(j['@type'] || []);
    if (t.includes('Product') || t.includes('ProductGroup')) nodes.push(j);
    if (j['@graph']) walk(j['@graph']);
    if (j.hasVariant) walk(j.hasVariant);
  };
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { walk(JSON.parse(s.textContent)); } catch (e) { /* skip broken blocks */ }
  }
  const offersOf = (n) => [].concat(n.offers || []).flatMap((o) => (o['@type'] === 'AggregateOffer' ? [].concat(o.offers || o) : [o]));
  let offers = nodes.flatMap((n) => offersOf(n).map((o) => ({ o, n })));
  if (variantId) {
    const match = offers.filter(({ o, n }) => [o.sku, o.url, n.sku, n.productID, n['@id'], n.url].some((x) => x && String(x).includes(variantId)));
    if (match.length) offers = match;
  }
  const good = offers.filter(({ o }) => Number.isFinite(num(o.price ?? o.lowPrice)));
  if (good.length) {
    const { o } = good[0];
    const av = String(o.availability || '');
    const availability = /InStock|LimitedAvailability|OnlineOnly/i.test(av) ? 'in_stock' : /OutOfStock|SoldOut|Discontinued/i.test(av) ? 'out_of_stock' : 'unknown';
    if (availability === 'unknown') return { ok: false, reason: 'stock not stated (' + (av || 'empty') + ')' };
    return { ok: true, price: num(o.price ?? o.lowPrice), availability, how: 'json-ld' };
  }
  return { ok: false, reason: 'no product data on the page' };
});
