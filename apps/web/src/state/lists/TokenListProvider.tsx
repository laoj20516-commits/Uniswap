/**
 * Provides default token list data from TanStack Query cache.
 * Uses queryHooks（useDefaultListUrl / useTokenListQuery）；多列表由 ListsQueryUpdater + useInactiveTokenListsQueries 预热。
 */

import type { TokenList } from '@uniswap/token-lists'
import { createContext, useContext, type PropsWithChildren } from 'react'
import { useDefaultListUrl, useTokenListQuery } from 'state/lists/queryHooks'

type TokenListContextValue = {
  list?: TokenList
  listUrl: string
  isLoading: boolean
}

const TokenListContext = createContext<TokenListContextValue | null>(null)

export function TokenListProvider({ children }: PropsWithChildren) {
  const listUrl = useDefaultListUrl()
  const query = useTokenListQuery(listUrl)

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
