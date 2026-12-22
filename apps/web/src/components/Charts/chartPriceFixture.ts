import type { PriceChartData } from 'components/Charts/PriceChart'
import chartFixtureDurationRows from 'components/Charts/chartPriceFixture.durations.json'
import chartFixtureRaw from 'components/Charts/data.json'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { UTCTimestamp } from 'lightweight-charts'
import { HistoryDuration } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

type RawPoint = { timestamp: number; value: number }

/**
 * 与 `apps/web/scripts/generate-chart-price-fixture.mjs` 写入的 `payload._meta` 字段对齐。
 * 图表逻辑不读取 `_meta`；类型仅用于文档与校验导入的 JSON 形状。
 */
type ChartPriceFixtureMeta = {
  chain: string
  address: string | null
  /** ISO 8601；由脚本每次生成时写入，旧快照可省略 */
  generatedAt?: string
  graphqlUrl: string
  query: 'TokenPrice'
}

/** `data.json` 中价史序列键，与 `chartPriceFixture.durations.json` 第二列一致 */
type ChartPriceFixtureSeriesKey = 'hour' | 'day' | 'week' | 'month' | 'year' | 'all'

/**
 * 周期映射单一事实源：`chartPriceFixture.durations.json`（生成脚本与此文件共用）。
 * 官方 TDP：`TimePeriod` / `toHistoryDuration`（`graphql/data/util.tsx`）不含 `FIVE_MINUTE`；
 * `HistoryDuration.FiveMinute` 在 fixture 中仅用 **hour** 序列（与官方一致）。
 */
type RawBundle = {
  hour: RawPoint[]
  day: RawPoint[]
  week: RawPoint[]
  month: RawPoint[]
  year: RawPoint[]
  all: RawPoint[]
  _meta?: ChartPriceFixtureMeta
}

const bundle = chartFixtureRaw as RawBundle

/** Same OHLC shape as `fallbackToPriceChartData` (line chart / price history path). */
function rowToPriceChartData(row: RawPoint): PriceChartData {
  const time = row.timestamp as UTCTimestamp
  const v = row.value
  return { time, value: v, open: v, high: v, low: v, close: v }
}

const DURATION_TO_KEY: Partial<Record<HistoryDuration, ChartPriceFixtureSeriesKey>> = {}
for (const row of chartFixtureDurationRows as [string, ChartPriceFixtureSeriesKey][]) {
  DURATION_TO_KEY[row[0] as HistoryDuration] = row[1]
}

export function isChartPriceFixtureEnabled(): boolean {
  const v = readReactAppEnvVar('REACT_APP_CHART_PRICE_FIXTURE')
  return v === '1' || v === 'true'
}

/**
 * 与生产相同的 `PriceChartData` 形状；**内容**应由 `yarn workspace @uniswap/interface generate:chart-price-fixture`
 * 从同一 `TokenPrice` GraphQL 刷新，才能保证与线上数据源一致。
 *
 * `FiveMinute`：官方 TDP 不向 `TokenPrice` 使用此周期，fixture 与 **hour** 共用 `data.json` 的 `hour` 序列。
 */
export function getChartFixturePriceData(duration: HistoryDuration): PriceChartData[] {
  let rows: RawPoint[] | undefined
  if (duration === HistoryDuration.FiveMinute) {
    rows = bundle.hour
  } else {
    const key = DURATION_TO_KEY[duration]
    rows = key ? (bundle[key] as RawPoint[]) : undefined
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    return []
  }
  return rows.map(rowToPriceChartData)
}
