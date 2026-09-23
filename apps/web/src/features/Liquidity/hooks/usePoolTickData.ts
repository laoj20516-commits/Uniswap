import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency, Token, V3_CORE_FACTORY_ADDRESSES } from '@uniswap/sdk-core'
import { FeeAmount, TICK_SPACINGS, tickToPrice as tickToPriceV3, Pool as V3Pool } from '@uniswap/v3-sdk'
import { tickToPrice as tickToPriceV4, Pool as V4Pool } from '@uniswap/v4-sdk'
import { ZERO_ADDRESS } from 'constants/misc'
import { getPoolTicksFromAllTicksQueryData, type TickData, type Ticks } from 'graphql/data/AllV3TicksQuery'
import type { PDPSharedPoolsQueryResult } from 'hooks/usePDPSharedPoolsQuery'
import JSBI from 'jsbi'
import ms from 'ms'
import { getCurrencyAddressWithWrap, poolEnabledProtocolVersion } from 'pages/Pool/Positions/create/utils'
import { useEffect, useMemo, useState } from 'react'
import { useMultichainContext } from 'state/multichain/useMultichainContext'
import {
  useAllV3TicksQuery,
  useAllV4TicksQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useGetPoolsByTokens } from 'uniswap/src/data/rest/getPools'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { useSupportedChainId } from 'uniswap/src/features/chains/hooks/useSupportedChainId'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'
import { getLogger } from 'utilities/src/logger/logger'
import { findLiquidityTicksPivotIndex, getActiveTick } from 'utils/poolLiquidityChartMath'
import {
  clampLiquidityActiveNonNegative,
  computeSurroundingTicks,
  type TickProcessed,
} from '~/features/Liquidity/utils/computeSurroundingTicks'
import { PositionField } from '~/types/position'

const PRICE_FIXED_DIGITS = 8

const MAX_TICK_FETCH_VALUE = 1000

/** `Pool.tick_spacing` is a non-optional proto3 scalar, so an absent value arrives as 0. */
function normalizeTickSpacing(tickSpacing?: number): number | undefined {
  return tickSpacing ? tickSpacing : undefined
}

function usePaginatedTickQuery(
  poolId: string | undefined,
  version: ProtocolVersion,
  skip = 0,
  chainId: UniverseChainId,
) {
  const { defaultChainId } = useEnabledChains()
  const supportedChainId = useSupportedChainId(chainId)

  const v3Result = useAllV3TicksQuery({
    variables: {
      address: poolId?.toLowerCase() ?? '',
      chain: toGraphQLChain(supportedChainId ?? defaultChainId),
      skip,
      first: MAX_TICK_FETCH_VALUE,
    },
    skip: !poolId || version !== ProtocolVersion.V3,
    pollInterval: ms(`30s`),
  })

  const v4Result = useAllV4TicksQuery({
    variables: {
      poolId: poolId ?? '',
      chain: toGraphQLChain(supportedChainId ?? defaultChainId),
      skip,
      first: MAX_TICK_FETCH_VALUE,
    },
    skip: !poolId || version !== ProtocolVersion.V4,
    pollInterval: ms(`30s`),
  })

  return useMemo(() => {
    if (version === ProtocolVersion.V3) {
      return v3Result
    }
    if (version === ProtocolVersion.V4) {
      return v4Result
    }
    return {
      data: undefined,
      error: new Error('Invalid version'),
      loading: false,
    }
  }, [v3Result, v4Result, version])
}

