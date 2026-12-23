import { getSql, sendError } from './_lib/db.js';

const providerFlag = (value) => value === true || value === 1 || ['true', '1', 'yes'].includes(String(value ?? '').trim().toLowerCase());


function normalizeFixture(match) {
  const status = String(match.status || '').trim();
  const lower = status.toLowerCase();
  const start = Date.parse(match.dateTimeGMT || match.date || '');
  const future = Number.isFinite(start) && start > Date.now();
  const endedByText = /\b(won|draw|tied|no result|abandoned|cancelled|match ended|completed)\b/i.test(lower);
  const liveByText = /\b(live|in progress|innings|stumps|day [1-5]|drinks|rain delay|delayed)\b/i.test(lower);
  const startedFlag = providerFlag(match.matchStarted);
  const endedFlag = providerFlag(match.matchEnded);
  const ended = endedByText || (endedFlag && !future && !/not started|upcoming|scheduled|starts at/i.test(lower));
  const started = !ended && !future && (liveByText || (startedFlag && !/toss|not started|upcoming|scheduled/i.test(lower)));
  return { ...match, matchStarted: started, matchEnded: ended, category: ended ? 'completed' : started ? 'live' : 'upcoming' };
}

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




  if (req.query.source === 'schedule') {
    try {
      const sql = getSql();
      const rows = await sql`SELECT key, value, updated_at FROM public.app_meta WHERE key IN ('global_cricket_schedule_v3','global_cricket_schedule_v2') ORDER BY CASE WHEN key='global_cricket_schedule_v3' THEN 0 ELSE 1 END LIMIT 1`;
      const cachedAt = rows[0]?.updated_at ? new Date(rows[0].updated_at).getTime() : 0;
      if (rows[0]?.value && Date.now() - cachedAt < 12 * 60 * 60 * 1000) {
        return res.status(200).json({ ...rows[0].value, matches: (rows[0].value.matches || []).map(normalizeFixture), cached: true, refreshedAt: cachedAt });
      }
      const apiKey = process.env.CRICKETDATA_API_KEY;
      if (!apiKey) return res.status(503).json({ error: 'CricketData API key is not configured.' });
      const all = [];
      let totalRows = 0;
      const pageSize = 25;
      const maxPages = 3;
      for (let page = 0; page < maxPages; page++) {
        const url = new URL('https://api.cricapi.com/v1/matches');
        url.searchParams.set('apikey', apiKey);
        url.searchParams.set('offset', String(page * pageSize));
        const upstream = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
        if (!upstream.ok) throw new Error('Schedule provider returned HTTP ' + upstream.status);
        const payload = await upstream.json();
        if (payload.status !== 'success' || !Array.isArray(payload.data)) throw new Error(payload.reason || payload.message || 'Schedule provider returned invalid data');
        all.push(...payload.data);
        totalRows = Number(payload.info?.totalRows || all.length);
        if (payload.data.length < pageSize || all.length >= totalRows) break;
      }
      const now = Date.now();
      const matches = all.map((match) => {
        const status = String(match.status || 'Schedule status unavailable');
        const lower = status.toLowerCase();
        const start = match.dateTimeGMT ? Date.parse(match.dateTimeGMT) : match.date ? Date.parse(match.date + 'T00:00:00Z') : NaN;
        const ended = providerFlag(match.matchEnded) || /won|draw|tied|no result|abandoned|cancelled|match ended|completed/i.test(lower);
        const started = !ended && (providerFlag(match.matchStarted) || /live|innings|stumps|day [1-5]|break|lunch|tea|toss|in progress|delayed|rain|weather/i.test(lower));
        const category = ended ? 'completed' : started ? 'live' : 'upcoming';
        const name = match.name || (Array.isArray(match.teams) ? match.teams.join(' vs ') : 'Cricket match');
        const labels = [name, ...(Array.isArray(match.teams) ? match.teams : [])].join(' ').toLowerCase();
        const gender = /women|women's|womens|ladies|female/.test(labels) ? 'women' : 'men';
        const formatGroup = /t20|twenty20|t20i/i.test(String(match.matchType || '') + ' ' + name) ? 't20' : String(match.matchType || 'other').toLowerCase();
        return {
          id: String(match.id || ''),
          name,
          gender, formatGroup,
          matchType: match.matchType || '',
          status,
          venue: match.venue || '',
          date: match.date || '',
          dateTimeGMT: match.dateTimeGMT || '',
          teams: Array.isArray(match.teams) ? match.teams : [],
          score: Array.isArray(match.score) ? match.score.map((item) => ({ inning: item.inning || '', runs: Number(item.r ?? 0), wickets: Number(item.w ?? 0), overs: item.o ?? 0 })) : [],
          matchStarted: started,
          matchEnded: ended,
          category,
          fantasyEnabled: Boolean(match.fantasyEnabled)
        };
      }).filter(match => match.id);
      matches.sort((a,b) => {
        const ta = Date.parse(a.dateTimeGMT || a.date || '') || 0;
        const tb = Date.parse(b.dateTimeGMT || b.date || '') || 0;
        if (a.category === 'live' && b.category !== 'live') return -1;
        if (b.category === 'live' && a.category !== 'live') return 1;
        if (a.category === 'upcoming' && b.category === 'upcoming') return ta - tb;
        return tb - ta;
      });
      const response = {
        source: 'cricketdata', configured: true, matches,
        totalRows, loadedRows: matches.length, pagesLoaded: Math.min(maxPages, Math.ceil(all.length / pageSize)),
        coverageNote: 'Fixture availability depends on CricketData coverage; its documentation says upcoming fixtures are generally listed 1–2 weeks ahead.'
      };
      await sql`
        INSERT INTO public.app_meta (key, value, updated_at)
        VALUES ('global_cricket_schedule_v3', ${JSON.stringify(response)}::jsonb, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
      `;
      return res.status(200).json({ ...response, cached: false, refreshedAt: Date.now() });
    } catch (error) {
      try {
        const sql = getSql();
        const rows = await sql`SELECT key, value, updated_at FROM public.app_meta WHERE key IN ('global_cricket_schedule_v3','global_cricket_schedule_v2') ORDER BY CASE WHEN key='global_cricket_schedule_v3' THEN 0 ELSE 1 END LIMIT 1`;
        if (rows[0]?.value) return res.status(200).json({ ...rows[0].value, matches: (rows[0].value.matches || []).map(normalizeFixture), cached: true, stale: true, warning: 'Provider unavailable or quota limited; showing the last saved fixtures with corrected status classification.' });
      } catch {}
      return res.status(502).json({ error: 'Unable to load worldwide cricket schedule. ' + error.message });
    }
  }

  if (req.query.source === 'recent') {
    try {
      const sql = getSql();
      const rows = await sql`SELECT value, updated_at FROM public.app_meta WHERE key='live_recent_matches' LIMIT 1`;
      const cachedAt = rows[0]?.updated_at ? new Date(rows[0].updated_at).getTime() : 0;
      if (rows[0]?.value && Date.now() - cachedAt < 15 * 60 * 1000) return res.status(200).json({ ...rows[0].value, cached: true, refreshedAt: cachedAt });
      const apiKey = process.env.CRICKETDATA_API_KEY;
      if (!apiKey) return res.status(503).json({ error: 'CricketData API key is not configured.' });
      const url = new URL('https://api.cricapi.com/v1/matches');
      url.searchParams.set('apikey', apiKey); url.searchParams.set('offset', '0');
      const upstream = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      if (!upstream.ok) throw new Error('Recent matches provider returned HTTP ' + upstream.status);
      const payload = await upstream.json();
      if (payload.status !== 'success' || !Array.isArray(payload.data)) throw new Error(payload.reason || payload.message || 'Recent matches unavailable');
      const matches = payload.data.map((match) => ({ id: String(match.id || ''), name: match.name || (Array.isArray(match.teams) ? match.teams.join(' vs ') : 'Cricket match'), matchType: match.matchType || '', status: match.status || 'Status unavailable', venue: match.venue || '', date: match.date || '', dateTimeGMT: match.dateTimeGMT || '', teams: Array.isArray(match.teams) ? match.teams : [], score: Array.isArray(match.score) ? match.score.map((item) => ({ inning: item.inning || '', runs: Number(item.r ?? 0), wickets: Number(item.w ?? 0), overs: item.o ?? 0 })) : [], matchStarted: true, matchEnded: /won|draw|tied|no result|abandoned|cancelled|match ended/i.test(match.status || ''), fantasyEnabled: Boolean(match.fantasyEnabled) }));
      const response = { source: 'cricketdata', configured: true, matches };
      await sql`INSERT INTO public.app_meta (key, value, updated_at) VALUES ('live_recent_matches', ${JSON.stringify(response)}::jsonb, NOW()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`;
      return res.status(200).json({ ...response, cached: false, refreshedAt: Date.now() });
    } catch (error) { return res.status(502).json({ error: 'Unable to load recent cricket results. ' + error.message }); }
  }

  if (req.query.source === 'scorecard') {
    const matchId = String(req.query.id || '');
    if (!/^[a-zA-Z0-9-]{8,80}$/.test(matchId)) return res.status(400).json({ error: 'A valid match ID is required.' });
    try {
      const sql = getSql();
      const cacheKey = 'live_scorecard_' + matchId;
      const cachedRows = await sql`SELECT value, updated_at FROM public.app_meta WHERE key=${cacheKey} LIMIT 1`;
      const cachedAt = cachedRows[0]?.updated_at ? new Date(cachedRows[0].updated_at).getTime() : 0;
      if (cachedRows[0]?.value && Date.now() - cachedAt < 2 * 60 * 1000) {
        return res.status(200).json({ ...cachedRows[0].value, cached: true, refreshedAt: cachedAt });
      }
      const apiKey = process.env.CRICKETDATA_API_KEY;
      if (!apiKey) return res.status(503).json({ error: 'CricketData API key is not configured.' });
      const url = new URL('https://api.cricapi.com/v1/match_scorecard');
      url.searchParams.set('apikey', apiKey);
      url.searchParams.set('offset', '0');
      url.searchParams.set('id', matchId);
      const upstream = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      if (!upstream.ok) throw new Error('Scorecard provider returned HTTP ' + upstream.status);
      const payload = await upstream.json();
      if (payload.status !== 'success' || !payload.data) {
        return res.status(404).json({ error: payload.reason || payload.message || 'Detailed scorecard is not available for this match.' });
      }
      const response = { source: 'cricketdata', matchId, scorecard: payload.data };
      await sql`
        INSERT INTO public.app_meta (key, value, updated_at)
        VALUES (${cacheKey}, ${JSON.stringify(response)}::jsonb, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
      `;
      return res.status(200).json({ ...response, cached: false, refreshedAt: Date.now() });
    } catch (error) {
      return res.status(502).json({ error: 'Unable to load detailed scorecard. ' + error.message });
    }
  }

  if (req.query.source === 'live') {
    try {
      const sql = getSql();
      const cachedRows = await sql`SELECT value, updated_at FROM public.app_meta WHERE key='live_cricket_cache_v2' LIMIT 1`;
      const cached = cachedRows[0]?.value;
      const cachedAt = cachedRows[0]?.updated_at ? new Date(cachedRows[0].updated_at).getTime() : 0;
      const cacheFresh = cached && Number.isFinite(cachedAt) && Date.now() - cachedAt < 20 * 60 * 1000;
      if (cacheFresh) return res.status(200).json({ ...cached, cached: true, refreshedAt: cachedAt });

      const apiKey = process.env.CRICKETDATA_API_KEY;
      if (!apiKey) {
        return res.status(200).json({
          source: 'cricketdata', configured: false, cached: false, matches: [],
          message: 'Add CRICKETDATA_API_KEY in Vercel Preview environment variables to enable real live scores.'
        });
      }

      const url = new URL('https://api.cricapi.com/v1/currentMatches');
      url.searchParams.set('apikey', apiKey);
      url.searchParams.set('offset', '0');
      const upstream = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      if (!upstream.ok) throw new Error('Cricket data provider returned HTTP ' + upstream.status);
      const payload = await upstream.json();
      if (payload.status !== 'success' || !Array.isArray(payload.data)) {
        throw new Error(payload.reason || payload.message || 'Cricket data provider returned an invalid response');
      }

      const matches = payload.data.map((match) => ({
        id: String(match.id || ''),
        name: match.name || (Array.isArray(match.teams) ? match.teams.join(' vs ') : 'Cricket match'),
        matchType: match.matchType || '',
        status: match.status || (match.matchEnded ? 'Match ended' : match.matchStarted ? 'Live' : 'Upcoming'),
        venue: match.venue || '',
        date: match.date || '',
        dateTimeGMT: match.dateTimeGMT || '',
        teams: Array.isArray(match.teams) ? match.teams : [],
        score: Array.isArray(match.score) ? match.score.map((item) => ({
          inning: item.inning || '',
          runs: Number(item.r ?? 0),
          wickets: Number(item.w ?? 0),
          overs: item.o ?? 0
        })) : [],
        matchStarted: providerFlag(match.matchStarted),
        matchEnded: providerFlag(match.matchEnded),
        gender: /women|women's|womens|ladies|female/i.test([match.name, ...(Array.isArray(match.teams) ? match.teams : [])].join(' ')) ? 'women' : 'men',
        formatGroup: /t20|twenty20|t20i/i.test(String(match.matchType || '') + ' ' + String(match.name || '')) ? 't20' : String(match.matchType || 'other').toLowerCase(),
        fantasyEnabled: Boolean(match.fantasyEnabled)
      }));

      const response = {
        source: 'cricketdata', configured: true, matches,
        usage: payload.info ? { hitsToday: payload.info.hitsToday, hitsLimit: payload.info.hitsLimit } : null
      };
      await sql`
        INSERT INTO public.app_meta (key, value, updated_at)
        VALUES ('live_cricket_cache_v2', ${JSON.stringify(response)}::jsonb, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
      `;
      return res.status(200).json({ ...response, cached: false, refreshedAt: Date.now() });
    } catch (error) {
      try {
        const sql = getSql();
        const rows = await sql`SELECT key, value, updated_at FROM public.app_meta WHERE key IN ('live_cricket_cache_v2','live_cricket_cache') ORDER BY CASE WHEN key='live_cricket_cache_v2' THEN 0 ELSE 1 END LIMIT 1`;
        if (rows[0]?.value) return res.status(200).json({
          ...rows[0].value, matches: (rows[0].value.matches || []).map(normalizeFixture), cached: true, stale: true,
          refreshedAt: rows[0].updated_at ? new Date(rows[0].updated_at).getTime() : null,
          warning: 'Live provider temporarily unavailable; showing the last saved scores.'
        });
      } catch {}
      return res.status(502).json({ error: 'Unable to load live cricket data. ' + error.message, source: 'cricketdata' });
    }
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
