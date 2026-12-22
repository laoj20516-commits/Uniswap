/**
 * 通过 RPC/合约批量拉取代币 metadata（decimals, symbol, name），写入数据源文件。
 * 供 quote 等运行时优先读取此文件，避免每次请求都调 RPC。
 *
 * 数据源（合并去重后逐条 RPC）：chainified token list、ERC20_ADDRESSES、localTokens、localPools、
 * unifiedDataSource、stablecoins、forSupportedTokens、v2-ethereum-subgraph-data、localPools/unified 中 chain 196（X Layer）池、rpcs.json（nativeCurrency）
 * → tokenInfoFromRpc.json。运行时 getTokenInfo 优先读此文件，再回退到实时 RPC / chainified list。
 *
 * Usage:
 *   cd backend && npx dotenv -e ../.env.defaults -- tsx src/scripts/generateTokenInfoFromRpc.ts
 *   yarn generate:token-info-from-rpc   (需在 backend 目录或 root 且已配置 RPC_URL_*)
 *
 * Env: RPC_URL_1, RPC_URL_10, ... 或 RPC_URL、MAINNET_RPC_URL；
 *       TOKEN_INFO_FROM_RPC_CONCURRENCY 并发数（默认 8，范围 1–32）；TOKEN_INFO_FROM_RPC_OUTPUT 输出路径。
 *       TOKEN_INFO_FROM_LIST_ONLY=1 时：不调 RPC，仅从 chainified list + ERC20_ADDRESSES 生成文件（无需配置 RPC）。
 *       --report-missing：仅报告当前 tokenInfoFromRpc.json 相对数据源的缺失项，不写入文件。
 *       --fill-missing：读现有 tokenInfoFromRpc.json，只对缺失项拉 RPC（或 --from-list-only 时从 list 取）并合并写回，不覆盖已有条目。
 *       --refresh-placeholders：与 --fill-missing 联用时，重新拉取 symbol/name 仍为占位符（含 T+hex / Unknown Token）的已有条目。
 *       --local-tokens-placeholders：仅重刷 localTokens.json 中占位符 token（推荐用于修复 Unknown Token）。
 * Output: server/src/web/tokenInfoFromRpc.json
 *
 * 生成后可运行 yarn enrich:local-tokens-from-rpc，用本文件回写 localTokens.json 中的占位符 symbol/name/decimals。
 */

import fs from 'fs'
import path from 'path'
import { getTokenInfoFromRpcUrl } from '@laotl5342/token-list-bridge-utils'
import type { TokenList } from '@laotl5342/token-lists'
import { getRpcUrl } from '../utils/rpc.js'
import { ERC20_ADDRESSES, DEFAULT_NATIVE_ADDRESS, NATIVE_ADDRESS_FOR_TRADING_API } from '../constants/chainAddresses.js'
import { mapGraphqlChainToTradingApiChainId } from '../constants/chainAddresses.js'
import type { Chain } from '../types/chain.js'
import { getBackendWebDir, resolveFirstExistingPath } from '../utils/runtimePaths.js'
import {
  collectPlaceholderTokensFromLocalTokens,
  getTokenInfoFromTokenList,
  getTokenInfoFromTokenListByAddress,
  getTokenInfoFromLocalTokensByAddress,
  isLowQualityTokenInfoRpcEntry,
  isPlaceholderName,
  isPlaceholderSymbol,
  isTrustworthyRpcName,
  isTrustworthyRpcSymbol,
  normalizeRpcTokenInfo,
  pruneAndRepairTokenInfoRpcMap,
  repairTokenInfoRpcEntry,
  resolveCompliantOfficialTokenMetadata,
  resolveProductionLogoUrl,
} from './tokenMetadataFromRpc.js'
import { getTokenInfoFromCoinGecko } from './addTokenToLocalTokens.js'
import { SUPPORTED_CHAIN_IDS } from '../constants/universeChains.js'

const DEFAULT_CONCURRENCY = 8
const CONCURRENCY = Math.min(
  32,
  Math.max(1, parseInt(process.env.TOKEN_INFO_FROM_RPC_CONCURRENCY ?? String(DEFAULT_CONCURRENCY), 10) || DEFAULT_CONCURRENCY)
)
const DELAY_MS_BETWEEN_BATCHES = 100
const COINGECKO_MIN_INTERVAL_MS = Math.max(
  500,
  parseInt(process.env.TOKEN_INFO_COINGECKO_INTERVAL_MS ?? '1500', 10) || 1500,
)
let coinGeckoLastCallMs = 0

async function getTokenInfoFromCoinGeckoRateLimited(
  chainId: number,
  address: string,
): Promise<{ symbol: string; name: string; decimals: number; logoUrl?: string } | null> {
  const now = Date.now()
  const waitMs = Math.max(0, COINGECKO_MIN_INTERVAL_MS - (now - coinGeckoLastCallMs))
  if (waitMs > 0) {
    await new Promise((r) => setTimeout(r, waitMs))
  }
  coinGeckoLastCallMs = Date.now()
  return getTokenInfoFromCoinGecko(chainId, address)
}

async function probeTokenInfoAcrossMainnetChains(
  address: string,
  preferredChainId?: number,
): Promise<TokenInfoTriple | null> {
  const chainOrder = preferredChainId
    ? [preferredChainId, ...SUPPORTED_CHAIN_IDS.filter((id) => id !== preferredChainId)]
    : [...SUPPORTED_CHAIN_IDS]
  for (const chainId of chainOrder) {
    const rpcUrl = getRpcUrl(chainId)
    if (!rpcUrl) {
      continue
    }
    try {
      const info = await getTokenInfoFromRpcUrl(rpcUrl, address, 8000)
      const normalized = normalizeRpcTokenInfo(info ?? {})
      if (normalized && !isLowQualityTokenInfoRpcEntry(normalized)) {
        return normalized
      }
    } catch {
      // try next chain
    }
  }
  return null
}
const DEFAULT_OUTPUT_FILE = path.join(getBackendWebDir(), 'tokenInfoFromRpc.json')

/** 从本地路径读取 token list JSON，不依赖 token-list-bridge-utils/axios，避免加载 Node 内置 punycode。 */
function readTokenListFromPath(listPath: string): Promise<TokenList> {
  const raw = fs.readFileSync(listPath, 'utf-8')
  const list = JSON.parse(raw) as TokenList
  if (!list || typeof list !== 'object' || !Array.isArray(list.tokens)) {
    throw new Error('Invalid token list: missing or invalid tokens array')
  }
  return Promise.resolve(list)
}

