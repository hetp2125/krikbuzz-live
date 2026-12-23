import { getSql, sendError } from '../../_lib/db.js';

const TEAMS = ['India', 'Australia'];

function score(rows, innings) {
  let runs = 0, wickets = 0;
  for (const row of rows) {
    const b = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
    runs += Number(b?.total || 0);
    if (b?.wicket) wickets++;
  }
  return { runs, wickets, team: TEAMS[innings - 1] };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  try {
    const sql = getSql();
    const games = await sql`SELECT DISTINCT game FROM public.balls ORDER BY game DESC LIMIT 20`;
    const results = [];
    for (const item of games) {
      const game = Number(item.game);
      const [firstRows, secondRows] = await Promise.all([
        sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = 1 ORDER BY seq ASC`,
        sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = 2 ORDER BY seq ASC`
      ]);
      if (!firstRows.length || !secondRows.length) continue;
      const a = score(firstRows, 1), b = score(secondRows, 2);
      const firstLegal = firstRows.reduce((n, r) => { const d = typeof r.data === 'string' ? JSON.parse(r.data) : r.data; return n + (d?.type === 'wd' || d?.type === 'nb' ? 0 : 1); }, 0);
      const secondLegal = secondRows.reduce((n, r) => { const d = typeof r.data === 'string' ? JSON.parse(r.data) : r.data; return n + (d?.type === 'wd' || d?.type === 'nb' ? 0 : 1); }, 0);
      const finished = a.runs >= 0 && (a.wickets >= 10 || firstLegal >= 120) && (b.runs > a.runs || b.wickets >= 10 || secondLegal >= 120);
      if (!finished) continue;
      results.push({
        number: game,
        summary: `India ${a.runs}/${a.wickets}, Australia ${b.runs}/${b.wickets}`,
        result: b.runs > a.runs ? 'Australia won' : b.runs === a.runs ? 'Match tied' : 'India won'
      });
      if (results.length >= 5) break;
    }
    return res.status(200).json({ results });
  } catch (error) { return sendError(res, error); }
}
