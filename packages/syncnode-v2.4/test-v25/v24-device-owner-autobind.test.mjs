import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {resolveAutobindOwnerHex41,startV24DeviceOwnerAutobind} from '../server/v24-device-owner-autobind.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

const A='41'+'aa'.repeat(20);

test('resolveAutobindOwnerHex41 prefers autoBindOwner then migrationOwner then unique binding',()=>{
 assert.equal(resolveAutobindOwnerHex41({autoBindOwner:A}),A);
 assert.equal(resolveAutobindOwnerHex41({migrationOwner:A}),A);
 assert.equal(resolveAutobindOwnerHex41({deviceOwners:{d1:[A],d2:[A]}}),A);
 assert.throws(()=>resolveAutobindOwnerHex41({deviceOwners:{}}),/autoBindOwner/);
 assert.throws(()=>resolveAutobindOwnerHex41({deviceOwners:{d1:[A],d2:['41'+'bb'.repeat(20)]}}),/autoBindOwner/);
});

test('autobind writes new deviceId into live mutable deviceOwners and persists config',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'autobind-'));
 const stateFile=path.join(dir,'relay-state.json');
 const configPath=path.join(dir,'v25-config.json');
 const deviceId='ab'.repeat(32);
 fs.writeFileSync(stateFile,JSON.stringify({devices:{[deviceId]:{deviceId,deviceType:'p256',publicKey:'x',registeredAt:1}}}));
 fs.writeFileSync(configPath,JSON.stringify({v24DeviceOwners:{}},null,4)+'\n');
 const deviceOwners={};
 const logs=[];
 const ctl=startV24DeviceOwnerAutobind({
  stateFile,
  deviceOwners,
  configPath,
  resolveOwnerHex41:()=>A,
  intervalMs:60_000,
  log:(m)=>logs.push(m),
 });
 try{
  ctl.flush();
  assert.deepEqual(deviceOwners[deviceId],[base58FromHex41(A)]);
  const persisted=JSON.parse(fs.readFileSync(configPath,'utf8'));
  assert.deepEqual(persisted.v24DeviceOwners[deviceId],deviceOwners[deviceId]);
  assert.ok(logs.some(l=>/autobind/.test(l)));
 }finally{
  ctl.close();
  fs.rmSync(dir,{recursive:true,force:true});
 }
});

test('autobind never rebinds or shares a device already bound to another Owner',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'autobind-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const stateFile=path.join(dir,'relay-state.json');
 const configPath=path.join(dir,'v25-config.json');
 const B='41'+'bb'.repeat(20);
 const walletADevice='cd'.repeat(32);
 const freshDevice='ef'.repeat(32);
 fs.writeFileSync(stateFile,JSON.stringify({devices:{
  [walletADevice]:{deviceId:walletADevice,deviceType:'p256',publicKey:'x',registeredAt:1},
  [freshDevice]:{deviceId:freshDevice,deviceType:'p256',publicKey:'y',registeredAt:2},
 }}));
 const walletABinding=[base58FromHex41(A)];
 fs.writeFileSync(configPath,JSON.stringify({v24DeviceOwners:{[walletADevice]:walletABinding}},null,4)+'\n');
 const deviceOwners={[walletADevice]:[...walletABinding]};
 const logs=[];
 const ctl=startV24DeviceOwnerAutobind({stateFile,deviceOwners,configPath,resolveOwnerHex41:()=>B,intervalMs:60_000,log:m=>logs.push(m)});
 t.after(()=>ctl.close());
 ctl.flush();
 assert.deepEqual(deviceOwners[walletADevice],walletABinding);
 assert.deepEqual(deviceOwners[freshDevice],[base58FromHex41(B)]);
 const persisted=JSON.parse(fs.readFileSync(configPath,'utf8'));
 assert.deepEqual(persisted.v24DeviceOwners[walletADevice],walletABinding);
 assert.ok(logs.some(l=>/skip cdcdcdcdcdcdcdcd/.test(l)));
});
