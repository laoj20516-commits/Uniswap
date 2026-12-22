import { expect, type Page, type Request, type Response } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { assertPlaywrightE2eStackReady } from 'playwright/fixtures/e2eStackHealth'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import {
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { parseEther } from 'viem'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { assume0xAddress } from 'utils/wagmi'

/** 300 USDC (6 decimals) — covers fillSwapInputAmount('10') with headroom for fees. */
const BATCHED_SWAP_USDC_FUNDING = 300_000_000n
const USDC_ADDRESS = assume0xAddress(USDC_MAINNET.address)

function batchedSwapPageUrl(swapPath: string): string {
  const flagOverrides = [
    'lng=en-US',
    `featureFlagOverride=${getFeatureFlagName(FeatureFlags.BatchedSwaps)}`,
    // Comma-separated Off list — duplicate query keys only keep the last value in some parsers.
    `featureFlagOverrideOff=${[
      getFeatureFlagName(FeatureFlags.EmbeddedWallet),
      getFeatureFlagName(FeatureFlags.SmartWallet),
    ].join(',')}`,
  ].join('&')
  return swapPath.includes('?') ? `${swapPath}&${flagOverrides}` : `${swapPath}?${flagOverrides}`
}

export async function gotoBatchedSwapPage(
  page: Page,
  swapPath: string,
  anvil: ExtendedAnvilClient,
): Promise<void> {
  await assertPlaywrightE2eStackReady(page)
  await expect
    .poll(async () => anvil.getBalance({ address: TEST_WALLET_ADDRESS }))
    .toBeGreaterThanOrEqual(parseEther('1'))

  // Path is USDC → DAI; without ERC-20 funding Review stays on Insufficient USDC (no /swap_5792).
  await anvil.setErc20Balance(USDC_ADDRESS, BATCHED_SWAP_USDC_FUNDING)
  await expect
    .poll(async () => anvil.getErc20Balance(USDC_ADDRESS, TEST_WALLET_ADDRESS))
    .toBeGreaterThanOrEqual(BATCHED_SWAP_USDC_FUNDING)

  // Silent mock auto-connect is disabled — use production Connect → WalletModal path.
  await gotoWithWalletAutoConnected(page, batchedSwapPageUrl(swapPath))
  await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  // Wallet capabilities must settle before amount entry — otherwise Review can confirm a legacy
  // `/v1/swap` that raced ahead of EIP-5792 `/v1/swap_5792`.
  // Playwright mock answers wallet_getCapabilities in-process (no `/api/rpc` HTTP); wait on the
  // published diagnostic, not page.waitForResponse(RPC).
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const snap = window.__playwrightReadWalletCapabilitiesDiagnostic__?.() ?? null
          return snap?.getCapabilitiesStatus ?? 'Unknown'
        }),
      {
        timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
        message:
          'wallet_getCapabilities did not settle (Supported/Unsupported) before batched swap amount entry',
      },
    )
    .not.toBe('Unknown')
}

export async function stubBatchedSwapTradingApi(page: Page): Promise<void> {
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.quote)
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.approval)
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap5792)
}

export function waitForSwap5792Request(page: Page, timeoutMs = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS): Promise<Request> {
  return page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/swap_5792'),
    { timeout: timeoutMs },
  )
}

export function installLegacySwapRequestGuard(page: Page): { assertLegacySwapNotCalled: () => void } {
  const legacySwapUrls: string[] = []
  const handler = (req: Request) => {
    if (req.method() !== 'POST') {
      return
    }
    const path = new URL(req.url()).pathname
    if (path.endsWith('/v1/swap') && !path.includes('swap_7702') && !path.includes('swap_5792')) {
      legacySwapUrls.push(req.url())
    }
  }
  page.on('request', handler)
  return {
    assertLegacySwapNotCalled: () => {
      page.off('request', handler)
      expect(legacySwapUrls, 'expected batched flow to avoid legacy /v1/swap').toEqual([])
    },
  }
}

type Eip5792SendCallsInvocation = {
  callCount: number
  atomicRequired: boolean
  batchId?: string
}

type Eip5792BatchSettled = {
  batchId: string
  status: number
  receiptCount: number
  atomic: boolean
}

type PlaywrightEip5792Window = Window & {
  __playwrightSendCallsInvocations?: Eip5792SendCallsInvocation[]
  __playwrightGetCallsStatusResults?: Eip5792BatchSettled[]
}

export async function readSendCallsInvocationsFromPage(page: Page): Promise<Eip5792SendCallsInvocation[]> {
  return page.evaluate(() => {
    const win = window as PlaywrightEip5792Window
    return win.__playwrightSendCallsInvocations ?? []
  })
}

async function readSettledBatchesFromPage(page: Page): Promise<Eip5792BatchSettled[]> {
  return page.evaluate(() => {
    const win = window as PlaywrightEip5792Window
    return win.__playwrightGetCallsStatusResults ?? []
  })
}

export function installWalletSendCallsMonitor(page: Page): {
  sendCallsCount: () => number
  dispose: () => void
} {
  let rpcProxyCount = 0
  const handler = (req: Request) => {
    if (req.method() !== 'POST') {
      return
    }
    try {
      const body = req.postDataJSON() as { method?: string } | { method?: string }[]
      const methods = Array.isArray(body) ? body.map((e) => e.method) : [body.method]
      if (methods.includes('wallet_sendCalls')) {
        rpcProxyCount += 1
      }
    } catch {
      // ignore
    }
  }
  page.on('request', handler)
  return {
    sendCallsCount: () => rpcProxyCount,
    dispose: () => page.off('request', handler),
  }
}

