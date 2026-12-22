import { expect, type Page, type Request, type Response } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import type { SwapE2eDiagnosticEvent } from 'uniswap/src/features/transactions/swap/services/swapE2eDiagnostics'
import type { Address } from 'viem'
import { getAddress } from 'viem'

/** Wallet RPC methods that indicate the swap pipeline reached the signer. */
export const SWAP_WALLET_RPC_METHODS = [
  'eth_sendTransaction',
  'eth_sendRawTransaction',
  'eth_signTypedData_v4',
  'eth_signTypedData',
  'personal_sign',
  'eth_sign',
] as const

export type SwapWalletRpcMethod = (typeof SWAP_WALLET_RPC_METHODS)[number]

/** Serializable allowlist for in-page provider patches (`request.method` is plain string). */
const SWAP_WALLET_RPC_METHODS_FOR_BROWSER: string[] = [...SWAP_WALLET_RPC_METHODS]

export function isSwapWalletRpcMethod(method: string | undefined): method is SwapWalletRpcMethod {
  return typeof method === 'string' && (SWAP_WALLET_RPC_METHODS as readonly string[]).includes(method)
}

function isWalletRpcUrl(url: string): boolean {
  return url.includes('/api/rpc') || url.includes(':8545')
}

function parseJsonRpcMethod(request: Request): string | undefined {
  if (request.method() !== 'POST' || !isWalletRpcUrl(request.url())) {
    return undefined
  }
  try {
    const body = request.postDataJSON() as { method?: string } | { method?: string }[]
    if (Array.isArray(body)) {
      return body.map((entry) => entry?.method).find(Boolean)
    }
    return body?.method
  } catch {
    return undefined
  }
}

export type SwapWalletRpcMonitor = {
  methods: SwapWalletRpcMethod[]
  sentTransactionHashes: `0x${string}`[]
  dispose: () => void
  /** Pull latest in-page wallet method/hash observations into this monitor. */
  refreshFromPage: () => Promise<void>
  waitForWalletRpc: (timeoutMs: number) => Promise<SwapWalletRpcMethod[]>
  waitForWalletActivity: (
    anvil: ExtendedAnvilClient,
    walletAddress: Address,
    timeoutMs: number,
  ) => Promise<SwapWalletRpcMethod[]>
}

function parseJsonRpcResponseTxHash(body: unknown): `0x${string}` | undefined {
  if (Array.isArray(body)) {
    for (const entry of body) {
      const hash = parseJsonRpcResponseTxHash(entry)
      if (hash) {
        return hash
      }
    }
    return undefined
  }
  if (!body || typeof body !== 'object') {
    return undefined
  }
  const result = (body as { result?: unknown }).result
  if (typeof result === 'string' && result.startsWith('0x') && result.length === 66) {
    return result as `0x${string}`
  }
  return undefined
}

async function syncInPageWalletMethods(
  page: Page,
  methods: SwapWalletRpcMethod[],
  sentTransactionHashes?: `0x${string}`[],
): Promise<void> {
  const inPage = await page
    .evaluate((rpcMethods) => {
      const calls = window.__pwWalletRequestCalls ?? []
      const matchedMethods = calls
        .map((entry) => entry.method)
        .filter((method): method is string => typeof method === 'string' && rpcMethods.includes(method))
      const hashes = calls
        .map((entry) => entry.result)
        .filter(
          (result): result is `0x${string}` =>
            typeof result === 'string' && result.startsWith('0x') && result.length === 66,
        )
      return { matchedMethods, hashes }
    }, SWAP_WALLET_RPC_METHODS_FOR_BROWSER)
    .catch(() => ({ matchedMethods: [] as string[], hashes: [] as `0x${string}`[] }))

  for (const method of inPage.matchedMethods) {
    if (isSwapWalletRpcMethod(method) && !methods.includes(method)) {
      methods.push(method)
    }
  }
  if (sentTransactionHashes) {
    for (const hash of inPage.hashes) {
      if (!sentTransactionHashes.includes(hash)) {
        sentTransactionHashes.push(hash)
      }
    }
  }
}

/** Patch EIP-1193 provider in-page so wallet calls are visible before HTTP proxy events. */
export async function ensureSwapWalletProviderPatched(page: Page): Promise<void> {
  await page
    .evaluate((rpcMethods) => {
      function tryPatchProvider(): boolean {
        if (window.__pwSwapWalletRpcPatched) {
          return true
        }
        window.__pwWalletRequestCalls = window.__pwWalletRequestCalls ?? []
        const provider = window.ethereum as
          | { request?: (args: { method: string; params?: unknown[] }) => Promise<unknown> }
          | undefined
        if (!provider?.request) {
          return false
        }
        const originalRequest = provider.request.bind(provider)
        provider.request = async (args) => {
          const result = await originalRequest(args)
          if (rpcMethods.includes(args.method)) {
            window.__pwWalletRequestCalls?.push({
              method: args.method,
              params: args.params,
              result: typeof result === 'string' ? result : undefined,
            })
          }
          return result
        }
        window.__pwSwapWalletRpcPatched = true
        return true
      }

      if (tryPatchProvider()) {
        return
      }

      let attempts = 0
      const timer = window.setInterval(() => {
        attempts += 1
        if (tryPatchProvider() || attempts >= 400) {
          window.clearInterval(timer)
        }
      }, 25)
    }, SWAP_WALLET_RPC_METHODS_FOR_BROWSER)
    .catch(() => undefined)
}

