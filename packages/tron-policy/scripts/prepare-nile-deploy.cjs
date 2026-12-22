// Creates UNSIGNED transactions only. Never accepts private keys or broadcasts.
const fs=require('node:fs'),path=require('node:path');
const {TronWeb}=require('tronweb');const {keccak256}=require('ethers');
const [kind,owner,token]=process.argv.slice(2);
if(!['token','factory'].includes(kind)||!TronWeb.isAddress(owner))throw Error('Usage: node scripts/prepare-nile-deploy.cjs token|factory OWNER [TEST_TOKEN]');
const permit2='TCJjTtzwRJYPapGTdyJdKcr7MqkngRRWQx';
const tron=new TronWeb({fullHost:'https://nile.trongrid.io'});tron.setAddress(owner);
(async()=>{
  const chain=await tron.fullNode.request('wallet/getnowblock',{},'post');
  if(!chain.blockID)throw Error('Nile unavailable');
  const name=kind==='token'?'NileMockUSDT':'Permit2PolicyFactory';
  const c=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../build-tvm',name+'.json')));
  let parameters=[];
  if(kind==='factory'){
    if(!TronWeb.isAddress(token)||token==='TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')throw Error('Supply Nile mock token address');
    const runtime=await tron.fullNode.request('jsonrpc',{jsonrpc:'2.0',id:1,method:'eth_getCode',params:['0x'+TronWeb.address.toHex(permit2).slice(2),'latest']},'post');
    if(!runtime.result||runtime.result==='0x')throw Error('Nile Permit2 missing');
    const report=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../verification/reproduction-nile.json')));
    if(!report.runtimeWithoutMetadataMatches||report.onChainRuntimeHash!==keccak256(runtime.result))throw Error('Nile Permit2 not reproduced or changed');
    parameters=[keccak256(Buffer.from('TRON_NILE_3448148188')),token,permit2,keccak256(runtime.result)];
  }
  const tx=await tron.transactionBuilder.createSmartContract({name,abi:c.abi,bytecode:c.evm.bytecode.object,feeLimit:1000000000,userFeePercentage:100,originEnergyLimit:10000000,parameters},owner);
  const dest=process.env.UNSIGNED_OUT?path.resolve(process.env.UNSIGNED_OUT):path.resolve(__dirname,'../unsigned-'+kind+'.json');fs.writeFileSync(dest,JSON.stringify(tx,null,2));
  console.log('Unsigned Nile deployment saved: '+dest);console.log('Expected address: '+TronWeb.address.fromHex(tx.contract_address));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
