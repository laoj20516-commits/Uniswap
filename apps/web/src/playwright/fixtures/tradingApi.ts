import { expect, type Page, type Response, type Route } from '@playwright/test'
import { isTradingApiQuotePostResponse } from 'playwright/fixtures/tradingApiQuote'
import type { SwapApprovalDiagnosticSnapshot } from 'uniswap/src/features/transactions/swap/services/swapApprovalDiagnostics'
import { uniswapUrls } from 'uniswap/src/constants/urls'

/**
 * Playwright `page.route` glob for browser requests to the local Trading API proxy.
 * Node-side `uniswapUrls.tradingApiUrl` may be an absolute gateway URL; the app still
 * fetches `http://localhost:3000/api/trading/...` in E2E.
 */
export function tradingApiBrowserRoutePattern(endpoint: string): string {
  const combined = `${uniswapUrls.tradingApiUrl}${endpoint}`
  if (combined.startsWith('http://') || combined.startsWith('https://')) {
    try {
      const pathname = new URL(combined).pathname
      return `**${pathname.startsWith('/') ? pathname : `/${pathname}`}`
    } catch {
      // Fall through to relative handling.
    }
  }
  const pathOnly = combined.startsWith('/') ? combined : `/${combined}`
  return `**${pathOnly}`
}

function createTradingApiStubHandler(modifyData?: (data: any) => any) {
  return async (route: Route) => {
    const request = route.request()
    const postData = request.postDataJSON()

    // Production closed loop (Playwright E2E + local Anvil):
    // Preserve the client's `simulateTransaction` flag. The web app sets it from
    // `alreadyApproved` (classic) / skips bridge — see getTradeSettingsDeadline path in
    // swapTxAndGasInfoService. Backend then `eth_call`s via getRpcProviderByChainId, which
    // under `REACT_APP_LOCAL_ANVIL_FORK` + `REACT_APP_LOCAL_ANVIL_RPC_1` hits Anvil (same
    // state as the wallet), not live mainnet / Tenderly cloud.
    // Do not force `false` here — that was a legacy bypass when TAPI RPC was mainnet-only.
    let modifiedData = { ...postData }

    if (modifyData) {
      modifiedData = modifyData(modifiedData)
    }

    await route.continue({
      postData: JSON.stringify(modifiedData),
    })
  }
}

/**
 * Stub Trading API browser routes (local proxy). Continues the request with optional
 * body transforms; does **not** override production `simulateTransaction` by default.
 * In local dev, `tradingApiUrl` often starts with `/api/trading`, so we use `**` + path glob.
 */
export async function stubTradingApiEndpoint(
  page: Page,
  endpoint: string,
  modifyData?: (data: any) => any,
) {
  const handler = createTradingApiStubHandler(modifyData)
  await page.route(tradingApiBrowserRoutePattern(endpoint), handler)
}

/**
 * Registers a route for Trading API paths the browser hits in local E2E (via dev proxy).
 */
export async function routeApiPath(
  page: Page,
  resolvedUrl: string,
  handler: (route: Route) => void | Promise<void>,
) {
  if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
    try {
      const pathname = new URL(resolvedUrl).pathname
      await page.route(`**${pathname}`, handler)
      return
    } catch {
      await page.route(resolvedUrl, handler)
      return
    }
  }
  const pathOnly = resolvedUrl.startsWith('/') ? resolvedUrl : `/${resolvedUrl}`
  await page.route(`**${pathOnly}`, handler)
}

export type TradingQuoteWaitMatch = {
  tokenIn?: string
  tokenOut?: string
  /**
   * When true (swap form fill), ignore USD-spot price probes that share tokenIn/tokenOut
   * (`isUSDQuote: true` / EXACT_OUTPUT 100k reference amounts).
   */
  excludeUsdSpot?: boolean
  /** Prefer `EXACT_INPUT` for classic swap fills. */
  type?: string
  /** Exact request amount (raw). */
  amount?: string
}

function addressesEqual(a: string, b: unknown): boolean {
  return typeof b === 'string' && a.toLowerCase() === b.toLowerCase()
}

/** True when the quote POST body matches optional token filters (avoids latching USD/Convert probes). */
export function tradingQuotePostMatches(
  response: Response,
  match?: TradingQuoteWaitMatch,
): boolean {
  if (!match) {
    return true
  }
  const hasAny =
    Boolean(match.tokenIn) ||
    Boolean(match.tokenOut) ||
    Boolean(match.excludeUsdSpot) ||
    Boolean(match.type) ||
    Boolean(match.amount)
  if (!hasAny) {
    return true
  }
  let body: Record<string, unknown> | null = null
  try {
    body = response.request().postDataJSON() as Record<string, unknown> | null
  } catch {
    return false
  }
  if (!body) {
    return false
  }
  if (match.excludeUsdSpot && body.isUSDQuote === true) {
    return false
  }
  if (match.type && String(body.type ?? '') !== match.type) {
    return false
  }
  if (match.amount && String(body.amount ?? '') !== match.amount) {
    return false
  }
  if (match.tokenIn && !addressesEqual(match.tokenIn, body.tokenIn)) {
    return false
  }
  if (match.tokenOut && !addressesEqual(match.tokenOut, body.tokenOut)) {
    return false
  }
  return true
}

