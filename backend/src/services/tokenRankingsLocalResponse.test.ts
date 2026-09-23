import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from '@jest/globals'
import { RankingType, CustomRankingType } from './config/tokenRankingsConfig.js'
import { DEFAULT_TOKEN_RANKINGS_CONFIG } from './config/tokenRankingsConfig.js'
import {
  buildLocalTokenRankingsResponse,
  enrichTokenRankingsJson,
} from './tokenRankingsLocalResponse.js'
import { connectRpcResponseToJson } from '../routes/connectrpc/connectRpcResponseJson.js'

const officialFixturePath = join(
  process.cwd(),
  '../packages/uniswap/src/data/rest/fixtures/generated/TokenRankings.chain1.json',
)

function rankingIds(json: Record<string, unknown>, key: string): string[] {
  const rankings = json.tokenRankings as Record<string, { tokens?: Array<Record<string, unknown>> }>
  const tokens = rankings[key]?.tokens ?? []
  return tokens.map((t) => String(t.multichainId ?? `${t.chain}:${t.address}`))
}

describe('tokenRankingsLocalResponse', () => {
  beforeAll(() => {
    jest.setTimeout(120_000)
  })

  it('should expose official ranking keys with pricePercentChange1Day on stats', async () => {
    const response = await buildLocalTokenRankingsResponse('1', 20, {
      ...DEFAULT_TOKEN_RANKINGS_CONFIG,
      enableCache: false,
    })

    expect(response.tokenRankings?.[RankingType.Volume]?.tokens?.length).toBeGreaterThan(0)
    expect(response.tokenRankings?.[CustomRankingType.Trending]?.tokens?.length).toBeGreaterThan(0)

    const first = response.tokenRankings?.[RankingType.Volume]?.tokens?.[0]
    expect(first?.symbol).toBeTruthy()
    expect(first?.volume1Day?.currency).toBe('USD')
    expect(first?.pricePercentChange1Day).toBeDefined()
  })

  it('should sort TRENDING by 24h volume leaderboard (matches official fixture VOLUME order)', async () => {
    const response = await buildLocalTokenRankingsResponse('1', 15, {
      ...DEFAULT_TOKEN_RANKINGS_CONFIG,
      enableCache: false,
    })

    const json = connectRpcResponseToJson(response) as Record<string, unknown>
    enrichTokenRankingsJson(json)

    const volumeIds = rankingIds(json, RankingType.Volume)
    const trendingIds = rankingIds(json, CustomRankingType.Trending)
    expect(trendingIds.length).toBeGreaterThan(3)
    expect(trendingIds.slice(0, 8)).toEqual(volumeIds.slice(0, 8))

    const official = JSON.parse(readFileSync(officialFixturePath, 'utf8')) as {
      data: { tokenRankings: Record<string, { tokens: Array<{ symbol: string }> }> }
    }
    const officialVolumeTop3 = official.data.tokenRankings.VOLUME.tokens.slice(0, 3).map((t) => t.symbol)
    const localTrendingTop3 = (json.tokenRankings as Record<string, { tokens: Array<{ symbol: string }> }>)[
      CustomRankingType.Trending
    ].tokens
      .slice(0, 3)
      .map((t) => t.symbol)

    expect(localTrendingTop3[0]).toBe('USDC')
    expect(new Set(localTrendingTop3)).toEqual(new Set(officialVolumeTop3))
  })

  it('should set native ETH address to null and multichainId in JSON enrichment', async () => {
    const response = await buildLocalTokenRankingsResponse('1', 50, {
      ...DEFAULT_TOKEN_RANKINGS_CONFIG,
      enableCache: false,
    })
    const json = connectRpcResponseToJson(response) as Record<string, unknown>
    enrichTokenRankingsJson(json)

    const tokens = (json.tokenRankings as Record<string, { tokens: Array<Record<string, unknown>> }>)[
      RankingType.Volume
    ].tokens
    const eth = tokens.find((t) => t.symbol === 'ETH')
    expect(eth).toBeDefined()
    expect(eth?.address).toBeNull()
    expect(eth?.multichainId).toBe('mc:1_ETH')
  })
})
