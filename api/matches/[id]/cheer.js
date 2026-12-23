import { requireUser } from '../../_lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  const user = await requireUser(req, res);
  if (!user) return;
  return res.status(200).json({ ok: true, emoji: String(req.body?.emoji || '👏').slice(0, 8) });
}
