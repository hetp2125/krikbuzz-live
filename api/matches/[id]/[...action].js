import { getSql, sendError } from '../../_lib/db.js';
import { requireUser } from '../../_lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const action = Array.isArray(req.query.action) ? req.query.action[0] : req.query.action;
  if (req.query.id !== 'demo') return res.status(404).json({ error: 'Match not found' });

  try {
    const sql = getSql();
    if (action === 'leaderboard' && req.method === 'GET') {
      const rows = await sql`
        SELECT ROW_NUMBER() OVER (ORDER BY COALESCE(SUM(p.points),0) DESC,
          COUNT(*) FILTER (WHERE p.points=10) DESC,u.id ASC)::int AS rank,
          u.id,u.name,COALESCE(SUM(p.points),0)::int AS points,
          COUNT(*) FILTER (WHERE p.points=10)::int AS correct,
          ROUND(100.0*COUNT(*) FILTER (WHERE p.points=10)/NULLIF(COUNT(p.points),0))::int AS accuracy
        FROM public.users u LEFT JOIN public.preds p ON p.uid=u.id
        GROUP BY u.id,u.name ORDER BY points DESC,correct DESC,u.id ASC LIMIT 100
      `;
      return res.status(200).json({ leaderboard: rows.map(r => ({
        rank:Number(r.rank),id:String(r.id),name:r.name,points:Number(r.points),
        correct:Number(r.correct),accuracy:r.accuracy===null?null:Number(r.accuracy)
      })) });
    }

    const user = await requireUser(req, res);
    if (!user) return;


    if (action === 'control' && req.method === 'POST') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      const status = String(req.body?.status || '');
      if (!['live','paused'].includes(status)) return res.status(400).json({error:'Invalid match status'});
      await sql`INSERT INTO public.app_meta (key,value,updated_at)
        VALUES ('demo_match_control', ${JSON.stringify({status,updatedAt:new Date().toISOString()})}::jsonb,NOW())
        ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()`;
      return res.status(200).json({status});
    }
    if (action === 'players' && req.method === 'GET') {
      const rows = await sql`SELECT data FROM public.balls ORDER BY seq ASC LIMIT 5000`;
      const stats = {};
      for (const row of rows) {
        const b = typeof row.data === 'string' ? JSON.parse(row.data) : row.data;
        if (!b?.batter || !b?.bowler) continue;
        const bat = stats[b.batter] ||= {name:b.batter,runs:0,balls:0,fours:0,sixes:0,wickets:0,conceded:0,legal:0};
        bat.runs += Number(b.runs||0); if (b.type !== 'wd') bat.balls++;
        if (Number(b.runs)===4) bat.fours++; if (Number(b.runs)===6) bat.sixes++;
        const bowl = stats[b.bowler] ||= {name:b.bowler,runs:0,balls:0,fours:0,sixes:0,wickets:0,conceded:0,legal:0};
        bowl.conceded += Number(b.total||0); if (b.type!=='wd'&&b.type!=='nb') bowl.legal++;
        if (b.wicket) bowl.wickets++;
      }
      return res.status(200).json({players:Object.values(stats).map(p=>({...p,strikeRate:p.balls?Number((p.runs*100/p.balls).toFixed(1)):0,economy:p.legal?Number((p.conceded*6/p.legal).toFixed(2)):0})).sort((a,b)=>b.runs-a.runs)});
    }
    if (action === 'history' && req.method === 'GET') {
      const games = await sql`SELECT DISTINCT game FROM public.balls ORDER BY game DESC LIMIT 30`;
      const history=[];
      for (const item of games) {
        const game=Number(item.game);
        const [ar,br]=await Promise.all([
          sql`SELECT data FROM public.balls WHERE game=${game} AND innings=1 ORDER BY seq`,
          sql`SELECT data FROM public.balls WHERE game=${game} AND innings=2 ORDER BY seq`
        ]);
        if (!ar.length || !br.length) continue;
        const total=rows=>rows.reduce((s,r)=>{const d=typeof r.data==='string'?JSON.parse(r.data):r.data;return {runs:s.runs+Number(d.total||0),wickets:s.wickets+(d.wicket?1:0),legal:s.legal+(!['wd','nb'].includes(d.type)?1:0)}},{runs:0,wickets:0,legal:0});
        const a=total(ar),b=total(br);
        if (a.wickets<10&&a.legal<120&&b.runs<=a.runs&&b.wickets<10&&b.legal<120) continue;
        history.push({game,first:`${a.runs}/${a.wickets} (${Math.floor(a.legal/6)}.${a.legal%6})`,second:`${b.runs}/${b.wickets} (${Math.floor(b.legal/6)}.${b.legal%6})`,result:b.runs>a.runs?'Australia won':b.runs===a.runs?'Match tied':'India won'});
      }
      return res.status(200).json({history});
    }
    if (action === 'cheer' && req.method === 'POST') {
      return res.status(200).json({ ok:true, emoji:String(req.body?.emoji||'👏').slice(0,8) });
    }

    if (action === 'nextball') {
      if (req.method === 'POST') {
        const call = req.body?.call;
        if (!['dot','run','boundary','wicket'].includes(call)) return res.status(400).json({error:'Unknown call'});
        const latest = await sql`SELECT COALESCE(MAX(seq),0)::bigint AS seq FROM public.balls`;
        await sql`INSERT INTO public.calls(uid,after_seq,call) VALUES (${String(user.id)},${String(latest[0].seq)},${call})`;
        return res.status(201).json({call});
      }
      if (req.method === 'GET') {
        const calls = await sql`SELECT after_seq,call FROM public.calls WHERE uid=${String(user.id)} ORDER BY after_seq DESC LIMIT 50`;
        let streak=0,last=null;
        for (const c of calls) {
          const next=await sql`SELECT data FROM public.balls WHERE seq>${String(c.after_seq)} ORDER BY seq LIMIT 1`;
          if (!next.length) continue;
          const b=typeof next[0].data==='string'?JSON.parse(next[0].data):next[0].data;
          const outcome=b.wicket?'wicket':Number(b.runs)>=4?'boundary':Number(b.total)?'run':'dot';
          const hit=outcome===c.call;
          if(last===null) last=hit?'correct':'missed';
          if(!hit) break;
          streak++;
        }
        return res.status(200).json({streak,last});
      }
    }

    if (action === 'ask' && req.method === 'POST') {
      const question=String(req.body?.question||'').slice(0,200).toLowerCase();
      const latest=await sql`SELECT game,innings FROM public.balls ORDER BY seq DESC LIMIT 1`;
      const game=Number(latest[0]?.game||1),innings=Number(latest[0]?.innings||1);
      const rows=await sql`SELECT data FROM public.balls WHERE game=${game} AND innings=${innings} ORDER BY seq`;
      const batters={},bowlers={}; let runs=0,wickets=0,legal=0,striker=null,overRuns={};
      for(const row of rows){
        const b=typeof row.data==='string'?JSON.parse(row.data):row.data;
        runs+=Number(b.total||0); if(b.wicket) wickets++;
        if(b.type!=='wd'&&b.type!=='nb') legal++;
        overRuns[b.over]=(overRuns[b.over]||0)+Number(b.total||0);
        if(b.batter){batters[b.batter]||={runs:0,balls:0};batters[b.batter].runs+=Number(b.runs||0);if(b.type!=='wd')batters[b.batter].balls++;}
        if(b.bowler){bowlers[b.bowler]||={wickets:0};if(b.wicket)bowlers[b.bowler].wickets++;}
        striker=b.wicket?null:b.batter;
      }
      let answer='That cannot be determined from the available match data.';
      if(/top scorer/.test(question)){const top=Object.entries(batters).sort((a,b)=>b[1].runs-a[1].runs)[0];if(top)answer=`${top[0]} is the top scorer with ${top[1].runs} runs.`;}
      else if(/most wickets/.test(question)){const top=Object.entries(bowlers).sort((a,b)=>b[1].wickets-a[1].wickets)[0];answer=top?.[1].wickets?`${top[0]} has taken ${top[1].wickets} wickets.`:'No wickets have been taken yet.';}
      else if(/striker/.test(question)&&striker&&batters[striker])answer=`${striker} has scored ${batters[striker].runs} runs.`;
      else if(/run rate/.test(question))answer=`The current run rate is ${legal?(runs*6/legal).toFixed(2):'0.00'}.`;
      else if(/wickets/.test(question))answer=`${wickets} wickets have fallen.`;
      else if(/last over/.test(question)){const over=Math.floor(legal/6);answer=over?`Over ${over} went for ${overRuns[over]||0} runs.`:'No over has been completed yet.';}
      else if(/score/.test(question))answer=`The current score is ${runs}/${wickets} after ${Math.floor(legal/6)}.${legal%6} overs.`;
      else if(/required|need/.test(question))answer=innings===2?'The second-innings target is being calculated from the first innings.':'There is no target in the first innings.';
      return res.status(200).json({answer});
    }

    res.setHeader('Allow','GET, POST');
    return res.status(405).json({error:'Method not allowed'});
  } catch(error) {
    if(error.code==='23505') return res.status(409).json({error:'Already called this ball'});
    return sendError(res,error);
  }
}
