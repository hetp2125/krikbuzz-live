import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const connectionString =
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL;

  if (!connectionString) {
    return res.status(503).json({
      ok: false,
      service: 'neon-postgres',
      error: 'Database connection environment variable is missing'
    });
  }

  try {
    const sql = neon(connectionString);
    const rows = await sql`SELECT current_database() AS database_name, NOW() AS database_time`;
    return res.status(200).json({
      ok: true,
      service: 'neon-postgres',
      database: rows[0]?.database_name ?? 'connected',
      checkedAt: rows[0]?.database_time ?? new Date().toISOString()
    });
  } catch (error) {
    console.error('Neon database check failed:', error?.message || 'Unknown error');
    return res.status(503).json({
      ok: false,
      service: 'neon-postgres',
      error: 'Database connection failed. Check the Neon environment variable and database status.'
    });
  }
}
