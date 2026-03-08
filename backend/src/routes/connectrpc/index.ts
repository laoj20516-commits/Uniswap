/**
 * ConnectRPC v2 Endpoints
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file contains endpoint handlers generated from ConnectRPC service definitions
 * found in packages/uniswap/src/data/rest/*.ts files.
 *
 * To regenerate, run:
 *   yarn generate:connectrpc-endpoints
 *
 * ConnectRPC path format: /v2/{package}.{version}.{Service}/{Method}
 * Examples:
 *   - /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats
 *   - /v2/pools.v1.PoolsService/ListPositions
 */

import express from 'express';
import { logger } from '../../utils/logger.js';
import { parseConnectMessage } from '../../utils/validateConnectRpc.js';
import {
  getExploreStatsService,
  getPairService,
  getPositionService,
  getProtocolStatsService,
  getRewardsService,
  getTokenRankingsService,
  listPoolsService,
  listPositionsService,
  searchTokensService,
  conversionProxyService,
} from '../../services/connectrpcService.js';
import { validateExploreStatsResponseLightweight } from '../../services/exploreStatsValidation.js';
import type {
  ExploreStatsRequest,
  GetPairRequest,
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
import {
  loadTokenRankingsConfig,
  RankingType,
  CustomRankingType,
  CUSTOM_RANKING_TO_RANKING,
} from '../../services/config/tokenRankingsConfig.js';
import { loadProtocolStatsConfig } from '../../services/config/protocolStatsConfig.js';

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
    if (!p || typeof p !== 'object') continue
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
  if (!stats) return
  if (Array.isArray(stats.tokenStats)) enrichTokenStatsWithChainName(stats.tokenStats)
  if (Array.isArray(stats.poolStats)) enrichPoolStatsWithChainName(stats.poolStats)
  if (Array.isArray(stats.poolStatsV2)) enrichPoolStatsWithChainName(stats.poolStatsV2)
  if (Array.isArray(stats.poolStatsV3)) enrichPoolStatsWithChainName(stats.poolStatsV3)
  if (Array.isArray(stats.poolStatsV4)) enrichPoolStatsWithChainName(stats.poolStatsV4)
  const txStats = stats.transactionStats as Array<Record<string, unknown>> | undefined
  if (Array.isArray(txStats)) {
    for (const tx of txStats) {
      if (tx?.token0 && typeof tx.token0 === 'object') addChainNameToItem(tx.token0 as Record<string, unknown>)
      if (tx?.token1 && typeof tx.token1 === 'object') addChainNameToItem(tx.token1 as Record<string, unknown>)
    }
  }
  const topTokens = stats.topTokens as Record<string, unknown[]> | undefined
  if (topTokens && typeof topTokens === 'object') {
    for (const key of ['hourly', 'daily', 'weekly', 'monthly', 'yearly']) {
      const arr = topTokens[key]
      if (Array.isArray(arr)) enrichTokenStatsWithChainName(arr)
    }
  }
}

/** Enrich TokenRankings JSON: each list's tokens get chainName from chain. */
function enrichTokenRankingsJson(json: Record<string, unknown>): void {
  // Protobuf toJson() may output token_rankings (snake_case) or tokenRankings (camelCase)
  const tokenRankings = (json.tokenRankings ?? json.token_rankings) as Record<string, { tokens?: unknown[] }> | undefined
  if (!tokenRankings || typeof tokenRankings !== 'object') return
  for (const list of Object.values(tokenRankings)) {
    if (list?.tokens && Array.isArray(list.tokens)) {
      enrichTokenStatsWithChainName(list.tokens)
    }
  }
}

/** 从请求体读取可覆盖配置（与 tradingApi swappable_tokens 一致）：仅加入合法字段，未传则用 config 默认值 */
function parseBool(v: unknown): boolean | undefined {
  if (v === undefined || v === null) return undefined
  const s = String(v).trim().toLowerCase()
  if (['1', 'true', 'yes'].includes(s)) return true
  if (['0', 'false', 'no'].includes(s)) return false
  return undefined
}
function parseIntPositive(v: unknown): number | undefined {
  if (v === undefined || v === null) return undefined
  const n = typeof v === 'number' ? v : parseInt(String(v), 10)
  return Number.isInteger(n) && n > 0 ? n : undefined
}
function parseIntNonNegative(v: unknown): number | undefined {
  if (v === undefined || v === null) return undefined
  const n = typeof v === 'number' ? v : parseInt(String(v), 10)
  return Number.isInteger(n) && n >= 0 ? n : undefined
}

