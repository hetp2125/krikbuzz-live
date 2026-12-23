import { getSql, sendError } from '../../_lib/db.js';
import { requireUser } from '../../_lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const user = await requireUser(req, res);
  if (!user) return;
  const code = String(req.query.code || '').toUpperCase();
  try {
    const sql = getSql();
    const membership = await sql`SELECT 1 FROM public.rooms WHERE code = ${code} AND uid = ${String(user.id)} LIMIT 1`;
    if (!membership.length) return res.status(403).json({ error: 'Join this room first' });
    if (req.method === 'GET') {
      const rows = await sql`SELECT id, name, text, at FROM public.rchat WHERE code = ${code} ORDER BY id DESC LIMIT 50`;
      return res.status(200).json({ messages: rows.reverse() });
    }
    if (req.method === 'POST') {
      const text = String(req.body?.text || '').trim();
      if (!text || text.length > 240) return res.status(400).json({ error: 'Message must be 1-240 characters' });
      const at = Date.now();
      const rows = await sql`INSERT INTO public.rchat(code, name, text, at) VALUES (${code}, ${user.name}, ${text}, ${at}) RETURNING id, name, text, at`;
      return res.status(201).json({ message: rows[0] });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) { return sendError(res, error); }
}
