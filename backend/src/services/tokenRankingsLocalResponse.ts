/**
 * Build ConnectRPC TokenRankingsResponse from local token snapshots.
 * Aligns ranking order and JSON shape with official ExploreStatsService/TokenRankings
 * (see packages/uniswap/.../fixtures/generated/TokenRankings.chain1.json).
 */

import { getLogger } from '../utils/logger.js'
import { getLocalTokensByChainId, getLocalTokenForLookup } from '../graphql/services/localDataService.js'
import { getMultipleTokenProjectData, type TokenProjectData } from '../graphql/services/tokenProjectService.js'
import { getTokenFullyDilutedValuation } from '../graphql/services/tokenMarketService.js'
import { getLogoUrlForToken } from '../utils/getLogoUrlForToken.js'
import { resolveClientLogoUrl } from '../utils/logoUrl.js'
import { AddressValidator, validateChain } from '../graphql/utils/validation.js'
import { getChainFromChainId, getChainId } from '../constants/chainAddresses.js'
import { isNativeTokenAddress } from '../graphql/utils/validation.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../graphql/utils/currencyResolver.js'
import type { Chain } from '../types/chain.js'
import { Currency } from '../types/graphql.js'
import type { LocalTokenData } from './exploreStatsService.types.js'
import { extractNumericValue, toFiniteNonNegativeOrDefault } from './exploreStatsNumeric.js'
import {
  getTokenTVLForExplore,
  getTokenVolumeForExplore,
  tokenPassesExploreActivityFilter,
} from './exploreStatsTokenFilter.js'
import {
  CustomRankingType,
  RankingType,
  type TokenRankingsConfig,
} from './config/tokenRankingsConfig.js'
import {
  FeeDataProtobuf,
  ProtectionInfoProtobuf,
  TokenRankingsList,
  TokenRankingsResponse,
  TokenRankingsStat,
} from './exploreProtobufContract.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getTokenRankingsTTLMs } from './routeCacheTTL.js'

export interface ResolvedLocalTokenRow {
  token: LocalTokenData
  chain: Chain
  /** Lowercase contract address for ERC20; empty for native (wire uses null in JSON). */
  address: string
  isNative: boolean
}

interface TokenRankingMetrics {
  row: ResolvedLocalTokenRow
  volume1Day: number
  totalValueLocked: number
  fullyDilutedValuation: number
  priceUSD: number
  pricePercentChange1Day: number
  txCount: number
  projectData: TokenProjectData | null | undefined
  proxiedLogoUrl: string | undefined
  localToken: ReturnType<typeof getLocalTokenForLookup>
}

function parseChainLabel(value: string | Chain): Chain | null {
  if (typeof value !== 'string') {
    return value as Chain
  }
  const chainIdNum = parseInt(value, 10)
  if (!Number.isNaN(chainIdNum)) {
    const fromId = getChainFromChainId(chainIdNum)
    if (fromId) {
      return fromId
    }
  }
  try {
    return validateChain(value, 'chain')
  } catch {
    return null
  }
}

function resolveLocalTokenRow(token: LocalTokenData, chainIdNorm: string): ResolvedLocalTokenRow | null {
  let chain: Chain | null = null
  if (token.chain) {
    chain = parseChainLabel(token.chain)
  }
  if (!chain && token.chainId != null) {
    chain = getChainFromChainId(Number(token.chainId))
  }
  if (!chain) {
    const chainIdNum = parseInt(chainIdNorm, 10)
    if (!Number.isNaN(chainIdNum)) {
      chain = getChainFromChainId(chainIdNum)
    }
  }
  if (!chain) {
    return null
  }

  const rawAddress = token.id?.includes(':')
    ? token.id.split(':')[1]
    : token.address || token.id || ''
  const isNative =
    token.standard === 'NATIVE' ||
    !rawAddress ||
    isNativeTokenAddress(rawAddress) ||
    (() => {
      const currency = currencyFromChainAndAddress(chain, rawAddress || undefined)
      return currency !== null && isNativeCurrency(currency)
    })()

  const address = isNative ? '' : rawAddress.toLowerCase()
  if (!isNative && (!address || !AddressValidator.isValid(address, chain))) {
    return null
  }

  return { token, chain, address, isNative }
}

