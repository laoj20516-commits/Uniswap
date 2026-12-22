/**
 * 对应 apps/web/functions/[[index]].ts
 *
 * 对匹配 paths 的请求注入默认 Uniswap meta（静态 data，无 GraphQL）
 * 前端 Cloudflare：任意请求 → doesMatchPath → transformResponse(静态 data)
 */

import express from 'express'
import type { DefaultMetaPayload } from './types.js'
import {
  buildDefaultMetaImageUrl,
  POOL_DATA_PATH,
  POOL_META_PATH,
  TOKEN_DATA_PATH,
  TOKEN_META_PATH,
} from './utils/keys.js'
import { buildMetaTags, buildRequestUrl, fetchIndexHtml, injectMetaIntoHtml } from './utils/helpers.js'

const PATHS = [
  '/',
  '/explore',
  // 代币/池子列表（SPA）；无链+地址时走默认 OG，避免代理到后端时 404
  `/${TOKEN_META_PATH}`,
  `/${TOKEN_META_PATH}/`,
  `/${POOL_META_PATH}`,
  `/${POOL_META_PATH}/`,
  `/${TOKEN_META_PATH}/:chainName/:tokenAddress`,
  `/${TOKEN_DATA_PATH}`,
  `/${TOKEN_DATA_PATH}/:chainName`,
  `/${TOKEN_DATA_PATH}/:chainName/:tokenAddress`,
  `/${POOL_META_PATH}/:chainName/:poolAddress`,
  '/vote',
  '/vote/*',
  '/create-proposal',
  '/send',
  '/swap',
  '/buy',
  '/limit',
  '/limits',
  '/pool/v2/find',
  '/pool/v2',
  '/pool/new',
  '/pool',
  '/pool/:tokenId',
  `/${POOL_DATA_PATH}/v2/find`,
  `/${POOL_DATA_PATH}/v2`,
  `/${POOL_DATA_PATH}/new`,
  `/${POOL_DATA_PATH}`,
  `/${POOL_DATA_PATH}/:tokenId`,
  '/positions',
  '/positions/create',
  '/positions/create/:protocolVersion',
  // /positions/v2, v3, v4 由 positions 专属路由处理
  '/add/v2',
  '/add',
  '/increase',
  '/remove/v2/:currencyIdA/:currencyIdB',
  '/remove/:tokenId',
  '/migrate/v2',
  '/migrate/v2/:address',
  '/migrate/v3/:chainName/:tokenId',
  '/nfts',
  '/nfts/asset/:contractAddress/:tokenId',
  '/nfts/profile',
  '/nfts/collection/:contractAddress',
  '/nfts/collection/:contractAddress/activity',
  '/auth/passkey/extension',
  '/manage/passkey/:walletAddress',
]

function doesMatchPath(pathname: string): boolean {
  const regexPaths = PATHS.map((p) => '^' + p.replace(/:[^/]+/g, '[^/]+').replace(/\*/g, '.*') + '$')
  return regexPaths.some((regex) => new RegExp(regex).test(pathname))
}

const router = express.Router()

router.get('*', async (req, res, next) => {
  // Dev: the backend is a data source only; the app shell (bundle.js, fonts, legacy-path-redirect.js)
  // is served by the CRA dev server on :3000. Serving index.html here would return a 200 whose
  // referenced assets 404 on :4000, so defer to the dev catch-all that points callers to :3000.
  if (process.env.NODE_ENV !== 'production') {
    return next()
  }
  const pathname = (req.originalUrl || req.url || '/').split('?')[0]
  if (pathname.startsWith('/api') || pathname.startsWith('/v1') || pathname.startsWith('/v2') || pathname.startsWith('/web')) {
    return next()
  }
  if (!doesMatchPath(pathname)) {return next()}
  const requestUrl = buildRequestUrl(req)
  const imageUri = buildDefaultMetaImageUrl(new URL(requestUrl).origin)
  const data: DefaultMetaPayload = {
    title: 'Uniswap Interface',
    image: imageUri,
    url: requestUrl,
    description: 'Swap or provide liquidity on the Uniswap Protocol',
  }
  try {
    const html = await fetchIndexHtml()
    const meta = buildMetaTags(data, requestUrl)
    const injected = injectMetaIntoHtml(html, meta)
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.send(injected)
  } catch {
    return next()
  }
})

export default router
