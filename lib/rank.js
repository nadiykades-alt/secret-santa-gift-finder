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

const SYSTEM = `You pick Secret Santa gifts from a list of products that shops have already verified.
A great pick gives the person who opens it a small moment of delight: it makes them laugh, surprises them, looks beautiful, smells lovely, or turns an ordinary routine into something fun. Benchmark for taste: a shower disco light, which turns an ordinary shower into a tiny disco.

How to choose:
- Score each product against the selected gift moods, the relationship, and the specific detail that creates the delight.
- For a colleague, keep humour suitable for an office gift exchange: nothing crude, sexual, sweary or about bodies.
- "Who should it suit" is a light preference. Do not choose by gender stereotypes.
- When quality is similar, prefer variety across product categories and shops.
- Skip products that look like spare parts, bulk packs, or things you'd only buy for yourself.
- Only use IDs from the list. Pick up to 5, best first. Fewer is fine if fewer are good.

For each pick, write one short English reason (max 18 words) grounded in a concrete detail of that product, e.g. "It turns an ordinary shower into a tiny disco." Never write generic praise like "A perfect gift for anyone." Do not mention price or stock.`;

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
  },
  required: ['picks'],
  additionalProperties: false,
};

const MOOD_LABEL = { funny: 'Funny', beautiful: 'Beautiful', unexpected: 'Unexpected', cosy: 'Cosy & sensory' };
const RECIPIENT_LABEL = { woman: 'a woman', man: 'a man', kid: 'a kid', anyone: 'anyone' };

export function buildUserMessage(input, candidates) {
  const brief = {
    shopping_for: input.relationship,
    gift_moods: input.moods.map((m) => MOOD_LABEL[m]),
    should_suit: RECIPIENT_LABEL[input.recipient],
    max_budget_eur: input.budget,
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

  const timeout = timeoutMs ?? Number(process.env.RANK_TIMEOUT_MS || 25000);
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
  return { status: 'ranked', picks: Array.isArray(parsed.picks) ? parsed.picks : [], request: body, response: json, ms };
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
