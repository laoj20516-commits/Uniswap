/**
 * LP Permit2 typed data (PermitSingle / PermitBatch) for check_approval_lp.
 * Production: PositionManager Permit2Forwarder consumes the signature via permit / permitBatch.
 */

import {
  AllowanceTransfer,
  MaxAllowanceTransferAmount,
  type PermitBatch,
  type PermitDetails,
  type PermitSingle,
} from '@laotl5342/permit2-sdk'
import { BigNumber } from '@ethersproject/bignumber'
import { getPermit2Address } from '../../../utils/permit2address.js'
import { readPermit2AllowanceForSpender } from './approvalOnChainReads.js'
import { coercePermitNumericToString } from './lpPermit2MulticallEncoding.js'
import type { CheckApprovalLPResponse } from '../../../types/tradingApi.js'

const PERMIT_EXPIRATION_SECONDS = 60 * 60 * 24 * 30
const PERMIT_SIG_EXPIRATION_SECONDS = 60 * 30

export type LpPermitTokenNeed = {
  token: string
  amountRaw: string
  /** True when Permit2→LP spender allowance is insufficient or expired. */
  needsPermit: boolean
  nonce: number
}

function toDeadlineSeconds(offsetSeconds: number): number {
  return Math.floor(Date.now() / 1000) + offsetSeconds
}

/**
 * Probe Permit2→spender allowance for one LP token.
 * Returns needsPermit=false for native / invalid amount / already sufficient.
 */
export async function probeLpPermit2Need(params: {
  walletAddress: string
  token: string
  amountRaw: string
  chainId: number
  spender: string
  timeoutMs: number
  isNative: boolean
}): Promise<LpPermitTokenNeed> {
  const { walletAddress, token, amountRaw, chainId, spender, timeoutMs, isNative } = params
  if (isNative) {
    return { token, amountRaw, needsPermit: false, nonce: 0 }
  }

  let requestedAmount: BigNumber
  try {
    requestedAmount = BigNumber.from(amountRaw)
  } catch {
    return { token, amountRaw, needsPermit: false, nonce: 0 }
  }

  let allowance
  try {
    allowance = await readPermit2AllowanceForSpender(
      walletAddress,
      token,
      spender,
      chainId,
      timeoutMs,
    )
  } catch {
    allowance = null
  }

  const nowTimestampS = Math.floor(Date.now() / 1000)
  if (
    allowance != null &&
    allowance.amount.gte(requestedAmount) &&
    allowance.expiration.gt(nowTimestampS)
  ) {
    return {
      token,
      amountRaw,
      needsPermit: false,
      nonce: Number(allowance.nonce.toString()),
    }
  }

  const nonce =
    allowance != null && Number.isFinite(Number(allowance.nonce.toString()))
      ? Number(allowance.nonce.toString())
      : 0

  return { token, amountRaw, needsPermit: true, nonce }
}

/**
 * Build EIP-712 permitData for tokens that still need Permit2→LP spender allowance.
 * One token → PermitSingle; two+ → PermitBatch.
 */
export function buildLpPermitTypedData(params: {
  chainId: number
  spender: string
  needs: LpPermitTokenNeed[]
}): CheckApprovalLPResponse['permitData'] {
  const needing = params.needs.filter((n) => n.needsPermit)
  if (needing.length === 0) {
    return null
  }

  const permit2Address = getPermit2Address(params.chainId)
  const expiration = toDeadlineSeconds(PERMIT_EXPIRATION_SECONDS)
  const sigDeadline = toDeadlineSeconds(PERMIT_SIG_EXPIRATION_SECONDS)
  // Use decimal strings so JSON responses stay OpenAPI-safe. Passing ethers BigNumber
  // through res.json() serializes as `{ type, hex }`; FE echoes that into create/increase
  // batchPermitData and ABI encode previously failed with invalid BigNumber string.
  const maxAmount = MaxAllowanceTransferAmount.toString()
  const details: PermitDetails[] = needing.map((n) => ({
    token: n.token,
    amount: maxAmount,
    expiration,
    nonce: n.nonce,
  }))

  if (details.length === 1) {
    const permit: PermitSingle = {
      details: details[0]!,
      spender: params.spender,
      sigDeadline,
    }
    const { domain, types, values } = AllowanceTransfer.getPermitData(
      permit,
      permit2Address,
      params.chainId,
    )
    return { domain, types, values: serializeLpPermitValuesForJson(values) }
  }

  const permit: PermitBatch = {
    details,
    spender: params.spender,
    sigDeadline,
  }
  const { domain, types, values } = AllowanceTransfer.getPermitData(
    permit,
    permit2Address,
    params.chainId,
  )
  return { domain, types, values: serializeLpPermitValuesForJson(values) }
}

/** Ensure permit `values` numeric fields are JSON strings (no ethers BigNumber objects). */
function serializeLpPermitValuesForJson(
  values: ReturnType<typeof AllowanceTransfer.getPermitData>['values'],
): CheckApprovalLPResponse['permitData'] extends infer P
  ? P extends { values: infer V }
    ? V
    : never
  : never {
  const v = values as {
    details:
      | { token: string; amount: unknown; expiration: unknown; nonce: unknown }
      | Array<{ token: string; amount: unknown; expiration: unknown; nonce: unknown }>
    spender: string
    sigDeadline: unknown
  }
  const toStr = (n: unknown): string => coercePermitNumericToString(n)

  if (Array.isArray(v.details)) {
    return {
      details: v.details.map((d) => ({
        token: d.token,
        amount: toStr(d.amount),
        expiration: toStr(d.expiration),
        nonce: toStr(d.nonce),
      })),
      spender: v.spender,
      sigDeadline: toStr(v.sigDeadline),
    } as never
  }
  return {
    details: {
      token: v.details.token,
      amount: toStr(v.details.amount),
      expiration: toStr(v.details.expiration),
      nonce: toStr(v.details.nonce),
    },
    spender: v.spender,
    sigDeadline: toStr(v.sigDeadline),
  } as never
}
