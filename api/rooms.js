import crypto from 'node:crypto';
import { getSql, sendError } from './_lib/db.js';
import { requireUser } from './_lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireUser(req, res);
  if (!user) return;
  try {
    const sql = getSql();
    let code = String(req.body?.code || '').trim().toUpperCase();
    if (!code) {
      code = crypto.randomBytes(4).toString('hex').toUpperCase();
      await sql`INSERT INTO public.rooms(code, uid) VALUES (${code}, ${String(user.id)}) ON CONFLICT (code, uid) DO NOTHING`;
    } else {
      const exists = await sql`SELECT 1 FROM public.rooms WHERE code = ${code} LIMIT 1`;
      if (!exists.length) return res.status(404).json({ error: 'No room with that code' });
      await sql`INSERT INTO public.rooms(code, uid) VALUES (${code}, ${String(user.id)}) ON CONFLICT (code, uid) DO NOTHING`;
    }
    const members = await sql`
      SELECT u.id, u.name, COALESCE(SUM(p.points), 0)::int AS points
      FROM public.rooms r
      JOIN public.users u ON u.id = r.uid
      LEFT JOIN public.preds p ON p.uid = u.id
      WHERE r.code = ${code}
      GROUP BY u.id, u.name
      ORDER BY points DESC, u.name ASC
    `;
    return res.status(200).json({ code, members: members.map(m => ({ id: String(m.id), name: m.name, points: Number(m.points) })) });
  } catch (error) { return sendError(res, error); }
}
