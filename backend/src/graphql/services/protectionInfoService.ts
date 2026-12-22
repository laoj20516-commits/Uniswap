/**
 * ProtectionInfo Service
 *
 * Fetches token protection information (security analysis, attack types, fees)
 * from multiple sources and transforms SafetyLevel into ProtectionInfo format.
 * Supports external API (Blockaid, Token Sniffer) for security result/verdict.
 * Combines: external API + getTokenProject + on-chain analysis (analyzeOnChain).
 * When tokenMetadata.symbol/name are missing, complements from getTokenInfoOnChain.
 *
 * @see {@link ./localDataService.ts} tokenlist/合并项 = 元数据；本服务 TVL/volume 等多来自传入 metadata / 链上 / fee，非列表行情序列
 */

import axios from 'axios'
import { getTokenProject, type TokenProject } from '../../utils/getTokenProject.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId } from '../client.js'
// Import types and enums from frontend generated types for consistency
import type { BlockaidFees, Chain, ProtectionInfo, SafetyLevel } from '../../types/graphql.js'
// Import enums as values (not types) so they can be used at runtime
import type { Maybe } from '../../constants/chainAddresses.js'
import { mapNativePlaceholderToAddress } from '../../constants/chainAddresses.js'
import { loadTrmConfig } from '../../routes/tradingApi/config/trmConfig.js'
import {
  analyzeOnChain,
  getTokenInfoOnChain,
  SuspiciousPattern,
} from '../../routes/tradingApi/services/onChainAnalysis.js'
import { getCurrentTimestamp, TIME_INTERVALS } from '../../services/time-helpers/index.js'
import type { Chain as CoreChain } from '../../types/chain.js'
import {
  Chain as ChainEnum,
  ProtectionAttackType,
  ProtectionResult,
  SafetyLevel as SafetyLevelEnum,
} from '../../types/graphql.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync } from '../utils/CacheTTL.js'
import { isValidAddress } from '../utils/validation.js'
import { isSolanaChain } from './chainService.js'
import { getTokenFeeData } from './feeDataService.js'
import { getLocalProtectionInfo } from './localDataService.js'
import {
  buildProtectionInfoFromLocalSources,
  isLocalProtectionClosedLoopEnabled,
} from './protectionInfoLocalBuilder.js'
// Cache configuration
/** 当 getTokenProject 超时时，仍缓存 on-chain + fee 结果，使用较短 TTL 便于稍后重试拿到完整数据 */
const PROTECTION_TIMEOUT_FALLBACK_TTL_MS = TIME_INTERVALS.MINUTE // 1 分钟
const protectionCache = new Map<
  string,
  { data: ProtectionInfo; timestamp: number; ttlMs?: number }
>()

// External API configuration for protection/security result
const PROTECTION_EXTERNAL_API_ENABLED = process.env.PROTECTION_EXTERNAL_API_ENABLED !== 'false'
const PROTECTION_EXTERNAL_API_TIMEOUT = parseInt(
  process.env.PROTECTION_EXTERNAL_API_TIMEOUT || '5000',
  10,
)

/** Expected response shape from external protection API */
interface ExternalProtectionApiResponse {
  result?: string
  verdict?: string
  securityLevel?: string
  safetyLevel?: string
  isSpam?: boolean
  attackTypes?: string[]
  [key: string]: unknown
}

/**
 * Fetch protection result from external API (Blockaid, Token Sniffer, etc.)
 * API should return { result?, verdict?, securityLevel?, safetyLevel?, isSpam?, attackTypes? }
 */