function getTokenListPath(): string | null {
  const webDir = getBackendWebDir()
  const candidates = [
    path.join(process.cwd(), 'src', 'web', 'tokenlist.json'),
    path.join(process.cwd(), 'src', 'web', 'uniswap-default-chainified.tokenlist.json'),
    path.join(process.cwd(), 'web', 'tokenlist.json'),
    path.join(process.cwd(), 'server', 'src', 'web', 'tokenlist.json'),
    path.join(process.cwd(), 'server', 'src', 'web', 'uniswap-default-chainified.tokenlist.json'),
    path.join(process.cwd(), 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(webDir, 'tokenlist.json'),
    path.join(webDir, 'uniswap-default-chainified.tokenlist.json'),
  ]
  return resolveFirstExistingPath(candidates)
}

function toKey(chainId: number, address: string): string {
  return `${chainId}_${(address || '').toLowerCase()}`
}

type TokenInfoTriple = { decimals: number; symbol: string; name: string; logoUrl?: string }

function withProductionLogo(chainId: number, address: string, data: TokenInfoTriple): TokenInfoTriple {
  const logoUrl = data.logoUrl ?? resolveProductionLogoUrl(chainId, address)
  return logoUrl ? { ...data, logoUrl } : data
}

function assignRepairedListOnlyEntry(
  result: Record<string, TokenInfoTriple>,
  key: string,
  raw: { decimals?: number; symbol?: string; name?: string },
): void {
  if (result[key]) {
    return
  }
  const repaired = repairTokenInfoRpcEntry(raw)
  if (repaired) {
    result[key] = repaired
  }
}

function writeTokenInfoFromRpcResult(
  outputPath: string,
  map: Record<string, TokenInfoTriple>,
): Record<string, TokenInfoTriple> {
  const pruned = pruneAndRepairTokenInfoRpcMap(map, {
    resolveOfficial: resolveCompliantOfficialTokenMetadata,
  })
  if (pruned.repaired > 0 || pruned.resolvedOfficial > 0 || pruned.removed > 0) {
    console.log(
      `   占位符清理: repaired=${pruned.repaired}, official=${pruned.resolvedOfficial}, removed=${pruned.removed}`,
    )
  }
  const outDir = path.dirname(outputPath)
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true })
  }
  fs.writeFileSync(outputPath, JSON.stringify(pruned.map, null, 2), 'utf-8')
  return pruned.map
}

/** 从 chainAddresses（ERC20_ADDRESSES）收集 (chainId, address)，仅 EVM 0x 地址且非原生占位。 */
function collectFromChainAddresses(): { chainId: number; address: string }[] {
  const entries: { chainId: number; address: string }[] = []
  if (!ERC20_ADDRESSES || typeof ERC20_ADDRESSES !== 'object') {return entries}
  const nativeLower = (DEFAULT_NATIVE_ADDRESS ?? '').toLowerCase()
  for (const [chain, tokens] of Object.entries(ERC20_ADDRESSES)) {
    const chainId = mapGraphqlChainToTradingApiChainId(chain as Chain)
    if (chainId == null || typeof chainId !== 'number') {continue}
    if (!tokens || typeof tokens !== 'object') {continue}
    for (const addr of Object.values(tokens)) {
      const address = (addr ?? '').trim().toLowerCase()
      if (!address || address === nativeLower || address === (NATIVE_ADDRESS_FOR_TRADING_API ?? '').toLowerCase()) {continue}
      if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      entries.push({ chainId, address })
    }
  }
  return entries
}

const WEB_DIR = getBackendWebDir()
const zeroLower = (NATIVE_ADDRESS_FOR_TRADING_API ?? '').toLowerCase()
const nativeLower = (DEFAULT_NATIVE_ADDRESS ?? '').toLowerCase()

/** 从 localTokens.json 收集 (chainId, address)，与 localDataService 数据源一致，减少 getTokenInfoOnChain 未命中。 */
function collectFromLocalTokens(): { chainId: number; address: string }[] {
  const entries: { chainId: number; address: string }[] = []
  const filePath = path.join(WEB_DIR, 'localTokens.json')
  if (!fs.existsSync(filePath)) {return entries}
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const arr = JSON.parse(raw) as Array<{ chainId?: number; address?: string; chain?: string }>
    if (!Array.isArray(arr)) {return entries}
    for (const t of arr) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
      const address = (t.address ?? '').trim().toLowerCase()
      if (chainId == null || !address || address === zeroLower || address === nativeLower) {continue}
      if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      entries.push({ chainId, address })
    }
  } catch {
    // ignore
  }
  return entries
}

/** 从 localPools.json 的 token0/token1 收集 (chainId, address)。 */
function collectFromLocalPools(): { chainId: number; address: string }[] {
  const entries: { chainId: number; address: string }[] = []
  const filePath = path.join(WEB_DIR, 'localPools.json')
  if (!fs.existsSync(filePath)) {return entries}
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const arr = JSON.parse(raw) as Array<{
      chainId?: number
      token0?: { address?: string; standard?: string }
      token1?: { address?: string; standard?: string }
    }>
    if (!Array.isArray(arr)) {return entries}
    for (const p of arr) {
      const chainId = typeof p.chainId === 'number' ? p.chainId : undefined
      if (chainId == null) {continue}
      for (const token of [p.token0, p.token1]) {
        if (!token || token.standard === 'NATIVE') {continue}
        const address = (token.address ?? '').trim().toLowerCase()
        if (!address || address === zeroLower || address === nativeLower) {continue}
        if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
        entries.push({ chainId, address })
      }
    }
  } catch {
    // ignore
  }
  return entries
}

/** 从 unifiedDataSource.json 的 .tokens 收集 (chainId, address)。 */
function collectFromUnifiedDataSource(): { chainId: number; address: string }[] {
  const entries: { chainId: number; address: string }[] = []
  const filePath = path.join(WEB_DIR, 'unifiedDataSource.json')
  if (!fs.existsSync(filePath)) {return entries}
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const data = JSON.parse(raw) as { tokens?: Array<{ chainId?: number; address?: string }> }
    const arr = data?.tokens
    if (!Array.isArray(arr)) {return entries}
    for (const t of arr) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
      const address = (t.address ?? '').trim().toLowerCase()
      if (chainId == null || !address || address === zeroLower || address === nativeLower) {continue}
      if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      entries.push({ chainId, address })
    }
  } catch {
    // ignore
  }
  return entries
}

