import {
  DynamicConfigs,
  Permit2MismatchDelegatesConfigKey,
} from 'uniswap/src/features/gating/configs'
import { getDynamicConfigValue } from 'uniswap/src/features/gating/hooks'
import { areAddressesEqual } from 'uniswap/src/utils/addresses'

/**
 * EIP-7702 delegates whose ERC-1271 validation rejects raw Permit2 ECDSA signatures, so
 * delegated accounts need the mismatch fallback (permit as transaction, no UniswapX).
 * A mismatch with other delegates (e.g. MetaMask's) is benign — they still accept raw
 * Permit2 signatures.
 *
 * The list is fully controlled by the permit2_mismatch_delegates dynamic config (e.g.
 * Alchemy's SemiModularAccount7702 used by Robinhood Wallet); with the empty default the
 * fallback fires for nobody until the config is populated.
 *
 * Aligned with Uniswap/interface `permit2MismatchDelegates.ts` (local gating API).
 */
export function isPermit2MismatchDelegate(delegatedAddress: Address): boolean {
  const permit2MismatchDelegates = getDynamicConfigValue(
    DynamicConfigs.Permit2MismatchDelegates,
    Permit2MismatchDelegatesConfigKey.DelegateAddresses,
    [] as string[],
    (value: unknown): value is string[] =>
      Array.isArray(value) && value.every((item) => typeof item === 'string'),
  )
  if (!Array.isArray(permit2MismatchDelegates)) {
    return false
  }
  return permit2MismatchDelegates.some((delegate) => areAddressesEqual(delegate, delegatedAddress))
}
