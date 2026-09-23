import { Buffer } from 'node:buffer'
import type { Page } from '@playwright/test'
import { EMBEDDED_WALLET_E2E_WEBAUTHN_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { routeApiPath } from 'playwright/fixtures/tradingApi'

/** Default wallet address returned by stubbed `CreateWallet` (matches prior GetStarted E2E). */
export const EMBEDDED_WALLET_E2E_DEFAULT_ADDRESS =
  '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f' as const

/**
 * Connect JSON body for `ChallengeResponse` (`challengeOptions` is WebAuthn creation options JSON).
 * Used with virtual WebAuthn (`playwright/fixtures/webAuthnTest` or `setupWebAuthn`) so Playwright
 * can complete `navigator.credentials.create`.
 */
export function buildEmbeddedWalletChallengeJsonBody(unitagName: string): string {
  const optionsJson = JSON.stringify({
    challenge: Buffer.from('playwright-e2e-passkey-challenge-32b!').toString('base64url'),
    // Playwright E2E page origin is `http://localhost:<port>` — Chromium WebAuthn rejects IP literal rpIds.
    rp: { name: 'Uniswap', id: 'localhost' },
    user: {
      id: Buffer.from('playwright-e2e-user').toString('base64url'),
      name: unitagName,
      displayName: unitagName,
    },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    timeout: EMBEDDED_WALLET_E2E_WEBAUTHN_TIMEOUT_MS,
    attestation: 'none',
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
    excludeCredentials: [],
  })
  return JSON.stringify({ challengeOptions: optionsJson })
}

/**
 * Stubs embedded-wallet gateway + unitags API so the **full** Get-the-app signup path
 * (choose unitag → create passkey → claim) runs in CI without real infra.
 * Pair with `playwright/fixtures/webAuthnTest` (recommended) or `setupWebAuthn` from `playwright/mocks/webAuthn`.
 */
export async function setupEmbeddedWalletPasskeySignupRoutes(
  page: Page,
  options: { unitagName: string; walletAddress?: string },
): Promise<void> {
  const { unitagName, walletAddress = EMBEDDED_WALLET_E2E_DEFAULT_ADDRESS } = options

  await routeApiPath(
    page,
    `/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/Challenge`,
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: buildEmbeddedWalletChallengeJsonBody(unitagName),
      })
    },
  )

  await routeApiPath(
    page,
    `/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/CreateWallet`,
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ walletAddress }),
      })
    },
  )

  await routeApiPath(
    page,
    `/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/SignMessages`,
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      // Unitag claim signs via SignMessages; stub a non-empty signature so POST /unitags/username can proceed.
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          signedMessages: [
            '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef1b',
          ],
        }),
      })
    },
  )

  await routeApiPath(page, `/api/unitags/username*`, async (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      })
      return
    }
    if (req.method() === 'GET') {
      const u = new URL(req.url())
      if (u.searchParams.get('username') !== unitagName) {
        await route.continue()
        return
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ available: true, requiresEnsMatch: false }),
      })
      return
    }
    await route.continue()
  })
}
