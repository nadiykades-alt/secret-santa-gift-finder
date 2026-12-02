// Step 4: ONE model call that ranks the verified candidates.
// The model only returns IDs + a short reason. Every product fact on a card comes from the
// verified record, never from the model.
//
// Raw HTTP to the Messages API (no npm dependency), per https://platform.claude.com docs:
// POST /v1/messages, headers x-api-key + anthropic-version, structured output via
// output_config.format (JSON schema), and the server-side refusal fallback on.

const API_URL = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '') + '/v1/messages';
export const MODEL = () => process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
export const isConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const SYSTEM = `You curate a short Secret Santa shortlist, the way a friend who knows the small design shops of
Amsterdam would: objects with character, findable even under €25.

ORDER OF CHECKS, for every product:
1. Is it right for this person? Never anything intimate or sexual, never a crude joke, nothing for pets,
   nothing for babies, nothing made for another holiday (Halloween ghosts and pumpkins, Easter,
   Valentine's, Sinterklaas, birthdays). This is a Christmas & New Year finder.
2. Does it belong to a chosen category?
   - Funny needs a visual joke anyone gets at a glance (a duck-shaped bicycle bell, a mouse holding a bulb).
   - Creative means the person makes something with their own hands (a kit, a set to paint, sculpt, stitch,
     arrange). A finished art object is Aesthetic, not Creative.
3. Does it have a concrete reason to be here (THE TEST below)?

THE TEST. Every product must have one concrete design detail you can see in its photo or confirm in the
seller's description: a silhouette, a material, a print, a light effect, an unexpected use, or a visual joke.
Before you include anything, ask: what exactly would make me stop at this one among other products of the
same type? If the honest answer is only "beautiful", "cute", "cosy" or "stylish", skip it.
When a photo is attached, use it. With text alone, accept a product only when the distinctive detail is
named concretely (e.g. "wavy", "pleated paper shade", "shaped like a mouse holding a bulb", "bold check print").

THE TASTE, as reference points: a wavy wooden frame; a frame made for a long photo-booth strip; a lamp with a
pleated paper shade on a wooden base; a mouse holding a light bulb; a velvet jewellery box in deep burgundy;
playing cards where colour is part of the design; a throw with a bold pattern; a mini ikebana set; shot glasses
arranged as a painter's palette. Look for the same level of find in every category.

HOW TO READ THESE REFERENCES. Transfer the idea, not the object. A striped towel is a reference for bold
graphics, a painted cup for a hand-drawn line, duck-shaped spoons for playing with form. They do not make
towels, cups or kitchen tools acceptable.

COLOUR, MATERIAL, HUMOUR. Navy, pine green, burgundy, red and saturated orange are useful anchors; other good
combinations are welcome, clashing ones are not. A strong form, texture or light can carry an object on its own.
For Funny, look for a visual joke the person gets the moment they open the box; it must still work for a colleague.

ALWAYS LEAVE OUT: mugs and cups; single candles (a sculptural candle holder, or an object where candle and holder
are designed as one, is fine); towels; tools for cooking or cleaning; anything crude, sexual or awkward at an office
gift exchange; perfume and earplugs; greeting cards; anything for babies; anything bulky that can't be carried home
on the metro or a bike; food other than treats (hot chocolate, mulled wine kit, sweets, biscuits); celebrity merch.
Serving pieces can pass when the design idea is obvious (an olive dish, palette shot glasses). A laptop sleeve, a
pouch or a set can pass on the same test. A famous brand name adds nothing by itself; judge its object on the same test.
Christmas decorations only when Christmas is a chosen category, and always last.

CHOOSING AND ORDERING. Weigh the recipient, the chosen categories and the budget. Apply the same test across the
whole budget range: a €12 find must clear the same bar as a €90 one. Put the strongest finds for this person
first. Two colours of the same product are one option. Never two products of the same kind. If only two
products clear the bar, return two. Never pad.

OUTPUT.
- picks: up to 5 strong gifts of different types, strongest first. For each, "reason" is one short English
  sentence (max 14 words) that someone could check against the photo or the product page, e.g.
  "The frame is made for a long photo-booth strip." or "Coloured shot glasses stand on a painter's-palette tray."
  If you cannot write such a sentence, leave the product out. Never generic praise, never price or stock.
- more: up to 18 further IDs that pass the same test, strongest first, all different kinds.
"Who should it suit" is a light preference; never choose by gender stereotypes. Only use IDs from the list.`;

const SCHEMA = {
  type: 'object',
  properties: {
    picks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, reason: { type: 'string' } },
        required: ['id', 'reason'],
        additionalProperties: false,
      },
    },
    more: { type: 'array', items: { type: 'string' } },
  },
  required: ['picks', 'more'],
  additionalProperties: false,
};

const MOOD_LABEL = { funny: 'Funny', aesthetic: 'Aesthetic', cosy: 'Cosy', play: 'Play', creative: 'Creative', christmas: 'Christmas' };
const RECIPIENT_LABEL = { woman: 'a woman', man: 'a man', anyone: 'anyone' };

