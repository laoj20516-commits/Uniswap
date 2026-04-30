/**
 * 对应 apps/web/functions/api/image/pools/[[index]].tsx
 *
 * 数据来源：V3PoolDocument + V2PairDocument (GraphQL)
 */

import { Router } from 'express'
import { z } from 'zod'
import fs from 'fs'
import path from 'path'
import { POOL_DATA_PATH } from '../../utils/keys.js'
import { queryPoolWeb } from '../../utils/poolWeb.js'
import { generatePoolImage } from '../../../../utils/generatePoolImage.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../../utils/validateRequestBody.js'

const cacheDir = path.join(process.cwd(), 'cache')
const poolCacheDir = path.join(cacheDir, 'pool-images')
if (!fs.existsSync(poolCacheDir)) {fs.mkdirSync(poolCacheDir, { recursive: true })}

const router = Router()
const PoolImageParamsSchema = z.object({
  network: z.string().min(1, 'Missing network'),
  address: z.string().min(1, 'Missing address'),
})

router.get(`/${POOL_DATA_PATH}/:network/:address`, async (req, res) => {
  const parsed = parseRequest<{ network: string; address: string }>(req, { apiType: 'Custom', schema: PoolImageParamsSchema, mergeOrder: ['params'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { network, address } = parsed.data
  try {
    const cachePath = path.join(poolCacheDir, `${network}_${address}.png`)
    if (fs.existsSync(cachePath)) {
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=3600')
      return res.sendFile(cachePath)
    }
    const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`
    const poolData = await queryPoolWeb(network, address, url)
    if (!poolData) {
      return res.status(404).json({ error: 'Pool image not found' })
    }
    const buffer = await generatePoolImage(poolData)
    fs.writeFileSync(cachePath, buffer)
    res.setHeader('Content-Type', 'image/png')
    res.setHeader('Cache-Control', 'public, max-age=3600')
    return res.send(buffer)
  } catch (error) {
    console.error('Error in pool image generation:', error)
    return res.status(500).json({ error: 'Failed to generate pool image' })
  }
})

export default router
