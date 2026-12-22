import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { NILE_GENESIS } from '../src/constants.mjs';
import { NILE_USDT,NILE_USDT_CODE_SHA256 } from '../src/nile-usdt.mjs';
const root=new URL('../contracts/nile/',import.meta.url);
const sha256=b=>createHash('sha256').update(b).digest('hex');
let files=0;
for(const entry of await fs.readdir(root,{withFileTypes:true})) {
  if(!entry.isDirectory())continue;
  const dir=new URL(entry.name+'/',root);
  const manifest=JSON.parse(await fs.readFile(new URL('manifest.json',dir),'utf8'));
  assert.equal(manifest.address,entry.name);assert.equal(manifest.genesis,NILE_GENESIS);
  const sums=JSON.parse(await fs.readFile(new URL('SHA256SUMS.json',dir),'utf8'));
  for(const [name,sum] of Object.entries(sums)) {
    assert.ok(!name.includes('..')&&!name.includes('\\')&&!name.startsWith('/'),'Unsafe archive path');
    assert.equal(sha256(await fs.readFile(new URL(name,dir))),sum,name);files++;
  }
  if(entry.name===NILE_USDT) {
    const info=JSON.parse(await fs.readFile(new URL('getcontractinfo.fullnode.json',dir),'utf8'));
    for(const [kind,nodeHex] of [['deployment',info.smart_contract.bytecode],['runtime',info.runtimecode]]) {
      const hex=(await fs.readFile(new URL(`${kind}-bytecode.hex`,dir),'utf8')).trim();
      const bin=await fs.readFile(new URL(`${kind}-bytecode.bin`,dir));
      assert.equal(hex,nodeHex.toLowerCase());assert.equal(bin.toString('hex'),hex);
      assert.equal(bin.length,manifest[kind].bytes);assert.equal(sha256(bin),manifest[kind].sha256);
    }
    assert.equal(manifest.deployment.sha256,NILE_USDT_CODE_SHA256);
    const formatted=await fs.readFile(new URL('runtime-bytecode.formatted.hex',dir),'utf8');
    assert.equal(formatted.replace(/\s/g,''),info.runtimecode.toLowerCase());
    const attached=(await fs.readFile(new URL('references/bytecode.original.txt',dir),'utf8')).trim().toLowerCase();
    assert.equal(attached,info.smart_contract.bytecode.toLowerCase());
  } else assert.equal(manifest.hasDeployedContract,false);
}
console.log(JSON.stringify({verified:true,checksummedFiles:files,network:'nile',mode:'offline-no-wallet-no-rpc'}));
