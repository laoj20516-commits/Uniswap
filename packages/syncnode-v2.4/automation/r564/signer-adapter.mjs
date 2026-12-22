import { hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

function fail(code, detail) {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
}

export const ROLES = Object.freeze({
  OWNER_APPROVE: 'OWNER_APPROVE',
  SIGNER_TRANSFER_FROM: 'SIGNER_TRANSFER_FROM',
});

export function assertSignerRole({ role, signerAddress, expectedAddress }) {
  if (!signerAddress || !expectedAddress) fail('SIGNER_UNAVAILABLE', role);
  if (hexAddress(signerAddress) !== hexAddress(expectedAddress)) {
    fail('SIGNER_ROLE_MISMATCH', role);
  }
  return true;
}

/**
 * Owner signs TRC20 approve. Signer S signs transferFrom.
 * Never cross those duties.
 */
export function createSignerAdapter({
  ownerSigner = null,
  spenderSigner = null,
  signApproveViaWallet = null,
} = {}) {
  return {
    roles: ROLES,
    async signApprove(unsigned, plan) {
      if (typeof signApproveViaWallet === 'function') {
        const signed = await signApproveViaWallet(unsigned, plan);
        return signed;
      }
      if (!ownerSigner?.signTransaction && !ownerSigner?.signDigest) {
        fail('OWNER_SIGN_REQUIRED');
      }
      assertSignerRole({
        role: ROLES.OWNER_APPROVE,
        signerAddress: ownerSigner.address,
        expectedAddress: plan.owner,
      });
      if (typeof ownerSigner.signTransaction === 'function') {
        return ownerSigner.signTransaction(unsigned);
      }
      const signature = await ownerSigner.signDigest(unsigned.txID);
      return { ...structuredClone(unsigned), signature: [signature] };
    },
    async signTransferFrom(unsigned, plan) {
      if (!spenderSigner?.signTransaction && !spenderSigner?.signDigest) {
        fail('SIGNER_UNAVAILABLE', ROLES.SIGNER_TRANSFER_FROM);
      }
      assertSignerRole({
        role: ROLES.SIGNER_TRANSFER_FROM,
        signerAddress: spenderSigner.address,
        expectedAddress: plan.spender,
      });
      if (hexAddress(spenderSigner.address) === hexAddress(plan.owner)) {
        fail('SIGNER_ROLE_MISMATCH', 'spender equals owner');
      }
      if (typeof spenderSigner.signTransaction === 'function') {
        return spenderSigner.signTransaction(unsigned);
      }
      const signature = await spenderSigner.signDigest(unsigned.txID);
      return { ...structuredClone(unsigned), signature: [signature] };
    },
  };
}
