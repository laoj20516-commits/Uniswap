import { Address, Hash } from 'viem';

export { Address, Hash };

export interface PermitOptions {
  token: Address;
  spender: Address;
  amount: bigint;
  options?: {
    nonce?: bigint;
    deadlineSeconds?: number;
    chainId?: number;
    expirationSeconds?: number;
  };
}

export interface PermitDetails {
  token: Address;
  amount: bigint;
  expiration: bigint;
  nonce: bigint;
}

export interface PermitSingle {
  details: PermitDetails;
  spender: Address;
  sigDeadline: bigint;
}

export interface EnhancedPermitSingle extends PermitSingle {
  chainId: number;
}

export interface Permit2SignatureResult {
  signature: Hash;
  permit: EnhancedPermitSingle;
  signedAt: number;
  validFor: number;
}

export interface PermitSubmissionRequest {
  signature: Hash;
  permitData: EnhancedPermitSingle;
  from: Address;
  chainId: number;
}

export interface PermitSubmissionResponse {
  txHash: Hash;
  status: 'pending' | 'success' | 'failed';
  processedAt: number;
}

export declare function isEnhancedPermitSingle(data: unknown): data is EnhancedPermitSingle;