import type { Networkish } from '@ethersproject/networks'
import { providers } from 'ethers/lib/ethers'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  createEnsHttpSession,
  type EnsHttpFetch,
  type EnsHttpSession,
} from 'uniswap/src/features/ens/ensHttpSession'
import {
  resolveMainnetEnsReadHttpUrl,
  resolveMainnetEnsReadHttpUrls,
} from 'uniswap/src/features/ens/ensMainnetReadRpcUrl'
import { getLogger } from 'utilities/src/logger/logger'
import { ONE_SECOND_MS } from 'utilities/src/time/time'

/**
 * Per-URL ceiling. Must reject with {@link EnsJsonRpcTimeoutError} (not `AbortError`) so TanStack
 * Query treats the attempt as a failed fetch and can settle `isFetching` / run URL failover.
 * TCP connect hangs often ignore `AbortSignal` until OS timeout — `Promise.race` enforces this.
 * Keep short: URLs are raced in parallel, so one dead Infura hop must not dominate latency.
 */
export const ENS_JSON_RPC_TIMEOUT_MS = 3 * ONE_SECOND_MS

/** Thrown when a single JSON-RPC HTTP attempt exceeds {@link ENS_JSON_RPC_TIMEOUT_MS}. */
export class EnsJsonRpcTimeoutError extends Error {
  constructor(url: string, timeoutMs: number = ENS_JSON_RPC_TIMEOUT_MS) {
    super(`ENS JSON-RPC timed out after ${timeoutMs}ms (${url})`)
    this.name = 'EnsJsonRpcTimeoutError'
  }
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

function parseJsonRpcPayload(payload: {
  error?: { code?: number; data?: unknown; message?: string }
  result?: unknown
}): unknown {
  if (payload.error) {
    const error = new Error(payload.error.message ?? 'JSON-RPC error') as Error & {
      code?: number
      data?: unknown
    }
    error.code = payload.error.code
    error.data = payload.error.data
    throw error
  }
  return payload.result
}

function isCallerAbortError(error: unknown, rpcSignal?: AbortSignal): boolean {
  if (!rpcSignal?.aborted) {
    return false
  }
  return error instanceof Error && error.name === 'AbortError'
}

export type AbortableJsonRpcProviderOptions = {
  rpcSignal?: AbortSignal
  network?: Networkish
  /** Defaults to `globalThis.fetch`. Prefer {@link createEnsHttpSession}.fetch in Node. */
  fetchImpl?: EnsHttpFetch
}

/**
 * Mainnet JSON-RPC provider whose `send` uses `fetch(..., { signal })`.
 *
 * Extends {@link providers.StaticJsonRpcProvider} with a known chainId so ethers never runs
 * remote `detectNetwork` (same contract as {@link createEthersProvider} public providers).
 *
 * `@ethersproject/web` only forwards a subset of `fetchOptions` into `RequestInit`, so
 * `AbortSignal` from TanStack Query never reaches `fetch` on the default provider `send`.
 */
export class AbortableJsonRpcProvider extends providers.StaticJsonRpcProvider {
  private readonly rpcSignal?: AbortSignal
  private readonly rpcUrls: string[]
  private readonly fetchImpl: EnsHttpFetch
  private _ensJsonRpcId = 42

  constructor(urlOrUrls: string | string[], options?: AbortableJsonRpcProviderOptions) {
    const urls = (Array.isArray(urlOrUrls) ? urlOrUrls : [urlOrUrls]).filter((url): url is string =>
      Boolean(url),
    )
    if (urls.length === 0) {
      throw new Error('AbortableJsonRpcProvider requires at least one RPC URL')
    }
    const network = options?.network ?? UniverseChainId.Mainnet
    super(urls[0], network)
    this.rpcSignal = options?.rpcSignal
    this.rpcUrls = urls
    this.fetchImpl =
      options?.fetchImpl ??
      ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
        globalThis.fetch(input, init))
  }