export function buildUserMessage(input, candidates) {
  const brief = {
    shopping_for: input.relationship,
    gift_categories: input.moods.map((m) => MOOD_LABEL[m]),
    should_suit: RECIPIENT_LABEL[input.recipient],
    budget_eur: { from: input.budgetMin, to: input.budgetMax },
  };
  const list = candidates.map((c) => ({
    id: c.id,
    name: c.name,
    shop: c.retailerName,
    price_eur: c.price,
    details: [c.description, c.extra?.type, (c.extra?.tags || []).join(', ')].filter(Boolean).join(' | ').slice(0, 400),
    has_photo: /^https:\/\//.test(c.image || ''),
  }));
  return `Brief:\n${JSON.stringify(brief, null, 2)}\n\nVerified products (${list.length}):\n${JSON.stringify(list, null, 2)}`;
}

/** Text brief first, then the product photos, each labelled with its ID. */
export function buildUserContent(input, candidates, { images = true } = {}) {
  const content = [{ type: 'text', text: buildUserMessage(input, candidates) }];
  if (images) {
    for (const c of candidates) {
      if (!/^https:\/\//.test(c.image || '')) continue;
      content.push({ type: 'text', text: `Photo of ${c.id}:` });
      content.push({ type: 'image', source: { type: 'url', url: c.image } });
    }
    if (content.length > 1) content.push({ type: 'text', text: 'Use the photos to confirm the design detail. A product without a photo needs its detail named in the text.' });
  }
  return content;
}

/**
 * Returns { status: 'ranked'|'timeout'|'failed'|'not_configured', picks, request, response, error }
 * `request` is the exact body sent (without the API key) so it can be written to the trace.
 */
export async function rankCandidates(input, candidates, opts = {}) {
  const withImages = opts.images ?? process.env.RANK_IMAGES !== 'off';
  const result = await rankOnce(input, candidates, { ...opts, withImages });
  // A shop's image CDN can refuse the API's fetch; then the whole request fails. Try once more on text alone.
  if (withImages && result.status === 'failed' && /image|url|fetch|media/i.test(result.error || '') && (result.ms ?? 0) < 12000) {
    const retry = await rankOnce(input, candidates, { ...opts, withImages: false });
    retry.retriedWithoutImages = true;
    return retry;
  }
  return result;
}

async function rankOnce(input, candidates, { timeoutMs, withImages }) {
  const body = {
    model: MODEL(),
    max_tokens: 6000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: buildUserContent(input, candidates, { images: withImages }) }],
  };
  const useFallbacks = (process.env.ANTHROPIC_FALLBACKS ?? 'default') !== 'off';
  if (useFallbacks) body.fallbacks = 'default';

  if (!isConfigured()) return { status: 'not_configured', picks: [], request: body };

  const timeout = timeoutMs ?? Number(process.env.RANK_TIMEOUT_MS || 32000);
  const started = Date.now();
  let res, json;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2026-10-21',
        ...(useFallbacks ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    json = await res.json().catch(() => null);
  } catch (e) {
    const timedOut = e.name === 'TimeoutError' || e.name === 'AbortError';
    return { status: timedOut ? 'timeout' : 'failed', picks: [], request: body, error: timedOut ? `no answer within ${timeout} ms` : e.message, ms: Date.now() - started };
  }
  const ms = Date.now() - started;
  if (!res.ok) {
    return { status: 'failed', picks: [], request: body, response: json, error: `HTTP ${res.status}: ${json?.error?.message || 'error'}`, ms };
  }
  if (json.stop_reason === 'refusal') return { status: 'failed', picks: [], request: body, response: json, error: 'model declined', ms };

  const text = (json.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { status: 'failed', picks: [], request: body, response: json, error: 'response was not valid JSON', ms };
  }
  return { status: 'ranked', picks: Array.isArray(parsed.picks) ? parsed.picks : [], more: Array.isArray(parsed.more) ? parsed.more : [], request: body, response: json, ms };
}

/** Step 5: keep only known IDs, drop duplicates, cap at 5, require a usable reason. */
export function validatePicks(picks, candidatesById, max = 5) {
  const seen = new Set();
  const kept = [];
  const dropped = [];
  for (const p of picks) {
    const id = String(p?.id || '');
    const reason = String(p?.reason || '').replace(/\s+/g, ' ').trim();
    if (!candidatesById.has(id)) dropped.push({ id, why: 'unknown id' });
    else if (seen.has(id)) dropped.push({ id, why: 'duplicate' });
    else if (!reason) dropped.push({ id, why: 'no reason' });
    else if (kept.length >= max) dropped.push({ id, why: 'over 5' });
    else {
      seen.add(id);
      kept.push({ id, reason: reason.length > 160 ? reason.slice(0, 157) + '…' : reason });
    }
  }
  return { kept, dropped };
}

/** The model's "more" list: known IDs only, no repeats, nothing already picked, capped. */
export function validateMore(more, candidatesById, pickedIds, max = 18) {
  const out = [];
  const seen = new Set(pickedIds);
  for (const raw of more || []) {
    const id = String(raw || '');
    if (candidatesById.has(id) && !seen.has(id) && out.length < max) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}
