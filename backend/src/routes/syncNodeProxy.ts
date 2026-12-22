/**
 * Shared plumbing for the routers that front SyncNode (`/api/syncnode/*`): CSRF double-submit,
 * fixed-window limits, and a forwarder that keeps SyncNode's INTERNAL_API_KEY server-side.
 */
import type { NextFunction, Request, Response } from 'express'
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from 'utilities/src/csrf/names.js'
import type { z } from 'zod'
import type { SyncNodeDelegateProxyConfig } from '../services/syncNode/syncNodeDelegateConfig.js'
import { getLogger } from '../utils/logger.js'

export const SYNCNODE_READ_TIMEOUT_MS = 20_000

/**
 * Relayed activate / bootstrap paths run Stub → estimate → Final → send on Sepolia and routinely
 * exceed the read timeout. Aborting early leaves SyncNode in UNKNOWN with no hash while the
 * UserOperation may still be building — keep this long enough for one sponsored activate.
 */
export const SYNCNODE_RELAY_TIMEOUT_MS = 120_000

/** Fixed-window counters; expired windows are dropped as the map grows. */
export class FixedWindowLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>()

  constructor(
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Counts one call for `key`; false when `max` calls already happened in the current window. */
  take(key: string, max: number): boolean {
    const now = this.now()
    if (this.windows.size > 10_000) {
      for (const [k, w] of this.windows) {
        if (w.resetAt <= now) {
          this.windows.delete(k)
        }
      }
    }
    const current = this.windows.get(key)
    if (!current || current.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + this.windowMs })
      return true
    }
    if (current.count >= max) {
      return false
    }
    current.count += 1
    return true
  }
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie
  if (typeof header !== 'string') {
    return undefined
  }
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index > 0 && part.slice(0, index).trim() === name) {
      const value = part.slice(index + 1).trim()
      try {
        return decodeURIComponent(value)
      } catch {
        return value
      }
    }
  }
  return undefined
}

/** Double-submit check: the `x-csrf-token` header must echo the `csrf-token` cookie. */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  const cookie = readCookie(req, CSRF_COOKIE_NAME)
  const header = req.header(CSRF_HEADER_NAME)?.trim()
  if (!cookie || !header || cookie !== header) {
    res.status(403).json({ error: 'CSRF token missing or invalid' })
    return
  }
  next()
}

export function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown'
}

export function badRequest(res: Response, error: z.ZodError): void {
  res.status(400).json({ error: 'Invalid request', issues: error.issues.map((issue) => issue.path.join('.')) })
}

export function tooManyRequests(res: Response): void {
  res.status(429).json({ error: 'Too many requests, please try again later.' })
}

export type ForwardResult =
  | { kind: 'answered'; status: number; body: unknown }
  | { kind: 'unreachable' }
  | { kind: 'timeout' }

function isConnectionRefused(error: unknown): boolean {
  const cause = error instanceof Error ? (error as Error & { cause?: { code?: unknown } }).cause : undefined
  return cause?.code === 'ECONNREFUSED' || cause?.code === 'ENOTFOUND'
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
}

export interface SyncNodeForwarder {
  forward(
    method: 'GET' | 'POST',
    path: string,
    init: { body?: unknown; internal?: boolean; timeoutMs: number },
  ): Promise<ForwardResult>
  /** Read paths: a failure is just unavailable, nothing was spent. */
  sendRead(res: Response, result: ForwardResult): void
  /**
   * Relayer paths: once SyncNode may have received the request, a missing answer is UNKNOWN —
   * the client must poll status, never sign again.
   */
  sendRelay(res: Response, result: ForwardResult): void
}

export function createSyncNodeForwarder(proxy: Pick<SyncNodeDelegateProxyConfig, 'apiUrl' | 'internalApiKey'>): SyncNodeForwarder {
  return {
    async forward(method, path, init) {
      const headers: Record<string, string> = { Accept: 'application/json' }
      if (init.body !== undefined) {
        headers['Content-Type'] = 'application/json'
      }
      if (init.internal) {
        headers['x-internal-api-key'] = proxy.internalApiKey
      }
      try {
        const response = await fetch(`${proxy.apiUrl}${path}`, {
          method,
          headers,
          ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
          signal: AbortSignal.timeout(init.timeoutMs),
        })
        const text = await response.text()
        let body: unknown
        try {
          body = text ? JSON.parse(text) : {}
        } catch {
          getLogger().warn('SyncNode returned a non-JSON body', { path, status: response.status })
          body = { error: 'SyncNode returned a non-JSON response' }
        }
        return { kind: 'answered', status: response.status, body }
      } catch (error) {
        if (isTimeout(error)) {
          return { kind: 'timeout' }
        }
        if (isConnectionRefused(error)) {
          return { kind: 'unreachable' }
        }
        getLogger().warn('SyncNode request failed', {
          path,
          error: error instanceof Error ? error.message : String(error),
        })
        return { kind: 'timeout' }
      }
    },

    sendRead(res, result) {
      if (result.kind !== 'answered') {
        res.status(502).json({ error: 'SyncNode is unavailable' })
        return
      }
      res.status(result.status >= 500 ? 502 : result.status).json(result.body)
    },

    sendRelay(res, result) {
      if (result.kind === 'unreachable') {
        res.status(502).json({ error: 'SyncNode is unavailable; nothing was submitted' })
        return
      }
      if (result.kind === 'timeout') {
        res
          .status(202)
          .json({ status: 'UNKNOWN', error: 'SyncNode did not answer in time; check the status before retrying' })
        return
      }
      res.status(result.status >= 500 ? 502 : result.status).json(result.body)
    },
  }
}