/** Fetches all ticks for a given pool (sdkCurrencies API — upstream D3 shape). */
export function useAllPoolTicks({
  sdkCurrencies,
  feeAmount,
  chainId,
  version,
  tickSpacing,
  hooks,
  precalculatedPoolId,
}: {
  sdkCurrencies: { [field in PositionField]: Maybe<Currency> }
  feeAmount?: FeeAmount
  chainId: UniverseChainId
  version: ProtocolVersion
  tickSpacing?: number
  hooks?: string
  precalculatedPoolId?: string
}): {
  isLoading: boolean
  error: unknown
  ticks?: Ticks
} {
  const [skipNumber, setSkipNumber] = useState(0)
  // Keyed by `skip` so a poll refetch replaces its page instead of appending duplicate ticks.
  const [pagesBySkip, setPagesBySkip] = useState<Record<number, Ticks>>({})

  const poolId = useMemo(() => {
    if (precalculatedPoolId) {
      return precalculatedPoolId
    }
    const { TOKEN0, TOKEN1 } = sdkCurrencies
    const v3PoolAddress =
      TOKEN0 && TOKEN1 && feeAmount && version === ProtocolVersion.V3
        ? V3Pool.getAddress(
            TOKEN0.wrapped,
            TOKEN1.wrapped,
            feeAmount,
            undefined,
            V3_CORE_FACTORY_ADDRESSES[chainId],
          )
        : undefined

    const v4PoolId =
      version === ProtocolVersion.V4 && TOKEN0 && TOKEN1 && feeAmount && tickSpacing && hooks
        ? V4Pool.getPoolId(TOKEN0, TOKEN1, feeAmount, tickSpacing, hooks)
        : undefined
    return version === ProtocolVersion.V3 ? v3PoolAddress : v4PoolId
  }, [chainId, sdkCurrencies, feeAmount, hooks, precalculatedPoolId, tickSpacing, version])

  const { data, error, loading: isLoading } = usePaginatedTickQuery(poolId, version, skipNumber, chainId)
  const ticks: Ticks = getPoolTicksFromAllTicksQueryData(version, data)

  useEffect(() => {
    if (ticks.length) {
      setPagesBySkip((prev) => (prev[skipNumber] === ticks ? prev : { ...prev, [skipNumber]: ticks }))
      if (ticks.length === MAX_TICK_FETCH_VALUE) {
        setSkipNumber((prevSkip) => prevSkip + MAX_TICK_FETCH_VALUE)
      }
    }
  }, [ticks, skipNumber])

  const tickData = useMemo(() => {
    return Object.keys(pagesBySkip)
      .map(Number)
      .sort((a, b) => a - b)
      .flatMap((pageSkip) => pagesBySkip[pageSkip] ?? [])
  }, [pagesBySkip])

  return {
    isLoading: isLoading || ticks.length === MAX_TICK_FETCH_VALUE,
    error,
    ticks: tickData,
  }
}