async function fetchProtectionFromExternalAPI(
  chain: Chain,
  tokenAddress: string,
): Promise<{ result: ProtectionResult; attackTypes?: string[] } | null> {
  if (!PROTECTION_EXTERNAL_API_ENABLED) {
    return null
  }

  const url = process.env.PROTECTION_EXTERNAL_API_URL
  if (!url || !url.trim()) {
    return null
  }

  try {
    const chainId = getChainId(chain)
    const addressForApi = isSolanaChain(chain) ? tokenAddress : tokenAddress.toLowerCase()

    const response = await axios.get<ExternalProtectionApiResponse>(url, {
      params: { chain: chainId, token: addressForApi, address: addressForApi },
      headers: {
        ...(process.env.PROTECTION_EXTERNAL_API_KEY && {
          Authorization: `Bearer ${process.env.PROTECTION_EXTERNAL_API_KEY}`,
        }),
        'Content-Type': 'application/json',
      },
      timeout: Math.min(PROTECTION_EXTERNAL_API_TIMEOUT, 10000),
      validateStatus: (status) => status >= 200 && status < 500,
    })

    if (response.status !== 200 || !response.data) {
      return null
    }

    const data = response.data as ExternalProtectionApiResponse
    const rawResult = (data.result ??
      data.verdict ??
      data.securityLevel ??
      data.safetyLevel ??
      data.riskLevel) as string | number | null | undefined
    const isSpam = data.isSpam === true

    const result = mapExternalResultToProtectionResult(rawResult, isSpam)

    getLogger().debug(`ProtectionInfo: External API result for ${chain}:${addressForApi}`, {
      rawResult,
      mappedResult: result,
    })

    return {
      result,
      attackTypes: Array.isArray(data.attackTypes) ? data.attackTypes : undefined,
    }
  } catch (error) {
    getLogger().debug(`ProtectionInfo: External API fetch failed for ${chain}:${tokenAddress}`, {
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

// Use types from types.ts to avoid duplication
// Note: ProtectionInfo and BlockaidFees are defined in types.ts
// We need to map between the schema format (transfer, buy, sell) and the extended type format

/**
 * Convert SafetyLevel from external API (number) to types/graphql (string enum)
 */
function convertSafetyLevel(safetyLevel: number | string | SafetyLevel | unknown): SafetyLevel {
  // Handle both number enum (from graphql/types.ts) and string enum (from types/graphql.ts)
  if (typeof safetyLevel === 'number') {
    // Convert from number enum to string enum
    switch (safetyLevel) {
      case 0: // VERIFIED
        return SafetyLevelEnum.Verified
      case 1: // MEDIUM_WARNING
        return SafetyLevelEnum.MediumWarning
      case 2: // STRONG_WARNING
        return SafetyLevelEnum.StrongWarning
      case 3: // BLOCKED
        return SafetyLevelEnum.Blocked
      default:
        return SafetyLevelEnum.Verified
    }
  }
  // If already a string enum value, return as-is
  if (
    typeof safetyLevel === 'string' &&
    Object.values(SafetyLevelEnum).includes(safetyLevel as SafetyLevel)
  ) {
    return safetyLevel as SafetyLevel
  }
  // Default fallback
  return SafetyLevelEnum.Verified
}

/**
 * Map external API security result/verdict to ProtectionResult
 *
 * Supports multiple external formats:
 * - Direct ProtectionResult: UNKNOWN, MALICIOUS, BENIGN, SPAM, WARNING
 * - Blockaid-style verdict: Severe, High-Risk, High, Medium, Low
 * - SafetyLevel-style: VERIFIED, BLOCKED, STRONG_WARNING, MEDIUM_WARNING
 * - Token Sniffer / other: safe, risky, malicious, spam, unknown
 *
 * @param raw - Raw value from external API (result, verdict, securityLevel, etc.)
 * @param isSpam - Optional override: if true, always returns SPAM
 * @returns ProtectionResult enum value
 */
export function mapExternalResultToProtectionResult(
  raw: string | number | null | undefined,
  isSpam?: boolean,
): ProtectionResult {
  if (isSpam === true) {
    return ProtectionResult.Spam
  }

  if (raw == null || raw === '') {
    return ProtectionResult.Unknown
  }

  const str = String(raw).trim().toUpperCase()

  // Direct ProtectionResult match (case-insensitive)
  const validResults = ['UNKNOWN', 'MALICIOUS', 'BENIGN', 'SPAM', 'WARNING'] as const
  if (validResults.includes(str as (typeof validResults)[number])) {
    return str as ProtectionResult
  }

  // Blockaid-style verdict: Severe, High-Risk, High, Medium, Low
  const blockaidMap: Record<string, ProtectionResult> = {
    SEVERE: ProtectionResult.Malicious,
    'HIGH-RISK': ProtectionResult.Warning,
    HIGH: ProtectionResult.Warning,
    MEDIUM: ProtectionResult.Warning,
    LOW: ProtectionResult.Benign,
  }
  if (blockaidMap[str]) {
    return blockaidMap[str]
  }

  // SafetyLevel-style (Uniswap/Token list)
  const safetyLevelMap: Record<string, ProtectionResult> = {
    BLOCKED: ProtectionResult.Malicious,
    STRONG_WARNING: ProtectionResult.Warning,
    MEDIUM_WARNING: ProtectionResult.Warning,
    VERIFIED: ProtectionResult.Benign,
  }
  if (safetyLevelMap[str]) {
    return safetyLevelMap[str]
  }

  // Common aliases (Token Sniffer, etc.)
  const aliasMap: Record<string, ProtectionResult> = {
    SAFE: ProtectionResult.Benign,
    RISKY: ProtectionResult.Warning,
    DANGEROUS: ProtectionResult.Malicious,
    MALICIOUS: ProtectionResult.Malicious,
    SPAM: ProtectionResult.Spam,
    PHISHING: ProtectionResult.Malicious,
    HONEYPOT: ProtectionResult.Malicious,
    RUGPULL: ProtectionResult.Malicious,
  }
  if (aliasMap[str]) {
    return aliasMap[str]
  }

  return ProtectionResult.Unknown
}

/** Valid ProtectionAttackType values (uppercase) */
const VALID_ATTACK_TYPES = new Set(Object.values(ProtectionAttackType) as string[])

/**
 * Map external attack type strings to ProtectionAttackType[]
 * Filters and normalizes to valid enum values
 */
function mapExternalAttackTypes(raw: string[] | null | undefined): ProtectionAttackType[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return []
  }
  return raw
    .map((s) => String(s).trim().toUpperCase().replace(/-/g, '_'))
    .filter((s) => VALID_ATTACK_TYPES.has(s))
    .slice(0, 10) as ProtectionAttackType[] // Limit to avoid abuse
}

/**
 * Map on-chain SuspiciousPattern to ProtectionAttackType for ProtectionInfo
 */
function mapSuspiciousPatternsToAttackTypes(suspiciousPatterns: string[]): ProtectionAttackType[] {
  if (!Array.isArray(suspiciousPatterns) || suspiciousPatterns.length === 0) {
    return []
  }
  const out: ProtectionAttackType[] = []
  for (const p of suspiciousPatterns) {
    const s = String(p).trim().toUpperCase()
    switch (s) {
      case SuspiciousPattern.RUG_PULL_PATTERNS:
        out.push(ProtectionAttackType.Rugpull)
        break
      case SuspiciousPattern.PHISHING_PATTERNS:
        out.push(ProtectionAttackType.Impersonator)
        break
      case SuspiciousPattern.SCAM_CONTRACT:
      case SuspiciousPattern.MIXING_SERVICE:
        out.push(ProtectionAttackType.KnownMalicious)
        break
      case SuspiciousPattern.UNUSUAL_TOKEN_TRANSFERS:
        out.push(ProtectionAttackType.Honeypot)
        break
      case SuspiciousPattern.HIGH_FREQUENCY_SMALL_TXS:
        out.push(ProtectionAttackType.AirdropPattern)
        break
      case SuspiciousPattern.FLASH_LOAN_PATTERNS:
        out.push(ProtectionAttackType.DynamicAnalysis)
        break
      default:
        if (VALID_ATTACK_TYPES.has(s)) {
          out.push(s as ProtectionAttackType)
        } else {
          out.push(ProtectionAttackType.Unknown)
        }
    }
  }
  return [...new Set(out)].slice(0, 10)
}

/**
 * Map SafetyLevel to ProtectionResult
 */
function mapSafetyLevelToProtectionResult(
  safetyLevel: number | string | SafetyLevel | unknown,
  isSpam: boolean,
): ProtectionResult {
  if (isSpam) {
    return ProtectionResult.Spam
  }

  // Convert safetyLevel to the expected type
  const convertedLevel = convertSafetyLevel(safetyLevel)

  switch (convertedLevel) {
    case SafetyLevelEnum.Blocked:
      return ProtectionResult.Malicious
    case SafetyLevelEnum.StrongWarning:
      return ProtectionResult.Warning
    case SafetyLevelEnum.MediumWarning:
      return ProtectionResult.Warning
    case SafetyLevelEnum.Verified:
      return ProtectionResult.Benign
    default:
      return ProtectionResult.Unknown
  }
}

/**
 * Validate and sanitize token symbol/name for impersonator detection
 */
function sanitizeTokenString(str: Maybe<string>): string {
  if (!str || typeof str !== 'string') {
    return ''
  }
  // Remove null bytes and control characters, trim whitespace
  // eslint-disable-next-line no-control-regex -- 有意过滤不可见控制字符
  return str.replace(/[\x00-\x1F\x7F]/g, '').trim()
}

/**
 * Check if a token symbol/name might be an impersonator
 * Simple heuristic: check for common impersonation patterns
 */
function isPotentialImpersonator(symbol?: string, name?: string): boolean {
  const symbolSanitized = sanitizeTokenString(symbol)
  const nameSanitized = sanitizeTokenString(name)

  if (!symbolSanitized && !nameSanitized) {
    return false
  }

  const symbolLower = symbolSanitized.toLowerCase()
  const nameLower = nameSanitized.toLowerCase()

  // Known legitimate tokens (case-insensitive check for common impersonation targets)
  const knownLegitimateSymbols = new Set(['usdt', 'usdc', 'dai', 'weth', 'wbtc', 'eth', 'btc'])
  const knownLegitimateNames = new Set([
    'tether usd',
    'usd coin',
    'dai stablecoin',
    'wrapped ether',
    'wrapped bitcoin',
    'ethereum',
    'bitcoin',
  ])

  // Check if symbol matches a known token but name doesn't match exactly
  if (symbolLower && knownLegitimateSymbols.has(symbolLower)) {
    // If symbol matches but name doesn't match, it might be an impersonator
    if (nameLower && !knownLegitimateNames.has(nameLower)) {
      // Check for variations that might indicate impersonation
      const suspiciousPatterns = [
        /\s*test\s*/i,
        /\s*fake\s*/i,
        /\s*scam\s*/i,
        /\s*new\s*/i,
        /\d+$/, // Ends with numbers (e.g., "USDT2", "USDC3")
        /^v\d+/, // Starts with version number
        /\(.*\)/, // Contains parentheses (e.g., "USDT (FAKE)")
      ]
      if (
        suspiciousPatterns.some((pattern) => pattern.test(nameLower) || pattern.test(symbolLower))
      ) {
        return true
      }

      // Check for similar but not identical names (basic Levenshtein-like check)
      // If symbol matches but name is significantly different, flag as suspicious
      const exactMatches = Array.from(knownLegitimateNames).some((legitName) => {
        return (
          nameLower === legitName || nameLower.includes(legitName) || legitName.includes(nameLower)
        )
      })
      if (!exactMatches && nameLower.length > 0) {
        // Additional check: if name contains the symbol but is clearly different
        if (nameLower.includes(symbolLower) && nameLower !== symbolLower) {
          // Check for suspicious additions
          const suspiciousAdditions = ['token', 'coin', 'new', 'official', 'real', 'original']
          if (suspiciousAdditions.some((addition) => nameLower.includes(addition))) {
            return true
          }
        }
      }
    }
  }

  // Check for unicode lookalike characters (basic check)
  // This is a simplified check - real impersonator detection would be more sophisticated
  const hasSuspiciousUnicode = /[\u200B-\u200D\uFEFF\u00A0\u202A-\u202E\u2060-\u206F]/.test(
    symbolSanitized + nameSanitized,
  )

  // Check for homoglyph attacks (similar-looking characters)
  // Basic check for common homoglyphs
  const homoglyphPattern = /[Α-Ωα-ω]|[\u0400-\u04FF]/ // Greek and Cyrillic characters that look like Latin
  const hasHomoglyphs = homoglyphPattern.test(symbolSanitized + nameSanitized)

  return hasSuspiciousUnicode || hasHomoglyphs
}

/**
 * Infer attack types based on safety level and token metadata
 */
function inferAttackTypes(
  safetyLevel: SafetyLevel,
  isSpam: boolean,
  tokenMetadata?: {
    totalValueLockedUSD?: string
    volumeUSD?: string
    symbol?: string
    name?: string
  },
): ProtectionAttackType[] {
  const attackTypes: ProtectionAttackType[] = []

  // Convert safetyLevel once at the beginning
  const convertedLevel = convertSafetyLevel(safetyLevel)

  if (convertedLevel === SafetyLevelEnum.Blocked) {
    // For blocked tokens, assume they are known malicious
    attackTypes.push(ProtectionAttackType.KnownMalicious)
  }

  if (isSpam) {
    // Spam tokens often have metadata issues
    attackTypes.push(ProtectionAttackType.Metadata)
    // Spam tokens may have airdrop patterns
    attackTypes.push(ProtectionAttackType.AirdropPattern)
  }

  // Check for impersonator tokens using symbol and name
  if (isPotentialImpersonator(tokenMetadata?.symbol, tokenMetadata?.name)) {
    attackTypes.push(ProtectionAttackType.Impersonator)
    // Impersonators often also have metadata issues
    if (!attackTypes.includes(ProtectionAttackType.Metadata)) {
      attackTypes.push(ProtectionAttackType.Metadata)
    }
  }

  if (
    convertedLevel === SafetyLevelEnum.StrongWarning ||
    convertedLevel === SafetyLevelEnum.MediumWarning
  ) {
    // Check for suspicious patterns
    const tvl = tokenMetadata?.totalValueLockedUSD
      ? parseFloat(tokenMetadata.totalValueLockedUSD)
      : 0
    const volume = tokenMetadata?.volumeUSD ? parseFloat(tokenMetadata.volumeUSD) : 0

    // Validate numeric values are reasonable
    if (isNaN(tvl) || tvl < 0 || !isFinite(tvl)) {
      getLogger().debug('ProtectionInfo: Invalid TVL value detected', {
        tvl: tokenMetadata?.totalValueLockedUSD,
      })
    }
    if (isNaN(volume) || volume < 0 || !isFinite(volume)) {
      getLogger().debug('ProtectionInfo: Invalid volume value detected', {
        volume: tokenMetadata?.volumeUSD,
      })
    }

    const validTvl = isNaN(tvl) || tvl < 0 || !isFinite(tvl) ? 0 : tvl
    const validVolume = isNaN(volume) || volume < 0 || !isFinite(volume) ? 0 : volume

    // Low TVL but high volume might indicate inorganic volume manipulation
    // Threshold: volume/TVL ratio > 100 indicates potential wash trading
    if (validTvl > 0 && validVolume > 0) {
      const volumeToTvlRatio = validVolume / validTvl
      if (volumeToTvlRatio > 100) {
        attackTypes.push(ProtectionAttackType.InorganicVolume)
        getLogger().debug('ProtectionInfo: Detected inorganic volume pattern', {
          tvl: validTvl,
          volume: validVolume,
          ratio: volumeToTvlRatio.toFixed(2),
        })
      }
    }

    // Very low TVL might indicate rugpull risk
    // Threshold: TVL < $1000 but has volume suggests potential rugpull
    if (validTvl > 0 && validTvl < 1000 && validVolume > 0) {
      attackTypes.push(ProtectionAttackType.Rugpull)
      getLogger().debug('ProtectionInfo: Detected potential rugpull pattern', {
        tvl: validTvl,
        volume: validVolume,
      })
    }

    // Check for unstable token price pattern (would require price history)
    // This could be detected if we had access to price volatility data
    // For now, we can infer from very low TVL and high volume as a proxy
    if (validTvl > 0 && validTvl < 10000 && validVolume > validTvl * 50) {
      attackTypes.push(ProtectionAttackType.UnstableTokenPrice)
    }

    // Check if fees are suspiciously high (this would require fee data)
    // For now, we can't detect HIGH_FEES without actual fee data from Blockaid
  }

  // If no specific attack types identified but has warning, add generic warning
  if (
    attackTypes.length === 0 &&
    (convertedLevel === SafetyLevelEnum.StrongWarning ||
      convertedLevel === SafetyLevelEnum.MediumWarning)
  ) {
    attackTypes.push(ProtectionAttackType.Unknown)
  }

  return attackTypes.length > 0 ? attackTypes : []
}

/**
 * Fetch Blockaid fees: 使用 feeDataService.getTokenFeeData（真实 fee 数据）。
 * 数据源优先级：本地 unifiedDataSource / localFeeData.json → 外部 API（FEEDATA_EXTERNAL_API_URL，可配置 Blockaid 等）。
 * 配置 FEEDATA_EXTERNAL_API_URL、可选 FEEDATA_EXTERNAL_API_KEY 即可接入第三方 fee 检测；Blockaid/subgraph 可通过该 URL 代理接入。
 * BlockaidFees 为 0–1 比例，FeeData 为 bps，转换：value = bps / 10000。
 */
async function fetchBlockaidFees(
  chain: Chain,
  tokenAddress: string,
  tokenMetadata?: {
    totalValueLockedUSD?: string
    volumeUSD?: string
    symbol?: string
    name?: string
  },
): Promise<BlockaidFees | null> {
  try {
    const feeData = await getTokenFeeData(chain, tokenAddress)
    if (!feeData) {
      getLogger().debug(
        `ProtectionInfo: No FeeData (local or external) for ${chain}:${tokenAddress}`,
        {
          chain,
          tokenAddress,
          symbol: tokenMetadata?.symbol,
        },
      )
      return null
    }
    const bpsToRatio = (bps: string | number | null | undefined): number | null => {
      if (bps == null || bps === '') {
        return null
      }
      const n = typeof bps === 'number' ? bps : parseFloat(String(bps))
      if (!Number.isFinite(n) || n < 0) {
        return null
      }
      return n / 10000
    }
    const buy = bpsToRatio(feeData.buyFeeBps)
    const sell = bpsToRatio(feeData.sellFeeBps)
    const transfer =
      feeData.feeTakenOnTransfer === true ? 1 : feeData.feeTakenOnTransfer === false ? 0 : null
    if (buy == null && sell == null && transfer == null) {
      return null
    }
    const result: BlockaidFees = {
      ...(buy != null && { buy }),
      ...(sell != null && { sell }),
      ...(transfer != null && { transfer }),
    }
    return Object.keys(result).length > 0 ? result : null
  } catch (error) {
    getLogger().debug(
      `ProtectionInfo: Error fetching Blockaid fees for ${chain}:${tokenAddress}:`,
      {
        error: error instanceof Error ? error.message : String(error),
        chain,
        tokenAddress,
        symbol: tokenMetadata?.symbol,
        name: tokenMetadata?.name,
      },
    )
    return null
  }
}

/**
 * Get token protection info with caching and fallback strategy
 */
export async function getTokenProtectionInfo(
  chain: Chain,
  tokenAddress: string,
  tokenMetadata?: {
    totalValueLockedUSD?: string
    volumeUSD?: string
    symbol?: string
    name?: string
  },
): Promise<ProtectionInfo | null> {
  if (tokenAddress == null || typeof tokenAddress !== 'string') {
    getLogger().warn('ProtectionInfo: Invalid tokenAddress provided', { tokenAddress, chain })
    return null
  }

  const trimmed = tokenAddress.trim()
  const resolved = mapNativePlaceholderToAddress(trimmed, chain as CoreChain)
  const addressForKey = isSolanaChain(chain) ? resolved.trim() : resolved.toLowerCase().trim()

  // Validate address format (supports EVM 0x and Solana base58)
  if (!isValidAddress(addressForKey, chain as ChainEnum)) {
    getLogger().warn('ProtectionInfo: Invalid token address format', {
      tokenAddress: addressForKey,
      chain,
    })
    return null
  }

  const cacheKey = `${chain}:${addressForKey}`

  // Check cache
  const cached = protectionCache.get(cacheKey)
  if (cached) {
    const ttlMs =
      cached.ttlMs ??
      getTTLByKeySync(
        CacheKeys.protectionInfo({ chain: chain as ChainEnum, address: addressForKey }),
      )
    if (getCurrentTimestamp() - cached.timestamp <= ttlMs) {
      getLogger().debug(`ProtectionInfo: Cache HIT for ${cacheKey}`)
      return cached.data
    }
  }

  const cacheAndReturnLocal = (data: ProtectionInfo): ProtectionInfo => {
    protectionCache.set(cacheKey, {
      data,
      timestamp: getCurrentTimestamp(),
    })
    getLogger().debug(`ProtectionInfo: Local closed-loop result for ${cacheKey}`)
    return data
  }

  const storedLocal = getLocalProtectionInfo(chain, addressForKey)
  if (storedLocal) {
    const built = buildProtectionInfoFromLocalSources({
      chain,
      address: addressForKey,
      localProtectionInfo: storedLocal,
    })
    if (built) {
      return cacheAndReturnLocal(built as ProtectionInfo)
    }
  }

  const referenceLocal = buildProtectionInfoFromLocalSources({
    chain,
    address: addressForKey,
    localProtectionInfo: null,
  })
  if (referenceLocal && isLocalProtectionClosedLoopEnabled()) {
    return cacheAndReturnLocal(referenceLocal as ProtectionInfo)
  }

  try {
    const chainId = getChainId(chain)

    // Complement symbol/name from chain when tokenMetadata is missing (for impersonator detection and logging)
    let resolvedMetadata = tokenMetadata
    const needSymbolOrName = !tokenMetadata?.symbol || !tokenMetadata?.name
    if (needSymbolOrName) {
      try {
        const onChainInfo = await getTokenInfoOnChain(addressForKey, chainId)
        if (onChainInfo) {
          resolvedMetadata = {
            ...tokenMetadata,
            symbol: tokenMetadata?.symbol || onChainInfo.symbol || undefined,
            name: tokenMetadata?.name || onChainInfo.name || undefined,
          }
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug('ProtectionInfo: Complemented symbol/name from onChain', {
              chain,
              tokenAddress: addressForKey,
              symbol: resolvedMetadata?.symbol,
              name: resolvedMetadata?.name,
            })
          }
        }
      } catch (e) {
        getLogger().debug(
          'ProtectionInfo: getTokenInfoOnChain failed, using provided metadata only',
          {
            chain,
            tokenAddress: addressForKey,
            error: e instanceof Error ? e.message : String(e),
          },
        )
      }
    }
    if (!resolvedMetadata) {
      resolvedMetadata = tokenMetadata
    }

    // 0. Try external protection API first (Blockaid, Token Sniffer, etc.)
    if (!isLocalProtectionClosedLoopEnabled()) {
      const externalProtection = await fetchProtectionFromExternalAPI(chain, addressForKey)
      if (externalProtection) {
        const attackTypesFromExternal = mapExternalAttackTypes(externalProtection.attackTypes)
        const protectionData: ProtectionInfo = {
          result: externalProtection.result,
          attackTypes: attackTypesFromExternal.length > 0 ? attackTypesFromExternal : undefined,
          blockaidFees: undefined, // Fetched separately below
        }

        // Merge on-chain analysis as additional signal (external API + on-chain)
        const trmConfig = loadTrmConfig()
        try {
          const onChainResult = await analyzeOnChain(
            addressForKey,
            chain,
            trmConfig.onChainAnalysis,
          )
          if (onChainResult && (onChainResult.block || onChainResult.riskScore >= 70)) {
            if (
              onChainResult.block &&
              protectionData.result !== ProtectionResult.Malicious &&
              protectionData.result !== ProtectionResult.Spam
            ) {
              protectionData.result = ProtectionResult.Malicious
            }
            const onChainAttackTypes = mapSuspiciousPatternsToAttackTypes(
              onChainResult.suspiciousPatterns,
            )
            if (onChainAttackTypes.length > 0) {
              const combined = [...(protectionData.attackTypes ?? []), ...onChainAttackTypes]
              protectionData.attackTypes = [...new Set(combined)].slice(0, 10)
            }
            getLogger().debug('ProtectionInfo: Merged on-chain analysis into external result', {
              cacheKey,
              block: onChainResult.block,
              riskScore: onChainResult.riskScore,
              suspiciousPatterns: onChainResult.suspiciousPatterns,
            })
          }
        } catch (onChainErr) {
          getLogger().debug('ProtectionInfo: analyzeOnChain failed (non-blocking)', {
            cacheKey,
            error: onChainErr instanceof Error ? onChainErr.message : String(onChainErr),
          })
        }

        // Still fetch Blockaid fees (optional, non-blocking)
        try {
          const feeResult = await Promise.race([
            fetchBlockaidFees(chain, addressForKey, {
              totalValueLockedUSD: resolvedMetadata?.totalValueLockedUSD,
              volumeUSD: resolvedMetadata?.volumeUSD,
              symbol: sanitizeTokenString(resolvedMetadata?.symbol) || undefined,
              name: sanitizeTokenString(resolvedMetadata?.name) || undefined,
            }),
            new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 5000)),
          ])
          protectionData.blockaidFees = feeResult ?? undefined
        } catch {
          // ignore
        }

        protectionCache.set(cacheKey, {
          data: protectionData,
          timestamp: getCurrentTimestamp(),
        })
        getLogger().debug(`ProtectionInfo: Using external API result for ${cacheKey}`)
        return protectionData
      }
    }

    // 1. Get project from existing utility (includes safetyLevel, isSpam)
    // Add timeout protection for project fetching (10 second timeout)
    let project: TokenProject
    try {
      project = await Promise.race([
        getTokenProject(chainId, addressForKey, {
          totalValueLockedUSD: resolvedMetadata?.totalValueLockedUSD,
          volumeUSD: resolvedMetadata?.volumeUSD,
        }),
        new Promise<TokenProject>((_, reject) =>
          setTimeout(() => reject(new Error('getTokenProject timeout after 10s')), 10000),
        ),
      ])
    } catch (metadataError) {
      if (metadataError instanceof Error && metadataError.message.includes('timeout')) {
        getLogger().debug(
          `ProtectionInfo: getTokenProject timeout for ${cacheKey}, using on-chain + fees fallback`,
          {
            chain,
            tokenAddress: addressForKey,
          },
        )
        // 继续获取：on-chain 分析 + Blockaid fees，再缓存短期结果
        let fallbackResult: ProtectionResult = ProtectionResult.Unknown
        let fallbackAttackTypes: ProtectionAttackType[] = []
        const trmConfigFallback = loadTrmConfig()
        try {
          const onChainResult = await analyzeOnChain(
            addressForKey,
            chain,
            trmConfigFallback.onChainAnalysis,
          )
          if (onChainResult && (onChainResult.block || onChainResult.riskScore >= 70)) {
            fallbackResult = ProtectionResult.Malicious
            fallbackAttackTypes = mapSuspiciousPatternsToAttackTypes(
              onChainResult.suspiciousPatterns,
            ).slice(0, 10)
          }
        } catch (onChainErr) {
          getLogger().debug('ProtectionInfo: analyzeOnChain failed in timeout fallback', {
            cacheKey,
            error: onChainErr instanceof Error ? onChainErr.message : String(onChainErr),
          })
        }
        let blockaidFees: BlockaidFees | undefined = undefined
        try {
          const feeResult = await Promise.race([
            fetchBlockaidFees(chain, addressForKey, {
              totalValueLockedUSD: resolvedMetadata?.totalValueLockedUSD,
              volumeUSD: resolvedMetadata?.volumeUSD,
              symbol: sanitizeTokenString(resolvedMetadata?.symbol) || undefined,
              name: sanitizeTokenString(resolvedMetadata?.name) || undefined,
            }),
            new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 5000)),
          ])
          blockaidFees = feeResult ?? undefined
        } catch {
          // ignore
        }
        const protectionData: ProtectionInfo = {
          result: fallbackResult,
          attackTypes: fallbackAttackTypes.length > 0 ? fallbackAttackTypes : undefined,
          blockaidFees,
        }
        protectionCache.set(cacheKey, {
          data: protectionData,
          timestamp: getCurrentTimestamp(),
          ttlMs: PROTECTION_TIMEOUT_FALLBACK_TTL_MS,
        })
        return protectionData
      }
      throw metadataError
    }

    if (isLocalProtectionClosedLoopEnabled()) {
      const builtFromProject = buildProtectionInfoFromLocalSources({
        chain,
        address: addressForKey,
        safetyLevel: project.safetyLevel,
        isSpam: project.isSpam,
      })
      if (builtFromProject) {
        return cacheAndReturnLocal(builtFromProject as ProtectionInfo)
      }
    }

    // 2. Map safety level to protection result
    const result = mapSafetyLevelToProtectionResult(project.safetyLevel, project.isSpam)

    // 3. Infer attack types based on safety level and metadata (use resolvedMetadata for symbol/name)
    const sanitizedSymbol = sanitizeTokenString(resolvedMetadata?.symbol)
    const sanitizedName = sanitizeTokenString(resolvedMetadata?.name)

    let attackTypes = inferAttackTypes(convertSafetyLevel(project.safetyLevel), project.isSpam, {
      totalValueLockedUSD: resolvedMetadata?.totalValueLockedUSD,
      volumeUSD: resolvedMetadata?.volumeUSD,
      symbol: sanitizedSymbol || undefined,
      name: sanitizedName || undefined,
    })

    // Merge on-chain analysis as additional signal (getTokenProject + on-chain)
    let finalResultComputed = result
    const trmConfigProject = loadTrmConfig()
    try {
      const onChainResult = await analyzeOnChain(
        addressForKey,
        chain,
        trmConfigProject.onChainAnalysis,
      )
      if (onChainResult && (onChainResult.block || onChainResult.riskScore >= 70)) {
        const onChainAttackTypes = mapSuspiciousPatternsToAttackTypes(
          onChainResult.suspiciousPatterns,
        )
        if (onChainAttackTypes.length > 0) {
          attackTypes = [...new Set([...attackTypes, ...onChainAttackTypes])].slice(0, 10)
        }
        if (
          onChainResult.block &&
          result !== ProtectionResult.Malicious &&
          result !== ProtectionResult.Spam
        ) {
          finalResultComputed = ProtectionResult.Malicious
        }
        getLogger().debug('ProtectionInfo: Merged on-chain analysis into project result', {
          cacheKey,
          block: onChainResult.block,
          riskScore: onChainResult.riskScore,
          suspiciousPatterns: onChainResult.suspiciousPatterns,
        })
      }
    } catch (onChainErr) {
      getLogger().debug('ProtectionInfo: analyzeOnChain failed (non-blocking)', {
        cacheKey,
        error: onChainErr instanceof Error ? onChainErr.message : String(onChainErr),
      })
    }

    // 4. Fetch Blockaid fees (if available)
    // Pass resolvedMetadata for fee detection and logging
    let blockaidFees: BlockaidFees | undefined = undefined
    try {
      const feeResult = await Promise.race([
        fetchBlockaidFees(chain, addressForKey, {
          totalValueLockedUSD: resolvedMetadata?.totalValueLockedUSD,
          volumeUSD: resolvedMetadata?.volumeUSD,
          symbol: sanitizedSymbol || undefined,
          name: sanitizedName || undefined,
        }),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 5000)), // 5s timeout for fee fetching
      ])
      blockaidFees = feeResult || undefined
    } catch (feeError) {
      // Fee fetching is non-critical, log but continue
      getLogger().debug(`ProtectionInfo: Fee fetch failed or timeout for ${cacheKey}`, {
        chain,
        tokenAddress: addressForKey,
        error: feeError instanceof Error ? feeError.message : String(feeError),
      })
      blockaidFees = undefined
    }

    const protectionData: ProtectionInfo = {
      result: finalResultComputed,
      attackTypes,
      blockaidFees,
    }

    // Cache the result
    protectionCache.set(cacheKey, {
      data: protectionData,
      timestamp: getCurrentTimestamp(),
    })

    getLogger().debug(`ProtectionInfo: Fetched and cached data for ${cacheKey}`)
    return protectionData
  } catch (error) {
    getLogger().error(
      `ProtectionInfo: Error fetching protection data for ${chain}:${addressForKey}:`,
      error,
    )

    // Return default unknown protection info on error
    return {
      result: ProtectionResult.Unknown,
      attackTypes: [],
      blockaidFees: undefined,
    }
  }
}

