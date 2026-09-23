/**
 * Platform stub — implementations: {@link ./ensHttpSession.web.ts}, {@link ./ensHttpSession.native.ts}.
 * Node-only agent session (if needed outside the app bundle): {@link ./ensHttpSession.node.ts}.
 */
export type EnsHttpFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

export type EnsHttpSession = {
  fetch: EnsHttpFetch
  dispose: () => void
}

export function createEnsHttpSession(_timeoutMs: number): EnsHttpSession {
  throw new Error('createEnsHttpSession: implemented in `.web.ts` and `.native.ts`')
}
