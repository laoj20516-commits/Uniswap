/**
 * tokenProjects query response warmup (production-aligned).
 *
 * TokenProjects query requests nested Token.feeData / Token.protectionInfo / Token.standard
 * for every cross-chain token. Full cold scans of every nested token blocked first paint (~5–7s).
 * Critical path: attach request-scoped / capped feeData + protectionInfo + standard on parents;
 * pricePercentChange and remaining fee caches warm in background / field resolvers.
 */

import type { GraphQLResolveInfo } from 'graphql'
import { getChainId, mapNativePlaceholderToAddress } from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import {
  Currency as CurrencyEnum,
  GraphQLTypename,
  HistoryDuration,
  ProtectionAttackType,
} from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import type { GraphQLContext } from '../server.js'
import { validateChain } from '../services/chainService.js'
import { createBenignDefaultFeeData } from '../services/feeDataService.js'
import {
  getLocalFeeData,
  getLocalProtectionInfo,
  getLocalTokenForLookup,
} from '../services/localDataService.js'
import {
  buildProtectionInfoFromLocalSources,
  shouldResolveTokenProjectsNestedProtectionInfo,
} from '../services/protectionInfoLocalBuilder.js'
import { buildNestedTokensFromProjectIndex } from '../services/tokenProjectTokensService.js'
import { isNativeByChainAndAddress } from '../utils/currencyResolver.js'
import { CacheKeys } from './CacheKeyBuilder.js'
import { getTTLByKeySync } from './CacheTTL.js'
import { extractFieldsFromInfo } from './extractFieldsFromInfo.js'
import { asValidatedGraphQLFeeData } from './feeDataGraphQL.js'
import { getCached, setCached } from './graphQLcache.js'

type TokenProjectsResult = Array<ResolversParentTypes['TokenProject'] | null>

function convertFeeDataToGraphQLType(feeData: {
  sellFeeBps?: string | null
  buyFeeBps?: string | null
  feeTakenOnTransfer?: boolean | null
  externalTransferFailed?: boolean | null
  sellReverted?: boolean | null
}): ResolversParentTypes['FeeData'] & { _validated?: boolean } {
  return asValidatedGraphQLFeeData(feeData) as ResolversParentTypes['FeeData'] & {
    _validated?: boolean
  }
}

function normalizeAddressForLookup(chain: Chain, address: string | null | undefined): string {
  if (address == null || address === '' || address === 'NATIVE') {
    return ''
  }
  try {
    return mapNativePlaceholderToAddress(address, chain) ?? address
  } catch {
    return address
  }
}

export function queryRequestsTokenProjectNestedTokenFields(info: GraphQLResolveInfo): {
  feeData: boolean
  protectionInfo: boolean
  standard: boolean
  pricePercentChange: boolean
} {
  const fields = extractFieldsFromInfo(info)
  let feeData = false
  let protectionInfo = false
  let standard = false
  let pricePercentChange = false
  for (const field of fields) {
    const path = field.path.join('.')
    if (!path.includes('tokens')) {
      continue
    }
    if (path.endsWith('feeData') || path.includes('.feeData')) {
      feeData = true
    }
    if (path.endsWith('protectionInfo') || path.includes('.protectionInfo')) {
      protectionInfo = true
    }
    if (path.endsWith('standard') || path.includes('.standard')) {
      standard = true
    }
    if (path.endsWith('pricePercentChange') || path.includes('.pricePercentChange')) {
      pricePercentChange = true
    }
  }
  return { feeData, protectionInfo, standard, pricePercentChange }
}

function collectNestedTokens(
  projects: TokenProjectsResult,
): Array<{ chain: Chain; address: string }> {
  const seen = new Set<string>()
  const out: Array<{ chain: Chain; address: string }> = []
  for (const project of projects) {
    if (!project?.tokens?.length) {
      continue
    }
    for (const token of project.tokens) {
      if (!token?.chain) {
        continue
      }
      let chain: Chain
      try {
        chain = validateChain(token.chain as Chain, 'chain')
      } catch {
        continue
      }
      const address = normalizeAddressForLookup(chain, token.address ?? undefined)
      const key = `${chain}:${address.toLowerCase()}`
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      out.push({ chain, address })
    }
  }
  return out
}

/**
 * Attach parent TokenProject reference on each nested token so Token.project hits parent.project
 * before measurePerformance / tokenIndex scans (production tokenProjects response shape).
 */
