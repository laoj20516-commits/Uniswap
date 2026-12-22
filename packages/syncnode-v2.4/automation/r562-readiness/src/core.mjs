import {createHash,randomUUID} from 'node:crypto';
import {appendFileSync,readFileSync,mkdirSync,openSync,closeSync,unlinkSync,fsyncSync} from 'node:fs';
import {join} from 'node:path';
export function store(dir){
 mkdirSync(dir,{recursive:true,mode:0o700}); const path=join(dir,'audit.jsonl'), lock=join(dir,'instance.lock');
 const fd=openSync(lock,'wx',0o600); closeSync(fd);
 let rows=[]; const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
 try {let raw='';try{raw=readFileSync(path,'utf8')}catch(e){if(e.code!=='ENOENT')throw e} for(const line of raw.split('\n').filter(Boolean)){const r=JSON.parse(line),{hash:h,...body}=r;if(h!==hash(body)||body.previous!==(rows.at(-1)?.hash??null)||body.seq!==rows.length+1)throw Error('AUDIT_INVALID');rows.push(r)}}catch(e){unlinkSync(lock);throw e}
 function add(event,data={}){const body={seq:rows.length+1,time:new Date().toISOString(),event,data,previous:rows.at(-1)?.hash??null};const r={...body,hash:hash(body)};const f=openSync(path,'a',0o600);try{appendFileSync(f,JSON.stringify(r)+'\n');fsyncSync(f)}finally{closeSync(f)}rows.push(r);return r}
 return {add,rows:()=>structuredClone(rows),close:()=>unlinkSync(lock)};
}
export function plan(input){if(!input||Object.keys(input).some(k=>!['amount','network','mode'].includes(k))||input.network!=='nile'||input.mode!=='SIMULATION'||typeof input.amount!=='string'||!/^\d{1,7}$/.test(input.amount)||BigInt(input.amount)<1n||BigInt(input.amount)>1000000n)throw Error('PLAN_REJECTED');return {id:randomUUID(),network:'nile',mode:'SIMULATION',amount:BigInt(input.amount).toString()}}
export function engine(db){let stopped=db.rows().filter(r=>['STOP','RESUME'].includes(r.event)).at(-1)?.event==='STOP'; const pending=new Map();for(const r of db.rows()){if(r.event==='PLAN')pending.set(r.data.id,r.data);if(r.event==='SIMULATED')pending.delete(r.data.id)}return {status:()=>({network:'nile',mode:'SIMULATION',broadcastEnabled:false,productionE2ESuccess:false,stopped,pending:pending.size}),create(input){if(stopped)throw Error('STOPPED');const p=plan(input);db.add('PLAN',p);pending.set(p.id,p);return p},run(id){if(stopped)throw Error('STOPPED');const p=pending.get(id);if(!p)throw Error('UNKNOWN_OR_CONSUMED');const r=db.add('SIMULATED',{id,amount:p.amount,stages:['MOCK_APPROVE','MOCK_ALLOWANCE','MOCK_RECEIPT'],realTransaction:false});pending.delete(id);return r},stop(){db.add('STOP');stopped=true},resume(){db.add('RESUME');stopped=false}}}
