/**
 * Same-chain swappable tokens: native + chainify list for one chain (+ ERC20 fallback).
 *
 * 跨链交换返回的列表仅针对「以 ETH 为链」的网络：以太坊主网（L1）及各 L2/桥接链（Arbitrum、Optimism、
 * Polygon、Base、Celo、BNB、Avalanche、Unichain、Soneium 等），即 token-list-bridge-utils chainify 所覆盖的链。
 * 非 ETH 系链（如 Solana）不在此列表内。
 *
 * 定义：「同一链上」= 请求的 chainId 对应的那条链；「同链主网列表」= 该链上的主网可兑换代币列表。
 * 主网同链代币已完整配置于 packages/default-token-list/src/tokens/mainnet.json，经 build 产出
 * packages/default-token-list/build/uniswap-default.tokenlist.json；token-list-bridge-utils chainify 从 L1 列表
 * 生成多链列表（L1 + 各 L2 的 bridgeInfo），本模块从中按请求链过滤，得到「该链主网」代币。
 *
 * Data source: packages/default-token-list/src/tokens/mainnet.json (source) → build → uniswap-default.tokenlist.json；
 * 或 server web tokenlist.json / token-list-bridge-utils output。Used when tokenIn is native; returns only tokens on the request chain.
 *
 * 前端 bridging 无选中代币时默认请求 tokenIn=0x0000... & tokenInChainId=1，路由层识别为原生后
 * 调用 getSwappableTokensService({ tokenIn: '0x0000...', tokenInChainId: 1 })，进而调用本函数返回主网可兑换代币列表。
 *
 * 原生代币与 SDK Ether 模型对齐（packages/sdk-core ether.ts）：
 * - ETH 链（1, 10, 42161, 8453 等）：decimals=18, symbol='ETH', name='Ether'
 * - wrapped：getWrappedAddressForSwappableTokens 返回该链 WETH，用于 getTokenProject
 */

import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import fs from 'fs'
import { getTokenList } from '@laotl5342/token-list-bridge-utils'
import type { TokenList, TokenInfo } from '@laotl5342/token-lists'
import { logger } from '../../../utils/logger.js'
import type { Chain } from '../../../types/chain.js'
import type { SwappableToken } from '../../../types/index.js'
import type { LocalTokenDataSource } from '../../../types/dataSource.types.js'
import type { Image } from '../../../types/dataSource.types.js'
import { SafetyLevel } from '../../../types/index.js'
import { CHAIN_TO_CHAIN_ID } from '../../../graphql/client.js'
import {
  getWrappedNativeAddressByChain,
  NATIVE_ADDRESS_FOR_TRADING_API,
  UNKNOWN_TOKEN_SYMBOL,
} from '../../../constants/chainAddresses.js'
import {
  getNativeTokenForChain,
  getNativeTokenInfoForSwappableTokens,
  getWrappedAddressForSwappableTokens,
} from '../config/swappableTokensConfig.js'
import { getTokenProject } from '../../../utils/getTokenProject.js'
import { getTokenInfo } from '../../../services/quoteService.blockchain.js'
import { createSwappableToken } from '../utils/createSwappableToken.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const BATCH_SIZE = 30

let cachedChainifiedTokenList: TokenList | null = null

/**
 * Resolve path to chainified token list.
 * Order: server web tokenlist.json → token-list-bridge-utils output → packages/default-token-list/build (canonical build with chainify).
 * Same schema as generateChainifiedTokenList.ts / generateTokenList.ts (token-list-bridge-utils chainify).
 */