function pickHigherVolumeToken(base: LocalTokenData, wrapped: LocalTokenData): LocalTokenData {
  if (getTokenVolumeForExplore(wrapped) <= getTokenVolumeForExplore(base)) {
    return base
  }
  return {
    ...base,
    market: {
      ...base.market,
      volume24H: wrapped.market?.volume24H ?? wrapped.market?.volume,
      volume: wrapped.market?.volume ?? base.market?.volume,
    },
    volumeUSD: wrapped.volumeUSD ?? base.volumeUSD,
  }
}

/** Official rankings use native ETH; fold WETH 24h volume into the native row then drop WETH duplicates. */
function mergeNativeWithWrappedVolume(tokens: LocalTokenData[]): LocalTokenData[] {
  const nativeByChain = new Map<Chain, LocalTokenData>()
  const wrappedByChain = new Map<Chain, LocalTokenData>()

  for (const token of tokens) {
    let chain: Chain | null = null
    if (token.chain) {
      chain = parseChainLabel(token.chain)
    } else if (token.chainId != null) {
      chain = getChainFromChainId(Number(token.chainId))
    }
    if (!chain) {
      continue
    }
    const isNative =
      token.standard === 'NATIVE' ||
      !token.address ||
      isNativeTokenAddress(String(token.address))
    if (isNative) {
      nativeByChain.set(chain, token)
    } else if ((token.symbol || '').toUpperCase() === 'WETH') {
      wrappedByChain.set(chain, token)
    }
  }

  return tokens
    .filter((token) => {
      if (token.chain && parseChainLabel(token.chain)) {
        const chain = parseChainLabel(token.chain)!
        if (nativeByChain.has(chain) && (token.symbol || '').toUpperCase() === 'WETH') {
          return false
        }
      }
      return true
    })
    .map((token) => {
      const chain = token.chain ? parseChainLabel(token.chain) : null
      if (!chain || token.standard !== 'NATIVE') {
        return token
      }
      const wrapped = wrappedByChain.get(chain)
      if (!wrapped) {
        return token
      }
      return pickHigherVolumeToken(token, wrapped)
    })
}

function loadFilteredTokenRows(chainIdNorm: string, filterSpam: boolean): ResolvedLocalTokenRow[] {
  const localTokens = mergeNativeWithWrappedVolume(getLocalTokensByChainId(chainIdNorm) as LocalTokenData[])
  const rows = localTokens
    .filter(tokenPassesExploreActivityFilter)
    .map((token) => resolveLocalTokenRow(token, chainIdNorm))
    .filter((row): row is ResolvedLocalTokenRow => row !== null)
    .filter((row) => {
      if (!filterSpam) {
        return true
      }
      const isSpam = row.token.project?.isSpam === true || row.token.project?.safetyLevel === 'BLOCKED'
      return !isSpam
    })

  return rows
}

function compareVolumePrimary(a: TokenRankingMetrics, b: TokenRankingMetrics): number {
  if (b.volume1Day !== a.volume1Day) {
    return b.volume1Day - a.volume1Day
  }
  if (b.totalValueLocked !== a.totalValueLocked) {
    return b.totalValueLocked - a.totalValueLocked
  }
  const symbolA = (a.row.token.symbol || '').toLowerCase()
  const symbolB = (b.row.token.symbol || '').toLowerCase()
  return symbolA.localeCompare(symbolB)
}

/** Official gateway TRENDING list matches VOLUME order on captured fixtures (24h volume leaderboard). */
function compareTrendingRanking(a: TokenRankingMetrics, b: TokenRankingMetrics): number {
  return compareVolumePrimary(a, b)
}

function compareMarketCapRanking(a: TokenRankingMetrics, b: TokenRankingMetrics): number {
  return b.fullyDilutedValuation - a.fullyDilutedValuation
}

function compareTvlRanking(a: TokenRankingMetrics, b: TokenRankingMetrics): number {
  return b.totalValueLocked - a.totalValueLocked
}

function comparePopularityRanking(
  a: TokenRankingMetrics,
  b: TokenRankingMetrics,
  weights: TokenRankingsConfig['popularityWeights'],
): number {
  const normalizeValue = (value: number): number => (value > 0 ? Math.log10(value + 1) : 0)
  const score = (m: TokenRankingMetrics): number =>
    weights.transactionCount * normalizeValue(m.txCount) +
    weights.volume * normalizeValue(m.volume1Day) +
    weights.uniqueHolders * normalizeValue(m.totalValueLocked)

  return score(b) - score(a)
}