function warmNestedTokenProjectReferences(projects: TokenProjectsResult): void {
  for (const project of projects) {
    if (!project?.id || !project.tokens?.length) {
      continue
    }
    const projectRef = {
      id: project.id,
      name: project.name ?? undefined,
      logo: project.logo ?? undefined,
      logoUrl: project.logoUrl ?? undefined,
      safetyLevel: project.safetyLevel,
      isSpam: project.isSpam ?? false,
      spamCode: project.spamCode ?? undefined,
      description: project.description ?? undefined,
      homepageUrl: project.homepageUrl ?? undefined,
      twitterName: project.twitterName ?? undefined,
      __typename: GraphQLTypename.TokenProject,
    } as ResolversParentTypes['TokenProject']
    for (const token of project.tokens) {
      if (!token) {
        continue
      }
      if (token.project == null || token.project === undefined) {
        token.project = projectRef
      }
      if (!token.chain) {
        continue
      }
      let chain: Chain
      try {
        chain = validateChain(token.chain as Chain, 'chain')
      } catch {
        continue
      }
      const address = normalizeAddressForLookup(chain, token.address ?? undefined)
      const cacheKey = CacheKeys.tokenProject({ chain, address })
      if (getCached(cacheKey) == null) {
        setCached(cacheKey, projectRef, getTTLByKeySync(cacheKey))
      }
    }
  }
}

/** Request-scoped TokenProject.tokens map so nested field resolvers do not re-fetch. */
export function populateTokenProjectTokensRequestCache(
  context: GraphQLContext,
  projects: TokenProjectsResult,
): void {
  if (!projects?.length) {
    return
  }
  if (!context._tokenProjectTokensByProjectId) {
    context._tokenProjectTokensByProjectId = new Map()
  }
  for (const project of projects) {
    if (!project?.id) {
      continue
    }
    if (Array.isArray(project.tokens) && project.tokens.length > 0) {
      context._tokenProjectTokensByProjectId.set(project.id, project.tokens)
      const tokensCacheKey = CacheKeys.tokenProjectTokens({ projectId: project.id })
      if (getCached(tokensCacheKey) == null) {
        setCached(tokensCacheKey, project.tokens, getTTLByKeySync(tokensCacheKey))
      }
      continue
    }
    const fromIndex = buildNestedTokensFromProjectIndex(project.id)
    if (fromIndex.length > 0) {
      project.tokens = fromIndex
      context._tokenProjectTokensByProjectId.set(project.id, fromIndex)
      const tokensCacheKey = CacheKeys.tokenProjectTokens({ projectId: project.id })
      if (getCached(tokensCacheKey) == null) {
        setCached(tokensCacheKey, fromIndex, getTTLByKeySync(tokensCacheKey))
      }
    }
  }
}

function nestedFieldCachesWarm(
  nested: Array<{ chain: Chain; address: string }>,
  wants: {
    feeData: boolean
    protectionInfo: boolean
    pricePercentChange: boolean
  },
): boolean {
  for (const { chain, address } of nested) {
    if (wants.feeData && getCached(CacheKeys.tokenFeeData({ chain, address })) == null) {
      return false
    }
    if (
      wants.protectionInfo &&
      getCached(CacheKeys.tokenProtectionInfo({ chain, address })) == null
    ) {
      return false
    }
    if (wants.pricePercentChange) {
      const cacheKey = `${CacheKeys.tokenMarket({
        chain,
        address,
        currency: CurrencyEnum.Usd,
      })}:pricePercentChange:${PRICE_PERCENT_CHANGE_WARMUP_DURATION}`
      if (getCached(cacheKey) == null) {
        return false
      }
    }
  }
  return true
}

function attachCachedNestedFieldsFromLayerCache(
  projects: TokenProjectsResult,
  wants: {
    feeData: boolean
    protectionInfo: boolean
    standard: boolean
    pricePercentChange: boolean
  },
): void {
  for (const project of projects) {
    if (!project?.tokens?.length) {
      continue
    }
    for (const token of project.tokens) {
      if (!token?.chain) {
        continue
      }
      let chain: Chain
      try {
        chain = validateChain(token.chain as Chain, 'chain')
      } catch {
        continue
      }
      const address = normalizeAddressForLookup(chain, token.address ?? undefined)
      if (wants.feeData) {
        warmLocalFeeDataOnToken(token, chain, address)
      }
      if (wants.protectionInfo) {
        const cached = getCached<ResolversParentTypes['ProtectionInfo']>(
          CacheKeys.tokenProtectionInfo({ chain, address }),
        )
        if (cached) {
          token.protectionInfo = cached
        }
      }
      if (wants.standard) {
        warmStandardOnToken(token, chain, address)
      }
      if (wants.pricePercentChange) {
        attachWarmedPricePercentChangeOnToken(token, chain, address)
      }
    }
  }
}