function getTokenListPath(): string | null {
  const cwd = process.cwd()
  const candidates = [
    path.join(__dirname, '..', '..', '..', 'web', 'tokenlist.json'),
    path.join(cwd, 'server', 'src', 'web', 'tokenlist.json'),
    path.join(cwd, 'src', 'web', 'tokenlist.json'),
    path.join(cwd, 'web', 'tokenlist.json'),
    path.join(cwd, 'packages', 'token-list-bridge-utils', 'output', 'tokenlist-with-bridgeinfo.json'),
    path.join(__dirname, '..', '..', '..', '..', '..', 'packages', 'token-list-bridge-utils', 'output', 'tokenlist-with-bridgeinfo.json'),
    path.join(cwd, 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(cwd, '..', 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(__dirname, '..', '..', '..', '..', '..', 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
  ]
  for (const p of candidates) {
    const resolved = path.resolve(p)
    if (fs.existsSync(resolved)) return resolved
  }
  return null
}

/** Clear cached chainified token list (e.g. after rebuild or in tests). */
export function clearChainifiedTokenListCache(): void {
  cachedChainifiedTokenList = null
}

/**
 * Load chainified token list (tokenlist.json) via token-list-bridge-utils getTokenList. Cached.
 */
async function loadChainifiedTokenList(): Promise<TokenList | null> {
  if (cachedChainifiedTokenList) return cachedChainifiedTokenList
  const listPath = getTokenListPath()
  if (!listPath) {
    logger.debug('swappableTokensSameChain: tokenlist.json not found, skipping chainify source')
    return null
  }
  try {
    cachedChainifiedTokenList = await getTokenList(listPath)
    return cachedChainifiedTokenList
  } catch (e) {
    logger.debug('swappableTokensSameChain: getTokenList failed', {
      path: listPath,
      error: e instanceof Error ? e.message : String(e),
    })
    return null
  }
}

/**
 * Get tokens for a chain from chainified list (tokenlist.json = token-list-bridge-utils chainify output).
 * 仅包含以 ETH 为链的网络（L1 + L2/桥接链），chainId 须为 chainify 所覆盖的链。
 */
export async function getTokensFromTokenListForChain(chainId: number): Promise<TokenInfo[]> {
  const list = await loadChainifiedTokenList()
  if (!list?.tokens?.length) return []
  return list.tokens.filter((t: TokenInfo) => {
    const tChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)
    return tChainId === chainId
  })
}

/**
 * Get a single token by (chainId, address) from chainified list (tokenlist.json).
 * Used by bridgeInfo so bridgeInfo is only from tokenlist.json.
 * Caller should pass the lookup address (native → WETH resolved via resolveAddressForBridgeInfoLookup).
 */
export async function getTokenFromChainifiedListByAddress(
  chainId: number,
  address: string
): Promise<TokenInfo | null> {
  const list = await loadChainifiedTokenList()
  if (!list?.tokens?.length) return null
  const lower = (address ?? '').toLowerCase()
  if (!lower || !/^0x[a-f0-9]{40}$/i.test(lower)) return null
  const token = list.tokens.find((t: TokenInfo) => {
    const tChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)
    const tAddr = (t.address ?? '').toLowerCase()
    return tChainId === chainId && tAddr === lower
  })
  return token ?? null
}

/**
 * Get all tokens from chainified list (tokenlist.json).
 * 仅包含以 ETH 为链的网络（L1 + 各 L2/桥接链）。Used by quoteDataService so quote flow uses chainified list only.
 */
export async function getAllTokensFromChainifiedList(): Promise<TokenInfo[]> {
  const list = await loadChainifiedTokenList()
  if (!list?.tokens?.length) return []
  return list.tokens
}

/**
 * Extract numeric 24h volume from local token market (for same-chain sort by volume).
 * Uses market.volume24H or market.volume; handles Amount as { value: number } or string.
 */
function getVolume24hFromLocalToken(
  token: LocalTokenDataSource | { address: string; chain?: Chain },
  allTokens: LocalTokenDataSource[],
  chainIdFromToken: (t: LocalTokenDataSource) => number | null,
  backendChainId: number,
): number {
  const addr = (token.address ?? '').trim().toLowerCase()
  if (!addr) return 0
  const found = allTokens.find((t) => chainIdFromToken(t) === backendChainId && (t.address ?? '').trim().toLowerCase() === addr)
  if (!found?.market) return 0
  const m = found.market as { volume24H?: { value?: number } | number | string; volume24h?: { value?: number } | number | string; volume?: { value?: number } | number | string }
  const v = m?.volume24H ?? (m as { volume24h?: { value?: number } | number | string }).volume24h ?? m?.volume
  if (v == null) return 0
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'object' && v !== null && 'value' in v && typeof (v as { value: number }).value === 'number') return (v as { value: number }).value
  if (typeof v === 'string') return parseFloat(v) || 0
  return 0
}

