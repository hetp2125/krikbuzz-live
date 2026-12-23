import jwt from 'jsonwebtoken';
import { getJwtSecret, getSql } from './db.js';

export async function getUser(req) {
  const header = req.headers.authorization || '';
  const token = header.replace(/^Bearer\\s+/i, '');
  if (!token) return null;
  try {
    const claims = jwt.verify(token, getJwtSecret());
    const sql = getSql();
    const rows = await sql`
      SELECT id, name, email, role
      FROM public.users
      WHERE id = ${String(claims.id)}
      LIMIT 1
    `;
    return rows[0] || null;
  } catch {
    return null;
  }
}

export async function requireUser(req, res) {
  const user = await getUser(req);
  if (!user) {
    res.status(401).json({ error: 'Log in to continue' });
    return null;
  }
  return user;
}

export async function requireAdmin(req, res) {
  const user = await requireUser(req, res);
  if (!user) return null;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Admin only' });
    return null;
  }
  return user;
}
