/**
 * Token lists API:
 * - GET /api/lists/default — returns TokenList JSON for the frontend (from listsStore).
 *   Data: listsStore → backend web tokenlist.json only.
 * - POST /api/lists/build — body { url } or { tokenList }, runs chainify, returns chainified TokenList JSON.
 * - GET /api/lists/build?url=... — same via query (URL only).
 *
 * POST body options:
 *   - { "url": "https://..." } — fetch L1 list from URL and chainify.
 *   - { "tokenList": { "name", "version", "tokens", ... } } — chainify in-memory L1 list.
 * Frontend uses /default when BACKEND_BASE_URL is set (apps/web constants/lists.ts). /build is for on-demand generation or cron.
 * In production, consider protecting /build (e.g. admin-only) and rate limits.
 */

import { Router, Request, Response } from 'express'
import rateLimit from 'express-rate-limit'
import { chainify } from '@laotl5342/token-list-bridge-utils'
import { getList, clearListCache } from '../services/listsStore.js'
import { clearChainifiedTokenListCache } from '../routes/tradingApi/services/chainifiedTokenList.js'
import { getLogger } from '../utils/logger.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../utils/validateRequestBody.js'

const router = Router()

const tokenlistBuildLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { success: false, error: 'Token list build rate limit exceeded. Retry later.', retryAfter: 900 },
  standardHeaders: true,
  legacyHeaders: false,
})

/** GET /api/lists/default — TokenList from listsStore. ?reload=1 clears tokenlist caches and returns fresh list. */
router.get('/default', (req: Request, res: Response) => {
  const reload = req.query.reload === '1' || req.query.reload === 'true' || req.query.reloadTokenList === '1' || req.query.reloadTokenList === 'true'
  if (reload) {
    clearListCache()
    clearChainifiedTokenListCache()
    getLogger().debug('lists: tokenlist caches cleared (reload=1)')
  }
  const list = getList('default')
  if (!list) {
    return res.status(404).json({ error: 'Token list not found', id: 'default' })
  }
  res.setHeader('Cache-Control', reload ? 'no-cache, no-store, must-revalidate' : 'public, max-age=60')
  return res.json(list)
})

/** POST /api/lists/build — body { url } or { tokenList }, returns chainified TokenList */
router.post('/build', tokenlistBuildLimiter, async (req: Request, res: Response) => {
  const parsed = parseRequest<{ url?: string; tokenList?: { name: string; version: unknown; tokens: unknown[]; timestamp?: string } }>(req, { apiType: 'Lists' })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { url, tokenList } = parsed.data
  const input: string | { name: string; version: unknown; tokens: unknown[]; timestamp: string } =
    tokenList != null
      ? { ...tokenList, timestamp: tokenList.timestamp ?? new Date().toISOString() }
      : (url as string)

  try {
    const result = await chainify(input as import('@laotl5342/token-list-bridge-utils').TokenListOrFetchableTokenList)
    res.setHeader('Content-Type', 'application/json')
    return res.status(200).json(result)
  } catch (err) {
    getLogger().warn('Token list build failed', {
      input: typeof input === 'string' ? input : '(tokenList)',
      error: err instanceof Error ? err.message : String(err),
    })
    return res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'chainify failed',
    })
  }
})

/** GET /api/lists/build?url=... — returns chainified TokenList */
router.get('/build', tokenlistBuildLimiter, async (req: Request, res: Response) => {
  const parsed = parseRequest<{ url: string }>(req, { apiType: 'Lists' })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { url } = parsed.data

  try {
    const result = await chainify(url)
    res.setHeader('Content-Type', 'application/json')
    return res.status(200).json(result)
  } catch (err) {
    getLogger().warn('Token list build failed', {
      url,
      error: err instanceof Error ? err.message : String(err),
    })
    return res.status(500).json({
      success: false,
      error: err instanceof Error ? err.message : 'chainify failed',
    })
  }
})

export default router
