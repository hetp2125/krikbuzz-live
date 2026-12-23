import { neon } from '@neondatabase/serverless';

const REQUIRED_TABLES = [
  'users', 'balls', 'preds', 'chat',
  'calls', 'rooms', 'rchat', 'app_meta'
];

const CONNECTION_VARIABLES = [
  'POSTGRES_PRISMA_URL',
  'DATABASE_URL',
  'POSTGRES_URL',
  'POSTGRES_URL_NON_POOLING',
  'DATABASE_URL_UNPOOLED'
];

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const configured = CONNECTION_VARIABLES
    .filter((name) => Boolean(process.env[name]))
    .map((name) => ({ name, connectionString: process.env[name] }));

  if (configured.length === 0) {
    return res.status(503).json({
      ok: false,
      service: 'neon-postgres',
      error: 'No supported database connection environment variable is configured',
      checkedVariables: CONNECTION_VARIABLES
    });
  }

  const results = [];

  for (const candidate of configured) {
    try {
      const sql = neon(candidate.connectionString);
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
      const publicTables = new Set(
        rows.filter((row) => row.table_schema === 'public').map((row) => row.table_name)
      );
      const missingTables = REQUIRED_TABLES.filter((table) => !publicTables.has(table));

      let marker = { checked: false, found: false };
      if (publicTables.has('app_meta')) {
        const markerRows = await sql`
          SELECT value
          FROM public.app_meta
          WHERE key = 'krikbuzz_connection_test'
          LIMIT 1
        `;
        marker = {
          checked: true,
          found: markerRows.length > 0,
          value: markerRows[0]?.value ?? null
        };
      }

      results.push({
        variable: candidate.name,
        connected: true,
        database: identity.database_name,
        currentSchema: identity.current_schema,
        tables,
        missingTables,
        sqlEditorMarker: marker,
        ok: missingTables.length === 0
      });
    } catch (error) {
      console.error(`Neon check failed for ${candidate.name}:`, error?.message || 'Unknown error');
      results.push({
        variable: candidate.name,
        connected: false,
        error: 'Connection failed while checking this configured variable'
      });
    }
  }

  const working = results.find((result) => result.ok);

  return res.status(working ? 200 : 503).json({
    ok: Boolean(working),
    service: 'neon-postgres',
    matchedVariable: working?.variable || null,
    checkedVariables: results,
    checkedAt: new Date().toISOString()
  });
}
