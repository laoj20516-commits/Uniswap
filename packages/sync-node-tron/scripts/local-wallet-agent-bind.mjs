import {createRequire}from 'node:module';
import {randomBytes}from 'node:crypto';
import {AGENT_BIND,inspectAgentBind,inspectSignedAgentBind}from './agent-bind-core.mjs';
import {plainWalletProblems}from './native-permission-core.mjs';
const require=createRequire(import.meta.url),{ethers}=require('ethers'),{TronWeb,utils}=require('tronweb');
const REG=new ethers.Interface(['function controllerOf(address) view returns(address)','function epochOf(address) view returns(uint64)']);
const FAC=new ethers.Interface(['function isAccount(address) view returns(bool)']);
const ACC=new ethers.Interface(['function version() view returns(string)','function threshold() view returns(uint64)','function getSigners() view returns(bytes32[],uint8[],uint64[])','function webAuthnPolicy(bytes32) view returns(bytes32,bytes32[])']);
const opts=(now,scope)=>({now:now(),txCheck:utils.transaction.txCheck,scope});
/** Separate from transfer/automatic signing; the mandatory transfer grant is never bypassed or modified. */
export function createAgentBindChannel({chain,storage,now=Date.now,signer=new TronWeb({fullHost:'https://nile.trongrid.io'}),review=AGENT_BIND}){
 const plans=new Map();let generation=0,busy=false,failures=[];
 const clear=()=>{generation++;plans.clear();};
 async function state(){
  await chain.assertChain();
  if(await chain.runtimeHash(review.registryHex41)!==review.registryRuntimeHash||await chain.runtimeHash(review.factoryHex41)!==review.factoryRuntimeHash)throw Error('Registry或工厂代码与审阅钉不符');
  const owner='0x'+review.ownerHex41.slice(2),controller='0x'+review.controllerHex41.slice(2);
  const current=await chain.view(review.registryHex41,REG,'controllerOf',[owner]);
  const epoch=BigInt(await chain.view(review.registryHex41,REG,'epochOf',[owner]));
  if(String(current).toLowerCase()!==ethers.ZeroAddress||epoch!==0n)throw Error('绑定状态已变化；要求controller=0、epoch=0，请重新审阅');
  if(await chain.view(review.factoryHex41,FAC,'isAccount',[controller])!==true)throw Error('控制账户未由指定工厂登记');
  if(!String(await chain.view(review.controllerHex41,ACC,'version')).includes('v1.1')||BigInt(await chain.view(review.controllerHex41,ACC,'threshold'))!==1n)throw Error('控制账户版本或门槛不符');
  const [ids,kinds,weights]=await chain.view(review.controllerHex41,ACC,'getSigners');
  if(ids.length!==1||kinds.length!==1||weights.length!==1||String(ids[0]).toLowerCase()!==review.signerId||Number(kinds[0])!==2||BigInt(weights[0])!==1n)throw Error('控制账户不是审阅的单主P256配置');
  const [rp,origins]=await chain.view(review.controllerHex41,ACC,'webAuthnPolicy',[review.signerId]);
  if(String(rp).toLowerCase()!==ethers.sha256(ethers.toUtf8Bytes('localhost'))||origins.length!==1||String(origins[0]).toLowerCase()!==ethers.keccak256(ethers.toUtf8Bytes('http://localhost:8792')))throw Error('控制账户WebAuthn策略不符');
  const problems=plainWalletProblems(await chain.getAccount(review.ownerHex41),review.ownerHex41);if(problems.length)throw Error(problems.join('；'));
  return {controller:null,epoch:'0',ready:true};
 }
 async function check(tx){inspectAgentBind(ethers,tx,opts(now,review));await state();const tip=await chain.http('wallet/getnowblock');const height=Number(tip.block_header?.raw_data?.number),low=Number.parseInt(tx.raw_data.ref_block_bytes,16);if(!Number.isSafeInteger(height)||!Number.isInteger(low))throw Error('引用区块无效');let n=Math.floor(height/65536)*65536+low;if(n>height)n-=65536;const block=await chain.http('wallet/getblockbynum',{num:n});if(block.blockID?.slice(16,32)!==tx.raw_data.ref_block_hash)throw Error('引用区块不属于Nile');}
 function take(session,id,source,confirm){if(!confirm)throw Error('请明确确认本笔绑定签名；不会广播');const p=plans.get(id);if(!p||p.session!==session||p.source!==source||p.expiresAt<=now()||p.generation!==generation)throw Error('绑定计划不存在、来源不符或已失效');plans.delete(id);return p;}
 function still(p){if(p.generation!==generation||p.expiresAt<=now())throw Error('绑定期间已取消或锁定');}
 return {
  clear,
  info:()=>({...review,keySources:['TRONLINK','KEYVAULT'],signOnly:true}),
  status:state,
  async prepare(session,source){
   if(!['TRONLINK','KEYVAULT'].includes(source))throw Error('请选择TronLink或本地KeyVault');
   if(busy)throw Error('已有绑定请求处理中');busy=true;const start=generation;
   try{
    if(source==='KEYVAULT'&&!storage.wallets().some(w=>w.owner===review.owner))throw Error('此A尚未导入本地KeyVault；请先完成本地配置');
    await state();const tx=await chain.buildTrigger({ownerHex41:review.ownerHex41,targetHex41:review.registryHex41,data:review.calldata,feeLimit:review.feeLimitSun,windowMs:180000});await check(tx);
    if(start!==generation)throw Error('准备期间已锁定或取消');
    for(const[id,p]of plans)if(p.expiresAt<=now()||p.session===session)plans.delete(id);
    if(plans.size>=32)throw Error('待处理绑定请求过多');
    const planId=randomBytes(24).toString('base64url'),expiresAt=now()+120000;plans.set(planId,{session,source,tx:structuredClone(tx),expiresAt,generation});
    return {planId,source,transaction:tx,display:inspectAgentBind(ethers,tx,opts(now,review)),expiresAt};
   }finally{busy=false;}
  },
  async verifyWallet(session,{planId,signedTransaction,confirm}){
   const p=take(session,planId,'TRONLINK',confirm);inspectSignedAgentBind(ethers,p.tx,signedTransaction,opts(now,review));await check(p.tx);still(p);
   return {signedTransaction,txID:p.tx.txID,source:'TRONLINK',broadcast:false,grant:false};
  },
  async signLocal(session,{planId,password,confirm}){
   if(busy)throw Error('已有绑定请求处理中');
   const p=take(session,planId,'KEYVAULT',confirm);failures=failures.filter(t=>now()-t<60000);if(failures.length>=5)throw Error('密码尝试过多，请一分钟后重试');
   if(!Buffer.isBuffer(password)||!password.length||password.length>1024)throw Error('请输入原TronLink密码');
   busy=true;let key;
   try{
    await check(p.tx);still(p);
    // One-operation password consent only: no main vault unlock, no DPAPI restore, no generic signing permission.
    const blob=storage.load(review.owner);key=await storage.unlockKey(blob,password,review.ownerHex41);still(p);
    if(!Buffer.isBuffer(key)||key.length!==32)throw Error('本地密钥格式无效');
    await check(p.tx);still(p);
    const signed=await signer.trx.sign(structuredClone(p.tx),key.toString('hex'));inspectSignedAgentBind(ethers,p.tx,signed,opts(now,review));await check(p.tx);still(p);
    return {signedTransaction:signed,txID:p.tx.txID,source:'KEYVAULT',broadcast:false,grant:false};
   }catch(e){failures.push(now());throw e;}finally{if(Buffer.isBuffer(key))key.fill(0);password.fill(0);busy=false;}
  },
 };
}
