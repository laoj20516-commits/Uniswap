import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { expect, test } from 'playwright/fixtures'
import {
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  UNIVERSAL_SEARCH_LIVE_DESCRIBE_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  clickUniversalSearchResultRow,
  fillUniversalSearchQuery,
  openUniversalSearch,
  prepareUniversalSearchLiveBackendPage,
  universalSearchTokenRow,
  waitForRecentlySearchedAssetsGraphql,
} from 'playwright/utils/universalSearchE2e'
import { UNI } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/**
 * Universal Search — live local backend contract (hybrid GraphQL).
 *
 * **Live (production path):**
 * - `SearchTokensWeb` → local backend via setupProxy `/v1/graphql`
 * - `RecentlySearchedAssets` → local backend (recent searches UI)
 *
 * **Isolated (TDP wedge prevention):**
 * - `Token` / `TokenWeb` / pool / tx / chart ops → empty stub (see `stubUniversalSearchLiveTdpIsolationGraphql`)
 *
 * **Out of scope here:** full TDP resolver, charts, pool transactions — covered by `TokenDetails.warning` / `networkMode` / `arbitrumUsdt` / `uni` / `tdpSwap.*` E2Es.
 *
 * Requires a warm E2E stack with backend SearchTokensWeb (same as `playwright:e2e:stack`).
 * Runs in default `yarn playwright:test` — not behind an opt-in env skip.
 */
const UNI_ADDRESS = UNI[UniverseChainId.Mainnet].address
const SEARCH_RESULT_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

test.describe('Universal search bar (live backend)', () => {
  test.describe.configure({ mode: 'serial', timeout: UNIVERSAL_SEARCH_LIVE_DESCRIBE_TIMEOUT_MS })

  test.beforeEach(async ({ page }) => {
    await prepareUniversalSearchLiveBackendPage(page)
  })

  test('should yield clickable live SearchTokensWeb result added to recent searches', async ({ page }) => {
    await fillUniversalSearchQuery(page, 'uni')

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
    await expect(page.getByText('Recent searches')).toBeVisible({ timeout: SEARCH_RESULT_TIMEOUT_MS })
    await expect(universalSearchTokenRow(page, 'ETHEREUM', UNI_ADDRESS, 'UNI')).toBeVisible({
      timeout: SEARCH_RESULT_TIMEOUT_MS,
    })
  })

  test('should navigate via live search when recent results are shown', async ({ page }) => {
    await fillUniversalSearchQuery(page, 'uni')
    const uniRow = universalSearchTokenRow(page, 'ETHEREUM', UNI_ADDRESS, 'UNI')
    await expect(uniRow).toBeVisible({ timeout: SEARCH_RESULT_TIMEOUT_MS })
    await clickUniversalSearchResultRow(page, uniRow, {
      expectedUrl: /\/explore\/tokens\/ethereum\/0x1f9840a85d5af5bf1d1762f925bdaddc4201f984/i,
      tokenAddress: UNI_ADDRESS,
    })

    await openUniversalSearch(page)
    await fillUniversalSearchQuery(page, 'eth')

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
