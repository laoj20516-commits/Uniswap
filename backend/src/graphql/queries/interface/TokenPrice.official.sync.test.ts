/**
 * Locks generated `tokenPriceQuery.official.ts` to mirrored `web/tokenCharts.graphql` (full document).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { OFFICIAL_TOKEN_CHARTS_GRAPHQL } from '../../services/tokenPriceQuery.official.js'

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
})