/** 从 stablecoins.json 收集 (chainId, address)。 */
function collectFromStablecoins(): { chainId: number; address: string }[] {
  const entries: { chainId: number; address: string }[] = []
  const filePath = path.join(WEB_DIR, 'stablecoins.json')
  if (!fs.existsSync(filePath)) {return entries}
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const arr = JSON.parse(raw) as Array<{ chainId?: number; address?: string }>
    if (!Array.isArray(arr)) {return entries}
    for (const t of arr) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
      const address = (t.address ?? '').trim().toLowerCase()
      if (chainId == null || !address || address === zeroLower || address === nativeLower) {continue}
      if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      entries.push({ chainId, address })
    }
  } catch {
    // ignore
  }
  return entries
}

/** 从 forSupportedTokens.json 收集 (chainId, address)，chainId 可能为字符串。 */
function collectFromForSupportedTokens(): { chainId: number; address: string }[] {
  const entries: { chainId: number; address: string }[] = []
  const filePath = path.join(WEB_DIR, 'forSupportedTokens.json')
  if (!fs.existsSync(filePath)) {return entries}
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const arr = JSON.parse(raw) as Array<{ chainId?: number | string; address?: string }>
    if (!Array.isArray(arr)) {return entries}
    for (const t of arr) {
      const chainId =
        typeof t.chainId === 'number' ? t.chainId : typeof t.chainId === 'string' ? parseInt(t.chainId, 10) : undefined
      const address = (t.address ?? '').trim().toLowerCase()
      if (chainId == null || isNaN(chainId) || !address || address === zeroLower || address === nativeLower) {continue}
      if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      entries.push({ chainId, address })
    }
  } catch {
    // ignore
  }
  return entries
}

/** 从 v2-ethereum-subgraph-data.json 的 .tokens 收集 (chainId=1, address)，id 为 address。 */
function collectFromV2SubgraphData(): { chainId: number; address: string }[] {
  const entries: { chainId: number; address: string }[] = []
  const filePath = path.join(WEB_DIR, 'v2-ethereum-subgraph-data.json')
  if (!fs.existsSync(filePath)) {return entries}
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const data = JSON.parse(raw) as { tokens?: Array<{ id?: string }> }
    const arr = data?.tokens
    if (!Array.isArray(arr)) {return entries}
    const chainId = 1
    for (const t of arr) {
      const address = (t.id ?? '').trim().toLowerCase()
      if (!address || address === zeroLower || address === nativeLower) {continue}
      if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      entries.push({ chainId, address })
    }
  } catch {
    // ignore
  }
  return entries
}

/** 从 rpcs.json 的 nativeCurrency 收集原生代币信息（chainId + 0x0000 占位地址）。 */
function collectFromRpcsJson(): Record<string, { decimals: number; symbol: string; name: string }> {
  const result: Record<string, { decimals: number; symbol: string; name: string }> = {}
  const filePath = path.join(WEB_DIR, 'rpcs.json')
  if (!fs.existsSync(filePath)) {return result}
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const arr = JSON.parse(raw) as Array<{
      chainId?: number
      nativeCurrency?: { symbol?: string; name?: string; decimals?: number }
    }>
    if (!Array.isArray(arr)) {return result}
    const nativeAddr = '0x0000000000000000000000000000000000000000'
    for (const chain of arr) {
      const chainId = typeof chain.chainId === 'number' ? chain.chainId : undefined
      const nc = chain.nativeCurrency
      if (chainId == null || !nc || !nc.symbol) {continue}
      const key = toKey(chainId, nativeAddr)
      result[key] = {
        decimals: typeof nc.decimals === 'number' ? nc.decimals : 18,
        symbol: (nc.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
        name: (nc.name ?? nc.symbol ?? 'Unknown Token').toString().trim() || 'Unknown Token',
      }
    }
  } catch {
    // ignore
  }
  return result
}

/** OKX X Layer 主网（与 sdk-core ChainId.XLAYER 一致）。Unichain Sepolia 为 1301，勿混用。 */
const XLAYER_CHAIN_ID = 196

/** localPools / unified / 遗留 pools-196.json 中 chain 196（X Layer）池的 token 引用 */
function listWebPoolSourcesForChain196(): { pools: any[]; defaultChainId?: number }[] {
  const sources: { pools: any[]; defaultChainId?: number }[] = []
  const localPath = path.join(WEB_DIR, 'localPools.json')
  if (fs.existsSync(localPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(localPath, 'utf-8'))
      if (Array.isArray(raw)) {sources.push({ pools: raw })}
    } catch {
      // ignore
    }
  }
  const unifiedPath = path.join(WEB_DIR, 'unifiedDataSource.json')
  if (fs.existsSync(unifiedPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(unifiedPath, 'utf-8')) as { pools?: any[] }
      if (Array.isArray(data.pools)) {sources.push({ pools: data.pools })}
    } catch {
      // ignore
    }
  }
  const legacy196 = path.join(WEB_DIR, 'pools-196.json')
  if (fs.existsSync(legacy196)) {
    try {
      const data = JSON.parse(fs.readFileSync(legacy196, 'utf-8')) as { pools?: any[] } | any[]
      const arr = Array.isArray(data) ? data : data?.pools
      if (Array.isArray(arr) && arr.length > 0) {sources.push({ pools: arr, defaultChainId: XLAYER_CHAIN_ID })}
    } catch {
      // ignore
    }
  }
  return sources
}

function poolBelongsToXLayer196(p: { chainId?: number; chain?: string }, defaultChainId?: number): boolean {
  if (typeof p?.chainId === 'number') {return p.chainId === XLAYER_CHAIN_ID}
  const c = String(p?.chain ?? '')
    .toUpperCase()
    .replace(/-/g, '_')
  if (c === 'X_LAYER' || c === 'XLAYER') {return true}
  return defaultChainId === XLAYER_CHAIN_ID
}

/** 从 localPools.json、unifiedDataSource.json（及遗留 pools-196.json）的 X Layer（196）池收集 (chainId, address)。 */
function collectFromPools196(): { chainId: number; address: string }[] {
  const entries: { chainId: number; address: string }[] = []
  const chainId = XLAYER_CHAIN_ID
  for (const src of listWebPoolSourcesForChain196()) {
    for (const p of src.pools) {
      if (!poolBelongsToXLayer196(p, src.defaultChainId)) {continue}
      for (const token of [p.token0, p.token1]) {
        if (!token || token.standard === 'NATIVE') {continue}
        const address = (token.address ?? '').trim().toLowerCase()
        if (!address || address === zeroLower || address === nativeLower) {continue}
        if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
        entries.push({ chainId, address })
      }
    }
  }
  return entries
}

