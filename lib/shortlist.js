// The curated shortlist: the first source of candidates on every search.
// Order is strict: tier 1 (Nadia's links), then tier 2 (research finds). General search fills the rest.
// No model is involved: every fact on a card comes from a check on the product page (lib/checks.js)
// or from a live stock check, and every card's sentence is written in lib/curated.js.

import { CURATED } from './curated.js';
import { CHECKS } from './checks.js';
import { deliveryFor } from './delivery.js';
import { tasteReject, hasDesignSignal } from './rules.js';
import { jysk } from './adapters/homestores.js';

export const CHECK_VALID_DAYS = 3; // a manual check older than this is hidden until re-checked
const CHECKS_BY_ID = new Map(CHECKS.map((c) => [c.id, c]));
const SHOW = new Set([undefined, 'ok', 'exception']);
// Shops whose stock the server can read live. A 'live_check' entry is only shown after this answers.
const LIVE = { jysk };

const DAY = 86400000;
const ageDays = (date, now) => Math.floor((now - Date.parse(date + 'T00:00:00Z')) / DAY);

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

    const check = CHECKS_BY_ID.get(c.id);
    if (!check) return skip(c, 'not checked yet');
    const age = ageDays(check.checkedAt, now);
    if (age > CHECK_VALID_DAYS) return skip(c, `check from ${check.checkedAt} is older than ${CHECK_VALID_DAYS} days`);

    const delivery = deliveryFor(c.shop);
    if (!delivery.ok) return skip(c, delivery.reason);

    let price = check.price;
    let availability = check.availability;
    let checkedAt = check.checkedAt;
    let evidence = 'manual check on the product page';
    if (availability === 'live_check') {
      const adapter = live && LIVE[c.shop];
      if (!adapter) return skip(c, 'stock needs a live check');
      try {
        const v = await adapter.verify({}, { url: c.url.split('?')[0] });
        if (!v.ok) return skip(c, v.reason);
        if (v.record.availability !== 'in_stock') return skip(c, v.record.availabilityEvidence || 'stock not confirmed');
        price = v.record.price;
        availability = 'in_stock';
        checkedAt = String(v.record.checkedAt || new Date(now).toISOString()).slice(0, 10);
        evidence = v.record.availabilityEvidence;
      } catch (e) {
        return skip(c, `live stock check failed: ${e.message}`);
      }
    }
    if (availability !== 'in_stock') return skip(c, `not in stock (${availability})`);
    if (!(price > 0)) return skip(c, 'no price');
    if (price < input.budgetMin || price > input.budgetMax) return skip(c, `outside budget (€${price})`);
    if (c.cap && price > c.cap) return skip(c, `over the €${c.cap} limit for this reference`);

    const taste = tasteReject(check.title, c.url, input, check.desc, { curated: true, exception: c.status === 'exception' });
    if (taste) return skip(c, taste);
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
    });
  });
  await Promise.all(work);
  shown.sort((a, b) => a.tier - b.tier || b.relevance - a.relevance || b.design - a.design || a.order - b.order);
  if (trace) trace.curated = { shown: shown.map((s) => s.id), hidden };
  return { shown, hidden };
}
