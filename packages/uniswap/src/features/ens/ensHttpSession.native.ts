export type EnsHttpFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

export type EnsHttpSession = {
  fetch: EnsHttpFetch
  /** Cancels in-flight work / destroys Node agents so Jest does not retain TCP handles. */
  dispose: () => void
}

/**
 * RN + Jest (haste `native`): use `globalThis.fetch`.
 * Jest open-handle closure for keep-alive is installed via `nodeHttpGlobalAgent.node` in setup;
 * do not static-import Node `http`/`https` here (Metro would pull them into the RN graph).
 */
export function createEnsHttpSession(_timeoutMs: number): EnsHttpSession {
  return {
    fetch: (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
      globalThis.fetch(input, init),
    dispose: (): void => {
      // Fetch + AbortSignal; Node keep-alive pools are disabled in Jest setup when applicable.
    },
  }
}