/** 将 localPools / unified / 遗留 pools-196 中 X Layer（196）池的 token 元数据合并进 result（不覆盖已有 key）。 */
function mergeChain196WebPoolTokensIntoResult(
  result: Record<string, { decimals: number; symbol: string; name: string }>
): void {
  const chainId = XLAYER_CHAIN_ID
  for (const src of listWebPoolSourcesForChain196()) {
    for (const p of src.pools) {
      if (!poolBelongsToXLayer196(p, src.defaultChainId)) {continue}
      for (const token of [p.token0, p.token1]) {
        if (!token || token.standard === 'NATIVE') {continue}
        const address = (token.address ?? '').trim().toLowerCase()
        if (!address || address === zeroLower || address === nativeLower) {continue}
        if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
        const key = toKey(chainId, address)
        assignRepairedListOnlyEntry(result, key, {
          decimals: typeof token.decimals === 'number' ? token.decimals : 18,
          symbol: (token.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
          name: (token.name ?? '').toString().trim(),
        })
      }
    }
  }
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) {return err.message}
  return String(err)
}

function resolveListFallback(
  chainId: number,
  address: string,
  fallbackByKey?: TokenInfoTriple,
): TokenInfoTriple | undefined {
  if (fallbackByKey && !isLowQualityTokenInfoRpcEntry(fallbackByKey)) {
    return fallbackByKey
  }
  const sameChain = getTokenInfoFromTokenList(chainId, address)
  if (sameChain && !isLowQualityTokenInfoRpcEntry(sameChain)) {
    return sameChain
  }
  const crossChain = getTokenInfoFromTokenListByAddress(address)
  if (crossChain && !isLowQualityTokenInfoRpcEntry(crossChain)) {
    return crossChain
  }
  const fromLocal = getTokenInfoFromLocalTokensByAddress(address)
  if (fromLocal && !isLowQualityTokenInfoRpcEntry(fromLocal)) {
    return fromLocal
  }
  return undefined
}

async function tryExternalMetadataResolvers(
  chainId: number,
  address: string,
): Promise<TokenInfoTriple | null> {
  const coinGeckoInfo = await getTokenInfoFromCoinGeckoRateLimited(chainId, address)
  if (coinGeckoInfo && !isLowQualityTokenInfoRpcEntry(coinGeckoInfo)) {
    return coinGeckoInfo
  }
  const probed = await probeTokenInfoAcrossMainnetChains(address, chainId)
  if (probed) {
    return probed
  }
  return null
}

async function fetchTokenInfoFromRpc(
  chainId: number,
  address: string,
  fallback?: TokenInfoTriple,
): Promise<{ ok: true; data: TokenInfoTriple; source: 'rpc' | 'fallback' | 'mixed' | 'coingecko' } | { ok: false; error: string }> {
  const listFallback = resolveListFallback(chainId, address, fallback)
  if (listFallback) {
    return { ok: true, data: withProductionLogo(chainId, address, listFallback), source: 'fallback' }
  }

  const rpcUrl = getRpcUrl(chainId)
  if (!rpcUrl) {
    const external = await tryExternalMetadataResolvers(chainId, address)
    if (external) {
      return { ok: true, data: withProductionLogo(chainId, address, external), source: 'coingecko' }
    }
    return { ok: false, error: 'no rpc url' }
  }

  try {
    const info = await getTokenInfoFromRpcUrl(rpcUrl, address, 15000)
    if (!info) {
      const external = await tryExternalMetadataResolvers(chainId, address)
      if (external) {
        return { ok: true, data: withProductionLogo(chainId, address, external), source: 'coingecko' }
      }
      return { ok: false, error: 'getTokenInfoFromRpcUrl returned null' }
    }

    const normalized = normalizeRpcTokenInfo(info, listFallback)
    if (!normalized) {
      const external = await tryExternalMetadataResolvers(chainId, address)
      if (external) {
        return { ok: true, data: withProductionLogo(chainId, address, external), source: 'coingecko' }
      }
      return { ok: false, error: 'rpc returned placeholder metadata' }
    }

    const usedFallback =
      (isPlaceholderSymbol(info.symbol) && isTrustworthyRpcSymbol(normalized.symbol)) ||
      (isPlaceholderName(info.name) && isTrustworthyRpcName(normalized.name))

    return {
      ok: true,
      data: withProductionLogo(chainId, address, normalized),
      source: usedFallback ? (listFallback ? 'mixed' : 'rpc') : 'rpc',
    }
  } catch (err) {
    const external = await tryExternalMetadataResolvers(chainId, address)
    if (external) {
      return { ok: true, data: withProductionLogo(chainId, address, external), source: 'coingecko' }
    }
    return { ok: false, error: getErrorMessage(err) }
  }
}

export type RefreshTokenMetadataResult =
  | { ok: true; data: TokenInfoTriple; source: 'rpc' | 'fallback' | 'mixed' | 'coingecko' | 'manual' }
  | { ok: false; error: string }

/** Resolve one token via tokenlist → RPC → CoinGecko → cross-chain probe (same as generateTokenInfoFromRpc). */
export async function refreshTokenMetadataFromNetwork(
  chainId: number,
  address: string,
): Promise<RefreshTokenMetadataResult> {
  const addressLower = address.trim().toLowerCase()
  if (!/^0x[a-f0-9]{40}$/i.test(addressLower)) {
    return { ok: false, error: 'invalid evm address' }
  }
  const res = await fetchTokenInfoFromRpc(chainId, addressLower)
  if (res.ok) {
    return res
  }
  return { ok: false, error: res.error }
}

/**
 * 报告 tokenInfoFromRpc.json 相对数据源（chainified list + ERC20_ADDRESSES）的缺失项。
 * 与 schema 一致：应包含的 key 为 chainId_address（小写），缺失则需补齐。
 */
