import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency } from '@uniswap/sdk-core'
import { ZERO_ADDRESS } from 'constants/misc'
import {
  getCurrencyAddressWithWrap,
  poolEnabledProtocolVersion,
} from 'pages/Pool/Positions/create/utils'
import { useGetPoolsByTokens } from 'uniswap/src/data/rest/getPools'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/**
 * Single ListPools (REST) query for Pool Details chart stack: price live tick + liquidity bars.
 * Pass the result into `usePoolActiveLiquidity` / `usePDPPriceChartData` via `sharedPoolsQuery`.
 */
export function usePDPSharedPoolsQuery({
  currencyA,
  currencyB,
  feeAmount,
  chainId,
  version,
  hooks,
  skip,
}: {
  currencyA?: Currency
  currencyB?: Currency
  feeAmount?: number
  version: ProtocolVersion
  chainId: UniverseChainId
  hooks?: string
  skip: boolean
}) {
  const enabled = Boolean(
    poolEnabledProtocolVersion(version) && currencyA && currencyB && !skip,
  )
  return useGetPoolsByTokens(
    {
      fee: feeAmount,
      chainId,
      protocolVersions: [version],
      token0: getCurrencyAddressWithWrap(currencyA, version),
      token1: getCurrencyAddressWithWrap(currencyB, version),
      hooks: hooks ?? ZERO_ADDRESS,
    },
    enabled,
  )
}

export type PDPSharedPoolsQueryResult = ReturnType<typeof usePDPSharedPoolsQuery>
