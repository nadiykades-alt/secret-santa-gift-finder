// Vercel serverless entry point for GET /api/config: which shops are searched. No AI is used anywhere.
import { RETAILERS } from '../lib/retailers.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    shops: RETAILERS.map((r) => ({ id: r.id, name: r.name, amsterdam: !!r.amsterdam })),
    ranking: { on: false, source: 'curated list + rules' },
  });
}