async function reportMissing(): Promise<void> {
  const seen = new Set<string>()
  const expectedEntries: { chainId: number; address: string }[] = []

  const listPath = getTokenListPath()
  if (listPath && fs.existsSync(listPath)) {
    let list: TokenList
    try {
      list = await readTokenListFromPath(listPath)
    } catch (e) {
      console.error('❌ 读取 token list 失败:', e instanceof Error ? e.message : e)
      process.exit(1)
    }
    const tokens = list?.tokens ?? []
    for (const t of tokens) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)
      const address = (t.address ?? '').trim().toLowerCase()
      if (!address || address === (NATIVE_ADDRESS_FOR_TRADING_API ?? '').toLowerCase() || !/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      const key = toKey(chainId, address)
      if (seen.has(key)) {continue}
      seen.add(key)
      expectedEntries.push({ chainId, address })
    }
  }
  for (const e of collectFromChainAddresses()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    expectedEntries.push(e)
  }
  for (const e of collectFromLocalTokens()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    expectedEntries.push(e)
  }
  for (const e of collectFromLocalPools()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    expectedEntries.push(e)
  }
  for (const e of collectFromUnifiedDataSource()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    expectedEntries.push(e)
  }
  for (const e of collectFromStablecoins()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    expectedEntries.push(e)
  }
  for (const e of collectFromForSupportedTokens()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    expectedEntries.push(e)
  }
  for (const e of collectFromV2SubgraphData()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    expectedEntries.push(e)
  }
  for (const e of collectFromPools196()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    expectedEntries.push(e)
  }
  // rpcs.json 的 nativeCurrency（chainId_0x0000...）
  const rpcsData = collectFromRpcsJson()
  for (const key of Object.keys(rpcsData)) {
    if (seen.has(key)) {continue}
    seen.add(key)
    const [chainIdStr, address] = key.split('_')
    const chainId = parseInt(chainIdStr ?? '0', 10)
    if (!isNaN(chainId) && address) {expectedEntries.push({ chainId, address })}
  }

  const outputPath = process.env.TOKEN_INFO_FROM_RPC_OUTPUT ?? DEFAULT_OUTPUT_FILE
  let currentKeys = new Set<string>()
  if (fs.existsSync(outputPath)) {
    try {
      const raw = fs.readFileSync(outputPath, 'utf-8')
      const data = JSON.parse(raw) as Record<string, unknown>
      if (data && typeof data === 'object') {currentKeys = new Set(Object.keys(data))}
    } catch {
      // ignore
    }
  }

  const missing: { chainId: number; address: string }[] = []
  for (const e of expectedEntries) {
    const key = toKey(e.chainId, e.address)
    if (!currentKeys.has(key)) {missing.push(e)}
  }

  const byChain = new Map<number, number>()
  for (const e of missing) {
    byChain.set(e.chainId, (byChain.get(e.chainId) ?? 0) + 1)
  }

  console.log(
    '📋 tokenInfoFromRpc.json 缺失报告（数据源：list + ERC20 + localTokens + localPools + unifiedDataSource + stablecoins + forSupportedTokens + v2-subgraph + web 池 chain196（含遗留 pools-196） + rpcs.json）\n'
  )
  console.log(`   当前文件条目数: ${currentKeys.size}`)
  console.log(`   数据源应有条目数: ${expectedEntries.length}`)
  console.log(`   缺失条目数: ${missing.length}\n`)
  if (missing.length > 0) {
    console.log('   按 chainId 缺失数量:')
    for (const [chainId, count] of [...byChain.entries()].sort((a, b) => a[0] - b[0])) {
      console.log(`     chainId ${chainId}: ${count} 条`)
    }
    console.log('\n   缺失 key 示例（前 20 条）:')
    missing.slice(0, 20).forEach((e) => console.log(`     ${toKey(e.chainId, e.address)}`))
    if (missing.length > 20) {
      console.log(`     ... 共 ${missing.length} 条。运行 yarn generate:token-info-from-list 可补齐。`)
    }
  } else {
    console.log('   ✅ 无缺失，已与数据源一致。')
  }
  console.log('')
}

