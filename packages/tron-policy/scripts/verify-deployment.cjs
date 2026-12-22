// Verify Nile deployments against our TVM artifacts, including immutable constructor fields.
const fs=require('node:fs'),path=require('node:path');const {TronWeb}=require('tronweb');
const {AbiCoder,keccak256}=require('ethers');
const file=process.argv[2];if(!file||!file.endsWith('.json'))throw Error('Usage: node scripts/verify-deployment.cjs CONFIG.json');
const config=JSON.parse(fs.readFileSync(file));if(config.chainId!==3448148188)throw Error('Nile only');
const tw=new TronWeb({fullHost:'https://nile.trongrid.io'}),coder=AbiCoder.defaultAbiCoder();
// Constant calls still need an owner_address; an address without a private key only labels the caller.
if(!TronWeb.isAddress(config.deployer))throw Error('config.deployer must be a TRON address');tw.setAddress(config.deployer);
const hex=a=>'0x'+TronWeb.address.toHex(a).slice(2);
async function code(a){const r=await tw.fullNode.request('jsonrpc',{jsonrpc:'2.0',id:1,method:'eth_getCode',params:[hex(a),'latest']},'post');if(!r.result||r.result==='0x')throw Error('Missing deployed code');return r.result;}
function expected(name,values){const c=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../build-tvm',name+'.json')));let runtime=c.evm.deployedBytecode.object;
 for(const [astId,refs] of Object.entries(c.evm.deployedBytecode.immutableReferences)){
  const n=c.immutableNames[astId],v=values[n];if(!v)throw Error('Missing immutable '+n);
  const value=coder.encode([v.type],[v.value]).slice(2);for(const r of refs){if(r.length!==32)throw Error('Immutable width');runtime=runtime.slice(0,r.start*2)+value+runtime.slice((r.start+r.length)*2);}
 }return '0x'+runtime;}
const address=v=>({type:'address',value:hex(v)}),bytes=v=>({type:'bytes32',value:v});
(async()=>{
 const report=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../verification/reproduction-nile.json')));
 if(!report.runtimeWithoutMetadataMatches||keccak256(await code(config.permit2))!==report.onChainRuntimeHash)throw Error('Nile Permit2 changed');
 config.permit2RuntimeHash=report.onChainRuntimeHash;
 if(config.networkId!==keccak256(Buffer.from('TRON_NILE_3448148188')))throw Error('Nile network domain');
 const token=await code(config.policy.token);
 if(token.toLowerCase()!==expected('NileMockUSDT',{minter:address(config.deployer)}).toLowerCase())throw Error('Mock code mismatch');
 config.tokenRuntimeHash=keccak256(token);
 const factory=await code(config.factory);
 if(factory.toLowerCase()!==expected('Permit2PolicyFactory',{networkId:bytes(config.networkId),token:address(config.policy.token),permit2:address(config.permit2),permit2CodeHash:bytes(config.permit2RuntimeHash)}).toLowerCase())throw Error('Factory runtime mismatch');
 config.factoryRuntimeHash=keccak256(factory);
 if(TronWeb.isAddress(config.spender)){
  const fields=['owner','token','treasury','operator','maxPerOperation','maxPerDay','lifetimeBudget','validAfter','expiration','activationDeadline','policyId'];
  const values=fields.map((k,i)=>i<4?hex(config.policy[k]):config.policy[k]);
  const policyHash=keccak256(coder.encode(['bytes32','address','uint256','address','bytes32','tuple(address,address,address,address,uint160,uint160,uint160,uint48,uint48,uint48,bytes32)'],[config.networkId,hex(config.factory),2,hex(config.permit2),config.permit2RuntimeHash,values]));
  const s=await code(config.spender);
  if(s.toLowerCase()!==expected('Permit2PolicySpender',{factory:address(config.factory),permit2:address(config.permit2),networkId:bytes(config.networkId),policyHash:bytes(policyHash),expectedPermit2CodeHash:bytes(config.permit2RuntimeHash)}).toLowerCase())throw Error('Spender runtime mismatch');
  const abi=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../build-tvm/Permit2PolicyFactory.json'))).abi;
  if(hex(await tw.contract(abi,config.factory).spenderForHash(policyHash).call()).toLowerCase()!==hex(config.spender).toLowerCase())throw Error('Factory registration mismatch');
  config.spenderRuntimeHash=keccak256(s);config.policyHash=policyHash;
 }
 const out=path.resolve(file).replace(/\.json$/,'.verified.json');fs.writeFileSync(out,JSON.stringify(config,null,2));console.log('Verified deployment manifest: '+out);
})().catch(e=>{console.error(e.message);process.exitCode=1;});
