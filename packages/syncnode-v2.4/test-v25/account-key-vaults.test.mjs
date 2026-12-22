import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {createAccountKeyVaults} from '../server/account-key-vaults.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';

test('independent encrypted vaults persist; unlock, lock and revoke never cross accounts',{timeout:60000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'multi-owner-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const options={root,serverKey:randomBytes(32),origin:'https://localhost',rpId:'localhost',acl:fakeAcl(),repoRoot:null};
 const registry=createAccountKeyVaults(options),keys=['11'.repeat(32),'22'.repeat(32)];
 const owners=keys.map(key=>deriveVaultOwner(key)),bundles=owners.map(o=>registry.get(o.hex41));
 assert.notEqual(bundles[0].dir,bundles[1].dir);
 assert.notEqual(bundles[0].backupSource.file,bundles[1].backupSource.file);
 assert.equal(registry.get(owners[0].base58),bundles[0]);
 for(let index=0;index<2;index++){
  const b=bundles[index],context={id:'migration-'+index,expiresAt:Date.now()+60000,ownerAddress:b.owner,authorizationPlanHash:'ab'.repeat(32),backupHash:'cd'.repeat(32)};
  const challenge={purpose:'SyncNode.V25.OwnerKeyMigration.InitializeOnly',ownerAddress:b.owner,migrationId:context.id,origin:options.origin,expiresAt:context.expiresAt};
  const result=await b.vault.initializeMigrationWithPassword('test-password-'+index,context,challenge,async()=>{},async params=>createVault({
   privateKeyHex:keys[index],prfInput:Buffer.from(params.prfInput,'base64url'),prfOutput:Buffer.from(params.prfKey,'base64url'),
   recoveryKey:Buffer.from(params.recoveryKey,'base64url'),vaultId:params.vaultId,rpId:params.rpId,credentialId:params.credentialId,
   deriveOwner:deriveVaultOwner,expectedOwner:{hex41:b.owner},
  }));
  assert.equal(result.readbackVerified,true);
  assert.equal(b.vault.unlockStatus(b.owner).unlocked,false);
  assert.ok(!fs.readFileSync(path.join(b.dir,'owner-key-vault.json'),'utf8').includes(keys[index]));
 }
 const restarted=createAccountKeyVaults(options),a=restarted.get(owners[0].hex41),b=restarted.get(owners[1].hex41);
 const unlockedA=await a.vault.unlockPassword('test-password-0');
 const unlockedB=await b.vault.unlockPassword('test-password-1');
 assert.throws(()=>b.vault.requireUnlock(unlockedA.unlockToken));
 await assert.rejects(()=>b.vault.unlockPassword('test-password-0'));
 a.vault.lockPasswordOwner(a.owner);
 assert.equal(a.vault.unlockStatus(a.owner).unlocked,false);
 assert.equal(b.vault.unlockStatus(b.owner).unlocked,true);
 const againA=await a.vault.unlockPassword('test-password-0');
 await a.vault.revoke(a.owner,againA.unlockToken);
 assert.equal(a.vault.status().configured,false);
 assert.equal(b.vault.status().configured,true);
 assert.ok(b.vault.requireUnlock(unlockedB.unlockToken));
 for(const item of [...bundles,a,b])item.vault.unlockSessions.close();
});

test('invalid Owner cannot become a filesystem path',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'multi-owner-path-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const registry=createAccountKeyVaults({root,serverKey:randomBytes(32),origin:'https://localhost',rpId:'localhost',acl:fakeAcl(),repoRoot:null});
 for(const owner of ['../escape','',null,'41/../../escape'])assert.throws(()=>registry.get(owner));
 assert.equal(fs.readdirSync(root).length,0);
});

test('an Owner seen before the legacy vault was initialized resolves to it afterwards, as after a restart',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'multi-owner-legacy-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const owner=deriveVaultOwner('11'.repeat(32)).hex41,other=deriveVaultOwner('22'.repeat(32)).hex41;
 const legacyState={configured:false,owner:null};
 const vault={status:()=>({...legacyState})};
 const options={root,serverKey:randomBytes(32),origin:'https://localhost',rpId:'localhost',legacy:{vault},acl:fakeAcl(),repoRoot:null};
 const registry=createAccountKeyVaults(options);
 const before=registry.get(owner),otherBundle=registry.get(other);
 assert.equal(before.legacy,false);
 Object.assign(legacyState,{configured:true,owner});
 const live=registry.get(owner),restarted=createAccountKeyVaults(options).get(owner);
 assert.equal(restarted.vault,vault);
 assert.equal(live.vault,restarted.vault);
 assert.equal(live.legacy,true);
 assert.equal(registry.get(other),otherBundle);
 assert.notEqual(registry.get(other).vault,vault);
 for(const b of [before,otherBundle])b.vault.unlockSessions.close();
});

test('existing legacy owner is reused without moving or overwriting its files',()=>{
 const owner=deriveVaultOwner('11'.repeat(32)).hex41;
 const vault={status:()=>({configured:true,owner})};
 const registry=createAccountKeyVaults({root:path.join(os.tmpdir(),'unused-account-vault'),serverKey:randomBytes(32),origin:'https://localhost',rpId:'localhost',legacy:{vault},repoRoot:null});
 assert.equal(registry.get(owner).vault,vault);assert.equal(registry.get(owner).legacy,true);
});