/** 从 chainified list + ERC20_ADDRESSES 构建 key -> { decimals, symbol, name }，不调 RPC。 */
async function getListOnlyData(): Promise<Record<string, { decimals: number; symbol: string; name: string }>> {
  const result: Record<string, { decimals: number; symbol: string; name: string }> = {}
  const listPath = getTokenListPath()
  if (listPath && fs.existsSync(listPath)) {
    const list = await readTokenListFromPath(listPath)
    const tokens = list?.tokens ?? []
    for (const t of tokens) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)
      const address = (t.address ?? '').trim().toLowerCase()
      if (!address || address === (NATIVE_ADDRESS_FOR_TRADING_API ?? '').toLowerCase() || !/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      const key = toKey(chainId, address)
      assignRepairedListOnlyEntry(result, key, {
        decimals: typeof t.decimals === 'number' ? t.decimals : 18,
        symbol: (t.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
        name: (t.name ?? '').toString().trim(),
      })
    }
  }
  if (ERC20_ADDRESSES && typeof ERC20_ADDRESSES === 'object') {
    const nativeLower = (DEFAULT_NATIVE_ADDRESS ?? '').toLowerCase()
    const zeroLower = (NATIVE_ADDRESS_FOR_TRADING_API ?? '').toLowerCase()
    for (const [chain, tokens] of Object.entries(ERC20_ADDRESSES)) {
      const chainId = mapGraphqlChainToTradingApiChainId(chain as Chain)
      if (chainId == null || typeof chainId !== 'number' || !tokens) {continue}
      for (const [symbolKey, addr] of Object.entries(tokens)) {
        const address = (addr ?? '').trim().toLowerCase()
        if (!address || address === nativeLower || address === zeroLower || !/^0x[a-f0-9]{40}$/i.test(address)) {continue}
        const key = toKey(chainId, address)
        if (result[key]) {continue}
        result[key] = { decimals: 18, symbol: symbolKey, name: symbolKey }
      }
    }
  }
  // localTokens.json：与 localDataService 一致，补齐 pool/本地数据里出现的 token，减少 RPC 未命中
  const localTokensPath = path.join(WEB_DIR, 'localTokens.json')
  if (fs.existsSync(localTokensPath)) {
    try {
      const raw = fs.readFileSync(localTokensPath, 'utf-8')
      const arr = JSON.parse(raw) as Array<{ chainId?: number; address?: string; symbol?: string; name?: string; decimals?: number }>
      if (Array.isArray(arr)) {
        for (const t of arr) {
          const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
          const address = (t.address ?? '').trim().toLowerCase()
          if (chainId == null || !address || address === zeroLower || address === nativeLower) {continue}
          if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
          const key = toKey(chainId, address)
          if (result[key]) {continue}
          assignRepairedListOnlyEntry(result, key, {
            decimals: typeof t.decimals === 'number' ? t.decimals : 18,
            symbol: (t.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
            name: (t.name ?? '').toString().trim(),
          })
        }
      }
    } catch {
      // ignore
    }
  }
  // localPools.json 的 token0/token1
  const localPoolsPath = path.join(WEB_DIR, 'localPools.json')
  if (fs.existsSync(localPoolsPath)) {
    try {
      const raw = fs.readFileSync(localPoolsPath, 'utf-8')
      const arr = JSON.parse(raw) as Array<{
        chainId?: number
        token0?: { address?: string; symbol?: string; name?: string; decimals?: number; standard?: string }
        token1?: { address?: string; symbol?: string; name?: string; decimals?: number; standard?: string }
      }>
      if (Array.isArray(arr)) {
        for (const p of arr) {
          const chainId = typeof p.chainId === 'number' ? p.chainId : undefined
          if (chainId == null) {continue}
          for (const token of [p.token0, p.token1]) {
            if (!token || token.standard === 'NATIVE') {continue}
            const address = (token.address ?? '').trim().toLowerCase()
            if (!address || address === zeroLower || address === nativeLower) {continue}
            if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
            const key = toKey(chainId, address)
            assignRepairedListOnlyEntry(result, key, {
              decimals: typeof token.decimals === 'number' ? token.decimals : 18,
              symbol: (token.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
              name: (token.name ?? '').toString().trim(),
            })
          }
        }
      }
    } catch {
      // ignore
    }
  }
  // unifiedDataSource.json .tokens
  const unifiedPath = path.join(WEB_DIR, 'unifiedDataSource.json')
  if (fs.existsSync(unifiedPath)) {
    try {
      const raw = fs.readFileSync(unifiedPath, 'utf-8')
      const data = JSON.parse(raw) as { tokens?: Array<{ chainId?: number; address?: string; symbol?: string; name?: string; decimals?: number }> }
      const arr = data?.tokens
      if (Array.isArray(arr)) {
        for (const t of arr) {
          const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
          const address = (t.address ?? '').trim().toLowerCase()
          if (chainId == null || !address || address === zeroLower || address === nativeLower) {continue}
          if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
          const key = toKey(chainId, address)
          assignRepairedListOnlyEntry(result, key, {
            decimals: typeof t.decimals === 'number' ? t.decimals : 18,
            symbol: (t.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
            name: (t.name ?? '').toString().trim(),
          })
        }
      }
    } catch {
      // ignore
    }
  }
  // stablecoins.json
  const stablecoinsPath = path.join(WEB_DIR, 'stablecoins.json')
  if (fs.existsSync(stablecoinsPath)) {
    try {
      const raw = fs.readFileSync(stablecoinsPath, 'utf-8')
      const arr = JSON.parse(raw) as Array<{ chainId?: number; address?: string; symbol?: string; name?: string; decimals?: number }>
      if (Array.isArray(arr)) {
        for (const t of arr) {
          const chainId = typeof t.chainId === 'number' ? t.chainId : undefined
          const address = (t.address ?? '').trim().toLowerCase()
          if (chainId == null || !address || address === zeroLower || address === nativeLower) {continue}
          if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
          const key = toKey(chainId, address)
          assignRepairedListOnlyEntry(result, key, {
            decimals: typeof t.decimals === 'number' ? t.decimals : 18,
            symbol: (t.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
            name: (t.name ?? '').toString().trim(),
          })
        }
      }
    } catch {
      // ignore
    }
  }
  // forSupportedTokens.json (displayName -> name, decimals 默认 18)
  const forSupportedPath = path.join(WEB_DIR, 'forSupportedTokens.json')
  if (fs.existsSync(forSupportedPath)) {
    try {
      const raw = fs.readFileSync(forSupportedPath, 'utf-8')
      const arr = JSON.parse(raw) as Array<{ chainId?: number | string; address?: string; symbol?: string; displayName?: string }>
      if (Array.isArray(arr)) {
        for (const t of arr) {
          const chainId =
            typeof t.chainId === 'number' ? t.chainId : typeof t.chainId === 'string' ? parseInt(t.chainId, 10) : undefined
          const address = (t.address ?? '').trim().toLowerCase()
          if (chainId == null || isNaN(chainId) || !address || address === zeroLower || address === nativeLower) {continue}
          if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
          const key = toKey(chainId, address)
          assignRepairedListOnlyEntry(result, key, {
            decimals: 18,
            symbol: (t.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
            name: (t.displayName ?? '').toString().trim(),
          })
        }
      }
    } catch {
      // ignore
    }
  }
  // v2-ethereum-subgraph-data.json .tokens (chainId=1, id 为 address，decimals 可能为字符串)
  const v2SubgraphPath = path.join(WEB_DIR, 'v2-ethereum-subgraph-data.json')
  if (fs.existsSync(v2SubgraphPath)) {
    try {
      const raw = fs.readFileSync(v2SubgraphPath, 'utf-8')
      const data = JSON.parse(raw) as { tokens?: Array<{ id?: string; symbol?: string; name?: string; decimals?: number | string }> }
      const arr = data?.tokens
      if (Array.isArray(arr)) {
        const chainId = 1
        for (const t of arr) {
          const address = (t.id ?? '').trim().toLowerCase()
          if (!address || address === zeroLower || address === nativeLower) {continue}
          if (!/^0x[a-f0-9]{40}$/i.test(address)) {continue}
          const key = toKey(chainId, address)
          const dec = t.decimals != null ? (typeof t.decimals === 'number' ? t.decimals : parseInt(String(t.decimals), 10)) : 18
          assignRepairedListOnlyEntry(result, key, {
            decimals: Number.isNaN(dec) ? 18 : dec,
            symbol: (t.symbol ?? 'UNKNOWN').toString().trim() || 'UNKNOWN',
            name: (t.name ?? '').toString().trim(),
          })
        }
      }
    } catch {
      // ignore
    }
  }
  // chain 196：localPools / unified / 遗留 pools-196.json 中池的 token0/token1（与 collectFromPools196 同源）
  mergeChain196WebPoolTokensIntoResult(result)
  // rpcs.json 的 nativeCurrency（chainId + 0x0000 占位地址）
  const rpcsData = collectFromRpcsJson()
  for (const [key, info] of Object.entries(rpcsData)) {
    if (!result[key]) {result[key] = info}
  }
  return result
}

/** 仅从 list + ERC20 + localTokens + localPools + unifiedDataSource + stablecoins + forSupportedTokens + v2-subgraph + web 池 chain196 生成 tokenInfoFromRpc.json，不调 RPC。 */
async function generateFromListOnly(): Promise<void> {
  const listPath = getTokenListPath()
  if (!listPath || !fs.existsSync(listPath)) {
    console.error('❌ TOKEN_INFO_FROM_LIST_ONLY 模式下未找到 chainified token list。')
    process.exit(1)
  }
  const result = await getListOnlyData()
  const outputPath = process.env.TOKEN_INFO_FROM_RPC_OUTPUT ?? DEFAULT_OUTPUT_FILE
  const written = writeTokenInfoFromRpcResult(outputPath, result)
  console.log(`   Output: ${outputPath}`)
  console.log(`   Entries: ${Object.keys(written).length} (from list only, no RPC)`)
  console.log('\n✅ Done. 运行时 getTokenInfo 将优先使用此文件。\n')
}

async function main(): Promise<void> {
  if (process.argv.includes('--report-missing')) {
    await reportMissing()
    return
  }
  const fromListOnly =
    process.argv.includes('--from-list-only') ||
    process.env.TOKEN_INFO_FROM_LIST_ONLY === '1' ||
    process.env.TOKEN_INFO_FROM_LIST_ONLY === 'true'
  const fillMissing = process.argv.includes('--fill-missing')
  const refreshPlaceholders = process.argv.includes('--refresh-placeholders')
  const localTokensPlaceholdersOnly = process.argv.includes('--local-tokens-placeholders')

  if (fromListOnly && !fillMissing && !refreshPlaceholders && !localTokensPlaceholdersOnly) {
    console.log('🚀 generateTokenInfoFromRpc: 仅从 token list 生成数据文件（不调 RPC）\n')
    await generateFromListOnly()
    return
  }

  const outputPath = process.env.TOKEN_INFO_FROM_RPC_OUTPUT ?? DEFAULT_OUTPUT_FILE
  let result: Record<string, { decimals: number; symbol: string; name: string }> = {}
  if ((fillMissing || refreshPlaceholders || localTokensPlaceholdersOnly) && fs.existsSync(outputPath)) {
    try {
      const raw = fs.readFileSync(outputPath, 'utf-8')
      const parsed = JSON.parse(raw) as Record<string, { decimals: number; symbol: string; name: string }>
      if (parsed && typeof parsed === 'object') {result = { ...parsed }}
    } catch (e) {
      console.error('❌ 读取现有 tokenInfoFromRpc.json 失败:', e instanceof Error ? e.message : e)
      process.exit(1)
    }
    console.log(
      `🚀 generateTokenInfoFromRpc: ${localTokensPlaceholdersOnly ? 'localTokens 占位符重刷' : ''}${fillMissing ? '补齐缺失' : ''}${fillMissing && refreshPlaceholders ? ' + ' : ''}${refreshPlaceholders ? '重刷占位符' : ''}（已加载现有 ${Object.keys(result).length} 条）\n`,
    )
  } else if (!fillMissing && !refreshPlaceholders && !localTokensPlaceholdersOnly) {
    console.log('🚀 generateTokenInfoFromRpc: 从链上 RPC/合约拉取 token 信息并写入数据源文件\n')
  }
  // 合并 rpcs.json 的 nativeCurrency 数据（chainId_0x0000...）
  const rpcsNativeData = collectFromRpcsJson()
  const rpcsCount = Object.keys(rpcsNativeData).length
  for (const [k, v] of Object.entries(rpcsNativeData)) {
    result[k] = v
  }
  if (rpcsCount > 0) {
    console.log(`   rpcs.json (nativeCurrency): +${rpcsCount} 条（已合并）`)
  }

  const seen = new Set<string>()
  const uniqueEntries: { chainId: number; address: string }[] = []

  const listPath = getTokenListPath()
  if (listPath && fs.existsSync(listPath)) {
    console.log(`   Input (chainified list): ${listPath}`)
    let list: TokenList
    try {
      list = await readTokenListFromPath(listPath)
    } catch (e) {
      console.error('❌ 读取 token list 失败:', e instanceof Error ? e.message : e)
      process.exit(1)
    }
    const tokens = list?.tokens ?? []
    for (const t of tokens) {
      const chainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)
      const address = (t.address ?? '').trim().toLowerCase()
      if (!address || address === (NATIVE_ADDRESS_FOR_TRADING_API ?? '').toLowerCase() || !/^0x[a-f0-9]{40}$/i.test(address)) {continue}
      const key = toKey(chainId, address)
      if (seen.has(key)) {continue}
      seen.add(key)
      uniqueEntries.push({ chainId, address })
    }
  } else {
    console.log('   (未找到 chainified token list，仅使用 chainAddresses)')
  }

  const fromChainAddresses = collectFromChainAddresses()
  let addedFromChainAddresses = 0
  for (const e of fromChainAddresses) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    uniqueEntries.push(e)
    addedFromChainAddresses += 1
  }
  if (fromChainAddresses.length > 0) {
    console.log(`   chainAddresses (ERC20_ADDRESSES): +${addedFromChainAddresses} 条（已去重）`)
  }
  const fromLocalTokens = collectFromLocalTokens()
  let addedFromLocalTokens = 0
  for (const e of fromLocalTokens) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    uniqueEntries.push(e)
    addedFromLocalTokens += 1
  }
  if (fromLocalTokens.length > 0) {
    console.log(`   localTokens.json: +${addedFromLocalTokens} 条（已去重）`)
  }
  const fromLocalPools = collectFromLocalPools()
  let addedFromLocalPools = 0
  for (const e of fromLocalPools) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    uniqueEntries.push(e)
    addedFromLocalPools += 1
  }
  if (fromLocalPools.length > 0) {
    console.log(`   localPools.json: +${addedFromLocalPools} 条（已去重）`)
  }
  for (const e of collectFromUnifiedDataSource()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    uniqueEntries.push(e)
  }
  for (const e of collectFromStablecoins()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    uniqueEntries.push(e)
  }
  for (const e of collectFromForSupportedTokens()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    uniqueEntries.push(e)
  }
  for (const e of collectFromV2SubgraphData()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    uniqueEntries.push(e)
  }
  for (const e of collectFromPools196()) {
    const key = toKey(e.chainId, e.address)
    if (seen.has(key)) {continue}
    seen.add(key)
    uniqueEntries.push(e)
  }

  if (uniqueEntries.length === 0 && !localTokensPlaceholdersOnly) {
    console.error('❌ 无待拉取 token（请提供 chainified token list 或确保 ERC20_ADDRESSES 含 EVM 地址）。')
    process.exit(1)
  }

  let entriesToFetch = uniqueEntries
  if (localTokensPlaceholdersOnly) {
    entriesToFetch = collectPlaceholderTokensFromLocalTokens()
    console.log(`   localTokens 占位符待重刷: ${entriesToFetch.length}`)
    if (entriesToFetch.length === 0) {
      console.log('\n✅ localTokens 无占位符 token，无需重刷。\n')
      return
    }
  } else if (fillMissing || refreshPlaceholders) {
    const missing = uniqueEntries.filter((e) => !result[toKey(e.chainId, e.address)])
    const placeholderRefresh = refreshPlaceholders
      ? uniqueEntries.filter((e) => {
          const key = toKey(e.chainId, e.address)
          const existing = result[key]
          return existing != null && isLowQualityTokenInfoRpcEntry(existing)
        })
      : []
    const byKey = new Map<string, { chainId: number; address: string }>()
    for (const e of [...missing, ...placeholderRefresh]) {
      byKey.set(toKey(e.chainId, e.address), e)
    }
    entriesToFetch = Array.from(byKey.values())
    console.log(
      `   数据源应有: ${uniqueEntries.length}，已有: ${Object.keys(result).length}，缺失: ${missing.length}，占位符重刷: ${placeholderRefresh.length}`,
    )
    if (entriesToFetch.length === 0) {
      console.log('\n✅ 无缺失/占位符，无需补齐。\n')
      return
    }
    if (fromListOnly) {
      const listOnlyData = await getListOnlyData()
      let added = 0
      for (const e of missing) {
        const key = toKey(e.chainId, e.address)
        if (listOnlyData[key]) {
          result[key] = listOnlyData[key]
          added += 1
        }
      }
      const outDir = path.dirname(outputPath)
      if (!fs.existsSync(outDir)) {fs.mkdirSync(outDir, { recursive: true })}
      const written = writeTokenInfoFromRpcResult(outputPath, result)
      console.log(`   从 list 补齐: +${added} 条`)
      console.log(`   Output: ${outputPath}`)
      console.log(`   Entries: ${Object.keys(written).length}`)
      console.log('\n✅ Done. 运行时 getTokenInfo 将优先使用此文件。\n')
      return
    }
  } else {
    console.log(`   Unique tokens to fetch: ${uniqueEntries.length}`)
  }
  let done = 0
  let failed = 0
  let fallbackOnly = 0
  let fallbackMixed = 0
  let skippedByNoProvider = 0
  const maxLoggedFailures = 5
  let loggedFailures = 0

  // Build RPC URL whitelist before processing batches (entry-level pre-filter).
  const fallbackInfoByKey = await getListOnlyData()
  const uniqueChainIds = Array.from(new Set(entriesToFetch.map((e) => e.chainId)))
  const allowedChainIds = new Set<number>(uniqueChainIds.filter((chainId) => !!getRpcUrl(chainId)))
  const disallowedChainIds = uniqueChainIds.filter((chainId) => !allowedChainIds.has(chainId))
  if (disallowedChainIds.length > 0) {
    console.log(`   RPC URL 过滤: 跳过无 RPC 的链 ${disallowedChainIds.join(', ')}`)
  }

  const preFilteredEntries: { chainId: number; address: string }[] = []
  for (const entry of entriesToFetch) {
    if (allowedChainIds.has(entry.chainId)) {
      preFilteredEntries.push(entry)
      continue
    }
    const key = toKey(entry.chainId, entry.address)
    const fallback = resolveListFallback(entry.chainId, entry.address, fallbackInfoByKey[key])
    if (fallback) {
      result[key] = fallback
      done += 1
      fallbackOnly += 1
      skippedByNoProvider += 1
    } else {
      failed += 1
      skippedByNoProvider += 1
      if (loggedFailures < maxLoggedFailures) {
        console.error(`   [fail] chainId=${entry.chainId} address=${entry.address} error=no rpc url (no fallback)`)
        loggedFailures += 1
      }
    }
  }
  entriesToFetch = preFilteredEntries

  for (let i = 0; i < entriesToFetch.length; i += CONCURRENCY) {
    const batch = entriesToFetch.slice(i, i + CONCURRENCY)
    const outcomes = await Promise.all(
      batch.map(async ({ chainId, address }) => {
        const key = toKey(chainId, address)
        const fallback = fallbackInfoByKey[key]
        const res = await fetchTokenInfoFromRpc(chainId, address, fallback)
        if (res.ok) {
          result[key] = res.data
          return { status: 'ok' as const, source: res.source }
        }
        if (loggedFailures < maxLoggedFailures) {
          console.error(`   [fail] chainId=${chainId} address=${address} error=${res.error}`)
          loggedFailures += 1
        }
        return { status: 'fail' as const, source: 'rpc' as const }
      })
    )
    done += outcomes.filter((o) => o.status === 'ok').length
    failed += outcomes.filter((o) => o.status === 'fail').length
    fallbackOnly += outcomes.filter((o) => o.status === 'ok' && o.source === 'fallback').length
    fallbackMixed += outcomes.filter((o) => o.status === 'ok' && o.source === 'mixed').length
    if ((i + CONCURRENCY) % 80 === 0 || i + CONCURRENCY >= entriesToFetch.length) {
      console.log(
        `   Progress: ${Math.min(i + CONCURRENCY, entriesToFetch.length)}/${entriesToFetch.length} (ok: ${done}, fail: ${failed}, fallbackOnly: ${fallbackOnly}, fallbackMixed: ${fallbackMixed})`
      )
    }
    if (i + CONCURRENCY < entriesToFetch.length) {
      await new Promise((r) => setTimeout(r, DELAY_MS_BETWEEN_BATCHES))
    }
  }

  if (failed > 0 && done === 0) {
    console.error('\n❌ 全部 RPC 调用均失败。请检查：')
    console.error('   1. RPC 环境变量（RPC_URL_1、RPC_URL_10 等或 RPC_URL、MAINNET_RPC_URL）是否有效、未限流')
    console.error('   2. 网络/代理是否可访问对应 RPC 端点')
    console.error('   3. 若为限流，可降低并发：TOKEN_INFO_FROM_RPC_CONCURRENCY=1')
    console.error('   4. 上方已打印前 5 条失败原因，根据 error 信息进一步排查')
  }

  if (Object.keys(result).length === 0) {
    const existingPath = fs.existsSync(outputPath)
    if (existingPath) {
      console.error(`\n⚠️ RPC 全部失败，未写入文件，已保留原有 ${outputPath}（避免覆盖）。`)
      console.error('   若需仅从 list 生成，请运行: yarn generate:token-info-from-list\n')
    } else {
      const outDir = path.dirname(outputPath)
      if (!fs.existsSync(outDir)) {fs.mkdirSync(outDir, { recursive: true })}
      fs.writeFileSync(outputPath, '{}', 'utf-8')
      console.log(`   Output: ${outputPath} (empty, 0 entries)`)
    }
    return
  }

  const written = writeTokenInfoFromRpcResult(outputPath, result)
  const entryCount = Object.keys(written).length
  console.log(`   Output: ${outputPath}`)
  console.log(
    `   Entries: ${entryCount} (failed: ${failed}, fallbackOnly: ${fallbackOnly}, fallbackMixed: ${fallbackMixed}, skippedNoProvider: ${skippedByNoProvider})`
  )
  console.log('\n✅ Done. 运行时 getTokenInfo 将优先使用此文件。\n')
}

const isMain =
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` ||
  process.argv[1]?.endsWith('generateTokenInfoFromRpc.ts') ||
  process.argv[1]?.endsWith('generateTokenInfoFromRpc.js')

if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
