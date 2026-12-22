import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency, Token, V3_CORE_FACTORY_ADDRESSES } from '@uniswap/sdk-core'
import { FeeAmount, Pool as V3Pool, tickToPrice as tickToPriceV3 } from '@uniswap/v3-sdk'
import { Pool as V4Pool, tickToPrice as tickToPriceV4 } from '@uniswap/v4-sdk'
import { ZERO_ADDRESS } from 'constants/misc'
import {
  getPoolTicksFromAllTicksQueryData,
  TickData,
  Ticks,
} from 'graphql/data/AllV3TicksQuery'
import JSBI from 'jsbi'
import ms from 'ms'
import {
  getCurrencyAddressWithWrap,
  poolEnabledProtocolVersion,
} from 'pages/Pool/Positions/create/utils'
import { useEffect, useMemo, useState } from 'react'
import { useMultichainContext } from 'state/multichain/useMultichainContext'
import {
  useAllV3TicksQuery,
  useAllV4TicksQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useGetPoolsByTokens } from 'uniswap/src/data/rest/getPools'
import type { PDPSharedPoolsQueryResult } from 'hooks/usePDPSharedPoolsQuery'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { useSupportedChainId } from 'uniswap/src/features/chains/hooks/useSupportedChainId'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'
import { getLogger } from 'utilities/src/logger/logger'
import computeSurroundingTicks, {
  clampLiquidityActiveNonNegative,
  TickProcessed,
} from 'utils/computeSurroundingTicks'
import { findLiquidityTicksPivotIndex, getActiveTick } from 'utils/poolLiquidityChartMath'

const PRICE_FIXED_DIGITS = 8

const MAX_TICK_FETCH_VALUE = 1000

type AllV3TicksQueryResult = ReturnType<typeof useAllV3TicksQuery>
type AllV4TicksQueryResult = ReturnType<typeof useAllV4TicksQuery>

type InvalidPoolVersionTickQuery = {
  data: undefined
  error: Error
  loading: false
}

function usePaginatedTickQuery(
  poolId: string | undefined,
  version: ProtocolVersion,
  skip = 0,
  chainId: UniverseChainId,
): AllV3TicksQueryResult | AllV4TicksQueryResult | InvalidPoolVersionTickQuery {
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
    } else if (version === ProtocolVersion.V4) {
      return v4Result
    }
    return {
      data: undefined,
      error: new Error('Invalid version'),
      loading: false,
    }
  }, [v3Result, v4Result, version])
}

