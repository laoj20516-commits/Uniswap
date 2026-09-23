/**
 * Map local / GraphQL token project fields to Trading API SwappableToken.project.
 * Production contract: GetSwappableTokensResponse TokenProject { logo, safetyLevel, isSpam }.
 */
import type { SafetyLevel as DataSourceSafetyLevel } from '../../../types/dataSource.types.js'
import type { SafetyLevel as GraphQLSafetyLevel } from '../../../types/graphql.js'
import { SafetyLevel as GraphQLSafetyLevelEnum } from '../../../types/graphql.js'
import { SafetyLevel as TradingApiSafetyLevel } from '../../../types/tradingApi.js'
import type { TokenProject } from '../../../utils/getTokenProject.js'
import { resolveClientLogoUrl } from '../../../utils/logoUrl.js'
import type { CreateSwappableTokenProject } from './createSwappableToken.js'

const TRADING_API_SAFETY_BY_GRAPHQL: Record<GraphQLSafetyLevel, TradingApiSafetyLevel> = {
  [GraphQLSafetyLevelEnum.Verified]: TradingApiSafetyLevel.VERIFIED,
  [GraphQLSafetyLevelEnum.MediumWarning]: TradingApiSafetyLevel.MEDIUM_WARNING,
  [GraphQLSafetyLevelEnum.StrongWarning]: TradingApiSafetyLevel.STRONG_WARNING,
  [GraphQLSafetyLevelEnum.Blocked]: TradingApiSafetyLevel.BLOCKED,
}

const TRADING_API_SAFETY_BY_DATA_SOURCE: Record<DataSourceSafetyLevel, TradingApiSafetyLevel> = {
  VERIFIED: TradingApiSafetyLevel.VERIFIED,
  MEDIUM_WARNING: TradingApiSafetyLevel.MEDIUM_WARNING,
  STRONG_WARNING: TradingApiSafetyLevel.STRONG_WARNING,
  BLOCKED: TradingApiSafetyLevel.BLOCKED,
}

export function mapGraphqlSafetyLevelToTradingApi(
  level: GraphQLSafetyLevel | undefined | null,
): TradingApiSafetyLevel {
  if (level == null) {
    return TradingApiSafetyLevel.VERIFIED
  }
  return TRADING_API_SAFETY_BY_GRAPHQL[level] ?? TradingApiSafetyLevel.VERIFIED
}

export function mapDataSourceSafetyLevelToTradingApi(
  level: DataSourceSafetyLevel | undefined | null,
): TradingApiSafetyLevel {
  if (level == null) {
    return TradingApiSafetyLevel.VERIFIED
  }
  return TRADING_API_SAFETY_BY_DATA_SOURCE[level] ?? TradingApiSafetyLevel.VERIFIED
}

export function toSwappableTokenProjectLogo(
  logo: { url?: string | null } | null | undefined,
): { url: string } | null {
  const url = resolveClientLogoUrl(logo?.url)
  return url ? { url } : null
}

export function mapTokenProjectToSwappableProject(
  project: Pick<TokenProject, 'logo' | 'safetyLevel' | 'isSpam'> | null | undefined,
): CreateSwappableTokenProject {
  if (!project) {
    return {
      logo: null,
      safetyLevel: TradingApiSafetyLevel.VERIFIED,
      isSpam: false,
    }
  }
  return {
    logo: toSwappableTokenProjectLogo(project.logo),
    safetyLevel: mapGraphqlSafetyLevelToTradingApi(project.safetyLevel),
    isSpam: project.isSpam ?? false,
  }
}

export function mapLocalTokenProjectToSwappableProject(
  project:
    | {
        logo?: { url?: string | null } | null
        safetyLevel?: DataSourceSafetyLevel
        isSpam?: boolean
      }
    | null
    | undefined,
): CreateSwappableTokenProject {
  if (!project) {
    return {
      logo: null,
      safetyLevel: TradingApiSafetyLevel.VERIFIED,
      isSpam: false,
    }
  }
  return {
    logo: toSwappableTokenProjectLogo(project.logo),
    safetyLevel: mapDataSourceSafetyLevelToTradingApi(project.safetyLevel),
    isSpam: project.isSpam ?? false,
  }
}
