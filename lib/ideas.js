// Step 1: turn gift moods into concrete search ideas (Dutch + English).
// We search for specific "wow" ideas, not categories: "mug" or "socks" bring back exactly the
// ordinary gifts we don't want. Deterministic on purpose: a fixed table is easy to read, tune and explain.

const IDEAS = {
  // a visual joke you get the moment you open the box
  funny: [
    { en: 'disco light', nl: 'discolamp' },
    { en: 'mouse lamp', nl: 'muis lamp' },
    { en: 'olive bag charm', nl: 'olijf tashanger' },
    { en: 'duck', nl: 'eend' },
    { en: 'novelty lamp', nl: 'grappige lamp' },
    { en: 'palette shot glasses', nl: 'palet shotglazen' },
  ],
  // a silhouette, a material or light that stops you
  aesthetic: [
    { en: 'wavy wooden frame', nl: 'golvende houten fotolijst' },
    { en: 'pleated paper lamp', nl: 'plissé lamp' },
    { en: 'photo booth strip frame', nl: 'fotostrip lijst' },
    { en: 'mushroom lamp', nl: 'paddenstoellamp' },
    { en: 'sculptural candle holder', nl: 'kandelaar' },
    { en: 'velvet jewellery box', nl: 'fluwelen sieradendoos' },
    { en: 'sculptural vase', nl: 'vaas' },
    { en: 'olive dish', nl: 'olijvenschaal' },
  ],
  // little luxuries with a strong print or texture
  cosy: [
    { en: 'bold pattern throw', nl: 'plaid' },
    { en: 'boucle', nl: 'bouclé' },
    { en: 'hot chocolate', nl: 'warme chocolademelk' },
    { en: 'face mask', nl: 'gezichtsmasker' },
    { en: 'mulled wine set', nl: 'glühwein' },
    { en: 'sleep mask', nl: 'slaapmasker' },
  ],
  // distinctive lighting, decor and tableware
  interior: [
    { en: 'sculptural vase', nl: 'design vaas' },
    { en: 'pleated paper lamp', nl: 'plissé lamp' },
    { en: 'olive dish', nl: 'olijvenschaal' },
    { en: 'table clock', nl: 'tafelklok' },
    { en: 'mushroom lamp', nl: 'paddenstoellamp' },
    { en: 'sculptural candle holder', nl: 'design kandelaar' },
  ],
  // games, creative kits and playful gadgets
  fun: [
    { en: 'art playing cards', nl: 'speelkaarten' },
    { en: 'party game', nl: 'partyspel' },
    { en: 'mini ikebana set', nl: 'ikebana' },
    { en: 'reloadable film camera', nl: 'analoge camera' },
    { en: 'pottery kit', nl: 'boetseerset' },
    { en: 'puzzle', nl: 'puzzel' },
    { en: 'embroidery kit', nl: 'borduurpakket' },
  ],
  // Christmas with a twist
  christmas: [
    { en: 'snow globe', nl: 'sneeuwbol' },
    { en: 'advent calendar', nl: 'adventskalender' },
    { en: 'christmas candle holder', nl: 'kerst kandelaar' },
    { en: 'gingerbread house', nl: 'peperkoekhuisje' },
    { en: 'christmas game', nl: 'kerstspel' },
  ],
};

export const MOODS = Object.keys(IDEAS);
// Older links and saved answers used Play and Creative; both are now Fun.
export const LEGACY_MOODS = { play: 'fun', creative: 'fun', cozy: 'cosy' };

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
