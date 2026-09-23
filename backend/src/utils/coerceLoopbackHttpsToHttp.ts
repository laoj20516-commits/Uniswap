/**
 * CRA / webpack-dev-server 本地通常为 HTTP；若 origin 误配为 `https://127.0.0.1` 等环回 HTTPS，
 * 浏览器请求图片会 ERR_SSL_PROTOCOL_ERROR。仅对环回主机把协议改为 `http:`，其它 URL 原样返回。
 */
export function coerceLoopbackHttpsToHttp(url: string): string {
  const trimmed = typeof url === 'string' ? url.trim() : ''
  if (!trimmed) {
    return trimmed
  }
  try {
    const u = new URL(trimmed)
    if (u.protocol !== 'https:') {
      return trimmed
    }
    const host = u.hostname.toLowerCase()
    const loopback =
      host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
    if (loopback) {
      u.protocol = 'http:'
      return u.toString()
    }
  } catch {
    // 非 URL，原样返回
  }
  return trimmed
}
