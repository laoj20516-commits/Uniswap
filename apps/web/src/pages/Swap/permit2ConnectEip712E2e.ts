import type { Page, Request, Response } from '@playwright/test'
import { expect } from 'playwright/fixtures'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  ensureSwapWalletProviderPatched,
  installSwapWalletRpcMonitor,
  type SwapWalletRpcMonitor,
} from 'playwright/fixtures/walletRpcMonitor'
import { CSRF_HEADER_NAME } from 'utilities/src/csrf/names'
import { getPermit2AllowanceSpenderAddress } from 'constants/permit2'
import { gotoSwapPage } from 'pages/Swap/swapExecutionE2e'
import {
  ANVIL_E2E_PERMIT2_TOKENS,
  clearPermit2ToUrAllowanceOnAnvil,
} from 'test-fixtures/anvil/permit2Anvil'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/testWallet'
import type { PermitSubmissionRequest } from 'types/permit2'
import { isSerializablePermitSingle } from 'types/permit2'
import { isAddress, type Address, type Hash } from 'viem'

/** POST /api/permit2/submit wire body (`toPermit2SubmitWirePayload` + optional `csrfToken`). */
type Permit2SubmitWireBody = PermitSubmissionRequest & { csrfToken?: string }

function isPermit2SubmitWireBody(value: unknown): value is Permit2SubmitWireBody {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const body = value as Record<string, unknown>
  if (typeof body.signature !== 'string' || typeof body.from !== 'string') {
    return false
  }
  const chainId = Number(body.chainId)
  if (!Number.isFinite(chainId) || chainId <= 0) {
    return false
  }
  if (!isSerializablePermitSingle(body.permitData)) {
    return false
  }
  if (body.csrfToken !== undefined && typeof body.csrfToken !== 'string') {
    return false
  }
  return true
}

function isPermit2SubmitUrl(url: string): boolean {
  return url.includes('/api/permit2/submit')
}

/**
 * Clear persisted Permit2 auto-start status so a fresh page load can call `flow.start()` again
 * (`usePermitAfterConnect` / `permitFlowSingleton`).
 *
 * Production tree (`indexRoot`):
 * `Permit2Provider` → `ConnectionProvider` → `ConnectionProviderPermitEffects` → `usePermitAfterConnect`.
 * Connect success also calls `clearPermit2Cache()` in `connectionProvider` onSuccess.
 */
async function clearPermit2StatusStorageOnNextDocument(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('permit2Status:')) {
          localStorage.removeItem(key)
        }
      }
    } catch {
      // ignore quota / private-mode
    }
  })
}

/**
 * Connect EIP-712 auto-start only needs Layer B cleared (Permit2→UR), so `useWalletFlow`
 * does not skip signing. Do **not** clear ERC-20→Permit2 (Layer A) here — that belongs to
 * Swap Confirm `check_approval` / full-loop Permit2.e2e tests.
 */
export async function clearPermit2AutoStartAllowancesOnAnvil(
  wallet: Address,
  rpcHttpUrl: string = resolveAnvilMainnetRpcHttpUrl(),
): Promise<void> {
  for (const token of ANVIL_E2E_PERMIT2_TOKENS) {
    await clearPermit2ToUrAllowanceOnAnvil(rpcHttpUrl, wallet, token)
  }
}

/**
 * Register **before** navigation / connect so the production POST cannot be missed.
 */
function beginWaitForPermit2SubmitResponse(
  page: Page,
  timeoutMs = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
): Promise<Response> {
  return page.waitForResponse(
    (res) =>
      res.request().method() === 'POST' &&
      isPermit2SubmitUrl(res.url()) &&
      (res.status() === 200 || res.status() === 201),
    { timeout: timeoutMs },
  )
}

async function readPermit2SubmitWireBody(request: Request): Promise<Permit2SubmitWireBody> {
  const raw: unknown = request.postDataJSON()
  expect(isPermit2SubmitWireBody(raw)).toBe(true)
  if (!isPermit2SubmitWireBody(raw)) {
    throw new Error('permit2 submit body is not Permit2SubmitWireBody')
  }
  return raw
}

/**
 * Assert production closed-loop wire format:
 * EnhancedPermitSingle was serialized (`string` amount/nonce/…) before POST.
 * CSRF: `useCsrfToken` / `api.ts` header and/or `submitPermit2` body `csrfToken`.
 */
