// Explicit opt-in automatic signing, not a WebAuthn ceremony and never a broadcaster.
// Reservations are durable BEFORE signing; failed/unknown outcomes consume budget.
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {agentFail,normalizeAgentOrigin,agentDigest} from './local-wallet-agent-core.mjs';
import {addressBytes,defaultAcl} from './local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from './local-wallet-setup-vault.mjs';

const fail=message=>agentFail('AUTO_EXECUTION',message);
const hex=value=>addressBytes(value).toString('hex').toLowerCase();
const positive=value=>{if(typeof value!=='string'||!/^([1-9][0-9]{0,29})$/.test(value))fail('额度必须是正整数最小单位字符串');return value;};
export function executionRegistryPin(registry){
 if(!registry)fail('自动执行必须固定链上授权');
 return agentDigest(JSON.stringify([registry.registryHex41,registry.runtimeHash,registry.controllerHex41,registry.agentId,String(registry.grantId)]));
}
export function normalizeExecutionPolicy(raw,{now=Date.now(),existing=false}={}){
 if(!raw||raw.version!==1||raw.chainId!==3448148188)fail('自动执行仅支持 Nile');
 const ownerHex41=hex(raw.ownerHex41),recipientHex41=hex(raw.recipientHex41),tokenHex41=hex(raw.tokenHex41);
 if(tokenHex41!=='41eca9bc828a3005b9a3b909f2cc5c2a54794de05f'||recipientHex41===ownerHex41||/^410{40}$/.test(recipientHex41))fail('只允许固定收款人的 Nile USDT 转账');
 const siteOrigin=normalizeAgentOrigin(raw.siteOrigin),maxPerTransfer=positive(raw.maxPerTransfer),maxTotal=positive(raw.maxTotal);
 if(BigInt(maxTotal)<BigInt(maxPerTransfer)||!Number.isInteger(raw.maxCount)||raw.maxCount<1||raw.maxCount>1000)fail('累计额度或笔数无效');
 if(!Number.isSafeInteger(raw.createdAt)||!Number.isSafeInteger(raw.expiresAt)||raw.expiresAt<=raw.createdAt||raw.expiresAt-raw.createdAt>86400000||(!existing&&(raw.expiresAt<=now||raw.createdAt!==now)))fail('有效期必须在未来且不超过24小时');
 if(!Number.isSafeInteger(raw.maxFeeSun)||raw.maxFeeSun<1||raw.maxFeeSun>100000000)fail('费用上限须为1至100000000 SUN');
 if(!/^[a-f0-9]{64}$/.test(raw.registryPin??'')||!/^[a-f0-9]{32}$/.test(raw.id??''))fail('授权绑定或策略标识无效');
 return {version:1,id:raw.id,chainId:3448148188,ownerHex41,recipientHex41,tokenHex41,siteOrigin,maxPerTransfer,maxTotal,maxCount:raw.maxCount,maxFeeSun:raw.maxFeeSun,createdAt:raw.createdAt,expiresAt:raw.expiresAt,registryPin:raw.registryPin};
}

