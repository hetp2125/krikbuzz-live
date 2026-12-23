import { getSql, sendError } from '../../_lib/db.js';
import { requireUser } from '../../_lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  try {
    const sql = getSql();
    if (req.method === 'GET') {
      const rows = await sql`SELECT id, name, text, at FROM public.chat WHERE blocked = FALSE ORDER BY id DESC LIMIT 50`;
      return res.status(200).json({ messages: rows.reverse() });
    }
    if (req.method === 'POST') {
      const user = await requireUser(req, res);
      if (!user) return;
      const text = String(req.body?.text || '').trim();
      if (!text || text.length > 240) return res.status(400).json({ error: 'Message must be 1-240 characters' });
      if (/\b(idiot|stupid|moron|hate you|kill|die|fuck\w*|shit|bastard|bitch|chutiya|madarchod|bhenchod|bhosdi\w*|gandu)\b|https?:|www\./i.test(text)) {
        return res.status(422).json({ error: 'Message blocked by moderation' });
      }
      const at = Date.now();
      const rows = await sql`INSERT INTO public.chat(uid, name, text, at, blocked) VALUES (${String(user.id)}, ${user.name}, ${text}, ${at}, FALSE) RETURNING id, name, text, at`;
      return res.status(201).json({ message: rows[0] });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) { return sendError(res, error); }
}
