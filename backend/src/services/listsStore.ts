/**
 * Lists store: serves token lists for the frontend (e.g. GET /api/lists/default).
 * Single data source: server/src/web/tokenlist.json.
 * Interface allows swapping in Redis or another backend later.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { parseSafe } from '../types/index.js'
import logger from '../utils/logger.js'

const currentFilename = fileURLToPath(import.meta.url)
const currentDirname = dirname(currentFilename)

const WEB_DATA_DIR = path.resolve(currentDirname, '../web')
const TOKENLIST_PATH = path.join(WEB_DATA_DIR, 'tokenlist.json')

/** TokenList-compatible shape (name, timestamp, version, tokens) for frontend @uniswap/token-lists */
export type TokenListPayload = {
  name: string
  timestamp: string
  version: { major: number; minor: number; patch: number }
  tokens: Array<Record<string, unknown>>
}

let fileCache: TokenListPayload | null = null

function readTokenListFromFile(): TokenListPayload | null {
  if (fileCache) return fileCache
  try {
    const resolved = path.resolve(TOKENLIST_PATH)
    if (!fs.existsSync(resolved)) return null
    const raw = fs.readFileSync(resolved, 'utf-8')
    const data = parseSafe(raw)
    if (
      data &&
      typeof data === 'object' &&
      !Array.isArray(data) &&
      'tokens' in data &&
      Array.isArray((data as Record<string, unknown>).tokens)
    ) {
      const obj = data as Record<string, unknown>
      const payload: TokenListPayload = {
        name: (obj.name as string) ?? 'Default List',
        timestamp: (obj.timestamp as string) ?? new Date().toISOString(),
        version:
          (obj.version as TokenListPayload['version']) ?? { major: 1, minor: 0, patch: 0 },
        tokens: obj.tokens as TokenListPayload['tokens'],
      }
      fileCache = payload
      return payload
    }
  } catch (err) {
    logger.debug('listsStore: Failed to read tokenlist.json', { path: TOKENLIST_PATH, err })
  }
  return null
}

/**
 * Get a token list by id. Returns TokenList-shaped JSON for frontend.
 * 'default' → server web tokenlist.json only.
 * Later: can be backed by Redis (e.g. getFromRedis('list:' + id)).
 */
export function getList(id: string): TokenListPayload | null {
  if (id === 'default') {
    return readTokenListFromFile()
  }
  return null
}

/** Shape for merging with local token data (chainId, address, symbol, name, decimals, logoURI, extensions.bridgeInfo). */
export type DefaultListTokenAsLocal = {
  chainId: number
  address: string
  symbol?: string
  name?: string
  decimals?: number
  logoURI?: string
  extensions?: { bridgeInfo?: Record<string, { tokenAddress: string }> }
}

/**
 * Get default list tokens as LocalTokenDataSource-compatible entries (from server web tokenlist.json).
 * Used by localDataService for merging token list into local data.
 */
export function getDefaultListTokensAsLocal(): DefaultListTokenAsLocal[] {
  const list = readTokenListFromFile()
  if (!list?.tokens?.length) return []

  return list.tokens.map((t) => {
    const row = t as Record<string, unknown>
    const chainId = typeof row.chainId === 'number' ? row.chainId : parseInt(String(row.chainId ?? 0), 10)
    const address = (row.address ?? '').toString().toLowerCase()
    return {
      chainId,
      address,
      symbol: row.symbol as string | undefined,
      name: row.name as string | undefined,
      decimals: row.decimals as number | undefined,
      logoURI: row.logoURI as string | undefined,
      extensions: row.extensions as DefaultListTokenAsLocal['extensions'],
    }
  })
}

/** Clear file cache (e.g. after tokenlist.json update). For Redis, no-op. */
export function clearListCache(): void {
  fileCache = null
}
