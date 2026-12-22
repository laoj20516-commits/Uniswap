/**
 * Chainified token list data source.
 *
 * Loads tokenlist.json (token-list-bridge-utils chainify output or default-token-list build)
 * and exposes query helpers. Used by swappableTokensService (same-chain list), quoteDataService,
 * and bridgeInfo so all use a single chainified list source.
 *
 * No SwappableToken construction here — that stays in swappableTokensService + createSwappableToken.
 */

import path from 'path'
import { getTokenList } from '@laotl5342/token-list-bridge-utils'
import type { TokenList, TokenInfo } from '@laotl5342/token-lists'
import { getLogger } from '../../../utils/logger.js'
import { resolveOptionalTokenListJsonPathFromEnv } from '../../../utils/tokenListCommitPath.js'
import { getBackendWebDir, getPackagesDir, resolveFirstExistingPath } from '../../../utils/runtimePaths.js'

let cachedChainifiedTokenList: TokenList | null = null

function isChainifiedTokenListStrictLocal(): boolean {
  const v = process.env.CHAINIFIED_TOKENLIST_STRICT_LOCAL
  return v === 'true' || v === '1'
}

/**
 * Resolve path to chainified token list (token-list-bridge-utils 产物 + web tokenlist.json)。
 * - TOKENLIST_JSON_PATH：显式文件（绝对或相对 cwd），优先于搜索链。
 * - CHAINIFIED_TOKENLIST_STRICT_LOCAL=true：不回落到 uniswap-default.tokenlist.json（非 chainify 的 L1 列表），
 *   仅 web / bridge-utils output，避免与 local_mappings 链上桥信息不一致的列表混用。
 */
function getTokenListPath(): string | null {
  const fromEnv = resolveOptionalTokenListJsonPathFromEnv()
  if (fromEnv) {return fromEnv}

  const cwd = process.cwd()
  const strict = isChainifiedTokenListStrictLocal()
  const primary = [
    path.join(getBackendWebDir(), 'tokenlist.json'),
    path.join(cwd, 'server', 'src', 'web', 'tokenlist.json'),
    path.join(cwd, 'src', 'web', 'tokenlist.json'),
    path.join(cwd, 'web', 'tokenlist.json'),
    path.join(cwd, 'packages', 'token-list-bridge-utils', 'output', 'tokenlist-with-bridgeinfo.json'),
    path.join(getPackagesDir(), 'token-list-bridge-utils', 'output', 'tokenlist-with-bridgeinfo.json'),
  ]
  const defaultBuildFallback = [
    path.join(cwd, 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(cwd, '..', 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(getPackagesDir(), 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
  ]
  return resolveFirstExistingPath(strict ? primary : [...primary, ...defaultBuildFallback])
}

/** Clear cached chainified token list (e.g. after rebuild or in tests). */
export function clearChainifiedTokenListCache(): void {
  cachedChainifiedTokenList = null
}

/**
 * Load chainified token list via token-list-bridge-utils getTokenList. Cached.
 */
async function loadChainifiedTokenList(): Promise<TokenList | null> {
  if (cachedChainifiedTokenList) {return cachedChainifiedTokenList}
  const listPath = getTokenListPath()
  if (!listPath) {
    getLogger().debug('chainifiedTokenList: tokenlist.json not found, skipping chainify source')
    return null
  }
  try {
    cachedChainifiedTokenList = await getTokenList(listPath)
    return cachedChainifiedTokenList
  } catch (e) {
    getLogger().debug('chainifiedTokenList: getTokenList failed', {
      path: listPath,
      error: e instanceof Error ? e.message : String(e),
    })
    return null
  }
}

/**
 * Get tokens for a chain from chainified list.
 */
export async function getTokensFromTokenListForChain(chainId: number): Promise<TokenInfo[]> {
  const list = await loadChainifiedTokenList()
  if (!list?.tokens?.length) {return []}
  return list.tokens.filter((t: TokenInfo) => {
    const tChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)
    return tChainId === chainId
  })
}

/**
 * Get a single token by (chainId, address) from chainified list.
 * Caller should pass the lookup address (native → WETH resolved via resolveAddressForBridgeInfoLookup).
 */
export async function getTokenFromChainifiedListByAddress(
  chainId: number,
  address: string
): Promise<TokenInfo | null> {
  const list = await loadChainifiedTokenList()
  if (!list?.tokens?.length) {return null}
  const lower = (address ?? '').toLowerCase()
  if (!lower || !/^0x[a-f0-9]{40}$/i.test(lower)) {return null}
  const token = list.tokens.find((t: TokenInfo) => {
    const tChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)
    const tAddr = (t.address ?? '').toLowerCase()
    return tChainId === chainId && tAddr === lower
  })
  return token ?? null
}

/**
 * Get all tokens from chainified list.
 */
export async function getAllTokensFromChainifiedList(): Promise<TokenInfo[]> {
  const list = await loadChainifiedTokenList()
  if (!list?.tokens?.length) {return []}
  return list.tokens
}
