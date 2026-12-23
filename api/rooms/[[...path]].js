import crypto from 'node:crypto';
import { getSql, sendError } from '../_lib/db.js';
import { requireUser } from '../_lib/auth.js';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  const path=Array.isArray(req.query.path)?req.query.path:[];
  const code=String(path[0]||'').trim().toUpperCase();
  const isChat=path.length===2&&path[1]==='chat';
  const user=await requireUser(req,res);
  if(!user) return;
  try {
    const sql=getSql();
    if(!isChat&&path.length===0&&req.method==='POST'){
      let roomCode=String(req.body?.code||'').trim().toUpperCase();
      if(!roomCode){
        roomCode=crypto.randomBytes(4).toString('hex').toUpperCase();
        await sql`INSERT INTO public.rooms(code,uid) VALUES (${roomCode},${String(user.id)}) ON CONFLICT (code,uid) DO NOTHING`;
      }else{
        const exists=await sql`SELECT 1 FROM public.rooms WHERE code=${roomCode} LIMIT 1`;
        if(!exists.length)return res.status(404).json({error:'No room with that code'});
        await sql`INSERT INTO public.rooms(code,uid) VALUES (${roomCode},${String(user.id)}) ON CONFLICT (code,uid) DO NOTHING`;
      }
      const members=await sql`
        SELECT u.id,u.name,COALESCE(SUM(p.points),0)::int AS points
        FROM public.rooms r JOIN public.users u ON u.id=r.uid
        LEFT JOIN public.preds p ON p.uid=u.id WHERE r.code=${roomCode}
        GROUP BY u.id,u.name ORDER BY points DESC,u.name ASC
      `;
      return res.status(200).json({code:roomCode,members:members.map(m=>({id:String(m.id),name:m.name,points:Number(m.points)}))});
    }
    if(isChat){
      const membership=await sql`SELECT 1 FROM public.rooms WHERE code=${code} AND uid=${String(user.id)} LIMIT 1`;
      if(!membership.length)return res.status(403).json({error:'Join this room first'});
      if(req.method==='GET'){
        const rows=await sql`SELECT id,name,text,at FROM public.rchat WHERE code=${code} ORDER BY id DESC LIMIT 50`;
        return res.status(200).json({messages:rows.reverse()});
      }
      if(req.method==='POST'){
        const message=String(req.body?.text||'').trim();
        if(!message||message.length>240)return res.status(400).json({error:'Message must be 1-240 characters'});
        const at=Date.now();
        const rows=await sql`INSERT INTO public.rchat(code,name,text,at) VALUES (${code},${user.name},${message},${at}) RETURNING id,name,text,at`;
        return res.status(201).json({message:rows[0]});
      }
    }
    return res.status(404).json({error:'Room route not found'});
  }catch(error){return sendError(res,error);}
}