async function expectPermit2SubmitProductionWire(
  response: Response,
  options?: { chainId?: number; wallet?: Address },
): Promise<Permit2SubmitWireBody> {
  expect(response.ok()).toBe(true)
  const request = response.request()
  const body = await readPermit2SubmitWireBody(request)

  expect(typeof body.signature).toBe('string')
  expect(body.signature.startsWith('0x')).toBe(true)
  expect(body.signature.length).toBeGreaterThan(2)

  expect(body.permitData?.details).toBeDefined()
  const { token, amount, expiration, nonce } = body.permitData.details
  expect(isAddress(token)).toBe(true)
  expect(typeof amount).toBe('string')
  expect(typeof expiration).toBe('string')
  expect(typeof nonce).toBe('string')
  expect(/^\d+$/.test(amount)).toBe(true)
  expect(/^\d+$/.test(expiration)).toBe(true)
  expect(/^\d+$/.test(nonce)).toBe(true)

  expect(isAddress(body.permitData.spender)).toBe(true)
  expect(typeof body.permitData.sigDeadline).toBe('string')
  expect(/^\d+$/.test(body.permitData.sigDeadline)).toBe(true)

  const topChainId = Number(body.chainId)
  expect(Number.isFinite(topChainId) && topChainId > 0).toBe(true)
  if (body.permitData.chainId !== undefined) {
    expect(String(body.permitData.chainId)).toBe(String(topChainId))
  }
  if (options?.chainId != null) {
    expect(topChainId).toBe(options.chainId)
    // Local Permit2 auto-start signs with spender = Universal Router (`useWalletFlow` → classic parity).
    expect(getAddressLower(body.permitData.spender)).toBe(
      getAddressLower(getPermit2AllowanceSpenderAddress(options.chainId)),
    )
  }

  expect(isAddress(body.from)).toBe(true)
  if (options?.wallet) {
    expect(getAddressLower(body.from)).toBe(getAddressLower(options.wallet))
  }

  // Playwright lowercases request headers; CSRF_HEADER_NAME is already lowercase.
  const headers = request.headers()
  const csrfHeader = headers[CSRF_HEADER_NAME]
  const hasCsrf = Boolean(csrfHeader) || typeof body.csrfToken === 'string'
  expect(hasCsrf).toBe(true)

  return body
}

function getAddressLower(value: string): string {
  return value.toLowerCase()
}

/**
 * Connect auto-start closed loop (production, no mocks of SUT modules):
 * `indexRoot` `Permit2Provider` + `ConnectionProvider`
 * → modal connect (`useConnect` / wagmi)
 * → `usePermitAfterConnect` + `useBestToken` + `useCsrfToken`
 * → `useWalletFlow` → `usePermit2Builder` / `usePermit2Sign` (EIP-712)
 * → `safeSubmitPermit2` / `permit2` / `permit2Api` → `POST /api/permit2/submit`
 */
export async function runPermit2ConnectEip712ClosedLoop(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: {
    swapPath?: string
    chainId?: number
    wallet?: Address
    timeoutMs?: number
  },
): Promise<{
  submitBody: Permit2SubmitWireBody
  walletRpcMonitor: SwapWalletRpcMonitor
  signatureHash?: Hash
}> {
  const chainId = options?.chainId ?? 1
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS
  const swapPath = options?.swapPath ?? '/swap/'

  // Allowance clear is owned by the spec `beforeEach` (`clearPermit2AutoStartAllowancesOnAnvil`) — do not repeat here.

  await clearPermit2StatusStorageOnNextDocument(page)
  const walletRpcMonitor = await installSwapWalletRpcMonitor(page)
  const submitWait = beginWaitForPermit2SubmitResponse(page, timeoutMs)

  // `gotoSwapPage` → `expectWalletAutoConnected` → Connect → WalletModal → mock connector
  // (`connectionProvider` onSuccess clears permit2Status, then auto `flow.start()`).
  await gotoSwapPage(page, swapPath, anvil, { requireEthBalanceText: false })
  await ensureSwapWalletProviderPatched(page)

  const submitResponse = await submitWait
  const submitBody = await expectPermit2SubmitProductionWire(submitResponse, {
    chainId,
    ...(options?.wallet ? { wallet: options.wallet } : {}),
  })

  await walletRpcMonitor.refreshFromPage()
  const signed =
    walletRpcMonitor.methods.includes('eth_signTypedData_v4') ||
    walletRpcMonitor.methods.includes('eth_signTypedData')
  expect(signed).toBe(true)

  return {
    submitBody,
    walletRpcMonitor,
    signatureHash: submitBody.signature.startsWith('0x') ? submitBody.signature : undefined,
  }
}
