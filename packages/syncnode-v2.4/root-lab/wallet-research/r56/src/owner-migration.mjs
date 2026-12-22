// R5.6 identity gate for wallet A's authorized V3 backup.
// Decryption uses the frozen decryptKeystore path. A matching test key is not wallet A.
// This module does not write an Owner KeyVault and does not broadcast.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { base58FromHex41, deriveOwnerHex41 } from '../../../../../../packages/sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { keyCustodyReport } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import { deriveVaultOwner } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import { STATES, hexAddress } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/policy.mjs';
import { ethers } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import { verifyDeviceApprovalJoint } from '../../r55/src/migration.mjs';

const require = createRequire(import.meta.url);
const { decryptKeystore } = require('../../../../../../packages/sync-node-tron/scripts/tl-keyring-match-verify.cjs');

export const WALLET_A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const CHALLENGE_LABEL = 'SyncNode R5.6 owner challenge';

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/(?:\r?\n)+$/, '');
}

function blocked(extra) {
  return {
    walletA: WALLET_A,
    decrypted: false,
    addressVerified: false,
    ownerChallengeVerified: false,
    ownerKeyVaultInitialized: false,
    vaultInitialization: 'REQUIRES_EXISTING_EXPLICIT_MIGRATION',
    nileBroadcast: false,
    nileReceipt: null,
    externalWalletRead: false,
    ...extra,
  };
}

export function resolveAuthorizedSource(env = process.env) {
  if (typeof env.V25_CONFIG === 'string' && env.V25_CONFIG.length > 0) {
    try {
      const config = JSON.parse(fs.readFileSync(env.V25_CONFIG, 'utf8').replace(/^\uFEFF/, ''));
      const vault = config?.ownerKeyVault;
      if (typeof vault?.authorizedBackupFile === 'string' && typeof vault?.authorizedBackupPasswordFile === 'string') {
        return { file: vault.authorizedBackupFile, passwordFile: vault.authorizedBackupPasswordFile, source: 'V25_CONFIG' };
      }
    } catch {
      return { file: null, passwordFile: null, source: 'V25_CONFIG_UNREADABLE' };
    }
  }
  if (typeof env.LOCALAPPDATA !== 'string' || env.LOCALAPPDATA.length < 1) {
    return { file: null, passwordFile: null, source: 'UNCONFIGURED' };
  }
  const dir = path.join(env.LOCALAPPDATA, 'SyncNodeTron', 'owner-a');
  return {
    file: path.join(dir, 'authorized-backup.json'),
    passwordFile: path.join(dir, 'authorized-backup.password'),
    source: 'OWNER_A_DROP',
  };
}

/** Format, declared address, decrypt, then derive. Vault initialization stays on the existing migration ceremony. */
export function assessAuthorizedOwner({ file, passwordFile, acl, repoRoot, walletA = WALLET_A }) {
  const walletHex = hexAddress(walletA);
  if (typeof file !== 'string' || typeof passwordFile !== 'string' || !fs.existsSync(file) || !fs.existsSync(passwordFile)) {
    return blocked({ stage: 'AWAITING_AUTHORIZED_V3', code: 'KEY_SOURCE_NOT_CONFIGURED', backupPresent: false });
  }
  const custody = keyCustodyReport({ type: 'authorized-v3-backup', file, passwordFile }, { acl, repoRoot });
  if (custody.problem) {
    return blocked({ stage: 'BACKUP_REFUSED', code: custody.problem, backupPresent: true, addressDeclared: custody.addressDeclared ?? null });
  }
  if (custody.addressDeclared !== null && custody.addressDeclared !== walletHex) {
    return blocked({
      stage: 'BACKUP_REFUSED',
      code: 'BACKUP_TARGET_MISMATCH',
      backupPresent: true,
      addressDeclared: custody.addressDeclared,
    });
  }
  let scalar;
  try {
    scalar = decryptKeystore(readText(file), readText(passwordFile));
  } catch {
    return blocked({ stage: 'BACKUP_REFUSED', code: 'BACKUP_PASSWORD_REJECTED', backupPresent: true, addressDeclared: custody.addressDeclared });
  }
  let owner;
  try {
    owner = deriveVaultOwner(scalar);
  } catch {
    return blocked({ stage: 'BACKUP_REFUSED', code: 'KEY_IMPORT_INVALID', backupPresent: true, decrypted: true });
  }
  const helperAgrees = owner.base58 === base58FromHex41(deriveOwnerHex41(scalar));
  if (!helperAgrees || owner.hex41 !== walletHex) {
    return blocked({
      stage: 'BACKUP_REFUSED',
      code: custody.addressDeclared === null ? 'KEY_IMPORT_OWNER_MISMATCH' : 'BACKUP_ADDRESS_MISMATCH',
      backupPresent: true,
      decrypted: true,
      derivedAddress: owner.base58,
      helperAgrees,
    });
  }
  const digestHex = createHash('sha256').update(`${CHALLENGE_LABEL}\n${walletA}`).digest('hex');
  const signature = new ethers.SigningKey(`0x${scalar}`).sign(`0x${digestHex}`).serialized;
  const recovered = `41${ethers.recoverAddress(`0x${digestHex}`, signature).slice(2).toLowerCase()}`;
  const ownerChallengeVerified = recovered === walletHex;
  const isWalletA = walletA === WALLET_A;
  return {
    stage: ownerChallengeVerified ? 'IDENTITY_VERIFIED_VAULT_NOT_INITIALIZED' : 'BACKUP_REFUSED',
    code: ownerChallengeVerified ? null : 'OWNER_CHALLENGE_MISMATCH',
    walletA: WALLET_A,
    requestedOwner: walletA,
    backupPresent: true,
    decrypted: true,
    derivedAddress: owner.base58,
    helperAgrees,
    ownerChallengeVerified,
    addressVerified: ownerChallengeVerified && isWalletA,
    ownerKeyVaultInitialized: false,
    vaultInitialization: 'REQUIRES_EXISTING_EXPLICIT_MIGRATION',
    nileBroadcast: false,
    nileReceipt: null,
    externalWalletRead: false,
  };
}

export async function runOwnerMigrationCheck({ acl, repoRoot, env = process.env } = {}) {
  const source = resolveAuthorizedSource(env);
  const identity = assessAuthorizedOwner({ file: source.file, passwordFile: source.passwordFile, acl, repoRoot });
  const deviceApproval = await verifyDeviceApprovalJoint();
  return {
    mode: 'R56_REAL_OWNER_A_MIGRATION',
    source: source.source,
    backupPresent: identity.backupPresent === true,
    identity,
    deviceApproval,
    workflowStateCount: STATES.length,
    statesUnchanged: STATES.length === 12,
    ownerKeyVaultInitialized: false,
    serverIndependentSignerReplaced: false,
    addressVerified: identity.addressVerified === true,
    nileBroadcast: false,
    nileReceipt: null,
    externalWalletRead: false,
    note: 'Wallet A stays unverified until an authorized V3 backup derives A. KeyVault initialization remains the existing explicit migration. Nile was not broadcast.',
  };
}
