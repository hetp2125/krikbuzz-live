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

  try {
    const sql = getSql();
    const rows = await sql`
      SELECT
        ROW_NUMBER() OVER (
          ORDER BY COALESCE(SUM(p.points), 0) DESC,
                   COUNT(*) FILTER (WHERE p.points = 10) DESC,
                   u.id ASC
        )::int AS rank,
        u.id,
        u.name,
        COALESCE(SUM(p.points), 0)::int AS points,
        COUNT(*) FILTER (WHERE p.points = 10)::int AS correct,
        ROUND(
          100.0 * COUNT(*) FILTER (WHERE p.points = 10) /
          NULLIF(COUNT(p.points), 0)
        )::int AS accuracy
      FROM public.users u
      LEFT JOIN public.preds p ON p.uid = u.id
      GROUP BY u.id, u.name
      ORDER BY points DESC, correct DESC, u.id ASC
      LIMIT 100
    `;

    return res.status(200).json({
      leaderboard: rows.map((row) => ({
        rank: Number(row.rank),
        id: String(row.id),
        name: row.name,
        points: Number(row.points),
        correct: Number(row.correct),
        accuracy: row.accuracy === null ? null : Number(row.accuracy)
      }))
    });
  } catch (error) {
    return sendError(res, error);
  }
}
