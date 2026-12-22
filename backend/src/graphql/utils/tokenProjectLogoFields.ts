/**
 * Shared TokenProject.logo resolution for GraphQL (resolver + batch service).
 * Aligns with `getLogoUrlForToken` / `coingecko_uris.json` — same pipeline as frontend `getInitialLogoUrl`.
 */
import { getChainId } from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import type { Maybe, SafetyLevel } from '../../types/graphql.js'
import { GraphQLTypename, SafetyLevel as SafetyLevelEnum } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogoUrlForToken } from '../../utils/getLogoUrlForToken.js'
import { resolveClientLogoUrl } from '../../utils/logoUrl.js'
import { resolveLogoUrlFromJson } from '../../utils/tokenLogoResolver.js'

export type TokenProjectLogoFields = {
  logo?: Maybe<ResolversParentTypes['Image']>
  logoUrl?: string
}

export function resolveTokenProjectLogoFields(params: {
  chainId: number
  address: string
  rawLogoUrl?: string | null
}): TokenProjectLogoFields {
  const fromJson = resolveLogoUrlFromJson(params.chainId, params.address)
  if (fromJson) {
    const logoUrl = resolveClientLogoUrl(fromJson)
    if (logoUrl) {
      return {
        logoUrl,
        logo: {
          url: logoUrl,
          __typename: GraphQLTypename.Image,
        } as ResolversParentTypes['Image'],
      }
    }
  }

  const resolved = getLogoUrlForToken(
    params.chainId,
    params.address,
    params.rawLogoUrl ?? undefined,
  )
  if (!resolved) {
    return {}
  }
  const logoUrl = resolveClientLogoUrl(resolved)
  if (!logoUrl) {
    return {}
  }
  return {
    logoUrl,
    logo: {
      url: logoUrl,
      __typename: GraphQLTypename.Image,
    } as ResolversParentTypes['Image'],
  }
}

/**
 * Minimal TokenProject when batch/local index has no row but logo URIs JSON / assets pipeline can resolve.
 */
export function synthesizeTokenProjectWithResolvedLogo(params: {
  chain: Chain
  address: string
  baseProjectId: string
  name?: string | null
  symbol?: string | null
  rawLogoUrl?: string | null
  safetyLevel?: SafetyLevel
  isSpam?: boolean
}): Maybe<ResolversParentTypes['TokenProject']> {
  const chainId = Number(getChainId(params.chain))
  if (!Number.isFinite(chainId)) {
    return undefined
  }

  const { logo, logoUrl } = resolveTokenProjectLogoFields({
    chainId,
    address: params.address,
    rawLogoUrl: params.rawLogoUrl,
  })

  if (!logoUrl) {
    return undefined
  }

  return {
    id: params.baseProjectId,
    name: params.name ?? params.symbol ?? undefined,
    logo: logo ?? undefined,
    logoUrl,
    isSpam: params.isSpam ?? false,
    safetyLevel: params.safetyLevel ?? SafetyLevelEnum.Verified,
    tokens: [],
    __typename: GraphQLTypename.TokenProject,
  } as ResolversParentTypes['TokenProject']
}

function projectHasResolvableLogo(
  project: ResolversParentTypes['TokenProject'] | null | undefined,
): boolean {
  if (!project) {
    return false
  }
  const url = project.logoUrl ?? project.logo?.url
  return typeof url === 'string' && url.trim().length > 0
}

/**
 * Merge logo from coingecko_uris / assets pipeline when upstream batch returned a project row without logo.
 */
export function enrichTokenProjectWithResolvedLogo(
  project: Maybe<ResolversParentTypes['TokenProject']>,
  params: {
    chain: Chain
    address: string
    rawLogoUrl?: string | null
  },
): Maybe<ResolversParentTypes['TokenProject']> {
  if (!project || projectHasResolvableLogo(project)) {
    return project
  }
  const chainId = Number(getChainId(params.chain))
  if (!Number.isFinite(chainId)) {
    return project
  }
  const { logo, logoUrl } = resolveTokenProjectLogoFields({
    chainId,
    address: params.address,
    rawLogoUrl: params.rawLogoUrl,
  })
  if (!logoUrl) {
    return project
  }
  return {
    ...project,
    logo: logo ?? project.logo,
    logoUrl,
  } as ResolversParentTypes['TokenProject']
}