export function createAgentExecution({keyDir,acl=defaultAcl(),repoRoot=null,now=Date.now}){
 const file=path.join(keyDir,'agent-execution.sqlite');
 function withDb(create,fn){
  if(!fs.existsSync(file)){if(!create)return null;writePrivateFileExclusive({dir:keyDir,fileName:path.basename(file),text:'',acl,repoRoot});}
  const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>16*1024*1024||acl.inspect(file).problems.length)fail('自动执行账本类型、大小或权限无效');
  const db=new DatabaseSync(file);
  try{
   db.exec('PRAGMA busy_timeout=2000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;');
   db.exec('CREATE TABLE IF NOT EXISTS policy (singleton INTEGER PRIMARY KEY CHECK(singleton=1), json TEXT NOT NULL, paused INTEGER NOT NULL, amount TEXT NOT NULL, count INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS attempts (txid TEXT PRIMARY KEY, policyId TEXT NOT NULL, amount TEXT NOT NULL, state TEXT NOT NULL, time INTEGER NOT NULL);');
   return fn(db);
  }catch(e){if(e.code==='AUTO_EXECUTION')throw e;fail('自动执行账本不可用；拒绝签名');}finally{db.close();}
 }
 function row(db){const r=db.prepare('SELECT * FROM policy WHERE singleton=1').get();if(!r)return null;return {...r,policy:normalizeExecutionPolicy(JSON.parse(r.json),{now:now(),existing:true})};}
 function active(db,id,pin){const r=row(db);if(!r||r.paused||r.policy.id!==id||r.policy.registryPin!==pin||now()>=r.policy.expiresAt||now()<r.policy.createdAt)fail('策略已暂停、过期、时钟回退或链上配置已变化');return r;}
 return {
  file,
  status(){return withDb(false,db=>{const r=row(db);if(!r)return {configured:false};const p=r.policy;return {configured:true,policy:p,state:r.paused?'PAUSED':now()<p.createdAt?'CLOCK_ROLLBACK':now()>=p.expiresAt?'EXPIRED':'ACTIVE',usedAmount:r.amount,usedCount:r.count,remainingAmount:(BigInt(p.maxTotal)-BigInt(r.amount)).toString(),remainingCount:p.maxCount-r.count};})??{configured:false};},
  configure(raw,{registry,confirm=false}={}){
   if(!confirm)agentFail('CONSENT','请明确同意取消此策略范围内的逐笔签名确认');
   const time=now();const p=normalizeExecutionPolicy({...raw,version:1,id:randomBytes(16).toString('hex'),createdAt:time,registryPin:executionRegistryPin(registry)},{now:time});
   withDb(true,db=>db.prepare('INSERT INTO policy VALUES(1,?,0,?,0) ON CONFLICT(singleton) DO UPDATE SET json=excluded.json,paused=0,amount=excluded.amount,count=0').run(JSON.stringify(p),'0'));
   return this.status();
  },
  pause(){withDb(false,db=>db.prepare('UPDATE policy SET paused=1 WHERE singleton=1').run());return this.status();},
  reserve({txID,ownerHex41,recipientHex41,tokenHex41,siteOrigin,amount,feeSun,registry}){
   if(!/^[a-f0-9]{64}$/.test(txID??'')||typeof amount!=='bigint'||amount<=0n)fail('交易标识或金额无效');
   const result=withDb(false,db=>{
    db.exec('BEGIN IMMEDIATE');try{
     const current=row(db);if(!current)fail('尚未明确启用自动执行');const r=active(db,current.policy.id,executionRegistryPin(registry)),p=r.policy;
     if(ownerHex41!==p.ownerHex41||recipientHex41!==p.recipientHex41||tokenHex41!==p.tokenHex41||siteOrigin!==p.siteOrigin)fail('账户、网站、代币或收款人超出自动执行策略');
     if(!Number.isSafeInteger(feeSun)||feeSun<1||feeSun>p.maxFeeSun||amount>BigInt(p.maxPerTransfer)||BigInt(r.amount)+amount>BigInt(p.maxTotal)||r.count>=p.maxCount)fail('单笔、累计、笔数或费用超出策略');
     if(db.prepare('SELECT 1 FROM attempts WHERE txid=?').get(txID))fail('此交易已处理或结果未知，禁止重复签名');
     if(db.prepare('SELECT COUNT(*) AS n FROM attempts').get().n>=10000)fail('审计账本已满，请停止并归档；不能自动清空');
     db.prepare('INSERT INTO attempts VALUES(?,?,?,?,?)').run(txID,p.id,amount.toString(),'RESERVED',now());
     db.prepare('UPDATE policy SET amount=?,count=count+1 WHERE singleton=1').run((BigInt(r.amount)+amount).toString());
     db.exec('COMMIT');return {id:p.id,txID,pin:p.registryPin};
    }catch(e){db.exec('ROLLBACK');throw e;}
   });if(!result)fail('尚未明确启用自动执行');return result;
  },
  assertActive(ticket,registry){const ok=withDb(false,db=>{active(db,ticket.id,executionRegistryPin(registry));const attempt=db.prepare('SELECT * FROM attempts WHERE txid=?').get(ticket.txID);if(!attempt||attempt.policyId!==ticket.id||attempt.state!=='RESERVED')fail('签名预留已失效');return true;});if(!ok)fail('自动执行账本缺失');},
  finish(ticket,state){if(!['SIGNED','FAILED_OR_UNKNOWN'].includes(state))fail('审计状态无效');const result=withDb(false,db=>db.prepare('UPDATE attempts SET state=? WHERE txid=? AND policyId=? AND state=?').run(state,ticket.txID,ticket.id,'RESERVED'));if(!result||result.changes!==1)fail('无法记录签名结果；不返回签名');},
 };
}
