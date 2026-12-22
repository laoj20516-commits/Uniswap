import { BigNumber } from '@ethersproject/bignumber'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency, CurrencyAmount, Token } from '@uniswap/sdk-core'
import {
  FeeAmount,
  Pool as PoolV3,
  TICK_SPACINGS,
  TickMath as TickMathV3,
  tickToPrice,
} from '@laotl5342/v3-sdk'
import { Pool as PoolV4, tickToPrice as tickToPriceV4 } from '@uniswap/v4-sdk'
import { ChartHoverData, ChartModel, ChartModelParams } from 'components/Charts/ChartModel'
import { LiquidityBarSeries } from '~/features/Liquidity/charts/LiquidityChart/liquidity-bar-series'
import {
  LiquidityBarData,
  LiquidityBarProps,
  LiquidityBarSeriesOptions,
} from '~/features/Liquidity/charts/LiquidityChart/renderer'
import type { PDPSharedPoolsQueryResult } from 'hooks/usePDPSharedPoolsQuery'
import { usePoolActiveLiquidity } from 'hooks/usePoolTickData'
import JSBI from 'jsbi'
import { ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { TickProcessed } from '~/features/Liquidity/utils/computeSurroundingTicks'
import { NumberType, useFormatter } from 'utils/formatNumbers'
import { filterPlottableLiquidityBars, resolveChartTickSpacing } from 'utils/poolLiquidityChartMath'
import {
  type V4LiquidityChartPoolHookResolution,
  resolveV4LiquidityChartPoolHooks,
} from 'utils/v4LiquidityChartPoolHooks'
import { getV4SqrtLimitQuoterAddress, quoteV4ExactInputSingleToSqrtLimit } from 'utils/v4SqrtLimitQuoteOnChain'
import { isAddress } from '@ethersproject/address'

interface LiquidityBarChartModelParams
  extends ChartModelParams<LiquidityBarData>,
    LiquidityBarProps {}

export class LiquidityBarChartModel extends ChartModel<LiquidityBarData> {
  protected series: ISeriesApi<'Custom'>
  private activeTick?: number

  constructor(chartDiv: HTMLDivElement, params: LiquidityBarChartModelParams) {
    super(chartDiv, params)
    this.series = this.api.addCustomSeries(new LiquidityBarSeries(params))

    this.series.setData(this.data)

    this.updateOptions(params)
    this.fitContent()
  }

  updateOptions(params: LiquidityBarChartModelParams) {
    super.updateOptions(params, {
      localization: {
        locale: params.locale,
      },
      rightPriceScale: {
        visible: false,
        borderVisible: false,
        scaleMargins: {
          top: 0.35,
          bottom: 0,
        },
        autoScale: true,
      },
      timeScale: {
        visible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        borderVisible: false,
      },
      crosshair: {
        horzLine: {
          visible: false,
          labelVisible: false,
        },
        vertLine: {
          visible: false,
          labelVisible: false,
        },
      },
      grid: {
        vertLines: {
          visible: false,
        },
        horzLines: {
          visible: false,
        },
      },
    })
    const { data, activeTick } = params

    this.activeTick = activeTick

    if (this.data !== data) {
      this.data = data
      this.series.setData(data)
      this.fitContent()
    }

    this.series.applyOptions({
      priceFormat: {
        type: 'volume',
      },
      priceLineVisible: false,
      lastValueVisible: false,
    })

    this.series.applyOptions(params)
  }

  override onSeriesHover(hoverData?: ChartHoverData<LiquidityBarData>) {
    super.onSeriesHover(hoverData)
    const updatedOptions: Partial<LiquidityBarSeriesOptions> = {
      hoveredTick: hoverData?.item.tick ?? this.activeTick,
    }
    this.series.applyOptions(updatedOptions)
  }

  activeTickIndex() {
    return this.data.findIndex((bar) => bar.tick === this.activeTick)
  }

  fitContent() {
    const length = this.data.length
    const activeTickIndex = this.data.findIndex((bar) => bar.tick === this.activeTick)
    const midPoint = activeTickIndex !== -1 ? activeTickIndex : length / 2

    this.api.timeScale().setVisibleLogicalRange({
      from: Math.max(midPoint - 50, 0),
      to: Math.min(midPoint + 50, this.data.length),
    })
  }
}

const MAX_UINT128 = BigNumber.from(2).pow(128).sub(1)

function maxAmount(token: Token) {
  return CurrencyAmount.fromRawAmount(token, MAX_UINT128.toString())
}

function maxCurrencyAmount(currency: Currency) {
  return CurrencyAmount.fromRawAmount(currency, MAX_UINT128.toString())
}

/** Calculates tokens locked in the active tick range based on the current tick */
async function calculateActiveRangeTokensLocked(
  version: ProtocolVersion,
  token0: Token,
  token1: Token,
  currency0: Currency,
  currency1: Currency,
  feeTier: FeeAmount,
  tickSpacing: number,
  tick: TickProcessed,
  poolData: {
    sqrtPriceX96?: JSBI
    currentTick?: number
    liquidity?: JSBI
  },
  chainId: UniverseChainId,
  v4HookResolution: V4LiquidityChartPoolHookResolution | undefined,
): Promise<{ amount0Locked: number; amount1Locked: number } | undefined> {
  if (
    poolData.currentTick == null ||
    !Number.isFinite(poolData.currentTick) ||
    poolData.sqrtPriceX96 === undefined ||
    poolData.liquidity === undefined
  ) {
    return undefined
  }

  try {
    const liqGross = JSBI.greaterThan(tick.liquidityNet, JSBI.BigInt(0))
      ? tick.liquidityNet
      : JSBI.multiply(tick.liquidityNet, JSBI.BigInt('-1'))

    const mockTicks = [
      {
        index: tick.tick,
        liquidityGross: liqGross,
        liquidityNet: JSBI.multiply(tick.liquidityNet, JSBI.BigInt('-1')),
      },
      {
        index: tick.tick + tickSpacing,
        liquidityGross: liqGross,
        liquidityNet: tick.liquidityNet,
      },
    ]

    if (version === ProtocolVersion.V3) {
      const pool1 = new PoolV3(
        token0,
        token1,
        feeTier,
        poolData.sqrtPriceX96,
        tick.liquidityActive,
        poolData.currentTick,
        mockTicks,
      )
      const bottomOfRangePrice = TickMathV3.getSqrtRatioAtTick(mockTicks[0].index)
      const token1Amount = (await pool1.getOutputAmount(maxAmount(token0), bottomOfRangePrice))[0]
      const amount0Locked = parseFloat(tick.sdkPrice.invert().quote(token1Amount).toExact())
      const topOfRangePrice = TickMathV3.getSqrtRatioAtTick(mockTicks[1].index)
      const token0Amount = (await pool1.getOutputAmount(maxAmount(token1), topOfRangePrice))[0]
      const amount1Locked = parseFloat(tick.sdkPrice.quote(token0Amount).toExact())
      return { amount0Locked, amount1Locked }
    }

    if (version === ProtocolVersion.V4) {
      const bottomOfRangePrice = TickMathV3.getSqrtRatioAtTick(mockTicks[0].index)
      const topOfRangePrice = TickMathV3.getSqrtRatioAtTick(mockTicks[1].index)
      const hooksOnChain = v4HookResolution?.onChainPoolHooksAddress
      const quoterConfigured = Boolean(getV4SqrtLimitQuoterAddress(chainId) && hooksOnChain && isAddress(hooksOnChain))

      if (quoterConfigured) {
        const out1From0 = await quoteV4ExactInputSingleToSqrtLimit({
          chainId,
          currencyA: currency0,
          currencyB: currency1,
          fee: Number(feeTier),
          tickSpacing,
          onChainHooks: hooksOnChain!,
          zeroForOne: true,
          sqrtPriceLimitX96: bottomOfRangePrice,
        })
        const out0From1 = await quoteV4ExactInputSingleToSqrtLimit({
          chainId,
          currencyA: currency0,
          currencyB: currency1,
          fee: Number(feeTier),
          tickSpacing,
          onChainHooks: hooksOnChain!,
          zeroForOne: false,
          sqrtPriceLimitX96: topOfRangePrice,
        })
        if (out1From0 && out0From1) {
          const amount0Locked = parseFloat(tick.sdkPrice.invert().quote(out1From0).toExact())
          const amount1Locked = parseFloat(tick.sdkPrice.quote(out0From1).toExact())
          return { amount0Locked, amount1Locked }
        }
      }

      if (!v4HookResolution?.canUseSdkSwapSimulation) {
        return undefined
      }
      const poolV4 = new PoolV4(
        currency0,
        currency1,
        Number(feeTier),
        tickSpacing,
        v4HookResolution.poolHooksForSimulation,
        poolData.sqrtPriceX96,
        tick.liquidityActive,
        poolData.currentTick,
        mockTicks,
      )
      const out1From0Sdk = (
        await poolV4.getOutputAmount(maxCurrencyAmount(poolV4.currency0), bottomOfRangePrice)
      )[0]
      const amount0Locked = parseFloat(tick.sdkPrice.invert().quote(out1From0Sdk).toExact())
      const out0From1Sdk = (
        await poolV4.getOutputAmount(maxCurrencyAmount(poolV4.currency1), topOfRangePrice)
      )[0]
      const amount1Locked = parseFloat(tick.sdkPrice.quote(out0From1Sdk).toExact())
      return { amount0Locked, amount1Locked }
    }

    return undefined
  } catch {
    return { amount0Locked: 0, amount1Locked: 0 }
  }
}

/** Returns amounts of tokens locked in the given tick. Reference: https://docs.uniswap.org/sdk/v3/guides/advanced/active-liquidity */
async function calculateTokensLockedV3(
  token0: Token,
  token1: Token,
  feeTier: FeeAmount,
  tick: TickProcessed,
  poolTickSpacing?: number,
): Promise<{ amount0Locked: number; amount1Locked: number }> {
  try {
    const tickSpacing = poolTickSpacing ?? TICK_SPACINGS[feeTier]
    const liqGross = JSBI.greaterThan(tick.liquidityNet, JSBI.BigInt(0))
      ? tick.liquidityNet
      : JSBI.multiply(tick.liquidityNet, JSBI.BigInt('-1'))

    const sqrtPriceX96 = TickMathV3.getSqrtRatioAtTick(tick.tick)
    const mockTicks = [
      {
        index: tick.tick,
        liquidityGross: liqGross,
        liquidityNet: JSBI.multiply(tick.liquidityNet, JSBI.BigInt('-1')),
      },
      {
        index: tick.tick + tickSpacing,
        liquidityGross: liqGross,
        liquidityNet: tick.liquidityNet,
      },
    ]

    // Initialize pool containing only the current range
    const pool = new PoolV3(
      token0,
      token1,
      Number(feeTier),
      sqrtPriceX96,
      tick.liquidityActive,
      tick.tick,
      mockTicks,
    )

    // Calculate token amounts that would need to be swapped to reach the next range
    const nextSqrtX96 = TickMathV3.getSqrtRatioAtTick(tick.tick - tickSpacing)
    const maxAmountToken0 = CurrencyAmount.fromRawAmount(token0, MAX_UINT128.toString())
    const token1Amount = (await pool.getOutputAmount(maxAmountToken0, nextSqrtX96))[0]
    const amount0Locked = parseFloat(tick.sdkPrice.invert().quote(token1Amount).toExact())
    const amount1Locked = parseFloat(token1Amount.toExact())

    return { amount0Locked, amount1Locked }
  } catch {
    return { amount0Locked: 0, amount1Locked: 0 }
  }
}

/**
 * V4 tick liquidity uses the same tick ↔ √P mapping as V3. `hooks` for `PoolV4` come from
 * {@link resolveV4LiquidityChartPoolHooks} so we match on-chain when SDK supports it.
 */
async function calculateTokensLockedV4(
  token0: Currency,
  token1: Currency,
  feeTier: FeeAmount,
  tickSpacing: number,
  tick: TickProcessed,
  v4HookResolution: V4LiquidityChartPoolHookResolution,
  chainId: UniverseChainId,
): Promise<{ amount0Locked: number; amount1Locked: number }> {
  try {
    const nextSqrtX96 = TickMathV3.getSqrtRatioAtTick(tick.tick - tickSpacing)
    const hooksOnChain = v4HookResolution.onChainPoolHooksAddress
    const quoterConfigured = Boolean(getV4SqrtLimitQuoterAddress(chainId) && isAddress(hooksOnChain))

    if (quoterConfigured) {
      const token1AmountQuoted = await quoteV4ExactInputSingleToSqrtLimit({
        chainId,
        currencyA: token0,
        currencyB: token1,
        fee: Number(feeTier),
        tickSpacing,
        onChainHooks: hooksOnChain,
        zeroForOne: true,
        sqrtPriceLimitX96: nextSqrtX96,
      })
      if (token1AmountQuoted) {
        const amount0Locked = parseFloat(tick.sdkPrice.invert().quote(token1AmountQuoted).toExact())
        const amount1Locked = parseFloat(token1AmountQuoted.toExact())
        return { amount0Locked, amount1Locked }
      }
    }

    if (!v4HookResolution.canUseSdkSwapSimulation) {
      return { amount0Locked: 0, amount1Locked: 0 }
    }

    const liqGross = JSBI.greaterThan(tick.liquidityNet, JSBI.BigInt(0))
      ? tick.liquidityNet
      : JSBI.multiply(tick.liquidityNet, JSBI.BigInt('-1'))

    const sqrtPriceX96 = TickMathV3.getSqrtRatioAtTick(tick.tick)
    const mockTicks = [
      {
        index: tick.tick,
        liquidityGross: liqGross,
        liquidityNet: JSBI.multiply(tick.liquidityNet, JSBI.BigInt('-1')),
      },
      {
        index: tick.tick + tickSpacing,
        liquidityGross: liqGross,
        liquidityNet: tick.liquidityNet,
      },
    ]

    const pool = new PoolV4(
      token0,
      token1,
      Number(feeTier),
      tickSpacing,
      v4HookResolution.poolHooksForSimulation,
      sqrtPriceX96,
      tick.liquidityActive,
      tick.tick,
      mockTicks,
    )

    const maxInCurrency0 = maxCurrencyAmount(pool.currency0)
    const token1Amount = (await pool.getOutputAmount(maxInCurrency0, nextSqrtX96))[0]
    const amount0Locked = parseFloat(tick.sdkPrice.invert().quote(token1Amount).toExact())
    const amount1Locked = parseFloat(token1Amount.toExact())

    return { amount0Locked, amount1Locked }
  } catch {
    return { amount0Locked: 0, amount1Locked: 0 }
  }
}

export function useLiquidityBarData({
  sdkCurrencies,
  currencyA: currencyAProp,
  currencyB: currencyBProp,
  feeTier,
  isReversed,
  chainId,
  version,
  tickSpacing,
  hooks,
  poolId,
  skip,
  sharedPoolsQuery,
}: {
  /** Preferred sorted token0/token1 (upstream PDP / features API). */
  sdkCurrencies?: { TOKEN0?: Currency; TOKEN1?: Currency }
  /** @deprecated Prefer `sdkCurrencies` — kept for transitional call sites. */
  currencyA?: Currency
  currencyB?: Currency
  feeTier: FeeAmount | number
  isReversed: boolean
  chainId: UniverseChainId
  version: ProtocolVersion
  tickSpacing?: number
  hooks?: string
  poolId?: string
  /** When true or when currencies missing, skips tick fetch (for parent-driven integration e.g. PDP) */
  skip?: boolean
  /** PDP ChartSection: reuse single ListPools result for liquidity + price charts */
  sharedPoolsQuery?: PDPSharedPoolsQueryResult
}) {
  const currencyA = sdkCurrencies?.TOKEN0 ?? currencyAProp
  const currencyB = sdkCurrencies?.TOKEN1 ?? currencyBProp
  const { formatPrice } = useFormatter()

  const shouldSkip = skip || !currencyA || !currencyB

  const chartTickSpacing = resolveChartTickSpacing(feeTier as FeeAmount, tickSpacing)

  const v4HookResolution = useMemo(
    () =>
      version === ProtocolVersion.V4
        ? resolveV4LiquidityChartPoolHooks(hooks, chainId)
        : undefined,
    [version, hooks, chainId],
  )

  // Determine the correct tokens to use based on the protocol version
  // V3 requires tokens, V4 can handle native or tokens
  const tokenAWrapped = currencyA?.wrapped
  const tokenBWrapped = currencyB?.wrapped

  const activePoolData = usePoolActiveLiquidity({
    currencyA,
    currencyB,
    feeAmount: feeTier,
    version,
    poolId,
    chainId,
    tickSpacing: chartTickSpacing,
    hooks,
    skip: shouldSkip,
    sharedPoolsQuery,
  })

  const poolTicksProcessed = activePoolData.data
  const poolActiveTick = activePoolData.activeTick
  const poolCurrentTick = activePoolData.currentTick
  const poolSqrtPriceX96 = activePoolData.sqrtPriceX96
  const poolLiquidity = activePoolData.liquidity
  const poolTicksProcessedKey =
    poolTicksProcessed?.map((t) => `${t.tick}:${t.liquidityActive.toString()}`).join('|') ?? ''

  const barDataQueryEnabled =
    !shouldSkip &&
    Boolean(currencyA) &&
    Boolean(currencyB) &&
    Boolean(tokenAWrapped) &&
    Boolean(tokenBWrapped) &&
    Boolean(poolTicksProcessed?.length)

  const { data: tickData } = useQuery({
    queryKey: [
      ReactQueryCacheKey.LiquidityBarData,
      poolId,
      currencyA,
      currencyB,
      feeTier,
      isReversed,
      version,
      chainId,
      chartTickSpacing,
      hooks,
      poolTicksProcessedKey,
      poolActiveTick,
      poolCurrentTick,
      poolSqrtPriceX96?.toString(),
      poolLiquidity?.toString(),
    ],
    enabled: barDataQueryEnabled,
    queryFn: async () => {
      const ca = currencyA!
      const cb = currencyB!
      const t0 = tokenAWrapped!
      const t1 = tokenBWrapped!
      const ticksProcessed = poolTicksProcessed!
      const poolDataForActiveRange = {
        currentTick: poolCurrentTick,
        sqrtPriceX96: poolSqrtPriceX96,
        liquidity: poolLiquidity,
      }

      let activeRangePercentage: number | undefined = undefined
      let activeRangeIndex: number | undefined = undefined

      const barData: LiquidityBarData[] = []
      for (let index = 0; index < ticksProcessed.length; index++) {
        const t = ticksProcessed[index]

        // Lightweight-charts require the x-axis to be time; a fake time base on index is provided
        const fakeTime = (
          isReversed ? index * 1000 : (ticksProcessed.length - index) * 1000
        ) as UTCTimestamp
        const isActive = poolActiveTick === t.tick

        let price0 = t.sdkPrice
        let price1 = t.sdkPrice.invert()

        if (
          isActive &&
          poolActiveTick != null &&
          poolCurrentTick != null &&
          Number.isFinite(poolCurrentTick)
        ) {
          activeRangeIndex = index
          activeRangePercentage = (poolCurrentTick - t.tick) / chartTickSpacing

          price0 =
            version === ProtocolVersion.V3
              ? tickToPrice(t0, t1, t.tick)
              : tickToPriceV4(ca, cb, t.tick)
          price1 = price0.invert()
        }

        const { amount0Locked, amount1Locked } = await (version === ProtocolVersion.V3
          ? calculateTokensLockedV3(t0, t1, feeTier, t, chartTickSpacing)
          : calculateTokensLockedV4(ca, cb, feeTier, chartTickSpacing, t, v4HookResolution!, chainId))

        barData.push({
          tick: t.tick,
          liquidity: parseFloat(t.liquidityActive.toString()),
          price0: formatPrice({ price: price0, type: NumberType.SwapDetailsAmount }),
          price1: formatPrice({ price: price1, type: NumberType.SwapDetailsAmount }),
          time: fakeTime,
          amount0Locked,
          amount1Locked,
        })
      }

      // offset the values to line off bars with TVL used to swap across bar
      barData?.map((entry, i) => {
        if (i > 0) {
          barData[i - 1].amount0Locked = entry.amount0Locked
          barData[i - 1].amount1Locked = entry.amount1Locked
        }
      })

      const activeRangeData = activeRangeIndex !== undefined ? barData[activeRangeIndex] : undefined
      // For active range, adjust amounts locked to adjust for where current tick/price is within the range
      if (activeRangeIndex !== undefined && activeRangeData) {
        const activeTickTvl = await calculateActiveRangeTokensLocked(
          version,
          t0,
          t1,
          ca,
          cb,
          feeTier,
          chartTickSpacing,
          ticksProcessed[activeRangeIndex],
          poolDataForActiveRange,
          chainId,
          v4HookResolution,
        )
        if (activeTickTvl) {
          barData[activeRangeIndex] = { ...activeRangeData, ...activeTickTvl }
        }
      }

      // Reverse data so that token0 is on the left by default
      if (!isReversed) {
        barData.reverse()
      }

      // WEB-3672: clamp in `computeSurroundingTicks` + pool liquidity; drop non-plottable bars (shared helper).
      const plottableBarData = filterPlottableLiquidityBars(barData)
      const activeRangeForUi =
        activeRangeData !== undefined
          ? plottableBarData.find((b) => b.tick === activeRangeData.tick)
          : undefined

      return {
        barData: plottableBarData,
        activeRangeData: activeRangeForUi,
        activeRangePercentage:
          activeRangeForUi !== undefined ? activeRangePercentage : undefined,
      }
    },
  })

  return {
    tickData: shouldSkip ? undefined : tickData,
    activeTick: shouldSkip ? undefined : activePoolData.activeTick,
    loading: shouldSkip ? false : activePoolData.isLoading || (barDataQueryEnabled && !tickData),
  }
}
