/**
 * 对应 apps/web/functions/explore/tokens/[[index]].ts
 *
 * 数据来源：TokenWeb (GraphQL TokenWebDocument/TokenWebQuery)
 */

import express from 'express'
import { z } from 'zod'
import { queryTokenWeb } from '../utils/tokenWeb.js'
import { TOKEN_META_PATH } from '../utils/keys.js'
import { buildMetaTags, buildRequestUrl, fetchIndexHtml, injectMetaIntoHtml } from '../utils/helpers.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../utils/validateRequestBody.js'
import { getLogger } from '../../../utils/logger.js'

const router = express.Router()
const TokenMetaParamsSchema = z.object({ chain: z.string().min(1, 'Missing chain'), address: z.string().optional() })

router.get(`/${TOKEN_META_PATH}/:chain/:address`, async (req, res) => {
  const parsed = parseRequest<{ chain: string; address?: string }>(req, { apiType: 'Custom', schema: TokenMetaParamsSchema, mergeOrder: ['params'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { chain, address } = parsed.data
  try {
    const requestUrl = buildRequestUrl(req)
    const data = await queryTokenWeb(chain, address || 'NATIVE', requestUrl)
    const html = await fetchIndexHtml()
    if (data) {
      const meta = buildMetaTags(data, requestUrl)
      const injected = injectMetaIntoHtml(html, meta)
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      return res.send(injected)
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.send(html)
  } catch (e) {
    getLogger().warn('[functions/explore/tokens] TokenWeb meta failed', {
      chain,
      address,
      error: e instanceof Error ? e.message : String(e),
    })
    const html = await fetchIndexHtml()
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.send(html)
  }
})

export default router
