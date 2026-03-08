/**
 * Provides default token list data from TanStack Query cache.
 * Uses queryHooks so all exports (useDefaultListUrl, useTokenListQuery, getTokenListQueryOptions) are consumed.
 */

import type { TokenList } from '@uniswap/token-lists'
import { createContext, useContext, useEffect, type PropsWithChildren } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  getTokenListQueryOptions,
  useDefaultListUrl,
  useTokenListQuery,
} from 'state/lists/queryHooks'

type TokenListContextValue = {
  list?: TokenList
  listUrl: string
  isLoading: boolean
}

const TokenListContext = createContext<TokenListContextValue | null>(null)

export function TokenListProvider({ children }: PropsWithChildren) {
  const listUrl = useDefaultListUrl()
  const query = useTokenListQuery(listUrl)
  const queryClient = useQueryClient()

  useEffect(() => {
    queryClient.prefetchQuery(getTokenListQueryOptions(listUrl))
  }, [queryClient, listUrl])

  const value: TokenListContextValue = {
    list: query.data,
    listUrl,
    isLoading: query.isLoading,
  }

  return (
    <TokenListContext.Provider value={value}>
      {children}
    </TokenListContext.Provider>
  )
}

export function useTokenList(): TokenListContextValue {
  const ctx = useContext(TokenListContext)
  if (!ctx) {
    return {
      listUrl: '',
      isLoading: false,
    }
  }
  return ctx
}
