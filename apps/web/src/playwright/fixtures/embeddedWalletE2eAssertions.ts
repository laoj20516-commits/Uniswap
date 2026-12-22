/**
 * Shared Playwright assertions for embedded-wallet local-stub E2E
 * (unitag claim SignMessages, wallet_getCapabilities settle, recovery reveal).
 */
import { expect, type Page, type Response } from '@playwright/test'
import {
  EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC } from 'playwright/utils/embeddedWalletLocalStub'
import { domClick } from 'playwright/utils/domClick'

/** Mirror `GetCapabilitiesStatus` — avoid pulling Redux into Playwright Babel graph. */
const CapsStatus = {
  Unknown: 'Unknown',
  Supported: 'Supported',
  Unsupported: 'Unsupported',
} as const

export function isEmbeddedWalletServicePost(url: string, methodName: string): boolean {
  return url.includes(`EmbeddedWalletService/${methodName}`)
}

/** Arm before Create passkey — claim signs via SignMessages then POST /unitags/username. */
export function armEmbeddedWalletUnitagClaimWaits(page: Page): {
  signMessagesResponse: Promise<Response>
  unitagClaimResponse: Promise<Response>
} {
  // Do not require res.ok() here — surface HTTP 400 bodies in assertions (local stub verify failures).
  const signMessagesResponse = page.waitForResponse(
    (res) =>
      isEmbeddedWalletServicePost(res.url(), 'SignMessages') && res.request().method() === 'POST',
    { timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS },
  )
  const unitagClaimResponse = page.waitForResponse(
    (res) => {
      if (res.request().method() !== 'POST') {
        return false
      }
      try {
        const path = new URL(res.url()).pathname
        return path.endsWith('/unitags/username') || path.endsWith('/api/unitags/username')
      } catch {
        return res.url().includes('/unitags/username')
      }
    },
    { timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS },
  )
  return { signMessagesResponse, unitagClaimResponse }
}

export async function assertEmbeddedWalletUnitagClaimSucceeded(
  signMessagesResponse: Promise<Response>,
  unitagClaimResponse: Promise<Response>,
): Promise<void> {
  const signRes = await signMessagesResponse
  const signBodyText = await signRes.text()
  expect(signRes.ok(), `SignMessages HTTP ${signRes.status()}: ${signBodyText}`).toBe(true)
  const claimRes = await unitagClaimResponse
  const postData = claimRes.request().postData() ?? ''
  expect(postData, 'claim body should include signed AuthData address').toMatch(/x-uni-address/i)
  // Production axios shape: signature is HTTP header only — never nested in JSON body.
  expect(postData, 'x-uni-sig must not be nested in JSON body').not.toMatch(/"x-uni-sig"/i)
  const uniSig = await claimRes.request().headerValue('x-uni-sig')
  expect(uniSig, 'claim must send x-uni-sig as an HTTP header').toBeTruthy()
  expect(uniSig, 'x-uni-sig should look like an EIP-191 hex signature').toMatch(/^0x[0-9a-fA-F]+$/)
  let claimJson: { 'x-uni-address'?: string; 'x-uni-timestamp'?: number; username?: string }
  try {
    claimJson = JSON.parse(postData) as typeof claimJson
  } catch {
    throw new Error(`claim body is not JSON: ${postData.slice(0, 200)}`)
  }
  expect(claimJson['x-uni-address'], 'AuthData address in body').toMatch(/^0x[0-9a-fA-F]{40}$/)
  expect(typeof claimJson['x-uni-timestamp'], 'AuthData timestamp in body').toBe('number')
  expect(claimRes.ok(), `unitags username claim HTTP ${claimRes.status()}`).toBe(true)
  const claimBody = (await claimRes.json()) as { success?: boolean; errorCode?: string }
  expect(claimBody.errorCode, JSON.stringify(claimBody)).toBeUndefined()
  expect(claimBody.success).toBe(true)
}

/**
 * After EW connect, wagmi probes `wallet_getCapabilities`. Product must settle without throw
 * (EmbeddedWalletProvider returns unsupported atomic/eip7702).
 */
export async function assertEmbeddedWalletGetCapabilitiesSettled(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const snap = window.__playwrightReadWalletCapabilitiesDiagnostic__?.() ?? null
          return snap?.getCapabilitiesStatus ?? 'Unknown'
        }),
      {
        timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
        message: 'embedded wallet wallet_getCapabilities did not leave Unknown',
      },
    )
    .not.toBe(CapsStatus.Unknown)

  const snap = await page.evaluate(() => window.__playwrightReadWalletCapabilitiesDiagnostic__?.() ?? null)
  expect(snap, 'expected wallet capabilities diagnostic snapshot').toBeTruthy()
  expect(snap!.lastError ?? '', 'wallet_getCapabilities must not record a provider throw').not.toMatch(
    /wallet_getCapabilities|unsupported JSON-RPC/i,
  )
  // EW advertises unsupported atomic/eip7702 but still returns a capabilities object → Supported settle.
  expect(snap!.getCapabilitiesStatus).toBe(CapsStatus.Supported)
  expect(snap!.atomicSupportedChainIds).toEqual([])
  expect(snap!.chainCount).toBeGreaterThan(0)
}

export function installEmbeddedWalletPageErrorGuard(page: Page): {
  assertNoWalletGetCapabilitiesThrow: () => void
} {
  const messages: string[] = []
  const onError = (error: Error): void => {
    messages.push(error.message)
  }
  page.on('pageerror', onError)
  return {
    assertNoWalletGetCapabilitiesThrow: () => {
      page.off('pageerror', onError)
      const hits = messages.filter((m) =>
        /wallet_getCapabilities|unsupported JSON-RPC method "wallet_getCapabilities"/i.test(m),
      )
      expect(hits, `pageerror contained wallet_getCapabilities throws: ${hits.join('; ')}`).toEqual([])
    },
  }
}

/** Reveal recovery phrase and assert full Anvil #0 BIP-39 (local stub ExportSeedPhrase → RSA-OAEP decrypt). */
export async function assertEmbeddedWalletRecoveryPhraseRevealed(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: /^Reveal$/i })).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS,
  })
  await domClick(page.getByRole('button', { name: /^Reveal$/i }))
  // Copy control appears only after reveal (proves isRevealed + seedPhrase words are mounted).
  await expect(page.getByText(/^Copy$/i).first()).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
  })
  const words = ANVIL_DEFAULT_ACCOUNT_0_MNEMONIC.split(' ')
  expect(words).toHaveLength(12)
  // All 12 words must be visible — locks ExportSeedPhrase → decrypt → parseRecoveryPhraseWords(12).
  for (const word of words) {
    await expect(page.getByText(word, { exact: true }).first()).toBeVisible({
      timeout: EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
    })
  }
}
