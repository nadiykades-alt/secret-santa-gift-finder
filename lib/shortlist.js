// The curated shortlist: the first source of candidates on every search.
// Order is strict: tier 1 (Nadia's links), then tier 2 (research finds). General search fills the rest.
// No model is involved: every fact on a card comes from a check on the product page (lib/checks.js)
// or from a live stock check, and every card's sentence is written in lib/curated.js.

import { CURATED } from './curated.js';
import { CHECKS } from './checks.js';
import { deliveryFor } from './delivery.js';
import { tasteReject, hasDesignSignal } from './rules.js';
import { jysk } from './adapters/homestores.js';
import { WEEKLY } from './weekly.js';

// Checks do not expire: every Monday at 01:00 all links are checked again (see scripts/weekly-check.md).
// An item stays while its last check says it is in stock, and goes when a check finds it sold out.
export const UNDER_FLOOR = 10; // Nadia's own links under €10 are shown when the budget starts at €10
const CHECKS_BY_ID = new Map(CHECKS.map((c) => [c.id, c]));
const SHOW = new Set([undefined, 'ok', 'exception']);
// Shops whose stock the server can read live. A 'live_check' entry is only shown after this answers.
const LIVE = { jysk };
// Things for a desk from Nadia's own list, in her order. Shown when the gift is for a colleague.
// Only those that also fit the chosen category are used (no lamp under Fun, no calendar under Christmas).
export const OFFICE = ['c05', 'n25', 'n23', 'r04', 'n17', 'n72', 'c04', 'n29', 'n16'];
export const LIVE_SHOPS = Object.keys(LIVE);


/** One record per curated link that could be shown, or the reason it is not. */
export async function curatedCandidates(input, { now = Date.now(), live = true, trace } = {}) {
  const shown = [];
  const hidden = [];
  const skip = (c, reason) => hidden.push({ id: c.id, tier: c.tier, url: c.url, reason });

  const work = CURATED.map(async (c) => {
    if (!SHOW.has(c.status)) return skip(c, `status: ${c.status}`);
    const hits = c.tags.filter((t) => input.moods.includes(t));
    if (!hits.length) return skip(c, 'no chosen category');
    if (c.tags.includes('christmas') && !input.moods.includes('christmas')) return skip(c, 'Christmas item, Christmas not chosen');

    const manual = CHECKS_BY_ID.get(c.id);
    if (!manual) return skip(c, 'not checked yet');
    // The weekly check wins over the older manual one when it read the page.
    const w = WEEKLY.items[c.id];
    const check = w && WEEKLY.checkedAt && WEEKLY.checkedAt >= manual.checkedAt && manual.availability !== 'live_check'
      ? { ...manual, price: w.price ?? manual.price, availability: w.availability, checkedAt: WEEKLY.checkedAt }
      : manual;
    const mine = c.tier === 1; // Nadia's own links: every one is shown, whatever the general rules say
    let delivery = deliveryFor(c.shop);
    // Nadia asked to show a few slow items anyway, with the shop's own words on the card.
    if (c.deliveryNote) delivery = { ...delivery, ok: true, status: 'stated', text: c.deliveryNote.split('. ')[0] };
    // A confirmed delivery time over 7 days always hides it. A shop that does not state its time:
    // Nadia's own links are still shown, with what the shop does say.
    if (!delivery.ok && !(mine && delivery.status === 'unclear')) return skip(c, delivery.reason);
    if (!delivery.ok) delivery = { ...delivery, text: 'Delivery time not stated by the shop' + (/^not (stated|read)$/i.test(delivery.text) ? '' : ': ' + delivery.text.replace(/^./, (x) => x.toLowerCase())) };

    let price = check.price;
    let availability = check.availability;
    let checkedAt = check.checkedAt;
    let evidence = 'manual check on the product page';
    if (availability === 'live_check') {
      const adapter = live && LIVE[c.shop];
      // When the shop's stock service is down, the last weekly check of the page decides.
      const fallback = (why) => {
        if (!w || !WEEKLY.checkedAt) return skip(c, why);
        price = w.price ?? price;
        availability = w.availability;
        checkedAt = WEEKLY.checkedAt;
        evidence = 'weekly check on the product page';
        return null;
      };
      let v = null;
      if (adapter) {
        try {
          v = await adapter.verify({}, { url: c.url.split('?')[0] });
        } catch (e) {
          v = { ok: false, reason: `live stock check failed: ${e.message}` };
        }
      }
      if (!v || !v.ok) {
        if (fallback(v ? v.reason : 'stock needs a live check') !== null) return;
      } else {
        if (v.record.availability !== 'in_stock') return skip(c, v.record.availabilityEvidence || 'stock not confirmed');
        price = v.record.price;
        availability = 'in_stock';
        checkedAt = String(v.record.checkedAt || new Date(now).toISOString()).slice(0, 10);
        evidence = v.record.availabilityEvidence;
      }
    }
    // Nadia keeps a few favourites on even when sold out: the card then says "Check availability".
    if (availability === 'out_of_stock' && c.orderable) availability = 'orderable';
    else if (availability === 'out_of_stock' && c.keepWhenSoldOut) availability = 'check';
    else if (availability !== 'in_stock') return skip(c, `not in stock (${availability})`);
    if (!(price > 0)) return skip(c, 'no price');
    const underFloorOk = mine && price < UNDER_FLOOR && input.budgetMin <= UNDER_FLOOR;
    if ((price < input.budgetMin && !underFloorOk) || price > input.budgetMax) return skip(c, `outside budget (€${price})`);
    if (c.cap && price > c.cap) return skip(c, `over the €${c.cap} limit for this reference`);

    if (!mine) {
      const taste = tasteReject(check.title, c.url, input, check.desc, { curated: true, exception: c.status === 'exception' });
      if (taste) return skip(c, taste);
    }
    if (!c.reason) return skip(c, 'no checked sentence yet');

    shown.push({
      id: c.id,
      tier: c.tier,
      idea: c.idea || null,
      shop: c.shop,
      url: c.url,
      name: check.title,
      variant: check.variant && !/^\d+$/.test(check.variant) && !check.title.toLowerCase().includes(check.variant.toLowerCase()) ? check.variant : null,
      image: check.image || null,
      price,
      availability,
      checkedAt,
      evidence,
      reason: c.reason,
      tags: hits,
      relevance: hits.length,
      design: hasDesignSignal({ name: check.title + ' ' + c.reason, description: check.desc }) ? 1 : 0,
      order: CURATED.indexOf(c),
      delivery,
      christmas: c.tags.includes('christmas'),
      ornament: /kersthanger|ornament|boompiek|bedeltjes|hanger met/i.test(check.title),
    });
  });
  await Promise.all(work);
  shown.sort((a, b) => a.tier - b.tier || b.relevance - a.relevance || b.design - a.design || a.order - b.order);
  if (trace) trace.curated = { shown: shown.map((s) => s.id), hidden };
  return { shown, hidden };
}
