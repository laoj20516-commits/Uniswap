import type { APIRequestContext } from '@playwright/test'

/** Backend origin for production-build E2E (no setupProxy; browser + request hit :4000 directly). */
export function resolveE2eBackendOrigin(): string {
  const raw =
    process.env.BACKEND_ORIGIN?.trim() ||
    process.env.REACT_APP_BACKEND_BASE_URL?.trim() ||
    `http://127.0.0.1:${process.env.BACKEND_PORT || '4000'}`
  return raw.replace(/\/$/, '')
}

export async function postBackendJson(
  request: APIRequestContext,
  path: string,
  data: unknown,
): Promise<{ status: number; body: unknown }> {
  const url = `${resolveE2eBackendOrigin()}${path.startsWith('/') ? path : `/${path}`}`
  const response = await request.post(url, {
    data,
    headers: { 'content-type': 'application/json' },
  })
  let body: unknown
  try {
    body = await response.json()
  } catch {
    body = await response.text()
  }
  return { status: response.status(), body }
}

export async function getBackendHealth(request: APIRequestContext): Promise<{ status: number; body: unknown }> {
  const url = `${resolveE2eBackendOrigin()}/health`
  const response = await request.get(url)
  let body: unknown
  try {
    body = await response.json()
  } catch {
    body = await response.text()
  }
  return { status: response.status(), body }
}
