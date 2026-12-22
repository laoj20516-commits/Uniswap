// Read-only mainnet evidence + constant-call simulation. No signatures or broadcasts.
const fs=require('node:fs'),path=require('node:path');
const {TronWeb}=require('tronweb');const {AbiCoder,id}=require('ethers');
const base=process.env.TRON_RPC||'https://api.trongrid.io';
const USDT='TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',PERMIT2='TTJxU3P8rHycAyFY4kVtGNfmnMH4ezcuM9';
const toBase=a=>TronWeb.address.fromHex('41'+a.replace(/^0x/,''));
const coder=AbiCoder.defaultAbiCoder(),OUT=path.resolve(__dirname,'../verification');
async function request(route,body){
 for(let i=0;i<5;i++){
  await new Promise(r=>setTimeout(r,1800*(i+1)));
  const r=await fetch(base+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(process.env.TRONGRID_API_KEY?{'TRON-PRO-API-KEY':process.env.TRONGRID_API_KEY}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  if(r.status===429)continue;if(!r.ok)throw Error('HTTP '+r.status);return await r.json();
 }throw Error('Rate limit');
}
async function simulate(owner,contract,fn,parameter){return request('/wallet/triggerconstantcontract',{owner_address:owner,contract_address:contract,function_selector:fn,parameter,visible:true});}
(async()=>{
 fs.mkdirSync(OUT,{recursive:true});
 const events=await request('/v1/contracts/'+PERMIT2+'/events?event_name=Permit&limit=20&only_confirmed=true');
 const candidate=events.data?.find(e=>e.result.token.toLowerCase()==='0xa614f803b6fd780986a42c78ec9c7f77e6ded13c');
 if(!candidate)throw Error('No recent USDT permit event');
 const receipt=await request('/wallet/gettransactioninfobyid',{value:candidate.transaction_id});
 const transfers=(receipt.log||[]).filter(l=>l.address.toLowerCase().replace(/^41/,'')==='a614f803b6fd780986a42c78ec9c7f77e6ded13c'&&l.topics?.[0]===id('Transfer(address,address,uint256)').slice(2));
 const internal=(receipt.internal_transactions||[]).filter(t=>t.caller_address?.toLowerCase()==='41'+TronWeb.address.toHex(PERMIT2).slice(2).toLowerCase()&&t.transferTo_address?.toLowerCase()==='41a614f803b6fd780986a42c78ec9c7f77e6ded13c'&&!t.rejected);
 const owner=toBase(candidate.result.owner),spender=toBase(candidate.result.spender);
 const allowanceParam=coder.encode(['address','address'],[candidate.result.owner,'0x'+TronWeb.address.toHex(PERMIT2).slice(2)]).slice(2);
 const before=await simulate(owner,USDT,'allowance(address,address)',allowanceParam);
 const approval=await simulate(owner,USDT,'approve(address,uint256)',coder.encode(['address','uint256'],['0x'+TronWeb.address.toHex(PERMIT2).slice(2),0]).slice(2));
 const after=await simulate(owner,USDT,'allowance(address,address)',allowanceParam);
 // A zero amount tests the actual mainnet transferFrom execution path without depending on remaining allowance.
 const transfer=await simulate(PERMIT2,USDT,'transferFrom(address,address,uint256)',coder.encode(['address','address','uint256'],[candidate.result.owner,candidate.result.owner,0]).slice(2));
 const positive=transfers.filter(l=>BigInt('0x'+l.data)>0n&&l.topics[1].slice(-40).toLowerCase()===candidate.result.owner.slice(2).toLowerCase());
 const result={observedAt:new Date().toISOString(),transaction:candidate.transaction_id,blockNumber:receipt.blockNumber,receiptSuccess:receipt.receipt?.result==='SUCCESS',usdtTransferLogCount:transfers.length,positiveOwnerTransferCount:positive.length,transferredBaseUnits:positive.map(l=>BigInt('0x'+l.data).toString()),permit2ToUsdtInternalCallCount:internal.length,approveZeroSimulation:approval.result?.result===true,approveReturn:approval.constant_result,zeroTransferSimulation:transfer.result?.result===true,transferReturn:transfer.constant_result,allowanceUnchanged:JSON.stringify(before.constant_result)===JSON.stringify(after.constant_result),sampleOwner:owner,sampleSpender:spender,limitations:['Constant calls simulate execution without committing state','Zero transfer does not establish positive-amount availability for this sample','Existing confirmed receipt is independent evidence, not our Policy contract test']};
 fs.writeFileSync(path.join(OUT,'usdt-compatibility.json'),JSON.stringify({result,candidate,receipt,simulations:{before,approval,after,transfer}},null,2));console.log(JSON.stringify(result,null,2));
 if(!result.receiptSuccess||!result.positiveOwnerTransferCount||!result.permit2ToUsdtInternalCallCount||!result.approveZeroSimulation||!result.zeroTransferSimulation||!result.allowanceUnchanged)process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
