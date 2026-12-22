import test from 'node:test';
import assert from 'node:assert/strict';
import {operationsFor} from '../root-lab/wallet-research/r559/src/core.mjs';
import {BUSINESS_OPERATIONS, operationsBitmap, CONTRACT_TYPE_TRIGGER_SMART_CONTRACT} from '../../sync-node-tron/scripts/native-permission-core.mjs';

test('production Active #3 bitmap matches the R5.59 contract type 31 bitmap', () => {
  assert.equal(CONTRACT_TYPE_TRIGGER_SMART_CONTRACT, 31);
  assert.equal(BUSINESS_OPERATIONS, operationsBitmap([31]));
  assert.equal(BUSINESS_OPERATIONS, operationsFor([31]));
});

test('R5.33-A admits Windows dual-file deposit paths and rejects browser keystore upload', async () => {
  const {readFileSync} = await import('node:fs');
  const source = readFileSync(new URL('../server/v25-main.mjs', import.meta.url), 'utf8');
  assert.match(source, /authorizedBackupFile/);
  assert.match(source, /authorizedBackupPasswordFile/);
  assert.match(source, /createOwnerBackupDeposit/);
  assert.match(source, /authorizedBackupSource/);
  assert.doesNotMatch(source, /admitted only through the approved migration upload/);
  assert.match(source, /persistApprovedKeystore/);
  const workflow = readFileSync(new URL('../server/v25-workflow.mjs', import.meta.url), 'utf8');
  assert.match(workflow, /AUTHORIZED_LOCAL_V3/);
  assert.match(workflow, /owner-backup\/deposit/);
  assert.doesNotMatch(workflow, /APPROVED_UPLOAD_ONLY/);
  assert.match(workflow, /onlyKeys\(req\.body,\['consent','deviceRequestId','response'\]\)/);
});

test('R5.33-A iOS intake is TronLink Copy/QR first (Share Extension optional)', async () => {
  const {readFileSync} = await import('node:fs');
  const app = readFileSync(new URL('../ios/Sources/WalletBindAndDepositView.swift', import.meta.url), 'utf8');
  const clip = readFileSync(new URL('../ios/Sources/KeystoreClipboardImport.swift', import.meta.url), 'utf8');
  const qr = readFileSync(new URL('../ios/Sources/KeystoreQRImport.swift', import.meta.url), 'utf8');
  assert.match(app, /粘贴 Keystore/);
  assert.match(app, /扫描 Keystore/);
  assert.match(app, /KeystoreQRPhotoImport/);
  assert.match(clip, /KeystoreClipboardImport/);
  assert.match(qr, /KeystoreQRImport/);
  const source = readFileSync(new URL('../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs', import.meta.url), 'utf8');
  assert.match(source, /unsealPasswordFromDisk|isDpapiPasswordFile/);
});

test('R5.33-A dual intake tags LOCAL_EXTENSION and IOS_TRONLINK into one writer', async () => {
  const {readFileSync} = await import('node:fs');
  const intake = readFileSync(new URL('../../sync-node-tron/scripts/unified-workflow/owner-backup-intake.mjs', import.meta.url), 'utf8');
  const writer = readFileSync(new URL('../../sync-node-tron/scripts/unified-workflow/owner-backup-writer.mjs', import.meta.url), 'utf8');
  const local = readFileSync(new URL('../../sync-node-tron/scripts/unified-workflow/owner-backup-local-extension.mjs', import.meta.url), 'utf8');
  const deposit = readFileSync(new URL('../../sync-node-tron/scripts/unified-workflow/owner-backup-deposit.mjs', import.meta.url), 'utf8');
  assert.match(intake, /LOCAL_EXTENSION/);
  assert.match(intake, /IOS_TRONLINK/);
  assert.match(writer, /writeAuthorizedDualFiles/);
  assert.match(local, /LevelDB|INTAKE_REFUSED/);
  assert.match(deposit, /BACKUP_INTAKE_IOS_TRONLINK/);
});