// Fetches all ticks for a given pool
function useAllPoolTicks({
  currencyA,
  currencyB,
  feeAmount,
  chainId,
  version,
  tickSpacing,
  hooks,
  precalculatedPoolId,
}: {
  currencyA?: Currency
  currencyB?: Currency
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

  const [tickData, setTickData] = useState<Ticks>([])

  const poolId = useMemo(() => {
    if (precalculatedPoolId) {
      return precalculatedPoolId
    }
    const v3PoolAddress =
      currencyA && currencyB && feeAmount && version === ProtocolVersion.V3
        ? V3Pool.getAddress(
            currencyA?.wrapped,
            currencyB?.wrapped,
            feeAmount,
            undefined,
            chainId ? V3_CORE_FACTORY_ADDRESSES[chainId] : undefined,
          )
        : undefined

    const v4PoolId =
      version === ProtocolVersion.V4 && currencyA && currencyB && feeAmount && tickSpacing && hooks
        ? V4Pool.getPoolId(currencyA, currencyB, feeAmount, tickSpacing, hooks)
        : undefined
    return version === ProtocolVersion.V3 ? v3PoolAddress : v4PoolId
  }, [chainId, currencyA, currencyB, feeAmount, hooks, precalculatedPoolId, tickSpacing, version])

  const {
    data,
    error,
    loading: isLoading,
  } = usePaginatedTickQuery(poolId, version, skipNumber, chainId)
  const ticks: Ticks = getPoolTicksFromAllTicksQueryData(version, data)

  useEffect(() => {
    if (ticks?.length) {
      setTickData((tickData) => [...tickData, ...ticks])
      if (ticks?.length === MAX_TICK_FETCH_VALUE) {
        setSkipNumber((skipNumber) => skipNumber + MAX_TICK_FETCH_VALUE)
      }
    }
  }, [ticks])

  return {
    isLoading: isLoading || ticks?.length === MAX_TICK_FETCH_VALUE,
    error,
    ticks: tickData,
  }
}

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
  data?: TickProcessed[]
} {
  const multichainContext = useMultichainContext()
  const defaultChainId = multichainContext.chainId ?? UniverseChainId.Mainnet
  const poolsQueryEnabled = Boolean(
    poolEnabledProtocolVersion(version) && currencyA && currencyB && !skip,
  )
  const listPoolsInput = {
    fee: feeAmount,
    chainId: chainId ?? defaultChainId,
    protocolVersions: [version],
    token0: getCurrencyAddressWithWrap(currencyA, version),
    token1: getCurrencyAddressWithWrap(currencyB, version),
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

  const currentTick = pool?.tick
  // Find nearest valid tick for pool in case tick is not initialized.
  const activeTick = useMemo(
    () => getActiveTick(currentTick, feeAmount, tickSpacing),
    [currentTick, feeAmount, tickSpacing],
  )

  const { isLoading, error, ticks } = useAllPoolTicks({
    currencyA,
    currencyB,
    feeAmount,
    precalculatedPoolId: poolId,
    chainId: chainId ?? defaultChainId,
    version: version ?? ProtocolVersion.V3,
    tickSpacing,
    hooks,
  })

  return useMemo(() => {
    if (
      !currencyA ||
      !currencyB ||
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
        data: undefined,
      }
    }

    const ticksCompact = ticks.filter((t): t is NonNullable<TickData> => t != null)
    if (ticksCompact.length === 0) {
      return {
        isLoading: isLoading || poolIsLoading,
        error,
        activeTick,
        data: undefined,
      }
    }

    const token0 = version === ProtocolVersion.V3 ? currencyA?.wrapped : currencyA
    const token1 = version === ProtocolVersion.V3 ? currencyB?.wrapped : currencyB

    // find where the active tick would be to partition the array
    // if the active tick is initialized, the pivot will be an element
    // if not, take the previous tick as pivot
    const pivot = findLiquidityTicksPivotIndex(ticksCompact, activeTick)

    if (pivot < 0) {
      // consider setting a local error
      getLogger().debug('usePoolTickData', 'usePoolActiveLiquidity', 'TickData pivot not found', {
        token0: token0.isToken ? token0.address : ZERO_ADDRESS,
        token1: token1.isToken ? token1.address : ZERO_ADDRESS,
        chainId: token0.chainId,
      })
      return {
        isLoading,
        error,
        activeTick,
        data: undefined,
      }
    }

    let sdkPrice
    try {
      sdkPrice =
        version === ProtocolVersion.V3
          ? tickToPriceV3(token0 as Token, token1 as Token, activeTick)
          : tickToPriceV4(token0, token1, activeTick)
    } catch (e) {
      getLogger().debug('usePoolTickData', 'usePoolActiveLiquidity', 'Error getting price', {
        error: e,
        token0: token0.isToken ? token0.address : ZERO_ADDRESS,
        token1: token1.isToken ? token1.address : ZERO_ADDRESS,
        chainId: token0.chainId,
      })

      return {
        isLoading,
        error,
        activeTick,
        data: undefined,
      }
    }

    const activeTickProcessed: TickProcessed = {
      liquidityActive: clampLiquidityActiveNonNegative(JSBI.BigInt(pool?.liquidity ?? 0)),
      tick: activeTick,
      liquidityNet:
        Number(ticksCompact[pivot]?.tick) === activeTick
          ? JSBI.BigInt(ticksCompact[pivot]?.liquidityNet ?? 0)
          : JSBI.BigInt(0),
      price0: sdkPrice.toFixed(PRICE_FIXED_DIGITS),
      sdkPrice,
    }

    const subsequentTicks = computeSurroundingTicks(
      token0,
      token1,
      activeTickProcessed,
      ticksCompact,
      pivot,
      true,
      version,
    )

    const previousTicks = computeSurroundingTicks(
      token0,
      token1,
      activeTickProcessed,
      ticksCompact,
      pivot,
      false,
      version,
    )

    const ticksProcessed = previousTicks.concat(activeTickProcessed).concat(subsequentTicks)

    return {
      isLoading,
      error,
      currentTick,
      activeTick,
      liquidity: JSBI.BigInt(liquidity ?? 0),
      sqrtPriceX96: JSBI.BigInt(sqrtPriceX96 ?? 0),
      data: ticksProcessed,
    }
  }, [
    currencyA,
    currencyB,
    activeTick,
    pool,
    ticks,
    isLoading,
    version,
    error,
    currentTick,
    liquidity,
    sqrtPriceX96,
    poolIsLoading,
  ])
}
