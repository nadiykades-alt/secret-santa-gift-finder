// Step 1: turn gift moods into concrete search ideas (Dutch + English).
// Deterministic on purpose: the single model call is spent on ranking, not on query writing,
// and a fixed table is easy to read, tune and explain.

const IDEAS = {
  funny: [
    { en: 'funny gift', nl: 'grappig cadeau', why: 'made to get a laugh' },
    { en: 'funny socks', nl: 'grappige sokken', why: 'small, wearable joke' },
    { en: 'mug', nl: 'mok', why: 'a desk object with a punchline' },
    { en: 'game', nl: 'spel', why: 'something to play together' },
  ],
  beautiful: [
    { en: 'vase', nl: 'vaas', why: 'pretty object for a shelf' },
    { en: 'candle holder', nl: 'kandelaar', why: 'beautiful light' },
    { en: 'ornament', nl: 'kerstbal', why: 'a lovely thing to hang' },
    { en: 'notebook', nl: 'notitieboek', why: 'beautiful everyday paper' },
  ],
  unexpected: [
    { en: 'disco', nl: 'disco', why: 'party where you least expect it' },
    { en: 'shower', nl: 'douche', why: 'an everyday routine with a twist' },
    { en: 'gadget', nl: 'gadget', why: 'a clever little object' },
    { en: 'night light', nl: 'nachtlampje', why: 'surprising light' },
  ],
  cosy: [
    { en: 'scented candle', nl: 'geurkaars', why: 'smells lovely' },
    { en: 'slippers', nl: 'sloffen', why: 'warm and soft' },
    { en: 'bath', nl: 'bad', why: 'a slow, sensory moment' },
    { en: 'hot chocolate', nl: 'chocolademelk', why: 'a warm treat' },
  ],
};

// Pairs of moods get one blended idea up front, e.g. Funny + Unexpected -> a kitchen gadget with a twist.
const BLENDS = {
  'funny+unexpected': { en: 'kitchen gadget', nl: 'keukengadget', why: 'an everyday object with a playful twist' },
  'beautiful+cosy': { en: 'candle', nl: 'kaars', why: 'beautiful and calming' },
  'cosy+funny': { en: 'socks', nl: 'sokken', why: 'warm feet, small joke' },
  'beautiful+unexpected': { en: 'lamp', nl: 'lampje', why: 'an object that surprises with light' },
};

const KID = [
  { en: 'toy', nl: 'speelgoed', why: 'playful for a kid' },
  { en: 'puzzle', nl: 'puzzel', why: 'something to make together' },
];

export const MOODS = ['funny', 'beautiful', 'unexpected', 'cosy'];

/** Returns an ordered list of ideas; earlier = more important. */
export function buildIdeas({ moods, recipient }) {
  const ideas = [];
  const sorted = [...moods].sort();
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length; j++) {
      const blend = BLENDS[`${sorted[i]}+${sorted[j]}`];
      if (blend) ideas.push({ ...blend, mood: `${sorted[i]}+${sorted[j]}` });
    }
  if (recipient === 'kid') ideas.push(...KID.map((k) => ({ ...k, mood: 'kid' })));
  // Interleave moods so every chosen mood is represented in the first few queries.
  const max = Math.max(...moods.map((m) => IDEAS[m].length));
  for (let k = 0; k < max; k++) for (const m of moods) if (IDEAS[m][k]) ideas.push({ ...IDEAS[m][k], mood: m });
  // de-duplicate by English term
  const seen = new Set();
  return ideas.filter((i) => (seen.has(i.en) ? false : seen.add(i.en)));
}

/** Turn ideas into the concrete query strings for one shop, in the languages it indexes. */
export function queriesFor(retailer, ideas, max = 4) {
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
