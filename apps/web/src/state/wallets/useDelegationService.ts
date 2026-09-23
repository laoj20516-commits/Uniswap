import { useMemo } from 'react'
import { checkWalletDelegation } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import {
  DelegationRepository,
  DelegationService,
  createDelegationService,
} from 'uniswap/src/features/smartWallet/delegation/delegation'
import { toTradingApiChainIds } from 'uniswap/src/features/smartWallet/eip7702/tradingApiChainIds'
import { isAddress } from 'utilities/src/addresses'

/**
 * Mismatch / local delegation reads only. Does **not** write Redux —
 * `delegation.delegations` is updated solely via Trading API `check_delegation`
 * (`useSyncWalletDelegationForAddress` / enable-revoke refresh).
 */
export function useDelegationService(): DelegationService {
  return useMemo(() => {
    return createDelegationService({
      delegationRepository: createDelegationRepository(),
    })
  }, [])
}

async function fetchWalletDelegations(input: {
  address: string
  chainIds: number[]
}): ReturnType<NonNullable<DelegationRepository['getWalletDelegations']>> {
  if (!isAddress(input.address)) {
    throw new Error('Invalid address')
  }
  const response = await checkWalletDelegation({
    walletAddresses: [input.address],
    chainIds: toTradingApiChainIds(input.chainIds),
  })
  const walletEntry = Object.entries(response.delegationDetails ?? {}).find(
    ([wallet]) => wallet.toLowerCase() === input.address.toLowerCase(),
  )
  return walletEntry?.[1] ?? {}
}

export const createDelegationRepository = (): DelegationRepository => {
  return {
    /**
     * Web source of truth: one Trading API `check_delegation` call for all requested chains.
     * The backend owns eth_getCode failover and omits unavailable chains, so the browser never
     * fans out `/api/rpc` reads or treats an RPC timeout as "not delegated".
     */
    getWalletDelegations: fetchWalletDelegations,
    // Kept only for the single-chain service method. Web mismatch uses the bulk API above.
    getWalletBytecode: async (input): Promise<string> => {
      const details = await fetchWalletDelegations({
        address: input.address,
        chainIds: [input.chainId],
      })
      const chainDetails = details[String(input.chainId)]
      if (!chainDetails) {
        throw new Error(`Delegation lookup unavailable for chainId ${input.chainId}`)
      }
      // `latestDelegationAddress` is always the recommended Uniswap impl — not proof of on-chain delegation.
      if (!chainDetails.isWalletDelegatedToUniswap || !chainDetails.currentDelegationAddress) {
        return '0x'
      }
      return `0xef0100${chainDetails.currentDelegationAddress.slice(2)}`
    },
  }
}
