/**
 * 对应 apps/web/functions/api/image/tokens/[[index]].tsx
 *
 * 数据来源：TokenWeb (GraphQL)
 */

import { Router } from 'express'
import { z } from 'zod'
import fs from 'fs'
import path from 'path'
import { TOKEN_DATA_PATH } from '../../utils/keys.js'
import { queryTokenWeb } from '../../../../utils/tokenWeb.js'
import { generateTokenImage } from '../../../../utils/generateTokenImage.js'
import { generateErrorImage } from '../../../../utils/generateErrorImage.js'
import { fetchTokenLogo } from '../../../../utils/fetchTokenLogo.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../../utils/validateRequestBody.js'

const cacheDir = path.join(process.cwd(), 'cache')
const tokenCacheDir = path.join(cacheDir, 'token-images')
if (!fs.existsSync(tokenCacheDir)) fs.mkdirSync(tokenCacheDir, { recursive: true })

const router = Router()
const TokenImageParamsSchema = z.object({
  network: z.string().min(1, 'Missing network'),
  address: z.string().min(1, 'Missing address'),
})

router.get(`/${TOKEN_DATA_PATH}/:network/:address`, async (req, res) => {
  const parsed = parseRequest<{ network: string; address: string }>(req, { apiType: 'Custom', schema: TokenImageParamsSchema, mergeOrder: ['params'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { network, address } = parsed.data
  try {
    const cachePath = path.join(tokenCacheDir, `${network}_${address}.png`)
    if (fs.existsSync(cachePath)) {
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=3600')
      return res.sendFile(cachePath)
    }
    let buffer: Buffer | undefined
    try {
      const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`
      const tokenData = await queryTokenWeb(network, address, url)
      if (tokenData?.tokenData?.symbol && tokenData?.name) {
        buffer = await generateTokenImage(tokenData)
      }
    } catch {
      /* fallback to logo */
    }
    if (!buffer) {
      try {
        buffer = await fetchTokenLogo(network, address)
      } catch {
        /* ignore */
      }
    }
    if (buffer) {
      fs.writeFileSync(cachePath, buffer)
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=3600')
      return res.send(buffer)
    }
    const errorBuffer = await generateErrorImage()
    res.setHeader('Content-Type', 'image/png')
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.send(errorBuffer)
  } catch (error) {
    console.error('Error in token image generation:', error)
    res.status(500).json({ error: 'Failed to generate token image' })
  }
})

export default router
