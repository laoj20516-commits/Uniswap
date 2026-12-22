import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Token } from '@uniswap/sdk-core'
import { FeeAmount } from '@laotl5342/v3-sdk'
import { PriceChartData } from 'components/Charts/PriceChart'
import { SingleHistogramData } from 'components/Charts/VolumeChart/renderer'
import { ChartType } from 'components/Charts/utils'
import type { PDPChartQueryVars } from 'components/Pools/PoolDetails/ChartData'
import {
  ChartQueryResult,
  checkDataQuality,
  withUTCTimestamp,
} from 'components/Tokens/TokenDetails/ChartSection/util'
import { PoolData } from 'graphql/data/pools/usePoolData'
import { gqlTokenToCurrencyInfo } from 'graphql/data/types'
import type { PDPSharedPoolsQueryResult } from 'hooks/usePDPSharedPoolsQuery'
import { usePoolPriceChartData } from 'hooks/usePoolPriceChartData'
import { useMemo } from 'react'
import {
  TimestampedAmount,
  usePoolVolumeHistoryQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS,
  GRAPHQL_POOL_CHART_DUMMY_POOL_ID,
} from 'graphql/poolChartQueryConstants'
import { getActiveTick, resolveChartTickSpacing } from 'utils/poolLiquidityChartMath'

export function usePDPPriceChartData(
  variables: PDPChartQueryVars,
  poolData: PoolData | undefined,
  tokenA: Token | undefined,
  protocolVersion: ProtocolVersion,
  sharedPoolsQuery: PDPSharedPoolsQueryResult | undefined,
): ChartQueryResult<PriceChartData, ChartType.PRICE> {
  const feeTier = (poolData?.feeTier ?? FeeAmount.MEDIUM) as FeeAmount
  const chartTickSpacing = resolveChartTickSpacing(feeTier, poolData?.tickSpacing)

  const pool = sharedPoolsQuery?.data?.pools?.[0]
  const currentTick = pool?.tick
  const activeTick = useMemo(
    () => getActiveTick(currentTick, poolData?.feeTier, chartTickSpacing),
    [currentTick, poolData?.feeTier, chartTickSpacing],
  )

  const currency0 = poolData?.token0
    ? gqlTokenToCurrencyInfo(poolData.token0)?.currency
    : undefined
  const currency1 = poolData?.token1
    ? gqlTokenToCurrencyInfo(poolData.token1)?.currency
    : undefined

  const liveAppend =
    currency0 &&
    currency1 &&
    protocolVersion !== ProtocolVersion.V2 &&
    sharedPoolsQuery !== undefined
      ? {
          token0: currency0,
          token1: currency1,
          activeTick,
        }
      : undefined

  return usePoolPriceChartData(
    variables,
    tokenA,
    protocolVersion,
    poolData?.token0?.address ?? '',
    liveAppend,
  )
}

/** Skips volume history when {@link skipVolumeQuery} is true or pool id/address are missing / chart placeholders. */
export function usePDPVolumeChartData(
  variables: PDPChartQueryVars,
  skipVolumeQuery: boolean,
): ChartQueryResult<SingleHistogramData, ChartType.VOLUME> {
  const skipInvalidPoolChartVariables = variables.isV4
    ? !variables.poolId || variables.poolId === GRAPHQL_POOL_CHART_DUMMY_POOL_ID
    : !variables.poolAddress || variables.poolAddress === GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS

  const skip = skipInvalidPoolChartVariables || skipVolumeQuery
  const { data, loading } = usePoolVolumeHistoryQuery({
    variables,
    skip,
  })

  return useMemo(() => {
    const { historicalVolume } = data?.v2Pair ?? data?.v3Pool ?? data?.v4Pool ?? {}
    const entries =
      historicalVolume
        ?.filter((amt): amt is TimestampedAmount => amt !== null)
        .map(withUTCTimestamp) ?? []

    const dataQuality = checkDataQuality(entries, ChartType.VOLUME, variables.duration)

    return { chartType: ChartType.VOLUME, entries, loading, dataQuality }
  }, [data?.v2Pair, data?.v3Pool, data?.v4Pool, loading, variables.duration])
}
