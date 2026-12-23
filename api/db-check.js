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
    const rows = await sql`SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('users', 'balls', 'preds', 'chat', 'calls', 'rooms', 'rchat', 'app_meta')
      ORDER BY table_name`;

    const tables = rows.map((row) => row.table_name);
    const requiredTables = ['users', 'balls', 'preds', 'chat', 'calls', 'rooms', 'rchat', 'app_meta'];
    const missingTables = requiredTables.filter((table) => !tables.includes(table));

    return res.status(missingTables.length === 0 ? 200 : 503).json({
      ok: missingTables.length === 0,
      service: 'neon-postgres',
      database: 'connected',
      tables,
      missingTables,
      checkedAt: new Date().toISOString()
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
