import { describe, expect, it } from '@jest/globals'
import { SafetyLevel as GraphQLSafetyLevelEnum } from '../../../types/graphql.js'
import { SafetyLevel as TradingApiSafetyLevel } from '../../../types/tradingApi.js'
import {
  mapDataSourceSafetyLevelToTradingApi,
  mapGraphqlSafetyLevelToTradingApi,
  mapLocalTokenProjectToSwappableProject,
  mapTokenProjectToSwappableProject,
  toSwappableTokenProjectLogo,
} from './mapSwappableTokenProject.js'

describe('mapSwappableTokenProject', () => {
  it('should map GraphQL SafetyLevel enum values to Trading API SafetyLevel', () => {
    expect(mapGraphqlSafetyLevelToTradingApi(GraphQLSafetyLevelEnum.Verified)).toBe(
      TradingApiSafetyLevel.VERIFIED,
    )
    expect(mapGraphqlSafetyLevelToTradingApi(GraphQLSafetyLevelEnum.MediumWarning)).toBe(
      TradingApiSafetyLevel.MEDIUM_WARNING,
    )
    expect(mapGraphqlSafetyLevelToTradingApi(GraphQLSafetyLevelEnum.StrongWarning)).toBe(
      TradingApiSafetyLevel.STRONG_WARNING,
    )
    expect(mapGraphqlSafetyLevelToTradingApi(GraphQLSafetyLevelEnum.Blocked)).toBe(
      TradingApiSafetyLevel.BLOCKED,
    )
    expect(mapGraphqlSafetyLevelToTradingApi(undefined)).toBe(TradingApiSafetyLevel.VERIFIED)
  })

  it('should map dataSource SafetyLevel strings to Trading API SafetyLevel', () => {
    expect(mapDataSourceSafetyLevelToTradingApi('STRONG_WARNING')).toBe(
      TradingApiSafetyLevel.STRONG_WARNING,
    )
    expect(mapDataSourceSafetyLevelToTradingApi(undefined)).toBe(TradingApiSafetyLevel.VERIFIED)
  })

  it('should normalize logo to TokenProjectLogo or null', () => {
    expect(toSwappableTokenProjectLogo({ url: ' https://logo.example ' })).toEqual({
      url: 'https://logo.example',
    })
    expect(toSwappableTokenProjectLogo({ url: '   ' })).toBeNull()
    expect(toSwappableTokenProjectLogo(null)).toBeNull()
  })

  it('should drop bare symbol logo urls such as ETH', () => {
    expect(toSwappableTokenProjectLogo({ url: 'ETH' })).toBeNull()
    expect(toSwappableTokenProjectLogo({ url: 'USDC' })).toBeNull()
  })

  it('should map getTokenProject shape to CreateSwappableTokenProject', () => {
    expect(
      mapTokenProjectToSwappableProject({
        logo: { id: 'test-logo', url: 'https://logo.example' },
        safetyLevel: GraphQLSafetyLevelEnum.MediumWarning,
        isSpam: true,
      }),
    ).toEqual({
      logo: { url: 'https://logo.example' },
      safetyLevel: TradingApiSafetyLevel.MEDIUM_WARNING,
      isSpam: true,
    })
  })

  it('should map local token project JSON to CreateSwappableTokenProject', () => {
    expect(
      mapLocalTokenProjectToSwappableProject({
        logo: { url: 'https://local.example' },
        safetyLevel: 'BLOCKED',
        isSpam: false,
      }),
    ).toEqual({
      logo: { url: 'https://local.example' },
      safetyLevel: TradingApiSafetyLevel.BLOCKED,
      isSpam: false,
    })
  })
})
