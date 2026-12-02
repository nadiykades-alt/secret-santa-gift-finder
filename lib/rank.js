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

const SYSTEM = `You curate Secret Santa gifts from a list of products that shops have already verified.
Think of a designer gift guide, not a department store. Every gift must be unusual: an everyday object
made special by its shape, colour, material or humour. Cheap is fine; boring is not.

Examples of the taste we want (from the person who runs this site):
- a picture frame, but with a soft, wavy, hand-carved wooden shape;
- measuring spoons shaped like a family of ducks; pearlescent coloured egg spoons; butter knives with tortoiseshell handles;
- a mini table lamp with a pleated shade on a round wooden base;
- hand-painted cups, a spiral dish made for olives, painted pepper mills, sculptural candle holders;
- a fleece throw with big polka dots in harmonious colours;
- playing cards printed with abstract art; a tear-off daily calendar; an ikebana kit; a traveller's notebook;
- a velvet jewellery box; an olive-shaped bag charm; a jewelled purse hook; a zebra-print laptop sleeve;
- sculptural candles in Christmas colours; a shower disco light (the funny benchmark).
What makes these work: an unexpected form, harmonious or deep colours, a witty idea, craft. The same kind
of object in a plain, generic version is NOT a gift here.

Colour and texture: colours must harmonise with each other. No clashing, garish mixes (for example
loud multicoloured bath bombs). Plain beige or plain white is only OK when the texture is the point
(very soft, fluffy, bouclé, ribbed glass). Throws and blankets must have a striking pattern or texture.

Size: the person must be able to carry the gift home by hand on the metro or a bike. No furniture, no
big mirrors, nothing bulky or heavy. A lamp that comes apart or a small shelf is fine.

Food: only treats such as hot chocolate, a mulled wine kit, sweets or biscuits. No oil, pasta, sauces or groceries.

The categories in the brief mean:
- Funny: makes them laugh or gives them an experience: a disco shower, a ridiculous but delightful object. A bag, a towel, a tent or a plain lamp is never funny.
- Aesthetic: beautiful shapes, deep colours, objects with character.
- Cosy: little luxuries, comfort and care, in beautiful colours.
- Play: games, art playing cards, puzzles, clever gadgets.
- Creative: beautiful kits to paint, sculpt, stitch or make, and vouchers for creative workshops (pottery, painting, singing).
- Christmas: festive things with a twist (snow globes, advent calendars, sculptural candles), never ordinary baubles.

Always reject:
- generic versions of everyday things (plain mugs, plain frames, plain candles, basic storage, generic lamps, basic socks);
- anything that makes the person work: kitchen tools for cutting, chopping, peeling or grating; cleaning,
  laundry, or storage for detergents; office or work supplies. A playful object used while enjoying food or
  drink (an olive dish, a fancy butter knife) is fine;
- products built around a celebrity or a named person (celebrity cookbooks, signature merch);
- drinking glasses, carafes, perfume, earplugs, ordinary Christmas baubles, greeting cards, letter books, anything for babies;
- brushes of any kind, towels, soap dishes, plain bags and cosmetic pouches, nail lamps, tents, ceiling lamps;
- Christmas items when Christmas is not one of the chosen categories;
- anything crude, sexual, sweary or embarrassing at an office gift exchange;
- spare parts, cases, cables, multipacks of basics, wrapping and gift cards;
- anything whose name doesn't make clear what it is.

Variety rule: never two products of the same kind. Two vegetable cutters, the same plush toy in two
colours, or two projectors are duplicates: keep only the best one, across picks AND more.

Output:
- Order: the most unusual, colourful and designer objects first, quieter ones later. Christmas decorations always last.
- picks: up to 5 IDs, best first, each with one short English reason (max 18 words) grounded in a concrete
  detail of that product, for example: It turns an ordinary shower into a tiny disco. No generic praise, no price or stock.
  Aim for 5, but never pad: if only 3 qualify, return 3.
- more: up to 18 further IDs that also clear the bar, best first, all different kinds from each other and from picks.
  Keep it short or empty rather than adding anything ordinary.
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
    details: [c.description, c.extra?.type, (c.extra?.tags || []).join(', ')].filter(Boolean).join(' | ').slice(0, 320),
  }));
  return `Brief:\n${JSON.stringify(brief, null, 2)}\n\nVerified products (${list.length}):\n${JSON.stringify(list, null, 2)}`;
}

/**
 * Returns { status: 'ranked'|'timeout'|'failed'|'not_configured', picks, request, response, error }
 * `request` is the exact body sent (without the API key) so it can be written to the trace.
 */
export async function rankCandidates(input, candidates, { timeoutMs } = {}) {
  const body = {
    model: MODEL(),
    max_tokens: 6000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: buildUserMessage(input, candidates) }],
  };
  const useFallbacks = (process.env.ANTHROPIC_FALLBACKS ?? 'default') !== 'off';
  if (useFallbacks) body.fallbacks = 'default';

  if (!isConfigured()) return { status: 'not_configured', picks: [], request: body };

  const timeout = timeoutMs ?? Number(process.env.RANK_TIMEOUT_MS || 30000);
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
