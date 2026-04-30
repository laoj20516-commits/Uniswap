/**
 * ConnectRPC v2 Endpoints（手工维护）
 *
 * 轻量仅 `/v2` 进程（无 GraphQL/Postgres，与主 index 同注册顺序）：`yarn workspace backend dev:connectrpc-stub` → `connectRpcStubServer.ts`。
 *
 * 勿运行 `yarn generate:connectrpc-endpoints`（脚本已禁用，会立即退出）。
 *
 * 须保留：
 * - `import { registerEmbeddedWalletConnectForwardRoutes } from './registerEmbeddedWalletConnectForward.js'`
 * - `registerEmbeddedWalletConnectForwardRoutes(app)`（在 ConversionProxy 与 /v2 泛型代理之前）
 * - ConversionProxy、DataApi、异步 `createConnectRpcProxyMiddleware` 等
 *
 * ConnectRPC path format: /v2/{package}.{version}.{Service}/{Method}
 * Examples:
 *   - /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats
 *   - /v2/pools.v1.PoolsService/ListPositions
 */

import express from 'express';
import { getLogger } from '../../utils/logger.js';
import { parseConnectRpcRequest } from '../../utils/validateRequestBody.js';
import {
  getExploreStatsService,
  getPairService,
  getPoolService,
  getPositionService,
  getProtocolStatsService,
  getRewardsService,
  getTokenRankingsService,
  listPoolsService,
  listPositionsService,
  searchTokensService,
  conversionProxyService,
} from '../../services/connectrpcService.js';
/** KEEP: EmbeddedWallet /v2 显式转发（勿删；与 registerEmbeddedWalletConnectForward.ts 成对） */
import { registerEmbeddedWalletConnectForwardRoutes } from './registerEmbeddedWalletConnectForward.js';
import { validateExploreStatsResponseLightweight } from '../../services/exploreStatsValidation.js';
import type {
  ExploreStatsRequest,
  GetPairRequest,
  GetPoolRequest,
  GetPositionRequest,
  GetRewardsRequest,
  ListPoolsRequest,
  ListPositionsRequest,
  ProtocolStatsRequest,
  SearchTokensRequest,
  TokenRankingsRequest,
  ProxyRequest,
} from '../../types/connectrpc.js';
import type { LocalTokenData } from '../../services/exploreStatsService.types.js';
import type { PartialMessageCompat } from '../../utils/protobufTypes.js';
import { getChainDisplayName, getChainDisplayNameFromChain } from '../../utils/chainDisplayName.js';
import { normalizeChainIdForRest, isAllNetworksRequest } from '../../constants/enabledChains.js';
import { loadExploreStatsConfig } from '../../services/config/exploreStatsConfig.js';
import { connectRpcResponseToJson } from './connectRpcResponseJson.js';
import {
  parseBool,
  parseFloatPositive,
  parseIntNonNegative,
  parseIntPositive,
} from './requestBodyParsers.js';
import { CUSTOM_RANKING_TO_RANKING, CustomRankingType, loadTokenRankingsConfig, RankingType } from '../../services/config/tokenRankingsConfig.js';

const CONNECT_RPC_STRICT_OFFICIAL_SHAPE =
  process.env.CONNECT_RPC_STRICT_OFFICIAL_SHAPE === '1' ||
  process.env.CONNECT_RPC_STRICT_OFFICIAL_SHAPE === 'true';
const CONNECT_RPC_OFFICIAL_BASE_URL = (
  process.env.CONNECT_RPC_OFFICIAL_BASE_URL || 'https://interface.gateway.uniswap.org'
).replace(/\/$/, '');
const CONNECT_RPC_OFFICIAL_POOLS_BASE_URL = (
  process.env.CONNECT_RPC_OFFICIAL_POOLS_BASE_URL || CONNECT_RPC_OFFICIAL_BASE_URL
).replace(/\/$/, '');
const CONNECT_RPC_STRICT_POOLS_STRATEGY = (
  process.env.CONNECT_RPC_STRICT_POOLS_STRATEGY || 'fallback'
).toLowerCase();
const CONNECT_RPC_OFFICIAL_AUTH_BEARER = (process.env.CONNECT_RPC_OFFICIAL_AUTH_BEARER || '').trim();
const CONNECT_RPC_OFFICIAL_AUTH_HEADER_NAME = (process.env.CONNECT_RPC_OFFICIAL_AUTH_HEADER_NAME || '').trim();
const CONNECT_RPC_OFFICIAL_AUTH_HEADER_VALUE = (process.env.CONNECT_RPC_OFFICIAL_AUTH_HEADER_VALUE || '').trim();

/**
 * Add chainName to token/pool items (align with Trading API createSwappableToken).
 * Mutates obj in place; chain can be string (e.g. "ETHEREUM") or chainId number.
 */
function addChainNameToItem(item: Record<string, unknown>, chainKey: string = 'chain'): void {
  const chain = item[chainKey]
  if (chain !== undefined && chain !== null) {
    if (typeof chain === 'number') {
      (item as Record<string, string>).chainName = getChainDisplayName(chain)
    } else if (typeof chain === 'string') {
      (item as Record<string, string>).chainName = getChainDisplayNameFromChain(chain)
    }
  }
}