/**
 * Record JSON-RPC methods on Anvil / backend RPC proxy during a swap test.
 * Awaits init-script registration before returning so callers can safely navigate
 * (avoids race where eth_signTypedData_v4 is never patched / observed).
 */
export async function installSwapWalletRpcMonitor(page: Page): Promise<SwapWalletRpcMonitor> {
  const methods: SwapWalletRpcMethod[] = []
  const sentTransactionHashes: `0x${string}`[] = []

  await page.addInitScript((rpcMethods) => {
    function tryPatchProvider(): boolean {
      if (window.__pwSwapWalletRpcPatched) {
        return true
      }
      window.__pwWalletRequestCalls = window.__pwWalletRequestCalls ?? []
      const provider = window.ethereum as
        | { request?: (args: { method: string; params?: unknown[] }) => Promise<unknown> }
        | undefined
      if (!provider?.request) {
        return false
      }
      const originalRequest = provider.request.bind(provider)
      provider.request = async (args) => {
        const result = await originalRequest(args)
        if (rpcMethods.includes(args.method)) {
          window.__pwWalletRequestCalls?.push({
            method: args.method,
            params: args.params,
            result: typeof result === 'string' ? result : undefined,
          })
        }
        return result
      }
      window.__pwSwapWalletRpcPatched = true
      return true
    }

    if (tryPatchProvider()) {
      return
    }

    let attempts = 0
    const timer = window.setInterval(() => {
      attempts += 1
      if (tryPatchProvider() || attempts >= 400) {
        window.clearInterval(timer)
      }
    }, 25)
  }, SWAP_WALLET_RPC_METHODS_FOR_BROWSER)

  const requestHandler = (request: Request): void => {
    const method = parseJsonRpcMethod(request)
    if (isSwapWalletRpcMethod(method)) {
      methods.push(method)
    }
  }
  const responseHandler = async (response: Response): Promise<void> => {
    const request = response.request()
    if (request.method() !== 'POST' || !isWalletRpcUrl(response.url())) {
      return
    }
    const method = parseJsonRpcMethod(request)
    if (method !== 'eth_sendTransaction' && method !== 'eth_sendRawTransaction') {
      return
    }
    try {
      const body = await response.json()
      const txHash = parseJsonRpcResponseTxHash(body)
      if (txHash) {
        sentTransactionHashes.push(txHash)
      }
    } catch {
      // Ignore malformed wallet RPC responses.
    }
  }
  page.on('request', requestHandler)
  page.on('response', responseHandler)

  return {
    methods,
    sentTransactionHashes,
    dispose: () => {
      page.off('request', requestHandler)
      page.off('response', responseHandler)
    },
    refreshFromPage: async () => {
      await syncInPageWalletMethods(page, methods, sentTransactionHashes)
    },
    waitForWalletRpc: async (timeoutMs: number) => {
      await expect
        .poll(async () => {
          await syncInPageWalletMethods(page, methods, sentTransactionHashes)
          return methods.length
        }, { timeout: timeoutMs, message: 'wallet RPC not observed' })
        .toBeGreaterThan(0)
      return [...methods]
    },
    waitForWalletActivity: async (anvil, walletAddress, timeoutMs) => {
      const ownerAddress = getAddress(walletAddress)
      const ownerLower = ownerAddress.toLowerCase()
      const rpcPromise = expect
        .poll(async () => {
          await syncInPageWalletMethods(page, methods, sentTransactionHashes)
          return methods.length
        }, { timeout: timeoutMs, message: 'wallet RPC not observed' })
        .toBeGreaterThan(0)
        .then(() => [...methods])

      const poolPromise = expect
        .poll(async () => {
          const pool = await anvil.getTxpoolContent()
          const pending =
            pool.pending[ownerAddress] ??
            Object.entries(pool.pending).find(([addr]) => addr.toLowerCase() === ownerLower)?.[1]
          return pending !== undefined && Object.keys(pending).length > 0
        }, { timeout: timeoutMs, message: 'anvil txpool has no pending txs for wallet' })
        .toBe(true)

      await Promise.race([rpcPromise, poolPromise])
      await syncInPageWalletMethods(page, methods, sentTransactionHashes)
      return [...methods]
    },
  }
}

export async function readSwapE2eDiagnosticsFromPage(page: Page): Promise<SwapE2eDiagnosticEvent[]> {
  return page.evaluate(() => window.__swapE2eDiagnostics ?? [])
}
