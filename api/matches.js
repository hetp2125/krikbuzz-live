import { getSql, sendError } from './_lib/db.js';

const TEAMS = [
  ['India', ['Rohit Sharma', 'Shubman Gill', 'Virat Kohli', 'Suryakumar Yadav', 'Rishabh Pant', 'Hardik Pandya', 'Ravindra Jadeja', 'Axar Patel', 'Kuldeep Yadav', 'Jasprit Bumrah', 'Mohammed Siraj']],
  ['Australia', ['Travis Head', 'Mitchell Marsh', 'Josh Inglis', 'Glenn Maxwell', 'Tim David', 'Marcus Stoinis', 'Matthew Short', 'Pat Cummins', 'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood']]
];

function buildCard(game, innings, deliveries) {
  const batting = TEAMS[innings - 1][1];
  const c = {
    innings, team: TEAMS[innings - 1][0], runs: 0, wickets: 0, legal: 0,
    batters: {}, bowlers: {}, striker: batting[0], non: batting[1],
    next: 2, partnership: 0, recent: [], overs_runs: {}
  };
  const batter = (name) => c.batters[name] ||= ({ runs: 0, balls: 0, out: false });
  batter(c.striker);
  batter(c.non);

  for (const raw of deliveries) {
    const b = typeof raw.data === 'string' ? JSON.parse(raw.data) : raw.data;
    if (!b || !b.batter || !b.bowler) continue;
    const s = batter(b.batter);
    const w = c.bowlers[b.bowler] ||= ({ balls: 0, runs: 0, wickets: 0 });
    const legal = b.type !== 'wd' && b.type !== 'nb';

    c.runs += Number(b.total || 0);
    c.partnership += Number(b.total || 0);
    w.runs += Number(b.total || 0);
    s.runs += Number(b.runs || 0);
    if (b.type !== 'wd') s.balls++;
    if (legal) { c.legal++; w.balls++; }
    c.overs_runs[b.over] = (c.overs_runs[b.over] || 0) + Number(b.total || 0);
    c.recent = [...c.recent, b.wicket ? 'W' : b.type === 'wd' ? 'WD' : b.type === 'nb' ? 'NB' : String(b.runs || 0)].slice(-8);

    if (b.wicket) {
      c.wickets++;
      w.wickets++;
      s.out = true;
      c.partnership = 0;
      c.striker = batting[c.next++] || null;
      if (c.striker) batter(c.striker);
    } else if (Number(b.runs || 0) % 2) {
      [c.striker, c.non] = [c.non, c.striker];
    }
    if (legal && c.legal % 6 === 0) [c.striker, c.non] = [c.non, c.striker];
  }

  c.overs = Math.floor(c.legal / 6) + '.' + (c.legal % 6);
  c.rr = c.legal ? Number((c.runs * 6 / c.legal).toFixed(2)) : 0;
  return c;
}

function isDone(score, target) {
  return score.wickets >= 10 || score.legal >= 120 || (target && score.runs >= target);
}

function openOver(game, innings, score, over) {
  if (!over) {
    const next = Math.max(0, ...Object.keys(score.overs_runs).map(Number)) + 1;
    if (next <= 20) return { game, innings, over: next };
  }
  return innings === 1
    ? { game, innings: 2, over: 1 }
    : { game: game + 1, innings: 1, over: 1 };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const sql = getSql();
    const controlRows = await sql`SELECT value FROM public.app_meta WHERE key='demo_match_control' LIMIT 1`;
    const matchStatus = controlRows[0]?.value?.status === 'paused' ? 'PAUSED' : 'LIVE';
    const latest = await sql`
      SELECT game, innings FROM public.balls
      ORDER BY seq DESC LIMIT 1
    `;
    const game = Number(latest[0]?.game || 1);
    const innings = Number(latest[0]?.innings || 1);

    const currentRows = await sql`
      SELECT data FROM public.balls
      WHERE game = ${game} AND innings = ${innings}
      ORDER BY seq ASC
    `;
    const score = buildCard(game, innings, currentRows);
    const firstRows = innings === 2
      ? await sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = 1 ORDER BY seq ASC`
      : [];
    const first = innings === 2 ? buildCard(game, 1, firstRows) : null;
    const target = first ? first.runs + 1 : 0;
    const completed = isDone(score, target);
    const result = completed && innings === 2
      ? score.runs >= target ? 'Australia won' : score.runs === target - 1 ? 'Match tied' : 'India won'
      : '';

    const state = {
      id: 'demo',
      game,
      innings,
      title: 'India vs Australia',
      tournament: 'Krikbuzz Demo T20 (simulated)',
      number: game,
      venue: 'Narendra Modi Stadium',
      status: matchStatus,
      teams: TEAMS.map((team) => team[0]),
      score,
      first,
      bowler: TEAMS[2 - innings][1][10 - (Math.floor(score.legal / 6) % 5)],
      ...(target ? {
        target,
        need: Math.max(0, target - score.runs),
        left: 120 - score.legal,
        rrr: 120 - score.legal ? Number((Math.max(0, target - score.runs) * 6 / (120 - score.legal)).toFixed(2)) : 0
      } : {}),
      result,
      open: openOver(game, innings, score, completed)
    };

    return res.status(200).json({ matches: [state] });
  } catch (error) {
    return sendError(res, error);
  }
}
