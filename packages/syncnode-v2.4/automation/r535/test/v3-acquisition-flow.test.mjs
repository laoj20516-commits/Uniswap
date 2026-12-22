import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,TRONLINK_SCRYPT_N} from '../../../../sync-node-tron/scripts/unified-workflow/migration-v3.mjs';
import {buildOfficialExportV3FlowMap,evaluateV3AcquisitionChannel} from '../src/v3-acquisition-flow.mjs';

test('R5.37 flow map never merges keyring path into official V3 consumer',()=>{
 const map=buildOfficialExportV3FlowMap();
 assert.equal(map.separation.doNotMergeInternalKeyringWithOfficialV3,true);
 assert.equal(map.separation.shareExtensionNotAPrerequisite,true);
 assert.equal(map.claims.staticCoreAnalysisEqualsAutomatedAcquisition,false);
 const consumer=map.stages.find(s=>s.id==='windows_inspect_decrypt');
 assert.equal(consumer.consumes,true);
 assert.equal(map.inspectAcceptance.observedTronLinkScryptN,TRONLINK_SCRYPT_N);
 const internal=map.stages.find(s=>s.id==='create_encrypt_store');
 assert.equal(internal.consumes,false);
});

test('channel ready requires nav+holder+V3; Windows reuse alone is insufficient',()=>{
 assert.equal(evaluateV3AcquisitionChannel({WINDOWS_PATH_REUSABLE:true}).V3_ACQUISITION_CHANNEL_READY,false);
 assert.equal(evaluateV3AcquisitionChannel({
  NAV_REACHED_EXPORT_SCREEN:true,
  HOLDER_EXPORT_CONFIRMED:true,
  V3_IN_PWA:true,
  WINDOWS_PATH_REUSABLE:true,
 }).V3_ACQUISITION_CHANNEL_READY,true);
});

test('migration-v3 inspect rejects plaintext private key field (path-3 gate)',()=>{
 assert.throws(()=>inspect(JSON.stringify({
  version:3,
  privateKey:'aa'.repeat(32),
  crypto:{
   cipher:'aes-128-ctr',
   ciphertext:'ab'.repeat(32),
   cipherparams:{iv:'cd'.repeat(16)},
   mac:'ef'.repeat(32),
   kdf:'scrypt',
   kdfparams:{dklen:32,n:65536,r:8,p:1,salt:'11'.repeat(16)},
  },
 })),{message:'KEYSTORE_PLAINTEXT_FIELD'});
});