/** Pre-proxy project logos so Image.url resolver hits the fast path (no per-field cache build under load). */
function warmProjectLogoUrls(projects: TokenProjectsResult, context: GraphQLContext): void {
  const origin = context.requestOrigin?.replace(/\/$/, '')
  if (!origin || !projects?.length) {
    return
  }
  for (const project of projects) {
    const logo = project?.logo
    if (!logo || typeof logo !== 'object' || typeof logo.url !== 'string' || !logo.url) {
      continue
    }
    const originalUrl = logo.url
    if (
      originalUrl.includes('/api/image-proxy') ||
      originalUrl.startsWith('/') ||
      originalUrl.startsWith('data:')
    ) {
      continue
    }
    if (!originalUrl.startsWith('http://') && !originalUrl.startsWith('https://')) {
      continue
    }
    logo.url = `${origin}/api/image-proxy?url=${encodeURIComponent(originalUrl)}`
    const imageCacheKey = CacheKeys.image({ originalUrl })
    setCached(
      imageCacheKey,
      { ...logo, url: logo.url, __typename: GraphQLTypename.Image },
      getTTLByKeySync(imageCacheKey),
    )
  }
}

function warmLocalFeeDataOnToken(
  token: ResolversParentTypes['Token'],
  chain: Chain,
  address: string,
): void {
  const feeDataCacheKey = CacheKeys.tokenFeeData({ chain, address })
  if (getCached(feeDataCacheKey) != null) {
    const cached = getCached<ResolversParentTypes['FeeData']>(feeDataCacheKey)
    if (cached) {
      token.feeData = asValidatedGraphQLFeeData(cached) ?? cached
    }
    return
  }
  const local = getLocalFeeData(chain, address)
  const feeSource =
    local ??
    (process.env.FEEDATA_MISSING_USE_BENIGN_DEFAULT !== 'false'
      ? createBenignDefaultFeeData()
      : null)
  if (!feeSource) {
    return
  }
  const graphqlFeeData = convertFeeDataToGraphQLType(feeSource)
  setCached(feeDataCacheKey, graphqlFeeData, getTTLByKeySync(feeDataCacheKey))
  token.feeData = graphqlFeeData
}

function toBlockaidFeeRatio(value: number | string | undefined): number | undefined {
  if (value === undefined) {
    return undefined
  }
  const n = typeof value === 'number' ? value : parseFloat(String(value))
  return Number.isFinite(n) ? n : undefined
}

function toGraphQLProtectionInfo(
  info: NonNullable<ReturnType<typeof buildProtectionInfoFromLocalSources>>,
): ResolversParentTypes['ProtectionInfo'] {
  const attackTypes = (info.attackTypes ?? []).map(
    (t) => t as ProtectionAttackType,
  ) as ResolversParentTypes['ProtectionInfo']['attackTypes']

  const fees = info.blockaidFees
  const blockaidFees: ResolversParentTypes['BlockaidFees'] | undefined = fees
    ? ({
        buy: toBlockaidFeeRatio(fees.buy),
        sell: toBlockaidFeeRatio(fees.sell),
        transfer: toBlockaidFeeRatio(fees.transfer),
        __typename: GraphQLTypename.BlockaidFees,
      } as ResolversParentTypes['BlockaidFees'])
    : undefined

  return {
    result: info.result as ResolversParentTypes['ProtectionInfo']['result'],
    attackTypes: attackTypes ?? [],
    blockaidFees,
    __typename: GraphQLTypename.ProtectionInfo,
  } as ResolversParentTypes['ProtectionInfo']
}

