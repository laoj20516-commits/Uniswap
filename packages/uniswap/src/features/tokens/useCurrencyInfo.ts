import { useMemo } from 'react'
import { getCommonBase } from 'uniswap/src/constants/routing'
import {
  useTokenQuery,
  useTokensQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import {
  currencyIdToContractInput,
  gqlTokenToCurrencyInfo,
} from 'uniswap/src/features/dataApi/utils'
import { normalizeTokenLogoUrl } from 'uniswap/src/utils/normalizeTokenLogoUrl'
import {
  buildNativeCurrencyId,
  buildWrappedNativeCurrencyId,
  currencyIdToAddress,
  currencyIdToChain,
  isNativeCurrencyAddress,
} from 'uniswap/src/utils/currencyId'

type Maybe<T> = T | null | undefined

export function useCurrencyInfo(
  _currencyId?: string,
  options?: { refetch?: boolean; skip?: boolean },
): Maybe<CurrencyInfo> {
  const { data } = useTokenQuery({
    variables: currencyIdToContractInput(_currencyId ?? ''),
    skip: !_currencyId || options?.skip,
    fetchPolicy: options?.refetch ? 'cache-and-network' : 'cache-first',
  })

  return useMemo(() => {
    if (!_currencyId) {
      return undefined
    }

    const chainId = currencyIdToChain(_currencyId)
    let address: string | undefined
    try {
      address = currencyIdToAddress(_currencyId)
    } catch {
      return undefined
    }
    if (chainId && address) {
      const commonBase = getCommonBase(chainId, isNativeCurrencyAddress(chainId, address), address)
      if (commonBase) {
        // Creating new object to avoid error "Cannot assign to read only property"
        const copyCommonBase = { ...commonBase }
        const apiLogoUrl = normalizeTokenLogoUrl(data?.token?.project?.logo?.url)
        const baseLogoUrl = normalizeTokenLogoUrl(copyCommonBase.logoUrl)
        copyCommonBase.logoUrl = apiLogoUrl ?? baseLogoUrl ?? undefined
        copyCommonBase.currencyId = _currencyId
        return copyCommonBase
      }
    }

    return data?.token && gqlTokenToCurrencyInfo(data.token)
  }, [_currencyId, data?.token])
}

export function useCurrencyInfos(
  _currencyIds: string[],
  options?: { refetch?: boolean; skip?: boolean },
): Maybe<CurrencyInfo>[] {
  const { data, loading } = useTokensQuery({
    variables: {
      contracts: _currencyIds.map(currencyIdToContractInput),
    },
    skip: !_currencyIds.length || options?.skip,
    fetchPolicy: options?.refetch ? 'cache-and-network' : 'cache-first',
  })

  return useMemo(() => {
    if (options?.skip || !_currencyIds.length) {
      return []
    }

    if (loading || !data?.tokens) {
      return _currencyIds.map(() => undefined)
    }

    const currencyInfoById = new Map<string, CurrencyInfo>()
    for (const token of data.tokens) {
      const currencyInfo = token && gqlTokenToCurrencyInfo(token)
      if (currencyInfo) {
        currencyInfoById.set(currencyInfo.currencyId.toLowerCase(), currencyInfo)
      }
    }

    return _currencyIds.map((currencyId) => currencyInfoById.get(currencyId.toLowerCase()))
  }, [_currencyIds, data?.tokens, loading, options?.skip])
}

export function useNativeCurrencyInfo(chainId: UniverseChainId): Maybe<CurrencyInfo> {
  const nativeCurrencyId = buildNativeCurrencyId(chainId)
  return useCurrencyInfo(nativeCurrencyId)
}

export function useWrappedNativeCurrencyInfo(chainId: UniverseChainId): Maybe<CurrencyInfo> {
  const wrappedCurrencyId = buildWrappedNativeCurrencyId(chainId)
  return useCurrencyInfo(wrappedCurrencyId)
}
