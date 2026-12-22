import {
  CancelablePromise,
  CancelError,
} from 'uniswap/src/data/tradingApi/__generated__/core/CancelablePromise'

function createAbortError(): DOMException {
  return new DOMException('Aborted', 'AbortError')
}

/**
 * Bridges TanStack Query v5 `queryFn({ signal })` to OpenAPI {@link CancelablePromise}
 * (axios `cancelToken` under the hood). Without this, stale swap quotes keep running after
 * queryKey changes and can saturate Hardhat / backend RPC during wallet chain switches.
 */
export async function runCancelableTradingApiRequest<T>(
  request: CancelablePromise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const mapError = (error: unknown): never => {
    if (error instanceof CancelError || signal?.aborted) {
      throw createAbortError()
    }
    throw error
  }

  const bound = request.catch(mapError) as Promise<T>

  if (!signal) {
    return bound
  }

  const onAbort = (): void => {
    request.cancel()
  }

  if (signal.aborted) {
    request.cancel()
  } else {
    signal.addEventListener('abort', onAbort, { once: true })
  }

  try {
    return await bound
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}
