import {useState,useEffect} from 'react';
export function Stadium({ball,cheers}){
  const kind=!ball?'':ball.wicket?'w':ball.runs===6?'six':ball.runs===4?'four':'';
  const noise=Math.min(100,cheers.length*10+(kind?40:8));
  const end=ball?[200+Math.cos(ball.seq*2.4)*[20,60,100,120,180,0,200][ball.runs],115+Math.sin(ball.seq*2.4)*[10,30,50,60,85,0,100][ball.runs]]:[200,115];
  return <div className={'card stadium '+kind}><svg viewBox="0 0 400 230" role="img" aria-label="Live stadium">
    <ellipse cx="200" cy="115" rx="196" ry="108" fill="#101722"/>
    {Array.from({length:90},(_,i)=><circle key={i} className="fan" style={{animationDelay:(i%9)/10+'s'}} cx={200+Math.cos(i*.0698)*(i%2?183:171)} cy={115+Math.sin(i*.0698)*(i%2?99:91)} r="3" fill={['#B6FF3B','#FFB547','#5aa2ff','#8E9BAE'][i%4]}/>)}
    <ellipse cx="200" cy="115" rx="156" ry="80" fill="#1d5a32" stroke="#fff" strokeWidth="2"/><ellipse cx="200" cy="115" rx="80" ry="45" fill="none" stroke="#fff5" strokeDasharray="5"/>
    <rect x="188" y="88" width="24" height="54" fill="#d8b77a"/>
    {[[18,18],[382,18],[18,212],[382,212]].map(([x,y])=><circle key={x+'-'+y} className="lamp" cx={x} cy={y} r="10"/>)}
    {ball&&<circle key={ball.seq} r="6" fill="#FF4D5A" stroke="#fff" cx="200" cy="100"><animate attributeName="cx" from="200" to={end[0]} dur=".9s" fill="freeze"/><animate attributeName="cy" from="100" to={end[1]} dur=".9s" fill="freeze"/></circle>}
  </svg><p>Crowd noise</p><div className="meter"><i style={{width:noise+'%'}}/></div></div>;
}
const LINES={
  'en-IN':b=>b.wicket?`Wicket! ${b.batter} is out.`:`${b.batter} hits ${b.runs===6?'a six':'a four'}!`,
  'hi-IN':b=>b.wicket?`आउट! ${b.batter} पवेलियन लौट रहे हैं।`:`${b.batter} का शानदार ${b.runs===6?'छक्का':'चौका'}!`,
  'gu-IN':b=>b.wicket?`આઉટ! ${b.batter} ની વિકેટ પડી.`:`${b.batter} નો જોરદાર ${b.runs===6?'છગ્ગો':'ચોગ્ગો'}!`,
  hinglish:b=>b.wicket?`Out ho gaye ${b.batter}! Bada jhatka!`:`${b.batter} ka zabardast ${b.runs===6?'chhakka':'chauka'}!`};
