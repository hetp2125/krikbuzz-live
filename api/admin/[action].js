import { getSql, sendError } from '../_lib/db.js';
import { requireAdmin } from '../_lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireAdmin(req, res);
  if (!user) return;
  if (req.query.action !== 'status') return res.status(404).json({ error: 'Admin action not found' });
  try {
    const sql = getSql();
    const [users, balls, predictions, blocked] = await Promise.all([
      sql`SELECT id, name, email, role FROM public.users ORDER BY id DESC LIMIT 100`,
      sql`SELECT COUNT(*)::int AS count, COALESCE(MAX(seq), 0)::bigint AS latest_seq FROM public.balls`,
      sql`SELECT COUNT(*)::int AS count FROM public.preds`,
      sql`SELECT name, text, at FROM public.chat WHERE blocked = TRUE ORDER BY id DESC LIMIT 20`
    ]);
    return res.status(200).json({
      running: false,
      uptime: null,
      ai: false,
      sockets: 0,
      users,
      predictions: Number(predictions[0].count),
      blocked,
      match: { balls: Number(balls[0].count), latestSeq: Number(balls[0].latest_seq) },
      note: 'Serverless preview uses database polling; persistent process controls are unavailable.'
    });
  } catch (error) { return sendError(res, error); }
}
