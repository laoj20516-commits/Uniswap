import { Address } from 'viem';
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js';

export const PERMIT2_DOMAIN_NAME = 'Permit2';
export const PERMIT2_VERSION     = '1';

export function domain(chainId: number) {
  return {
    name              : PERMIT2_DOMAIN_NAME,
    version           : PERMIT2_VERSION,
    chainId,
    verifyingContract : '0x000000000022D473030F116dDEE9F6B43aC78BA3' as Address,
  } as const;
}

export const types = {
  PermitDetails: [
    { name: 'token',      type: 'address' },
    { name: 'amount',     type: 'uint160' },
    { name: 'expiration', type: 'uint48'  },
    { name: 'nonce',      type: 'uint48'  },
  ],
  PermitSingle: [
    { name: 'details',    type: 'PermitDetails' },
    { name: 'spender',    type: 'address'       },
    { name: 'sigDeadline',type: 'uint256'       },
  ],
} as const;

/** 构造与前端完全一致的 message，支持自定义 spender */
export function buildMessage(
  token      : Address,
  amount     : bigint,
  expiration : bigint,
  nonce      : bigint,
  spender    : Address,
  sigDeadline: bigint = BigInt(getCurrentUnixTimestamp() + 86400 * 7), // +7d
) {
  return {
    details: { token, amount, expiration, nonce },
    spender,
    sigDeadline,
  } as const;
}