export function Voice({ball}){
  const [lang,setLang]=useState('en-IN'),[on,setOn]=useState(false);
  const big=ball&&(ball.wicket||ball.runs===4||ball.runs===6),line=big?LINES[lang](ball):'';
  useEffect(()=>{if(on&&line&&window.speechSynthesis){const u=new SpeechSynthesisUtterance(line);u.lang=lang==='hinglish'?'en-IN':lang;speechSynthesis.cancel();speechSynthesis.speak(u)}},[ball?.seq,on,lang]);
  return <div className="card"><select value={lang} onChange={e=>setLang(e.target.value)} aria-label="Commentary language"><option value="en-IN">English</option><option value="hi-IN">हिन्दी</option><option value="gu-IN">ગુજરાતી</option><option value="hinglish">Hinglish</option></select> <button className={on?'on':''} onClick={()=>setOn(!on)}>{on?'Voice on':'Turn voice on'}</button> <span>{line}</span></div>;
}
export function Momentum({S,feed,api}){
  const [balls,setBalls]=useState([]),[pick,setPick]=useState(null);
  const seq=feed.at(-1)?.seq||0;
  useEffect(()=>{api('/matches/demo/balls?since='+Math.max(0,seq-300)).then(d=>setBalls(d.balls))},[S.score.overs]);
  const overs={};for(const b of balls)if(b.game===S.game)(overs[`${b.innings}-${b.over}`]||=[]).push(b);
  return <div className="card"><h3>Momentum</h3><p className="m">Up means the batting side won the over. Tap a bar to replay it.</p>
    <div className="momentum">{Object.entries(overs).map(([k,list])=>{const v=list.reduce((t,b)=>t+b.total-(b.wicket?8:0),0)-7;return <button key={k} aria-label={'Innings and over '+k} onClick={()=>setPick(k)}><i className={v<0?'down':''} style={{height:Math.min(48,Math.abs(v)*4+3),[v<0?'top':'bottom']:'50%'}}/></button>})}</div>
    {overs[pick]?.map(b=><p key={b.seq}><b>{b.over}.{b.ball}</b> {b.commentary}</p>)}</div>;
}
export function QuickCall({api,run,seq}){
  const [d,setD]=useState(null),[sent,setSent]=useState('');
  useEffect(()=>{setSent('');api('/matches/demo/nextball').then(setD).catch(()=>{})},[seq]);
  return <div className="card"><h3>Next ball</h3>{['dot','run','boundary','wicket'].map(c=><button key={c} disabled={!!sent} className={sent===c?'on':''} onClick={()=>run(async()=>{await api('/matches/demo/nextball',{call:c});setSent(c)})}>{c}</button>)}
    <p className="m">{d?`Streak ${d.streak}${d.last?`. Last call: ${d.last}`:''}`:'Log in to build a streak.'}</p></div>;
}
export function Rooms({api,run,me,token}){
  const [code,setCode]=useState(()=>new URLSearchParams(location.search).get('room')||''),[room,setRoom]=useState(null);
  const open=c=>run(async()=>{const r=await api('/rooms',{code:c});setRoom(r);setCode(r.code)});
  return <div className="card"><h3>Friend rooms</h3>{!me?<p className="m">Log in to create or join a room.</p>:<><input value={code} placeholder="Room code" onChange={e=>setCode(e.target.value.toUpperCase())}/><button onClick={()=>code&&open(code)}>Join or refresh</button> <button onClick={()=>open('')}>Create room</button></>}
    {room&&<><p>Invite link: <b>{location.origin}/?room={room.code}</b></p>{room.members.map((m,i)=><p key={m.id}>{i+1}. {m.name}, {m.points} points</p>)}<RoomChat api={api} code={room.code} token={token}/></>}</div>;
}
export function shareCard(p,name){
  const c=document.createElement('canvas');c.width=c.height=1080;const x=c.getContext('2d');
  x.fillStyle='#080B12';x.fillRect(0,0,1080,1080);x.strokeStyle='#B6FF3B';x.lineWidth=16;x.strokeRect(40,40,1000,1000);x.textAlign='center';
  [['I CALLED IT!',130,'#B6FF3B',300],[name,64,'#F5F7FA',480],[`Over ${p.over}, innings ${p.innings}: ${p.bucket} runs`,52,'#FFB547',610],['+10 points',80,'#F5F7FA',760],['Krikbuzz Live (simulated match)',36,'#8E9BAE',940]].forEach(([t,s,f,y])=>{x.font=`bold ${s}px sans-serif`;x.fillStyle=f;x.fillText(t,540,y,940)});
  const a=document.createElement('a');a.href=c.toDataURL();a.download='i-called-it.png';a.click();
}
export function RoomChat({api,code,token}){
  const [list,setList]=useState([]),[text,setText]=useState(''),[err,setErr]=useState('');
  useEffect(()=>{let ws,timer,dead=false;
    const add=m=>setList(x=>[...x.filter(y=>y.id!==m.id),...[m]].sort((a,b)=>a.id-b.id).slice(-50));
    const connect=()=>{ws=new WebSocket(location.origin.replace('http','ws')+'/room');
      ws.onopen=()=>ws.send(JSON.stringify({token,room:code}));
      ws.onmessage=e=>{const m=JSON.parse(e.data);m.type==='joined'?api(`/rooms/${code}/chat`).then(d=>d.messages.forEach(add)):add(m)};
      ws.onclose=()=>{if(!dead)timer=setTimeout(connect,1500)}};
    setList([]);connect();return()=>{dead=true;clearTimeout(timer);ws.close()}},[code]);
  const send=()=>text.trim()&&api(`/rooms/${code}/chat`,{text}).then(()=>{setText('');setErr('')}).catch(e=>setErr(e.message));
  return <><h3>Private chat</h3><div style={{maxHeight:240,overflowY:'auto',display:'flex',flexDirection:'column-reverse'}}><div>{list.map(m=><p key={m.id}><b>{m.name}</b><br/>{m.text}</p>)}</div></div>
    <input value={text} maxLength={240} placeholder="Message your room" onChange={e=>setText(e.target.value)} onKeyDown={e=>e.key==='Enter'&&send()}/><p className="live">{err}</p></>;
}
export function Portrait({name,team}){
  return <svg width="56" height="64" viewBox="0 0 56 64" role="img" aria-label={name}><circle cx="28" cy="20" r="13" fill="#c68d63"/><path d="M14 18a14 13 0 0 1 28 0z" fill={team==='India'?'#1e5fd0':'#e8b800'}/><path d="M4 64q0-28 24-28t24 28z" fill={team==='India'?'#1e5fd0':'#e8b800'}/><text x="28" y="56" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">{name.split(' ').map(w=>w[0]).join('')}</text></svg>;
}
export const Upcoming=({n})=><div className="card"><h3>Upcoming matches</h3>{[1,2,3].map(i=><p key={i}>Match {n+i}: India vs Australia <span className="m">simulated, {i===1?'starts after this one':'later in the series'}</span></p>)}</div>;
