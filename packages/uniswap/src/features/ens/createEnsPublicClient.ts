import { ENS_JSON_RPC_TIMEOUT_MS } from 'uniswap/src/features/ens/ensAbortableJsonRpcProvider'
import type { EnsHttpFetch } from 'uniswap/src/features/ens/ensHttpSession'
import {
  resolveMainnetEnsReadHttpUrl,
  resolveMainnetEnsReadHttpUrls,
} from 'uniswap/src/features/ens/ensMainnetReadRpcUrl'
import { createPublicClient, custom, fallback, type PublicClient, type Transport } from 'viem'
import { mainnet } from 'viem/chains'

export type CreateMainnetEnsPublicClientOptions = {
  /** Passed to session `fetch`; aligns RPC lifetime with TanStack Query cancellation. */
  signal?: AbortSignal
  /**
   * HTTP implementation for JSON-RPC (prefer {@link createEnsHttpSession}.fetch in Node).
   * viem@2.23 `http()` / {@link import('viem').HttpTransportConfig} has no `fetch` override —
   * we use {@link custom} transports that call this instead of undici global `fetch`.
   */
  fetch?: EnsHttpFetch
}

type JsonRpcSuccess = { result: unknown; error?: undefined }
type JsonRpcFailure = {
  result?: undefined
  error: { message?: string; code?: number; data?: unknown }
}

function combineAbortSignals(signals: Array<AbortSignal | undefined>): AbortSignal | undefined {
  const active = signals.filter((signal): signal is AbortSignal => signal != null)
  if (active.length === 0) {
    return undefined
  }
  if (active.length === 1) {
    return active[0]
  }
  const controller = new AbortController()
  for (const signal of active) {
    if (signal.aborted) {
      controller.abort()
      break
    }
    signal.addEventListener('abort', () => controller.abort(), { once: true })
  }
  return controller.signal
}

/**
 * EIP-1193-style JSON-RPC over {@link EnsHttpFetch}.
 * Matches viem `http()` request shape without relying on a non-existent `HttpTransportConfig.fetch`.
 */
function createEnsJsonRpcTransport(
  url: string,
  options: {
    fetchImpl: EnsHttpFetch
    signal?: AbortSignal
    timeoutMs: number
  },
): Transport {
  let nextId = 1
  return custom(
    {
      async request({ method, params }: { method: string; params?: unknown }): Promise<unknown> {
        const timeoutController = new AbortController()
        const timeoutId = setTimeout(() => {
          timeoutController.abort()
        }, options.timeoutMs)
        if (typeof timeoutId === 'object' && typeof timeoutId.unref === 'function') {
          timeoutId.unref()
        }
        const signal = combineAbortSignals([options.signal, timeoutController.signal])
        try {
          const response = await options.fetchImpl(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: nextId++,
              method,
              params: params ?? [],
            }),
            signal,
          })
          const payload = (await response.json()) as JsonRpcSuccess | JsonRpcFailure
          if (!response.ok) {
            throw new Error(
              `ENS JSON-RPC HTTP ${response.status}${
                payload.error?.message ? `: ${payload.error.message}` : ''
              }`,
            )
          }
          if (payload.error) {
            throw new Error(payload.error.message ?? 'ENS JSON-RPC error')
          }
          return payload.result
        } finally {
          clearTimeout(timeoutId)
        }
      },
    },
    { retryCount: 0 },
  )
}

/** Public client on Ethereum L1 — ENS registry / Universal Resolver always live on mainnet. */
export function createMainnetEnsPublicClient(
  options?: CreateMainnetEnsPublicClientOptions,
): PublicClient | null {
  const primary = resolveMainnetEnsReadHttpUrl()
  const urls = resolveMainnetEnsReadHttpUrls()
  const ordered = primary ? [primary, ...urls.filter((url) => url !== primary)] : urls
  if (ordered.length === 0) {
    return null
  }

  const fetchImpl: EnsHttpFetch =
    options?.fetch ??
    ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
      globalThis.fetch(input, init))

  const transports = ordered.map((url) =>
    createEnsJsonRpcTransport(url, {
      fetchImpl,
      signal: options?.signal,
      timeoutMs: ENS_JSON_RPC_TIMEOUT_MS,
    }),
  )
  const [primaryTransport, ...fallbackTransports] = transports
  if (!primaryTransport) {
    return null
  }

  return createPublicClient({
    chain: mainnet,
    transport:
      fallbackTransports.length === 0
        ? primaryTransport
        : fallback([primaryTransport, ...fallbackTransports]),
  })
}
