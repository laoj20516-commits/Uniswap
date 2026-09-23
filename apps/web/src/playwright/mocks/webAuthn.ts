import type { BrowserContext, Page } from '@playwright/test'

/**
 * Maps Playwright BrowserContext → CDP virtual authenticator owned by the first page that
 * called `addVirtualAuthenticator` (typically CreateWallet).
 *
 * Note: Chromium CDP ToT / Playwright 1.49 do **not** expose `WebAuthn.getVirtualAuthenticators`;
 * do not invent that method — use the id returned by `addVirtualAuthenticator`.
 *
 * Authenticators are target-scoped for CDP: a later page (Extension Passkey popup) often cannot
 * `getCredentials` with the owner id. `setupWebAuthn` mirrors resident keys onto a per-page
 * authenticator so `navigator.credentials.get` on the popup can succeed.
 */
type ContextAuthenticator = {
  authenticatorId: string
  ownerPage: Page
}

const authenticatorByContext = new WeakMap<BrowserContext, ContextAuthenticator>()
const authenticatorIdByPage = new WeakMap<Page, string>()

const VIRTUAL_AUTHENTICATOR_OPTIONS = {
  protocol: 'ctap2' as const,
  transport: 'usb' as const,
  hasResidentKey: true,
  hasUserVerification: true,
  isUserVerified: true,
  automaticPresenceSimulation: true,
}

export type WebAuthnSetupResult = {
  authenticatorId: string
}

/**
 * Enables Chromium CDP WebAuthn and ensures one virtual authenticator (resident key + UV).
 * Prefer importing **`test` from `playwright/fixtures/webAuthnTest`** so this runs automatically;
 * call this only when you need explicit timing control in a spec that uses plain `@playwright/test`.
 *
 * Do **not** close the owner page that first called `addVirtualAuthenticator` before later
 * ceremonies — Chromium removes that authenticator with the target (mirroring would then fail).
 */
export async function setupWebAuthn(page: Page): Promise<WebAuthnSetupResult> {
  const context = page.context()
  const client = await context.newCDPSession(page)
  await client.send('WebAuthn.enable')

  const pageLocalId = authenticatorIdByPage.get(page)
  if (pageLocalId) {
    return { authenticatorId: pageLocalId }
  }

  const existing = authenticatorByContext.get(context)
  if (!existing) {
    const { authenticatorId } = await client.send('WebAuthn.addVirtualAuthenticator', {
      options: VIRTUAL_AUTHENTICATOR_OPTIONS,
    })
    authenticatorByContext.set(context, { authenticatorId, ownerPage: page })
    authenticatorIdByPage.set(page, authenticatorId)
    return { authenticatorId }
  }

  try {
    await client.send('WebAuthn.getCredentials', { authenticatorId: existing.authenticatorId })
    authenticatorIdByPage.set(page, existing.authenticatorId)
    return { authenticatorId: existing.authenticatorId }
  } catch {
    // Target cannot see the owner authenticator — mirror credentials for this page's WebAuthn.
  }

  if (existing.ownerPage.isClosed()) {
    throw new Error(
      'WebAuthn owner page was closed before mirroring credentials to the Extension Passkey popup. ' +
        'Keep the CreateWallet tab open until Sign In completes.',
    )
  }

  const ownerClient = await context.newCDPSession(existing.ownerPage)
  await ownerClient.send('WebAuthn.enable')
  const { credentials } = await ownerClient.send('WebAuthn.getCredentials', {
    authenticatorId: existing.authenticatorId,
  })

  const { authenticatorId } = await client.send('WebAuthn.addVirtualAuthenticator', {
    options: VIRTUAL_AUTHENTICATOR_OPTIONS,
  })
  for (const credential of credentials) {
    await client.send('WebAuthn.addCredential', { authenticatorId, credential })
  }
  authenticatorIdByPage.set(page, authenticatorId)
  return { authenticatorId }
}

export type VirtualAuthenticatorCredential = {
  isResidentCredential: boolean
  rpId?: string
  signCount: number
}

export type VirtualAuthenticatorCredentialsResult = {
  credentials: VirtualAuthenticatorCredential[]
}

/**
 * CDP probe of credentials on this page's virtual authenticator (after setupWebAuthn).
 * Call after CreateWallet on the signup page to verify a resident key exists before Extension Sign In.
 */
export async function getVirtualAuthenticatorCredentials(
  page: Page,
): Promise<VirtualAuthenticatorCredentialsResult> {
  const { authenticatorId } = await setupWebAuthn(page)
  const client = await page.context().newCDPSession(page)
  await client.send('WebAuthn.enable')
  const { credentials } = await client.send('WebAuthn.getCredentials', { authenticatorId })
  return {
    credentials: credentials.map((credential) => ({
      isResidentCredential: credential.isResidentCredential,
      rpId: credential.rpId,
      signCount: credential.signCount,
    })),
  }
}

/** Fails closed when CreateWallet did not leave a resident credential on the virtual authenticator. */
export async function assertResidentWebAuthnCredential(page: Page): Promise<void> {
  const { credentials } = await getVirtualAuthenticatorCredentials(page)
  const hasResident = credentials.some((credential) => credential.isResidentCredential)
  if (!hasResident) {
    throw new Error(
      `Expected ≥1 resident WebAuthn credential on virtual authenticator (got ${credentials.length}). ` +
        'CreateWallet and Extension Sign In must share the same persistent Chromium profile.',
    )
  }
}
