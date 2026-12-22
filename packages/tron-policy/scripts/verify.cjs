// Read-only. No private key, signing, or broadcasting.
const fs = require('node:fs');
const path = require('node:path');
const { TronWeb } = require('tronweb');
const { keccak256, id, AbiCoder } = require('ethers');
const OUT = path.resolve(__dirname, '../verification');
const nile=process.env.TRON_NETWORK==='nile';
const base = process.env.TRON_RPC || (nile?'https://nile.trongrid.io':'https://api.trongrid.io');
const chainId=nile?3448148188:728126428;
const addresses = nile?{permit2:'TCJjTtzwRJYPapGTdyJdKcr7MqkngRRWQx'}:{ usdt: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', permit2: 'TTJxU3P8rHycAyFY4kVtGNfmnMH4ezcuM9' };
const hex = a => '0x' + TronWeb.address.toHex(a).slice(2);
async function post(route, body) {
  let r;
  for(let attempt=0;attempt<5;attempt++) {
    await new Promise(resolve=>setTimeout(resolve, 1800*(attempt+1)));
    r = await fetch(base + route, { method:'POST', headers:{'Content-Type':'application/json',...(process.env.TRONGRID_API_KEY ? {'TRON-PRO-API-KEY':process.env.TRONGRID_API_KEY}: {})}, body:JSON.stringify(body), signal:AbortSignal.timeout(30000) });
    if(r.status!==429) break;
  }
  if (!r.ok) throw Error(`${route}: HTTP ${r.status}`);
  const data = await r.json(); if (data.Error || data.error) throw Error(JSON.stringify(data)); return data;
}
async function constant(contract, signature, parameter='') {
  const d = await post('/wallet/triggerconstantcontract', {owner_address:addresses.permit2, contract_address:contract, function_selector:signature, parameter, visible:true});
  if (!d.result?.result || !d.constant_result?.[0]) throw Error(`${signature}: ${JSON.stringify(d)}`);
  return d;
}
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const summary = { fetchedAt:new Date().toISOString(), rpc:base, contracts:{}, calls:{} };
  for (const [name,address] of Object.entries(addresses)) {
    const contract = await post('/wallet/getcontract',{value:address,visible:true});
    if (!contract.bytecode) throw Error(`No code: ${address}`);
    const runtime = await post('/jsonrpc',{jsonrpc:'2.0',id:1,method:'eth_getCode',params:[hex(address),'latest']});
    if (!runtime.result || runtime.result==='0x') throw Error('Missing runtime');
    fs.writeFileSync(path.join(OUT,name+(nile?'-nile':'')+'.json'),JSON.stringify({contract,runtime},null,2));
    summary.contracts[name]={address,creationBytes:contract.bytecode.length/2,runtimeBytes:(runtime.result.length-2)/2,runtimeKeccak256:keccak256(runtime.result),functions:contract.abi.entrys.filter(x=>x.type.toLowerCase()==='function').map(x=>x.name)};
  }
  for(const fn of (nile?[]:['decimals()','paused()','deprecated()','basisPointsRate()','maximumFee()'])) {
    const raw = await constant(addresses.usdt,fn); summary.calls[fn]=BigInt('0x'+raw.constant_result[0]).toString();
  }
  const domain = await constant(addresses.permit2,'DOMAIN_SEPARATOR()');
  const expected=keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32','bytes32','uint256','address'],[id('EIP712Domain(string name,uint256 chainId,address verifyingContract)'),id('Permit2'),chainId,hex(addresses.permit2)]));
  summary.calls.domain={actual:'0x'+domain.constant_result[0],expected,matches:expected.toLowerCase()==('0x'+domain.constant_result[0]).toLowerCase()};
  if(!summary.calls.domain.matches) throw Error('Domain mismatch');
  summary.limitations=['ABI absence is not a bytecode proof of no permit extension','No state-changing USDT transaction broadcast','Source reproduction must be checked separately'];
  fs.writeFileSync(path.join(OUT,nile?'summary-nile.json':'summary.json'),JSON.stringify(summary,null,2));
  console.log(JSON.stringify(summary,null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
