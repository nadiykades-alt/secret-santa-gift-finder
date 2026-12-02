// Checks the code-level taste rules on four "plain vs designed" pairs at the same budget (€15–€35).
// The model applies the same test with the product photo; this shows what reaches it, and what the
// site shows when the model is unavailable.
import { _rules } from '../lib/pipeline.js';
const { tasteReject, isSoft, hasDesignSignal } = _rules;
const input = { moods: ['aesthetic', 'cosy'], budgetMin: 15, budgetMax: 35 };
const pairs = [
  ['Tafellamp wit, E27, 30 cm', 'Table lamp with pleated paper shade on a round oak base'],
  ['Gestreepte handdoek 50x100 cm', 'Bouclé throw with bold black-and-red check pattern'],
  ['Geurkaars vanille in glas', 'Sculptural brass candle holder, wavy stem'],
  ['Laptop sleeve 13 inch, zwart', 'Laptop sleeve in bold zebra print velvet'],
];
const verdict = (name) => {
  const hard = tasteReject(name, '', input);
  if (hard) return `REJECTED in code (${hard})`;
  const r = { name, description: '' };
  const soft = isSoft(name);
  const signal = hasDesignSignal(r);
  if (!signal) return `to the model only (it must see the detail in the photo); hidden when the model is unavailable${soft ? ', everyday object' : ''}`;
  return `to the model; also shown when the model is unavailable (detail named by the seller${soft ? ', everyday object' : ''})`;
};
for (const [plain, designed] of pairs) {
  console.log(`\n${plain}\n   -> ${verdict(plain)}\n${designed}\n   -> ${verdict(designed)}`);
}
