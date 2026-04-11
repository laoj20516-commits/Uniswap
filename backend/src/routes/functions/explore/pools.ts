/**
 * 对应 apps/web/functions/explore/pools/[[index]].ts
 *
 * 数据来源：V3PoolDocument + V2PairDocument (GraphQL)
 */

import express from 'express'
import { z } from 'zod'
import { queryPoolWeb } from '../utils/poolWeb.js'
import { POOL_META_PATH } from '../utils/keys.js'
import { buildMetaTags, buildRequestUrl, fetchIndexHtml, injectMetaIntoHtml } from '../utils/helpers.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../utils/validateRequestBody.js'
import { getLogger } from '../../../utils/logger.js'

const router = express.Router()
const PoolMetaParamsSchema = z.object({
  chain: z.string().min(1, 'Missing chain'),
  address: z.string().min(1, 'Missing address'),
})

router.get(`/${POOL_META_PATH}/:chain/:address`, async (req, res) => {
  const parsed = parseRequest<{ chain: string; address: string }>(req, { apiType: 'Custom', schema: PoolMetaParamsSchema, mergeOrder: ['params'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { chain, address } = parsed.data
  try {
    const requestUrl = buildRequestUrl(req)
    const data = await queryPoolWeb(chain, address, requestUrl)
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
    getLogger().warn('[functions/explore/pools] Pool meta failed', {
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
