/**
 * Pool Details Page (PDP) chart data: types, constants, and re-exports.
 * Single source for chart-related data used by ChartSection and hooks.
 */

import { PriceChartData } from 'components/Charts/PriceChart'
import { SingleHistogramData } from 'components/Charts/VolumeChart/renderer'
import { ChartType } from 'components/Charts/utils'
import { ChartQueryResult } from 'components/Tokens/TokenDetails/ChartSection/util'
import type { PDPChartQueryVars } from 'hooks/usePoolPriceChartData'

// ---------------------------------------------------------------------------
// Constants (chart canvas height: `exploreDetailChartHeightPx` in `ui/src/theme/layout`)
// ---------------------------------------------------------------------------

export const PDP_CHART_SELECTOR_OPTIONS = [
  ChartType.VOLUME,
  ChartType.PRICE,
  ChartType.LIQUIDITY,
] as const

export type PoolsDetailsChartType = (typeof PDP_CHART_SELECTOR_OPTIONS)[number]

// ---------------------------------------------------------------------------
// Query / API types
// ---------------------------------------------------------------------------

export type { PDPChartQueryVars }

// ---------------------------------------------------------------------------
// Chart data types (used only in PDPActiveQuery below; not re-exported)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Active query union (discriminated by chartType)
// ---------------------------------------------------------------------------

/** Union of all PDP chart query result shapes; discriminate via activeQuery.chartType. */
export type PDPActiveQuery =
  | ChartQueryResult<PriceChartData, ChartType.PRICE>
  | ChartQueryResult<SingleHistogramData, ChartType.VOLUME>
  | ChartQueryResult<undefined, ChartType.LIQUIDITY>