/** Begin waiting for the next POST `/v1/quote` before mutating swap input (pairs with {@link awaitTradingQuoteResponse}). */
export function beginWaitForTradingQuote(
  page: Page,
  timeoutMs: number,
  match?: TradingQuoteWaitMatch,
): Promise<Response> {
  return page.waitForResponse(
    (response) => isTradingApiQuotePostResponse(response) && tradingQuotePostMatches(response, match),
    { timeout: timeoutMs },
  )
}

/** Assert quote POST succeeded after {@link beginWaitForTradingQuote}. */
export async function awaitTradingQuoteResponse(responsePromise: Promise<Response>): Promise<void> {
  const response = await responsePromise
  if (response.status() !== 200) {
    const body = await response.text().catch(() => '')
    throw new Error(`POST /v1/quote failed with ${response.status()}: ${body.slice(0, 800)}`)
  }
}

/** Waits until POST `/v1/quote` succeeds (excludes `/indicative_quote`). */
export async function waitForTradingQuoteOk(page: Page, timeoutMs: number): Promise<void> {
  try {
    await page.waitForResponse(
      (response) => isTradingApiQuotePostResponse(response) && response.status() === 200,
      { timeout: timeoutMs },
    )
  } catch (error) {
    if (error instanceof Error && /Timeout.*exceeded/i.test(error.message)) {
      throw new Error(`Timeout ${timeoutMs}ms exceeded waiting for POST /v1/quote 200`)
    }
    throw error
  }
}

function isTradingApiCheckApprovalPostResponse(response: Response): boolean {
  if (response.request().method() !== 'POST') {
    return false
  }
  try {
    const pathname = new URL(response.url()).pathname
    return pathname.endsWith('/check_approval')
  } catch {
    return response.url().includes('/check_approval')
  }
}

/** Latest in-app approval diagnostic (`publishSwapApprovalDiagnostic`). */
export async function readSwapApprovalDiagnosticFromPage(
  page: Page,
): Promise<SwapApprovalDiagnosticSnapshot | null> {
  return page.evaluate(() => window.__playwrightReadSwapApprovalDiagnostic__?.() ?? null)
}

/**
 * Cypress parity: wait until the form Review CTA is actionable with ERC-20 → Permit2 approval calldata.
 * Accepts stale calldata from `keepPreviousData` when a refetch times out — does not require a second network 200.
 */
export async function waitForPermit2ApprovalFormReady(page: Page, timeoutMs: number): Promise<void> {
  try {
    await expect
      .poll(
        async () => {
          const snapshot = await readSwapApprovalDiagnosticFromPage(page)
          return Boolean(snapshot?.hasApproveTxInContext)
        },
        { timeout: timeoutMs },
      )
      .toBe(true)
  } catch (error) {
    const snapshot = await readSwapApprovalDiagnosticFromPage(page)
    throw new Error(
      [
        `Permit2 approval form not ready within ${timeoutMs}ms (Cypress parity: UI calldata, not refetch network 200).`,
        `diagnostic=${JSON.stringify(snapshot)}`,
        error instanceof Error ? error.message : String(error),
      ].join('\n'),
    )
  }
}

/**
 * Cypress parity: wait until check_approval settled with approval:null (token + Permit2 already approved).
 */
export async function waitForPermit2PreApprovedFormReady(page: Page, timeoutMs: number): Promise<void> {
  try {
    await expect
      .poll(
        async () => {
          const snapshot = await readSwapApprovalDiagnosticFromPage(page)
          return Boolean(
            snapshot?.approvalCheckSettled &&
              snapshot.noApprovalRequiredFromApi &&
              !snapshot.hasApproveTxInContext,
          )
        },
        { timeout: timeoutMs },
      )
      .toBe(true)
  } catch (error) {
    const snapshot = await readSwapApprovalDiagnosticFromPage(page)
    throw new Error(
      [
        `Permit2 pre-approved form not ready within ${timeoutMs}ms.`,
        `diagnostic=${JSON.stringify(snapshot)}`,
        error instanceof Error ? error.message : String(error),
      ].join('\n'),
    )
  }
}

/** Waits until POST `/v1/check_approval` succeeds with an approval or null body (production Permit2 pre-review). */
export async function waitForCheckApprovalOk(
  page: Page,
  timeoutMs: number,
  options?: { requireApprovalTx?: boolean; requireNoApprovalTx?: boolean },
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup()
      reject(
        new Error(
          `Timeout ${timeoutMs}ms exceeded waiting for POST /v1/check_approval 200` +
            (options?.requireApprovalTx ? ' with approval tx' : '') +
            (options?.requireNoApprovalTx ? ' with approval:null' : ''),
        ),
      )
    }, timeoutMs)

    const onResponse = async (response: Response): Promise<void> => {
      if (!isTradingApiCheckApprovalPostResponse(response)) {
        return
      }
      if (response.status() !== 200) {
        const body = await response.text().catch(() => '')
        cleanup()
        reject(
          new Error(
            `POST /v1/check_approval failed with ${response.status()}: ${body.slice(0, 800)}`,
          ),
        )
        return
      }
      try {
        const body = (await response.json()) as { approval?: unknown }
        if (options?.requireApprovalTx && !body.approval) {
          return
        }
        if (options?.requireNoApprovalTx && body.approval) {
          return
        }
      } catch {
        return
      }
      cleanup()
      resolve()
    }

    const cleanup = (): void => {
      clearTimeout(timer)
      page.off('response', onResponse)
    }

    page.on('response', onResponse)
  })
}
