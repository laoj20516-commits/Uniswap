import type { Networkish } from '@ethersproject/networks'
import { providers } from 'ethers/lib/ethers'
import { resolveMainnetEnsReadHttpUrl } from 'uniswap/src/features/ens/ensMainnetReadRpcUrl'
import { getLogger } from 'utilities/src/logger/logger'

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

/**
 * Mainnet JSON-RPC provider whose `send` uses `fetch(..., { signal })`.
 *
 * `@ethersproject/web` only forwards a subset of `fetchOptions` into `RequestInit`, so
 * `AbortSignal` from TanStack Query never reaches `fetch` on the default `JsonRpcProvider`.
 * ENS hooks need real cancellation when the user navigates away or `cancelQueries` runs in tests.
 */
export class AbortableJsonRpcProvider extends providers.JsonRpcProvider {
  private readonly rpcSignal?: AbortSignal
  private _ensJsonRpcId = 42

  constructor(url: string, rpcSignal?: AbortSignal, network?: Networkish) {
    super(url, network)
    this.rpcSignal = rpcSignal
  }

  send(method: string, params: Array<unknown>): Promise<unknown> {
    const request = {
      method,
      params,
      id: this._ensJsonRpcId++,
      jsonrpc: '2.0' as const,
    }

    const url =
      typeof this.connection === 'string' ? this.connection : (this.connection as { url: string }).url

    return fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: this.rpcSignal,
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
  }
}

/**
 * Mainnet ENS ethers reads: same effective JSON-RPC URL as {@link createEthersProvider}(mainnet, Public)
 * (see {@link resolveMainnetEnsReadHttpUrl}), with optional `AbortSignal`
 * on every `fetch` (TanStack cancellation).
 */
export function createMainnetEnsEthersJsonRpcProvider(signal?: AbortSignal): AbortableJsonRpcProvider | null {
  try {
    const url = resolveMainnetEnsReadHttpUrl()
    if (!url) {
      return null
    }
    return new AbortableJsonRpcProvider(url, signal)
  } catch (error) {
    getLogger().error(error, {
      tags: { file: 'ensAbortableJsonRpcProvider', function: 'createMainnetEnsEthersJsonRpcProvider' },
    })
    return null
  }
}
