/**
 * Locks generated `tokenPriceQuery.official.ts` to mirrored `web/tokenCharts.graphql` (full document).
 */
import { describe, expect, it } from '@jest/globals'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  OFFICIAL_TOKEN_CHARTS_GRAPHQL,
  OFFICIAL_TOKEN_PRICE_GRAPHQL,
} from '../../services/tokenPriceQuery.official.js'

/** Jest cwd 为 backend/ */
const testFileDir = join(process.cwd(), 'src/graphql/queries/interface')

function norm(s: string) {
  return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

describe('TokenPrice / tokenCharts official module', () => {
  it('OFFICIAL_TOKEN_CHARTS_GRAPHQL matches mirrored tokenCharts.graphql (trimEnd, newlines normalized)', () => {
    const path = join(testFileDir, 'uniswap-data-api-mirror/web/tokenCharts.graphql')
    expect(norm(OFFICIAL_TOKEN_CHARTS_GRAPHQL)).toBe(norm(readFileSync(path, 'utf8').trimEnd()))
  })

  it('OFFICIAL_TOKEN_PRICE_GRAPHQL is TokenPrice operation only (no TokenHistoricalVolumes)', () => {
    const path = join(testFileDir, 'uniswap-data-api-mirror/web/tokenCharts.graphql')
    const full = norm(readFileSync(path, 'utf8').trimEnd())
    const tokenPriceOnly = full.split('\nquery TokenHistoricalVolumes')[0]!.trimEnd()
    expect(OFFICIAL_TOKEN_PRICE_GRAPHQL).toContain('query TokenPrice')
    expect(OFFICIAL_TOKEN_PRICE_GRAPHQL).not.toContain('query TokenHistoricalVolumes')
    expect(norm(OFFICIAL_TOKEN_PRICE_GRAPHQL)).toBe(tokenPriceOnly)
  })
})
