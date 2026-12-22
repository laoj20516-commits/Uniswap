/**
 * 运行时读取脚本生成的 tokenInfoFromRpc.json（由 generateTokenInfoFromRpc.ts 产出）。
 * 供 getTokenInfo / getTokenInfoOnChain 优先使用，有完整本地数据时可不调 RPC。
 * 键格式：{chainId}_{address 小写}，例如 "1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"
 *
 * 代币信息（decimals/symbol/name）统一数据流：
 * 1. tokenInfoFromRpc.json（本文件）— 不依赖 chain 校验，任意 chainId 均可命中；缺失用脚本补齐。
 * 2. Quote 缓存 / chainified list / GraphQL 缓存 / chainAddresses（见 quoteService.blockchain.getTokenInfo）。
 * 3. RPC（onChainAnalysis.getTokenInfoOnChain / swappableTokensService.getTokenInfoOnChain）；原生/0x0 不调 RPC。
 * 两处 getTokenInfoOnChain 均在调用 RPC 前先查本文件，再查 getTokenInfo（若支持 chainId），最后才 RPC。
 */

import fs from 'fs'
import path from 'path'
import { getLogger } from '../utils/logger.js'
import { parseSafe } from '../types/scalars.js'
import { getBackendWebDir, resolveFirstExistingPath } from '../utils/runtimePaths.js'

export type TokenInfoFromRpc = { decimals: number; symbol: string; name: string }

let cachedMap: Record<string, TokenInfoFromRpc> | null = null

function getTokenInfoFromRpcFilePath(): string | null {
  const cwd = process.cwd()
  return resolveFirstExistingPath([
    path.join(getBackendWebDir(), 'tokenInfoFromRpc.json'),
    path.join(cwd, 'src', 'web', 'tokenInfoFromRpc.json'),
    path.join(cwd, 'web', 'tokenInfoFromRpc.json'),
    path.join(cwd, 'server', 'src', 'web', 'tokenInfoFromRpc.json'),
  ])
}

function loadMap(): Record<string, TokenInfoFromRpc> {
  if (cachedMap) {return cachedMap}
  const filePath = getTokenInfoFromRpcFilePath()
  if (!filePath) {
    cachedMap = {}
    getLogger().debug('tokenInfoFromRpcLoader: tokenInfoFromRpc.json not found, getTokenInfo will use chainified list / RPC')
    return cachedMap
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const parsed = parseSafe(raw)
    cachedMap = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, TokenInfoFromRpc>) : {}
    const count = Object.keys(cachedMap).length
    getLogger().info(`tokenInfoFromRpcLoader: loaded server/src/web/tokenInfoFromRpc.json (${count} tokens), getTokenInfo will use it first`)
  } catch (e) {
    cachedMap = {}
    getLogger().warn('tokenInfoFromRpcLoader: failed to load tokenInfoFromRpc.json', { path: filePath, error: e instanceof Error ? e.message : String(e) })
  }
  return cachedMap
}

function toKey(chainId: number, address: string): string {
  return `${chainId}_${(address ?? '').toLowerCase()}`
}

/**
 * Eager-load tokenInfoFromRpc.json before serving traffic.
 * First-request sync `readFileSync` + `JSON.parse` (~1MB / 8k tokens) blocks the Node
 * event loop and stalls concurrent GraphQL (TokenProjects / PortfolioBalances wall times).
 */
export function warmupTokenInfoFromRpcFile(): { tokenCount: number } {
  const map = loadMap()
  return { tokenCount: Object.keys(map).length }
}

/**
 * 从脚本生成的 tokenInfoFromRpc.json 中读取代币信息；无文件或未命中则返回 null。
 */
export function getTokenInfoFromRpcFile(
  chainId: number,
  address: string
): TokenInfoFromRpc | null {
  if (!address || !/^0x[a-f0-9]{40}$/i.test(address)) {return null}
  const map = loadMap()
  const key = toKey(chainId, address)
  const entry = map[key]
  if (entry && typeof entry.decimals === 'number' && entry.symbol != null && entry.name != null) {
    return {
      decimals: entry.decimals,
      symbol: String(entry.symbol).trim() || 'UNKNOWN',
      name: String(entry.name).trim() || 'Unknown Token',
    }
  }
  return null
}