function parsePriceUSD(token: LocalTokenData): number {
  const priceStr = extractNumericValue(
    (token.market?.price && typeof token.market.price === 'object' && 'value' in token.market.price
      ? token.market.price
      : (token.market?.price ?? null)) ??
      (token.price && typeof token.price === 'object' && 'value' in token.price ? token.price : (token.price ?? null)) ??
      (token.market?.priceUSD ?? null) ??
      (token.priceUSD ?? null) ??
      null,
  )
  const price = priceStr ? parseFloat(priceStr) : 0
  return Number.isFinite(price) && price > 0 ? price : 0
}

function parsePricePercentChange1Day(token: LocalTokenData): number {
  const raw = extractNumericValue(
    (token.market?.pricePercentChange1Day &&
    typeof token.market.pricePercentChange1Day === 'object' &&
    'value' in token.market.pricePercentChange1Day
      ? token.market.pricePercentChange1Day
      : (token.market?.pricePercentChange1Day ?? null)) ??
      (token.market?.pricePercentChange24H &&
      typeof token.market.pricePercentChange24H === 'object' &&
      'value' in token.market.pricePercentChange24H
        ? token.market.pricePercentChange24H
        : (token.market?.pricePercentChange24H ?? null)) ??
      (token.market?.pricePercentChange &&
      typeof token.market.pricePercentChange === 'object' &&
      'value' in token.market.pricePercentChange
        ? token.market.pricePercentChange
        : (token.market?.pricePercentChange ?? null)) ??
      (token.pricePercentChange24H ?? null) ??
      null,
  )
  const value = raw ? parseFloat(raw) : 0
  return Number.isFinite(value) ? value : 0
}

function createAmount(value: number, allowNegative = false): { value: number; currency: string } | undefined {
  if (!Number.isFinite(value)) {
    return undefined
  }
  if (!allowNegative && value < 0) {
    return undefined
  }
  return { value, currency: 'USD' }
}

function buildFeeData(localToken: ReturnType<typeof getLocalTokenForLookup>): FeeDataProtobuf | undefined {
  if (!localToken?.feeData) {
    return undefined
  }
  const buyFeeBps = localToken.feeData.buyFeeBps != null ? Number(localToken.feeData.buyFeeBps) : undefined
  const sellFeeBps = localToken.feeData.sellFeeBps != null ? Number(localToken.feeData.sellFeeBps) : undefined
  const fee = new FeeDataProtobuf()
  fee.buyFeeBps = buyFeeBps !== undefined && !Number.isNaN(buyFeeBps) ? String(buyFeeBps) : ''
  fee.sellFeeBps = sellFeeBps !== undefined && !Number.isNaN(sellFeeBps) ? String(sellFeeBps) : ''
  fee.feeTakenOnTransfer = Boolean(localToken.feeData.feeTakenOnTransfer)
  fee.externalTransferFailed = Boolean(localToken.feeData.externalTransferFailed)
  fee.sellReverted = Boolean(localToken.feeData.sellReverted)
  return fee
}

function buildProtectionInfo(localToken: ReturnType<typeof getLocalTokenForLookup>): ProtectionInfoProtobuf | undefined {
  if (!localToken?.protectionInfo) {
    return undefined
  }
  const protectionInfo = new ProtectionInfoProtobuf()
  if (localToken.protectionInfo.result) {
    protectionInfo.result = String(localToken.protectionInfo.result).toUpperCase()
  }
  if (Array.isArray(localToken.protectionInfo.attackTypes)) {
    protectionInfo.attackTypes = localToken.protectionInfo.attackTypes.map((at) =>
      typeof at === 'string' ? at.toUpperCase() : String(at).toUpperCase(),
    )
  }
  return protectionInfo
}

function metricsToStat(metrics: TokenRankingMetrics): TokenRankingsStat {
  const { row, projectData, proxiedLogoUrl, localToken } = metrics
  const { token, chain, address, isNative } = row

  let decimals = 18
  if (token.decimals != null) {
    const decValue =
      typeof token.decimals === 'number' ? token.decimals : parseInt(String(token.decimals), 10)
    if (Number.isFinite(decValue) && decValue >= 0 && decValue <= 255) {
      decimals = Math.floor(decValue)
    }
  }

  const safetyLevelRaw = projectData?.safetyLevel ?? token.project?.safetyLevel
  const safetyLevel = safetyLevelRaw != null ? String(safetyLevelRaw) : undefined

  return new TokenRankingsStat({
    chain,
    address: isNative ? '' : address,
    symbol: token.symbol || '',
    name: token.name || '',
    decimals,
    logo: proxiedLogoUrl || undefined,
    price: createAmount(metrics.priceUSD),
    volume1Day: createAmount(metrics.volume1Day),
    totalValueLocked: createAmount(metrics.totalValueLocked),
    fullyDilutedValuation: createAmount(metrics.fullyDilutedValuation),
    pricePercentChange1Day: createAmount(metrics.pricePercentChange1Day, true),
    safetyLevel,
    feeData: buildFeeData(localToken),
    protectionInfo: buildProtectionInfo(localToken),
  })
}

