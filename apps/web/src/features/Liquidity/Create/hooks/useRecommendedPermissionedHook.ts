import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import type { ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { CHAIN_TO_ADDRESSES_MAP, type Currency } from '@uniswap/sdk-core'
import type { Dispatch, SetStateAction } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { ZERO_ADDRESS } from 'constants/misc'
import { useGetPoolsByTokens } from 'uniswap/src/data/rest/getPools'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { getValidAddress } from 'uniswap/src/utils/addresses'
import type { PositionState } from 'pages/Pool/Positions/create/types'
import { DEFAULT_POSITION_STATE } from 'pages/Pool/Positions/create/types'
import { usePermissionedSwapPair } from 'features/Liquidity/Create/hooks/usePermissionedSwapPair'

const INTEGER_STRING_REGEX = /^\d+$/

type RecommendedPermissionedHookResult = {
  recommendedHook?: string
  isLoading: boolean
}

function getTokenOrZeroAddress(currency: Maybe<Currency>): string | undefined {
  if (!currency) {
    return undefined
  }
  return currency.isNative ? ZERO_ADDRESS : currency.wrapped.address
}

/** Canonical per-chain PermissionedHooks deployment from sdk-core, checksummed when present. */
export function getPermissionedV4HooksAddress(chainId: number): string | undefined {
  const row = (
    CHAIN_TO_ADDRESSES_MAP as Record<number, { permissionedV4HooksAddress?: string } | undefined>
  )[chainId]
  const address = row?.permissionedV4HooksAddress
  if (!address) {
    return undefined
  }
  return getValidAddress(address, true, false) ?? undefined
}

/** Deepest hooked pool wins (mirrors the mostUsedFeeTier heuristic); raw liquidity breaks TVL ties. */
export function findDeepestHookedPool(data: ListPoolsResponse | undefined): string | undefined {
  if (!data) {
    return undefined
  }
  const hookedPools = data.pools.flatMap((pool) => {
    const hookAddress = pool.hooks?.address
    if (!hookAddress || hookAddress.toLowerCase() === ZERO_ADDRESS) {
      return []
    }
    const tvl = Number(
      (pool as { totalLiquidityUsd?: string | number }).totalLiquidityUsd ?? 0,
    )
    const liquidityRaw = (pool as { liquidity?: string }).liquidity ?? '0'
    return [
      {
        hookAddress,
        tvl: Number.isFinite(tvl) ? tvl : 0,
        liquidity: INTEGER_STRING_REGEX.test(liquidityRaw) ? BigInt(liquidityRaw) : 0n,
      },
    ]
  })
  if (hookedPools.length === 0) {
    return undefined
  }
  const best = hookedPools.reduce((a, b) => {
    if (a.tvl !== b.tvl) {
      return a.tvl > b.tvl ? a : b
    }
    return a.liquidity >= b.liquidity ? a : b
  }, hookedPools[0])
  return getValidAddress(best.hookAddress, true, false) ?? best.hookAddress
}

function useRecommendedPermissionedHook({
  tokenA,
  tokenB,
  enabled = true,
}: {
  tokenA: Maybe<Currency>
  tokenB: Maybe<Currency>
  enabled?: boolean
}): RecommendedPermissionedHookResult {
  const { isPermissioned, isLoading: isPermissionsLoading, inputAdapterAddress, outputAdapterAddress } =
    usePermissionedSwapPair({
      inputCurrency: tokenA ?? undefined,
      outputCurrency: tokenB ?? undefined,
    })

  const sameChain = !!tokenA && !!tokenB && tokenA.chainId === tokenB.chainId
  const addressA = (inputAdapterAddress ?? getTokenOrZeroAddress(tokenA))?.toLowerCase()
  const addressB = (outputAdapterAddress ?? getTokenOrZeroAddress(tokenB))?.toLowerCase()
  const [sorted0, sorted1] =
    addressA && addressB && addressA > addressB ? [addressB, addressA] : [addressA, addressB]

  const shouldFetch = enabled && isPermissioned && sameChain && !!sorted0 && !!sorted1 && sorted0 !== sorted1
  const {
    data,
    isLoading: isPoolsLoading,
    isError: isPoolsError,
  } = useGetPoolsByTokens(
    {
      chainId: tokenA?.chainId,
      protocolVersions: [ProtocolVersion.V4],
      token0: sorted0,
      token1: sorted1,
    },
    shouldFetch,
  )

  const chainId = tokenA?.chainId
  const recommendedHook = useMemo(() => {
    if (!shouldFetch) {
      return undefined
    }
    const discovered = findDeepestHookedPool(data)
    if (discovered) {
      return discovered
    }
    const settledEmpty = !isPoolsLoading && (data !== undefined || isPoolsError)
    if (!settledEmpty || chainId === undefined) {
      return undefined
    }
    return getPermissionedV4HooksAddress(chainId)
  }, [shouldFetch, data, isPoolsLoading, isPoolsError, chainId])

  return {
    recommendedHook,
    isLoading: (enabled && isPermissionsLoading) || (shouldFetch && isPoolsLoading),
  }
}

/**
 * Prefills the create-position hook field with the recommended permissioned hook.
 * Applied at most once per token-pair identity; skipped when hook or `?hook=` is already set.
 */
export function useRecommendedHookPrefill({
  tokenA,
  tokenB,
  protocolVersion,
  hook,
  urlHook,
  setPositionState,
}: {
  tokenA: Maybe<Currency>
  tokenB: Maybe<Currency>
  protocolVersion: ProtocolVersion
  hook?: string
  urlHook?: string | null
  setPositionState: Dispatch<SetStateAction<PositionState>>
}): void {
  const [prefilledPairKey, setPrefilledPairKey] = useState<string | undefined>(undefined)
  const pairKey = tokenA && tokenB ? `${currencyId(tokenA)}|${currencyId(tokenB)}` : undefined

  const enabled =
    protocolVersion === ProtocolVersion.V4 && !hook && !urlHook && !!pairKey && prefilledPairKey !== pairKey
  const { recommendedHook } = useRecommendedPermissionedHook({ tokenA, tokenB, enabled })

  useEffect(() => {
    if (!enabled || !recommendedHook || !pairKey) {
      return
    }
    setPrefilledPairKey(pairKey)
    setPositionState((state) => ({
      ...state,
      hook: recommendedHook,
      fee: DEFAULT_POSITION_STATE.fee,
    }))
  }, [enabled, recommendedHook, pairKey, setPositionState])
}
