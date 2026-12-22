/**
 * 对应 apps/web/functions 的 positions/v2 路径
 *
 * /positions/v2/:chainName/:pairAddress
 * 数据来源：queryPoolWeb（v2Pair）— pairAddress 即 V2 流动性对地址
 */

import express from 'express'
import { z } from 'zod'
import { queryPoolWeb } from '../utils/poolWeb.js'
import { buildMetaTags, buildRequestUrl, fetchIndexHtml, injectMetaIntoHtml } from '../utils/helpers.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../utils/validateRequestBody.js'
import { getLogger } from '../../../utils/logger.js'

const router = express.Router()
const PositionV2ParamsSchema = z.object({
  chain: z.string().min(1, 'Missing chain'),
  pairAddress: z.string().min(1, 'Missing pairAddress'),
})

router.get('/positions/v2/:chain/:pairAddress', async (req, res) => {
  const parsed = parseRequest<{ chain: string; pairAddress: string }>(req, { apiType: 'Custom', schema: PositionV2ParamsSchema, mergeOrder: ['params'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { chain, pairAddress } = parsed.data
  try {
    const requestUrl = buildRequestUrl(req)
    const data = await queryPoolWeb(chain, pairAddress, requestUrl)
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
    getLogger().warn('[functions/positions/v2] Pool meta failed', {
      chain,
      pairAddress,
      error: e instanceof Error ? e.message : String(e),
    })
    const html = await fetchIndexHtml()
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.send(html)
  }
})

export default router
