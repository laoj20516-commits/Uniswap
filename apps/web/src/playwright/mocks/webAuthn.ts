import type { Page } from '@playwright/test'

/**
 * Enables Chromium CDP WebAuthn and adds one virtual authenticator (resident key + UV).
 * Prefer importing **`test` from `playwright/fixtures/webAuthnTest`** so this runs automatically;
 * call this only when you need explicit timing control in a spec that uses plain `@playwright/test`.
 */
export async function setupWebAuthn(page: Page) {
  const client = await page.context().newCDPSession(page)
  await client.send('WebAuthn.enable')
  await client.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'usb',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
}
