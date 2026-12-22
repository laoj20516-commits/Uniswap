import { getAddress, isAddress } from 'ethers';

export const LOCAL_CHAIN_ID = 31_337;
export const SEPOLIA_CHAIN_ID = 11_155_111;
export type EvmAddress = `0x${string}`;

export interface WritePolicyInput {
  action: string;
  networkName: string;
  chainId: number;
  signerAddress: string;
  confirmation?: string;
}

export interface ValidatedWriteContext {
  action: string;
  networkName: 'hardhat' | 'localhost' | 'sepolia';
  chainId: number;
  signerAddress: EvmAddress;
}

function validateSigner(signerAddress: string): EvmAddress {
  if (!isAddress(signerAddress)) {
    throw new Error(`Write signer is unavailable or invalid: ${signerAddress}`);
  }
  return getAddress(signerAddress) as EvmAddress;
}

export function assertWriteAllowed(input: WritePolicyInput): ValidatedWriteContext {
  const signerAddress = validateSigner(input.signerAddress);
  const localNetworkName =
    input.networkName === 'hardhat' || input.networkName === 'localhost'
      ? input.networkName
      : undefined;
  if (localNetworkName && input.chainId === LOCAL_CHAIN_ID) {
    return {
      action: input.action,
      networkName: localNetworkName,
      chainId: input.chainId,
      signerAddress,
    };
  }

  if (input.networkName === 'sepolia' && input.chainId === SEPOLIA_CHAIN_ID) {
    if (input.confirmation !== 'sepolia') {
      throw new Error(
        `${input.action} requires PUBLIC_NETWORK_CONFIRM=sepolia`
      );
    }
    return {
      action: input.action,
      networkName: 'sepolia',
      chainId: input.chainId,
      signerAddress,
    };
  }

  throw new Error(
    `${input.action} is blocked on network "${input.networkName}" (chain ${input.chainId}); ` +
    'public writes are restricted to Sepolia'
  );
}

export function assertLocalWriteOnly(input: WritePolicyInput): ValidatedWriteContext {
  const signerAddress = validateSigner(input.signerAddress);
  if (
    (input.networkName !== 'hardhat' && input.networkName !== 'localhost') ||
    input.chainId !== LOCAL_CHAIN_ID
  ) {
    throw new Error(
      `${input.action} is restricted to local chain ${LOCAL_CHAIN_ID}`
    );
  }
  return {
    action: input.action,
    networkName: input.networkName,
    chainId: input.chainId,
    signerAddress,
  };
}