function enrichTokenStatsWithChainName(arr: unknown[]): void {
  for (const t of arr) {
    if (t && typeof t === 'object' && 'chain' in t) {
      addChainNameToItem(t as Record<string, unknown>)
    }
  }
}

function enrichPoolStatsWithChainName(arr: unknown[]): void {
  for (const p of arr) {
    if (!p || typeof p !== 'object') {continue}
    const pool = p as Record<string, unknown>
    addChainNameToItem(pool)
    if (pool.token0 && typeof pool.token0 === 'object') {
      addChainNameToItem(pool.token0 as Record<string, unknown>)
    }
    if (pool.token1 && typeof pool.token1 === 'object') {
      addChainNameToItem(pool.token1 as Record<string, unknown>)
    }
  }
}

/** Enrich ExploreStats JSON with chainName on tokenStats, poolStats, transactionStats, top_tokens. */
function enrichExploreStatsJson(json: Record<string, unknown>): void {
  const stats = json.stats as Record<string, unknown> | undefined
  if (!stats) {return}
  // Protobuf Message.toJson() 常省略空的 repeated 字段；REST/集成测试期望 stats 下池子列表始终为数组
  for (const key of ['poolStats', 'poolStatsV2', 'poolStatsV3', 'poolStatsV4'] as const) {
    if (!Array.isArray(stats[key])) {
      stats[key] = []
    }
  }
  if (!Array.isArray(stats.tokenStats)) {
    stats.tokenStats = []
  }
  if (!Array.isArray(stats.transactionStats)) {
    stats.transactionStats = []
  }
  if (Array.isArray(stats.tokenStats)) {enrichTokenStatsWithChainName(stats.tokenStats)}
  if (Array.isArray(stats.poolStats)) {enrichPoolStatsWithChainName(stats.poolStats)}
  if (Array.isArray(stats.poolStatsV2)) {enrichPoolStatsWithChainName(stats.poolStatsV2)}
  if (Array.isArray(stats.poolStatsV3)) {enrichPoolStatsWithChainName(stats.poolStatsV3)}
  if (Array.isArray(stats.poolStatsV4)) {enrichPoolStatsWithChainName(stats.poolStatsV4)}
  const txStats = stats.transactionStats as Array<Record<string, unknown>> | undefined
  if (Array.isArray(txStats)) {
    for (const tx of txStats) {
      if (tx?.token0 && typeof tx.token0 === 'object') {addChainNameToItem(tx.token0 as Record<string, unknown>)}
      if (tx?.token1 && typeof tx.token1 === 'object') {addChainNameToItem(tx.token1 as Record<string, unknown>)}
    }
  }
  const topTokens = stats.topTokens as Record<string, unknown> | undefined
  if (topTokens && typeof topTokens === 'object') {
    for (const key of ['hourly', 'daily', 'weekly', 'monthly', 'yearly']) {
      if (!Array.isArray(topTokens[key])) {
        topTokens[key] = []
      }
    }
    for (const key of ['hourly', 'daily', 'weekly', 'monthly', 'yearly']) {
      const arr = topTokens[key] as unknown[]
      if (Array.isArray(arr)) {enrichTokenStatsWithChainName(arr)}
    }
  }
}

/** Enrich TokenRankings JSON: each list's tokens get chainName from chain. */
function enrichTokenRankingsJson(json: Record<string, unknown>): void {
  // Protobuf toJson() may output token_rankings (snake_case) or tokenRankings (camelCase)
  const tokenRankings = (json.tokenRankings ?? json.token_rankings) as Record<string, { tokens?: unknown[] }> | undefined
  if (!tokenRankings || typeof tokenRankings !== 'object') {return}
  for (const list of Object.values(tokenRankings)) {
    if (list?.tokens && Array.isArray(list.tokens)) {
      enrichTokenStatsWithChainName(list.tokens)
    }
  }
}

