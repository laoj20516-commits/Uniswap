import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { expect, test } from 'playwright/fixtures'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  assertUniversalSearchStubGraphqlHits,
  clickUniversalSearchResultRow,
  fillUniversalSearchQuery,
  openUniversalSearch,
  prepareUniversalSearchPage,
  universalSearchTokenRow,
  waitForRecentlySearchedAssetsGraphql,
} from 'playwright/utils/universalSearchE2e'
import { UNI } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/**
 * Universal Search — stub GraphQL closed loop (fast UI path).
 *
 * **Stubbed:** SearchTokensWeb, RecentlySearchedAssets, TDP Token* (UNI + native ETH).
 * **Default deny:** unmatched GraphQL → `{ data: {} }` (no live backend wedge).
 *
 * Live backend contract: `UniversalSearch.liveBackend.e2e.test.ts` + gate script.
 */
const UNI_ADDRESS = UNI[UniverseChainId.Mainnet].address
const SEARCH_RESULT_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

test.describe('Universal search bar', () => {
  test.describe.configure({ mode: 'serial' })

  test.beforeEach(async ({ page }) => {
    await prepareUniversalSearchPage(page)
  })

  test('should yield clickable result that is then added to recent searches', async ({ page }) => {
    await fillUniversalSearchQuery(page, 'uni')
    await assertUniversalSearchStubGraphqlHits(page, { searchTokensWeb: true })

    const uniRow = universalSearchTokenRow(page, 'ETHEREUM', UNI_ADDRESS, 'UNI')
    await expect(uniRow).toBeVisible({ timeout: SEARCH_RESULT_TIMEOUT_MS })
    await expect(uniRow).toContainText('Uniswap', { timeout: SEARCH_RESULT_TIMEOUT_MS })
    await expect(uniRow).toContainText('UNI', { timeout: SEARCH_RESULT_TIMEOUT_MS })
    await expect(uniRow).toContainText('$', { timeout: SEARCH_RESULT_TIMEOUT_MS })
    await clickUniversalSearchResultRow(page, uniRow, {
      expectedUrl: /\/explore\/tokens\/ethereum\/0x1f9840a85d5af5bf1d1762f925bdaddc4201f984/i,
      tokenAddress: UNI_ADDRESS,
    })

    await openUniversalSearch(page)
    await waitForRecentlySearchedAssetsGraphql(page)
    await assertUniversalSearchStubGraphqlHits(page, { recentlySearchedAssets: true })
    await expect(page.getByText('Recent searches')).toBeVisible({ timeout: SEARCH_RESULT_TIMEOUT_MS })
    await expect(universalSearchTokenRow(page, 'ETHEREUM', UNI_ADDRESS, 'UNI')).toBeVisible({
      timeout: SEARCH_RESULT_TIMEOUT_MS,
    })
  })

  test('should go to the selected result when recent results are shown', async ({ page }) => {
    await fillUniversalSearchQuery(page, 'uni')
    const uniRow = universalSearchTokenRow(page, 'ETHEREUM', UNI_ADDRESS, 'UNI')
    await expect(uniRow).toBeVisible({ timeout: SEARCH_RESULT_TIMEOUT_MS })
    await clickUniversalSearchResultRow(page, uniRow, {
      expectedUrl: /\/explore\/tokens\/ethereum\/0x1f9840a85d5af5bf1d1762f925bdaddc4201f984/i,
      tokenAddress: UNI_ADDRESS,
    })

    await openUniversalSearch(page)
    await fillUniversalSearchQuery(page, 'eth')
    await assertUniversalSearchStubGraphqlHits(page, { searchTokensWeb: true })

    const ethRow = universalSearchTokenRow(page, 'ETHEREUM', NATIVE_CHAIN_ID, 'ETH')
    await expect(ethRow).toBeVisible({ timeout: SEARCH_RESULT_TIMEOUT_MS })
    await clickUniversalSearchResultRow(page, ethRow, {
      expectedUrl: /\/explore\/tokens\/ethereum\/NATIVE/,
      tokenAddress: NATIVE_CHAIN_ID,
    })

    await openUniversalSearch(page)
    await waitForRecentlySearchedAssetsGraphql(page)
    await expect(page.getByText('Recent searches')).toBeVisible({ timeout: SEARCH_RESULT_TIMEOUT_MS })
    await expect(universalSearchTokenRow(page, 'ETHEREUM', NATIVE_CHAIN_ID, 'ETH')).toBeVisible({
      timeout: SEARCH_RESULT_TIMEOUT_MS,
    })
  })
})
