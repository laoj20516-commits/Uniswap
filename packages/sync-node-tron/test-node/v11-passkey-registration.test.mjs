import {primaryV11ForCreate,v11SlotSpki} from '../scripts/v11-passkey-registration.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  clearV11PasskeySlot,
  markV11PasskeyProved,
  normalizeV11PasskeySlot,
  upsertV11PasskeySlot,
  v11RegistrationStatus,
  writeV11RegistrationFill,
} from '../scripts/v11-passkey-registration.mjs';
import { p256SignerIdOf } from '../scripts/account-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

/** Uncompressed P-256 SPKI with a fixed test point (not a real authenticator secret). */
const SPKI_PREFIX = '3059301306072a8648ce3d020106082a8648ce3d03010703420004';
const qx1 = '11'.repeat(32);
const qy1 = '22'.repeat(32);
const qx2 = '33'.repeat(32);
const qy2 = '44'.repeat(32);
const spki1 = Buffer.from(SPKI_PREFIX + qx1 + qy1, 'hex').toString('base64url');
const spki2 = Buffer.from(SPKI_PREFIX + qx2 + qy2, 'hex').toString('base64url');

test('normalizeV11PasskeySlot accepts authenticator SPKI and rejects software-key confusion via role', () => {
  const slot = normalizeV11PasskeySlot({
    role: 'primary-windows-hello',
    credentialId: 'ABCDEFGHIJKLMNOPQRSTUV',
    spkiBase64url: spki1,
    algorithm: -7,
    rpId: 'localhost',
    origin: 'http://localhost:8792',
    attachment: 'platform',
  });
  assert.equal(slot.qx, '0x' + qx1);
  assert.equal(slot.signerId, p256SignerIdOf(ethers, { qx: slot.qx, qy: slot.qy }));
  assert.throws(() => normalizeV11PasskeySlot({
    role: 'primary-windows-hello', credentialId: 'ABCDEFGHIJKLMNOPQRSTUV', spkiBase64url: spki1,
    algorithm: -7, rpId: 'localhost', origin: 'http://localhost:8792', attachment: 'cross-platform',
  }), /expects authenticatorAttachment=platform/);
});

test('upsert keeps two distinct authenticator slots and writeV11RegistrationFill is create-draft shaped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v11-reg-'));
  const file = path.join(dir, 'nile-passkey-v11-registration.json');
  let doc = { passkeys: [], rpId: 'localhost', origin: 'http://localhost:8792' };
  const a = normalizeV11PasskeySlot({
    role: 'primary-windows-hello', credentialId: 'ABCDEFGHIJKLMNOPQRSTUV', spkiBase64url: spki1,
    algorithm: -7, rpId: 'localhost', origin: 'http://localhost:8792', attachment: 'platform',
  });
  const b = normalizeV11PasskeySlot({
    role: 'backup-security-key', credentialId: 'WXYZabcdefghijklmnopqr', spkiBase64url: spki2,
    algorithm: -7, rpId: 'localhost', origin: 'http://localhost:8792', attachment: 'cross-platform',
  });
  doc = upsertV11PasskeySlot(doc, a);
  doc = upsertV11PasskeySlot(doc, b);
  doc = markV11PasskeyProved(doc, { role: a.role, credentialId: a.credentialId });
  doc = markV11PasskeyProved(doc, { role: b.role, credentialId: b.credentialId });
  const written = writeV11RegistrationFill(doc, { file });
  assert.equal(written.status.complete, true);
  assert.equal(written.status.bothProved, true);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(raw.passkeys.length, 2);
  assert.equal(raw.passkeys[0].role, 'primary-windows-hello');
  assert.equal(raw.passkeys[1].role, 'backup-security-key');
  assert.equal(raw.passkeys[0].spkiHex, undefined);
  assert.throws(() => upsertV11PasskeySlot(doc, { ...a, role: 'backup-security-key', credentialId: 'ZZZZZZZZZZZZZZZZZZZZZZ' }), /other slot/);
  const cleared = clearV11PasskeySlot(doc, 'primary-windows-hello');
  assert.equal(v11RegistrationStatus(cleared).count, 0);
  assert.equal(v11RegistrationStatus(cleared).legacyBackupCount, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('single primary registration and real prove satisfy create readiness without any backup',()=>{
 const p=normalizeV11PasskeySlot({role:'primary-windows-hello',credentialId:'ABCDEFGHIJKLMNOPQRSTUV',spkiBase64url:spki1,algorithm:-7,rpId:'localhost',origin:'http://localhost:8792',attachment:'platform'});
 let doc={passkeys:[p]};let status=v11RegistrationStatus(doc);
 assert.equal(status.complete,true);assert.equal(status.readyForCreate,false);assert.equal(status.requiredCount,1);
 assert.throws(()=>primaryV11ForCreate(doc),/real UV prove/);
 doc=markV11PasskeyProved(doc,{role:p.role,credentialId:p.credentialId});status=v11RegistrationStatus(doc);
 assert.equal(status.primaryProved,true);assert.equal(status.readyForCreate,true);assert.equal(status.bothProved,false);assert.equal(status.count,1);
 assert.deepEqual(primaryV11ForCreate(doc),doc.passkeys);
 assert.match(status.recoveryNotice,/A 是代理授权的恢复控制者/);assert.match(status.recoveryNotice,/不能恢复旧 SyncAccount/);
});
test('legacy backup record is preserved but never implicitly included in a single-primary create',()=>{
 const primary={role:'primary-windows-hello',attachment:'platform',credentialId:'ABCDEFGHIJKLMNOPQRSTUV',provedAt:new Date().toISOString()};
 const backup={role:'backup-security-key',credentialId:'WXYZabcdefghijklmnopqr',provedAt:null};
 const doc={passkeys:[primary,backup]};assert.deepEqual(primaryV11ForCreate(doc),[primary]);
 assert.equal(doc.passkeys.length,2);assert.equal(v11RegistrationStatus(doc).legacyBackupCount,1);assert.equal(v11RegistrationStatus(doc).readyForCreate,true);
});
test('backup-only, duplicate-primary, malformed prove and wrong attachment cannot satisfy the create gate',()=>{
 const p={role:'primary-windows-hello',attachment:'platform',credentialId:'ABCDEFGHIJKLMNOPQRSTUV',provedAt:new Date().toISOString()};
 assert.throws(()=>primaryV11ForCreate({passkeys:[{...p,role:'backup-security-key'}]}),/exactly one/);
 assert.throws(()=>primaryV11ForCreate({passkeys:[p,p]}),/exactly one/);
 assert.throws(()=>primaryV11ForCreate({passkeys:[{...p,provedAt:'bad'}]}),/real UV/);
 assert.throws(()=>primaryV11ForCreate({passkeys:[{...p,attachment:'cross-platform'}]}),/platform/);
});
test('public SPKI reconstruction supports prove after restart without registering a replacement key',()=>{
 assert.equal(v11SlotSpki({qx:'0x'+qx1,qy:'0x'+qy1}),Buffer.from(spki1,'base64url').toString('hex'));
 assert.throws(()=>v11SlotSpki({qx:'bad',qy:'0x'+qy1}),/public key/);
});
