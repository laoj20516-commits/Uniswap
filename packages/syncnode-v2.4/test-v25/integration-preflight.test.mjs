import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {integrationPreflight} from '../server/integration-preflight.mjs';
const location=name=>path.resolve('synthetic-config',name);
const config=()=>({r52:true,origin:'https://localhost:8785',dataDir:location('ledger'),v24StateFile:location('state.json'),signerDir:location('signer'),v24ApprovalRelay:{origin:'https://localhost:8443',adminTokenFile:location('token')},v24DeviceOwners:{device:['synthetic-owner']},ownerKeyVault:{dir:location('vault'),serverKeyFile:location('server-key')}});
test('missing config fails closed and never claims readiness',()=>{
 const r=integrationPreflight();assert.ok(r.blockers.includes('PUBLIC_CONFIG_REQUIRED'));assert.equal(r.ownerKeyVaultReady,false);assert.equal(r.productionReady,false);
});
test('valid structural configuration does not access configured paths or imply runtime acceptance',()=>{
 const files=[];const r=integrationPreflight({config:config(),isFile:f=>{files.push(f);return true;}});
 assert.equal(r.structuralChecksPassed,true);assert.equal(r.chainVerified,false);assert.equal(r.ownerKeyVaultReady,false);
 assert.ok(files.every(f=>!f.includes('synthetic-config')));assert.ok(r.runtimeChecksRequired.includes('PRIVATE_PATH_AND_ACL'));
});
test('missing upstream source is an explicit blocker',()=>{
 const r=integrationPreflight({config:config(),isFile:f=>!f.endsWith('owner-key-vault.mjs')});assert.equal(r.structuralChecksPassed,false);assert.ok(r.blockers.some(b=>b.startsWith('SOURCE_MISSING:')));
});
test('rejects absent relay bindings, insecure origin and conflicting vault modes without echoing inputs',()=>{
 const c=config();c.origin='http://localhost';c.v24DeviceOwners={};c.ownerVault={};c.v24ApprovalRelay.adminTokenFile='SENSITIVE_SENTINEL';
 const r=integrationPreflight({config:c,isFile:()=>true});
 for(const b of ['WORKFLOW_HTTPS_ORIGIN_REQUIRED','DEVICE_OWNER_BINDINGS_REQUIRED','CONFLICTING_VAULT_MODES','HTTPS_RELAY_CONFIG_REQUIRED'])assert.ok(r.blockers.includes(b));
 assert.ok(!JSON.stringify(r).includes('SENSITIVE_SENTINEL'));
});
