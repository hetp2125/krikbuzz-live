// usage: node load.js [url] [clients] [seconds]
const WebSocket=require('ws');
const [url='ws://localhost:3000',N=50,secs=20]=process.argv.slice(2),lag=[],seen=[];
let gaps=0;
for(let i=0;i<N;i++){const w=new WebSocket(url+'/ws?matchId=demo');seen.push(w);let last=0;
  w.on('message',m=>{const b=JSON.parse(m);if(last&&b.seq!==last+1)gaps++;last=b.seq;lag.push(Date.now()-Date.parse(b.timestamp))})}
setTimeout(()=>{lag.sort((a,b)=>a-b);console.log({clients:+N,open:seen.filter(w=>w.readyState===1).length,messages:lag.length,p95ms:lag[lag.length*.95|0],maxms:lag.at(-1),gaps});seen.forEach(w=>w.close())},secs*1000);
