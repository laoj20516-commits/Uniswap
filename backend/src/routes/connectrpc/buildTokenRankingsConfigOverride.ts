import {
  CUSTOM_RANKING_TO_RANKING,
  CustomRankingType,
  loadTokenRankingsConfig,
  RankingType,
  type TokenRankingsConfig,
} from '../../services/config/tokenRankingsConfig.js'
import { parseBool, parseIntNonNegative, parseIntPositive } from './requestBodyParsers.js'

/** 从请求体读取所有可覆盖配置，未传的字段使用 config 默认值 */
export function buildTokenRankingsConfigOverride(
  requestData: Record<string, unknown>
): Partial<TokenRankingsConfig> {
  const base = loadTokenRankingsConfig()
  const override: Partial<TokenRankingsConfig> = {}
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
  // supportedRankingTypes: 接受 RankingType 与 CustomRankingType 字符串，后者经 CUSTOM_RANKING_TO_RANKING 归为 RankingType（TRENDING → VOLUME）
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