async function hydrateMetrics(rows: ResolvedLocalTokenRow[]): Promise<TokenRankingMetrics[]> {
  const projectDataMap = await getMultipleTokenProjectData(
    rows
      .filter((row) => !row.isNative)
      .map((row) => ({ chain: row.chain, address: row.address })),
  )

  const hydrated = await Promise.all(
    rows.map(async (row): Promise<TokenRankingMetrics | null> => {
      const { token, chain, address, isNative } = row
      const key = isNative ? '' : `${chain}:${address}`
      const projectData = isNative ? null : projectDataMap.get(key) ?? null

      let rawLogoUrl: string | null =
        projectData?.logo?.url ??
        token.project?.logoUrl ??
        token.project?.logo?.url ??
        (token.project as { logoURI?: string } | undefined)?.logoURI ??
        (token as { logoURI?: string }).logoURI ??
        null
      if (!rawLogoUrl && !isNative) {
        const localToken = getLocalTokenForLookup(chain, address)
        rawLogoUrl =
          (localToken?.project as { logoURI?: string } | undefined)?.logoURI ??
          (localToken as { logoURI?: string } | null)?.logoURI ??
          null
      }
      if (!rawLogoUrl && isNative) {
        rawLogoUrl =
          token.project?.logoUrl ??
          token.project?.logo?.url ??
          (token as { logoURI?: string }).logoURI ??
          null
      }
      const chainIdNum = getChainId(chain)
      const resolvedLogo =
        chainIdNum != null
          ? getLogoUrlForToken(chainIdNum, isNative ? undefined : address, rawLogoUrl ?? undefined)
          : null
      const proxiedLogoUrl =
        resolveClientLogoUrl(resolvedLogo) ?? resolveClientLogoUrl(rawLogoUrl) ?? undefined
      const localToken = isNative ? getLocalTokenForLookup(chain, '') : getLocalTokenForLookup(chain, address)

      let fullyDilutedValuation = toFiniteNonNegativeOrDefault(
        extractNumericValue(
          (token.market?.fullyDilutedValuation &&
          typeof token.market.fullyDilutedValuation === 'object' &&
          'value' in token.market.fullyDilutedValuation
            ? token.market.fullyDilutedValuation
            : (token.market?.fullyDilutedValuation ?? null)) ??
            (token.fullyDilutedValuation &&
            typeof token.fullyDilutedValuation === 'object' &&
            'value' in token.fullyDilutedValuation
              ? token.fullyDilutedValuation
              : (token.fullyDilutedValuation ?? null)) ??
            null,
        ),
        0,
      )

      if (!isNative && address) {
        try {
          const fdv = await getTokenFullyDilutedValuation(chain, address, Currency.Usd as Currency)
          if (fdv?.value != null) {
            const parsed = typeof fdv.value === 'number' ? fdv.value : parseFloat(String(fdv.value))
            if (Number.isFinite(parsed) && parsed >= 0) {
              fullyDilutedValuation = parsed
            }
          }
        } catch {
          // optional
        }
      }

      const txCountRaw = (token as { txCount?: string | number }).txCount
      const txCount =
        txCountRaw != null && txCountRaw !== ''
          ? toFiniteNonNegativeOrDefault(String(txCountRaw), 0)
          : 0

      return {
        row,
        volume1Day: getTokenVolumeForExplore(token),
        totalValueLocked: getTokenTVLForExplore(token),
        fullyDilutedValuation,
        priceUSD: parsePriceUSD(token),
        pricePercentChange1Day: parsePricePercentChange1Day(token),
        txCount,
        projectData,
        proxiedLogoUrl,
        localToken,
      }
    }),
  )

  return hydrated.filter((item): item is TokenRankingMetrics => item !== null)
}

function sortAndMap(
  metrics: TokenRankingMetrics[],
  compareFn: (a: TokenRankingMetrics, b: TokenRankingMetrics) => number,
  limit: number,
): TokenRankingsStat[] {
  return [...metrics].sort(compareFn).slice(0, limit).map(metricsToStat)
}