type JsonRpcEnvelope = { method?: string; params?: unknown[]; id?: number | string }

function parseJsonRpcEnvelopes(request: Request): JsonRpcEnvelope[] {
  if (request.method() !== 'POST') {
    return []
  }
  try {
    const body = request.postDataJSON() as JsonRpcEnvelope | JsonRpcEnvelope[]
    return Array.isArray(body) ? body : [body]
  } catch {
    return []
  }
}

function isWalletRpcUrl(url: string): boolean {
  return url.includes('/api/rpc') || url.includes(':8545')
}

/** Tracks EIP-5792 wallet_sendCalls / wallet_getCallsStatus (mock provider + optional RPC proxy). */
export function installEip5792RpcMonitor(page: Page): {
  sendCallsInvocations: Eip5792SendCallsInvocation[]
  /** Network HTTP count + in-page mock `__playwrightGetCallsStatusResults` (connector client path). */
  getCallsStatusCount: () => Promise<number>
  settledBatches: Eip5792BatchSettled[]
  waitForSendCalls: (timeoutMs?: number) => Promise<Eip5792SendCallsInvocation>
  waitForBatchSettled: (timeoutMs?: number) => Promise<Eip5792BatchSettled>
  dispose: () => void
} {
  const sendCallsInvocations: Eip5792SendCallsInvocation[] = []
  const settledBatches: Eip5792BatchSettled[] = []
  let getCallsStatusNetworkCount = 0

  const requestHandler = (req: Request) => {
    if (!isWalletRpcUrl(req.url())) {
      return
    }
    for (const entry of parseJsonRpcEnvelopes(req)) {
      if (entry.method === 'wallet_getCallsStatus') {
        getCallsStatusNetworkCount += 1
      }
    }
  }

  const responseHandler = async (response: Response) => {
    if (!isWalletRpcUrl(response.url())) {
      return
    }
    const request = response.request()
    const envelopes = parseJsonRpcEnvelopes(request)
    const has5792Method = envelopes.some(
      (entry) => entry.method === 'wallet_sendCalls' || entry.method === 'wallet_getCallsStatus',
    )
    if (!has5792Method) {
      return
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      return
    }

    const results = Array.isArray(payload) ? payload : [payload]
    for (let i = 0; i < envelopes.length; i++) {
      const entry = envelopes[i]
      const resultBody = results[i]?.result ?? results[0]?.result
      if (entry.method === 'wallet_sendCalls' && resultBody && typeof resultBody === 'object') {
        const params = entry.params?.[0] as {
          calls?: unknown[]
          atomicRequired?: boolean
        }
        sendCallsInvocations.push({
          callCount: params?.calls?.length ?? 0,
          atomicRequired: params?.atomicRequired === true,
          batchId: (resultBody as { id?: string }).id,
        })
      }
      if (entry.method === 'wallet_getCallsStatus') {
        if (resultBody && typeof resultBody === 'object') {
          const status = (resultBody as { status?: number }).status
          if (status != null && status >= 200 && status < 300) {
            settledBatches.push({
              batchId: (resultBody as { id?: string }).id ?? '',
              status,
              receiptCount: ((resultBody as { receipts?: unknown[] }).receipts ?? []).length,
              atomic: (resultBody as { atomic?: boolean }).atomic === true,
            })
          }
        }
      }
    }
  }

  page.on('request', requestHandler)
  page.on('response', responseHandler)

  return {
    sendCallsInvocations,
    getCallsStatusCount: async () => {
      const fromWindow = await readSettledBatchesFromPage(page)
      return Math.max(getCallsStatusNetworkCount, fromWindow.length, settledBatches.length)
    },
    settledBatches,
    waitForSendCalls: async (timeoutMs = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS) => {
      await expect
        .poll(
          async () => {
            const fromWindow = await readSendCallsInvocationsFromPage(page)
            return Math.max(sendCallsInvocations.length, fromWindow.length)
          },
          {
            timeout: timeoutMs,
            message: 'wallet_sendCalls was not observed (mock provider or RPC proxy)',
          },
        )
        .toBeGreaterThan(0)
      const fromWindow = await readSendCallsInvocationsFromPage(page)
      if (fromWindow.length > 0) {
        return fromWindow[fromWindow.length - 1]
      }
      return sendCallsInvocations[sendCallsInvocations.length - 1]
    },
    waitForBatchSettled: async (timeoutMs = SWAP_E2E_PAGE_READY_TIMEOUT_MS) => {
      await expect
        .poll(
          async () => {
            const fromWindow = await readSettledBatchesFromPage(page)
            return Math.max(settledBatches.length, fromWindow.length)
          },
          {
            timeout: timeoutMs,
            message: 'wallet_getCallsStatus did not return a success batch status',
          },
        )
        .toBeGreaterThan(0)
      const fromWindow = await readSettledBatchesFromPage(page)
      if (fromWindow.length > 0) {
        return fromWindow[fromWindow.length - 1]
      }
      return settledBatches[settledBatches.length - 1]
    },
    dispose: () => {
      page.off('request', requestHandler)
      page.off('response', responseHandler)
    },
  }
}