/**
 * 对应 apps/web/functions/api/image/pools/[[index]].tsx
 *
 * 数据来源：V3PoolDocument + V2PairDocument (GraphQL)
 */

import { Router } from 'express'
import { z } from 'zod'
import axios from 'axios'
import fs from 'fs'
import path from 'path'
import { POOL_DATA_PATH } from '../../utils/keys.js'
import { queryPoolWeb } from '../../../../utils/poolWeb.js'
import { generatePoolImage } from '../../../../utils/generatePoolImage.js'
import { generateErrorImage } from '../../../../utils/generateErrorImage.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../../utils/validateRequestBody.js'

const cacheDir = path.join(process.cwd(), 'cache')
const poolCacheDir = path.join(cacheDir, 'pool-images')
if (!fs.existsSync(poolCacheDir)) fs.mkdirSync(poolCacheDir, { recursive: true })

async function getImageWithFallback(originalUrl: string, fallbackPath: string): Promise<Buffer | null> {
  try {
    const response = await axios.get(originalUrl, {
      responseType: 'arraybuffer',
      timeout: 5000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'image/png,image/*,*/*;q=0.8',
      },
    })
    return Buffer.from(response.data)
  } catch {
    try {
      const githubUrl = `https://raw.githubusercontent.com/Uniswap/interface/main/public/img/token/${fallbackPath}`
      const res = await axios.get(githubUrl, { responseType: 'arraybuffer', timeout: 5000 })
      return Buffer.from(res.data)
    } catch {
      return null
    }
  }
}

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
    try {
      const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`
      const poolData = await queryPoolWeb(network, address, url)
      if (!poolData) throw new Error('Pool data not found')
      const buffer = await generatePoolImage(poolData)
      fs.writeFileSync(cachePath, buffer)
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=3600')
      return res.send(buffer)
    } catch {
      const officialUrl = `https://app.uniswap.org/api/image/pools/${network}/${address}`
      const proxyBuffer = await getImageWithFallback(officialUrl, `pools/${network.toUpperCase()}/${address}.png`)
      if (proxyBuffer) {
        fs.writeFileSync(cachePath, proxyBuffer)
        res.setHeader('Content-Type', 'image/png')
        res.setHeader('Cache-Control', 'public, max-age=3600')
        return res.send(proxyBuffer)
      }
    }
    const errorBuffer = await generateErrorImage()
    res.setHeader('Content-Type', 'image/png')
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.send(errorBuffer)
  } catch (error) {
    console.error('Error in pool image generation:', error)
    res.status(500).json({ error: 'Failed to generate pool image' })
  }
})

export default router