/**
 * Clean up expired cache entries (call periodically)
 */
export function cleanupProtectionCache(): void {
  const now = getCurrentTimestamp()
  let cleanedCount = 0

  for (const [key, value] of protectionCache.entries()) {
    const ttlMs = value.ttlMs ?? TIME_INTERVALS.HOUR
    if (now - value.timestamp > ttlMs) {
      protectionCache.delete(key)
      cleanedCount++
    }
  }

  if (cleanedCount > 0) {
    getLogger().debug(`ProtectionInfo: Cleaned up ${cleanedCount} expired cache entries`)
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeProtectionCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import(
      '../utils/CacheCleanupManager.js'
    )

    // 注册 Protection Info 清理策略
    // TTL: 1小时（PROTECTION_INFO），前端轮询: 很少直接轮询
    // 清理间隔: 30分钟（TTL的1/2，保护信息变化频率低）
    cacheCleanupManager.registerStrategy('protectionInfo', {
      interval: getRecommendedCleanupInterval('TOKEN', {
        // Protection Info 使用与 Token 相同的 TTL
      }),
      cleanupFn: cleanupProtectionCache,
      description: 'Protection Info 缓存清理（30分钟间隔，TTL=1小时，保护信息变化频率低）',
    })

    cleanupManagerInitialized = true
  }
}

