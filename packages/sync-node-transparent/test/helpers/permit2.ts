import type { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/signers';
import { ethers } from 'hardhat';

export const MAX_UINT160 = (1n << 160n) - 1n;

export type PermitSingle = {
  details: { token: string; amount: bigint; expiration: bigint; nonce: bigint };
  spender: string;
  sigDeadline: bigint;
};

export const PERMIT_TYPES = {
  PermitSingle: [
    { name: 'details', type: 'PermitDetails' },
    { name: 'spender', type: 'address' },
    { name: 'sigDeadline', type: 'uint256' },
  ],
  PermitDetails: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint160' },
    { name: 'expiration', type: 'uint48' },
    { name: 'nonce', type: 'uint48' },
  ],
};

/** Canonical Permit2 EIP-712 domain: name + chainId + verifyingContract, no version. */
export async function permit2Domain(permit2Address: string) {
  const { chainId } = await ethers.provider.getNetwork();
  return { name: 'Permit2', chainId, verifyingContract: permit2Address };
}

export async function signPermit(
  signer: HardhatEthersSigner,
  permit2Address: string,
  permit: PermitSingle,
): Promise<string> {
  return signer.signTypedData(await permit2Domain(permit2Address), PERMIT_TYPES, permit);
}
