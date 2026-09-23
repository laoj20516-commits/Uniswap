/**
 * Embedded Wallet **local backend stub** smoke (real ConnectRPC via setupProxy `/v2`, not Playwright route mocks).
 *
 * Complements:
 * - `GetStarted.e2e.test.ts` — full signup UI with stubbed HTTP + virtual WebAuthn
 * - `packages/uniswap/src/data/rest/embeddedWallet/requests.test.ts` — Jest RPC mocks
 * - `backend/src/services/embeddedWalletLocalStub.test.ts` — handler unit tests
 *
 * Gate: `App.smoketest.e2e.test.ts` covers Challenge/Disconnect HTTP contract (PR-blocking).
 * This file adds browser-origin fetch parity with `fetchChallengeRequest` transport path.
 */
import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  EMBEDDED_WALLET_CHALLENGE_PATH,
  parseEmbeddedWalletChallengeBody,
} from 'playwright/utils/embeddedWalletLocalStub'

test.describe('Embedded wallet local stub (frontend service path)', () => {
  test('fetchChallengeRequest transport hits backend stub from page origin', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled('/swap'), { waitUntil: 'domcontentloaded' })

    const result = await page.evaluate(async (challengePath) => {
      const response = await fetch(challengePath, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
        },
        body: JSON.stringify({
          type: 1,
          action: 'CREATE_WALLET',
          options: { username: 'e2e-local-stub' },
        }),
      })
      if (!response.ok) {
        throw new Error(`Challenge failed: ${response.status} ${await response.text()}`)
      }
      return (await response.json()) as { challengeOptions: string }
    }, EMBEDDED_WALLET_CHALLENGE_PATH)

    const { challengeOptions } = parseEmbeddedWalletChallengeBody(result)
    expect(typeof challengeOptions.challenge).toBe('string')
    expect(challengeOptions.rp?.id).toBe('localhost')
  })
})
