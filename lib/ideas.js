// Step 1: turn gift moods into concrete search ideas (Dutch + English).
// We search for specific "wow" ideas, not categories: "mug" or "socks" bring back exactly the
// ordinary gifts we don't want. Deterministic on purpose: the one model call is spent on
// ranking, and a fixed table is easy to read, tune and explain.

const IDEAS = {
  // makes them laugh, or turns an ordinary routine into something fun
  funny: [
    { en: 'disco light', nl: 'discolamp' },
    { en: 'olive dish', nl: 'olijvenschaal' },
    { en: 'shower', nl: 'douche' },
    { en: 'novelty lamp', nl: 'grappige lamp' },
    { en: 'duck', nl: 'eend' },
    { en: 'bubble machine', nl: 'bellenblaasmachine' },
  ],
  // unexpected shapes, deep or harmonious colours, craft (wavy frames, pleated lamps, painted mills)
  aesthetic: [
    { en: 'wavy frame', nl: 'golvende fotolijst' },
    { en: 'candle holder', nl: 'kandelaar' },
    { en: 'pleated lamp', nl: 'plissé lamp' },
    { en: 'mushroom lamp', nl: 'paddenstoellamp' },
    { en: 'sculptural vase', nl: 'vaas' },
    { en: 'pepper mill', nl: 'pepermolen' },
    { en: 'butter knife', nl: 'botermes' },
    { en: 'velvet jewellery box', nl: 'sieradendoos' },
    { en: 'ceramic plate', nl: 'keramisch bord' },
  ],
  // little luxuries and comfort, in beautiful colours
  cosy: [
    { en: 'throw blanket', nl: 'plaid' },
    { en: 'bath bomb', nl: 'bruisbal' },
    { en: 'hot chocolate', nl: 'warme chocolademelk' },
    { en: 'sleep mask', nl: 'slaapmasker' },
    { en: 'diffuser', nl: 'geurdiffuser' },
    { en: 'face mask', nl: 'gezichtsmasker' },
    { en: 'mulled wine set', nl: 'glühwein' },
  ],
  // games, art cards and clever gadgets
  play: [
    { en: 'playing cards', nl: 'speelkaarten' },
    { en: 'party game', nl: 'partyspel' },
    { en: 'puzzle', nl: 'puzzel' },
    { en: 'tear-off calendar', nl: 'scheurkalender' },
    { en: 'star projector', nl: 'sterrenprojector' },
    { en: 'ikebana', nl: 'ikebana' },
  ],
  // making things: kits to paint, sculpt and stitch (workshop vouchers when a shop sells them)
  creative: [
    { en: 'pottery kit', nl: 'boetseerset' },
    { en: 'painting set', nl: 'schilderset' },
    { en: 'embroidery kit', nl: 'borduurpakket' },
    { en: 'watercolour set', nl: 'aquarelset' },
    { en: 'workshop', nl: 'workshop' },
    { en: 'candle making kit', nl: 'kaarsen maken' },
  ],
  // Christmas with a twist
  christmas: [
    { en: 'snow globe', nl: 'sneeuwbol' },
    { en: 'advent calendar', nl: 'adventskalender' },
    { en: 'christmas candle', nl: 'kerstkaars' },
    { en: 'gingerbread house', nl: 'peperkoekhuisje' },
    { en: 'christmas game', nl: 'kerstspel' },
  ],
};

export const MOODS = Object.keys(IDEAS);

/** Returns an ordered list of ideas; moods are interleaved so each chosen mood is searched early. */
export function buildIdeas({ moods, recipient }) {
  // Round 1: the best idea of every chosen category, so each one is searched even with 5 queries.
  // Then the remaining ideas, interleaved.
  const ideas = moods.map((m) => ({ ...IDEAS[m][0], mood: m }));
  const max = Math.max(...moods.map((m) => IDEAS[m].length));
  for (let k = 1; k < max; k++) for (const m of moods) if (IDEAS[m][k]) ideas.push({ ...IDEAS[m][k], mood: m });
  const seen = new Set();
  return ideas.filter((i) => (seen.has(i.en) ? false : seen.add(i.en)));
}

/** Turn ideas into the concrete query strings for one shop, in the languages it indexes. */
export function queriesFor(retailer, ideas, max = 6) {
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
