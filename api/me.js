import jwt from 'jsonwebtoken';
import { getSql, getJwtSecret, publicUser, sendError } from './_lib/db.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const authorization = req.headers.authorization || '';
    const token = authorization.replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Log in to continue' });

    let claims;
    try {
      claims = jwt.verify(token, getJwtSecret());
    } catch {
      return res.status(401).json({ error: 'Log in to continue' });
    }

    const sql = getSql();
    const rows = await sql`
      SELECT id, email, name, role
      FROM users
      WHERE id = ${claims.id}
      LIMIT 1
    `;
    if (!rows.length) return res.status(401).json({ error: 'Log in to continue' });

    const user = publicUser(rows[0]);

    const ranking = await sql`
      SELECT
        uid,
        COALESCE(SUM(points), 0)::int AS points,
        COUNT(*) FILTER (WHERE points = 10)::int AS correct,
        ROUND(
          100.0 * COUNT(*) FILTER (WHERE points = 10) /
          NULLIF(COUNT(points), 0)
        )::int AS accuracy,
        ROW_NUMBER() OVER (
          ORDER BY COALESCE(SUM(points), 0) DESC,
                   COUNT(*) FILTER (WHERE points = 10) DESC,
                   uid ASC
        )::int AS rank
      FROM public.preds
      GROUP BY uid
    `;
    const mine = ranking.find((entry) => String(entry.uid) === String(user.id));
    const predictions = await sql`
      SELECT game, innings, "over" AS over, bucket, points
      FROM public.preds
      WHERE uid = ${String(user.id)}
      ORDER BY id DESC
      LIMIT 20
    `;

    return res.status(200).json({
      user,
      stats: mine ? {
        rank: Number(mine.rank),
        points: Number(mine.points),
        correct: Number(mine.correct),
        accuracy: mine.accuracy === null ? null : Number(mine.accuracy)
      } : null,
      predictions: predictions.map((prediction) => ({
        game: Number(prediction.game),
        innings: Number(prediction.innings),
        over: Number(prediction.over),
        bucket: prediction.bucket,
        points: prediction.points === null ? null : Number(prediction.points)
      }))
    });
  } catch (error) {
    return sendError(res, error);
  }
}