/** 从请求体读取所有可覆盖配置，未传的字段使用 config 默认值 */
function buildExploreStatsConfigOverride(
  requestData: Record<string, unknown>
): Partial<import('../../services/config/exploreStatsConfig.js').ExploreStatsConfig> {
  const base = loadExploreStatsConfig()
  const override: Partial<import('../../services/config/exploreStatsConfig.js').ExploreStatsConfig> = {}
  // Limits（请求值用 base 的 max 做上限）
  const maxPoolLimitReq = parseIntPositive(requestData.maxPoolLimit)
  const effectiveMaxPool = maxPoolLimitReq != null ? Math.min(maxPoolLimitReq, base.maxPoolLimit) : base.maxPoolLimit
  const poolLimit = parseIntPositive(requestData.poolLimit ?? requestData.defaultPoolLimit)
  if (poolLimit != null) {override.defaultPoolLimit = Math.min(poolLimit, effectiveMaxPool)}
  if (maxPoolLimitReq != null) {override.maxPoolLimit = Math.min(maxPoolLimitReq, base.maxPoolLimit)}

  const maxTokenLimitReq = parseIntPositive(requestData.maxTokenLimit)
  const effectiveMaxToken = maxTokenLimitReq != null ? Math.min(maxTokenLimitReq, base.maxTokenLimit) : base.maxTokenLimit
  const tokenLimit = parseIntPositive(requestData.tokenLimit ?? requestData.defaultTokenLimit)
  if (tokenLimit != null) {override.defaultTokenLimit = Math.min(tokenLimit, effectiveMaxToken)}
  if (maxTokenLimitReq != null) {override.maxTokenLimit = Math.min(maxTokenLimitReq, base.maxTokenLimit)}

  const cache = parseBool(requestData.enableCache ?? requestData.cache)
  if (cache !== undefined) {override.enableCache = cache}
  const cacheTTL = parseIntNonNegative(requestData.cacheTTL)
  if (cacheTTL != null) {override.cacheTTL = cacheTTL}

  const enableValidation = parseBool(requestData.enableValidation)
  if (enableValidation !== undefined) {override.enableValidation = enableValidation}
  const enableDetailedLogging = parseBool(requestData.enableDetailedLogging)
  if (enableDetailedLogging !== undefined) {override.enableDetailedLogging = enableDetailedLogging}
  const sortPoolsByTvl = parseBool(requestData.sortPoolsByTvl)
  if (sortPoolsByTvl !== undefined) {override.sortPoolsByTvl = sortPoolsByTvl}
  const sortTokensByVolume = parseBool(requestData.sortTokensByVolume)
  if (sortTokensByVolume !== undefined) {override.sortTokensByVolume = sortTokensByVolume}
  const includeTokenStats = parseBool(requestData.includeTokenStats)
  if (includeTokenStats !== undefined) {override.includeTokenStats = includeTokenStats}
  const includePoolStats = parseBool(requestData.includePoolStats)
  if (includePoolStats !== undefined) {override.includePoolStats = includePoolStats}
  const filterTestnets = parseBool(requestData.filterTestnets)
  if (filterTestnets !== undefined) {override.filterTestnets = filterTestnets}
  const filterSpamTokens = parseBool(requestData.filterSpamTokens)
  if (filterSpamTokens !== undefined) {override.filterSpamTokens = filterSpamTokens}
  const includePriceHistory = parseBool(requestData.includePriceHistory)
  if (includePriceHistory !== undefined) {override.includePriceHistory = includePriceHistory}
  const fetchPriceHistoryFromGraphQL = parseBool(requestData.fetchPriceHistoryFromGraphQL)
  if (fetchPriceHistoryFromGraphQL !== undefined) {override.fetchPriceHistoryFromGraphQL = fetchPriceHistoryFromGraphQL}
  const includeMultiPeriodVolume = parseBool(requestData.includeMultiPeriodVolume)
  if (includeMultiPeriodVolume !== undefined) {override.includeMultiPeriodVolume = includeMultiPeriodVolume}
  const includeBoostedApr = parseBool(requestData.includeBoostedApr)
  if (includeBoostedApr !== undefined) {override.includeBoostedApr = includeBoostedApr}
  return override
}

/** 从请求体读取所有可覆盖配置，未传的字段使用 config 默认值 */
function buildProtocolStatsConfigOverride(
  requestData: Record<string, unknown>
): Partial<import('../../services/config/protocolStatsConfig.js').ProtocolStatsConfig> {
  const override: Partial<import('../../services/config/protocolStatsConfig.js').ProtocolStatsConfig> = {}
  const cache = parseBool(requestData.enableCache ?? requestData.cache)
  if (cache !== undefined) {override.enableCache = cache}
  const cacheTTL = parseIntNonNegative(requestData.cacheTTL)
  if (cacheTTL != null) {override.cacheTTL = cacheTTL}
  const enableValidation = parseBool(requestData.enableValidation)
  if (enableValidation !== undefined) {override.enableValidation = enableValidation}
  const enableDetailedLogging = parseBool(requestData.enableDetailedLogging)
  if (enableDetailedLogging !== undefined) {override.enableDetailedLogging = enableDetailedLogging}
  const maxSafeTvl = parseFloatPositive(requestData.maxSafeTvlValue)
  if (maxSafeTvl != null) {override.maxSafeTvlValue = maxSafeTvl}
  const maxSafeVol = parseFloatPositive(requestData.maxSafeVolumeValue)
  if (maxSafeVol != null) {override.maxSafeVolumeValue = maxSafeVol}
  const useHistorical = parseBool(requestData.useHistoricalData)
  if (useHistorical !== undefined) {override.useHistoricalData = useHistorical}
  const historicalTolerance = parseIntNonNegative(requestData.historicalDataTolerance)
  if (historicalTolerance != null) {override.historicalDataTolerance = historicalTolerance}
  const filterTestnets = parseBool(requestData.filterTestnets)
  if (filterTestnets !== undefined) {override.filterTestnets = filterTestnets}
  return override
}

