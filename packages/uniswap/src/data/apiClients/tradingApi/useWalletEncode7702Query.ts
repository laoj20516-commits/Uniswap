import { QueryFunction, QueryKey, UseQueryResult, skipToken, useQuery } from '@tanstack/react-query'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { fetchWalletEncoding7702 } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { tradingApiParamsKeyOrSkip } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'
import { UseQueryApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import type {
  Encode7702ResponseBody,
  WalletEncode7702RequestBody,
} from 'uniswap/src/data/tradingApi/__generated__'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

export type WalletEncode7702Params = {
  calls: WalletEncode7702RequestBody['calls']
  smartContractDelegationAddress: WalletEncode7702RequestBody['smartContractDelegationAddress']
  walletAddress: WalletEncode7702RequestBody['walletAddress']
}

export function useWalletEncode7702Query({
  params,
  ...rest
}: UseQueryApiHelperHookArgs<
  WalletEncode7702RequestBody,
  Encode7702ResponseBody
>): UseQueryResult<Encode7702ResponseBody> {
  const queryKey = walletEncode7702QueryKey(params)

  return useQuery<Encode7702ResponseBody>({
    queryKey,
    queryFn: params ? walletEncode7702QueryFn(params) : skipToken,
    ...rest,
  })
}

const walletEncode7702QueryKey = (params?: WalletEncode7702Params): QueryKey => {
  return [
    ReactQueryCacheKey.TradingApi,
    uniswapUrls.tradingApiPaths.wallet.encode7702,
    tradingApiParamsKeyOrSkip(params as Record<string, unknown> | undefined),
  ]
}

const walletEncode7702QueryFn = (
  params: WalletEncode7702Params,
): QueryFunction<Encode7702ResponseBody, QueryKey, never> | undefined => {
  return async (): ReturnType<typeof fetchWalletEncoding7702> =>
    await fetchWalletEncoding7702(params as WalletEncode7702RequestBody)
}
