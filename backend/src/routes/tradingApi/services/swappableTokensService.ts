/**
 * Swappable Tokens Service
 *
 * Service for fetching swappable tokens for the Trading API.
 * Handles both native token cross-chain bridging and regular token listing.
 * Token list (and bridgeInfo) 来自 chainifiedTokenList：web tokenlist.json、TOKENLIST_JSON_PATH、
 * token-list-bridge-utils/output（CHAINIFIED_TOKENLIST_STRICT_LOCAL 时可禁用 default-token-list 回落）。
 * Same-chain list is built here using config + createSwappableToken.
 *
 * @see {@link ../../../graphql/services/localDataService.ts} 列表类数据 = 元数据为主，非 K 线/成交量序列源
 */

import { getLogger } from '../../../utils/logger.js'
import { getRpcUrl } from '../../../utils/rpc.js'
import { getTokenInfoFromRpcUrl } from '@laotl5342/token-list-bridge-utils'
// Unified type imports from server/src/types
import { Chain } from '../../../types/chain.js'
import { ChainId, SafetyLevel } from '../../../types/tradingApi.js'
import type { LocalTokenDataSource } from '../../../types/dataSource.types.js'
import type { Image } from '../../../types/dataSource.types.js'
import type {
  GetSwappableTokensResponse,
  SwappableToken,
} from '../../../types/tradingApi.js'
import {
  loadSwappableTokensConfig,
  getNativeTokenForChain,
  getNativeTokenInfoForSwappableTokens,
  getWrappedAddressForSwappableTokens,
  ETHEREUM_MAINNET_CHAIN_ID,
  ETH_CHAIN_DISPLAY_ORDER,
  BNB_CHAIN_ID,
  BNB_BRIDGED_WETH_ADDRESS,
  BRIDGING_CHAIN_IDS_FROM_LOCAL_MAPPINGS,
} from '../config/swappableTokensConfig.js'
import { validateSwappableTokensConfig } from '../config/swappableTokensConfig.js'
import { getCached, setCached } from '../../../graphql/utils/graphQLcache.js'
import { getSwappableTokensTTLMs } from '../../../services/routeCacheTTL.js'
import { CacheKeys } from '../../../graphql/utils/CacheKeyBuilder.js'
import { AddressValidator } from '../../../graphql/utils/validation.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../../../graphql/utils/currencyResolver.js'
import { getLocalTokenFromService, getTokenProject } from '../../../utils/getTokenProject.js'
import { getCurrentTimestamp } from '../../../services/time-helpers/index.js'
import { getBridgeTokenAddressesFlat } from '../../../services/chainInfoService.js'
import {
  getChainAddressInfo,
  getChainFromChainId,
  getChainId,
  getStablecoinSymbolByChain,
  getWrappedNativeAddressByChain,
  NATIVE_ADDRESS_FOR_TRADING_API,
  UNKNOWN_TOKEN_SYMBOL,
} from '../../../constants/chainAddresses.js'
import { getTokenInfo } from '../../../services/quoteService.blockchain.js'
import {
  mapGraphqlChainToTradingApiChainId,
  mapBackendChainIdToFrontendChainId,
} from '../../../constants/chainAddresses.js'
import { getTokenInfoFromRpcFile } from '../../../services/tokenInfoFromRpcLoader.js'
import { getTokensFromTokenListForChain } from './chainifiedTokenList.js'
import { createSwappableToken } from '../utils/createSwappableToken.js'
import { getBridgeInfo, getBridgedVariantsFromBridgeInfo } from '../../../utils/bridgeInfo.js'
import { getChainOrderForBridgedToken } from '../config/swappableTokensConfig.js'

/** 与前端一致：前端不传 limit，服务端固定返回条数上限 */
const SWAPPABLE_TOKENS_RESPONSE_LIMIT = 100
/** 与前端一致：前端不传 cache 参数，服务端默认启用缓存；缓存键与前端 React Query key [TradingApi, path, { tokenIn, tokenInChainId }] 语义一致；TTL 与 services/routeCacheTTL.getSwappableTokensTTLMs、graphql/utils/CacheTTL.SWAPPABLE_TOKENS 一致 */
const SWAPPABLE_TOKENS_CACHE_ENABLED = true

const BATCH_SIZE_SAME_CHAIN = 30

/**
 * Extract numeric 24h volume from local token market (for same-chain sort by volume).
 */
function getVolume24hFromLocalToken(
  token: LocalTokenDataSource | { address: string; chain?: Chain },
  allTokens: LocalTokenDataSource[],
  chainIdFromToken: (t: LocalTokenDataSource) => number | null,
  backendChainId: number
): number {
  const addr = (token.address ?? '').trim().toLowerCase()
  if (!addr) {return 0}
  const found = allTokens.find(
    (t) => chainIdFromToken(t) === backendChainId && (t.address ?? '').trim().toLowerCase() === addr
  )
  if (!found?.market) {return 0}
  const m = found.market as {
    volume24H?: { value?: number } | number | string
    volume24h?: { value?: number } | number | string
    volume?: { value?: number } | number | string
  }
  const v = m?.volume24H ?? (m as { volume24h?: { value?: number } | number | string }).volume24h ?? m?.volume
  if (v == null) {return 0}
  if (typeof v === 'number' && Number.isFinite(v)) {return v}
  if (typeof v === 'object' && v !== null && 'value' in v && typeof (v as { value: number }).value === 'number')
    {return (v as { value: number }).value}
  if (typeof v === 'string') {return parseFloat(v) || 0}
  return 0
}

