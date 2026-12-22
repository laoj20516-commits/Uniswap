import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency } from '@uniswap/sdk-core'
import { tickToPrice as tickToPriceV3 } from '@laotl5342/v3-sdk'
import { tickToPrice as tickToPriceV4 } from '@uniswap/v4-sdk'
import { PriceChartData } from 'components/Charts/PriceChart'
import { UTCTimestamp } from 'lightweight-charts'
import { OptionalCurrency } from 'pages/Pool/Positions/create/types'
import { getCurrencyAddressWithWrap } from 'pages/Pool/Positions/create/utils'
import { isSameAddress } from 'utilities/src/addresses'

function nextChartTimeAfter(entries: Pick<PriceChartData, 'time'>[]): UTCTimestamp {
  const now = Math.floor(Date.now() / 1000) as UTCTimestamp
  const last = entries[entries.length - 1]
  if (!last) {
    return now
  }
  if (now > last.time) {
    return now
  }
  return (Number(last.time) + 1) as UTCTimestamp
}

/**
 * WEB-3769: single OHLC point from on-pool active tick, aligned with PoolPriceHistory token0Price/token1Price orientation.
 */
export function buildLivePoolPriceChartPoint(
  token0: Currency,
  token1: Currency,
  currencyA: OptionalCurrency,
  protocolVersion: ProtocolVersion,
  poolToken0Address: string,
  activeTick: number,
  existingEntries: PriceChartData[],
): PriceChartData | undefined {
  if (!Number.isFinite(activeTick) || !currencyA) {
    return undefined
  }
  try {
    const t0 = token0.wrapped
    const t1 = token1.wrapped
    const sdkPrice =
      protocolVersion === ProtocolVersion.V3
        ? tickToPriceV3(t0, t1, activeTick)
        : protocolVersion === ProtocolVersion.V4
          ? tickToPriceV4(token0, token1, activeTick)
          : undefined
    if (!sdkPrice) {
      return undefined
    }
    const token0Quote = parseFloat(sdkPrice.toSignificant(18))
    const token1Quote = parseFloat(sdkPrice.invert().toSignificant(18))
    if (!Number.isFinite(token0Quote) || !Number.isFinite(token1Quote)) {
      return undefined
    }

    const value = isSameAddress(
      poolToken0Address,
      getCurrencyAddressWithWrap(currencyA, protocolVersion),
    )
      ? token0Quote
      : token1Quote

    if (!Number.isFinite(value)) {
      return undefined
    }

    const time = nextChartTimeAfter(existingEntries)
    return {
      time,
      value,
      open: value,
      high: value,
      low: value,
      close: value,
    }
  } catch {
    return undefined
  }
}

export function appendLivePoolPriceEntry(
  entries: PriceChartData[],
  live: PriceChartData | undefined,
): PriceChartData[] {
  if (!live) {
    return entries
  }
  return [...entries, live]
}
