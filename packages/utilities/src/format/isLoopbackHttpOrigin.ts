/**
 * True when `urlStr` is an http(s) URL whose host is localhost or 127.0.0.1 (optional port).
 * Used instead of permissive regexes for loopback checks (eslint security/detect-unsafe-regex).
 */
export function isLoopbackHttpOrigin(urlStr: string): boolean {
  try {
    const u = new URL(urlStr)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return false
    }
    const host = u.hostname
    return host === 'localhost' || host === '127.0.0.1'
  } catch {
    return false
  }
}
