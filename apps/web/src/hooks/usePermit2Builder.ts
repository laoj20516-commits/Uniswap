import { AllowanceTransfer, type PermitBatch, type PermitSingle as SdkPermitSingle } from '@uniswap/permit2-sdk'
import {
  getPermit2Address,
  PERMIT2_ALLOWANCE_EXPIRATION_SECONDS,
  PERMIT2_SIG_DEADLINE_SECONDS,
  PERMIT2_TYPE,
} from 'constants/permit2'
import { useCallback } from 'react'
import type { PermitSingle } from 'types/permit2'
import { getLogger } from 'utilities/src/logger/logger'
import { Address, getAddress, isAddress } from 'viem'

interface EIP712Domain {
  name: string
  chainId: number
  verifyingContract: Address
}

/**
 * EIP-712 payload mirrors official Permit2 / permit2-sdk `AllowanceTransfer.getPermitData`.
 * `message` is PermitSingle only (no chainId) — chain binding lives in `domain.chainId`.
 * `chainId` is returned separately for app wire / EnhancedPermitSingle serialization.
 */
interface Permit2BuildResult {
  domain: EIP712Domain
  types: typeof PERMIT2_TYPE
  /** Official EIP-712 PermitSingle values (details / spender / sigDeadline only). */
  message: PermitSingle
  /** Same chain as domain; not part of the typed-data message. */
  chainId: number
}

function toBigInt(value: string | number | bigint | { toString(): string }): bigint {
  if (typeof value === 'bigint') {
    return value
  }
  if (typeof value === 'number') {
    return BigInt(value)
  }
  if (typeof value === 'string') {
    return BigInt(value)
  }
  return BigInt(value.toString())
}

function isPermitSingleValues(values: SdkPermitSingle | PermitBatch): values is SdkPermitSingle {
  return !Array.isArray(values.details)
}

/**
 * Builds Permit2 EIP-712 data via `@uniswap/permit2-sdk` `AllowanceTransfer.getPermitData`
 * (same path as classic `usePermitAllowance`).
 */
export function usePermit2Builder() {
  return useCallback(
    (params: {
      chainId: number
      token: Address
      spender: Address
      amount: bigint
      /** Allowance expiration (unix seconds). Defaults to 30d when omitted. */
      expiration?: bigint
      /** EIP-712 signature deadline (unix seconds). Defaults to 30m when omitted. */
      sigDeadline?: bigint
      nonce: bigint
    }): Permit2BuildResult => {
      getLogger().debug('usePermit2Builder', 'build', '[usePermit2Builder] Building permit data:', params)

      try {
        const { chainId, token, spender, amount, expiration, sigDeadline, nonce } = params

        if (!isAddress(token)) {
          throw new Error('INVALID_TOKEN_ADDRESS')
        }
        if (!isAddress(spender)) {
          throw new Error('INVALID_SPENDER_ADDRESS')
        }
        if (amount <= 0n) {
          throw new Error('INVALID_AMOUNT')
        }
        if (nonce < 0n) {
          throw new Error('INVALID_NONCE')
        }

        const nowSec = BigInt(Math.floor(Date.now() / 1000))
        const finalExpiration = expiration ?? nowSec + BigInt(PERMIT2_ALLOWANCE_EXPIRATION_SECONDS)
        const finalSigDeadline = sigDeadline ?? nowSec + BigInt(PERMIT2_SIG_DEADLINE_SECONDS)

        if (finalExpiration <= nowSec || finalSigDeadline <= nowSec) {
          throw new Error('INVALID_DEADLINE')
        }

        const permit: SdkPermitSingle = {
          details: {
            token: getAddress(token),
            amount: amount.toString(),
            expiration: finalExpiration.toString(),
            nonce: nonce.toString(),
          },
          spender: getAddress(spender),
          sigDeadline: finalSigDeadline.toString(),
        }

        const { domain, values } = AllowanceTransfer.getPermitData(
          permit,
          getPermit2Address(chainId),
          chainId,
        )

        if (!isPermitSingleValues(values)) {
          throw new Error('INVALID_PERMIT_VALUES')
        }

        const verifyingContract = domain.verifyingContract
        if (!verifyingContract || !isAddress(verifyingContract)) {
          throw new Error('INVALID_PERMIT2_DOMAIN')
        }

        // Official PermitSingle only — do not put chainId on message (domain carries it).
        const message: PermitSingle = {
          details: {
            token: getAddress(String(values.details.token)),
            amount: toBigInt(String(values.details.amount)),
            expiration: toBigInt(String(values.details.expiration)),
            nonce: toBigInt(String(values.details.nonce)),
          },
          spender: getAddress(String(values.spender)),
          sigDeadline: toBigInt(String(values.sigDeadline)),
        }

        getLogger().debug('usePermit2Builder', 'build', '[usePermit2Builder] Built via SDK', {
          domain,
          message,
          chainId,
        })

        return {
          domain: {
            name: String(domain.name ?? 'Permit2'),
            chainId: Number(domain.chainId ?? chainId),
            verifyingContract: getAddress(verifyingContract),
          },
          // SDK types match PERMIT2_TYPE layout; use static export for viem typing.
          types: PERMIT2_TYPE,
          message,
          chainId,
        }
      } catch (err) {
        getLogger().debug('usePermit2Builder', 'build', '[usePermit2Builder] Error building permit data:', err)
        throw err
      }
    },
    [],
  )
}
