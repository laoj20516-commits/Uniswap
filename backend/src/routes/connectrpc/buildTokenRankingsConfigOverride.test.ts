/**
 * buildTokenRankingsConfigOverride 单元测试（supportedRankingTypes：TRENDING → VOLUME 等）
 *
 * 运行：yarn test --testPathPattern="buildTokenRankingsConfigOverride"
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toEqual: (expected: unknown) => void
  toBeUndefined: () => void
}

import { RankingType } from '../../services/config/tokenRankingsConfig.js'
import { buildTokenRankingsConfigOverride } from './buildTokenRankingsConfigOverride.js'

describe('buildTokenRankingsConfigOverride', () => {
  it('should map TRENDING to supportedRankingTypes containing only VOLUME', () => {
    const override = buildTokenRankingsConfigOverride({
      supportedRankingTypes: ['TRENDING'],
    })
    expect(override.supportedRankingTypes).toEqual([RankingType.Volume])
  })

  it('should dedupe VOLUME and TRENDING to a single VOLUME entry', () => {
    const override = buildTokenRankingsConfigOverride({
      supportedRankingTypes: ['VOLUME', 'TRENDING', 'volume'],
    })
    expect(override.supportedRankingTypes).toEqual([RankingType.Volume])
  })

  it('should preserve order when TRENDING follows MARKET_CAP (TRENDING → VOLUME)', () => {
    const override = buildTokenRankingsConfigOverride({
      supportedRankingTypes: ['MARKET_CAP', 'TRENDING'],
    })
    expect(override.supportedRankingTypes).toEqual([RankingType.MarketCap, RankingType.Volume])
  })

  it('should not set supportedRankingTypes when array is empty', () => {
    const override = buildTokenRankingsConfigOverride({ supportedRankingTypes: [] })
    expect(override.supportedRankingTypes).toBeUndefined()
  })
})
