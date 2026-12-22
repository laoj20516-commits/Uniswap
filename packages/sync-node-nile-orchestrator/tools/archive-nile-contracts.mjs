import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { NILE_GENESIS, NILE_ORIGIN } from '../src/constants.mjs';
import { address, check } from '../src/policy.mjs';
import { NILE_USDT, NILE_USDT_CODE_SHA256, bytecodeHash } from '../src/nile-usdt.mjs';

// Read-only archival tool. It has no signing, construction, deployment or broadcast endpoint.
const options = new Map();
const allowed = new Set(['--token-bytecode','--token-source','--issuer-source','--token-abi','--token-abi-encoded']);
for (let i=2;i<process.argv.length;i+=2) {
  check(allowed.has(process.argv[i]) && process.argv[i+1], 'Expected a known option and local file path');
  options.set(process.argv[i],process.argv[i+1]);
}
const root = new URL('../contracts/nile/',import.meta.url);
const sha256 = data => createHash('sha256').update(data).digest('hex');
const json = data => JSON.stringify(data,null,2)+'\n';
const normalizedHex = (hex,label) => {
  check(typeof hex==='string',`${label}: missing bytecode`);
  const text=hex.trim().replace(/^0x/i,'').toLowerCase();
  check(/^(?:[a-f0-9]{2})+$/.test(text),`${label}: invalid hex`);return text;
};
async function read(route, body) {
  const r=await fetch(`${NILE_ORIGIN}/${route}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});
  check(r.ok,`HTTP ${r.status}`);const reply=await r.json();check(!reply.Error&&!reply.error,`${route} failed`);return reply;
}
const genesis=await read('walletsolidity/getblockbynum',{num:0});
check(genesis.blockID===NILE_GENESIS,'Unexpected network');
const contracts=[{role:'nile-usdt',base58:NILE_USDT,sourceOption:'--token-source'},{role:'issuer-address',base58:'THPvaUhoh2Qn2y9THCZML3H815hhFhn5YC',sourceOption:'--issuer-source'}];
const snapshots=[];
for (const contract of contracts) {
  const body={value:address(contract.base58),visible:false};
  const [full,staticInfo]=await Promise.all([read('wallet/getcontractinfo',body),read('wallet/getcontract',body)]);
  if(!full.smart_contract) {
    check(contract.role==='issuer-address'&&Object.keys(full).length===0&&Object.keys(staticInfo).length===0,'Expected deployed USDT contract missing');
    const account=await read('wallet/getaccount',{address:body.value,visible:false});
    check(address(account.address)===body.value&&(!account.type||account.type==='Normal'),'Unexpected issuer account type');
    const files={'getcontractinfo.fullnode.json':Buffer.from(json(full)),'getcontract.fullnode.json':Buffer.from(json(staticInfo)),
      'account.node.json':Buffer.from(json(account))};
    if(options.has(contract.sourceOption))files['references/source.original.sol']=await fs.readFile(options.get(contract.sourceOption));
    snapshots.push({dir:new URL(contract.base58+'/',root),files,manifest:{schema:1,network:'nile',genesis:NILE_GENESIS,
      role:contract.role,address:contract.base58,hex41:body.value,observedAt:new Date().toISOString(),accountType:'Normal',hasDeployedContract:false,
      sourceRecompiled:false,note:'Node returned no deployed contract at this issuer address. Attached MultiSigWallet source is a reference only; no matching issuer contract bytecode is claimed.'}});
    continue;
  }
  check(address(full.smart_contract?.contract_address)===body.value&&address(staticInfo.contract_address)===body.value,'Returned another contract');
  const deployment=normalizedHex(full.smart_contract.bytecode,'deployment');
  const runtime=normalizedHex(full.runtimecode,'runtime');
  check(deployment===normalizedHex(staticInfo.bytecode,'static deployment'),'getcontract/getcontractinfo deployment code mismatch');
  const files={
    'deployment-bytecode.hex':Buffer.from(deployment+'\n'),
    'deployment-bytecode.bin':Buffer.from(deployment,'hex'),
    'runtime-bytecode.hex':Buffer.from(runtime+'\n'),
    'runtime-bytecode.bin':Buffer.from(runtime,'hex'),
    'runtime-bytecode.formatted.hex':Buffer.from(runtime.match(/.{1,128}/g).join('\n')+'\n'),
    'abi.node.json':Buffer.from(json(full.smart_contract.abi??{})),
    'getcontractinfo.fullnode.json':Buffer.from(json(full)),
    'getcontract.fullnode.json':Buffer.from(json(staticInfo)),
  };
  let attachmentMatches=null;
  if(contract.role==='nile-usdt') {
    check(bytecodeHash(deployment)===NILE_USDT_CODE_SHA256,'USDT deployment bytecode differs from pinned code');
    if(options.has('--token-bytecode')) {
      const bytes=await fs.readFile(options.get('--token-bytecode'));
      attachmentMatches=normalizedHex(bytes.toString('utf8'),'attachment')===deployment;
      check(attachmentMatches,'Attached bytecode differs from node deployment bytecode');
      files['references/bytecode.original.txt']=bytes;
    }
    for(const [option,name,encoded] of [['--token-abi','abi.original.json',false],['--token-abi-encoded','abi.encoded.original.txt',true]]) {
      if(!options.has(option))continue;
      const bytes=await fs.readFile(options.get(option));let abi=JSON.parse(bytes.toString('utf8'));
      if(encoded&&typeof abi==='string')abi=JSON.parse(abi);
      check(Array.isArray(abi),'ABI must decode to an array');
      files[`references/${name}`]=bytes;
      if(!encoded)files['abi.reference.json']=Buffer.from(json(abi));
    }
  }
  if(options.has(contract.sourceOption))files['references/source.original.sol']=await fs.readFile(options.get(contract.sourceOption));
  // Preserve earlier references on refresh, so omitted CLI arguments do not destroy provenance.
  const dir=new URL(contract.base58+'/',root);
  const manifest={schema:1,network:'nile',genesis:NILE_GENESIS,role:contract.role,address:contract.base58,hex41:body.value,
    observedAt:new Date().toISOString(),endpoints:['wallet/getcontractinfo','wallet/getcontract'],
    staticAndInfoDeploymentCodeMatch:true,attachmentMatchesNodeDeployment:attachmentMatches,
    runtimeView:'FullNode getcontractinfo.runtimecode. Nile walletsolidity contract-query endpoints returned HTTP 405; no separate SolidityNode code comparison or historical block proof is claimed.',
    deployment:{bytes:deployment.length/2,sha256:bytecodeHash(deployment)},runtime:{bytes:runtime.length/2,sha256:bytecodeHash(runtime)},
    sourceRecompiled:false,note:'Complete node-returned deployment and runtime code are different artifacts. Reference source is user-supplied, not reconstructed or independently recompiled. No transaction sent.'};
  snapshots.push({dir,files,manifest});
}
// Finish all network/comparison checks before writing any archive.
for(const s of snapshots) {
  await fs.mkdir(new URL('references/',s.dir),{recursive:true});
  for(const [name,bytes] of Object.entries(s.files))await fs.writeFile(new URL(name,s.dir),bytes);
  await fs.writeFile(new URL('manifest.json',s.dir),json(s.manifest));
  const checksums={};
  async function scan(dir,prefix='') {
    for(const d of await fs.readdir(dir,{withFileTypes:true})) {
      const rel=prefix+d.name;
      if(d.isDirectory())await scan(new URL(d.name+'/',dir),rel+'/');
      else if(rel!=='SHA256SUMS.json')checksums[rel]=sha256(await fs.readFile(new URL(d.name,dir)));
    }
  }
  await scan(s.dir);
  await fs.writeFile(new URL('SHA256SUMS.json',s.dir),json(checksums));
  console.log(JSON.stringify({directory:fileURLToPath(s.dir),...s.manifest}));
}
