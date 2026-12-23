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
    const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || '';
    const isConfiguredAdmin = Boolean(
      adminEmail && adminPassword &&
      email === adminEmail &&
      password === adminPassword
    );

    let userRow;
    if (isConfiguredAdmin) {
      // The Vercel environment credentials are the source of truth for the
      // configured admin. Create the account if it does not exist yet, or
      // synchronize its password and role when the owner changes the secrets.
      const hash = await bcrypt.hash(password, 10);
      const admins = await sql`
        INSERT INTO public.users (email, name, hash, role)
        VALUES (${email}, 'Admin', ${hash}, 'admin')
        ON CONFLICT (email) DO UPDATE
        SET hash = EXCLUDED.hash, role = 'admin'
        RETURNING id, email, name, hash, role
      `;
      userRow = admins[0];
    } else {
      const rows = await sql`
        SELECT id, email, name, hash, role
        FROM public.users
        WHERE email = ${email}
        LIMIT 1
      `;
      userRow = rows[0];

      if (!userRow || !(await bcrypt.compare(password, userRow.hash))) {
        return res.status(401).json({ error: 'Wrong email or password' });
      }
    }

    const user = publicUser(userRow);
    const token = jwt.sign({ id: user.id }, getJwtSecret(), { expiresIn: '7d' });
    const adminCheck = user.role === 'admin' ? undefined : {
      emailConfigured: Boolean(adminEmail),
      passwordConfigured: Boolean(adminPassword),
      emailMatches: Boolean(adminEmail && email === adminEmail)
    };
    return res.status(200).json({ token, user, ...(adminCheck ? { adminCheck } : {}) });
  } catch (error) {
    return sendError(res, error);
  }
}
