// Vercel serverless entry point for GET /api/config: which shops and features are on.
import { RETAILERS } from '../lib/retailers.js';
import { isConfigured, MODEL } from '../lib/rank.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    shops: RETAILERS.map((r) => ({ id: r.id, name: r.name, amsterdam: !!r.amsterdam, needs: r.requiresConfig?.() || null })),
    ranking: isConfigured() ? { on: true, model: MODEL() } : { on: false },
  });
}
