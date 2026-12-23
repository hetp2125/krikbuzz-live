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
    return res.status(200).json({ user, stats: null, predictions: [] });
  } catch (error) {
    return sendError(res, error);
  }
}
