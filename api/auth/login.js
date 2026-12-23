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
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password;

    if (!email || typeof password !== 'string' || password.length > 128) {
      return res.status(400).json({ error: 'Enter your email and password' });
    }

    const sql = getSql();
    const rows = await sql`
      SELECT id, email, name, hash, role
      FROM users
      WHERE email = ${email}
      LIMIT 1
    `;
    let userRow = rows[0];

    if (!userRow || !(await bcrypt.compare(password, userRow.hash))) {
      return res.status(401).json({ error: 'Wrong email or password' });
    }

    // Safely bootstrap the configured admin account on its first successful login.
    // Both the email and password must match the private Vercel environment settings.
    const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || '';
    if (
      adminEmail &&
      adminPassword &&
      email === adminEmail &&
      password === adminPassword &&
      userRow.role !== 'admin'
    ) {
      const promoted = await sql`
        UPDATE public.users
        SET role = 'admin'
        WHERE id = ${String(userRow.id)}
        RETURNING id, email, name, hash, role
      `;
      if (promoted.length) userRow = promoted[0];
    }

    const user = publicUser(userRow);
    const token = jwt.sign({ id: user.id }, getJwtSecret(), { expiresIn: '7d' });
    return res.status(200).json({ token, user });
  } catch (error) {
    return sendError(res, error);
  }
}
