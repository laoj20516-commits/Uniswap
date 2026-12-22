export type EnsHttpFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

export type EnsHttpSession = {
  fetch: EnsHttpFetch
  /** Cancels in-flight work / destroys Node agents so Jest does not retain TCP handles. */
  dispose: () => void
}

/**
 * Browser ENS HTTP: `globalThis.fetch` + AbortSignal. No Node `http`/`https` imports (webpack).
 */
export function createEnsHttpSession(_timeoutMs: number): EnsHttpSession {
  return {
    fetch: (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
      globalThis.fetch(input, init),
    dispose: (): void => {
      // Browser fetch sockets are tied to AbortSignal; no Agent to destroy.
    },
  }
}
