import { createServer } from 'node:http';
import { newPlan,hashPlan } from './core.mjs';
export function createLocalApi({host='127.0.0.1',port=8786,onTask}) {
 return createServer(async(req,res)=>{
  const reply=(status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
  if(req.method==='GET'&&req.url==='/health')return reply(200,{ok:true,mode:'LOCAL_ONLY'});
  if(req.method!=='POST'||req.url!=='/api/task')return reply(404,{error:'NOT_FOUND'});
  try{let raw='';for await(const c of req){raw+=c;if(raw.length>16000)throw Error('BODY_TOO_LARGE');}
    const p=JSON.parse(raw);const plan=newPlan(p);await onTask?.(plan);reply(200,{plan,planHash:hashPlan(plan),status:'AWAITING_DEVICE_APPROVAL'});
  }catch(e){reply(400,{error:e.message});}
 }).listen(port,host);
}
