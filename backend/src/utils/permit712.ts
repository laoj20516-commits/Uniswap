import {
  AllowanceTransfer,
  PERMIT2_ADDRESS,
  permit2Domain,
  type PermitSingle,
} from '@laotl5342/permit2-sdk'
import type { Address } from 'viem'
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import { getPermit2Address } from './permit2address.js'

/**
 * EIP-712 domain：与 SDK `permit2Domain` / 钱包签 `PermitSingle` 时一致。
 * （链上 Permit2 的 DOMAIN_SEPARATOR 不含 `version` 字段，与 `allowanceTransfer.ts` 一致。）
 */
export function domain(chainId: number) {
  return permit2Domain(getPermit2Address(chainId), chainId)
}

/** 与 `AllowanceTransfer.getPermitData` 内 `PERMIT_TYPES` 相同（与链上 Permit2 类型定义一致） */
const STUB_FOR_EIP712_TYPES: PermitSingle = {
  details: {
    token: '0x0000000000000000000000000000000000000000',
    amount: 1,
    expiration: 1,
    nonce: 0,
  },
  spender: '0x0000000000000000000000000000000000000000',
  sigDeadline: 1,
}

export const types = AllowanceTransfer.getPermitData(STUB_FOR_EIP712_TYPES, PERMIT2_ADDRESS, 1).types

/** 构造与前端 / SDK `PermitSingle` 一致的消息体 */
export function buildMessage(
  token: Address,
  amount: bigint,
  expiration: bigint,
  nonce: bigint,
  spender: Address,
  sigDeadline: bigint = BigInt(getCurrentUnixTimestamp() + 86400 * 7),
): PermitSingle {
  return {
    details: { token, amount, expiration, nonce },
    spender,
    sigDeadline,
  }
}
