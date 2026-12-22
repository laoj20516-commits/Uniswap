import type { NextFunction, Request, Response } from 'express'
import { getLogger } from '../utils/logger.js'

/** body-parser / express.json() JSON.parse failure (see body-parser read.js createError 400 + type). */
function isJsonEntityParseFailed(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {return false}
  const o = err as { type?: string; status?: number; statusCode?: number }
  if (o.type !== 'entity.parse.failed') {return false}
  return o.status === 400 || o.statusCode === 400
}

/**
 * Turns invalid JSON bodies into stable 400 JSON instead of default handler noise / stacks.
 * Aligns POST /v1/interface-data-api/forward with the route's GraphQL-style `{ errors }` responses.
 */
export function jsonBodyParseErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!isJsonEntityParseFailed(err)) {
    next(err)
    return
  }
  if (res.headersSent) {
    next(err)
    return
  }

  const detail = err instanceof Error ? err.message : String(err)
  getLogger().debug('JSON body parse failed', { path: req.originalUrl, detail })

  const isInterfaceForward =
    typeof req.originalUrl === 'string' && req.originalUrl.startsWith('/v1/interface-data-api/forward')

  if (isInterfaceForward) {
    res.status(400).json({
      errors: [
        {
          message:
            'Invalid JSON body. Send Content-Type: application/json with strict JSON (double-quoted keys and strings).',
          extensions: { code: 'INVALID_JSON', detail },
        },
      ],
    })
    return
  }

  res.status(400).json({
    success: false,
    error: 'Invalid JSON body',
    detail,
    path: req.originalUrl,
  })
}
