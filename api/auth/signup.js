import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getSql, getJwtSecret, publicUser, sendError } from '../_lib/db.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { email, password, name } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedName = String(name || '').trim().slice(0, 30);

    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail) ||
        typeof password !== 'string' ||
        password.length < 8 ||
        password.length > 128 ||
        !normalizedName) {
      return res.status(400).json({
        error: 'Enter a name, valid email and password of 8-128 characters'
      });
    }

    const jwtSecret = getJwtSecret();
    const sql = getSql();
    const hash = await bcrypt.hash(password, 10);
    const rows = await sql`
      INSERT INTO users (email, name, hash)
      VALUES (${normalizedEmail}, ${normalizedName}, ${hash})
      ON CONFLICT (email) DO NOTHING
      RETURNING id, email, name, role
    `;

    if (!rows.length) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const user = publicUser(rows[0]);
    const token = jwt.sign({ id: user.id }, jwtSecret, { expiresIn: '7d' });
    return res.status(201).json({ token, user });
  } catch (error) {
    return sendError(res, error);
  }
}
