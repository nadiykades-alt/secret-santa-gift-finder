// Writes data/weekly-targets.json: every link the weekly check opens, with the variant to match.
// Run after editing lib/curated.js: node scripts/build-targets.js
import fs from 'node:fs';
import { CURATED } from '../lib/curated.js';

const targets = CURATED.filter((c) => [undefined, 'ok', 'exception'].includes(c.status)).map((c) => {
  const u = new URL(c.url);
  const variant = c.checkVariant || u.searchParams.get('variant') || (/^\d+$/.test(c.variant || '') ? c.variant : '') || '';
  return { id: c.id, url: c.url, variant };
});
fs.writeFileSync('data/weekly-targets.json', JSON.stringify(targets, null, 0).replace(/\},\{/g, '},\n{') + '\n');
console.log(`data/weekly-targets.json: ${targets.length} links`);
