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
    const [identity] = await sql`
      SELECT current_database() AS database_name,
             current_schema() AS current_schema,
             current_user AS database_user
    `;
    const rows = await sql`
      SELECT table_schema, table_name
      FROM information_schema.tables
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
        AND table_type = 'BASE TABLE'
      ORDER BY table_schema, table_name
    `;

    const tables = rows.map((row) => `${row.table_schema}.${row.table_name}`);
    const required = ['users', 'balls', 'preds', 'chat', 'calls', 'rooms', 'rchat', 'app_meta'];
    const publicTables = new Set(rows.filter((row) => row.table_schema === 'public').map((row) => row.table_name));
    const missingTables = required.filter((table) => !publicTables.has(table));

    return res.status(missingTables.length === 0 ? 200 : 503).json({
      ok: missingTables.length === 0,
      service: 'neon-postgres',
      database: identity.database_name,
      currentSchema: identity.current_schema,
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
