import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { getSql, getJwtSecret, sendError } from '../../_lib/db.js';

const TEAMS = [
  ['India', ['Rohit Sharma', 'Shubman Gill', 'Virat Kohli', 'Suryakumar Yadav', 'Rishabh Pant', 'Hardik Pandya', 'Ravindra Jadeja', 'Axar Patel', 'Kuldeep Yadav', 'Jasprit Bumrah', 'Mohammed Siraj']],
  ['Australia', ['Travis Head', 'Mitchell Marsh', 'Josh Inglis', 'Glenn Maxwell', 'Tim David', 'Marcus Stoinis', 'Matthew Short', 'Pat Cummins', 'Mitchell Starc', 'Adam Zampa', 'Josh Hazlewood']]
];

function card(innings, rows) {
  const lineup = TEAMS[innings - 1][1];
  const c = { runs: 0, wickets: 0, legal: 0, striker: lineup[0], non: lineup[1], next: 2, batters: {}, overs_runs: {} };
  const batter = (name) => c.batters[name] ||= { runs: 0, balls: 0, out: false };
  batter(c.striker); batter(c.non);
  for (const row of rows) {
    const b = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
    if (!b?.batter || !b?.bowler) continue;
    const s = batter(b.batter);
    const legal = b.type !== 'wd' && b.type !== 'nb';
    c.runs += Number(b.total || 0);
    s.runs += Number(b.runs || 0);
    if (b.type !== 'wd') s.balls++;
    if (legal) c.legal++;
    c.overs_runs[b.over] = (c.overs_runs[b.over] || 0) + Number(b.total || 0);
    if (b.wicket) {
      c.wickets++; s.out = true; c.striker = lineup[c.next++] || null;
      if (c.striker) batter(c.striker);
    } else if (Number(b.runs || 0) % 2) {
      [c.striker, c.non] = [c.non, c.striker];
    }
    if (legal && c.legal % 6 === 0) [c.striker, c.non] = [c.non, c.striker];
  }
  return c;
}

function isDone(c, target) {
  return c.wickets >= 10 || c.legal >= 120 || (target > 0 && c.runs >= target);
}

function commentary(b) {
  if (b.wicket) return `OUT! ${b.bowler} removes ${b.batter}.`;
  if (b.type === 'wd') return `Wide from ${b.bowler}.`;
  if (b.type === 'nb') return `No-ball from ${b.bowler}, ${b.total} to the total.`;
  if (b.runs === 6) return `SIX! ${b.batter} launches it over the ropes!`;
  if (b.runs === 4) return `FOUR! ${b.batter} finds the boundary.`;
  if (b.runs) return `${b.batter} takes ${b.runs} off ${b.bowler}.`;
  return `Dot ball. ${b.bowler} keeps ${b.batter} quiet.`;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });

  try {
    const secret = getJwtSecret();
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Log in to continue' });
    let claims;
    try { claims = jwt.verify(token, secret); }
    catch { return res.status(401).json({ error: 'Invalid or expired session' }); }

    const sql = getSql();
    const users = await sql`SELECT id, role FROM public.users WHERE id = ${String(claims.id)} LIMIT 1`;
    if (!users.length) return res.status(401).json({ error: 'User not found' });
    if (users[0].role !== 'admin') return res.status(403).json({ error: 'Admin only' });

    const controlRows = await sql`SELECT value FROM public.app_meta WHERE key='demo_match_control' LIMIT 1`;
    if (controlRows[0]?.value?.status === 'paused') return res.status(409).json({error:'Match is paused. Resume it from Admin.'});
    const latest = await sql`SELECT game, innings FROM public.balls ORDER BY seq DESC LIMIT 1`;
    let game = Number(latest[0]?.game || 1);
    let innings = Number(latest[0]?.innings || 1);
    const currentRows = await sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = ${innings} ORDER BY seq ASC`;
    let current = card(innings, currentRows);
    let firstRows = innings === 2 ? await sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = 1 ORDER BY seq ASC` : [];
    let target = innings === 2 ? card(1, firstRows).runs + 1 : 0;

    if (isDone(current, target)) {
      if (innings === 1) innings = 2;
      else { game += 1; innings = 1; }
      current = card(innings, []);
      target = 0;
    }

    const over = Math.floor(current.legal / 6) + 1;
    const requested = req.body?.outcome;
    const allowed = ['dot', '1', '2', '3', '4', '6', 'wide', 'no-ball', 'wicket'];
    if (requested !== undefined && !allowed.includes(String(requested))) {
      return res.status(400).json({ error: 'Unsupported delivery outcome' });
    }
    const random = Math.random() * 100;
    let type = 'legal', runs = 0, extras = 0, wicket = false;
    if (requested !== undefined) {
      if (requested === 'wide') { type = 'wd'; extras = 1; }
      else if (requested === 'no-ball') { type = 'nb'; extras = 1; }
      else if (requested === 'wicket') { wicket = true; }
      else runs = requested === 'dot' ? 0 : Number(requested);
    } else if (random < 4) { type = 'wd'; extras = 1; }
    else if (random < 5) { type = 'nb'; extras = 1; runs = [0, 1, 4, 6][Math.floor(Math.random() * 4)]; }
    else if (random < 10) { wicket = true; }
    else runs = random < 42 ? 0 : random < 72 ? 1 : random < 80 ? 2 : random < 81 ? 3 : random < 93 ? 4 : 6;

    const bowlerLineup = TEAMS[2 - innings][1];
    const b = {
      id: crypto.randomUUID(), matchId: 'demo', game, innings, over,
      ball: current.legal % 6 + 1, batter: current.striker,
      bowler: bowlerLineup[10 - ((over - 1) % 5)],
      type, runs, extras, total: runs + extras, wicket,
      dismissal: wicket ? 'out' : null, deliveryType: type,
      timestamp: new Date().toISOString()
    };
    b.commentary = commentary(b);

    const inserted = await sql`
      INSERT INTO public.balls (game, innings, data)
      VALUES (${game}, ${innings}, ${JSON.stringify(b)}::jsonb)
      RETURNING seq
    `;
    b.seq = Number(inserted[0].seq);
    return res.status(201).json({ ball: { ...b, type: 'ball' }, message: 'Simulated delivery created' });
  } catch (error) {
    return sendError(res, error);
  }
}
