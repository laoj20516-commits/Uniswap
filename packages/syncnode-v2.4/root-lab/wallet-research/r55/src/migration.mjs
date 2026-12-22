// R5.5 checks the authorized V3 backup path against wallet A.
// It does not read TronLink or imToken private files, and it does not broadcast.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { base58FromHex41, deriveOwnerHex41 } from '../../../../../../packages/sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { createOwnerKeyVault, keyCustodyReport } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import { deriveVaultOwner } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import { createFileSigner, initializeIndependentSigner } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/signer.mjs';
import { DEVICE_APPROVAL_DOMAIN, createDeviceApprovalGate, createV24DeviceRegistry } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import { STATES, digest, hexAddress } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/policy.mjs';
import { ethers } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import { pairedDevice } from '../../../../../../packages/sync-node-tron/test-node/helpers/paired-device.mjs';

const require = createRequire(import.meta.url);
const { decryptKeystore } = require('../../../../../../packages/sync-node-tron/scripts/tl-keyring-match-verify.cjs');

export const WALLET_A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const WORKFLOW_STATES = ['UNINITIALIZED', 'WALLET_CONNECTED', 'SIGNER_CONFIGURED', 'PERMISSION_PREPARED', 'AWAITING_OWNER_APPROVAL', 'PERMISSION_BROADCASTED', 'PERMISSION_VERIFIED', 'SIGNER_VERIFIED', 'STANDING_ACTIVE', 'EXECUTING', 'COMPLETED', 'FAILED'];

function scrubFile(file) {
  if (!file || !fs.existsSync(file)) return;
  const size = fs.statSync(file).size;
  const fd = fs.openSync(file, 'r+');
  try {
    fs.writeSync(fd, Buffer.alloc(size), 0, size, 0);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.unlinkSync(file);
}

/** Frozen path 3. The returned object has the derived address only. */
export async function assessGeneratedV3(password) {
  const wallet = ethers.Wallet.createRandom();
  const json = await ethers.encryptKeystoreJson(
    { address: wallet.address, privateKey: wallet.privateKey },
    password,
    { scrypt: { N: 1024, r: 8, p: 1 } },
  );
  const scalar = decryptKeystore(json, password);
  const owner = deriveVaultOwner(scalar);
  const helperAgrees = owner.base58 === base58FromHex41(deriveOwnerHex41(scalar));
  return {
    recognizedV3: true,
    decrypted: true,
    derivedAddress: owner.base58,
    helperAgrees,
    matchesWalletA: owner.hex41 === hexAddress(WALLET_A),
  };
}

export function v3PasswordRejected(json, password) {
  try {
    decryptKeystore(json, password);
    return false;
  } catch {
    return true;
  }
}

export async function generatedV3Json(password) {
  const wallet = ethers.Wallet.createRandom();
  return ethers.encryptKeystoreJson(
    { address: wallet.address, privateKey: wallet.privateKey },
    password,
    { scrypt: { N: 1024, r: 8, p: 1 } },
  );
}

export function rejectNonV3(text) {
  try {
    decryptKeystore(text, 'unused');
    return false;
  } catch {
    return true;
  }
}

export function custodyGap() {
  const report = keyCustodyReport(null);
  return { problem: report.problem, supported: report.supported, backupConfigured: false };
}

export function vaultInitializationGate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r55-vault-'));
  try {
    const vault = createOwnerKeyVault({
      dir,
      serverKey: randomBytes(32),
      rpId: 'syncnode.tail99c1b6.ts.net',
      origin: 'https://syncnode.tail99c1b6.ts.net',
      explicitMigration: true,
      keySource: null,
    });
    const status = vault.status();
    const acquisition = vault.acquisitionStatus();
    return {
      initialized: status.configured === true,
      configured: status.configured,
      explicitMigrationRequired: status.explicitMigration === true,
      keySourceProblem: acquisition.problem,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function verifyServerIndependentSigner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r55-signer-'));
  let keyFile = null;
  try {
    const created = initializeIndependentSigner(dir);
    keyFile = created.keyFile;
    const signer = createFileSigner({ address: created.address, keyFile });
    const digestHex = randomBytes(32).toString('hex');
    const signature = await signer.signDigest(digestHex);
    const recovered = `41${ethers.recoverAddress(`0x${digestHex}`, `0x${signature}`).slice(2).toLowerCase()}`;
    return {
      serverModule: true,
      digestRecovered: recovered === signer.address,
      signerAddress: base58FromHex41(signer.address),
      matchesWalletA: recovered === hexAddress(WALLET_A),
    };
  } finally {
    try { scrubFile(keyFile); } catch { /* the directory removal below still runs */ }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function verifyDeviceApprovalJoint() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r55-device-'));
  try {
    const device = pairedDevice(dir);
    const now = 1_700_000_000_000;
    const owner = hexAddress(WALLET_A);
    const plan = { id: 'r55-device-check', walletAddress: owner, expiresAt: now + 60_000, purpose: 'R55_DEVICE_APPROVAL_CHECK' };
    const planHash = digest(plan);
    const gate = createDeviceApprovalGate({
      registry: createV24DeviceRegistry({ stateFile: device.stateFile, log() {} }),
      now: () => now,
      deviceOwners: { [device.deviceId]: [WALLET_A] },
      requireBinding: true,
    });
    await gate.verify(plan, device.approve({ plan, planHash }, { workflowId: plan.id, expiresAt: now + 30_000 }));
    const otherOwner = hexAddress('TVFaezxZfa6pCvTvQUGUG43JKLvhoVTSGo');
    const other = { ...plan, walletAddress: otherOwner };
    let foreignOwnerRejected = false;
    try {
      await gate.verify(other, device.approve({ plan: other, planHash: digest(other) }, { workflowId: other.id, ownerAddress: other.walletAddress, expiresAt: now + 30_000 }));
    } catch (error) {
      foreignOwnerRejected = error.code === 'DEVICE_OWNER_NOT_BOUND';
    }
    return {
      domain: DEVICE_APPROVAL_DOMAIN,
      planBound: true,
      foreignOwnerRejected,
      workflowStateCount: STATES.length,
      statesUnchanged: STATES.length === WORKFLOW_STATES.length && WORKFLOW_STATES.every((state, index) => STATES[index] === state),
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export async function runMigrationValidation(password) {
  const formatProbe = await assessGeneratedV3(password);
  const custody = custodyGap();
  const vault = vaultInitializationGate();
  const signer = await verifyServerIndependentSigner();
  const deviceApproval = await verifyDeviceApprovalJoint();
  return {
    mode: 'R55_REAL_WALLET_AUTHORIZED_MIGRATION',
    walletA: WALLET_A,
    authorizedFormat: 'AUTHORIZED_V3_BACKUP',
    formatProbe,
    unknownFormatRejected: rejectNonV3('{"format":"syncnode-r53-test-wallet-v1"}'),
    keyCustody: custody,
    ownerKeyVault: vault,
    independentSigner: signer,
    deviceApproval,
    addressVerified: false,
    realWalletRecovered: false,
    nileBroadcast: false,
    nileReceipt: null,
    externalWalletRead: false,
    rootTreatedAsKeyExport: false,
    note: 'No authorized V3 backup for wallet A is configured. A generated keystore and the server signer are not wallet A. Nile was not broadcast.',
  };
}
