import { useMemo } from 'react'
import type { DelegationService } from 'uniswap/src/features/smartWallet/delegation/delegation'
import { getDelegationService } from 'wallet/src/features/smartWallet/delegation'

/**
 * Local mismatch / routing-hint reads only. Does **not** write Redux —
 * connect/refresh sync uses Trading API `check_delegation` exclusively.
 */
export function useWalletDelegationService(): DelegationService {
  return useMemo(() => getDelegationService(), [])
}
