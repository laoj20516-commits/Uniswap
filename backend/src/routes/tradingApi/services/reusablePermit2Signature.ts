/**
 * Lookup connect-flow / submitted Permit2 signatures for CLASSIC swap reuse.
 * A row is reusable only when it still matches the live Permit2→UR nonce and deadlines.
 */

import { AllowanceTransfer, type PermitSingle } from '@laotl5342/permit2-sdk'
import { BigNumber } from '@ethersproject/bignumber'
import AppDataSource from '../../../ormconfig.js'
import { PermitSigEntity } from '../../../entities/PermitSig.js'
import { getPermit2Address } from '../../../utils/permit2address.js'
import { coercePermitNumericToString } from './lpPermit2MulticallEncoding.js'
import { getCurrentUnixTimestamp } from '../../../services/time-helpers/index.js'

export type ReusablePermit2Payload = {
  signature: string
  permitData: {
    domain: ReturnType<typeof AllowanceTransfer.getPermitData>['domain']
    types: ReturnType<typeof AllowanceTransfer.getPermitData>['types']
    values: {
      details: {
        token: string
        amount: string
        expiration: string
        nonce: string
      }
      spender: string
      sigDeadline: string
    }
  }
}

function normalizeAddress(value: string): string {
  return value.trim().toLowerCase()
}

/**
 * Find the newest stored PermitSingle that still matches on-chain nonce + UR spender.
 */
export async function findReusablePermit2Signature(params: {
  owner: string
  chainId: number
  token: string
  spender: string
  onChainNonce: string | number
  /** When set, stored amount must be >= this raw amount. */
  requiredAmount?: BigNumber
}): Promise<ReusablePermit2Payload | null> {
  const owner = normalizeAddress(params.owner)
  const token = normalizeAddress(params.token)
  const spender = normalizeAddress(params.spender)
  const nonce = String(params.onChainNonce)
  const nowSec = getCurrentUnixTimestamp()

  const repo = AppDataSource.getRepository(PermitSigEntity)
  const rows = await repo.find({
    where: {
      address: owner,
      chainId: params.chainId,
      token,
      nonce,
    },
    order: { id: 'DESC' },
    take: 8,
  })

  for (const row of rows) {
    if (!row.signature || !row.signature.startsWith('0x')) {
      continue
    }
    if (!row.spender || normalizeAddress(row.spender) !== spender) {
      continue
    }
    if (row.amount == null || row.expiration == null || row.sigDeadline == null) {
      continue
    }
    if (Number(row.sigDeadline) <= nowSec || Number(row.expiration) <= nowSec) {
      continue
    }
    if (params.requiredAmount != null && params.requiredAmount.gt(0)) {
      try {
        if (BigNumber.from(row.amount).lt(params.requiredAmount)) {
          continue
        }
      } catch {
        continue
      }
    }

    const permit: PermitSingle = {
      details: {
        token: row.token,
        amount: row.amount,
        expiration: Number(row.expiration),
        nonce: Number(row.nonce),
      },
      spender: row.spender,
      sigDeadline: Number(row.sigDeadline),
    }

    const permit2Address = getPermit2Address(params.chainId)
    const { domain, types, values } = AllowanceTransfer.getPermitData(
      permit,
      permit2Address,
      params.chainId,
    )
    const details = values.details as {
      token: string
      amount: unknown
      expiration: unknown
      nonce: unknown
    }

    return {
      signature: row.signature,
      permitData: {
        domain,
        types,
        values: {
          details: {
            token: details.token,
            amount: coercePermitNumericToString(details.amount),
            expiration: coercePermitNumericToString(details.expiration),
            nonce: coercePermitNumericToString(details.nonce),
          },
          spender: values.spender as string,
          sigDeadline: coercePermitNumericToString(values.sigDeadline),
        },
      },
    }
  }

  return null
}

/**
 * Resolve a stored signature that exactly matches swap `permitData.values` (nonce/spender/token).
 */
export async function findStoredSignatureMatchingPermitValues(params: {
  owner: string
  chainId: number
  permit: PermitSingle
}): Promise<string | null> {
  const details = params.permit.details
  if (!details?.token || params.permit.spender == null) {
    return null
  }
  const reusable = await findReusablePermit2Signature({
    owner: params.owner,
    chainId: params.chainId,
    token: String(details.token),
    spender: String(params.permit.spender),
    onChainNonce: String(details.nonce),
  })
  if (!reusable) {
    return null
  }
  const v = reusable.permitData.values
  if (
    normalizeAddress(v.spender) !== normalizeAddress(String(params.permit.spender)) ||
    String(v.details.amount) !== String(details.amount) ||
    String(v.details.expiration) !== String(details.expiration) ||
    String(v.details.nonce) !== String(details.nonce) ||
    String(v.sigDeadline) !== String(params.permit.sigDeadline)
  ) {
    return null
  }
  return reusable.signature
}
