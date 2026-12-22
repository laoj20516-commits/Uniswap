import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createVaultWithPassword,unlockWithPassword,derivePasswordIkm,mixedPasswordKey,AUTH_MODE_PASSWORD_V1,PASSWORD_CREDENTIAL_ID,PASSWORD_SCRYPT} from '../scripts/password-vault.mjs';
import {createPasswordUnlockSessions} from '../scripts/unified-workflow/owner-password-session.mjs';
import {deriveVaultOwner} from '../scripts/unified-workflow/owner-vault-signer.mjs';
import {KEY_A} from './helpers/unified-workflow-harness.mjs';

const serverKey=()=>new Uint8Array(randomBytes(32));
const expected=()=>deriveVaultOwner(KEY_A);

test('PASSWORD_V1 wrap/unwrap succeeds with correct password and serverKey',()=>{
 const sk=serverKey(),password='correct-v3-password-'+randomBytes(4).toString('hex');
 const vaultId='vault-test1',rpId='localhost';
 const sealed=createVaultWithPassword({privateKeyHex:KEY_A,password,serverKey:sk,vaultId,rpId,deriveOwner:deriveVaultOwner,expectedOwner:expected()});
 assert.equal(sealed.authMode,AUTH_MODE_PASSWORD_V1);
 assert.equal(sealed.credentialId,PASSWORD_CREDENTIAL_ID);
 assert.ok(sealed.passwordKdf.salt);
 assert.equal(sealed.passwordKdf.N,PASSWORD_SCRYPT.N);
 assert.ok(!JSON.stringify(sealed.envelope).includes(password));
 assert.ok(!JSON.stringify(sealed.envelope).includes(KEY_A));
 wipeWrap(sealed);
 const unlocked=unlockWithPassword({envelope:sealed.envelope,password,serverKey:sk,vaultId,passwordKdf:sealed.passwordKdf,trusted:{vaultId,rpId,credentialId:PASSWORD_CREDENTIAL_ID},deriveOwner:deriveVaultOwner,expectedOwner:expected()});
 assert.equal(unlocked.privateKeyHex,KEY_A);
 assert.equal(unlocked.owner.hex41,expected().hex41);
 unlocked.wrapKey.fill(0);
});

test('PASSWORD_V1 rejects wrong password',()=>{
 const sk=serverKey(),password='right-password';
 const vaultId='vault-test2',rpId='localhost';
 const sealed=createVaultWithPassword({privateKeyHex:KEY_A,password,serverKey:sk,vaultId,rpId,deriveOwner:deriveVaultOwner,expectedOwner:expected()});
 wipeWrap(sealed);
 assert.throws(()=>unlockWithPassword({envelope:sealed.envelope,password:'wrong-password',serverKey:sk,vaultId,passwordKdf:sealed.passwordKdf,trusted:{vaultId,rpId,credentialId:PASSWORD_CREDENTIAL_ID},deriveOwner:deriveVaultOwner,expectedOwner:expected()}));
});

test('PASSWORD_V1 dual-factor: password alone or serverKey alone cannot unwrap',()=>{
 const sk=serverKey(),password='dual-factor-password';
 const vaultId='vault-test3',rpId='localhost';
 const sealed=createVaultWithPassword({privateKeyHex:KEY_A,password,serverKey:sk,vaultId,rpId,deriveOwner:deriveVaultOwner,expectedOwner:expected()});
 wipeWrap(sealed);
 const salt=Buffer.from(sealed.passwordKdf.salt,'base64url');
 const ikm=derivePasswordIkm(password,salt);
 // Password IKM without server mix is not the wrap key used at seal time.
 assert.throws(()=>unlockWithPassword({envelope:sealed.envelope,password,serverKey:serverKey(),vaultId,passwordKdf:sealed.passwordKdf,trusted:{vaultId,rpId,credentialId:PASSWORD_CREDENTIAL_ID},deriveOwner:deriveVaultOwner,expectedOwner:expected()}));
 // Mixing with wrong purpose / salt binding fails.
 const bad=mixedPasswordKey(sk,'PRF',vaultId,sealed.passwordKdf.salt,ikm);
 assert.notDeepEqual(bad,mixedPasswordKey(sk,'PASSWORD',vaultId,sealed.passwordKdf.salt,ikm));
 ikm.fill(0);bad.fill(0);
});

test('unlock session TTL expiry and lock wipe reject further use',()=>{
 let now=1_000_000;
 const sessions=createPasswordUnlockSessions({ttlMs:60_000,now:()=>now});
 const wrapKey=new Uint8Array(randomBytes(32));
 const owner='41'+'a'.repeat(40);
 const created=sessions.create({owner,vaultId:'vault-x',wrapKey});
 assert.equal(created.ttlMs,60_000);
 assert.equal(sessions.status(owner).mode,'PASSWORD_SESSION');
 assert.equal(sessions.status(owner).unlocked,true);
 const live=sessions.require(created.unlockToken);
 assert.equal(live.wrapKey.length,32);
 now+=60_001;
 assert.throws(()=>sessions.require(created.unlockToken),/expired|missing/i);
 assert.equal(sessions.status(owner).unlocked,false);
 const wrap2=new Uint8Array(randomBytes(32));
 const again=sessions.create({owner:'41'+'b'.repeat(40),vaultId:'vault-y',wrapKey:wrap2});
 assert.equal(sessions.lock(again.unlockToken).locked,true);
 assert.throws(()=>sessions.require(again.unlockToken));
 sessions.close();
});

function wipeWrap(sealed){if(sealed.wrapKey){sealed.wrapKey.fill(0);sealed.wrapKey=null;}}
