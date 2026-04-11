/**
 * 对应 apps/web/functions 的 positions/v3 路径
 *
 * /positions/v3/:chainName/:tokenId
 * tokenId 为 Uniswap V3 LP NFT 的 tokenId，通过 subgraph position(id) 查询 pool 信息，注入动态 meta。
 */

import express from 'express'
import { z } from 'zod'
import { queryV3PositionMeta } from '../../../utils/positionWeb.js'
import { buildDefaultMetaImageUrl } from '../utils/keys.js'
import { buildMetaTags, buildRequestUrl, fetchIndexHtml, injectMetaIntoHtml } from '../utils/helpers.js'
import type { DefaultMetaPayload } from '../types.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../utils/validateRequestBody.js'
import { getLogger } from '../../../utils/logger.js'

const router = express.Router()
const PositionV3ParamsSchema = z.object({
  chain: z.string().min(1, 'Missing chain'),
  tokenId: z.string().min(1, 'Missing tokenId'),
})

router.get('/positions/v3/:chain/:tokenId', async (req, res) => {
  const parsed = parseRequest<{ chain: string; tokenId: string }>(req, { apiType: 'Custom', schema: PositionV3ParamsSchema, mergeOrder: ['params'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { chain, tokenId } = parsed.data
  try {
    const requestUrl = buildRequestUrl(req)
    const data = await queryV3PositionMeta(chain, tokenId, requestUrl)
    const html = await fetchIndexHtml()
    if (data) {
      const meta = buildMetaTags(data, requestUrl)
      const injected = injectMetaIntoHtml(html, meta)
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      return res.send(injected)
    }
    const imageUri = buildDefaultMetaImageUrl(new URL(requestUrl).origin)
    const fallbackData: DefaultMetaPayload = {
      title: 'Uniswap Interface',
      image: imageUri,
      url: requestUrl,
      description: 'Manage your Uniswap V3 liquidity position',
    }
    const meta = buildMetaTags(fallbackData, requestUrl)
    const injected = injectMetaIntoHtml(html, meta)
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.send(injected)
  } catch (e) {
    getLogger().warn('[functions/positions/v3] Position meta failed', {
      chain,
      tokenId,
      error: e instanceof Error ? e.message : String(e),
    })
    try {
      const requestUrl = buildRequestUrl(req)
      const imageUri = buildDefaultMetaImageUrl(new URL(requestUrl).origin)
      const fallbackData: DefaultMetaPayload = {
        title: 'Uniswap Interface',
        image: imageUri,
        url: requestUrl,
        description: 'Manage your Uniswap V3 liquidity position',
      }
      const html = await fetchIndexHtml()
      const meta = buildMetaTags(fallbackData, requestUrl)
      const injected = injectMetaIntoHtml(html, meta)
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      return res.send(injected)
    } catch {
      return res.redirect(302, '/positions')
    }
  }
})

export default router
