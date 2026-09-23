/**
 * Lists store: serves token lists for the frontend (e.g. GET /api/lists/default).
 * 默认：backend/src/web/tokenlist.json；由 `yarn build:tokenlist`（合并与 apps/web `LOCAL_WEB_TOKEN_LIST_PATHS` 一致的 web 镜像 + workspace 默认列表 → chainify）生成。
 * TOKENLIST_JSON_PATH 可覆盖路径，与 swappable / localDataService 对齐。
 */

import fs from 'fs'
import path from 'path'
import {
  BridgeInfoExtension,
  isTokenListCore,
  type TokenInfo,
  type TokenListCore,
} from '@laotl5342/token-lists'
import { parseSafe } from '../types/scalars.js'
import { getLogger } from '../utils/logger.js'
import { getDefaultWebTokenListPath, resolveOptionalTokenListJsonPathFromEnv } from '../utils/tokenListCommitPath.js'

function resolvedTokenListPath(): string {
  return resolveOptionalTokenListJsonPathFromEnv() ?? getDefaultWebTokenListPath()
}

/** TokenList-compatible shape (name, timestamp, version, tokens) for frontend @uniswap/token-lists */
export type TokenListPayload = TokenListCore

let fileCache: TokenListPayload | null = null

function readTokenListFromFile(): TokenListPayload | null {
  if (fileCache) {
    return fileCache
  }
  try {
    const resolved = path.resolve(resolvedTokenListPath())
    if (!fs.existsSync(resolved)) {
      return null
    }
    const raw = fs.readFileSync(resolved, 'utf-8')
    const data = parseSafe(raw)
    if (!isTokenListCore(data)) {
      return null
    }
    fileCache = data
    return data
  } catch (err) {
    getLogger().debug('listsStore: Failed to read tokenlist.json', { path: resolvedTokenListPath(), err })
  }
  return null
}

/**
 * Get a token list by id. Returns TokenList-shaped JSON for frontend.
 * 'default' → server web tokenlist.json only.
 * Later: can be backed by Redis (e.g. getFromRedis('list:' + id)).
 */
export function getList(): TokenListPayload | null {
  return readTokenListFromFile()
}

/** Shape for merging with local token data (chainId, address, symbol, name, decimals, logoURI, extensions.bridgeInfo). */
export type DefaultListTokenAsLocal = {
  chainId: number
  address: string
  symbol: string
  name: string
  decimals: number
  logoURI?: string
  extensions?: { bridgeInfo?: BridgeInfoExtension }
}

/**
 * Get default list tokens as LocalTokenDataSource-compatible entries (from server web tokenlist.json).
 * Used by localDataService for merging token list into local data.
 */
export function getDefaultListTokensAsLocal(): DefaultListTokenAsLocal[] {
  const list = readTokenListFromFile()
  if (!list?.tokens?.length) {
    return []
  }

  return list.tokens.map((t: TokenInfo) => {
    return {
      chainId: t.chainId,
      address: t.address.toLowerCase(),
      symbol: t.symbol,
      name: t.name,
      decimals: t.decimals,
      logoURI: t.logoURI,
      extensions: t.extensions?.bridgeInfo ? { bridgeInfo: t.extensions.bridgeInfo } : undefined,
    }
  })
}

/** Clear file cache (e.g. after tokenlist.json update). For Redis, no-op. */
export function clearListCache(): void {
  fileCache = null
}
