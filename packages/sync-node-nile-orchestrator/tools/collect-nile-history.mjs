import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {NILE_GENESIS} from '../src/constants.mjs';
import {NILE_USDT} from '../src/nile-usdt.mjs';
import {DEPLOY_TX,verifyHistoricalBundle} from '../src/nile-history-proof.mjs';
const root=new URL('../contracts/nile/'+NILE_USDT+'/',import.meta.url);
const dir=new URL('history/',root);await fs.mkdir(dir,{recursive:true});
const deployment=(await fs.readFile(new URL('deployment-bytecode.hex',root),'utf8')).trim();
const runtime=(await fs.readFile(new URL('runtime-bytecode.hex',root),'utf8')).trim();
const reports=[];
for(const [label,origin]of [['trongrid','https://nile.trongrid.io'],['nileex','https://api.nileex.io']]) {
  async function read(route,body){const r=await fetch(origin+'/'+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});assert.ok(r.ok,`${route} HTTP ${r.status}`);const j=await r.json();assert.ok(!j.Error&&!j.error,`${route} error`);return j;}
  const genesis=await read('walletsolidity/getblockbynum',{num:0});assert.equal(genesis.blockID,NILE_GENESIS);
  const transaction=await read('walletsolidity/gettransactionbyid',{value:DEPLOY_TX});
  const receipt=await read('walletsolidity/gettransactioninfobyid',{value:DEPLOY_TX});
  const block=await read('walletsolidity/getblockbynum',{num:receipt.blockNumber});
  const solidHead=await read('walletsolidity/getnowblock',{});
  const bundle={genesis,transaction,receipt,block,solidHead};
  const verified=verifyHistoricalBundle(bundle,{deployment,runtime,genesisID:NILE_GENESIS,contract:NILE_USDT});
  await fs.writeFile(new URL(label+'.bundle.json',dir),JSON.stringify(bundle,null,2)+'\n');
  reports.push({label,origin,observedAt:new Date().toISOString(),solidHeight:solidHead.block_header.raw_data.number,...verified});
}
assert.equal(reports[0].blockID,reports[1].blockID);assert.equal(reports[0].txID,reports[1].txID);
const report={schema:1,network:'nile',genesis:NILE_GENESIS,twoPublicEndpointViewsAgree:true,operatorIndependenceEstablished:false,
  reports,limitations:['Two endpoint URLs are not proof of independently operated infrastructure.','Receipts/runtime results are node-attested; no standalone state trie proof.','No verification of full DPoS witness schedule, historical consensus chain or every ancestor to genesis.']};
await fs.writeFile(new URL('report.json',dir),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({historicalBlock:reports[0].blockNumber,views:reports.length,merkleInclusion:true,witnessSignature:true,receiptRuntimeMatch:true,fullConsensusProof:false}));
