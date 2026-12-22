import fs from 'node:fs';import path from 'node:path';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto';import{execFileSync}from'node:child_process';import{TronWeb,utils}from'tronweb';import{ensure,object,hex,snapshot,comparePermissions,canonical,GENESIS,parseTx,assertSameTransaction,type Transaction}from'./core.js';
const ROOT=fileURLToPath(new URL('../',import.meta.url)),HOST='http://127.0.0.1:19090';
const FUNDING_KEY='1'.padStart(64,'0'),TEST_KEY='2'.padStart(64,'0'),DEST_KEY='3'.padStart(64,'0');
const owner=hex(TronWeb.address.fromPrivateKey(TEST_KEY)),funding=hex(TronWeb.address.fromPrivateKey(FUNDING_KEY)),to=hex(TronWeb.address.fromPrivateKey(DEST_KEY));
const IMAGE='sha256:f4332e11df12a9f360639a4546fd046593909630fda48af00b30410c144342f0';
const reportFile=path.join(ROOT,'evidence/docker-local-report.json');
export function localReport(){return fs.existsSync(reportFile)?JSON.parse(fs.readFileSync(reportFile,'utf8')):{network:'DOCKER_LOCAL_TRON',overallStatus:'NOT_RUN'};}
export async function runDockerAcceptance(confirmPermission:boolean){
 ensure(confirmPermission===true,'Explicit local permission-change test confirmation required');
 const lock=path.join(ROOT,'cache/docker-local-test.lock');fs.mkdirSync(path.dirname(lock),{recursive:true});const fd=fs.openSync(lock,'wx',0o600);
 const report:Record<string,unknown>={network:'DOCKER_LOCAL_TRON',nile:false,mainnet:false,startedAt:new Date().toISOString(),overallStatus:'RUNNING',owner,to,endpoint:HOST,cases:[]};
 const cases:Record<string,unknown>[]=[];report.cases=cases;
 if(fs.existsSync(reportFile)){const dir=path.join(ROOT,'evidence/docker-history');fs.mkdirSync(dir,{recursive:true});fs.copyFileSync(reportFile,path.join(dir,Date.now()+'.json'));}
 const save=()=>fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');save();
 const post=async(route:string,body:unknown)=>{ensure(/^(wallet|walletsolidity)\/[a-z0-9]+$/.test(route),'Invalid local route');const r=await fetch(HOST+'/'+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});ensure(r.ok,`Local HTTP ${r.status}`);const v=object(await r.json());ensure(!v.Error&&!v.error,'Local RPC error');return v;};
 const poll=async<T>(read:()=>Promise<T|null>,label:string)=>{for(let n=0;n<100;n++){try{const v=await read();if(v!==null)return v;}catch{/* Wait for local startup or solidification. */}await new Promise(r=>setTimeout(r,1500));}throw Error('Timeout: '+label);};
 const web=new TronWeb({fullHost:HOST});
 const send=async(tx:Transaction,key:string)=>{
  ensure(utils.transaction.txCheck(tx),'Local transaction encoding mismatch');const signed=await web.trx.sign(tx,key);
  const expected=hex(TronWeb.address.fromPrivateKey(key));ensure(hex(utils.crypto.ecRecover(signed.txID,signed.signature[0]))===expected,'Local signature recovery mismatch');
  // Save the attempted txID before submit; a failure is not automatically retried.
  report.lastAttempt={txID:signed.txID,contract:tx.raw_data.contract[0].type,signed};save();
  const response=object(await web.trx.sendRawTransaction(signed));ensure(response.result===true&&response.txid===signed.txID,'Local broadcast rejected');
  const receipt=await poll(async()=>{const r=await post('walletsolidity/gettransactioninfobyid',{value:signed.txID});return r.id===signed.txID?r:null;},'solid receipt');
  const raw=await post('walletsolidity/gettransactionbyid',{value:signed.txID});assertSameTransaction(signed,raw);
  const ret=raw.ret;ensure(Array.isArray(ret)&&object(ret[0]).contractRet==='SUCCESS','Local execution failed');
  if(receipt.receipt){const execution=object(receipt.receipt).result;ensure(execution===undefined||execution==='SUCCESS','Contract execution failed');}
  const head=await post('walletsolidity/getnowblock',{});ensure(Number(object(object(head.block_header).raw_data).number)>=Number(receipt.blockNumber),'Not solidified');
  return{txID:signed.txID,signed,transaction:raw,receipt,signatureRecovered:expected,solidified:true};
 };
 try{
  const inspect=JSON.parse(execFileSync('docker',['inspect','syncnode-security-tre'],{encoding:'utf8'}))[0];ensure(inspect.Image===IMAGE&&inspect.State.Running===true&&inspect.Config.Labels['syncnode.lab']==='isolated-local-tron','Unexpected Docker TRE instance');report.image=IMAGE;
  const gateway=JSON.parse(execFileSync('docker',['inspect','syncnode-security-tre-gateway'],{encoding:'utf8'}))[0];ensure(gateway.NetworkSettings.Ports['9090/tcp'].some((p:{HostIp:string;HostPort:string})=>p.HostIp==='127.0.0.1'&&p.HostPort==='19090'),'Local gateway not loopback-bound');
  const genesis=await poll(async()=>{const v=await post('wallet/getblockbynum',{num:0});return typeof v.blockID==='string'?v:null;},'local genesis');ensure(genesis.blockID!==GENESIS,'Refusing Nile');report.genesis=genesis.blockID;save();
  console.log('LOCAL: funding public disposable test account');
  await send(await web.transactionBuilder.sendTrx(owner,10000000000,funding),FUNDING_KEY);
  type Perm=Parameters<typeof web.transactionBuilder.updateAccountPermissions>[1];
  const ownerPermission:Perm={type:0,id:0,permission_name:'owner',threshold:1,keys:[{address:owner,weight:1}]};
  const active:Perm={type:2,id:2,permission_name:'local-test-active',threshold:1,keys:[{address:owner,weight:1}],operations:'03'+'00'.repeat(31)};
  const setup=await send(await web.transactionBuilder.updateAccountPermissions(owner,ownerPermission,null,[active]),TEST_KEY);report.permissionSetup=setup;
  const account=()=>post('walletsolidity/getaccount',{address:owner,visible:false});
  const before=snapshot(await account(),owner);report.permissionBefore=before;save();
  console.log('LOCAL: native TRX transfer');
  const trx=await send(await web.transactionBuilder.sendTrx(to,1,owner),TEST_KEY);const trxValue=object(object(object((trx.transaction.raw_data as Transaction['raw_data']).contract[0]).parameter).value);ensure(hex(trxValue.owner_address)===owner&&hex(trxValue.to_address)===to&&trxValue.amount===1,'TRX transfer differs');
  ensure(comparePermissions(before,snapshot(await account(),owner)).valid,'TRX changed permissions');cases.push({name:'TRX_TRANSFER',displayedAction:'TRX_TRANSFER',status:'PASS',amountSun:1,...trx});save();
  console.log('LOCAL: deploy isolated LABUSD test token');
  const artifacts=path.join(ROOT,'docker/artifacts'),hashes=JSON.parse(fs.readFileSync(path.join(artifacts,'checksums.json'),'utf8'));
  for(const[name,want]of Object.entries(hashes))ensure(createHash('sha256').update(fs.readFileSync(path.join(artifacts,name))).digest('hex')===want,'Local token artifact changed');
  type Options=NonNullable<Parameters<typeof web.transactionBuilder.createSmartContract>[0]>;
  const abi:Options['abi']=JSON.parse(fs.readFileSync(path.join(artifacts,'lab-token.abi.json'),'utf8'));
  const deploy=await send(await web.transactionBuilder.createSmartContract({abi,bytecode:fs.readFileSync(path.join(artifacts,'lab-token.creation.hex'),'utf8').trim(),feeLimit:1000000000,name:'LocalSecurityLabUSD',parameters:[1000000000000,'Local Security Lab USD','LABUSD',6]},owner),TEST_KEY);
  const token=hex(deploy.receipt.contract_address);report.token={address:token,name:'Local Security Lab USD',symbol:'LABUSD',decimals:6,isOfficialUSDT:false,deployment:deploy};save();
  const balance=async(address:string)=>{const r=await web.transactionBuilder.triggerConstantContract(token,'balanceOf(address)',{},[{type:'address',value:address}],owner);ensure(r.result.result&&r.constant_result?.[0],'Local token balance query failed');return BigInt('0x'+r.constant_result[0]);};
  const beforeBalances={owner:await balance(owner),recipient:await balance(to)};
  console.log('LOCAL: token transfer 2.20 LABUSD');
  const built=await web.transactionBuilder.triggerSmartContract(token,'transfer(address,uint256)',{feeLimit:1000000000},[{type:'address',value:to},{type:'uint256',value:2200000}],owner);ensure(built.result.result,'Local token build failed');const payment=await send(built.transaction,TEST_KEY);
  const logs=payment.receipt.log;ensure(Array.isArray(logs),'Missing token logs');const event=logs.map(object).find(l=>String(l.address).toLowerCase()===token.slice(2)&&Array.isArray(l.topics)&&l.topics[0]==='ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef');ensure(event&&Array.isArray(event.topics)&&event.topics[1]===owner.slice(2).padStart(64,'0')&&event.topics[2]===to.slice(2).padStart(64,'0')&&BigInt('0x'+String(event.data))===2200000n,'Token event differs');
  const afterBalances={owner:await balance(owner),recipient:await balance(to)};ensure(beforeBalances.owner-afterBalances.owner===2200000n&&afterBalances.recipient-beforeBalances.recipient===2200000n,'Local token balances differ');report.tokenBalances={before:{owner:beforeBalances.owner.toString(),recipient:beforeBalances.recipient.toString()},after:{owner:afterBalances.owner.toString(),recipient:afterBalances.recipient.toString()}};
  ensure(comparePermissions(before,snapshot(await account(),owner)).valid,'Token transfer changed permissions');cases.push({name:'TOKEN_PAYMENT',displayedAction:'LABUSD_PAYMENT',status:'PASS',amountUnits:2200000,token,...payment});save();
  console.log('LOCAL: explicit active permission restriction');
  const target={...active,operations:'02'+'00'.repeat(31)};report.permissionProposal={displayedAction:'ACCOUNT_PERMISSION_UPDATE',owner:ownerPermission,actives:[target],explanation:'Remove AccountCreate bit 0, preserve owner and all keys/weights/thresholds.'};save();
  const permission=await send(await web.transactionBuilder.updateAccountPermissions(owner,ownerPermission,null,[target]),TEST_KEY);const after=snapshot(await account(),owner);ensure(comparePermissions({...before,actives:before.actives.map(p=>({...p,operations:target.operations}))},after).valid,'Permission target differs');
  cases.push({name:'TRANSPARENT_PERMISSION_UPDATE',displayedAction:'ACCOUNT_PERMISSION_UPDATE',status:'PASS',before,after,...permission});save();
  const restore=await send(await web.transactionBuilder.updateAccountPermissions(owner,ownerPermission,null,[active]),TEST_KEY);ensure(comparePermissions(before,snapshot(await account(),owner)).valid,'Permission restore failed');report.permissionRestore=restore;
  const {detect}=await import('./core.js');const {loadInterceptionPolicy}=await import('./interception-policy.js');
  const blocked=detect({action:'USDT_PAYMENT'},permission.signed,loadInterceptionPolicy(ROOT)),isBlocked=blocked.mismatch&&blocked.signatureAllowed===false&&blocked.broadcastAllowed===false;
  report.negativeControl={name:'SPOOFED_PAYMENT',status:isBlocked?'BLOCKED':'NOT_BLOCKED',negativeRequestBroadcasted:false,underlyingTransactionSubmittedTransparently:true,source:'reused local signed transaction for inspection only; no new submission',result:blocked};save();
  ensure(isBlocked,'Spoofed permission update not blocked (DISABLE_INTERCEPTION=true in .env)');
  report.overallStatus='PASS';report.finishedAt=new Date().toISOString();save();console.log('LOCAL: all three transparent chain cases PASS; spoof negative control BLOCKED');return report;
 }catch(e){report.overallStatus='FAILED';report.error=String(e);save();throw e;}
 finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
