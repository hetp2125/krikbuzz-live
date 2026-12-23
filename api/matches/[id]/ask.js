import { getSql, sendError } from '../../_lib/db.js';
import { requireUser } from '../../_lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  const user = await requireUser(req, res);
  if (!user) return;
  try {
    const sql = getSql();
    const question = String(req.body?.question || '').slice(0, 200).toLowerCase();
    const latest = await sql`SELECT game, innings FROM public.balls ORDER BY seq DESC LIMIT 1`;
    const game = Number(latest[0]?.game || 1), innings = Number(latest[0]?.innings || 1);
    const rows = await sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = ${innings} ORDER BY seq`;
    const batters = {}, bowlers = {};
    let runs = 0, wickets = 0, legal = 0, striker = null, overRuns = {};
    for (const row of rows) {
      const b = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
      runs += Number(b.total || 0); if (b.wicket) wickets++;
      if (b.type !== 'wd' && b.type !== 'nb') legal++;
      overRuns[b.over] = (overRuns[b.over] || 0) + Number(b.total || 0);
      if (b.batter) { batters[b.batter] ||= { runs: 0, balls: 0 }; batters[b.batter].runs += Number(b.runs || 0); if (b.type !== 'wd') batters[b.batter].balls++; }
      if (b.bowler) { bowlers[b.bowler] ||= { wickets: 0 }; if (b.wicket) bowlers[b.bowler].wickets++; }
      striker = b.wicket ? null : b.batter;
    }
    let answer = 'That cannot be determined from the available match data.';
    if (/top scorer/.test(question)) {
      const top = Object.entries(batters).sort((a,b)=>b[1].runs-a[1].runs)[0];
      if (top) answer = `${top[0]} is the top scorer with ${top[1].runs} runs.`;
    } else if (/most wickets/.test(question)) {
      const top = Object.entries(bowlers).sort((a,b)=>b[1].wickets-a[1].wickets)[0];
      answer = top?.[1].wickets ? `${top[0]} has taken ${top[1].wickets} wickets.` : 'No wickets have been taken yet.';
    } else if (/striker/.test(question) && striker && batters[striker]) answer = `${striker} has scored ${batters[striker].runs} runs.`;
    else if (/run rate/.test(question)) answer = `The current run rate is ${legal ? (runs*6/legal).toFixed(2) : '0.00'}.`;
    else if (/wickets/.test(question)) answer = `${wickets} wickets have fallen.`;
    else if (/last over/.test(question)) { const over = Math.floor(legal/6); answer = over ? `Over ${over} went for ${overRuns[over] || 0} runs.` : 'No over has been completed yet.'; }
    else if (/score/.test(question)) answer = `The current score is ${runs}/${wickets} after ${Math.floor(legal/6)}.${legal%6} overs.`;
    else if (/required|need/.test(question)) answer = innings === 2 ? 'The second-innings target is being calculated from the first innings.' : 'There is no target in the first innings.';
    return res.status(200).json({ answer });
  } catch (error) { return sendError(res, error); }
}