/** 从请求体读取所有可覆盖配置，未传的字段使用 config 默认值 */
function buildTokenRankingsConfigOverride(
  requestData: Record<string, unknown>
): Partial<import('../../services/config/tokenRankingsConfig.js').TokenRankingsConfig> {
  const base = loadTokenRankingsConfig()
  const override: Partial<import('../../services/config/tokenRankingsConfig.js').TokenRankingsConfig> = {}
  const maxLimitParam = parseIntPositive(requestData.maxLimit)
  const effectiveMax = maxLimitParam != null ? Math.min(maxLimitParam, base.maxLimit) : base.maxLimit
  const limit = parseIntPositive(requestData.limit)
  if (limit != null) {override.defaultLimit = Math.min(limit, effectiveMax)}
  if (maxLimitParam != null) {override.maxLimit = Math.min(maxLimitParam, base.maxLimit)}
  const cache = parseBool(requestData.enableCache ?? requestData.cache)
  if (cache !== undefined) {override.enableCache = cache}
  const cacheTTL = parseIntNonNegative(requestData.cacheTTL)
  if (cacheTTL != null) {override.cacheTTL = cacheTTL}
  const enableDetailedLogging = parseBool(requestData.enableDetailedLogging)
  if (enableDetailedLogging !== undefined) {override.enableDetailedLogging = enableDetailedLogging}
  // supportedRankingTypes: 请求体为字符串数组时，接受 RankingType 与前端 CustomRankingType，并映射为 RankingType
  const validRankingTypes = new Set<string>(Object.values(RankingType))
  const validCustomTypes = new Set<string>(Object.values(CustomRankingType))
  const reqTypes = requestData.supportedRankingTypes
  if (Array.isArray(reqTypes) && reqTypes.length > 0) {
    const seen = new Set<RankingType>()
    const normalized: RankingType[] = []
    for (const r of reqTypes) {
      if (typeof r !== 'string') {continue}
      const s = String(r).trim().toUpperCase()
      let ranking: RankingType | undefined
      if (validRankingTypes.has(s)) {ranking = s as RankingType}
      else if (validCustomTypes.has(s)) {ranking = CUSTOM_RANKING_TO_RANKING[s]}
      if (ranking && !seen.has(ranking)) {
        seen.add(ranking)
        normalized.push(ranking)
      }
    }
    if (normalized.length > 0) {override.supportedRankingTypes = normalized}
  }
  // popularityWeights: 仅当请求体提供合法对象时覆盖
  const pw = requestData.popularityWeights
  if (pw && typeof pw === 'object' && !Array.isArray(pw)) {
    const t = typeof (pw as Record<string, unknown>).transactionCount === 'number' ? (pw as Record<string, number>).transactionCount : undefined
    const v = typeof (pw as Record<string, unknown>).volume === 'number' ? (pw as Record<string, number>).volume : undefined
    const u = typeof (pw as Record<string, unknown>).uniqueHolders === 'number' ? (pw as Record<string, number>).uniqueHolders : undefined
    if (t !== undefined || v !== undefined || u !== undefined) {
      override.popularityWeights = {
        transactionCount: typeof t === 'number' && t >= 0 ? t : base.popularityWeights.transactionCount,
        volume: typeof v === 'number' && v >= 0 ? v : base.popularityWeights.volume,
        uniqueHolders: typeof u === 'number' && u >= 0 ? u : base.popularityWeights.uniqueHolders,
      }
    }
  }
  return override
}

/** Enrich SearchTokens JSON: each token gets chainName from chainId. */
function enrichSearchTokensJson(json: Record<string, unknown>): void {
  const tokens = json.tokens as Array<Record<string, unknown>> | undefined
  if (!Array.isArray(tokens)) {return}
  for (const t of tokens) {
    if (t && typeof t === 'object' && ('chainId' in t || 'chain_id' in t)) {
      const chainId = (t.chainId ?? t.chain_id) as number | undefined
      if (typeof chainId === 'number') {
        (t as Record<string, string>).chainName = getChainDisplayName(chainId)
      }
    }
  }
}

/**
 * Set cache control headers to disable caching for ConnectRPC endpoints
 * This prevents 304 Not Modified responses and ensures fresh data
 */
function setNoCacheHeaders(res: express.Response): void {
  // 禁用缓存，确保总是返回最新数据
  // 对于动态 API 数据，不应该使用浏览器缓存
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  // 不设置 ETag，避免 Express 自动返回 304
  // Express 的 res.json() 会自动检查 If-None-Match，如果设置了 ETag 且匹配会返回 304
}

