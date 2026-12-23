import { getSql, sendError } from '../../_lib/db.js';
import { requireUser } from '../../_lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
  const user = await requireUser(req, res);
  if (!user) return;
  try {
    const sql = getSql();
    if (req.method === 'POST') {
      const { innings, over, bucket } = req.body || {};
      if (![1, 2].includes(Number(innings)) || !Number.isInteger(Number(over)) || Number(over) < 1 || Number(over) > 20 || !['0-5', '6-10', '11+'].includes(bucket)) {
        return res.status(400).json({ error: 'Invalid innings, over or run bucket' });
      }
      const latest = await sql`SELECT game, innings FROM public.balls ORDER BY seq DESC LIMIT 1`;
      let game = Number(latest[0]?.game || 1);
      let currentInnings = Number(latest[0]?.innings || 1);
      const rows = await sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = ${currentInnings} ORDER BY seq`;
      let legal = 0, runs = 0, wickets = 0;
      for (const row of rows) {
        const b = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
        if (b.type !== 'wd' && b.type !== 'nb') legal++;
        runs += Number(b.total || 0);
        if (b.wicket) wickets++;
      }
      const first = currentInnings === 2 ? await sql`SELECT data FROM public.balls WHERE game = ${game} AND innings = 1 ORDER BY seq` : [];
      const target = first.reduce((sum, row) => sum + Number((typeof row.data === 'string' ? JSON.parse(row.data) : row.data).total || 0), 0);
      const done = legal >= 120 || wickets >= 10 || (currentInnings === 2 && runs >= target + 1);
      if (done) {
        if (currentInnings === 1) currentInnings = 2;
        else { game++; currentInnings = 1; }
        legal = 0;
      }
      const openOver = Math.floor(legal / 6) + 1;
      if (Number(innings) !== currentInnings || Number(over) !== openOver) {
        return res.status(422).json({ error: `Locked. Open now: innings ${currentInnings}, over ${openOver}` });
      }
      const inserted = await sql`
        INSERT INTO public.preds(uid, game, innings, "over", bucket)
        VALUES (${String(user.id)}, ${game}, ${Number(innings)}, ${Number(over)}, ${bucket})
        RETURNING id
      `;
      return res.status(201).json({ prediction: { id: String(inserted[0].id), game, innings: Number(innings), over: Number(over), bucket } });
    }
    if (req.method === 'GET') {
      const rows = await sql`SELECT game, innings, "over", bucket, points FROM public.preds WHERE uid = ${String(user.id)} ORDER BY id DESC LIMIT 20`;
      return res.status(200).json({ predictions: rows });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) { return sendError(res, error); }
}
