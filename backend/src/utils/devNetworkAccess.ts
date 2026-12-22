/**
 * Dev / LAN helpers: CORS for Wallet & RN hitting a machine-local backend, and startup hints
 * (see apps/web setupProxy for browser-relative /v1/statsig-proxy vs absolute mobile URLs).
 */
import os from 'os'

/**
 * True when `origin` is http(s) with a loopback or RFC1918-style private IPv4 host (Metro / LAN dev servers).
 */
export function isLikelyPrivateLanHttpOrigin(origin: string): boolean {
  try {
    const u = new URL(origin)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return false
    }
    const h = u.hostname.toLowerCase()
    if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1') {
      return true
    }
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) {
      return true
    }
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) {
      return true
    }
    const m = /^172\.(\d{1,3})\./.exec(h)
    if (m) {
      const n = Number(m[1])
      if (n >= 16 && n <= 31) {
        return true
      }
    }
    return false
  } catch {
    return false
  }
}

/** Parse comma-separated extra CORS origins from env (exact match). */
export function parseExtraCorsOrigins(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) {
    return []
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/** Non-internal IPv4 addresses on this host, as `http://ip:port` bases (for logs / dev meta). */
export function getLanHttpBackendBases(port: number): string[] {
  const nets = os.networkInterfaces()
  const bases: string[] = []
  for (const list of Object.values(nets)) {
    if (!list) {
      continue
    }
    for (const addr of list) {
      if (addr.family !== 'IPv4' || addr.internal) {
        continue
      }
      bases.push(`http://${addr.address}:${port}`)
    }
  }
  return [...new Set(bases)]
}
