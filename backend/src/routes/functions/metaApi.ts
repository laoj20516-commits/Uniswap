/**
 * GET /api/meta?url=...
 * 返回与 apps/web/functions/utils/cache.ts 中 `Data` 完全一致的 JSON 字段集：
 * title、image、url，以及可选的 name、ogImage、poolData、tokenData（不扩展额外键，与 `getDataFromBackend` / `Cache.put` 约定一致）。
 * 无效 URL（空地址、0x0、非法链、非 42 字符地址）直接 404，满足前端「无效不注入 og meta」的期望。
 */

import express from 'express'
import { z } from 'zod'
import { getMetaByUrl, purgeMetaByPrefix, purgeMetaByUrl, setMetaByUrl } from './utils/metaByUrlCache.js'
import { queryTokenWeb } from './utils/tokenWeb.js'
import { queryPoolWeb } from './utils/poolWeb.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../utils/validateRequestBody.js'
import { getLogger } from '../../utils/logger.js'
import { Chain } from '../../types/chain.js'
import type { Data } from './types.js'

/** 序列化为与 apps/web/functions/utils/cache.ts `Data` 同形的 JSON（仅列出的键）。 */
function toFrontendData(data: Data): Record<string, unknown> {
  const out: Record<string, unknown> = {
    title: data.title,
    image: data.image,
    url: data.url,
  }
  if (data.name != null) {out.name = data.name}
  if (data.ogImage != null) {out.ogImage = data.ogImage}
  if (data.poolData != null) {out.poolData = data.poolData}
  if (data.tokenData != null) {out.tokenData = data.tokenData}
  return out
}

const router = express.Router()
const QuerySchema = z.object({ url: z.string().url('Invalid url') })
const PurgeSchema = z
  .object({
    url: z.string().url('Invalid url').optional(),
    prefix: z.string().url('Invalid prefix').optional(),
    maxKeys: z.number().int().positive().max(5000).optional(),
  })
  .refine((v) => Boolean(v.url || v.prefix), { message: 'url or prefix is required' })

type PathKind = 'token' | 'pool' | null

const VALID_CHAINS = new Set<string>(Object.values(Chain))
const ETH_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/
const INVALID_ADDRESSES = new Set(['', '0x0', '0x0000000000000000000000000000000000000000'])

function parseMetaUrl(url: string): { kind: PathKind; chain: string; address: string } | null {
  try {
    const u = new URL(url)
    const path = u.pathname.replace(/\/+$/, '')
    const parts = path.split('/').filter(Boolean)
    if (parts.length >= 4) {
      if (parts[0] === 'explore' && parts[1] === 'tokens' && parts[2] && parts[3])
        {return { kind: 'token', chain: parts[2], address: parts[3] }}
      if (parts[0] === 'explore' && parts[1] === 'pools' && parts[2] && parts[3])
        {return { kind: 'pool', chain: parts[2], address: parts[3] }}
      if (parts[0] === 'api' && parts[1] === 'image' && parts[2] === 'tokens' && parts[3] && parts[4])
        {return { kind: 'token', chain: parts[3], address: parts[4] }}
      if (parts[0] === 'api' && parts[1] === 'image' && parts[2] === 'pools' && parts[3] && parts[4])
        {return { kind: 'pool', chain: parts[3], address: parts[4] }}
    }
    if (parts.length >= 3) {
      if (parts[0] === 'tokens' && parts[1] && parts[2]) {return { kind: 'token', chain: parts[1], address: parts[2] }}
      if (parts[0] === 'pools' && parts[1] && parts[2]) {return { kind: 'pool', chain: parts[1], address: parts[2] }}
    }
    return null
  } catch {
    return null
  }
}

/** 前端约定：无效地址/链时返回 404，前端不注入 og meta。 */
function isInvalidMetaRequest(
  kind: PathKind,
  chain: string,
  address: string
): boolean {
  const addr = (address ?? '').trim()
  const chainUpper = (chain ?? '').toUpperCase()
  if (!VALID_CHAINS.has(chainUpper)) {return true}
  if (INVALID_ADDRESSES.has(addr)) {return true}
  if (kind === 'pool') {return !ETH_ADDRESS_REGEX.test(addr)}
  if (kind === 'token') {
    if (addr === 'NATIVE' || addr === 'native') {return false}
    return !ETH_ADDRESS_REGEX.test(addr)
  }
  return false
}

router.get('/api/meta', async (req, res) => {
  const parsed = parseRequest<{ url: string }>(req, { apiType: 'Custom', schema: QuerySchema, mergeOrder: ['query'] })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }
  const { url } = parsed.data

  try {
    const cached = await getMetaByUrl(url)
    if (cached && cached.title && cached.image && cached.url) {
      return res.json(toFrontendData(cached))
    }

    const parsedPath = parseMetaUrl(url)
    if (!parsedPath) {
      return res.status(400).json({ error: 'Unsupported URL path for meta' })
    }

    const { kind, chain, address } = parsedPath
    if (isInvalidMetaRequest(kind, chain, address)) {
      return res.status(404).json({ error: 'Meta not found' })
    }

    const data =
      kind === 'token'
        ? await queryTokenWeb(chain, address, url)
        : await queryPoolWeb(chain, address, url)

    if (!data || !data.title || !data.image || !data.url) {
      return res.status(404).json({ error: 'Meta not found' })
    }

    await setMetaByUrl(url, data)
    return res.json(toFrontendData(data))
  } catch (e) {
    getLogger().warn('[functions/metaApi] meta failed', { url, error: e instanceof Error ? e.message : String(e) })
    return res.status(500).json({ error: 'Meta lookup failed' })
  }
})

/**
 * POST /api/meta/purge
 * body: { url?: string, prefix?: string, maxKeys?: number }
 *
 * 可选鉴权：设置 META_PURGE_TOKEN 后，必须通过 x-meta-purge-token 传入匹配值。
 */
router.post('/api/meta/purge', async (req, res) => {
  const expectedToken = process.env.META_PURGE_TOKEN
  if (expectedToken) {
    const providedToken = req.header('x-meta-purge-token')
    if (!providedToken || providedToken !== expectedToken) {
      return res.status(401).json({ error: 'Unauthorized' })
    }
  }

  const parsed = parseRequest<z.infer<typeof PurgeSchema>>(req, {
    apiType: 'Custom',
    schema: PurgeSchema,
    mergeOrder: ['body', 'query'],
  })
  if (!parsed.success) {
    return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
  }

  try {
    const { url, prefix, maxKeys } = parsed.data
    if (url) {
      const deleted = await purgeMetaByUrl(url)
      return res.json({ deleted: deleted ? 1 : 0, mode: 'url', url })
    }

    const deleted = await purgeMetaByPrefix(prefix!, maxKeys)
    return res.json({ deleted, mode: 'prefix', prefix, maxKeys: maxKeys ?? 500 })
  } catch (e) {
    getLogger().warn('[functions/metaApi] purge failed', { error: e instanceof Error ? e.message : String(e) })
    return res.status(500).json({ error: 'Meta purge failed' })
  }
})

export default router
