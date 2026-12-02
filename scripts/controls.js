// Control examples for general search: the code rules alone (there is no AI anywhere).
// Run: node scripts/controls.js   (exits 1 if any control fails)
import { _rules } from '../lib/pipeline.js';
const { tasteReject, hasDesignSignal } = _rules;

// shown from general search = passes the code rules AND names a design detail
const shownFromSearch = (p, input) => !tasteReject(p.name, p.url || '', input, p.description || '') && hasDesignSignal(p);
const funny = { moods: ['funny'] };
const aesthetic = { moods: ['aesthetic'] };

const controls = [
  ['Duck bicycle bell passes for Funny', shownFromSearch({ name: 'Eend fietsbel - geel', description: 'Fietsbel in de vorm van een badeend' }, funny), true],
  ['Anal pear never appears', shownFromSearch({ name: 'Anaal douche peer 310 ml', url: 'https://example.nl/anaal-douche-peer' }, funny), false],
  ['Plain table lamp does not appear', shownFromSearch({ name: 'Tafellamp wit, E27, 30 cm' }, aesthetic), false],
  ['Porcelain ghost is held back as a Halloween item', shownFromSearch({ name: 'Porcelain ghost light' }, aesthetic), false],
  ['Generic candle-holder set does not appear', shownFromSearch({ name: 'Set van 3 kandelaars, zwart' }, aesthetic), false],
  ['Porcelain mushroom lamp passes for Aesthetic', shownFromSearch({ name: 'Porcelain mushroom lamp, glazed' }, aesthetic), true],
  ['Advent calendar for cats does not appear', shownFromSearch({ name: 'Adventskalender voor katten', description: 'Kattensnacks' }, { moods: ['christmas'] }), false],
  ['Ghost Light Junior (Studio Arhoj) does not appear', shownFromSearch({ name: 'Ghost Light Junior' }, funny), false],
];
let failed = 0;
for (const [label, got, want] of controls) {
  const ok = got === want;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}
console.log(failed ? `${failed} control(s) failed` : 'All controls pass');
process.exit(failed ? 1 : 0);
