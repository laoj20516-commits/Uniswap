/**
 * 对应 apps/web/functions/explore/tokens/[[index]].ts
 *
 * 数据来源：TokenWeb (GraphQL TokenWebDocument/TokenWebQuery)
 */

import express from 'express'
import { z } from 'zod'
import { queryTokenWeb } from '../utils/tokenWeb.js'
import { TOKEN_META_PATH } from '../utils/keys.js'
import {
  buildExplorePageMetaTags,
  buildRequestUrl,
  fetchIndexHtml,
  injectMetaIntoHtml,
} from '../utils/helpers.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../utils/validateRequestBody.js'
import { getLogger } from '../../../utils/logger.js'
import { isInvalidTokenMetaRequest } from '../utils/metaRequestValidation.js'
import { emitBackendFunctionsMetaE2e } from '../functionsE2eTrace.js'

const router = express.Router()
const TokenMetaParamsSchema = z.object({ chain: z.string().min(1, 'Missing chain'), address: z.string().optional() })

router.get(`/${TOKEN_META_PATH}/:chain/:address`, async (req, res) => {
  const startedAt = Date.now()
  const parsed = parseRequest<{ chain: string; address?: string }>(req, { apiType: 'Custom', schema: TokenMetaParamsSchema, mergeOrder: ['params'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { chain, address } = parsed.data
  const tokenAddress = address || 'NATIVE'
  const blockedPathsHeader = req.get('x-blocked-paths')
  if (isInvalidTokenMetaRequest(chain, tokenAddress)) {
    const html = await fetchIndexHtml()
    const meta = buildExplorePageMetaTags(undefined, buildRequestUrl(req), blockedPathsHeader)
    await emitBackendFunctionsMetaE2e({
      req,
      kind: 'token',
      chain,
      address: tokenAddress,
      hasMetaData: false,
      latencyMs: Date.now() - startedAt,
      skipped: true,
    })
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.send(meta ? injectMetaIntoHtml(html, meta) : html)
  }
  try {
    const requestUrl = buildRequestUrl(req)
    const [data, html] = await Promise.all([
      queryTokenWeb(chain, tokenAddress, requestUrl),
      fetchIndexHtml(),
    ])
    const meta = buildExplorePageMetaTags(data, requestUrl, blockedPathsHeader)
    await emitBackendFunctionsMetaE2e({
      req,
      kind: 'token',
      chain,
      address: tokenAddress,
      hasMetaData: Boolean(data),
      latencyMs: Date.now() - startedAt,
    })
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.send(meta ? injectMetaIntoHtml(html, meta) : html)
  } catch (e) {
    getLogger().warn('[functions/explore/tokens] TokenWeb meta failed', {
      chain,
      address,
      error: e instanceof Error ? e.message : String(e),
    })
    await emitBackendFunctionsMetaE2e({
      req,
      kind: 'token',
      chain,
      address: tokenAddress,
      hasMetaData: false,
      latencyMs: Date.now() - startedAt,
      failed: true,
      errorMessage: e instanceof Error ? e.message : String(e),
    })
    const html = await fetchIndexHtml()
    const meta = buildExplorePageMetaTags(undefined, buildRequestUrl(req), blockedPathsHeader)
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.send(meta ? injectMetaIntoHtml(html, meta) : html)
  }
})

export default router
