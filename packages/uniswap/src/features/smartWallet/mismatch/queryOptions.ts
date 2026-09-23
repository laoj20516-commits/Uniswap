import { queryOptions, type UseQueryOptions, type UseQueryResult } from '@tanstack/react-query'
import type {
  HasMismatchInput,
  HasMismatchUtil,
} from 'uniswap/src/features/smartWallet/mismatch/mismatch'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

type WithOptional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>

/**
 * [public] getIsMismatchAccountQueryOptions -- gets the query options for the mismatch account status for the current account
 * @param ctx - the context object: hasMismatch (callback)
 * @returns a function that returns the query options for the mismatch account status for the passed in address
 */
export const getIsMismatchAccountQueryOptions =
  (ctx: {
    hasMismatch: HasMismatchUtil
    isMainnet: boolean
  }) =>
  (input: WithOptional<HasMismatchInput, 'address'>): MisMatchQueryOptions => {
    return queryOptions({
      queryKey: [ReactQueryCacheKey.MismatchAccount, input.address, input.chainIds, ctx.isMainnet],
      queryFn: async (): Promise<MismatchResult> => {
        if (!input.address || input.chainIds.length === 0) {
          return Object.fromEntries(input.chainIds.map((chainId) => [String(chainId), false]))
        }
        const result = await ctx.hasMismatch({
          address: input.address,
          chainIds: input.chainIds,
        })
        return Object.fromEntries(
          input.chainIds.map((chainId) => [String(chainId), result[String(chainId)] ?? false]),
        )
      },
      enabled: Boolean(input.address) && input.chainIds.length > 0,
      // Bulk check_delegation is the SoT; avoid focus/mount storms that re-hit Trading API / RPC.
      staleTime: 60_000,
      refetchInterval: false,
      refetchOnWindowFocus: false,
      refetchOnMount: false,
      refetchOnReconnect: false,
      retry: false,
    })
  }

export type MismatchResult = Record<string, boolean>

type OptionalString = string | undefined
type QueryKey = [ReactQueryCacheKey.MismatchAccount, OptionalString, number[], boolean]

export type MisMatchQueryOptions = UseQueryOptions<MismatchResult, Error, MismatchResult, QueryKey>
export type MisMatchQueryResult = UseQueryResult<boolean, Error>
