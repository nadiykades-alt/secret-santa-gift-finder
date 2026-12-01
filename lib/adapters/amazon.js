// Amazon.nl — discovery from the public search page, verification on the product page (/dp/ASIN).
// Price and availability are both read from the product page's buy box for that exact ASIN,
// so they describe the same offer. Amazon has no keyless product API; for production the
// official route is the Amazon Associates product API. Amazon may serve a robot check at any
// time; that is reported as "blocked", never guessed around.

import { getText, decodeEntities, stripTags, parseEuro } from '../http.js';

const isRobotCheck = (html) => /validateCaptcha|api-services-support@amazon\.com|Robot Check/i.test(html);

export async function discover(retailer, query) {
  const url = `${retailer.base}/s?k=${encodeURIComponent(query)}&language=nl_NL`;
  const r = await getText(url, { timeoutMs: 12000 });
  if (!r.ok || isRobotCheck(r.text)) {
    return { request: { url, status: r.status, ms: r.ms }, items: [], blocked: true };
  }
  const cards = r.text.split(/(?=<div role="listitem" data-asin=")|(?=<div data-asin="[A-Z0-9]{10}" data-index)/);
  const items = [];
  const seen = new Set();
  for (const c of cards) {
    const asin = c.match(/data-asin="([A-Z0-9]{10})"/)?.[1];
    if (!asin || seen.has(asin)) continue;
    if (/AdHolder|Gesponsord|puis-sponsored/i.test(c)) continue; // skip ads
    const title = c.match(/<h2[^>]*aria-label="([^"]+)"/)?.[1] || c.match(/<h2[^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/)?.[1];
    if (!title) continue;
    seen.add(asin);
    items.push({
      key: `amazon:${asin}`,
      url: `${retailer.base}/dp/${asin}`,
      name: decodeEntities(title).trim(),
      price: parseEuro(c.match(/class="a-offscreen">([^<]+)/)?.[1]),
      image: c.match(/<img[^>]*class="s-image"[^>]*src="([^"]+)"/)?.[1] || c.match(/class="s-image"[^>]*src="([^"]+)"/)?.[1] || null,
      description: '',
      extra: { asin },
    });
    if (items.length >= 10) break;
  }
  return { request: { url, status: r.status, ms: r.ms, fromCache: r.fromCache }, items };
}

function section(html, id, len = 8000) {
  // require whitespace before id= so we don't match data-csa-c-content-id="..."
  const m = new RegExp(`\\sid="${id}"`).exec(html);
  return m ? html.slice(m.index, m.index + len) : '';
}

export async function verify(retailer, item) {
  const r = await getText(item.url, { timeoutMs: 12000 });
  if (!r.ok) return { ok: false, reason: `product page HTTP ${r.status}`, evidenceUrl: item.url };
  if (isRobotCheck(r.text)) return { ok: false, reason: 'Amazon robot check', evidenceUrl: item.url, blocked: true };

  // The buy-box "price to pay" for this ASIN. Amazon renders it as whole + fraction digits;
  // the first readable a-offscreen in the block can be the per-unit price ("€1,55 / stuk"),
  // so we read the priceToPay element first and only fall back to the legacy widget.
  let price = null;
  const ptp = r.text.match(/class="a-price[^"]*(?:priceToPay|apexPriceToPay)[^"]*"[\s\S]{0,900}?class="a-price-whole">([\d.]+)[\s\S]{0,200}?class="a-price-fraction">(\d+)/);
  if (ptp) price = parseEuro(`${ptp[1].replace(/\./g, '')},${ptp[2]}`);
  if (price == null) {
    const m = section(r.text, 'corePrice_feature_div', 3000).match(/class="a-offscreen">\s*([^<]*\d[^<]*)</);
    if (m && !/\/\s*(stuk|st\.|kg|l|100)/i.test(m[1])) price = parseEuro(m[1]);
  }
  if (price == null) return { ok: false, reason: 'no buy-box price on product page', evidenceUrl: item.url };

  const availBlock = section(r.text, 'availability', 1500);
  const availText = stripTags(availBlock.slice(availBlock.indexOf('>') + 1).replace(/<style[\s\S]*?<\/style>/g, ''))
    .split('{')[0]
    .trim()
    .slice(0, 120);
  const hasCart = /id="add-to-cart-button"/.test(r.text);
  let availability = 'check';
  if (/niet op voorraad|momenteel niet verkrijgbaar|niet beschikbaar|currently unavailable/i.test(availText)) availability = 'out_of_stock';
  else if (hasCart && /op voorraad|nog slechts|in stock/i.test(availText)) availability = 'in_stock';
  if (availability === 'out_of_stock') return { ok: false, reason: 'sold out (product page)', evidenceUrl: item.url };

  const title = r.text.match(/id="productTitle"[^>]*>([^<]+)/)?.[1];
  const dyn = r.text.match(/id="landingImage"[^>]*data-a-dynamic-image="([^"]+)"/)?.[1];
  let image = item.image;
  if (dyn) {
    try {
      image = Object.keys(JSON.parse(decodeEntities(dyn)))[0] || image;
    } catch {}
  }
  return {
    ok: true,
    record: {
      name: title ? decodeEntities(title).trim() : item.name,
      price,
      availability,
      availabilityEvidence: `Product page buy box: "${availText || 'no availability text'}"${hasCart ? ', add-to-cart shown' : ''}`,
      image,
      checkedAt: r.fetchedAt,
      source: 'amazon-product-page',
    },
  };
}
