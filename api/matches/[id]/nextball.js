import { getSql, sendError } from '../../_lib/db.js';
import { requireUser } from '../../_lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  const user = await requireUser(req, res);
  if (!user) return;
  try {
    const sql = getSql();
    if (req.method === 'POST') {
      const call = req.body?.call;
      if (!['dot', 'run', 'boundary', 'wicket'].includes(call)) return res.status(400).json({ error: 'Unknown call' });
      const latest = await sql`SELECT COALESCE(MAX(seq), 0)::bigint AS seq FROM public.balls`;
      await sql`INSERT INTO public.calls(uid, after_seq, call) VALUES (${String(user.id)}, ${String(latest[0].seq)}, ${call})`;
      return res.status(201).json({ call });
    }
    if (req.method === 'GET') {
      const calls = await sql`SELECT after_seq, call FROM public.calls WHERE uid = ${String(user.id)} ORDER BY after_seq DESC LIMIT 50`;
      let streak = 0, last = null;
      for (const c of calls) {
        const next = await sql`SELECT data FROM public.balls WHERE seq > ${String(c.after_seq)} ORDER BY seq LIMIT 1`;
        if (!next.length) continue;
        const b = typeof next[0].data === 'string' ? JSON.parse(next[0].data) : next[0].data;
        const outcome = b.wicket ? 'wicket' : Number(b.runs) >= 4 ? 'boundary' : Number(b.total) ? 'run' : 'dot';
        const hit = outcome === c.call;
        if (last === null) last = hit ? 'correct' : 'missed';
        if (!hit) break;
        streak++;
      }
      return res.status(200).json({ streak, last });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Already called this ball' });
    return sendError(res, error);
  }
}