async function tryProxyOfficialConnectRpcResponse(
  req: express.Request,
  res: express.Response,
  endpointName: string,
  options: { isPoolsEndpoint?: boolean } = {},
): Promise<boolean> {
  const strictHeader = String(req.header('x-connect-rpc-strict-official-shape') || '').toLowerCase()
  const strictQuery = String(req.query.__strictOfficialShape ?? '').toLowerCase()
  const strictEnabledForRequest =
    CONNECT_RPC_STRICT_OFFICIAL_SHAPE ||
    strictHeader === '1' ||
    strictHeader === 'true' ||
    strictQuery === '1' ||
    strictQuery === 'true'

  if (!strictEnabledForRequest) {
    return false
  }
  const isPoolsEndpoint = options.isPoolsEndpoint === true
  const method = req.method.toUpperCase()
  const isGet = method === 'GET' || method === 'HEAD'
  const upstreamBaseUrl = isPoolsEndpoint ? CONNECT_RPC_OFFICIAL_POOLS_BASE_URL : CONNECT_RPC_OFFICIAL_BASE_URL
  const url = `${upstreamBaseUrl}${req.originalUrl}`
  const fetchHeaders: Record<string, string> = {
    accept: 'application/json',
    origin: 'https://app.uniswap.org',
  }
  if (CONNECT_RPC_OFFICIAL_AUTH_BEARER !== '') {
    fetchHeaders.Authorization = `Bearer ${CONNECT_RPC_OFFICIAL_AUTH_BEARER}`
  }
  if (CONNECT_RPC_OFFICIAL_AUTH_HEADER_NAME !== '' && CONNECT_RPC_OFFICIAL_AUTH_HEADER_VALUE !== '') {
    fetchHeaders[CONNECT_RPC_OFFICIAL_AUTH_HEADER_NAME] = CONNECT_RPC_OFFICIAL_AUTH_HEADER_VALUE
  }
  if (!isGet) {
    fetchHeaders['content-type'] = 'application/json'
  }

  const shouldFailClosedForPools = isPoolsEndpoint && CONNECT_RPC_STRICT_POOLS_STRATEGY === 'fail'

  try {
    const upstream = await fetch(url, {
      method,
      headers: fetchHeaders,
      body: isGet ? undefined : JSON.stringify(req.body ?? {}),
    })
    const text = await upstream.text()
    if (!upstream.ok) {
      getLogger().warn(`[ConnectRPC][strict-official-shape] upstream not ok for ${endpointName}`, {
        status: upstream.status,
        url,
        poolsStrategy: isPoolsEndpoint ? CONNECT_RPC_STRICT_POOLS_STRATEGY : undefined,
      })
      // Strict mode must preserve official response shape/status exactly when upstream responded.
      res.status(upstream.status)
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json')
      setNoCacheHeaders(res)
      res.send(text)
      return true
    }
    res.status(upstream.status)
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json')
    setNoCacheHeaders(res)
    res.send(text)
    return true
  } catch (error) {
    getLogger().warn(`[ConnectRPC][strict-official-shape] proxy failed for ${endpointName}`, {
      url,
      error: error instanceof Error ? error.message : String(error),
      poolsStrategy: isPoolsEndpoint ? CONNECT_RPC_STRICT_POOLS_STRATEGY : undefined,
    })
    if (shouldFailClosedForPools) {
      res.status(502).json({
        code: 'UNAVAILABLE',
        message: `Strict pools official shape mode: upstream request failed for ${endpointName}`,
      })
      return true
    }
    return false
  }
}

/**
 * Register all ConnectRPC v2 endpoints
 * @param app Express application instance
 */