/** Official parity: attach local protectionInfo only for request-matched explicit-address tokens. */
function warmTokenProjectsProtectionInfoOnToken(
  token: ResolversParentTypes['Token'],
  project: ResolversParentTypes['TokenProject'],
  chain: Chain,
  address: string,
  requestContracts: readonly import('../../types/graphql.inputs.js').ContractInput[] | undefined,
): void {
  if (!shouldResolveTokenProjectsNestedProtectionInfo(requestContracts, chain, address)) {
    return
  }

  const cacheKey = CacheKeys.tokenProtectionInfo({ chain, address })
  const cached = getCached<ResolversParentTypes['ProtectionInfo']>(cacheKey)
  if (cached) {
    token.protectionInfo = cached
    return
  }

  const localFee = getLocalFeeData(chain, address)
  const localProtection = getLocalProtectionInfo(chain, address)
  const built = buildProtectionInfoFromLocalSources({
    chain,
    address,
    safetyLevel: project.safetyLevel ?? token.project?.safetyLevel,
    isSpam: project.isSpam ?? token.project?.isSpam,
    feeData: localFee ?? undefined,
    localProtectionInfo: localProtection ?? undefined,
  })
  if (!built) {
    return
  }

  const graphqlInfo = toGraphQLProtectionInfo(built)
  setCached(cacheKey, graphqlInfo, getTTLByKeySync(cacheKey))
  token.protectionInfo = graphqlInfo
}

function warmStandardOnToken(
  token: ResolversParentTypes['Token'],
  chain: Chain,
  address: string,
): void {
  if (token.standard) {
    return
  }
  const chainId = getChainId(chain)
  if (chainId != null && isNativeByChainAndAddress(chainId, address)) {
    token.standard = 'NATIVE' as ResolversParentTypes['Token']['standard']
    return
  }
  token.standard = 'ERC20' as ResolversParentTypes['Token']['standard']
}

const PRICE_PERCENT_CHANGE_WARMUP_DURATION = HistoryDuration.Day
const PRICE_PERCENT_CHANGE_WARMUP_CONCURRENCY = (() => {
  const fromEnv = Number(process.env.TOKEN_PROJECTS_WARMUP_PRICE_CHANGE_CONCURRENCY)
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : 16
})()

async function warmPricePercentChangeCacheForToken(
  chain: Chain,
  address: string,
): Promise<boolean> {
  const currency = CurrencyEnum.Usd
  const duration = PRICE_PERCENT_CHANGE_WARMUP_DURATION
  const cacheKey = `${CacheKeys.tokenMarket({
    chain,
    address,
    currency,
  })}:pricePercentChange:${duration}`
  if (getCached(cacheKey) != null) {
    return false
  }
  const localToken = getLocalTokenForLookup(chain, address)
  const { getTokenPricePercentChange } = await import('../services/tokenMarketService.js')
  const result = await getTokenPricePercentChange(chain, address, duration, currency, {
    localToken,
  })
  if (
    result?.value == null ||
    result.value === undefined ||
    isNaN(result.value) ||
    !isFinite(result.value)
  ) {
    return false
  }
  const graphqlAmount = {
    id: result.id ?? `${chain}:${address}:pricePercentChange:${duration}:${currency}`,
    value: result.value,
    currency: result.currency ?? currency,
    __typename: GraphQLTypename.Amount,
  } as ResolversParentTypes['Amount']
  setCached(cacheKey, graphqlAmount, getTTLByKeySync(cacheKey))
  return true
}

async function warmNestedTokenPricePercentChangeCaches(
  nested: Array<{ chain: Chain; address: string }>,
): Promise<number> {
  let warmed = 0
  for (let i = 0; i < nested.length; i += PRICE_PERCENT_CHANGE_WARMUP_CONCURRENCY) {
    const batch = nested.slice(i, i + PRICE_PERCENT_CHANGE_WARMUP_CONCURRENCY)
    const results = await Promise.allSettled(
      batch.map(({ chain, address }) => warmPricePercentChangeCacheForToken(chain, address)),
    )
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) {
        warmed += 1
      }
    }
  }
  return warmed
}

function attachWarmedPricePercentChangeOnToken(
  token: ResolversParentTypes['Token'],
  chain: Chain,
  address: string,
): void {
  if (!token.market || typeof token.market !== 'object') {
    return
  }
  const currency = CurrencyEnum.Usd
  const duration = PRICE_PERCENT_CHANGE_WARMUP_DURATION
  const cacheKey = `${CacheKeys.tokenMarket({
    chain,
    address,
    currency,
  })}:pricePercentChange:${duration}`
  const cached = getCached<ResolversParentTypes['Amount']>(cacheKey)
  if (cached) {
    token.market.pricePercentChange = cached
  }
}

