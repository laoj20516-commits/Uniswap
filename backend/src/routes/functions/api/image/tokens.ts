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
import { queryTokenWeb } from '../../utils/tokenWeb.js'
import { generateTokenImage } from '../../../../utils/generateTokenImage.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../../utils/validateRequestBody.js'
import { emitBackendFunctionsOgImageE2e } from '../../functionsE2eTrace.js'

const cacheDir = path.join(process.cwd(), 'cache')
const tokenCacheDir = path.join(cacheDir, 'token-images')
if (!fs.existsSync(tokenCacheDir)) {fs.mkdirSync(tokenCacheDir, { recursive: true })}

const router = Router()
const TokenImageParamsSchema = z.object({
  network: z.string().min(1, 'Missing network'),
  address: z.string().min(1, 'Missing address'),
})

function isLikelyEvmAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address)
}

router.get(`/${TOKEN_DATA_PATH}/:network/:address`, async (req, res) => {
  const startedAt = Date.now()
  const parsed = parseRequest<{ network: string; address: string }>(req, { apiType: 'Custom', schema: TokenImageParamsSchema, mergeOrder: ['params'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { network, address } = parsed.data
  try {
    const upperAddress = address.toUpperCase()
    const isNativePlaceholder = upperAddress === 'NATIVE'
    if (!isNativePlaceholder && !isLikelyEvmAddress(address)) {
      await emitBackendFunctionsOgImageE2e({
        req,
        kind: 'token',
        chain: network,
        address,
        statusCode: 404,
        latencyMs: Date.now() - startedAt,
      })
      return res.status(404).json({ error: 'Token image not found' })
    }
    const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`
    const cachePath = path.join(tokenCacheDir, `${network}_${address}.png`)
    if (fs.existsSync(cachePath)) {
      const cachedTokenData = await queryTokenWeb(network, address, url)
      if (!cachedTokenData?.tokenData?.symbol || !cachedTokenData?.name) {
        try {
          fs.unlinkSync(cachePath)
        } catch {
          // ignore stale cache unlink errors
        }
        await emitBackendFunctionsOgImageE2e({
          req,
          kind: 'token',
          chain: network,
          address,
          statusCode: 404,
          latencyMs: Date.now() - startedAt,
        })
        return res.status(404).json({ error: 'Token image not found' })
      }
      await emitBackendFunctionsOgImageE2e({
        req,
        kind: 'token',
        chain: network,
        address,
        statusCode: 200,
        latencyMs: Date.now() - startedAt,
      })
      res.setHeader('Content-Type', 'image/png')
      res.setHeader('Cache-Control', 'public, max-age=3600')
      return res.sendFile(cachePath)
    }
    const tokenData = await queryTokenWeb(network, address, url)
    if (!tokenData?.tokenData?.symbol || !tokenData?.name) {
      await emitBackendFunctionsOgImageE2e({
        req,
        kind: 'token',
        chain: network,
        address,
        statusCode: 404,
        latencyMs: Date.now() - startedAt,
      })
      return res.status(404).json({ error: 'Token image not found' })
    }
    const buffer = await generateTokenImage(tokenData)
    fs.writeFileSync(cachePath, buffer)
    await emitBackendFunctionsOgImageE2e({
      req,
      kind: 'token',
      chain: network,
      address,
      statusCode: 200,
      latencyMs: Date.now() - startedAt,
    })
    res.setHeader('Content-Type', 'image/png')
    res.setHeader('Cache-Control', 'public, max-age=3600')
    return res.send(buffer)
  } catch (error) {
    console.error('Error in token image generation:', error)
    await emitBackendFunctionsOgImageE2e({
      req,
      kind: 'token',
      chain: network,
      address,
      statusCode: 500,
      latencyMs: Date.now() - startedAt,
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    return res.status(500).json({ error: 'Failed to generate token image' })
  }
})

export default router