/**
 * Enrich TokenRankings JSON with official-only fields (multichainId, native address null).
 */
export function enrichTokenRankingsJson(json: Record<string, unknown>): void {
  const rankings = json.tokenRankings ?? json.token_rankings
  if (!rankings || typeof rankings !== 'object') {
    return
  }
  for (const list of Object.values(rankings as Record<string, unknown>)) {
    if (!list || typeof list !== 'object') {
      continue
    }
    const tokens = (list as { tokens?: unknown[] }).tokens
    if (!Array.isArray(tokens)) {
      continue
    }
    for (const token of tokens) {
      if (!token || typeof token !== 'object') {
        continue
      }
      const row = token as Record<string, unknown>
      const chainStr = String(row.chain ?? '')
      const chain = parseChainLabel(chainStr)
      const chainIdNum = chain ? getChainId(chain) : null
      const addressRaw = row.address
      const isNative =
        addressRaw == null ||
        addressRaw === '' ||
        (typeof addressRaw === 'string' && isNativeTokenAddress(addressRaw))
      if (isNative) {
        row.address = null
      }
      if (chainIdNum != null) {
        const symbol = String(row.symbol ?? 'ETH')
        row.multichainId = isNative
          ? `mc:${chainIdNum}_${symbol}`
          : `mc:${chainIdNum}_${String(row.address ?? '').toLowerCase()}`
      }
    }
  }
}

export async function buildLocalTokenRankingsResponse(
  chainIdNorm: string,
  limit: number,
  config: TokenRankingsConfig,
): Promise<TokenRankingsResponse> {
  const effectiveLimit = Math.min(Math.max(1, limit), config.maxLimit)
  const cacheKey = `tokenRankingsResponse:${chainIdNorm}:${effectiveLimit}`

  if (config.enableCache) {
    const { hasCached } = await import('../graphql/utils/graphQLcache.js')
    if (hasCached(cacheKey)) {
      const cached = getCached<TokenRankingsResponse>(cacheKey)
      if (cached) {
        getLogger().debug('buildLocalTokenRankingsResponse: cache HIT', { chainId: chainIdNorm, limit: effectiveLimit })
        return cached
      }
    }
  }

  const rows = loadFilteredTokenRows(chainIdNorm, true)
  const sortedRows = [...rows].sort(
    (a, b) => getTokenVolumeForExplore(b.token) - getTokenVolumeForExplore(a.token),
  )
  const candidatePoolSize = Math.min(sortedRows.length, config.maxLimit)
  const topRows = sortedRows.slice(0, candidatePoolSize)
  const metricsPool = await hydrateMetrics(topRows)

  const volumeSorted = sortAndMap(metricsPool, compareVolumePrimary, effectiveLimit)
  const trendingSorted = sortAndMap(metricsPool, compareTrendingRanking, effectiveLimit)
  const marketCapSorted = sortAndMap(metricsPool, compareMarketCapRanking, effectiveLimit)
  const tvlSorted = sortAndMap(metricsPool, compareTvlRanking, effectiveLimit)
  const popularitySorted = sortAndMap(
    metricsPool,
    (a, b) => comparePopularityRanking(a, b, config.popularityWeights),
    effectiveLimit,
  )

  const response = new TokenRankingsResponse({
    tokenRankings: {
      [RankingType.Volume]: new TokenRankingsList({ tokens: volumeSorted }),
      [RankingType.MarketCap]: new TokenRankingsList({ tokens: marketCapSorted }),
      [RankingType.TotalValueLocked]: new TokenRankingsList({ tokens: tvlSorted }),
      [RankingType.Popularity]: new TokenRankingsList({ tokens: popularitySorted }),
      [CustomRankingType.Trending]: new TokenRankingsList({ tokens: trendingSorted }),
    },
  })

  if (config.enableCache && metricsPool.length > 0) {
    setCached(cacheKey, response, getTokenRankingsTTLMs(chainIdNorm))
  }

  getLogger().info('buildLocalTokenRankingsResponse: built from local data', {
    chainId: chainIdNorm,
    limit: effectiveLimit,
    candidateCount: rows.length,
    hydratedCount: metricsPool.length,
    volumeTopSymbol: volumeSorted[0]?.symbol,
    trendingTopSymbol: trendingSorted[0]?.symbol,
    trendingMatchesVolume:
      trendingSorted[0]?.symbol === volumeSorted[0]?.symbol &&
      trendingSorted[0]?.address === volumeSorted[0]?.address,
  })

  return response
}