/**
 * Get swappable tokens on the current chain only (including native).
 * Data source: chainified list (tokenlist.json) for this chain; volume sort uses local merge when available.
 *
 * @param backendChainId - Chain ID for the request
 * @param chainName - Chain enum for the request
 * @returns SwappableToken[] for current chain (native first, then by 24h volume)
 */
export async function getSameChainSwappableTokens(
  backendChainId: number,
  chainName: Chain,
): Promise<SwappableToken[]> {
  // 同链列表仅来自 server/web/tokenlist.json（package getTokenList + 按 chainId 过滤），与 bridgeInfo 一致；跨链即 tokenlist 内 extensions.bridgeInfo
  const nativeAddressChain = getWrappedNativeAddressByChain(chainName).toLowerCase()
  const chainifiedForChain = await getTokensFromTokenListForChain(backendChainId)
  const seenAddresses = new Set<string>()
  const result: SwappableToken[] = []

  const chainIdFromToken = (t: LocalTokenDataSource): number | null => {
    if (t.chain && CHAIN_TO_CHAIN_ID[t.chain as Chain] != null) {
      return CHAIN_TO_CHAIN_ID[t.chain as Chain] as unknown as number
    }
    if (t.chainId != null) {
      const n = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId), 10)
      return Number.isNaN(n) ? null : n
    }
    return null
  }
  const allTokens = (await import('../../../graphql/services/localDataService.js')).getLocalTokens()

  const addNativeToken = async (): Promise<void> => {
    if (seenAddresses.has(NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase())) return
    try {
      const cached = getNativeTokenForChain(backendChainId)
      const nativeTokenInfo = cached ?? getNativeTokenInfoForSwappableTokens(backendChainId, chainName)
      const wrappedAddress = getWrappedAddressForSwappableTokens(chainName)
      const nativeProject = await getTokenProject(
        backendChainId,
        wrappedAddress || NATIVE_ADDRESS_FOR_TRADING_API
      )
      const nativeLogo = nativeProject?.logo?.url?.trim()
        ? { url: nativeProject.logo.url.trim() }
        : null
      result.push(
        createSwappableToken(
          NATIVE_ADDRESS_FOR_TRADING_API,
          backendChainId,
          nativeTokenInfo.decimals,
          nativeTokenInfo.symbol,
          nativeTokenInfo.name,
          {
            logo: nativeLogo as unknown as Image,
            safetyLevel: (nativeProject?.safetyLevel as unknown as SafetyLevel) || SafetyLevel.VERIFIED,
            isSpam: nativeProject?.isSpam ?? false,
          }
        )
      )
      seenAddresses.add(NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase())
    } catch (error) {
      logger.debug('getSameChainSwappableTokens: Failed to add native token', {
        backendChainId,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  await addNativeToken()

  /** 仅来自 tokenlist.json（chainify），与 bridgeInfo 对齐；排序时用 getLocalTokens 仅作 24h 成交量辅助 */
  type TokenToProcess = { source: LocalTokenDataSource; fromChainified: boolean }
  const tokensToProcess: TokenToProcess[] = []
  for (const t of chainifiedForChain) {
    const addr = (t.address ?? '').trim().toLowerCase()
    if (!addr || addr === nativeAddressChain || addr === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase() || seenAddresses.has(addr)) continue
    seenAddresses.add(addr)
    tokensToProcess.push({
      source: {
        address: t.address,
        chain: chainName,
        chainId: t.chainId,
        symbol: t.symbol ?? undefined,
        name: t.name ?? undefined,
        decimals: t.decimals,
      } as LocalTokenDataSource,
      fromChainified: true,
    })
  }

  tokensToProcess.sort((a, b) => {
    const volA = getVolume24hFromLocalToken(a.source, allTokens, chainIdFromToken, backendChainId)
    const volB = getVolume24hFromLocalToken(b.source, allTokens, chainIdFromToken, backendChainId)
    if (volB !== volA) return volB - volA
    return (a.source.symbol ?? a.source.address ?? '').localeCompare(b.source.symbol ?? b.source.address ?? '')
  })

  const useLocalData = (t: LocalTokenDataSource): boolean => {
    const s = t.symbol?.trim()
    const n = t.name?.trim()
    const d = t.decimals
    return Boolean(s && s !== UNKNOWN_TOKEN_SYMBOL && n && typeof d === 'number' && d >= 0 && d <= 255)
  }

  const clampDecimals = (d: unknown): number => {
    if (d == null) return 18
    const n = typeof d === 'number' ? d : parseInt(String(d), 10)
    if (Number.isNaN(n) || n < 0 || n > 255) return 18
    return n
  }

  for (let i = 0; i < tokensToProcess.length; i += BATCH_SIZE) {
    const batch = tokensToProcess.slice(i, i + BATCH_SIZE)
    const batchResults = await Promise.all(
      batch.map(async ({ source: token, fromChainified }): Promise<SwappableToken | null> => {
        const tokenAddr = (token.address ?? '').trim()
        try {
          let decimals: number
          let symbol: string
          let name: string
          if (fromChainified) {
            // 与 token-list-bridge-utils 严格一致：仅用 chainify 的字段，不查链、不覆盖
            decimals = clampDecimals(token.decimals)
            symbol = (token.symbol ?? '').trim() || UNKNOWN_TOKEN_SYMBOL
            name = (token.name ?? '').trim() || 'Unknown Token'
          } else if (useLocalData(token)) {
            decimals = token.decimals!
            symbol = token.symbol!.trim()
            name = token.name!.trim()
          } else {
            const tokenInfo = await getTokenInfo(tokenAddr, backendChainId)
            if (!tokenInfo || tokenInfo.symbol === UNKNOWN_TOKEN_SYMBOL) return null
            decimals = tokenInfo.decimals
            symbol = tokenInfo.symbol
            name = tokenInfo.name
          }
          const project = token.project
            ? {
                logo: token.project.logo?.url?.trim() ? { url: token.project.logo.url.trim() } : null,
                safetyLevel: (token.project.safetyLevel as unknown as SafetyLevel) || SafetyLevel.VERIFIED,
                isSpam: token.project.isSpam ?? false,
              }
            : await getTokenProject(backendChainId, tokenAddr).then((p) =>
                p
                  ? {
                      logo: p.logo?.url?.trim() ? { url: p.logo.url.trim() } : null,
                      safetyLevel: (p.safetyLevel as unknown as SafetyLevel) || SafetyLevel.VERIFIED,
                      isSpam: p.isSpam ?? false,
                    }
                  : { logo: null, safetyLevel: SafetyLevel.VERIFIED as SafetyLevel, isSpam: false }
              )
          return createSwappableToken(tokenAddr, backendChainId, decimals, symbol, name, {
            logo: project.logo as unknown as Image,
            safetyLevel: project.safetyLevel,
            isSpam: project.isSpam,
          })
        } catch {
          return null
        }
      })
    )
    for (const item of batchResults) {
      if (item) result.push(item)
    }
  }

  return result
}