function parseFloatPositive(v: unknown): number | undefined {
  if (v === undefined || v === null) return undefined
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) && n > 0 ? n : undefined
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
  if (poolLimit != null) override.defaultPoolLimit = Math.min(poolLimit, effectiveMaxPool)
  if (maxPoolLimitReq != null) override.maxPoolLimit = Math.min(maxPoolLimitReq, base.maxPoolLimit)

  const maxTokenLimitReq = parseIntPositive(requestData.maxTokenLimit)
  const effectiveMaxToken = maxTokenLimitReq != null ? Math.min(maxTokenLimitReq, base.maxTokenLimit) : base.maxTokenLimit
  const tokenLimit = parseIntPositive(requestData.tokenLimit ?? requestData.defaultTokenLimit)
  if (tokenLimit != null) override.defaultTokenLimit = Math.min(tokenLimit, effectiveMaxToken)
  if (maxTokenLimitReq != null) override.maxTokenLimit = Math.min(maxTokenLimitReq, base.maxTokenLimit)

  const cache = parseBool(requestData.enableCache ?? requestData.cache)
  if (cache !== undefined) override.enableCache = cache
  const cacheTTL = parseIntNonNegative(requestData.cacheTTL)
  if (cacheTTL != null) override.cacheTTL = cacheTTL

  const enableValidation = parseBool(requestData.enableValidation)
  if (enableValidation !== undefined) override.enableValidation = enableValidation
  const enableDetailedLogging = parseBool(requestData.enableDetailedLogging)
  if (enableDetailedLogging !== undefined) override.enableDetailedLogging = enableDetailedLogging
  const sortPoolsByTvl = parseBool(requestData.sortPoolsByTvl)
  if (sortPoolsByTvl !== undefined) override.sortPoolsByTvl = sortPoolsByTvl
  const sortTokensByVolume = parseBool(requestData.sortTokensByVolume)
  if (sortTokensByVolume !== undefined) override.sortTokensByVolume = sortTokensByVolume
  const includeTokenStats = parseBool(requestData.includeTokenStats)
  if (includeTokenStats !== undefined) override.includeTokenStats = includeTokenStats
  const includePoolStats = parseBool(requestData.includePoolStats)
  if (includePoolStats !== undefined) override.includePoolStats = includePoolStats
  const filterTestnets = parseBool(requestData.filterTestnets)
  if (filterTestnets !== undefined) override.filterTestnets = filterTestnets
  const filterSpamTokens = parseBool(requestData.filterSpamTokens)
  if (filterSpamTokens !== undefined) override.filterSpamTokens = filterSpamTokens
  const includePriceHistory = parseBool(requestData.includePriceHistory)
  if (includePriceHistory !== undefined) override.includePriceHistory = includePriceHistory
  const fetchPriceHistoryFromGraphQL = parseBool(requestData.fetchPriceHistoryFromGraphQL)
  if (fetchPriceHistoryFromGraphQL !== undefined) override.fetchPriceHistoryFromGraphQL = fetchPriceHistoryFromGraphQL
  const includeMultiPeriodVolume = parseBool(requestData.includeMultiPeriodVolume)
  if (includeMultiPeriodVolume !== undefined) override.includeMultiPeriodVolume = includeMultiPeriodVolume
  const includeBoostedApr = parseBool(requestData.includeBoostedApr)
  if (includeBoostedApr !== undefined) override.includeBoostedApr = includeBoostedApr
  return override
}