/**
 * Warm nested Token field caches before tokenProjects response is serialized.
 * Mutates project.tokens in place with feeData / protectionInfo when available locally.
 */
export async function warmupTokenProjectsNestedTokenFields(
  projects: TokenProjectsResult,
  info: GraphQLResolveInfo | undefined,
  context: GraphQLContext,
): Promise<TokenProjectsResult> {
  populateTokenProjectTokensRequestCache(context, projects)
  warmNestedTokenProjectReferences(projects)
  warmProjectLogoUrls(projects, context)
  if (!info || !projects?.length) {
    return projects
  }

  const {
    feeData: wantsFeeData,
    protectionInfo: wantsProtectionInfo,
    standard: wantsStandard,
    pricePercentChange: wantsPricePercentChange,
  } = queryRequestsTokenProjectNestedTokenFields(info)
  if (!wantsFeeData && !wantsProtectionInfo && !wantsStandard && !wantsPricePercentChange) {
    return projects
  }

  const nested = collectNestedTokens(projects)
  if (nested.length === 0) {
    return projects
  }

  const fieldWants = {
    feeData: wantsFeeData,
    protectionInfo: wantsProtectionInfo,
    pricePercentChange: wantsPricePercentChange,
  }

  if (nestedFieldCachesWarm(nested, fieldWants)) {
    attachCachedNestedFieldsFromLayerCache(projects, {
      feeData: wantsFeeData,
      protectionInfo: wantsProtectionInfo,
      standard: wantsStandard,
      pricePercentChange: wantsPricePercentChange,
    })
    getLogger().debug(
      'tokenProjectsQueryWarmup: nested token fields cache HIT (skipped cold warmup)',
      {
        tokenCount: nested.length,
        requestId: context.requestId,
      },
    )
    return projects
  }

  const pricePercentChangeWarmed = 0
  // Never await price-history enrichment on tokenProjects critical path (can be multi-second).
  if (wantsPricePercentChange) {
    void warmNestedTokenPricePercentChangeCaches(nested)
      .then((n) => {
        if (n > 0) {
          getLogger().debug(
            'tokenProjectsQueryWarmup: background pricePercentChange caches filled',
            {
              pricePercentChangeWarmed: n,
              requestId: context.requestId,
            },
          )
        }
      })
      .catch(() => undefined)
  }

  const requestContracts = context._tokenProjectsRequestContracts
  // Scope expensive local feeData scans: request-matched contracts always; popular/empty
  // fallback caps sync scans so cold tokenProjects stays interactive (~hundreds of nested tokens).
  const scopeFeeDataToRequest = Boolean(requestContracts?.length)
  const NESTED_FEE_WARM_SYNC_CAP = 24
  let feeDataLocalScans = 0

  for (const project of projects) {
    if (!project?.tokens?.length) {
      continue
    }
    for (const token of project.tokens) {
      if (!token?.chain) {
        continue
      }
      let chain: Chain
      try {
        chain = validateChain(token.chain as Chain, 'chain')
      } catch {
        continue
      }
      const address = normalizeAddressForLookup(chain, token.address ?? undefined)
      if (wantsFeeData) {
        const matched =
          !scopeFeeDataToRequest ||
          shouldResolveTokenProjectsNestedProtectionInfo(requestContracts, chain, address)
        if (matched && feeDataLocalScans < NESTED_FEE_WARM_SYNC_CAP) {
          warmLocalFeeDataOnToken(token, chain, address)
          feeDataLocalScans += 1
        } else if (token.feeData == null) {
          token.feeData = convertFeeDataToGraphQLType(createBenignDefaultFeeData())
        }
      }
      if (wantsProtectionInfo) {
        warmTokenProjectsProtectionInfoOnToken(token, project, chain, address, requestContracts)
      }
      if (wantsStandard) {
        warmStandardOnToken(token, chain, address)
      }
      if (wantsPricePercentChange) {
        attachWarmedPricePercentChangeOnToken(token, chain, address)
      }
    }
  }

  getLogger().debug('tokenProjectsQueryWarmup: nested token fields warmed', {
    tokenCount: nested.length,
    feeData: wantsFeeData,
    protectionInfo: wantsProtectionInfo,
    standard: wantsStandard,
    pricePercentChange: wantsPricePercentChange,
    pricePercentChangeWarmed,
    feeDataScopedToRequest: scopeFeeDataToRequest,
    feeDataLocalScans,
    requestId: context.requestId,
  })

  return projects
}
