/**
 * GET /api/quote（Classic）：真实 generateQuote + unifiedDataSource 中的 V4 池，无 jest.mock 池子/quote。
 * 使用主网数据中存在的 ETH ↔ liquidETH V4 对（与 quote.full 的 DAI 对解耦，避免依赖不存在的池）。
 *
 * 与 packages/smart-order-router/scripts/run-integ-shards.mjs、apps/web/scripts/run-anvil-fork.mjs 一致：
 * 不在已提交 `.env.defaults` 里默认开启链上集成；须显式 `BACKEND_NATIVE_V4_CLASSIC_INTEGRATION=1` 且主网有 RPC、已配置 V4 Quoter。
 * 推荐：`yarn workspace backend test:native-v4-classic-integration`（脚本注入 Quoter 并串行跑本文件）。
 */
import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'
import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import express, { type NextFunction, type Request, type Response } from 'express'
import request from 'supertest'

import { clearCache } from '../graphql/utils/graphQLcache.js'
import { clearQuoteServiceConfigCache } from '../services/config/quoteServiceConfig.js'
import { clearLocalGraphPoolCache } from '../services/quoteService.multihop.js'
import { getV4QuoterAddress } from '../services/quoteService.addresses.js'
import { hasRpcUrl } from '../utils/rpc.js'
import { handleRoutingApiClassicGetQuote } from './routingApiClassicGetQuote.js'

loadRepoEnvDefaultsOnce()

jest.setTimeout(120_000)

function nativeV4ClassicIntegrationOptIn(): boolean {
  const v = process.env.BACKEND_NATIVE_V4_CLASSIC_INTEGRATION?.trim().toLowerCase()
  return v === '1' || v === 'true'
}

/** 显式 opt-in + 主网 RPC + V4 Quoter（避免仅因 defaults 含公网 RPC 就默认打真实链）。 */
const runNativeV4ChainIntegration =
  nativeV4ClassicIntegrationOptIn() && hasRpcUrl(1) && Boolean(getV4QuoterAddress(1))
const describeV4 = runNativeV4ChainIntegration ? describe : describe.skip

const LIQUID_ETH_MAINNET = '0xf0bb20865277abd641a307ece5ee04e79073416c'
const ZERO_NATIVE = '0x0000000000000000000000000000000000000000'
const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

function createClassicQuoteApp(): express.Express {
  const app = express()
  app.get('/api/quote', (req: Request, res: Response, next: NextFunction) => {
    void handleRoutingApiClassicGetQuote(req, res).catch(next)
  })
  return app
}

describeV4(
  'GET /api/quote classic native v4 (real stack; BACKEND_NATIVE_V4_CLASSIC_INTEGRATION=1 + RPC + V4 Quoter)',
  () => {
  let app: express.Express

  beforeEach(() => {
    clearCache()
    clearQuoteServiceConfigCache()
    clearLocalGraphPoolCache()
    app = createClassicQuoteApp()
  })

  it('returns 200, v4-pool route, native 0x0 tokenIn, hitsCachedRoutes false for protocols=v4 only', async () => {
    const qs = new URLSearchParams({
      tokenInAddress: 'ETH',
      tokenInChainId: '1',
      tokenOutAddress: LIQUID_ETH_MAINNET,
      tokenOutChainId: '1',
      amount: '10000000000000000',
      type: 'exactIn',
      protocols: 'v4',
    })

    const res = await request(app)
      .get(`/api/quote?${qs.toString()}`)
      .set('x-universal-router-version', '2.0')

    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.route)).toBe(true)
    expect(res.body.route.length).toBeGreaterThan(0)
    const firstHop = res.body.route[0]?.[0]
    expect(firstHop?.type).toBe('v4-pool')

    let nativeOrWrapped = false
    for (const leg of res.body.route as Array<Array<{ tokenIn?: { address?: string } }>>) {
      for (const pool of leg) {
        const a = pool.tokenIn?.address
        if (!a) {continue}
        const al = a.toLowerCase()
        if (al === ZERO_NATIVE || al === WETH_MAINNET) {
          nativeOrWrapped = true
        }
      }
    }
    expect(nativeOrWrapped).toBe(true)
    expect(res.body.hitsCachedRoutes).toBe(false)
    expect(res.body.quote).toBeDefined()
    expect(res.body.quote).not.toBe('0')
  })
})
