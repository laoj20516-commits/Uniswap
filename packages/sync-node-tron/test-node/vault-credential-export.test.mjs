import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {A,B,KEY_A} from './helpers/unified-workflow-harness.mjs';
import {p256Passkey} from './helpers/p256-passkey.mjs';
import {fakeAcl} from './helpers/fake-acl.mjs';
import {exportVaultCredential,writeCredentialFile} from '../scripts/unified-workflow/vault-credential-export.mjs';
import {createOwnerVaultService} from '../scripts/unified-workflow/owner-vault-service.mjs';
import {deriveVaultOwner} from '../scripts/unified-workflow/owner-vault-signer.mjs';
import {Trx} from '../scripts/unified-workflow/tron-adapters.mjs';
import {hexAddress,walletSessionMessage} from '../scripts/unified-workflow/policy.mjs';
import {createVault,parseVaultEnvelope} from '../scripts/local-wallet-vault.mjs';
import {openLocalWalletStore} from '../scripts/local-wallet-store.mjs';
import {openSponsorStore} from '../scripts/resource-sponsor-store.mjs';

const ORIGIN='https://localhost:8785',VAULT_ID='owner-vault-export-test';
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function fixture(t,{userOwner=A,revoked=false,disabled=false,register=true,publicKey=null,transports='["internal","hybrid"]'}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-vault-export-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const passkey=p256Passkey({rpId:'localhost',origin:ORIGIN}),prfInput=randomBytes(32);
 const envelope=createVault({privateKeyHex:KEY_A,prfInput,prfOutput:passkey.prf(prfInput),recoveryKey:randomBytes(32),vaultId:VAULT_ID,rpId:'localhost',
  credentialId:passkey.credentialId,deriveOwner:deriveVaultOwner,expectedOwner:deriveVaultOwner(KEY_A)});
 const vaultFile=path.join(root,'local-wallet-vault.json');fs.writeFileSync(vaultFile,JSON.stringify(envelope));
 const dbFile=path.join(root,'local-wallet.sqlite'),sponsor=openSponsorStore({file:dbFile});
 openLocalWalletStore({db:sponsor.db,tx:w=>sponsor.tx(w)});
 const at=new Date().toISOString();
 sponsor.db.prepare('INSERT INTO lw_users (user_id, username, display_name, owner_hex41, created_at, disabled) VALUES (?,?,?,?,?,?)').run('u1','owner','Owner',hexAddress(userOwner),at,disabled?1:0);
 if(register)sponsor.db.prepare('INSERT INTO lw_credentials (credential_id, user_id, public_key, counter, transports, created_at, revoked_at) VALUES (?,?,?,?,?,?,?)')
  .run(passkey.credentialId,'u1',publicKey??passkey.publicKeyCose,3,transports,at,revoked?at:null);
 sponsor.close();
 return {root,passkey,vaultFile,dbFile,args:{vaultFile,vaultId:VAULT_ID,owner:A,dbFile,origin:ORIGIN}};
}

test('should export a credential record that starts the V2.5 Owner vault and verifies a real passkey assertion, without writing the database',async t=>{
 const f=fixture(t),before=sha(f.dbFile),acl=fakeAcl();
 const credential=exportVaultCredential(f.args);
 assert.deepEqual(credential,{credentialId:f.passkey.credentialId,rpId:'localhost',publicKey:Buffer.from(f.passkey.publicKeyCose).toString('base64url'),counter:3,transports:['internal','hybrid']});
 assert.equal(sha(f.dbFile),before);
 const out=path.join(f.root,'private','owner-vault-credential.json');
 assert.equal(writeCredentialFile(out,credential,{acl,repoRoot:null}),out);
 assert.deepEqual(acl.inspect(out).problems,[]);assert.deepEqual(acl.inspect(path.dirname(out)).problems,[]);
 const loaded=JSON.parse(fs.readFileSync(out,'utf8'));
 const vault=createOwnerVaultService({envelope:parseVaultEnvelope(fs.readFileSync(f.vaultFile,'utf8')),trusted:{vaultId:VAULT_ID,rpId:loaded.rpId,credentialId:loaded.credentialId},
  credential:{publicKey:new Uint8Array(Buffer.from(loaded.publicKey,'base64url')),counter:loaded.counter,transports:loaded.transports},owner:A,origin:ORIGIN});
 const id=randomUUID(),expiresAt=Date.now()+300000,message=walletSessionMessage({origin:ORIGIN,owner:A,nonce:id,expiresAt});
 const options=await vault.sessionOptions({id,message});
 assert.deepEqual(options.allowCredentials,[{id:f.passkey.credentialId,type:'public-key',transports:['internal','hybrid']}]);
 for(let i=0;i<3;i++)f.passkey.assert(options);
 const login=await vault.signSession(f.passkey.assert(options));
 assert.equal(hexAddress(await Trx.verifyMessageV2(message,login.signature)),A);
});

test('should refuse to export when the vault, the registered credential or the target origin do not belong together',async t=>{
 const expectCode=(f,code,over={})=>assert.throws(()=>exportVaultCredential({...f.args,...over}),e=>e.code===code,code);
 const f=fixture(t);
 expectCode(f,'VAULT_ID_MISMATCH',{vaultId:'other-vault'});
 expectCode(f,'VAULT_OWNER_MISMATCH',{owner:B});
 assert.throws(()=>exportVaultCredential({...f.args,origin:'https://evil.example'}),/rpId does not serve this origin/);
 expectCode(fixture(t,{register:false}),'CREDENTIAL_NOT_FOUND');
 expectCode(fixture(t,{revoked:true}),'CREDENTIAL_REVOKED');
 expectCode(fixture(t,{disabled:true}),'USER_DISABLED');
 expectCode(fixture(t,{userOwner:B}),'CREDENTIAL_OWNER_MISMATCH');
 expectCode(fixture(t,{publicKey:Buffer.alloc(77,0xff)}),'CREDENTIAL_KEY_UNSUPPORTED');
 expectCode(fixture(t,{publicKey:Buffer.from([0x05])}),'CREDENTIAL_KEY_UNSUPPORTED');
 expectCode(fixture(t,{publicKey:Buffer.concat([Buffer.from('a501020338222002215830','hex'),Buffer.alloc(48,1),Buffer.from('225830','hex'),Buffer.alloc(48,1)])}),'CREDENTIAL_KEY_UNSUPPORTED');
 expectCode(fixture(t,{transports:'internal'}),'CREDENTIAL_ROW_INVALID');
 expectCode(f,'DB_MISSING',{dbFile:path.join(f.root,'absent.sqlite')});
});

test('should write the credential file exclusively and only outside the repository',t=>{
 const f=fixture(t),credential=exportVaultCredential(f.args),out=path.join(f.root,'private','credential.json');
 writeCredentialFile(out,credential,{acl:fakeAcl(),repoRoot:null});
 assert.throws(()=>writeCredentialFile(out,credential,{acl:fakeAcl(),repoRoot:null}),e=>e.code==='EEXIST');
 assert.throws(()=>writeCredentialFile(path.join(f.root,'in-repo','credential.json'),credential,{acl:fakeAcl(),repoRoot:f.root}),e=>e.code==='INSIDE_REPO');
 assert.throws(()=>writeCredentialFile('credential.json',credential,{acl:fakeAcl(),repoRoot:null}),e=>e.code==='BAD_INPUT');
});