export async function registerConnectRpcEndpoints(app: express.Application): Promise<void> {
/**
 * ConnectRPC ExploreStats endpoint
 *
 * @route GET/POST /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats
 * @method exploreStats
 * @requestType ExploreStatsRequest
 * @responseType ExploreStatsResponse
 */
app.all('/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'ExploreStats')) {
      return
    }
    getLogger().info('ConnectRPC ExploreStats request received', {
      method: req.method,
      url: req.url,
      query: req.query,
      body: req.body,
    });

    // ConnectRPC：query.message（JSON）+ 原始 req.body；unwrapBody: false 与旧版 parseConnectMessage(..., req.body) 逐字节一致
    const parsed = parseConnectRpcRequest<PartialMessageCompat<ExploreStatsRequest>>(req, 'ExploreStatsRequest', {
      unwrapBody: false,
    });
    if (!parsed.success) {
      return res.status(400).json({
        code: 'INVALID_ARGUMENT',
        message: parsed.error,
      });
    }
    const requestData = parsed.data;
    const configOverride = buildExploreStatsConfigOverride(requestData as Record<string, unknown>);

    // ConnectRPC 使用 JSON 编码时，需要设置正确的 Content-Type
    res.setHeader('Content-Type', 'application/json');

    // 禁用缓存，确保总是返回最新数据
    setNoCacheHeaders(res);

    // Call service layer（配置可从请求体覆盖：poolLimit, tokenLimit, enableCache, cacheTTL）
    getLogger().debug('ConnectRPC ExploreStats: Calling getExploreStatsService', { requestData });
    const response = await getExploreStatsService(requestData, configOverride);

    // Validate response (lightweight validation for production)
    const validation = validateExploreStatsResponseLightweight(response as any)
    if (!validation.valid) {
      getLogger().warn('ConnectRPC ExploreStats: Response validation failed', {
        error: validation.error,
      })
    }

    // Log detailed response information
    const tokenStatsCount = response.stats?.tokenStats?.length || 0
    const firstToken = tokenStatsCount > 0 ? (response.stats?.tokenStats?.[0] as LocalTokenData) : null

    getLogger().info('ConnectRPC ExploreStats: Service call successful', {
      hasStats: !!response.stats,
      tokenStatsCount,
      poolStatsCount: response.stats?.poolStats?.length || 0,
      firstTokenSample: firstToken ? {
        chain: firstToken.chain,
        address: firstToken.address,
        symbol: firstToken.symbol,
        name: firstToken.name,
        hasPrice: !!firstToken.price,
        hasVolume1Day: !!firstToken.volume1Day,
        hasPricePercentChange1Day: !!firstToken.pricePercentChange1Day,
        hasFullyDilutedValuation: !!firstToken.fullyDilutedValuation,
        priceValue: typeof firstToken.price === 'object' && firstToken.price !== null && 'value' in firstToken.price ? firstToken.price.value : firstToken.price,
        volume1DayValue: typeof firstToken.volume1Day === 'object' && firstToken.volume1Day !== null && 'value' in firstToken.volume1Day ? firstToken.volume1Day.value : firstToken.volume1Day,
      } : null,
    });

    // Proto → JSON：与前端 connect-query / service_pb 约定一致（connectRpcResponseToJson）
    const jsonResponse = connectRpcResponseToJson(response)
    // Add chainName to token/pool items (align with Trading API createSwappableToken)
    if (jsonResponse && typeof jsonResponse === 'object' && !Array.isArray(jsonResponse)) {
      enrichExploreStatsJson(jsonResponse as Record<string, unknown>)
    }

    // Log final response structure (only if jsonResponse is an object)
    if (jsonResponse && typeof jsonResponse === 'object' && !Array.isArray(jsonResponse)) {
      const responseObj = jsonResponse as Record<string, any>
      const actualTokenStatsCount = Array.isArray(responseObj.stats?.tokenStats) ? responseObj.stats.tokenStats.length : 0
      const firstTokenInResponse = actualTokenStatsCount > 0 ? responseObj.stats.tokenStats[0] : null

      // Use info level to ensure these logs are visible
      getLogger().info('ConnectRPC ExploreStats: Final JSON response structure', {
        hasStats: !!responseObj.stats,
        tokenStatsCount: actualTokenStatsCount,
        responseKeys: Object.keys(responseObj),
        statsKeys: responseObj.stats ? Object.keys(responseObj.stats) : [],
        firstTokenSample: firstTokenInResponse ? {
          chain: firstTokenInResponse.chain,
          address: firstTokenInResponse.address,
          symbol: firstTokenInResponse.symbol,
          name: firstTokenInResponse.name,
          hasPrice: !!firstTokenInResponse.price,
          hasVolume1Day: !!firstTokenInResponse.volume1Day,
          hasPricePercentChange1Day: !!firstTokenInResponse.pricePercentChange1Day,
          hasFullyDilutedValuation: !!firstTokenInResponse.fullyDilutedValuation,
          priceValue: firstTokenInResponse.price?.value,
          volume1DayValue: firstTokenInResponse.volume1Day?.value,
          pricePercentChange1DayValue: firstTokenInResponse.pricePercentChange1Day?.value,
        } : null,
      });

      // Also log a summary of all tokenStats fields if available
      if (actualTokenStatsCount > 0) {
        getLogger().info(`ConnectRPC ExploreStats: tokenStats array contains ${actualTokenStatsCount} tokens. First token structure:`,
          JSON.stringify(firstTokenInResponse, null, 2).substring(0, 500) // Limit output size
        );
      }
    }

    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC ExploreStats:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC GetPair endpoint
 *
 * @route GET/POST /v2/pools.v1.PoolsService/GetPair
 * @method getPair
 * @requestType GetPairRequest
 * @responseType GetPairResponse
 */
app.all('/v2/pools.v1.PoolsService/GetPair', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'GetPair', { isPoolsEndpoint: true })) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<GetPairRequest>>(req, 'GetPairRequest', { unwrapBody: false });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getPairService(requestData);
    const jsonResponse = connectRpcResponseToJson(response)
    // Add chainName (align with Trading API createSwappableToken)
    if (jsonResponse && typeof jsonResponse === 'object') {
      const r = jsonResponse as Record<string, unknown>
      if (typeof r.chainId === 'number') {
        (r as Record<string, string>).chainName = getChainDisplayName(r.chainId as number)
      }
      const pair = r.pair as Record<string, unknown> | undefined
      if (pair && typeof pair === 'object' && typeof pair.chainId === 'number') {
        (pair as Record<string, string>).chainName = getChainDisplayName(pair.chainId as number)
      }
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC GetPair:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC GetPool endpoint
 *
 * @route GET/POST /v2/pools.v1.PoolsService/GetPool
 * @method getPool
 * @requestType GetPoolRequest
 * @responseType GetPoolResponse
 */
app.all('/v2/pools.v1.PoolsService/GetPool', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'GetPool', { isPoolsEndpoint: true })) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<GetPoolRequest>>(req, 'GetPoolRequest', { unwrapBody: false });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getPoolService(requestData);
    const jsonResponse = connectRpcResponseToJson(response);
    if (jsonResponse && typeof jsonResponse === 'object') {
      const r = jsonResponse as Record<string, unknown>;
      if (typeof r.chainId === 'number') {
        (r as Record<string, string>).chainName = getChainDisplayName(r.chainId as number);
      }
      const pool = r.pool as Record<string, unknown> | undefined;
      if (pool && typeof pool === 'object' && typeof pool.chainId === 'number') {
        (pool as Record<string, string>).chainName = getChainDisplayName(pool.chainId as number);
      }
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC GetPool:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC ListPools endpoint
 *
 * @route GET/POST /v2/pools.v1.PoolsService/ListPools
 * @method listPools
 * @requestType ListPoolsRequest
 * @responseType ListPoolsResponse
 */
app.all('/v2/pools.v1.PoolsService/ListPools', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'ListPools', { isPoolsEndpoint: true })) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<ListPoolsRequest>>(req, 'ListPoolsRequest', { unwrapBody: false });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await listPoolsService(requestData);
    const jsonResponse = connectRpcResponseToJson(response)
    // Add chainName to each pool (align with Trading API createSwappableToken)
    if (jsonResponse && typeof jsonResponse === 'object') {
      const r = jsonResponse as Record<string, unknown>
      const pools = r.pools as Array<Record<string, unknown>> | undefined
      if (Array.isArray(pools)) {
        for (const pool of pools) {
          if (pool && typeof pool.chainId === 'number') {
            (pool as Record<string, string>).chainName = getChainDisplayName(pool.chainId as number)
          }
        }
      }
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC ListPools:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC GetRewards endpoint
 *
 * @route GET/POST /v2/pools.v1.PoolsService/GetRewards
 * @method getRewards
 * @requestType GetRewardsRequest
 * @responseType GetRewardsResponse
 */
app.all('/v2/pools.v1.PoolsService/GetRewards', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'GetRewards', { isPoolsEndpoint: true })) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<GetRewardsRequest>>(req, 'GetRewardsRequest', { unwrapBody: false });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getRewardsService(requestData);
    const jsonResponse = connectRpcResponseToJson(response)
    // Add chainName (align with Trading API createSwappableToken)
    if (jsonResponse && typeof jsonResponse === 'object') {
      const r = jsonResponse as Record<string, unknown>
      if (typeof r.chainId === 'number') {
        (r as Record<string, string>).chainName = getChainDisplayName(r.chainId as number)
      }
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC GetRewards:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC GetPosition endpoint
 *
 * @route GET/POST /v2/pools.v1.PoolsService/GetPosition
 * @method getPosition
 * @requestType GetPositionRequest
 * @responseType GetPositionResponse
 */
app.all('/v2/pools.v1.PoolsService/GetPosition', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'GetPosition', { isPoolsEndpoint: true })) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<GetPositionRequest>>(req, 'GetPositionRequest', { unwrapBody: false });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getPositionService(requestData);
    const jsonResponse: unknown = connectRpcResponseToJson(response)
    // Schema 内 Position 无顶层 owner/pairAddress；与 manifest / UI 对齐，从请求回显。
    if (jsonResponse && typeof jsonResponse === 'object') {
      const r = jsonResponse as Record<string, unknown>
      const pos = r.position as Record<string, unknown> | undefined
      if (pos && typeof pos.chainId === 'number') {
        (pos as Record<string, string>).chainName = getChainDisplayName(pos.chainId as number)
      }
      if (pos && typeof pos === 'object') {
        const rd = requestData as Record<string, unknown>
        const o = rd.owner
        const p = rd.pairAddress
        if (typeof o === 'string' && o.length > 0) {
          pos.owner = o
        }
        if (typeof p === 'string' && p.length > 0) {
          pos.pairAddress = p
        }
      }
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC GetPosition:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC ListPositions endpoint
 *
 * @route GET/POST /v2/pools.v1.PoolsService/ListPositions
 * @method listPositions
 * @requestType ListPositionsRequest
 * @responseType ListPositionsResponse
 */
app.all('/v2/pools.v1.PoolsService/ListPositions', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'ListPositions', { isPoolsEndpoint: true })) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<ListPositionsRequest>>(req, 'ListPositionsRequest', {
      unwrapBody: false,
    });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await listPositionsService(requestData);
    // Proto 序列化：与 backend proto/@uniswap/client-pools 一致，使用 toJson() 输出 JSON
    let jsonResponse: unknown = response
    if (typeof (response as { toJson?: () => unknown }).toJson === 'function') {
      jsonResponse = (response as { toJson: () => unknown }).toJson()
    }
    // Add chainName to each position (align with Trading API createSwappableToken)
    if (jsonResponse && typeof jsonResponse === 'object') {
      const r = jsonResponse as Record<string, unknown>
      const positions = r.positions as Array<Record<string, unknown>> | undefined
      if (Array.isArray(positions)) {
        for (const pos of positions) {
          if (pos && typeof pos.chainId === 'number') {
            (pos as Record<string, string>).chainName = getChainDisplayName(pos.chainId as number)
          }
        }
      }
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    // Handle MissingOwnerAddressError with proper HTTP status and error code
    if (error?.name === 'MissingOwnerAddressError' || error?.code === 'INVALID_ARGUMENT') {
      getLogger().debug('ConnectRPC ListPositions: Missing address (proto ListPositionsRequest.address)', {
        error: error.message,
      });
      return res.status(error.statusCode || 400).json({
        code: error.code || 'INVALID_ARGUMENT',
        message: error.message || 'Owner address is required. Please connect your wallet.',
      });
    }

    getLogger().error('Error in ConnectRPC ListPositions:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC ProtocolStats endpoint
 *
 * @route GET/POST /v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats
 * @method protocolStats
 * @requestType ProtocolStatsRequest
 * @responseType ProtocolStatsResponse
 */
app.all('/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'ProtocolStats')) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<ProtocolStatsRequest>>(req, 'ProtocolStatsRequest', {
      unwrapBody: false,
    });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;
    const configOverride = buildProtocolStatsConfigOverride(requestData as Record<string, unknown>);

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getProtocolStatsService(requestData, configOverride);
    // ProtocolStats 按「请求的 chainId」返回：单链时返回该链 TVL/成交量；ALL_NETWORKS 时返回聚合数据。
    // 在响应根级别加 chainId / chainName，便于前端按链区分显示（如 "Ethereum TVL" / "All Networks"）。
    const jsonResponse: unknown = connectRpcResponseToJson(response)
    if (jsonResponse && typeof jsonResponse === 'object' && !Array.isArray(jsonResponse)) {
      const r = jsonResponse as Record<string, unknown>
      const chainIdNorm = normalizeChainIdForRest(requestData?.chainId)
      r.chainId = chainIdNorm
      r.chainName = isAllNetworksRequest(chainIdNorm)
        ? 'All Networks'
        : getChainDisplayName(parseInt(chainIdNorm, 10))
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC ProtocolStats:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC SearchTokens endpoint
 *
 * @route GET/POST /v2/search.v1.SearchService/SearchTokens
 * @method searchTokens
 * @requestType SearchTokensRequest
 * @responseType SearchTokensResponse
 */
app.all('/v2/search.v1.SearchService/SearchTokens', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'SearchTokens')) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<SearchTokensRequest>>(req, 'SearchTokensRequest', {
      unwrapBody: false,
    });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await searchTokensService(requestData);
    const jsonResponse: unknown = connectRpcResponseToJson(response)
    // Add chainName to each token (align with Trading API createSwappableToken)
    if (jsonResponse && typeof jsonResponse === 'object' && !Array.isArray(jsonResponse)) {
      enrichSearchTokensJson(jsonResponse as Record<string, unknown>)
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC SearchTokens:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/**
 * ConnectRPC TokenRankings endpoint
 *
 * @route GET/POST /v2/uniswap.explore.v1.ExploreStatsService/TokenRankings
 * @method tokenRankings
 * @requestType TokenRankingsRequest
 * @responseType TokenRankingsResponse
 */
app.all('/v2/uniswap.explore.v1.ExploreStatsService/TokenRankings', async (req: express.Request, res: express.Response) => {
  try {
    if (await tryProxyOfficialConnectRpcResponse(req, res, 'TokenRankings')) {
      return
    }
    const parsed = parseConnectRpcRequest<Partial<TokenRankingsRequest>>(req, 'TokenRankingsRequest', {
      unwrapBody: false,
    });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;
    // requestData.chainId (string "1" | "137" | "ALL_NETWORKS") and optional limit flow to getTokenRankingsService; align with frontend useTokenRankingsQuery({ chainId: chainFilter?.toString() ?? ALL_NETWORKS_ARG })
    const configOverride = buildTokenRankingsConfigOverride(requestData as Record<string, unknown>);

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getTokenRankingsService(requestData, configOverride);

    const jsonResponse: unknown = connectRpcResponseToJson(response)
    if (jsonResponse && typeof jsonResponse === 'object' && !Array.isArray(jsonResponse)) {
      const obj = jsonResponse as Record<string, unknown>
      // Normalize: protobuf may output token_rankings (snake_case); frontend expects tokenRankings
      if (obj.token_rankings !== undefined && obj.tokenRankings === undefined) {
        obj.tokenRankings = obj.token_rankings
      }
      enrichTokenRankingsJson(obj)
    }
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC TokenRankings:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

/** KEEP: 须在 ConversionProxy 与 createConnectRpcProxyMiddleware 之前注册 */
registerEmbeddedWalletConnectForwardRoutes(app)

/**
 * ConnectRPC ConversionProxy endpoint
 *
 * @route GET/POST /v2/conversionproxy.v1.ConversionProxyService/Proxy
 * @method proxy
 * @requestType ProxyRequest
 * @responseType ProxyResponse
 */
app.all('/v2/conversionproxy.v1.ConversionProxyService/Proxy', async (req: express.Request, res: express.Response) => {
  try {
    const parsed = parseConnectRpcRequest<Partial<ProxyRequest>>(req, 'ProxyRequest', { unwrapBody: false });
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await conversionProxyService(requestData);

    const jsonResponse = connectRpcResponseToJson(response)
    return res.json(jsonResponse);
  } catch (error: any) {
    getLogger().error('Error in ConnectRPC ConversionProxy:', error);
    return res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

  getLogger().info(
    `Registered ConnectRPC v2 handlers (explore/pools/search/conversionproxy + EmbeddedWallet upstream forward + DataApi if mounted)`,
  );

  // Register proxy middleware for unhandled ConnectRPC v2 endpoints
  // This must be registered AFTER all specific endpoint handlers
  // Any /v2/* request that doesn't match a registered endpoint will be
  // proxied to the production Cloudflare Gateway
  const { createConnectRpcProxyMiddleware } = await import('./proxy.js')
  app.use('/v2', createConnectRpcProxyMiddleware())
  getLogger().info('ConnectRPC v2 proxy middleware registered (forwards unhandled endpoints to production)')
}
