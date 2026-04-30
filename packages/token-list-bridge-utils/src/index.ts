import { BridgeInfoExtension, TokenInfo, TokenList } from '@laotl5342/token-lists'
import cloneDeep from 'lodash-es/cloneDeep.js'
import groupBy from 'lodash-es/groupBy.js'
import merge from 'lodash-es/merge.js'
import { ChainId } from './constants/chainId.js'
import { buildList } from './providers/index.js'
import {
  compareTokenInfos,
  getTokenList,
  getRpcUrl,
  getTokenSymbolFromContract,
  getTokenDecimalsFromContract,
  getTokenNameFromContract,
  getTokenInfoFromContract,
  getTokenInfoFromRpcUrl,
  TokenListOrFetchableTokenList,
} from './utils.js'
import { verifyExtensions } from './verify.js'

export {
  getTokenList,
  getRpcUrl,
  getTokenSymbolFromContract,
  getTokenDecimalsFromContract,
  getTokenNameFromContract,
  getTokenInfoFromContract,
  getTokenInfoFromRpcUrl,
  type TokenListOrFetchableTokenList,
}
export { ChainId } from './constants/chainId.js'
export { EXCLUDED_TOKENS, isTokenExcluded } from './constants/excludedTokens.js'
/** ERC20 ABI (web3 AbiItem[]); backend/other packages can import for single source of truth. */
export { default as ERC20_ABI } from './abis/erc20.js'

/**
 * Adds bridgeInfo to the given token list for Optimism, Polygon and Arbitrum.
 * @param l1TokenListOrPathOrUrl
 * @returns TokenList with l2 bridgeInfo filled
 */
export async function chainify(
  l1TokenListOrPathOrUrl: TokenListOrFetchableTokenList
): Promise<TokenList> {
  const l1TokenList = await getTokenList(l1TokenListOrPathOrUrl)
  const l2Chains = [
    ChainId.POLYGON,
    ChainId.ARBITRUM_ONE,
    ChainId.OPTIMISM,
    ChainId.CELO,
    ChainId.BNB,
    ChainId.AVALANCHE,
    ChainId.BASE,
    ChainId.UNICHAIN,
    ChainId.SONEIUM,
    ChainId.MONAD,
  ]

  const chainified = await chainifyTokenList(l2Chains, l1TokenListOrPathOrUrl)
  const merged = mergeTokenLists(
    l1TokenList, // providing l1 first to make sure duplicated tokens resolve to this list
    chainified
  )

  return verifyExtensions(merged)
}

/**
 * Given a network and a TokenList, returns the TokenList with `extensions` filled.
 * @param l2ChainIds layer 2 chainIds to operate on
 * @param l1TokenListOrPathOrUrl either an L1 TokenList object or a path/url to a TokenList
 * @returns L1 TokenList with `extensions` filled for the given network
 */
export async function chainifyTokenList(
  l2ChainIds: Array<ChainId>,
  l1TokenListOrPathOrUrl: TokenListOrFetchableTokenList
): Promise<TokenList> {
  try {
    const l1TokenList = await getTokenList(l1TokenListOrPathOrUrl)
    const tokenList = await buildList(l2ChainIds, l1TokenList)
    return verifyExtensions(tokenList)
  } catch (e) {
    throw new Error(`An error occured: ${e}`)
  }
}

/** Merges two token lists, resolving conflicts to primary list. */
export function mergeTokenLists(
  primary: TokenList,
  secondary: TokenList
): TokenList {
  primary = cloneDeep(primary)
  secondary = cloneDeep(secondary)

  const grouped = groupBy(
    [...secondary.tokens, ...primary.tokens],
    (t: TokenInfo) => `${t.chainId}-${t.address.toLowerCase()}`
  )

  const merged = Object.values(grouped).map((group: TokenInfo[]) => {
    if (group.length === 1) {
      return group[0]
    }

    const merged = merge(group[0], group[1])
    if (
      merged.extensions?.bridgeInfo &&
      typeof merged.extensions.bridgeInfo === 'object'
    ) {
      // Remove reference to self-chain from merge. Build new token object so we do not mutate
      // readonly BridgeInfoExtension (index signature only permits reading) or readonly extensions.
      // Align with arbitrum-token-lists: bridgeInfo keys are destinationChainID (string).
      const bridgeInfo = merged.extensions.bridgeInfo
      const rest = Object.fromEntries(
        Object.entries(bridgeInfo).filter(([k]) => Number(k) !== merged.chainId)
      ) as BridgeInfoExtension
      return {
        ...merged,
        extensions: {
          ...merged.extensions,
          bridgeInfo: rest,
        },
      }
    }
    return merged
  })

  return cloneDeep({
    ...primary,
    tokens: merged.sort(compareTokenInfos),
  })
}
