/**
 * Local classic V2 FOT helpers — mirror production SOR path:
 * Token fee bps on V2 TokenInRoute + Pair.getOutputAmount(..., calculateFotFees=true).
 * Source: getLocalFeeData (unifiedDataSource / localFeeData), same as GQL Token.feeData.
 */

import { BigNumber } from '@ethersproject/bignumber'
import { getLocalFeeData } from '../graphql/services/localDataService.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'

export type TokenInRouteFotFields = {
  buyFeeBps?: string
  sellFeeBps?: string
}

/** Omit empty / non-positive bps (same spirit as SOR tryFotFeeBps + GraphQL zero fees). */
export function normalizeFotFeeBps(value: string | number | null | undefined): string | undefined {
  if (value === null || value === undefined || value === '') {
    return undefined
  }
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n <= 0) {
    return undefined
  }
  return String(Math.trunc(n))
}

export function tokenInRouteFotFieldsFromLocal(
  chainId: number,
  address: string,
): TokenInRouteFotFields {
  const chain = getChainFromChainId(chainId)
  if (!chain || typeof address !== 'string' || address.trim() === '') {
    return {}
  }
  const fee = getLocalFeeData(chain, address)
  if (!fee) {
    return {}
  }
  const buyFeeBps = normalizeFotFeeBps(fee.buyFeeBps)
  const sellFeeBps = normalizeFotFeeBps(fee.sellFeeBps)
  return {
    ...(buyFeeBps != null ? { buyFeeBps } : {}),
    ...(sellFeeBps != null ? { sellFeeBps } : {}),
  }
}

export function hasNonZeroFotFees(fields: TokenInRouteFotFields): boolean {
  return Boolean(fields.buyFeeBps || fields.sellFeeBps)
}

export function fotBpsAsBigNumber(value?: string): BigNumber | undefined {
  if (!value) {
    return undefined
  }
  try {
    const bn = BigNumber.from(value)
    return bn.gt(0) ? bn : undefined
  } catch {
    return undefined
  }
}
