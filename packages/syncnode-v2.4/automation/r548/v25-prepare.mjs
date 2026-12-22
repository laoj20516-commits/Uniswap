/**
 * V2.5 production prepare for R5.48 — reuses Nile adapters (buildBusinessPermissionPlan + accountpermissionupdate).
 * Broadcast remains outside this module.
 */
import { createHash, randomUUID } from 'node:crypto';
import { base58FromHex41 } from '../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

const sha256 = (x) => createHash('sha256').update(x).digest('hex');

/**
 * @param {{ services: { prepare: Function, signerAddress: Function }, signerBase58?: string }} opts
 */
export function createV25R548PrepareFromChain(opts = {}) {
  const { services } = opts;
  if (!services?.prepare || typeof services.signerAddress !== 'function') {
    return null;
  }

  const signerBase58 = opts.signerBase58
    || (() => {
      try {
        const hex = services.signerAddress();
        return hex ? base58FromHex41(hex) : null;
      } catch {
        return null;
      }
    })();

  if (!signerBase58) return null;

  return async function prepareFromChain({ owner, signer } = {}) {
    const s = signer || signerBase58;
    if (!owner || !s) {
      const err = new Error('owner and signer required');
      err.code = 'INVALID_INPUT';
      throw err;
    }
    if (hexAddress(s) !== hexAddress(services.signerAddress())) {
      const err = new Error('Signer S must match V2.5 Independent Signer');
      err.code = 'SIGNER_MISMATCH';
      throw err;
    }

    const prepared = await services.prepare({
      walletAddress: owner,
      signerAddress: s,
    });

    if (prepared.action === 'REUSE') {
      const err = new Error(`Active business permission already present (id=${prepared.permissionId})`);
      err.code = 'ACTIVE3_ALREADY';
      throw err;
    }
    if (prepared.action !== 'ADD' || !prepared.permissionTransaction?.txID) {
      const err = new Error(prepared.reason || prepared.diff?.join('; ') || `prepare action=${prepared.action}`);
      err.code = 'PREPARE_REFUSED';
      throw err;
    }

    const body = prepared.body;
    const plan = {
      network: 'nile',
      ownerAddress: owner,
      signer: s,
      permissions: {
        owner: body.owner,
        actives: body.actives,
        witness: null,
        expectedId: prepared.permissionId || prepared.expectedPermissionId || 3,
      },
      createdAt: new Date().toISOString(),
      nonce: randomUUID(),
      intent: 'INITIALIZE_ACTIVE_3',
      v3KeystoreHandoff: false,
      source: 'V25_TRON_ADAPTERS',
      fingerprint: prepared.fingerprint || null,
    };
    plan.planHash = sha256(JSON.stringify(plan));

    return {
      tx: prepared.permissionTransaction,
      plan,
      permissionId: prepared.permissionId || prepared.expectedPermissionId || 3,
      action: prepared.action,
      skipValidateAgainstCorePlan: true,
      ownerValidationContext: { walletAddress: hexAddress(owner), signerAddress: hexAddress(s), prepared },
    };
  };
}

export function resolveV25SignerBase58(services, env = process.env) {
  if (env.SYNCNODE_SIGNER_BASE58) return env.SYNCNODE_SIGNER_BASE58;
  if (env.R536_SIGNER_BASE58) return env.R536_SIGNER_BASE58;
  try {
    const hex = services?.signerAddress?.();
    return hex ? base58FromHex41(hex) : null;
  } catch {
    return null;
  }
}
