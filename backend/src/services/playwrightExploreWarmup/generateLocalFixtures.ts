/**
 * Generate Playwright ExploreStats connect-rest-fixtures from local backend data.
 * Run once when gateway fetch is unavailable: yarn workspace @uniswap/backend generate:playwright-explore-fixtures
 */
import '../../config/loadEnvWithTier.js'
import { getLogger } from '../../utils/logger.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { coldComputePlaywrightExploreWarmup } from './computeAndWarmExploreStats.js'

export async function generatePlaywrightExploreFixturesFromLocal(): Promise<void> {
  const startMs = getCurrentTimestamp()
  const forceRegenerateFixtures = process.env.PLAYWRIGHT_EXPLORE_FIXTURE_FORCE === '1'

  const result = await coldComputePlaywrightExploreWarmup({
    forceRegenerateFixtures,
    reportProgress: false,
  })

  if (!result.ok) {
    throw new Error(result.error || 'generatePlaywrightExploreFixtures failed')
  }

  getLogger().info('generatePlaywrightExploreFixtures: completed', {
    durationMs: getCurrentTimestamp() - startMs,
    files: result.writtenFixtures,
  })
}

generatePlaywrightExploreFixturesFromLocal().catch((error) => {
  console.error('[generatePlaywrightExploreFixtures]', error)
  process.exit(1)
})
