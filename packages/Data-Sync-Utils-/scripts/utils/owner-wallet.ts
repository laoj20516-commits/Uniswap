import type { Address } from 'viem';
import type { Signer } from 'ethers';

export interface WalletAccountLike {
  account: { address: Address };
}

/**
 * setMaxBatchSize is onlyOwner. Prefer an unlocked wallet that matches the
 * node owner; never fall back to the factory admin signer.
 */
export function selectOwnerWallet<T extends WalletAccountLike>(
  owner: Address,
  wallets: readonly T[]
): T | undefined {
  const normalized = owner.toLowerCase();
  return wallets.find(
    candidate => candidate.account.address.toLowerCase() === normalized
  );
}

/**
 * Ethers signer variant of {@link selectOwnerWallet}.
 * Callers should read `owner()` from the node and pass it here — do not probe
 * every Hardhat account with on-chain setMaxBatchSize.
 */
export async function selectOwnerSigner(
  owner: string,
  signers: readonly Signer[]
): Promise<Signer | undefined> {
  const normalized = owner.toLowerCase();
  for (const signer of signers) {
    if ((await signer.getAddress()).toLowerCase() === normalized) {
      return signer;
    }
  }
  return undefined;
}

export function batchSizeSignerMismatchMessage(
  nodeAddress: Address,
  owner: Address,
  signer: Address
): string {
  return (
    `Refusing setMaxBatchSize on ${nodeAddress}: signer ${signer} is not owner ${owner}`
  );
}