/** 从请求体读取所有可覆盖配置，未传的字段使用 config 默认值 */
function buildProtocolStatsConfigOverride(
  requestData: Record<string, unknown>
): Partial<import('../../services/config/protocolStatsConfig.js').ProtocolStatsConfig> {
  const override: Partial<import('../../services/config/protocolStatsConfig.js').ProtocolStatsConfig> = {}
  const cache = parseBool(requestData.enableCache ?? requestData.cache)
  if (cache !== undefined) override.enableCache = cache
  const cacheTTL = parseIntNonNegative(requestData.cacheTTL)
  if (cacheTTL != null) override.cacheTTL = cacheTTL
  const enableValidation = parseBool(requestData.enableValidation)
  if (enableValidation !== undefined) override.enableValidation = enableValidation
  const enableDetailedLogging = parseBool(requestData.enableDetailedLogging)
  if (enableDetailedLogging !== undefined) override.enableDetailedLogging = enableDetailedLogging
  const maxSafeTvl = parseFloatPositive(requestData.maxSafeTvlValue)
  if (maxSafeTvl != null) override.maxSafeTvlValue = maxSafeTvl
  const maxSafeVol = parseFloatPositive(requestData.maxSafeVolumeValue)
  if (maxSafeVol != null) override.maxSafeVolumeValue = maxSafeVol
  const useHistorical = parseBool(requestData.useHistoricalData)
  if (useHistorical !== undefined) override.useHistoricalData = useHistorical
  const historicalTolerance = parseIntNonNegative(requestData.historicalDataTolerance)
  if (historicalTolerance != null) override.historicalDataTolerance = historicalTolerance
  const filterTestnets = parseBool(requestData.filterTestnets)
  if (filterTestnets !== undefined) override.filterTestnets = filterTestnets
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
  if (limit != null) override.defaultLimit = Math.min(limit, effectiveMax)
  if (maxLimitParam != null) override.maxLimit = Math.min(maxLimitParam, base.maxLimit)
  const cache = parseBool(requestData.enableCache ?? requestData.cache)
  if (cache !== undefined) override.enableCache = cache
  const cacheTTL = parseIntNonNegative(requestData.cacheTTL)
  if (cacheTTL != null) override.cacheTTL = cacheTTL
  const enableDetailedLogging = parseBool(requestData.enableDetailedLogging)
  if (enableDetailedLogging !== undefined) override.enableDetailedLogging = enableDetailedLogging
  // supportedRankingTypes: 请求体为字符串数组时，接受 RankingType 与前端 CustomRankingType，并映射为 RankingType
  const validRankingTypes = new Set<string>(Object.values(RankingType))
  const validCustomTypes = new Set<string>(Object.values(CustomRankingType))
  const reqTypes = requestData.supportedRankingTypes
  if (Array.isArray(reqTypes) && reqTypes.length > 0) {
    const seen = new Set<RankingType>()
    const normalized: RankingType[] = []
    for (const r of reqTypes) {
      if (typeof r !== 'string') continue
      const s = String(r).trim().toUpperCase()
      let ranking: RankingType | undefined
      if (validRankingTypes.has(s)) ranking = s as RankingType
      else if (validCustomTypes.has(s)) ranking = CUSTOM_RANKING_TO_RANKING[s]
      if (ranking && !seen.has(ranking)) {
        seen.add(ranking)
        normalized.push(ranking)
      }
    }
    if (normalized.length > 0) override.supportedRankingTypes = normalized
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
  if (!Array.isArray(tokens)) return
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
    logger.info('ConnectRPC ExploreStats request received', {
      method: req.method,
      url: req.url,
      query: req.query,
      body: req.body,
    });

    // ConnectRPC 使用查询参数传递消息（JSON 编码）或 POST body；统一用 validateConnectRpc 解析
    const parsed = parseConnectMessage<PartialMessageCompat<ExploreStatsRequest>>(
      req.query.message as string | undefined,
      req.body,
      'ExploreStatsRequest'
    );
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
    logger.debug('ConnectRPC ExploreStats: Calling getExploreStatsService', { requestData });
    const response = await getExploreStatsService(requestData, configOverride);

    // Validate response (lightweight validation for production)
    const validation = validateExploreStatsResponseLightweight(response as any)
    if (!validation.valid) {
      logger.warn('ConnectRPC ExploreStats: Response validation failed', {
        error: validation.error,
      })
    }

    // Log detailed response information
    const tokenStatsCount = response.stats?.tokenStats?.length || 0
    const firstToken = tokenStatsCount > 0 ? (response.stats?.tokenStats?.[0] as LocalTokenData) : null

    logger.info('ConnectRPC ExploreStats: Service call successful', {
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

    // Convert protobuf object to JSON for ConnectRPC JSON encoding
    // Protobuf objects have toJson() method that converts to JSON format
    // If response is already a plain object (fallback case), use it directly
    const jsonResponse = typeof response.toJson === 'function' ? response.toJson() : response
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
      logger.info('ConnectRPC ExploreStats: Final JSON response structure', {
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
        logger.info(`ConnectRPC ExploreStats: tokenStats array contains ${actualTokenStatsCount} tokens. First token structure:`,
          JSON.stringify(firstTokenInResponse, null, 2).substring(0, 500) // Limit output size
        );
      }
    }

    res.json(jsonResponse);
  } catch (error: any) {
    logger.error('Error in ConnectRPC ExploreStats:', error);
    res.status(500).json({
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
    const parsed = parseConnectMessage<Partial<GetPairRequest>>(
      req.query.message as string | undefined,
      req.body,
      'GetPairRequest'
    );
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getPairService(requestData);
    // Add chainName (align with Trading API createSwappableToken)
    if (response && typeof response === 'object') {
      const r = response as unknown as Record<string, unknown>
      if (typeof r.chainId === 'number') {
        (r as Record<string, string>).chainName = getChainDisplayName(r.chainId as number)
      }
      const pair = r.pair as Record<string, unknown> | undefined
      if (pair && typeof pair === 'object' && typeof pair.chainId === 'number') {
        (pair as Record<string, string>).chainName = getChainDisplayName(pair.chainId as number)
      }
    }
    res.json(response);
  } catch (error: any) {
    logger.error('Error in ConnectRPC GetPair:', error);
    res.status(500).json({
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
    const parsed = parseConnectMessage<Partial<ListPoolsRequest>>(
      req.query.message as string | undefined,
      req.body,
      'ListPoolsRequest'
    );
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await listPoolsService(requestData);
    // Add chainName to each pool (align with Trading API createSwappableToken)
    if (response && typeof response === 'object') {
      const r = response as unknown as Record<string, unknown>
      const pools = r.pools as Array<Record<string, unknown>> | undefined
      if (Array.isArray(pools)) {
        for (const pool of pools) {
          if (pool && typeof pool.chainId === 'number') {
            (pool as Record<string, string>).chainName = getChainDisplayName(pool.chainId as number)
          }
        }
      }
    }
    res.json(response);
  } catch (error: any) {
    logger.error('Error in ConnectRPC ListPools:', error);
    res.status(500).json({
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
    const parsed = parseConnectMessage<Partial<GetRewardsRequest>>(
      req.query.message as string | undefined,
      req.body,
      'GetRewardsRequest'
    );
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getRewardsService(requestData);
    // Add chainName (align with Trading API createSwappableToken)
    if (response && typeof response === 'object') {
      const r = response as unknown as Record<string, unknown>
      if (typeof r.chainId === 'number') {
        (r as Record<string, string>).chainName = getChainDisplayName(r.chainId as number)
      }
    }
    res.json(response);
  } catch (error: any) {
    logger.error('Error in ConnectRPC GetRewards:', error);
    res.status(500).json({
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
    const parsed = parseConnectMessage<Partial<GetPositionRequest>>(
      req.query.message as string | undefined,
      req.body,
      'GetPositionRequest'
    );
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getPositionService(requestData);
    // Proto 序列化：与 backend proto/@uniswap/client-pools 一致，使用 toJson() 输出 JSON
    let jsonResponse: unknown = response
    if (typeof (response as { toJson?: () => unknown }).toJson === 'function') {
      jsonResponse = (response as { toJson: () => unknown }).toJson()
    }
    // Add chainName to nested position (GetPositionResponse.position 有 chainId)
    if (jsonResponse && typeof jsonResponse === 'object') {
      const r = jsonResponse as Record<string, unknown>
      const pos = r.position as Record<string, unknown> | undefined
      if (pos && typeof pos.chainId === 'number') {
        (pos as Record<string, string>).chainName = getChainDisplayName(pos.chainId as number)
      }
    }
    res.json(jsonResponse);
  } catch (error: any) {
    logger.error('Error in ConnectRPC GetPosition:', error);
    res.status(500).json({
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
    const parsed = parseConnectMessage<Partial<ListPositionsRequest>>(
      req.query.message as string | undefined,
      req.body,
      'ListPositionsRequest'
    );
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
    res.json(jsonResponse);
  } catch (error: any) {
    // Handle MissingOwnerAddressError with proper HTTP status and error code
    if (error?.name === 'MissingOwnerAddressError' || error?.code === 'INVALID_ARGUMENT') {
      logger.debug('ConnectRPC ListPositions: Missing address (proto ListPositionsRequest.address)', {
        error: error.message,
      });
      res.status(error.statusCode || 400).json({
        code: error.code || 'INVALID_ARGUMENT',
        message: error.message || 'Owner address is required. Please connect your wallet.',
      });
      return;
    }

    logger.error('Error in ConnectRPC ListPositions:', error);
    res.status(500).json({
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
    const parsed = parseConnectMessage<Partial<ProtocolStatsRequest>>(
      req.query.message as string | undefined,
      req.body,
      'ProtocolStatsRequest'
    );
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
    let jsonResponse: unknown = response
    if (typeof (response as { toJson?: () => unknown }).toJson === 'function') {
      jsonResponse = (response as { toJson: () => unknown }).toJson()
    }
    if (jsonResponse && typeof jsonResponse === 'object' && !Array.isArray(jsonResponse)) {
      const r = jsonResponse as Record<string, unknown>
      const chainIdNorm = normalizeChainIdForRest(requestData?.chainId)
      r.chainId = chainIdNorm
      r.chainName = isAllNetworksRequest(chainIdNorm)
        ? 'All Networks'
        : getChainDisplayName(parseInt(chainIdNorm, 10))
    }
    res.json(jsonResponse);
  } catch (error: any) {
    logger.error('Error in ConnectRPC ProtocolStats:', error);
    res.status(500).json({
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
    const parsed = parseConnectMessage<Partial<SearchTokensRequest>>(
      req.query.message as string | undefined,
      req.body,
      'SearchTokensRequest'
    );
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await searchTokensService(requestData);
    // Add chainName to each token (align with Trading API createSwappableToken)
    let jsonResponse: unknown = response
    if (typeof (response as { toJson?: () => unknown }).toJson === 'function') {
      jsonResponse = (response as { toJson: () => unknown }).toJson()
    }
    if (jsonResponse && typeof jsonResponse === 'object' && !Array.isArray(jsonResponse)) {
      enrichSearchTokensJson(jsonResponse as Record<string, unknown>)
    }
    res.json(jsonResponse);
  } catch (error: any) {
    logger.error('Error in ConnectRPC SearchTokens:', error);
    res.status(500).json({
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
    const parsed = parseConnectMessage<Partial<TokenRankingsRequest>>(
      req.query.message as string | undefined,
      req.body,
      'TokenRankingsRequest'
    );
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;
    // requestData.chainId (string "1" | "137" | "ALL_NETWORKS") and optional limit flow to getTokenRankingsService; align with frontend useTokenRankingsQuery({ chainId: chainFilter?.toString() ?? ALL_NETWORKS_ARG })
    const configOverride = buildTokenRankingsConfigOverride(requestData as Record<string, unknown>);

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await getTokenRankingsService(requestData, configOverride);

    // Convert protobuf object to JSON for ConnectRPC JSON encoding
    // ConnectRPC protobuf objects have toJson() method that converts to JSON format
    // If response is already a plain object (fallback case), use it directly
    let jsonResponse = typeof response.toJson === 'function' ? response.toJson() : response
    if (jsonResponse && typeof jsonResponse === 'object' && !Array.isArray(jsonResponse)) {
      const obj = jsonResponse as Record<string, unknown>
      // Normalize: protobuf may output token_rankings (snake_case); frontend expects tokenRankings
      if (obj.token_rankings !== undefined && obj.tokenRankings === undefined) {
        obj.tokenRankings = obj.token_rankings
      }
      enrichTokenRankingsJson(obj)
    }
    res.json(jsonResponse);
  } catch (error: any) {
    logger.error('Error in ConnectRPC TokenRankings:', error);
    res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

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
    const parsed = parseConnectMessage<Partial<ProxyRequest>>(
      req.query.message as string | undefined,
      req.body,
      'ProxyRequest'
    );
    if (!parsed.success) {
      return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
    }
    const requestData = parsed.data;

    res.setHeader('Content-Type', 'application/json');
    setNoCacheHeaders(res);

    const response = await conversionProxyService(requestData);

    // Convert protobuf object to JSON for ConnectRPC JSON encoding
    // ConnectRPC protobuf objects have toJson() method that converts to JSON format
    // If response is already a plain object (fallback case), use it directly
    const jsonResponse = typeof response.toJson === 'function' ? response.toJson() : response
    res.json(jsonResponse);
  } catch (error: any) {
    logger.error('Error in ConnectRPC ConversionProxy:', error);
    res.status(500).json({
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : 'Internal server error',
    });
  }
});

  logger.info(`Registered 10 ConnectRPC v2 endpoint(s)`);

  // Register proxy middleware for unhandled ConnectRPC v2 endpoints
  // This must be registered AFTER all specific endpoint handlers
  // Any /v2/* request that doesn't match a registered endpoint will be
  // proxied to the production Cloudflare Gateway
  const { createConnectRpcProxyMiddleware } = await import('./proxy.js')
  app.use('/v2', createConnectRpcProxyMiddleware())
  logger.info('ConnectRPC v2 proxy middleware registered (forwards unhandled endpoints to production)')
}