  private async sendToUrl(
    url: string,
    method: string,
    params: Array<unknown>,
    attemptSignal?: AbortSignal,
  ): Promise<unknown> {
    const request = {
      method,
      params,
      id: this._ensJsonRpcId++,
      jsonrpc: '2.0' as const,
    }

    const timeoutController = new AbortController()
    let timedOut = false
    const timeoutId = setTimeout(() => {
      timedOut = true
      timeoutController.abort()
    }, ENS_JSON_RPC_TIMEOUT_MS)
    if (typeof timeoutId === 'object' && typeof timeoutId.unref === 'function') {
      timeoutId.unref()
    }
    const signal = combineAbortSignals([this.rpcSignal, timeoutController.signal, attemptSignal])

    const fetchPromise = this.fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    }).then(async (response) => {
      const text = await response.text()
      let json: { error?: { code?: number; data?: unknown; message?: string }; result?: unknown }
      try {
        json = JSON.parse(text) as typeof json
      } catch {
        throw new Error(`invalid JSON-RPC response (${response.status}): ${text.slice(0, 200)}`)
      }
      if (!response.ok) {
        throw new Error(`JSON-RPC HTTP ${response.status}: ${text.slice(0, 200)}`)
      }
      return parseJsonRpcPayload(json)
    })

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      const onAbort = (): void => {
        if (timedOut && !this.rpcSignal?.aborted) {
          reject(new EnsJsonRpcTimeoutError(url))
        }
      }
      if (timeoutController.signal.aborted) {
        onAbort()
        return
      }
      timeoutController.signal.addEventListener('abort', onAbort, { once: true })
    })

    try {
      return await Promise.race([fetchPromise, timeoutPromise])
    } catch (error) {
      if (timedOut && !this.rpcSignal?.aborted) {
        throw new EnsJsonRpcTimeoutError(url)
      }
      throw error
    } finally {
      clearTimeout(timeoutId)
      const ignore = (): undefined => undefined
      fetchPromise.then(ignore, ignore)
    }
  }

  send(method: string, params: Array<unknown>): Promise<unknown> {
    return this.sendWithFailover(method, params)
  }

  private async sendWithFailover(method: string, params: Array<unknown>): Promise<unknown> {
    const urls = this.rpcUrls
    if (urls.length === 0) {
      throw new Error('AbortableJsonRpcProvider has no RPC URLs')
    }
    if (urls.length === 1) {
      const only = urls[0]
      if (only === undefined) {
        throw new Error('AbortableJsonRpcProvider has no RPC URLs')
      }
      return this.sendToUrl(only, method, params)
    }

    const attemptControllers = urls.map(() => new AbortController())
    const abortSiblings = (): void => {
      for (const controller of attemptControllers) {
        controller.abort()
      }
    }

    return await new Promise<unknown>((resolve, reject) => {
      let remaining = urls.length
      let settled = false
      const errors: unknown[] = []

      urls.forEach((url, index) => {
        const attemptSignal = attemptControllers[index]?.signal
        this.sendToUrl(url, method, params, attemptSignal).then(
          (result) => {
            if (!settled) {
              settled = true
              abortSiblings()
              resolve(result)
            }
          },
          (error: unknown) => {
            if (isCallerAbortError(error, this.rpcSignal)) {
              if (!settled) {
                settled = true
                abortSiblings()
                reject(error)
              }
              return
            }
            errors.push(error)
            remaining -= 1
            if (remaining === 0 && !settled) {
              settled = true
              const last = errors[errors.length - 1]
              reject(last instanceof Error ? last : new Error(String(last)))
            }
          },
        )
      })
    })
  }
}

export type MainnetEnsEthersJsonRpcHandle = {
  provider: AbortableJsonRpcProvider
  /** Must run in `finally` — destroys Node HTTP agents / in-flight sockets. */
  dispose: () => void
}

/**
 * Mainnet ENS ethers reads: ordered public URLs, Static mainnet network, AbortSignal on every
 * `fetch`, parallel URL race, and a disposable {@link EnsHttpSession} for TCP teardown.
 */
export function createMainnetEnsEthersJsonRpcProvider(
  signal?: AbortSignal,
): MainnetEnsEthersJsonRpcHandle | null {
  try {
    const urls = resolveMainnetEnsReadHttpUrls()
    const primary = resolveMainnetEnsReadHttpUrl()
    const ordered = primary ? [primary, ...urls.filter((url) => url !== primary)] : urls
    if (ordered.length === 0) {
      return null
    }
    const session: EnsHttpSession = createEnsHttpSession(ENS_JSON_RPC_TIMEOUT_MS)
    try {
      const provider = new AbortableJsonRpcProvider(ordered, {
        rpcSignal: signal,
        network: UniverseChainId.Mainnet,
        fetchImpl: session.fetch,
      })
      return {
        provider,
        dispose: (): void => {
          session.dispose()
        },
      }
    } catch (error) {
      session.dispose()
      throw error
    }
  } catch (error) {
    getLogger().error(error, {
      tags: {
        file: 'ensAbortableJsonRpcProvider',
        function: 'createMainnetEnsEthersJsonRpcProvider',
      },
    })
    return null
  }
}
