// Step 1: turn gift moods into concrete search ideas (Dutch + English).
// We search for specific "wow" ideas, not categories: "mug" or "socks" bring back exactly the
// ordinary gifts we don't want. Deterministic on purpose: the one model call is spent on
// ranking, and a fixed table is easy to read, tune and explain.

const IDEAS = {
  // makes them laugh, or turns an ordinary routine into something fun
  funny: [
    { en: 'disco light', nl: 'discolamp' },
    { en: 'shower', nl: 'douche' },
    { en: 'kitchen gadget', nl: 'keukengadget' },
    { en: 'novelty lamp', nl: 'grappige lamp' },
    { en: 'bubble machine', nl: 'bellenblaasmachine' },
    { en: 'karaoke', nl: 'karaoke' },
  ],
  // beautiful shapes, deep colours, designer-ish objects for the home
  aesthetic: [
    { en: 'coloured glass', nl: 'gekleurd glas' },
    { en: 'carafe', nl: 'karaf' },
    { en: 'ceramic plate', nl: 'keramisch bord' },
    { en: 'mushroom lamp', nl: 'paddenstoellamp' },
    { en: 'side table', nl: 'bijzettafel' },
    { en: 'sculptural vase', nl: 'vaas' },
  ],
  // little luxuries and care
  cosy: [
    { en: 'perfume', nl: 'parfum' },
    { en: 'earplugs', nl: 'oordopjes' },
    { en: 'diffuser', nl: 'geurdiffuser' },
    { en: 'sleep mask', nl: 'slaapmasker' },
    { en: 'hand warmer', nl: 'handwarmer' },
    { en: 'hot chocolate', nl: 'warme chocolademelk' },
  ],
  // games and clever gadgets
  play: [
    { en: 'party game', nl: 'partyspel' },
    { en: 'card game', nl: 'kaartspel' },
    { en: 'star projector', nl: 'sterrenprojector' },
    { en: 'puzzle', nl: 'puzzel' },
    { en: 'bluetooth speaker', nl: 'bluetooth speaker' },
    { en: 'arcade', nl: 'arcade' },
  ],
  // Christmas decorations with a twist
  christmas: [
    { en: 'christmas ornament', nl: 'kerstbal' },
    { en: 'christmas decoration', nl: 'kerstdecoratie' },
    { en: 'christmas lights', nl: 'kerstverlichting' },
    { en: 'tree topper', nl: 'piek' },
  ],
};

const KID = [
  { en: 'toy', nl: 'speelgoed', mood: 'kid' },
  { en: 'puzzle', nl: 'puzzel', mood: 'kid' },
];

export const MOODS = Object.keys(IDEAS);

/** Returns an ordered list of ideas; moods are interleaved so each chosen mood is searched early. */
export function buildIdeas({ moods, recipient }) {
  // Round 1: the best idea of every chosen category, so each one is searched even with 5 queries.
  // Then kid ideas (if shopping for a kid), then the remaining ideas, interleaved.
  const ideas = moods.map((m) => ({ ...IDEAS[m][0], mood: m }));
  if (recipient === 'kid') ideas.push(...KID);
  const max = Math.max(...moods.map((m) => IDEAS[m].length));
  for (let k = 1; k < max; k++) for (const m of moods) if (IDEAS[m][k]) ideas.push({ ...IDEAS[m][k], mood: m });
  const seen = new Set();
  return ideas.filter((i) => (seen.has(i.en) ? false : seen.add(i.en)));
}

/** Turn ideas into the concrete query strings for one shop, in the languages it indexes. */
export function queriesFor(retailer, ideas, max = 5) {
  if (retailer.fixedQueries) return retailer.fixedQueries.map((q) => ({ q, lang: 'en', mood: 'fixed' }));
  // One query per idea; bilingual shops alternate Dutch and English across ideas,
  // so more ideas get covered than if we searched every idea twice.
  const out = [];
  ideas.forEach((idea, k) => {
    const lang = retailer.langs[k % retailer.langs.length];
    const q = idea[lang] || idea.en;
    if (out.length < max && !out.some((o) => o.q === q)) out.push({ q, lang, mood: idea.mood });
  });
  return out;
}
