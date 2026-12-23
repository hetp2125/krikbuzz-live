import {useState,useEffect,useRef,useCallback} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import {Stadium,Voice,Momentum,QuickCall,Rooms,shareCard,Portrait,Upcoming} from './extras.jsx';

const store={get:()=>{try{return localStorage.t}catch{return null}},set:v=>{try{v?localStorage.t=v:delete localStorage.t}catch{}}};
let token=store.get();
async function api(path,body){
  const r=await fetch('/api'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(token&&{authorization:'Bearer '+token})},body:body&&JSON.stringify(body)});
  const d=await r.json();if(!r.ok)throw Error(d.error);return d;
}
const M='/matches/demo';
function useSocket(path,onMsg,onOpen){
  const [up,setUp]=useState(false),h=useRef();h.current={path,onMsg,onOpen};
  useEffect(()=>{let ws,timer,dead=false;
    const connect=()=>{ws=new WebSocket(location.origin.replace('http','ws')+h.current.path());
      ws.onopen=()=>{setUp(true);h.current.onOpen?.()};ws.onmessage=e=>h.current.onMsg(JSON.parse(e.data));
      ws.onclose=()=>{setUp(false);if(!dead)timer=setTimeout(connect,1500)}};
    connect();return()=>{dead=true;clearTimeout(timer);ws.close()}},[]);
  return up;
}
function useLoad(path,dep){const [d,setD]=useState(null);useEffect(()=>{api(path).then(setD).catch(()=>{})},[path,dep]);return d}
const Card=({title,children,className=''})=><div className={'card '+className}>{title&&<h3>{title}</h3>}{children}</div>;
const Table=({head,rows,empty='Nothing here yet.'})=>rows.length?<table width="100%"><thead><tr>{head.map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>:<p className="m">{empty}</p>;
const Avatar=({name})=><span className="av">{name[0].toUpperCase()}</span>;
const Innings=({c})=><><Card title={`${c.team} batting`}><Table head={['Batter','R','B','SR']} rows={Object.entries(c.batters).map(([n,v])=>[n+(v.out?' (out)':' *'),v.runs,v.balls,v.balls?(v.runs*100/v.balls).toFixed(1):'-'])}/></Card>
  <Card title="Bowling"><Table head={['Bowler','O','R','W','Econ']} rows={Object.entries(c.bowlers).map(([n,v])=>[n,Math.floor(v.balls/6)+'.'+v.balls%6,v.runs,v.wickets,v.balls?(v.runs*6/v.balls).toFixed(1):'-'])}/></Card></>;
const Commentary=({feed,n})=><Card title="Ball by ball">{feed.length?feed.slice(-n).reverse().map(b=><p className="in" key={b.seq}><span className={'ball b'+(b.wicket?'W':b.runs)}>{b.wicket?'W':b.total}</span> <b>{b.over}.{b.ball}</b> <span className="m">{b.bowler} to {b.batter}</span><br/>{b.commentary}</p>):<p className="m">Waiting for the first ball.</p>}</Card>;

function Score({S}){const c=S.score;return <section className="card hero">
  <span className="live">● LIVE</span> <span className="m">{S.tournament}, match {S.number}, {S.venue}, innings {S.innings}</span>
  <h2>{S.title}</h2><span className="big in" key={c.runs+'/'+c.wickets}>{c.runs}/{c.wickets}</span> {c.team}, {c.overs} overs
  <p className="m">Run rate {c.rr}, partnership {c.partnership}{S.target&&`, target ${S.target}, need ${S.need} from ${S.left} (required ${S.rrr})`}</p>
  <p>{[c.striker,c.non].filter(Boolean).map((n,i)=><span key={n}><Avatar name={n}/>{n} {c.batters[n].runs} ({c.batters[n].balls}){i?'':' *'} </span>)}</p>
  <div>{[c.striker,c.non].filter(Boolean).map(n=><Portrait key={n} name={n} team={c.team}/>)} <Portrait name={S.bowler} team={S.teams[2-S.innings]}/></div><p>Bowling: {S.bowler}</p>{c.recent.map((x,i)=><span key={i} className={'ball b'+x}>{x}</span>)}<h3>{S.result}</h3></section>}

function Overview({S,feed}){const res=useLoad(M+'/results',S.game),overs=Object.entries(S.score.overs_runs);return <>
  <Card title="Runs per over"><div className="bars">{overs.map(([o,r])=><i key={o} title={`Over ${o}: ${r}`} style={{height:Math.min(100,r*4+3)+'%'}}/>)}</div></Card>
  <Commentary feed={feed} n={4}/><Upcoming n={S.number}/>
  <Card title="Recently completed"><Table head={['Match','Scores','Result']} rows={(res?.results||[]).map(r=>[r.number,r.summary,r.result])} empty="The first match is still being played."/></Card></>}

function Predictions({S,me,run}){
  const o=S.open,l=useLoad(M+'/leaderboard',S.score.legal)?.leaderboard||[],[n,setN]=useState(0);
  const [mine,setMine]=useState([]);useEffect(()=>{if(me)api('/me').then(d=>setMine(d.predictions))},[me,n,S.score.legal]);
  const picked=mine.find(p=>p.game===o.game&&p.innings===o.innings&&p.over===o.over);
  return <><Card title="Call the over before it happens"><p>Innings {o.innings}, over {o.over}. <b className="live">Locks in about {6-S.score.legal%6} balls</b></p>
    {['0-5','6-10','11+'].map(k=><button key={k} disabled={!!picked} className={picked?.bucket===k?'on':''} onClick={()=>run(async()=>{await api(M+'/predictions',{innings:o.innings,over:o.over,bucket:k});setN(n+1)},'Call locked in')}>{k} runs</button>)}
    <p className="m">{me?'Exact call 10 points, next bucket 3.':'Log in to make your call.'}</p></Card>
  <Card title="Leaderboard">{l.length>0&&<div className="podium">{[1,0,2].map(i=><div key={i}>{l[i]?<><Avatar name={l[i].name}/><br/>{l[i].name}<br/><b>{l[i].points} pts</b></>:'Open spot'}</div>)}</div>}
    <Table head={['Rank','Fan','Points','Correct','Accuracy']} rows={l.map(r=>[r.rank,r.name,r.points,r.correct||0,r.accuracy==null?'-':r.accuracy+'%'])} empty="No entries yet. Make the first call."/></Card>
  {me&&mine.filter(p=>p.points===10).slice(0,3).map(p=><button key={p.game+'-'+p.innings+'-'+p.over} onClick={()=>shareCard(p,me.name)}>Save card for over {p.over}</button>)}
  {me&&<Card title="Your calls"><Table head={['Over','Call','Points']} rows={mine.map(p=>[`M${p.game} I${p.innings} O${p.over}`,p.bucket,p.points??'Pending'])}/></Card>}</>}

function Ask({run}){const [q,setQ]=useState(''),[log,setLog]=useState([]);
  const ask=text=>text.trim()&&run(async()=>{const d=await api(M+'/ask',{question:text});setLog(x=>[...x,[text,d.answer]]);setQ('')});
  return <Card title="Your personal cricket expert"><p className="m">Ask anything happening in this match.</p>
    {['Who is the top scorer?','How many runs has the striker scored?','What is the current run rate?','How many wickets have fallen?','How many runs are required?','What happened in the last over?','Who has taken the most wickets?'].map(x=><button key={x} onClick={()=>ask(x)}>{x}</button>)}
    {log.map(([a,b],i)=><p className="in" key={i}><b>{a}</b><br/>{b}</p>)}
    <input value={q} placeholder="Your question, then press Enter" onChange={e=>setQ(e.target.value)} onKeyDown={e=>e.key==='Enter'&&ask(q)}/></Card>}

function Chat({run}){const [list,setList]=useState([]),[text,setText]=useState(''),[online,setOnline]=useState(false),box=useRef();
  const load=useCallback(()=>api(M+'/chat').then(d=>{setList(d.messages||[]);setOnline(true)}).catch(()=>setOnline(false)),[]);
  useEffect(()=>{load();const timer=setInterval(load,3000);return()=>clearInterval(timer)},[load]);
  useEffect(()=>{if(box.current)box.current.scrollTop=box.current.scrollHeight},[list]);
  const send=t=>t.trim()&&run(async()=>{await api(M+'/chat',{text:t});setText('');await load()});
  return <Card title="Fan Zone"><span className={online?'live':'m'}>{online?'● Connected':'Reconnecting…'}</span>
    <div ref={box} style={{height:300,overflowY:'auto'}}>{list.length?list.map(m=><p key={m.id}><Avatar name={m.name}/><b>{m.name}</b> <span className="m">{new Date(Number(m.at)).toLocaleTimeString()}</span><br/>{m.text}</p>):<p className="m">No messages yet. Start the conversation.</p>}</div>
    {['🔥','🏏','❤️','😭','😂','💀'].map(x=><button key={x} aria-label={'Send '+x} onClick={()=>send(x)}>{x}</button>)}
    <input value={text} maxLength={240} placeholder="Say something, then press Enter" onChange={e=>setText(e.target.value)} onKeyDown={e=>e.key==='Enter'&&send(text)}/></Card>}

function Account({me,setMe,run}){const [f,setF]=useState({name:'',email:'',password:''}),[stats,setStats]=useState(null);
  useEffect(()=>{if(me)api('/me').then(d=>setStats(d.stats))},[me]);
  const enter=k=>run(async()=>{const d=await api('/auth/'+k,f);token=d.token;store.set(token);setMe(d.user);if(k==='login'&&d.user?.role!=='admin'&&d.adminCheck){if(!d.adminCheck.emailConfigured)setNote('Admin setup issue: ADMIN_EMAIL is missing in this deployment.');else if(!d.adminCheck.passwordConfigured)setNote('Admin setup issue: ADMIN_PASSWORD is missing in this deployment.');else if(!d.adminCheck.emailMatches)setNote('Admin email mismatch: this deployment is not using the email you entered. Check Preview environment variables and redeploy.');else setNote('Admin email matches. Password may differ in this deployment, or Preview needs a fresh redeploy. Check ADMIN_PASSWORD in Preview.');}},'Welcome to the stadium');
  if(me)return <Card title={me.name}><Avatar name={me.name}/><p>{stats?`Rank ${stats.rank}, ${stats.points} points, ${stats.accuracy??0}% accuracy`:'No points yet.'}</p>
    <p>{stats?.correct>0&&'🏅 First correct call '}{stats?.points>=50&&'🏆 50-point club'}</p><button onClick={()=>{token=null;store.set();setMe(null)}}>Log out</button></Card>;
  return <Card title="Log in or sign up">{[['name','Full name (sign up only)','text'],['email','Email','email'],['password','Password, 8+ characters','password']].map(([k,p,t])=><input key={k} type={t} placeholder={p} value={f[k]} onChange={e=>setF({...f,[k]:e.target.value})}/>)}
    <button className="go" onClick={()=>enter('login')}>Log in</button> <button onClick={()=>enter('signup')}>Sign up</button></Card>}

function Admin({run,onBall,status='LIVE'}){const [matchStatus,setMatchStatus]=useState(status);const control=next=>run(async()=>{const d=await api(M+'/control',{status:next});setMatchStatus(d.status.toUpperCase())},next==='paused'?'Match paused':'Match resumed');const [lastBall,setLastBall]=useState(null),[batch,setBatch]=useState(false),[progress,setProgress]=useState(0);
  const bowl=(outcome)=>run(async()=>{const d=await api(M+'/simulate',outcome?{outcome}:{});setLastBall(d.ball);onBall?.(d.ball)},'Delivery saved. Scorecard updated.');
  const bowlTwoOvers=()=>run(async()=>{setBatch(true);setProgress(0);let saved=0;try{for(let i=0;i<12;i++){const d=await api(M+'/simulate',{});setLastBall(d.ball);onBall?.(d.ball);saved++;setProgress(saved);} }finally{setBatch(false);} },'12 deliveries saved. Scorecard updated.');
  const controls=[['0','dot'],['1','1'],['2','2'],['3','3'],['4','4'],['6','6'],['Wide','wide'],['No Ball','no-ball'],['Wicket','wicket']];
  return <Card title="Demo match simulator">
    <p className="m">Admin-only controls. Every delivery is saved in Neon and reflected in the live scorecard.</p>
    <p>Match status: <b className={matchStatus==='PAUSED'?'m':'live'}>{matchStatus}</b></p>
    <button disabled={batch||matchStatus==='LIVE'} onClick={()=>control('live')}>Start / Resume match</button>
    <button disabled={batch||matchStatus==='PAUSED'} onClick={()=>control('paused')}>Pause match</button>
    <h4>Manual delivery</h4>
    <div className="actions">{controls.map(([label,value])=><button key={value} disabled={batch} className={value==='wicket'?'danger':''} onClick={()=>bowl(value)}>{label}</button>)}</div>
    <h4>Automatic simulation</h4>
    <button className="go" disabled={batch} onClick={()=>bowl()}>Bowl one random ball</button>
    <button disabled={batch} onClick={bowlTwoOvers}>{batch?'Simulating…':'Bowl 12 random balls (2 overs)'}</button>
    {batch&&<p className="live">Saved {progress}/12 deliveries…</p>}
    {lastBall&&<p className="in"><b>Latest:</b> {lastBall.over}.{lastBall.ball} · {lastBall.wicket?'WICKET':lastBall.type==='wd'?'WIDE':lastBall.type==='nb'?'NO BALL':lastBall.total+' run(s)'} · {lastBall.commentary}</p>}
  </Card>;
}

function LiveScoreboard(){
  const [data,setData]=useState(null),[error,setError]=useState(''),[checkedAt,setCheckedAt]=useState(null),[loading,setLoading]=useState(true);
  const load=useCallback(()=>api('/matches?source=live').then(d=>{setData(d);setError('');setCheckedAt(Date.now())}).catch(e=>setError(e.message)).finally(()=>setLoading(false)),[]);
  useEffect(()=>{load();const timer=setInterval(load,60000);return()=>clearInterval(timer)},[load]);
  const matches=data?.matches||[];
  const match=matches.find(m=>m.matchStarted&&!m.matchEnded)||matches.find(m=>!m.matchEnded)||matches[0];
  return <Card title="Live cricket scoreboard" className="hero">
    <div className="live">● REAL CRICKET DATA</div>
    {loading&&!data&&<p className="m">Loading live scores…</p>}
    {error&&!data&&<p className="m">Live scores unavailable: {error}</p>}
    {data&&!data.configured&&<p className="m">CricketData API key is not available in this deployment. Check the Preview environment variable and redeploy.</p>}
    {data?.configured&&!match&&<><h2>No current matches</h2><p className="m">The provider is not reporting a live or upcoming match right now.</p></>}
    {match&&<>
      <p className="m">{[match.matchType?.toUpperCase(),match.venue,match.date].filter(Boolean).join(' · ')}</p>
      <h2>{match.name}</h2>
      <p className="live">{match.matchEnded?'COMPLETED':match.matchStarted?'● LIVE':'UPCOMING'}</p>
      {match.score?.length?match.score.map((s,i)=><div key={i} className="in">
        <b>{s.inning||('Innings '+(i+1))}</b><br/>
        <span className="big">{s.runs}/{s.wickets}</span> <span className="m">({s.overs} overs)</span>
      </div>):<p className="m">Score not available yet.</p>}
      <p>{match.status}</p>
      {matches.length>1&&<p className="m">{matches.length} current matches available. Open Live Cricket for all matches.</p>}
    </>}
    <p className="m">Auto-checks every 60 seconds. Provider live data refreshes at most every 20 minutes to stay within the free API quota.</p>
    {checkedAt&&<p className="m">Last checked: {new Date(checkedAt).toLocaleTimeString()} {data?.cached?'· provider cache':''}</p>}
    <button onClick={()=>{setLoading(true);load()}}>Refresh score</button>
  </Card>;
}



function LiveMatches(){
  const [schedule,setSchedule]=useState(null),[liveData,setLiveData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  const [filter,setFilter]=useState('upcoming'),[selected,setSelected]=useState(null),[scorecard,setScorecard]=useState(null),[scoreError,setScoreError]=useState(''),[scoreLoading,setScoreLoading]=useState(false);
  const load=useCallback(async()=>{
    const results=await Promise.allSettled([api('/matches?source=schedule'),api('/matches?source=live')]);
    if(results[0].status==='fulfilled')setSchedule(results[0].value);
    if(results[1].status==='fulfilled')setLiveData(results[1].value);
    const failures=results.filter(x=>x.status==='rejected');
    setError(results[0].status==='rejected'?(results[0].reason?.message||'Worldwide fixture feed unavailable'):results[1].status==='rejected'?(results[1].reason?.message||'Live score feed unavailable'):'');
    setLoading(false);
  },[]);
  useEffect(()=>{load();const timer=setInterval(load,60000);return()=>clearInterval(timer)},[load]);
  const scheduled=schedule?.matches||[];
  const liveFeed=liveData?.matches||[];
  const liveById=new Map(liveFeed.map(m=>[m.id,m]));
  const classify=m=>{
    const labels=[m.name,...(m.teams||[])].join(' ').toLowerCase();
    return {...m,
      gender:m.gender||(/women|women's|womens|ladies|female/.test(labels)?'women':'men'),
      formatGroup:m.formatGroup||(/t20|twenty20|t20i/i.test(String(m.matchType||'')+' '+String(m.name||''))?'t20':String(m.matchType||'other').toLowerCase())
    };
  };
  const merged=scheduled.map(m=>{
    const current=liveById.get(m.id);
    const item=current?{...m,...current,category:current.matchEnded?'completed':current.matchStarted?'live':m.category}:m;
    return classify(item);
  });
  const scheduledIds=new Set(scheduled.map(m=>m.id));
  const extraLive=liveFeed.filter(m=>m.id&&!scheduledIds.has(m.id)).map(m=>classify({...m,category:m.matchEnded?'completed':m.matchStarted?'live':'upcoming'}));
  const matches=[...merged,...extraLive].sort((a,b)=>{
    const order={live:0,upcoming:1,completed:2};
    if(order[a.category]!==order[b.category])return order[a.category]-order[b.category];
    const ta=Date.parse(a.dateTimeGMT||a.date||'')||0,tb=Date.parse(b.dateTimeGMT||b.date||'')||0;
    return a.category==='upcoming'?ta-tb:tb-ta;
  });
  const live=matches.filter(m=>m.category==='live');
  const upcoming=matches.filter(m=>m.category==='upcoming');
  const completed=matches.filter(m=>m.category==='completed');
  const womensT20=matches.filter(m=>m.gender==='women'&&m.formatGroup==='t20');
  const mensT20=matches.filter(m=>m.gender==='men'&&m.formatGroup==='t20');
  const visible=filter==='live'?live:filter==='upcoming'?upcoming:filter==='completed'?completed:filter==='womensT20'?womensT20:filter==='mensT20'?mensT20:matches;
  const formatTime=value=>{
    if(!value)return 'Time not announced';
    const date=new Date(value);
    if(Number.isNaN(date.getTime()))return value;
    return new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',weekday:'short',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true}).format(date)+' IST';
  };
  const openScorecard=async match=>{
    setSelected(match);setScorecard(null);setScoreError('');setScoreLoading(true);
    try{const d=await api('/matches?source=scorecard&id='+encodeURIComponent(match.id));setScorecard(d.scorecard||null);}
    catch(e){setScoreError(e.message||'Detailed scorecard is not available for this match.');}
    finally{setScoreLoading(false);}
  };
  const innings=Array.isArray(scorecard?.scorecard)?scorecard.scorecard:Array.isArray(scorecard?.innings)?scorecard.innings:[];
  return <Card title="LIVE NOW · Worldwide cricket">
    <p className="m">Worldwide men's and women's fixtures, with dedicated Men's T20 and Women's T20 filters. Live scores and fixture dates come from the cricket data provider. Times are shown in India Standard Time (IST).</p>
    {loading&&!schedule&&<p className="m">Loading global fixtures and live scores…</p>}
    {error&&!schedule&&<p className="m">Match feed unavailable: {error}</p>}
    {<>
      <div className="actions" style={{marginBottom:12}}>
        <button className={filter==='upcoming'?'on':''} onClick={()=>{setFilter('upcoming');setSelected(null)}}>Upcoming ({upcoming.length})</button>
        <button className={filter==='live'?'on':''} onClick={()=>{setFilter('live');setSelected(null)}}>🔴 LIVE ({live.length})</button>
        <button className={filter==='mensT20'?'on':''} onClick={()=>{setFilter('mensT20');setSelected(null)}}>Men's T20 ({mensT20.length})</button>
        <button className={filter==='womensT20'?'on':''} onClick={()=>{setFilter('womensT20');setSelected(null)}}>Women's T20 ({womensT20.length})</button>
        <button className={filter==='completed'?'on':''} onClick={()=>{setFilter('completed');setSelected(null)}}>Completed ({completed.length})</button>
        <button className={filter==='all'?'on':''} onClick={()=>{setFilter('all');setSelected(null)}}>All ({matches.length})</button>
      </div>
      {schedule&&<p className="m">{schedule.cached?'Saved fixture calendar':'Fixture calendar'} · {schedule.loadedRows||matches.length} fixtures loaded {schedule.stale?'· Showing last saved schedule':''}</p>}
      {schedule?.warning&&<p className="m">{schedule.warning}</p>}
      {filter==='live'&&!live.length&&<p className="m">No matches are currently marked LIVE by the provider. Check Upcoming for the next scheduled games. No artificial live scores are displayed.</p>}
      {filter==='mensT20'&&!mensT20.length&&<p className="m">No men's T20 fixtures were returned in the current provider feed.</p>}
      {filter==='womensT20'&&!womensT20.length&&<p className="m">No women's T20 fixtures were returned in the current provider feed.</p>}
      {filter==='upcoming'&&!upcoming.length&&<p className="m">No upcoming fixtures were returned in the provider's current coverage window. The fixture feed is checked automatically; CricketData generally lists upcoming matches 1–2 weeks ahead.</p>}
      {filter==='completed'&&!completed.length&&<p className="m">No completed matches are present in the loaded fixture pages.</p>}
      {visible.map(match=><article className="card" key={match.id}>
        <div className={match.category==='live'?'live':'m'}>● {match.category==='live'?'LIVE NOW':match.category==='completed'?'COMPLETED':'UPCOMING'} {match.fantasyEnabled?'· FULL SCORECARD':''}</div>
        <h3>{match.name}</h3>
        <p className="m">{[match.gender==='women'?'WOMEN':'MEN',match.matchType?.toUpperCase(),match.venue].filter(Boolean).join(' · ')}</p>
        <p><b>{match.category==='upcoming'?'Scheduled start: ':'Match date: '}</b>{formatTime(match.dateTimeGMT||match.date)}</p>
        {match.score?.length?match.score.map((s,i)=><p key={i}><b>{s.inning||('Innings '+(i+1))}</b><br/><span className="big" style={{fontSize:34}}>{s.runs}/{s.wickets}</span> <span className="m">({s.overs} overs)</span></p>):null}
        <p>{match.status}</p>
        <button onClick={()=>openScorecard(match)}>View detailed scorecard</button>
        {selected?.id===match.id&&<div className="card">
          <h3>Scorecard · {match.name}</h3>
          {scoreLoading&&<p className="m">Loading batting and bowling details…</p>}
          {scoreError&&<p className="m">{scoreError}</p>}
          {scorecard&&innings.map((inn,i)=><div key={i}>
            <h4>{inn.inning||inn.name||('Innings '+(i+1))} {inn.runs!=null?inn.runs+'/'+(inn.wickets??0)+' ('+(inn.overs??'')+' ov)':''}</h4>
            {Array.isArray(inn.batting)&&<><b>Batting</b><Table head={['Batter','R','B','4s','6s','SR']} rows={inn.batting.map(p=>[p.batsman?.name||p.batter?.name||p.name||p.batsman||p.batter||'-',p.r??p.runs??0,p.b??p.balls??0,p['4s']??p.fours??0,p['6s']??p.sixes??0,p.sr??p.strikeRate??'-'])}/></>}
            {Array.isArray(inn.bowling)&&<><b>Bowling</b><Table head={['Bowler','O','M','R','W','Econ']} rows={inn.bowling.map(p=>[p.bowler?.name||p.name||p.bowler||'-',p.o??p.overs??0,p.m??p.maidens??0,p.r??p.runs??0,p.w??p.wickets??0,p.eco??p.economy??'-'])}/></>}
          </div>)}
          {scorecard&&!innings.length&&<p className="m">Detailed innings data was not supplied by the provider for this match.</p>}
        </div>}
      </article>)}
      <p className="m">{schedule?.coverageNote}</p>
    </>}
    {schedule&&!schedule.configured&&<p>Configure CRICKETDATA_API_KEY in Vercel to enable real fixtures.</p>}{!schedule&&error&&<p className="m">Fixture feed error: {error}. Tabs remain available, but live fixture data could not be loaded.</p>}
    <button onClick={()=>{setLoading(true);load()}}>Refresh worldwide timetable</button>
  </Card>;
}
function Players(){const d=useLoad(M+'/players',true);return <Card title="Player statistics"><Table head={['Player','Runs','Balls','4s','6s','Wkts','SR','Econ']} rows={(d?.players||[]).map(p=>[p.name,p.runs,p.balls,p.fours,p.sixes,p.wickets,p.strikeRate,p.economy])} empty="Player statistics will appear after deliveries are recorded."/></Card>}
function History(){const d=useLoad(M+'/history',true);return <Card title="Completed match history"><Table head={['Match','India','Australia','Result']} rows={(d?.history||[]).map(g=>[g.game,g.first,g.second,g.result])} empty="Completed matches will appear here."/></Card>}

function App(){
  const [S,setS]=useState(null),[feed,setFeed]=useState([]),[tab,setTab]=useState('Overview'),[me,setMe]=useState(null),[note,setNote]=useState(''),[flash,setFlash]=useState(null),[cheers,setCheers]=useState([]),[up,setUp]=useState(false),last=useRef(0),busy=useRef(false);
  const run=async(fn,ok)=>{try{await fn();setNote(ok||'')}catch(e){setNote(e.message)}setTimeout(()=>setNote(''),3000)};
  const refresh=useCallback(()=>{if(busy.current)return;busy.current=true;api('/matches').then(d=>setS(d.matches[0])).catch(()=>{}).finally(()=>busy.current=false)},[]);
  useEffect(()=>{refresh();if(token)api('/me').then(d=>setMe(d.user)).catch(()=>{token=null;store.set()})},[]);
  // Vercel serverless uses database polling instead of persistent WebSockets for match updates.
  useEffect(()=>{let active=true;const sync=async()=>{try{refresh();const cursor=last.current;const d=await api(M+'/balls?since='+cursor);if(!active)return;setUp(true);const fresh=(d.balls||[]).filter(b=>b.seq>cursor);if(fresh.length){last.current=fresh[fresh.length-1].seq;setFeed(f=>[...f,...fresh].slice(-60));const latest=fresh[fresh.length-1];if(latest.wicket||latest.runs>=4){setFlash(latest);setTimeout(()=>setFlash(x=>x===latest?null:x),1600);}}}catch{if(active)setUp(false)}};sync();const timer=setInterval(sync,2500);return()=>{active=false;clearInterval(timer)}},[refresh]);
  const tabs=['Overview','LIVE NOW','Scorecard','Commentary','Predictions','Players','History','Ask the Match','Friends','Admin'];
  return <><header><b className="logo">🏏 Krikbuzz Live</b><button onClick={()=>setTab('Account')}>{me?me.name:'Log in'}</button></header><main>
    <h1>Cricket is more than a game.</h1><p className="m">Every delivery tells a story. Every fan has a voice.</p>
    {!up&&<p className="live">Reconnecting to the match…</p>}
    {!S?(tab==='Account'?<div className="grid"><section><Account me={me} setMe={setMe} run={run}/></section></div>:<Card className="hero">Loading the scoreboard…</Card>):<><LiveScoreboard/><Stadium ball={feed.at(-1)} cheers={cheers}/><div className="card">{['🔥','👏','🥁','📣'].map(e=><button key={e} aria-label={'Cheer '+e} onClick={()=>run(()=>api(M+'/cheer',{emoji:e}))}>{e}</button>)} <span className="m">Cheer to raise the noise</span></div><Voice ball={feed.at(-1)}/><QuickCall api={api} run={run} seq={feed.at(-1)?.seq}/><nav>{tabs.map(t=><button key={t} className={t===tab?'on':''} onClick={()=>setTab(t)}>{t}</button>)}</nav>
    <div className="grid"><section>
      {tab==='Overview'&&<><Momentum S={S} feed={feed} api={api}/><Overview S={S} feed={feed}/></>}
      {tab==='LIVE NOW'&&<LiveMatches/>}
      {tab==='Friends'&&<Rooms api={api} run={run} me={me} token={token}/>}
      {tab==='Scorecard'&&<>{S.first&&<Innings c={S.first}/>}<Innings c={S.score}/></>}
      {tab==='Commentary'&&<Commentary feed={feed} n={60}/>}
      {tab==='Predictions'&&<Predictions S={S} me={me} run={run}/>}
      {tab==='Players'&&<Players/>}
      {tab==='History'&&<History/>}
      {tab==='Ask the Match'&&<Ask run={run}/>}
      {tab==='Account'&&<Account me={me} setMe={setMe} run={run}/>}
      {tab==='Admin'&&(me?.role==='admin'?<Admin run={run} status={S.status} onBall={b=>{last.current=Math.max(last.current,b.seq||0);setFeed(f=>[...f,b].slice(-60));refresh()}}/>:<Card title="Admin access"><p className="m">Current account role: {me?.role||'not logged in'}. Admin controls appear after signing in with the account configured by the ADMIN_EMAIL and ADMIN_PASSWORD environment variables. The server verifies these credentials and grants the admin role only when both match.</p>{!me&&<button className="go" onClick={()=>setTab('Account')}>Open login</button>}</Card>)}
    </section><aside><Chat run={run}/></aside></div></>}</main>
    {flash&&<div key={flash.seq} className={'flash '+(flash.wicket?'W':'n'+flash.runs)}>{flash.wicket?'WICKET!':flash.runs===6?'SIX!':'FOUR!'}</div>}
    <div id="toast" role="status">{note}</div></>;
}
createRoot(document.getElementById('root')).render(<App/>);