/**
 * Get swappable tokens on the current chain only (including native).
 * Uses chainified list (chainifiedTokenList) for this chain; volume sort uses local merge when available.
 * Built here with config + createSwappableToken to avoid a separate same-chain module.
 */
async function getSameChainSwappableTokens(
  backendChainId: number,
  chainName: Chain
): Promise<SwappableToken[]> {
  const nativeAddressChain = getWrappedNativeAddressByChain(chainName).toLowerCase()
  const chainifiedForChain = await getTokensFromTokenListForChain(backendChainId)
  const seenAddresses = new Set<string>()
  const result: SwappableToken[] = []

  const chainIdFromToken = (t: LocalTokenDataSource): number | null => {
    if (t.chain) {
      try {
        return getChainId(t.chain as Chain)
      } catch {
        // fall through to explicit chainId parsing below
      }
    }
    if (t.chainId != null) {
      const n = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId), 10)
      return Number.isNaN(n) ? null : n
    }
    return null
  }
  const { getLocalTokens } = await import('../../../graphql/services/localDataService.js')
  const allTokens = getLocalTokens()

  const addNativeToken = async (): Promise<void> => {
    if (seenAddresses.has(NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase())) {return}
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
      getLogger().debug('getSameChainSwappableTokens: Failed to add native token', {
        backendChainId,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  await addNativeToken()

  type TokenToProcess = { source: LocalTokenDataSource; fromChainified: boolean }
  const tokensToProcess: TokenToProcess[] = []
  for (const t of chainifiedForChain) {
    const addr = (t.address ?? '').trim().toLowerCase()
    if (
      !addr ||
      addr === nativeAddressChain ||
      addr === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase() ||
      seenAddresses.has(addr)
    )
      {continue}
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
    if (volB !== volA) {return volB - volA}
    return (a.source.symbol ?? a.source.address ?? '').localeCompare(b.source.symbol ?? b.source.address ?? '')
  })

  const useLocalData = (t: LocalTokenDataSource): boolean => {
    const s = t.symbol?.trim()
    const n = t.name?.trim()
    const d = t.decimals
    return Boolean(s && s !== UNKNOWN_TOKEN_SYMBOL && n && typeof d === 'number' && d >= 0 && d <= 255)
  }

  const clampDecimals = (d: unknown): number => {
    if (d == null) {return 18}
    const n = typeof d === 'number' ? d : parseInt(String(d), 10)
    if (Number.isNaN(n) || n < 0 || n > 255) {return 18}
    return n
  }

  for (let i = 0; i < tokensToProcess.length; i += BATCH_SIZE_SAME_CHAIN) {
    const batch = tokensToProcess.slice(i, i + BATCH_SIZE_SAME_CHAIN)
    const batchResults = await Promise.all(
      batch.map(async ({ source: token, fromChainified }): Promise<SwappableToken | null> => {
        const tokenAddr = (token.address ?? '').trim()
        try {
          let decimals: number
          let symbol: string
          let name: string
          if (fromChainified) {
            decimals = clampDecimals(token.decimals)
            symbol = (token.symbol ?? '').trim() || UNKNOWN_TOKEN_SYMBOL
            name = (token.name ?? '').trim() || 'Unknown Token'
          } else if (useLocalData(token)) {
            decimals = token.decimals!
            symbol = token.symbol!.trim()
            name = token.name!.trim()
          } else {
            const tokenInfo = await getTokenInfo(tokenAddr, backendChainId)
            if (!tokenInfo || tokenInfo.symbol === UNKNOWN_TOKEN_SYMBOL) {return null}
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
      if (item) {result.push(item)}
    }
  }

  return result
}

/**
 * Build GetSwappableTokensResponse.tokens from tokenlist-with-bridgeinfo structure.
 * For a token on sourceChainId, returns one SwappableToken per bridged chain (bridgeInfo[chainId].tokenAddress).
 * Matches packages/uniswap/src/data/tradingApi/__generated__/models/GetSwappableTokensResponse.ts.
 *
 * @param tokenAddress - Token address on source chain (0x0000 = native, resolved to WETH for lookup)
 * @param sourceChainId - Source chain ID
 * @param options - Optional limit and configured chain IDs for ordering
 */
export async function getSwappableTokensFromBridgeInfo(
  tokenAddress: string,
  sourceChainId: number,
  options?: { limit?: number; configuredChainIds?: readonly number[] }
): Promise<SwappableToken[]> {
  const variants = await getBridgedVariantsFromBridgeInfo(tokenAddress, sourceChainId)
  if (variants.length === 0) {return []}

  const config = loadSwappableTokensConfig()
  const configuredIds = options?.configuredChainIds ?? config.configuredSubgraphChainIds
  const order = await getChainOrderForBridgedToken(tokenAddress, sourceChainId, configuredIds)
  const limit = options?.limit ?? SWAPPABLE_TOKENS_RESPONSE_LIMIT

  const result: SwappableToken[] = []
  const byChainId = new Map(variants.map((v) => [v.chainId, v.address]))
  const { getTokenProject } = await import('../../../utils/getTokenProject.js')
  for (const chainId of order) {
    const address = byChainId.get(chainId)
    if (!address) {continue}
    try {
      const tokenInfo = await getTokenInfo(address, chainId)
      const project = await getTokenProject(chainId, address)
      const safetyLevel: SafetyLevel =
        (project?.safetyLevel as unknown as SafetyLevel | undefined) ?? SafetyLevel.VERIFIED
      result.push(
        createSwappableToken(
          address,
          chainId as unknown as ChainId,
          tokenInfo?.decimals ?? 18,
          tokenInfo?.symbol ?? UNKNOWN_TOKEN_SYMBOL,
          tokenInfo?.name ?? 'Unknown Token',
          {
            logo: project?.logo ?? null,
            safetyLevel,
            isSpam: project?.isSpam ?? false,
          }
        )
      )
      if (result.length >= limit) {break}
    } catch (err) {
      getLogger().debug('getSwappableTokensFromBridgeInfo: skip token', { chainId, address, error: err })
    }
  }
  return result
}


/**
 * Get bridged token actual address.
 * Schema (from token-list-bridge-utils verify.ts): extensions.bridgeInfo[destChainId].tokenAddress
 * Data: getBridgeInfo (bridgeInfo.ts) 必须只从 tokenlist.json（chainified list）
 * from packages/token-list-bridge-utils/output/tokenlist-with-bridgeinfo.json (chainify) is preferred when present.
 *
 * Step 1) get bridgeInfo; Step 2) use first key as destChainId; Step 3) bridgeInfo[destChainId].tokenAddress
 *
 * @param chainId - Chain ID (token on source chain)
 * @param tokenAddress - Token address on source chain
 * @returns { actualAddress, actualChainId } or null
 */
async function getBridgedTokenActualAddress(chainId: number, tokenAddress: string): Promise<{ actualAddress: string; actualChainId: number } | null> {
  try {
    // Step 1: Get bridgeInfo (extensions.bridgeInfo: Record<chainId, { tokenAddress }>)
    const bridgeInfo = await getBridgeInfo(tokenAddress, chainId)
    if (!bridgeInfo || typeof bridgeInfo !== 'object') {
      getLogger().debug('getBridgedTokenActualAddress: No bridgeInfo found', { chainId, tokenAddress })
      return null
    }

    // Step 2: Use first key in bridgeInfo as destChainId
    const firstKey = Object.keys(bridgeInfo)[0]
    if (!firstKey) {
      getLogger().error('getBridgedTokenActualAddress: bridgeInfo empty', { chainId, tokenAddress })
      return null
    }
    const destChainId = parseInt(firstKey, 10)
    if (Number.isNaN(destChainId)) {
      getLogger().error('getBridgedTokenActualAddress: Invalid destChainId', { chainId, firstKey })
      return null
    }

    // Step 3: bridgeInfo[destChainId].tokenAddress (schema from verify.ts)
    const bridgeInfoEntry = bridgeInfo[String(destChainId)]
    const tokenAddressFromBridgeInfo = bridgeInfoEntry?.tokenAddress
    if (!tokenAddressFromBridgeInfo) {
      getLogger().debug('getBridgedTokenActualAddress: No bridgeInfo[destChainId].tokenAddress', {
        chainId,
        tokenAddress,
        destChainId,
      })
      return null
    }

    const actualAddress = tokenAddressFromBridgeInfo.trim().toLowerCase()
    const actualChainId = destChainId

    const knownAddresses = getBridgeTokenAddressesFlat()
    const bridgeAddress = knownAddresses.find((addr) => addr.toLowerCase() === actualAddress)
    const resolvedAddress = bridgeAddress ?? actualAddress

    if (!bridgeAddress) {
      getLogger().error('getBridgedTokenActualAddress: Address not in bridge token list', {
        chainId,
        tokenAddress,
        actualChainId,
        actualAddress: resolvedAddress,
      })
    }

    return { actualAddress: resolvedAddress.toLowerCase(), actualChainId }
  } catch (error) {
    getLogger().error('getBridgedTokenActualAddress: Error getting bridged token address', {
      chainId,
      tokenAddress,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    return null
  }
}


/**
 * Get token info: 统一数据流 — 1) tokenInfoFromRpc.json  2) getTokenInfo（缓存/chainified/chainAddresses） 3) RPC。
 * Exported for use in other services (e.g., QueryResolver).
 */
export async function getTokenInfoOnChain(
  chainId: number,
  tokenAddress: string,
): Promise<{ decimals: number; symbol: string; name: string } | null> {
  const addr = (tokenAddress ?? '').toLowerCase()
  // 0) 原生/零地址不调 RPC（使用项目约定 NATIVE_ADDRESS_FOR_TRADING_API = 0x0000...）
  if (!addr || addr === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {return null}

  // 1) 优先 tokenInfoFromRpc.json（不依赖 chain 校验，任意 chainId 均可命中）
  const fromFile = getTokenInfoFromRpcFile(chainId, tokenAddress)
  if (fromFile && fromFile.symbol !== UNKNOWN_TOKEN_SYMBOL && fromFile.name !== 'Unknown Token') {
    return fromFile
  }

  // 2) 统一入口 getTokenInfo（缓存 → chainified → chainAddresses → RPC；getTokenInfo 可能对未支持 chainId 抛错，故先查文件）
  try {
    const tokenInfo = await getTokenInfo(tokenAddress, chainId)
    if (
      tokenInfo &&
      tokenInfo.symbol !== UNKNOWN_TOKEN_SYMBOL &&
      tokenInfo.name !== 'Unknown Token'
    ) {
      return tokenInfo
    }
  } catch {
    // getTokenInfo 未命中或抛错，继续走直接 RPC 回退
  }

  // 3) 未命中时走 web3 + getTokenInfoFromRpcUrl（与 token-list-bridge-utils 统一，同一份 ERC20 ABI）
  const rpcUrl = getRpcUrl(chainId)
  if (!rpcUrl) {return null}
  try {
    const info = await getTokenInfoFromRpcUrl(rpcUrl, tokenAddress, 3000)
    return info
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    const isNetworkError =
      errorMessage.includes('could not detect network') ||
      errorMessage.includes('noNetwork') ||
      errorMessage.includes('NETWORK_ERROR')
    const isTimeoutError = errorMessage.includes('timeout')
    if (isNetworkError && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(`Token info network error for ${tokenAddress.toLowerCase()} on chain ${chainId}: RPC provider may not be configured or network mismatch`, {
        error: errorMessage,
      })
    } else if (isTimeoutError) {
      getLogger().warn(`Token info timeout for ${tokenAddress.toLowerCase()} on chain ${chainId}`)
    } else if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(`Error fetching token info on-chain for ${tokenAddress.toLowerCase()} on chain ${chainId}: ${errorMessage}`)
    }
    return null
  }
}





/**
 * Get token from localTokenService by chain and token address
 */
async function getTokenFromLocalTokenService(
  chain: Chain,
  tokenAddress: string,
): Promise<{ status: 'fulfilled'; value: LocalTokenDataSource | null; } | { status: 'rejected'; reason: string; }> {
  try {
    const token = await getLocalTokenFromService(mapGraphqlChainToTradingApiChainId(chain) as  number, tokenAddress)
    if (token) {
      return { status: 'fulfilled', value: token }
    } else {
      return { status: 'rejected', reason: 'Token not found in localTokenService' }
    }
  } catch (error) {
    getLogger().error('Error in getTokenFromLocalTokenService', {
      chain: chain as unknown as string,
      tokenAddress: tokenAddress.toLowerCase(),
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    return { status: 'rejected', reason: `Error in getTokenFromLocalTokenService: ${error instanceof Error ? error.message : String(error)}` }
  }
}

/**
 * Validate that configuredSubgraphChainIds and configuredSubgraphChains are properly matched
 * Delegates to config.validateSwappableTokensConfig
 */
async function validateChainIdChainMapping(chainIds: ChainId[], chains: Chain[]): Promise<void> {
  validateSwappableTokensConfig(chainIds, chains)
}

/**
 * Get swappable tokens service
 *
 * 参数与前端 SwappableTokensParams 一致：tokenIn（Address）、tokenInChainId（ChainId）。
 * Fetches swappable tokens for the Trading API. Returns tokens that can be swapped
 * with the input token on the specified chain.
 *
 * @param params - 与前端 SwappableTokensParams 一致：{ tokenIn, tokenInChainId }
 * @param params.tokenIn - Input token address (0x0000... for native token)
 * @param params.tokenInChainId - Chain ID（Trading API，与前端一致）；1 = Ethereum 主网 = 前端 ChainId._1，bridging 用「主网原生 ETH」查可桥接链时传此值
 * @returns GetSwappableTokensResponse（与前端类型一致）
 *
 * @example Response Format（与 packages/uniswap GetSwappableTokensResponse 一致）
 * ```typescript
 * {
 *   requestId: RequestId;
 *   tokens: Array<{
 *     address: Address;
 *     chainId: ChainId;
 *     name: string;
 *     symbol: tokenSymbol;
 *     project: TokenProject;
 *     isSpam?: isSpam;
 *     decimals: number;
 *   }>;
 * }
 * ```
 *
 * @remarks
 * - 响应形状与前端 GetSwappableTokensResponse 一致（requestId, tokens[]）
 * - Tokens are filtered to exclude spam tokens by default
 * - Response is cached based on configuration
 */
/** 与前端 SwappableTokensParams 一致，供 GET/POST /v1/swappable_tokens 使用；targetChainId 可选，仅当为 local_mappings 链时过滤为该链代币 */
export interface SwappableTokensParams {
  tokenIn: string
  tokenInChainId: number
  /** 若传且为 BRIDGING_CHAIN_IDS_FROM_LOCAL_MAPPINGS 中的链，仅返回该链上的代币（来自 chainify tokenlist） */
  targetChainId?: number
}

export async function getSwappableTokensService(
  params: SwappableTokensParams,
): Promise<GetSwappableTokensResponse> {
  const { tokenIn, tokenInChainId } = params
  const startTime = getCurrentTimestamp()
  const finalConfig = loadSwappableTokensConfig()

  // Validate ChainId <-> Chain mapping in development
  if (process.env.NODE_ENV === 'development') {
    try {
      await validateChainIdChainMapping(finalConfig.configuredSubgraphChainIds, finalConfig.configuredSubgraphChains)
    } catch (error) {
      getLogger().error('SwappableTokensConfig validation error:', error)
      throw error
    }
  }

  // 与前端 SwappableTokensParams.tokenInChainId 一致：即 Trading API ChainId（number）
  const backendChainId = tokenInChainId
  const chainName = getChainFromChainId(backendChainId)
  if (!chainName) {
    throw new Error(`Invalid tokenInChainId: ${tokenInChainId} (chain not found)`)
  }

  // ✅ Use AddressValidator.normalizeToken to support stablecoin symbols (USDC, USDT, etc.) in addition to addresses
  // 验证 tokenIn 地址格式
  // 支持标准地址格式、原生代币地址（0x0000..., DEFAULT_NATIVE_ADDRESS, "NATIVE", "native"）和稳定币符号（USDC, USDT等）

  // ✅ 先检查是否是原生代币（在规范化之前），这样可以确保正确识别所有原生代币格式
  // 与前端 bridging/hooks/chains.ts 一致：请求固定传 tokenIn: NATIVE_ADDRESS_FOR_TRADING_API（0x0000...），此处显式识别
  const rawTokenInLower = tokenIn.toLowerCase()
  const nativeForTradingApiLower = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
  // ✅ 检查是否是原生资产符号（ETH, MATIC, BNB, AVAX, MON）- Uniswap Routing API 格式
  const isNativeAssetSymbol = AddressValidator.isNativeAssetSymbol(tokenIn)
  // ✅ 使用统一的验证函数；Trading API 规范：请求可接受 0x0000/DEFAULT_NATIVE_ADDRESS 等，响应必须返回 0x0000...（NATIVE_ADDRESS_FOR_TRADING_API）
  if (!chainName) {
    throw new Error(`Invalid tokenInChainId: ${tokenInChainId} (chain not found)`)
  }
  // ✅ 先解析为 Currency，再按 isNativeCurrency 精准分支（与 getLogoUrlForToken、quote、convert 一致）
  const currencyBefore = currencyFromChainAndAddress(chainName, rawTokenInLower)
  const isNativeTokenBeforeNormalize =
    rawTokenInLower === nativeForTradingApiLower ||
    (currencyBefore !== null && isNativeCurrency(currencyBefore)) ||
    AddressValidator.isNativePlaceholder(rawTokenInLower) ||
    isNativeAssetSymbol

  // ✅ normalizeToken 现在自动支持原生资产符号（ETH, MATIC, BNB, AVAX, MON）
  const normalizedTokenIn = AddressValidator.normalizeToken(chainName, rawTokenInLower) || AddressValidator.normalizeNative(chainName, rawTokenInLower)
  if (!normalizedTokenIn) {
    throw new Error(`Invalid tokenIn address format: ${tokenIn}. Expected a valid token address, native token placeholder (NATIVE, native), native asset symbol (ETH, MATIC, BNB, AVAX, MON), or stablecoin symbol (USDC, USDT, etc.).`)
  }

  const currencyAfter = currencyFromChainAndAddress(chainName, normalizedTokenIn)
  const isNativeTokenAfterNormalize = currencyAfter !== null && isNativeCurrency(currencyAfter)

  let isNativeToken = isNativeTokenBeforeNormalize || isNativeTokenAfterNormalize

  // ✅ 包装原生视为原生；与 chainAddresses 一致，使用 getChainAddressInfo 取 wrappedAddress
  const wrappedNativeAddress = getChainAddressInfo(chainName)?.wrappedAddress ?? getWrappedNativeAddressByChain(chainName)
  if (!isNativeToken && wrappedNativeAddress && normalizedTokenIn.toLowerCase() === wrappedNativeAddress.toLowerCase()) {
    isNativeToken = true
    getLogger().debug('Swappable tokens service: treating wrapped native as native', {
      tokenIn,
      chain: chainName,
      wrappedAddress: wrappedNativeAddress,
    })
  }

  // ✅ 如果输入是原生资产符号，记录日志以便调试
  if (isNativeAssetSymbol) {
    getLogger().debug('Swappable tokens service: detected native asset symbol', {
      tokenIn,
      nativeAssetSymbol: tokenIn,
      chain: chainName,
      normalizedAddress: normalizedTokenIn,
    })
  }

  // ✅ Use AddressValidator.isStablecoin to detect stablecoin addresses for better logging and handling
  const isStablecoin = AddressValidator.isStablecoin(normalizedTokenIn, chainName)
  if (isStablecoin) {
    getLogger().debug('Detected stablecoin token', { chainName, tokenIn, normalizedTokenIn, tokenInChainId })
  }

  if (!AddressValidator.isValid(normalizedTokenIn, chainName)) {
    throw new Error(`Invalid tokenIn address format: ${normalizedTokenIn}`)
  }

  // ✅ Use getStablecoinSymbolByChain to identify stablecoin symbol for better logging
  // ✅ 统一使用 constants/chainAddresses.ts 中的 getStablecoinSymbolByChain 函数
  // Unified use of getStablecoinSymbolByChain from constants/chainAddresses.ts
  let stablecoinSymbol: string | undefined = undefined
  if (isStablecoin) {
    // ✅ 使用统一的函数根据地址和链获取稳定币符号
    // Use unified function to get stablecoin symbol by address and chain
    stablecoinSymbol = getStablecoinSymbolByChain(chainName, normalizedTokenIn)
  }

  getLogger().info('Fetching swappable tokens', {
    chainName,
    tokenIn,
    tokenInChainId,
    normalizedTokenIn,
    isNativeToken,
    isStablecoin,
    stablecoinSymbol,
  })

  // ✅ 特殊处理：chainId 143 (Wormhole 桥接代币虚拟链)
  // 如果查询的是 chainId 143 上的代币，需要获取实际桥接地址
  let actualTokenAddress = normalizedTokenIn
  let actualChainId = backendChainId
  let actualChain = chainName
  if (backendChainId === ChainId._143 && !isNativeToken) {
    const bridgedInfo = await getBridgedTokenActualAddress(backendChainId, normalizedTokenIn)
    if (bridgedInfo) {
      actualTokenAddress = bridgedInfo.actualAddress
      actualChainId = bridgedInfo.actualChainId
      // 将实际 chainId 转换为 Chain 枚举
      try {
        actualChain = AddressValidator.validateChainFromChainId(actualChainId, 'actualChainId')
        getLogger().info('Using bridged token actual address', {
          virtualChainId: backendChainId,
          virtualAddress: normalizedTokenIn,
          actualChainId,
          actualAddress: actualTokenAddress,
          actualChain,
        })
      } catch (error) {
        getLogger().warn('Failed to validate actual chainId for bridged token', {
          virtualChainId: backendChainId,
          virtualAddress: normalizedTokenIn,
          actualChainId,
          error: error instanceof Error ? error.message : String(error),
        })
        // 如果验证失败，使用原始值
        actualChain = chainName
      }
    } else {
      getLogger().debug('No bridgeInfo found for chainId 143 token, using original address', {
        chainId: backendChainId,
        tokenAddress: normalizedTokenIn,
      })
    }
  }

  // ✅ 当 tokenIn 为原生时：返回「请求链」的同链可兑换代币列表（同链主网列表）。以以太坊主网 L1 为依赖网络：
  //    chainify 从 L1 列表生成多链 tokenlist.json，同链主网列表 = 本服务从 chainifiedTokenList 取「请求链」上的代币并构建 SwappableToken。
  // 当前端查询 mainnet（tokenInChainId=1）时，先返回所有「用 ETH 当 gas」链的 Ether.onChain(chainId)（1、10、42161、8453、81457、7777777、130…），再返回主网同链代币（去重主网原生）。
  if (isNativeToken) {
    const limit = SWAPPABLE_TOKENS_RESPONSE_LIMIT
    // 前端先调 GET /v1/bridging/chains 拿到 local_mappings 对应链，再传 targetChainId 只取该链代币（实现「选链后再处理该链代币」）
    const targetChainId = params.targetChainId
    if (targetChainId != null && BRIDGING_CHAIN_IDS_FROM_LOCAL_MAPPINGS.includes(targetChainId)) {
      const targetChain = getChainFromChainId(targetChainId)
      if (targetChain) {
        const tokensForChain = await getSameChainSwappableTokens(targetChainId, targetChain)
        const requestId = `req_${getCurrentTimestamp()}_${Math.random().toString(36).slice(2, 11)}`
        return {
          requestId,
          tokens: tokensForChain.slice(0, limit),
        }
      }
    }
    getLogger().info('swappable_tokens (native): same-chain list for requested chain', {
      chainName,
      backendChainId,
      effectiveLimit: limit,
    })
    const cacheKey = CacheKeys.swappableTokensByRequest({
      tokenIn: NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase(),
      tokenInChainId: backendChainId,
    })
    let sameChainTokens: SwappableToken[]
    let fromCache = false

    if (SWAPPABLE_TOKENS_CACHE_ENABLED) {
      const cached = getCached<SwappableToken[]>(cacheKey)
      if (cached && Array.isArray(cached)) {
        sameChainTokens = cached
        fromCache = true
        getLogger().debug('swappable_tokens: Cache HIT (native tokenIn, same-chain)', { chainName, cacheKey, tokenCount: sameChainTokens.length })
      } else {
        sameChainTokens = await getSameChainSwappableTokens(backendChainId, chainName)
        const effectiveTTL = getSwappableTokensTTLMs()
        setCached(cacheKey, sameChainTokens, effectiveTTL)
      }
    } else {
      sameChainTokens = await getSameChainSwappableTokens(backendChainId, chainName)
    }

    // 用主网原生 ETH 查询可桥接链：tokenInChainId === ETHEREUM_MAINNET_CHAIN_ID（1）= 前端 ChainId._1
    // 返回：1）「用 ETH 结算的网络」L2 的原生代币；2）BNB (56) 的桥接 WETH（Binance-Peg WETH 0x2170...），与 token-list-bridge-utils ChainId.BNB / local_mappings/bnb.json 一致
    let tokens: SwappableToken[]
    if (backendChainId === ETHEREUM_MAINNET_CHAIN_ID) {
      const nativeAddrLower = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
      const configuredChainIds = finalConfig.configuredSubgraphChainIds as readonly number[]
      const ethChainSet = new Set(
        (ETH_CHAIN_DISPLAY_ORDER as readonly number[]).filter((cid) => cid !== ETHEREUM_MAINNET_CHAIN_ID)
      )
      // Iterate in config order (not ETH_CHAIN_DISPLAY_ORDER) so ordering validation passes
      const chainIdsForBridging = configuredChainIds.filter(
        (cid) => Number(cid) !== ETHEREUM_MAINNET_CHAIN_ID
      )
      const configuredChainNatives: SwappableToken[] = []
      for (const cid of chainIdsForBridging) {
        const cidNum = Number(cid)
        // BNB (56): add bridged WETH (Binance-Peg WETH)
        if (cidNum === BNB_CHAIN_ID) {
          try {
            const project = await getTokenProject(BNB_CHAIN_ID, BNB_BRIDGED_WETH_ADDRESS)
            configuredChainNatives.push(
              createSwappableToken(
                BNB_BRIDGED_WETH_ADDRESS.toLowerCase(),
                BNB_CHAIN_ID as unknown as ChainId,
                18,
                'WETH',
                'Wrapped Ether',
                {
                  logo: (project?.logo as { url: string } | null) ?? null,
                  safetyLevel: (project?.safetyLevel as unknown as SafetyLevel) ?? SafetyLevel.VERIFIED,
                  isSpam: project?.isSpam ?? false,
                }
              )
            )
          } catch (err) {
            getLogger().debug('swappable_tokens: skip BNB bridged WETH', { chainId: BNB_CHAIN_ID, error: err instanceof Error ? err.message : String(err) })
          }
          continue
        }
        // ETH chains: add native token
        if (!ethChainSet.has(cidNum)) {continue}
        const native = getNativeTokenForChain(cidNum)
        const chainForCid = getChainFromChainId(cidNum)
        if (!native || !chainForCid) {continue}
        try {
          const wrapped = getWrappedNativeAddressByChain(chainForCid)
          const project = await getTokenProject(cidNum, wrapped)
          const logo = project?.logo ?? null
          configuredChainNatives.push(
            createSwappableToken(
              native.address,
              cidNum,
              native.decimals,
              native.symbol,
              native.name,
              {
                logo: logo as { url: string } | null,
                safetyLevel: (project?.safetyLevel as unknown as SafetyLevel) ?? SafetyLevel.VERIFIED,
                isSpam: project?.isSpam ?? false,
              }
            )
          )
        } catch (err) {
          getLogger().debug('swappable_tokens: skip configured chain native', { chainId: cidNum, error: err instanceof Error ? err.message : String(err) })
        }
      }
      const sameChainWithoutMainnetNative = sameChainTokens.filter(
        (t) => !(t.address.toLowerCase() === nativeAddrLower && t.chainId === ETHEREUM_MAINNET_CHAIN_ID)
      )
      // 满足注释与前端 bridging 需求：先返回主网原生 + 各 L2/桥接链原生（供 useNumBridgingChains / useBridgingSupportedChainIds 识别多链），再返回主网同链 ERC20；否则 slice(0, limit) 会先填满同链导致其他链被截断。
      const mainnetNative = getNativeTokenForChain(ETHEREUM_MAINNET_CHAIN_ID)
      const chain1Tokens: SwappableToken[] = []
      if (mainnetNative) {
        const chainForMainnet = getChainFromChainId(ETHEREUM_MAINNET_CHAIN_ID)
        let project = { logo: null as { url: string } | null, safetyLevel: SafetyLevel.VERIFIED, isSpam: false }
        if (chainForMainnet) {
          try {
            const wrapped = getWrappedNativeAddressByChain(chainForMainnet)
            const p = await getTokenProject(ETHEREUM_MAINNET_CHAIN_ID, wrapped)
            if (p) {project = { logo: p.logo as { url: string } | null, safetyLevel: (p.safetyLevel as unknown as SafetyLevel) ?? SafetyLevel.VERIFIED, isSpam: p.isSpam ?? false }}
          } catch {
            // 使用默认 project
          }
        }
        chain1Tokens.push(
          createSwappableToken(
            mainnetNative.address,
            ETHEREUM_MAINNET_CHAIN_ID as unknown as ChainId,
            mainnetNative.decimals,
            mainnetNative.symbol,
            mainnetNative.name,
            project
          )
        )
      }
      // 先放其他链原生（桥接用），再放同链 ERC20，保证 slice(0, limit) 后前端仍能拿到多 chainId
      tokens = [...chain1Tokens, ...configuredChainNatives, ...sameChainWithoutMainnetNative].slice(0, limit)
    } else {
      tokens = sameChainTokens.slice(0, limit)
    }
    const duration = getCurrentTimestamp() - startTime
    // 数据来源：token-list-bridge-utils chainify 输出的 tokenlist.json，经本服务按链过滤+本地合并后取前 limit 条
    if (fromCache) {
      getLogger().debug(
        `Returned same-chain swappable tokens (native as tokenIn, from cache; source: chainified list), ${tokens.length} items (limit=${limit}) in ${duration}ms`,
        { chainName, backendChainId, totalAvailable: sameChainTokens.length, tokenCount: tokens.length, fromCache: true, source: 'chainified token list (token-list-bridge-utils)' }
      )
    } else {
      getLogger().info(
        `Fetched same-chain swappable tokens (native as tokenIn; source: chainified list), returning ${tokens.length} items (limit=${limit}) in ${duration}ms`,
        { chainName, backendChainId, totalAvailable: sameChainTokens.length, tokenCount: tokens.length, fromCache: false, source: 'chainified token list (token-list-bridge-utils)' }
      )
    }

    const requestId = `req_${getCurrentTimestamp()}_${Math.random().toString(36).slice(2, 11)}`
    const response: GetSwappableTokensResponse = {
      requestId,
      tokens,
    }
    return response
  }

  // 对于非原生代币，按「请求参数」缓存，与前端 React Query key [TradingApi, path, { tokenIn, tokenInChainId }] 一致
  const cacheKey = CacheKeys.swappableTokensByRequest({
    tokenIn: normalizedTokenIn,
    tokenInChainId: backendChainId,
  })

  if (SWAPPABLE_TOKENS_CACHE_ENABLED) {
    const cached = getCached<GetSwappableTokensResponse>(cacheKey)
    if (cached) {
      getLogger().debug('swappable_tokens: Cache HIT', { chainName, cacheKey })
      return cached
    }
  }

  // ✅ 对于 chainId 143 的桥接代币，使用实际地址和实际 chainId 查询
  // 转换格式以匹配前端期望
  // 过滤垃圾代币（内部默认行为）
  // ✅ getTokenInfo 永远不会返回 null，它总是返回一个对象（即使失败也会返回默认值）
  // 所以我们需要检查返回的 symbol 是否为 UNKNOWN_TOKEN_SYMBOL 来判断是否获取成功
  const tokenInfoFromOnChain = await getTokenInfo(actualTokenAddress, actualChainId)

  // ✅ 检查是否获取到了有效的 token 信息（不是默认的 UNKNOWN 值）
  // getTokenInfo 在失败时会返回 { decimals: 18, symbol: UNKNOWN_TOKEN_SYMBOL, name: 'Unknown Token' }
  const isTokenInfoValid = tokenInfoFromOnChain &&
                           tokenInfoFromOnChain.symbol !== UNKNOWN_TOKEN_SYMBOL &&
                           tokenInfoFromOnChain.name !== 'Unknown Token'

  if (!isTokenInfoValid) {
    // 如果使用实际地址查询失败，尝试使用原始地址
    if (actualTokenAddress !== normalizedTokenIn) {
      getLogger().warn('Failed to get token info with actual bridged address, trying original address', {
        actualAddress: actualTokenAddress,
        actualChainId,
        originalAddress: normalizedTokenIn,
        originalChainId: backendChainId,
      })
      const fallbackTokenInfo = await getTokenInfo(normalizedTokenIn, backendChainId)

      // ✅ 同样检查 fallback 结果是否有效
      const isFallbackValid = fallbackTokenInfo &&
                              fallbackTokenInfo.symbol !== UNKNOWN_TOKEN_SYMBOL &&
                              fallbackTokenInfo.name !== 'Unknown Token'

      if (!isFallbackValid) {
        throw new Error(`Token not found on-chain: ${normalizedTokenIn} (original) or ${actualTokenAddress} (bridged)`)
      }
      const requestId = `req_${getCurrentTimestamp()}_${Math.random().toString(36).slice(2, 11)}`
      const token = createSwappableToken(
        actualTokenAddress,
        mapBackendChainIdToFrontendChainId(actualChainId),
        fallbackTokenInfo.decimals,
        fallbackTokenInfo.symbol,
        fallbackTokenInfo.name,
        { logo: null, safetyLevel: SafetyLevel.VERIFIED, isSpam: false }
      )
      return { requestId, tokens: [token] }
    }
    throw new Error(`Token not found on-chain: ${normalizedTokenIn}`)
  }
  const duration = getCurrentTimestamp() - startTime
  getLogger().info(`Fetched token info from on-chain in ${duration}ms`, {
    address: actualTokenAddress,
    chainId: actualChainId,
    isBridged: actualTokenAddress !== normalizedTokenIn,
    originalAddress: normalizedTokenIn,
    originalChainId: backendChainId,
  })

  // ✅ 获取代币项目信息（logo, safetyLevel, isSpam）
  // 前端类型定义：TokenProject = { logo: TokenProjectLogo | null; safetyLevel: SafetyLevel; isSpam: isSpam; }
  // TokenProjectLogo = { url: string }
  let tokenProject: { logo: { url: string } | null; safetyLevel: SafetyLevel; isSpam: boolean } = {
    logo: null,
    safetyLevel: SafetyLevel.VERIFIED,
    isSpam: false,
  }

  try {
    // 使用实际 chainId 获取 chain 枚举值
    const actualChainFromId = AddressValidator.validateChainFromChainIdSafe(actualChainId, 'actualChainId')
    if (actualChainFromId) {
      const localToken = await getTokenFromLocalTokenService(actualChainFromId, actualTokenAddress)
      if (localToken) {
        const { getTokenProject } = await import('../../../utils/getTokenProject.js')
        // getTokenProject 接受 chainId (number) 和 address
        const chainIdForProject = actualChainId
        const project = await getTokenProject(chainIdForProject, actualTokenAddress)
        if (project) {
          // ✅ 转换 logo 格式：前端期望 TokenProjectLogo = { url: string } | null
          // 前端类型定义：TokenProjectLogo = { url: string }
          // 不要包含 id 和 __typename，只保留 url
          const logo: { url: string } | null = project.logo && project.logo.url && project.logo.url.trim() !== ''
            ? { url: project.logo.url.trim() }
            : null

          // ✅ 转换 SafetyLevel（从 GraphQL SafetyLevel 到 Trading API SafetyLevel）
          // 前端 SafetyLevel 枚举包含：BLOCKED, MEDIUM_WARNING, STRONG_WARNING, VERIFIED
          // 直接映射，不需要转换 BLOCKED
          let safetyLevel: SafetyLevel = SafetyLevel.VERIFIED
          if (project.safetyLevel === 'VERIFIED') {
            safetyLevel = SafetyLevel.VERIFIED
          } else if (project.safetyLevel === 'MEDIUM_WARNING') {
            safetyLevel = SafetyLevel.MEDIUM_WARNING
          } else if (project.safetyLevel === 'STRONG_WARNING') {
            safetyLevel = SafetyLevel.STRONG_WARNING
          } else if (project.safetyLevel === 'BLOCKED') {
            // ✅ 前端 SafetyLevel 枚举包含 BLOCKED，直接使用
            safetyLevel = SafetyLevel.BLOCKED
          }

          tokenProject = {
            logo,  // { url: string } | null
            safetyLevel,  // SafetyLevel enum
            isSpam: project.isSpam,  // boolean
          }
        }
      }
    }
  } catch (error) {
    getLogger().debug('Failed to get token project info', {
      chain: actualChain,
      address: actualTokenAddress,
      error: error instanceof Error ? error.message : String(error),
    })
  }

  const requestId = `req_${getCurrentTimestamp()}_${Math.random().toString(36).slice(2, 11)}`
  const token = createSwappableToken(
    actualTokenAddress,
    mapBackendChainIdToFrontendChainId(actualChainId),
    tokenInfoFromOnChain.decimals,
    tokenInfoFromOnChain.symbol,
    tokenInfoFromOnChain.name,
    tokenProject
  )
  const response: GetSwappableTokensResponse = { requestId, tokens: [token] }

  // 缓存响应（重用之前定义的 cacheKey）
  if (SWAPPABLE_TOKENS_CACHE_ENABLED) {
    const effectiveTTL = getSwappableTokensTTLMs()
    setCached(cacheKey, response, effectiveTTL)
    getLogger().debug('swappable_tokens: Cached response', {
      chainName,
      cacheKey,
      ttl: effectiveTTL,
      ttlSource: effectiveTTL > 0 ? 'unified' : 'fallback',
    })
  }

  return response
}

