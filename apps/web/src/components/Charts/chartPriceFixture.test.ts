import { getChartFixturePriceData, isChartPriceFixtureEnabled } from 'components/Charts/chartPriceFixture'
import chartPriceFixtureDurationRows from 'components/Charts/chartPriceFixture.durations.json'
import { ORDERED_TIMES } from 'components/Tokens/TokenTable/VolumeTimeFrameSelector'
import { toHistoryDuration } from 'graphql/data/util'
import { HistoryDuration } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/** Node `ProcessEnv` typings are read-only; tests mutate via a writable view. */
const env = process.env as Record<string, string | undefined>

describe('chartPriceFixture', () => {
  describe('chartPriceFixture.durations.json (official TDP alignment)', () => {
    it('should include every HistoryDuration from ORDERED_TIMES / toHistoryDuration', () => {
      const graphqlEnums = new Set(chartPriceFixtureDurationRows.map((r) => r[0]))
      for (const tp of ORDERED_TIMES) {
        expect(graphqlEnums.has(toHistoryDuration(tp))).toBe(true)
      }
    })

    it('should not include FIVE_MINUTE', () => {
      expect(chartPriceFixtureDurationRows.some((r) => r[0] === 'FIVE_MINUTE')).toBe(false)
    })

    it('should include MAX for official non-TDP TokenPrice uses (e.g. price explorer)', () => {
      expect(chartPriceFixtureDurationRows.some((r) => r[0] === 'MAX')).toBe(true)
    })
  })

  describe('getChartFixturePriceData', () => {
    it('should map HistoryDuration to fixture keys and produce PriceChartData OHLC equal to value', () => {
      const entries = getChartFixturePriceData(HistoryDuration.Hour)
      expect(entries.length).toBeGreaterThanOrEqual(3)
      const first = entries[0]
      expect(first.open).toBe(first.value)
      expect(first.high).toBe(first.value)
      expect(first.low).toBe(first.value)
      expect(first.close).toBe(first.value)
    })

    it('should map FiveMinute to same series as Hour (official TDP does not query TokenPrice with FIVE_MINUTE)', () => {
      const hour = getChartFixturePriceData(HistoryDuration.Hour)
      const five = getChartFixturePriceData(HistoryDuration.FiveMinute)
      expect(five).toEqual(hour)
    })

    it('should return Max from all key', () => {
      const maxEntries = getChartFixturePriceData(HistoryDuration.Max)
      expect(maxEntries.length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('isChartPriceFixtureEnabled', () => {
    const prev = env.REACT_APP_CHART_PRICE_FIXTURE

    afterEach(() => {
      if (prev === undefined) {
        delete env.REACT_APP_CHART_PRICE_FIXTURE
      } else {
        env.REACT_APP_CHART_PRICE_FIXTURE = prev
      }
    })

    it('should be true when set to 1 or true', () => {
      env.REACT_APP_CHART_PRICE_FIXTURE = '1'
      expect(isChartPriceFixtureEnabled()).toBe(true)
      env.REACT_APP_CHART_PRICE_FIXTURE = 'true'
      expect(isChartPriceFixtureEnabled()).toBe(true)
    })

    it('should be false when unset', () => {
      delete env.REACT_APP_CHART_PRICE_FIXTURE
      expect(isChartPriceFixtureEnabled()).toBe(false)
    })
  })
})
