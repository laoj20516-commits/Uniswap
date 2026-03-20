/**
 * 当后端提供 GET /api/meta?url=... 时，前端可直接请求该接口拿到与 cache.ts Data 一致的结构，
 * 再做 Cache.put(data, url)，实现「后端驱动、前端只做 Cache.match/put」。
 */

import type { Data } from './cache'

const BACKEND_META_API_URL_KEY = 'BACKEND_META_API_URL'

export function getBackendMetaApiOrigin(env?: Record<string, unknown>): string | undefined {
  const url = env?.[BACKEND_META_API_URL_KEY]
  if (typeof url !== 'string' || !url.trim()) return undefined
  return url.replace(/\/+$/, '')
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0
}

/** 校验并解析后端 JSON 为 Data，不通过则返回 undefined。 */
function parseMetaResponse(raw: unknown): Data | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const obj: Record<string, unknown> = { ...(raw as Record<string, unknown>) }
  if (!isNonEmptyString(obj.title) || !isNonEmptyString(obj.image) || !isNonEmptyString(obj.url)) {
    return undefined
  }
  const data: Data = {
    title: obj.title,
    image: obj.image,
    url: obj.url,
  }
  if (isNonEmptyString(obj.name)) data.name = obj.name
  if (isNonEmptyString(obj.ogImage)) data.ogImage = obj.ogImage
  if (obj.tokenData && typeof obj.tokenData === 'object' && isNonEmptyString((obj.tokenData as Record<string, unknown>).symbol)) {
    data.tokenData = { symbol: (obj.tokenData as { symbol: string }).symbol }
  }
  if (
    obj.poolData &&
    typeof obj.poolData === 'object' &&
    typeof (obj.poolData as Record<string, unknown>).feeTier === 'string' &&
    typeof (obj.poolData as Record<string, unknown>).protocolVersion === 'string'
  ) {
    data.poolData = obj.poolData as Data['poolData']
  }
  return data
}

/**
 * 请求后端 GET /api/meta?url=...，返回 Data；失败或非 200 返回 undefined。
 * 后端解析 URL、查 pool/token、拼好 Data 并返回，与 cache.ts Data 形态一致。
 */
export async function getDataFromBackend(
  requestUrl: string,
  backendOrigin: string,
): Promise<Data | undefined> {
  const metaUrl = `${backendOrigin}/api/meta?url=${encodeURIComponent(requestUrl)}`
  try {
    const res = await fetch(metaUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return undefined
    const raw = await res.json()
    return parseMetaResponse(raw)
  } catch {
    return undefined
  }
}