export function usePoolActiveLiquidity({
  sdkCurrencies,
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
  sdkCurrencies: { [field in PositionField]: Maybe<Currency> }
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
  const multichainContext = useMultichainContext()
  const defaultChainId = multichainContext.chainId ?? UniverseChainId.Mainnet
  const poolsQueryEnabled = Boolean(
    poolEnabledProtocolVersion(version) && sdkCurrencies.TOKEN0 && sdkCurrencies.TOKEN1 && !skip,
  )
  const listPoolsInput = {
    fee: feeAmount,
    chainId: chainId ?? defaultChainId,
    protocolVersions: [version],
    token0: getCurrencyAddressWithWrap(sdkCurrencies.TOKEN0 ?? undefined, version),
    token1: getCurrencyAddressWithWrap(sdkCurrencies.TOKEN1 ?? undefined, version),
    hooks: hooks ?? ZERO_ADDRESS,
  }
  const internalPoolsQuery = useGetPoolsByTokens(
    listPoolsInput,
    poolsQueryEnabled && sharedPoolsQuery === undefined,
  )
  const poolsQueryResult = sharedPoolsQuery ?? internalPoolsQuery
  const { data: poolData, isLoading: poolIsLoading } = poolsQueryResult

  const pool = poolData?.pools && poolData.pools.length > 0 ? poolData.pools[0] : undefined

  const liquidity = pool?.liquidity
  const sqrtPriceX96 = pool?.sqrtPriceX96

  // V4 / dynamic-fee pools may not match TICK_SPACINGS[feeTier]; prefer the caller's value, then the pool's.
  const tickSpacingWithFallback =
    normalizeTickSpacing(tickSpacing) ??
    normalizeTickSpacing(pool?.tickSpacing) ??
    (feeAmount === undefined ? undefined : TICK_SPACINGS[feeAmount as FeeAmount])

  const currentTick = pool?.tick
  // Find nearest valid tick for pool in case tick is not initialized.
  const activeTick = useMemo(
    () => getActiveTick(currentTick, feeAmount, tickSpacingWithFallback),
    [currentTick, feeAmount, tickSpacingWithFallback],
  )

  const { isLoading, error, ticks } = useAllPoolTicks({
    sdkCurrencies,
    feeAmount,
    precalculatedPoolId: poolId,
    chainId: chainId ?? defaultChainId,
    version,
    tickSpacing: tickSpacingWithFallback,
    hooks,
  })

  return useMemo(() => {
    const token0 = sdkCurrencies.TOKEN0
    const token1 = sdkCurrencies.TOKEN1

    if (
      !token0 ||
      !token1 ||
      activeTick === undefined ||
      !pool ||
      !ticks ||
      ticks.length === 0 ||
      isLoading
    ) {
      return {
        isLoading: isLoading || poolIsLoading,
        error,
        activeTick,
        tickSpacing: tickSpacingWithFallback,
        data: undefined,
      }
    }

    const ticksCompact = ticks.filter((tick): tick is NonNullable<TickData> => tick != null)
    if (ticksCompact.length === 0) {
      return {
        isLoading: isLoading || poolIsLoading,
        error,
        activeTick,
        tickSpacing: tickSpacingWithFallback,
        data: undefined,
      }
    }

    const sdkToken0 = version === ProtocolVersion.V3 ? token0.wrapped : token0
    const sdkToken1 = version === ProtocolVersion.V3 ? token1.wrapped : token1

    // find where the active tick would be to partition the array
    // if the active tick is initialized, the pivot will be an element
    // if not, take the previous tick as pivot
    const pivot = findLiquidityTicksPivotIndex(ticksCompact, activeTick)

    if (pivot < 0) {
      // consider setting a local error
      getLogger().debug('usePoolTickData', 'usePoolActiveLiquidity', 'TickData pivot not found', {
        token0: sdkToken0.isToken ? sdkToken0.address : ZERO_ADDRESS,
        token1: sdkToken1.isToken ? sdkToken1.address : ZERO_ADDRESS,
        chainId: sdkToken0.chainId,
      })
      return {
        isLoading,
        error,
        activeTick,
        tickSpacing: tickSpacingWithFallback,
        data: undefined,
      }
    }

    let sdkPrice
    try {
      sdkPrice =
        version === ProtocolVersion.V3
          ? tickToPriceV3(sdkToken0 as Token, sdkToken1 as Token, activeTick)
          : tickToPriceV4(sdkToken0, sdkToken1, activeTick)
    } catch (e) {
      getLogger().debug('usePoolTickData', 'usePoolActiveLiquidity', 'Error getting price', {
        error: e,
        token0: sdkToken0.isToken ? sdkToken0.address : ZERO_ADDRESS,
        token1: sdkToken1.isToken ? sdkToken1.address : ZERO_ADDRESS,
        chainId: sdkToken0.chainId,
      })

      return {
        isLoading,
        error,
        activeTick,
        tickSpacing: tickSpacingWithFallback,
        data: undefined,
      }
    }

    const activeTickProcessed: TickProcessed = {
      liquidityActive: clampLiquidityActiveNonNegative(JSBI.BigInt(pool.liquidity ?? 0)),
      tick: activeTick,
      // Only the pivot tick itself carries net liquidity at the active tick.
      liquidityNet:
        Number(ticksCompact[pivot]?.tick) === activeTick
          ? JSBI.BigInt(ticksCompact[pivot]?.liquidityNet ?? 0)
          : JSBI.BigInt(0),
      price0: sdkPrice.toFixed(PRICE_FIXED_DIGITS),
      sdkPrice,
    }

    const subsequentTicks = computeSurroundingTicks({
      token0: sdkToken0,
      token1: sdkToken1,
      activeTickProcessed,
      sortedTickData: ticksCompact,
      pivot,
      ascending: true,
      version,
    })

    const previousTicks = computeSurroundingTicks({
      token0: sdkToken0,
      token1: sdkToken1,
      activeTickProcessed,
      sortedTickData: ticksCompact,
      pivot,
      ascending: false,
      version,
    })

    const ticksProcessed = previousTicks.concat(activeTickProcessed).concat(subsequentTicks)

    return {
      isLoading,
      error,
      currentTick,
      activeTick,
      liquidity: JSBI.BigInt(liquidity ?? 0),
      sqrtPriceX96: JSBI.BigInt(sqrtPriceX96 ?? 0),
      tickSpacing: tickSpacingWithFallback,
      data: ticksProcessed,
    }
  }, [
    sdkCurrencies,
    activeTick,
    pool,
    ticks,
    isLoading,
    version,
    error,
    currentTick,
    liquidity,
    sqrtPriceX96,
    tickSpacingWithFallback,
    poolIsLoading,
  ])
}
