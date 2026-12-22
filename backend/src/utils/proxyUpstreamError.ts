/**
 * Serialize errors from http-proxy / Node for logs (and optional dev-only API fields).
 * Captures `errno`, `code`, `syscall`, `address`, `port` on `NodeJS.ErrnoException`.
 */
export function formatUpstreamProxyError(err: unknown): Record<string, unknown> {
  if (!err || typeof err !== 'object') {
    return { message: String(err) }
  }
  const e = err as NodeJS.ErrnoException & {
    syscall?: string
    address?: string
    port?: number
    hostname?: string
    cause?: unknown
  }
  const out: Record<string, unknown> = {
    name: e.name,
    message: e.message,
  }
  if (e.code !== undefined) {
    out.code = e.code
  }
  if (e.errno !== undefined) {
    out.errno = e.errno
  }
  if (e.syscall !== undefined) {
    out.syscall = e.syscall
  }
  if (e.address !== undefined) {
    out.address = e.address
  }
  if (e.port !== undefined) {
    out.port = e.port
  }
  if (e.hostname !== undefined) {
    out.hostname = e.hostname
  }
  if (e.cause !== undefined) {
    out.cause =
      e.cause instanceof Error
        ? { name: e.cause.name, message: e.cause.message }
        : String(e.cause)
  }
  return out
}
