/**
 * Token list fetch API for TanStack Query.
 * Reuses the existing fetchTokenList logic from lib/hooks/useTokenList.
 */

import type { TokenList } from '@uniswap/token-lists'
import { RPC_PROVIDERS } from 'constants/providers'
import getTokenList from 'lib/hooks/useTokenList/fetchTokenList'
import resolveENSContentHash from 'lib/utils/resolveENSContentHash'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/**
 * Fetches a token list by URL.
 * Used by useTokenListQuery.
 */
export async function fetchTokenListByUrl(
  listUrl: string,
  skipValidation?: boolean,
): Promise<TokenList> {
  return getTokenList(
    listUrl,
    (ensName: string) => resolveENSContentHash(ensName, RPC_PROVIDERS[UniverseChainId.Mainnet]),
    skipValidation,
  )
}
