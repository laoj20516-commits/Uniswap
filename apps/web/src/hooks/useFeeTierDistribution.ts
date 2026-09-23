import { Currency, Token } from '@uniswap/sdk-core'
import { FeeAmount, Pool } from '@laotl5342/v3-sdk'
import { FEE_SELECTOR_FEE_TIERS } from 'components/FeeSelector/shared'
import { PoolState, usePools } from 'hooks/usePools'
import ms from 'ms'
import { useMemo } from 'react'
import {
  useFeeTierDistributionQuery,
  useIsV3SubgraphStaleQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'
import { getLogger } from 'utilities/src/logger/logger'

export type FeeTierDistribution = {
  isLoading: boolean
  isError: boolean
  largestUsageFeeTier?: FeeAmount
  distributions?: Record<FeeAmount, number | undefined>
  poolsByFeeTier: Record<FeeAmount, PoolState>
  poolByFeeTier: Record<FeeAmount, Pool | null>
}

export function buildPoolsByFeeTier(
  pools: [PoolState, Pool | null][],
): Record<FeeAmount, PoolState> {
  return FEE_SELECTOR_FEE_TIERS.reduce<Record<FeeAmount, PoolState>>(
    (acc, fee, index) => {
      acc[fee] = pools[index]?.[0] ?? PoolState.NOT_EXISTS
      return acc
    },
    {
      [FeeAmount.LOWEST]: PoolState.NOT_EXISTS,
      [FeeAmount.LOW_200]: PoolState.NOT_EXISTS,
      [FeeAmount.LOW_300]: PoolState.NOT_EXISTS,
      [FeeAmount.LOW_400]: PoolState.NOT_EXISTS,
      [FeeAmount.LOW]: PoolState.NOT_EXISTS,
      [FeeAmount.MEDIUM]: PoolState.NOT_EXISTS,
      [FeeAmount.HIGH]: PoolState.NOT_EXISTS,
    },
  )
}

function buildPoolByFeeTier(pools: [PoolState, Pool | null][]): Record<FeeAmount, Pool | null> {
  return FEE_SELECTOR_FEE_TIERS.reduce<Record<FeeAmount, Pool | null>>(
    (acc, fee, index) => {
      acc[fee] = pools[index]?.[1] ?? null
      return acc
    },
    {
      [FeeAmount.LOWEST]: null,
      [FeeAmount.LOW_200]: null,
      [FeeAmount.LOW_300]: null,
      [FeeAmount.LOW_400]: null,
      [FeeAmount.LOW]: null,
      [FeeAmount.MEDIUM]: null,
      [FeeAmount.HIGH]: null,
    },
  )
}

export function useFeeTierDistribution(
  currencyA: Currency | undefined,
  currencyB: Currency | undefined,
  chainId?: UniverseChainId,
): FeeTierDistribution {
  const { isLoading, error, distributions } = usePoolTVL(currencyA?.wrapped, currencyB?.wrapped)

  const pools = usePools(
    FEE_SELECTOR_FEE_TIERS.map((fee) => [currencyA, currencyB, fee]),
    chainId,
  )

  const poolsByFeeTier = useMemo(() => buildPoolsByFeeTier(pools), [pools])
  const poolByFeeTier = useMemo(() => buildPoolByFeeTier(pools), [pools])

  return useMemo(() => {
    if (isLoading || error || !distributions) {
      return {
        isLoading,
        isError: !!error,
        distributions,
        poolsByFeeTier,
        poolByFeeTier,
      }
    }

    const largestUsageFeeTier = Object.keys(distributions)
      .map((d) => Number(d))
      .filter((d: FeeAmount) => distributions[d] !== 0 && distributions[d] !== undefined)
      .reduce(
        (a: FeeAmount, b: FeeAmount) => ((distributions[a] ?? 0) > (distributions[b] ?? 0) ? a : b),
        -1,
      )

    const poolsLoaded = FEE_SELECTOR_FEE_TIERS.every((fee) => poolsByFeeTier[fee] !== PoolState.LOADING)

    const percentages = !isLoading && !error && distributions && poolsLoaded
      ? FEE_SELECTOR_FEE_TIERS.reduce<Record<FeeAmount, number | undefined>>(
          (acc, fee) => {
            acc[fee] =
              poolsByFeeTier[fee] === PoolState.EXISTS
                ? (distributions[fee] ?? 0) * 100
                : undefined
            return acc
          },
          {
            [FeeAmount.LOWEST]: undefined,
            [FeeAmount.LOW_200]: undefined,
            [FeeAmount.LOW_300]: undefined,
            [FeeAmount.LOW_400]: undefined,
            [FeeAmount.LOW]: undefined,
            [FeeAmount.MEDIUM]: undefined,
            [FeeAmount.HIGH]: undefined,
          },
        )
      : undefined

    return {
      isLoading,
      isError: !!error,
      distributions: percentages,
      largestUsageFeeTier: largestUsageFeeTier === -1 ? undefined : largestUsageFeeTier,
      poolsByFeeTier,
      poolByFeeTier,
    }
  }, [isLoading, error, distributions, poolsByFeeTier, poolByFeeTier])
}

function usePoolTVL(token0: Token | undefined, token1: Token | undefined) {
  const { defaultChainId } = useEnabledChains()
  const chain = toGraphQLChain(token0?.chainId ?? defaultChainId)
  const { loading, error, data } = useFeeTierDistributionQuery({
    variables: {
      chain,
      token0: token0?.address ?? '',
      token1: token1?.address ?? '',
    },
    pollInterval: ms(`30s`),
  })

  const { data: isSubgraphStaleData, error: isSubgraphStaleError } = useIsV3SubgraphStaleQuery({
    variables: { chain },
    pollInterval: ms(`30s`),
  })

  const { v3PoolsForTokenPair } = data ?? {}

  return useMemo(() => {
    if (isSubgraphStaleError || !v3PoolsForTokenPair) {
      return {
        isLoading: loading,
        error: error ?? isSubgraphStaleError,
      }
    }

    if (isSubgraphStaleData?.isV3SubgraphStale) {
      getLogger().info('useFeeTierDistribution', 'usePoolTVL', `Subgraph stale`)
      return {
        isLoading: loading,
        error,
      }
    }

    // sum tvl for token0 and token1 by fee tier
    const tvlByFeeTier = v3PoolsForTokenPair.reduce<{
      [feeAmount: number]: [number | undefined, number | undefined]
    }>(
      (acc, value) => {
        if (!value.feeTier) {
          return acc
        }

        acc[value.feeTier] ??= [0, 0]

        acc[value.feeTier][0] = (acc[value.feeTier][0] ?? 0) + Number(value.token0Supply)
        acc[value.feeTier][1] = (acc[value.feeTier][1] ?? 0) + Number(value.token1Supply)
        return acc
      },
      {
        [FeeAmount.LOWEST]: [undefined, undefined],
        [FeeAmount.LOW]: [undefined, undefined],
        [FeeAmount.MEDIUM]: [undefined, undefined],
        [FeeAmount.HIGH]: [undefined, undefined],
        [FeeAmount.LOW_200]: [undefined, undefined],
        [FeeAmount.LOW_300]: [undefined, undefined],
        [FeeAmount.LOW_400]: [undefined, undefined],
      },
    )

    // sum total tvl for token0 and token1
    const [sumToken0Tvl, sumToken1Tvl] = Object.values(tvlByFeeTier).reduce(
      (acc: [number, number], value) => {
        acc[0] += value[0] ?? 0
        acc[1] += value[1] ?? 0
        return acc
      },
      [0, 0],
    )

    // returns undefined if both tvl0 and tvl1 are undefined (pool not created)
    const mean = (
      tvl0: number | undefined,
      sumTvl0: number,
      tvl1: number | undefined,
      sumTvl1: number,
    ) =>
      tvl0 === undefined && tvl1 === undefined
        ? undefined
        : ((tvl0 ?? 0) + (tvl1 ?? 0)) / (sumTvl0 + sumTvl1) || 0

    const distributions: Record<FeeAmount, number | undefined> = {
      [FeeAmount.LOWEST]: mean(
        tvlByFeeTier[FeeAmount.LOWEST][0],
        sumToken0Tvl,
        tvlByFeeTier[FeeAmount.LOWEST][1],
        sumToken1Tvl,
      ),
      [FeeAmount.LOW]: mean(
        tvlByFeeTier[FeeAmount.LOW][0],
        sumToken0Tvl,
        tvlByFeeTier[FeeAmount.LOW][1],
        sumToken1Tvl,
      ),
      [FeeAmount.MEDIUM]: mean(
        tvlByFeeTier[FeeAmount.MEDIUM][0],
        sumToken0Tvl,
        tvlByFeeTier[FeeAmount.MEDIUM][1],
        sumToken1Tvl,
      ),
      [FeeAmount.HIGH]: mean(
        tvlByFeeTier[FeeAmount.HIGH][0],
        sumToken0Tvl,
        tvlByFeeTier[FeeAmount.HIGH][1],
        sumToken1Tvl,
      ),
      [FeeAmount.LOW_200]: mean(
        tvlByFeeTier[FeeAmount.LOW_200][0],
        sumToken0Tvl,
        tvlByFeeTier[FeeAmount.LOW_200][1],
        sumToken1Tvl,
      ),
      [FeeAmount.LOW_300]: mean(
        tvlByFeeTier[FeeAmount.LOW_300][0],
        sumToken0Tvl,
        tvlByFeeTier[FeeAmount.LOW_300][1],
        sumToken1Tvl,
      ),
      [FeeAmount.LOW_400]: mean(
        tvlByFeeTier[FeeAmount.LOW_400][0],
        sumToken0Tvl,
        tvlByFeeTier[FeeAmount.LOW_400][1],
        sumToken1Tvl,
      ),
    }

    return {
      isLoading: loading,
      error,
      distributions,
    }
  }, [
    isSubgraphStaleError,
    v3PoolsForTokenPair,
    isSubgraphStaleData?.isV3SubgraphStale,
    loading,
    error,
  ])
}
