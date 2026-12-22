import { GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS, GRAPHQL_POOL_CHART_DUMMY_POOL_ID } from 'graphql/poolChartQueryConstants'
import { GraphQLApi } from 'graphql/data/graphqlApi'
import { UTCTimestamp } from 'lightweight-charts'
import { useMemo } from 'react'
import { hashKey } from 'utils/hashKey'
import { PriceChartData } from '~/components/Charts/PriceChart'
import { ChartQueryResult, ChartType, DataQuality } from '~/components/Charts/utils'
import { removeOutliers } from '~/utils/prices'

type PDPChartQueryVars = {
  addressOrId?: string
  chain: GraphQLApi.Chain
  duration: GraphQLApi.HistoryDuration
  isV2: boolean
  isV3: boolean
  isV4: boolean
}

export function usePoolPriceChartData({
  variables,
  priceInverted,
}: {
  variables?: PDPChartQueryVars
  priceInverted: boolean
}): ChartQueryResult<PriceChartData, ChartType.PRICE> {
  const addressOrId = variables?.addressOrId
  const isV4 = Boolean(variables?.isV4)

  const { data, loading } = GraphQLApi.usePoolPriceHistoryQuery({
    variables:
      addressOrId && variables
        ? {
            poolId: isV4 ? addressOrId : GRAPHQL_POOL_CHART_DUMMY_POOL_ID,
            poolAddress: isV4 ? GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS : addressOrId,
            chain: variables.chain,
            duration: variables.duration,
            isV4: variables.isV4,
            isV3: variables.isV3,
            isV2: variables.isV2,
          }
        : undefined,
    skip: !addressOrId,
  })
  return useMemo(() => {
    const { priceHistory } = data?.v2Pair ?? data?.v3Pool ?? data?.v4Pool ?? {}

    const entries =
      priceHistory
        ?.filter((price): price is GraphQLApi.TimestampedPoolPrice => Boolean(price))
        .map((price: GraphQLApi.TimestampedPoolPrice) => {
          const value = priceInverted ? price.token0Price : price.token1Price

          return {
            time: price.timestamp as UTCTimestamp,
            value,
            open: value,
            high: value,
            low: value,
            close: value,
          }
        }) ?? []

    const filteredEntries = removeOutliers(entries)

    // TODO(WEB-3769): Append current price based on active tick to entries
    /* const dataQuality = checkDataQuality(entries, ChartType.PRICE, variables.duration) */
    const dataQuality = loading || !priceHistory || !priceHistory.length ? DataQuality.INVALID : DataQuality.VALID

    // Hash the data to prevent priceData changes causing re-renders
    const dataHash = hashKey(filteredEntries)

    return { chartType: ChartType.PRICE, entries: filteredEntries, loading, dataQuality, dataHash }
  }, [data?.v2Pair, data?.v3Pool, data?.v4Pool, loading, priceInverted])
}
