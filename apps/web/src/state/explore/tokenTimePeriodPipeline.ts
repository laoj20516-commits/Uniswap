import { Amount, PriceHistory, TokenStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { PricePoint, TimePeriod } from 'graphql/data/util'
import { TokenStat } from 'state/explore/types'

/** Explore Stats `TokenStats` fields per UI time period (ConnectRPC explore pipeline). */
type ExploreTokenTimePeriodFields = {
  volume: keyof Pick<
    TokenStats,
    'volume1Hour' | 'volume1Day' | 'volume1Week' | 'volume1Month' | 'volume1Year'
  >
  priceHistory: keyof Pick<
    TokenStats,
    | 'priceHistoryHour'
    | 'priceHistoryDay'
    | 'priceHistoryWeek'
    | 'priceHistoryMonth'
    | 'priceHistoryYear'
  >
  pricePercentChange: keyof Pick<
    TokenStats,
    | 'pricePercentChange1Hour'
    | 'pricePercentChange1Day'
    | 'pricePercentChange1Week'
    | 'pricePercentChange1Month'
    | 'pricePercentChange1Year'
  >
}

/** Single source of truth: UI `TimePeriod` → Explore Stats proto fields. */
export const EXPLORE_TOKEN_TIME_PERIOD_PIPELINE: Record<TimePeriod, ExploreTokenTimePeriodFields> = {
  [TimePeriod.HOUR]: {
    volume: 'volume1Hour',
    priceHistory: 'priceHistoryHour',
    pricePercentChange: 'pricePercentChange1Hour',
  },
  [TimePeriod.DAY]: {
    volume: 'volume1Day',
    priceHistory: 'priceHistoryDay',
    pricePercentChange: 'pricePercentChange1Day',
  },
  [TimePeriod.WEEK]: {
    volume: 'volume1Week',
    priceHistory: 'priceHistoryWeek',
    pricePercentChange: 'pricePercentChange1Week',
  },
  [TimePeriod.MONTH]: {
    volume: 'volume1Month',
    priceHistory: 'priceHistoryMonth',
    pricePercentChange: 'pricePercentChange1Month',
  },
  [TimePeriod.YEAR]: {
    volume: 'volume1Year',
    priceHistory: 'priceHistoryYear',
    pricePercentChange: 'pricePercentChange1Year',
  },
}

/** Default ordering for Explore token volume selector (matches chart `ORDERED_TIMES`). */
export const EXPLORE_TOKEN_ORDERED_TIME_PERIODS: TimePeriod[] = [
  TimePeriod.HOUR,
  TimePeriod.DAY,
  TimePeriod.WEEK,
  TimePeriod.MONTH,
  TimePeriod.YEAR,
]

function convertPriceHistoryToPricePoints(priceHistory?: PriceHistory): PricePoint[] | undefined {
  return priceHistory?.values.map((value, index) => {
    return {
      timestamp: Number(priceHistory.start) + index * Number(priceHistory.step),
      value,
    }
  })
}

function exploreAmountValue(amount?: Amount): number | undefined {
  return amount?.value
}

export function hasExploreVolumeField(tokenStats: TokenStats, period: TimePeriod): boolean {
  const { volume } = EXPLORE_TOKEN_TIME_PERIOD_PIPELINE[period]
  return exploreAmountValue(tokenStats[volume]) !== undefined
}

/**
 * Time periods present on a sample `TokenStats` row (API contract). Falls back to full list while loading.
 */
export function getExploreAvailableTimePeriods(sampleToken?: TokenStats): TimePeriod[] {
  if (!sampleToken) {
    return EXPLORE_TOKEN_ORDERED_TIME_PERIODS
  }
  const available = EXPLORE_TOKEN_ORDERED_TIME_PERIODS.filter((period) =>
    hasExploreVolumeField(sampleToken, period),
  )
  return available.length > 0 ? available : [TimePeriod.DAY]
}

export function normalizeExploreTimePeriod(
  period: TimePeriod,
  availablePeriods: TimePeriod[],
): TimePeriod {
  if (availablePeriods.includes(period)) {
    return period
  }
  if (availablePeriods.includes(TimePeriod.DAY)) {
    return TimePeriod.DAY
  }
  return availablePeriods[0] ?? TimePeriod.DAY
}

export function getExploreTokenVolume(tokenStats: TokenStats, period: TimePeriod): Amount | undefined {
  return tokenStats[EXPLORE_TOKEN_TIME_PERIOD_PIPELINE[period].volume]
}

function getExploreTokenPriceHistory(
  tokenStats: TokenStats,
  period: TimePeriod,
): PricePoint[] | undefined {
  const key = EXPLORE_TOKEN_TIME_PERIOD_PIPELINE[period].priceHistory
  return convertPriceHistoryToPricePoints(tokenStats[key])
}

type ExploreTokenPriceChangeSlice = Pick<
  TokenStats,
  ExploreTokenTimePeriodFields['pricePercentChange']
>

export function getExploreTokenPricePercentChange(
  tokenStats: ExploreTokenPriceChangeSlice,
  period: TimePeriod,
): number | undefined {
  const key = EXPLORE_TOKEN_TIME_PERIOD_PIPELINE[period].pricePercentChange
  return exploreAmountValue(tokenStats[key])
}

export function convertTokenStatsToTokenStat(tokenStats: TokenStats, duration: TimePeriod): TokenStat {
  return {
    ...tokenStats,
    priceHistory: getExploreTokenPriceHistory(tokenStats, duration),
    volume: getExploreTokenVolume(tokenStats, duration),
  } as TokenStat
}
