/**
 * DOM / WHATWG `fetch` response shape (Node undici in Jest). `@cloudflare/workers-types`
 * narrows global `Response` so `status` / `headers` / `text` disappear from typings — cast
 * real `fetch` results through this in functions integration tests.
 */
export type DomFetchResponse = {
  status: number
  ok: boolean
  headers: { get(name: string): string | null }
  text(): Promise<string>
  arrayBuffer(): Promise<ArrayBuffer>
}

export function domFetchResponse(res: unknown): DomFetchResponse {
  return res as DomFetchResponse
}
