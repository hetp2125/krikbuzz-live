import { getSql, sendError } from '../../_lib/db.js';

const TEAMS = [
  ['India', ['Rohit Sharma', 'Shubman Gill', 'Virat Kohli', 'Suryakumar Yadav', 'Rishabh Pant', 'Hardik Pandya', 'Ravindra Jadeja', 'Axar Patel', 'Kuldeep Yadav', 'Jasprit Bumrah', 'Mohammed Siraj']],
  ['Australia', ['Travis Head', 'Mitchell Marsh', 'Josh Inglis', 'Glenn Maxwell', 'Tim David', 'Marcus Stoinis', 'Matthew Short', 'Pat Cummins', 'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood']]
];

function buildCard(game, innings, rows) {
  const lineup = TEAMS[innings - 1][1];
  const c = { innings, team: TEAMS[innings - 1][0], runs: 0, wickets: 0, legal: 0, batters: {}, bowlers: {}, striker: lineup[0], non: lineup[1], next: 2, partnership: 0, recent: [], overs_runs: {} };
  const batter = (name) => c.batters[name] ||= ({ runs: 0, balls: 0, out: false });
  batter(c.striker); batter(c.non);
  for (const row of rows) {
    const b = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
    if (!b?.batter || !b?.bowler) continue;
    const s = batter(b.batter);
    const w = c.bowlers[b.bowler] ||= ({ balls: 0, runs: 0, wickets: 0 });
    const legal = b.type !== 'wd' && b.type !== 'nb';
    c.runs += Number(b.total || 0); c.partnership += Number(b.total || 0);
    w.runs += Number(b.total || 0); s.runs += Number(b.runs || 0);
    if (b.type !== 'wd') s.balls++;
    if (legal) { c.legal++; w.balls++; }
    c.overs_runs[b.over] = (c.overs_runs[b.over] || 0) + Number(b.total || 0);
    c.recent = [...c.recent, b.wicket ? 'W' : b.type === 'wd' ? 'WD' : b.type === 'nb' ? 'NB' : String(b.runs || 0)].slice(-8);
    if (b.wicket) { c.wickets++; w.wickets++; s.out = true; c.partnership = 0; c.striker = lineup[c.next++] || null; if (c.striker) batter(c.striker); }
    else if (Number(b.runs || 0) % 2) [c.striker, c.non] = [c.non, c.striker];
    if (legal && c.legal % 6 === 0) [c.striker, c.non] = [c.non, c.striker];
  }
  c.overs = Math.floor(c.legal / 6) + '.' + c.legal % 6;
  c.rr = c.legal ? Number((c.runs * 6 / c.legal).toFixed(2)) : 0;
  return c;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  try {
    const sql = getSql();
    const latest = await sql`SELECT game, innings FROM public.balls ORDER BY seq DESC LIMIT 1`;
    const game = Number(latest[0]?.game || 1);
    const innings = Number(latest[0]?.innings || 1);
    const firstRows = await sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = 1 ORDER BY seq ASC`;
    const secondRows = innings === 2
      ? await sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = 2 ORDER BY seq ASC`
      : [];
    return res.status(200).json({ innings: [buildCard(game, 1, firstRows), ...(innings === 2 ? [buildCard(game, 2, secondRows)] : [])] });
  } catch (error) { return sendError(res, error); }
}
