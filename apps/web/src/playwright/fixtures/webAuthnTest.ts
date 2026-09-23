/**
 * Playwright **`test` / `expect`** augmented with an **automatic virtual WebAuthn authenticator**
 * (`WebAuthn.addVirtualAuthenticator` via CDP). Use for any E2E that exercises passkeys or the
 * embedded wallet WebAuthn ceremony — stable automation without OS dialogs.
 *
 * **Usage**
 * ```ts
 * import { expect, test } from 'playwright/fixtures/webAuthnTest'
 * ```
 *
 * **Do not** call `setupWebAuthn(page)` manually in the same spec — the `_virtualWebAuthn` fixture
 * runs before each test.
 *
 * Cross-page / Extension popup: call `setupWebAuthn(popup)` (idempotent) and optionally
 * `assertResidentWebAuthnCredential(page)` after CreateWallet — probes via typed
 * `WebAuthn.getCredentials` (Chromium has no `getVirtualAuthenticators` in current CDP).
 *
 * **Do not** import `test` from `playwright/fixtures` (the default GraphQL merge) in passkey specs:
 * that loads Anvil → `uniswap/.../tokens` → `@uniswap/sdk-core` and fails Playwright’s Babel step.
 * Pair this module with `stubPortfolioBalancesGraphql` / `setupEmbeddedWalletPasskeySignupRoutes` from
 * `graphql.ts` / `embeddedWalletPasskeySignup.ts` as needed.
 *
 * @see setupWebAuthn in `playwright/mocks/webAuthn.ts`
 */
import { expect, test as base, type PlaywrightTestArgs, type TestFixture } from '@playwright/test'
import { setupWebAuthn } from 'playwright/mocks/webAuthn'
import { addPlaywrightBindingInitScript } from 'utilities/src/environment/playwrightBinding'

type PageOnly = Pick<PlaywrightTestArgs, 'page'>

const virtualWebAuthnFixture: TestFixture<void, PageOnly> = async ({ page }, use) => {
  await setupWebAuthn(page)
  await use(undefined)
}

export const test = base.extend<{ _virtualWebAuthn: void }>({
  page: async ({ page }, use) => {
    await addPlaywrightBindingInitScript(page)
    await use(page)
  },
  _virtualWebAuthn: [virtualWebAuthnFixture, { auto: true, scope: 'test' }],
})

export { expect }
