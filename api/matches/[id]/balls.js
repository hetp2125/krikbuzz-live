import { getSql, sendError } from '../../_lib/db.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (req.query.id !== 'demo') {
    return res.status(404).json({ error: 'Match not found' });
  }

  const rawSince = req.query.since ?? '0';
  const since = Number(rawSince);
  if (!Number.isSafeInteger(since) || since < 0) {
    return res.status(400).json({ error: 'since must be a non-negative integer' });
  }

  try {
    const sql = getSql();
    const rows = await sql`
      SELECT seq, data
      FROM public.balls
      WHERE seq > ${since}
      ORDER BY seq ASC
      LIMIT 500
    `;
    const balls = rows.map((row) => {
      const data = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
      return { ...data, seq: Number(row.seq), type: 'ball', deliveryType: data.deliveryType || data.type };
    });
    return res.status(200).json({ balls });
  } catch (error) {
    return sendError(res, error);
  }
}
