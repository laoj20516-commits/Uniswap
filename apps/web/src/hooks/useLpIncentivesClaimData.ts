import { useCallback } from 'react'
import { fetchClaimLpIncentiveRewards } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { ClaimLPRewardsResponse, Distributor } from 'uniswap/src/data/tradingApi/__generated__'
import { isUniverseChainId, UniverseChainId } from 'uniswap/src/features/chains/types'
import { toTradingApiChainId } from 'uniswap/src/features/smartWallet/eip7702/tradingApiChainIds'

interface UseLpIncentivesClaimDataParams {
  walletAddress: string
  chainId: UniverseChainId | number
  tokens: string[]
  distributor: Distributor
}

// Fetch LP incentive claim data from trading API
// The response is transaction data the user can submit to claim their rewards
export function useLpIncentivesClaimData() {
  return useCallback(
    async ({
      walletAddress,
      chainId,
      tokens,
      distributor,
    }: UseLpIncentivesClaimDataParams): Promise<{
      data: ClaimLPRewardsResponse | null
      error: Error | null
    }> => {
      try {
        const numericChainId = Number(chainId)
        if (!isUniverseChainId(numericChainId)) {
          return {
            data: null,
            error: new Error(`Unsupported chainId for LP incentive claim: ${chainId}`),
          }
        }
        const response = await fetchClaimLpIncentiveRewards({
          walletAddress,
          chainId: toTradingApiChainId(numericChainId),
          tokens,
          distributor,
          simulateTransaction: true,
        })
        return { data: response, error: null }
      } catch (error) {
        return {
          data: null,
          error: error instanceof Error ? error : new Error('Failed to fetch claim data'),
        }
      }
    },
    [],
  )
}
