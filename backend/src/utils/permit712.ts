import { AllowanceTransfer, type PermitSingle } from '@laotl5342/permit2-sdk'
import type { Address } from 'viem'
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import { getPermit2Address } from './permit2address.js'

/** 与 `AllowanceTransfer.getPermitData` 内 `PERMIT_TYPES` / 链上 Permit2 一致（`as const` 供 viem TypedData 推断） */
export const PERMIT2_PERMIT_SINGLE_TYPES = {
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
} as const

/** viem `verifyTypedData` 所需的 PermitSingle 消息形状（uint48 → number） */
export type Permit2PermitSingleMessage = {
  details: {
    token: Address
    amount: bigint
    expiration: number
    nonce: number
  }
  spender: Address
  sigDeadline: bigint
}

/** 仅用于从 SDK 取 domain（与钱包签 PermitSingle 时 DOMAIN_SEPARATOR 一致） */
const STUB_FOR_EIP712_DOMAIN: PermitSingle = {
  details: {
    token: '0x0000000000000000000000000000000000000000',
    amount: 1,
    expiration: 1,
    nonce: 0,
  },
  spender: '0x0000000000000000000000000000000000000000',
  sigDeadline: 1,
}

/**
 * EIP-712 domain：与 SDK `AllowanceTransfer.getPermitData` / 钱包签 `PermitSingle` 时一致。
 * （链上 Permit2 的 DOMAIN_SEPARATOR 不含 `version` 字段；官方不从包根导出 `permit2Domain`。）
 */
export function domain(chainId: number) {
  const d = AllowanceTransfer.getPermitData(STUB_FOR_EIP712_DOMAIN, getPermit2Address(chainId), chainId).domain
  return {
    name: typeof d.name === 'string' ? d.name : 'Permit2',
    chainId,
    verifyingContract: d.verifyingContract as `0x${string}`,
  }
}

/** 构造与前端 / 链上 Permit2 `PermitSingle` 一致、且满足 viem TypedData 的消息体 */
export function buildMessage(
  token: Address,
  amount: bigint,
  expiration: bigint,
  nonce: bigint,
  spender: Address,
  sigDeadline: bigint = BigInt(getCurrentUnixTimestamp() + 86400 * 7),
): Permit2PermitSingleMessage {
  return {
    details: {
      token,
      amount,
      expiration: Number(expiration),
      nonce: Number(nonce),
    },
    spender,
    sigDeadline,
  }
}