/** Jest：重置「已向 CacheCleanupManager 注册」标记，便于测试中多次调用 `initializeProtectionCleanup()`。 */
export function resetProtectionCleanupInitForTests(): void {
  if (process.env.JEST_WORKER_ID === undefined) {
    throw new Error('resetProtectionCleanupInitForTests is only for Jest')
  }
  cleanupManagerInitialized = false
}

/** Jest：清空 protection 内存缓存（隔离用例）。 */
export function clearProtectionCacheForTests(): void {
  if (process.env.JEST_WORKER_ID === undefined) {
    throw new Error('clearProtectionCacheForTests is only for Jest')
  }
  protectionCache.clear()
}

/** Jest：写入一条缓存条目（用于断言 `cleanupProtectionCache` 按 TTL 淘汰）。 */
export function seedProtectionCacheForTests(
  key: string,
  entry: { data: ProtectionInfo; timestamp: number; ttlMs?: number },
): void {
  if (process.env.JEST_WORKER_ID === undefined) {
    throw new Error('seedProtectionCacheForTests is only for Jest')
  }
  protectionCache.set(key, entry)
}

/** Jest：当前 protection 缓存条目数。 */
export function getProtectionCacheSizeForTests(): number {
  if (process.env.JEST_WORKER_ID === undefined) {
    throw new Error('getProtectionCacheSizeForTests is only for Jest')
  }
  return protectionCache.size
}

// 延迟初始化（在模块加载后初始化）。Jest / 一次性 CLI 下跳过，避免进程无法退出。
const skipProtectionCleanupScheduler =
  process.env.JEST_WORKER_ID !== undefined ||
  process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD === '1' ||
  process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD === 'true' ||
  process.env.BACKEND_CLI_QUIET_STARTUP === '1'

if (!skipProtectionCleanupScheduler) {
  setTimeout(async () => {
    await initializeProtectionCleanup()
  }, 2000)
}
