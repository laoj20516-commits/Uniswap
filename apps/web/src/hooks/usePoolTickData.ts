/**
 * Legacy `currencyA` / `currencyB` entry point for the upstream
 * {@link usePoolActiveLiquidityUpstream} implementation in `~/features/Liquidity/hooks/usePoolTickData`.
 */
// eslint-disable-next-line no-restricted-imports
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency } from '@uniswap/sdk-core'
import type { PDPSharedPoolsQueryResult } from 'hooks/usePDPSharedPoolsQuery'
import type JSBI from 'jsbi'
import { useMemo } from 'react'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { usePoolActiveLiquidity as usePoolActiveLiquidityUpstream } from '~/features/Liquidity/hooks/usePoolTickData'
import type { TickProcessed } from '~/features/Liquidity/utils/computeSurroundingTicks'
import { PositionField } from '~/types/position'

export function usePoolActiveLiquidity({
  currencyA,
  currencyB,
  feeAmount,
  chainId,
  version,
  tickSpacing,
  hooks,
  poolId,
  skip,
  /** When set (e.g. PDP ChartSection), skips a second ListPools request and uses this result. */
  sharedPoolsQuery,
}: {
  poolId?: string
  currencyA?: Currency
  currencyB?: Currency
  feeAmount?: number
  version: ProtocolVersion
  chainId?: UniverseChainId
  tickSpacing?: number
  hooks?: string
  skip?: boolean
  sharedPoolsQuery?: PDPSharedPoolsQueryResult
}): {
  isLoading: boolean
  error: any
  currentTick?: number
  activeTick?: number
  liquidity?: JSBI
  sqrtPriceX96?: JSBI
  tickSpacing?: number
  data?: TickProcessed[]
} {
  const sdkCurrencies = useMemo(
    (): { [field in PositionField]: Maybe<Currency> } => ({
      [PositionField.TOKEN0]: currencyA,
      [PositionField.TOKEN1]: currencyB,
    }),
    [currencyA, currencyB],
  )

  return usePoolActiveLiquidityUpstream({
    sdkCurrencies,
    feeAmount,
    chainId,
    version,
    tickSpacing,
    hooks,
    poolId,
    skip,
    sharedPoolsQuery,
  })
}
