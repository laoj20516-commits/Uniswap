import { digest } from '../core.js';

export const ActivationState = Object.freeze({
  PREPARED: 'PERMISSION_PREPARED', APPROVAL: 'AWAITING_OWNER_APPROVAL',
  BROADCAST: 'PERMISSION_BROADCASTED', VERIFIED: 'PERMISSION_VERIFIED',
  ACTIVE: 'STANDING_ACTIVE', FAILED: 'FAILED'
});

// Adapter contract: read(address), prepare(current, request),
// signApprovedUpdate(target, approval), broadcast(signed),
// requireSuccess(txID), verifyOnChain(address, target),
// verifyAuthorizedExecution(address, signerAddress, permissionId).
export async function activateIndependentSigner(request, approval, services) {
  const events = [];
  const add = (stage) => events.push({ stage });
  try {
    if (!request?.walletAddress || !request?.signerAddress || !Number.isInteger(request.permissionId) || request.permissionId < 2)
      throw Error('Invalid signer activation request');
    if (!services?.permissions?.read || !services?.permissions?.prepare || !services?.permissions?.verifyOnChain ||
        !services?.policy?.verifyApproval || !services?.ownerSigner?.signApprovedUpdate ||
        !services?.executor?.broadcast || !services?.receipts?.requireSuccess ||
        !services?.signer?.verifyAuthorizedExecution) throw Error('Missing integration adapter');
    const current = await services.permissions.read(request.walletAddress);
    const target = await services.permissions.prepare(current, request);
    add(ActivationState.PREPARED);
    const targetHash = digest(target);
    if (!approval || approval.walletAddress !== request.walletAddress || approval.targetHash !== targetHash ||
        !Number.isFinite(approval.expiresAt) || approval.expiresAt <= Date.now()) throw Error('Approval scope mismatch or expired');
    await services.policy.verifyApproval(approval, target);
    add(ActivationState.APPROVAL);
    const signed = await services.ownerSigner.signApprovedUpdate(target, approval);
    if (!signed?.txID || !signed?.signedTransaction) throw Error('Owner signature missing');
    const result = await services.executor.broadcast(signed.signedTransaction);
    if (!result?.result) throw Error('Permission broadcast rejected');
    add(ActivationState.BROADCAST);
    await services.receipts.requireSuccess(signed.txID);
    const verified = await services.permissions.verifyOnChain(request.walletAddress, target);
    if (verified !== true) throw Error('On-chain permission mismatch');
    add(ActivationState.VERIFIED);
    const signerVerified = await services.signer.verifyAuthorizedExecution(request.walletAddress, request.signerAddress, request.permissionId);
    if (signerVerified !== true) throw Error('Independent signer verification failed');
    add(ActivationState.ACTIVE);
    return { status: ActivationState.ACTIVE, walletAddress: request.walletAddress, signerAddress: request.signerAddress, permissionId: request.permissionId, permissionTxId: signed.txID, targetHash, events };
  } catch (error) {
    add(ActivationState.FAILED);
    return { status: ActivationState.FAILED, reason: error.message, events };
  }
}

export function createWorkflowAdapters({ identity, permissions, signer, executor, receipts }) {
  if (![identity, permissions?.readSignerStatus, signer?.signPlan, executor?.broadcast, receipts?.read].every(x => typeof x === 'function'))
    throw Error('Incomplete workflow adapters');
  return {
    identity,
    permissionReader: (owner) => permissions.readSignerStatus(owner),
    signer: (plan, permissionId) => signer.signPlan(plan, permissionId),
    broadcaster: (transaction) => executor.broadcast(transaction),
    receiptReader: (txID) => receipts.read(txID)
  };
}
